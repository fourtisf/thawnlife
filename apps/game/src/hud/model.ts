/**
 * Pure HUD view-model helpers derived from the simulation (prototype updHUD maths, `power`,
 * `guideTarget`, quest progress text, BDEF `eff` strings). No DOM: unit-tested headless.
 */
import { CITY, GAME_DATA, QUEST_BINDINGS, dataText, t, type I18nKey } from '@thawline/content';
import {
  C,
  type PowerBreakdown,
  D2,
  HX,
  HY,
  clamp,
  formula,
  fuelMax,
  furnaceRadiusTiles,
  hopeMul,
  hopeTarget,
  prodMul,
  pylonRadiusTiles,
  type ActiveOffer,
} from '@thawline/shared';
import type { City } from '../sim/city';
import { colossusIn, colossusLeft } from '../sim/colossus';
import { hopeInputs } from '../sim/systems';
import { cityPowerBreakdown, worldPerks } from '../sim/world';
import type { Building } from '../sim/types';
import { canSkipQuest } from '../sim/quests-extra';
import { fmtDec, fmtN, fmtT } from './format';
import { productName } from './shop-model';

export interface Point {
  x: number;
  y: number;
}
export interface Locate extends Point {
  /** Game time (City.time) until which the arrow points here. */
  until: number;
}

/** 0 at noon … 1 at midnight (prototype `nightAmt`). */
export const nightAmt = (day: number): number => (1 - Math.cos(day * Math.PI * 2)) / 2;

export function dayPhaseKey(day: number): I18nKey {
  const n = nightAmt(day);
  return n < 0.25
    ? 'hud.phase.day'
    : n < 0.6
      ? day < 0.5
        ? 'hud.phase.dusk'
        : 'hud.phase.dawn'
      : 'hud.phase.night';
}

/** Displayed town temperature in °C (prototype updHUD). */
export function temperature(c: City): number {
  const storm = c.bliz.state === 'storm';
  return c.fuel > 0
    ? 2 + c.furnace.lvl * 4 + (c.overdrive > 0 ? 8 : 0) - (storm ? 16 : 0)
    : storm
      ? -34
      : -21;
}

/** Chief power and its breakdown (shared `chiefPower`, the prototype's `power` and profile bars). */
export const powerBreakdown = (c: City): PowerBreakdown => cityPowerBreakdown(c);

/** Chief power (prototype `power`). */
export const power = (c: City): number => powerBreakdown(c).total;

/** What a building does besides levelling up: the second button by its name and in its panel. */
export type BuildingAct = 'recruit' | 'heal' | 'heroes' | 'research' | 'fish';

/**
 * The army buildings recruit (War Camp, Training Ground, Barracks all open the troop screen), the
 * Medic Tent heals, the Hero Hall opens the heroes, the Lab researches and the fishing hut fishes.
 */
export function buildingAct(kind: string): BuildingAct | null {
  switch (kind) {
    case 'camp':
    case 'yard':
    case 'barracks':
      return 'recruit';
    case 'medtent':
      return 'heal';
    case 'herohall':
      return 'heroes';
    case 'lab':
      return 'research';
    case 'fish':
      return 'fish';
    default:
      return null;
  }
}

/** The action a building offers right now: army buildings need to stand built first. */
export function buildingActNow(b: Pick<Building, 'kind' | 'built'>): BuildingAct | null {
  const a = buildingAct(b.kind);
  return a && (b.built || a === 'research' || a === 'fish') ? a : null;
}

/** Building whose context button shows when the Chief stands near it (prototype ctxB). */
export function contextBuilding(c: City): Building | null {
  const P = c.P;
  let best: Building | null = null;
  let bd = 1e12;
  for (const b of Object.values(c.B)) {
    if (!b.built && !b.build) continue;
    const rad = b.kind === 'furnace' ? 175 : Math.max(95, b.fw * 0.75 + 45);
    const d = D2(P.x, P.y, b.x, b.y - 10);
    if (d < rad * rad && d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}

export const cityProdMul = (c: City): number =>
  prodMul({
    monthlyCard: c.monthly,
    vipLvl: c.vipLv(),
    sawsLvl: c.res.saws,
    laws: c.laws,
    hope: c.hope,
    lighthouseSet: worldPerks(c).lighthouseSet,
    pumpStory: worldPerks(c).pumpStory,
    allianceHearthLvl: c.allyTech().hearth,
  });

export const cityHopeTarget = (c: City): number => hopeTarget(hopeInputs(c));
export const cityHopeMul = (c: City): number => hopeMul(c.hope);

/** War Camp troop tier unlocked at a camp level (prototype `tierMax`). */
const tierMax = (L: number): number => (L >= 9 ? 4 : L >= 6 ? 3 : L >= 3 ? 2 : L >= 1 ? 1 : 0);

/** Effect line for a building at level L (prototype BDEF[kind].eff). */
export function buildingEffect(c: City, kind: string, L: number): string {
  const P = CITY.production;
  const perMin = (perSec: number) => Math.round(Math.round(perSec * 60) * L * cityProdMul(c));
  switch (kind) {
    case 'furnace':
      return t('city.eff.furnace', {
        r: Math.round(furnaceRadiusTiles(L) * C),
        p: L,
        f: fuelMax(L, c.kindLvl('coalshed', false)),
      });
    case 'sawmill':
      return t('city.eff.sawmill', { n: perMin(P.sawmillPerSecPerLvl) });
    case 'hunter':
      return t('city.eff.hunter', { n: perMin(P.hunterPerSecPerLvl) });
    case 'drill':
      return t('city.eff.drill', { n: perMin(P.drillPerSecPerLvl) });
    case 'shelter':
      return t('city.eff.shelter', { n: CITY.survivors.bedsPerShelterLvl * L });
    case 'fish':
      return t('city.eff.fish', { bait: 8 + 2 * L, rare: 15 * (L - 1) });
    case 'camp':
      return t('city.eff.camp', { n: 40 + 20 * L, tier: tierMax(L), spd: 8 * (L - 1) });
    case 'tower':
      return t('city.eff.tower', {
        dmg: CITY.towers.dmgBase + L + c.res.arrows,
        r: CITY.towers.rangeBase + CITY.towers.rangePerLvl * L,
      });
    case 'pylon':
      return t('city.eff.pylon', { r: Math.round(pylonRadiusTiles(L, c.res.pipes) * C), p: L + 1 });
    case 'lab':
      return t('city.eff.lab', { n: Math.round(CITY.research.labSpeedPerLvl * 100 * L), lvl: L });
    case 'infirmary':
      return t('city.eff.infirmary', { n: formula.healTime(L) });
    case 'workshop':
      return t('city.eff.workshop', { n: Math.round(CITY.workshop.buildTimePerLvl * 100 * L) });
    case 'storehouse':
      return t('city.eff.storehouse', { n: Math.round(CITY.storehouse.safePerLvl * 100 * L) });
    case 'cookhouse':
      return t('city.eff.cookhouse', { n: Math.round(CITY.cookhouse.eatLessPerLvl * 100 * L) });
    case 'yard':
      return t('city.eff.yard', { n: Math.round(CITY.yard.trainTimePerLvl * 100 * L) });
    case 'coalshed':
      return t('city.eff.coalshed', { n: Math.round(CITY.coalshed.tankPerLvl * 100 * L) });
    case 'wagon':
      return t('city.eff.wagon', { n: Math.round(CITY.wagon.gatherPerLvl * 100 * L) });
    case 'hall':
      return t('city.eff.hall', { n: CITY.hall.hopePerLvl * L });
    case 'barracks':
      return t('city.eff.barracks', { n: CITY.barracks.marchPerLvl * L });
    case 'herohall':
      return t('city.eff.herohall', { n: Math.round(CITY.herohall.tomesLessPerLvl * 100 * L) });
    case 'palisade':
      return t('city.eff.palisade', { n: Math.round(CITY.palisade.defPerLvl * 100 * L) });
    case 'medtent':
      return t('city.eff.medtent', { n: Math.round(CITY.medtent.healLessPerLvl * 100 * L) });
    case 'petlodge':
      return t('city.eff.petlodge', { n: Math.round(CITY.petlodge.cooldownLessPerLvl * 100 * L) });
    case 'outpost':
      return t('city.eff.outpost', { n: Math.round(CITY.outpost.lootPerLvl * 100 * L) });
    default:
      return '';
  }
}

// ------------------------------------------------------------------ quests & guide

export interface QuestView {
  /** "3 / 43" or "✓" when the list is finished. */
  num: string;
  text: string;
  /** Progress bar 0..100. */
  pct: number;
  prog: string;
  hint: string;
  reward: (typeof GAME_DATA.quests)[number]['reward'] | null;
  /** The quest measures a system that is not in this build: offer Skip. */
  skippable: boolean;
}

export function questView(c: City): QuestView {
  const q = GAME_DATA.quests[c.quest];
  const total = GAME_DATA.quests.length;
  if (!q) {
    const p = c.pct();
    return {
      num: '✓',
      text: t('city.quest.allDone'),
      pct: p,
      prog: fmtDec(p, 1) + '%',
      hint: '',
      reward: null,
      skippable: false,
    };
  }
  const v = clamp(c.questValue(), 0, q.target);
  const suffix = q.text.includes('%') ? '%' : q.text.includes('150K') ? 'K' : '';
  const skippable = canSkipQuest(c);
  const hint = skippable
    ? t('city.quest.laterHint')
    : dataText.questHint(c.quest) || t('hud.quest.followArrow');
  return {
    num: `${c.quest + 1} / ${total}`,
    text: dataText.questText(c.quest),
    pct: (v / q.target) * 100,
    prog: `${v} / ${q.target}${suffix}`,
    hint,
    reward: q.reward,
    skippable,
  };
}

const nearestOf = <T extends Point>(c: City, arr: readonly T[], f: (o: T) => boolean): Point | null => {
  let best: T | null = null;
  let bd = 1e12;
  for (const o of arr) {
    if (!f(o)) continue;
    const d = D2(c.P.x, c.P.y, o.x, o.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best ? { x: best.x, y: best.y - 24 } : null;
};

const FURNACE_TGT: Point = { x: HX, y: HY + 40 };

/** Where the guide arrow points (prototype `guideTarget` + each quest's `tgt`). */
export function guideTarget(c: City, locate: Locate | null): Point | null {
  if (locate && c.time < locate.until) return { x: locate.x, y: locate.y };
  const col = c.col.actor;
  if (col && D2(c.P.x, c.P.y, col.x, col.y) > 260 * 260) return { x: col.x, y: col.y - 60 };
  if (c.qDone) return null;
  const b = QUEST_BINDINGS[c.quest];
  if (!b || !GAME_DATA.quests[c.quest]) return null;
  const m = b.metric;
  if (m.m === 'stat' && m.key === 'wood') {
    if (c.carry.length >= 8) {
      const z = c.feedZone();
      return { x: z.x, y: z.y };
    }
    return nearestOf(c, c.trees, (o) => c.treeReady(o));
  }
  if (m.m === 'stat' && m.key === 'fed') {
    if (c.carry.includes('coal')) {
      const z = c.feedZone();
      return { x: z.x, y: z.y };
    }
    return nearestOf(c, c.coals, (o) => c.coalReady(o));
  }
  if (m.m === 'stat' && m.key === 'rescued') return nearestOf(c, c.ices, (o) => !o.done);
  if (m.m === 'hasHero') return { x: c.pod.x, y: c.pod.y - 30 };
  if (m.m === 'stat' && m.key === 'deep') {
    const d = c.deeps
      .filter((z) => !z.done)
      .sort((a, z) => a.need - z.need || D2(a.x, a.y, HX, HY) - D2(z.x, z.y, HX, HY))[0];
    return d ? { x: d.x, y: d.y } : null;
  }
  if (!b.target) return null;
  if (b.target === 'furnace') return { ...FURNACE_TGT };
  const tb = c.B[b.target];
  if (!tb) return null;
  return { x: tb.x, y: tb.y - (b.target === 'fishhut' ? 30 : 20) };
}

// ------------------------------------------------------------------ top row fit (wide screens)

/** Space kept between the top-centre column and the corner panels (px). */
export const TOP_GAP = 12;
/**
 * Where the storm pill goes: centred on the top row (`row`); there with the rates on the resource
 * pills hidden (`compact`); or dropped under the pills when even that row is too full (`drop`).
 */
export type TopMode = 'row' | 'compact' | 'drop';
export function topMode(b: {
  /** Viewport width. */
  w: number;
  /** Right edge of the top-left panels. */
  left: number;
  /** Left edge of the resource pills, with and without their rates. */
  pills: number;
  compactPills: number;
  /** Width of the storm pill. */
  storm: number;
}): TopMode {
  const fits = (edge: number) =>
    b.w / 2 - b.storm / 2 >= b.left + TOP_GAP && b.w / 2 + b.storm / 2 <= edge - TOP_GAP;
  return fits(b.pills) ? 'row' : fits(b.compactPills) ? 'compact' : 'drop';
}
/** Centre of the dropped column: the screen's middle, nudged clear of the left panels and the right rail. */
export const topAxis = (w: number, left: number, rail: number, storm: number): number =>
  clamp(w / 2, left + TOP_GAP + storm / 2, Math.max(left + TOP_GAP + storm / 2, rail - TOP_GAP - storm / 2));
/** Widest the timer chips may wrap around `axis` without running under the side panels. */
export const topChipsWidth = (axis: number, left: number, rail: number): number =>
  2 * Math.max(0, Math.min(axis - left - TOP_GAP, rail - TOP_GAP - axis));

/** Timer chip label for the top row (prototype renderTrow). */
export interface TimerChip {
  key: string;
  cls: string;
  label: string;
  time: string;
}
/** `offer`: the offer on screen (M7), its chip opens the pop-up (prototype `renderTrow`). */
export function timerChips(c: City, max: number, offer: ActiveOffer | null = null): TimerChip[] {
  const out: TimerChip[] = [];
  const now = c.now();
  // a raid on its way to my city comes first (prototype `updRaids` warning chip)
  const raid = c.pvp.incoming[0];
  if (raid)
    out.push({
      key: 'raid',
      cls: 'raid',
      label: t('pvp.chip'),
      time: fmtT(Math.max(0, raid.ta - now) / 1000),
    });
  for (const b of Object.values(c.B))
    if (b.build && !b.build.first)
      out.push({
        key: 'b:' + b.id,
        cls: '',
        label: `🔨 ${b.name}`,
        time: fmtT(Math.max(0, b.build.endAt - now) / 1000),
      });
  if (c.resQ) {
    const name = dataText.researchName(c.resQ.id) || c.resQ.id;
    out.push({
      key: 'res',
      cls: '',
      label: `🧪 ${name}`,
      time: fmtT(Math.max(0, c.resQ.endAt - now) / 1000),
    });
  }
  // Frost Colossus (M5): live with the clock and my damage, or the last two minutes before it
  const inS = colossusIn(c);
  if (c.col.actor)
    out.push({
      key: 'col',
      cls: 'col',
      label: t('col.chip'),
      time: `${fmtT(colossusLeft(c))} · ${fmtN(c.col.dmg)}`,
    });
  else if (inS !== null && inS > 0 && inS < 120 && c.quest >= CITY.colossus.startQuest)
    out.push({ key: 'events', cls: '', label: t('col.chipIn'), time: fmtT(inS) });
  if (offer && offer.until > now)
    out.push({
      key: 'offer',
      cls: 'offer',
      label: t('offer.chip', { name: productName(`offer.${offer.id}`) }),
      time: fmtT((offer.until - now) / 1000),
    });
  return out.slice(0, max);
}
