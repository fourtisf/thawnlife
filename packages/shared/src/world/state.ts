/**
 * World-map state and actions: marches (send, recall, settle), frontier story, artifacts and ice
 * fishing. Pure transitions on plain JSON (`WorldData`, `WorldObj`, the army and the wallet) that
 * throw `ArmyError(code)`. The server runs them authoritatively (server seeds, objects locked);
 * local single-player mode runs the same code on the prototype map.
 */
import {
  GAME_DATA,
  PVP,
  WORLD,
  type ArtifactId,
  type ArtifactSetId,
  type BeastKind,
  type HeroId,
  type NodeKind,
  type Pacing,
  type StoryChoiceEffect,
} from '@thawline/content';
import { clamp } from '../math';
import { randRange, rngFor } from '../rng';
import {
  TROOP_TYPES,
  addTroops,
  cloneTroops,
  cutTroops,
  emptyTroops,
  fight,
  marchCap,
  petBonus,
  replayOf,
  troopCount,
  troopPow,
  typeCount,
  type Bonus,
  type Replay,
  type Troops,
} from '../army/rules';
import {
  ArmyError,
  addWounded,
  armyBonus,
  giveReward,
  ownsHero,
  petLv,
  type ArmyData,
  type ChiefLevelUp,
  type Wallet,
} from '../army/state';
import type { ObjDef, Point, SiteDef } from './gen';
import type { RaidResult, Res3 } from '../pvp/rules';
import {
  artifactSet,
  baitMax,
  beastArmy,
  beastArtifact,
  beastReward,
  digLoot,
  fishArtifact,
  fishReward,
  gatherLoad,
  gatherMs,
  gatherRate,
  marchSlots,
  marchSpeed,
  minReelMs,
  nodeAmount,
  nodeKey,
  pickTroops,
  rollFish,
  scoutTroops,
  setDone,
  titanMaxHp,
  travelMs,
  type TypeCounts,
  type WorldReward,
} from './rules';

const fail = (code: string): never => {
  throw new ArmyError(code);
};

// ------------------------------------------------------------------ types

export type MarchKind = 'gather' | 'beast' | 'dig' | 'explore' | 'rally' | 'pvp';
/** `rally`: waiting for the Titan rally to set off (M5). */
export type MarchStage = 'rally' | 'out' | 'work' | 'back';

export interface March {
  id: string;
  k: MarchKind;
  /** A world object id, or `site:<chapter>` for a frontier site. */
  tid: string;
  /** Target and home positions (map units) at send time. */
  x: number;
  y: number;
  hx: number;
  hy: number;
  tr: Troops;
  hero: HeroId | null;
  /** Sent, arrives, work ends, return started, back home (ms). */
  t0: number;
  ta: number;
  tw: number | null;
  tb0: number | null;
  tb: number | null;
  st: MarchStage;
  /** Gathering: units reserved at the node on arrival. */
  want: number;
  /** Loot carried home. */
  res: WorldReward | null;
  art: ArtifactId | null;
  /** Seed of this march's random rolls (server-chosen; never sent to clients). */
  seed: number;
  /** Battle report written on arrival. */
  rep: string | null;
  /** Why the march turned back on arrival without working. */
  note: string | null;
  /** Titan rally (M5): the rally id, when the gather ends, and the trip home (ms). Raids (M6) keep their raid id in `rid`. */
  rid?: string;
  tg?: number;
  rt?: number;
  /** Raid (M6): the target city's chief (name and alliance tag at send time). */
  who?: { name: string; tag: string | null };
}

/** A shared world object with its live state. */
export interface WorldObj extends ObjDef {
  /** Node: units left; null = full. */
  left: number | null;
  /** Node: refills at; beast camp / mound: back at. Null = available now. */
  readyAt: number | null;
  /** March working here (gathering or digging). */
  occ: string | null;
  /** Ice Titan HP (rallies arrive in M5). */
  hp: number | null;
}

export const newObj = (d: ObjDef): WorldObj => ({
  ...d,
  left: null,
  readyAt: null,
  occ: null,
  hp: d.k === 'titan' ? titanMaxHp(d.lv) : null,
});

export interface StoryState {
  /** Chapters explored and decided. */
  done: number[];
  /** Choice per chapter (index = chapter), null when undecided. */
  choice: (number | null)[];
  /** Explored chapters waiting for a choice. */
  pending: number[];
}

export interface FishCast {
  id: string;
  seed: number;
  fish: number;
  at: number;
  /** When the fish bites (ms). */
  biteAt: number;
}

/** A player's world state besides the shared objects. Plain JSON. */
export interface WorldData {
  marches: March[];
  story: StoryState;
  arts: ArtifactId[];
  /** Catches per species (index = fish). */
  fish: number[];
  baitAt: number;
  cast: FishCast | null;
  /** Personal frontier sites. */
  sites: SiteDef[];
}

export const newWorld = (now: number, sites: SiteDef[]): WorldData => ({
  marches: [],
  story: { done: [], choice: GAME_DATA.story.map(() => null), pending: [] },
  arts: [],
  fish: GAME_DATA.fishing.fish.map(() => 0),
  baitAt: now,
  cast: null,
  sites,
});

/** The army wallet plus festival tokens and bait (and alliance coins from rallies). */
export type WorldWallet = Wallet & { tokens: number; bait: number; allianceCoins?: number };

/** A Titan rally's outcome, the same for every member (computed once, see `rallyBattle`). */
export interface RallyResult {
  at: number;
  win: boolean;
  dmg: number;
  tier: number;
  kill: boolean;
  /** Share of every member's troops lost. */
  lossA: number;
  titanLv: number;
  /** Titan HP left after the hit (before a kill's level-up) and its max. */
  hpLeft: number;
  maxHp: number;
  enemy: Troops;
  lostEnemy: Troops;
  /** Combined rally power and the titan's. */
  totalPow: number;
  enemyPow: number;
  members: number;
  /** Every member's reward (arrives with the troops). */
  reward: WorldReward;
}

/** What the attacker's city knows of its raid when it settles (M6). */
export interface RaidView {
  id: string;
  /** `shielded`: a shield was up when the march arrived; `cancelled`: the raid is gone. */
  status: 'march' | 'done' | 'shielded' | 'cancelled';
  result: RaidResult | null;
}

/** What a member's city knows of its rally when it settles. */
export interface RallyView {
  id: string;
  status: 'gather' | 'march' | 'done' | 'cancelled';
  result: RallyResult | null;
}

export interface WorldCtx {
  now: number;
  pacing: Pacing;
  vip: number;
  campLv: number;
  infirmaryLv: number;
  furnaceLvl: number;
  /** Ice Fishing Hut level. */
  hutLv: number;
  /** Wagon Yard level. */
  wagonLv?: number;
  /** Barracks level. */
  barracksLv?: number;
  home: Point;
  /** Alliance tech levels (M5): Swift Roads, Iron Discipline. */
  roadsLv: number;
  ironLv: number;
  /** Titan rallies this city's rally marches belong to (M5); missing = cancelled. */
  rally?: (rid: string) => RallyView | null;
  /** Raids this city's raid marches belong to (M6); missing = cancelled. */
  raid?: (rid: string) => RaidView | null;
}

export type WorldStat = 'marches' | 'beasts' | 'gathered' | 'dig' | 'explore' | 'fish' | 'rallies' | 'raids';

export interface BattleReport {
  id: string;
  /** `pvp`: my raid on a city; `def`: a raid on my city (M6). */
  kind: 'beast' | 'rally' | 'pvp' | 'def';
  at: number;
  win: boolean;
  /** A city's `lv` is its Furnace level. */
  target: { t: BeastKind | 'titan' | 'city'; lv: number; x: number; y: number };
  hero: HeroId | null;
  mine: Troops;
  lostMine: Troops;
  wounded: Troops;
  enemy: Troops;
  lostEnemy: Troops;
  minePow: number;
  enemyPow: number;
  /** Loot carried home (arrives with the troops). */
  reward: WorldReward | null;
  replay: Replay;
  /** Titan rally: damage, tier, kill, members and the titan's HP after the hit. */
  rally?: {
    dmg: number;
    tier: number;
    kill: boolean;
    members: number;
    hpLeft: number;
    maxHp: number;
    totalPow: number;
  };
  /** Raids (M6): the other chief, what changed hands and the Watchtower levels in the defence. */
  city?: { name: string; tag: string | null };
  pvp?: { plunder: Res3; towers: number; lost?: Res3 };
}

export interface ArtifactGrant {
  id: ArtifactId;
  dup: boolean;
  set: ArtifactSetId;
  /** This artifact completed its set. */
  setDone: boolean;
}

export interface WorldOutcome {
  reports: BattleReport[];
  /** Marches that arrived and turned back without working, with the reason. */
  turned: { id: string; k: MarchKind; why: string }[];
  returned: { march: March; res: WorldReward | null; art: ArtifactGrant | null }[];
  /** Frontier chapters the scouts found. */
  storyFound: number[];
  /** Object ids whose state changed. */
  dirty: Set<string>;
  /** March ids whose stage changed (still running). */
  changed: Set<string>;
  levelUps: ChiefLevelUp[];
  stats: Partial<Record<WorldStat, number>>;
}

const outcome = (): WorldOutcome => ({
  reports: [],
  turned: [],
  returned: [],
  storyFound: [],
  dirty: new Set(),
  changed: new Set(),
  levelUps: [],
  stats: {},
});

const stat = (o: WorldOutcome, k: WorldStat, n = 1) => {
  o.stats[k] = (o.stats[k] ?? 0) + n;
};

// ------------------------------------------------------------------ objects

/** Refill a node / bring back a camp or mound whose time has come. True when it changed. */
export function normalizeObj(o: WorldObj, now: number): boolean {
  if (o.readyAt === null || now < o.readyAt) return false;
  o.readyAt = null;
  if (o.k === 'node') o.left = null;
  if (o.k === 'dig') o.occ = null;
  return true;
}

/** Units left at a node (prototype `nodeLeft`). */
export function nodeLeft(o: WorldObj, now: number): number {
  if (o.k !== 'node' || !o.t) return 0;
  if (o.readyAt !== null && now >= o.readyAt) return nodeAmount(o.t as NodeKind, o.lv);
  return o.left ?? nodeAmount(o.t as NodeKind, o.lv);
}

/** Beast camp or mound available (prototype `beastUp` / `digUp`). */
export const objUp = (o: WorldObj, now: number): boolean => o.readyAt === null || now >= o.readyAt;

// ------------------------------------------------------------------ bonuses

export interface StoryPerks {
  /** Iron Orchard: +10% production. */
  pump: boolean;
  /** Under the Ice: +8% march speed. */
  charts: boolean;
  /** Winter Engine: +5 Hope. */
  vent: boolean;
}

/** Permanent story perks (prototype `storyProd` / `storySpd` / `storyHope`). */
export const storyPerks = (D: Pick<WorldData, 'story'>): StoryPerks => ({
  pump: D.story.choice[1] === 1,
  charts: D.story.choice[2] === 0,
  vent: D.story.choice[4] === 0,
});

export const storyHope = (D: Pick<WorldData, 'story'>): number =>
  storyPerks(D).vent ? WORLD.story.ventHope : 0;

/** March speed in map units per second. */
export const speedOf = (ctx: Pick<WorldCtx, 'roadsLv'>, A: ArmyData, D: WorldData): number =>
  marchSpeed({
    gear: A.gear,
    owlLv: petLv(A, 'owl'),
    skin: A.skin,
    starSet: setDone(D.arts, 'star'),
    chartsStory: storyPerks(D).charts,
    roadsLv: ctx.roadsLv,
  });

/** Troop bonuses for a world battle, artifact sets included (prototype `armyBon`). */
export const worldBonus = (
  ctx: Pick<WorldCtx, 'ironLv' | 'now'>,
  A: ArmyData,
  D: WorldData,
  hero: HeroId | null,
) =>
  armyBonus(A, hero, ctx.now, {
    fauna: setDone(D.arts, 'fauna'),
    star: setDone(D.arts, 'star'),
    ironLv: ctx.ironLv,
  });

export const slotsOf = (ctx: Pick<WorldCtx, 'vip'>): number => marchSlots(ctx.vip);

/** Heroes free to lead a march. */
export const busyHeroes = (D: WorldData): Set<HeroId> =>
  new Set(D.marches.map((m) => m.hero).filter((h): h is HeroId => !!h));

/** Grant world loot: tokens here, the rest through the army wallet. */
export function giveWorldReward(A: ArmyData, W: WorldWallet, r: WorldReward): ChiefLevelUp[] {
  if (r.tok) W.tokens += r.tok;
  if (r.acoin && W.allianceCoins !== undefined) W.allianceCoins += r.acoin;
  const { tok: _t, acoin: _ac, ...rest } = r;
  return giveReward(A, W, rest);
}

/** Give an artifact; a duplicate becomes festival tokens (prototype `giveArt`). */
export function giveArtifact(D: WorldData, W: WorldWallet, id: ArtifactId): ArtifactGrant {
  const set = artifactSet(id);
  if (D.arts.includes(id)) {
    W.tokens += WORLD.artifacts.dupTokens;
    return { id, dup: true, set, setDone: false };
  }
  D.arts.push(id);
  return { id, dup: false, set, setDone: setDone(D.arts, set) };
}

// ------------------------------------------------------------------ story

export type ChapterState = 'done' | 'ready' | 'locked' | 'heat' | 'open';

/** Prototype `chState`. */
export function chapterState(D: Pick<WorldData, 'story'>, ch: number, furnaceLvl: number): ChapterState {
  const S = D.story;
  if (S.done.includes(ch)) return 'done';
  if (S.pending.includes(ch)) return 'ready';
  if (ch > 0 && !S.done.includes(ch - 1)) return 'locked';
  if (furnaceLvl < (GAME_DATA.story[ch]?.furnaceLvl ?? 99)) return 'heat';
  return 'open';
}

export interface StoryChoiceResult {
  ch: number;
  choice: number;
  /** Everything granted here (choice reward + the chapter reward). */
  reward: WorldReward;
  art: ArtifactGrant;
  /** City effects the caller applies: full furnace, survivors, Hope. */
  effect: StoryChoiceEffect;
  levelUps: ChiefLevelUp[];
  /** The next chapter's lead, and the furnace level it still needs. */
  next: { ch: number; heat: number | null } | null;
}

/** Decide a chapter the scouts found (prototype `openScene` choice handler). */
export function chooseStory(
  ctx: WorldCtx,
  A: ArmyData,
  W: WorldWallet,
  D: WorldData,
  ch: number,
  choice: number,
): StoryChoiceResult {
  const chapter = GAME_DATA.story[ch] ?? fail('bad_request');
  const eff = WORLD.story.choices[ch]?.[choice] ?? fail('bad_request');
  if (D.story.done.includes(ch)) fail('story_done');
  if (!D.story.pending.includes(ch)) fail('story_not_ready');
  D.story.done.push(ch);
  D.story.choice[ch] = choice;
  D.story.pending = D.story.pending.filter((x) => x !== ch);
  const reward: WorldReward = {};
  const add = (r: WorldReward) => {
    for (const [k, v] of Object.entries(r) as [keyof WorldReward, number][]) reward[k] = (reward[k] ?? 0) + v;
  };
  if (eff.reward) add(eff.reward);
  if (eff.xp) add({ xp: eff.xp });
  add(WORLD.story.chooseReward);
  const levelUps = giveWorldReward(A, W, reward);
  const art = giveArtifact(D, W, chapter.artifact as ArtifactId);
  const nx = GAME_DATA.story[ch + 1];
  return {
    ch,
    choice,
    reward,
    art,
    effect: eff,
    levelUps,
    next: nx ? { ch: ch + 1, heat: ctx.furnaceLvl < nx.furnaceLvl ? nx.furnaceLvl : null } : null,
  };
}

// ------------------------------------------------------------------ marches

export type MarchTarget = { kind: 'obj'; o: WorldObj } | { kind: 'site'; s: SiteDef };

export interface SendReq {
  k: MarchKind;
  tid: string;
  /** Troops by type (gather and beast); explore and dig send 10 scouts. */
  n?: TypeCounts;
  hero?: HeroId | null;
}

export const siteId = (ch: number): string => `site:${ch}`;

/** Validate a troop pick and lead hero (march dialog) and take those troops. Does not remove them. */
function pickMarch(
  ctx: WorldCtx,
  A: ArmyData,
  D: WorldData,
  n: TypeCounts | undefined,
  reqHero: HeroId | null | undefined,
): { tr: Troops; hero: HeroId | null } {
  if (!n) return fail('no_troops');
  for (const k of TROOP_TYPES)
    if (!Number.isFinite(n[k]) || n[k] < 0 || n[k] > typeCount(A.troops, k)) fail('not_enough_troops');
  const tr = pickTroops(A.troops, n);
  const total = troopCount(tr);
  if (total <= 0) fail('no_troops');
  if (total > marchCap(ctx.campLv, A.chiefLv, ctx.barracksLv)) fail('march_cap');
  let hero: HeroId | null = null;
  if (reqHero) {
    if (!ownsHero(A, reqHero)) fail('hero_not_owned');
    if (busyHeroes(D).has(reqHero)) fail('hero_busy');
    hero = reqHero;
  }
  return { tr, hero };
}

export const siteOf = (D: WorldData, tid: string): SiteDef | null => {
  const m = /^site:(\d)$/.exec(tid);
  return m ? (D.sites.find((s) => s.ch === Number(m[1])) ?? null) : null;
};

/** Send a march (prototype `openMarch` → `sendMarch`, `sendScouts`). */
export function sendMarch(
  ctx: WorldCtx,
  A: ArmyData,
  D: WorldData,
  target: MarchTarget,
  req: SendReq,
  id: string,
  seed: number,
): March {
  const now = ctx.now;
  if (D.marches.length >= slotsOf(ctx)) fail('march_slots_full');
  if (D.marches.some((m) => m.tid === req.tid)) fail('already_there');
  let tr: Troops;
  let hero: HeroId | null = null;
  let tx: number;
  let ty: number;
  if (req.k === 'explore' || req.k === 'dig') {
    if (req.k === 'explore') {
      if (target.kind !== 'site') return fail('bad_target');
      const st = chapterState(D, target.s.ch, ctx.furnaceLvl);
      if (st === 'heat') fail('needs_furnace');
      if (st !== 'open') fail('site_locked');
      tx = target.s.x;
      ty = target.s.y;
    } else {
      if (target.kind !== 'obj' || target.o.k !== 'dig') return fail('bad_target');
      if (!objUp(target.o, now) || target.o.occ) fail('dig_gone');
      tx = target.o.x;
      ty = target.o.y;
    }
    tr = scoutTroops(A.troops) ?? fail('need_scouts');
  } else {
    if (target.kind !== 'obj') return fail('bad_target');
    const o = target.o;
    if (req.k === 'gather') {
      if (o.k !== 'node') fail('bad_target');
      if (nodeLeft(o, now) <= 0) fail('node_depleted');
    } else {
      if (o.k === 'titan') fail('needs_alliance');
      if (o.k !== 'beast') fail('bad_target');
      if (!objUp(o, now)) fail('beast_gone');
    }
    ({ tr, hero } = pickMarch(ctx, A, D, req.n, req.hero));
    tx = o.x;
    ty = o.y;
  }
  addTroops(A.troops, tr, -1);
  const ms = travelMs(Math.hypot(tx - ctx.home.x, ty - ctx.home.y), speedOf(ctx, A, D));
  const m: March = {
    id,
    k: req.k,
    tid: req.tid,
    x: tx,
    y: ty,
    hx: ctx.home.x,
    hy: ctx.home.y,
    tr,
    hero,
    t0: now,
    ta: now + Math.round(ms),
    tw: null,
    tb0: null,
    tb: null,
    st: 'out',
    want: 0,
    res: null,
    art: null,
    seed: seed >>> 0,
    rep: null,
    note: null,
  };
  D.marches.push(m);
  return m;
}

// ------------------------------------------------------------------ Titan rally (M5)

/** Travel time from this city to a point at its own march speed (ms). */
export const travelFromHome = (ctx: WorldCtx, A: ArmyData, D: WorldData, x: number, y: number): number =>
  Math.round(travelMs(Math.hypot(x - ctx.home.x, y - ctx.home.y), speedOf(ctx, A, D)));

export interface RallyJoinReq {
  rid: string;
  /** The titan's object id and position. */
  tid: string;
  x: number;
  y: number;
  /** When the gather ends and when the rally reaches the titan (ms). */
  tg: number;
  ta: number;
  n?: TypeCounts;
  hero?: HeroId | null;
}

/**
 * Put troops into a Titan rally (prototype `sendMarch('rally')`). The march waits until the gather
 * ends, reaches the titan with the rally at `ta`, and comes home at this city's own speed.
 */
export function joinRallyMarch(
  ctx: WorldCtx,
  A: ArmyData,
  D: WorldData,
  req: RallyJoinReq,
  id: string,
  seed: number,
): March {
  if (D.marches.length >= slotsOf(ctx)) fail('march_slots_full');
  if (D.marches.some((m) => m.rid === req.rid)) fail('already_in_rally');
  if (D.marches.some((m) => m.k === 'rally' && m.tid === req.tid)) fail('already_there');
  if (ctx.now >= req.tg) fail('rally_closed');
  const { tr, hero } = pickMarch(ctx, A, D, req.n, req.hero);
  addTroops(A.troops, tr, -1);
  const m: March = {
    id,
    k: 'rally',
    tid: req.tid,
    x: req.x,
    y: req.y,
    hx: ctx.home.x,
    hy: ctx.home.y,
    tr,
    hero,
    t0: ctx.now,
    ta: req.ta,
    tw: null,
    tb0: null,
    tb: null,
    st: 'rally',
    want: 0,
    res: null,
    art: null,
    seed: seed >>> 0,
    rep: null,
    note: null,
    rid: req.rid,
    tg: req.tg,
    rt: travelFromHome(ctx, A, D, req.x, req.y),
  };
  D.marches.push(m);
  return m;
}

// ------------------------------------------------------------------ raids (M6)

export interface RaidSendReq {
  /** The raid's id and the target (a city tile id, or a prototype rival in local play). */
  rid: string;
  tid: string;
  x: number;
  y: number;
  who: { name: string; tag: string | null };
  n?: TypeCounts;
  hero?: HeroId | null;
}

/**
 * Send a raid (prototype `openMarch('pvp')` → `sendMarch`). The march waits at the target until the
 * raid is resolved (the server resolves it in the defender's city), then comes home with the loot.
 */
export function sendRaidMarch(
  ctx: WorldCtx,
  A: ArmyData,
  D: WorldData,
  req: RaidSendReq,
  id: string,
  seed: number,
): March {
  if (D.marches.length >= slotsOf(ctx)) fail('march_slots_full');
  if (D.marches.some((m) => m.k === 'pvp' && m.tid === req.tid && m.st === 'out')) fail('already_there');
  const { tr, hero } = pickMarch(ctx, A, D, req.n, req.hero);
  addTroops(A.troops, tr, -1);
  const ms = travelFromHome(ctx, A, D, req.x, req.y);
  const m: March = {
    id,
    k: 'pvp',
    tid: req.tid,
    x: req.x,
    y: req.y,
    hx: ctx.home.x,
    hy: ctx.home.y,
    tr,
    hero,
    t0: ctx.now,
    ta: ctx.now + ms,
    tw: null,
    tb0: null,
    tb: null,
    st: 'out',
    want: 0,
    res: null,
    art: null,
    seed: seed >>> 0,
    rep: null,
    note: null,
    rid: req.rid,
    who: { name: req.who.name, tag: req.who.tag },
  };
  D.marches.push(m);
  return m;
}

/** The attacker's bonus for a raid, sent with it (the server fights it later in the defender's city). */
export const raidBonus = (
  ctx: Pick<WorldCtx, 'ironLv' | 'now'>,
  A: ArmyData,
  D: WorldData,
  hero: HeroId | null,
): Bonus => worldBonus(ctx, A, D, hero);

const startBack = (m: March, t: number) => {
  m.st = 'back';
  m.tb0 = t;
  m.tb = t + (m.rt ?? m.ta - m.t0);
};

/** Troops of a march that never left (rally cancelled or left while gathering) go straight home. */
function dissolve(A: ArmyData, D: WorldData, m: March, out: WorldOutcome | null) {
  addTroops(A.troops, m.tr);
  D.marches = D.marches.filter((x) => x !== m);
  if (out) {
    out.changed.delete(m.id);
    out.returned.push({ march: m, res: null, art: null });
  }
}

/** Leave a rally while it gathers (prototype: recall during a rally cancels it). */
export function leaveRallyMarch(A: ArmyData, D: WorldData, id: string): March {
  const m = D.marches.find((x) => x.id === id) ?? fail('march_not_found');
  if (m.st !== 'rally') fail('rally_marching');
  dissolve(A, D, m, null);
  return m;
}

/** Recall a march (prototype `recall`): a gathering march keeps what it has so far. */
export function recallMarch(ctx: WorldCtx, D: WorldData, id: string, objs: Map<string, WorldObj>): March {
  const m = D.marches.find((x) => x.id === id) ?? fail('march_not_found');
  if (m.st === 'back') fail('already_returning');
  // rallies: leave with leaveRallyMarch while gathering; once on the road they go to the end
  if (m.k === 'rally') fail(m.st === 'rally' ? 'rally_use_leave' : 'rally_marching');
  const now = ctx.now;
  // a raid at its target is fighting: it comes home with its result
  if (m.k === 'pvp' && now >= m.ta) fail('raid_arrived');
  if (m.st === 'work') {
    const o = objs.get(m.tid);
    if (m.k === 'gather' && o) {
      const f = clamp((now - m.ta) / ((m.tw ?? now) - m.ta || 1), 0, 1);
      const got = Math.floor(m.want * f);
      if (got > 0 && o.t) m.res = { [nodeKey(o.t as NodeKind)]: got };
      o.left = (o.left ?? 0) + (m.want - got);
      if (o.occ === m.id) o.occ = null;
      o.readyAt = null;
    } else if (m.k === 'dig' && o && o.occ === m.id) {
      // Leaving early: the mound stays for someone else.
      o.occ = null;
      o.readyAt = null;
    }
    m.tb0 = now;
    m.tb = now + (m.ta - m.t0);
  } else {
    m.tb0 = now;
    m.tb = now + (now - m.t0);
  }
  m.st = 'back';
  return m;
}

/** Frost Owl's Tailwind: every march on the road arrives or returns now (prototype). */
export function tailwind(D: WorldData, now: number): number {
  let n = 0;
  for (const m of D.marches) {
    // a rally reaches the titan together, and a raid's target has its warning: only their trips home speed up
    if (m.st === 'out' && m.ta > now && m.k !== 'rally' && m.k !== 'pvp') {
      m.ta = now;
      n++;
    } else if (m.st === 'back' && (m.tb ?? 0) > now) {
      m.tb = now;
      n++;
    }
  }
  return n;
}

/** When the march next changes stage. */
export const nextAt = (m: March): number =>
  m.st === 'rally'
    ? (m.tg ?? m.ta)
    : m.st === 'out'
      ? m.ta
      : m.st === 'work'
        ? (m.tw ?? m.ta)
        : (m.tb ?? m.ta);

/** Object ids the march's next stage needs (for loading and locking). */
export const marchNeeds = (m: March): string | null =>
  m.k === 'explore' || m.k === 'rally' || m.k === 'pvp' || m.st === 'back' ? null : m.tid;

function arrive(
  ctx: WorldCtx,
  A: ArmyData,
  D: WorldData,
  m: March,
  objs: Map<string, WorldObj>,
  out: WorldOutcome,
) {
  const t = m.ta;
  const turn = (why: string) => {
    m.note = why;
    startBack(m, t);
    out.turned.push({ id: m.id, k: m.k, why });
  };
  if (m.k === 'explore') {
    const ch = Number(m.tid.slice(5));
    m.res = { ...WORLD.story.scoutReward };
    startBack(m, t);
    stat(out, 'explore');
    if (!D.story.done.includes(ch) && !D.story.pending.includes(ch)) D.story.pending.push(ch);
    out.storyFound.push(ch);
    return;
  }
  const o = objs.get(m.tid);
  if (!o) return turn('gone');
  if (normalizeObj(o, t)) out.dirty.add(o.id);
  if (m.k === 'dig') {
    if (!objUp(o, t) || (o.occ && o.occ !== m.id)) return turn('dig_gone');
    m.st = 'work';
    m.tw = t + WORLD.march.digSec * 1000;
    m.want = 0;
    o.occ = m.id;
    o.readyAt = m.tw + WORLD.digs.respawnSec * 1000;
    out.dirty.add(o.id);
    return;
  }
  if (m.k === 'gather') {
    const left = nodeLeft(o, t);
    if (left <= 0) return turn('node_depleted');
    if (o.occ && o.occ !== m.id) return turn('node_taken');
    const nt = o.t as NodeKind;
    m.want = Math.min(left, gatherLoad(nt, m.tr));
    const rate = gatherRate(nt, o.lv, {
      fox: petBonus('fox', petLv(A, 'fox')),
      mineSet: setDone(D.arts, 'mine'),
      wagonLv: ctx.wagonLv,
    });
    m.st = 'work';
    m.tw = t + Math.round(gatherMs(m.want, rate));
    o.left = left - m.want;
    o.occ = m.id;
    out.dirty.add(o.id);
    return;
  }
  // beast camp
  if (!objUp(o, t)) return turn('beast_gone');
  const bt = o.t as BeastKind;
  const enemy = beastArmy(bt, o.lv);
  const mine = cloneTroops(m.tr);
  const r = fight(mine, enemy, worldBonus(ctx, A, D, m.hero), { atk: 1, hp: 1 });
  A.warcry = false;
  const lostMine = cutTroops(m.tr, r.lossA);
  const wounded = addWounded(A, ctx.infirmaryLv, lostMine, 1);
  const lostEnemy = cutTroops(cloneTroops(enemy), r.lossD);
  let reward: WorldReward | null = null;
  if (r.win) {
    reward = beastReward(o.lv);
    m.art = beastArtifact(rngFor(m.seed, 'arrive'), o.lv);
    o.readyAt = t + WORLD.beasts.respawnSec * 1000;
    out.dirty.add(o.id);
    stat(out, 'beasts');
  }
  m.res = reward;
  const rep: BattleReport = {
    id: `${m.id}:r`,
    kind: 'beast',
    at: t,
    win: r.win,
    target: { t: bt, lv: o.lv, x: o.x, y: o.y },
    hero: m.hero,
    mine,
    lostMine,
    wounded,
    enemy,
    lostEnemy,
    minePow: troopPow(mine),
    enemyPow: troopPow(enemy),
    reward,
    replay: replayOf('beast', mine, lostMine, enemy, lostEnemy, r.win, m.hero, bt),
  };
  m.rep = rep.id;
  out.reports.push(rep);
  startBack(m, t);
}

/** A rally march reaches the titan: its share of the rally's losses, report and reward. */
function arriveRally(ctx: WorldCtx, A: ArmyData, m: March, r: RallyResult, out: WorldOutcome) {
  const t = m.ta;
  const mine = cloneTroops(m.tr);
  const lostMine = cutTroops(m.tr, r.lossA);
  const wounded = addWounded(A, ctx.infirmaryLv, lostMine, 1);
  m.res = { ...r.reward };
  const rep: BattleReport = {
    id: `${m.id}:r`,
    kind: 'rally',
    at: t,
    win: r.win,
    target: { t: 'titan', lv: r.titanLv, x: m.x, y: m.y },
    hero: m.hero,
    mine,
    lostMine,
    wounded,
    enemy: r.enemy,
    lostEnemy: r.lostEnemy,
    minePow: troopPow(mine),
    enemyPow: r.enemyPow,
    reward: m.res,
    replay: replayOf('rally', mine, lostMine, r.enemy, r.lostEnemy, r.win, m.hero),
    rally: {
      dmg: r.dmg,
      tier: r.tier,
      kill: r.kill,
      members: r.members,
      hpLeft: r.hpLeft,
      maxHp: r.maxHp,
      totalPow: r.totalPow,
    },
  };
  m.rep = rep.id;
  out.reports.push(rep);
  stat(out, 'rallies');
  startBack(m, t);
}

/** A raid march reaches its target: losses, report and plunder from the resolved raid. */
function arriveRaid(ctx: WorldCtx, A: ArmyData, m: March, r: RaidResult, out: WorldOutcome) {
  const t = m.ta;
  const mine = cloneTroops(m.tr);
  const lostMine = cutTroops(m.tr, r.lossA);
  const wounded = addWounded(A, ctx.infirmaryLv, lostMine, PVP.raid.woundedAttack);
  m.res = r.reward ? { ...r.reward } : null;
  const rep: BattleReport = {
    id: `${m.id}:r`,
    kind: 'pvp',
    at: t,
    win: r.win,
    target: { t: 'city', lv: r.fl, x: m.x, y: m.y },
    hero: m.hero,
    mine,
    lostMine,
    wounded,
    enemy: r.def,
    lostEnemy: r.lostDef,
    minePow: troopPow(mine),
    enemyPow: r.defPow,
    reward: m.res,
    replay: replayOf('pvp', mine, lostMine, r.def, r.lostDef, r.win, m.hero),
    city: { name: m.who?.name ?? '', tag: m.who?.tag ?? null },
    pvp: { plunder: { ...r.plunder }, towers: r.towers },
  };
  m.rep = rep.id;
  out.reports.push(rep);
  if (r.win) stat(out, 'raids');
  startBack(m, t);
}

function workDone(m: March, objs: Map<string, WorldObj>, out: WorldOutcome) {
  const t = m.tw ?? m.ta;
  const o = objs.get(m.tid);
  if (m.k === 'dig') {
    const l = digLoot(rngFor(m.seed, 'work'));
    m.res = l.reward;
    m.art = l.art;
    stat(out, 'dig');
    if (o && o.occ === m.id) {
      o.occ = null;
      out.dirty.add(o.id);
    }
  } else if (o && o.t) {
    m.res = { [nodeKey(o.t as NodeKind)]: m.want };
    if (o.occ === m.id) o.occ = null;
    if ((o.left ?? 0) <= 0) {
      o.left = 0;
      o.readyAt = t + WORLD.gather.regrowSec * 1000;
    }
    out.dirty.add(o.id);
  }
  startBack(m, t);
}

function returnHome(A: ArmyData, W: WorldWallet, D: WorldData, m: March, out: WorldOutcome) {
  addTroops(A.troops, m.tr);
  if (m.res) {
    out.levelUps.push(...giveWorldReward(A, W, m.res));
    if (m.k === 'gather')
      stat(out, 'gathered', (m.res.w ?? 0) + (m.res.c ?? 0) + (m.res.m ?? 0) + (m.res.a ?? 0) * 20);
  }
  const art = m.art ? giveArtifact(D, W, m.art) : null;
  D.marches = D.marches.filter((x) => x !== m);
  out.changed.delete(m.id);
  out.returned.push({ march: m, res: m.res, art });
}

/**
 * Advance every march to `ctx.now`, one stage at a time in time order (prototype `updMarches`).
 * `objs` must hold the objects of marches that arrive or finish work (see `marchNeeds`).
 */
export function settleWorld(
  ctx: WorldCtx,
  A: ArmyData,
  W: WorldWallet,
  D: WorldData,
  objs: Map<string, WorldObj>,
): WorldOutcome {
  const out = outcome();
  // a cancelled rally (or one this city was dropped from) sends gathering troops home at once
  if (ctx.rally)
    for (const m of [...D.marches]) {
      if (m.k !== 'rally' || m.st !== 'rally') continue;
      const v = ctx.rally(m.rid ?? '');
      if (!v || v.status === 'cancelled') dissolve(A, D, m, out);
    }
  // rally marches wait here until their rally is resolved (the server resolves it first)
  const blocked = new Set<string>();
  for (let guard = 0; guard < 1000; guard++) {
    let m: March | null = null;
    for (const x of D.marches)
      if (!blocked.has(x.id) && nextAt(x) <= ctx.now && (!m || nextAt(x) < nextAt(m))) m = x;
    if (!m) break;
    if (m.k === 'rally' && m.st !== 'back') {
      // without a rally source (client between syncs) the server decides
      if (!ctx.rally) {
        blocked.add(m.id);
        continue;
      }
      const v = ctx.rally(m.rid ?? '');
      const cancelled = !v || v.status === 'cancelled';
      if (m.st === 'rally') {
        if (cancelled) dissolve(A, D, m, out);
        else {
          m.st = 'out';
          out.changed.add(m.id);
        }
      } else if (cancelled) {
        m.note = 'rally_cancelled';
        startBack(m, m.ta);
        out.turned.push({ id: m.id, k: m.k, why: 'rally_cancelled' });
        out.changed.add(m.id);
      } else if (!v.result) blocked.add(m.id);
      else {
        arriveRally(ctx, A, m, v.result, out);
        out.changed.add(m.id);
      }
      continue;
    }
    if (m.k === 'pvp' && m.st === 'out') {
      // without a raid source (client between syncs) the server decides
      if (!ctx.raid) {
        blocked.add(m.id);
        continue;
      }
      const v = ctx.raid(m.rid ?? '');
      if (!v || v.status === 'cancelled' || v.status === 'shielded') {
        const why = v?.status === 'shielded' ? 'shielded' : 'raid_gone';
        m.note = why;
        startBack(m, m.ta);
        out.turned.push({ id: m.id, k: m.k, why });
      } else if (!v.result) {
        blocked.add(m.id);
        continue;
      } else arriveRaid(ctx, A, m, v.result, out);
      out.changed.add(m.id);
      continue;
    }
    if (m.st === 'out') {
      arrive(ctx, A, D, m, objs, out);
      out.changed.add(m.id);
    } else if (m.st === 'work') {
      workDone(m, objs, out);
      out.changed.add(m.id);
    } else returnHome(A, W, D, m, out);
  }
  return out;
}

/** Troops away on marches (for Chief power). */
export function marchingTroops(D: WorldData): Troops {
  const t = emptyTroops();
  for (const m of D.marches) addTroops(t, m.tr);
  return t;
}

/** Progress 0…1 of the march's current stage (prototype `marchProg`). */
export function marchProgress(m: March, now: number): number {
  if (m.st === 'rally') return clamp((now - m.t0) / Math.max(1, (m.tg ?? m.ta) - m.t0), 0, 1);
  if (m.st === 'out') return clamp((now - m.t0) / Math.max(1, m.ta - m.t0), 0, 1);
  if (m.st === 'work') return clamp((now - m.ta) / Math.max(1, (m.tw ?? m.ta) - m.ta), 0, 1);
  return clamp((now - (m.tb0 ?? now)) / Math.max(1, (m.tb ?? now) - (m.tb0 ?? now)), 0, 1);
}

/** Position 0 (home) … 1 (target) along the route (prototype `marchPos`). */
export function marchPos(m: March, now: number): number {
  if (m.st === 'rally') return 0;
  if (m.st === 'out' && m.k === 'rally')
    return clamp((now - (m.tg ?? m.t0)) / Math.max(1, m.ta - (m.tg ?? m.t0)), 0, 1);
  if (m.st === 'out') return marchProgress(m, now);
  if (m.st === 'work') return 1;
  return 1 - marchProgress(m, now);
}

/** Milliseconds until the march's next stage (prototype `marchRem`). */
export const marchRemain = (m: March, now: number): number => Math.max(0, nextAt(m) - now);

// ------------------------------------------------------------------ fishing

/** Bait regeneration (prototype `updBait`, pacing `baitRegenSec`). */
export function settleBait(ctx: WorldCtx, W: WorldWallet, D: WorldData): void {
  const max = baitMax(ctx.hutLv);
  if (W.bait >= max) {
    D.baitAt = ctx.now;
    return;
  }
  const per = ctx.pacing.baitRegenSec * 1000;
  const n = Math.floor((ctx.now - D.baitAt) / per);
  if (n > 0) {
    W.bait = Math.min(max, W.bait + n);
    D.baitAt += n * per;
  }
}

/** Cast a line: 1 bait, the fish is rolled now (server seed). Replaces an unresolved cast. */
export function castLine(ctx: WorldCtx, W: WorldWallet, D: WorldData, id: string, seed: number): FishCast {
  settleBait(ctx, W, D);
  if (W.bait < 1) fail('no_bait');
  W.bait -= 1;
  const r = rngFor(seed, 'cast');
  const bite = randRange(r, WORLD.fishing.biteSec[0], WORLD.fishing.biteSec[1]);
  const fish = rollFish(r, ctx.hutLv);
  const cast: FishCast = {
    id,
    seed: seed >>> 0,
    fish,
    at: ctx.now,
    biteAt: ctx.now + Math.round(bite * 1000),
  };
  D.cast = cast;
  return cast;
}

export interface CatchResult {
  id: string;
  fish: number;
  ok: boolean;
  reward: WorldReward | null;
  art: ArtifactGrant | null;
  levelUps: ChiefLevelUp[];
}

/** Server-side slack for the earliest believable catch (clock and frame jitter), ms. */
export const REEL_SLACK_MS = 300;

/**
 * Land or lose the cast. The species was fixed at the cast; a catch faster than a perfect reel is
 * refused. Rare+ catches may bring an artifact (prototype `catchIt`).
 */
export function resolveCast(
  ctx: WorldCtx,
  A: ArmyData,
  W: WorldWallet,
  D: WorldData,
  id: string,
  ok: boolean,
): CatchResult {
  const c = D.cast;
  if (!c || c.id !== id) return fail('no_cast');
  if (ctx.now > c.at + WORLD.fishing.castTtlSec * 1000) {
    D.cast = null;
    return fail('cast_expired');
  }
  // a reel that ends impossibly early is refused and the cast stays open
  if (ok && ctx.now < c.biteAt + minReelMs() - REEL_SLACK_MS) fail('too_fast');
  D.cast = null;
  if (!ok) return { id, fish: c.fish, ok: false, reward: null, art: null, levelUps: [] };
  const reward = fishReward(c.fish);
  const levelUps = giveWorldReward(A, W, reward);
  D.fish[c.fish] = (D.fish[c.fish] ?? 0) + 1;
  const a = fishArtifact(rngFor(c.seed, 'art'), c.fish);
  return { id, fish: c.fish, ok: true, reward, art: a ? giveArtifact(D, W, a) : null, levelUps };
}

export function buyBait(W: WorldWallet): void {
  const B = WORLD.fishing.bait.buy;
  if (W.gems < B.gems) fail('not_enough_gems');
  W.gems -= B.gems;
  W.bait += B.n;
}

/** Chapter heads-up for the story mails: true when furnace level `lvl` opens chapter `ch`. */
export const chapterNeeds = (ch: number): number => GAME_DATA.story[ch]?.furnaceLvl ?? 99;
