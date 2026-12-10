/**
 * Heroes, troops, battle, expedition, Chief level, gear, pets and skins: the prototype's formulas
 * (v0.7 `heroPow`, `rollHero`, `fight`, `trainTime`, `afkLoot`, `xpNeed`, `gearCost`…), ported
 * as pure functions. Tables come from GAME_DATA and coefficients from `ARMY` in
 * packages/content; the tests check both against the prototype's closed forms.
 */
import {
  ARMY,
  CITY,
  GAME_DATA,
  type BoostDef,
  type BoostId,
  type BoostKind,
  type GearSlotId,
  type HeroId,
  type HeroRarity,
  type HeroSkinDef,
  type HeroSkinId,
  type PetId,
  type SkinId,
  type SkinRarity,
  type TroopTypeId,
} from '@thawline/content';
import { clamp } from '../math';
import type { Rng } from '../rng';

// ------------------------------------------------------------------ heroes

export type {
  BoostId,
  BoostKind,
  HeroId,
  HeroRarity,
  HeroSkinId,
  TroopTypeId,
  GearSlotId,
  PetId,
  SkinId,
  SkinRarity,
};

export const HERO_IDS: readonly HeroId[] = ARMY.heroes.order;
export const heroRarity = (id: HeroId): HeroRarity => GAME_DATA.heroes[id].rar;
export const isHeroId = (id: string): id is HeroId => id in GAME_DATA.heroes;

const RARM = GAME_DATA.heroRules.rarityPowerMult;
const STAR_NEED = GAME_DATA.heroRules.starShardsNeeded;

/** Level cap at `stars` (prototype `lvCap`). */
export const heroLvCap = (stars: number): number =>
  ARMY.heroes.lvCap.base + ARMY.heroes.lvCap.perStar * stars;

/**
 * Hero power: the prototype's `heroPow` curve over level and stars, with a wider gap between
 * rarities (GAME_DATA `rarityPowerMult`) and each hero's own base (`ARMY.heroes.powBias`).
 */
export function heroPow(id: HeroId, lvl: number, stars: number): number {
  const P = ARMY.heroes.pow;
  return Math.round(
    P.base *
      RARM[heroRarity(id)] *
      ARMY.heroes.powBias[id] *
      (1 + P.lvl * (lvl - 1)) *
      (1 + P.star * (stars - 1)),
  );
}

/** Hero multiplier for ultimates and the leader bonus (prototype `heroMul`). */
export function heroMul(lvl: number, stars: number): number {
  const M = ARMY.heroes.mul;
  return (1 + M.lvl * (lvl - 1)) * (1 + M.star * (stars - 1));
}

/** Tomes to go from level `lvl` to `lvl + 1`. */
/** Tomes for the next hero level; the Hero Hall takes 3 % off per level (rounded up). */
export const levelUpTomes = (lvl: number, hallLv = 0): number =>
  Math.ceil(
    ARMY.heroes.tomesPerLevel *
      lvl *
      (1 - CITY.herohall.tomesLessPerLvl * clamp(hallLv, 0, CITY.furnace.maxLevel)) -
      1e-9,
  );

/** Shards to go from `stars` to `stars + 1` (prototype `STARNEED[hStar]`). */
export const starUpShards = (stars: number): number => STAR_NEED[stars] ?? Infinity;

/** Leader troop bonus (prototype `armyBon` hero term): attack share and health share. */
export function leaderBonus(id: HeroId | null, lvl: number, stars: number): { atk: number; hp: number } {
  if (!id) return { atk: 0, hp: 0 };
  const L = ARMY.heroes.leaderBonus;
  const h = L.rarity[heroRarity(id)] * L.atk * heroMul(lvl, stars);
  return { atk: h, hp: h * L.hpShare };
}

// ------------------------------------------------------------------ gacha

const G = GAME_DATA.heroRules.gacha;

/** Published recruit odds (store requirement: shown before every pull). */
export const GACHA_ODDS = {
  SSR: G.SSR,
  SR: G.SR,
  R: G.R,
  pity: G.pity,
  bannerShareOfSSR: G.bannerShareOfSSR,
  cost1: G.cost1,
  cost10: G.cost10,
  duplicateShards: ARMY.gacha.duplicateShards,
} as const;

export const recruitCost = (n: 1 | 10): number => (n === 1 ? G.cost1 : G.cost10);

/** The limited-banner SSR at `now` (prototype `bannerHero`, rotation from the pacing profile). */
export function bannerHero(now: number, rotationSec: number): HeroId {
  const cyc = ARMY.gacha.bannerCycle;
  return cyc[Math.floor(now / (rotationSec * 1000)) % cyc.length]!;
}

export const bannerEndsAt = (now: number, rotationSec: number): number => {
  const p = rotationSec * 1000;
  return (Math.floor(now / p) + 1) * p;
};

const poolOf = (rar: HeroRarity): HeroId[] => HERO_IDS.filter((h) => heroRarity(h) === rar);

/**
 * One roll (prototype `rollHero`): pity counts up and resets on any SSR; at `pity` the banner hero
 * is guaranteed. An SSR is the banner hero `bannerShareOfSSR` of the time, otherwise another SSR.
 */
export function rollHero(rng: Rng, pity: number, banner: HeroId): { id: HeroId; pity: number } {
  pity++;
  if (pity >= G.pity) return { id: banner, pity: 0 };
  const r = rng();
  if (r < G.SSR) {
    if (rng() < G.bannerShareOfSSR) return { id: banner, pity: 0 };
    const others = poolOf('SSR').filter((h) => h !== banner);
    return { id: others.length === 1 ? others[0]! : others[Math.floor(rng() * others.length)]!, pity: 0 };
  }
  const pool = poolOf(r < G.SSR + G.SR ? 'SR' : 'R');
  return { id: pool[Math.floor(rng() * pool.length)]!, pity };
}

// ------------------------------------------------------------------ troops

export type TroopType = TroopTypeId;
export const TROOP_TYPES: readonly TroopType[] = ['shield', 'lance', 'bow'];
export const TIERS = GAME_DATA.troops.tiers;
export const TIER_COUNT = TIERS.length;
const BEATS = Object.fromEntries(TROOP_TYPES.map((k) => [k, GAME_DATA.troops.types[k].beats])) as Record<
  TroopType,
  TroopType
>;
const BEATEN_BY = GAME_DATA.troops.beatenBy as Record<TroopType, TroopType>;

/** Troop counts by type, each an array by tier (0 = Recruit … 5 = Legend). */
export type Troops = Record<TroopType, number[]>;

/** One count per tier, all zero but the first. */
const tierRow = (first = 0): number[] => Array.from({ length: TIER_COUNT }, (_, i) => (i ? 0 : first));
export const emptyTroops = (): Troops => ({ shield: tierRow(), lance: tierRow(), bow: tierRow() });
export const cloneTroops = (t: Troops): Troops => ({
  shield: t.shield.slice(),
  lance: t.lance.slice(),
  bow: t.bow.slice(),
});
export const starterTroops = (): Troops => {
  const s = GAME_DATA.troops.rules.starterTroops;
  return { shield: tierRow(s.shield), lance: tierRow(s.lance), bow: tierRow(s.bow) };
};

/**
 * `t` with one count per tier for every type: saves made when there were fewer tiers are padded
 * with zeros, and holes or bad values read as 0.
 */
export function fitTroops(
  t: Partial<Record<TroopType, readonly (number | null)[]>> | null | undefined,
): Troops {
  const out = emptyTroops();
  for (const k of TROOP_TYPES) {
    const row = t?.[k];
    if (!Array.isArray(row)) continue;
    for (let i = 0; i < TIER_COUNT; i++) {
      const v = Number(row[i]);
      out[k][i] = Number.isFinite(v) && v > 0 ? v : 0;
    }
  }
  return out;
}

/** a += sign × b, floored at 0 (prototype `addT`). */
export function addTroops(a: Troops, b: Troops, sign = 1): Troops {
  for (const k of TROOP_TYPES)
    for (let t = 0; t < TIER_COUNT; t++) a[k][t] = Math.max(0, (a[k][t] ?? 0) + sign * (b[k][t] ?? 0));
  return a;
}
export const typeCount = (tr: Troops, k: TroopType): number => tr[k].reduce((x, y) => x + y, 0);
export const troopCount = (tr: Troops): number => TROOP_TYPES.reduce((a, k) => a + typeCount(tr, k), 0);
export const troopPow = (tr: Troops): number =>
  TROOP_TYPES.reduce((a, k) => a + tr[k].reduce((x, n, t) => x + n * TIERS[t]!.power, 0), 0);

/** Tiers unlocked at a camp level (prototype `tierMax`: a count, so tier index t needs t < it). */
export const tiersUnlocked = (campLv: number): number =>
  TIERS.filter((t) => campLv >= t.unlockCampLvl).length;
export const batchMax = (campLv: number): number =>
  ARMY.troops.batch.base + ARMY.troops.batch.perCamp * Math.max(1, campLv);
export const woundCap = (infirmaryLv: number): number =>
  ARMY.troops.woundCap.base + ARMY.troops.woundCap.perInfirmary * infirmaryLv;
/** Troops in one army (march); the Barracks add 30 per level. */
export const marchCap = (campLv: number, chiefLv: number, barracksLv = 0): number =>
  ARMY.troops.marchCap.base +
  ARMY.troops.marchCap.perCamp * Math.max(1, campLv) +
  ARMY.troops.marchCap.perChief * chiefLv +
  CITY.barracks.marchPerLvl * clamp(barracksLv, 0, CITY.furnace.maxLevel);

export interface Cost3 {
  w: number;
  c: number;
  m: number;
}
export function trainCost(tier: number, n: number): Cost3 {
  const c = TIERS[tier]!.cost;
  return { w: c.w * n, c: c.c * n, m: c.m * n };
}

/**
 * Promoting `n` troops from tier `from` to the next tier: the difference between the two tiers'
 * training costs (`ARMY.troops.promote.costShare` of it).
 */
export function promoteCost(from: number, n: number): Cost3 {
  const a = TIERS[from]!.cost;
  const b = TIERS[from + 1]!.cost;
  const k = ARMY.troops.promote.costShare * n;
  return {
    w: Math.max(0, Math.round((b.w - a.w) * k)),
    c: Math.max(0, Math.round((b.c - a.c) * k)),
    m: Math.max(0, Math.round((b.m - a.m) * k)),
  };
}

/**
 * Promotion seconds: like training, on the difference of the two tiers' times per troop
 * (`ARMY.troops.promote.timeShare` of it).
 */
export function promoteSeconds(
  from: number,
  n: number,
  campLv: number,
  drills: boolean,
  secsEach: readonly number[],
  yardLv = 0,
): number {
  const R = ARMY.troops;
  const each = Math.max(0, (secsEach[from + 1] ?? 0) - (secsEach[from] ?? 0)) * R.promote.timeShare;
  return Math.max(
    R.minTrainSec,
    ((n * each) / (1 + R.trainCampBonus * (Math.max(1, campLv) - 1)) / (drills ? R.drillsDivisor : 1)) *
      yardTrainMul(yardLv),
  );
}

/** Training Ground: what training time is multiplied by (−3 % per level). */
export const yardTrainMul = (lvl: number): number =>
  1 - CITY.yard.trainTimePerLvl * clamp(lvl, 0, CITY.furnace.maxLevel);

/**
 * Training seconds (prototype `trainTime`). `secsEach` is the pacing profile's per-tier time
 * (demo = the prototype's 1.2–4 s, production 6–40 s). `yardLv`: the Training Ground's level.
 */
export function trainSeconds(
  tier: number,
  n: number,
  campLv: number,
  drills: boolean,
  secsEach: readonly number[],
  yardLv = 0,
): number {
  const R = ARMY.troops;
  return Math.max(
    R.minTrainSec,
    ((n * secsEach[tier]!) /
      (1 + R.trainCampBonus * (Math.max(1, campLv) - 1)) /
      (drills ? R.drillsDivisor : 1)) *
      yardTrainMul(yardLv),
  );
}

/** Medic Tent: what healing's time and cost are multiplied by (−3 % per level). */
export const medtentHealMul = (lvl: number): number =>
  1 - CITY.medtent.healLessPerLvl * clamp(lvl, 0, CITY.furnace.maxLevel);

/** Healing every wounded troop (prototype `healCost`), with the Medic Tent's cut. */
export function healCost(wounded: Troops, medtentLv = 0): { cost: Cost3; n: number; seconds: number } {
  const H = ARMY.troops.heal;
  const mul = medtentHealMul(medtentLv);
  let w = 0;
  let m = 0;
  let n = 0;
  for (const k of TROOP_TYPES)
    for (let t = 0; t < TIER_COUNT; t++) {
      const v = wounded[k][t] ?? 0;
      n += v;
      w += v * TIERS[t]!.cost.w * H.costShare;
      m += v * TIERS[t]!.cost.m * H.costShare;
    }
  return {
    cost: { w: Math.round(w * mul), c: 0, m: Math.round(m * mul) },
    n,
    seconds: Math.max(H.minSec, n * H.secPerTroop * mul),
  };
}

// ------------------------------------------------------------------ battle

export interface Bonus {
  atk: number;
  hp: number;
}
type Agg = Record<TroopType, { a: number; h: number }>;

/** Per-type attack and health sums (prototype `agg`). */
export function aggregate(tr: Troops): Agg {
  const o = {} as Agg;
  for (const k of TROOP_TYPES) {
    o[k] = { a: 0, h: 0 };
    for (let t = 0; t < TIER_COUNT; t++) {
      o[k].a += (tr[k][t] ?? 0) * TIERS[t]!.atk;
      o[k].h += (tr[k][t] ?? 0) * TIERS[t]!.hp;
    }
  }
  return o;
}

export interface FightResult {
  win: boolean;
  /** Share of the attacker's troops lost. */
  lossA: number;
  /** Share of the defender's troops lost. */
  lossD: number;
  dA: number;
  dD: number;
  ratio: number;
}

/** Deterministic battle (GAME_DATA `battleModel`, prototype `fight`). `att` wins ties. */
export function fight(att: Troops, def: Troops, ab: Bonus, db: Bonus): FightResult {
  const B = ARMY.battle;
  const A = aggregate(att);
  const D = aggregate(def);
  const hA = TROOP_TYPES.reduce((s, k) => s + A[k].h, 0) * ab.hp;
  const hD = TROOP_TYPES.reduce((s, k) => s + D[k].h, 0) * db.hp;
  const sA = (k: TroopType) => (hA > 0 ? (A[k].h * ab.hp) / hA : 0);
  const sD = (k: TroopType) => (hD > 0 ? (D[k].h * db.hp) / hD : 0);
  const dA =
    TROOP_TYPES.reduce(
      (s, k) => s + A[k].a * (1 + B.counterBonus * sD(BEATS[k]) - B.counterPenalty * sD(BEATEN_BY[k])),
      0,
    ) * ab.atk;
  const dD =
    TROOP_TYPES.reduce(
      (s, k) => s + D[k].a * (1 + B.counterBonus * sA(BEATS[k]) - B.counterPenalty * sA(BEATEN_BY[k])),
      0,
    ) * db.atk;
  const tA = dA > 0 ? hD / dA : 1e9;
  const tD = dD > 0 ? hA / dD : 1e9;
  const win = tA <= tD;
  const lossA = win
    ? Math.min(B.maxWinnerLoss, (B.winnerLossFactor * tA) / Math.max(tD, 0.0001))
    : B.attackerLoserLoss;
  const lossD = win ? 1 : Math.min(B.maxWinnerLoss, (B.winnerLossFactor * tD) / Math.max(tA, 0.0001));
  return { win, lossA, lossD, dA, dD, ratio: tD / Math.max(tA, 1e-6) };
}

/** Remove `frac` of every stack from `tr` and return what was lost (prototype `cut`). */
export function cutTroops(tr: Troops, frac: number): Troops {
  const lost = emptyTroops();
  for (const k of TROOP_TYPES)
    for (let t = 0; t < TIER_COUNT; t++) {
      const n = Math.round((tr[k][t] ?? 0) * frac);
      lost[k][t] = Math.min(n, tr[k][t] ?? 0);
      tr[k][t] = (tr[k][t] ?? 0) - lost[k][t]!;
    }
  return lost;
}

/** The wounded share of `lost` that fits in `room` infirmary beds, best tiers first (prototype `toWounded`). */
export function woundedShare(lost: Troops, frac: number, room: number): Troops {
  const w = emptyTroops();
  room = Math.max(0, room);
  for (const k of TROOP_TYPES)
    for (let t = TIER_COUNT - 1; t >= 0; t--) {
      const n = Math.min(room, Math.round((lost[k][t] ?? 0) * frac));
      w[k][t] = n;
      room -= n;
    }
  return w;
}

/**
 * NPC armies (beasts, rivals, the Titan) use the four classic tiers: Warlords and Legends are
 * the players' own.
 */
export const NPC_TOP_TIER = 3;

/** An NPC army of `pow` power split by type weights (prototype `makeArmy`). */
export function makeArmy(pow: number, wts: Record<TroopType, number>, maxTier: number): Troops {
  const tr = emptyTroops();
  const tot = wts.shield + wts.lance + wts.bow;
  const tt = Math.min(NPC_TOP_TIER, maxTier);
  for (const k of TROOP_TYPES) {
    let p = (pow * wts[k]) / tot;
    for (let t = tt; t >= 0 && p > 0; t--) {
      const share = t === 0 ? 1 : 0.5;
      const n = Math.floor((p * share) / TIERS[t]!.power);
      tr[k][t]! += n;
      p -= n * TIERS[t]!.power;
    }
  }
  return tr;
}

/** Battle replay record (HANDOFF §3.8): counts by type, losses, beast kind, hero. */
export interface Replay {
  /** Kind: beast · pvp · def · rally. */
  k: 'beast' | 'pvp' | 'def' | 'rally';
  /** Beast type (wolf · bear · raider) when k is beast. */
  bt?: string;
  /** Mine by type, my losses by type, enemy by type, enemy losses by type. */
  m: Record<TroopType, number>;
  lm: Record<TroopType, number>;
  e: Record<TroopType, number>;
  le: Record<TroopType, number>;
  win: boolean;
  /** Leader hero. */
  h: HeroId | null;
}

const byType = (tr: Troops): Record<TroopType, number> => ({
  shield: typeCount(tr, 'shield'),
  lance: typeCount(tr, 'lance'),
  bow: typeCount(tr, 'bow'),
});

export function replayOf(
  k: Replay['k'],
  mine: Troops,
  lostMine: Troops,
  enemy: Troops,
  lostEnemy: Troops,
  win: boolean,
  hero: HeroId | null,
  beast?: string,
): Replay {
  return {
    k,
    ...(beast ? { bt: beast } : {}),
    m: byType(mine),
    lm: byType(lostMine),
    e: byType(enemy),
    le: byType(lostEnemy),
    win,
    h: hero,
  };
}

// ------------------------------------------------------------------ expedition & AFK

/** The prototype's frost-beast power at an expedition stage (GAME_DATA `expedition.enemyPower`). */
export const protoStagePow = (stage: number): number =>
  Math.round(ARMY.expedition.enemyPow.base * Math.pow(ARMY.expedition.enemyPow.growth, stage - 1));

/** Share of the full stage power on the early, softer stages (1 from `earlyRamp.stages` on). */
export function stageRamp(stage: number): number {
  const R = ARMY.expedition.earlyRamp;
  if (stage >= R.stages) return 1;
  return R.start + ((1 - R.start) * (Math.max(1, stage) - 1)) / (R.stages - 1);
}

/**
 * Frost-beast power at an expedition stage: the prototype's curve scaled with the heroes' power
 * (`enemyPow.scale`), softer on the first stages.
 */
export const stagePow = (stage: number): number => {
  const E = ARMY.expedition.enemyPow;
  return Math.round(E.base * Math.pow(E.growth, stage - 1) * E.scale * stageRamp(stage));
};

export const isBossStage = (stage: number): boolean => stage % ARMY.expedition.bossEvery === 0;

/** The beasts a trip battle is fought against. */
export type BeastKind = 'wolf' | 'wraith' | 'titan';

/** The beast squads of a trip stage: wolves, a frost wraith from stage 4, the ice titan on boss stages. */
export const stageBeasts = (stage: number): BeastKind[] =>
  isBossStage(stage) ? ['titan', 'wraith', 'wolf'] : ['wolf', 'wolf', stage > 3 ? 'wraith' : 'wolf'];

/**
 * Expedition / arena win chance from team power vs enemy power. Equal or more power always wins
 * (what Squad Power promises); below it the chance falls off with the gap, so an underdog can
 * still win sometimes. (The prototype's `runBattle` was a coin flip around equal power.)
 */
export function winChance(teamPow: number, enemyPow: number): number {
  const C = ARMY.expedition.chance;
  // compared as shown on screen (whole numbers): "304 vs 304" is a win
  if (Math.round(teamPow) >= Math.round(enemyPow)) return 1;
  const r = teamPow / Math.max(1e-9, enemyPow);
  return clamp(1 - (1 - r) * C.slope, C.min, 1);
}

export const energyCap = (vip: number): number =>
  ARMY.expedition.energyCap + (vip >= ARMY.expedition.vipEnergyLevel ? ARMY.expedition.vipEnergyBonus : 0);

const AFK = GAME_DATA.afkCamp.perHourPerStage;

/** AFK camp loot per hour at a stage (prototype `afkRate`). */
export const afkRate = (stage: number) => ({
  w: AFK.wood * stage,
  c: AFK.coal * stage,
  m: AFK.meat * stage,
  t: AFK.tomes * stage,
  a: AFK.alloy * stage,
});

/** Loot waiting in the AFK camp (prototype `afkLoot`); `maxHours` comes from the pacing profile. */
/** Scout Outpost: what the trip camp's loot is multiplied by (+5 % per level). */
export const outpostLootMul = (lvl: number): number =>
  1 + CITY.outpost.lootPerLvl * clamp(lvl, 0, CITY.furnace.maxLevel);

export function afkLoot(
  stage: number,
  afkAt: number,
  now: number,
  maxHours: number,
  outpostLv = 0,
): { loot: Partial<Record<'w' | 'c' | 'm' | 't' | 'a', number>>; hours: number } {
  const hours = Math.min(maxHours * 3_600_000, Math.max(0, now - afkAt)) / 3_600_000;
  const loot: Partial<Record<'w' | 'c' | 'm' | 't' | 'a', number>> = {};
  for (const [k, r] of Object.entries(afkRate(stage)) as ['w' | 'c' | 'm' | 't' | 'a', number][]) {
    const v = Math.floor(r * hours * outpostLootMul(outpostLv));
    if (v > 0) loot[k] = v;
  }
  return { loot, hours };
}

// ------------------------------------------------------------------ Chief level

const XP_TABLE = GAME_DATA.chief.xpPerLevel;

/** XP to go from level L to L+1 (`chief.xpPerLevel`, prototype curve beyond the table). */
export const xpNeed = (L: number): number => XP_TABLE[L - 1] ?? Math.round(120 * Math.pow(1.32, L - 1));

export const chiefLevelReward = (L: number) => ({
  g: ARMY.chief.levelReward.g * L,
  a: ARMY.chief.levelReward.a * L,
});

export type XpSource = keyof typeof GAME_DATA.chief.xpSources;
export const XP_SOURCES = GAME_DATA.chief.xpSources;

// ------------------------------------------------------------------ gear

export const GEAR_SLOTS: readonly GearSlotId[] = ['hood', 'coat', 'gloves', 'charm', 'boots', 'belt'];
export type Gear = Record<GearSlotId, number>;
export const emptyGear = (): Gear => ({ hood: 0, coat: 0, gloves: 0, charm: 0, boots: 0, belt: 0 });

/** Quality index 0 (Common) … 4 (Legendary) (prototype `gq`). */
export const gearQuality = (lv: number): number =>
  Math.min(GAME_DATA.chief.gearQuality.length - 1, Math.floor(Math.max(0, lv - 1) / ARMY.gear.qualityEvery));

/** Cost to go from `lv` to `lv + 1`; null at max (GAME_DATA `gearCostByLevel`). */
export const gearCost = (lv: number): { a: number; c: number; g: number } | null =>
  lv >= ARMY.gear.maxLevel ? null : (GAME_DATA.chief.gearCostByLevel[lv] ?? null);

/** Summed stat bonus as a fraction (prototype `gearStat`). */
export const gearStat = (gear: Gear, stat: 'hp' | 'atk' | 'spd' | 'def'): number =>
  GEAR_SLOTS.reduce(
    (a, k) => a + (GAME_DATA.chief.gear[k]?.stat === stat ? gear[k] * ARMY.gear.statPerLevel : 0),
    0,
  ) / 100;

export const gearPow = (gear: Gear): number =>
  GEAR_SLOTS.reduce((a, k) => a + gear[k], 0) * ARMY.gear.powPerLevel;

// ------------------------------------------------------------------ pets & skins

export const PET_IDS: readonly PetId[] = ['fox', 'owl', 'hound'];
/** Every outfit, common to legendary (the wardrobe's order). */
export const SKIN_IDS: readonly SkinId[] = [
  'frost',
  'pine',
  'aurora',
  'glacier',
  'hunter',
  'raven',
  'ember',
  'blizzard',
  'bastion',
  'solstice',
  'phoenix',
  'winterking',
  'stormcaller',
  'frostempress',
  'sunforge',
  'shadowfang',
];
export const petFeedCost = (lv: number): number => ARMY.pets.feed.perLevel * lv + ARMY.pets.feed.base;
/** Passive bonus as a fraction (prototype `petBon`). */
export const petBonus = (id: PetId, lv: number): number => (lv * GAME_DATA.pets[id].per) / 100;
/** A pet skill's recharge; the Pet Lodge takes 3 % off per level. */
export const petCooldownMs = (id: PetId, lodgeLv = 0): number =>
  Math.round(
    GAME_DATA.pets[id].cd *
      1000 *
      (1 - CITY.petlodge.cooldownLessPerLvl * clamp(lodgeLv, 0, CITY.furnace.maxLevel)),
  );
export const skinPrice = (id: SkinId): number => GAME_DATA.skins[id].price;
export const skinRarity = (id: SkinId): SkinRarity => GAME_DATA.skins[id].rarity;

export interface SkinBonus {
  /** Troop attack and health, as fractions (+0.05 = +5%). */
  atk: number;
  hp: number;
  /** The Chief's own hits in the city (torch, Flare, hero skill). */
  chief: number;
}

/** Wardrobe (M10): every outfit owned adds troop attack and health by its rarity, worn or not. */
export const wardrobeBonus = (owned: readonly SkinId[]): number =>
  Math.round(
    [...new Set(owned)].reduce(
      (a, id) => a + (id in GAME_DATA.skins ? ARMY.skins.collection[skinRarity(id)] : 0),
      0,
    ) * 1e4,
  ) / 1e4;

/** The outfit worn plus the wardrobe. */
export function skinBonus(worn: SkinId, owned: readonly SkinId[]): SkinBonus {
  const w = wardrobeBonus(owned);
  return {
    atk: (ARMY.skins.troopAtk[worn] ?? 0) + w,
    hp: (ARMY.skins.troopHp[worn] ?? 0) + w,
    chief: ARMY.skins.chiefDmg[worn] ?? 0,
  };
}

// ------------------------------------------------------------------ hero outfits (M10)

/** Every hero outfit, in the heroes' order. */
export const HERO_SKIN_IDS: readonly HeroSkinId[] = ARMY.heroSkins.order;
export const isHeroSkinId = (id: unknown): id is HeroSkinId =>
  typeof id === 'string' && Object.prototype.hasOwnProperty.call(ARMY.heroSkins.defs, id);
export const heroSkinDef = (id: HeroSkinId): HeroSkinDef => ARMY.heroSkins.defs[id];
/** The outfits made for hero `hero`. */
export const heroSkinsOf = (hero: HeroId): HeroSkinId[] =>
  HERO_SKIN_IDS.filter((id) => ARMY.heroSkins.defs[id].hero === hero);

// ------------------------------------------------------------------ combat boosts (M10)

export interface ActiveBoost {
  v: number;
  /** When it ends (ms). */
  until: number;
}

/** Items held and the boosts running, kept with the army. */
export interface BoostData {
  items: Partial<Record<BoostId, number>>;
  boosts: Partial<Record<BoostKind, ActiveBoost>>;
}

export const BOOST_IDS: readonly BoostId[] = ARMY.boosts.order;
export const BOOST_KINDS: readonly BoostKind[] = ['atk', 'hp', 'chief'];
export const isBoostId = (id: string): id is BoostId =>
  Object.prototype.hasOwnProperty.call(ARMY.boosts.items, id);
export const boostDef = (id: BoostId): BoostDef => ARMY.boosts.items[id];

/** The bonus of each kind running at `now` (0 when none). */
export function activeBoosts(A: Partial<BoostData>, now: number): Record<BoostKind, number> {
  const out = { atk: 0, hp: 0, chief: 0 };
  for (const k of BOOST_KINDS) {
    const b = A.boosts?.[k];
    if (b && b.until > now) out[k] = b.v;
  }
  return out;
}

/** The boosts still running at `now`, with their end time. */
export const runningBoosts = (
  A: Partial<BoostData>,
  now: number,
): { kind: BoostKind; v: number; until: number }[] =>
  BOOST_KINDS.flatMap((kind) => {
    const b = A.boosts?.[kind];
    return b && b.until > now ? [{ kind, v: b.v, until: b.until }] : [];
  });
