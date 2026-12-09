/**
 * Ice Wyrm, the weekly alliance boss (client): the Boss tab's view model, the Events row and the
 * HUD nudge, the prep sheet's pick and estimate, the fixed-length fight (its script and the
 * replay's endure mode), and local play (the simulated alliance, attacks per day, phase mail,
 * the weekly reset and the save).
 */
import { describe, expect, it } from 'vitest';
import { ALLIANCE } from '@thawline/content';
import {
  bossPhaseHp,
  bossPower,
  bossTotalHp,
  bossWeak,
  emptyTroops,
  grantHero,
  mulberry32,
  newBossAlly,
  newBossMe,
  bossSummary,
  weekEndAt,
  weekOf,
  type BossRankRow,
  type BossSummary,
  type HeroId,
} from '@thawline/shared';
import { LOCAL_ME, LocalAlliancePort } from '../src/net/alliance-port';
import { BATTLE_TICKS, SQUAD_HP } from '../src/hud/army-model';
import { BattleReplay, HERO_SKILLS, WIN_FLOOR } from '../src/hud/battle-replay';
import {
  BOSS_DROP,
  bossBestTroops,
  bossDotOn,
  bossEstimate,
  bossEventRow,
  bossFightPlan,
  bossLive,
  bossScript,
  bossView,
  fmtWeek,
} from '../src/hud/boss-model';
import {
  bossBonus,
  localBoss,
  localBossRanking,
  settleLocalBoss,
  simNames,
  simSchedule,
} from '../src/sim/boss';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { restore, snapshot, type CitySave } from '../src/sim/save';

const B = ALLIANCE.boss;
const DAY = 86_400_000;
/** Wednesday 2026-12-09 12:00 UTC. */
const NOW = Date.UTC(2026, 11, 9, 12);

function summary(o: Partial<BossSummary> = {}): BossSummary {
  const ally = newBossAlly(NOW, 2);
  const me = newBossMe();
  return { ...bossSummary(ally, me, NOW, 'a'), ...o };
}

function makeCity(t0 = NOW) {
  const toasts: string[] = [];
  const fx: Presenter = { ...nullPresenter(), toast: (h) => void toasts.push(h) };
  const c = new City(424242, fx, 'production');
  const clock = { t: t0 };
  c.now = () => clock.t;
  c.rand = mulberry32(11);
  return { c, clock, toasts };
}

function armUp(c: City): void {
  for (const id of ['bram', 'sera'] as HeroId[]) {
    grantHero(c.army, id);
    c.army.heroes[id]!.lvl = 10;
  }
  c.army.team = ['bram', 'sera'];
  c.army.troops = emptyTroops();
  c.army.troops.shield[1] = 400;
  c.army.troops.lance[1] = 300;
  c.army.troops.bow[1] = 200;
}

describe('the Boss tab view', () => {
  it('shows the pool in five phase segments, my numbers, phase rewards and the ranking', () => {
    const hp = bossPhaseHp(2);
    const s = summary({ dmg: hp[0]! + hp[1]! / 2, broken: 1, phase: 2, mine: 1234, best: 999, left: 2 });
    const rank: BossRankRow[] = [
      { id: 'p2', name: 'Mara', dmg: 5000, hits: 3, best: 2000 },
      { id: 'me', name: 'Chief', dmg: 1234, hits: 1, best: 1234 },
    ];
    const v = bossView(s, rank, 'me', NOW, 'sera');
    expect(v.title).toBe('Ice Wyrm · Lv.2');
    expect(v.phase).toBe('Phase 2 / 5');
    expect(v.segments.map((g) => g.state)).toEqual(['done', 'now', 'next', 'next', 'next']);
    expect(v.segments[0]!.fill).toBe(0);
    expect(v.segments[1]!.fill).toBeCloseTo(0.5, 6);
    expect(v.segments[2]!.fill).toBe(1);
    expect(v.segments.reduce((a, g) => a + g.w, 0)).toBeCloseTo(100, 6);
    expect(v.phases.map((p) => p.note)).toEqual([
      'Sent to Mail',
      expect.stringContaining('HP to break'),
      'Locked',
      'Locked',
      'Locked',
    ]);
    expect(v.phases[4]!.reward.sh).toEqual({ sera: B.phaseReward[4]!.sh });
    expect(v.attacks).toBe('2 / 3');
    expect(v.canAttack).toBe(true);
    expect(v.attackLabel).toBe('ATTACK · 2 LEFT');
    expect(v.weak).toBe(bossWeak(2));
    expect(v.rank).toBe('#2');
    expect(v.ranking.map((r) => [r.n, r.name, r.you])).toEqual([
      [1, 'Mara', false],
      [2, 'You', true],
    ]);
    expect(v.perAttack).toEqual({ ...B.attackReward });
  });

  it('no attacks left, a defeated boss, and the refill at the next UTC day', () => {
    const none = bossView(summary({ left: 0 }), [], 'me', NOW, 'sera');
    expect(none.canAttack).toBe(false);
    expect(none.attackLabel).toBe('NO ATTACKS LEFT');
    expect(none.rank).toBe('—');
    const s = summary({ left: 0 });
    expect(bossLive(s, s.refillAt).left).toBe(3);
    expect(bossView(s, [], 'me', s.refillAt, 'sera').canAttack).toBe(true);
    const dead = bossView(summary({ broken: 5, phase: 5, dmg: bossTotalHp(2) }), [], 'me', NOW, 'sera');
    expect(dead.defeated).toBe(true);
    expect(dead.canAttack).toBe(false);
    expect(dead.phase).toBe('DEFEATED');
    expect(dead.hpPct).toBe(0);
  });

  it('long countdowns read in days and hours', () => {
    expect(fmtWeek(3 * 86_400 + 4 * 3600 + 59)).toBe('3d 4h');
    expect(fmtWeek(3600 * 5 + 180)).toBe('5h 03m');
    expect(fmtWeek(-5)).toBe('0:00');
  });
});

describe('Events row and the HUD nudge', () => {
  it('the row: join prompt outside an alliance, attacks left and the reset, done when defeated', () => {
    const out = bossEventRow(null, NOW);
    expect(out).toMatchObject({ id: 'boss', btn: 'GO', icon: { kind: 'beast', v: 'wyrm' } });
    expect(out.desc).toBe('Join an alliance to fight it');
    const s = summary({ left: 2 });
    const row = bossEventRow(s, NOW);
    expect(row.desc).toBe(`Phase 1/5 · 2 attacks left · resets in ${fmtWeek((s.endsAt - NOW) / 1000)}`);
    expect(row.btn).toBe('GO');
    const done = bossEventRow(summary({ broken: 5 }), NOW);
    expect(done.btn).toBeNull();
    expect(done.desc).toContain('Defeated');
  });

  it('the dot lights while attacks are left and there is a lineup to send', () => {
    expect(bossDotOn(null, true, NOW)).toBe(false);
    expect(bossDotOn(summary(), false, NOW)).toBe(false);
    expect(bossDotOn(summary(), true, NOW)).toBe(true);
    expect(bossDotOn(summary({ left: 0 }), true, NOW)).toBe(false);
    expect(bossDotOn(summary({ broken: 5 }), true, NOW)).toBe(false);
  });
});

describe('prep sheet against the boss', () => {
  it('one-tap pick: a hero leads the troops that beat the phase, the others the rest', () => {
    const { c } = makeCity();
    armUp(c);
    for (const phase of [1, 2, 3]) {
      const picks = bossBestTroops(c.army, c.army.team, phase);
      expect(Object.values(picks)).toContain(bossWeak(phase));
      expect(new Set(Object.values(picks)).size).toBe(2);
    }
  });

  it('the estimate is the shared damage rule on the picks', () => {
    const { c } = makeCity();
    armUp(c);
    const team = c.army.team;
    const bonus = bossBonus(c, team, NOW);
    const picks = bossBestTroops(c.army, team, 1);
    const est = bossEstimate(c.army, team, picks, bonus, 1);
    expect(est).toBe(bossPower({ ...c.army, lineup: { ...c.army.lineup, ...picks } }, team, bonus, 1).base);
    expect(est).toBeGreaterThan(0);
    expect(bossEstimate(c.army, [], {}, bonus, 1)).toBe(0);
  });
});

describe('the boss fight', () => {
  it('the plan: the stage bar drops by the phase share (10–72%) and the numbers add up to the damage', () => {
    const hp = bossPhaseHp(1)[0]!;
    const small = bossFightPlan({ dmg: 100, lv: 1, phase: 1 });
    expect(small.drop).toBe(BOSS_DROP.min);
    const mid = bossFightPlan({ dmg: hp * 0.3, lv: 1, phase: 1 });
    expect(mid.drop).toBe(30);
    const big = bossFightPlan({ dmg: hp * 5, lv: 1, phase: 1 });
    expect(big.drop).toBe(BOSS_DROP.max);
    expect(big.end).toBe(100 - BOSS_DROP.max);
    // the stage shows (drop / 100) × enemyPow × SQUAD_HP in total: the damage dealt
    expect((mid.drop / 100) * mid.enemyPow * SQUAD_HP).toBeCloseTo(hp * 0.3, 3);
  });

  it('the script runs its full length and leaves the boss at the planned HP; the lineup stands', () => {
    const s = bossScript(4242, 3, 40);
    expect(s).toHaveLength(BATTLE_TICKS);
    const boss = s.filter((x) => x.side === 'enemy');
    expect(boss.at(-1)!.hp).toBe(40);
    for (let i = 1; i < boss.length; i++) expect(boss[i]!.hp).toBeLessThanOrEqual(boss[i - 1]!.hp);
    expect(Math.min(...s.filter((x) => x.side === 'ally').map((x) => x.hp))).toBeGreaterThanOrEqual(14);
    expect(bossScript(4242, 3, 40)).toEqual(s);
  });

  it('endure: nobody falls, skills only land damage sooner, the boss ends at the planned HP', () => {
    const hits = bossScript(99, 2, 55);
    const r = new BattleReplay(hits, true, 2, 1, 55);
    const rnd = mulberry32(3);
    let n = 0;
    while (!r.done) {
      if (n++ % 4 === 0) r.cast('ally', HERO_SKILLS.sera, rnd);
      r.next();
      expect(r.hp.enemy[0]).toBeGreaterThanOrEqual(55);
      expect(Math.min(...r.hp.ally)).toBeGreaterThanOrEqual(WIN_FLOOR);
    }
    expect(r.left).toBe(0);
    expect(r.final().enemy).toEqual([55]);
    expect(r.alive('enemy')).toEqual([0]);
    // a normal fight still ends with the losers down
    expect(new BattleReplay(hits, true, 2, 1).final().enemy).toEqual([0]);
  });
});

describe('local play: the simulated alliance', () => {
  it('six members named after survivors attack three times a day at fixed UTC hours', () => {
    expect(simNames()).toHaveLength(B.sim.members);
    const week = weekOf(NOW);
    const sched = simSchedule(week);
    expect(sched).toHaveLength(7 * 3 * B.sim.members);
    expect(sched[0]![0]).toBeGreaterThanOrEqual(weekEndAt(week) - 7 * DAY);
    expect(sched.at(-1)![0]).toBeLessThan(weekEndAt(week));
    for (let i = 1; i < sched.length; i++) expect(sched[i]![0]).toBeGreaterThan(sched[i - 1]![0]);
  });

  it('their damage builds up through the week and lands on the shared pool', () => {
    const { c, clock } = makeCity(weekEndAt(weekOf(NOW)) - 7 * DAY + 60_000);
    armUp(c);
    settleLocalBoss(c, clock.t);
    expect(c.lboss!.ally.dmg).toBe(0);
    clock.t += 2 * DAY;
    expect(settleLocalBoss(c, clock.t)).toBe(true);
    const b = c.lboss!;
    expect(b.ally.hits).toBe(2 * 3 * B.sim.members);
    expect(b.ally.dmg).toBe(b.sim.dmg.reduce((x, y) => x + y, 0));
    expect(b.sim.base).toBeGreaterThanOrEqual(B.sim.minBase);
    expect(settleLocalBoss(c, clock.t)).toBe(false);
    const rows = localBossRanking(c, clock.t, LOCAL_ME);
    expect(rows).toHaveLength(B.sim.members);
    expect(rows[0]!.dmg).toBeGreaterThanOrEqual(rows.at(-1)!.dmg);
  });

  it('attacks: three a day through the port, the reward is granted, the fourth is refused', async () => {
    const { c, clock, toasts } = makeCity();
    armUp(c);
    const port = new LocalAlliancePort(c);
    const s0 = port.boss()!;
    expect(s0.left).toBe(3);
    const gems = c.gems;
    const r1 = await port.attackBoss();
    expect(r1).not.toBeNull();
    expect(r1!.dmg).toBeGreaterThan(0);
    expect(r1!.left).toBe(2);
    expect(c.gems).toBe(gems + B.attackReward.g);
    expect(port.boss()!.mine).toBe(r1!.dmg);
    expect(port.bossRanking().some((r) => r.id === LOCAL_ME && r.dmg === r1!.dmg)).toBe(true);
    await port.attackBoss();
    await port.attackBoss();
    expect(await port.attackBoss()).toBeNull();
    expect(toasts.at(-1)).toContain('No attacks left today');
    clock.t = Math.floor(clock.t / DAY + 1) * DAY + 1000;
    expect(port.boss()!.left).toBe(3);
  });

  it('a broken phase is mailed once to the local mailbox; the next week starts at full HP', async () => {
    // Monday 00:01 UTC: the simulated members have not attacked yet
    const { c, clock } = makeCity(weekEndAt(weekOf(NOW)) - 7 * DAY + 60_000);
    armUp(c);
    expect(settleLocalBoss(c, clock.t)).toBe(false);
    const b = localBoss(c, clock.t);
    expect(b.ally).toMatchObject({ dmg: 0, paid: 0 });
    b.ally.dmg = bossPhaseHp(b.ally.lv)[0]! - 1;
    const port = new LocalAlliancePort(c);
    const r = await port.attackBoss();
    expect(r!.broke).toContain(1);
    const mails = () => (c.lw?.mail ?? []).filter((m) => m.title === 'mail.boss.title');
    expect(mails().map((m) => m.params?.phase)).toContain(1);
    const n = mails().length;
    settleLocalBoss(c, clock.t);
    expect(mails()).toHaveLength(n);
    clock.t = weekEndAt(weekOf(clock.t)) + 1000;
    const s = port.boss()!;
    expect(s).toMatchObject({ week: weekOf(clock.t), dmg: 0, broken: 0, mine: 0 });
  });

  it('the local boss survives the save', async () => {
    const { c } = makeCity();
    armUp(c);
    await new LocalAlliancePort(c).attackBoss();
    const save = JSON.parse(JSON.stringify(snapshot(c))) as CitySave;
    const back = restore(save, nullPresenter()).city;
    expect(back.lboss).toEqual(c.lboss);
  });
});
