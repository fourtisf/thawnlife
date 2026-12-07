/** Derived values over a city aggregate (positions, heat, beds, production) using shared formulas. */
import { CITY, CITY_PLOTS, pacingFor, type Pacing } from '@thawline/content';
import {
  HX,
  HY,
  N,
  cellAt,
  countWarm,
  createHeatField,
  fuelMax,
  heatSignature,
  heatSources,
  neverFreezes,
  prodMul,
  productionRates,
  recomputeHeat,
  ownedHeroes,
  setDone,
  storyPerks,
  steadyWarm,
  survivorBeds,
  vipLevel,
  type QuestView,
  type HeatSource,
  type Rates,
} from '@thawline/shared';
import { layoutFor } from './world';
import type { BuildingRow, CityAgg } from './types';

export const pacing = (a: CityAgg): Pacing => pacingFor(a.profile);
export const vipLv = (a: CityAgg): number => vipLevel(a.player.vipPts);
export const monthly = (a: CityAgg, now: number): boolean =>
  !!a.meta.monthlyUntil && a.meta.monthlyUntil > now;
export const isWarmAt = (a: CityAgg, x: number, y: number): boolean => a.warm[cellAt(x, y)] === 1;
export const pylons = (a: CityAgg): BuildingRow[] =>
  [...a.buildings.values()].filter((b) => b.kind === 'pylon');
export const building = (a: CityAgg, slot: string): BuildingRow | undefined => a.buildings.get(slot);
export const builtLvl = (a: CityAgg, slot: string): number => {
  const b = a.buildings.get(slot);
  return b && b.built ? b.lvl : 0;
};
/**
 * Built and standing on warm ground (prototype `!b.frozen`). The furnace, towers and the wall never
 * freeze.
 */
export function activeBuilding(a: CityAgg, slot: string): boolean {
  const b = a.buildings.get(slot);
  if (!b || !b.built) return false;
  if (slot === 'furnace' || neverFreezes(b.kind)) return true;
  return isWarmAt(a, b.x, b.y - 6);
}
/**
 * Summed level of the built buildings of a kind (a second Sawmill adds its level to the first).
 * `warm` (the default) counts only those on warm ground, as production does.
 */
export function kindLvl(a: CityAgg, kind: string, warm = true): number {
  let n = 0;
  for (const b of a.buildings.values())
    if (b.kind === kind && b.built && (!warm || activeBuilding(a, b.slot))) n += b.lvl;
  return n;
}
export const beds = (a: CityAgg): number => survivorBeds(kindLvl(a, 'shelter', false), a.laws.has('tents'));
/** The Furnace's coal tank; a Coal Shed under the ice still holds its coal. */
export const fuelMaxOf = (a: CityAgg): number => fuelMax(a.city.furnaceLvl, kindLvl(a, 'coalshed', false));

export interface PylonState {
  buf: number;
  cd: number;
  pull: number;
}

/** Per-pylon coal buffers live in the accumulator JSON (prototype b.buf / b.cd / b.pull). */
export function pylonState(a: CityAgg, slot: string): PylonState {
  const acc = a.acc as unknown as { pyl?: Record<string, PylonState> };
  acc.pyl ??= {};
  return (acc.pyl[slot] ??= { buf: CITY.pylon.initialBuffer, cd: 0, pull: 0 });
}

/** Overdrive skill window (prototype `S.overdrive`): triple burn, wider heat, +Hope. */
export function overActive(a: CityAgg, now: number): boolean {
  return (a.acc.over ?? 0) > now;
}

export function heatInputsOf(a: CityAgg, now: number) {
  const storm = !!a.bliz.active && now >= a.bliz.active.startAt && now < a.bliz.active.endAt;
  return {
    furnaceLvl: a.city.furnaceLvl,
    fuel: a.city.fuel,
    storm,
    overdrive: overActive(a, now),
    pylons: pylons(a).map((b) => ({
      x: b.x,
      y: b.y,
      lvl: b.lvl,
      active: b.built && pylonState(a, b.slot).buf > 0,
    })),
    pipesLvl: a.research.pipes ?? 0,
    seraAura: null,
    furnaceX: HX,
    furnaceY: HY,
  };
}

/** Converge the warm grid to the steady state of the current heat sources (the client animates it). */
export function refreshWarm(a: CityAgg, now: number, force = false): boolean {
  const L: HeatSource[] = heatSources(heatInputsOf(a, now));
  const sig = heatSignature(L);
  if (!force && sig === a.warmSig) return false;
  const layout = layoutFor(a.seed);
  const f = createHeatField();
  recomputeHeat(f, layout.noise, L);
  a.warm = steadyWarm(f, layout.hard, L, a.warm);
  a.warmSig = sig;
  return true;
}

export function warmPct(a: CityAgg): number {
  return (countWarm(a.warm) / N) * 100;
}

export function productionMul(a: CityAgg, now: number): number {
  return prodMul({
    monthlyCard: monthly(a, now),
    vipLvl: vipLv(a),
    sawsLvl: a.research.saws ?? 0,
    laws: a.laws,
    hope: a.city.hope,
    lighthouseSet: !!a.world && setDone(a.world.data.arts, 'light'),
    pumpStory: !!a.world && storyPerks(a.world.data).pump,
    allianceHearthLvl: a.ally?.tech.hearth ?? 0,
  });
}

export function rates(a: CityAgg, now: number): Rates {
  return productionRates(
    {
      // every working copy adds its level (Sawmill II, Coal Drill II, Hunting Hut II)
      sawmill: { lvl: kindLvl(a, 'sawmill'), active: true },
      drill: { lvl: kindLvl(a, 'drill'), active: true },
      hunter: { lvl: kindLvl(a, 'hunter'), active: true },
    },
    productionMul(a, now),
  );
}

export function questView(a: CityAgg): QuestView {
  const owned = ownedHeroes(a.army);
  return {
    stats: a.stats,
    stats2: a.stats.st2 ?? {},
    furnaceLvl: a.city.furnaceLvl,
    building: (id) => {
      const b = a.buildings.get(id);
      return b ? { built: b.built, lvl: b.lvl } : undefined;
    },
    heroes: new Set(owned),
    maxStar: Math.max(0, ...owned.map((id) => a.army.heroes[id]!.stars)),
    expeditionCleared: a.army.stage - 1,
    gearForged: Object.values(a.army.gear).some((l) => l > 0) ? 1 : 0,
    freePylons: pylons(a).filter((b) => b.slot !== 'pylonA' && b.built).length,
    thawPct: warmPct(a),
    lawCount: a.laws.size,
    storyExplored: a.stats.st2?.explore ?? 0,
    inAlliance: !!a.ally,
    colossusBestK: Math.floor(a.social.col.best / 1000),
  };
}

/** Initial building rows: the furnace plus every plot from content (unbuilt except the starters). */
export function initialBuildings(): BuildingRow[] {
  const rows: BuildingRow[] = [
    {
      slot: 'furnace',
      kind: 'furnace',
      x: HX,
      y: HY,
      lvl: 1,
      built: true,
      buildEndsAt: null,
      buildToLvl: null,
      buildTotalMs: null,
      buildFirst: false,
    },
  ];
  for (const p of CITY_PLOTS)
    rows.push({
      slot: p.id,
      kind: p.kind,
      x: HX + p.dx,
      y: HY + p.dy,
      lvl: p.unlockQ === null ? 1 : 0,
      built: p.unlockQ === null,
      buildEndsAt: null,
      buildToLvl: null,
      buildTotalMs: null,
      buildFirst: false,
    });
  return rows;
}

export const PLOT_DEFS = new Map(CITY_PLOTS.map((p) => [p.id, p]));
