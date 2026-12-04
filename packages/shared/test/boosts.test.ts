import { describe, expect, it } from 'vitest';
import { ARMY } from '@thawline/content';
import {
  ARMY_IDEMPOTENT,
  ArmyError,
  BOOST_IDS,
  activeBoosts,
  applyArmyIntent,
  armyBonus,
  buyBoost,
  chiefDamageMul,
  grantBoosts,
  newArmy,
  runningBoosts,
  useBoost,
  type ArmyCtx,
  type Wallet,
} from '../src';

const T0 = 1_790_000_000_000;
const H = 3_600_000;

const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    if (e instanceof ArmyError) return e.code;
    throw e;
  }
  return 'ok';
};

const wallet = (gems: number): Wallet => ({
  wood: 0,
  coal: 0,
  meat: 0,
  gems,
  alloy: 0,
  petFood: 0,
  tomes: 0,
});

describe('combat boosts (M10)', () => {
  it('are bought with gems, up to 10 at once and 99 held', () => {
    const A = newArmy(T0);
    const W = wallet(1000);
    expect(BOOST_IDS).toEqual(['horn', 'banner', 'ward', 'bulwark', 'fury']);
    expect(buyBoost(A, W, 'horn', 2)).toBe(2);
    expect(W.gems).toBe(1000 - 2 * ARMY.boosts.items.horn.gems);
    expect(code(() => buyBoost(A, W, 'banner', 2))).toBe('not_enough_gems');
    expect(code(() => buyBoost(A, W, 'horn', 0))).toBe('bad_request');
    expect(code(() => buyBoost(A, W, 'horn', 11))).toBe('bad_request');
    expect(code(() => buyBoost(A, W, 'horn', 1.5))).toBe('bad_request');
    expect(code(() => buyBoost(A, W, 'nope' as never, 1))).toBe('bad_request');
    A.items.horn = 98;
    expect(code(() => buyBoost(A, W, 'horn', 2))).toBe('boost_full');
    grantBoosts(A, { horn: 5, fury: 3 });
    expect(A.items).toMatchObject({ horn: 99, fury: 3 });
  });

  it('one boost per kind: the same item adds time, a stronger one replaces, a weaker one waits', () => {
    const A = newArmy(T0);
    expect(code(() => useBoost(A, 'horn', T0))).toBe('boost_none');
    grantBoosts(A, { horn: 30, banner: 1, ward: 1 });
    expect(useBoost(A, 'horn', T0)).toEqual({ id: 'horn', kind: 'atk', v: 0.1, until: T0 + H });
    expect(useBoost(A, 'horn', T0 + 60_000).until).toBe(T0 + 2 * H);
    expect(A.items.horn).toBe(28);
    // a stronger one replaces the horn
    expect(useBoost(A, 'banner', T0 + H)).toMatchObject({ v: 0.25, until: T0 + H + 4 * H });
    expect(A.items.banner).toBeUndefined();
    expect(code(() => useBoost(A, 'horn', T0 + H))).toBe('boost_stronger_active');
    // once the banner ends, the horn runs again
    expect(useBoost(A, 'horn', T0 + 6 * H).until).toBe(T0 + 7 * H);
    // health runs beside attack
    useBoost(A, 'ward', T0 + 6 * H);
    expect(activeBoosts(A, T0 + 6 * H)).toEqual({ atk: 0.1, hp: 0.1, chief: 0 });
    expect(runningBoosts(A, T0 + 6.5 * H).map((b) => b.kind)).toEqual(['atk', 'hp']);
    expect(activeBoosts(A, T0 + 7 * H)).toEqual({ atk: 0, hp: 0, chief: 0 });
  });

  it('a kind never runs past 24 hours', () => {
    const A = newArmy(T0);
    grantBoosts(A, { horn: 30 });
    for (let i = 0; i < 24; i++) useBoost(A, 'horn', T0);
    expect(A.boosts.atk!.until).toBe(T0 + 24 * H);
    expect(code(() => useBoost(A, 'horn', T0))).toBe('boost_max_time');
    expect(A.items.horn).toBe(6);
    // an hour later there is room for one more
    expect(useBoost(A, 'horn', T0 + H).until).toBe(T0 + 25 * H);
  });

  it('count in battles and in the Chief damage only while they run', () => {
    const A = newArmy(T0);
    const base = armyBonus(A, null, T0);
    grantBoosts(A, { banner: 1, bulwark: 1, fury: 1 });
    useBoost(A, 'banner', T0);
    useBoost(A, 'bulwark', T0);
    useBoost(A, 'fury', T0);
    const b = armyBonus(A, null, T0 + H);
    expect(b.atk - base.atk).toBeCloseTo(0.25, 12);
    expect(b.hp - base.hp).toBeCloseTo(0.25, 12);
    expect(chiefDamageMul(A, T0 + 60_000)).toBeCloseTo(1.5, 12);
    expect(chiefDamageMul(A, T0 + 1800_000)).toBe(1);
    expect(armyBonus(A, null, T0 + 4 * H)).toEqual(base);
  });

  it('run through the army intents, with an Idempotency-Key', () => {
    const A = newArmy(T0);
    const W = wallet(600);
    const ctx = { now: T0 } as ArmyCtx;
    expect(applyArmyIntent(ctx, A, W, { t: 'boosts.buy', id: 'fury', n: 5 })).toEqual({
      id: 'fury',
      held: 5,
    });
    expect(W.gems).toBe(0);
    expect(applyArmyIntent(ctx, A, W, { t: 'boosts.use', id: 'fury' })).toEqual({
      id: 'fury',
      kind: 'chief',
      v: 0.5,
      until: T0 + 1800_000,
    });
    expect(ARMY_IDEMPOTENT.has('boosts.buy')).toBe(true);
    expect(ARMY_IDEMPOTENT.has('boosts.use')).toBe(true);
  });
});
