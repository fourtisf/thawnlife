/** Granting and spending. Every change to gems or premium items writes an audit entry. */
import {
  addChiefXp,
  addShards as addArmyShards,
  grantHero as grantArmyHero,
  isHeroId,
} from '@thawline/shared';
import { GameError } from '../errors';
import { pushLevelUps, wallet } from './army';
import type { CityAgg } from './types';

export type Reward = Partial<
  Record<'w' | 'c' | 'm' | 'g' | 't' | 's5' | 's60' | 'a' | 'tok' | 'pf' | 'bait' | 'acoin' | 'xp', number>
> & { sh?: Record<string, number>; hero?: string };

export interface Cost {
  w: number;
  c: number;
  m: number;
}

export function grant(a: CityAgg, r: Reward | null | undefined, reason: string, ref?: string): void {
  if (!r) return;
  const C = a.city;
  if (r.w) C.wood += r.w;
  if (r.c) C.coal += r.c;
  if (r.m) C.meat += r.m;
  if (r.g) a.player.gems += r.g;
  if (r.t) a.meta.tomes += r.t;
  if (r.s5) a.meta.sp5 += r.s5;
  if (r.s60) a.meta.sp60 += r.s60;
  if (r.a) C.alloy += r.a;
  if (r.tok) C.tokens += r.tok;
  if (r.pf) C.petFood += r.pf;
  if (r.bait) C.bait += r.bait;
  if (r.acoin) C.allianceCoins += r.acoin;
  if (r.sh) for (const [id, n] of Object.entries(r.sh)) addShards(a, id, n);
  if (r.hero) grantHero(a, r.hero);
  a.audits.push({ reason, ref, delta: r as Record<string, unknown> });
  // Chief XP last: its level-ups write their own audit rows and events
  if (r.xp) pushLevelUps(a, addChiefXp(a.army, wallet(a), r.xp));
}

export function addShards(a: CityAgg, heroId: string, n: number): void {
  if (isHeroId(heroId)) addArmyShards(a.army, heroId, n);
}

/** Returns true when the hero is new (a duplicate becomes shards). */
export function grantHero(a: CityAgg, heroId: string): boolean {
  return isHeroId(heroId) ? grantArmyHero(a.army, heroId) : false;
}

export const canAffordCost = (a: CityAgg, c: Cost): boolean =>
  a.city.wood >= c.w && a.city.coal >= c.c && a.city.meat >= c.m;

export function spend(a: CityAgg, c: Cost): void {
  if (!canAffordCost(a, c)) throw new GameError('not_enough_resources');
  a.city.wood -= c.w;
  a.city.coal -= c.c;
  a.city.meat -= c.m;
}

export function spendGems(a: CityAgg, n: number, reason: string, ref?: string): void {
  if (n <= 0) return;
  if (a.player.gems < n) throw new GameError('not_enough_gems');
  a.player.gems -= n;
  a.audits.push({ reason, ref, delta: { g: -n } });
}

export function spendItem(
  a: CityAgg,
  item: 'sp5' | 'sp60' | 'tomes',
  n: number,
  reason: string,
  ref?: string,
): void {
  if (a.meta[item] < n) throw new GameError('not_enough_items');
  a.meta[item] -= n;
  a.audits.push({ reason, ref, delta: { [item]: -n } });
}
