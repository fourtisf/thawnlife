/**
 * M5 client: Titan rallies on the World map. March list labels and stages (gathering, on the road,
 * home), the titan card's actions, the rally dialog and the rally report.
 */
import { describe, expect, it } from 'vitest';
import {
  emptyTroops,
  mulberry32,
  type BattleReport,
  type March,
  type RallyWire,
  type WorldObj,
} from '@thawline/shared';
import {
  cardView,
  mapObjects,
  marchColor,
  marchDialog,
  marchLine,
  marchRows,
  rallyOn,
  rallyTarget,
  reportView,
} from '../src/hud/world-model';
import { LocalWorldPort } from '../src/net/world-port';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';
import { allySync } from './support/alliance';

const T0 = 1_780_000_000_000;

function setup() {
  const c = new City(4242, nullPresenter(), 'production');
  c.now = () => T0;
  c.army.afkAt = T0;
  c.army.energyAt = T0;
  c.world.baitAt = T0;
  const port = new LocalWorldPort(c, () => undefined, mulberry32(11));
  const list = mapObjects(c.worldInfo, c.world, port);
  const titan = list.find((o) => o.k === 'titan') as {
    k: 'titan';
    id: string;
    x: number;
    y: number;
    o: WorldObj;
  };
  return { c, port, titan };
}

const rallyMarch = (tid: string, o: Partial<March> = {}): March => {
  const tr = emptyTroops();
  tr.shield[0] = 40;
  return {
    id: 'm1',
    k: 'rally',
    tid,
    x: 900,
    y: 900,
    hx: 500,
    hy: 500,
    tr,
    hero: null,
    t0: T0 - 10_000,
    ta: T0 + 120_000,
    tw: null,
    tb0: null,
    tb: null,
    st: 'rally',
    want: 0,
    res: null,
    art: null,
    rep: null,
    note: null,
    rid: 'r1',
    tg: T0 + 30_000,
    seed: 0,
    ...o,
  };
};

const rally = (tid: string, o: Partial<RallyWire> = {}): RallyWire => ({
  id: 'r1',
  leaderId: 'p2',
  leaderName: 'Mara',
  tid,
  x: 900,
  y: 900,
  titanLv: 4,
  startAt: T0 - 10_000,
  gatherEndsAt: T0 + 30_000,
  arriveAt: T0 + 120_000,
  status: 'gather',
  members: [{ id: 'p2', name: 'Mara', power: 1000 }],
  result: null,
  ...o,
});

describe('rally marches in the march list', () => {
  it('shows the gathering countdown with LEAVE, then the road and home stages without RECALL', () => {
    const { c, port, titan } = setup();
    const rows = (m: March, now = T0) => marchRows(c.worldInfo, { marches: [m] }, port.objects(), now)[0]!;
    const gather = rows(rallyMarch(titan.id));
    expect(gather).toMatchObject({
      k: 'rally',
      cls: 'rally',
      glyph: '✦',
      label: 'Rallying · Ice Titan',
      pct: 25,
      remain: '0:30',
      recall: false,
      leave: true,
    });
    expect(rows(rallyMarch(titan.id), T0 + 20_000)).toMatchObject({ pct: 75, remain: '0:10' });
    const out = rows(rallyMarch(titan.id, { st: 'out' }), T0 + 60_000);
    expect(out).toMatchObject({
      label: 'Marching to Ice Titan',
      remain: '1:00',
      recall: false,
      leave: false,
    });
    const back = rows(rallyMarch(titan.id, { st: 'back', tb0: T0, tb: T0 + 50_000 }), T0 + 10_000);
    expect(back).toMatchObject({
      label: 'Returning from Ice Titan',
      remain: '0:40',
      recall: false,
      leave: false,
    });
    // a rally on a titan that moved away keeps a name
    expect(rows(rallyMarch('9.9.titan')).label).toBe('Rallying · Ice Titan');
    // purple lines and tokens (prototype rally colour)
    expect(marchColor('rally')).toBe('#b48cff');
    expect(marchLine('rally')).toBe('rgba(190,140,255,.9)');
  });
});

describe('the titan card', () => {
  it('shows HP and offers JOIN AN ALLIANCE, START RALLY, JOIN RALLY or the in-rally pill', () => {
    const { c, titan } = setup();
    const hurt = { ...titan, o: { ...titan.o, hp: 1000 } };
    const ctx = (rallies: RallyWire[] = []) => ({ c, info: c.worldInfo, D: c.world, now: T0, rallies });
    const solo = cardView(ctx(), hurt);
    expect(solo.actions).toEqual([{ a: 'ally', label: 'JOIN AN ALLIANCE FIRST', cls: 'ghost' }]);
    expect(solo.hp!.text).toMatch(/^1,000 \/ [\d.]+[KM]? HP$/);
    expect(solo.hp!.pct).toBeGreaterThan(0);
    expect(solo.hp!.pct).toBeLessThan(100);
    expect(cardView(ctx(), titan).hp!.pct).toBe(100);

    c.ally = allySync();
    expect(cardView(ctx(), titan).actions.map((a) => [a.a, a.label])).toEqual([['rally', 'START RALLY']]);
    const r = rally(titan.id);
    const open = cardView(ctx([r]), titan);
    expect(open.actions.map((a) => [a.a, a.label])).toEqual([['rallyJoin', 'JOIN RALLY']]);
    expect(open.rallyId).toBe('r1');
    expect(open.info).toBe('Rally gathering · 1 joined · sets off in 0:30');
    // a rally that set off can no longer be joined
    expect(rallyOn([r], titan.id, T0 + 31_000)).toBeNull();
    expect(cardView(ctx([rally(titan.id, { status: 'march' })]), titan).actions[0]!.a).toBe('rally');
    c.world.marches.push(rallyMarch(titan.id));
    const mine = cardView(ctx([r]), titan);
    expect(mine.pill).toEqual({ text: 'Your troops are in this rally', cls: 'good' });
    expect(mine.actions).toEqual([]);
  });

  it('the rally dialog names the titan, adds the gather time and shows its power', () => {
    const { c, titan } = setup();
    c.army.troops.shield[0] = 500;
    const n = { shield: 100, lance: 0, bow: 0 };
    const start = marchDialog({ c, info: c.worldInfo, k: 'rally', o: titan.o, n, hero: null, now: T0 });
    expect(start.kind).toBe('Rally');
    expect(start.title).toBe(`Ice Titan Lv.${titan.o.lv}`);
    expect(start.travel).toMatch(/ \+ 1:00 rally$/);
    expect(Number(start.side.replace(/\D/g, ''))).toBeGreaterThan(0);
    expect(start.threat).not.toBeNull();
    const r = rally(titan.id);
    const join = marchDialog({
      c,
      info: c.worldInfo,
      k: 'rally',
      o: rallyTarget(r),
      n,
      hero: null,
      now: T0,
      join: r,
    });
    expect(join.kind).toBe('Join rally');
    expect(join.title).toBe('Ice Titan Lv.4');
    expect(join.travel).toMatch(/ \+ 0:30 rally$/);
  });
});

describe('the rally report', () => {
  const report = (kill: boolean): BattleReport => {
    const mine = emptyTroops();
    mine.shield[0] = 40;
    const lost = emptyTroops();
    lost.shield[0] = 4;
    return {
      id: 'rep1',
      kind: 'rally',
      at: T0,
      win: true,
      target: { t: 'titan', lv: 3, x: 900, y: 900 },
      hero: null,
      mine,
      lostMine: lost,
      wounded: emptyTroops(),
      enemy: emptyTroops(),
      lostEnemy: emptyTroops(),
      minePow: 9000,
      enemyPow: 40_000,
      reward: null,
      replay: {} as BattleReport['replay'],
      rally: {
        dmg: 120_000,
        tier: 2,
        kill,
        members: 3,
        hpLeft: kill ? 0 : 50_000,
        maxHp: 400_000,
        totalPow: 27_000,
      },
    };
  };

  it('heads RALLY COMPLETE with damage, allies, tier and the titan’s HP left', () => {
    const v = reportView(report(false));
    expect(v).toMatchObject({
      win: true,
      head: 'RALLY COMPLETE',
      sub: 'Ice Titan Lv.3 · 120K damage · 3 allies joined',
      tier: 'TIER 2',
      kill: null,
      lose: 'Titan HP left · 50.0K / 400K',
    });
    expect(v.mine.rows).toEqual([
      { k: 'shield', name: expect.any(String) as string, total: 40, lost: 4, wounded: 0 },
    ]);
  });

  it('shows the kill banner when the rally shattered the titan', () => {
    const v = reportView(report(true));
    expect(v.kill).toEqual({
      title: 'ICE TITAN DEFEATED',
      sub: 'Your alliance shattered it — bonus rewards sent.',
    });
    expect(v.lose).toBeNull();
  });
});
