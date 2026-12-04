/**
 * Daily tasks, activity chests, the 7-day sign-in and achievements in local play (M9), on the
 * shared rules the server runs (`@thawline/shared` live/progress) with the city's own counters.
 * Online the server keeps this state and these are not used (except `achievementValueOf` for the
 * profile dot between reads).
 */
import { GAME_DATA, type Reward } from '@thawline/content';
import {
  claimAchievement,
  claimChest,
  claimSignin,
  claimTask,
  dailyBody,
  dailyFor,
  ownedHeroes,
  signinBody,
  vipLevel,
  type AchievementRow,
  type DailyBody,
  type DailyState,
  type SigninBody,
} from '@thawline/shared';
import type { City, LocalProgress } from './city';
import { countersOf, grantLive, localLive } from './live';

/** The number behind each achievement (the server's `achievementValue`). */
export function achievementValueOf(c: City, id: string): number {
  const s2 = c.st2;
  switch (id) {
    case 'chop':
      return c.st.wood;
    case 'mine':
      return c.st.mined;
    case 'save':
      return c.st.rescued;
    case 'hunt':
      return c.st.kills;
    case 'train':
      return countersOf(c).train;
    case 'beast':
      return s2.beasts ?? 0;
    case 'gath':
      return s2.gathered ?? 0;
    case 'pvp':
      return s2.pvp ?? 0;
    case 'rally':
      return s2.rallies ?? 0;
    case 'furn':
      return c.furnace?.lvl ?? 1;
    case 'hero':
      return ownedHeroes(c.army).length;
    case 'lvl':
      return c.army.chiefLv;
    case 'gear':
      return Object.values(c.army.gear).reduce((n: number, l) => n + (Number(l) || 0), 0);
    case 'sch':
      return c.st.research;
    default:
      return 0;
  }
}

const prog = (c: City): LocalProgress => (c.lprog ??= { daily: null, ach: {} });

/** Today's tasks: counted from the day's first moment (the live data's snapshot), like the server. */
function today(c: City): { d: DailyState; cs: ReturnType<typeof countersOf>; now: number } {
  const { L, cs, now } = localLive(c);
  const p = prog(c);
  p.daily = dailyFor(p.daily, now, { ...cs, ...L.base });
  return { d: p.daily, cs, now };
}

export function localDailyBody(c: City): DailyBody {
  const { d, cs, now } = today(c);
  return dailyBody(cs, d, now);
}

export function localClaimTask(c: City, id: string): { points: number; daily: DailyBody } {
  const { d, cs, now } = today(c);
  const points = claimTask(cs, d, id);
  return { points, daily: dailyBody(cs, d, now) };
}

export function localClaimChest(
  c: City,
  kind: 'day' | 'week',
  i: number,
): { reward: Reward; daily: DailyBody } {
  const { d, cs, now } = today(c);
  const reward = claimChest(d, kind, i);
  grantLive(c, reward);
  return { reward, daily: dailyBody(cs, d, now) };
}

export const localSigninBody = (c: City): SigninBody => signinBody(c.signin, c.now());

export function localClaimSignin(c: City): { day: number; reward: Reward } {
  const r = claimSignin(c.signin, c.now(), vipLevel(c.vipPts));
  grantLive(c, r.reward);
  return r;
}

/** Every achievement with its value; `tiers` are the claimed tiers (local play's, or the server's). */
export function achievementRows(c: City, tiers: Record<string, number>): AchievementRow[] {
  return GAME_DATA.achievements.map((a) => ({
    id: a.id,
    tiers: a.tiers,
    tier: tiers[a.id] ?? 0,
    value: achievementValueOf(c, a.id),
  }));
}

export const localAchievements = (c: City): AchievementRow[] => achievementRows(c, prog(c).ach);

export function localClaimAchievement(c: City, id: string): { id: string; tier: number; reward: Reward } {
  const p = prog(c);
  const tier = p.ach[id] ?? 0;
  const reward = claimAchievement(id, tier, achievementValueOf(c, id));
  grantLive(c, reward);
  p.ach[id] = tier + 1;
  return { id, tier: tier + 1, reward };
}
