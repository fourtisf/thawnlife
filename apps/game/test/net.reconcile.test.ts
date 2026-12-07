import { describe, expect, it } from 'vitest';
import { CITY } from '@thawline/content';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';
import { applyServerState } from '../src/net/reconcile';
import { HarvestLog } from '../src/net/harvest';
import { payloadOf } from './support/payload';
import { gemCostFor, speedUp } from '../src/sim/actions';
import type { CityAction } from '../src/sim/types';

const T0 = 1_780_000_000_000;

function city(seed = 77) {
  const c = new City(seed, nullPresenter(), 'production');
  c.now = () => T0;
  c.serverAuth = true;
  return c;
}

describe('applyServerState', () => {
  it('takes the economy from the server and adds unreported local deliveries', () => {
    const c = city();
    const s = payloadOf(c);
    s.city.wood = 500;
    s.city.coal = 40;
    s.player.gems = 123;
    const log = new HarvestLog(() => T0);
    log.delivered('wood');
    log.delivered('wood');
    log.delivered('coal');
    applyServerState(c, s, { pending: log.pending() });
    expect(c.wood).toBe(502);
    expect(c.coal).toBe(40 + CITY.gather.coalPerLump);
    expect(c.gems).toBe(123);
    expect(c.st.fed).toBe(s.stats.fed + 1);
  });

  it('keeps coins already paid into an unbuilt plot out of the stock', () => {
    const c = city();
    const plot = c.plots[0]!;
    plot.pw = 30;
    const s = payloadOf(c);
    s.city.wood = 100;
    applyServerState(c, s);
    expect(c.wood).toBe(70);
  });

  it('applies server timers and rolls back a pylon the server never placed', () => {
    const c = city();
    const s = payloadOf(c);
    const furnace = s.buildings.find((b) => b.slot === 'furnace')!;
    furnace.buildEndsAt = T0 + 90_000;
    furnace.buildToLvl = 2;
    furnace.buildTotalMs = 120_000;
    c.addB('pyl7', { kind: 'pylon', x: 100, y: 100 });
    applyServerState(c, s);
    expect(c.furnace.build).toMatchObject({ toLvl: 2, endAt: T0 + 90_000, startAt: T0 - 30_000 });
    expect(c.B.pyl7).toBeUndefined();
  });

  it('finishes a timer with gems after a sync replaced its object (the open building panel)', () => {
    const c = city();
    c.gems = 377;
    const sent: CityAction[] = [];
    c.onAction = (a) => void sent.push(a);
    const s = payloadOf(c);
    const furnace = s.buildings.find((b) => b.slot === 'furnace')!;
    furnace.buildEndsAt = T0 + 93_000;
    furnace.buildToLvl = 3;
    furnace.buildTotalMs = 200_000;
    s.player.gems = 377;
    applyServerState(c, s);
    const shown = c.furnace.build; // what the panel saw when it opened
    applyServerState(c, s); // a harvest answer arrives: new timer object
    expect(c.furnace.build).not.toBe(shown);
    const cost = gemCostFor(93_000);
    expect(speedUp(c, 'furnace', 'gem')).toBe(true);
    expect(sent).toEqual([{ t: 'speedup', slot: 'furnace', kind: 'gem' }]);
    expect(c.gems).toBe(377 - cost);
    expect(c.furnace.build).toBeNull();
    expect(c.furnace.lvl).toBe(3);
    expect(speedUp(c, 'furnace', 'gem')).toBe(false); // nothing left to finish
    expect(speedUp(c, 'research', 'gem')).toBe(false);
  });

  it('creates server pylons and does not revert a timer the client finished a moment early', () => {
    const c = city();
    const s = payloadOf(c);
    s.buildings.push({
      slot: 'pyl1',
      kind: 'pylon',
      x: 900,
      y: 900,
      lvl: 1,
      built: true,
      buildEndsAt: null,
      buildToLvl: null,
      buildTotalMs: null,
      buildFirst: false,
    });
    const furnace = s.buildings.find((b) => b.slot === 'furnace')!;
    furnace.buildEndsAt = T0 + 300;
    furnace.buildToLvl = 2;
    furnace.buildTotalMs = 10_000;
    c.furnace.lvl = 2; // finished locally already
    applyServerState(c, s);
    expect(c.B.pyl1).toMatchObject({ built: true, lvl: 1, x: 900 });
    expect(c.furnace.lvl).toBe(2);
    expect(c.furnace.build).toBeNull();
  });

  it('matches survivors to the server list and their jobs', () => {
    const c = city();
    const s = payloadOf(c);
    s.survivors = [
      { idx: 0, name: 'Ada', trait: 'Strong', job: 'coal', sickUntil: null },
      { idx: 1, name: 'Bo', trait: 'Frugal', job: 'wood', sickUntil: T0 + 30_000 },
    ];
    applyServerState(c, s, { full: true });
    expect(c.workers.map((w) => [w.sid, w.name, w.role])).toEqual([
      [0, 'Ada', 'coal'],
      [1, 'Bo', 'wood'],
    ]);
    expect(c.workers[1]!.sick).toBe(1);
    s.survivors.pop();
    applyServerState(c, s);
    expect(c.workers.length).toBe(1);
  });

  it('lets ice the server already thawed crack open here instead of spawning workers twice', () => {
    const c = city();
    const s = payloadOf(c);
    s.spots.ice = { 0: 2 };
    s.survivors = [{ idx: 0, name: 'Ada', trait: 'Strong', job: 'wood', sickUntil: null }];
    applyServerState(c, s);
    expect(c.ices[0]!.found).toBe(true);
    expect(c.ices[0]!.done).toBe(false);
    expect(c.ices[0]!.crack).toBe(CITY.ice.crackSec);
    expect(c.workers.length).toBe(0);
  });

  it('follows the server storm clock', () => {
    const c = city();
    const s = payloadOf(c);
    s.bliz = { nextAt: T0 + 42_000, level: 3, active: null };
    applyServerState(c, s);
    expect(c.bliz.state).toBe('calm');
    expect(c.bliz.t).toBeCloseTo(42, 5);
    expect(c.bliz.level).toBe(3);
    s.bliz = {
      nextAt: T0 - 1,
      level: 3,
      active: { startAt: T0 - 10_000, endAt: T0 + 50_000, level: 3, kills: 0 },
    };
    applyServerState(c, s);
    expect(c.bliz.state).toBe('storm');
    expect(c.bliz.t).toBeCloseTo(50, 5);
  });

  it('restores trees, coal and discoveries on a full resync', () => {
    const c = city();
    const s = payloadOf(c);
    s.spots.t = { 3: [1, 0], 4: [0, T0 + 20_000], 5: [0, T0 - 1] };
    s.spots.k = { 2: [0, T0 + 5_000] };
    s.spots.kf = [2];
    s.spots.ch = { 1: 3 };
    c.trees[3]!.logs = 4;
    applyServerState(c, s, { full: true });
    expect(c.trees[3]!.logs).toBe(1);
    expect(c.trees[4]!.logs).toBe(0);
    expect(c.trees[4]!.stumpT).toBeCloseTo(20, 5);
    expect(c.trees[5]!.logs).toBe(CITY.gather.logsPerTree);
    expect(c.coals[2]).toMatchObject({ coal: 0, found: true });
    expect(c.chests[1]).toMatchObject({ found: true, opened: true });
  });
});
