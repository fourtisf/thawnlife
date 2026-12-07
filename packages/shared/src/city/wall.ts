/**
 * The town wall the Palisade raises: a rounded square (a superellipse `|x/rx|^n + |y/ry|^n = 1`)
 * around the Furnace, wide enough to hold every plot. The Palisade's plot is its main gate, on the
 * wall's front (south) side. Cosmetic: nothing walks into it.
 */
import { HX, HY } from './grid';

export const TOWN_WALL = { rx: 860, ry: 790, n: 3 } as const;

const spow = (v: number, p: number): number => Math.sign(v) * Math.pow(Math.abs(v), p);

/** Where the wall's front (south) side runs at `dx` from the Furnace (offset from the Furnace). */
export function wallFrontDy(dx: number): number {
  const { rx, ry, n } = TOWN_WALL;
  const u = Math.min(1, Math.abs(dx) / rx);
  return ry * Math.pow(1 - Math.pow(u, n), 1 / n);
}

/** How far out a point is: below 1 inside the wall, 1 on it. Offsets from the Furnace. */
export function wallReach(dx: number, dy: number): number {
  const { rx, ry, n } = TOWN_WALL;
  return Math.pow(Math.pow(Math.abs(dx) / rx, n) + Math.pow(Math.abs(dy) / ry, n), 1 / n);
}

export interface WallPoint {
  x: number;
  y: number;
  /** Distance along the wall from its east point, clockwise on screen. */
  s: number;
}

/** Points along the wall `step` apart (world px), starting at its east point, clockwise on screen. */
export function wallPath(step: number): WallPoint[] {
  const { rx, ry, n } = TOWN_WALL;
  const fine = 4096;
  const xs = new Float64Array(fine + 1);
  const ys = new Float64Array(fine + 1);
  for (let i = 0; i <= fine; i++) {
    const a = (i / fine) * Math.PI * 2;
    xs[i] = HX + rx * spow(Math.cos(a), 2 / n);
    ys[i] = HY + ry * spow(Math.sin(a), 2 / n);
  }
  const out: WallPoint[] = [{ x: xs[0]!, y: ys[0]!, s: 0 }];
  let run = 0;
  let next = step;
  for (let i = 1; i <= fine; i++) {
    const seg = Math.hypot(xs[i]! - xs[i - 1]!, ys[i]! - ys[i - 1]!);
    while (run + seg >= next) {
      const t = (next - run) / seg;
      out.push({
        x: xs[i - 1]! + (xs[i]! - xs[i - 1]!) * t,
        y: ys[i - 1]! + (ys[i]! - ys[i - 1]!) * t,
        s: next,
      });
      next += step;
    }
    run += seg;
  }
  // the loop closes on the first point
  if (out.length > 1 && run - out[out.length - 1]!.s < step * 0.5) out.pop();
  return out;
}
