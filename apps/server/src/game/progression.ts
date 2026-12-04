/**
 * Retention systems on the server: daily tasks + activity chests, the 7-day sign-in, achievements.
 * Day boundaries use UTC (the prototype used the device's local date, which the client controls).
 */
import { GAME_DATA } from '@thawline/content';
import {
  canSignin as canSigninRule,
  claimAchievement as claimAchievementRule,
  claimChest,
  claimSignin as claimSigninRule,
  claimTask as claimTaskRule,
  dayOf,
  nextDayAt,
  newDaily,
  ownedHeroes,
  taskProgress as taskProgressRule,
  weekOf,
  type DailyState,
} from '@thawline/shared';
import { badRequest } from '../errors';
import { vipLv } from './model';
import { grant, type Reward } from './rewards';
import { counters } from './counters';
import type { CityAgg } from './types';

// The rules live in `@thawline/shared` (local play runs the same ones). Refusals there are
// `LiveError`s (409); unknown ids are checked here first so they stay 400 `unknown_*`.

export const dayKey = dayOf;
/** Same week numbering as the prototype (weeks start on Monday 00:00 UTC). */
export const weekKey = (now: number): string => String(weekOf(now));
export const nextUtcMidnight = nextDayAt;

/** Counters behind daily tasks (prototype `CNT`). */
export { counters };
export type { DailyState };

/** A fresh day keeps the week's progress unless the week rolled over too. */
export function newDay(a: CityAgg, now: number, prev: DailyState | null): DailyState {
  // counted from the day's first request (the city's live data snapshots it), as the prototype
  // counted from the day's first load
  return newDaily(now, { ...counters(a), ...(a.live.day === dayKey(now) ? a.live.base : {}) }, prev);
}

export const taskProgress = (a: CityAgg, d: DailyState, id: string): number =>
  taskProgressRule(counters(a), d, id);

export function claimTask(a: CityAgg, d: DailyState, id: string): number {
  if (!GAME_DATA.dailyTasks.some((x) => x.id === id)) throw badRequest('unknown_task');
  return claimTaskRule(counters(a), d, id);
}

export function claimActivityChest(a: CityAgg, d: DailyState, kind: 'day' | 'week', i: number): Reward {
  const list = kind === 'day' ? GAME_DATA.dailyChests : GAME_DATA.weeklyChests;
  if (!list[i]) throw badRequest('unknown_chest');
  const reward = claimChest(d, kind, i) as Reward;
  grant(a, reward, `tasks.${kind}Chest`, String(i));
  return reward;
}

// ------------------------------------------------------------------ sign-in

export const canSignin = (a: CityAgg, now: number): boolean =>
  canSigninRule({ day: a.meta.signinDay, last: a.meta.signinLast }, now);

export function claimSignin(a: CityAgg, now: number): { day: number; reward: Reward } {
  const s = { day: a.meta.signinDay, last: a.meta.signinLast };
  const r = claimSigninRule(s, now, vipLv(a));
  grant(a, r.reward as Reward, 'signin', String(r.day));
  a.meta.signinDay = s.day;
  a.meta.signinLast = s.last;
  return { day: r.day, reward: r.reward as Reward };
}

// ------------------------------------------------------------------ achievements

/** Value behind each achievement (prototype `ACH[i].v`). */
export function achievementValue(a: CityAgg, id: string): number {
  const s2 = a.stats.st2 ?? {};
  switch (id) {
    case 'chop':
      return a.stats.wood;
    case 'mine':
      return a.stats.mined;
    case 'save':
      return a.stats.rescued;
    case 'hunt':
      return a.stats.kills;
    case 'train':
      return s2.trained ?? 0;
    case 'beast':
      return s2.beasts ?? 0;
    case 'gath':
      return s2.gathered ?? 0;
    case 'pvp':
      return s2.pvp ?? 0;
    case 'rally':
      return s2.rallies ?? 0;
    case 'furn':
      return a.city.furnaceLvl;
    case 'hero':
      return ownedHeroes(a.army).length;
    case 'lvl':
      return a.army.chiefLv;
    case 'gear':
      return Object.values(a.army.gear).reduce((n, l) => n + l, 0);
    case 'sch':
      return a.stats.research;
    default:
      return 0;
  }
}

export function claimAchievement(a: CityAgg, id: string, tier: number): Reward {
  const def = GAME_DATA.achievements.find((x) => x.id === id);
  if (!def) throw badRequest('unknown_achievement');
  if (def.tiers[tier] === undefined || !GAME_DATA.achievementRewards[tier]) throw badRequest('unknown_tier');
  const reward = claimAchievementRule(id, tier, achievementValue(a, id)) as Reward;
  grant(a, reward, 'achievement', `${id}:${tier}`);
  return reward;
}
