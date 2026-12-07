/**
 * A painting kit for the town's buildings, seen in three-quarter view: the front faces the camera,
 * the right side recedes up and to the right (`DEPTH`), the light comes from the upper left.
 *
 * Volumes (`gableHouse`, `longHouse`) are built from faces; each face takes a material (round logs,
 * boards, stone, plaster) and each roof a covering (shingles, thatch, metal) under a thick cap of
 * snow with icicles. Props (windows, doors, chimneys, lanterns, crates, barrels, wood piles, drifts)
 * finish them. Every painter here draws into a sprite canvas once at boot; any variation comes from
 * a seeded random, so a sprite is the same on every boot.
 */
type G = CanvasRenderingContext2D;
export type Pt = readonly [number, number];
/** A face: bottom-left, bottom-right, top-right, top-left. */
export type Quad = readonly [Pt, Pt, Pt, Pt];

export const TAU = Math.PI * 2;
/** Screen offset of one unit of depth (back and to the right). */
export const DEPTH = { x: 0.62, y: -0.5 } as const;

// ------------------------------------------------------------------ colour and random

const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
/** "#rrggbb" or "rgb(r,g,b)" → [r, g, b]. */
const parse = (col: string): [number, number, number] => {
  if (col[0] === '#') {
    const n = parseInt(col.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = col.match(/[\d.]+/g) ?? ['0', '0', '0'];
  return [Number(m[0]), Number(m[1]), Number(m[2])];
};
/** Lighten (k > 0, toward white) or darken (k < 0, toward black) a "#rrggbb" colour. */
export function shade(hex: string, k: number): string {
  const [r, g, b] = parse(hex);
  const f = (c: number) => (k >= 0 ? c + (255 - c) * k : c * (1 + k));
  return `rgb(${clamp255(f(r))},${clamp255(f(g))},${clamp255(f(b))})`;
}
export function rgba(hex: string, a: number): string {
  const [r, g, b] = parse(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** A small seeded random (mulberry32). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ geometry

export const add = (p: Pt, dx: number, dy: number): Pt => [p[0] + dx, p[1] + dy];
export const lerpPt = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const back = (p: Pt, d: number): Pt => [p[0] + d * DEPTH.x, p[1] + d * DEPTH.y];

export function path(g: G, pts: readonly Pt[]): void {
  g.beginPath();
  g.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i]![0], pts[i]![1]);
  g.closePath();
}
export function fillPath(g: G, pts: readonly Pt[], fill: string | CanvasGradient): void {
  path(g, pts);
  g.fillStyle = fill;
  g.fill();
}
/** Run `fn` clipped to a polygon. */
export function clipTo(g: G, pts: readonly Pt[], fn: () => void): void {
  g.save();
  path(g, pts);
  g.clip();
  fn();
  g.restore();
}
const rectQuad = (x: number, y: number, w: number, h: number): Quad => [
  [x, y + h],
  [x + w, y + h],
  [x + w, y],
  [x, y],
];

// ------------------------------------------------------------------ ground

/** A soft ground shadow, darker at its heart, cast a little to the lower right. */
export function groundShadow(g: G, cx: number, b: number, rx: number, ry: number, a = 0.34): void {
  g.save();
  g.translate(cx + rx * 0.06, b + ry * 0.12);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
  gr.addColorStop(0, `rgba(18,30,52,${a})`);
  gr.addColorStop(0.7, `rgba(18,30,52,${a * 0.6})`);
  gr.addColorStop(1, 'rgba(18,30,52,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, rx, 0, TAU);
  g.fill();
  g.restore();
}

/** A soft drift of snow against a wall's foot, from x0 to x1. */
export function drift(g: G, x0: number, x1: number, b: number, h: number, seed = 1): void {
  const r = rng(seed);
  const w = x1 - x0;
  g.beginPath();
  g.moveTo(x0 - 4, b + 1);
  const n = Math.max(2, Math.round(w / 18));
  for (let k = 0; k <= n; k++) {
    const x = x0 + (w * k) / n;
    const hh = h * (0.55 + 0.45 * r()) * (k === 0 || k === n ? 0.5 : 1);
    g.quadraticCurveTo(x - w / n / 2, b - hh * 1.25, x, b - hh * 0.4);
  }
  g.lineTo(x1 + 4, b + 1);
  g.closePath();
  const sg = g.createLinearGradient(0, b - h * 1.3, 0, b + 1);
  sg.addColorStop(0, '#ffffff');
  sg.addColorStop(1, '#d4e3f1');
  g.fillStyle = sg;
  g.fill();
}

// ------------------------------------------------------------------ materials

/**
 * Round logs across a face. Each log is a strip from the bottom edge to the top edge with a
 * rounded light-to-dark shade, a dark seam under it, and grain.
 */
export function logs(g: G, q: Quad, n: number, col: string, seed = 7): void {
  const [bl, br, tr, tl] = q;
  const r = rng(seed);
  clipTo(g, q, () => {
    for (let k = 0; k < n; k++) {
      const t0 = k / n;
      const t1 = (k + 1) / n;
      const a0 = lerpPt(bl, tl, t0);
      const b0 = lerpPt(br, tr, t0);
      const a1 = lerpPt(bl, tl, t1);
      const b1 = lerpPt(br, tr, t1);
      const tone = (r() - 0.5) * 0.12;
      const mx = (a0[0] + b1[0]) / 2;
      const gr = g.createLinearGradient(mx, (a0[1] + b0[1]) / 2, mx, (a1[1] + b1[1]) / 2);
      gr.addColorStop(0, shade(col, -0.42 + tone));
      gr.addColorStop(0.22, shade(col, -0.05 + tone));
      gr.addColorStop(0.55, shade(col, 0.16 + tone));
      gr.addColorStop(1, shade(col, -0.28 + tone));
      fillPath(g, [a0, b0, b1, a1], gr);
      // grain: a couple of short streaks along the log
      g.strokeStyle = rgba('#2a160a', 0.22);
      g.lineWidth = 0.7;
      for (let s = 0; s < 3; s++) {
        const u = r();
        const v = 0.35 + r() * 0.4;
        const p = lerpPt(lerpPt(a0, b0, u), lerpPt(a1, b1, u), v);
        const len = 6 + r() * 12;
        const dir = [
          (b0[0] - a0[0]) / Math.hypot(b0[0] - a0[0], b0[1] - a0[1]),
          (b0[1] - a0[1]) / Math.hypot(b0[0] - a0[0], b0[1] - a0[1]),
        ];
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(p[0] + dir[0]! * len, p[1] + dir[1]! * len);
        g.stroke();
      }
    }
  });
}

/** Round log ends stacked up a corner, from y0 (bottom) up to y1, `n` of them. */
export function logEnds(g: G, x: number, y0: number, y1: number, n: number, col: string): void {
  const step = (y0 - y1) / n;
  const rad = step * 0.56;
  for (let k = 0; k < n; k++) {
    const y = y0 - step * (k + 0.5);
    const gr = g.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 0, x, y, rad);
    gr.addColorStop(0, shade(col, 0.45));
    gr.addColorStop(0.75, shade(col, 0.15));
    gr.addColorStop(1, shade(col, -0.35));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, rad, 0, TAU);
    g.fill();
    g.strokeStyle = rgba('#5a3519', 0.45);
    g.lineWidth = 0.6;
    g.beginPath();
    g.arc(x, y, rad * 0.55, 0, TAU);
    g.stroke();
    g.beginPath();
    g.arc(x, y, rad * 0.22, 0, TAU);
    g.stroke();
  }
}

/** Upright boards across a face, each its own tone, with dark gaps and a nail at top and bottom. */
export function boards(g: G, q: Quad, n: number, col: string, seed = 3): void {
  const [bl, br, tr, tl] = q;
  const r = rng(seed);
  clipTo(g, q, () => {
    for (let k = 0; k < n; k++) {
      const t0 = k / n;
      const t1 = (k + 1) / n;
      const p = [lerpPt(bl, br, t0), lerpPt(bl, br, t1), lerpPt(tl, tr, t1), lerpPt(tl, tr, t0)] as const;
      const tone = (r() - 0.5) * 0.16;
      const gr = g.createLinearGradient(0, p[3][1], 0, p[0][1]);
      gr.addColorStop(0, shade(col, 0.1 + tone));
      gr.addColorStop(1, shade(col, -0.22 + tone));
      fillPath(g, p, gr);
      g.strokeStyle = rgba('#24140a', 0.5);
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(p[0][0], p[0][1]);
      g.lineTo(p[3][0], p[3][1]);
      g.stroke();
      // a lit edge on the left of each board
      g.strokeStyle = rgba('#ffffff', 0.12);
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(p[0][0] + 1, p[0][1]);
      g.lineTo(p[3][0] + 1, p[3][1]);
      g.stroke();
    }
  });
}

/** Stone blocks in rows, each block shaded and lit on its upper edge, with mortar between. */
export function stones(g: G, q: Quad, rows: number, col: string, seed = 11): void {
  const [bl, br, tr, tl] = q;
  const r = rng(seed);
  clipTo(g, q, () => {
    fillPath(g, q, shade(col, -0.45));
    for (let k = 0; k < rows; k++) {
      const t0 = k / rows;
      const t1 = (k + 1) / rows;
      let u = k % 2 ? -0.06 : 0;
      while (u < 1) {
        const w = 0.12 + r() * 0.12;
        const u1 = Math.min(1, u + w);
        const p0 = lerpPt(lerpPt(bl, br, Math.max(0, u)), lerpPt(tl, tr, Math.max(0, u)), t0);
        const p1 = lerpPt(lerpPt(bl, br, u1), lerpPt(tl, tr, u1), t0);
        const p2 = lerpPt(lerpPt(bl, br, u1), lerpPt(tl, tr, u1), t1);
        const p3 = lerpPt(lerpPt(bl, br, Math.max(0, u)), lerpPt(tl, tr, Math.max(0, u)), t1);
        const inset = 0.7;
        const tone = (r() - 0.5) * 0.18;
        const cx = (p0[0] + p2[0]) / 2;
        const gr = g.createLinearGradient(cx, p3[1], cx, p0[1]);
        gr.addColorStop(0, shade(col, 0.16 + tone));
        gr.addColorStop(1, shade(col, -0.16 + tone));
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(p0[0] + inset, p0[1] - inset);
        g.lineTo(p1[0] - inset, p1[1] - inset);
        g.lineTo(p2[0] - inset, p2[1] + inset);
        g.lineTo(p3[0] + inset, p3[1] + inset);
        g.closePath();
        g.fill();
        g.strokeStyle = rgba('#ffffff', 0.22);
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(p3[0] + inset, p3[1] + inset + 0.4);
        g.lineTo(p2[0] - inset, p2[1] + inset + 0.4);
        g.stroke();
        u = u1;
      }
    }
  });
}

/** Smooth plaster or canvas, shaded top to bottom, with faint streaks. */
export function plaster(g: G, q: Quad, col: string, seed = 5): void {
  const r = rng(seed);
  const top = Math.min(q[2][1], q[3][1]);
  const bot = Math.max(q[0][1], q[1][1]);
  const gr = g.createLinearGradient(0, top, 0, bot);
  gr.addColorStop(0, shade(col, 0.12));
  gr.addColorStop(1, shade(col, -0.12));
  fillPath(g, q, gr);
  clipTo(g, q, () => {
    g.strokeStyle = rgba('#5b6b7c', 0.08);
    g.lineWidth = 1;
    for (let k = 0; k < 8; k++) {
      const u = r();
      const a = lerpPt(q[0], q[1], u);
      const b = lerpPt(q[3], q[2], u);
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
    }
  });
}

/** A face in shadow: darken whatever was painted on it. */
export function shadeFace(g: G, q: Quad, a: number): void {
  fillPath(g, q, `rgba(16,24,44,${a})`);
}

// ------------------------------------------------------------------ roofs

export type RoofKind = 'shingle' | 'thatch' | 'metal' | 'slate';

/**
 * A roof plane: `q` is eave-left, eave-right, ridge-right, ridge-left. Rows run along the eave and
 * are painted from the ridge down, so each lower row overlaps the one above it.
 */
export function roofPlane(g: G, q: Quad, kind: RoofKind, col: string, rows: number, seed = 9, lit = 0): void {
  const [el, er, rr, rl] = q;
  const r = rng(seed);
  clipTo(g, q, () => {
    fillPath(g, q, shade(col, -0.35 + lit));
    for (let k = rows - 1; k >= 0; k--) {
      const t0 = k / rows; // bottom of the row (0 = eave)
      const t1 = (k + 1.15) / rows;
      const a0 = lerpPt(el, rl, t0);
      const b0 = lerpPt(er, rr, t0);
      const a1 = lerpPt(el, rl, Math.min(1, t1));
      const b1 = lerpPt(er, rr, Math.min(1, t1));
      const mid = lerpPt(a0, b0, 0.5);
      const midT = lerpPt(a1, b1, 0.5);
      const gr = g.createLinearGradient(midT[0], midT[1], mid[0], mid[1]);
      if (kind === 'metal') {
        gr.addColorStop(0, shade(col, 0.1 + lit));
        gr.addColorStop(1, shade(col, -0.15 + lit));
      } else {
        gr.addColorStop(0, shade(col, -0.25 + lit));
        gr.addColorStop(0.7, shade(col, 0.05 + lit));
        gr.addColorStop(1, shade(col, 0.18 + lit));
      }
      fillPath(g, [a0, b0, b1, a1], gr);
      const len = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
      if (kind === 'shingle' || kind === 'slate') {
        // scalloped (shingle) or square (slate) tile edges along the row's bottom
        const tw = kind === 'shingle' ? 7 : 9;
        const n = Math.max(2, Math.round(len / tw));
        const off = k % 2 ? 0.5 : 0;
        for (let s = -1; s <= n; s++) {
          const u0 = (s + off) / n;
          const u1 = (s + 1 + off) / n;
          const p0 = lerpPt(a0, b0, Math.max(0, Math.min(1, u0)));
          const p1 = lerpPt(a0, b0, Math.max(0, Math.min(1, u1)));
          const tone = (r() - 0.5) * 0.14;
          g.fillStyle = shade(col, 0.08 + tone + lit);
          g.strokeStyle = rgba('#140a06', 0.4);
          g.lineWidth = 0.8;
          g.beginPath();
          const hgt = (Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 4) * 0.42;
          if (kind === 'shingle') {
            g.moveTo(p0[0], p0[1] - hgt);
            g.lineTo(p0[0], p0[1] - hgt * 0.3);
            g.quadraticCurveTo(
              (p0[0] + p1[0]) / 2,
              (p0[1] + p1[1]) / 2 + hgt * 0.55,
              p1[0],
              p1[1] - hgt * 0.3,
            );
            g.lineTo(p1[0], p1[1] - hgt);
          } else {
            g.moveTo(p0[0], p0[1] - hgt);
            g.lineTo(p0[0], p0[1]);
            g.lineTo(p1[0], p1[1]);
            g.lineTo(p1[0], p1[1] - hgt);
          }
          g.closePath();
          g.fill();
          g.stroke();
        }
      } else if (kind === 'thatch') {
        g.strokeStyle = rgba('#5a3a14', 0.35);
        g.lineWidth = 0.8;
        const n = Math.round(len / 2.2);
        for (let s = 0; s < n; s++) {
          const u = (s + r() * 0.6) / n;
          const p = lerpPt(a0, b0, u);
          const q2 = lerpPt(a1, b1, u);
          g.beginPath();
          g.moveTo(p[0], p[1] + 1);
          g.lineTo(p[0] + (q2[0] - p[0]) * 0.8, p[1] + (q2[1] - p[1]) * 0.8);
          g.stroke();
        }
      } else {
        // metal: standing seams across the rows
        g.strokeStyle = rgba('#0c1420', 0.35);
        g.lineWidth = 1;
        const n = Math.round(len / 9);
        for (let s = 1; s < n; s++) {
          const p = lerpPt(a0, b0, s / n);
          const q2 = lerpPt(a1, b1, s / n);
          g.beginPath();
          g.moveTo(p[0], p[1]);
          g.lineTo(q2[0], q2[1]);
          g.stroke();
        }
      }
    }
  });
}

/**
 * Thick snow lying on a roof plane: covers the upper `cover` of it, with a soft wavy lower edge,
 * bluish in its hollows and bright on top.
 */
export function roofSnow(g: G, q: Quad, cover = 0.7, seed = 13): void {
  const [el, er, rr, rl] = q;
  const r = rng(seed);
  const n = 7;
  const pts: Pt[] = [rl, rr];
  for (let k = 0; k <= n; k++) {
    const u = 1 - k / n;
    const dip = cover * (0.82 + r() * 0.3);
    pts.push(lerpPt(lerpPt(er, rr, 1 - Math.min(1, dip)), lerpPt(el, rl, 1 - Math.min(1, dip)), 1 - u));
  }
  // smooth the lower edge with curves
  g.beginPath();
  g.moveTo(rl[0], rl[1]);
  g.lineTo(rr[0], rr[1]);
  const lower = pts.slice(2);
  g.lineTo(lower[0]![0], lower[0]![1]);
  for (let k = 1; k < lower.length; k++) {
    const p = lower[k - 1]!;
    const c = lower[k]!;
    g.quadraticCurveTo(p[0], p[1] + 3, (p[0] + c[0]) / 2, (p[1] + c[1]) / 2 + 1.5);
  }
  g.lineTo(lower[lower.length - 1]![0], lower[lower.length - 1]![1]);
  g.closePath();
  const top = Math.min(rl[1], rr[1]);
  const bot = Math.max(...lower.map((p) => p[1]));
  const gr = g.createLinearGradient(0, top, 0, bot + 2);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.7, '#f3f8fd');
  gr.addColorStop(1, '#d3e3f2');
  g.fillStyle = gr;
  g.fill();
}

/** A snow lip along an edge (eave or ridge), rounded, with a cool shade underneath. */
export function snowLip(g: G, a: Pt, b: Pt, t = 4): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = dy / len;
  const ny = -dx / len; // the side that faces up for a left-to-right edge
  g.beginPath();
  g.moveTo(a[0] - dx * 0.02, a[1] - dy * 0.02);
  g.quadraticCurveTo(
    a[0] + nx * t * 1.4,
    a[1] + ny * t * 1.4,
    a[0] + dx * 0.15 + nx * t,
    a[1] + dy * 0.15 + ny * t,
  );
  g.lineTo(b[0] - dx * 0.15 + nx * t, b[1] - dy * 0.15 + ny * t);
  g.quadraticCurveTo(b[0] + nx * t * 1.4, b[1] + ny * t * 1.4, b[0] + dx * 0.02, b[1] + dy * 0.02);
  g.quadraticCurveTo(
    (a[0] + b[0]) / 2 - nx * t * 0.7,
    (a[1] + b[1]) / 2 - ny * t * 0.7,
    a[0] - dx * 0.02,
    a[1] - dy * 0.02,
  );
  g.closePath();
  const gr = g.createLinearGradient(a[0] + nx * t, a[1] + ny * t, a[0] - nx * t * 0.6, a[1] - ny * t * 0.6);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.6, '#f4f8fc');
  gr.addColorStop(1, '#bcd2e8');
  g.fillStyle = gr;
  g.fill();
}

/** Icicles hanging under an edge from a to b. */
export function icicles(g: G, a: Pt, b: Pt, n: number, maxLen: number, seed = 17): void {
  const r = rng(seed);
  for (let k = 0; k < n; k++) {
    if (r() < 0.3) continue;
    const u = (k + 0.2 + r() * 0.6) / n;
    const p = lerpPt(a, b, u);
    const len = maxLen * (0.25 + r() * r() * 0.9);
    const w = 0.7 + r() * 0.8;
    const gr = g.createLinearGradient(p[0], p[1], p[0], p[1] + len);
    gr.addColorStop(0, 'rgba(240,250,255,0.95)');
    gr.addColorStop(1, 'rgba(170,215,245,0.55)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(p[0] - w, p[1]);
    g.lineTo(p[0] + w, p[1]);
    g.lineTo(p[0] + 0.2, p[1] + len);
    g.closePath();
    g.fill();
  }
}

/** A thick trim board along an edge (barge boards, eaves), lit on its top side. */
export function trim(g: G, a: Pt, b: Pt, t: number, col: string): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * t;
  const ny = (dx / len) * t;
  fillPath(g, [a, b, add(b, nx, ny), add(a, nx, ny)], shade(col, -0.1));
  g.strokeStyle = shade(col, 0.3);
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0], b[1]);
  g.stroke();
}

// ------------------------------------------------------------------ openings

export interface WindowOpts {
  lit?: boolean;
  frame?: string;
  /** Mullions: 1 = cross, 0 = none. */
  panes?: 0 | 1;
  arch?: boolean;
  shutters?: string | null;
  sill?: boolean;
}

/** A window: frame, glass (warm when lit), mullions, a snowy sill, optional shutters. */
export function windowAt(g: G, x: number, y: number, w: number, h: number, o: WindowOpts = {}): void {
  const frame = o.frame ?? '#4a2c17';
  const lit = o.lit ?? true;
  const shapeOf = (ix: number, iy: number, iw: number, ih: number) => {
    g.beginPath();
    if (o.arch) {
      g.moveTo(ix, iy + ih);
      g.lineTo(ix, iy + iw / 2);
      g.arc(ix + iw / 2, iy + iw / 2, iw / 2, Math.PI, 0);
      g.lineTo(ix + iw, iy + ih);
    } else g.rect(ix, iy, iw, ih);
    g.closePath();
  };
  if (o.shutters) {
    for (const sx of [x - w * 0.42, x + w + 1]) {
      const sw = w * 0.4;
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, shade(o.shutters, 0.1));
      gr.addColorStop(1, shade(o.shutters, -0.2));
      g.fillStyle = gr;
      g.fillRect(sx, y, sw, h);
      g.strokeStyle = rgba('#1b0f07', 0.45);
      g.lineWidth = 0.7;
      for (let k = 1; k < 4; k++) {
        g.beginPath();
        g.moveTo(sx + 1, y + (h * k) / 4);
        g.lineTo(sx + sw - 1, y + (h * k) / 4);
        g.stroke();
      }
    }
  }
  g.fillStyle = shade(frame, -0.2);
  shapeOf(x - 2, y - 2, w + 4, h + 4);
  g.fill();
  const gl = g.createLinearGradient(0, y, 0, y + h);
  if (lit) {
    gl.addColorStop(0, '#fff3c4');
    gl.addColorStop(0.55, '#ffc867');
    gl.addColorStop(1, '#f08a2c');
  } else {
    gl.addColorStop(0, '#9fc4e0');
    gl.addColorStop(1, '#3d5c78');
  }
  g.fillStyle = gl;
  shapeOf(x, y, w, h);
  g.fill();
  // a reflection streak
  g.save();
  shapeOf(x, y, w, h);
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.beginPath();
  g.moveTo(x, y + h * 0.55);
  g.lineTo(x + w * 0.45, y);
  g.lineTo(x + w * 0.65, y);
  g.lineTo(x, y + h * 0.85);
  g.closePath();
  g.fill();
  g.restore();
  if ((o.panes ?? 1) === 1) {
    g.fillStyle = frame;
    g.fillRect(x + w / 2 - 0.8, y, 1.6, h);
    g.fillRect(x, y + h * 0.5 - 0.8, w, 1.6);
  }
  if (o.sill ?? true) {
    g.fillStyle = shade(frame, 0.1);
    g.fillRect(x - 3, y + h + 1, w + 6, 2.4);
    snowLip(g, [x - 3, y + h + 1], [x + w + 3, y + h + 1], 2.2);
  }
}

export interface DoorOpts {
  col?: string;
  arch?: boolean;
  frame?: string;
  open?: boolean;
}

/** A plank door in a frame, iron hinges and a ring handle, a step in front. */
export function doorAt(g: G, x: number, b: number, w: number, h: number, o: DoorOpts = {}): void {
  const col = o.col ?? '#6b3f20';
  const frame = o.frame ?? '#3a2213';
  const shapeOf = (ix: number, iy: number, iw: number, ih: number) => {
    g.beginPath();
    g.moveTo(ix, iy + ih);
    if (o.arch) {
      g.lineTo(ix, iy + iw / 2);
      g.arc(ix + iw / 2, iy + iw / 2, iw / 2, Math.PI, 0);
    } else {
      g.lineTo(ix, iy);
      g.lineTo(ix + iw, iy);
    }
    g.lineTo(ix + iw, iy + ih);
    g.closePath();
  };
  // step
  g.fillStyle = '#7f8a96';
  g.fillRect(x - 4, b - 2.5, w + 8, 3.5);
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.fillRect(x - 4, b - 3, w + 8, 1.2);
  g.fillStyle = frame;
  shapeOf(x - 2.5, b - h - 2.5, w + 5, h + 2.5);
  g.fill();
  if (o.open) {
    const gl = g.createLinearGradient(0, b - h, 0, b);
    gl.addColorStop(0, '#ffcf7a');
    gl.addColorStop(1, '#e0761f');
    g.fillStyle = gl;
    shapeOf(x, b - h, w, h);
    g.fill();
    return;
  }
  g.save();
  shapeOf(x, b - h, w, h);
  g.clip();
  boards(g, rectQuad(x, b - h, w, h), Math.max(2, Math.round(w / 5)), col, 21);
  g.restore();
  // hinges and handle
  g.fillStyle = '#2b2d31';
  g.fillRect(x, b - h * 0.78, w * 0.6, 1.6);
  g.fillRect(x, b - h * 0.3, w * 0.6, 1.6);
  g.strokeStyle = '#d6b25a';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(x + w * 0.78, b - h * 0.48, 1.6, 0, TAU);
  g.stroke();
}

// ------------------------------------------------------------------ props

/** A stone chimney with a cap and snow; returns the top centre (where smoke leaves). */
export function chimney(g: G, x: number, top: number, w: number, h: number): Pt {
  stones(g, rectQuad(x, top, w, h), Math.max(3, Math.round(h / 6)), '#8f969e', 31);
  shadeFace(g, rectQuad(x + w * 0.62, top, w * 0.38, h), 0.25);
  g.fillStyle = '#5d646c';
  g.fillRect(x - 2, top - 3, w + 4, 4);
  g.fillStyle = '#2a2622';
  g.fillRect(x + 2, top - 3, w - 4, 1.6);
  snowLip(g, [x - 2, top - 3], [x + w + 2, top - 3], 2.6);
  return [x + w / 2, top - 4];
}

/** A hanging lantern on a bracket (warm glass). */
export function lantern(g: G, x: number, y: number, s = 1): void {
  g.strokeStyle = '#2b2d31';
  g.lineWidth = 1.2 * s;
  g.beginPath();
  g.moveTo(x - 6 * s, y - 6 * s);
  g.lineTo(x, y - 6 * s);
  g.lineTo(x, y - 3 * s);
  g.stroke();
  const gl = g.createRadialGradient(x, y + 2 * s, 0, x, y + 2 * s, 4.5 * s);
  gl.addColorStop(0, '#fff6cf');
  gl.addColorStop(1, '#ffae40');
  g.fillStyle = '#2b2d31';
  g.fillRect(x - 3.2 * s, y - 3.4 * s, 6.4 * s, 1.6 * s);
  g.fillRect(x - 3.2 * s, y + 6 * s, 6.4 * s, 1.6 * s);
  g.fillStyle = gl;
  g.fillRect(x - 2.6 * s, y - 2 * s, 5.2 * s, 8 * s);
}

/** A wooden crate with corner boards. */
export function crate(g: G, x: number, b: number, s: number, col = '#9a6a3c'): void {
  const d = s * 0.45;
  const fq: Quad = [
    [x, b],
    [x + s, b],
    [x + s, b - s],
    [x, b - s],
  ];
  const sq: Quad = [[x + s, b], back([x + s, b], d), back([x + s, b - s], d), [x + s, b - s]];
  const tq: Quad = [[x, b - s], [x + s, b - s], back([x + s, b - s], d), back([x, b - s], d)];
  boards(g, sq, 3, shade(col, -0.25), 41);
  shadeFace(g, sq, 0.22);
  boards(g, fq, 3, col, 43);
  fillPath(g, tq, shade(col, 0.2));
  g.strokeStyle = shade(col, -0.5);
  g.lineWidth = 1.4;
  g.strokeRect(x + 0.7, b - s + 0.7, s - 1.4, s - 1.4);
  g.beginPath();
  g.moveTo(x + 1, b - 1);
  g.lineTo(x + s - 1, b - s + 1);
  g.stroke();
  snowLip(g, tq[3], tq[2], 2);
}

/** A barrel, iron hoops, lit on its left. */
export function barrel(g: G, cx: number, b: number, w: number, h: number, col = '#8a5a30'): void {
  const gr = g.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  gr.addColorStop(0, shade(col, 0.2));
  gr.addColorStop(0.4, shade(col, 0.05));
  gr.addColorStop(1, shade(col, -0.45));
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(cx - w * 0.42, b);
  g.quadraticCurveTo(cx - w * 0.56, b - h / 2, cx - w * 0.42, b - h);
  g.lineTo(cx + w * 0.42, b - h);
  g.quadraticCurveTo(cx + w * 0.56, b - h / 2, cx + w * 0.42, b);
  g.closePath();
  g.fill();
  g.strokeStyle = '#3a3c40';
  g.lineWidth = 1.4;
  for (const t of [0.18, 0.82]) {
    g.beginPath();
    g.moveTo(cx - w * 0.5, b - h * t);
    g.lineTo(cx + w * 0.5, b - h * t);
    g.stroke();
  }
  g.fillStyle = shade(col, -0.1);
  g.beginPath();
  g.ellipse(cx, b - h, w * 0.42, w * 0.14, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(cx, b - h - 0.6, w * 0.36, w * 0.1, 0, 0, TAU);
  g.fill();
}

/** A pile of cut logs seen end-on, stacked in a pyramid. */
export function woodpile(g: G, x: number, b: number, cols: number, r: number, col = '#9a6a3c'): void {
  let row = 0;
  for (let n = cols; n > 0; n--, row++) {
    for (let k = 0; k < n; k++) {
      const cx = x + r + k * r * 2 + row * r;
      const cy = b - r - row * r * 1.72;
      const gr = g.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 0, cx, cy, r);
      gr.addColorStop(0, shade(col, 0.55));
      gr.addColorStop(0.7, shade(col, 0.2));
      gr.addColorStop(1, shade(col, -0.45));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fill();
      g.strokeStyle = rgba('#6a4020', 0.5);
      g.lineWidth = 0.6;
      g.beginPath();
      g.arc(cx, cy, r * 0.5, 0, TAU);
      g.stroke();
    }
  }
  // snow on the top log
  const tx = x + r + (cols - 1) * r;
  const ty = b - r - (cols - 1) * r * 1.72;
  snowLip(g, [tx - r * 0.9, ty - r * 0.6], [tx + r * 0.9, ty - r * 0.6], 2.2);
}

// ------------------------------------------------------------------ volumes

export interface HouseOpts {
  /** Front-left corner x, ground y, front width, wall height, depth. */
  x: number;
  b: number;
  w: number;
  h: number;
  d: number;
  /** Roof rise above the eaves and its overhang. */
  rise: number;
  over?: number;
  wall: 'logs' | 'boards' | 'stone' | 'plaster';
  wallCol: string;
  roof: RoofKind;
  roofCol: string;
  /** Stone footing height (0: none). */
  found?: number;
  /** Logs on the front face (when wall = logs). */
  courses?: number;
  seed?: number;
  /** Paint on the front face before the roof trim goes on (windows, doors…). */
  front?: (g: G) => void;
  /** Paint on the side face (in its shade). */
  side?: (g: G, q: Quad) => void;
  icicles?: boolean;
  /** How far the snow reaches down the roof from the ridge, 0..1 (default: a cap, the colour shows). */
  snow?: number;
  /** A gilded finial on the ridge (default on; off where the ridge carries something else). */
  finial?: boolean;
  /** Corner boards in this colour (a painted house's white trim); none by default. */
  trimCol?: string;
}

/** Corner boards up the front corners and the side's far edge, over the footing. */
function cornerBoards(g: G, front: Quad, side: Quad, found: number, col: string): void {
  const t = 3.4;
  const [bl, br, , tl] = front;
  const lit = g.createLinearGradient(bl[0], 0, bl[0] + t, 0);
  lit.addColorStop(0, shade(col, 0.1));
  lit.addColorStop(1, shade(col, -0.12));
  g.fillStyle = lit;
  g.fillRect(bl[0], tl[1], t, bl[1] - found - tl[1]);
  const rt = g.createLinearGradient(br[0] - t, 0, br[0], 0);
  rt.addColorStop(0, shade(col, 0.05));
  rt.addColorStop(1, shade(col, -0.2));
  g.fillStyle = rt;
  g.fillRect(br[0] - t, tl[1], t, br[1] - found - tl[1]);
  // the far corner, in the side's shade
  const fb = side[1];
  const ft = side[2];
  g.fillStyle = shade(col, -0.32);
  g.fillRect(fb[0] - t * 0.8, ft[1], t * 0.8, fb[1] - found - ft[1]);
}

/** A small gilded finial: a spike with a ball, lit from the upper left. */
export function finial(g: G, p: Pt, s = 1): void {
  const [x, y] = p;
  g.fillStyle = '#7a5a1c';
  g.fillRect(x - 0.9 * s, y - 9 * s, 1.8 * s, 9 * s);
  const gr = g.createRadialGradient(x - 1.2 * s, y - 11.2 * s, 0.3, x, y - 10 * s, 3.4 * s);
  gr.addColorStop(0, '#fff6c8');
  gr.addColorStop(0.45, '#f2c24a');
  gr.addColorStop(1, '#9a6a1a');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y - 10 * s, 3 * s, 0, TAU);
  g.fill();
  g.fillStyle = '#f2c24a';
  g.beginPath();
  g.moveTo(x - 1.4 * s, y - 12.4 * s);
  g.lineTo(x, y - 17 * s);
  g.lineTo(x + 1.4 * s, y - 12.4 * s);
  g.closePath();
  g.fill();
}

export interface HouseShape {
  front: Quad;
  side: Quad;
  /** The gable apex at the front, and the ridge's back end. */
  apex: Pt;
  ridgeBack: Pt;
  eaveL: Pt;
  eaveR: Pt;
}

function wallFace(g: G, q: Quad, o: HouseOpts, courses: number, seed: number): void {
  if (o.wall === 'logs') logs(g, q, courses, o.wallCol, seed);
  else if (o.wall === 'boards')
    boards(g, q, Math.max(4, Math.round(Math.abs(q[1][0] - q[0][0]) / 7)), o.wallCol, seed);
  else if (o.wall === 'stone')
    stones(g, q, Math.max(4, Math.round(Math.abs(q[0][1] - q[3][1]) / 7)), o.wallCol, seed);
  else plaster(g, q, o.wallCol, seed);
}

/** A house whose gable faces the front. Returns its key points for props. */
export function gableHouse(g: G, o: HouseOpts): HouseShape {
  const { x, b, w, h, d, rise } = o;
  const ov = o.over ?? 7;
  const seed = o.seed ?? 1;
  const found = o.found ?? 0;
  const courses = o.courses ?? Math.max(4, Math.round(h / 7));
  const e = b - h; // eave height
  const front: Quad = [
    [x, b],
    [x + w, b],
    [x + w, e],
    [x, e],
  ];
  const side: Quad = [[x + w, b], back([x + w, b], d), back([x + w, e], d), [x + w, e]];
  const apex: Pt = [x + w / 2, e - rise];
  const eaveL: Pt = [x - ov, e + ov * (rise / (w / 2))];
  const eaveR: Pt = [x + w + ov, e + ov * (rise / (w / 2))];
  const apexF: Pt = add(apex, 0, -1);
  const ridgeBack = back(apexF, d + ov);
  // side wall (in shade), its footing
  wallFace(g, side, o, courses, seed + 1);
  if (found) {
    const fq: Quad = [side[0], side[1], add(side[1], 0, -found), add(side[0], 0, -found)];
    stones(g, fq, 2, '#8a939c', seed + 2);
  }
  o.side?.(g, side);
  shadeFace(g, side, 0.3);
  // the roof's two planes, the right one in shade
  const rightPlane: Quad = [eaveR, back(eaveR, d + ov * 2), ridgeBack, apexF];
  const leftPlane: Quad = [eaveL, back(eaveL, d + ov * 2), ridgeBack, apexF];
  roofPlane(g, rightPlane, o.roof, o.roofCol, 6, seed + 3, -0.12);
  roofSnow(g, rightPlane, o.snow ?? 0.42, seed + 4);
  trim(g, rightPlane[0], rightPlane[1], 2.6, shade(o.roofCol, -0.35));
  snowLip(g, rightPlane[1], rightPlane[0], 2);
  roofPlane(g, leftPlane, o.roof, o.roofCol, 6, seed + 5, 0.08);
  roofSnow(g, leftPlane, (o.snow ?? 0.42) * 0.86, seed + 6);
  snowLip(g, apexF, ridgeBack, 3.2);
  // the front wall and gable
  const gable: Pt[] = [[x, e], [x + w, e], apex];
  wallFace(g, front, o, courses, seed + 7);
  if (found)
    stones(
      g,
      [front[0], front[1], add(front[1], 0, -found), add(front[0], 0, -found)],
      2,
      '#9aa3ac',
      seed + 8,
    );
  if (o.trimCol) cornerBoards(g, front, side, found, o.trimCol);
  clipTo(g, gable, () =>
    boards(
      g,
      [
        [x, e + 1],
        [x + w, e + 1],
        [x + w, apex[1]],
        [x, apex[1]],
      ],
      Math.round(w / 6),
      shade(o.wallCol, 0.05),
      seed + 9,
    ),
  );
  // shade under the eaves
  const ug = g.createLinearGradient(0, e - 2, 0, e + 10);
  ug.addColorStop(0, 'rgba(14,20,36,0.4)');
  ug.addColorStop(1, 'rgba(14,20,36,0)');
  g.fillStyle = ug;
  g.fillRect(x, e, w, 10);
  o.front?.(g);
  // thick barge boards in the roof's colour (the roof reads from the front), snow and icicles
  const rim = shade(o.roofCol, -0.05);
  trim(g, eaveL, apexF, -5, rim);
  trim(g, apexF, eaveR, -5, rim);
  trim(g, add(eaveL, 0, 4.6), add(apexF, 0, 4.6), -1.2, '#2a1a10');
  trim(g, add(apexF, 0, 4.6), add(eaveR, 0, 4.6), -1.2, '#2a1a10');
  snowLip(g, eaveL, apexF, 2.6);
  snowLip(g, apexF, eaveR, 2.6);
  if (o.icicles ?? true) icicles(g, eaveR, back(eaveR, d + ov * 2), 5, 7, seed + 10);
  if (o.finial ?? true) finial(g, add(apexF, 0, -2), 1);
  return { front, side, apex, ridgeBack, eaveL, eaveR };
}

/** A house whose ridge runs along the front (long side facing). */
export function longHouse(g: G, o: HouseOpts): HouseShape {
  const { x, b, w, h, d, rise } = o;
  const ov = o.over ?? 6;
  const seed = o.seed ?? 1;
  const found = o.found ?? 0;
  const courses = o.courses ?? Math.max(4, Math.round(h / 7));
  const e = b - h;
  const front: Quad = [
    [x, b],
    [x + w, b],
    [x + w, e],
    [x, e],
  ];
  const side: Quad = [[x + w, b], back([x + w, b], d), back([x + w, e], d), [x + w, e]];
  const ridgeL: Pt = add(back([x - ov, e], d / 2), 0, -rise);
  const ridgeR: Pt = add(back([x + w + ov * 0.6, e], d / 2), 0, -rise);
  const eaveL: Pt = [x - ov, e + 3];
  const eaveR: Pt = [x + w + ov * 0.6, e + 3];
  // side wall and its gable end
  wallFace(g, side, o, courses, seed + 1);
  if (found)
    stones(g, [side[0], side[1], add(side[1], 0, -found), add(side[0], 0, -found)], 2, '#8a939c', seed + 2);
  const gableEnd: Pt[] = [side[3], side[2], add(back([x + w, e], d / 2), 0, -rise + 2)];
  clipTo(g, gableEnd, () =>
    boards(g, [side[0], side[1], add(side[2], 0, -rise), add(side[3], 0, -rise)], 6, o.wallCol, seed + 3),
  );
  o.side?.(g, side);
  shadeFace(g, side, 0.3);
  path(g, gableEnd);
  g.fillStyle = 'rgba(16,24,44,0.3)';
  g.fill();
  // front wall
  wallFace(g, front, o, courses, seed + 4);
  if (found)
    stones(
      g,
      [front[0], front[1], add(front[1], 0, -found), add(front[0], 0, -found)],
      2,
      '#9aa3ac',
      seed + 5,
    );
  if (o.trimCol) cornerBoards(g, front, side, found, o.trimCol);
  const ug = g.createLinearGradient(0, e - 2, 0, e + 10);
  ug.addColorStop(0, 'rgba(14,20,36,0.42)');
  ug.addColorStop(1, 'rgba(14,20,36,0)');
  g.fillStyle = ug;
  g.fillRect(x, e, w, 10);
  o.front?.(g);
  // the front roof slope, snow, the gable-end barge board
  const plane: Quad = [eaveL, eaveR, ridgeR, ridgeL];
  roofPlane(g, plane, o.roof, o.roofCol, 6, seed + 6, 0.04);
  roofSnow(g, plane, o.snow ?? 0.34, seed + 7);
  const rim = shade(o.roofCol, -0.05);
  trim(g, eaveR, ridgeR, 4.2, rim);
  trim(g, ridgeL, eaveL, 4.2, rim);
  snowLip(g, ridgeL, eaveL, 2.2);
  trim(g, back(eaveR, d), ridgeR, -3, shade(o.roofCol, -0.35));
  snowLip(g, ridgeL, ridgeR, 3.4);
  snowLip(g, eaveR, ridgeR, 2.6);
  trim(g, eaveL, eaveR, 3.4, rim);
  trim(g, add(eaveL, 0, 3.2), add(eaveR, 0, 3.2), 1.2, '#2a1a10');
  if (o.icicles ?? true) icicles(g, eaveL, eaveR, Math.round(w / 10), 8, seed + 8);
  if (o.finial ?? true) {
    finial(g, add(ridgeL, 0, -2.5), 0.9);
    finial(g, add(ridgeR, 0, -2.5), 0.8);
  }
  return { front, side, apex: ridgeL, ridgeBack: ridgeR, eaveL, eaveR };
}

/** A round upright post (a log or a pole), lit on its left. */
export function post(g: G, x: number, b: number, top: number, w: number, col = '#7a5232'): void {
  const gr = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  gr.addColorStop(0, shade(col, 0.25));
  gr.addColorStop(0.35, shade(col, 0.08));
  gr.addColorStop(1, shade(col, -0.45));
  g.fillStyle = gr;
  g.fillRect(x - w / 2, top, w, b - top);
}

/** A slanted round beam from a to b (braces), lit on its upper side. */
export function beam(g: G, a: Pt, b: Pt, w: number, col = '#6a4628'): void {
  g.lineCap = 'round';
  g.strokeStyle = shade(col, -0.25);
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0], b[1]);
  g.stroke();
  g.strokeStyle = shade(col, 0.2);
  g.lineWidth = w * 0.4;
  g.beginPath();
  g.moveTo(a[0], a[1] - w * 0.2);
  g.lineTo(b[0], b[1] - w * 0.2);
  g.stroke();
}

/** A deck or a flat top seen from above: front edge from (x, y), `w` wide, `d` deep, `t` thick. */
export function deck(g: G, x: number, y: number, w: number, d: number, t: number, col = '#8a603c'): void {
  const top: Quad = [[x, y], [x + w, y], back([x + w, y], d), back([x, y], d)];
  boards(g, [top[0], top[1], top[2], top[3]], Math.max(3, Math.round(w / 8)), shade(col, 0.1), 61);
  fillPath(
    g,
    [
      [x, y],
      [x + w, y],
      [x + w, y + t],
      [x, y + t],
    ],
    shade(col, -0.25),
  );
  fillPath(g, [[x + w, y], back([x + w, y], d), back([x + w, y + t], d), [x + w, y + t]], shade(col, -0.45));
  snowLip(g, top[3], top[2], 2.2);
}

/** A four-sided pointed roof over a square, apex at (cx, top), eaves from x0 to x1 at y. */
export function pyramidRoof(
  g: G,
  x0: number,
  x1: number,
  y: number,
  top: number,
  d: number,
  col: string,
): void {
  const apex: Pt = [(x0 + x1) / 2 + (d * DEPTH.x) / 2, top];
  const fl: Pt = [x0, y];
  const fr: Pt = [x1, y];
  const br = back(fr, d);
  const gl = g.createLinearGradient(x0, 0, x1, 0);
  gl.addColorStop(0, shade(col, 0.15));
  gl.addColorStop(1, shade(col, -0.1));
  fillPath(g, [fl, fr, apex], gl);
  fillPath(g, [fr, br, apex], shade(col, -0.4));
  roofSnow(g, [fl, fr, apex, apex], 0.42, 71);
  snowLip(g, fl, apex, 2.4);
  snowLip(g, apex, fr, 2.4);
  trim(g, fl, fr, 2, '#3a2213');
  icicles(g, fl, fr, 4, 6, 72);
}

/** A ridge tent: the front triangle faces the camera, the right slope runs back. Returns the apex. */
export function ridgeTent(
  g: G,
  o: { x: number; b: number; w: number; h: number; d: number; col: string; trim?: string; wall?: number },
): Pt {
  const { x, b, w, h, d, col } = o;
  const wall = o.wall ?? 0; // low upright walls under the roof
  const apex: Pt = [x + w / 2, b - h];
  const fl: Pt = [x, b - wall];
  const fr: Pt = [x + w, b - wall];
  // the right slope, in shade
  const rs: Quad = [fr, back(fr, d), back(apex, d), apex];
  const rg = g.createLinearGradient(fr[0], fr[1], apex[0], apex[1]);
  rg.addColorStop(0, shade(col, -0.32));
  rg.addColorStop(1, shade(col, -0.12));
  fillPath(g, rs, rg);
  if (wall) {
    const sw: Quad = [[x + w, b], back([x + w, b], d), back(fr, d), fr];
    fillPath(g, sw, shade(col, -0.4));
  }
  roofSnow(g, [rs[0], rs[1], rs[2], rs[3]], 0.45, 81);
  // seams along the slope
  g.strokeStyle = rgba('#5b6b7c', 0.25);
  g.lineWidth = 1;
  for (let k = 1; k < 4; k++) {
    const a = lerpPt(fr, apex, k / 4);
    const c = back(a, d);
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(c[0], c[1]);
    g.stroke();
  }
  // the front face
  const face: Pt[] = wall ? [[x, b], [x + w, b], fr, apex, fl] : [fl, fr, apex];
  const fg = g.createLinearGradient(x, apex[1], x + w * 0.7, b);
  fg.addColorStop(0, shade(col, 0.12));
  fg.addColorStop(1, shade(col, -0.1));
  fillPath(g, face, fg);
  g.strokeStyle = rgba('#5b6b7c', 0.18);
  for (const t of [0.3, 0.7]) {
    const p = lerpPt([x, b], [x + w, b], t);
    g.beginPath();
    g.moveTo(apex[0], apex[1]);
    g.lineTo(p[0], p[1]);
    g.stroke();
  }
  if (o.trim) {
    g.strokeStyle = o.trim;
    g.lineWidth = 3.2;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(fl[0], fl[1]);
    g.lineTo(apex[0], apex[1]);
    g.lineTo(fr[0], fr[1]);
    g.stroke();
  }
  snowLip(g, apex, back(apex, d), 2.6);
  return apex;
}

/** A guy rope from a to a peg at b. */
export function rope(g: G, a: Pt, b: Pt): void {
  g.strokeStyle = 'rgba(120,104,80,0.85)';
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.quadraticCurveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 3, b[0], b[1]);
  g.stroke();
  g.fillStyle = '#5a3c26';
  g.fillRect(b[0] - 1, b[1] - 3, 2, 4);
}
