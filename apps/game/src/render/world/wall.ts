/**
 * The town wall: once the Palisade stands, a ring of sharpened logs runs round the whole town
 * (`TOWN_WALL`), through the Palisade's gate on the front side, with three small side gates and,
 * from level 5, watchtowers. Every piece stands on the ground, so it joins the y-sorted display
 * list; logs in front of the Chief turn see-through so the Chief never vanishes behind the wall.
 * Cosmetic: nothing collides with it.
 */
import { CITY_PLOTS } from '@thawline/content';
import { HX, HY, TOWN_WALL, clamp, wallPath, type WallPoint } from '@thawline/shared';
import type { Surface } from '../ctx';
import type { SpriteDef } from '../ctx';
import { tierSprite } from '../painters/tiers';
import { wallGrade, wallSprites } from '../painters/wall';
import { buildingScale } from '../../sim/tier';
import { drawFlame } from './actors';

/** Log spacing along the wall (world px). */
export const WALL_STEP = 13.5;
/** Half the opening of a side gate, along the wall (world px). */
const SIDE_GAP = 34;
/** Half the width of the Palisade's gate sprite, in its units (its log runs end there). */
const GATE_HALF = 97;
/** Watchtower spots round the wall (those near a gate or a building are left out). */
const TOWERS = 20;

export interface WallLog {
  readonly x: number;
  readonly y: number;
  /** Height variant. */
  readonly v: number;
  /** Index of the log before it along the wall (for the rail), or -1. */
  readonly prev: number;
  /** Stands where a watchtower goes (left out once towers are up). */
  readonly underTower: boolean;
}

export interface WallPiece {
  /** 0 log, 1 gate post, 2 watchtower */
  readonly k: 0 | 1 | 2;
  readonly i: number;
  readonly x: number;
  readonly y: number;
}

interface Opening {
  x: number;
  y: number;
}

/** The wall's fixed layout: logs, the posts of the side gates and the watchtower spots. */
export function wallLayout(): {
  logs: WallLog[];
  posts: Opening[];
  towers: Opening[];
  sideGates: Opening[];
} {
  const path = wallPath(WALL_STEP);
  const per = path.length * WALL_STEP;
  // the side gates: east, west, and the north side a little right of the Hero Hall
  const sideAt = (x: number, y: number): WallPoint =>
    path.reduce((a, p) => ((p.x - x) ** 2 + (p.y - y) ** 2 < (a.x - x) ** 2 + (a.y - y) ** 2 ? p : a));
  const side = [
    sideAt(HX + TOWN_WALL.rx, HY),
    sideAt(HX - TOWN_WALL.rx, HY),
    sideAt(HX + 200, HY - TOWN_WALL.ry),
  ];
  const along = (a: number, b: number): number => {
    const d = Math.abs(a - b) % per;
    return Math.min(d, per - d);
  };
  const inGap = (s: number): boolean => side.some((g) => along(s, g.s) < SIDE_GAP);
  // the gate of the Palisade is on the front side; towers keep clear of every gate
  const mainX = HX - 220;
  const mainY = HY + TOWN_WALL.ry;
  const towers: Opening[] = [];
  for (let k = 0; k < TOWERS; k++) {
    const p = path[Math.round(((k + 0.5) / TOWERS) * path.length) % path.length]!;
    const nearGate =
      side.some((g) => Math.hypot(p.x - g.x, p.y - g.y) < 230) || Math.hypot(p.x - mainX, p.y - mainY) < 260;
    // a tower beside a building would crowd it: keep clear of each plot's footprint and front
    const nearPlot = CITY_PLOTS.some(
      (q) =>
        q.kind !== 'palisade' &&
        Math.abs(p.x - (HX + q.dx)) < q.fw / 2 + 80 &&
        p.y - (HY + q.dy) > -150 &&
        p.y - (HY + q.dy) < 190,
    );
    if (!nearGate && !nearPlot) towers.push({ x: p.x, y: p.y });
  }
  const logs: WallLog[] = [];
  let last = -1;
  let lastS = -1e9;
  path.forEach((p, i) => {
    if (inGap(p.s)) {
      last = -1;
      return;
    }
    const prev = last >= 0 && p.s - lastS < WALL_STEP * 1.5 ? last : -1;
    const underTower = towers.some((t) => Math.hypot(p.x - t.x, p.y - t.y) < 24);
    logs.push({ x: p.x, y: p.y, v: (i * 7 + (i >> 2)) % 3, prev, underTower });
    last = logs.length - 1;
    lastS = p.s;
  });
  // the loop closes: the first log's rail runs from the last one
  if (logs.length > 1 && !inGap(0) && !inGap(per - WALL_STEP)) {
    const first = logs[0]!;
    logs[0] = { ...first, prev: logs.length - 1 };
  }
  const posts: Opening[] = [];
  for (const g of side)
    for (const d of [-SIDE_GAP, SIDE_GAP]) {
      const p = path[Math.round(((((g.s + d) % per) + per) % per) / WALL_STEP) % path.length]!;
      posts.push({ x: p.x, y: p.y });
    }
  return { logs, posts, towers, sideGates: side.map((g) => ({ x: g.x, y: g.y })) };
}

export class TownWall {
  private L: ReturnType<typeof wallLayout> | null = null;
  /** One piece per log, gate post and tower, made once and handed out every frame. */
  private P: { logs: WallPiece[]; posts: WallPiece[]; towers: WallPiece[] } | null = null;
  private readonly pieces: WallPiece[] = [];
  on = false;
  grade = 0;
  sc = 1;
  /** The Palisade's level: the wall is painted its colour, like the gate. */
  lvl = 1;
  private gx = 0;
  private gy = 0;
  private px = 0;
  private py = 0;

  private get layout(): ReturnType<typeof wallLayout> {
    return (this.L ??= wallLayout());
  }

  private get all(): { logs: WallPiece[]; posts: WallPiece[]; towers: WallPiece[] } {
    if (this.P) return this.P;
    const L = this.layout;
    const make = (k: 0 | 1 | 2, list: readonly { x: number; y: number }[]): WallPiece[] =>
      list.map((o, i) => ({ k, i, x: o.x, y: o.y }));
    return (this.P = { logs: make(0, L.logs), posts: make(1, L.posts), towers: make(2, L.towers) });
  }

  /** Follows the Palisade (null: not built yet) and where the Chief stands. */
  update(b: { built: boolean; lvl: number; x: number; y: number } | undefined, px: number, py: number): void {
    this.on = !!b?.built;
    if (!b || !this.on) return;
    this.grade = wallGrade(b.lvl);
    this.sc = buildingScale('palisade', b.lvl);
    this.lvl = b.lvl;
    this.gx = b.x;
    this.gy = b.y;
    this.px = px;
    this.py = py;
  }

  /** Whether a log is left out: under the gate sprite, or where a watchtower stands. */
  private hidden(l: WallLog): boolean {
    if (l.underTower && this.grade >= 2) return true;
    return Math.abs(l.x - this.gx) < GATE_HALF * this.sc + 2 && Math.abs(l.y - this.gy) < 50;
  }

  /** The pieces in view, for the display list. */
  visible(vis: (x: number, y: number, m: number) => boolean): readonly WallPiece[] {
    const out = this.pieces;
    out.length = 0;
    if (!this.on) return out;
    const A = this.all;
    const logs = this.layout.logs;
    for (const p of A.logs) if (vis(p.x, p.y, 90) && !this.hidden(logs[p.i]!)) out.push(p);
    for (const p of A.posts) if (vis(p.x, p.y, 120)) out.push(p);
    if (this.grade >= 2) for (const p of A.towers) if (vis(p.x, p.y, 220)) out.push(p);
    return out;
  }

  /** See-through when standing in front of the Chief (`w` half wide, `h` tall, world px). */
  private seeThrough(x: number, y: number, w: number, h: number): number {
    const dy = y - this.py;
    if (dy < -4 || dy > h) return 1;
    return 0.3 + 0.7 * clamp((Math.abs(x - this.px) - w * 0.4) / (w * 0.6), 0, 1);
  }

  draw(g: Surface, p: WallPiece, time: number, night: number): void {
    const S = wallSprites();
    const sc = this.sc;
    const gr = this.grade;
    if (p.k === 0) {
      const L = this.layout.logs;
      const l = L[p.i]!;
      const a = this.seeThrough(l.x, l.y, 22, 70 * sc);
      const back = l.y < HY; // the inner face (rails in front) on the far side
      const pv = l.prev >= 0 ? L[l.prev]! : null;
      if (pv && !back && !this.hidden(pv)) this.rails(g, pv, l, a);
      g.sprite(this.paint(S.logs[gr]![l.v]!), l.x, l.y, sc, false, a);
      if (pv && back && !this.hidden(pv)) this.rails(g, pv, l, a);
      return;
    }
    if (p.k === 1) {
      const a = this.seeThrough(p.x, p.y, 30, 100 * sc);
      g.sprite(this.paint(S.gatePost[gr]!), p.x, p.y, sc, false, a);
      if (gr >= 1) drawFlame(g, p.x, p.y - 72 * sc, 0.55 + 0.25 * night, time);
      return;
    }
    const a = this.seeThrough(p.x, p.y, 70, 170 * sc);
    g.sprite(this.paint(S.tower[gr]!), p.x, p.y, sc, false, a);
    if (gr < 3) drawFlame(g, p.x, p.y - 122 * sc, 0.6 + 0.3 * night, time);
  }

  /** A wall piece in the Palisade level's colour (painted once per level, then cached). */
  private paint(sp: SpriteDef): SpriteDef {
    return tierSprite(sp, 0, false, this.lvl);
  }

  private rails(g: Surface, a: WallLog, b: WallLog, alpha: number): void {
    const S = wallSprites();
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) return;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    for (const h of [36, 18]) {
      g.save();
      g.translate(a.x, a.y - h * this.sc);
      g.rotate(ang);
      g.scale(len / S.rail.w, this.sc * 0.8);
      g.sprite(this.paint(S.rail), 0, 0, 1, false, alpha);
      g.restore();
    }
  }

  /** A soft trodden band under the wall, on the ground layer. */
  drawGround(g: Surface): void {
    if (!this.on) return;
    const L = this.layout.logs;
    g.save();
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(52,38,26,0.2)';
    g.lineWidth = 18 * this.sc;
    g.beginPath();
    let open = false;
    for (const l of L) {
      if (l.prev < 0 || !open) {
        g.moveTo(l.x, l.y);
        open = true;
      } else g.lineTo(l.x, l.y);
    }
    const first = L[0];
    if (first && first.prev === L.length - 1) g.lineTo(first.x, first.y);
    g.stroke();
    g.restore();
  }

  /** Torches and braziers that light up at night. */
  lights(
    push: (x: number, y: number, r: number) => void,
    vis: (x: number, y: number, m: number) => boolean,
  ): void {
    if (!this.on) return;
    const L = this.layout;
    const sc = this.sc;
    if (this.grade >= 1) for (const p of L.posts) if (vis(p.x, p.y, 200)) push(p.x, p.y - 72 * sc, 90);
    if (this.grade === 2) for (const t of L.towers) if (vis(t.x, t.y, 260)) push(t.x, t.y - 122 * sc, 130);
  }
}
