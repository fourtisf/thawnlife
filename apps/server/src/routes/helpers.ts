import type { FastifyRequest } from 'fastify';
import type { Prisma } from '@prisma/client';
import type { AppContext } from '../context';
import type { Tx } from '../db';
import { withCity, syncPayload } from '../game/service';
import type { CityAgg, GameEvent } from '../game/types';

/** Push tick/intent events over WebSocket and queue timer jobs after the transaction commits. */
export async function afterCommit(
  ctx: AppContext,
  a: CityAgg,
  now: number,
  events: GameEvent[],
): Promise<void> {
  for (const e of events) ctx.hub.publish(a.playerId, { ...e });
  const jobs: Promise<void>[] = [];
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
  await Promise.allSettled(jobs);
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
