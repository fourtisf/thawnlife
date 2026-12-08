import { describe, expect, it } from 'vitest';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';
import { finishBuild } from '../src/sim/systems';
import {
  LEVEL_PAINT,
  MAX_LOOK_LV,
  TIER_LV,
  buildingScale,
  buildingTier,
  hueGap,
  hueOf,
  levelPaints,
  lookLv,
  lookStep,
  nextTierLv,
} from '../src/sim/tier';

describe('building looks by level', () => {
  it('a new material every two levels: Timber, Stone, Iron, Bronze, Silver, Gold, Crystal, Legendary', () => {
    expect(TIER_LV).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(buildingTier)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7,
    ]);
    expect([1, 2, 3, 12, 13, 14, 15].map(nextTierLv)).toEqual([3, 3, 5, 13, 15, 15, null]);
  });

  it('every level up to the last adds something: a material on odd levels, a decoration on even ones', () => {
    expect(lookStep(1)).toBeNull();
    for (let lvl = 2; lvl <= MAX_LOOK_LV; lvl++) {
      const s = lookStep(lvl);
      expect(s, `Lv.${lvl}`).not.toBeNull();
      if (lvl % 2) expect(s!.tier).toBe(buildingTier(lvl));
      else expect(s!.deco).toBeTruthy();
    }
    expect(lookStep(MAX_LOOK_LV + 1)).toBeNull();
    expect([2, 4, 6, 8, 10, 12, 14].map((l) => lookStep(l)!.deco)).toEqual([
      'flag',
      'lantern',
      'brazier',
      'banner2',
      'sparkle',
      'brazier2',
      'orbit',
    ]);
  });

  it('every level draws the building bigger, the furnace most', () => {
    expect(buildingScale('sawmill', 1)).toBe(1.25);
    expect(buildingScale('sawmill', 2)).toBeGreaterThan(buildingScale('sawmill', 1));
    expect(buildingScale('sawmill', 15)).toBeCloseTo(1.6875, 5);
    expect(buildingScale('furnace', 15)).toBeCloseTo(1.56, 5);
  });

  it('every level from 2 paints the building its own colour, never like the one before', () => {
    expect(LEVEL_PAINT).toHaveLength(MAX_LOOK_LV + 1);
    expect(hueOf('#ff0000')).toBe(0);
    expect(hueOf('#0000ff')).toBe(240);
    expect(hueGap(350, 10)).toBe(20);
    expect([0, 1, 7, 15, 40].map(lookLv)).toEqual([1, 1, 7, 15, 15]);
    // a red building, a blue one, a building with no colour of its own
    for (const own of [3, 212, 186, 40, null]) {
      const p = levelPaints(own);
      expect(p).toHaveLength(MAX_LOOK_LV + 1);
      expect(p[0]).toBe('');
      expect(p[1]).toBe('');
      let prev = own;
      for (let lv = 2; lv <= MAX_LOOK_LV; lv++) {
        const h = hueOf(p[lv]!);
        if (own !== null) expect(hueGap(h, own), `own ${own} Lv.${lv}`).toBeGreaterThanOrEqual(45);
        if (prev !== null) expect(hueGap(h, prev), `own ${own} Lv.${lv}`).toBeGreaterThanOrEqual(45);
        prev = h;
      }
    }
    // a red building still gets many different colours, none used more than three times
    const red = levelPaints(6).slice(2);
    expect(new Set(red).size).toBeGreaterThanOrEqual(8);
    for (const c of red) expect(red.filter((x) => x === c).length).toBeLessThanOrEqual(3);
    // with nothing to avoid, each level takes its own palette colour
    expect(levelPaints(null).slice(2)).toEqual(LEVEL_PAINT.slice(2));
  });

  it('every upgrade is celebrated with what it added: a decoration or a new look', () => {
    const floats: string[] = [];
    const c = new City(
      4242,
      { ...nullPresenter(), float: (_x, _y, txt) => void floats.push(txt) },
      'production',
    );
    const b = Object.values(c.B).find((x) => x.kind !== 'furnace')!;
    b.built = true;
    b.lvl = 3;
    b.build = { toLvl: 4, startAt: 0, endAt: 0, total: 1 };
    finishBuild(c, b);
    expect(b.lvl).toBe(4);
    expect(floats).toEqual(['New decoration: Lantern!']);
    b.build = { toLvl: 7, startAt: 0, endAt: 0, total: 1 };
    b.lvl = 6;
    finishBuild(c, b);
    expect(floats).toEqual(['New decoration: Lantern!', 'New look: Bronze!']);
  });
});
