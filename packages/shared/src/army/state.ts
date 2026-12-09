/**
 * Army state and its transitions. One implementation of every hero/troop/expedition/gear/pet/skin
 * action, used by the server (authoritative, server RNG), by the client for optimistic display,
 * and by local single-player mode. Actions validate, mutate `ArmyData` and the `Wallet`, and throw
 * `ArmyError` with a stable code (the server answers 409 with it; the client translates it).
 */
import { ARMY, GAME_DATA, type Pacing } from '@thawline/content';
import type { Rng } from '../rng';
import {
  activeBoosts,
  addTroops,
  afkLoot,
  batchMax,
  bannerHero,
  chiefLevelReward,
  cloneTroops,
  emptyGear,
  emptyTroops,
  energyCap,
  gearCost,
  gearPow,
  gearStat,
  healCost,
  heroLvCap,
  heroPow,
  HERO_IDS,
  heroRarity,
  heroSkinDef,
  isHeroSkinId,
  isBossStage,
  leaderBonus,
  stageBeasts,
  TROOP_TYPES,
  typeCount,
  levelUpTomes,
  petBonus,
  petCooldownMs,
  petFeedCost,
  promoteCost,
  promoteSeconds,
  recruitCost,
  rollHero,
  skinBonus,
  skinPrice,
  stagePow,
  starterTroops,
  TIER_COUNT,
  starUpShards,
  tiersUnlocked,
  trainCost,
  trainSeconds,
  troopCount,
  troopPow,
  winChance,
  woundCap,
  woundedShare,
  xpNeed,
  XP_SOURCES,
  type ActiveBoost,
  type Bonus,
  type BoostId,
  type BoostKind,
  type Cost3,
  type Gear,
  type GearSlotId,
  type HeroId,
  type HeroSkinId,
  type PetId,
  type SkinId,
  type Troops,
  type BeastKind,
  type TroopType,
} from './rules';

export class ArmyError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
const fail = (code: string): never => {
  throw new ArmyError(code);
};

export interface HeroState {
  lvl: number;
  /** 0 = not owned yet (only shards collected). */
  stars: number;
  shards: number;
}

export interface TrainQueue {
  k: TroopType;
  /** The tier the batch joins when it is done. */
  t: number;
  n: number;
  /** A promotion: the tier the troops left (they were taken out when it started). */
  from?: number;
  startAt: number;
  endAt: number;
  totalMs: number;
}

export interface HealQueue {
  tr: Troops;
  n: number;
  startAt: number;
  endAt: number;
  totalMs: number;
}

export interface PetState {
  lv: number;
  /** Skill ready at (ms). */
  readyAt: number;
}

/** Everything about heroes, troops and the Chief that is not the city map. Plain JSON. */
export interface ArmyData {
  heroes: Partial<Record<HeroId, HeroState>>;
  leader: HeroId | null;
  team: HeroId[];
  /** The troops each hero leads into trip battles when the player picked (else their own kind). */
  lineup: Partial<Record<HeroId, TroopType>>;
  pity: number;
  firstRecruit: boolean;
  troops: Troops;
  wounded: Troops;
  trainQ: TrainQueue | null;
  healQ: HealQueue | null;
  stage: number;
  energy: number;
  energyAt: number;
  afkAt: number;
  /** Ember Hound's Warcry: the next world battle gets +20% attack (M4). */
  warcry: boolean;
  chiefLv: number;
  chiefXp: number;
  /** Baseline of city progress already converted into Chief XP (prototype `xpb`). */
  xpBase: Record<string, number> | null;
  gear: Gear;
  pets: Partial<Record<PetId, PetState>>;
  skins: SkinId[];
  skin: SkinId;
  /** Hero outfits owned, and the one each hero wears (none = their own clothes) (M10). */
  heroSkins: HeroSkinId[];
  heroLook: Partial<Record<HeroId, HeroSkinId>>;
  /** Counters for tasks and achievements. */
  counts: { recruits: number; trained: number; healed: number; expWins: number };
  /** Combat boost items held and the boosts running (M10). */
  items: Partial<Record<BoostId, number>>;
  boosts: Partial<Record<BoostKind, ActiveBoost>>;
}

/** The currencies army actions spend and grant. Server and client adapt their own storage to it. */
export interface Wallet {
  wood: number;
  coal: number;
  meat: number;
  gems: number;
  alloy: number;
  petFood: number;
  tomes: number;
}

export interface ArmyCtx {
  now: number;
  pacing: Pacing;
  campLv: number;
  infirmaryLv: number;
  /** Militia Drills law in force. */
  drills: boolean;
  vip: number;
  /** Training Ground level. */
  yardLv?: number;
  /** Hero Hall, Medic Tent, Pet Lodge and Scout Outpost levels. */
  herohallLv?: number;
  medtentLv?: number;
  petlodgeLv?: number;
  outpostLv?: number;
}

export interface ChiefLevelUp {
  lv: number;
  reward: { g: number; a: number };
  /** The Frost Owl joined at this level. */
  owl: boolean;
}

export function newArmy(now: number): ArmyData {
  return {
    heroes: {},
    leader: null,
    team: [],
    lineup: {},
    pity: 0,
    firstRecruit: false,
    troops: starterTroops(),
    wounded: emptyTroops(),
    trainQ: null,
    healQ: null,
    stage: 1,
    energy: ARMY.expedition.energyCap,
    energyAt: now,
    afkAt: now,
    warcry: false,
    chiefLv: 1,
    chiefXp: 0,
    xpBase: null,
    gear: emptyGear(),
    pets: { fox: { lv: 1, readyAt: 0 } },
    skins: [ARMY.skins.default],
    skin: ARMY.skins.default,
    heroSkins: [],
    heroLook: {},
    counts: { recruits: 0, trained: 0, healed: 0, expWins: 0 },
    items: {},
    boosts: {},
  };
}

// ------------------------------------------------------------------ helpers

export const ownsHero = (A: ArmyData, id: HeroId): boolean => (A.heroes[id]?.stars ?? 0) > 0;
export const ownedHeroes = (A: ArmyData): HeroId[] => HERO_IDS.filter((h) => ownsHero(A, h));
const hero = (A: ArmyData, id: HeroId): HeroState => A.heroes[id] ?? fail('hero_not_owned');
/** A hero's power, with the outfit they wear (M10). */
export const heroPowerOf = (A: ArmyData, id: HeroId): number => {
  const h = A.heroes[id];
  if (!h || h.stars <= 0) return 0;
  const p = heroPow(id, h.lvl, h.stars);
  const worn = A.heroLook?.[id];
  return worn && A.heroSkins?.includes(worn) ? Math.round(p * (1 + heroSkinDef(worn).pow)) : p;
};

const canPay = (W: Wallet, c: Cost3): boolean => W.wood >= c.w && W.coal >= c.c && W.meat >= c.m;
function pay(W: Wallet, c: Cost3): void {
  if (!canPay(W, c)) fail('not_enough_resources');
  W.wood -= c.w;
  W.coal -= c.c;
  W.meat -= c.m;
}
function payGems(W: Wallet, n: number): void {
  if (W.gems < n) fail('not_enough_gems');
  W.gems -= n;
}

export type ArmyReward = Partial<Record<'w' | 'c' | 'm' | 'g' | 't' | 'a' | 'pf' | 'xp', number>> & {
  sh?: Partial<Record<HeroId, number>>;
  hero?: HeroId;
};

/** Grant the parts of a reward the army owns. Returns Chief level-ups caused by `xp`. */
export function giveReward(A: ArmyData, W: Wallet, r: ArmyReward): ChiefLevelUp[] {
  if (r.w) W.wood += r.w;
  if (r.c) W.coal += r.c;
  if (r.m) W.meat += r.m;
  if (r.g) W.gems += r.g;
  if (r.t) W.tomes += r.t;
  if (r.a) W.alloy += r.a;
  if (r.pf) W.petFood += r.pf;
  if (r.sh) for (const [id, n] of Object.entries(r.sh) as [HeroId, number][]) addShards(A, id, n);
  if (r.hero) grantHero(A, r.hero);
  return r.xp ? addChiefXp(A, W, r.xp) : [];
}

export function addShards(A: ArmyData, id: HeroId, n: number): void {
  const h = A.heroes[id];
  if (h) h.shards += n;
  else A.heroes[id] = { lvl: 1, stars: 0, shards: n };
}

/** Add a hero to the roster; a duplicate becomes shards (prototype `grantHero`). True when new. */
export function grantHero(A: ArmyData, id: HeroId): boolean {
  const h = A.heroes[id];
  if (h && h.stars > 0) {
    h.shards += ARMY.gacha.duplicateShards;
    return false;
  }
  if (h) h.stars = 1;
  else A.heroes[id] = { lvl: 1, stars: 1, shards: 0 };
  if (!A.leader) A.leader = id;
  if (!A.team.includes(id) && A.team.length < ARMY.heroes.teamSize) A.team.push(id);
  return true;
}

// ------------------------------------------------------------------ heroes

export interface RecruitResult {
  ids: HeroId[];
  news: boolean[];
  pity: number;
  banner: HeroId;
}

/** Recruit 1 or 10 (prototype `recruit`). The first recruit ever gives an unowned SR/R hero. */
export function recruit(ctx: ArmyCtx, A: ArmyData, W: Wallet, n: 1 | 10, rng: Rng): RecruitResult {
  if (n !== 1 && n !== 10) fail('bad_request');
  payGems(W, recruitCost(n));
  A.counts.recruits += n;
  const banner = bannerHero(ctx.now, ctx.pacing.bannerRotationSec);
  const ids: HeroId[] = [];
  for (let k = 0; k < n; k++) {
    const un = HERO_IDS.filter((h) => !ownsHero(A, h) && !ids.includes(h) && heroRarity(h) !== 'SSR');
    if (!A.firstRecruit && un.length && ARMY.gacha.firstRecruitNonSsr) {
      ids.push(un[Math.floor(rng() * un.length)]!);
      A.firstRecruit = true;
    } else {
      const r = rollHero(rng, A.pity, banner);
      A.pity = r.pity;
      ids.push(r.id);
    }
  }
  const news = ids.map((id) => grantHero(A, id));
  return { ids, news, pity: A.pity, banner };
}

export function levelUpHero(A: ArmyData, W: Wallet, id: HeroId, hallLv = 0): HeroState {
  const h = hero(A, id);
  if (h.stars <= 0) fail('hero_not_owned');
  if (h.lvl >= heroLvCap(h.stars)) fail('hero_max_level');
  const c = levelUpTomes(h.lvl, hallLv);
  if (W.tomes < c) fail('not_enough_tomes');
  W.tomes -= c;
  h.lvl++;
  return h;
}

export function starUpHero(A: ArmyData, id: HeroId): HeroState {
  const h = hero(A, id);
  if (h.stars <= 0) fail('hero_not_owned');
  if (h.stars >= ARMY.heroes.maxStars) fail('hero_max_stars');
  const need = starUpShards(h.stars);
  if (h.shards < need) fail('not_enough_shards');
  h.shards -= need;
  h.stars++;
  return h;
}

export function setLeader(A: ArmyData, id: HeroId): void {
  if (!ownsHero(A, id)) fail('hero_not_owned');
  A.leader = id;
}

/** The team, and (optionally) the troops each of its heroes leads into trip battles. */
export function setTeam(A: ArmyData, ids: HeroId[], troops?: Partial<Record<HeroId, TroopType>>): void {
  if (ids.length > ARMY.heroes.teamSize || new Set(ids).size !== ids.length) fail('bad_team');
  if (!ids.every((id) => ownsHero(A, id))) fail('hero_not_owned');
  const picks = Object.entries(troops ?? {}) as [HeroId, TroopType][];
  if (picks.some(([id, k]) => !ids.includes(id) || !TROOP_TYPES.includes(k))) fail('bad_team');
  A.team = ids.slice();
  A.lineup ??= {};
  for (const [id, k] of picks) A.lineup[id] = k;
}

/** The expedition team (prototype `teamIds`): the chosen team, else the 3 strongest heroes. */
export function teamOf(A: ArmyData): HeroId[] {
  let t = A.team.filter((id) => ownsHero(A, id));
  if (!t.length) t = ownedHeroes(A).sort((a, b) => heroPowerOf(A, b) - heroPowerOf(A, a));
  return t.slice(0, ARMY.heroes.teamSize);
}

export const teamPow = (A: ArmyData, ids: HeroId[]): number =>
  ids.reduce((s, id) => s + heroPowerOf(A, id), 0);

// ------------------------------------------------------------------ trip lineup

/** The troops a hero leads into a trip battle: the player's pick, else their own kind. */
export const heroTroop = (A: ArmyData, id: HeroId): TroopType =>
  A.lineup?.[id] ?? ARMY.lineup.natural[id] ?? 'shield';

/** The troop type that counters a beast (wolves fall to Shieldwall, wraiths to Lancers, titans to Crossbows). */
export const counterOf = (b: BeastKind): TroopType =>
  TROOP_TYPES.find((k) => ARMY.lineup.counters[k] === b) ?? 'shield';

/** A hero's troops count in battle when the player has at least one soldier of that type. */
export const leadsTroops = (A: ArmyData, id: HeroId): boolean => typeCount(A.troops, heroTroop(A, id)) > 0;

/** Share of the stage's beast squads that the team counters (0..1). */
export function counterShare(A: ArmyData, team: readonly HeroId[], stage: number): number {
  const beasts = stageBeasts(stage);
  const types = new Set(team.filter((id) => leadsTroops(A, id)).map((id) => heroTroop(A, id)));
  return beasts.length ? beasts.filter((b) => types.has(counterOf(b))).length / beasts.length : 0;
}

/** The trip power bonus of the team's troops against this stage (+15% when every beast is countered). */
export const counterBonus = (A: ArmyData, team: readonly HeroId[], stage: number): number =>
  ARMY.lineup.counterBonus * counterShare(A, team, stage);

/** Trip power: the heroes' power with their troops' counter bonus against the stage. */
export const expeditionPow = (A: ArmyData, team: HeroId[], stage: number): number =>
  Math.round(teamPow(A, team) * (1 + counterBonus(A, team, stage)));

// ------------------------------------------------------------------ troops

export function startTrain(
  ctx: ArmyCtx,
  A: ArmyData,
  W: Wallet,
  k: TroopType,
  tier: number,
  n: number,
): TrainQueue {
  if (A.trainQ) fail('train_busy');
  if (!ctx.campLv) fail('camp_required');
  if (!Number.isInteger(tier) || tier < 0 || tier >= tiersUnlocked(ctx.campLv)) fail('tier_locked');
  n = Math.max(1, Math.min(Math.floor(n), batchMax(ctx.campLv)));
  pay(W, trainCost(tier, n));
  const ms = Math.round(
    trainSeconds(tier, n, ctx.campLv, ctx.drills, ctx.pacing.troopTrainSecondsEach, ctx.yardLv) * 1000,
  );
  A.trainQ = { k, t: tier, n, startAt: ctx.now, endAt: ctx.now + ms, totalMs: ms };
  return A.trainQ;
}

/**
 * Promote up to `n` troops of type `k` from tier `from` to the next tier, in the training queue:
 * they leave their tier now and join the next one when the queue is done. The next tier must be
 * unlocked at this camp level; a batch is capped like training.
 */
export function startPromote(
  ctx: ArmyCtx,
  A: ArmyData,
  W: Wallet,
  k: TroopType,
  from: number,
  n: number,
): TrainQueue {
  if (A.trainQ) fail('train_busy');
  if (!ctx.campLv) fail('camp_required');
  if (!Number.isInteger(from) || from < 0 || from + 1 >= TIER_COUNT) fail('bad_tier');
  if (from + 1 >= tiersUnlocked(ctx.campLv)) fail('tier_locked');
  const own = A.troops[k][from] ?? 0;
  n = Math.min(Math.floor(n), batchMax(ctx.campLv), own);
  if (!(n >= 1)) fail('nothing_to_promote');
  pay(W, promoteCost(from, n));
  const ms = Math.round(
    promoteSeconds(from, n, ctx.campLv, ctx.drills, ctx.pacing.troopTrainSecondsEach, ctx.yardLv) * 1000,
  );
  A.troops[k][from] = own - n;
  A.trainQ = { k, t: from + 1, n, from, startAt: ctx.now, endAt: ctx.now + ms, totalMs: ms };
  return A.trainQ;
}

export function startHeal(ctx: ArmyCtx, A: ArmyData, W: Wallet): HealQueue {
  if (A.healQ) fail('heal_busy');
  const h = healCost(A.wounded, ctx.medtentLv);
  if (!h.n) fail('nothing_to_heal');
  pay(W, h.cost);
  const ms = Math.round(h.seconds * 1000);
  A.healQ = { tr: cloneTroops(A.wounded), n: h.n, startAt: ctx.now, endAt: ctx.now + ms, totalMs: ms };
  A.wounded = emptyTroops();
  return A.healQ;
}

/** Put lost troops into the infirmary up to its capacity, best tiers first; the rest die. */
export function addWounded(A: ArmyData, infirmaryLv: number, lost: Troops, frac = 1): Troops {
  const add = woundedShare(lost, frac, woundCap(infirmaryLv) - troopCount(A.wounded));
  addTroops(A.wounded, add);
  return add;
}

export interface SettleResult {
  trained: TrainQueue | null;
  healed: HealQueue | null;
  levelUps: ChiefLevelUp[];
}

/** Finish training and healing whose end time has passed (prototype `updTraining`). */
export function settleQueues(A: ArmyData, W: Wallet, now: number): SettleResult {
  const out: SettleResult = { trained: null, healed: null, levelUps: [] };
  const q = A.trainQ;
  if (q && now >= q.endAt) {
    A.trainQ = null;
    A.troops[q.k][q.t] = (A.troops[q.k][q.t] ?? 0) + q.n;
    A.counts.trained += q.n;
    out.trained = q;
    out.levelUps = addChiefXp(A, W, Math.ceil(q.n / ARMY.troops.xpPerTrained));
  }
  const h = A.healQ;
  if (h && now >= h.endAt) {
    A.healQ = null;
    addTroops(A.troops, h.tr);
    A.counts.healed += h.n;
    out.healed = h;
  }
  return out;
}

// ------------------------------------------------------------------ expedition & AFK

/** Energy regeneration (prototype `updEconomy` energy block). */
export function regenEnergy(ctx: ArmyCtx, A: ArmyData): void {
  const cap = energyCap(ctx.vip);
  const step = ctx.pacing.energyRegenSec * 1000;
  if (A.energy < cap) {
    if (!A.energyAt) A.energyAt = ctx.now;
    const n = Math.min(cap - A.energy, Math.floor((ctx.now - A.energyAt) / step));
    if (n > 0) {
      A.energy += n;
      A.energyAt += n * step;
    }
    if (A.energy >= cap) A.energyAt = ctx.now;
  } else A.energyAt = ctx.now;
}

export interface ExpeditionResult {
  stage: number;
  boss: boolean;
  team: HeroId[];
  teamPow: number;
  enemyPow: number;
  chance: number;
  win: boolean;
  reward: ArmyReward | null;
  /** Seed for the client's battle animation (purely visual). */
  anim: number;
  levelUps: ChiefLevelUp[];
}

/** One expedition battle (prototype `goExp` + `runBattle`): 1 energy, power-based win chance. */
export function expeditionBattle(ctx: ArmyCtx, A: ArmyData, W: Wallet, rng: Rng): ExpeditionResult {
  regenEnergy(ctx, A);
  const team = teamOf(A);
  if (!team.length) fail('no_team');
  if (A.energy < 1) fail('no_energy');
  A.energy--;
  const stage = A.stage;
  const boss = isBossStage(stage);
  const tp = expeditionPow(A, team, stage);
  const ep = stagePow(stage);
  const chance = winChance(tp, ep);
  const win = rng() < chance;
  const anim = Math.floor(rng() * 2 ** 31);
  let reward: ArmyReward | null = null;
  let levelUps: ChiefLevelUp[] = [];
  if (win) {
    const R = ARMY.expedition.reward;
    reward = { t: R.tomesBase + stage * R.tomesPerStage, g: R.gems + (boss ? R.bossGems : 0) };
    if (boss) reward.sh = { [HERO_IDS[Math.floor(rng() * HERO_IDS.length)]!]: R.bossShards };
    reward.xp = XP_SOURCES.expWins;
    levelUps = giveReward(A, W, reward);
    A.stage++;
    A.counts.expWins++;
  }
  return { stage, boss, team, teamPow: tp, enemyPow: ep, chance, win, reward, anim, levelUps };
}

export function collectAfk(ctx: ArmyCtx, A: ArmyData, W: Wallet): { loot: ArmyReward; hours: number } {
  const { loot, hours } = afkLoot(A.stage, A.afkAt, ctx.now, ctx.pacing.afkMaxHours, ctx.outpostLv);
  if (!Object.keys(loot).length) fail('nothing_to_collect');
  giveReward(A, W, loot);
  A.afkAt = ctx.now;
  return { loot, hours };
}

// ------------------------------------------------------------------ Chief level

/** Add Chief XP and apply level-ups with their gems and alloy (prototype `chiefXP`). */
export function addChiefXp(A: ArmyData, W: Wallet, n: number): ChiefLevelUp[] {
  const ups: ChiefLevelUp[] = [];
  if (!n || n < 0) return ups;
  A.chiefXp += n;
  while (A.chiefXp >= xpNeed(A.chiefLv) && A.chiefLv < ARMY.chief.maxLevel) {
    A.chiefXp -= xpNeed(A.chiefLv);
    A.chiefLv++;
    const reward = chiefLevelReward(A.chiefLv);
    W.gems += reward.g;
    W.alloy += reward.a;
    let owl = false;
    if (A.chiefLv === ARMY.chief.owlAtLevel && !A.pets.owl) {
      A.pets.owl = { lv: 1, readyAt: 0 };
      owl = true;
    }
    ups.push({ lv: A.chiefLv, reward, owl });
  }
  return ups;
}

export interface CityProgress {
  /** City stats counters (wood, mined, fed, rescued, kills, research, chests…). */
  stats: Record<string, number>;
  /** Quests completed. */
  quest: number;
  /** Sum of built building levels (furnace included, as the prototype's `bLvls`). */
  buildingLevels: number;
}

const CITY_XP_KEYS = ['wood', 'mined', 'fed', 'rescued', 'kills', 'research', 'chests'] as const;

/**
 * Chief XP earned by city progress since the last call (prototype `updXP`). The first call only
 * records the baseline. Expedition wins and training grant their XP directly.
 */
export function cityXp(A: ArmyData, cur: CityProgress): number {
  if (!A.xpBase) {
    A.xpBase = { q: cur.quest, bl: cur.buildingLevels };
    for (const k of CITY_XP_KEYS) A.xpBase[k] = cur.stats[k] ?? 0;
    return 0;
  }
  const b = A.xpBase;
  let xp = 0;
  for (const k of CITY_XP_KEYS) {
    const v = cur.stats[k] ?? 0;
    const d = v - (b[k] ?? 0);
    if (d > 0) xp += d * XP_SOURCES[k];
    b[k] = v;
  }
  if (cur.buildingLevels > (b.bl ?? 0))
    xp += (cur.buildingLevels - (b.bl ?? 0)) * ARMY.chief.xpPerBuildingLevel;
  b.bl = cur.buildingLevels;
  if (cur.quest > (b.q ?? 0)) xp += (cur.quest - (b.q ?? 0)) * ARMY.chief.xpPerQuest;
  b.q = cur.quest;
  return xp;
}

// ------------------------------------------------------------------ gear, pets, skins

export function upgradeGear(A: ArmyData, W: Wallet, slot: GearSlotId): number {
  if (!(slot in A.gear)) fail('bad_request');
  const c = gearCost(A.gear[slot]) ?? fail('gear_max');
  if (W.alloy < c.a) fail('not_enough_alloy');
  if (W.coal < c.c) fail('not_enough_resources');
  if (W.gems < c.g) fail('not_enough_gems');
  W.alloy -= c.a;
  W.coal -= c.c;
  W.gems -= c.g;
  return ++A.gear[slot];
}

export function feedPet(A: ArmyData, W: Wallet, id: PetId): number {
  const p = A.pets[id] ?? fail('pet_not_owned');
  if (p.lv >= ARMY.pets.maxLevel) fail('pet_max_level');
  const c = petFeedCost(p.lv);
  if (W.petFood < c) fail('not_enough_pet_food');
  W.petFood -= c;
  return ++p.lv;
}

export function adoptPet(A: ArmyData, W: Wallet, id: PetId): void {
  if (A.pets[id]) fail('pet_owned');
  const price = ARMY.pets.adoptGems[id] ?? fail('pet_locked');
  payGems(W, price);
  A.pets[id] = { lv: 1, readyAt: 0 };
}

export interface PetSkillResult {
  id: PetId;
  reward?: ArmyReward;
  /** Marches sped up by Tailwind (marches arrive in M4). */
  tailwind?: number;
  warcry?: boolean;
}

export function usePetSkill(ctx: ArmyCtx, A: ArmyData, W: Wallet, id: PetId): PetSkillResult {
  const p = A.pets[id] ?? fail('pet_not_owned');
  if (p.readyAt > ctx.now) fail('cooldown');
  p.readyAt = ctx.now + petCooldownMs(id, ctx.petlodgeLv);
  if (id === 'fox') {
    const n = ARMY.pets.foragePerLevel * p.lv;
    const reward = { w: n, c: n };
    giveReward(A, W, reward);
    return { id, reward };
  }
  if (id === 'hound') {
    A.warcry = true;
    return { id, warcry: true };
  }
  return { id, tailwind: 0 };
}

export function buySkin(A: ArmyData, W: Wallet, id: SkinId): void {
  if (!(id in GAME_DATA.skins)) fail('bad_request');
  if (A.skins.includes(id)) fail('skin_owned');
  if (ARMY.skins.giftOnly.includes(id)) fail('skin_gift_only');
  if (ARMY.skins.bundleOnly.includes(id)) fail('skin_bundle_only');
  payGems(W, skinPrice(id));
  A.skins.push(id);
  A.skin = id;
}

export function wearSkin(A: ArmyData, id: SkinId): void {
  if (!A.skins.includes(id)) fail('skin_not_owned');
  A.skin = id;
}

/** Buy a hero outfit with gems; the hero puts it on (M10). */
export function buyHeroSkin(A: ArmyData, W: Wallet, id: HeroSkinId): void {
  if (!isHeroSkinId(id)) fail('bad_request');
  const d = heroSkinDef(id);
  if (!ownsHero(A, d.hero)) fail('hero_not_owned');
  if (A.heroSkins.includes(id)) fail('skin_owned');
  payGems(W, d.gems);
  A.heroSkins.push(id);
  A.heroLook[d.hero] = id;
}

/** Hero `hero` puts on outfit `id`, or their own clothes (`null`). */
export function wearHeroSkin(A: ArmyData, hero: HeroId, id: HeroSkinId | null): void {
  if (id === null) {
    delete A.heroLook[hero];
    return;
  }
  if (!isHeroSkinId(id) || heroSkinDef(id).hero !== hero) fail('bad_request');
  if (!A.heroSkins.includes(id)) fail('skin_not_owned');
  A.heroLook[hero] = id;
}

// ------------------------------------------------------------------ bonuses & power

export const petLv = (A: ArmyData, id: PetId): number => A.pets[id]?.lv ?? 0;

/** Troop bonuses for world battles (prototype `armyBon`). Artifact sets and alliance tech come later. */
export function armyBonus(
  A: ArmyData,
  hero: HeroId | null,
  /** The fight's moment: the combat boosts running then count (M10). */
  now: number,
  extra: { fauna?: boolean; star?: boolean; ironLv?: number } = {},
): Bonus {
  const h =
    hero && A.heroes[hero]
      ? leaderBonus(hero, A.heroes[hero]!.lvl, A.heroes[hero]!.stars)
      : { atk: 0, hp: 0 };
  const sk = skinBonus(A.skin, A.skins);
  const bo = activeBoosts(A, now);
  return {
    atk:
      1 +
      gearStat(A.gear, 'atk') +
      petBonus('hound', petLv(A, 'hound')) +
      h.atk +
      sk.atk +
      bo.atk +
      (A.warcry ? ARMY.battle.warcryAtk : 0) +
      (extra.fauna ? 0.05 : 0) +
      0.03 * (extra.ironLv ?? 0),
    hp: 1 + gearStat(A.gear, 'hp') + gearStat(A.gear, 'def') + h.hp + sk.hp + bo.hp + (extra.star ? 0.05 : 0),
  };
}

/** The Chief's own hits in the city (torch, Flare, hero skill): the outfit worn and Chief's Fury (M10). */
export const chiefDamageMul = (
  A: Pick<ArmyData, 'skin' | 'skins'> & Partial<Pick<ArmyData, 'boosts'>>,
  now: number,
): number => 1 + skinBonus(A.skin, A.skins).chief + activeBoosts(A, now).chief;

export interface PowerInputs {
  furnaceLvl: number;
  /** Sum of levels of built buildings other than the furnace. */
  buildingLevels: number;
  survivors: number;
  warmCells: number;
  /** Troops away on marches (M4). */
  marching?: Troops;
}

export interface PowerBreakdown {
  total: number;
  buildings: number;
  troops: number;
  heroes: number;
  gear: number;
  pets: number;
  chief: number;
  land: number;
}

/** Chief power and its breakdown (prototype `power` and the profile's power bars). */
export function chiefPower(p: PowerInputs, A: ArmyData): PowerBreakdown {
  const P = ARMY.power;
  const buildings = p.furnaceLvl * P.furnacePerLvl + p.buildingLevels * P.buildingPerLvl;
  const troops = troopPow(A.troops) + (p.marching ? troopPow(p.marching) : 0);
  const heroes = ownedHeroes(A).reduce((s, id) => s + heroPowerOf(A, id) * P.heroMult, 0);
  const gear = gearPow(A.gear);
  const pets = (Object.values(A.pets) as PetState[]).reduce((s, x) => s + x.lv * ARMY.pets.powPerLevel, 0);
  const chief = A.chiefLv * P.perChiefLvl;
  const land = p.survivors * P.perSurvivor + Math.floor(p.warmCells * P.perWarmCell);
  return {
    total: buildings + troops + heroes + gear + pets + chief + land,
    buildings,
    troops,
    heroes,
    gear,
    pets,
    chief,
    land,
  };
}

/** Remaining milliseconds of a queue (for speed-ups and the HUD). */
export const queueRemainMs = (q: { endAt: number } | null, now: number): number =>
  q ? Math.max(0, q.endAt - now) : 0;
