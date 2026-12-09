/**
 * The weekly alliance boss, the Ice Wyrm: one shared HP pool per alliance in five phases. It
 * resets at the UTC week boundary (`weekOf`), every member has a few free attacks per UTC day, and
 * an attack's damage comes from the attacker's own lineup through the deterministic battle model
 * (never from a client number). Pure functions over plain JSON: the server and local play run the
 * same code. Tuning lives in `ALLIANCE.boss` (`@thawline/content`).
 */
import { ALLIANCE, ARMY, GAME_DATA, type HeroId } from '@thawline/content';
import {
  TROOP_TYPES,
  emptyTroops,
  fight,
  typeCount,
  type Bonus,
  type TroopType,
  type Troops,
} from '../army/rules';
import { heroTroop, leadsTroops, teamPow, type ArmyData } from '../army/state';
import { dayOf, nextDayAt, weekEndAt, weekOf } from '../live/rules';
import { AllianceError } from './rules';

const B = ALLIANCE.boss;
const fail = (code: string): never => {
  throw new AllianceError(code);
};

/** Number of phases. */
export const BOSS_PHASES = B.phaseHp.length;

// ------------------------------------------------------------------ HP and phases

/** HP of each phase at a level (Lv.1 = `phaseHp`, ×`hpGrowth` per level, rounded to 1 000). */
export function bossPhaseHp(lv: number): number[] {
  const m = Math.pow(B.hpGrowth, Math.max(0, clampLv(lv) - 1));
  return B.phaseHp.map((h) => Math.round((h * m) / 1000) * 1000);
}

export const bossTotalHp = (lv: number): number => bossPhaseHp(lv).reduce((a, b) => a + b, 0);

/** Phases fully broken (0..5) by `dmg` damage. */
export function bossBroken(dmg: number, lv: number): number {
  let n = 0;
  let acc = 0;
  for (const h of bossPhaseHp(lv)) {
    acc += h;
    if (dmg >= acc) n++;
    else break;
  }
  return n;
}

/** The phase being fought (1..5); 5 stays once it is defeated. */
export const bossPhaseOf = (dmg: number, lv: number): number =>
  Math.min(BOSS_PHASES, bossBroken(dmg, lv) + 1);

/** HP still standing in the current phase. */
export function bossPhaseLeft(dmg: number, lv: number): number {
  let acc = 0;
  for (const h of bossPhaseHp(lv)) {
    acc += h;
    if (dmg < acc) return acc - dmg;
  }
  return 0;
}

const clampLv = (lv: number): number => Math.max(1, Math.min(B.maxLv, Math.floor(lv) || 1));

// ------------------------------------------------------------------ the alliance's pool

/** The alliance's boss for one week. `paid`: phases whose rewards were already sent. */
export interface BossAlly {
  week: number;
  lv: number;
  dmg: number;
  hits: number;
  paid: number;
  /** Phases broken last week (shown on the screen). */
  prev: number;
}

export const newBossAlly = (now: number, lv = 1): BossAlly => ({
  week: weekOf(now),
  lv: clampLv(lv),
  dmg: 0,
  hits: 0,
  paid: 0,
  prev: 0,
});

/** Next week's level after a week that broke `broken` phases. */
export function nextBossLv(lv: number, broken: number): number {
  if (broken >= BOSS_PHASES) return clampLv(lv + 1);
  if (broken < B.holdFrom - 1) return clampLv(lv - 1);
  return clampLv(lv);
}

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/**
 * Read a stored pool (any JSON or null) and roll it to the week of `now`: a new week starts at
 * full HP, at the level the last week earned; weeks nobody fought count as nothing broken.
 */
export function bossAllyOf(raw: unknown, now: number): BossAlly {
  const week = weekOf(now);
  const r = raw && typeof raw === 'object' ? (raw as Partial<BossAlly>) : null;
  if (!r) return newBossAlly(now);
  const s: BossAlly = {
    week: num(r.week, week),
    lv: clampLv(num(r.lv, 1)),
    dmg: Math.max(0, num(r.dmg)),
    hits: Math.max(0, num(r.hits)),
    paid: Math.max(0, Math.min(BOSS_PHASES, num(r.paid))),
    prev: Math.max(0, Math.min(BOSS_PHASES, num(r.prev))),
  };
  rollBossWeek(s, now);
  return s;
}

/** Move the pool to the week of `now` (no-op inside the same week). True when it rolled. */
export function rollBossWeek(s: BossAlly, now: number): boolean {
  const week = weekOf(now);
  if (s.week >= week) return false;
  const broken = bossBroken(s.dmg, s.lv);
  let lv = nextBossLv(s.lv, broken);
  for (let w = s.week + 1; w < week; w++) lv = nextBossLv(lv, 0);
  Object.assign(s, { week, lv, dmg: 0, hits: 0, paid: 0, prev: s.week === week - 1 ? broken : 0 });
  return true;
}

/** Phases broken but not yet paid; marks them paid. Rewards go out once per phase per week. */
export function takeBossPhases(s: BossAlly): number[] {
  const broken = bossBroken(s.dmg, s.lv);
  const out: number[] = [];
  for (let p = s.paid + 1; p <= broken; p++) out.push(p);
  s.paid = Math.max(s.paid, broken);
  return out;
}

// ------------------------------------------------------------------ a member's attacks

/**
 * A member's boss record: attacks used on `day`, and damage dealt this `week` to alliance `aid`
 * (total, attacks, best single hit). `best` is the all-time best hit.
 */
export interface BossMe {
  day: string;
  used: number;
  week: number;
  aid: string | null;
  dmg: number;
  hits: number;
  wbest: number;
  best: number;
}

export const newBossMe = (): BossMe => ({
  day: '',
  used: 0,
  week: 0,
  aid: null,
  dmg: 0,
  hits: 0,
  wbest: 0,
  best: 0,
});

export function bossMeOf(raw: unknown): BossMe {
  const r = raw && typeof raw === 'object' ? (raw as Partial<BossMe>) : {};
  return {
    day: typeof r.day === 'string' ? r.day : '',
    used: Math.max(0, num(r.used)),
    week: num(r.week),
    aid: typeof r.aid === 'string' ? r.aid : null,
    dmg: Math.max(0, num(r.dmg)),
    hits: Math.max(0, num(r.hits)),
    wbest: Math.max(0, num(r.wbest)),
    best: Math.max(0, num(r.best)),
  };
}

/**
 * Roll a member's record to `now`: a new UTC day refills the attacks; a new week or another
 * alliance starts the damage over (the attacks used today stay used).
 */
export function settleBossMe(me: BossMe, now: number, aid: string | null): void {
  const day = dayOf(now);
  if (me.day !== day) {
    me.day = day;
    me.used = 0;
  }
  const week = weekOf(now);
  if (me.week !== week || me.aid !== aid) {
    me.week = week;
    me.aid = aid;
    me.dmg = 0;
    me.hits = 0;
    me.wbest = 0;
  }
}

/** Attacks left today. */
export const bossLeft = (me: Pick<BossMe, 'day' | 'used'>, now: number): number =>
  Math.max(0, B.attacksPerDay - (me.day === dayOf(now) ? me.used : 0));

/** This week's damage when the record belongs to that week and alliance, else 0. */
export const bossWeekDmg = (me: BossMe, now: number, aid: string | null): BossMe =>
  me.week === weekOf(now) && me.aid === aid ? me : { ...me, dmg: 0, hits: 0, wbest: 0 };

// ------------------------------------------------------------------ damage

/** The troop type the boss fights like in a phase. */
export const bossKind = (phase: number): TroopType =>
  B.fightsLike[Math.max(0, Math.min(BOSS_PHASES, phase) - 1)]!;

/** Its weakness: the type that beats the type it fights like. */
export const bossWeak = (phase: number): TroopType =>
  (GAME_DATA.troops.beatenBy as Record<TroopType, TroopType>)[bossKind(phase)];

/** Extra damage the weakness gives when the whole lineup uses it (share of the boss's army × counter bonus). */
export const bossWeakBonus = (): number => ARMY.battle.counterBonus * B.mainShare;

/** The boss's army shape for the battle model (only the type shares matter). */
export function bossArmy(phase: number): Troops {
  const t = emptyTroops();
  const main = bossKind(phase);
  const N = 10_000;
  for (const k of TROOP_TYPES)
    t[k][0] = Math.round(k === main ? N * B.mainShare : (N * (1 - B.mainShare)) / 2);
  return t;
}

/** The troops an attack brings: every soldier at home of the types the lineup's heroes lead. */
export function bossTroops(A: ArmyData, team: readonly HeroId[]): Troops {
  const tr = emptyTroops();
  const kinds = new Set(team.filter((id) => leadsTroops(A, id)).map((id) => heroTroop(A, id)));
  for (const k of kinds) tr[k] = A.troops[k].map((n) => Math.max(0, Math.floor(n)));
  return tr;
}

export interface BossPower {
  /** Damage before the ±spread roll. */
  base: number;
  /** The battle model's damage for the lineup's troops, and the lineup's Hero Power. */
  troopDmg: number;
  heroPow: number;
  /** Soldiers brought. */
  men: number;
}

/** What a lineup deals to the boss in one attack (before the roll). */
export function bossPower(A: ArmyData, team: readonly HeroId[], bonus: Bonus, phase: number): BossPower {
  const tr = bossTroops(A, team);
  const men = TROOP_TYPES.reduce((s, k) => s + typeCount(tr, k), 0);
  const troopDmg = men > 0 ? fight(tr, bossArmy(phase), bonus, { atk: 1, hp: 1 }).dA : 0;
  const heroPow = teamPow(A, [...team]);
  return { base: Math.round(troopDmg * B.troopMul + heroPow * B.heroMul), troopDmg, heroPow, men };
}

/** Apply the roll (0..1) to a base damage: ±`spread`, at least 1. */
export const bossRoll = (base: number, roll: number): number =>
  Math.max(1, Math.round(base * (1 - B.spread + 2 * B.spread * Math.max(0, Math.min(1, roll)))));

// ------------------------------------------------------------------ rewards

export interface BossReward {
  g?: number;
  t?: number;
  s5?: number;
  s60?: number;
  sh?: Partial<Record<HeroId, number>>;
}

/** Paid at once for every attack. */
export const bossAttackReward = (): BossReward => ({ ...B.attackReward });

/** Phase `phase` reward for every member (gems and tomes grow with the level; shards of the banner hero). */
export function bossPhaseReward(phase: number, lv: number, banner: HeroId): BossReward {
  const R = B.phaseReward[Math.max(0, Math.min(BOSS_PHASES, phase) - 1)]!;
  const m = 1 + B.rewardPerLv * (clampLv(lv) - 1);
  const r: BossReward = {};
  if (R.g) r.g = Math.round(R.g * m);
  if (R.t) r.t = Math.round(R.t * m);
  if (R.s5) r.s5 = R.s5;
  if (R.s60) r.s60 = R.s60;
  if (R.sh) r.sh = { [banner]: R.sh };
  return r;
}

// ------------------------------------------------------------------ one attack

export interface BossAttackInput {
  A: ArmyData;
  team: readonly HeroId[];
  /** The lineup's troop bonus (leader hero, gear, pets, boosts, alliance tech; no Warcry). */
  bonus: Bonus;
  /** The alliance id (records damage to that alliance). */
  aid: string;
  now: number;
  /** 0..1, the damage roll; `anim` seeds the client's animation only. */
  roll: number;
  anim: number;
}

export interface BossAttackResult {
  week: number;
  lv: number;
  /** The phase attacked (1..5), damage landed (capped at the HP left) and the pool before/after. */
  phase: number;
  dmg: number;
  before: number;
  after: number;
  total: number;
  /** Phases this attack broke, and whether it finished the boss. */
  broke: number[];
  defeated: boolean;
  /** Attacks left today, my weekly damage, attacks and best hit, and the all-time best. */
  left: number;
  mine: number;
  hits: number;
  best: number;
  newBest: boolean;
  reward: BossReward;
  weak: TroopType;
  team: HeroId[];
  heroPow: number;
  troopDmg: number;
  anim: number;
}

/**
 * One attack: spends a daily attack, computes the damage from the lineup and lands it on the
 * pool. Both records are updated in place; the caller grants `reward`, sends the phase rewards
 * (`takeBossPhases`) and saves. Throws `boss_no_attacks`, `boss_defeated`, `no_team`.
 */
export function bossAttack(ally: BossAlly, me: BossMe, i: BossAttackInput): BossAttackResult {
  rollBossWeek(ally, i.now);
  settleBossMe(me, i.now, i.aid);
  if (bossLeft(me, i.now) <= 0) fail('boss_no_attacks');
  const total = bossTotalHp(ally.lv);
  const brokenBefore = bossBroken(ally.dmg, ally.lv);
  if (brokenBefore >= BOSS_PHASES) fail('boss_defeated');
  if (!i.team.length) fail('no_team');
  const phase = brokenBefore + 1;
  const p = bossPower(i.A, i.team, i.bonus, phase);
  const dmg = Math.min(bossRoll(p.base, i.roll), total - ally.dmg);
  const before = ally.dmg;
  ally.dmg += dmg;
  ally.hits++;
  me.used++;
  me.dmg += dmg;
  me.hits++;
  me.wbest = Math.max(me.wbest, dmg);
  const newBest = dmg > me.best;
  if (newBest) me.best = dmg;
  const brokenAfter = bossBroken(ally.dmg, ally.lv);
  const broke: number[] = [];
  for (let n = brokenBefore + 1; n <= brokenAfter; n++) broke.push(n);
  return {
    week: ally.week,
    lv: ally.lv,
    phase,
    dmg,
    before,
    after: ally.dmg,
    total,
    broke,
    defeated: brokenAfter >= BOSS_PHASES,
    left: bossLeft(me, i.now),
    mine: me.dmg,
    hits: me.hits,
    best: me.best,
    newBest,
    reward: bossAttackReward(),
    weak: bossWeak(phase),
    team: [...i.team],
    heroPow: p.heroPow,
    troopDmg: Math.round(p.troopDmg),
    anim: i.anim,
  };
}

// ------------------------------------------------------------------ what the screen shows

/** The boss as the HUD shows it (`SyncPayload.alliance.boss`, local play the same). */
export interface BossSummary {
  week: number;
  /** When this week's boss resets (ms). */
  endsAt: number;
  lv: number;
  dmg: number;
  total: number;
  /** Phases broken (0..5) and the phase being fought (1..5). */
  broken: number;
  phase: number;
  /** Attacks left today, the daily allowance, and when they refill (ms). */
  left: number;
  max: number;
  refillAt: number;
  /** My damage and attacks this week, and my all-time best hit. */
  mine: number;
  hits: number;
  best: number;
  /** Phases broken last week. */
  prev: number;
}

export function bossSummary(ally: BossAlly, me: BossMe, now: number, aid: string | null): BossSummary {
  const wk = bossWeekDmg(me, now, aid);
  const broken = bossBroken(ally.dmg, ally.lv);
  return {
    week: ally.week,
    endsAt: weekEndAt(ally.week),
    lv: ally.lv,
    dmg: ally.dmg,
    total: bossTotalHp(ally.lv),
    broken,
    phase: Math.min(BOSS_PHASES, broken + 1),
    left: bossLeft(me, now),
    max: B.attacksPerDay,
    refillAt: nextDayAt(now),
    mine: wk.dmg,
    hits: wk.hits,
    best: me.best,
    prev: ally.prev,
  };
}

/** One row of the weekly damage ranking. */
export interface BossRankRow {
  id: string;
  name: string;
  dmg: number;
  hits: number;
  best: number;
}

/** Sort the ranking: most damage first, then fewer attacks, then name. */
export const sortBossRanking = (rows: BossRankRow[]): BossRankRow[] =>
  rows
    .filter((r) => r.dmg > 0)
    .sort((a, b) => b.dmg - a.dmg || a.hits - b.hits || a.name.localeCompare(b.name));
