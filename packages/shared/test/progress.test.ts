import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '@thawline/content';
import {
  LiveError,
  achievementsClaimable,
  canSignin,
  claimAchievement,
  claimChest,
  claimSignin,
  claimTask,
  dailyBody,
  dailyClaimable,
  dailyFor,
  newDaily,
  signinBody,
  zeroCounters,
  type SigninState,
} from '../src';

const DAY = 86_400_000;
// a Wednesday, 10:00 UTC
const NOW = Date.UTC(2026, 11, 2, 10);

const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    if (e instanceof LiveError) return e.code;
    throw e;
  }
  return 'ok';
};

describe('daily tasks and activity chests (M9, shared with the server)', () => {
  it('counts from the day start, claims once, and opens chests by points', () => {
    const base = { ...zeroCounters(), chop: 100, mine: 40 };
    const d = newDaily(NOW, base, null);
    expect(d.day).toBe('2026-12-02');
    expect(d.chests).toHaveLength(GAME_DATA.dailyChests.length);
    const cs = { ...base, chop: 130, mine: 50 };
    expect(code(() => claimTask(cs, d, 'mine'))).toBe('task_incomplete');
    expect(code(() => claimTask(cs, d, 'nope'))).toBe('unknown_task');
    expect(claimTask(cs, d, 'chop')).toBe(10);
    expect(code(() => claimTask(cs, d, 'chop'))).toBe('already_claimed');
    expect(d.points).toBe(10);
    expect(d.weekPoints).toBe(10);
    expect(code(() => claimChest(d, 'day', 0))).toBe('not_enough_points');
    d.points = 20;
    expect(claimChest(d, 'day', 0)).toEqual(GAME_DATA.dailyChests[0]!.reward);
    expect(code(() => claimChest(d, 'day', 0))).toBe('already_claimed');
    expect(code(() => claimChest(d, 'day', 9))).toBe('unknown_chest');
    const v = dailyBody(cs, d, NOW);
    expect(v.resetsAt).toBe(Date.UTC(2026, 11, 3));
    expect(v.tasks.find((x) => x.id === 'chop')).toMatchObject({ progress: 30, goal: 30, done: true });
    expect(v.tasks.find((x) => x.id === 'mine')).toMatchObject({ progress: 10, goal: 15, done: false });
  });

  it('a new day starts fresh but keeps the week; a new week clears it', () => {
    const d = newDaily(NOW, zeroCounters(), null);
    d.points = 60;
    d.weekPoints = 140;
    d.weekChests[0] = 1;
    expect(dailyFor(d, NOW + 3_600_000, zeroCounters())).toBe(d);
    const thu = dailyFor(d, NOW + DAY, zeroCounters());
    expect(thu).not.toBe(d);
    expect(thu).toMatchObject({ day: '2026-12-03', points: 0, weekPoints: 140 });
    expect(thu.weekChests[0]).toBe(1);
    // the next Monday
    const mon = dailyFor(thu, Date.UTC(2026, 11, 7, 1), zeroCounters());
    expect(mon).toMatchObject({ weekPoints: 0 });
    expect(mon.weekChests.every((x) => x === 0)).toBe(true);
  });

  it('counts what is ready to claim for the DAILY dot', () => {
    const d = newDaily(NOW, zeroCounters(), null);
    const cs = { ...zeroCounters(), chop: 30, mine: 15 };
    expect(dailyClaimable(dailyBody(cs, d, NOW))).toBe(2);
    claimTask(cs, d, 'chop');
    claimTask(cs, d, 'mine');
    // 20 points: today's first chest
    expect(dailyClaimable(dailyBody(cs, d, NOW))).toBe(1);
    d.weekPoints = 100;
    expect(dailyClaimable(dailyBody(cs, d, NOW))).toBe(2);
  });
});

describe('7-day sign-in', () => {
  it('one claim per UTC day up to the hero on day 7; VIP 6 adds 50 gems', () => {
    const s: SigninState = { day: 0, last: '' };
    expect(canSignin(s, NOW)).toBe(true);
    expect(signinBody(s, NOW)).toMatchObject({ day: 0, canClaim: true, resetsAt: Date.UTC(2026, 11, 3) });
    const r1 = claimSignin(s, NOW, 0);
    expect(r1).toEqual({ day: 1, reward: GAME_DATA.economy.dailySignIn[0] });
    expect(code(() => claimSignin(s, NOW + 60_000, 0))).toBe('signin_tomorrow');
    // a day boundary (not 24 hours) opens the next one
    const r2 = claimSignin(s, Date.UTC(2026, 11, 3, 0, 1), 6);
    expect(r2.reward.g).toBe((GAME_DATA.economy.dailySignIn[1]!.g ?? 0) + 50);
    for (let i = 2; i < 7; i++) claimSignin(s, NOW + i * DAY, 0);
    expect(s.day).toBe(7);
    expect(code(() => claimSignin(s, NOW + 9 * DAY, 0))).toBe('signin_complete');
    expect(GAME_DATA.economy.dailySignIn[6]!.hero).toBe('sera');
  });
});

describe('achievements', () => {
  it('claims the next tier once its value is reached', () => {
    const chop = GAME_DATA.achievements.find((a) => a.id === 'chop')!;
    expect(code(() => claimAchievement('chop', 0, chop.tiers[0] - 1))).toBe('achievement_incomplete');
    expect(claimAchievement('chop', 0, chop.tiers[0])).toEqual(GAME_DATA.achievementRewards[0]);
    expect(claimAchievement('chop', 2, chop.tiers[2])).toEqual(GAME_DATA.achievementRewards[2]);
    expect(code(() => claimAchievement('chop', 3, 1e9))).toBe('unknown_tier');
    expect(code(() => claimAchievement('nope', 0, 1e9))).toBe('unknown_achievement');
    const rows = [
      { id: 'chop', tiers: chop.tiers, tier: 0, value: chop.tiers[0] },
      { id: 'mine', tiers: [30, 200, 1000], tier: 1, value: 50 },
      { id: 'save', tiers: [3, 10, 25], tier: 3, value: 99 },
    ];
    expect(achievementsClaimable(rows)).toBe(1);
  });
});
