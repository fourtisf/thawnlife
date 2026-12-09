/**
 * The Ice Wyrm in local play (the weekly alliance boss without a server). Local play has no real
 * alliance, so a small simulated one fights it next to the player: six members named after the
 * survivors, each attacking three times a day at fixed UTC hours, hitting as hard as the player did
 * when the week began (`ALLIANCE.boss.sim`). The pool, the player's record and the members' damage
 * live in the save; the rules (`@thawline/shared` alliance/boss) are the server's, so damage,
 * phases, the daily attacks and the weekly reset behave the same. Broken phases go to the local
 * mailbox once per phase and week.
 */
import { ALLIANCE, GAME_DATA, type HeroId } from '@thawline/content';
import {
  addShards,
  bannerHero,
  bossAttack,
  bossPhaseReward,
  bossPower,
  bossRoll,
  bossSummary,
  bossTotalHp,
  mulberry32,
  newBossAlly,
  newBossMe,
  rollBossWeek,
  sortBossRanking,
  takeBossPhases,
  teamOf,
  weekEndAt,
  worldBonus,
  type Bonus,
  type BossAlly,
  type BossAttackResultBody,
  type BossMe,
  type BossRankRow,
  type BossSummary,
} from '@thawline/shared';
import type { City } from './city';
import { addLocalMail, ensureLocalWorld } from './world';

const S = ALLIANCE.boss.sim;
const DAY = 86_400_000;
/** The alliance id local play records the damage under. */
export const LOCAL_AID = 'local';
/** UTC hours the simulated members attack, and the minutes between two of them. */
const SIM_HOURS = [9, 15, 21] as const;
const SIM_GAP_MS = 11 * 60_000;

/** The simulated members' week: the damage base (fixed at the week's start) and what they dealt. */
export interface BossSim {
  week: number;
  base: number;
  /** Attacks of the schedule already played. */
  done: number;
  dmg: number[];
  hits: number[];
  best: number[];
}

export interface LocalBoss {
  ally: BossAlly;
  me: BossMe;
  sim: BossSim;
}

const zeros = (): number[] => Array<number>(S.members).fill(0);
const newSim = (week: number, base: number): BossSim => ({
  week,
  base,
  done: 0,
  dmg: zeros(),
  hits: zeros(),
  best: zeros(),
});

/** The simulated members' names (survivors of the game data). */
export const simNames = (): string[] => {
  const names = GAME_DATA.survivors.names as readonly string[];
  return Array.from({ length: S.members }, (_, i) => names[(i * 5 + 1) % names.length] ?? `#${i + 1}`);
};

/** The lineup's troop bonus against the boss (as a world battle, without spending the Warcry). */
export function bossBonus(c: City, team: readonly HeroId[], now: number): Bonus {
  return worldBonus(
    { ironLv: c.allyTech().iron, now },
    { ...c.army, warcry: false },
    c.world,
    team[0] ?? null,
  );
}

/** What the player's saved lineup deals in one attack now (before the roll). */
export function playerBase(c: City, now: number, phase = 1): number {
  const team = teamOf(c.army);
  return team.length ? bossPower(c.army, team, bossBonus(c, team, now), phase).base : 0;
}

/** When each simulated attack of a week lands, in order: [time, member]. */
export function simSchedule(week: number): [number, number][] {
  const start = weekEndAt(week) - 7 * DAY;
  const out: [number, number][] = [];
  for (let d = 0; d < 7; d++)
    for (const h of SIM_HOURS)
      for (let m = 0; m < S.members; m++) out.push([start + d * DAY + h * 3_600_000 + m * SIM_GAP_MS, m]);
  return out;
}

/** The local boss, rolled to `now` (a new week: full HP, a fresh base for the members). */
export function localBoss(c: City, now: number): LocalBoss {
  let b = c.lboss;
  if (!b) {
    const ally = newBossAlly(now);
    b = { ally, me: newBossMe(), sim: newSim(ally.week, Math.max(S.minBase, playerBase(c, now))) };
    c.lboss = b;
  }
  rollBossWeek(b.ally, now);
  if (b.sim.week !== b.ally.week) b.sim = newSim(b.ally.week, Math.max(S.minBase, playerBase(c, now)));
  return b;
}

/** Mail every phase broken and not paid yet (once per phase and week). */
function mailPhases(c: City, ally: BossAlly, now: number): number[] {
  const phases = takeBossPhases(ally);
  if (!phases.length) return phases;
  if (!c.lw) ensureLocalWorld(c);
  const banner = bannerHero(now, c.pacing.bannerRotationSec);
  for (const phase of phases) {
    const { sh, ...rest } = bossPhaseReward(phase, ally.lv, banner);
    addLocalMail(c, {
      cat: 'alliance',
      title: 'mail.boss.title',
      body: 'mail.boss.body',
      params: { phase, lv: ally.lv },
      scene: null,
      attachments: { ...rest, ...(sh ? { sh: sh as Record<string, number> } : {}) },
      report: null,
    });
  }
  return phases;
}

/**
 * Play the simulated members' attacks due by `now` and mail the phases they broke. Returns true
 * when anything changed (the caller saves).
 */
export function settleLocalBoss(c: City, now: number): boolean {
  const b = localBoss(c, now);
  const sched = simSchedule(b.ally.week);
  const total = bossTotalHp(b.ally.lv);
  let changed = false;
  while (b.sim.done < sched.length && sched[b.sim.done]![0] <= now) {
    const [, m] = sched[b.sim.done]!;
    const rng = mulberry32((b.ally.week * 977 + b.sim.done * 31 + 7) >>> 0);
    const dmg = Math.min(bossRoll(Math.round(b.sim.base * (S.mul[m] ?? 0.5)), rng()), total - b.ally.dmg);
    if (dmg > 0) {
      b.ally.dmg += dmg;
      b.ally.hits++;
      b.sim.dmg[m] = (b.sim.dmg[m] ?? 0) + dmg;
      b.sim.hits[m] = (b.sim.hits[m] ?? 0) + 1;
      b.sim.best[m] = Math.max(b.sim.best[m] ?? 0, dmg);
    }
    b.sim.done++;
    changed = true;
  }
  if (mailPhases(c, b.ally, now).length) changed = true;
  return changed;
}

/** The boss as the HUD shows it in local play. */
export function localBossSummary(c: City, now: number): BossSummary {
  const b = localBoss(c, now);
  return bossSummary(b.ally, b.me, now, LOCAL_AID);
}

/** This week's ranking: the player and the simulated members. */
export function localBossRanking(c: City, now: number, myId: string): BossRankRow[] {
  const b = localBoss(c, now);
  const s = bossSummary(b.ally, b.me, now, LOCAL_AID);
  const rows: BossRankRow[] = simNames().map((name, i) => ({
    id: `sim${i}`,
    name,
    dmg: b.sim.dmg[i] ?? 0,
    hits: b.sim.hits[i] ?? 0,
    best: b.sim.best[i] ?? 0,
  }));
  rows.push({
    id: myId,
    name: c.chiefName ?? myId,
    dmg: s.mine,
    hits: s.hits,
    best: s.hits ? b.me.wbest : 0,
  });
  return sortBossRanking(rows);
}

/**
 * One attack in local play: the shared rules on the save, the attack reward granted to the city and
 * the phases broken mailed. Throws the rules' `AllianceError` (no attacks left, defeated, no team).
 */
export function localBossAttack(c: City): BossAttackResultBody {
  const now = c.now();
  settleLocalBoss(c, now);
  const b = c.lboss!;
  const team = teamOf(c.army);
  const r = bossAttack(b.ally, b.me, {
    A: c.army,
    team,
    bonus: bossBonus(c, team, now),
    aid: LOCAL_AID,
    now,
    roll: c.rand(),
    anim: Math.floor(c.rand() * 2 ** 31),
  });
  c.grant({ g: r.reward.g, t: r.reward.t, s5: r.reward.s5, s60: r.reward.s60 });
  for (const [id, n] of Object.entries(r.reward.sh ?? {})) if (n) addShards(c.army, id as HeroId, n);
  mailPhases(c, b.ally, now);
  return { ...r, boss: bossSummary(b.ally, b.me, now, LOCAL_AID) };
}
