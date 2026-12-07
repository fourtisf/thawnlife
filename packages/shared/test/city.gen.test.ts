import { describe, expect, it } from 'vitest';
import { CITY_PLOTS } from '@thawline/content';
import { generateCity, coalCapacity, latePlotZone } from '../src/city/gen';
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
      const city = generateCity(seed, { prototype: true });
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

describe('the later plots (opened by the Furnace level)', () => {
  const late = CITY_PLOTS.filter((p) => p.unlockF !== undefined);
  const inside = (o: { x: number; y: number }, tall: boolean) =>
    late.some((p) => {
      const z = latePlotZone(p, tall);
      return o.x >= z.x0 && o.x <= z.x1 && o.y >= z.y0 && o.y <= z.y1;
    });

  it('are there, and sit apart from every other plot', () => {
    expect(late.length).toBeGreaterThanOrEqual(8);
    for (const p of late)
      for (const q of CITY_PLOTS)
        if (q !== p) expect(Math.hypot(p.dx - q.dx, p.dy - q.dy), `${p.id}/${q.id}`).toBeGreaterThan(100);
  });

  for (const seed of SEEDS)
    it(`clear their ground and keep every saved index (seed ${seed})`, () => {
      const proto = generateCity(seed, { prototype: true });
      const city = generateCity(seed);
      // the lists a save indexes keep their length and order; only what stood on a plot moved
      for (const k of ['trees', 'coals', 'ices', 'chests'] as const) {
        const tall = k === 'trees';
        expect(city[k]).toHaveLength(proto[k].length);
        city[k].forEach((o, i) => {
          const was = proto[k][i]!;
          expect(inside(o, tall), `${k}[${i}]`).toBe(false);
          if (!inside(was, tall)) expect(o).toEqual(was);
        });
      }
      expect(city.rocks).toEqual(proto.rocks.filter((r) => !inside(r, true)));
      // the starting survivors, coal and chest by the Furnace stay where the prototype put them
      expect(city.coals.slice(0, 2)).toEqual(proto.coals.slice(0, 2));
      expect(city.ices.slice(0, 3)).toEqual(proto.ices.slice(0, 3));
      expect(city.chests[0]).toEqual(proto.chests[0]);
      // nothing else changes
      expect(city.dens).toEqual(proto.dens);
      expect(city.deeps).toEqual(proto.deeps);
      expect(Array.from(city.hard)).toEqual(Array.from(proto.hard));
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
