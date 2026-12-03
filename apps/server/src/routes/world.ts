/**
 * M4 routes: the world map view, marches, frontier story choices and ice fishing. Every rule lives
 * in the shared world module; this file validates input, locks the world objects a march targets,
 * picks server seeds (never sent to clients) and writes audit rows. Seeded actions (`/march/send`,
 * fishing) require an Idempotency-Key so a retry never rolls again.
 */
import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { pacingFor } from '@thawline/content';
import {
  ArmyError,
  buyBait,
  castLine,
  chooseStory,
  countsOf,
  HERO_IDS,
  newbieUntil,
  protectedUntil,
  recallMarch,
  resolveCast,
  sendMarch,
  siteOf,
  type CityTile,
  type FishCastResultBody,
  type FishResolveResultBody,
  type March,
  type MarchSendResultBody,
  type MarchTarget,
  type MarchWire,
  type StoryChooseResultBody,
  type WorldViewBody,
} from '@thawline/shared';
import type { AppContext } from '../context';
import { badRequest, GameError, notFound } from '../errors';
import { addStat2, pushLevelUps } from '../game/army';
import { builtLvl } from '../game/model';
import { pvpData, recallRaid } from '../game/pvp';
import { leaveRally } from '../game/rally';
import { withCity } from '../game/service';
import { slotHome, stateInfo } from '../game/states';
import { worldView } from '../game/worldobjs';
import {
  applyStoryEffect,
  auditWorld,
  queueLeadMail,
  snapWorld,
  useObjects,
  worldCtx,
  worldOf,
  worldWallet,
} from '../game/worldplay';
import { cityIntent, idempotent } from './helpers';

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const Counts = z.object({ shield: int(0, 1e7), lance: int(0, 1e7), bow: int(0, 1e7) });
/** Object ids (`"sx.sy.n3"`, `"sx.sy.titan"`) or frontier sites (`"site:2"`). */
const Tid = z
  .string()
  .max(32)
  .regex(/^(?:\d{1,3}\.\d{1,3}\.(?:[nbd]\d{1,3}|titan)|site:\d)$/);
const SendBody = z.object({
  k: z.enum(['gather', 'beast', 'dig', 'explore']),
  tid: Tid,
  n: Counts.optional(),
  hero: z
    .enum(HERO_IDS as unknown as [string, ...string[]])
    .nullable()
    .optional(),
});
const ViewQuery = z.object({
  x: z.coerce.number().finite(),
  y: z.coerce.number().finite(),
  w: z.coerce.number().finite().min(0),
  h: z.coerce.number().finite().min(0),
});

function requireKey(req: FastifyRequest): void {
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || !key) throw badRequest('idempotency_required');
}

const newSeed = (): number => randomInt(1, 2 ** 31 - 1);
const marchWire = ({ seed: _s, ...m }: March): MarchWire => m;

export async function worldRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  const myCity = (playerId: string) =>
    ctx.db.city.findUnique({
      where: { playerId },
      select: {
        stateId: true,
        slot: true,
        power: true,
        furnaceLvl: true,
        shieldUntil: true,
        profile: true,
        pvp: true,
        player: {
          select: {
            name: true,
            createdAt: true,
            meta: { select: { chiefLv: true } },
            member: { select: { alliance: { select: { tag: true } } } },
          },
        },
      },
    });

  /** Objects and cities in a box of the player's state (no city lock: a read of shared data). */
  app.get('/world/view', async (req): Promise<WorldViewBody> => {
    const box = ViewQuery.parse(req.query);
    let me = await myCity(req.playerId);
    if (!me) throw notFound('city_not_found');
    if (me.stateId === null || me.slot === null) {
      // a city from before M4 gets its slot on its first transaction
      await withCity(ctx.db, req.playerId, ctx.clock, () => null);
      me = await myCity(req.playerId);
    }
    if (!me || me.stateId === null || me.slot === null) throw notFound('city_not_found');
    const s = await stateInfo(ctx.db, me.stateId);
    const home = slotHome(s, me.slot);
    const mine: Omit<CityTile, 'me'> = {
      slot: me.slot,
      x: home.x,
      y: home.y,
      name: me.player.name,
      power: me.power,
      furnaceLvl: me.furnaceLvl,
      chiefLv: me.player.meta?.chiefLv ?? 1,
      id: req.playerId,
      tag: me.player.member?.alliance.tag ?? null,
      protectedUntil: protectedUntil(
        me.shieldUntil.getTime(),
        newbieUntil(
          me.player.createdAt.getTime(),
          pvpData(me.pvp).givenUp,
          pacingFor(me.profile === 'demo' ? 'demo' : 'production'),
        ),
      ),
    };
    const now = ctx.clock();
    const v = await worldView(ctx.db, ctx.cache, s, box, mine, now);
    return { serverNow: now, stateId: s.id, ...v };
  });

  app.post('/march/send', async (req) => {
    const b = SendBody.parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'march/send', async (): Promise<MarchSendResultBody> => {
        const w = worldOf(a);
        let target: MarchTarget;
        if (b.tid.startsWith('site:')) {
          const s = siteOf(w.data, b.tid);
          if (!s) throw new ArmyError('bad_target');
          target = { kind: 'site', s };
        } else {
          const o = (await useObjects(tx, a, [b.tid])).get(b.tid);
          if (!o) throw new ArmyError('bad_target');
          target = { kind: 'obj', o };
        }
        const seed = newSeed();
        const m = sendMarch(
          worldCtx(a, now),
          a.army,
          w.data,
          target,
          { k: b.k, tid: b.tid, n: b.n, hero: (b.hero ?? null) as March['hero'] },
          randomUUID(),
          seed,
        );
        addStat2(a, 'marches', 1);
        a.audits.push({
          reason: 'march.send',
          ref: m.id,
          delta: { seed, k: m.k, tid: m.tid, tr: countsOf(m.tr), hero: m.hero },
        });
        a.events.push({ type: 'march.updated', id: m.id, k: m.k, st: m.st });
        return { march: marchWire(m) };
      }),
    );
  });

  app.post('/march/recall', async (req) => {
    const { id } = z.object({ id: z.string().min(1).max(64) }).parse(req.body ?? {});
    return cityIntent(ctx, req, async (a, now, tx) => {
      const w = worldOf(a);
      // a rally march still gathering leaves the rally (the leader's recall cancels it)
      const rm = w.data.marches.find((x) => x.id === id);
      if (rm?.k === 'rally' && rm.st === 'rally')
        return { march: marchWire(await leaveRally(tx, a, now, rm)) };
      const m = recallMarch(worldCtx(a, now), w.data, id, w.objs);
      if (m.k === 'pvp') await recallRaid(tx, a, m);
      a.events.push({ type: 'march.updated', id: m.id, k: m.k, st: m.st, why: 'recalled' });
      return { march: marchWire(m) };
    });
  });

  app.post('/story/choose', async (req) => {
    const { ch, choice } = z.object({ ch: int(0, 9), choice: int(0, 1) }).parse(req.body ?? {});
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'story/choose', (): StoryChooseResultBody => {
        const before = snapWorld(a);
        const r = chooseStory(worldCtx(a, now), a.army, worldWallet(a), worldOf(a).data, ch, choice);
        pushLevelUps(a, r.levelUps);
        applyStoryEffect(a, now, r.effect);
        queueLeadMail(a, r.next);
        auditWorld(
          a,
          before,
          'story.choose',
          `c${ch}:${choice}`,
          { art: r.art.id, dup: r.art.dup },
          r.levelUps,
        );
        return r;
      }),
    );
  });

  app.post('/fishing/cast', async (req) => {
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'fishing/cast', (): FishCastResultBody => {
        if (builtLvl(a, 'fishhut') < 1) throw new GameError('hut_required');
        const before = snapWorld(a);
        const seed = newSeed();
        const c = castLine(worldCtx(a, now), worldWallet(a), worldOf(a).data, randomUUID(), seed);
        auditWorld(a, before, 'fishing.cast', c.id, { seed, fish: c.fish });
        const { seed: _s, ...wire } = c;
        return wire;
      }),
    );
  });

  app.post('/fishing/resolve', async (req) => {
    const { id, ok } = z.object({ id: z.string().uuid(), ok: z.boolean() }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'fishing/resolve', (): FishResolveResultBody => {
        const before = snapWorld(a);
        const r = resolveCast(worldCtx(a, now), a.army, worldWallet(a), worldOf(a).data, id, ok);
        if (r.ok) addStat2(a, 'fish', 1);
        pushLevelUps(a, r.levelUps);
        auditWorld(
          a,
          before,
          'fishing.catch',
          id,
          { fish: r.fish, ok: r.ok, ...(r.art ? { art: r.art.id, dup: r.art.dup } : {}) },
          r.levelUps,
        );
        return r;
      }),
    );
  });

  app.post('/fishing/bait', async (req) => {
    requireKey(req);
    return cityIntent(ctx, req, (a, _now, tx) =>
      idempotent(tx, req, 'fishing/bait', () => {
        const before = snapWorld(a);
        buyBait(worldWallet(a));
        auditWorld(a, before, 'fishing.bait', undefined);
        return { bait: a.city.bait };
      }),
    );
  });
}
