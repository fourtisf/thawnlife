/**
 * PvP rules (M6): protection and the Peace Shield, scouting, the raid battle and its plunder, the
 * prototype's simulated rivals and NPC raids (local play), the arena and ranking seasons. Pure and
 * deterministic: the server resolves every raid once (in the defender's transaction) and both
 * cities apply the same `RaidResult`.
 */
import { CITY, PVP, type HeroId, type Pacing, type RankBoard } from '@thawline/content';
import { clamp } from '../math';
import { randInt, randRange, type Rng } from '../rng';
import {
  HERO_IDS,
  cloneTroops,
  cutTroops,
  emptyTroops,
  fight,
  makeArmy,
  replayOf,
  troopPow,
  type Bonus,
  type Replay,
  type Troops,
  winChance,
} from '../army/rules';
import type { RivalDef } from '../world/gen';
import { loadOf, type WorldReward } from '../world/rules';

// ------------------------------------------------------------------ protection

/** End of newbie protection (0 once given up by attacking). */
export const newbieUntil = (
  createdAt: number,
  givenUp: boolean,
  P: Pick<Pacing, 'newbieProtectionSec'>,
): number => (givenUp ? 0 : createdAt + P.newbieProtectionSec * 1000);

/** A city can't be scouted or raided until this time (Peace Shield or newbie protection). */
export const protectedUntil = (shieldUntil: number, newbie: number): number => Math.max(shieldUntil, newbie);

/** A Peace Shield on top of the one already up (prototype alliance shop: `max(now, until) + 2 h`). */
export const raiseShield = (until: number, now: number, sec: number): number =>
  Math.max(until, now) + sec * 1000;

/** A scout report the card still shows (prototype: fresh for 10 minutes). */
export const scoutFresh = (at: number | undefined, now: number): boolean =>
  at !== undefined && now - at < PVP.scout.freshSec * 1000;

// ------------------------------------------------------------------ raids

export interface Res3 {
  w: number;
  c: number;
  m: number;
}

/**
 * What a winning raid carries off (prototype `arrive` pvp branch): the same share of each of wood,
 * coal and meat, at most 35 % and no more than the survivors can carry.
 */
export function plunder(stock: Res3, load: number): Res3 {
  const s = {
    w: Math.max(0, Math.floor(stock.w)),
    c: Math.max(0, Math.floor(stock.c)),
    m: Math.max(0, Math.floor(stock.m)),
  };
  const tot = s.w + s.c + s.m;
  const f = Math.min(PVP.raid.plunderMax, Math.max(0, load) / Math.max(1, tot));
  return {
    w: Math.min(s.w, Math.round(s.w * f)),
    c: Math.min(s.c, Math.round(s.c * f)),
    m: Math.min(s.m, Math.round(s.m * f)),
  };
}

/** Defence bonus: the city's own troop bonus plus Watchtowers (prototype `resolveRaid`). */
/** Palisade: the attack and health it gives troops defending a raid (+4 % per level). */
export const palisadeDef = (lvl: number): number =>
  CITY.palisade.defPerLvl * clamp(lvl, 0, CITY.furnace.maxLevel);

export const defenceBonus = (base: Bonus, towerLevels: number, palisadeLv = 0): Bonus => ({
  atk: base.atk + PVP.raid.towerPerLvl * towerLevels + palisadeDef(palisadeLv),
  hp: base.hp + PVP.raid.towerPerLvl * towerLevels + palisadeDef(palisadeLv),
});

/** Who fought (names as they were when the raid was resolved). */
export interface RaidSide {
  id: string;
  name: string;
  tag: string | null;
}

/** A raid's outcome, computed once and applied by both cities. */
export interface RaidResult {
  /** Arrival time (ms). */
  at: number;
  win: boolean;
  /** Share of the attacker's march lost (the attacker's city cuts its own march with it). */
  lossA: number;
  /** Share of the defenders lost. */
  lossD: number;
  /** Share of each resource carried off (0 on a loss). */
  share: number;
  att: Troops;
  lostAtt: Troops;
  /** Defenders at home and their losses. */
  def: Troops;
  lostDef: Troops;
  attPow: number;
  defPow: number;
  /** Watchtower levels in the defence and the defender's leader hero. */
  towers: number;
  defHero: HeroId | null;
  /** Taken from the defender. */
  plunder: Res3;
  /** The attacker's spoils (plunder plus XP and alloy), null on a loss. */
  reward: WorldReward | null;
  /** The defender's Furnace level at the time. */
  fl: number;
}

export interface RaidDefence {
  troops: Troops;
  bonus: Bonus;
  stock: Res3;
  towers: number;
  hero: HeroId | null;
  fl: number;
}

/** The raid battle: the march against every troop at home (prototype `arrive` and `resolveRaid`). */
export function raidBattle(att: Troops, ab: Bonus, d: RaidDefence, at: number): RaidResult {
  const r = fight(cloneTroops(att), cloneTroops(d.troops), ab, d.bonus);
  const survivors = cloneTroops(att);
  const lostAtt = cutTroops(survivors, r.lossA);
  const lostDef = cutTroops(cloneTroops(d.troops), r.lossD);
  const pl = r.win ? plunder(d.stock, loadOf(survivors)) : { w: 0, c: 0, m: 0 };
  const tot = Math.max(1, d.stock.w + d.stock.c + d.stock.m);
  return {
    at,
    win: r.win,
    lossA: r.lossA,
    lossD: r.lossD,
    share: r.win ? Math.min(PVP.raid.plunderMax, loadOf(survivors) / tot) : 0,
    att: cloneTroops(att),
    lostAtt,
    def: cloneTroops(d.troops),
    lostDef,
    attPow: troopPow(att),
    defPow: troopPow(d.troops),
    towers: d.towers,
    defHero: d.hero,
    plunder: pl,
    reward: r.win ? { ...pl, ...PVP.raid.winReward } : null,
    fl: d.fl,
  };
}

/** The defender's replay (their troops on the left). */
export const defenceReplay = (r: RaidResult): Replay =>
  replayOf('def', r.def, r.lostDef, r.att, r.lostAtt, !r.win, r.defHero);

// ------------------------------------------------------------------ prototype rivals (local play)

/** What the prototype remembered of each rival: damage dealt and loot taken, both recovering. */
export interface RivalMemory {
  dmg: number;
  loot: number;
  t: number;
}

/** Recover damage and loot since the last look (prototype `rivalState`, mutates and returns `s`). */
export function rivalRecover(s: RivalMemory, now: number): RivalMemory {
  const rec = (now - s.t) / PVP.rival.recoverMs;
  s.dmg = Math.max(0, s.dmg - rec);
  s.loot = Math.max(0, s.loot - rec);
  s.t = now;
  return s;
}

export const newRivalMemory = (now: number): RivalMemory => ({ dmg: 0, loot: 0, t: now });

/** Prototype `rivalPow`: scales with my power and wobbles slowly. */
export const rivalPow = (r: Pick<RivalDef, 'f'>, myPow: number, now: number): number =>
  Math.round(
    r.f *
      Math.max(PVP.rival.minPow, myPow) *
      (1 + PVP.rival.wobble * Math.sin(now / PVP.rival.wobbleMs + r.f * 9)),
  );

const rivalTier = (r: Pick<RivalDef, 'f'>): number => clamp(Math.floor(r.f * PVP.rival.tierPerFactor), 0, 3);

/** Prototype `rivalArmy` (call `rivalRecover` first). */
export const rivalArmy = (r: Pick<RivalDef, 'f' | 'w'>, myPow: number, now: number, s: RivalMemory): Troops =>
  makeArmy(Math.round(rivalPow(r, myPow, now) * PVP.rival.army * (1 - s.dmg)), r.w, rivalTier(r));

/** Prototype `rivalRes`: what a rival has to loot (call `rivalRecover` first). */
export function rivalRes(r: Pick<RivalDef, 'f'>, myPow: number, now: number, s: RivalMemory): Res3 {
  const p = rivalPow(r, myPow, now) * (1 - s.loot);
  const L = PVP.rival.loot;
  return { w: Math.round(p * L.w), c: Math.round(p * L.c), m: Math.round(p * L.m) };
}

/** Prototype `rivalShield`: shielded rivals raise it every other half hour. */
export const rivalShield = (r: Pick<RivalDef, 'sh'>, now: number): boolean =>
  r.sh && Math.floor(now / PVP.rival.shieldPeriodMs) % 2 === 0;

/** A rival's walls (prototype `1 + 0.03 × fl`). */
export const rivalBonus = (r: Pick<RivalDef, 'fl'>): Bonus => ({
  atk: 1 + PVP.rival.flBonus * r.fl,
  hp: 1 + PVP.rival.flBonus * r.fl,
});

/**
 * Raid a prototype rival (local play): the same battle as a real raid against the rival's army and
 * loot, then the rival remembers the damage and the loot taken (prototype `arrive` pvp branch).
 */
export function raidRival(
  r: RivalDef,
  s: RivalMemory,
  myPow: number,
  att: Troops,
  ab: Bonus,
  at: number,
): RaidResult {
  rivalRecover(s, at);
  const stock = rivalRes(r, myPow, at, s);
  const res = raidBattle(
    att,
    ab,
    {
      troops: rivalArmy(r, myPow, at, s),
      bonus: rivalBonus(r),
      stock,
      towers: 0,
      hero: null,
      fl: r.fl,
    },
    at,
  );
  s.dmg = Math.min(PVP.rival.maxDmg, s.dmg + res.lossD * PVP.rival.dmgPerLoss);
  if (res.win) s.loot = Math.min(PVP.rival.maxLoot, s.loot + res.share);
  return res;
}

/** Rivals that may raid the city (prototype `updRaids`: unshielded, factor ≤ 1.4). */
export const raidingRivals = (rivals: readonly RivalDef[], now: number): RivalDef[] =>
  rivals.filter((r) => !rivalShield(r, now) && r.f <= PVP.npcRaid.maxFactor);

/** NPC raids start once the War Camp stands or the Chief reaches level 4 (prototype `updRaids`). */
export const npcRaidsOn = (campLv: number, chiefLv: number): boolean =>
  campLv > 0 || chiefLv >= PVP.npcRaid.chiefLv;

export interface NpcRaidResult {
  /** True when the raiders won (the city lost resources). */
  raided: boolean;
  enemy: Troops;
  lostEnemy: Troops;
  def: Troops;
  lostDef: Troops;
  towers: number;
  /** Resources the city lost. */
  loss: Res3 | null;
  replay: Replay;
}

/**
 * An NPC raid lands (prototype `resolveRaid`): raiders at 12 % of the rival's power against the
 * troops at home with the city's bonus and Watchtowers. A lost defence costs 15 % of wood, coal
 * and meat. The caller cuts its troops by `lostDef` and wounds 80 % of them.
 */
export function npcRaid(
  r: RivalDef,
  myPow: number,
  now: number,
  home: Troops,
  defBonus: Bonus,
  towers: number,
  stock: Res3,
  hero: HeroId | null,
  palisadeLv = 0,
): NpcRaidResult {
  const enemy = makeArmy(Math.round(rivalPow(r, myPow, now) * PVP.npcRaid.army), r.w, rivalTier(r));
  const res = fight(
    cloneTroops(enemy),
    cloneTroops(home),
    rivalBonus(r),
    defenceBonus(defBonus, towers, palisadeLv),
  );
  const lostDef = cutTroops(cloneTroops(home), res.lossD);
  const lostEnemy = cutTroops(cloneTroops(enemy), res.lossA);
  const L = PVP.npcRaid.loss;
  const loss = res.win
    ? { w: Math.round(stock.w * L), c: Math.round(stock.c * L), m: Math.round(stock.m * L) }
    : null;
  return {
    raided: res.win,
    enemy,
    lostEnemy,
    def: cloneTroops(home),
    lostDef,
    towers,
    loss,
    replay: replayOf('def', home, lostDef, enemy, lostEnemy, !res.win, hero),
  };
}

// ------------------------------------------------------------------ arena

export interface ArenaHero {
  id: HeroId;
  lvl: number;
  stars: number;
}

/** An opponent offered in the arena list. */
export interface ArenaOpp {
  /** Player id, or `bot:<n>` for a filler. */
  id: string;
  name: string;
  /** State number ("[#219]"). */
  state: number;
  pow: number;
  heroes: ArenaHero[];
  bot: boolean;
}

/** Target powers of the three opponents (prototype `genOpps` multiples of my team power). */
export const arenaTargets = (teamPow: number): number[] =>
  PVP.arena.oppMults.map((m) => Math.max(PVP.arena.minPow, teamPow) * m);

/** A generated opponent (the prototype's `genOpps`) when too few real teams are close enough. */
export function botOpp(rng: Rng, target: number, i: number): ArenaOpp {
  const names = PVP.arena.botNames;
  const j = PVP.arena.oppJitter;
  return {
    id: `bot:${i}:${Math.floor(rng() * 1e9)}`,
    name: names[Math.floor(rng() * names.length)]!,
    state: randInt(rng, 100, 999),
    pow: Math.round(target * randRange(rng, j[0], j[1])),
    heroes: [0, 1, 2].map(() => ({ id: HERO_IDS[Math.floor(rng() * HERO_IDS.length)]!, lvl: 1, stars: 1 })),
    bot: true,
  };
}

export interface ArenaBattle {
  chance: number;
  win: boolean;
  /** The attacker's point change and the defender's (0 for bots). */
  delta: number;
  defDelta: number;
  /** Seed for the client's battle animation. */
  anim: number;
}

/** One arena fight (prototype `runBattle` chance, point deltas). */
export function arenaBattle(rng: Rng, teamPow: number, oppPow: number, bot: boolean): ArenaBattle {
  const chance = winChance(teamPow, Math.max(1, oppPow));
  const win = rng() < chance;
  const A = PVP.arena;
  const delta = win ? randInt(rng, A.winPts[0], A.winPts[1]) : -randInt(rng, A.lossPts[0], A.lossPts[1]);
  const defDelta = bot ? 0 : -Math.trunc(delta * A.defenderShare);
  return { chance, win, delta, defDelta, anim: Math.floor(rng() * 2 ** 31) };
}

/** Points never drop below 0 (prototype `Math.max(0, …)`). */
export const arenaPoints = (pts: number, delta: number): number => Math.max(0, pts + delta);

export interface Tickets {
  n: number;
  at: number;
}

/** Ticket regeneration (prototype: +1 every 2 minutes up to 5; like expedition energy). */
export function regenTickets(T: Tickets, now: number, P: Pick<Pacing, 'arenaTicketRegenSec'>): Tickets {
  const cap = PVP.arena.tickets;
  const step = P.arenaTicketRegenSec * 1000;
  if (T.n >= cap) return { n: T.n, at: now };
  let { n, at } = T;
  if (!at) at = now;
  const k = Math.min(cap - n, Math.floor((now - at) / step));
  if (k > 0) {
    n += k;
    at += k * step;
  }
  if (n >= cap) at = now;
  return { n, at };
}

// ------------------------------------------------------------------ seasons

const seasonMs = PVP.season.lengthSec * 1000;

/** Season number at `now` (weekly, from Monday 2026-01-05 00:00 UTC). */
export const seasonOf = (now: number): number => Math.floor((now - PVP.season.epochMs) / seasonMs);
export const seasonStart = (s: number): number => PVP.season.epochMs + s * seasonMs;
export const seasonEnd = (s: number): number => seasonStart(s + 1);

/** Gems for finishing a season at `rank` on `board` (0 = none). */
export function rankReward(board: RankBoard, rank: number): number {
  for (const b of PVP.season.rewards[board]) if (rank >= b.from && rank <= b.to) return b.g;
  return 0;
}

/** Empty troops, re-exported for callers building a defence. */
export const noTroops = emptyTroops;
