/**
 * Retention rules (M2 on the server, the client's Daily screen after M8): daily tasks with daily
 * and weekly activity chests, the 7-day sign-in and tiered achievements. Pure: the server keeps
 * the state in its rows and calls these in the city's transaction; local play keeps it in the
 * save. Day boundaries are UTC (the prototype used the device's date, which the player controls).
 */
import { GAME_DATA, type Counters, type Reward } from '@thawline/content';
import { dayOf, nextDayAt, weekOf, type CounterBase, LiveError } from './rules';

const fail = (code: string): never => {
  throw new LiveError(code);
};

// ------------------------------------------------------------------ daily tasks

export interface DailyState {
  day: string;
  /** The counters at the start of the day: a task's progress is the growth since. */
  base: Record<string, number>;
  done: Record<string, 1>;
  points: number;
  chests: number[];
  /** Week number (Monday 00:00 UTC, as `weekOf`), as text: the server's column. */
  week: string;
  weekPoints: number;
  weekChests: number[];
}

/**
 * A fresh day, counted from `base` (the counters at the day's first request). The week's points
 * and chests carry over unless the week rolled over too.
 */
export function newDaily(now: number, base: CounterBase, prev: DailyState | null): DailyState {
  const week = String(weekOf(now));
  const sameWeek = !!prev && prev.week === week;
  return {
    day: dayOf(now),
    base: { ...base } as Record<string, number>,
    done: {},
    points: 0,
    chests: GAME_DATA.dailyChests.map(() => 0),
    week,
    weekPoints: sameWeek ? prev.weekPoints : 0,
    weekChests: sameWeek ? [...prev.weekChests] : GAME_DATA.weeklyChests.map(() => 0),
  };
}

/** The state for `now`: the same day's, else a new day (keeping the week). */
export const dailyFor = (d: DailyState | null, now: number, base: CounterBase): DailyState =>
  d && d.day === dayOf(now) ? d : newDaily(now, base, d);

export const taskProgress = (cs: Counters, d: DailyState, id: string): number =>
  Math.max(0, ((cs as Record<string, number>)[id] ?? 0) - (d.base[id] ?? 0));

/** Claim a finished task: its activity points go to today and to the week. */
export function claimTask(cs: Counters, d: DailyState, id: string): number {
  const t = GAME_DATA.dailyTasks.find((x) => x.id === id) ?? fail('unknown_task');
  if (d.done[id]) fail('already_claimed');
  if (taskProgress(cs, d, id) < t.g) fail('task_incomplete');
  d.done[id] = 1;
  d.points += t.p;
  d.weekPoints += t.p;
  return t.p;
}

/** Open an activity chest; the caller grants the reward. */
export function claimChest(d: DailyState, kind: 'day' | 'week', i: number): Reward {
  const list = kind === 'day' ? GAME_DATA.dailyChests : GAME_DATA.weeklyChests;
  const got = kind === 'day' ? d.chests : d.weekChests;
  const c = list[i] ?? fail('unknown_chest');
  if (got[i]) fail('already_claimed');
  if ((kind === 'day' ? d.points : d.weekPoints) < c.points) fail('not_enough_points');
  got[i] = 1;
  return c.reward as Reward;
}

/** `GET /tasks`. */
export interface DailyBody {
  day: string;
  resetsAt: number;
  points: number;
  weekPoints: number;
  chests: number[];
  weekChests: number[];
  tasks: { id: string; goal: number; points: number; progress: number; done: boolean }[];
}

export const dailyBody = (cs: Counters, d: DailyState, now: number): DailyBody => ({
  day: d.day,
  resetsAt: nextDayAt(now),
  points: d.points,
  weekPoints: d.weekPoints,
  chests: d.chests,
  weekChests: d.weekChests,
  tasks: GAME_DATA.dailyTasks.map((t) => ({
    id: t.id,
    goal: t.g,
    points: t.p,
    progress: Math.min(t.g, taskProgress(cs, d, t.id)),
    done: !!d.done[t.id],
  })),
});

/** Tasks ready to claim and chests ready to open in a view (the DAILY button's dot). */
export function dailyClaimable(v: DailyBody): number {
  let n = v.tasks.filter((t) => !t.done && t.progress >= t.goal).length;
  GAME_DATA.dailyChests.forEach((c, i) => {
    if (v.points >= c.points && !v.chests[i]) n++;
  });
  GAME_DATA.weeklyChests.forEach((c, i) => {
    if (v.weekPoints >= c.points && !v.weekChests[i]) n++;
  });
  return n;
}

// ------------------------------------------------------------------ sign-in

export interface SigninState {
  /** Days claimed (0..7). */
  day: number;
  /** UTC day of the last claim (`''`: never). */
  last: string;
}

export const SIGNIN_DAYS = (): number => GAME_DATA.economy.dailySignIn.length;

export const canSignin = (s: SigninState, now: number): boolean =>
  s.day < SIGNIN_DAYS() && s.last !== dayOf(now);

/** `GET /signin`. */
export interface SigninBody {
  day: number;
  canClaim: boolean;
  rewards: Reward[];
  resetsAt: number;
}

export const signinBody = (s: SigninState, now: number): SigninBody => ({
  day: s.day,
  canClaim: canSignin(s, now),
  rewards: GAME_DATA.economy.dailySignIn as Reward[],
  resetsAt: nextDayAt(now),
});

/** Claim today's sign-in reward (VIP 6 adds 50 gems); the caller grants it. */
export function claimSignin(s: SigninState, now: number, vip: number): { day: number; reward: Reward } {
  if (!canSignin(s, now)) fail(s.day >= SIGNIN_DAYS() ? 'signin_complete' : 'signin_tomorrow');
  const day = s.day;
  const reward = { ...(GAME_DATA.economy.dailySignIn[day] as Reward) };
  if (vip >= 6) reward.g = (reward.g ?? 0) + 50;
  s.day = day + 1;
  s.last = dayOf(now);
  return { day: day + 1, reward };
}

// ------------------------------------------------------------------ achievements

/** One row of `GET /achievements`. */
export interface AchievementRow {
  id: string;
  tiers: readonly number[];
  /** Tiers claimed (0..3). */
  tier: number;
  value: number;
}

/** Claim the next tier of an achievement; the caller grants the reward and stores `tier + 1`. */
export function claimAchievement(id: string, tier: number, value: number): Reward {
  const def = GAME_DATA.achievements.find((x) => x.id === id) ?? fail('unknown_achievement');
  const need = def.tiers[tier];
  const reward = GAME_DATA.achievementRewards[tier] as Reward | undefined;
  if (need === undefined || !reward) fail('unknown_tier');
  if (value < need!) fail('achievement_incomplete');
  return reward!;
}

/** Achievements with a tier ready to claim. */
export const achievementsClaimable = (rows: readonly AchievementRow[]): number =>
  rows.filter((r) => r.tier < r.tiers.length && r.value >= r.tiers[r.tier]!).length;
