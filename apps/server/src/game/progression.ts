/**
 * Retention systems on the server: daily tasks + activity chests, the 7-day sign-in, achievements.
 * Day boundaries use UTC (the prototype used the device's local date, which the client controls).
 */
import { GAME_DATA } from '@thawline/content';
import { ownedHeroes } from '@thawline/shared';
import { GameError, badRequest } from '../errors';
import { vipLv } from './model';
import { grant, type Reward } from './rewards';
import type { CityAgg } from './types';

export const dayKey = (now: number): string => new Date(now).toISOString().slice(0, 10);
/** Same week numbering as the prototype (weeks start on Monday 00:00 UTC). */
export const weekKey = (now: number): string => String(Math.floor((now / 86400000 + 3) / 7));
export const nextUtcMidnight = (now: number): number => (Math.floor(now / 86400000) + 1) * 86400000;

/** Counters behind daily tasks (prototype `CNT`). */
export function counters(a: CityAgg): Record<string, number> {
  const s2 = a.stats.st2 ?? {};
  const lvls = [...a.buildings.values()].reduce((n, b) => n + (b.built ? b.lvl : 0), 0);
  return {
    chop: a.stats.wood,
    mine: a.stats.mined,
    feed: a.stats.fed,
    train: s2.trained ?? 0,
    beast: s2.beasts ?? 0,
    gath: s2.gathered ?? 0,
    fish: s2.fish ?? 0,
    build: lvls,
    speed: s2.speeds ?? 0,
    hero: s2.recruits ?? 0,
    help: s2.helps ?? 0,
    res: a.stats.research,
    kills: a.stats.kills,
  };
}

export interface DailyState {
  day: string;
  base: Record<string, number>;
  done: Record<string, 1>;
  points: number;
  chests: number[];
  week: string;
  weekPoints: number;
  weekChests: number[];
}

/** A fresh day keeps the week's progress unless the week rolled over too. */
export function newDay(a: CityAgg, now: number, prev: DailyState | null): DailyState {
  const wk = weekKey(now);
  const sameWeek = !!prev && prev.week === wk;
  return {
    day: dayKey(now),
    base: counters(a),
    done: {},
    points: 0,
    chests: GAME_DATA.dailyChests.map(() => 0),
    week: wk,
    weekPoints: sameWeek ? prev.weekPoints : 0,
    weekChests: sameWeek ? prev.weekChests : GAME_DATA.weeklyChests.map(() => 0),
  };
}

export const taskProgress = (a: CityAgg, d: DailyState, id: string): number =>
  Math.max(0, (counters(a)[id] ?? 0) - (d.base[id] ?? 0));

export function claimTask(a: CityAgg, d: DailyState, id: string): number {
  const t = GAME_DATA.dailyTasks.find((x) => x.id === id);
  if (!t) throw badRequest('unknown_task');
  if (d.done[id]) throw new GameError('already_claimed');
  if (taskProgress(a, d, id) < t.g) throw new GameError('task_incomplete');
  d.done[id] = 1;
  d.points += t.p;
  d.weekPoints += t.p;
  return t.p;
}

export function claimActivityChest(a: CityAgg, d: DailyState, kind: 'day' | 'week', i: number): Reward {
  const list = kind === 'day' ? GAME_DATA.dailyChests : GAME_DATA.weeklyChests;
  const got = kind === 'day' ? d.chests : d.weekChests;
  const c = list[i];
  if (!c) throw badRequest('unknown_chest');
  if (got[i]) throw new GameError('already_claimed');
  if ((kind === 'day' ? d.points : d.weekPoints) < c.points) throw new GameError('not_enough_points');
  got[i] = 1;
  grant(a, c.reward as Reward, `tasks.${kind}Chest`, String(i));
  return c.reward as Reward;
}

// ------------------------------------------------------------------ sign-in

export const canSignin = (a: CityAgg, now: number): boolean =>
  a.meta.signinDay < GAME_DATA.economy.dailySignIn.length && a.meta.signinLast !== dayKey(now);

export function claimSignin(a: CityAgg, now: number): { day: number; reward: Reward } {
  if (!canSignin(a, now)) throw new GameError(a.meta.signinDay >= 7 ? 'signin_complete' : 'signin_tomorrow');
  const day = a.meta.signinDay;
  const reward = { ...(GAME_DATA.economy.dailySignIn[day] as Reward) };
  if (vipLv(a) >= 6) reward.g = (reward.g ?? 0) + 50;
  grant(a, reward, 'signin', String(day + 1));
  a.meta.signinDay = day + 1;
  a.meta.signinLast = dayKey(now);
  return { day: day + 1, reward };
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
  const need = def.tiers[tier];
  const reward = GAME_DATA.achievementRewards[tier] as Reward | undefined;
  if (need === undefined || !reward) throw badRequest('unknown_tier');
  if (achievementValue(a, id) < need) throw new GameError('achievement_incomplete');
  grant(a, reward, 'achievement', `${id}:${tier}`);
  return reward;
}
