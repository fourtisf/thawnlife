/**
 * The builders in town. They wait at their workbench beside the Furnace (one saws a plank, one
 * sips from a mug, one stacks planks), walk over to every construction with a plank on the
 * shoulder and a toolbox in hand (new buildings and upgrades alike), climb onto the scaffold and
 * hammer away there (the scaffold draws them once they have arrived), then come down cheering
 * and walk home when the job is done.
 *
 * Presentation only. Where a builder is comes from the build timer (its start time plus the
 * walking time), so a reload or a server sync puts everyone straight back where they belong.
 */
import { clamp } from '@thawline/shared';
import { TAU, rr, type Surface } from '../ctx';

/** Builder colours (hard hat and face portrait), builder 1, 2, 3. */
export const CREW_COLS = [
  '#f0a040',
  '#5cc4a0',
  '#9a8cf0',
  '#ef6f7f',
  '#58aef0',
  '#c4d256',
  '#e98ad8',
] as const;

/** The workbench, relative to the Furnace: the clear patch south of the drop zone, between the
 *  first Watchtower and the War Camp. */
export const YARD_DX = -36;
export const YARD_DY = 222;
/** Where each builder idles at the bench, relative to it. */
const POSTS: readonly (readonly [number, number])[] = [
  [-30, 8],
  [30, 12],
  [2, 30],
  [-62, 28],
  [62, 32],
  [-28, 50],
  [34, 54],
];

/** Walking pace (world units/s); a short job makes them run instead. */
const WALK = 120;
/** A walk to a job never takes more than this share of the job's time. */
const MAX_SHARE = 0.4;
/** Cheering at a finished site before heading home (s). */
const CHEER = 1.1;
/** Strolling home (world units/s). */
const HOME = 92;

export type CrewMode = 'idle' | 'walk' | 'cheer';

export interface Tukang {
  n: number;
  x: number;
  y: number;
  mode: CrewMode;
  dir: number;
  /** Walk-cycle phase (rad), idle clock (s). */
  ph: number;
  /** Going to work: a plank on the shoulder and the toolbox. */
  load: boolean;
  /** A short job: running. */
  run: boolean;
}

/** A construction as the crew sees it. */
export interface CrewSite {
  id: string;
  x: number;
  y: number;
  fw: number;
  startAt: number;
  total: number;
}

interface Leg {
  pts: { x: number; y: number }[];
  len: number;
}

interface Going {
  n: number;
  leg: Leg;
  /** Seconds it takes. */
  dur: number;
  run: boolean;
  startAt: number;
}

interface Return {
  n: number;
  leg: Leg;
  /** Game-clock time the job finished. */
  t0: number;
}

/** Where a path is `d` along it. */
function along(l: Leg, d: number): { x: number; y: number; dx: number } {
  let left = clamp(d, 0, l.len);
  for (let i = 1; i < l.pts.length; i++) {
    const a = l.pts[i - 1]!;
    const b = l.pts[i]!;
    const s = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= s || i === l.pts.length - 1) {
      const k = s > 0 ? clamp(left / s, 0, 1) : 1;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dx: b.x - a.x };
    }
    left -= s;
  }
  const p = l.pts[l.pts.length - 1]!;
  return { x: p.x, y: p.y, dx: 0 };
}

/** A building's body as walkers see it: its footprint and the wall rising behind it. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The body of a building standing at foot point (`x`, `y`), `fw` wide and about `tall` high. */
export function bodyBox(x: number, y: number, fw: number, tall: number): Box {
  const hw = Math.max(fw, 80) / 2 + 16;
  return { x0: x - hw, x1: x + hw, y0: y - tall, y1: y + 10 };
}

const inBox = (bs: readonly Box[], x: number, y: number): boolean => {
  for (const b of bs) if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) return true;
  return false;
};

/** Nothing stands on the straight line from `a` to `b`. */
function clearLine(bs: readonly Box[], ax: number, ay: number, bx: number, by: number): boolean {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 8);
  for (let i = 1; i < n; i++) {
    const k = i / n;
    if (inBox(bs, ax + (bx - ax) * k, ay + (by - ay) * k)) return false;
  }
  return true;
}

function legOf(pts: { x: number; y: number }[]): Leg {
  let len = 0;
  for (let i = 1; i < pts.length; i++)
    len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  return { pts, len };
}

/** Grid size of the walk planner (world units). */
const CELL = 22;
/** The planner searches this far around the two ends. */
const PAD = 300;

/**
 * A walk from `a` to `b` that goes round buildings instead of behind them (a figure behind a
 * building pokes out over its roof). Straight when nothing is in the way, else a coarse grid
 * search pulled taut. Boxes that hold an end are ignored, so a builder can always step out.
 */
export function crewPath(ax: number, ay: number, bx: number, by: number, boxes: readonly Box[]): Leg {
  const holds = (b: Box, x: number, y: number) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
  const bs = boxes.filter((b) => !holds(b, ax, ay) && !holds(b, bx, by));
  const straight = legOf([
    { x: ax, y: ay },
    { x: bx, y: by },
  ]);
  if (clearLine(bs, ax, ay, bx, by)) return straight;
  const x0 = Math.min(ax, bx) - PAD;
  const y0 = Math.min(ay, by) - PAD;
  const W = Math.ceil((Math.max(ax, bx) + PAD - x0) / CELL) + 1;
  const H = Math.ceil((Math.max(ay, by) + PAD - y0) / CELL) + 1;
  if (W * H > 60000) return straight;
  const cx = (i: number) => x0 + (i % W) * CELL;
  const cy = (i: number) => y0 + Math.floor(i / W) * CELL;
  const at = (x: number, y: number) => Math.round((y - y0) / CELL) * W + Math.round((x - x0) / CELL);
  const N = W * H;
  const block = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (inBox(bs, cx(i), cy(i))) block[i] = 1;
  const si = at(ax, ay);
  const ti = at(bx, by);
  block[si] = 0;
  block[ti] = 0;
  const g = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const shut = new Uint8Array(N);
  // a binary heap of open cells by estimated total cost
  const hf: number[] = [];
  const hi: number[] = [];
  const swap = (a: number, b: number) => {
    [hf[a], hf[b]] = [hf[b]!, hf[a]!];
    [hi[a], hi[b]] = [hi[b]!, hi[a]!];
  };
  const push = (f: number, i: number) => {
    hf.push(f);
    hi.push(i);
    let k = hf.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hf[p]! <= hf[k]!) break;
      swap(p, k);
      k = p;
    }
  };
  const pop = (): number => {
    const top = hi[0]!;
    const lf = hf.pop()!;
    const li = hi.pop()!;
    if (hf.length) {
      hf[0] = lf;
      hi[0] = li;
      const n = hf.length;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < n && hf[l]! < hf[m]!) m = l;
        if (r < n && hf[r]! < hf[m]!) m = r;
        if (m === k) break;
        swap(m, k);
        k = m;
      }
    }
    return top;
  };
  const hx = (i: number) => {
    const dx = Math.abs((i % W) - (ti % W));
    const dy = Math.abs(Math.floor(i / W) - Math.floor(ti / W));
    return (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * CELL;
  };
  g[si] = 0;
  push(hx(si), si);
  let found = false;
  while (hf.length) {
    const i = pop();
    if (shut[i]) continue;
    shut[i] = 1;
    if (i === ti) {
      found = true;
      break;
    }
    const ix = i % W;
    const iy = Math.floor(i / W);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = ix + dx;
        const ny = iy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (block[j] || shut[j]) continue;
        // no squeezing diagonally between two blocked cells
        if (dx && dy && (block[iy * W + nx] || block[ny * W + ix])) continue;
        const ng = g[i]! + (dx && dy ? 1.414 : 1) * CELL;
        if (ng < g[j]!) {
          g[j] = ng;
          from[j] = i;
          push(ng + hx(j), j);
        }
      }
  }
  if (!found) return straight;
  const cells: { x: number; y: number }[] = [];
  for (let i = ti; i !== -1 && i !== si; i = from[i]!) cells.push({ x: cx(i), y: cy(i) });
  cells.reverse();
  cells[cells.length - 1] = { x: bx, y: by };
  // pull the path taut: from each point, jump to the farthest one in plain sight
  const pts = [{ x: ax, y: ay }];
  let k = -1;
  while (k < cells.length - 1) {
    const p = pts[pts.length - 1]!;
    let best = k + 1;
    for (let m = cells.length - 1; m > k + 1; m--)
      if (clearLine(bs, p.x, p.y, cells[m]!.x, cells[m]!.y)) {
        best = m;
        break;
      }
    pts.push(cells[best]!);
    k = best;
  }
  return legOf(pts);
}

/** Where a builder steps off to climb the scaffold: the front left corner of the site. */
export const siteDoor = (s: Pick<CrewSite, 'x' | 'y' | 'fw'>): { x: number; y: number } => ({
  x: s.x - Math.min(70, s.fw * 0.42),
  y: s.y + 20,
});

/** How long the walk to a site takes (s) and whether it is a run. */
export function walkTime(dist: number, totalMs: number): { dur: number; run: boolean } {
  const walk = dist / WALK;
  const cap = (totalMs / 1000) * MAX_SHARE;
  return walk <= cap ? { dur: walk, run: false } : { dur: Math.max(0.4, cap), run: true };
}

export class Crew {
  /** Who works on which site (stable while the job runs). */
  private readonly jobs = new Map<string, Going>();
  private readonly back: Return[] = [];
  /** Builders shown this frame. */
  readonly list: Tukang[] = [];
  /** Sites whose builder has arrived (the scaffold shows them hammering). */
  readonly onSite = new Set<string>();
  private readonly pool: Tukang[] = [];

  /** The builder working on site `id` (their number), or 0 while nobody is there yet. */
  builderAt(id: string): number {
    return this.onSite.has(id) ? (this.jobs.get(id)?.n ?? 1) : 0;
  }

  /** Builder `n`'s spot at the workbench. */
  home(n: number, fx: number, fy: number): { x: number; y: number } {
    const p = POSTS[(n - 1) % POSTS.length]!;
    const row = Math.floor((n - 1) / POSTS.length);
    return { x: fx + YARD_DX + p[0] + row * 14, y: fy + YARD_DY + p[1] + row * 10 };
  }

  /**
   * Update for this frame. `crew`: the builders the town has; `sites`: every construction;
   * `nowMs`: wall clock (the build timers); `time`: game clock (cheers, idling); `boxes`: the
   * buildings to walk round (asked for only when someone sets off).
   */
  update(
    sites: readonly CrewSite[],
    crew: number,
    nowMs: number,
    time: number,
    fx: number,
    fy: number,
    boxes: () => readonly Box[],
  ): void {
    const live = new Set(sites.map((s) => s.id));
    let bs: readonly Box[] | null = null;
    const walls = () => (bs ??= boxes());
    // finished (or cancelled) jobs: cheer at the site, then walk home
    for (const [id, j] of this.jobs)
      if (!live.has(id)) {
        this.jobs.delete(id);
        const end = j.leg.pts[j.leg.pts.length - 1]!;
        const h = this.home(j.n, fx, fy);
        // a job that ends before its builder got there: they just turn round
        const arrived = (nowMs - j.startAt) / 1000 >= j.dur;
        const from = arrived ? end : along(j.leg, ((nowMs - j.startAt) / 1000 / j.dur) * j.leg.len);
        this.back.push({
          n: j.n,
          leg: crewPath(from.x, from.y, h.x, h.y, walls()),
          t0: arrived ? time : time - CHEER,
        });
      }
    // new jobs: the lowest-numbered builder not already out
    for (const s of sites) {
      if (this.jobs.has(s.id)) continue;
      const busy = new Set([...this.jobs.values()].map((j) => j.n));
      let n = 1;
      while (busy.has(n)) n++;
      // the builder may still be on the way home from the last job: set off from there
      const bi = this.back.findIndex((r) => r.n === n);
      let from = this.home(n, fx, fy);
      if (bi >= 0) {
        const r = this.back[bi]!;
        from = along(r.leg, Math.max(0, time - r.t0 - CHEER) * HOME);
        this.back.splice(bi, 1);
      }
      const door = siteDoor(s);
      const leg = crewPath(from.x, from.y, door.x, door.y, walls());
      const w = walkTime(leg.len, s.total);
      this.jobs.set(s.id, { n, leg, dur: w.dur, run: w.run, startAt: s.startAt });
    }

    this.list.length = 0;
    this.onSite.clear();
    let used = 0;
    const out = new Set<number>();
    for (const [id, j] of this.jobs) {
      out.add(j.n);
      const t = (nowMs - j.startAt) / 1000;
      if (t >= j.dur) {
        this.onSite.add(id);
        continue;
      }
      const p = along(j.leg, (Math.max(0, t) / j.dur) * j.leg.len);
      const k = this.take(used++);
      Object.assign(k, {
        n: j.n,
        x: p.x,
        y: p.y,
        mode: 'walk',
        dir: p.dx < 0 ? -1 : 1,
        ph: t * (j.run ? 15 : 10),
        load: true,
        run: j.run,
      });
      this.list.push(k);
    }
    for (let i = this.back.length - 1; i >= 0; i--) {
      const r = this.back[i]!;
      const t = time - r.t0;
      const walked = Math.max(0, t - CHEER) * HOME;
      if (walked >= r.leg.len || t < 0) {
        this.back.splice(i, 1);
        continue;
      }
      out.add(r.n);
      const p = along(r.leg, walked);
      const k = this.take(used++);
      Object.assign(k, {
        n: r.n,
        x: p.x,
        y: p.y,
        mode: t < CHEER ? 'cheer' : 'walk',
        dir: p.dx < 0 ? -1 : 1,
        ph: t < CHEER ? t : (t - CHEER) * 9,
        load: false,
        run: false,
      });
      this.list.push(k);
    }
    for (let n = 1; n <= Math.max(1, crew); n++) {
      if (out.has(n)) continue;
      const h = this.home(n, fx, fy);
      const k = this.take(used++);
      Object.assign(k, {
        n,
        x: h.x,
        y: h.y,
        mode: 'idle',
        dir: n % 2 ? 1 : -1,
        ph: time,
        load: false,
        run: false,
      });
      this.list.push(k);
    }
  }

  private take(i: number): Tukang {
    let k = this.pool[i];
    if (!k) {
      k = { n: 1, x: 0, y: 0, mode: 'idle', dir: 1, ph: 0, load: false, run: false };
      this.pool[i] = k;
    }
    return k;
  }
}

// ------------------------------------------------------------------ painting

const SKIN = '#f0c8a4';
const JACKET = '#36577f';
const VEST = '#ffd23f';
const BOOT = '#2a2f38';
const WOOD = '#b98252';
const WOOD_D = '#7a5232';

/** A plank carried on the shoulder (drawn in the builder's own frame, before the head). */
function plank(g: Surface, bob: number): void {
  g.save();
  g.translate(-2, -27 - bob);
  g.rotate(-0.16);
  g.fillStyle = WOOD;
  rr(g, -22, -2.6, 40, 5.2, 1.6);
  g.fill();
  g.fillStyle = WOOD_D;
  g.fillRect(-22, 1.2, 40, 1.4);
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(-20, -2.2, 34, 1);
  g.restore();
}

/** The red toolbox swinging in the front hand. */
function toolbox(g: Surface, x: number, y: number): void {
  g.fillStyle = '#c8402f';
  rr(g, x - 5, y, 10, 7, 1.6);
  g.fill();
  g.fillStyle = '#e8634e';
  g.fillRect(x - 5, y, 10, 2);
  g.strokeStyle = '#3a3f48';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x - 2.6, y);
  g.lineTo(x - 2.6, y - 2.4);
  g.lineTo(x + 2.6, y - 2.4);
  g.lineTo(x + 2.6, y);
  g.stroke();
}

/** A hammer held at `a` radians from the hand (head drawn square to the handle). */
function hammer(g: Surface, x: number, y: number, a: number, s = 1): void {
  const hx = x + Math.cos(a) * 9 * s;
  const hy = y + Math.sin(a) * 9 * s;
  g.strokeStyle = '#6b4a2b';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(hx, hy);
  g.stroke();
  g.save();
  g.translate(hx, hy);
  g.rotate(a);
  g.fillStyle = '#56606c';
  g.fillRect(-1.8, -3.6, 3.6, 7.2);
  g.fillStyle = '#8a96a3';
  g.fillRect(-1.8, -3.6, 3.6, 1.6);
  g.restore();
}

/** A builder walking, idling at the bench, or cheering a finished job. */
export function drawTukang(g: Surface, k: Tukang, time: number): void {
  const walking = k.mode === 'walk';
  const cheer = k.mode === 'cheer';
  const idle = k.mode === 'idle';
  const job = idle ? (k.n - 1) % 3 : -1; // 0 saws, 1 sips, 2 stacks planks
  const ph = k.ph;
  const step = walking ? Math.sin(ph) : 0;
  const hop = cheer ? Math.max(0, Math.sin(ph * 7)) * 7 : 0;
  const bob = walking ? Math.abs(Math.sin(ph)) * (k.run ? 3.4 : 2.4) : hop;
  const coat = CREW_COLS[(k.n - 1) % CREW_COLS.length]!;

  g.save();
  g.translate(k.x, k.y);
  g.fillStyle = 'rgba(20,35,55,0.28)';
  g.beginPath();
  g.ellipse(0, 1, 10, 3.5, 0, 0, TAU);
  g.fill();
  const s = 0.95;
  g.scale(k.dir < 0 ? -s : s, s);
  g.rotate(walking ? (k.run ? 0.16 : 0.07) : 0);
  g.lineCap = 'round';

  // boots
  const l1 = walking ? Math.max(0, step) * 3 : 0;
  const l2 = walking ? Math.max(0, -step) * 3 : 0;
  g.fillStyle = BOOT;
  rr(g, -7 + step * 2, -7 - l1 - hop, 6, 7, 3);
  g.fill();
  rr(g, 1 - step * 2, -7 - l2 - hop, 6, 7, 3);
  g.fill();

  g.save();
  g.translate(0, -bob);
  // back arm (holds the plank on the shoulder while working, swings otherwise)
  const sawing = job === 0 ? Math.sin(time * 7 + k.n) : 0;
  g.strokeStyle = '#2c4566';
  g.lineWidth = 4.2;
  g.beginPath();
  if (k.load) {
    g.moveTo(-5, -23);
    g.lineTo(-7, -29);
  } else {
    const ba = walking ? -step * 0.7 : cheer ? -2.4 : 0.15;
    g.moveTo(-5, -22);
    g.lineTo(-5 + Math.sin(ba) * 9, -22 + Math.cos(ba) * 9);
  }
  g.stroke();
  // trousers + jacket with the hi-vis stripes and a tool belt
  g.fillStyle = '#4a4f5a';
  rr(g, -8, -10, 16, 6, 2);
  g.fill();
  g.fillStyle = JACKET;
  g.beginPath();
  g.moveTo(-8, -26);
  g.quadraticCurveTo(-11.5, -14, -10, -6);
  g.lineTo(10, -6);
  g.quadraticCurveTo(11.5, -14, 8, -26);
  g.closePath();
  g.fill();
  g.fillStyle = VEST;
  g.fillRect(-9.6, -16, 19.2, 2.4);
  g.fillRect(-3.2, -26, 2.4, 20);
  g.fillStyle = '#7a5232';
  g.fillRect(-10, -9, 20, 3);
  g.fillStyle = '#d9b26a';
  g.fillRect(-1.4, -9, 2.8, 3);
  // a hammer on the belt when it is not in hand
  if (!cheer && job !== 2) hammer(g, 6, -8, 1.35, 0.7);
  if (k.load) plank(g, 0);
  // head and the hard hat
  const hy = -33 + (walking ? Math.sin(ph * 2 + 0.6) * 0.5 : 0);
  g.fillStyle = SKIN;
  g.beginPath();
  g.arc(0.5, hy + 1, 6.2, 0, TAU);
  g.fill();
  g.fillStyle = coat;
  g.beginPath();
  g.arc(0.5, hy - 1, 6.9, Math.PI, 0);
  g.fill();
  g.fillRect(-7.4, hy - 2, 16, 2.6);
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.beginPath();
  g.arc(-1.5, hy - 4.5, 2, Math.PI, Math.PI * 1.7);
  g.fill();
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(-0.4, hy - 7.6, 1.6, 5.6);
  // face: eyes (a blink now and then), and a grin when cheering
  g.fillStyle = '#2a1d1a';
  if ((time * 0.8 + k.n * 1.3) % 3.4 < 0.12) {
    g.fillRect(1.5, hy + 1, 1.6, 0.8);
    g.fillRect(4.5, hy + 1, 1.6, 0.8);
  } else {
    g.fillRect(1.5, hy, 1.5, 2);
    g.fillRect(4.5, hy, 1.5, 2);
  }
  if (cheer) {
    g.strokeStyle = '#2a1d1a';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(3.6, hy + 3, 2, 0.2, Math.PI - 0.2);
    g.stroke();
  }
  // front arm
  g.strokeStyle = '#3d6390';
  g.lineWidth = 4.2;
  g.beginPath();
  if (cheer) {
    const wave = Math.sin(ph * 12) * 0.25;
    g.moveTo(5, -23);
    g.lineTo(9, -33);
    g.stroke();
    hammer(g, 9, -33, -1.9 + wave);
  } else if (job === 0) {
    // sawing: the arm pushes and pulls along the plank on the trestle
    const ex = 9 + sawing * 3.5;
    g.moveTo(5, -21);
    g.lineTo(ex, -15);
    g.stroke();
    g.strokeStyle = '#9aa6b2';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(ex, -15);
    g.lineTo(ex + 9, -10.5);
    g.stroke();
  } else if (job === 1) {
    // a hot drink, raised every few seconds
    const sip = Math.max(0, Math.sin(time * 0.9 + k.n * 2));
    const my = -15 - sip * 9;
    g.moveTo(5, -21);
    g.lineTo(7.5, my);
    g.stroke();
    g.fillStyle = '#e9eef2';
    rr(g, 6, my - 5, 5, 6, 1.4);
    g.fill();
    if (sip < 0.3) {
      g.strokeStyle = 'rgba(255,255,255,0.5)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(8.5, my - 6);
      g.quadraticCurveTo(10.5, my - 9, 8.5, my - 12 - Math.sin(time * 3) * 1.5);
      g.stroke();
    }
  } else if (job === 2) {
    // stacking planks: lifts one, sets it down
    const lift = Math.max(0, Math.sin(time * 1.6 + k.n));
    g.moveTo(5, -21);
    g.lineTo(9, -13 - lift * 7);
    g.stroke();
    g.save();
    g.translate(11, -12 - lift * 7);
    g.fillStyle = WOOD;
    rr(g, -8, -2, 16, 4, 1.4);
    g.fill();
    g.restore();
  } else {
    const fa = walking ? step * 0.65 : 0;
    const hx = 5 + Math.sin(fa) * 9;
    const hy2 = -22 + Math.cos(fa) * 9;
    g.moveTo(5, -22);
    g.lineTo(hx, hy2);
    g.stroke();
    if (k.load) toolbox(g, hx, hy2 - 1);
  }
  g.restore();
  g.restore();
  // cheering: a couple of stars pop over the head
  if (cheer) {
    const a = clamp(1 - k.ph / CHEER, 0, 1);
    g.save();
    g.globalAlpha *= a;
    g.fillStyle = '#ffe28a';
    for (let i = 0; i < 3; i++) {
      const ang = time * 4 + i * 2.1;
      g.beginPath();
      g.arc(k.x + Math.cos(ang) * 10, k.y - 50 - k.ph * 10 + Math.sin(ang) * 3, 1.8, 0, TAU);
      g.fill();
    }
    g.restore();
  }
}

/**
 * The builders' corner by the Furnace: a trestle with a plank, a toolbox, a stack of planks and a
 * little hammer sign, drawn at its foot y like everything standing on the ground.
 */
export function drawWorkbench(g: Surface, x: number, y: number, time: number, night: number): void {
  g.save();
  g.translate(x, y);
  g.lineCap = 'round';
  // shadow
  g.fillStyle = 'rgba(20,35,55,0.22)';
  g.beginPath();
  g.ellipse(0, 4, 46, 9, 0, 0, TAU);
  g.fill();
  // stacked planks (right)
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? WOOD : '#c99766';
    rr(g, 14, -2 - i * 4.2, 26, 4.2, 1.2);
    g.fill();
    g.fillStyle = WOOD_D;
    g.fillRect(14, -2 - i * 4.2 + 3.2, 26, 1);
  }
  // trestle with a plank across (left)
  g.strokeStyle = '#6b4a2b';
  g.lineWidth = 2.6;
  for (const sx of [-34, -14]) {
    g.beginPath();
    g.moveTo(sx - 4, 3);
    g.lineTo(sx, -11);
    g.lineTo(sx + 4, 3);
    g.stroke();
  }
  g.fillStyle = WOOD;
  rr(g, -42, -14, 38, 4.6, 1.4);
  g.fill();
  g.fillStyle = WOOD_D;
  g.fillRect(-42, -10.6, 38, 1.2);
  // sawdust under the trestle
  g.fillStyle = 'rgba(236,206,150,0.55)';
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.arc(-30 + i * 4, 3 + (i % 2), 1.3, 0, TAU);
    g.fill();
  }
  // toolbox
  toolbox(g, -2, -6);
  // the sign: a post with a board and a hammer on it, swinging a little
  const sw = Math.sin(time * 1.3) * 0.05;
  g.strokeStyle = '#5a3d24';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(4, 2);
  g.lineTo(4, -34);
  g.stroke();
  g.save();
  g.translate(4, -34);
  g.rotate(sw);
  g.fillStyle = '#8a5a36';
  rr(g, -11, 2, 22, 13, 2.4);
  g.fill();
  g.strokeStyle = '#e9c27a';
  g.lineWidth = 1;
  g.beginPath();
  g.rect(-9.5, 3.5, 19, 10);
  g.stroke();
  hammer(g, -5, 12, -0.75, 0.75);
  g.restore();
  // a lantern on the post at night
  if (night > 0.05) {
    g.globalAlpha *= clamp(night * 1.6, 0, 1);
    const glow = g.createRadialGradient(4, -36, 1, 4, -36, 26);
    glow.addColorStop(0, 'rgba(255,200,110,0.55)');
    glow.addColorStop(1, 'rgba(255,170,80,0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(4, -36, 26, 0, TAU);
    g.fill();
    g.fillStyle = '#ffd98a';
    g.beginPath();
    g.arc(4, -36, 2.6, 0, TAU);
    g.fill();
  }
  g.restore();
}
