import { describe, expect, it } from 'vitest';
import {
  builderJobs,
  builderSig,
  builderSlots,
  canBuyBuilder,
  freeBuilders,
  furnaceBuildersAhead,
  wantBuilder,
} from '../src/hud/builders-model';
import { nextBuild } from '../src/hud/guide-model';
import { maxBuilders, startUpgrade } from '../src/sim/actions';
import { finishBuild } from '../src/sim/systems';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';

const city = () => {
  const c = new City(1234, nullPresenter());
  c.wood = 1e6;
  c.coal = 1e6;
  c.meat = 1e6;
  return c;
};
const kinds = (c: City) => builderSlots(c).map((s) => s.k);

describe('builders', () => {
  it('a new town has one free builder, the Second Builder for sale and the VIP builder ahead', () => {
    const c = city();
    expect(maxBuilders(c)).toBe(1);
    expect(freeBuilders(c)).toBe(1);
    expect(kinds(c)).toEqual(['free', 'buy', 'furn', 'furn', 'furn', 'furn', 'vip']);
    expect(builderSlots(c).map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(canBuyBuilder(c)).toBe(true);
    expect(wantBuilder(c)).toBe(false);
  });

  it('an upgrade takes the builder: its job and time left, and the moment to suggest a second one', () => {
    const c = city();
    const before = builderSig(c);
    expect(startUpgrade(c, c.furnace)).toBe(true);
    const [s] = builderSlots(c);
    expect(s).toMatchObject({ k: 'busy', n: 1, id: c.furnace.id, lvl: 2 });
    expect(s?.k === 'busy' && s.left).toBeGreaterThan(0);
    expect(s?.k === 'busy' && s.pct).toBeGreaterThanOrEqual(0);
    expect(freeBuilders(c)).toBe(0);
    expect(wantBuilder(c)).toBe(true);
    expect(builderSig(c)).not.toBe(before);
    // the NEXT BUILD row leads to the Builders screen while one can be bought
    expect(nextBuild(c)).toMatchObject({ kind: 'busy', act: { k: 'screen', s: 'builders' } });
  });

  it('a new building being put up does not hold a builder', () => {
    const c = city();
    const b = c.B.sawmill!;
    const now = c.now();
    b.build = { toLvl: 1, startAt: now, endAt: now + 60_000, total: 60_000, first: true };
    expect(builderJobs(c)).toEqual([]);
    expect(kinds(c)[0]).toBe('free');
  });

  it('the Second Builder: two builders, one free while the other works, nothing left to buy', () => {
    const c = city();
    c.furnace.lvl = 3; // so the Sawmill may go up too (and still short of the Furnace's first builder)
    expect(startUpgrade(c, c.furnace)).toBe(true);
    c.builder2 = true;
    expect(maxBuilders(c)).toBe(2);
    expect(kinds(c)).toEqual(['busy', 'free', 'furn', 'furn', 'furn', 'furn', 'vip']);
    expect(canBuyBuilder(c)).toBe(false);
    expect(wantBuilder(c)).toBe(false);
    // a builder is free: NEXT BUILD suggests the next job
    expect(nextBuild(c)?.kind).not.toBe('busy');
    // both busy and nothing to buy: the row opens the job that ends first (speed up there)
    const saw = c.B.sawmill!;
    saw.built = true;
    saw.lvl = 1;
    expect(startUpgrade(c, saw)).toBe(true);
    expect(nextBuild(c)).toMatchObject({ kind: 'busy', act: { k: 'building' } });
  });

  it('VIP 3 adds a builder on top; with both, every builder is the player’s', () => {
    const c = city();
    c.vipPts = 1e9;
    expect(c.vipLv()).toBeGreaterThanOrEqual(3);
    expect(kinds(c)).toEqual(['free', 'free', 'buy', 'furn', 'furn', 'furn', 'furn']);
    c.builder2 = true;
    expect(kinds(c)).toEqual(['free', 'free', 'free', 'furn', 'furn', 'furn', 'furn']);
    c.furnace.lvl = 15;
    expect(maxBuilders(c)).toBe(7);
    expect(kinds(c)).toEqual(Array(7).fill('free'));
  });

  it('the Furnace adds a builder at Lv.4, 8, 12 and 15, and says so when one joins', () => {
    const toasts: string[] = [];
    const c = new City(1234, { ...nullPresenter(), toast: (h: string) => void toasts.push(h) });
    c.builder2 = true;
    c.furnace.lvl = 11;
    expect(maxBuilders(c)).toBe(4);
    expect(furnaceBuildersAhead(c)).toEqual([12, 15]);
    const ahead = builderSlots(c).filter((s) => s.k === 'furn');
    expect(ahead).toEqual([
      { k: 'furn', n: 5, lvl: 12 },
      { k: 'furn', n: 6, lvl: 15 },
    ]);
    const before = builderSig(c);
    const now = c.now();
    c.furnace.build = { toLvl: 12, startAt: now - 1000, endAt: now, total: 1000 };
    finishBuild(c, c.furnace);
    expect(maxBuilders(c)).toBe(5);
    expect(builderSig(c)).not.toBe(before);
    expect(toasts.some((h) => h.includes('A new builder joined') && h.includes('5 builders'))).toBe(true);
    // a level that adds none stays quiet about builders
    toasts.length = 0;
    c.furnace.build = { toLvl: 13, startAt: now - 1000, endAt: now, total: 1000 };
    finishBuild(c, c.furnace);
    expect(maxBuilders(c)).toBe(5);
    expect(toasts.some((h) => h.includes('builder'))).toBe(false);
  });
});
