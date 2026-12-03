/** Granting and spending. Every change to gems or premium items writes an audit entry. */
import { GameError } from '../errors';
import type { CityAgg } from './types';

export type Reward = Partial<
  Record<'w' | 'c' | 'm' | 'g' | 't' | 's5' | 's60' | 'a' | 'tok' | 'pf' | 'bait' | 'acoin' | 'xp', number>
> & { sh?: Record<string, number>; hero?: string };

export interface Cost {
  w: number;
  c: number;
  m: number;
}

/** Shards granted for a duplicate hero (GAME_DATA.heroRules.gacha.duplicate: "+10 shards"). */
export const DUPLICATE_SHARDS = 10;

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
  if (r.xp) a.meta.chiefXp += r.xp;
  if (r.sh) for (const [id, n] of Object.entries(r.sh)) addShards(a, id, n);
  if (r.hero) grantHero(a, r.hero);
  a.audits.push({ reason, ref, delta: r as Record<string, unknown> });
}

export function addShards(a: CityAgg, heroId: string, n: number): void {
  const h = a.heroes.get(heroId);
  if (h) h.shards += n;
  else a.heroes.set(heroId, { heroId, lvl: 1, stars: 0, shards: n });
  a.dirtyHeroes.add(heroId);
}

/** Returns true when the hero is new (a duplicate becomes shards). */
export function grantHero(a: CityAgg, heroId: string): boolean {
  const h = a.heroes.get(heroId);
  if (h && h.stars > 0) {
    h.shards += DUPLICATE_SHARDS;
    a.dirtyHeroes.add(heroId);
    return false;
  }
  if (h) h.stars = 1;
  else a.heroes.set(heroId, { heroId, lvl: 1, stars: 1, shards: 0 });
  if (!a.meta.leaderHeroId) a.meta.leaderHeroId = heroId;
  a.dirtyHeroes.add(heroId);
  return true;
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
