/**
 * Combat boosts (M10): items bought with gems (or in top-up packs) and used for a timed bonus to
 * troop attack, troop health or the Chief's own hits in the city. One boost per kind runs at a time:
 * the same item adds its time (up to `ARMY.boosts.maxSec`), a stronger one replaces a weaker one,
 * and a weaker one is refused while a stronger one runs. The server and local play run these rules;
 * `armyBonus` and `chiefDamageMul` read the boosts running at the fight's moment.
 */
import { ARMY, type BoostId } from '@thawline/content';
import { BOOST_IDS, BOOST_KINDS, boostDef, isBoostId, type BoostData, type BoostKind } from './rules';
import { ArmyError } from './state';

const fail = (code: string): never => {
  throw new ArmyError(code);
};

export const boostCost = (id: BoostId, n: number): number => boostDef(id).gems * n;

/** Buy `n` of an item with gems. */
export function buyBoost(A: BoostData, W: { gems: number }, id: BoostId, n: number): number {
  if (!isBoostId(id) || !Number.isInteger(n) || n < 1 || n > ARMY.boosts.maxBuy) fail('bad_request');
  const held = A.items[id] ?? 0;
  if (held + n > ARMY.boosts.maxHeld) fail('boost_full');
  const cost = boostCost(id, n);
  if (W.gems < cost) fail('not_enough_gems');
  W.gems -= cost;
  A.items[id] = held + n;
  return A.items[id];
}

/** Grant items (top-up packs, mail); capped at the most one can hold. */
export function grantBoosts(A: BoostData, items: Partial<Record<BoostId, number>>): void {
  for (const id of BOOST_IDS) {
    const n = items[id];
    if (n && n > 0) A.items[id] = Math.min(ARMY.boosts.maxHeld, (A.items[id] ?? 0) + Math.floor(n));
  }
}

/** Use one item at `now`. Returns the boost now running for its kind. */
export function useBoost(
  A: BoostData,
  id: BoostId,
  now: number,
): { id: BoostId; kind: BoostKind; v: number; until: number } {
  if (!isBoostId(id)) fail('bad_request');
  if ((A.items[id] ?? 0) < 1) fail('boost_none');
  const d = boostDef(id);
  const cap = now + ARMY.boosts.maxSec * 1000;
  const cur = A.boosts[d.kind];
  let until: number;
  if (cur && cur.until > now && cur.v > d.v) fail('boost_stronger_active');
  if (cur && cur.until > now && cur.v === d.v) {
    if (cur.until >= cap) fail('boost_max_time');
    until = Math.min(cap, cur.until + d.sec * 1000);
  } else until = now + d.sec * 1000;
  A.items[id] = (A.items[id] ?? 0) - 1;
  if (!A.items[id]) delete A.items[id];
  A.boosts[d.kind] = { v: d.v, until };
  return { id, kind: d.kind, v: d.v, until };
}

/** Drop finished boosts (bookkeeping only; the rules ignore them already). */
export function pruneBoosts(A: BoostData, now: number): void {
  for (const k of BOOST_KINDS) {
    const b = A.boosts[k];
    if (b && b.until <= now) delete A.boosts[k];
  }
}
