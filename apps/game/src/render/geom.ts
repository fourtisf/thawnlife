/**
 * Pure helpers behind `Pen`: canvas-semantics affine matrices, path flattening and CSS colour
 * parsing. Kept DOM/Pixi-free so they can be unit-tested in Node.
 */

/** Affine matrix in canvas order: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Mat = [a: number, b: number, c: number, d: number, e: number, f: number];

export const identity = (): Mat => [1, 0, 0, 1, 0, 0];

export function matTranslate(m: Mat, x: number, y: number): void {
  m[4] += m[0] * x + m[2] * y;
  m[5] += m[1] * x + m[3] * y;
}
export function matScale(m: Mat, sx: number, sy: number): void {
  m[0] *= sx;
  m[1] *= sx;
  m[2] *= sy;
  m[3] *= sy;
}
export function matRotate(m: Mat, r: number): void {
  const c = Math.cos(r);
  const s = Math.sin(r);
  const [a, b, cc, d] = m;
  m[0] = a * c + cc * s;
  m[1] = b * c + d * s;
  m[2] = -a * s + cc * c;
  m[3] = -b * s + d * c;
}
/** m = m · [a b c d e f] (canvas `transform`). */
export function matMul(m: Mat, a: number, b: number, c: number, d: number, e: number, f: number): void {
  const [ma, mb, mc, md, me, mf] = m;
  m[0] = ma * a + mc * b;
  m[1] = mb * a + md * b;
  m[2] = ma * c + mc * d;
  m[3] = mb * c + md * d;
  m[4] = ma * e + mc * f + me;
  m[5] = mb * e + md * f + mf;
}
/** Average linear scale of a matrix (for stroke widths, segment counts). */
export const matScaleOf = (m: Mat): number => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 0;

const TAU = Math.PI * 2;

/** Number of segments to flatten an arc of `sweep` radians at on-screen radius `r`. */
export const arcSegments = (sweep: number, r: number): number =>
  Math.max(3, Math.min(72, Math.ceil((Math.abs(sweep) * Math.max(r, 0.5)) / 3.2)));

/** Canvas `arc()` sweep: returns [start, sweep]. */
export function arcSweep(a0: number, a1: number, ccw: boolean): [number, number] {
  let d = a1 - a0;
  if (!ccw) {
    if (d >= TAU) d = TAU;
    else if (d < 0) d = (d % TAU) + TAU;
    if (d === TAU) return [a0, TAU];
  } else {
    if (-d >= TAU) d = -TAU;
    else if (d > 0) d = (d % TAU) - TAU;
  }
  return [a0, d];
}

/** Parsed colour cache: CSS string → [0xRRGGBB, alpha]. */
const COLORS = new Map<string, [number, number]>();
const NAMED: Record<string, [number, number]> = {
  white: [0xffffff, 1],
  black: [0x000000, 1],
  transparent: [0x000000, 0],
  red: [0xff0000, 1],
};

export function parseColor(s: string): [number, number] {
  const hit = COLORS.get(s);
  if (hit) return hit;
  let out: [number, number] = [0xffffff, 1];
  const t = s.trim().toLowerCase();
  if (t[0] === '#') {
    const h = t.slice(1);
    if (h.length === 3 || h.length === 4) {
      const r = parseInt(h[0]! + h[0]!, 16);
      const g = parseInt(h[1]! + h[1]!, 16);
      const b = parseInt(h[2]! + h[2]!, 16);
      const a = h.length === 4 ? parseInt(h[3]! + h[3]!, 16) / 255 : 1;
      out = [(r << 16) | (g << 8) | b, a];
    } else if (h.length === 6 || h.length === 8) {
      out = [parseInt(h.slice(0, 6), 16), h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
    }
  } else if (t.startsWith('rgb')) {
    const nums = t
      .slice(t.indexOf('(') + 1, t.lastIndexOf(')'))
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    const [r = 255, g = 255, b = 255, a = 1] = nums;
    const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    out = [(c(r) << 16) | (c(g) << 8) | c(b), Math.max(0, Math.min(1, a))];
  } else if (NAMED[t]) out = NAMED[t];
  if (COLORS.size > 4096) COLORS.clear();
  COLORS.set(s, out);
  return out;
}

/** Split a polyline into dash segments (canvas `setLineDash` + `lineDashOffset`). */
export function dashPolyline(pts: number[], closed: boolean, dash: number[], offset: number): number[][] {
  const seq = closed && pts.length >= 4 ? [...pts, pts[0]!, pts[1]!] : pts;
  const total = dash.reduce((a, b) => a + b, 0);
  if (total <= 0 || seq.length < 4) return [seq];
  // Position within the dash pattern at the start of the path.
  let phase = ((offset % total) + total) % total;
  let di = 0;
  while (phase >= dash[di]!) {
    phase -= dash[di]!;
    di = (di + 1) % dash.length;
  }
  let left = dash[di]! - phase;
  let on = di % 2 === 0;
  const out: number[][] = [];
  let cur: number[] | null = on ? [seq[0]!, seq[1]!] : null;
  for (let i = 2; i < seq.length; i += 2) {
    let x0 = seq[i - 2]!;
    let y0 = seq[i - 1]!;
    const x1 = seq[i]!;
    const y1 = seq[i + 1]!;
    let segLen = Math.hypot(x1 - x0, y1 - y0);
    while (segLen > 0) {
      if (segLen <= left) {
        left -= segLen;
        if (cur) cur.push(x1, y1);
        segLen = 0;
      } else {
        const t = left / segLen;
        const mx = x0 + (x1 - x0) * t;
        const my = y0 + (y1 - y0) * t;
        if (on && cur) {
          cur.push(mx, my);
          out.push(cur);
          cur = null;
        } else cur = [mx, my];
        on = !on;
        segLen -= left;
        x0 = mx;
        y0 = my;
        di = (di + 1) % dash.length;
        left = dash[di]!;
      }
    }
  }
  if (cur && cur.length >= 4) out.push(cur);
  return out;
}
