/**
 * States (world-map shards) and city placement. A state's terrain, objects and city slots are
 * generated from its seed (`@thawline/shared` world gen), so only the seed and shape are stored.
 * New cities fill the newest open state from the centre outwards; a full state closes and the next
 * one opens.
 */
import { randomInt } from 'node:crypto';
import { WORLD } from '@thawline/content';
import { slotAt, slotFillOrder, type Point, type StateShape } from '@thawline/shared';
import type { Db, Tx } from '../db';
import { notFound } from '../errors';

export interface StateInfo extends StateShape {
  id: number;
}

/** Advisory lock key serialising placements and state creation (rare: once per player). */
const PLACE_LOCK = 0x54484157;
/** New cities take one of the first few free slots, so neighbours are near but not predictable. */
const PICK_SPREAD = 3;

const states = new Map<number, StateInfo>();
const fillOrders = new Map<number, number[]>();

/** State shape by id (immutable once created, so cached in memory). */
export async function stateInfo(db: Db | Tx, id: number): Promise<StateInfo> {
  const hit = states.get(id);
  if (hit) return hit;
  const s = await db.state.findUnique({ where: { id } });
  if (!s) throw notFound('state_not_found');
  const info = { id: s.id, seed: s.seed, sectorsX: s.sectorsX, sectorsY: s.sectorsY };
  states.set(id, info);
  return info;
}

const fillOrder = (s: StateInfo): number[] => {
  let o = fillOrders.get(s.id);
  if (!o) fillOrders.set(s.id, (o = slotFillOrder(s)));
  return o;
};

/** Home position of a city slot. */
export function slotHome(s: StateInfo, slot: number): Point {
  const at = slotAt(s, slot);
  if (!at) throw notFound('slot_not_found');
  return at.pos;
}

/** Give the player's city a slot in the newest open state (caller holds the city row lock). */
export async function placeCity(tx: Tx, playerId: string): Promise<{ state: StateInfo; slot: number }> {
  await tx.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(${PLACE_LOCK}::bigint)) AS l`;
  for (let guard = 0; guard < 1000; guard++) {
    let row = await tx.state.findFirst({ where: { open: true }, orderBy: { id: 'asc' } });
    if (!row) {
      const last = await tx.state.findFirst({ orderBy: { id: 'desc' } });
      const shape = {
        seed: randomInt(1, 2 ** 31 - 1),
        sectorsX: WORLD.state.sectorsX,
        sectorsY: WORLD.state.sectorsY,
      };
      row = await tx.state.create({
        data: { id: (last?.id ?? 0) + 1, ...shape, capacity: slotFillOrder(shape).length },
      });
    }
    const s = await stateInfo(tx, row.id);
    const taken = new Set(
      (await tx.city.findMany({ where: { stateId: s.id, slot: { not: null } }, select: { slot: true } })).map(
        (c) => c.slot,
      ),
    );
    const free = fillOrder(s).filter((x) => !taken.has(x));
    if (!free.length) {
      await tx.state.update({ where: { id: s.id }, data: { open: false } });
      continue;
    }
    const slot = free[randomInt(0, Math.min(PICK_SPREAD, free.length))]!;
    await tx.city.update({ where: { playerId }, data: { stateId: s.id, slot } });
    await tx.player.update({ where: { id: playerId }, data: { stateId: s.id } });
    return { state: s, slot };
  }
  throw new Error('no state could take the city');
}
