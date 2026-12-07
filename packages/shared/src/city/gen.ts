/**
 * Deterministic city-map generation. A faithful port of the prototype's `genNoise()` +
 * `initWorld()`: the same seed produces the same trees, coal, frozen survivors, chests, dens,
 * deep-ice zones and rocks, consuming the seeded RNG in exactly the same order. The client
 * renders this layout; the server uses it to validate harvest reports.
 */
import { CITY, CITY_PLOTS, TOWN_SPOTS } from '@thawline/content';
import { mulberry32, type Rng } from '../rng';
import { D2, TAU, lerp } from '../math';
import { C, GH, GW, H, HX, HY, N, W, idx } from './grid';
import { wallReach } from './wall';

export interface TreeSpot {
  x: number;
  y: number;
  /** Scale. */
  s: number;
  /** Sprite variant 0/1. */
  v: number;
  /** Per-tree phase seed (also decides horizontal flip: seed > 4.5). */
  seed: number;
}
export interface CoalSpot {
  x: number;
  y: number;
  s: number;
  rich: boolean;
}
export interface Spot {
  x: number;
  y: number;
}
export interface ChestSpot extends Spot {
  big: boolean;
}
export interface DenSpot extends Spot {
  /** Seconds until the den first spawns a wolf. */
  spawnT: number;
}
export interface RockSpot extends Spot {
  s: number;
}
export interface DeepZone extends Spot {
  r: number;
  /** Heat power needed to melt. */
  need: number;
}
export interface PlotSpot {
  id: string;
  x: number;
  y: number;
}

export interface CityLayout {
  seed: number;
  /** Per-cell noise in [-~0.75, ~0.75] used to roughen heat edges. */
  noise: Float32Array;
  /** Per-cell heat power required to thaw (0 = normal ground). */
  hard: Uint8Array;
  trees: TreeSpot[];
  coals: CoalSpot[];
  ices: Spot[];
  chests: ChestSpot[];
  pod: Spot;
  dens: DenSpot[];
  deeps: DeepZone[];
  rocks: RockSpot[];
  tents: Spot[];
  plots: PlotSpot[];
  /**
   * The seeded RNG after generation. The prototype keeps drawing from it to paint the deep-ice
   * decals (cosmetic only), so renderers continue from here to match the look.
   */
  rng: Rng;
}

/** Index of the coal rock under the Coal Drill (hidden once the drill is built). */
export const DRILL_COAL_INDEX = 1;

/**
 * Where the prototype's purchasable plots stood (offsets from the Furnace). World generation keeps
 * the ground around them clear exactly as the prototype did, so every seed still makes the same
 * trees, coal, survivors and chests in the same order (saves index them by position in the list).
 * The town is then laid out wider (`layOutTown`).
 */
const PROTOTYPE_PLOTS: readonly (readonly [number, number])[] = [
  [-205, -40],
  [0, -250],
  [232, 58],
  [-150, 200],
  [178, -84],
  [140, 192],
  [20, 300],
  [-290, 110],
  [82, -360],
  [250, 262],
];

export function generateNoise(rng: Rng): Float32Array {
  const srand = (a: number, b: number) => a + rng() * (b - a);
  const gw = 14;
  const gh = 11;
  const g: number[] = [];
  for (let i = 0; i < (gw + 1) * (gh + 1); i++) g.push(srand(-1, 1));
  const sm = (t: number) => t * t * (3 - 2 * t);
  const nz = new Float32Array(N);
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const fx = (x / GW) * gw;
      const fy = (y / GH) * gh;
      const ix = fx | 0;
      const iy = fy | 0;
      const tx = sm(fx - ix);
      const ty = sm(fy - iy);
      const a = g[iy * (gw + 1) + ix]!;
      const b = g[iy * (gw + 1) + ix + 1]!;
      const c = g[(iy + 1) * (gw + 1) + ix]!;
      const d = g[(iy + 1) * (gw + 1) + ix + 1]!;
      nz[idx(x, y)] = (lerp(lerp(a, b, tx), lerp(c, d, tx), ty) * 1.2 + srand(-0.25, 0.25)) * 0.5;
    }
  return nz;
}

/**
 * The city map for a seed. `prototype: true` stops before the town is laid out wide: that is
 * exactly the prototype's map (the parity tests use it).
 */
export function generateCity(seed: number, opts: { prototype?: boolean } = {}): CityLayout {
  const rng = mulberry32(seed);
  const srand = (a: number, b: number) => a + rng() * (b - a);
  const sirand = (a: number, b: number) => Math.floor(a + rng() * (b - a + 1));

  const noise = generateNoise(rng);
  const hard = new Uint8Array(N);

  const plots: PlotSpot[] = CITY_PLOTS.map((p) => ({ id: p.id, x: HX + p.dx, y: HY + p.dy }));
  // The prototype's purchasable plots (not the pre-built fishing hut) block world generation.
  const costPlots = PROTOTYPE_PLOTS.map(([dx, dy]) => ({ x: HX + dx, y: HY + dy }));

  const tents: Spot[] = [
    { x: HX - 96, y: HY - 104 },
    { x: HX + 88, y: HY - 118 },
  ];
  const trees: TreeSpot[] = [];
  const coals: CoalSpot[] = [];
  const ices: Spot[] = [];
  const chests: ChestSpot[] = [];
  const dens: DenSpot[] = [];
  const deeps: DeepZone[] = [];
  const rocks: RockSpot[] = [];

  const mkTree = (x: number, y: number) => {
    const s = srand(0.9, 1.1);
    const v = sirand(0, 1);
    const tseed = srand(0, 9);
    trees.push({ x, y, s, v, seed: tseed });
  };
  const mkCoal = (x: number, y: number, rich = false) => coals.push({ x, y, s: rich ? 1.3 : 1, rich });
  const mkIce = (x: number, y: number) => ices.push({ x, y });
  const mkChest = (x: number, y: number, big = false) => chests.push({ x, y, big });

  for (const o of [
    [150, -12],
    [-110, 122],
    [-152, 44],
    [52, 152],
  ] as const)
    mkTree(HX + o[0], HY + o[1]);
  mkCoal(HX - 95, HY - 55);
  mkCoal(HX + 82, HY - 360);
  mkIce(HX - 200, HY - 163);
  mkIce(HX + 215, HY + 140);
  mkIce(HX + 22, HY - 385);
  mkChest(HX - 110, HY - 325);
  const pod: Spot = { x: HX - 62, y: HY - 365 };

  let tries = 0;
  while (dens.length < 6 && tries < 3000) {
    tries++;
    const x = srand(160, W - 160);
    const y = srand(140, H - 140);
    if (D2(x, y, HX, HY) < 720 * 720) continue;
    if (dens.some((d) => D2(x, y, d.x, d.y) < 520 * 520)) continue;
    dens.push({ x, y, spawnT: srand(2, 8) });
  }

  tries = 0;
  while (deeps.length < 4 && tries < 4000) {
    tries++;
    const tier = deeps.length < 2 ? 4 : 7;
    const dist = tier === 4 ? srand(620, 720) : srand(860, 1040);
    const a = srand(0, TAU);
    const x = HX + Math.cos(a) * dist * 1.25;
    const y = HY + Math.sin(a) * dist * 0.85;
    const r = srand(130, 170);
    if (x < r + 60 || y < r + 60 || x > W - r - 60 || y > H - r - 60) continue;
    if (deeps.some((d) => D2(x, y, d.x, d.y) < (r + d.r + 120) ** 2)) continue;
    if (dens.some((d) => D2(x, y, d.x, d.y) < (r + 150) ** 2)) continue;
    if (D2(x, y, HX, HY - 300) < (r + 260) ** 2) continue;
    deeps.push({ x, y, r, need: tier });
  }

  for (const d of deeps) {
    const R = d.r / C;
    for (let yy = Math.floor(d.y / C - R - 1); yy <= Math.ceil(d.y / C + R + 1); yy++)
      for (let xx = Math.floor(d.x / C - R - 1); xx <= Math.ceil(d.x / C + R + 1); xx++) {
        if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue;
        if (Math.hypot(xx + 0.5 - d.x / C, yy + 0.5 - d.y / C) + noise[idx(xx, yy)]! * 1.2 < R)
          hard[idx(xx, yy)] = d.need;
      }
    mkCoal(d.x - 40, d.y + 20, true);
    mkChest(d.x + 50, d.y - 20, true);
    mkIce(d.x + 10, d.y - 70);
    if (d.need >= 7) mkIce(d.x - 70, d.y - 40);
  }

  // Clear of plots, the furnace, ice, coal, chests and the pod. Reads the lists as they grow; no
  // array is built per call (this runs tens of thousands of times per layout) and no RNG is drawn.
  const near = (x: number, y: number, bx: number, by: number, r: number) => D2(x, y, bx, by) < r * r;
  const free = (x: number, y: number, extra = 0) => {
    for (const b of costPlots) if (near(x, y, b.x, b.y - 10, 120 + extra)) return false;
    if (near(x, y, HX, HY, 310 + extra)) return false;
    for (const o of ices) if (near(x, y, o.x, o.y, 80 + extra)) return false;
    for (const o of coals) if (near(x, y, o.x, o.y, 80 + extra)) return false;
    for (const o of chests) if (near(x, y, o.x, o.y, 70 + extra)) return false;
    return !near(x, y, pod.x, pod.y, 90 + extra);
  };
  const farFromDens = (x: number, y: number, r: number) => !dens.some((d) => D2(x, y, d.x, d.y) < r * r);
  const inDeep = (x: number, y: number, m = 0) => deeps.some((d) => D2(x, y, d.x, d.y) < (d.r + m) ** 2);

  tries = 0;
  while (coals.length < 17 && tries < 4000) {
    tries++;
    const x = srand(120, W - 120);
    const y = srand(120, H - 100);
    if (D2(x, y, HX, HY) < 440 * 440 || !free(x, y) || !farFromDens(x, y, 150) || inDeep(x, y, 40)) continue;
    if (coals.some((c) => D2(x, y, c.x, c.y) < 260 * 260)) continue;
    mkCoal(x, y);
  }
  tries = 0;
  while (ices.length < 24 && tries < 4000) {
    tries++;
    const x = srand(100, W - 100);
    const y = srand(120, H - 80);
    if (D2(x, y, HX, HY) < 440 * 440 || !free(x, y) || !farFromDens(x, y, 140) || inDeep(x, y, 40)) continue;
    if (ices.some((c) => D2(x, y, c.x, c.y) < 200 * 200)) continue;
    mkIce(x, y);
  }
  tries = 0;
  while (chests.length < 14 && tries < 4000) {
    tries++;
    const x = srand(100, W - 100);
    const y = srand(120, H - 80);
    if (D2(x, y, HX, HY) < 440 * 440 || !free(x, y) || inDeep(x, y, 40)) continue;
    if (chests.some((c) => D2(x, y, c.x, c.y) < 300 * 300)) continue;
    mkChest(x, y);
  }
  tries = 0;
  while (trees.length < 190 && tries < 14000) {
    tries++;
    const x = srand(50, W - 50);
    const y = srand(80, H - 40);
    if (D2(x, y, HX, HY) < 300 * 300 || !free(x, y, -40) || !farFromDens(x, y, 110) || inDeep(x, y, 10))
      continue;
    if (trees.some((t) => D2(x, y, t.x, t.y) < 52 * 52)) continue;
    mkTree(x, y);
  }
  for (let i = 0; i < 46; i++) {
    const x = srand(60, W - 60);
    const y = srand(60, H - 40);
    if (D2(x, y, HX, HY) < 300 * 300 || !free(x, y, -30) || inDeep(x, y, 0)) continue;
    rocks.push({ x, y, s: srand(0.6, 1.1) });
  }

  const layout = {
    seed,
    noise,
    hard,
    trees,
    coals,
    ices,
    chests,
    pod,
    dens,
    deeps,
    rocks,
    tents,
    plots,
    rng,
  };
  return opts.prototype ? layout : layOutTown(layout);
}

/**
 * Ground a plot keeps clear: its footprint and room for the building drawn above it, plus room in
 * front. `tall` things (trees and rocks; a pine stands ~148 px) need more of it than the short ones
 * (coal, ice, chests), so nothing stands over the door.
 */
export function plotZone(
  p: { dx: number; dy: number; fw: number },
  tall: boolean,
): { x0: number; x1: number; y0: number; y1: number } {
  const x = HX + p.dx;
  const y = HY + p.dy;
  const side = tall ? 64 : 36;
  // the Palisade's gate stands out on the town wall: its front room ends where things can slide to
  const y1 = Math.min(y + (tall ? 160 : 40), SLIDE.y1 - 25);
  return { x0: x - p.fw / 2 - side, x1: x + p.fw / 2 + side, y0: y - 124, y1 };
}
/** How far `layOutTown` slides things: never past these. */
const SLIDE = { x0: 40, x1: W - 40, y0: 60, y1: H - 30 } as const;

/** Room kept in front of the wall's gate (the Palisade) free of wolf dens, world px. */
export const GATE_CLEAR = 220;
/** Room kept clear either side of the town wall's line (`TOWN_WALL`), world px. */
export const WALL_ROOM = { small: 36, den: 56, rock: 24 } as const;
/** Whether a point is within `room` px of the town wall's line (roughly: the wall is ~800 px out). */
export const onWallLine = (x: number, y: number, room: number): boolean =>
  Math.abs(wallReach(x - HX, y - HY) - 1) * 800 < room;
const ZONES = {
  tall: CITY_PLOTS.map((p) => plotZone(p, true)),
  short: CITY_PLOTS.map((p) => plotZone(p, false)),
};
const inZone = (x: number, y: number, tall: boolean, pad = 0): boolean =>
  (tall ? ZONES.tall : ZONES.short).some(
    (z) => x >= z.x0 - pad && x <= z.x1 + pad && y >= z.y0 - pad && y <= z.y1 + pad,
  );
/** Room kept around each starting object (a tree in front of a survivor would hide it). */
const STARTER_CLEAR = 64;

/**
 * Lay the town out wide. The starting objects move to `TOWN_SPOTS` (the drill's coal to the drill),
 * then the ground under every plot and around the starting objects is cleared: rocks there are
 * dropped (they hold no state), and trees, coal, ice, chests and wolf dens slide straight away
 * from the Furnace until clear. Nothing is added to or removed from the lists a save indexes, so
 * saved spot state stays with its tree or rock. Draws no RNG.
 */
function layOutTown(L: CityLayout): CityLayout {
  const T = TOWN_SPOTS;
  const at = (o: Spot, [dx, dy]: readonly [number, number]): void => {
    o.x = HX + dx;
    o.y = HY + dy;
  };
  T.trees.forEach((p, i) => at(L.trees[i]!, p));
  at(L.coals[0]!, T.coal);
  const drill = CITY_PLOTS.find((p) => p.id === 'drill')!;
  at(L.coals[DRILL_COAL_INDEX]!, [drill.dx, drill.dy]);
  T.ices.forEach((p, i) => at(L.ices[i]!, p));
  at(L.chests[0]!, T.chest);
  at(L.pod, T.pod);
  L.tents = T.tents.map(([dx, dy]) => ({ x: HX + dx, y: HY + dy }));

  const starters: Spot[] = [L.coals[0]!, L.ices[0]!, L.ices[1]!, L.ices[2]!, L.chests[0]!, L.pod, ...L.tents];
  // coal, ice, chests and dens also keep off the town wall's line (trees may stand by it)
  const blocked = (x: number, y: number, tall: boolean, pad: number, wall = 0): boolean =>
    inZone(x, y, tall, pad) ||
    starters.some((s) => D2(x, y, s.x, s.y) < (STARTER_CLEAR + pad) ** 2) ||
    (wall > 0 && onWallLine(x, y, wall));
  const slide = (o: Spot, tall: boolean, pad = 0, wall = 0): void => {
    if (!blocked(o.x, o.y, tall, pad, wall)) return;
    const d = Math.hypot(o.x - HX, o.y - HY) || 1;
    const ux = (o.x - HX) / d;
    const uy = (o.y - HY) / d;
    for (let k = 1; k <= 120 && blocked(o.x, o.y, tall, pad, wall); k++) {
      o.x = Math.round(Math.min(SLIDE.x1, Math.max(SLIDE.x0, o.x + ux * 8)));
      o.y = Math.round(Math.min(SLIDE.y1, Math.max(SLIDE.y0, o.y + uy * 8)));
    }
  };
  const R = WALL_ROOM;
  // and no wolf den right outside the wall's gate
  const gate = CITY_PLOTS.find((p) => p.kind === 'palisade');
  const atGate = (o: Spot): boolean =>
    !!gate && D2(o.x, o.y, HX + gate.dx, HY + gate.dy) < GATE_CLEAR * GATE_CLEAR;
  L.trees.forEach((o, i) => i >= T.trees.length && slide(o, true));
  L.coals.forEach((o, i) => i > DRILL_COAL_INDEX && slide(o, false, 0, R.small));
  L.ices.forEach((o, i) => i >= T.ices.length && slide(o, false, 0, R.small));
  L.chests.forEach((o, i) => i > 0 && slide(o, false, 0, R.small));
  for (const d of L.dens) {
    slide(d, true, 60, R.den);
    // slide a den at the gate sideways along the wall's outside until clear
    const side = gate && d.x < HX + gate.dx ? -1 : 1;
    for (let k = 1; k <= 80 && atGate(d); k++)
      d.x = Math.round(Math.min(SLIDE.x1, Math.max(SLIDE.x0, d.x + side * 8)));
  }
  L.rocks = L.rocks.filter((r) => !blocked(r.x, r.y, true, 0, R.rock));
  return L;
}

/**
 * A free pylon placed before the town was laid out wide can stand where a plot is now. It slides
 * straight away from the Furnace until it keeps the placing distance from every plot.
 */
export function pylonClearOfPlots(x: number, y: number): Spot {
  const r = CITY.pylon.minDistBuilding;
  const onPlot = (px: number, py: number): boolean =>
    CITY_PLOTS.some((p) => D2(px, py, HX + p.dx, HY + p.dy) < r * r);
  if (!onPlot(x, y)) return { x, y };
  const d = Math.hypot(x - HX, y - HY) || 1;
  const ux = (x - HX) / d;
  const uy = (y - HY) / d;
  let o = { x, y };
  for (let k = 1; k <= 60 && onPlot(o.x, o.y); k++)
    o = {
      x: Math.round(Math.min(W - 40, Math.max(40, x + ux * 8 * k))),
      y: Math.round(Math.min(H - 30, Math.max(60, y + uy * 8 * k))),
    };
  return o;
}

/** Coal held by a rock at full stock. */
export const coalCapacity = (c: Pick<CoalSpot, 'rich'>): number =>
  c.rich ? CITY.gather.coalPerRichRock : CITY.gather.coalPerRock;
