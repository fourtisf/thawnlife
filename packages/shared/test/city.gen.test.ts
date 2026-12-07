import { describe, expect, it } from 'vitest';
import { CITY_PLOTS, TOWN_SPOTS } from '@thawline/content';
import {
  DRILL_COAL_INDEX,
  GATE_CLEAR,
  WALL_ROOM,
  generateCity,
  coalCapacity,
  onWallLine,
  plotZone,
  pylonClearOfPlots,
} from '../src/city/gen';
import {
  createHeatField,
  heatSources,
  initialWarm,
  recomputeHeat,
  steadyWarm,
  thawStep,
} from '../src/city/heat';
import { H, HX, HY, N, W, cellAt, countWarm, packWarm, unpackWarm } from '../src/city/grid';
import { mulberry32 } from '../src/rng';
import { needsWarmLand } from '../src/city/economy';
import { wallFrontDy, wallPath, wallReach } from '../src/city/wall';
import { prototypeWorld } from './support/prototype';

const SEEDS = [1, 42, 1337, 987654321, 2147483646, 20261203];

/** The prototype's Furnace Lv.1 heat (radius 9 tiles; the game's table is wider since the town is). */
const PROTO_LV1 = [{ x: HX, y: HY - 10, r: 9, power: 1 }];
const freshHeat = (seed: number) => {
  const city = generateCity(seed);
  const field = recomputeHeat(createHeatField(), city.noise, PROTO_LV1);
  return { city, L: PROTO_LV1, field };
};

/** The warm ground the Furnace alone settles to at a level (fuelled, no storm, no pylons). */
const warmAtLevel = (city: ReturnType<typeof generateCity>, furnaceLvl: number): Uint8Array => {
  const L = heatSources({
    furnaceLvl,
    fuel: 10,
    storm: false,
    overdrive: false,
    pylons: [],
    pipesLvl: 0,
    furnaceX: HX,
    furnaceY: HY,
  });
  const field = recomputeHeat(createHeatField(), city.noise, L);
  return steadyWarm(field, city.hard, L, initialWarm(createHeatField(), city.hard));
};

describe('generateCity matches the prototype', () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}`, () => {
      const proto = prototypeWorld(seed);
      const city = generateCity(seed, { prototype: true });
      expect(Array.from(city.noise)).toEqual(Array.from(proto.nz));
      expect(Array.from(city.hard)).toEqual(Array.from(proto.hardG));
      expect(city.trees).toEqual(proto.trees.map((t) => ({ x: t.x, y: t.y, s: t.s, v: t.v, seed: t.seed })));
      // the same rocks; they hold twice the prototype's coal (8 / 16), a balance change
      expect(city.coals.map((c) => ({ ...c, coal: coalCapacity(c) }))).toEqual(
        proto.coals.map((c) => ({ x: c.x, y: c.y, s: c.s, rich: c.rich, coal: c.coal * 2 })),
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

describe('the town', () => {
  const inside = (o: { x: number; y: number }, tall: boolean) =>
    CITY_PLOTS.some((p) => {
      const z = plotZone(p, tall);
      return o.x >= z.x0 && o.x <= z.x1 && o.y >= z.y0 && o.y <= z.y1;
    });
  const at = ([dx, dy]: readonly [number, number]) => ({ x: HX + dx, y: HY + dy });
  // room kept around the starting survivors, coal, chest, pod and tents
  const starters = [
    TOWN_SPOTS.coal,
    ...TOWN_SPOTS.ices,
    TOWN_SPOTS.chest,
    TOWN_SPOTS.pod,
    ...TOWN_SPOTS.tents,
  ].map(at);
  const nearStarter = (o: { x: number; y: number }) =>
    starters.some((s) => Math.hypot(o.x - s.x, o.y - s.y) < 64);

  it('rings every plot with the town wall, the Palisade on it as the gate', () => {
    for (const p of CITY_PLOTS) {
      if (p.kind === 'palisade') {
        // on the front side, where the gate faces the camera
        expect(Math.abs(p.dy - wallFrontDy(p.dx))).toBeLessThan(2);
        expect(wallReach(p.dx, p.dy)).toBeCloseTo(1, 2);
        continue;
      }
      // the building, its roof and the room in front of its door stay inside
      for (const [x, y] of [
        [p.dx - p.fw / 2 - 40, p.dy + 90],
        [p.dx + p.fw / 2 + 40, p.dy + 90],
        [p.dx - p.fw / 2 - 40, p.dy - 40],
        [p.dx + p.fw / 2 + 40, p.dy - 40],
      ] as const)
        expect(wallReach(x, y), p.id).toBeLessThan(1);
    }
    // the wall stays on the map
    const path = wallPath(13.5);
    expect(path.length).toBeGreaterThan(300);
    for (const q of path) {
      expect(q.x).toBeGreaterThan(100);
      expect(q.x).toBeLessThan(W - 100);
      expect(q.y).toBeGreaterThan(100);
      expect(q.y).toBeLessThan(H - 100);
    }
    // evenly spaced, and it closes on itself
    for (let i = 1; i < path.length; i++)
      expect(Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y)).toBeCloseTo(13.5, 0);
    const a = path[0]!;
    const z = path[path.length - 1]!;
    expect(Math.hypot(a.x - z.x, a.y - z.y)).toBeLessThan(13.5 * 1.6);
  });

  it('has room between its buildings', () => {
    expect(CITY_PLOTS.filter((p) => p.unlockF !== undefined).length).toBeGreaterThanOrEqual(8);
    for (const p of CITY_PLOTS)
      for (const q of CITY_PLOTS)
        if (q !== p) expect(Math.hypot(p.dx - q.dx, p.dy - q.dy), `${p.id}/${q.id}`).toBeGreaterThan(160);
  });

  it("keeps every plot's ground clear of the map's edge", () => {
    // a tree slid away from the Furnace stops at the edge; it must be out of every plot by then
    for (const p of CITY_PLOTS) {
      const z = plotZone(p, true);
      expect(z.x0, p.id).toBeGreaterThan(40 + 24);
      expect(z.x1, p.id).toBeLessThan(W - 40 - 24);
      expect(z.y0, p.id).toBeGreaterThan(60 + 24);
      expect(z.y1, p.id).toBeLessThan(H - 30 - 24);
    }
  });

  for (const seed of SEEDS)
    it(`clears the ground under its plots and keeps every saved index (seed ${seed})`, () => {
      const proto = generateCity(seed, { prototype: true });
      const city = generateCity(seed);
      // the starting objects stand where the wide town puts them; the drill's coal under the drill
      const drill = CITY_PLOTS.find((p) => p.id === 'drill')!;
      expect(city.trees.slice(0, 4).map((t) => ({ x: t.x, y: t.y }))).toEqual(TOWN_SPOTS.trees.map(at));
      expect(city.coals[0]).toMatchObject(at(TOWN_SPOTS.coal));
      expect(city.coals[DRILL_COAL_INDEX]).toMatchObject(at([drill.dx, drill.dy]));
      expect(city.ices.slice(0, 3)).toEqual(TOWN_SPOTS.ices.map(at));
      expect(city.chests[0]).toMatchObject(at(TOWN_SPOTS.chest));
      expect(city.pod).toEqual(at(TOWN_SPOTS.pod));
      expect(city.tents).toEqual(TOWN_SPOTS.tents.map(at));
      // the lists a save indexes keep their length, order and what each spot is; only what stood
      // on a plot moved, and nothing else stands on one
      const first = { trees: 4, coals: 2, ices: 3, chests: 1 };
      for (const k of ['trees', 'coals', 'ices', 'chests'] as const) {
        const tall = k === 'trees';
        expect(city[k]).toHaveLength(proto[k].length);
        city[k].forEach((o, i) => {
          const was = proto[k][i]!;
          expect({ ...o, x: 0, y: 0 }).toEqual({ ...was, x: 0, y: 0 });
          if (i < first[k]) return;
          // coal, ice and chests keep off the town wall's line too
          const wall = (p: { x: number; y: number }) => !tall && onWallLine(p.x, p.y, WALL_ROOM.small);
          expect(inside(o, tall) || nearStarter(o) || wall(o), `${k}[${i}]`).toBe(false);
          if (!inside(was, tall) && !nearStarter(was) && !wall(was)) expect(o).toEqual(was);
        });
      }
      expect(city.rocks.every((r) => !inside(r, true) && !onWallLine(r.x, r.y, WALL_ROOM.rock))).toBe(true);
      expect(city.dens.every((d) => !inside(d, true) && !onWallLine(d.x, d.y, WALL_ROOM.den))).toBe(true);
      const gate = CITY_PLOTS.find((p) => p.kind === 'palisade')!;
      for (const d of city.dens)
        expect(Math.hypot(d.x - HX - gate.dx, d.y - HY - gate.dy)).toBeGreaterThanOrEqual(GATE_CLEAR);
      // the ground itself is the prototype's
      expect(city.deeps).toEqual(proto.deeps);
      expect(Array.from(city.hard)).toEqual(Array.from(proto.hard));
      expect(Array.from(city.noise)).toEqual(Array.from(proto.noise));
    });

  // The plots of quests 4-11 open with Furnace Lv.2 (quest 2), the Lab with Lv.3 (quest 12); the
  // Infirmary, Coal Drill and Watchtower II wait for Lv.4, as they did in the prototype.
  const opensAt = (p: (typeof CITY_PLOTS)[number]): number =>
    p.unlockF ?? (p.unlockQ === null || p.unlockQ < 12 ? 2 : p.unlockQ < 16 ? 3 : 4);
  for (const seed of SEEDS)
    it(`opens each plot on warm ground at its Furnace level (seed ${seed})`, () => {
      const city = generateCity(seed);
      const warm = new Map<number, Uint8Array>();
      const W = (lvl: number) => warm.get(lvl) ?? warm.set(lvl, warmAtLevel(city, lvl)).get(lvl)!;
      const isWarm = (lvl: number, o: { x: number; y: number }) => W(lvl)[cellAt(o.x, o.y)] === 1;
      for (const p of CITY_PLOTS) {
        // the wall's gate stands in the snow
        if (!needsWarmLand(p.kind)) continue;
        const x = HX + p.dx;
        const y = HY + p.dy - 6;
        for (const px of [x - p.fw / 2, x, x + p.fw / 2])
          expect(isWarm(opensAt(p), { x: px, y }), `${p.id} at Lv.${opensAt(p)}`).toBe(true);
      }
      // the first wood is warm from the start; the frozen survivors, chest and pod thaw in turn
      for (const t of city.trees.slice(0, 4)) expect(isWarm(1, t)).toBe(true);
      expect(isWarm(2, city.ices[0]!) && isWarm(2, city.ices[1]!)).toBe(true);
      expect([isWarm(2, city.chests[0]!), isWarm(3, city.chests[0]!)]).toEqual([false, true]);
      for (const o of [city.ices[2]!, city.pod]) expect([isWarm(3, o), isWarm(4, o)]).toEqual([false, true]);
    });

  it('slides a free pylon off a plot and leaves others where they are', () => {
    const shelter = CITY_PLOTS.find((p) => p.id === 'shelter')!;
    const on = { x: HX + shelter.dx + 10, y: HY + shelter.dy };
    const off = pylonClearOfPlots(on.x, on.y);
    expect(off).not.toEqual(on);
    for (const p of CITY_PLOTS)
      expect(Math.hypot(off.x - HX - p.dx, off.y - HY - p.dy)).toBeGreaterThanOrEqual(110);
    const clear = { x: HX + 700, y: HY + 600 };
    expect(pylonClearOfPlots(clear.x, clear.y)).toEqual(clear);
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
