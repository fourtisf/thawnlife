/**
 * Pure view models for the Daily screen (M9: prototype `openTasks`, `openDaily`) and the profile's
 * Achievements tab (prototype `openProfile('ach')`). The screens render these; tests check them.
 */
import { GAME_DATA, dataText, t, type Reward } from '@thawline/content';
import type { AchievementRow, DailyBody, SigninBody } from '@thawline/shared';
import { fmtN } from './format';
import { rewardLabel } from './shop-model';

export type ChestState = 'got' | 'ready' | 'locked';

export interface ChestView {
  i: number;
  points: number;
  /** Position on the bar (0..100). */
  pct: number;
  state: ChestState;
  reward: Reward;
}

export interface ActivityView {
  points: number;
  max: number;
  /** Bar fill (0..100). */
  pct: number;
  chests: ChestView[];
}

/** Today's or this week's activity bar with its chests. */
export function activityView(v: DailyBody, kind: 'day' | 'week'): ActivityView {
  const defs = kind === 'day' ? GAME_DATA.dailyChests : GAME_DATA.weeklyChests;
  const points = kind === 'day' ? v.points : v.weekPoints;
  const got = kind === 'day' ? v.chests : v.weekChests;
  const max = defs[defs.length - 1]?.points ?? 100;
  return {
    points,
    max,
    pct: Math.min(100, (points / max) * 100),
    chests: defs.map((c, i) => ({
      i,
      points: c.points,
      pct: (c.points / max) * 100,
      state: got[i] ? 'got' : points >= c.points ? 'ready' : 'locked',
      reward: c.reward as Reward,
    })),
  };
}

export interface TaskView {
  id: string;
  name: string;
  points: number;
  pct: number;
  prog: string;
  state: 'done' | 'ready' | 'todo';
}

/** The day's tasks: ready ones first, then the rest in order, claimed ones last. */
export function taskViews(v: DailyBody): TaskView[] {
  const rank = { ready: 0, todo: 1, done: 2 } as const;
  return v.tasks
    .map((x): TaskView => {
      const p = Math.min(x.progress, x.goal);
      return {
        id: x.id,
        name: dataText.daily(x.id),
        points: x.points,
        pct: x.goal > 0 ? (p / x.goal) * 100 : 0,
        prog: `${fmtN(p)} / ${fmtN(x.goal)}`,
        state: x.done ? 'done' : x.progress >= x.goal ? 'ready' : 'todo',
      };
    })
    .sort((a, b) => rank[a.state] - rank[b.state]);
}

export interface SignDayView {
  day: number;
  icon: { kind: 'ic' | 'hero'; v: string };
  label: string;
  state: 'claimed' | 'today' | 'later';
}

export interface SigninView {
  /** Days 1..6; the last day (the hero) is `last`. */
  days: SignDayView[];
  last: SignDayView;
  /** The hero on the last day, if it is one. */
  hero: string | null;
  button: string;
  canClaim: boolean;
}

export function signinView(b: SigninBody): SigninView {
  const views = b.rewards.map((r, i): SignDayView => {
    const l = rewardLabel(r);
    return {
      day: i + 1,
      icon: { kind: l.kind, v: l.v },
      label: l.label,
      state: i < b.day ? 'claimed' : i === b.day && b.canClaim ? 'today' : 'later',
    };
  });
  const last = views[views.length - 1]!;
  const lastReward = b.rewards[b.rewards.length - 1];
  return {
    days: views.slice(0, -1),
    last,
    hero: lastReward?.hero ?? null,
    button: b.canClaim
      ? t('signin.claim', { n: b.day + 1 })
      : b.day >= b.rewards.length
        ? t('signin.allClaimed')
        : t('signin.tomorrow'),
    canClaim: b.canClaim,
  };
}

export interface AchievementView {
  id: string;
  name: string;
  /** "Chop logs · 120 / 300". */
  line: string;
  /** Tiers claimed (0..3), as stars. */
  stars: number;
  tiers: number;
  pct: number;
  done: boolean;
  ready: boolean;
  /** The next tier's reward (null when every tier is claimed). */
  reward: Reward | null;
}

/** Achievements, ready ones first, finished ones last. */
export function achievementViews(rows: readonly AchievementRow[]): AchievementView[] {
  const views = rows.map((r): AchievementView => {
    const done = r.tier >= r.tiers.length;
    const goal = r.tiers[Math.min(r.tier, r.tiers.length - 1)] ?? 1;
    return {
      id: r.id,
      name: dataText.achievementName(r.id),
      line: t('ach.progress', {
        desc: dataText.achievementDesc(r.id),
        value: fmtN(Math.min(r.value, goal)),
        goal: fmtN(goal),
      }),
      stars: r.tier,
      tiers: r.tiers.length,
      pct: Math.min(100, (r.value / goal) * 100),
      done,
      ready: !done && r.value >= goal,
      reward: done ? null : ((GAME_DATA.achievementRewards[r.tier] as Reward | undefined) ?? null),
    };
  });
  const rank = (v: AchievementView) => (v.ready ? 0 : v.done ? 2 : 1);
  return views
    .map((v, i) => ({ v, i }))
    .sort((a, b) => rank(a.v) - rank(b.v) || a.i - b.i)
    .map((x) => x.v);
}
