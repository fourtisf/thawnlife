import { describe, expect, it } from 'vitest';
import { CITY_PLOTS } from '@thawline/content';
import { HX, HY, wallReach } from '@thawline/shared';
import { TownWall, WALL_STEP, wallLayout } from '../src/render/world/wall';
import { wallGrade } from '../src/render/painters/wall';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';
import { updateCity } from '../src/sim/systems';

const all = () => true;

describe('the town wall', () => {
  const L = wallLayout();

  it('runs its logs round the whole town, evenly spaced, with three side gates', () => {
    expect(L.logs.length).toBeGreaterThan(300);
    for (const l of L.logs) expect(wallReach(l.x - HX, l.y - HY)).toBeCloseTo(1, 2);
    // each side gate is an opening between two gate posts
    expect(L.sideGates).toHaveLength(3);
    expect(L.posts).toHaveLength(6);
    for (const g of L.sideGates) {
      const near = L.logs.filter((l) => Math.hypot(l.x - g.x, l.y - g.y) < 30);
      expect(near).toEqual([]);
    }
    // a rail joins each log to the one before it
    const railed = L.logs.filter((l) => l.prev >= 0);
    expect(railed.length).toBeGreaterThan(L.logs.length - 8);
    for (const l of railed) {
      const p = L.logs[l.prev]!;
      expect(Math.hypot(l.x - p.x, l.y - p.y)).toBeLessThan(WALL_STEP * 1.5);
    }
  });

  it('keeps its watchtowers clear of the gates and the buildings', () => {
    expect(L.towers.length).toBeGreaterThanOrEqual(5);
    const gate = CITY_PLOTS.find((p) => p.kind === 'palisade')!;
    for (const t of L.towers) {
      expect(Math.hypot(t.x - HX - gate.dx, t.y - HY - gate.dy)).toBeGreaterThan(250);
      for (const g of L.sideGates) expect(Math.hypot(t.x - g.x, t.y - g.y)).toBeGreaterThan(200);
      for (const q of CITY_PLOTS)
        if (q.kind !== 'palisade')
          expect(Math.hypot(t.x - HX - q.dx, t.y - HY - q.dy), q.id).toBeGreaterThan(q.fw / 2 + 40);
    }
  });

  it('stands only once the Palisade is built, and grows with its level', () => {
    const w = new TownWall();
    const gate = CITY_PLOTS.find((p) => p.kind === 'palisade')!;
    const b = { built: false, lvl: 0, x: HX + gate.dx, y: HY + gate.dy };
    w.update(b, HX, HY);
    expect(w.visible(all)).toEqual([]);
    Object.assign(b, { built: true, lvl: 1 });
    w.update(b, HX, HY);
    const lv1 = w.visible(all).slice();
    expect(lv1.some((p) => p.k === 2)).toBe(false);
    expect(lv1.filter((p) => p.k === 1)).toHaveLength(6);
    // the gate sprite stands where the logs would: none drawn under it
    expect(lv1.filter((p) => p.k === 0 && Math.abs(p.x - b.x) < 100 && Math.abs(p.y - b.y) < 40)).toEqual([]);
    // Lv.5: watchtowers go up, the logs where they stand make way
    Object.assign(b, { lvl: 5 });
    w.update(b, HX, HY);
    const lv5 = w.visible(all).slice();
    expect(lv5.filter((p) => p.k === 2)).toHaveLength(L.towers.length);
    expect(lv5.filter((p) => p.k === 0).length).toBeLessThan(lv1.filter((p) => p.k === 0).length);
    // only what is in view goes to the display list
    const some = w.visible((x) => x < HX);
    expect(some.length).toBeGreaterThan(0);
    expect(some.every((p) => p.x < HX)).toBe(true);
    expect([1, 3, 5, 9, 15].map(wallGrade)).toEqual([0, 1, 2, 3, 3]);
  });

  it("is raised on cold ground: the gate's plot needs no warmth and the wall never freezes", () => {
    const c = new City(424242, nullPresenter(), 'production');
    const b = c.B.palisade!;
    expect(c.isWarm(b.x, b.y - 6)).toBe(false);
    expect(c.plotLand(b)).toBe(true);
    // the other plots out in the cold still wait for warm ground
    expect(c.plotLand(c.B.outpost!)).toBe(c.isWarm(c.B.outpost!.x, c.B.outpost!.y - 6));
    Object.assign(b, { built: true, lvl: 2 });
    c.B.medtent!.built = true;
    c.B.medtent!.lvl = 1;
    updateCity(c, 1 / 30);
    expect(b.frozen).toBeFalsy();
    expect(c.kindLvl('palisade')).toBe(2);
  });
});
