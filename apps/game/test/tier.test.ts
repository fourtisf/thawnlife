import { describe, expect, it } from 'vitest';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';
import { finishBuild } from '../src/sim/systems';
import { TIER_LV, buildingScale, buildingTier, nextTierLv } from '../src/sim/tier';

describe('building looks by level', () => {
  it('five looks: Timber 1–2, Reinforced 3–5, Bronze 6–9, Gold 10–13, Legendary 14–15', () => {
    expect([1, 2, 3, 5, 6, 9, 10, 13, 14, 15].map(buildingTier)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect(TIER_LV).toEqual([1, 3, 6, 10, 14]);
    expect([1, 3, 5, 9, 13, 14].map(nextTierLv)).toEqual([3, 6, 6, 10, 14, null]);
  });

  it('every level draws the building bigger, the furnace most', () => {
    expect(buildingScale('sawmill', 1)).toBe(1);
    expect(buildingScale('sawmill', 2)).toBeGreaterThan(buildingScale('sawmill', 1));
    expect(buildingScale('sawmill', 15)).toBeCloseTo(1.42, 5);
    expect(buildingScale('furnace', 15)).toBeCloseTo(1.56, 5);
  });

  it('an upgrade into a new look is celebrated; one inside the same look only gets the usual toast', () => {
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
    expect(floats).toEqual([]);
    b.build = { toLvl: 6, startAt: 0, endAt: 0, total: 1 };
    b.lvl = 5;
    finishBuild(c, b);
    expect(floats).toEqual(['New look: Bronze!']);
  });
});
