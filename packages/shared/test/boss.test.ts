import { describe, expect, it } from 'vitest';
import { ALLIANCE, ARMY } from '@thawline/content';
import {
  AllianceError,
  BOSS_PHASES,
  armyBonus,
  bossAllyOf,
  bossArmy,
  bossAttack,
  bossBroken,
  bossLeft,
  bossMeOf,
  bossPhaseHp,
  bossPhaseLeft,
  bossPhaseOf,
  bossPhaseReward,
  bossPower,
  bossRoll,
  bossSummary,
  bossTotalHp,
  bossTroops,
  bossWeak,
  bossWeakBonus,
  emptyTroops,
  fight,
  grantHero,
  newArmy,
  newBossAlly,
  newBossMe,
  nextBossLv,
  rollBossWeek,
  settleBossMe,
  sortBossRanking,
  takeBossPhases,
  weekEndAt,
  weekOf,
  type ArmyData,
  type BossAttackInput,
  type HeroId,
} from '../src';

const B = ALLIANCE.boss;
const DAY = 86_400_000;
/** Wednesday 2026-12-09 12:00 UTC. */
const NOW = Date.UTC(2026, 11, 9, 12);

const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    if (e instanceof AllianceError) return e.code;
    throw e;
  }
  return 'ok';
};

function army(): ArmyData {
  const A = newArmy(NOW);
  for (const h of ['bram', 'sera', 'kaia'] as HeroId[]) {
    grantHero(A, h);
    A.heroes[h]!.lvl = 20;
    A.heroes[h]!.stars = 3;
  }
  A.troops = emptyTroops();
  A.troops.shield[2] = 2000;
  A.troops.lance[2] = 2000;
  A.troops.bow[2] = 2000;
  A.team = ['bram', 'sera', 'kaia'];
  return A;
}

const input = (A: ArmyData, now = NOW, roll = 0.5): BossAttackInput => ({
  A,
  team: A.team,
  bonus: armyBonus(A, A.team[0] ?? null, now),
  aid: 'ally1',
  now,
  roll,
  anim: 7,
});

describe('Ice Wyrm: HP and phases', () => {
  it('five phases; Lv.1 is the content table and each level multiplies it', () => {
    expect(BOSS_PHASES).toBe(5);
    expect(bossPhaseHp(1)).toEqual([...B.phaseHp]);
    expect(bossTotalHp(1)).toBe(B.phaseHp.reduce((a, b) => a + b, 0));
    expect(bossTotalHp(2)).toBe(
      bossPhaseHp(1).reduce((a, h) => a + Math.round((h * B.hpGrowth) / 1000) * 1000, 0),
    );
    expect(bossTotalHp(3)).toBeGreaterThan(bossTotalHp(2));
    expect(bossPhaseHp(0)).toEqual(bossPhaseHp(1));
    expect(bossPhaseHp(999)).toEqual(bossPhaseHp(B.maxLv));
  });

  it('broken phases, the phase being fought and the HP left in it', () => {
    const [p1, p2] = bossPhaseHp(1) as [number, number];
    expect(bossBroken(0, 1)).toBe(0);
    expect(bossPhaseOf(0, 1)).toBe(1);
    expect(bossPhaseLeft(0, 1)).toBe(p1);
    expect(bossBroken(p1 - 1, 1)).toBe(0);
    expect(bossBroken(p1, 1)).toBe(1);
    expect(bossPhaseOf(p1, 1)).toBe(2);
    expect(bossPhaseLeft(p1 + 10, 1)).toBe(p2 - 10);
    expect(bossBroken(bossTotalHp(1), 1)).toBe(5);
    expect(bossPhaseOf(bossTotalHp(1), 1)).toBe(5);
    expect(bossPhaseLeft(bossTotalHp(1), 1)).toBe(0);
  });
});

describe('Ice Wyrm: weekly reset', () => {
  it('a pool lives one UTC week (Monday 00:00) and rolls at the same boundary as the rest of the game', () => {
    const s = newBossAlly(NOW);
    expect(s.week).toBe(weekOf(NOW));
    expect(bossSummary(s, newBossMe(), NOW, 'a').endsAt).toBe(weekEndAt(s.week));
    // Monday 2026-12-14 00:00 UTC is the next boundary.
    expect(weekEndAt(s.week)).toBe(Date.UTC(2026, 11, 14));
    s.dmg = 123;
    expect(rollBossWeek(s, Date.UTC(2026, 11, 13, 23, 59))).toBe(false);
    expect(s.dmg).toBe(123);
    expect(rollBossWeek(s, Date.UTC(2026, 11, 14))).toBe(true);
    expect(s).toMatchObject({ week: weekOf(Date.UTC(2026, 11, 14)), dmg: 0, hits: 0, paid: 0, prev: 0 });
  });

  it('next level: up after a kill, down when it stopped early or nobody fought, otherwise the same', () => {
    expect(nextBossLv(3, 5)).toBe(4);
    expect(nextBossLv(3, B.holdFrom - 1)).toBe(3);
    expect(nextBossLv(3, B.holdFrom - 2)).toBe(2);
    expect(nextBossLv(1, 0)).toBe(1);
    expect(nextBossLv(B.maxLv, 5)).toBe(B.maxLv);

    const s = newBossAlly(NOW, 3);
    s.dmg = bossTotalHp(3);
    rollBossWeek(s, NOW + 7 * DAY);
    expect(s).toMatchObject({ lv: 4, dmg: 0, prev: 5 });
    // Two idle weeks: one level down for each.
    rollBossWeek(s, NOW + 21 * DAY);
    expect(s).toMatchObject({ lv: 2, prev: 0 });
  });

  it('a stored pool is read defensively and rolled to now', () => {
    expect(bossAllyOf(null, NOW)).toEqual(newBossAlly(NOW));
    expect(bossAllyOf({ week: weekOf(NOW), lv: 'x', dmg: -5, paid: 99 }, NOW)).toMatchObject({
      lv: 1,
      dmg: 0,
      paid: 5,
    });
    const old = { week: weekOf(NOW) - 1, lv: 2, dmg: bossTotalHp(2), hits: 40, paid: 5, prev: 0 };
    expect(bossAllyOf(old, NOW)).toMatchObject({
      week: weekOf(NOW),
      lv: 3,
      dmg: 0,
      hits: 0,
      paid: 0,
      prev: 5,
    });
  });
});

describe('Ice Wyrm: attacks per day', () => {
  it('three free attacks per UTC day; a new day refills them', () => {
    expect(B.attacksPerDay).toBe(3);
    const me = newBossMe();
    expect(bossLeft(me, NOW)).toBe(3);
    settleBossMe(me, NOW, 'a');
    me.used = 3;
    expect(bossLeft(me, NOW)).toBe(0);
    expect(bossLeft(me, Date.UTC(2026, 11, 9, 23, 59))).toBe(0);
    expect(bossLeft(me, Date.UTC(2026, 11, 10))).toBe(3);
  });

  it('a new week or another alliance resets the damage, not the attacks used today', () => {
    const me = bossMeOf({
      day: '2026-12-09',
      used: 2,
      week: weekOf(NOW),
      aid: 'a',
      dmg: 500,
      hits: 2,
      wbest: 300,
      best: 900,
    });
    settleBossMe(me, NOW, 'b');
    expect(me).toMatchObject({ used: 2, aid: 'b', dmg: 0, hits: 0, wbest: 0, best: 900 });
    settleBossMe(me, NOW + 7 * DAY, 'b');
    expect(me).toMatchObject({ used: 0, week: weekOf(NOW + 7 * DAY), best: 900 });
  });

  it('the fourth attack of the day is refused; the next day it works', () => {
    const A = army();
    const ally = newBossAlly(NOW);
    const me = newBossMe();
    for (let i = 0; i < 3; i++) bossAttack(ally, me, input(A, NOW + i * 1000));
    expect(code(() => bossAttack(ally, me, input(A, NOW + 5000)))).toBe('boss_no_attacks');
    expect(ally.hits).toBe(3);
    const r = bossAttack(ally, me, input(A, Date.UTC(2026, 11, 10, 1)));
    expect(r.left).toBe(2);
    expect(me.hits).toBe(4);
  });
});

describe('Ice Wyrm: damage', () => {
  it('comes from the battle model: the lineup troops fighting the boss army, plus Hero Power', () => {
    const A = army();
    const bonus = armyBonus(A, 'bram', NOW);
    const p = bossPower(A, A.team, bonus, 1);
    const expected = fight(bossTroops(A, A.team), bossArmy(1), bonus, { atk: 1, hp: 1 }).dA;
    expect(p.troopDmg).toBeCloseTo(expected, 6);
    expect(p.base).toBe(Math.round(expected * B.troopMul + p.heroPow * B.heroMul));
    expect(p.men).toBe(6000);
  });

  it('only the troop types the lineup leads count; no troops means Hero Power alone', () => {
    const A = army();
    A.lineup = { bram: 'shield', sera: 'shield', kaia: 'shield' };
    expect(bossTroops(A, A.team).lance[2]).toBe(0);
    expect(bossTroops(A, A.team).shield[2]).toBe(2000);
    A.troops = emptyTroops();
    const p = bossPower(A, A.team, armyBonus(A, 'bram', NOW), 1);
    expect(p.troopDmg).toBe(0);
    expect(p.base).toBe(p.heroPow * B.heroMul);
    expect(p.base).toBeGreaterThan(0);
  });

  it('troops that beat the phase weakness hit harder', () => {
    const A = army();
    const bonus = armyBonus(A, 'bram', NOW);
    const weak = bossWeak(1);
    const other = (['shield', 'lance', 'bow'] as const).find((k) => k !== weak && k !== B.fightsLike[0])!;
    A.lineup = { bram: weak, sera: weak, kaia: weak };
    const good = bossPower(A, A.team, bonus, 1).troopDmg;
    A.lineup = { bram: other, sera: other, kaia: other };
    const bad = bossPower(A, A.team, bonus, 1).troopDmg;
    expect(good).toBeGreaterThan(bad);
    const { counterBonus: cb, counterPenalty: cp } = ARMY.battle;
    const rest = (1 - B.mainShare) / 2;
    expect(bossWeakBonus()).toBeCloseTo(cb * B.mainShare, 9);
    expect(good / bad).toBeCloseTo(
      (1 + cb * B.mainShare - cp * rest) / (1 + cb * rest - cp * B.mainShare),
      6,
    );
  });

  it('the roll is ±5% and never below 1', () => {
    expect(bossRoll(1000, 0)).toBe(Math.round(1000 * (1 - B.spread)));
    expect(bossRoll(1000, 1)).toBe(Math.round(1000 * (1 + B.spread)));
    expect(bossRoll(1000, 0.5)).toBe(1000);
    expect(bossRoll(0, 0.5)).toBe(1);
    expect(bossRoll(1000, 7)).toBe(bossRoll(1000, 1));
  });

  it('an attack lands on the shared pool, records my damage and best, and pays the attack reward', () => {
    const A = army();
    const ally = newBossAlly(NOW);
    const me = newBossMe();
    const r = bossAttack(ally, me, input(A));
    expect(r.dmg).toBe(bossPower(A, A.team, armyBonus(A, 'bram', NOW), 1).base);
    expect(ally.dmg).toBe(r.dmg);
    expect(r).toMatchObject({
      before: 0,
      after: r.dmg,
      phase: 1,
      left: 2,
      mine: r.dmg,
      hits: 1,
      newBest: true,
    });
    expect(r.reward).toEqual({ ...B.attackReward });
    const r2 = bossAttack(ally, me, input(A, NOW + 1, 0));
    expect(r2.newBest).toBe(false);
    expect(me.best).toBe(r.dmg);
    expect(me.dmg).toBe(r.dmg + r2.dmg);
    expect(A.troops.shield[2]).toBe(2000);
  });

  it('damage is capped at the HP left; the attack that breaks phases names them; a dead boss refuses attacks', () => {
    const A = army();
    const ally = newBossAlly(NOW);
    ally.dmg = bossTotalHp(1) - 100;
    const me = newBossMe();
    const r = bossAttack(ally, me, input(A));
    expect(r).toMatchObject({ dmg: 100, broke: [5], defeated: true, after: bossTotalHp(1) });
    expect(code(() => bossAttack(ally, newBossMe(), input(A)))).toBe('boss_defeated');

    const fresh = newBossAlly(NOW);
    fresh.dmg = bossPhaseHp(1)[0]! - 1;
    const r2 = bossAttack(fresh, newBossMe(), input(A));
    expect(r2.broke).toEqual([1, 2]);
    expect(code(() => bossAttack(newBossAlly(NOW), newBossMe(), { ...input(A), team: [] }))).toBe('no_team');
  });
});

describe('Ice Wyrm: rewards and ranking', () => {
  it('phase rewards grow with the boss level and pay banner-hero shards from phase 4', () => {
    expect(bossPhaseReward(1, 1, 'bram')).toEqual({ ...B.phaseReward[0] });
    const r5 = bossPhaseReward(5, 3, 'sera');
    const R = B.phaseReward[4]!;
    expect(r5.g).toBe(Math.round(R.g! * (1 + 2 * B.rewardPerLv)));
    expect(r5.t).toBe(Math.round(R.t! * (1 + 2 * B.rewardPerLv)));
    expect(r5.sh).toEqual({ sera: R.sh });
    expect(bossPhaseReward(3, 1, 'bram').sh).toBeUndefined();
  });

  it('phase rewards are taken once per phase per week', () => {
    const s = newBossAlly(NOW);
    expect(takeBossPhases(s)).toEqual([]);
    s.dmg = bossPhaseHp(1)[0]! + bossPhaseHp(1)[1]!;
    expect(takeBossPhases(s)).toEqual([1, 2]);
    expect(takeBossPhases(s)).toEqual([]);
    s.dmg = bossTotalHp(1);
    expect(takeBossPhases(s)).toEqual([3, 4, 5]);
    rollBossWeek(s, NOW + 7 * DAY);
    s.dmg = bossPhaseHp(s.lv)[0]!;
    expect(takeBossPhases(s)).toEqual([1]);
  });

  it('the ranking puts the most damage first and leaves out members who did not attack', () => {
    const rows = sortBossRanking([
      { id: 'a', name: 'Ann', dmg: 100, hits: 2, best: 60 },
      { id: 'b', name: 'Bo', dmg: 300, hits: 3, best: 200 },
      { id: 'c', name: 'Cy', dmg: 0, hits: 0, best: 0 },
      { id: 'd', name: 'Di', dmg: 100, hits: 1, best: 100 },
    ]);
    expect(rows.map((r) => r.id)).toEqual(['b', 'd', 'a']);
  });

  it('the summary the HUD shows', () => {
    const ally = newBossAlly(NOW, 2);
    ally.dmg = bossPhaseHp(2)[0]!;
    ally.prev = 3;
    const me = newBossMe();
    settleBossMe(me, NOW, 'a');
    me.used = 1;
    me.dmg = 42;
    me.hits = 1;
    me.best = 42;
    const s = bossSummary(ally, me, NOW, 'a');
    expect(s).toMatchObject({
      lv: 2,
      broken: 1,
      phase: 2,
      left: 2,
      max: 3,
      mine: 42,
      hits: 1,
      best: 42,
      prev: 3,
    });
    expect(s.refillAt).toBe(Date.UTC(2026, 11, 10));
    expect(bossSummary(ally, me, NOW, 'other').mine).toBe(0);
  });
});
