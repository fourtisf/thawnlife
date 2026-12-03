/**
 * The generated map's mutable spots (trees, coal rocks, frozen survivors, chests, deep ice, the
 * hero pod). Discovery follows the warm grid exactly like the prototype's `updReveal`.
 */
import { CITY } from '@thawline/content';
import {
  DRILL_COAL_INDEX,
  cellAt,
  coalCapacity,
  deepMelted,
  survivorDefaultJob,
  survivorName,
  survivorTrait,
  ownsHero,
  type HeroId,
} from '@thawline/shared';
import { activeBuilding, pacing } from './model';
import { grant } from './rewards';
import type { CityAgg } from './types';
import { layoutFor } from './world';

const warmAt = (a: CityAgg, x: number, y: number) => a.warm[cellAt(x, y)] === 1;

export function treeLogs(a: CityAgg, i: number, now: number): number {
  const e = a.spots.t[i];
  if (!e) return CITY.gather.logsPerTree;
  if (e[0] <= 0 && e[1] <= now) {
    delete a.spots.t[i];
    return CITY.gather.logsPerTree;
  }
  return e[0];
}

/** Take up to `n` logs from tree `i`; returns how many were available. */
export function takeLogs(a: CityAgg, i: number, n: number, now: number): number {
  const have = treeLogs(a, i, now);
  const got = Math.max(0, Math.min(have, n));
  const left = have - got;
  a.spots.t[i] = [left, left <= 0 ? now + pacing(a).treeRegrowSec * 1000 : 0];
  if (left === CITY.gather.logsPerTree) delete a.spots.t[i];
  return got;
}

export function coalLeft(a: CityAgg, i: number, now: number): number {
  const L = layoutFor(a.seed);
  const spot = L.coals[i];
  if (!spot) return 0;
  const full = coalCapacity(spot);
  const e = a.spots.k[i];
  if (!e) return full;
  if (e[0] <= 0 && e[1] <= now) {
    delete a.spots.k[i];
    return full;
  }
  return e[0];
}

export function takeCoal(a: CityAgg, i: number, n: number, now: number): number {
  const L = layoutFor(a.seed);
  const spot = L.coals[i];
  if (!spot) return 0;
  const have = coalLeft(a, i, now);
  const got = Math.max(0, Math.min(have, n));
  const left = have - got;
  const regen = spot.rich ? CITY.gather.richCoalRegenSec : CITY.gather.coalRegenSec;
  a.spots.k[i] = [left, left <= 0 ? now + regen * 1000 : 0];
  return got;
}

/** A tree can be chopped when it stands on warm ground (prototype `treeReady`). */
export function treeHarvestable(a: CityAgg, i: number): boolean {
  const t = layoutFor(a.seed).trees[i];
  return !!t && warmAt(a, t.x, t.y);
}

/** Coal can be mined when discovered, warm, and not covered by the Coal Drill. */
export function coalHarvestable(a: CityAgg, i: number): boolean {
  const k = layoutFor(a.seed).coals[i];
  if (!k || !a.spots.kf.includes(i) || !warmAt(a, k.x, k.y)) return false;
  return !(i === DRILL_COAL_INDEX && activeBuilding(a, 'drill'));
}

/** A new survivor joins the city (rescued from the ice, or a story choice). */
export function addSurvivor(a: CityAgg): void {
  const idx = a.survivors.length;
  const s = {
    idx,
    name: survivorName(idx),
    trait: survivorTrait(idx, a.seed),
    job: survivorDefaultJob(idx),
    sickUntil: null,
  };
  a.survivors.push(s);
  a.dirtySurvivors.add(idx);
  a.events.push({ type: 'survivor.rescued', idx, name: s.name });
}

/** Discover everything the heat has reached; rescue survivors and open the hero pod. */
export function revealSpots(a: CityAgg, now: number): void {
  const L = layoutFor(a.seed);
  const S = a.spots;
  L.coals.forEach((k, i) => {
    if (!S.kf.includes(i) && warmAt(a, k.x, k.y)) S.kf.push(i);
  });
  L.ices.forEach((o, i) => {
    if (!S.ice[i] && warmAt(a, o.x, o.y)) {
      S.ice[i] = 2;
      a.stats.rescued++;
      addSurvivor(a);
    }
  });
  L.chests.forEach((o, i) => {
    if (!S.ch[i] && warmAt(a, o.x, o.y)) S.ch[i] = 1;
  });
  L.deeps.forEach((d, i) => {
    if (!S.dp.includes(i) && deepMelted(a.warm, d)) {
      S.dp.push(i);
      a.stats.deep++;
    }
  });
  if (!S.pod[0] && warmAt(a, L.pod.x, L.pod.y)) {
    S.pod = [1, 1];
    if (ownsHero(a.army, CITY.pod.hero as HeroId)) grant(a, { g: CITY.pod.duplicateGems }, 'pod.duplicate');
    else grant(a, { hero: CITY.pod.hero }, 'pod');
  }
  void now;
}
