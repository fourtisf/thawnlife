/**
 * City economy rules shared by client (optimistic display) and server (authority).
 *
 * `formula.*` are the prototype's closed-form curves; the GAME_DATA tables were generated from
 * them and the unit tests assert they still agree. Runtime code reads the tables (live-ops can
 * retune them in packages/content) and applies the active pacing profile on top.
 */
import { CITY, GAME_DATA, type BuildingKindOther, type Pacing, type ResearchId } from '@thawline/content';
import { clamp } from '../math';

export type BuildingKind = 'furnace' | BuildingKindOther;
export interface Cost {
  w: number;
  c: number;
  m: number;
}

/** Prototype `scaleCost`: a non-furnace building's cost to go from level L to L+1. */
const protoScaleCost = (base: { w: number; c: number }, L: number): Cost => ({
  w: Math.round(base.w * Math.pow(1.65, L)),
  c: Math.round(Math.max(10, base.c) * Math.pow(1.65, L)),
  m: L >= 2 ? Math.round(15 * Math.pow(1.6, L - 2)) : 0,
});
/** Prototype `BDEF.furnace.cost`: the Furnace's cost to go from level L to L+1. */
const protoFurnaceCost = (L: number): Cost => ({
  w: Math.round(40 * Math.pow(1.72, L - 1)),
  c: Math.round(15 * Math.pow(1.78, L - 1)),
  m: L >= 3 ? Math.round(20 * Math.pow(1.6, L - 3)) : 0,
});
/** The first upgrade (L → L+1) on the endgame curve. */
const END_L = CITY.endgame.fromLvl;
/** An endgame upgrade's cost: the last prototype step's cost grown by `growth` a level. */
const endgameCost = (last: Cost, L: number, growth: number): Cost => {
  const k = Math.pow(growth, L - END_L + 1);
  return { w: Math.round(last.w * k), c: Math.round(last.c * k), m: Math.round(last.m * k) };
};

/** Prototype curves (BDEF / scaleCost / upT / resCost / resTime …); past Lv.15 the endgame curve. */
export const formula = {
  /** Non-furnace building cost to go from level L to L+1 (L = current level, 0 = unbuilt). */
  scaleCost(base: { w: number; c: number }, L: number): Cost {
    return L >= END_L
      ? endgameCost(protoScaleCost(base, END_L - 1), L, CITY.endgame.costGrowth)
      : protoScaleCost(base, L);
  },
  /** Non-furnace upgrade seconds from level L. */
  upT: (L: number): number => Math.round(10 * Math.pow(L + 1, 1.6)),
  /** Furnace upgrade cost from level L. */
  furnaceCost(L: number): Cost {
    return L >= END_L
      ? endgameCost(protoFurnaceCost(END_L - 1), L, CITY.endgame.furnaceCostGrowth)
      : protoFurnaceCost(L);
  },
  /** Furnace upgrade seconds to reach level `toLvl`. */
  furnaceTime: (toLvl: number): number => Math.round(15 * Math.pow(toLvl, 1.7)),
  researchCost: (L: number): Cost => ({
    w: Math.round(70 * L * L),
    c: Math.round(30 * L * L),
    m: Math.round(15 * L),
  }),
  researchTime: (L: number, labLvl: number): number =>
    Math.round((25 * Math.pow(L, 1.5)) / (1 + CITY.research.labSpeedPerLvl * labLvl)),
  /** Furnace fuel tank at level L. */
  fuelMax: (L: number): number => 20 + 10 * L,
  /** Seconds a sick survivor needs to recover (infirmary level 0 = none). */
  healTime: (infLvl: number): number =>
    infLvl > 0
      ? Math.max(
          CITY.infirmary.minSec,
          Math.round(CITY.infirmary.baseSec / (1 + CITY.infirmary.perLvl * infLvl)),
        )
      : CITY.infirmary.noInfirmarySec,
  /** Gems to finish a timer instantly. */
  speedUpGems: (remainingSec: number): number =>
    Math.max(1, Math.ceil(remainingSec / CITY.speedups.secPerGem)),
};

const FURNACE = GAME_DATA.buildings.furnace;
const OTHERS = GAME_DATA.buildings.others;
export const FURNACE_MAX_LEVEL = CITY.furnace.maxLevel;

/** Coal Shed: what the Furnace's coal tank is multiplied by (+5 % per level). */
export const coalShedMul = (lvl: number): number =>
  1 + CITY.coalshed.tankPerLvl * clamp(lvl, 0, FURNACE_MAX_LEVEL);

/** The Furnace's coal tank, with the Coal Shed's extra room. */
export const fuelMax = (furnaceLvl: number, shedLvl = 0): number =>
  Math.floor(GAME_DATA.meta.fuelTank[clamp(furnaceLvl, 1, FURNACE_MAX_LEVEL) - 1]! * coalShedMul(shedLvl));

/** Highest level a building may reach given the furnace level. */
export const buildingMaxLevel = (kind: BuildingKind, furnaceLvl: number): number =>
  kind === 'furnace' ? FURNACE_MAX_LEVEL : Math.min(FURNACE_MAX_LEVEL, furnaceLvl);

export interface UpgradeStep {
  toLvl: number;
  cost: Cost;
  /** Table seconds, before pacing and hero modifiers. */
  baseSeconds: number;
}

/** Cost/time of going from `curLvl` to `curLvl + 1`, or null at the table's end. */
export function upgradeStep(kind: BuildingKind, curLvl: number): UpgradeStep | null {
  if (kind === 'furnace') {
    const row = FURNACE.levels.find((r) => r.toLvl === curLvl + 1);
    return row
      ? { toLvl: row.toLvl, cost: { w: row.cost.w, c: row.cost.c, m: row.cost.m }, baseSeconds: row.seconds }
      : null;
  }
  const row = OTHERS[kind].upgrades.find((r) => r.toLvl === curLvl + 1);
  return row
    ? { toLvl: row.toLvl, cost: { w: row.cost.w, c: row.cost.c, m: row.cost.m }, baseSeconds: row.seconds }
    : null;
}

export interface TimerMods {
  /** Dax (Builder hero) equipped: construction & research −15%. */
  dax?: boolean;
  /** Workshop level (building and Furnace upgrades only). */
  workshopLvl?: number;
}
const DAX_MUL = 0.85;

/** Workshop: what an upgrade's time is multiplied by (−2 % per level). */
export const workshopTimeMul = (lvl: number): number =>
  1 - CITY.workshop.buildTimePerLvl * clamp(lvl, 0, FURNACE_MAX_LEVEL);

/** Upgrade duration in seconds with pacing applied. */
export function upgradeSeconds(
  kind: BuildingKind,
  curLvl: number,
  pacing: Pacing,
  mods: TimerMods = {},
): number {
  const step = upgradeStep(kind, curLvl);
  if (!step) return 0;
  const mult = pacing.buildTimeMultByLevel[step.toLvl] ?? pacing.buildTimeMultByLevel.at(-1) ?? 1;
  return Math.round(
    step.baseSeconds * mult * (mods.dax ? DAX_MUL : 1) * workshopTimeMul(mods.workshopLvl ?? 0),
  );
}

/** First construction after paying a plot (prototype: a flat 6 s, Dax −15%). */
export const firstBuildSeconds = (mods: TimerMods = {}): number =>
  CITY.furnace.firstBuildSec * (mods.dax ? DAX_MUL : 1);

/** Price of a plot (= the Lv.0 → Lv.1 row). */
export const plotCost = (kind: BuildingKindOther): Cost => upgradeStep(kind, 0)!.cost;

export interface ResearchStep {
  toLvl: number;
  cost: Cost;
  baseSecondsAtLab0: number;
}
export function researchStep(id: ResearchId, curLvl: number): ResearchStep | null {
  const def = GAME_DATA.research[id];
  const row = def.levels.find((r) => r.lvl === curLvl + 1);
  return row
    ? {
        toLvl: row.lvl,
        cost: { w: row.cost.w, c: row.cost.c, m: row.cost.m },
        baseSecondsAtLab0: row.secondsAtLab0,
      }
    : null;
}
export function researchSeconds(
  id: ResearchId,
  curLvl: number,
  labLvl: number,
  mods: TimerMods = {},
): number {
  const step = researchStep(id, curLvl);
  if (!step) return 0;
  const t = Math.round(step.baseSecondsAtLab0 / (1 + CITY.research.labSpeedPerLvl * labLvl));
  return t * (mods.dax ? DAX_MUL : 1);
}

export const canAfford = (have: Cost, c: Cost): boolean => have.w >= c.w && have.c >= c.c && have.m >= c.m;

/** Furnace levels that each add a builder for free (on top of the Second Builder and VIP 3). */
export const FURNACE_BUILDER_LVLS = [4, 8, 12, 15] as const;

/** Builders the Furnace level has earned. */
export const furnaceBuilders = (furnaceLvl: number): number =>
  FURNACE_BUILDER_LVLS.filter((l) => furnaceLvl >= l).length;

/** Builders available: one to start, the Second Builder, one at VIP 3, and the Furnace's. */
export const buildersMax = (vipLvl: number, secondBuilder: boolean, furnaceLvl: number): number =>
  1 + (vipLvl >= 3 ? 1 : 0) + (secondBuilder ? 1 : 0) + furnaceBuilders(furnaceLvl);

export const vipLevel = (points: number): number => {
  const T = GAME_DATA.economy.vipThresholds;
  let l = 0;
  for (let i = 0; i < T.length; i++) if (points >= T[i]!) l = i;
  return l;
};

/** Free-finish window for timers, seconds. */
export const freeFinishSec = (vipLvl: number): number =>
  vipLvl >= 2 ? CITY.speedups.vip2FreeSec : CITY.speedups.freeSec;

// ---------------------------------------------------------------- laws, hope, production

export type LawId = (typeof GAME_DATA.laws)[number]['id'];
export const LAWS = GAME_DATA.laws;
export const lawDef = (id: string) => LAWS.find((l) => l.id === id);

/** A law can be signed if not already in force and its excluding partner is not in force. */
export function lawBlockedBy(id: string, inForce: ReadonlySet<string>): string | null {
  const l = lawDef(id);
  if (!l) return null;
  const x = 'x' in l ? (l.x as string | undefined) : undefined;
  return x && inForce.has(x) ? x : null;
}

export const hopeMul = (hope: number): number =>
  CITY.hope.prodMin + CITY.hope.prodRange * (clamp(hope, 0, 100) / 100);

export interface HopeInputs {
  laws: ReadonlySet<string>;
  survivors: number;
  cheerful: number;
  sick: number;
  beds: number;
  fuel: number;
  meat: number;
  storm: boolean;
  overdrive: boolean;
  /** Story chapter bonus (prototype `storyHope`). */
  storyHope: number;
  /** Lantern Hall level. */
  hallLvl?: number;
}

/** Lantern Hall: the Hope it adds (+1 per level). */
export const hallHope = (lvl: number): number => CITY.hall.hopePerLvl * clamp(lvl, 0, FURNACE_MAX_LEVEL);

export function hopeTarget(i: HopeInputs): number {
  const H = CITY.hope;
  let t = H.base + i.storyHope + hallHope(i.hallLvl ?? 0);
  for (const l of LAWS) if (i.laws.has(l.id)) t += l.hope;
  t += i.cheerful * H.cheerful;
  if (i.fuel <= 0) t += H.fireOut;
  if (i.meat <= 0 && i.survivors) t += H.noMeat;
  if (i.survivors) t += (i.sick / i.survivors) * H.sickShare;
  if (i.storm) t += H.storm;
  if (i.survivors > i.beds) t += H.overcrowded;
  if (i.overdrive) t += H.overdrive;
  return clamp(t, 0, 100);
}
/** Hope moves toward its target by at most `driftPerSec` each whole second. */
export const hopeStep = (hope: number, target: number): number =>
  hope + Math.sign(target - hope) * Math.min(Math.abs(target - hope), CITY.hope.driftPerSec);

export interface ProdMulInputs {
  monthlyCard: boolean;
  vipLvl: number;
  sawsLvl: number;
  laws: ReadonlySet<string>;
  hope: number;
  lighthouseSet: boolean;
  pumpStory: boolean;
  allianceHearthLvl: number;
}
/** Production multiplier for Sawmill / Drill / Lodge (prototype `prodMul`). */
export function prodMul(i: ProdMulInputs): number {
  const P = CITY.production;
  const vip = i.vipLvl >= 6 ? P.vip6Bonus : i.vipLvl >= 1 ? P.vip1Bonus : 0;
  const law =
    (i.laws.has('shifts') ? P.shiftsLawMul : 1) *
    (i.laws.has('festival') ? P.festivalLawMul : 1) *
    hopeMul(i.hope) *
    (i.lighthouseSet ? P.lighthouseSetMul : 1);
  return (
    (i.monthlyCard ? P.monthlyCardMul : 1) *
    (1 + vip) *
    (1 + P.sawsPerLvl * i.sawsLvl) *
    law *
    (i.pumpStory ? P.pumpStoryMul : 1) *
    (1 + P.allianceHearthPerLvl * i.allianceHearthLvl)
  );
}

export interface ProducerState {
  lvl: number;
  /** Built and not frozen. */
  active: boolean;
}
export interface Rates {
  w: number;
  c: number;
  m: number;
}
/** Resources per second from buildings. */
export function productionRates(
  p: { sawmill: ProducerState; drill: ProducerState; hunter: ProducerState },
  mul: number,
): Rates {
  const P = CITY.production;
  return {
    w: p.sawmill.active ? P.sawmillPerSecPerLvl * p.sawmill.lvl * mul : 0,
    c: p.drill.active ? P.drillPerSecPerLvl * p.drill.lvl * mul : 0,
    m: p.hunter.active ? P.hunterPerSecPerLvl * p.hunter.lvl * mul : 0,
  };
}

/** Beds (prototype `survCap`). */
export const survivorBeds = (shelterLvl: number, tentsLaw: boolean): number =>
  CITY.survivors.bedsBase +
  CITY.survivors.bedsPerShelterLvl * shelterLvl +
  (tentsLaw ? CITY.survivors.tentsLawBeds : 0);

/** Cookhouse: what the town's meat use is multiplied by (−3 % per level). */
export const cookhouseEatMul = (lvl: number): number =>
  1 - CITY.cookhouse.eatLessPerLvl * clamp(lvl, 0, FURNACE_MAX_LEVEL);

/** Meat eaten per second by the town. */
export const meatPerSec = (survivors: number, frugal: number, thinSoup: boolean, cookhouseLvl = 0): number =>
  (((survivors - frugal * (1 - CITY.survivors.frugalEat)) * (thinSoup ? CITY.survivors.soupEatMul : 1)) /
    CITY.survivors.eatEverySec) *
  cookhouseEatMul(cookhouseLvl);

/** Storehouse: the share of wood, coal and meat raiders cannot take (4 % per level). */
export const storehouseSafe = (lvl: number): number =>
  CITY.storehouse.safePerLvl * clamp(lvl, 0, FURNACE_MAX_LEVEL);

/** What raiders can reach of a stock, with the Storehouse's share kept back. */
export function raidableStock(stock: { w: number; c: number; m: number }, storehouseLvl: number) {
  const k = 1 - storehouseSafe(storehouseLvl);
  return { w: Math.floor(stock.w * k), c: Math.floor(stock.c * k), m: Math.floor(stock.m * k) };
}

/**
 * Buildings that stand in the cold: the Furnace, the watchtowers and the town wall (the Palisade,
 * whose gate is out at the edge of town) never freeze.
 */
export const neverFreezes = (kind: string): boolean =>
  kind === 'furnace' || kind === 'tower' || kind === 'palisade';

/** Whether a plot must stand on warm ground to be built. The wall's gate is built in the snow. */
export const needsWarmLand = (kind: string): boolean => kind !== 'palisade';

/** Whether a plot is open to build: its quest is reached and, for the later buildings, the Furnace. */
export const plotOpen = (
  p: { unlockQ: number | null; unlockF?: number },
  questIdx: number,
  furnaceLvl: number,
): boolean => p.unlockQ !== null && questIdx >= p.unlockQ && furnaceLvl >= (p.unlockF ?? 0);

export interface BurnMods {
  overdrive: boolean;
  oren: boolean;
  alloyLvl: number;
  hearthLaw: boolean;
}
/** Seconds of game time per unit of fuel burned. */
export function secondsPerFuel(m: BurnMods): number {
  const F = CITY.furnace;
  const rate =
    (m.overdrive ? F.overdriveBurnMul : 1) *
    (m.oren ? F.orenBurnMul : 1) *
    (1 - F.alloyResearchPerLvl * m.alloyLvl) *
    (m.hearthLaw ? F.hearthLawMul : 1);
  return F.burnIntervalSec / rate;
}

/** Pack capacity (prototype `S.cap`). */
export const carryCap = (packLvl: number, starterPack: boolean): number =>
  CITY.gather.carryBase +
  CITY.gather.carryPerPack * packLvl +
  (starterPack ? CITY.gather.carryStarterBonus : 0);

/** Gather speed multiplier (shorter swing). */
export const gatherMul = (axesLvl: number, bram: boolean, pineSkin: boolean): number =>
  (1 + CITY.gather.axesPerLvl * axesLvl) *
  (bram ? CITY.gather.bramMul : 1) *
  (pineSkin ? CITY.gather.pineSkinMul : 1);

/** Free pylons allowed (furnace level / 2) and their price. */
export const pylonLimit = (furnaceLvl: number): number => Math.floor(furnaceLvl / 2);
export const pylonCost = (placed: number): Cost => ({
  w: CITY.pylon.costWood * (placed + 1),
  c: CITY.pylon.costCoal * (placed + 1),
  m: 0,
});

/** Storm rewards (prototype `endStorm`). */
export function stormReward(level: number, passPremium: boolean) {
  const r = CITY.blizzard.reward;
  return {
    w: r.woodBase + r.woodPerLvl * level,
    c: r.coalBase + r.coalPerLvl * level,
    g: r.gemsBase + r.gemsPerLvl * level + (passPremium ? r.passPremiumGems : 0),
    s5: r.s5,
  };
}

/** Storm duration with pacing (prototype `startStorm`: 42 + 5·L). */
export const stormDurationSec = (level: number, pacing: Pacing): number =>
  pacing.blizzardDurationSec.base + pacing.blizzardDurationSec.perLevel * level;

/** Offline earnings window and efficiency. */
export function offlineWindow(vipLvl: number): { capSec: number; efficiency: number } {
  const O = CITY.offline;
  return vipLvl >= 5
    ? { capSec: O.vip5CapSec, efficiency: O.vip5Efficiency }
    : { capSec: O.capSec, efficiency: O.efficiency };
}
