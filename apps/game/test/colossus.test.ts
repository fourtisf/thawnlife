/**
 * M5 client: the Frost Colossus city fight. Schedule from the server sync or the local save, hit
 * scoring, the local finish (tier reward, cap, next fight) and members' bolts that never count.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CITY, CITY_PLOTS, QUEST_BINDINGS } from '@thawline/content';
import { HX, HY, bannerHero, mulberry32, wallReach } from '@thawline/shared';
import { LocalAlliancePort } from '../src/net/alliance-port';
import { applyServerState } from '../src/net/reconcile';
import { City } from '../src/sim/city';
import {
  COLPOS,
  colossusIn,
  colossusLeft,
  endColossus,
  localColossusCap,
  startColossus,
  targets,
  updColossus,
  type ColossusEnd,
} from '../src/sim/colossus';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { hitEnemy, hurtPlayer, updateCity } from '../src/sim/systems';
import { colossusResult, eventRows } from '../src/hud/alliance-model';
import { allySync } from './support/alliance';
import { payloadOf } from './support/payload';

const T0 = 1_780_000_000_000;
const COL = CITY.colossus;

function makeCity() {
  const toasts: string[] = [];
  const banners: string[] = [];
  const fx: Presenter = {
    ...nullPresenter(),
    toast: (h) => void toasts.push(h),
    banner: (a) => void banners.push(a),
  };
  const c = new City(424242, fx, 'production');
  const clock = { t: T0 };
  c.now = () => clock.t;
  c.rand = mulberry32(7);
  const ends: ColossusEnd[] = [];
  c.onColossusEnd = (e) => void ends.push(e);
  const tick = (sec: number, combat = true, dt = 1 / 30) => {
    const n = Math.round(sec / dt);
    for (let i = 0; i < n; i++) {
      clock.t += dt * 1000;
      updColossus(c, dt, combat, hurtPlayer);
    }
  };
  return { c, clock, toasts, banners, ends, tick };
}

/** The Colossus is switched off in the game; the rules below are for one switched on. */
const SWITCH = CITY.colossus as { enabled: boolean };
function switchedOn(): void {
  beforeAll(() => {
    SWITCH.enabled = true;
  });
  afterAll(() => {
    SWITCH.enabled = false;
  });
}

describe('Frost Colossus switched off', () => {
  it('never wakes in the town: no schedule, no warning, no fight, no timer, no event row', () => {
    expect(CITY.colossus.enabled).toBe(false);
    const { c, toasts, banners, ends, tick } = makeCity();
    c.quest = COL.startQuest + 5;
    tick(COL.firstDelaySec + COL.durationSec + 60);
    expect(c.colossus.at).toBeNull();
    expect(colossusIn(c)).toBeNull();
    expect(c.col.actor).toBeNull();
    expect(toasts).toEqual([]);
    expect(banners).toEqual([]);
    expect(ends).toEqual([]);
    expect(eventRows(c).map((r) => r.id)).toEqual(['bliz']);
  });

  it('ignores a schedule the server still sends', () => {
    const { c, toasts, tick } = makeCity();
    c.serverAuth = true;
    applyServerState(c, {
      ...payloadOf(c, T0),
      alliance: { ...allySync(), colossus: { n: 4, at: T0 + 10_000, best: 0, cap: 500_000 } },
    });
    c.quest = COL.startQuest;
    expect(colossusIn(c)).toBeNull();
    tick(COL.durationSec + 20);
    expect(c.col.actor).toBeNull();
    expect(toasts).toEqual([]);
  });

  it('asks for a Trip stage where the main quests asked for Colossus damage', () => {
    expect(QUEST_BINDINGS.some((q) => q.metric.m === 'colossusBestK')).toBe(false);
    expect(QUEST_BINDINGS[22]!.metric).toEqual({ m: 'expeditionCleared' });
  });
});

describe('Frost Colossus stand', () => {
  it('stands inside the wall on open ground, its body clear of every building', () => {
    expect(wallReach(COLPOS.x - HX, COLPOS.y - HY)).toBeLessThan(0.85);
    // the Colossus is ~170 wide and ~230 tall; a building ~200 wide and ~190 tall, the Furnace more
    const boxes = [
      { id: 'furnace', x: HX, y: HY, hw: 130, h: 230 },
      ...CITY_PLOTS.map((p) => ({ id: p.id, x: HX + p.dx, y: HY + p.dy, hw: 100, h: 190 })),
    ];
    for (const b of boxes) {
      const apartX = Math.abs(COLPOS.x - b.x) - b.hw - 85;
      const apartY = Math.max(COLPOS.y - 230 - (b.y + 10), b.y - b.h - (COLPOS.y + 15));
      expect(Math.max(apartX, apartY), b.id).toBeGreaterThan(0);
    }
  });
});

describe('Frost Colossus schedule', () => {
  switchedOn();
  it('follows the server schedule from the sync: warning, start at `at`, end after 60 s', () => {
    const { c, clock, toasts, banners, ends, tick } = makeCity();
    const at = T0 + 100_000;
    c.serverAuth = true;
    applyServerState(c, {
      ...payloadOf(c, T0),
      alliance: { ...allySync(), colossus: { n: 4, at, best: 12_000, cap: 500_000 } },
    });
    expect(c.colossus).toEqual({ n: 4, at, best: 12_000 });
    expect(c.colCap).toBe(500_000);
    c.quest = COL.startQuest;
    expect(colossusIn(c)).toBe(100);
    tick(60);
    expect(toasts).toHaveLength(0);
    tick(15); // 25 s before
    expect(toasts.filter((x) => x.includes('Frost Colossus'))).toHaveLength(1);
    tick(24);
    expect(c.col.actor).toBeNull();
    // a modal is open when it starts: the fight waits for the game to resume
    tick(2, false);
    expect(c.col.actor).toBeNull();
    tick(0.1);
    expect(c.col.actor).not.toBeNull();
    expect(banners).toEqual(['FROST COLOSSUS']);
    expect(c.col.n).toBe(4);
    expect(c.col.endAt).toBe(at + COL.durationSec * 1000);
    expect(colossusIn(c)).toBe(0);
    expect(colossusLeft(c)).toBeCloseTo(58.9, 1);
    expect(targets(c)).toContain(c.col.actor);
    // online the client never moves the schedule itself
    tick(30);
    expect(c.colossus.at).toBe(at);
    tick(30);
    expect(c.col.actor).toBeNull();
    expect(ends).toEqual([{ n: 4, dmg: 0, ally: expect.any(Number) as number, tier: 0 }]);
    expect(clock.t).toBeGreaterThanOrEqual(at + COL.durationSec * 1000);
    // the same fight never starts twice
    tick(1);
    expect(c.col.actor).toBeNull();
  });

  it('arms locally at the Colossus quest with the first wait, and warns once', () => {
    const { c, clock, toasts, tick } = makeCity();
    tick(1);
    expect(c.colossus.at).toBeNull();
    expect(colossusIn(c)).toBeNull();
    expect(eventRows(c)[0]!.desc).toBe('Join an alliance to unlock');
    c.quest = COL.startQuest;
    tick(1 / 30);
    expect(c.colossus.at).toBe(clock.t + COL.firstDelaySec * 1000);
    expect(eventRows(c)[0]!.desc).toMatch(/^Next in 4:00 · best 0$/);
    tick(COL.firstDelaySec - 31);
    expect(toasts).toHaveLength(0);
    tick(2);
    expect(toasts).toHaveLength(1);
    tick(30);
    expect(c.col.actor).not.toBeNull();
    expect(eventRows(c)[0]).toMatchObject({ desc: 'LIVE now · your damage 0', btn: 'GO' });
    expect(toasts).toHaveLength(1);
  });

  it('rolls past a missed fight in local play', () => {
    const { c, clock, tick } = makeCity();
    c.quest = COL.startQuest;
    c.colossus = { n: 2, at: T0 - 3600_000, best: 0 };
    c.col.fought = 2;
    tick(1 / 30);
    expect(c.colossus.n).toBeGreaterThan(2);
    expect(c.colossus.at!).toBeGreaterThan(clock.t - COL.durationSec * 1000 - 120_000);
  });
});

describe('Frost Colossus fight', () => {
  switchedOn();
  it('scores round(d × 820 × jitter) per hit on my damage, members’ bolts on the alliance total', () => {
    const { c } = makeCity();
    c.colossus = { n: 0, at: T0, best: 0 };
    startColossus(c);
    const a = c.col.actor!;
    c.rand = () => 0.5;
    hitEnemy(c, a, 20, a.x, a.y);
    expect(c.col.dmg).toBe(20 * COL.damagePerHit);
    c.rand = () => 0;
    hitEnemy(c, a, 10, a.x, a.y);
    expect(c.col.dmg).toBe(20 * 820 + Math.round(10 * 820 * 0.9));
    c.rand = () => 0.999999;
    hitEnemy(c, a, 10, a.x, a.y, 'ally');
    expect(c.col.ally).toBe(Math.round(10 * 820 * 1.1));
    expect(c.col.dmg).toBe(20 * 820 + Math.round(10 * 820 * 0.9));
    const e = endColossus(c)!;
    expect(e).toEqual({ n: 0, dmg: c.col.dmg, ally: c.col.ally, tier: 0 });
    expect(targets(c)).not.toContain(a);
  });

  it('members’ bolts rain in during an alliance fight but never count toward my tier', () => {
    const { c, clock } = makeCity();
    c.ally = allySync();
    c.allyNames = ['Mara', 'Oro'];
    c.serverAuth = true;
    c.quest = COL.startQuest;
    c.colossus = { n: 1, at: T0 + 1000, best: 0 };
    // the chief stands at home, out of torch range; no towers are built
    expect(Math.hypot(c.P.x - COLPOS.x, c.P.y - COLPOS.y)).toBeGreaterThan(220 + 60);
    for (let i = 0; i < 30 * 12; i++) {
      clock.t += 1000 / 30;
      updateCity(c, 1 / 30);
    }
    expect(c.col.actor).not.toBeNull();
    expect(c.col.ally).toBeGreaterThan(0);
    expect(c.col.dmg).toBe(0);
    expect(c.bolts.some((b) => b.who === 'ally')).toBe(true);
  });
});

describe('Frost Colossus finish (local play)', () => {
  switchedOn();
  const setup = () => {
    const m = makeCity();
    let saves = 0;
    const port = new LocalAlliancePort(m.c, () => saves++);
    m.c.colossus = { n: 3, at: T0 - COL.durationSec * 1000 - 1000, best: 20_000 };
    return { ...m, port, saves: () => saves };
  };

  it('grants the tier reward, records the best damage and schedules the next fight', async () => {
    const s = setup();
    const gems = s.c.gems;
    const tomes = s.c.tomes;
    const sp5 = s.c.sp5;
    const r = await s.port.finishColossus({ n: 3, dmg: 90_000.7, ally: 50_000, tier: 2 });
    expect(r).toMatchObject({ n: 3, dmg: 90_000, clamped: false, tier: 2, best: 90_000 });
    expect(r!.reward).toEqual({ g: 20 + 25 * 2, t: 20 + 30 * 2, s5: 2 });
    expect(s.c.gems).toBe(gems + 70);
    expect(s.c.tomes).toBe(tomes + 80);
    expect(s.c.sp5).toBe(sp5 + 2);
    expect(s.c.colossus.n).toBe(4);
    expect(s.c.colossus.best).toBe(90_000);
    expect(s.c.colossus.at).toBe(T0 - 1000 + s.c.pacing.colossusIntervalSec * 1000);
    expect(s.saves()).toBe(1);
    // the card adds the members' damage to the total and shows tier 2/5
    const v = colossusResult({ n: 3, dmg: 90_000, ally: 50_000, tier: 2 }, r, false);
    expect(v).toMatchObject({ dmg: '90.0K', total: '140K', tierText: '2 / 5', failed: false, clamped: null });
    expect(v.note).toContain('join an alliance');
    // a second finish of the same fight is refused
    expect(await s.port.finishColossus({ n: 3, dmg: 90_000, ally: 0, tier: 2 })).toBeNull();
    expect(s.toasts.at(-1)).toMatch(/fight/i);
    expect(s.c.gems).toBe(gems + 70);
  });

  it('clamps to the city’s damage cap and adds banner-hero shards from tier 3', async () => {
    const s = setup();
    const cap = localColossusCap(s.c, 1);
    expect(cap).toBeGreaterThan(COL.tiers[2]!);
    const r = await s.port.finishColossus({ n: 3, dmg: 1e9, ally: 0, tier: 5 });
    expect(r).toMatchObject({ dmg: cap, clamped: true });
    expect(r!.tier).toBeGreaterThanOrEqual(3);
    const hero = bannerHero(s.c.now(), s.c.pacing.bannerRotationSec);
    expect(r!.reward.sh).toEqual({ [hero]: COL.reward.shardsPer * r!.tier });
    expect(s.c.army.heroes[hero]?.shards).toBeGreaterThanOrEqual(COL.reward.shardsPer * r!.tier);
    expect(colossusResult({ n: 3, dmg: 1e9, ally: 0, tier: 5 }, r, true).clamped).toContain(
      'the most your city',
    );
  });

  it('refuses a finish while the fight still runs', async () => {
    const s = setup();
    s.c.colossus.at = T0 - 10_000;
    expect(await s.port.finishColossus({ n: 3, dmg: 40_000, ally: 0, tier: 1 })).toBeNull();
    expect(s.c.colossus.n).toBe(3);
    expect(s.toasts).toHaveLength(1);
  });
});
