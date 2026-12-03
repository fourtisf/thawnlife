/**
 * Deterministic world-map generation (prototype `WM.gen`).
 *
 * - `protoMap(seed)` is the prototype's single 2600 × 1900 map with the home in the centre, bit for
 *   bit (same random stream). Local single-player mode uses it.
 * - Online, a state is a grid of sectors the size of that map. `sectorDefs` generates one sector
 *   with the same algorithm around the sector centre, where 16 city slots sit; the object rings
 *   move outwards so they stay clear of the cities. `frontierSites` places a player's personal
 *   story sites around their city.
 *
 * Everything here is a pure function of its seed, so the client and the server agree without
 * sending terrain over the wire.
 */
import { GAME_DATA, WORLD, type BeastKind, type NodeKind } from '@thawline/content';
import { clamp } from '../math';
import { hashString, mulberry32, type Rng } from '../rng';
import type { TroopType } from '../army/rules';

const TAU = Math.PI * 2;
const G = WORLD.gen;

export interface Lake {
  x: number;
  y: number;
  rx: number;
  ry: number;
  a: number;
}
export interface Peak {
  x: number;
  y: number;
  s: number;
}
export interface Mountain {
  x: number;
  y: number;
  pk: Peak[];
}
export interface Tree {
  x: number;
  y: number;
  s: number;
}
export interface Wood {
  x: number;
  y: number;
  tr: Tree[];
}
export interface Features {
  lakes: Lake[];
  mts: Mountain[];
  woods: Wood[];
}

export type WorldObjKind = 'node' | 'beast' | 'titan' | 'dig';

/** Static definition of a shared world object (its live state is `WorldObj`). */
export interface ObjDef {
  id: string;
  k: WorldObjKind;
  /** Node or beast type; null for the titan and mounds. */
  t: NodeKind | BeastKind | null;
  lv: number;
  x: number;
  y: number;
}

/** A simulated rival city of the prototype (local mode only). */
export interface RivalDef {
  id: string;
  name: string;
  tag: string;
  col: string;
  f: number;
  fl: number;
  w: Record<TroopType, number>;
  sh: boolean;
  x: number;
  y: number;
}

/** A frontier site (story chapter `ch`). Personal: only its owner sees it. */
export interface SiteDef {
  ch: number;
  x: number;
  y: number;
}

export interface Point {
  x: number;
  y: number;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const R = (r: Rng) => (a: number, b: number) => a + r() * (b - a);

/** Terrain features of one map (prototype order: lakes, mountains, woods). */
function genFeatures(r: Rng, box: Box, center: Point): Features {
  const Rr = R(r);
  const F: Features = { lakes: [], mts: [], woods: [] };
  const L = G.lakes;
  for (let i = 0; i < L.n; i++) {
    let x: number;
    let y: number;
    let k = 0;
    do {
      x = Rr(box.x0 + L.margin, box.x1 - L.margin);
      y = Rr(box.y0 + L.margin, box.y1 - L.margin);
      k++;
    } while (Math.hypot(x - center.x, y - center.y) < L.clear && k < 50);
    F.lakes.push({ x, y, rx: Rr(L.rx[0], L.rx[1]), ry: Rr(L.ry[0], L.ry[1]), a: Rr(L.a[0], L.a[1]) });
  }
  const M = G.mountains;
  for (let i = 0; i < M.n; i++) {
    let x: number;
    let y: number;
    let k = 0;
    do {
      x = Rr(box.x0 + M.margin, box.x1 - M.margin);
      y = Rr(box.y0 + M.margin, box.y1 - M.margin);
      k++;
    } while (Math.hypot(x - center.x, y - center.y) < M.clear && k < 50);
    const n = M.peaks[0] + Math.floor(r() * (M.peaks[1] - M.peaks[0] + 1));
    const pk: Peak[] = [];
    for (let j = 0; j < n; j++)
      pk.push({ x: x + Rr(-M.dx, M.dx), y: y + Rr(-M.dy, M.dy), s: Rr(M.s[0], M.s[1]) });
    pk.sort((a, b) => a.y - b.y);
    F.mts.push({ x, y, pk });
  }
  const W = G.woods;
  for (let i = 0; i < W.n; i++) {
    const x = Rr(box.x0 + W.margin, box.x1 - W.margin);
    const y = Rr(box.y0 + W.margin, box.y1 - W.margin);
    const n = W.trees[0] + Math.floor(r() * (W.trees[1] - W.trees[0] + 1));
    const tr: Tree[] = [];
    for (let j = 0; j < n; j++)
      tr.push({ x: x + Rr(-W.dx, W.dx), y: y + Rr(-W.dy, W.dy), s: Rr(W.s[0], W.s[1]) });
    tr.sort((a, b) => a.y - b.y);
    F.woods.push({ x, y, tr });
  }
  return F;
}

/** True when (x, y) is clear of lakes and mountains (prototype `free`, terrain part). */
export function clearOfTerrain(F: Features, x: number, y: number): boolean {
  for (const l of F.lakes)
    if (((x - l.x) / (l.rx + 30)) ** 2 + ((y - l.y) / (l.ry + 30)) ** 2 < 1) return false;
  for (const m of F.mts) if (Math.hypot(x - m.x, (y - m.y) * 1.8) < 190) return false;
  return true;
}

interface Placer {
  place(d: number, minR: number, maxR: number): [number, number] | null;
  taken: Point[];
}

function placer(r: Rng, F: Features[], box: Box, center: Point, clear: number, taken: Point[]): Placer {
  const Rr = R(r);
  const free = (x: number, y: number, d: number): boolean => {
    if (Math.hypot(x - center.x, y - center.y) < clear) return false;
    for (const o of taken) if (Math.hypot(o.x - x, o.y - y) < d) return false;
    for (const f of F) if (!clearOfTerrain(f, x, y)) return false;
    return x > box.x0 + 90 && y > box.y0 + 110 && x < box.x1 - 90 && y < box.y1 - 90;
  };
  return {
    taken,
    place(d, minR, maxR) {
      for (let k = 0; k < G.attempts; k++) {
        const a = r() * TAU;
        const dd = Rr(minR, maxR);
        const x = center.x + Math.cos(a) * dd * G.stretch.x;
        const y = center.y + Math.sin(a) * dd * G.stretch.y;
        if (free(x, y, d)) return [x, y];
      }
      return null;
    },
  };
}

const lvlAt = (d: number, L: { base: number; step: number; max: number }) =>
  clamp(1 + Math.floor((d - L.base) / L.step), 1, L.max);

interface ObjOpts {
  prefix: string;
  /** Added to every ring radius; subtracted again before the level formulas. */
  offset: number;
  rivals: boolean;
  sites: boolean;
}

interface GenOut {
  objs: ObjDef[];
  rivals: RivalDef[];
  sites: SiteDef[];
}

/** Prototype object placement: nodes, beasts, (rivals), titan, (sites), mounds. */
function genObjects(r: Rng, P: Placer, center: Point, o: ObjOpts): GenOut {
  const Rr = R(r);
  const out: GenOut = { objs: [], rivals: [], sites: [] };
  const off = o.offset;
  const dist = (p: [number, number]) => Math.hypot(p[0] - center.x, p[1] - center.y) - off;
  const push = (p: Point) => P.taken.push(p);
  G.nodes.types.forEach((t, i) => {
    const p = P.place(G.nodes.space, G.nodes.ring[0] + off, G.nodes.ring[1] + off);
    if (!p) return;
    const d: ObjDef = {
      id: `${o.prefix}n${i}`,
      k: 'node',
      t,
      lv: lvlAt(dist(p), G.nodes.lvl),
      x: p[0],
      y: p[1],
    };
    out.objs.push(d);
    push(d);
  });
  for (let i = 0; i < G.beasts.n; i++) {
    const p = P.place(G.beasts.space, G.beasts.ring[0] + off, G.beasts.ring[1] + off);
    if (!p) continue;
    const d: ObjDef = {
      id: `${o.prefix}b${i}`,
      k: 'beast',
      t: G.beasts.types[i % 3]!,
      lv: lvlAt(dist(p), G.beasts.lvl),
      x: p[0],
      y: p[1],
    };
    out.objs.push(d);
    push(d);
  }
  if (o.rivals) {
    const fac = G.rivals.factors;
    for (let i = 0; i < G.rivals.n; i++) {
      const p = P.place(G.rivals.space, G.rivals.ring[0] + off, G.rivals.ring[1] + off);
      if (!p) continue;
      const tg = WORLD.rivalTags[(i * 3 + 1) % WORLD.rivalTags.length]!;
      const f = fac[i]!;
      const d: RivalDef = {
        id: `${o.prefix}r${i}`,
        name: WORLD.rivalNames[(i * 7 + 3) % WORLD.rivalNames.length]!,
        tag: tg[0],
        col: tg[1],
        f,
        fl: clamp(Math.round(2 + f * 3), 2, 14),
        w: { shield: Rr(0.6, 2), lance: Rr(0.6, 2), bow: Rr(0.6, 2) },
        sh: i % 4 === 2,
        x: p[0],
        y: p[1],
      };
      out.rivals.push(d);
      push(d);
    }
  }
  const tp = P.place(G.titan.space, G.titan.ring[0] + off, G.titan.ring[1] + off) ?? [
    center.x + G.titan.fallback[0],
    center.y + G.titan.fallback[1],
  ];
  const titan: ObjDef = { id: `${o.prefix}titan`, k: 'titan', t: null, lv: 1, x: tp[0], y: tp[1] };
  out.objs.push(titan);
  push(titan);
  if (o.sites)
    for (let i = 0; i < G.sites.n; i++) {
      const p = P.place(
        G.sites.space,
        G.sites.ring[0] + i * G.sites.ringStep[0] + off,
        G.sites.ring[1] + i * G.sites.ringStep[1] + off,
      );
      if (!p) continue;
      const s: SiteDef = { ch: i, x: p[0], y: p[1] };
      out.sites.push(s);
      push(s);
    }
  for (let i = 0; i < G.digs.n; i++) {
    const p = P.place(G.digs.space, G.digs.ring[0] + off, G.digs.ring[1] + off);
    if (!p) continue;
    const d: ObjDef = { id: `${o.prefix}d${i}`, k: 'dig', t: null, lv: 1, x: p[0], y: p[1] };
    out.objs.push(d);
    push(d);
  }
  return out;
}

// ------------------------------------------------------------------ prototype map (local mode)

export interface ProtoMap {
  w: number;
  h: number;
  home: Point;
  features: Features;
  objs: ObjDef[];
  rivals: RivalDef[];
  sites: SiteDef[];
}

/** The prototype's world map for a city seed (`WM.gen` with `S.seed`). */
export function protoMap(seed: number): ProtoMap {
  const { w, h } = WORLD.sector;
  const home = { x: w / 2, y: h / 2 };
  const box = { x0: 0, y0: 0, x1: w, y1: h };
  const r = mulberry32((seed ^ 0x5bd1e995) >>> 0);
  const features = genFeatures(r, box, home);
  const P = placer(r, [features], box, home, G.clear, []);
  const o = genObjects(r, P, home, { prefix: '', offset: 0, rivals: true, sites: true });
  return { w, h, home, features, ...o };
}

/** Seed for the prototype's terrain painter (`buildTerrain`), cosmetic only. */
export const protoTerrainSeed = (seed: number): number => (seed ^ 0x27d4eb2d) >>> 0;

// ------------------------------------------------------------------ online states

export interface StateShape {
  seed: number;
  sectorsX: number;
  sectorsY: number;
}

export const stateSize = (s: StateShape): { w: number; h: number } => ({
  w: s.sectorsX * WORLD.sector.w,
  h: s.sectorsY * WORLD.sector.h,
});

export const sectorSeed = (stateSeed: number, sx: number, sy: number): number =>
  (stateSeed ^ hashString(`sector:${sx}:${sy}`)) >>> 0;

export const sectorOf = (x: number, y: number): { sx: number; sy: number } => ({
  sx: Math.floor(x / WORLD.sector.w),
  sy: Math.floor(y / WORLD.sector.h),
});

export const sectorKey = (sx: number, sy: number): string => `${sx}.${sy}`;

/** Sector of an object id (`"sx.sy.kind…"`). */
export function sectorOfId(id: string): { sx: number; sy: number } | null {
  const m = /^(\d+)\.(\d+)\./.exec(id);
  return m ? { sx: Number(m[1]), sy: Number(m[2]) } : null;
}

export interface SectorDefs {
  sx: number;
  sy: number;
  center: Point;
  features: Features;
  objs: ObjDef[];
  /** City slot positions, centre first, then the inner ring, then the outer ring. */
  slots: Point[];
}

const SECTOR_CACHE_MAX = 512;
const sectorCache = new Map<string, SectorDefs>();

/** City slots: a hex-like layout around the sector centre (1 + 6 + 12), skipping terrain. */
function genSlots(r: Rng, F: Features, c: Point): Point[] {
  const S = WORLD.online.citySlots;
  const Rr = R(r);
  const rot = r() * TAU;
  const cand: Point[] = [{ x: c.x, y: c.y }];
  const inner = S.spacing;
  const outer = S.spacing * 2;
  for (let i = 0; i < 6; i++) {
    const a = rot + (i / 6) * TAU;
    cand.push({ x: c.x + Math.cos(a) * inner, y: c.y + Math.sin(a) * inner });
  }
  for (let i = 0; i < 12; i++) {
    const a = rot + ((i + 0.5) / 12) * TAU;
    cand.push({ x: c.x + Math.cos(a) * outer, y: c.y + Math.sin(a) * outer });
  }
  const out: Point[] = [];
  for (const p of cand) {
    const q = { x: Math.round(p.x + Rr(-12, 12)), y: Math.round(p.y + Rr(-12, 12)) };
    if (!clearOfTerrain(F, q.x, q.y)) continue;
    out.push(q);
    if (out.length >= WORLD.state.citiesPerSector) break;
  }
  return out;
}

/** One online sector: terrain, shared objects and city slots. Cached (LRU). */
export function sectorDefs(stateSeed: number, sx: number, sy: number): SectorDefs {
  const key = `${stateSeed}:${sx}:${sy}`;
  const hit = sectorCache.get(key);
  if (hit) {
    sectorCache.delete(key);
    sectorCache.set(key, hit);
    return hit;
  }
  const { w, h } = WORLD.sector;
  const box = { x0: sx * w, y0: sy * h, x1: (sx + 1) * w, y1: (sy + 1) * h };
  const center = { x: box.x0 + w / 2, y: box.y0 + h / 2 };
  const r = mulberry32((sectorSeed(stateSeed, sx, sy) ^ 0x5bd1e995) >>> 0);
  const features = genFeatures(r, box, center);
  const P = placer(r, [features], box, center, WORLD.online.clear, []);
  const o = genObjects(r, P, center, {
    prefix: `${sx}.${sy}.`,
    offset: WORLD.online.offset,
    rivals: false,
    sites: false,
  });
  for (const d of o.objs) {
    d.x = Math.round(d.x);
    d.y = Math.round(d.y);
  }
  const slots = genSlots(r, features, center);
  const out: SectorDefs = { sx, sy, center, features, objs: o.objs, slots };
  sectorCache.set(key, out);
  if (sectorCache.size > SECTOR_CACHE_MAX) sectorCache.delete(sectorCache.keys().next().value!);
  return out;
}

/** Static definition of an online object by id, or null. */
export function objDef(stateSeed: number, id: string): ObjDef | null {
  const s = sectorOfId(id);
  if (!s) return null;
  return sectorDefs(stateSeed, s.sx, s.sy).objs.find((o) => o.id === id) ?? null;
}

/** Global slot index of sector slot `i`: sectors are numbered row by row. */
export const slotIndex = (s: StateShape, sx: number, sy: number, i: number): number =>
  (sy * s.sectorsX + sx) * WORLD.state.citiesPerSector + i;

export function slotAt(
  s: StateShape,
  slot: number,
): { sx: number; sy: number; i: number; pos: Point } | null {
  const per = WORLD.state.citiesPerSector;
  const sec = Math.floor(slot / per);
  const i = slot % per;
  const sx = sec % s.sectorsX;
  const sy = Math.floor(sec / s.sectorsX);
  if (sy >= s.sectorsY || slot < 0) return null;
  const pos = sectorDefs(s.seed, sx, sy).slots[i];
  return pos ? { sx, sy, i, pos } : null;
}

/**
 * Order in which new cities fill a state: sectors by ring distance from the centre sector
 * (centre outwards), then each sector's slots in order. New players land near each other.
 */
export function slotFillOrder(s: StateShape): number[] {
  const cx = (s.sectorsX - 1) / 2;
  const cy = (s.sectorsY - 1) / 2;
  const secs: { sx: number; sy: number; d: number }[] = [];
  for (let sy = 0; sy < s.sectorsY; sy++)
    for (let sx = 0; sx < s.sectorsX; sx++)
      secs.push({
        sx,
        sy,
        d: Math.max(Math.abs(sx - cx), Math.abs(sy - cy)) * 1000 + Math.hypot(sx - cx, sy - cy),
      });
  secs.sort((a, b) => a.d - b.d || a.sy - b.sy || a.sx - b.sx);
  const out: number[] = [];
  for (const { sx, sy } of secs) {
    const n = sectorDefs(s.seed, sx, sy).slots.length;
    for (let i = 0; i < n; i++) out.push(slotIndex(s, sx, sy, i));
  }
  return out;
}

/** Personal frontier sites around a city (online). Deterministic per state and slot. */
export function frontierSites(s: StateShape, slot: number): SiteDef[] {
  const at = slotAt(s, slot);
  if (!at) return [];
  const { w, h } = stateSize(s);
  const near: SectorDefs[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const sx = at.sx + dx;
      const sy = at.sy + dy;
      if (sx >= 0 && sy >= 0 && sx < s.sectorsX && sy < s.sectorsY) near.push(sectorDefs(s.seed, sx, sy));
    }
  const taken: Point[] = [];
  for (const sd of near) taken.push(...sd.objs, ...sd.slots);
  const r = mulberry32((s.seed ^ hashString(`sites:${slot}`)) >>> 0);
  const P = placer(
    r,
    near.map((n) => n.features),
    { x0: 0, y0: 0, x1: w, y1: h },
    at.pos,
    0,
    taken.filter((p) => p !== at.pos),
  );
  const out: SiteDef[] = [];
  for (let i = 0; i < G.sites.n; i++) {
    const p = P.place(
      G.sites.space,
      G.sites.ring[0] + i * G.sites.ringStep[0],
      G.sites.ring[1] + i * G.sites.ringStep[1],
    );
    // A crowded neighbourhood can leave no room: fall back to the ring's inner edge, north-east.
    const q = p ?? [at.pos.x + (G.sites.ring[0] + i * 60) * 0.7, at.pos.y - (G.sites.ring[0] + i * 60) * 0.7];
    const site = { ch: i, x: Math.round(q[0]), y: Math.round(q[1]) };
    out.push(site);
    P.taken.push(site);
  }
  return out;
}

/** Story chapter metadata for convenience. */
export const STORY = GAME_DATA.story;
