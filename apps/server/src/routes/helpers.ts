import type { FastifyRequest } from 'fastify';
import type { Prisma } from '@prisma/client';
import type { AppContext } from '../context';
import type { Tx } from '../db';
import { withCity, syncPayload } from '../game/service';
import type { CityAgg, GameEvent } from '../game/types';
import { viewKey } from '../game/viewcache';
import { HALL_TTL_SEC, hallKey, powerKey } from '../game/ranks';
import { nextAt } from '@thawline/shared';
import { pacing } from '../game/model';

/**
 * After the transaction commits: push tick/intent events over WebSocket, queue timer jobs (builds,
 * research, training, healing and every march's next stage) and drop stale world-map views.
 */
export async function afterCommit(
  ctx: Pick<AppContext, 'hub' | 'timers' | 'cache' | 'ranks' | 'push'>,
  a: CityAgg,
  now: number,
  events: GameEvent[],
): Promise<void> {
  for (const e of events) ctx.hub.publish(a.playerId, { ...e });
  await sendOut(ctx, a);
  await scheduleTimers(ctx, a, now);
  await rankPower(ctx, a);
}

/** The Chief power board (M6) and today's Hall of Chiefs board (M7) follow every saved city. */
export async function rankPower(ctx: Pick<AppContext, 'ranks'>, a: CityAgg): Promise<void> {
  if (!a.world) return;
  if (a.savedPower !== null) await ctx.ranks.set(powerKey(a.world.state.id), a.playerId, a.savedPower);
  if (a.hallScore)
    await ctx.ranks.set(hallKey(a.world.state.id, a.live.day), a.playerId, a.hallScore, HALL_TTL_SEC);
}

/**
 * Messages for other players (alliance chat, helps, rallies, raids), their pushes, and timer jobs
 * that tick their cities.
 */
export async function sendOut(ctx: Pick<AppContext, 'hub' | 'timers' | 'push'>, a: CityAgg): Promise<void> {
  const notes: Promise<number>[] = [];
  for (const f of a.fanout)
    for (const id of f.to) {
      ctx.hub.publish(id, f.msg);
      if (f.push) notes.push(ctx.push.notify(id, f.push.cat, f.push.key, f.push.params));
    }
  a.fanout = [];
  await Promise.allSettled(notes);
  const pokes = a.pokes;
  a.pokes = [];
  await Promise.allSettled(pokes.map((p) => ctx.timers.schedule(p)));
}

/** Queue timer jobs for everything still running and drop world-map views this request changed. */
export async function scheduleTimers(
  ctx: Pick<AppContext, 'timers' | 'cache'>,
  a: CityAgg,
  now: number,
): Promise<void> {
  const jobs: Promise<void>[] = [];
  if (a.world) {
    for (const m of a.world.data.marches) {
      const at = nextAt(m);
      jobs.push(ctx.timers.schedule({ playerId: a.playerId, ref: 'm:' + m.id, at: Math.max(at, now) }));
    }
    if (a.world.dirtySectors.size) {
      jobs.push(ctx.cache.del([...a.world.dirtySectors].map((k) => viewKey(a.world!.state.id, k))));
      a.world.dirtySectors.clear();
    }
  }
  for (const b of a.buildings.values())
    if (b.buildEndsAt !== null && b.buildEndsAt > now)
      jobs.push(ctx.timers.schedule({ playerId: a.playerId, ref: 'b:' + b.slot, at: b.buildEndsAt }));
  if (a.resQ && a.resQ.endsAt > now)
    jobs.push(ctx.timers.schedule({ playerId: a.playerId, ref: 'r:' + a.resQ.techId, at: a.resQ.endsAt }));
  const { trainQ, healQ } = a.army;
  if (trainQ && trainQ.endAt > now)
    jobs.push(ctx.timers.schedule({ playerId: a.playerId, ref: 't:train', at: trainQ.endAt }));
  if (healQ && healQ.endAt > now)
    jobs.push(ctx.timers.schedule({ playerId: a.playerId, ref: 'h:heal', at: healQ.endAt }));
  // the storm warning (M7 push: only when the furnace is low, checked when the job runs)
  const warnAt = a.bliz.nextAt - pacing(a).blizzardWarnSec * 1000;
  if (!a.bliz.active && warnAt > now)
    jobs.push(ctx.timers.schedule({ playerId: a.playerId, ref: 's:storm', at: warnAt }));
  await Promise.allSettled(jobs);
}

/**
 * A read that still runs the lazy tick (it may settle marches): schedules the follow-up timers.
 * Events stay in the response (the caller returns them or drops them).
 */
export async function readCity<T>(
  ctx: AppContext,
  req: FastifyRequest,
  fn: (a: CityAgg, now: number, tx: Tx) => T | Promise<T>,
) {
  const r = await withCity(ctx.db, req.playerId, ctx.clock, fn);
  await sendOut(ctx, r.agg);
  await scheduleTimers(ctx, r.agg, r.now);
  await rankPower(ctx, r.agg);
  return r;
}

/** Run an intent on the player's city and answer with `{ result, state }`. */
export async function cityIntent<T>(
  ctx: AppContext,
  req: FastifyRequest,
  fn: (a: CityAgg, now: number, tx: Tx) => T | Promise<T>,
) {
  const r = await withCity(ctx.db, req.playerId, ctx.clock, fn);
  await afterCommit(ctx, r.agg, r.now, r.events);
  ctx.hub.publish(req.playerId, { type: 'city.updated', serverNow: r.now });
  return { result: r.out ?? null, state: syncPayload(r.agg, r.now, r.events) };
}

/**
 * Idempotent claim: with an `Idempotency-Key` header the first result is stored and replayed for
 * retries of the same key (inside the same city-locked transaction, so concurrent retries serialise).
 */
export async function idempotent<T>(
  tx: Tx,
  req: FastifyRequest,
  route: string,
  run: () => T | Promise<T>,
): Promise<T> {
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || !key) return run();
  const k = key.slice(0, 128);
  const prev = await tx.idempotencyRecord.findUnique({
    where: { playerId_key: { playerId: req.playerId, key: k } },
  });
  if (prev) return prev.response as T;
  const out = await run();
  await tx.idempotencyRecord.create({
    data: {
      playerId: req.playerId,
      key: k,
      route,
      status: 200,
      response: (out ?? null) as Prisma.InputJsonValue,
    },
  });
  return out;
}
