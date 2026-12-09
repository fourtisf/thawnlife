/**
 * Live ops (M7): Frost Pass, Hall of Chiefs, Frost Festival, Lucky Wheel, push registration and
 * analytics. Claims, purchases and spins take an Idempotency-Key: a retry replays the first answer.
 */
import { randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ANALYTICS, ANALYTICS_EVENTS, HALL, PUSH_CATEGORIES } from '@thawline/content';
import {
  claimHall,
  claimPass,
  festBuy,
  mulberry32,
  wheelSpin,
  type ClaimResultBody,
  type FestivalBody,
  type HallBody,
  type PassBody,
  type RankRow,
  type WheelBody,
  type WheelSpinResultBody,
} from '@thawline/shared';
import type { AppContext } from '../context';
import { badRequest, GameError } from '../errors';
import { counters } from '../game/counters';
import { festivalBody, hallBody, passBody, wheelBody } from '../game/live';
import { hallKey } from '../game/ranks';
import { grant, spendGems } from '../game/rewards';
import { worldOf } from '../game/worldplay';
import { cityIntent, idempotent, readCity } from './helpers';

const json = (v: unknown) => v as Prisma.InputJsonValue;

function requireKey(req: { headers: Record<string, unknown> }): void {
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || !key) throw badRequest('idempotency_required');
}

export async function liveRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  // ------------------------------------------------------------------ Frost Pass

  app.get('/pass', async (req): Promise<PassBody> => (await readCity(ctx, req, (a) => passBody(a))).out);

  app.post('/pass/claim', async (req) => {
    const b = z
      .object({ track: z.enum(['free', 'prem']), i: z.number().int().min(0).max(99) })
      .parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, _now, tx) =>
      idempotent(tx, req, 'pass/claim', (): ClaimResultBody<PassBody> => {
        const reward = claimPass(a.live, counters(a), b.track, b.i);
        grant(a, reward, `pass.${b.track}`, `${a.live.pass.season}:${b.i}`);
        return { reward, view: passBody(a) };
      }),
    );
  });

  // ------------------------------------------------------------------ Hall of Chiefs

  /** Today's leaders of my state and my row (names read back from the database). */
  const hallBoard = async (
    playerId: string,
    stateId: number,
    day: string,
  ): Promise<Pick<HallBody, 'top' | 'me'>> => {
    const key = hallKey(stateId, day);
    const [top, mine] = await Promise.all([ctx.ranks.top(key, HALL.show), ctx.ranks.rankOf(key, playerId)]);
    const ids = [...new Set([...top.map((x) => x.id), playerId])];
    const players = await ctx.db.player.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, member: { select: { alliance: { select: { tag: true } } } } },
    });
    const by = new Map(players.map((p) => [p.id, p]));
    const row = (id: string, rank: number, value: number): RankRow => ({
      rank,
      id,
      name: by.get(id)?.name ?? '',
      tag: by.get(id)?.member?.alliance.tag ?? null,
      value,
      lv: 0,
      state: stateId,
      me: id === playerId,
    });
    return {
      top: top.map((x, i) => row(x.id, i + 1, x.score)),
      me: mine ? row(playerId, mine.rank, mine.score) : null,
    };
  };

  app.get('/hall', async (req): Promise<HallBody> => {
    const r = await readCity(ctx, req, (a, now) => ({
      ...hallBody(a, now),
      stateId: worldOf(a).state.id,
      score: a.hallScore,
    }));
    // the board is written after the commit: make sure this request's own score is on it
    if (r.out.score) await ctx.ranks.set(hallKey(r.out.stateId, r.out.day), req.playerId, r.out.score);
    const { stateId, score: _s, ...view } = r.out;
    return { ...view, ...(await hallBoard(req.playerId, stateId, view.day)) };
  });

  /** An event switched off in the admin dashboard. */
  const open = async (k: 'hall' | 'festival' | 'wheel') => {
    if (!(await ctx.live.get())[k].enabled) throw new GameError('event_closed');
  };

  /** Switches and the message of the day for the client (M7 admin). */
  app.get('/live/config', async () => {
    const c = await ctx.live.get();
    const now = ctx.clock();
    return {
      offers: c.offers.enabled,
      wheel: c.wheel.enabled,
      festival: c.festival.enabled,
      hall: c.hall.enabled,
      motd: c.motd.text && (c.motd.until === null || c.motd.until > now) ? c.motd.text : null,
    };
  });

  app.post('/hall/claim', async (req) => {
    const b = z.object({ i: z.number().int().min(0).max(20) }).parse(req.body ?? {});
    requireKey(req);
    await open('hall');
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'hall/claim', () => {
        const reward = claimHall(a.live, now, counters(a), b.i);
        grant(a, reward, 'hall.milestone', `${a.live.day}:${b.i}`);
        return { reward, view: hallBody(a, now) };
      }),
    );
  });

  // ------------------------------------------------------------------ Frost Festival

  app.get(
    '/festival',
    async (req): Promise<FestivalBody> => (await readCity(ctx, req, (a) => festivalBody(a))).out,
  );

  app.post('/festival/buy', async (req) => {
    const b = z.object({ id: z.string().max(16) }).parse(req.body ?? {});
    requireKey(req);
    await open('festival');
    return cityIntent(ctx, req, (a, _now, tx) =>
      idempotent(tx, req, 'festival/buy', (): ClaimResultBody<FestivalBody> => {
        const f = festBuy(a.live, a.city.tokens, a.army.skins, b.id);
        a.city.tokens -= f.cost;
        a.audits.push({ reason: 'festival.buy', ref: b.id, delta: { tok: -f.cost } });
        if (f.reward) grant(a, f.reward, 'festival.item', b.id);
        if (f.skin && !a.army.skins.includes(f.skin as never)) {
          a.army.skins.push(f.skin as never);
          a.audits.push({ reason: 'festival.skin', ref: f.skin, delta: { skin: f.skin } });
        }
        return { reward: f.reward ?? {}, view: festivalBody(a) };
      }),
    );
  });

  // ------------------------------------------------------------------ Lucky Wheel

  app.get('/wheel', async (req): Promise<WheelBody> => (await readCity(ctx, req, (a) => wheelBody(a))).out);

  app.post('/wheel/spin', async (req) => {
    requireKey(req);
    await open('wheel');
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'wheel/spin', async (): Promise<WheelSpinResultBody> => {
        const seed = randomInt(1, 2 ** 31 - 1);
        const s = wheelSpin(a.live, a.player.gems, mulberry32(seed));
        spendGems(a, s.cost, 'wheel.spin', String(seed));
        grant(a, s.reward, 'wheel.prize', String(seed));
        a.audits.push({ reason: 'wheel.roll', ref: String(seed), delta: { seed, i: s.i, cost: s.cost } });
        await tx.analyticsEvent.create({
          data: {
            playerId: a.playerId,
            name: 'wheel_spin',
            at: new Date(now),
            props: json({ i: s.i, cost: s.cost }),
          },
        });
        return { ...s, wheel: wheelBody(a) };
      }),
    );
  });

  // ------------------------------------------------------------------ push

  app.post('/push/register', async (req) => {
    const b = z
      .object({
        platform: z.enum(['ios', 'android']),
        token: z.string().min(10).max(4096),
        tzOffsetMin: z
          .number()
          .int()
          .min(-14 * 60)
          .max(14 * 60),
        locale: z.string().max(8).default('en'),
        off: z.array(z.enum(PUSH_CATEGORIES)).max(PUSH_CATEGORIES.length).default([]),
        quiet: z.boolean().default(true),
      })
      .parse(req.body ?? {});
    const data = {
      playerId: req.playerId,
      platform: b.platform,
      tzOffsetMin: b.tzOffsetMin,
      locale: b.locale,
      off: json(b.off),
      quiet: b.quiet,
    };
    // a token moves with the device: the latest account that registers it owns it
    await ctx.db.pushToken.upsert({
      where: { token: b.token },
      create: { token: b.token, ...data },
      update: data,
    });
    return { ok: true };
  });

  app.post('/push/unregister', async (req) => {
    const b = z.object({ token: z.string().min(10).max(4096) }).parse(req.body ?? {});
    await ctx.db.pushToken.deleteMany({ where: { token: b.token, playerId: req.playerId } });
    return { ok: true };
  });

  // ------------------------------------------------------------------ analytics

  /** Per-process budget per player per hour (the rate limiter covers the rest). */
  const budget = new Map<string, { hour: number; n: number }>();
  // strings are cut to `ANALYTICS.propMax`, an error's message and stack to `errorProps`
  const Prop = z.union([z.string().max(ANALYTICS.errorProps.stack), z.number().finite(), z.boolean()]);
  const errorProps: Readonly<Record<string, number>> = ANALYTICS.errorProps;
  const trim = (name: string, props: Record<string, z.infer<typeof Prop>>) =>
    Object.fromEntries(
      Object.entries(props)
        .slice(0, 12)
        .map(([k, v]) => [
          k,
          typeof v === 'string'
            ? v.slice(0, (name === 'error' ? errorProps[k] : undefined) ?? ANALYTICS.propMax)
            : v,
        ]),
    );

  app.post('/analytics/batch', async (req) => {
    const b = z
      .object({
        events: z
          .array(
            z.object({
              name: z.string().max(40),
              at: z.number().int(),
              props: z.record(z.string().max(32), Prop).optional(),
            }),
          )
          .max(ANALYTICS.batchMax),
      })
      .parse(req.body ?? {});
    const now = ctx.clock();
    const hour = Math.floor(now / 3_600_000);
    const used = budget.get(req.playerId);
    const left = ANALYTICS.hourlyMax - (used && used.hour === hour ? used.n : 0);
    const known = new Set<string>(ANALYTICS_EVENTS);
    const rows = b.events
      .filter((e) => known.has(e.name))
      .slice(0, Math.max(0, left))
      .map((e) => ({
        playerId: req.playerId,
        name: e.name,
        // a device clock far off is replaced by the server's
        at: new Date(Math.abs(e.at - now) > 7 * 86_400_000 ? now : e.at),
        props: json(trim(e.name, e.props ?? {})),
      }));
    if (rows.length) await ctx.db.analyticsEvent.createMany({ data: rows });
    budget.set(req.playerId, { hour, n: ANALYTICS.hourlyMax - left + rows.length });
    if (budget.size > 50_000) budget.clear();
    return { accepted: rows.length, dropped: b.events.length - rows.length };
  });
}
