import { describe, expect, it } from 'vitest';
import { C, D2, GH, GW, HX, HY } from '@thawline/shared';
import { CITY } from '@thawline/content';
import { findPylonSpot, placePylon, pylonSpotIssue } from '../src/sim/actions';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';

/** A Furnace Lv.4 town (two pylons allowed) thawed `tiles` round the Furnace. */
function town(tiles: number) {
  const toasts: string[] = [];
  const c = new City(1234, { ...nullPresenter(), toast: (h: string) => void toasts.push(h) });
  c.furnace.lvl = 4;
  c.wood = c.coal = c.meat = 1e6;
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const d = Math.hypot(x * C + C / 2 - HX, y * C + C / 2 - HY) / C;
      c.warm[y * GW + x] = d <= tiles ? 1 : 0;
    }
  return { c, toasts };
}

describe('Heat Pylon spot', () => {
  it('the Chief by the Furnace: the pylon goes to an open spot at the edge of the heat instead', () => {
    const { c, toasts } = town(16);
    c.P.x = HX;
    c.P.y = HY + 60;
    expect(pylonSpotIssue(c, c.P.x, c.P.y)).toMatch(/Too close to the Furnace/);
    const b = placePylon(c);
    expect(b, toasts.join(' | ')).not.toBeNull();
    expect(toasts).toEqual([]);
    expect(D2(b!.x, b!.y, HX, HY)).toBeGreaterThanOrEqual(CITY.pylon.minDistFurnace ** 2);
    expect(c.isWarm(b!.x, b!.y)).toBe(true);
    // out towards the frozen ground, not tucked in by the Furnace
    expect(Math.hypot(b!.x - HX, b!.y - HY) / C).toBeGreaterThan(10);
    // the Chief was not moved
    expect(c.P.y).toBe(HY + 60);
  });

  it('the Chief on a good spot: the pylon goes up right there', () => {
    const { c } = town(16);
    const spot = findPylonSpot(c, HX, HY)!;
    c.P.x = spot.x;
    c.P.y = spot.y;
    const b = placePylon(c)!;
    expect([b.x, b.y]).toEqual([Math.round(spot.x), Math.round(spot.y)]);
  });

  it('every spot it picks keeps the rules, also for a second pylon next to the first', () => {
    const { c } = town(16);
    const a = placePylon(c)!;
    const b = placePylon(c)!;
    expect(b.id).not.toBe(a.id);
    expect(D2(a.x, a.y, b.x, b.y)).toBeGreaterThanOrEqual(CITY.pylon.minDistPylon ** 2);
  });

  it('no thawed room outside the Furnace’s ring: it says so and spends nothing', () => {
    const { c, toasts } = town(6);
    const wood = c.wood;
    expect(findPylonSpot(c, HX, HY)).toBeNull();
    expect(placePylon(c)).toBeNull();
    expect(toasts.at(-1)).toMatch(/No open thawed ground/);
    expect(c.wood).toBe(wood);
  });
});
