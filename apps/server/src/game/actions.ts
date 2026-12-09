/**
 * Player intents validated on the server (build, speed-up, research, laws, survivor jobs, quests).
 * Each throws `GameError` with a stable code when rejected; the caller ticks the city first.
 */
import { BUILDER_GEMS, CITY, GAME_DATA, QUEST_BINDINGS, type ResearchId } from '@thawline/content';
import {
  D2,
  HX,
  HY,
  buildersMax,
  buildingMaxLevel,
  firstBuildSeconds,
  formula,
  freeFinishSec,
  lawBlockedBy,
  lawDef,
  needsWarmLand,
  plotOpen,
  pylonCost,
  pylonLimit,
  questBase,
  questComplete,
  questLater,
  researchSeconds,
  researchStep,
  upgradeSeconds,
  upgradeStep,
  type BuildingKind,
} from '@thawline/shared';
import { GameError, badRequest, notFound } from '../errors';
import {
  building,
  isWarmAt,
  kindLvl,
  overActive,
  pacing,
  pylons,
  questView,
  refreshWarm,
  vipLv,
  PLOT_DEFS,
} from './model';
import { grant, spend, spendGems, spendItem } from './rewards';
import { finishTimers } from './tick';
import type { BuildingRow, CityAgg } from './types';
import { layoutFor } from './world';

const dax = (a: CityAgg) => ({ dax: a.army.leader === 'dax' });
const st2 = (a: CityAgg, k: string, n = 1) => {
  a.stats.st2 ??= {};
  a.stats.st2[k] = (a.stats.st2[k] ?? 0) + n;
};

export const busyBuilders = (a: CityAgg): number =>
  [...a.buildings.values()].filter((b) => b.buildEndsAt !== null && !b.buildFirst).length;
export const maxBuilders = (a: CityAgg): number => buildersMax(vipLv(a), a.meta.builder2, a.city.furnaceLvl);

function plotLand(a: CityAgg, b: BuildingRow): boolean {
  if (!needsWarmLand(b.kind)) return true;
  const def = PLOT_DEFS.get(b.slot);
  const fw = def?.fw ?? 60;
  return (
    isWarmAt(a, b.x, b.y - 6) && isWarmAt(a, b.x - fw / 2, b.y - 6) && isWarmAt(a, b.x + fw / 2, b.y - 6)
  );
}

/** Start a first construction (paid plot) or an upgrade. */
export function startBuild(a: CityAgg, slot: string, now: number): BuildingRow {
  const b = building(a, slot);
  if (!b) throw notFound('building_not_found');
  if (b.buildEndsAt !== null) throw new GameError('already_building');
  if (!b.built) {
    const def = PLOT_DEFS.get(slot);
    if (!def || def.unlockQ === null) throw new GameError('not_a_plot');
    if (a.quest.idx < def.unlockQ) throw new GameError('plot_locked');
    if (!plotOpen(def, a.quest.idx, a.city.furnaceLvl)) throw new GameError('furnace_level_required');
    if (!plotLand(a, b)) throw new GameError('plot_frozen');
    const base = GAME_DATA.buildings.others[def.kind as keyof typeof GAME_DATA.buildings.others].base;
    spend(a, { w: base.w, c: base.c, m: 0 });
    const t = Math.round(firstBuildSeconds(dax(a)) * 1000);
    Object.assign(b, { buildEndsAt: now + t, buildToLvl: 1, buildTotalMs: t, buildFirst: true });
  } else {
    if (b.lvl >= buildingMaxLevel(b.kind as BuildingKind, a.city.furnaceLvl))
      throw new GameError(b.kind === 'furnace' ? 'max_level' : 'furnace_level_required');
    const step = upgradeStep(b.kind as BuildingKind, b.lvl);
    if (!step) throw new GameError('max_level');
    if (busyBuilders(a) >= maxBuilders(a)) throw new GameError('builders_busy');
    spend(a, step.cost);
    const t =
      upgradeSeconds(b.kind as BuildingKind, b.lvl, pacing(a), {
        ...dax(a),
        workshopLvl: kindLvl(a, 'workshop'),
      }) * 1000;
    Object.assign(b, { buildEndsAt: now + t, buildToLvl: b.lvl + 1, buildTotalMs: t, buildFirst: false });
  }
  a.dirtyBuildings.add(slot);
  return b;
}

/** Place a free Heat Pylon at (x, y) (prototype `placePylon`). */
export function placePylon(a: CityAgg, x: number, y: number, now: number): BuildingRow {
  const PY = CITY.pylon;
  const free = pylons(a).filter((b) => b.slot !== 'pylonA');
  if (free.length >= pylonLimit(a.city.furnaceLvl)) throw new GameError('pylon_limit');
  if (!isWarmAt(a, x, y)) throw new GameError('pylon_needs_thaw');
  if (D2(x, y, HX, HY) < PY.minDistFurnace ** 2) throw new GameError('pylon_too_close_furnace');
  for (const b of a.buildings.values())
    if (
      (b.built || b.buildEndsAt !== null) &&
      b.slot !== 'furnace' &&
      D2(x, y, b.x, b.y) < (b.kind === 'pylon' ? PY.minDistPylon : PY.minDistBuilding) ** 2
    )
      throw new GameError('pylon_too_close');
  for (const r of layoutFor(a.seed).rocks)
    if (D2(x, y, r.x, r.y) < 40 ** 2) throw new GameError('pylon_blocked');
  spend(a, pylonCost(free.length));
  let i = 1;
  while (a.buildings.has('pyl' + i)) i++;
  const slot = 'pyl' + i;
  const t = Math.round(firstBuildSeconds(dax(a)) * 1000);
  const b: BuildingRow = {
    slot,
    kind: 'pylon',
    x: Math.round(x),
    y: Math.round(y),
    lvl: 0,
    built: false,
    buildEndsAt: now + t,
    buildToLvl: 1,
    buildTotalMs: t,
    buildFirst: true,
  };
  a.buildings.set(slot, b);
  a.dirtyBuildings.add(slot);
  return b;
}

export type SpeedKind = 'free' | 's5' | 's60' | 'gem';

/**
 * Speed up a building timer (`slot`), the research queue (`'research'`), or the troop training /
 * healing queue (`'train'` / `'heal'`).
 */
export function speedUp(a: CityAgg, slot: string, kind: SpeedKind, now: number): void {
  const S = CITY.speedups;
  let endsAt: number;
  let set: (v: number) => void;
  if (slot === 'train' || slot === 'heal') {
    const q = slot === 'train' ? a.army.trainQ : a.army.healQ;
    if (!q) throw new GameError('no_timer');
    endsAt = q.endAt;
    set = (v) => {
      q.endAt = v;
    };
  } else if (slot === 'research') {
    const q = a.resQ;
    if (!q) throw new GameError('no_timer');
    endsAt = q.endsAt;
    set = (v) => {
      q.endsAt = v;
      a.resQChanged = true;
    };
  } else {
    const b = building(a, slot);
    if (!b || b.buildEndsAt === null) throw new GameError('no_timer');
    endsAt = b.buildEndsAt;
    set = (v) => {
      b.buildEndsAt = v;
      a.dirtyBuildings.add(slot);
    };
  }
  const remain = Math.max(0, endsAt - now);
  if (kind === 'free') {
    if (remain > freeFinishSec(vipLv(a)) * 1000) throw new GameError('not_free_yet');
    set(now);
  } else if (kind === 's5') {
    spendItem(a, 'sp5', 1, 'speedup', slot);
    set(endsAt - S.s5Sec * 1000);
  } else if (kind === 's60') {
    spendItem(a, 'sp60', 1, 'speedup', slot);
    set(endsAt - S.s60Sec * 1000);
  } else {
    spendGems(a, formula.speedUpGems(remain / 1000), 'speedup', slot);
    set(now);
  }
  if (kind !== 'free') st2(a, 'speeds');
  finishTimers(a, now);
}

export function startResearch(a: CityAgg, techId: string, now: number): void {
  const def = GAME_DATA.research[techId as ResearchId];
  if (!def) throw badRequest('unknown_research');
  const lab = building(a, 'lab');
  if (!lab?.built) throw new GameError('lab_required');
  if (a.resQ) throw new GameError('already_researching');
  const cur = a.research[techId] ?? 0;
  if (cur + 1 > def.max) throw new GameError('max_level');
  if (cur + 1 > lab.lvl) throw new GameError('lab_level_required');
  const step = researchStep(techId as ResearchId, cur);
  if (!step) throw new GameError('max_level');
  spend(a, step.cost);
  const t = researchSeconds(techId as ResearchId, cur, lab.lvl, dax(a)) * 1000;
  a.resQ = { techId, toLvl: cur + 1, endsAt: now + t, totalMs: t };
  a.resQChanged = true;
}

export function signLaw(a: CityAgg, lawId: string, now: number): void {
  const l = lawDef(lawId);
  if (!l) throw badRequest('unknown_law');
  if (a.laws.has(lawId)) throw new GameError('law_in_force');
  if (lawBlockedBy(lawId, a.laws)) throw new GameError('law_blocked');
  if (a.city.lawCdUntil > now) throw new GameError('law_cooldown');
  a.laws.add(lawId);
  a.newLaws.add(lawId);
  a.city.lawCdUntil = now + pacing(a).lawCooldownSec * 1000;
  const H = CITY.hope;
  a.city.hope = Math.max(
    0,
    Math.min(100, a.city.hope + (l.hope > 0 ? H.lawSignBonusPos : H.lawSignBonusNeg)),
  );
}

export const JOBS = ['wood', 'coal'] as const;
export function setJob(a: CityAgg, idx: number, job: string): void {
  const s = a.survivors[idx];
  if (!s) throw notFound('survivor_not_found');
  if (!(JOBS as readonly string[]).includes(job)) throw badRequest('unknown_job');
  s.job = job;
  a.dirtySurvivors.add(idx);
}

/** Claim the current quest's reward once its metric is met (verified with server state). */
export function claimQuest(a: CityAgg, idx: number): Record<string, unknown> {
  if (idx !== a.quest.idx) throw new GameError('quest_not_current');
  const q = GAME_DATA.quests[idx];
  if (!q) throw new GameError('no_more_quests');
  if (!questComplete(questView(a), idx, a.quest.base)) throw new GameError('quest_incomplete');
  grant(a, q.reward, 'quest', String(idx));
  advanceQuest(a);
  return q.reward;
}

/** Skip a quest whose system ships in a later milestone (no reward). */
/** The Second Builder for gems (the same perk the store's `builder` product grants). */
export function buyBuilder(a: CityAgg): void {
  if (a.meta.builder2) throw new GameError('already_owned');
  spendGems(a, BUILDER_GEMS, 'builder2');
  a.meta.builder2 = true;
}

export function skipQuest(a: CityAgg, idx: number): void {
  if (idx !== a.quest.idx) throw new GameError('quest_not_current');
  const b = QUEST_BINDINGS[idx];
  if (!b || !questLater(b.metric)) throw new GameError('quest_not_skippable');
  advanceQuest(a);
}

function advanceQuest(a: CityAgg): void {
  a.quest.idx++;
  a.quest.base = questBase(questView(a), a.quest.idx);
}

/** Overdrive skill: 15 s of triple burn and a wider heat radius, then a cooldown. */
export function useOverdrive(a: CityAgg, now: number): number {
  const O = CITY.skills.over;
  if ((a.acc.overCd ?? 0) > now) throw new GameError('cooldown');
  if (a.city.fuel <= 0 && a.city.coal <= 0) throw new GameError('no_fuel');
  a.acc.over = now + O.duration * 1000;
  a.acc.overCd = now + O.cd * 1000;
  if (overActive(a, now)) refreshWarm(a, now);
  return a.acc.over;
}
