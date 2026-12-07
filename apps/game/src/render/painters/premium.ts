/**
 * The finishing pass every building sprite gets once at boot, on top of its painted shapes, so the
 * whole town reads as one lit, solid set:
 *
 * - light from the upper left: a warm wash on the lit side, a cool shade on the far side;
 * - a lit rim along the upper-left edge of the silhouette and a shaded one along the lower right;
 * - contact shade where the walls meet the ground;
 * - snow with volume: its lower edges take a soft blue shade, its top a bright lip;
 * - lit windows and fires spill a warm glow onto the walls around them;
 * - a fine grain over the surfaces, so the flat fills read as material;
 * - a soft dark outline that keeps every building crisp against the snow.
 *
 * It works on the sprite's own pixels (device pixels, supersampled) in two passes over one
 * buffer, with no extra canvases, and keeps the sprite's size and anchor. Semi-transparent ground
 * shadows are left out of the rim and outline.
 */
import { densityOf, type SpriteDef } from '../ctx';

export interface FinishOptions {
  /** Outline strength 0..1 (default 1). */
  outline?: number;
  /** Warm glow from lit windows and fires 0..1 (default 1). */
  glow?: number;
}

/** Deterministic per-pixel noise in −1..1. */
const hash = (x: number, y: number): number => {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (((n ^ (n >>> 16)) >>> 0) / 4294967295) * 2 - 1;
};

/** Blend `col` over the pixel at `i` with alpha `a` (0..1), keeping the pixel's own alpha. */
function atop(d: Uint8ClampedArray, i: number, r: number, g: number, b: number, a: number): void {
  if (a <= 0) return;
  const k = 1 - a;
  d[i] = d[i]! * k + r * a;
  d[i + 1] = d[i + 1]! * k + g * a;
  d[i + 2] = d[i + 2]! * k + b * a;
}

/** Give a painted building sprite its finish (in place). Returns the same sprite. */
export function finishBuilding(sp: SpriteDef, o: FinishOptions = {}): SpriteDef {
  const c = sp.c;
  const W = c.width;
  const H = c.height;
  if (W < 4 || H < 4) return sp;
  const g = c.getContext('2d')!;
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const N = W * H;
  const px = densityOf(sp); // one logical pixel in device pixels

  // ---- pass 1: grain, a touch of vibrance, and the masks the rest needs
  const solid = new Uint8Array(N); // the body: ground shadows (low alpha) stay out
  const snow = new Uint8Array(N);
  // lit windows and fires, averaged into coarse cells for a soft glow
  const cell = 7 * px;
  const gw = Math.max(1, Math.round(W / cell));
  const gh = Math.max(1, Math.round(H / cell));
  const gR = new Float32Array(gw * gh);
  const gG = new Float32Array(gw * gh);
  const gB = new Float32Array(gw * gh);
  const gA = new Float32Array(gw * gh);
  const glowK = o.glow ?? 1;
  let glowN = 0;
  for (let y = 0; y < H; y++) {
    const cy = Math.min(gh - 1, ((y * gh) / H) | 0);
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const i = p * 4;
      const a = d[i + 3]!;
      if (a < 8) continue;
      let r = d[i]!;
      let gg = d[i + 1]!;
      let b = d[i + 2]!;
      const mx = Math.max(r, gg, b);
      const mn = Math.min(r, gg, b);
      const isSnow = mn > 222 && mx - mn < 34 && b >= r - 4;
      const isGlow = r > 228 && gg > 140 && b < 170 && r - b > 80;
      const sa = Math.max(0, Math.min(255, (a - 110) * 2.2));
      solid[p] = sa;
      if (isSnow && a > 140) snow[p] = a;
      if (isGlow && a > 140 && glowK > 0) {
        const q = cy * gw + Math.min(gw - 1, ((x * gw) / W) | 0);
        gR[q] = gR[q]! + r;
        gG[q] = gG[q]! + gg;
        gB[q] = gB[q]! + Math.max(40, b);
        gA[q] = gA[q]! + 1;
        glowN++;
      }
      if (sa > 0 && !isGlow) {
        const l = (r + gg + b) / 3;
        r = l + (r - l) * 1.16;
        gg = l + (gg - l) * 1.16;
        b = l + (b - l) * 1.16;
        const n = hash(x, y) * (isSnow ? 3 : 6) + hash(x >> 2, y >> 1) * (isSnow ? 2 : 4);
        d[i] = r + n;
        d[i + 1] = gg + n;
        d[i + 2] = b + n;
      }
    }
  }
  // each glow cell: its average colour, and its coverage (twice over, for a fuller spill)
  if (glowN > 0) {
    const area = (W / gw) * (H / gh);
    for (let q = 0; q < gA.length; q++) {
      const n = gA[q]!;
      if (n === 0) continue;
      gR[q] = gR[q]! / n;
      gG[q] = gG[q]! / n;
      gB[q] = gB[q]! / n;
      const cov = Math.min(1, n / area);
      gA[q] = 1 - (1 - cov) * (1 - cov);
    }
  }

  // ---- pass 2: light, contact shade, snow volume, rims, glow, then the outline behind it all
  const lx = W * 0.9;
  const ly = H;
  const ll = lx * lx + ly * ly;
  const foot = sp.ay * px;
  const aoTop = foot - sp.ay * px * 0.24;
  const aoEnd = foot + 2 * px;
  const s6 = 3 * px;
  const s2 = Math.round(1.2 * px);
  const rs = Math.round(1.3 * px);
  const ol = o.outline ?? 1;
  const olA = 0.62 * ol;
  // the outline reaches 1.1 logical px: the offsets of a small disc
  const rr = 1.1 * px;
  const disc: number[] = [];
  const R = Math.ceil(rr);
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) if ((dx || dy) && dx * dx + dy * dy <= rr * rr + 0.01) disc.push(dx, dy);
  const mask = (m: Uint8Array, x: number, y: number): number =>
    x < 0 || y < 0 || x >= W || y >= H ? 0 : m[y * W + x]!;

  for (let y = 0; y < H; y++) {
    const ao = y >= aoTop && y < aoEnd ? 0.3 * Math.min(1, (y - aoTop) / (foot - aoTop)) : 0;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const i = p * 4;
      const a0 = d[i + 3]!;
      if (a0 > 0) {
        // light from the upper left (warm), shade towards the lower right (cool)
        const t = ((x + 0.5) * lx + (y + 0.5) * ly) / ll;
        if (t < 0.45) atop(d, i, 255, 238, 208, 0.16 * (1 - t / 0.45));
        else if (t > 0.62) atop(d, i, 14, 26, 56, 0.22 * Math.min(1, (t - 0.62) / 0.38));
        if (ao > 0) atop(d, i, 12, 20, 38, ao);
        // snow: a cool shade along its lower edges, a bright lip along the top
        const sn = snow[p]!;
        if (sn > 0) {
          const k = sn / 255;
          atop(d, i, 132, 174, 222, 0.55 * k * (1 - mask(snow, x, y + s6) / 255));
          atop(d, i, 110, 150, 205, 0.35 * k * (1 - mask(snow, x, y + s2) / 255));
          atop(d, i, 255, 255, 255, 0.9 * k * (1 - mask(snow, x, y - s2) / 255));
        }
        // rims: lit upper left, shaded lower right
        const so = solid[p]!;
        if (so > 0) {
          const k = so / 255;
          atop(d, i, 255, 246, 226, 0.42 * k * (1 - mask(solid, x - rs, y - rs) / 255));
          atop(d, i, 8, 16, 36, 0.34 * k * (1 - mask(solid, x + rs, y + rs) / 255));
          // warm glow spilling onto the walls (bilinear between the coarse cells)
          if (glowN > 0) {
            const u = Math.max(0, Math.min(gw - 1, ((x + 0.5) * gw) / W - 0.5));
            const v = Math.max(0, Math.min(gh - 1, ((y + 0.5) * gh) / H - 0.5));
            const u0 = u | 0;
            const v0 = v | 0;
            const u1 = Math.min(gw - 1, u0 + 1);
            const v1 = Math.min(gh - 1, v0 + 1);
            const fu = u - u0;
            const fv = v - v0;
            const q0 = v0 * gw + u0;
            const q1 = v0 * gw + u1;
            const q2 = v1 * gw + u0;
            const q3 = v1 * gw + u1;
            // premultiplied: each cell's colour weighted by its coverage and its bilinear share
            const a0w = gA[q0]! * (1 - fu) * (1 - fv);
            const a1w = gA[q1]! * fu * (1 - fv);
            const a2w = gA[q2]! * (1 - fu) * fv;
            const a3w = gA[q3]! * fu * fv;
            const ga = a0w + a1w + a2w + a3w;
            if (ga > 0) {
              const gr = gR[q0]! * a0w + gR[q1]! * a1w + gR[q2]! * a2w + gR[q3]! * a3w;
              const gg = gG[q0]! * a0w + gG[q1]! * a1w + gG[q2]! * a2w + gG[q3]! * a3w;
              const gb = gB[q0]! * a0w + gB[q1]! * a1w + gB[q2]! * a2w + gB[q3]! * a3w;
              const add = 0.55 * glowK * k;
              const a = a0 / 255;
              d[i] = d[i]! + (gr * add) / a;
              d[i + 1] = d[i + 1]! + (gg * add) / a;
              d[i + 2] = d[i + 2]! + (gb * add) / a;
            }
          }
        }
      }
      // the outline, behind the silhouette
      if (olA > 0 && a0 < 250) {
        let m = solid[p]!;
        for (let k = 0; k < disc.length && m < 255; k += 2) {
          const v = mask(solid, x + disc[k]!, y + disc[k + 1]!);
          if (v > m) m = v;
        }
        if (m > 0) {
          const ao2 = (m / 255) * olA;
          const a = a0 / 255;
          const an = a + ao2 * (1 - a);
          const wo = (ao2 * (1 - a)) / an;
          const wd = a / an;
          d[i] = d[i]! * wd + 16 * wo;
          d[i + 1] = d[i + 1]! * wd + 22 * wo;
          d[i + 2] = d[i + 2]! * wd + 38 * wo;
          d[i + 3] = an * 255;
        }
      }
    }
  }
  g.putImageData(img, 0, 0);
  return sp;
}
