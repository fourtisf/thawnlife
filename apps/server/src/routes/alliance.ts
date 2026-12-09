/**
 * M5 routes: alliances (list, membership, ranks), chat (REST; the socket in ws.ts takes the same
 * lines), HELP ALL, gifts, tech donations, the alliance shop, Titan rallies, the Frost Colossus and
 * the weekly alliance boss (Ice Wyrm).
 * Rules live in the shared alliance module and `game/alliance.ts` / `game/rally.ts`. Writes that
 * grant or roll something require an Idempotency-Key so a retry never pays twice.
 */
import { randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  bannerHero,
  finishColossus,
  HERO_IDS,
  type AllianceListBody,
  type AllianceMeBody,
  type BossAttackResultBody,
  type ColossusFinishResultBody,
  type HeroId,
} from '@thawline/shared';
import type { AppContext } from '../context';
import { wordsNow } from '../game/moderation';
import { addStat2 } from '../game/army';
import type { Db } from '../db';
import { badRequest, notFound } from '../errors';
import {
  allianceList,
  allianceWire,
  chatPage,
  claimGifts,
  createAlliance,
  donateTech,
  helpAll,
  helpsWire,
  joinAlliance,
  kickMember,
  leaveAlliance,
  membersWire,
  sendChat,
  setRank,
  shopBuy,
} from '../game/alliance';
import { attackBoss, bossBoard } from '../game/boss';
import { pacing } from '../game/model';
import { joinRally, ralliesWire, startRally } from '../game/rally';
import { grant } from '../game/rewards';
import { withCity } from '../game/service';
import { colossusCap } from '../game/social';
import type { CityAgg } from '../game/types';
import type { Tx } from '../db';
import { cityIntent, idempotent } from './helpers';

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const Counts = z.object({ shield: int(0, 1e7), lance: int(0, 1e7), bow: int(0, 1e7) });
const Hero = z
  .enum(HERO_IDS as unknown as [string, ...string[]])
  .nullable()
  .optional();
const Uuid = z.string().uuid();
const TitanId = z
  .string()
  .max(32)
  .regex(/^\d{1,3}\.\d{1,3}\.titan$/);

function requireKey(req: FastifyRequest): void {
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || !key) throw badRequest('idempotency_required');
}

const newSeed = (): number => randomInt(1, 2 ** 31 - 1);

/** Everything the ALLIANCE screen shows (shared data; no city lock needed). */
export async function meBody(tx: Tx | Db, playerId: string, now: number): Promise<AllianceMeBody> {
  const m = await tx.allianceMember.findUnique({ where: { playerId }, select: { allianceId: true } });
  if (!m) return { alliance: null, members: [], helps: [], rallies: [], boss: null };
  const id = m.allianceId;
  const [alliance, members, helps, rallies, boss] = await Promise.all([
    allianceWire(tx, id),
    membersWire(tx, id),
    helpsWire(tx, id, playerId, now),
    ralliesWire(tx, id, now),
    bossBoard(tx, id, playerId, now),
  ]);
  return { alliance, members, helps, rallies, boss };
}

export async function allianceRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  /** The player's state (placing a pre-M4 city on its first transaction). */
  const stateOf = async (playerId: string): Promise<number> => {
    const c = await ctx.db.city.findUnique({ where: { playerId }, select: { stateId: true } });
    if (!c) throw notFound('city_not_found');
    if (c.stateId !== null) return c.stateId;
    const r = await withCity(ctx.db, playerId, ctx.clock, (a) => a.world?.state.id ?? null);
    if (r.out === null) throw notFound('city_not_found');
    return r.out;
  };

  app.get('/alliance/list', async (req): Promise<AllianceListBody> => {
    const { q } = z.object({ q: z.string().trim().max(20).default('') }).parse(req.query ?? {});
    return { alliances: await allianceList(ctx.db, await stateOf(req.playerId), q) };
  });

  app.get('/alliance/me', async (req): Promise<AllianceMeBody> => meBody(ctx.db, req.playerId, ctx.clock()));

  app.post('/alliance/create', async (req) => {
    const b = z
      .object({
        tag: z.string().max(8),
        name: z.string().max(40),
        desc: z.string().max(400).optional(),
        lang: z.string().max(5).optional(),
      })
      .parse(req.body ?? {});
    requireKey(req);
    const words = await wordsNow(ctx.live);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'alliance/create', () => createAlliance(tx, a, now, b, words)),
    );
  });

  app.post('/alliance/join', async (req) => {
    const { id } = z.object({ id: Uuid }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'alliance/join', () => joinAlliance(tx, a, now, id)),
    );
  });

  app.post('/alliance/leave', async (req) =>
    cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'alliance/leave', () => leaveAlliance(tx, a, now)),
    ),
  );

  const meAfter = (fn: (a: CityAgg, now: number, tx: Tx) => Promise<void>) => async (req: FastifyRequest) =>
    cityIntent(ctx, req, async (a, now, tx) => {
      await fn(a, now, tx);
      return meBody(tx, req.playerId, now);
    });

  app.post('/alliance/kick', async (req) => {
    const { playerId } = z.object({ playerId: Uuid }).parse(req.body ?? {});
    return meAfter((a, now, tx) => kickMember(tx, a, now, playerId))(req);
  });

  app.post('/alliance/rank', async (req) => {
    const { playerId, rank } = z.object({ playerId: Uuid, rank: int(1, 5) }).parse(req.body ?? {});
    return meAfter((a, now, tx) => setRank(tx, a, now, playerId, rank))(req);
  });

  app.get('/alliance/chat', async (req) => {
    const { before } = z
      .object({
        before: z
          .string()
          .regex(/^\d{1,18}$/)
          .optional(),
      })
      .parse(req.query ?? {});
    return chatPage(ctx.db, req.playerId, before);
  });

  app.post('/alliance/chat', async (req) => {
    const { text } = z.object({ text: z.string().max(400) }).parse(req.body ?? {});
    const r = await sendChat(ctx.db, req.playerId, text, ctx.clock(), await wordsNow(ctx.live));
    for (const id of r.to) ctx.hub.publish(id, { type: 'alliance.chat', message: r.message });
    return { message: r.message };
  });

  app.post('/alliance/help', async (req) => {
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'alliance/help', () => helpAll(tx, a, now)),
    );
  });

  app.post('/alliance/gifts/claim', async (req) => {
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'alliance/gifts/claim', () => claimGifts(tx, a, now)),
    );
  });

  app.post('/alliance/donate', async (req) => {
    const { tech } = z.object({ tech: z.string().max(16) }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'alliance/donate', () => donateTech(tx, a, now, tech)),
    );
  });

  app.post('/alliance/shop', async (req) => {
    const { id } = z.object({ id: z.string().max(16) }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'alliance/shop', () => shopBuy(a, now, id)),
    );
  });

  app.post('/rally/start', async (req) => {
    const b = z.object({ tid: TitanId, n: Counts, hero: Hero }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'rally/start', () =>
        startRally(tx, a, now, { tid: b.tid, n: b.n, hero: (b.hero ?? null) as HeroId | null }, newSeed()),
      ),
    );
  });

  app.post('/rally/join', async (req) => {
    const b = z.object({ id: Uuid, n: Counts, hero: Hero }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'rally/join', () =>
        joinRally(tx, a, now, { id: b.id, n: b.n, hero: (b.hero ?? null) as HeroId | null }, newSeed()),
      ),
    );
  });

  /**
   * The Frost Colossus fight ended on the client: check the window, cap the damage at what this
   * city could deal, grant the tier reward once and keep the best (the alliance damage board).
   */
  app.post('/colossus/finish', async (req) => {
    const b = z.object({ n: int(0, 1e9), dmg: z.number().finite().min(0).max(1e12) }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'colossus/finish', (): ColossusFinishResultBody => {
        const P = pacing(a);
        const r = finishColossus(
          a.social.col,
          b.n,
          b.dmg,
          now,
          colossusCap(a, now),
          P,
          bannerHero(now, P.bannerRotationSec),
        );
        const { sh, ...rest } = r.reward;
        grant(
          a,
          { ...rest, ...(sh ? { sh: sh as Record<string, number> } : {}) },
          'colossus.finish',
          String(r.n),
        );
        addStat2(a, 'colossus', 1);
        a.audits.push({
          reason: 'colossus.damage',
          ref: String(r.n),
          delta: { sent: b.dmg, dmg: r.dmg, clamped: r.clamped, tier: r.tier },
        });
        return r;
      }),
    );
  });
  /**
   * Ice Wyrm: one attack with the saved lineup (no body). The server computes the damage from the
   * player's own army, spends one of today's attacks, updates the alliance's pool and mails broken
   * phases to every member. Idempotent: a retried key replays the first result.
   */
  app.post('/alliance/boss/attack', async (req) => {
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'alliance/boss/attack', (): Promise<BossAttackResultBody> =>
        attackBoss(tx, a, now, newSeed()),
      ),
    );
  });
}
