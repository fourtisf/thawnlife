/**
 * Anime-style hero busts (see `hero-anime.ts` and the kit in `anime-kit.ts`): Bram Ironhide, the
 * guardian; Oren Coalheart, the engineer; and Dax Ironbrew, the builder. hero-art imports this file
 * back (through hero-anime.ts), so the top level only declares functions and plain constants.
 */
import type { HeroId } from '@thawline/content';
import { TAU } from '../ctx';
import {
  EYES,
  GOLD,
  LW,
  SKINS,
  animeMouth,
  bodyPath,
  clothFill,
  embers,
  embroidery,
  faceMarks,
  folds,
  fringeLocks,
  fringeShadow,
  gem,
  glint,
  glow,
  goldEdge,
  hairCap,
  hairTone,
  halo,
  handGrip,
  mix,
  paintBrows,
  paintHead,
  paintLocks,
  paintNeck,
  rimEdge,
  rimLight,
  sideLocks,
  sparkle,
  spikyLocks,
  tint,
  withHead,
  type BodyRig,
  type FaceSpec,
  type HairTone,
  type HeadRig,
  type Metal,
  type Pt,
  type SkinTone,
} from './anime-kit';
import type { BustPainter } from './hero-anime';
import { bustDress, bustTime, cyc, ellipse, lin, rad, wave, type G } from './hero-art';

// ------------------------------------------------------------------ shared pieces

/** Brass for an engineer's and a builder's fittings. */
const BRASS: Metal = { hi: '#fff0c0', base: '#e2ac4c', mid: '#b87a2a', low: '#6a4012', line: '#3a2008' };

/**
 * Cel-shaded metal from its lit end (x0, y0) to its shadow end (x1, y1): a bright band, the body,
 * a hard core shadow and a little bounce light at the far edge.
 */
function metalFill(g: G, x0: number, y0: number, x1: number, y1: number, col: string): CanvasGradient {
  return lin(g, x0, y0, x1, y1, [
    [0, tint(col, 0.66)],
    [0.26, tint(col, 0.34)],
    [0.28, col],
    [0.62, tint(col, -0.1)],
    [0.64, tint(col, -0.42)],
    [1, tint(col, -0.2)],
  ]);
}

/** A point of a face-hugging shape: [u, v] in skull radii from the skull centre, following the head's turn. */
function facePt(rig: HeadRig, u: number, v: number): [number, number] {
  const t = rig.turn ?? 0;
  const sh = t * 0.15 * rig.r * (0.5 + 0.5 * Math.min(1, Math.max(0, v)));
  return [rig.x + sh + u * rig.r * (1 - 0.12 * t * Math.sign(u)), rig.y + v * rig.r];
}

/**
 * Appends a closed shape mirrored about the face's middle (a beard, a moustache): `half` runs from
 * a point on the middle (u = 0) round the viewer's right half and back to the middle, as [u, v]
 * (see `facePt`); every corner is rounded.
 */
function mirrorPath(g: G, rig: HeadRig, half: readonly Pt[]): void {
  const pts = half.map(([u, v]) => facePt(rig, u, v));
  for (let i = half.length - 2; i > 0; i--) pts.push(facePt(rig, -half[i]![0], half[i]![1]));
  const n = pts.length;
  const a = pts[n - 1]!;
  const b = pts[0]!;
  g.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % n]!;
    g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  g.closePath();
}

/**
 * A clump of beard (or moustache): [u0, v0, u1, v1, w, bow], its root and tip (see `facePt`), its
 * width at the root and how far its middle bows out (toward the face's edge, or up for a
 * moustache), in skull radii. Mirrored unless it runs down the middle (u0 = 0).
 */
type Clump = readonly [number, number, number, number, number, number];

/** A point along a clump: [x, y, nx, ny, h], the normal toward its shadow side and its half width. */
type ClumpAt = (s: number) => readonly [number, number, number, number, number];

/** The geometry of one side's clump, swaying `sway` radii at the tip: a quadratic spine, round root, pointed tip. */
function clumpGeo(rig: HeadRig, c: Clump, sd: -1 | 1, sway: number): ClumpAt {
  const [u0, v0, u1, v1, w, bow] = c;
  const r = rig.r;
  const [x0, y0] = facePt(rig, u0 * sd, v0);
  const [x2, y2] = facePt(rig, u1 * sd, v1);
  const x1 = x2 + sway * r;
  const dx = x1 - x0;
  const dy = y2 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const cx = (x0 + x1) / 2 + (dy / l) * bow * sd * r;
  const cy = (y0 + y2) / 2 - (dx / l) * bow * sd * r;
  // the shadow side faces away from the light (upper left)
  const flip = dy - dx >= 0 ? 1 : -1;
  const hw = (w * r) / 2;
  return (s) => {
    const q = 1 - s;
    const tx = 2 * q * (cx - x0) + 2 * s * (x1 - cx);
    const ty = 2 * q * (cy - y0) + 2 * s * (y2 - cy);
    const tl = Math.hypot(tx, ty) || 1;
    return [
      q * q * x0 + 2 * s * q * cx + s * s * x1,
      q * q * y0 + 2 * s * q * cy + s * s * y2,
      (flip * ty) / tl,
      (-flip * tx) / tl,
      hw * Math.cos((Math.PI / 2) * s),
    ];
  };
}

/** Continues the current path smoothly through `pts` (it starts at pts[0]), ending exactly on the last. */
function smoothThrough(g: G, pts: readonly (readonly [number, number])[]): void {
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!;
    const q = pts[i + 1]!;
    g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  const e = pts[pts.length - 1]!;
  g.lineTo(e[0], e[1]);
}

/** Points along a clump from `s0` to `s1` (n + 1 of them), `off` half widths toward its shadow side. */
function clumpLine(
  at: ClumpAt,
  s0: number,
  s1: number,
  n: number,
  off: (f: number) => number,
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const [x, y, nx, ny, h] = at(s0 + (s1 - s0) * f);
    const o = off(f) * h;
    out.push([x + nx * o, y + ny * o]);
  }
  return out;
}

/**
 * Beard clumps (see `Clump`), painted in order, each mirrored pair as one: a clean silhouette
 * line (round its root too when `root`; otherwise the root melts into the hair under it), then
 * 3-tone cel shading in hard edges: the base, a shadow down the side away from the light that
 * widens to the tip, and a broad highlight on the lit side. They sway `sway` radii at the tips.
 */
function paintClumps(
  g: G,
  rig: HeadRig,
  tn: HairTone,
  list: readonly Clump[],
  o: { sway?: number; root?: boolean } = {},
): void {
  const T = bustTime();
  const sway = T ? (o.sway ?? 0) : 0;
  const shade = mix(tn.base, tn.dark, 0.72);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  list.forEach((c, i) => {
    const sides = c[0] === 0 ? ([1] as const) : ([-1, 1] as const);
    const geo = sides.map((sd) => {
      const at = clumpGeo(rig, c, sd, sway && sway * wave(2.1, i * 1.3 + sd));
      // every outline winds the same way, so overlapping clumps of a pair fill as one
      const [xa, ya, nx, ny] = at(0.45);
      const [xb, yb] = at(0.55);
      return { at, rev: (xb - xa) * ny - (yb - ya) * nx > 0 };
    });
    /** A closed shape: along `a`, then along `b` back to its start; closed by a curve round `cap`. */
    const ring = (a: [number, number][], b: [number, number][], rev: boolean, cap?: Pt): void => {
      const [p, q] = rev ? [b.slice().reverse(), a.slice().reverse()] : [a, b];
      g.moveTo(p[0]![0], p[0]![1]);
      smoothThrough(g, p);
      smoothThrough(g, q);
      if (cap) g.quadraticCurveTo(cap[0], cap[1], p[0]![0], p[0]![1]);
      g.closePath();
    };
    if (o.root === false) {
      g.beginPath();
      for (const { at } of geo) {
        const lit = clumpLine(at, 0.14, 1, 6, () => -1);
        g.moveTo(lit[0]![0], lit[0]![1]);
        smoothThrough(g, lit);
        smoothThrough(g, clumpLine(at, 0.14, 1, 6, () => 1).reverse());
      }
      g.strokeStyle = tn.line;
      g.lineWidth = LW.sil * 2;
      g.stroke();
    }
    g.beginPath();
    for (const { at, rev } of geo) {
      // the round root: bulging back up the spine
      const [x0, y0, , , h] = at(0);
      const [xa, ya] = at(0.1);
      const back = (h * 1.25) / (Math.hypot(x0 - xa, y0 - ya) || 1);
      ring(
        clumpLine(at, 0, 1, 7, () => -1),
        clumpLine(at, 0, 1, 7, () => 1).reverse(),
        rev,
        [x0 + (x0 - xa) * back, y0 + (y0 - ya) * back],
      );
    }
    if (o.root !== false) {
      g.strokeStyle = tn.line;
      g.lineWidth = LW.sil * 2;
      g.stroke();
    }
    g.fillStyle = tn.base;
    g.fill();
    // the shadow: from a quarter of the way down, widening to the tip
    g.beginPath();
    for (const { at, rev } of geo)
      ring(
        clumpLine(at, 0.24, 1, 5, (f) => 0.5 - 0.6 * f),
        clumpLine(at, 0.24, 1, 5, () => 1).reverse(),
        rev,
      );
    g.fillStyle = shade;
    g.fill();
    // the highlight: a broad lens on the lit side, kept in from the edge
    g.beginPath();
    for (const { at, rev } of geo)
      ring(
        clumpLine(at, 0.08, 0.62, 4, () => -0.8),
        clumpLine(at, 0.08, 0.62, 4, (f) => -0.8 + 0.55 * Math.sin(Math.PI * f)).reverse(),
        rev,
      );
    g.fillStyle = tn.light;
    g.fill();
  });
}

/** A beard's mass (see `mirrorPath`) under its clumps, so no gaps show between them: its silhouette line and a flat `fill`. */
function beardMass(g: G, rig: HeadRig, tn: HairTone, half: readonly Pt[], fill: string): void {
  g.beginPath();
  mirrorPath(g, rig, half);
  g.lineJoin = 'round';
  g.strokeStyle = tn.line;
  g.lineWidth = LW.sil * 2;
  g.stroke();
  g.fillStyle = fill;
  g.fill();
}

/** A bare forearm from (x0, y0) (its elbow end, `w0` half wide) to the wrist at (x1, y1) (`w1`), shaded. */
function forearm(
  g: G,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w0: number,
  w1: number,
  skin: SkinTone,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  const path = (): void => {
    g.beginPath();
    g.moveTo(x0 + nx * w0, y0 + ny * w0);
    g.quadraticCurveTo(
      (x0 + x1) / 2 + nx * (w0 + w1) * 0.62,
      (y0 + y1) / 2 + ny * (w0 + w1) * 0.62,
      x1 + nx * w1,
      y1 + ny * w1,
    );
    g.lineTo(x1 - nx * w1, y1 - ny * w1);
    g.quadraticCurveTo(
      (x0 + x1) / 2 - nx * (w0 + w1) * 0.5,
      (y0 + y1) / 2 - ny * (w0 + w1) * 0.5,
      x0 - nx * w0,
      y0 - ny * w0,
    );
    g.closePath();
  };
  path();
  g.fillStyle = lin(g, x0 - nx * w0, y0 - ny * w0, x0 + nx * w0, y0 + ny * w0, [
    [0, skin.base],
    [0.55, skin.base],
    [0.57, skin.low],
    [1, skin.low],
  ]);
  g.fill();
  g.strokeStyle = skin.line;
  g.lineWidth = LW.inner;
  g.stroke();
}

/** A rolled-up sleeve: a soft cloth roll across the forearm at (x, y), `w` half wide, turned `rot`. */
function sleeveRoll(g: G, x: number, y: number, w: number, rot: number, col: string): void {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.moveTo(-w, -2.2);
  g.quadraticCurveTo(0, -3.6, w, -2.2);
  g.quadraticCurveTo(w + 1.6, 0.4, w, 2.6);
  g.quadraticCurveTo(0, 4, -w, 2.6);
  g.quadraticCurveTo(-w - 1.6, 0.4, -w, -2.2);
  g.closePath();
  g.fillStyle = lin(g, 0, -3.6, 0, 4, [
    [0, tint(col, 0.25)],
    [0.45, col],
    [1, tint(col, -0.45)],
  ]);
  g.fill();
  g.strokeStyle = tint(col, -0.7);
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(-w * 0.7, 0.4);
  g.quadraticCurveTo(0, 1.6, w * 0.6, 0.2);
  g.strokeStyle = tint(col, -0.4);
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ Bram Ironhide

/** Bram's rigs: square-set and steady, the shield held forward on his left, the sword up on his right. */
const BRAM_HEAD = { x: 51, y: 36.5, r: 17.5, tilt: -0.04, turn: 0.1, shape: 'square' } as const;
const BRAM_BODY: BodyRig = { x: 50, neckY: 67.5, shoulderY: 73, w: 35, turn: 0.1, neck: 8.5 };
/** The round shield, seen a little from the side. */
const BRAM_SHIELD = { x: 75.5, y: 86, rx: 19, ry: 20.5, rot: 0.12 } as const;
/** The sword: the guard at (x, y), the blade along `ang`, `len` long. */
const BRAM_SWORD = { x: 24.5, y: 83, ang: -Math.PI / 2 - 0.2, len: 58 } as const;
/** His plate: a blue-tinged steel, kept low in saturation so an outfit can gild it. */
const BRAM_STEEL = '#8ea2c2';
/** A steel gauntlet, passed to the hand painters as if it were skin. */
const GAUNTLET: SkinTone = {
  base: '#c4d0e2',
  low: '#6e7e9a',
  shade: 'rgba(40,60,100,0.6)',
  deep: 'rgba(30,40,70,0.6)',
  blush: 'rgba(0,0,0,0)',
  line: '#232c3c',
};

function bram(g: G): void {
  const T = bustTime();
  const rig: HeadRig = { ...BRAM_HEAD, skin: SKINS.warm };
  const hair = hairTone('#8a5a3a', {
    light: '#b8844f',
    dark: '#40261a',
    line: '#26140c',
    sheen: '#f2c48e',
  });
  const col = '#6fa8ff';
  const col2 = '#16305a';
  const pulse = T ? 0.5 + 0.5 * wave(2.2, 0.6) : 0.5;
  // the steady blue light of his ward behind him
  glow(g, 56, 54, 56, 'rgba(110,170,255,0.85)', 0.24 + 0.06 * pulse);
  bramWard(g, pulse);
  bramBody(g, col, col2);
  bustDress(g);
  paintNeck(g, rig, { w: 6.4, to: 68.5 });
  bramGorget(g);
  withHead(g, rig, () => bramHead(g, rig, hair));
  bramSword(g, col2, pulse);
  bramShield(g, col, col2, pulse);
  // motes of blue light drifting up
  embers(g, {
    seed: 63,
    n: 10,
    x0: 4,
    x1: 96,
    y0: 10,
    y1: 100,
    speed: 7,
    size: 0.9,
    core: 'rgba(225,240,255,0.95)',
    halo: 'rgba(110,170,255,0.8)',
  });
}

/** His ward: a dome of hexagonal light behind him, a shimmer running across its cells. */
function bramWard(g: G, pulse: number): void {
  const T = bustTime();
  const sw = T ? cyc(3.8, 1.1) : -1;
  const cells: number[][] = [[], []];
  for (const [R, n, a0] of [
    [41, 9, 0],
    [48.5, 10, 0.5],
  ] as const)
    for (let i = 0; i < n; i++) {
      const u = (i + a0 * 0.5) / (n - 1 + a0);
      const an = Math.PI * (1.06 + 0.88 * u);
      const cx = 52 + Math.cos(an) * R;
      const cy = 74 + Math.sin(an) * R;
      // the shimmer: cells near the running front go in the bright set
      const near = sw >= 0 && Math.abs(u - sw * 1.6 + 0.3) < 0.12;
      cells[near ? 1 : 0]!.push(cx, cy);
    }
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = 'rgba(150,205,255,0.9)';
  g.lineJoin = 'round';
  cells.forEach((list, k) => {
    if (!list.length) return;
    g.beginPath();
    for (let i = 0; i < list.length; i += 2) {
      const cx = list[i]!;
      const cy = list[i + 1]!;
      for (let j = 0; j <= 6; j++) {
        const a = (j / 6) * TAU + Math.PI / 6;
        const px = cx + Math.cos(a) * 4.1;
        const py = cy + Math.sin(a) * 4.1;
        if (j === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
    }
    g.globalAlpha = k ? 0.75 : 0.16 + 0.08 * pulse;
    g.lineWidth = k ? 0.9 : 0.6;
    g.stroke();
  });
  g.restore();
}

/** One layered pauldron: `n` steel lames stacked down the arm (the top one a dome), gold-edged. */
function pauldron(g: G, cx: number, cy: number, sd: -1 | 1, sc: number, rot: number, n: number): void {
  g.save();
  g.translate(cx, cy);
  g.rotate(rot);
  g.scale(sd * sc, sc);
  const line = tint(BRAM_STEEL, -0.72);
  for (let k = n - 1; k >= 0; k--) {
    const y0 = k * 5.4;
    const x0 = -10.5 + k * 0.4;
    const x1 = 12.5 + k * 1.3;
    const top = k === 0 ? 10 : 3.4;
    const mx = (x0 + x1) / 2;
    const lame = (): void => {
      g.beginPath();
      g.moveTo(x0, y0 + 2);
      g.bezierCurveTo(x0 + 1.5, y0 - top, x1 - 4, y0 - top, x1, y0 + 2);
      g.lineTo(x1 - 0.4, y0 + 7);
      g.quadraticCurveTo(mx, y0 + 9.8, x0 + 0.6, y0 + 7);
      g.closePath();
    };
    lame();
    g.fillStyle = metalFill(g, 0, y0 - top * 0.75, 0, y0 + 9.6, BRAM_STEEL);
    g.fill();
    g.strokeStyle = line;
    g.lineWidth = LW.inner / sc;
    g.stroke();
    // a gleam along the curve of the lame
    g.beginPath();
    g.moveTo(x0 + 2.4, y0 + (k === 0 ? -1 : 2.2));
    g.quadraticCurveTo(mx - 1, y0 - top * 0.55 + 1.2, x1 - 3.4, y0 + (k === 0 ? -0.6 : 2.2));
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = (k === 0 ? 1.1 : 0.7) / sc;
    g.stroke();
    goldEdge(
      g,
      () => {
        g.beginPath();
        g.moveTo(x1 - 0.5, y0 + 6.8);
        g.quadraticCurveTo(mx, y0 + 9.6, x0 + 0.7, y0 + 6.8);
      },
      1.1 / sc,
    );
  }
  // gold rivets down the dome
  g.beginPath();
  for (const [x, y] of [
    [-6.6, 3.2],
    [0.8, 1.2],
    [8.2, 3.2],
  ] as const) {
    g.moveTo(x + 0.95, y);
    g.arc(x, y, 0.95, 0, TAU);
  }
  g.fillStyle = GOLD.base;
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.4 / sc;
  g.stroke();
  g.restore();
}

function bramBody(g: G, col: string, col2: string): void {
  const b = BRAM_BODY;
  // the padded blue surcoat under the plate
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 14, 70, 86, 104, col2);
  g.fill();
  g.strokeStyle = tint(col2, -0.6);
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, () => bodyPath(g, b), 0.5);
  // the breastplate, a ridge down its middle
  const plate = (): void => {
    g.beginPath();
    g.moveTo(26.5, 104);
    g.bezierCurveTo(26, 93, 29, 84, 37, 79.5);
    g.quadraticCurveTo(51, 75.5, 65, 79.5);
    g.bezierCurveTo(73, 84, 76, 93, 75.5, 104);
    g.closePath();
  };
  plate();
  g.fillStyle = metalFill(g, 32, 77, 66, 104, BRAM_STEEL);
  g.fill();
  // the far side of the ridge in shadow, a gleam on the near side
  g.beginPath();
  g.moveTo(51, 77.4);
  g.quadraticCurveTo(52.6, 90, 51.8, 104);
  g.lineTo(75.5, 104);
  g.bezierCurveTo(76, 93, 73, 84, 65, 79.5);
  g.quadraticCurveTo(58, 77.6, 51, 77.4);
  g.fillStyle = 'rgba(30,44,80,0.3)';
  g.fill();
  g.beginPath();
  g.moveTo(46.8, 80.2);
  g.quadraticCurveTo(48.4, 90, 47.8, 102);
  g.lineTo(46.2, 102);
  g.quadraticCurveTo(46.6, 90, 45.2, 80.6);
  g.closePath();
  g.fillStyle = 'rgba(255,255,255,0.6)';
  g.fill();
  g.strokeStyle = tint(BRAM_STEEL, -0.72);
  g.lineWidth = LW.sil;
  plate();
  g.stroke();
  g.beginPath();
  g.moveTo(51, 77.4);
  g.quadraticCurveTo(52.6, 90, 51.8, 104);
  g.lineWidth = LW.inner;
  g.stroke();
  goldEdge(g, () => {
    g.beginPath();
    g.moveTo(29.5, 86);
    g.bezierCurveTo(31.5, 82, 33.5, 80.6, 37, 79.5);
    g.quadraticCurveTo(51, 75.5, 65, 79.5);
    g.bezierCurveTo(68.5, 80.6, 70.5, 82, 72.5, 86);
  });
  embroidery(
    g,
    [
      [33, 82.6],
      [42, 79.6],
      [51, 78.8],
      [60, 79.6],
      [69, 82.6],
    ],
    GOLD.base,
    { kind: 'diamonds', step: 3.4, size: 0.7 },
  );
  // the furnace-sun on his chest: gold rays round a blue enamel heart
  const sx = 50.5;
  const sy = 90;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2;
    const a1 = a + 0.2;
    const a2 = a - 0.2;
    g.moveTo(sx + Math.cos(a1) * 3, sy + Math.sin(a1) * 3);
    g.lineTo(sx + Math.cos(a) * (i % 2 ? 5.2 : 6.6), sy + Math.sin(a) * (i % 2 ? 5.2 : 6.6));
    g.lineTo(sx + Math.cos(a2) * 3, sy + Math.sin(a2) * 3);
    g.closePath();
  }
  g.fillStyle = lin(g, sx - 5, sy - 6, sx + 5, sy + 6, [
    [0, GOLD.hi],
    [0.45, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  gem(g, sx, sy, 2.7, col, { glow: 0.55 });
  // the pauldrons, the near one larger (the far one is mostly behind the shield)
  pauldron(g, 81.5, 75, 1, 0.98, 0.34, 2);
  pauldron(g, 19.5, 75.5, -1, 1.12, -0.34, 3);
}

/** The gorget round his throat: two gold-edged steel lames and a sapphire. */
function bramGorget(g: G): void {
  const line = tint(BRAM_STEEL, -0.72);
  for (let k = 1; k >= 0; k--) {
    const y0 = 66.6 + k * 3.4;
    const w = 11.6 + k * 3.6;
    const top = (): void => {
      g.beginPath();
      g.moveTo(51.2 - w, y0 + 0.6);
      g.quadraticCurveTo(51.2, y0 + 7, 51.2 + w, y0 + 0.6);
    };
    top();
    g.lineTo(51.2 + w + 1, y0 + 5);
    g.quadraticCurveTo(51.2, y0 + 11.6, 51.2 - w - 1, y0 + 5);
    g.closePath();
    g.fillStyle = metalFill(g, 0, y0 + 1, 0, y0 + 9, BRAM_STEEL);
    g.fill();
    g.strokeStyle = line;
    g.lineWidth = LW.inner;
    g.stroke();
    goldEdge(g, top, 0.9);
  }
  gem(g, 51.2, 77.8, 1.6, '#4a9aff', { glow: 0 });
}

function bramHead(g: G, rig: HeadRig, hair: HairTone): void {
  const spec: FaceSpec = {
    eye: { ...EYES.male, h: 4.2, slant: 0.2, lid: 0.18, lash: 1.25 },
    iris: '#4a8ae8',
    lash: '#1e120c',
    brow: '#3a2216',
    browW: 2.05,
    expr: {
      mouth: 'smile',
      tilt: 0.6,
      arch: 0.55,
      raise: -0.35,
      raiseR: 0.05,
      lid: 0.04,
      squint: 0.32,
      blush: 0.4,
    },
    look: 0.06,
    phase: 1.3,
  };
  paintHead(g, rig, spec);
  const m = faceMarks(rig);
  // the bridge of a strong nose
  g.beginPath();
  g.moveTo(m.nose[0] + 0.8 * m.k, m.nose[1] - 3.4 * m.k);
  g.quadraticCurveTo(
    m.nose[0] + 1.6 * m.k,
    m.nose[1] - 1.6 * m.k,
    m.nose[0] + 1.2 * m.k,
    m.nose[1] + 0.2 * m.k,
  );
  g.strokeStyle = 'rgba(150,60,70,0.5)';
  g.lineWidth = 0.5 * m.k;
  g.stroke();
  // the trimmed beard: narrow sideburns down to a full jaw, cel-shaded, a few clean locks at the
  // chin; his cheeks and smile kept clear under a short moustache
  const outer: Pt[] = [
    [0, 1.5],
    [0.3, 1.46],
    [0.6, 1.33],
    [0.82, 1.12],
    [0.96, 0.84],
  ];
  beardMass(
    g,
    rig,
    hair,
    [
      ...outer,
      [1.02, 0.5],
      [1.01, 0.16],
      [0.89, 0.14],
      [0.88, 0.5],
      [0.8, 0.7],
      [0.64, 0.84],
      [0.48, 0.94],
      [0.4, 1.04],
      [0.3, 1.12],
      [0.14, 1.15],
      [0, 1.15],
    ],
    hair.base,
  );
  // the shadow under the jaw, and a broad highlight down the lit side
  g.beginPath();
  mirrorPath(g, rig, [...outer, [0.9, 0.88], [0.74, 1.08], [0.5, 1.24], [0.24, 1.31], [0, 1.33]]);
  g.fillStyle = mix(hair.base, hair.dark, 0.72);
  g.fill();
  const band = (
    [
      [-0.96, 0.36],
      [-0.95, 0.62],
      [-0.89, 0.86],
      [-0.76, 1.04],
      [-0.6, 1.14],
      [-0.62, 1.06],
      [-0.74, 0.92],
      [-0.84, 0.72],
      [-0.88, 0.44],
    ] as const
  ).map(([u, v]) => facePt(rig, u, v));
  g.beginPath();
  g.moveTo(band[0]![0], band[0]![1]);
  smoothThrough(g, band);
  g.closePath();
  g.fillStyle = hair.light;
  g.fill();
  paintClumps(
    g,
    rig,
    hair,
    [
      [0.66, 0.98, 0.76, 1.36, 0.4, 0.04],
      [0.36, 1.1, 0.42, 1.58, 0.46, 0.03],
      [0, 1.14, 0, 1.66, 0.48, 0],
    ],
    { root: false },
  );
  const nv = (m.nose[1] - rig.y) / rig.r + 0.1;
  paintClumps(g, rig, hair, [[0.05, nv - 0.01, 0.44, nv + 0.15, 0.2, 0.08]]);
  // short hair, swept up and to the side
  hairCap(g, rig, hair, { vol: 0.13, low: 0.02, ring: 0.9 });
  const fr = fringeLocks(rig, {
    n: 6,
    part: -0.55,
    sweep: 0.5,
    reach: -0.5,
    sideReach: 0.28,
    w: 0.5,
    jag: 0.08,
    seed: 13,
    strands: 0,
    sway: 0.03,
  });
  fringeShadow(g, rig, fr, 1.8);
  const crown = spikyLocks(rig, { n: 7, len: 0.26, w: 0.58, up: 0.55, spread: 1.15, seed: 4 });
  const burns = sideLocks(rig, { len: 0.42, n: 1, w: 0.26, curl: 0.04, sway: 0.02 });
  paintLocks(g, [...crown, ...burns], { tone: hair, sheen: 0.3, rim: 0.3, strands: false, sep: 0.3 });
  paintLocks(g, fr, {
    tone: hair,
    y0: rig.y - rig.r * 1.15,
    y1: rig.y - rig.r * 0.2,
    sheen: 0.4,
    rim: 0.3,
    strands: false,
    sep: 0.3,
    ring: rig,
  });
  paintBrows(g, rig, spec, 0.95);
}

function bramSword(g: G, col2: string, pulse: number): void {
  const T = bustTime();
  const { x: ox, y: oy, ang, len: L } = BRAM_SWORD;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const W = (u: number, v: number): [number, number] => [ox + ca * u - sa * v, oy + sa * u + ca * v];
  const blade = (): void => {
    g.beginPath();
    g.moveTo(1.5, -2.9);
    g.lineTo(L - 9, -2.4);
    g.lineTo(L, 0);
    g.lineTo(L - 9, 2.4);
    g.lineTo(1.5, 2.9);
    g.closePath();
  };
  // the ward's light along the blade
  const [mx, my] = W(L * 0.55, 0);
  glow(g, mx, my, 26, 'rgba(130,190,255,0.9)', 0.22 + 0.12 * pulse);
  g.save();
  g.translate(ox, oy);
  g.rotate(ang);
  // the grip, wrapped in blue leather, and the gold pommel (mostly under his hand)
  g.beginPath();
  g.rect(-15.5, -1.9, 16, 3.8);
  g.fillStyle = lin(g, 0, -1.9, 0, 1.9, [
    [0, tint(col2, 0.4)],
    [1, tint(col2, -0.4)],
  ]);
  g.fill();
  g.strokeStyle = '#0c1424';
  g.lineWidth = LW.inner;
  g.stroke();
  ellipse(g, -17.4, 0, 2.6, 3);
  g.fillStyle = lin(g, -20, -3, -15, 3, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.stroke();
  // the blade: a lit bevel and a shadowed one, a fuller down the middle
  blade();
  g.fillStyle = lin(g, 0, -2.9, 0, 2.9, [
    [0, '#ffffff'],
    [0.46, '#d4def0'],
    [0.5, '#8e9cb8'],
    [1, '#5c6a86'],
  ]);
  g.fill();
  g.strokeStyle = '#26303f';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(3.5, 0);
  g.lineTo(L - 17, 0);
  g.strokeStyle = 'rgba(60,80,124,0.75)';
  g.lineWidth = 1;
  g.stroke();
  // a cold blue light on the edges, breathing with the ward
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.3 + 0.25 * pulse;
  blade();
  g.strokeStyle = 'rgba(140,200,255,0.95)';
  g.lineWidth = 1.4;
  g.stroke();
  g.restore();
  // a light running up the blade now and then
  const gu = T ? cyc(4.2, 2.2) : 1;
  if (gu < 0.28) {
    const p = (L + 10) * (gu / 0.28) - 5;
    g.save();
    blade();
    g.clip();
    g.fillStyle = lin(g, p - 6, 0, p + 6, 0, [
      [0, 'rgba(255,255,255,0)'],
      [0.5, 'rgba(255,255,255,0.95)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.fillRect(p - 6, -4, 12, 8);
    g.restore();
  }
  // the gold crossguard, its quillons flaring toward the blade, a sapphire at its heart
  g.beginPath();
  g.moveTo(-1.8, 0);
  g.lineTo(-1.4, -8.4);
  g.quadraticCurveTo(-1.3, -10.6, 1.8, -11.2);
  g.quadraticCurveTo(0.3, -9.6, 1, -7.8);
  g.lineTo(1.3, 0);
  g.lineTo(1, 7.8);
  g.quadraticCurveTo(0.3, 9.6, 1.8, 11.2);
  g.quadraticCurveTo(-1.3, 10.6, -1.4, 8.4);
  g.closePath();
  g.fillStyle = lin(g, 0, -11, 0, 11, [
    [0, GOLD.hi],
    [0.4, GOLD.base],
    [0.75, GOLD.mid],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  gem(g, -0.2, 0, 1.6, '#4a9aff', { glow: 0.45, setting: null });
  g.restore();
  // the tip catching the light as the gleam reaches it
  if (gu > 0.24 && gu < 0.42) {
    const [tx, ty] = W(L - 1, 0);
    sparkle(g, tx, ty, 7 * Math.sin(((gu - 0.24) / 0.18) * Math.PI), '#ffffff', 1, 0.3);
  }
  // the vambrace and the gauntlet on the grip
  const [hx, hy] = W(-7.6, 0);
  const brace = (): void => {
    g.beginPath();
    g.moveTo(hx - 9.5, 104);
    g.lineTo(hx - 6.2, hy + 3.6);
    g.lineTo(hx + 5.6, hy + 4.8);
    g.lineTo(hx + 7.6, 104);
    g.closePath();
  };
  brace();
  g.fillStyle = metalFill(g, hx - 8, 0, hx + 8, 0, BRAM_STEEL);
  g.fill();
  g.strokeStyle = '#232c3c';
  g.lineWidth = LW.inner;
  g.stroke();
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(hx - 6.4, hy + 4);
      g.lineTo(hx + 5.8, hy + 5.2);
    },
    1.2,
  );
  handGrip(g, hx, hy, 1.08, ang, GAUNTLET);
}

function bramShield(g: G, col: string, col2: string, pulse: number): void {
  const T = bustTime();
  const { x, y, rx, ry, rot } = BRAM_SHIELD;
  const disc = (k: number): void => ellipse(g, x, y, rx * k, ry * k, rot);
  // Shield Slam: a ring of light rolling out from the rim every few seconds (not at rest)
  const u = T ? cyc(3.8, 1.1) : 1;
  if (u < 0.5) {
    const e = u / 0.5;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.85 * (1 - e) * (1 - e);
    disc(1.02 + e * 0.62);
    g.strokeStyle = 'rgba(160,214,255,0.95)';
    g.lineWidth = 0.8 + 3.4 * (1 - e);
    g.stroke();
    g.restore();
  }
  glow(g, x, y, 30, 'rgba(120,180,255,0.9)', 0.22 + 0.12 * pulse);
  // the steel rim and the blue enamel face
  disc(1);
  g.fillStyle = metalFill(g, x - rx, y - ry, x + rx * 0.6, y + ry, BRAM_STEEL);
  g.fill();
  g.strokeStyle = '#1c2434';
  g.lineWidth = LW.sil;
  g.stroke();
  disc(0.8);
  g.fillStyle = rad(
    g,
    x,
    y,
    rx * 0.85,
    [
      [0, tint(col, 0.1)],
      [0.5, tint(col, -0.28)],
      [1, col2],
    ],
    x - rx * 0.3,
    y - ry * 0.35,
    0,
  );
  g.fill();
  goldEdge(g, () => disc(0.8), 1.3);
  // rivets round the rim
  g.beginPath();
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.26;
    const px = Math.cos(a) * rx * 0.9;
    const py = Math.sin(a) * ry * 0.9;
    const qx = x + px * cr - py * sr;
    const qy = y + px * sr + py * cr;
    g.moveTo(qx + 0.9, qy);
    g.arc(qx, qy, 0.9, 0, TAU);
  }
  g.fillStyle = '#eef4ff';
  g.fill();
  g.strokeStyle = '#1c2434';
  g.lineWidth = 0.4;
  g.stroke();
  // the sunburst in gold across the face
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU - Math.PI / 2 + rot;
    const len = i % 3 === 0 ? 0.76 : 0.56;
    const w = i % 3 === 0 ? 0.16 : 0.12;
    g.moveTo(x + Math.cos(a + w) * rx * 0.24, y + Math.sin(a + w) * ry * 0.24);
    g.lineTo(x + Math.cos(a) * rx * len, y + Math.sin(a) * ry * len);
    g.lineTo(x + Math.cos(a - w) * rx * 0.24, y + Math.sin(a - w) * ry * 0.24);
    g.closePath();
  }
  g.fillStyle = lin(g, x - rx * 0.6, y - ry * 0.6, x + rx * 0.6, y + ry * 0.6, [
    [0, GOLD.hi],
    [0.4, GOLD.base],
    [1, GOLD.mid],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.45;
  g.stroke();
  // the boss: a gold dome with the ward's light burning in it
  halo(g, x, y, 9 + 1.5 * pulse, 'rgba(150,210,255,0.9)', 0.55 + 0.3 * pulse);
  ellipse(g, x, y, 5.4, 5.8, rot);
  g.fillStyle = rad(
    g,
    x,
    y,
    6,
    [
      [0, GOLD.hi],
      [0.45, GOLD.base],
      [1, GOLD.low],
    ],
    x - 1.8,
    y - 2,
    0,
  );
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  gem(g, x, y, 2.9, '#5ab4ff', { setting: null, glow: 0.5 + 0.3 * pulse });
  rimEdge(g, () => disc(1), 0.75, 1.6);
  // a gleam sweeping across the steel every few seconds
  const s = T ? cyc(4.4, 0.4) : 1;
  if (s < 0.24) {
    const gx = x - rx * 1.4 + (s / 0.24) * rx * 2.8;
    g.save();
    disc(1);
    g.clip();
    g.translate(gx, y);
    g.rotate(0.5);
    g.fillStyle = lin(g, -4, 0, 4, 0, [
      [0, 'rgba(255,255,255,0)'],
      [0.5, 'rgba(255,255,255,0.65)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.fillRect(-4, -28, 8, 56);
    g.restore();
  }
  glint(g, x - rx * 0.62, y - ry * 0.66, 5.5, 4.4, 2.6);
}

// ------------------------------------------------------------------ Oren Coalheart

/** Oren's rigs: leaning in, head cocked toward the gadget he holds up, wrench on his shoulder. */
const OREN_HEAD = { x: 46, y: 41, r: 16.5, tilt: 0.1, turn: -0.14, shape: 'soft' } as const;
const OREN_BODY: BodyRig = { x: 47, neckY: 68.6, shoulderY: 75.5, w: 30, turn: -0.2, neck: 6.4 };
/** The coal-heart gadget: a gear ring round a glowing coal, on a brass handle. */
const OREN_GADGET = { x: 79.5, y: 52, r: 8.5 } as const;
/** The wrench: his fist at (x, y), the shaft along `ang`. */
const OREN_WRENCH = { x: 21, y: 92, ang: -Math.PI / 2 - 0.36 } as const;

function oren(g: G): void {
  const T = bustTime();
  const rig: HeadRig = { ...OREN_HEAD, skin: SKINS.deep };
  const hair = hairTone('#3a2a20', {
    light: '#6e5040',
    dark: '#120a06',
    line: '#0a0504',
    sheen: '#d0a888',
  });
  const col = '#e0b88c';
  const col2 = '#4a3220';
  const heat = T ? 0.8 + 0.14 * wave(4.1) + 0.06 * wave(9.7) : 0.85;
  // the coal's warmth behind him
  glow(g, 66, 50, 52, 'rgba(255,150,60,0.88)', 0.24 + 0.08 * heat);
  // the messy back of his hair, spiking out round his head
  withHead(g, rig, () =>
    paintLocks(g, spikyLocks(rig, { n: 9, len: 0.62, w: 0.6, up: 0.3, spread: 1.7, seed: 23 }), {
      tone: hair,
      sheen: 0.3,
      rim: 0.6,
      strands: false,
    }),
  );
  orenBody(g, col, col2);
  bustDress(g);
  paintNeck(g, rig, { w: 5, to: 69.8 });
  orenCollar(g, col);
  withHead(g, rig, () => orenHead(g, rig, hair));
  orenWrench(g, rig.skin, col);
  orenGadget(g, rig.skin, col, heat);
  // sparks drifting up off the gadget
  embers(g, { seed: 29, n: 12, x0: 62, x1: 96, y0: 12, y1: 64, speed: 13, size: 0.9 });
}

function orenBody(g: G, col: string, col2: string): void {
  const b = OREN_BODY;
  // the work shirt
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 18, 72, 80, 104, col);
  g.fill();
  g.strokeStyle = tint(col, -0.7);
  g.lineWidth = LW.sil;
  g.stroke();
  folds(
    g,
    [
      { x0: 24, y0: 82, x1: 22, y1: 100, bend: -1, w: 1.4 },
      { x0: 66, y0: 81, x1: 70, y1: 100, bend: 1, w: 1.5 },
      { x0: 31, y0: 77, x1: 35, y1: 90, bend: 0.6, w: 0.9 },
    ],
    'rgba(120,70,40,0.42)',
  );
  // the arms hanging at his sides under the shirt, and its shoulder seams
  g.beginPath();
  g.moveTo(25.4, 84);
  g.quadraticCurveTo(23.6, 94, 25, 104);
  g.moveTo(68.6, 83.4);
  g.quadraticCurveTo(70.6, 94, 69.4, 104);
  g.moveTo(37.2, 70.6);
  g.quadraticCurveTo(28, 73.6, 21.4, 79.6);
  g.moveTo(56.8, 70.4);
  g.quadraticCurveTo(66, 73.2, 72.8, 79.4);
  g.strokeStyle = tint(col, -0.55);
  g.lineWidth = LW.inner;
  g.stroke();
  rimLight(g, () => bodyPath(g, b), 0.55);
  // the leather apron: a bib on straps, brass buckles, stitching round its edge
  const bib = (): void => {
    g.beginPath();
    g.moveTo(35.8, 104);
    g.lineTo(37.4, 84);
    g.quadraticCurveTo(46.5, 82.4, 55.6, 84);
    g.lineTo(57.4, 104);
    g.closePath();
  };
  g.beginPath();
  for (const [x0, y0, x1, y1] of [
    [37.6, 85, 34.6, 71.4],
    [55.4, 85, 58.6, 70.6],
  ] as const) {
    g.moveTo(x0 - 1.5, y0);
    g.lineTo(x1 - 1.3, y1);
    g.lineTo(x1 + 1.3, y1 - 0.2);
    g.lineTo(x0 + 1.5, y0);
    g.closePath();
  }
  g.fillStyle = tint(col2, 0.1);
  g.fill();
  g.strokeStyle = tint(col2, -0.7);
  g.lineWidth = LW.inner;
  g.stroke();
  bib();
  g.fillStyle = clothFill(g, 36, 83, 58, 104, col2);
  g.fill();
  g.strokeStyle = tint(col2, -0.7);
  g.lineWidth = LW.sil;
  g.stroke();
  rimEdge(g, bib, 0.55, 1.1);
  embroidery(
    g,
    [
      [38.6, 102],
      [39.8, 86],
      [46.5, 85],
      [53.4, 86],
      [55.6, 102],
    ],
    tint(col, 0.1),
    { kind: 'dots', step: 1.8, size: 0.5 },
  );
  // the pocket and the tools in it: a screwdriver, a pencil
  g.beginPath();
  g.moveTo(44.4, 95.6);
  g.lineTo(44.4, 87.2);
  g.lineTo(45.8, 86.4);
  g.lineTo(46.2, 95.6);
  g.closePath();
  g.fillStyle = '#d8402a';
  g.fill();
  g.strokeStyle = '#3a0c06';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(49.6, 95.6);
  g.lineTo(50.2, 87.6);
  g.lineTo(50.9, 86.2);
  g.lineTo(51.4, 87.8);
  g.lineTo(51.2, 95.6);
  g.closePath();
  g.fillStyle = '#f2c24a';
  g.fill();
  g.stroke();
  const pocket = (): void => {
    g.beginPath();
    g.moveTo(41.6, 92);
    g.lineTo(53.4, 92);
    g.lineTo(53, 101.5);
    g.quadraticCurveTo(47.5, 103, 42, 101.5);
    g.closePath();
  };
  pocket();
  g.fillStyle = clothFill(g, 42, 92, 53, 102, tint(col2, 0.12));
  g.fill();
  g.strokeStyle = tint(col2, -0.7);
  g.stroke();
  embroidery(
    g,
    [
      [42.8, 93.2],
      [52.2, 93.2],
    ],
    tint(col, 0.1),
    { kind: 'dots', step: 1.6, size: 0.45 },
  );
  // the buckles
  for (const x of [37.6, 55.4]) {
    g.beginPath();
    g.rect(x - 2, 83.2, 4, 3.6);
    g.fillStyle = metalFill(g, x - 2, 83, x + 2, 87, BRASS.base);
    g.fill();
    g.strokeStyle = BRASS.line;
    g.lineWidth = LW.inner;
    g.stroke();
  }
  // a brass gear badge pinned to his strap, slowly turning
  const T = bustTime();
  const gx = 35.6;
  const gy = 77.2;
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + T * 0.7;
    const rr = i % 2 ? 2.3 : 3.1;
    if (i === 0) g.moveTo(gx + Math.cos(a) * rr, gy + Math.sin(a) * rr);
    else g.lineTo(gx + Math.cos(a) * rr, gy + Math.sin(a) * rr);
  }
  g.closePath();
  g.moveTo(gx + 0.9, gy);
  g.arc(gx, gy, 0.9, 0, TAU, true);
  g.fillStyle = metalFill(g, gx - 3, gy - 3, gx + 3, gy + 3, BRASS.base);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.lineWidth = LW.inner;
  g.stroke();
  // soot on the leather
  g.fillStyle = 'rgba(30,18,14,0.35)';
  ellipse(g, 54, 97, 2.6, 1.3, -0.4);
  g.fill();
}

/** The open collar of his shirt and a red bandana knotted at his throat. */
function orenCollar(g: G, col: string): void {
  const x = 46.6;
  // collar points
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(x + sd * 4, 69.6);
    g.lineTo(x + sd * 10.6, 70.6);
    g.lineTo(x + sd * 7.6, 77.4);
    g.closePath();
  }
  g.fillStyle = lin(g, 0, 69, 0, 78, [
    [0, tint(col, 0.35)],
    [1, tint(col, -0.2)],
  ]);
  g.fill();
  g.strokeStyle = tint(col, -0.7);
  g.lineWidth = LW.inner;
  g.stroke();
  // the bandana: a band round the neck, a knot and its two ends
  const red = '#d8402a';
  g.beginPath();
  g.moveTo(x - 5.4, 68.6);
  g.quadraticCurveTo(x, 72.4, x + 5.4, 68.6);
  g.lineTo(x + 5.2, 70.6);
  g.quadraticCurveTo(x, 74.6, x - 5.2, 70.6);
  g.closePath();
  g.moveTo(x - 0.6, 72.6);
  g.lineTo(x - 4.4, 78.6);
  g.lineTo(x - 1.6, 79.4);
  g.lineTo(x + 0.6, 73.4);
  g.closePath();
  g.moveTo(x + 0.4, 72.8);
  g.lineTo(x + 3.6, 77.8);
  g.lineTo(x + 5.6, 76.4);
  g.lineTo(x + 1.6, 72.4);
  g.closePath();
  g.fillStyle = lin(g, 0, 68, 0, 80, [
    [0, tint(red, 0.2)],
    [1, tint(red, -0.4)],
  ]);
  g.fill();
  g.strokeStyle = tint(red, -0.72);
  g.stroke();
  ellipse(g, x, 72.8, 1.9, 1.6);
  g.fillStyle = tint(red, 0.1);
  g.fill();
  g.stroke();
  embroidery(
    g,
    [
      [x - 4.2, 70.4],
      [x, 72.6],
      [x + 4.2, 70.4],
    ],
    '#ffe8d0',
    { kind: 'dots', step: 2.1, size: 0.42 },
  );
}

function orenHead(g: G, rig: HeadRig, hair: HairTone): void {
  const spec: FaceSpec = {
    eye: { ...EYES.young, lid: 0.04 },
    iris: '#2fb889',
    lash: '#140a08',
    brow: '#1a100a',
    browW: 1.35,
    expr: {
      mouth: 'grin',
      tilt: -0.6,
      arch: 1.5,
      raise: 0.9,
      raiseR: 1.5,
      lid: 0,
      squint: 0.28,
      blush: 0.9,
    },
    look: 0.14,
    phase: 0.7,
  };
  paintHead(g, rig, spec);
  // soot: a smudge across his cheek and a dab on his nose
  const m = faceMarks(rig);
  g.fillStyle = 'rgba(30,18,14,0.42)';
  g.beginPath();
  g.ellipse(m.eyeR[0] + 1.6, m.eyeR[1] + 7.4, 3.4, 1.4, -0.35, 0, TAU);
  g.moveTo(m.nose[0] + 1.4, m.nose[1] - 2);
  g.ellipse(m.nose[0] + 0.4, m.nose[1] - 2, 1, 0.7, 0.3, 0, TAU);
  g.moveTo(m.eyeL[0] - 2, m.eyeL[1] - 8.4);
  g.ellipse(m.eyeL[0] - 3.4, m.eyeL[1] - 8.4, 1.4, 0.8, 0.4, 0, TAU);
  g.fill();
  // messy hair: the cap, a jagged fringe and locks at the temples
  hairCap(g, rig, hair, { vol: 0.14, ring: 0.8 });
  const fr = fringeLocks(rig, {
    n: 7,
    part: 0.2,
    sweep: -0.25,
    reach: -0.24,
    w: 0.5,
    jag: 0.3,
    seed: 17,
    strands: 2,
    sway: 0.06,
  });
  fringeShadow(g, rig, fr);
  paintLocks(g, sideLocks(rig, { len: 0.95, n: 1, w: 0.38, curl: 0.3, sway: 0.07 }), {
    tone: hair,
    sheen: 0.4,
    rim: 0.55,
    strands: false,
  });
  paintLocks(g, fr, {
    tone: hair,
    y0: rig.y - rig.r * 1.1,
    y1: rig.y + rig.r * 0.1,
    rim: 0.5,
    ring: rig,
    ringA: 0.8,
  });
  paintLocks(g, spikyLocks(rig, { n: 5, len: 0.32, w: 0.46, up: 0.9, spread: 0.75, seed: 31 }), {
    tone: hair,
    sheen: 0.6,
    rim: 0.5,
    strands: false,
  });
  orenGoggles(g, rig);
  paintBrows(g, rig, spec, 0.9);
}

/** Brass goggles pushed up on his forehead, the lenses glowing, a light sweeping across them now and then. */
function orenGoggles(g: G, rig: HeadRig): void {
  const T = bustTime();
  const { x, y, r } = rig;
  const k = r / 17;
  const t = rig.turn ?? 0;
  const by = y - r * 0.6;
  // the strap round his head
  g.beginPath();
  g.moveTo(x - r * 1.08, by + r * 0.16);
  g.quadraticCurveTo(x, by - r * 0.38, x + r * 1.08, by + r * 0.16);
  g.lineTo(x + r * 1.06, by + r * 0.36);
  g.quadraticCurveTo(x, by - r * 0.16, x - r * 1.06, by + r * 0.36);
  g.closePath();
  g.fillStyle = lin(g, 0, by - r * 0.3, 0, by + r * 0.36, [
    [0, '#6a4a32'],
    [1, '#2a1a10'],
  ]);
  g.fill();
  g.strokeStyle = '#140a06';
  g.lineWidth = LW.inner;
  g.stroke();
  const lens: [number, number, number][] = [
    [x - r * (0.4 + 0.08 * t) + t * 0.15 * r, by - r * 0.05, 1 + 0.06 * t],
    [x + r * (0.4 - 0.08 * t) + t * 0.15 * r, by - r * 0.05, 1 - 0.08 * t],
  ];
  // the brass cups, the bridge between them
  g.beginPath();
  g.moveTo(lens[0]![0] + 3, by - r * 0.1);
  g.lineTo(lens[1]![0] - 3, by - r * 0.1);
  g.strokeStyle = BRASS.line;
  g.lineWidth = 2.2 * k;
  g.stroke();
  g.strokeStyle = BRASS.base;
  g.lineWidth = 1.1 * k;
  g.stroke();
  g.beginPath();
  for (const [lx, ly, s] of lens) {
    g.moveTo(lx + 5.4 * k * s, ly);
    g.ellipse(lx, ly, 5.4 * k * s, 5 * k, 0, 0, TAU);
  }
  g.fillStyle = metalFill(g, x - r * 0.6, by - 5 * k, x + r * 0.4, by + 5 * k, BRASS.base);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.lineWidth = LW.inner;
  g.stroke();
  const pulse = T ? 0.7 + 0.3 * wave(3.3, 0.5) : 0.75;
  for (const [lx, ly, s] of lens) {
    halo(g, lx, ly, 7 * k, 'rgba(110,230,255,0.9)', 0.5 * pulse);
    ellipse(g, lx, ly, 3.7 * k * s, 3.4 * k);
    g.fillStyle = rad(
      g,
      lx,
      ly,
      3.8 * k,
      [
        [0, '#e6ffff'],
        [0.45, '#5ae0ff'],
        [1, '#0a6a8a'],
      ],
      lx - 1,
      ly - 1,
      0,
    );
    g.fill();
  }
  g.fillStyle = '#ffffff';
  g.beginPath();
  for (const [lx, ly] of lens) g.ellipse(lx - 1.3 * k, ly - 1.2 * k, 1.2 * k, 0.75 * k, -0.5, 0, TAU);
  g.fill();
  // a light sweeping across both lenses now and then
  const su = T ? cyc(4.6, 2) : 1;
  if (su < 0.25) {
    const e = su / 0.25;
    g.save();
    g.beginPath();
    for (const [lx, ly, s] of lens) {
      g.moveTo(lx + 3.7 * k * s, ly);
      g.ellipse(lx, ly, 3.7 * k * s, 3.4 * k, 0, 0, TAU);
    }
    g.clip();
    g.translate(lens[0]![0] - 6 + e * (lens[1]![0] - lens[0]![0] + 12), by);
    g.rotate(0.45);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillRect(-1.3, -7, 2.6, 14);
    g.restore();
  }
}

function orenWrench(g: G, skin: SkinTone, col: string): void {
  const T = bustTime();
  const { x, y } = OREN_WRENCH;
  const ang = OREN_WRENCH.ang + (T ? 0.03 * wave(2.1, 0.4) : 0);
  const steel = '#a8b4c4';
  // his forearm and rolled sleeve
  forearm(g, 16.5, 106, x + 1, y + 3, 5.4, 4, skin);
  sleeveRoll(g, 17, 101, 6.6, 0.12, col);
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  // the shaft
  g.beginPath();
  g.moveTo(-9, -2.3);
  g.lineTo(31, -1.9);
  g.lineTo(31, 1.9);
  g.lineTo(-9, 2.3);
  g.closePath();
  g.fillStyle = metalFill(g, 0, -2.3, 0, 2.3, steel);
  g.fill();
  g.strokeStyle = '#1e2430';
  g.lineWidth = LW.inner;
  g.stroke();
  // the head: two jaws round the open mouth
  const head = (): void => {
    g.beginPath();
    g.moveTo(30, -4.4);
    g.quadraticCurveTo(32.6, -7.4, 36, -7.4);
    g.lineTo(43, -6.4);
    g.lineTo(43.4, -2.8);
    g.lineTo(37.4, -2.6);
    g.quadraticCurveTo(35.8, 0, 37.4, 2.6);
    g.lineTo(42.4, 2.8);
    g.lineTo(42, 6.6);
    g.lineTo(36, 7.4);
    g.quadraticCurveTo(32.6, 7.4, 30, 4.4);
    g.closePath();
  };
  head();
  g.fillStyle = metalFill(g, 30, -7.4, 42, 7.4, steel);
  g.fill();
  g.strokeStyle = '#1e2430';
  g.stroke();
  // the knurled brass adjusting screw
  g.beginPath();
  g.rect(32.2, 3.2, 3.6, 3);
  g.fillStyle = metalFill(g, 32, 3, 36, 6.4, BRASS.base);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.stroke();
  g.beginPath();
  for (const u of [33.1, 34, 34.9]) {
    g.moveTo(u, 3.3);
    g.lineTo(u, 6.1);
  }
  g.lineWidth = 0.35;
  g.stroke();
  g.restore();
  handGrip(g, x, y, 1, ang, skin);
  const hx = x + Math.cos(ang) * 40;
  const hy = y + Math.sin(ang) * 40;
  glint(g, hx, hy, 5, 5.3, 3.1);
}

function orenGadget(g: G, skin: SkinTone, col: string, heat: number): void {
  const T = bustTime();
  const { x, y, r } = OREN_GADGET;
  const hy = y + 22;
  // his forearm raised, the sleeve rolled to the elbow
  forearm(g, 88, 106, x + 1.2, hy + 3, 5.4, 3.9, skin);
  sleeveRoll(g, 87.4, 100.5, 6.6, -0.2, col);
  // the coal's light
  glow(g, x, y, r * 3.4, 'rgba(255,140,50,0.95)', 0.5 * heat);
  // the brass handle and its little valve wheel
  g.beginPath();
  g.rect(x - 1.7, y + r * 0.8, 3.4, hy - y - r * 0.8 + 6);
  g.fillStyle = metalFill(g, x - 1.7, 0, x + 1.7, 0, BRASS.base);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.lineWidth = LW.inner;
  g.stroke();
  ellipse(g, x + 3.2, y + r + 3.4, 2.2, 2.2);
  g.strokeStyle = BRASS.line;
  g.lineWidth = 1.5;
  g.stroke();
  g.strokeStyle = '#d8402a';
  g.lineWidth = 0.8;
  g.stroke();
  // the gear ring turning round the coal (lit from the upper left whatever its turn)
  const rot = T * 0.8;
  const n = 12;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rot;
    const d = TAU / n;
    for (const [da, rr] of [
      [-0.5, 1],
      [-0.3, 1.26],
      [0.08, 1.26],
      [0.28, 1],
    ] as const) {
      const aa = a + da * d;
      if (i === 0 && da === -0.5) g.moveTo(x + Math.cos(aa) * r * rr, y + Math.sin(aa) * r * rr);
      else g.lineTo(x + Math.cos(aa) * r * rr, y + Math.sin(aa) * r * rr);
    }
  }
  g.closePath();
  g.moveTo(x + r * 0.74, y);
  g.arc(x, y, r * 0.74, 0, TAU, true);
  g.fillStyle = metalFill(g, x - r, y - r, x + r, y + r, BRASS.base);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.lineWidth = LW.inner;
  g.stroke();
  // the coal: a white-hot heart, a crust of dark rock, glowing cracks
  const p = T ? 1 + 0.06 * wave(5.3) : 1;
  const cr = r * 0.68;
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const rr = cr * (0.86 + 0.14 * Math.sin(i * 2.7));
    if (i === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = rad(g, x, y, cr * p, [
    [0, '#fff8d0'],
    [0.35, '#ffc040'],
    [0.7, '#f05a14'],
    [1, '#7a1a06'],
  ]);
  g.fill();
  g.beginPath();
  for (const [a, d, s] of [
    [0.6, 0.62, 0.26],
    [2.4, 0.6, 0.3],
    [4.1, 0.58, 0.24],
    [5.4, 0.66, 0.2],
  ] as const) {
    const px = x + Math.cos(a) * cr * d;
    const py = y + Math.sin(a) * cr * d;
    g.moveTo(px + cr * s, py);
    g.ellipse(px, py, cr * s, cr * s * 0.7, a, 0, TAU);
  }
  g.fillStyle = 'rgba(60,20,12,0.75)';
  g.fill();
  g.strokeStyle = BRASS.line;
  g.lineWidth = LW.inner;
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const rr = cr * (0.86 + 0.14 * Math.sin(i * 2.7));
    if (i === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.strokeStyle = '#3a0c04';
  g.stroke();
  // the iron cage bars across it
  g.beginPath();
  g.ellipse(x, y, cr * 0.42, cr * 1.02, 0, 0, TAU);
  g.moveTo(x + cr * 1.02, y);
  g.ellipse(x, y, cr * 1.02, cr * 0.38, 0, 0, TAU);
  g.strokeStyle = '#2a1e1a';
  g.lineWidth = 1.3;
  g.stroke();
  g.strokeStyle = 'rgba(255,200,140,0.7)';
  g.lineWidth = 0.45;
  g.stroke();
  // the white-hot core breathing
  halo(g, x, y, cr * 0.9 * p, 'rgba(255,230,150,0.95)', 0.55 + 0.35 * heat);
  // sparks spitting out of it and falling
  if (T) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    for (let i = 0; i < 7; i++) {
      const u = cyc(0.9 + i * 0.13, i * 0.37);
      const a = -Math.PI / 2 + (i - 3) * 0.55;
      const d = r * (1.1 + u * 1.9);
      const sx = x + Math.cos(a) * d;
      const sy = y + Math.sin(a) * d + u * u * 9;
      const tl = 2.6 * (1 - u);
      g.moveTo(sx, sy);
      g.lineTo(sx - Math.cos(a) * tl, sy - Math.sin(a) * tl - u * 2);
    }
    g.strokeStyle = 'rgba(255,224,150,1)';
    g.lineWidth = 0.8;
    g.lineCap = 'round';
    g.stroke();
    g.restore();
  }
  // his fist on the handle
  handGrip(g, x + 0.2, hy, 1, -Math.PI / 2, skin);
  glint(g, x - r * 0.8, y - r * 0.9, 5, 5.1, 1.7);
}

// ------------------------------------------------------------------ Dax Ironbrew

/** Dax's rigs: broad and stocky, head thrown a little back in a laugh. */
const DAX_HEAD = { x: 50, y: 43, r: 18, tilt: -0.05, turn: 0.12, shape: 'old' } as const;
/** How far his hard hat sits up off his brows, in skull radii. */
const DAX_HAT_LIFT = 0.24;
const DAX_BODY: BodyRig = { x: 50, neckY: 71, shoulderY: 77, w: 38, turn: 0.08, neck: 9.5 };
/** The sledgehammer on his shoulder: his fist at (x, y), the handle along `ang`. */
const DAX_HAMMER = { x: 37, y: 88, ang: -Math.PI / 2 - 0.5 } as const;
/** The blueprint he holds up: its centre, half size and turn. */
const DAX_PLAN = { x: 80.5, y: 83, w: 11.5, h: 14, rot: -0.1 } as const;

function dax(g: G): void {
  const T = bustTime();
  const laugh = T ? wave(6.2, 0.3) : 0;
  const rig: HeadRig = { ...DAX_HEAD, tilt: DAX_HEAD.tilt + 0.02 * laugh, skin: SKINS.fair };
  const hair = hairTone('#c27a42', {
    light: '#eca256',
    dark: '#7a3a14',
    line: '#3e1806',
    sheen: '#ffd49a',
  });
  const col = '#9fb6cc';
  const col2 = '#24313e';
  // the warm light of the work site behind him
  glow(g, 50, 50, 54, 'rgba(255,214,150,0.8)', 0.18);
  // the ginger hair bursting out under his hat
  withHead(g, rig, () =>
    paintLocks(g, sideLocks(rig, { len: 0.8, n: 2, w: 0.5, curl: 0.55, sway: 0.05 }), {
      tone: hair,
      sheen: 0.4,
      rim: 0.6,
      strands: false,
    }),
  );
  daxBody(g, col, col2);
  bustDress(g);
  paintNeck(g, rig, { w: 6.6, to: 71 });
  withHead(g, rig, () => daxHead(g, rig, hair));
  daxHammer(g, rig.skin, col, laugh);
  daxPlan(g, rig.skin, col);
  // dust motes floating in the light
  embers(g, {
    seed: 51,
    n: 14,
    x0: 4,
    x1: 96,
    y0: 8,
    y1: 100,
    speed: 3,
    size: 0.85,
    drift: 5,
    core: 'rgba(255,244,214,0.9)',
    halo: 'rgba(214,186,140,0.65)',
  });
}

function daxBody(g: G, col: string, col2: string): void {
  const b = DAX_BODY;
  // the work shirt
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 12, 72, 88, 104, col);
  g.fill();
  g.strokeStyle = tint(col, -0.72);
  g.lineWidth = LW.sil;
  g.stroke();
  folds(
    g,
    [
      { x0: 20, y0: 84, x1: 18, y1: 102, bend: -1, w: 1.6 },
      { x0: 79, y0: 82, x1: 83, y1: 101, bend: 1, w: 1.6 },
      { x0: 27, y0: 80, x1: 31, y1: 96, bend: 0.8, w: 1 },
    ],
    'rgba(30,44,60,0.4)',
    'rgba(255,255,255,0.4)',
  );
  rimLight(g, () => bodyPath(g, b), 0.55);
  // the overalls: a bib and two straps with brass buttons
  g.beginPath();
  for (const [x0, x1] of [
    [36.5, 33],
    [63.5, 67],
  ] as const) {
    g.moveTo(x0 - 2.4, 87);
    g.lineTo(x1 - 2.2, 72.6);
    g.lineTo(x1 + 2.2, 72.4);
    g.lineTo(x0 + 2.4, 87);
    g.closePath();
  }
  g.moveTo(34, 104);
  g.lineTo(35.4, 86);
  g.quadraticCurveTo(50, 84.6, 64.6, 86);
  g.lineTo(66, 104);
  g.closePath();
  g.fillStyle = clothFill(g, 30, 72, 70, 104, col2);
  g.fill();
  g.strokeStyle = tint(col2, -0.7);
  g.lineWidth = LW.inner;
  g.stroke();
  embroidery(
    g,
    [
      [37, 102],
      [37.6, 88],
      [50, 87],
      [62.4, 88],
      [63, 102],
    ],
    'rgba(220,180,120,0.9)',
    { kind: 'dots', step: 1.9, size: 0.45 },
  );
  for (const x of [36.6, 63.4]) gem(g, x, 87.6, 1.5, BRASS.base, { setting: BRASS, glow: 0 });
}

function daxHead(g: G, rig: HeadRig, hair: HairTone): void {
  const spec: FaceSpec = {
    eye: {
      ...EYES.old,
      w: 5.1,
      h: 5.3,
      iris: 0.72,
      irisH: 0.96,
      lid: 0.02,
      slant: -0.12,
      lash: 1.2,
      lower: 0.5,
      bags: false,
      wrinkles: 0.8,
      catch: 1.25,
    },
    iris: '#5aa850',
    lash: '#3a1a0c',
    brow: '#c0662a',
    browW: 2.1,
    expr: {
      mouth: 'laugh',
      tilt: -1,
      arch: 1.8,
      raise: 0.9,
      lid: 0,
      squint: 0.16,
      blush: 1.1,
    },
    freckles: true,
    look: -0.05,
    phase: 2.4,
  };
  paintHead(g, rig, spec);
  const m = faceMarks(rig);
  const k = m.k;
  // a round, ruddy nose
  const [nx, ny] = m.nose;
  ellipse(g, nx + 0.3 * k, ny - 0.2 * k, 2.6 * k, 2.1 * k);
  g.fillStyle = rig.skin.base;
  g.fill();
  g.fillStyle = 'rgba(255,104,118,0.42)';
  g.fill();
  g.beginPath();
  g.moveTo(nx - 2 * k, ny + 0.9 * k);
  g.quadraticCurveTo(nx + 0.3 * k, ny + 2.4 * k, nx + 2.6 * k, ny + 0.8 * k);
  g.strokeStyle = rig.skin.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.8)';
  ellipse(g, nx - 0.6 * k, ny - 1 * k, 0.9 * k, 0.6 * k, -0.4);
  g.fill();
  // the great bushy beard: narrow sideburns from his hat, then big locks from below his
  // cheekbones, a braid down the middle bound in brass; his cheeks kept clear
  const shade = mix(hair.base, hair.dark, 0.72);
  beardMass(
    g,
    rig,
    hair,
    [
      [0, 2.3],
      [0.3, 2.1],
      [0.56, 1.8],
      [0.74, 1.4],
      [0.84, 1.02],
      [0.7, 1.02],
      [0.5, 1.16],
      [0.3, 1.28],
      [0, 1.32],
    ],
    shade,
  );
  paintClumps(
    g,
    rig,
    hair,
    [
      [0.98, -0.44, 0.88, 0.8, 0.2, 0.06],
      [0.88, 0.74, 0.72, 1.8, 0.5, 0.16],
      [0.58, 1.02, 0.46, 2.05, 0.54, 0.1],
      [0.3, 1.2, 0.2, 2.22, 0.48, 0.05],
      [0, 1.28, 0, 2.52, 0.4, 0],
    ],
    { sway: 0.025 },
  );
  const bx = rig.x + (rig.turn ?? 0) * 0.15 * rig.r;
  const by = rig.y + rig.r * 1.28;
  const bl = rig.r * 1.24;
  // the plait, and its two brass bands
  g.beginPath();
  for (const s0 of [0.2, 0.36]) {
    const yy = by + bl * s0;
    g.moveTo(bx - 2.6, yy - 1.2);
    g.quadraticCurveTo(bx - 0.6, yy + 0.6, bx, yy + 1.2);
    g.quadraticCurveTo(bx + 0.6, yy + 0.6, bx + 2.6, yy - 1.2);
  }
  g.strokeStyle = hair.line;
  g.lineWidth = LW.inner;
  g.lineCap = 'round';
  g.stroke();
  g.beginPath();
  for (const [s0, hw] of [
    [0.55, 3.8],
    [0.7, 3.2],
  ] as const) {
    const yy = by + bl * s0;
    g.moveTo(bx - hw, yy - 1);
    g.lineTo(bx + hw, yy - 1);
    g.lineTo(bx + hw * 0.92, yy + 1.1);
    g.lineTo(bx - hw * 0.92, yy + 1.1);
    g.closePath();
  }
  g.fillStyle = metalFill(g, bx - 3.6, 0, bx + 3.6, 0, BRASS.base);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.lineWidth = LW.inner;
  g.stroke();
  // his laugh, under a bushy moustache sweeping out past it
  animeMouth(g, m.mouth[0], m.mouth[1] + 1.5 * k, 'laugh', m.mouthW * 1.3, k);
  const nv = (ny - rig.y) / rig.r + 0.1;
  paintClumps(g, rig, hair, [[0.06, nv, 0.66, nv + 0.2, 0.36, 0.14]], { sway: 0.015 });
  daxHat(g, rig);
  paintBrows(g, rig, spec, 1);
}

/** His hard hat: an amber dome with ribs, a wide brim and a headlamp. */
function daxHat(g: G, rig: HeadRig): void {
  const T = bustTime();
  const { x, r } = rig;
  const y = rig.y - DAX_HAT_LIFT * r;
  const k = r / 17;
  const hc = '#f4b336';
  const line = tint(hc, -0.78);
  const dome = (): void => {
    g.beginPath();
    g.moveTo(x - r * 1.1, y - r * 0.4);
    g.bezierCurveTo(x - r * 1.16, y - r * 1.06, x - r * 0.62, y - r * 1.4, x, y - r * 1.4);
    g.bezierCurveTo(x + r * 0.62, y - r * 1.4, x + r * 1.16, y - r * 1.06, x + r * 1.1, y - r * 0.4);
    g.closePath();
  };
  dome();
  g.fillStyle = metalFill(g, x - r * 0.9, y - r * 1.4, x + r * 0.7, y - r * 0.3, hc);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = LW.sil;
  g.stroke();
  // the ribs over the crown
  g.beginPath();
  g.moveTo(x - 1.6 * k, y - r * 0.42);
  g.quadraticCurveTo(x - 1.8 * k, y - r * 1.1, x - 1.2 * k, y - r * 1.38);
  g.lineTo(x + 1.2 * k, y - r * 1.38);
  g.quadraticCurveTo(x + 1.8 * k, y - r * 1.1, x + 1.6 * k, y - r * 0.42);
  g.closePath();
  g.fillStyle = tint(hc, 0.35);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(x + sd * r * 0.56, y - r * 0.42);
    g.quadraticCurveTo(x + sd * r * 0.62, y - r * 1.06, x + sd * r * 0.2, y - r * 1.36);
  }
  g.stroke();
  // the brim, its peak dipping over his brow
  const brim = (): void => {
    g.beginPath();
    g.moveTo(x - r * 1.3, y - r * 0.42);
    g.quadraticCurveTo(x, y - r * 0.68, x + r * 1.3, y - r * 0.42);
    g.quadraticCurveTo(x + r * 1.38, y - r * 0.28, x + r * 1.08, y - r * 0.23);
    g.quadraticCurveTo(x, y - r * 0.07, x - r * 1.08, y - r * 0.23);
    g.quadraticCurveTo(x - r * 1.38, y - r * 0.28, x - r * 1.3, y - r * 0.42);
    g.closePath();
  };
  brim();
  g.fillStyle = lin(g, 0, y - r * 0.6, 0, y - r * 0.1, [
    [0, tint(hc, 0.4)],
    [0.45, hc],
    [0.5, tint(hc, -0.3)],
    [1, tint(hc, -0.5)],
  ]);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = LW.sil;
  g.stroke();
  rimEdge(g, dome, 0.7, 1.5);
  // scuffs, and a gleam on the dome
  g.beginPath();
  g.moveTo(x - r * 0.7, y - r * 0.9);
  g.quadraticCurveTo(x - r * 0.4, y - r * 1.26, x - r * 0.08, y - r * 1.3);
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 1.3 * k;
  g.lineCap = 'round';
  g.stroke();
  g.beginPath();
  g.moveTo(x + r * 0.5, y - r * 0.7);
  g.lineTo(x + r * 0.62, y - r * 0.82);
  g.moveTo(x + r * 0.56, y - r * 0.62);
  g.lineTo(x + r * 0.7, y - r * 0.72);
  g.strokeStyle = tint(hc, -0.5);
  g.lineWidth = 0.5;
  g.stroke();
  // the headlamp, burning warm
  const lp = T ? 0.75 + 0.25 * wave(2.6, 1.1) : 0.8;
  const lx = x + (rig.turn ?? 0) * r * 0.12;
  const ly = y - r * 0.86;
  glow(g, lx, ly, 15 * k, 'rgba(255,240,190,0.9)', 0.55 * lp);
  ellipse(g, lx, ly, 3.8 * k, 3.3 * k);
  g.fillStyle = metalFill(g, lx - 4, ly - 4, lx + 4, ly + 4, BRASS.base);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.lineWidth = LW.inner;
  g.stroke();
  ellipse(g, lx, ly, 2.6 * k, 2.2 * k);
  g.fillStyle = rad(
    g,
    lx,
    ly,
    2.6 * k,
    [
      [0, '#ffffff'],
      [0.6, '#fff2b0'],
      [1, '#e0a840'],
    ],
    lx - 0.6,
    ly - 0.6,
    0,
  );
  g.fill();
  halo(g, lx, ly, 5 * k, 'rgba(255,246,210,0.95)', 0.5 * lp);
  glint(g, lx, ly, 7, 5.6, 0.9);
}

function daxHammer(g: G, skin: SkinTone, col: string, laugh: number): void {
  const { x, y } = DAX_HAMMER;
  const ang = DAX_HAMMER.ang + 0.025 * laugh;
  const wood = '#b87a44';
  const steel = '#9aa8b8';
  // his brawny forearm and rolled sleeve
  forearm(g, 22, 107, x - 1, y + 3, 7, 5, skin);
  sleeveRoll(g, 22.6, 101.5, 8.4, 0.2, col);
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  // the handle: ash wood, a leather grip, a brass ferrule under the head
  g.beginPath();
  g.rect(-9, -1.9, 42, 3.8);
  g.fillStyle = lin(g, 0, -1.9, 0, 1.9, [
    [0, tint(wood, 0.35)],
    [0.45, wood],
    [0.5, tint(wood, -0.3)],
    [1, tint(wood, -0.5)],
  ]);
  g.fill();
  g.strokeStyle = tint(wood, -0.75);
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.rect(27, -2.3, 3.4, 4.6);
  g.fillStyle = metalFill(g, 27, -2.3, 27, 2.3, BRASS.base);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.stroke();
  // the sledge head, bevelled at both faces, bound with brass bands
  const head = (): void => {
    g.beginPath();
    g.moveTo(30.4, -9.6);
    g.lineTo(31.8, -11.2);
    g.lineTo(41.6, -11.2);
    g.lineTo(43, -9.6);
    g.lineTo(43, 9.6);
    g.lineTo(41.6, 11.2);
    g.lineTo(31.8, 11.2);
    g.lineTo(30.4, 9.6);
    g.closePath();
  };
  head();
  g.fillStyle = metalFill(g, 43, -11, 30, 11, steel);
  g.fill();
  g.strokeStyle = '#1c2230';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.rect(30.4, -6.8, 12.6, 1.8);
  g.rect(30.4, 5, 12.6, 1.8);
  g.fillStyle = metalFill(g, 30, -7, 43, 7, BRASS.base);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.stroke();
  g.beginPath();
  g.moveTo(42, -9.4);
  g.lineTo(42, 9.4);
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = 0.9;
  g.stroke();
  g.restore();
  handGrip(g, x, y, 1.12, ang, skin);
  const fx = x + Math.cos(ang) * 37 - Math.sin(ang) * -11;
  const fy = y + Math.sin(ang) * 37 + Math.cos(ang) * -11;
  glint(g, fx, fy, 5.5, 4.8, 0.6);
}

/** The blueprint he shows off: a sheet between two rolls, its plan glowing, a light tracing over it. */
function daxPlan(g: G, skin: SkinTone, col: string): void {
  const T = bustTime();
  const { x, y, w, h, rot } = DAX_PLAN;
  // his other forearm, holding up the left roll
  forearm(g, 74, 107, x - w - 0.4, y + 6, 6.4, 4.6, skin);
  sleeveRoll(g, 74.6, 102, 7.6, -0.15, col);
  glow(g, x, y, 24, 'rgba(120,190,255,0.9)', 0.24);
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  // the sheet
  g.beginPath();
  g.moveTo(-w, -h);
  g.quadraticCurveTo(0, -h + 1.4, w, -h - 0.4);
  g.lineTo(w, h - 0.4);
  g.quadraticCurveTo(0, h + 1.4, -w, h);
  g.closePath();
  g.fillStyle = lin(g, -w, -h, w, h, [
    [0, '#3a7ad8'],
    [0.55, '#2a5ab4'],
    [1, '#183a80'],
  ]);
  g.fill();
  g.strokeStyle = '#0c1c40';
  g.lineWidth = LW.inner;
  g.stroke();
  // the faint grid
  g.beginPath();
  for (let i = -2; i <= 2; i++) {
    g.moveTo(i * w * 0.4, -h + 1.5);
    g.lineTo(i * w * 0.4, h - 1);
    g.moveTo(-w + 1, i * h * 0.36);
    g.lineTo(w - 1, i * h * 0.36);
  }
  g.strokeStyle = 'rgba(170,210,255,0.6)';
  g.globalAlpha = 0.45;
  g.lineWidth = 0.3;
  g.stroke();
  g.globalAlpha = 1;
  // the plan: a little furnace house, drawn in light; each part flares as the trace passes
  const tr = T ? cyc(3.2, 0.6) : -1;
  const parts: readonly (readonly Pt[])[] = [
    [
      [-7.5, 7],
      [-7.5, -1.5],
      [0, -8],
      [7.5, -1.5],
      [7.5, 7],
      [-7.5, 7],
    ],
    [
      [-2, 7],
      [-2, 2],
      [2, 2],
      [2, 7],
    ],
    [
      [4, -4.5],
      [4, -9],
      [6, -9],
      [6, -2.8],
    ],
    [
      [-8.5, 10],
      [8.5, 10],
      [-8.5, 9],
      [-8.5, 11],
      [8.5, 9],
      [8.5, 11],
    ],
  ];
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = 'rgba(220,242,255,0.95)';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  parts.forEach((pts, i) => {
    const near = tr < 0 ? 0 : Math.max(0, 1 - Math.abs(tr * 5 - i - 0.5) * 1.2);
    g.beginPath();
    pts.forEach(([px, py], j) => {
      if (j === 0 || (i === 3 && j % 2 === 0)) g.moveTo(px, py);
      else g.lineTo(px, py);
    });
    g.globalAlpha = 0.75 + 0.25 * near;
    g.lineWidth = 0.75 + 0.6 * near;
    g.stroke();
  });
  // a window, and the gear stamp in the corner
  g.globalAlpha = 0.8;
  g.lineWidth = 0.6;
  g.beginPath();
  g.rect(-5.6, 0.2, 2.6, 2.4);
  g.moveTo(-5.5, -10);
  g.arc(-7.2, -10, 1.7, 0, TAU);
  g.stroke();
  g.restore();
  // the two rolls
  g.beginPath();
  for (const sx of [-w, w]) g.rect(sx - 1.9, -h - 1.6, 3.8, h * 2 + 3.2);
  g.fillStyle = lin(g, -w - 2, 0, -w + 2, 0, [
    [0, '#8ab4f0'],
    [0.5, '#4a84d8'],
    [1, '#1e4a9a'],
  ]);
  g.fill();
  g.strokeStyle = '#0c1c40';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (const sx of [-w, w])
    for (const sy of [-h - 1.6, h + 1.6]) {
      g.moveTo(sx + 1.9, sy);
      g.ellipse(sx, sy, 1.9, 0.9, 0, 0, TAU);
    }
  g.fillStyle = '#dcecff';
  g.fill();
  g.stroke();
  g.restore();
  // his fist round the left roll
  const ca = Math.cos(rot);
  const sa = Math.sin(rot);
  handGrip(g, x - w * ca - 3 * -sa, y - w * sa + 3 * ca, 1.05, -Math.PI / 2 + rot, skin);
}

export const P3 = { bram, oren, dax } satisfies Partial<Record<HeroId, BustPainter>>;
