import { describe, expect, it } from 'vitest';
import { CITY_PLOTS } from '@thawline/content';
import { generateCity, coalCapacity } from '../src/city/gen';
import {
  createHeatField,
  heatSources,
  initialWarm,
  recomputeHeat,
  steadyWarm,
  thawStep,
} from '../src/city/heat';
import { HX, HY, N, countWarm, packWarm, unpackWarm } from '../src/city/grid';
import { mulberry32 } from '../src/rng';
import { prototypeWorld } from './support/prototype';

const SEEDS = [1, 42, 1337, 987654321, 2147483646, 20261203];

const freshHeat = (seed: number) => {
  const city = generateCity(seed);
  const L = heatSources({
    furnaceLvl: 1,
    fuel: 24,
    storm: false,
    overdrive: false,
    pylons: [],
    pipesLvl: 0,
    furnaceX: HX,
    furnaceY: HY,
  });
  const field = recomputeHeat(createHeatField(), city.noise, L);
  return { city, L, field };
};

describe('generateCity matches the prototype', () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}`, () => {
      const proto = prototypeWorld(seed);
      const city = generateCity(seed);
      expect(Array.from(city.noise)).toEqual(Array.from(proto.nz));
      expect(Array.from(city.hard)).toEqual(Array.from(proto.hardG));
      expect(city.trees).toEqual(proto.trees.map((t) => ({ x: t.x, y: t.y, s: t.s, v: t.v, seed: t.seed })));
      expect(city.coals.map((c) => ({ ...c, coal: coalCapacity(c) }))).toEqual(
        proto.coals.map((c) => ({ x: c.x, y: c.y, s: c.s, rich: c.rich, coal: c.coal })),
      );
      expect(city.ices).toEqual(proto.ices.map((o) => ({ x: o.x, y: o.y })));
      expect(city.chests).toEqual(proto.chests.map((o) => ({ x: o.x, y: o.y, big: o.big })));
      expect(city.dens).toEqual(proto.dens.map((o) => ({ x: o.x, y: o.y, spawnT: o.spawnT })));
      expect(city.deeps).toEqual(proto.deeps.map((d) => ({ x: d.x, y: d.y, r: d.r, need: d.need })));
      expect(city.rocks).toEqual(proto.rocks.map((r) => ({ x: r.x, y: r.y, s: r.s })));
      expect(city.pod).toEqual({ x: proto.pod.x, y: proto.pod.y });
    });
  }

  it('produces the full object counts the prototype aims for', () => {
    const city = generateCity(42);
    expect(city.dens).toHaveLength(6);
    expect(city.deeps).toHaveLength(4);
    expect(city.coals.length).toBeGreaterThanOrEqual(17);
    expect(city.trees.length).toBe(190);
    expect(city.plots.map((p) => p.id)).toEqual(CITY_PLOTS.map((p) => p.id));
  });
});

describe('heat field', () => {
  for (const seed of SEEDS.slice(0, 3)) {
    it(`initial heat and warm area match the prototype (seed ${seed})`, () => {
      const proto = prototypeWorld(seed);
      const { city, field } = freshHeat(seed);
      expect(Array.from(field.heat)).toEqual(Array.from(proto.heatG));
      expect(Array.from(field.pow)).toEqual(Array.from(proto.powG));
      expect(Array.from(initialWarm(field, city.hard))).toEqual(Array.from(proto.warm));
    });
  }

  it('thawStep converges to steadyWarm after a furnace upgrade', () => {
    const { city, field } = freshHeat(7);
    const warm = initialWarm(field, city.hard);
    const L2 = heatSources({
      furnaceLvl: 3,
      fuel: 10,
      storm: false,
      overdrive: false,
      pylons: [],
      pipesLvl: 0,
      furnaceX: HX,
      furnaceY: HY,
    });
    recomputeHeat(field, city.noise, L2);
    const rng = mulberry32(99);
    for (let i = 0; i < 2000; i++) thawStep(warm, field, city.hard, L2, false, rng);
    const steady = steadyWarm(field, city.hard, L2, initialWarm(createHeatField(), city.hard));
    expect(countWarm(warm)).toBe(countWarm(steady));
    expect(Array.from(warm)).toEqual(Array.from(steady));
  });

  it('cold furnace shrinks the warm area and ice creeps back', () => {
    const { city, field } = freshHeat(7);
    const warm = initialWarm(field, city.hard);
    const before = countWarm(warm);
    const cold = heatSources({
      furnaceLvl: 1,
      fuel: 0,
      storm: true,
      overdrive: false,
      pylons: [],
      pipesLvl: 0,
      furnaceX: HX,
      furnaceY: HY,
    });
    recomputeHeat(field, city.noise, cold);
    const after = countWarm(steadyWarm(field, city.hard, cold, warm));
    expect(after).toBeLessThan(before * 0.5);
  });

  it('warm bitset round-trips', () => {
    const { city, field } = freshHeat(3);
    const warm = initialWarm(field, city.hard);
    const back = unpackWarm(packWarm(warm));
    expect(back.length).toBe(N);
    expect(Array.from(back)).toEqual(Array.from(warm));
  });
});
