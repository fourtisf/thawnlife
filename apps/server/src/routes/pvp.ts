/**
 * PvP and rankings (M6): scouting, raids on other cities, the Peace Shield, leaderboards and the
 * Cross-State Arena. Seeded or paid actions require an Idempotency-Key: a retry replays the first
 * answer instead of rolling or paying again.
 */
import { randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { RANK_BOARDS } from '@thawline/content';
import {
  HERO_IDS,
  seasonOf,
  type ArenaBattleResultBody,
  type ArenaBody,
  type HeroId,
  type RankBody,
  type RaidSendResultBody,
  type ScoutResultBody,
  type ShieldResultBody,
} from '@thawline/shared';
import type { AppContext } from '../context';
import { badRequest } from '../errors';
import { cityPower } from '../game/army';
import { arenaFight, arenaRefresh, arenaState } from '../game/arena';
import { closeSeasons, ensureBoard, rankBody } from '../game/boards';
import { activateShield, finishScout, scoutReport, sendRaid, targetOf } from '../game/pvp';
import { loadCity } from '../game/state';
import { tickCity } from '../game/tick';
import { cityIntent, idempotent, readCity } from './helpers';

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const Uuid = z.string().uuid();
const Counts = z.object({ shield: int(0, 1e7), lance: int(0, 1e7), bow: int(0, 1e7) });
const Hero = z
  .enum(HERO_IDS as unknown as [string, ...string[]])
  .nullable()
  .optional();

function requireKey(req: FastifyRequest): void {
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || !key) throw badRequest('idempotency_required');
}

const newSeed = (): number => randomInt(1, 2 ** 31 - 1);

export async function pvpRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  /** Arena rank and board scores of the players a fight changed (read back after the commit). */
  const arenaRank = async (playerId: string, ids: string[], now: number): Promise<number | null> => {
    const season = seasonOf(now);
    const key = await ensureBoard(ctx, 'arena', 0, season);
    const rows = await ctx.db.arenaPlayer.findMany({
      where: { playerId: { in: ids }, season },
      select: { playerId: true, points: true, wins: true, losses: true },
    });
    for (const r of rows) if (r.wins + r.losses > 0) await ctx.ranks.set(key, r.playerId, r.points);
    return (await ctx.ranks.rankOf(key, playerId))?.rank ?? null;
  };

  // ------------------------------------------------------------------ scout, raid, shield

  /** Scouts (30 meat) report the army at home and what can be taken; the target is warned. */
  app.post('/scout', async (req) => {
    const b = z.object({ playerId: Uuid }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'scout', async (): Promise<ScoutResultBody> => {
        const t = await targetOf(tx, a, b.playerId, now);
        // the target's lazy tick runs in memory only: scouting never locks or saves their city
        const ta = await loadCity(tx, t.id);
        tickCity(ta, now);
        return finishScout(tx, a, now, scoutReport(ta, t.tag, cityPower(ta), now));
      }),
    );
  });

  /** Send troops against another city of my state (its own transaction resolves the fight). */
  app.post('/raid/send', async (req) => {
    const b = z.object({ playerId: Uuid, n: Counts, hero: Hero }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'raid/send', (): Promise<RaidSendResultBody> =>
        sendRaid(
          tx,
          a,
          now,
          { playerId: b.playerId, n: b.n, hero: (b.hero ?? null) as HeroId | null },
          newSeed(),
        ),
      ),
    );
  });

  /** Peace Shield: 120 gems for 2 hours, stacking on a shield already up. */
  app.post('/shield/activate', async (req) => {
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'shield/activate', (): ShieldResultBody => ({
        shieldUntil: activateShield(a, now),
      })),
    );
  });

  // ------------------------------------------------------------------ rankings

  app.get('/rank/:board', async (req): Promise<RankBody> => {
    const { board } = z.object({ board: z.string() }).parse(req.params);
    const kind = RANK_BOARDS.find((x) => x === board);
    if (!kind) throw badRequest('bad_board');
    const now = ctx.clock();
    const me = await ctx.db.player.findUnique({
      where: { id: req.playerId },
      select: {
        stateId: true,
        city: { select: { stateId: true } },
        member: { select: { allianceId: true } },
      },
    });
    const stateId = me?.city?.stateId ?? me?.stateId ?? 1;
    const mine = kind === 'alliance' ? (me?.member?.allianceId ?? null) : req.playerId;
    return rankBody(ctx, kind, stateId, mine, now);
  });

  // ------------------------------------------------------------------ arena

  app.get('/arena', async (req): Promise<ArenaBody> => {
    await closeSeasons(ctx, ctx.clock());
    const r = await readCity(ctx, req, (a, now, tx) => arenaState(tx, a, now));
    return { ...r.out, rank: await arenaRank(req.playerId, [req.playerId], r.now) };
  });

  app.post('/arena/refresh', async (req): Promise<ArenaBody> => {
    await closeSeasons(ctx, ctx.clock());
    const r = await readCity(ctx, req, (a, now, tx) => arenaRefresh(tx, a, now));
    return { ...r.out, rank: await arenaRank(req.playerId, [req.playerId], r.now) };
  });

  /** One fight against an offered opponent (one ticket); the answer carries the new list. */
  app.post('/arena/battle', async (req) => {
    const b = z.object({ i: int(0, 9) }).parse(req.body ?? {});
    requireKey(req);
    await closeSeasons(ctx, ctx.clock());
    const res = await cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'arena/battle', (): Promise<ArenaBattleResultBody> => arenaFight(tx, a, now, b.i)),
    );
    const out = res.result as ArenaBattleResultBody;
    const ids = [req.playerId, ...(out.opp.bot ? [] : [out.opp.id])];
    const rank = await arenaRank(req.playerId, ids, res.state.serverNow);
    return { ...res, result: { ...out, arena: { ...out.arena, rank } } };
  });
}
