/**
 * World-map formulas ported from the prototype: node amounts and gathering, march speed and
 * slots, beast armies and rewards, mound loot, the Ice Titan, artifacts and fish. Pure functions;
 * the constants live in `@thawline/content` (`WORLD`).
 */
import {
  CITY,
  GAME_DATA,
  WORLD,
  type ArtifactId,
  type ArtifactSetId,
  type BeastKind,
  type NodeKind,
} from '@thawline/content';
import { clamp } from '../math';
import { randInt, type Rng } from '../rng';
import {
  TIERS,
  TROOP_TYPES,
  emptyTroops,
  gearStat,
  makeArmy,
  petBonus,
  troopPow,
  typeCount,
  type Gear,
  type TroopType,
  type Troops,
} from '../army/rules';

export const NODE_KINDS = Object.keys(GAME_DATA.world.nodes) as NodeKind[];
export const BEAST_KINDS = Object.keys(GAME_DATA.world.beasts) as BeastKind[];

/** Reward keys of world loot: wood, coal, meat, alloy, gems, Chief XP, pet food, festival tokens. */
/** World loot. `t` tomes and `acoin` alliance coins come from Titan rallies (M5). */
export type WorldReward = Partial<
  Record<'w' | 'c' | 'm' | 'a' | 'g' | 'xp' | 'pf' | 'tok' | 't' | 'acoin', number>
>;

export type TypeCounts = Record<TroopType, number>;

// ------------------------------------------------------------------ resource nodes

export const nodeAmount = (t: NodeKind, lv: number): number => {
  const a = GAME_DATA.world.nodes[t].amt;
  return a[Math.min(a.length, Math.max(1, lv)) - 1]!;
};

/** The wallet key a node fills. */
export const nodeKey = (t: NodeKind): 'w' | 'c' | 'm' | 'a' =>
  t === 'wood' ? 'w' : t === 'coal' ? 'c' : t === 'meat' ? 'm' : 'a';

/** Carry load of a march (prototype `loadOf`). */
export const loadOf = (tr: Troops): number =>
  TROOP_TYPES.reduce((a, k) => a + tr[k].reduce((x, n, t) => x + n * TIERS[t]!.load, 0), 0);

/** What a march can carry from a node of type `t` (alloy is heavy: load ÷ 20). */
export const gatherLoad = (t: NodeKind, tr: Troops): number =>
  t === 'alloy' ? Math.floor(loadOf(tr) / WORLD.gather.alloyLoadDiv) : loadOf(tr);

export interface GatherMods {
  /** Snow Fox passive (petBonus). */
  fox: number;
  /** Miner's Legacy set complete. */
  mineSet: boolean;
  /** Wagon Yard level. */
  wagonLv?: number;
}

/** Wagon Yard: what the gathering rate is multiplied by (+4 % per level). */
export const wagonGatherMul = (lvl: number): number =>
  1 + CITY.wagon.gatherPerLvl * clamp(lvl, 0, CITY.furnace.maxLevel);

/** Units per second at a node (prototype `arrive` gather rate). */
export function gatherRate(t: NodeKind, lv: number, m: GatherMods): number {
  const G = WORLD.gather;
  return (
    (t === 'alloy' ? G.alloyRate : G.rate) *
    (1 + G.perLvl * lv) *
    (1 + m.fox) *
    (m.mineSet ? G.mineSet : 1) *
    wagonGatherMul(m.wagonLv ?? 0)
  );
}

/** Milliseconds to gather `want` units at `rate`. */
export const gatherMs = (want: number, rate: number): number =>
  Math.max(WORLD.gather.minSec * 1000, (want / rate) * 1000);

// ------------------------------------------------------------------ marches

export interface SpeedMods {
  gear: Gear;
  owlLv: number;
  skin: string;
  starSet: boolean;
  chartsStory: boolean;
  /** Alliance Swift Roads level (M5). */
  roadsLv: number;
}

/** Map units per second (prototype `marchSpd`). */
export function marchSpeed(m: SpeedMods): number {
  const M = WORLD.march;
  return (
    M.speed *
    (1 +
      gearStat(m.gear, 'spd') * M.bootsSpeedMult +
      petBonus('owl', m.owlLv) +
      (m.skin === 'aurora' ? M.auroraSkin : 0)) *
    (m.starSet ? M.starSet : 1) *
    (m.chartsStory ? M.chartsStory : 1) *
    (1 + M.roadsPerLvl * m.roadsLv)
  );
}

export const marchSlots = (vip: number): number => WORLD.march.slots + (vip >= WORLD.march.vipSlotAt ? 1 : 0);

export const distance = (ax: number, ay: number, bx: number, by: number): number =>
  Math.hypot(ax - bx, ay - by);

/** Travel time in ms for `dist` map units at `speed` units/s. */
export const travelMs = (dist: number, speed: number): number => (dist / speed) * 1000;

/** Take `n` troops of each type from `home`, highest tier first (prototype march dialog `pick`). */
export function pickTroops(home: Troops, n: TypeCounts): Troops {
  const tr = emptyTroops();
  for (const k of TROOP_TYPES) {
    let left = Math.max(0, Math.floor(n[k] ?? 0));
    for (let t = TIERS.length - 1; t >= 0 && left > 0; t--) {
      const v = Math.min(left, home[k][t] ?? 0);
      tr[k][t] = v;
      left -= v;
    }
  }
  return tr;
}

/** `n` scouts from home, lowest tier first (prototype `scouts`), or null when there are too few. */
export function scoutTroops(home: Troops, n: number = WORLD.march.scouts): Troops | null {
  const tr = emptyTroops();
  let left = n;
  for (const k of TROOP_TYPES)
    for (let t = 0; t < TIERS.length && left > 0; t++) {
      const v = Math.min(left, home[k][t] ?? 0);
      tr[k][t] = v;
      left -= v;
    }
  return left > 0 ? null : tr;
}

export const countsOf = (tr: Troops): TypeCounts => ({
  shield: typeCount(tr, 'shield'),
  lance: typeCount(tr, 'lance'),
  bow: typeCount(tr, 'bow'),
});

/**
 * Quick Select (prototype march dialog `quick`): up to the march cap, spread over the troops at
 * home and weighted ×2 toward the beast's counter type; for gathering, just enough for the node.
 */
export function quickSelect(
  home: Troops,
  cap: number,
  target: { k: 'gather'; t: NodeKind; left: number } | { k: 'beast'; t: BeastKind } | { k: 'other' },
): TypeCounts {
  const want =
    target.k === 'gather'
      ? Math.ceil(
          (target.t === 'alloy' ? target.left * WORLD.gather.alloyLoadDiv : target.left) /
            WORLD.gather.quickDiv,
        )
      : cap;
  const left = Math.min(cap, want);
  const avail = TROOP_TYPES.map((t) => typeCount(home, t));
  const counter = target.k === 'beast' ? WORLD.beasts.counter[target.t] : null;
  const pw = TROOP_TYPES.map((t, i) => avail[i]! * (counter === t ? 2 : 1));
  const ps = pw.reduce((a, b) => a + b, 0) || 1;
  const out = { shield: 0, lance: 0, bow: 0 };
  TROOP_TYPES.forEach((t, i) => {
    out[t] = Math.min(avail[i]!, Math.round((left * pw[i]!) / ps));
  });
  return out;
}

export type Threat = 'easy' | 'even' | 'risky';

/** Threat of a fight: my power against the enemy's (prototype `threat`). */
export function threat(my: number, enemy: number): Threat {
  const r = my / Math.max(1, enemy);
  return r > WORLD.threat.easy ? 'easy' : r > WORLD.threat.even ? 'even' : 'risky';
}

// ------------------------------------------------------------------ beasts, mounds, titan

export const beastPower = (lv: number): number =>
  Math.round(WORLD.beasts.pow.base * Math.pow(WORLD.beasts.pow.growth, lv - 1));

/** The beast camp's army (prototype `beastArmy`). */
export const beastArmy = (t: BeastKind, lv: number): Troops =>
  makeArmy(beastPower(lv), GAME_DATA.world.beasts[t].w, Math.floor((lv - 1) / WORLD.beasts.tierEvery));

/** Beast camp loot (prototype `beastRew`); zero entries are left out. */
export function beastReward(lv: number): WorldReward {
  const B = WORLD.beasts.reward;
  const r: WorldReward = { w: B.w * lv, c: B.c * lv, m: B.m * lv, a: B.aPer * lv + B.aBase, xp: B.xp * lv };
  if (lv >= B.pfFrom) r.pf = Math.ceil(lv / 2);
  if (lv >= B.gFrom) r.g = B.gPer * (lv - (B.gFrom - 1));
  return r;
}

/** 6% artifact from L5 camps (prototype order: the roll happens only from L5). */
export function beastArtifact(rng: Rng, lv: number): ArtifactId | null {
  const A = WORLD.beasts.art;
  if (lv >= A.fromLvl && rng() < A.chance) return A.pool[randInt(rng, 0, A.pool.length - 1)]!;
  return null;
}

/** Snow mound loot (prototype `digLoot`, same random order). */
export function digLoot(rng: Rng): { reward: WorldReward; art: ArtifactId | null } {
  const L = WORLD.digs.loot;
  const reward: WorldReward = {
    w: randInt(rng, L.w[0], L.w[1]),
    c: randInt(rng, L.c[0], L.c[1]),
    tok: L.tok,
    a: randInt(rng, L.a[0], L.a[1]),
  };
  if (rng() < L.gemChance) reward.g = randInt(rng, L.g[0], L.g[1]);
  let art: ArtifactId | null = null;
  const A = WORLD.digs.art;
  if (rng() < A.chance) art = A.pool[randInt(rng, 0, A.pool.length - 1)]!;
  return { reward, art };
}

export const titanMaxHp = (lv: number): number =>
  Math.round(WORLD.titan.hp.base * Math.pow(WORLD.titan.hp.growth, lv - 1));

export const titanArmy = (lv: number): Troops =>
  makeArmy(
    Math.round(WORLD.titan.army.base * Math.pow(WORLD.titan.army.growth, lv - 1)),
    WORLD.titan.army.w,
    WORLD.titan.army.tier,
  );

/** Power of an army as the prototype shows it (`powT`). */
export const armyPower = troopPow;

// ------------------------------------------------------------------ artifacts

export const ARTIFACT_SETS = WORLD.artifacts.sets;
export const ARTIFACT_IDS = Object.values(ARTIFACT_SETS).flat();

export const artifactSet = (id: ArtifactId): ArtifactSetId =>
  (Object.keys(ARTIFACT_SETS) as ArtifactSetId[]).find((s) => ARTIFACT_SETS[s].includes(id))!;

export const setDone = (arts: readonly ArtifactId[], s: ArtifactSetId): boolean =>
  ARTIFACT_SETS[s].every((a) => arts.includes(a));

export interface SetFlags {
  light: boolean;
  mine: boolean;
  fauna: boolean;
  star: boolean;
}

export const setFlags = (arts: readonly ArtifactId[]): SetFlags => ({
  light: setDone(arts, 'light'),
  mine: setDone(arts, 'mine'),
  fauna: setDone(arts, 'fauna'),
  star: setDone(arts, 'star'),
});

// ------------------------------------------------------------------ fishing

export const FISH = GAME_DATA.fishing.fish;

export const baitMax = (hutLv: number): number =>
  WORLD.fishing.bait.base + WORLD.fishing.bait.perHut * Math.max(1, hutLv);

/** Species index (prototype `rollFish`: weighted, Rare+ boosted by the hut level). */
export function rollFish(rng: Rng, hutLv: number): number {
  const bonus = 1 + WORLD.fishing.rareBonusPerHut * (Math.max(1, hutLv) - 1);
  const ws = FISH.map((f, i) => f.w * (i >= WORLD.fishing.rareFrom ? bonus : 1));
  let x = rng() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < FISH.length; i++) {
    x -= ws[i]!;
    if (x <= 0) return i;
  }
  return 0;
}

/** Odds of each species at a hut level (shown before casting). */
export function fishOdds(hutLv: number): number[] {
  const bonus = 1 + WORLD.fishing.rareBonusPerHut * (Math.max(1, hutLv) - 1);
  const ws = FISH.map((f, i) => f.w * (i >= WORLD.fishing.rareFrom ? bonus : 1));
  const tot = ws.reduce((a, b) => a + b, 0);
  return ws.map((w) => w / tot);
}

/** Rare+ catches: 18% chance of a fishing artifact (prototype `catchIt`). */
export function fishArtifact(rng: Rng, fish: number): ArtifactId | null {
  const A = WORLD.fishing.art;
  if (fish >= A.fromFish && rng() < A.chance) return A.pool[randInt(rng, 0, A.pool.length - 1)]!;
  return null;
}

/** The fastest possible successful reel after the bite, ms (hook at once, always in the zone). */
export const minReelMs = (): number => ((1 - WORLD.fishing.reel.start) / WORLD.fishing.reel.inZone) * 1000;

export const fishReward = (i: number): WorldReward => ({ ...(FISH[i]?.rw ?? {}) }) as WorldReward;
