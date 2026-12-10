/**
 * Outfits of Torvin, Zara and Ivy (see `outfit-art.ts`): each hero's Rare colourway, Epic costume and
 * Legendary transformation, in the busts' 100×100 space (portraits) and the battle figures' head
 * units (hats). Torvin: Ashwolf (charcoal and rust), Bear King (a crowned bear-pelt hood) and Spirit
 * Wolf (a giant ghost wolf howling at the moon). Zara: Berry Fizz (pink), Midnight Witch (a crooked
 * hat, floating candles) and Philosopher's Stone (a crimson stone in gold alchemy circles). Ivy:
 * Autumn (maple leaves), Frostbloom (crystal twigs and ice blossoms) and World Tree (a blossoming
 * antler crown under a glowing tree). Original designs for THAWLINE.
 *
 * Module-cycle rule: only functions, types and plain constants at the top level (and `hueRemap`).
 */
import { TAU, type Ctx2D, type GradientLike } from '../ctx';
import { GOLD, gem, glow, goldEdge, halo, sparkle, type Metal } from './anime-kit';
import { bustTime, cyc, ellipse, lin, rad, wave, type BustCostume, type G } from './hero-art';
import type { OutfitFx, OutfitPack } from './outfit-art';
import { hueRemap } from './recolor';

type C = Ctx2D;
type Fx = Parameters<OutfitFx>[1];

const INK = '#1c1322';

// ------------------------------------------------------------------ small helpers

/** A repeatable pseudo-random 0 … 1 from a number. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** 0 … 1 sawtooth with period `p` seconds. */
const saw = (t: number, p: number, off = 0): number => (((t / p + off) % 1) + 1) % 1;
/** A point on the quadratic a, b, c at u. */
const qd = (a: number, b: number, c: number, u: number): number =>
  (1 - u) * (1 - u) * a + 2 * (1 - u) * u * b + u * u * c;
/** A point on the cubic a … d at u. */
const cb = (a: number, b: number, c: number, d: number, u: number): number => {
  const v = 1 - u;
  return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
};

/** A soft additive glow (one radial gradient). */
function soft(g: C, x: number, y: number, r: number, col: string, a: number): void {
  if (a <= 0 || r <= 0) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= Math.min(1, a);
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, col);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.restore();
}

/** Adds a four-pointed star to the path. */
function star4Path(g: C, x: number, y: number, r: number): void {
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r * 0.75, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r * 0.75, y);
  g.quadraticCurveTo(x, y, x, y - r);
}

/** Adds a five-pointed star to the path. */
function star5Path(g: C, x: number, y: number, r: number, rot = 0): void {
  for (let i = 0; i < 10; i++) {
    const a = rot - Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    if (i === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

function stroke(g: C, w: number, col: string | GradientLike | CanvasGradient = INK): void {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

function fillInk(g: C, col: string | GradientLike, w: number): void {
  g.fillStyle = col;
  g.fill();
  stroke(g, w);
}

function linG(g: C, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): GradientLike {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

/** Adds a leaf (pointed oval) of length `len` along `ang` from (x, y) to the path. */
function leafPath(g: C, x: number, y: number, len: number, w: number, ang: number): void {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const X = (u: number, v: number): number => x + c * u - s * v;
  const Y = (u: number, v: number): number => y + s * u + c * v;
  g.moveTo(x, y);
  g.bezierCurveTo(
    X(len * 0.25, -w * 0.62),
    Y(len * 0.25, -w * 0.62),
    X(len * 0.7, -w * 0.5),
    Y(len * 0.7, -w * 0.5),
    X(len, 0),
    Y(len, 0),
  );
  g.bezierCurveTo(
    X(len * 0.7, w * 0.5),
    Y(len * 0.7, w * 0.5),
    X(len * 0.25, w * 0.62),
    Y(len * 0.25, w * 0.62),
    x,
    y,
  );
  g.closePath();
}

/** One half of a maple leaf, tip up, unit size (x ≥ 0), from the tip round to the stem. */
const MAPLE: readonly (readonly [number, number])[] = [
  [0, -1],
  [0.13, -0.7],
  [0.24, -0.74],
  [0.2, -0.42],
  [0.6, -0.64],
  [0.58, -0.44],
  [0.96, -0.4],
  [0.72, -0.14],
  [0.84, 0.02],
  [0.42, 0.08],
  [0.54, 0.34],
  [0.14, 0.2],
  [0.05, 0.26],
  [0.04, 0.62],
];

/** Adds a maple leaf of size `s` at (x, y), turned `rot`, to the path. */
function maplePath(g: C, x: number, y: number, s: number, rot: number): void {
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (px: number, py: number): [number, number] => [
    x + (c * px - n * py) * s,
    y + (n * px + c * py) * s,
  ];
  for (let i = 0; i < MAPLE.length; i++) {
    const [px, py] = MAPLE[i]!;
    const [X, Y] = P(px, py);
    if (i === 0) g.moveTo(X, Y);
    else g.lineTo(X, Y);
  }
  for (let i = MAPLE.length - 1; i > 0; i--) {
    const [X, Y] = P(-MAPLE[i]![0], MAPLE[i]![1]);
    g.lineTo(X, Y);
  }
  g.closePath();
}

/** Adds a flower of `n` round petals of radius `r` at (x, y), turned `rot`, to the path. */
function flowerPath(g: C, x: number, y: number, r: number, rot: number, n = 5, thin = 0.62): void {
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const tx = x + ca * r;
    const ty = y + sa * r;
    g.moveTo(x, y);
    g.quadraticCurveTo(x + (ca - sa * thin) * r * 0.75, y + (sa + ca * thin) * r * 0.75, tx, ty);
    g.quadraticCurveTo(x + (ca + sa * thin) * r * 0.75, y + (sa - ca * thin) * r * 0.75, x, y);
    g.closePath();
  }
}

/** A tongue of flame (additive), base (x, y), `h` tall, `w` half-wide, flickering with `t`. */
function tongue(
  g: C,
  x: number,
  y: number,
  h: number,
  w: number,
  t: number,
  ph: number,
  cols: readonly [string, string, string],
  a: number,
): void {
  const f = t ? Math.sin(t * 9.1 + ph) : 0;
  const f2 = t ? Math.sin(t * 13.7 + ph * 1.7) : 0;
  const hh = h * (1 + 0.14 * f + 0.06 * f2);
  const tx = x + (t ? 0.14 * Math.sin(t * 4.3 + ph) : 0) * hh;
  const ty = y - hh;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= a;
  g.beginPath();
  g.moveTo(x - w, y);
  g.bezierCurveTo(x - w * 1.1, y - hh * 0.45, tx - w * 0.45, ty + hh * 0.35, tx, ty);
  g.bezierCurveTo(tx + w * 0.25, ty + hh * 0.4, x + w * 1.15, y - hh * 0.4, x + w, y);
  g.quadraticCurveTo(x, y + w * 0.8, x - w, y);
  g.closePath();
  // hottest near the root, fading to the deep colour at the tip
  g.fillStyle = linG(g, x, y, tx, ty, [
    [0, cols[1]],
    [0.3, cols[0]],
    [1, cols[2]],
  ]);
  g.fill();
  g.restore();
}

/** Adds rune glyph `k` (a stave and its marks), `s` half-tall, at (x, y) to the path. */
function runePath(g: C, x: number, y: number, s: number, k: number): void {
  switch (k % 5) {
    case 0:
      g.moveTo(x, y + s);
      g.lineTo(x, y - s);
      g.moveTo(x, y - s * 0.5);
      g.lineTo(x + s * 0.6, y - s);
      g.moveTo(x, y);
      g.lineTo(x + s * 0.6, y - s * 0.5);
      break;
    case 1:
      g.moveTo(x, y + s);
      g.lineTo(x, y - s);
      g.moveTo(x - s * 0.55, y - s * 0.4);
      g.lineTo(x, y - s);
      g.lineTo(x + s * 0.55, y - s * 0.4);
      break;
    case 2:
      g.moveTo(x, y + s);
      g.lineTo(x, y - s);
      g.moveTo(x, y - s * 0.62);
      g.lineTo(x + s * 0.45, y - s * 0.16);
      g.lineTo(x, y + s * 0.3);
      g.lineTo(x - s * 0.45, y - s * 0.16);
      g.closePath();
      break;
    case 3:
      g.moveTo(x - s * 0.5, y - s);
      g.lineTo(x + s * 0.5, y + s);
      g.moveTo(x + s * 0.5, y - s);
      g.lineTo(x - s * 0.5, y + s);
      g.moveTo(x - s * 0.5, y - s);
      g.lineTo(x + s * 0.5, y - s);
      break;
    default:
      g.moveTo(x - s * 0.25, y + s);
      g.lineTo(x - s * 0.25, y - s);
      g.lineTo(x + s * 0.4, y - s * 0.5);
      g.lineTo(x - s * 0.25, y);
      g.moveTo(x - s * 0.25, y);
      g.lineTo(x + s * 0.4, y + s * 0.6);
  }
}

/** A glowing line path: a wide faint stroke, then a bright thin one (additive). */
function glowStroke(g: C, w: number, col: string, core: string, a: number): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.globalAlpha *= 0.35 * a;
  g.strokeStyle = col;
  g.lineWidth = w * 3;
  g.stroke();
  g.globalAlpha /= 0.35;
  g.strokeStyle = core;
  g.lineWidth = w;
  g.stroke();
  g.restore();
}

/** Adds a six-petalled snowflake blossom (a frost petal) to the path. */
function frostPetalPath(g: C, x: number, y: number, r: number, rot: number): void {
  flowerPath(g, x, y, r, rot, 6, 0.42);
}

// ------------------------------------------------------------------ the heads (bust space)

interface Rig {
  x: number;
  y: number;
  r: number;
  tilt: number;
  sx?: number;
  sy?: number;
}

const TORVIN: Rig = { x: 53, y: 45.5, r: 17.2, tilt: -0.04 };
const ZARA: Rig = { x: 47, y: 44, r: 16.8, tilt: 0.12 };
const IVY: Rig = { x: 52, y: 39.5, r: 16.6, tilt: 0.1, sx: 1.04, sy: 0.97 };
/** Torvin's face centre line (his head turns a touch). */
const TFX = 52.64;
/** Zara's face centre line. */
const ZFX = 47.35;

/** Paint in a hero's head space: tilted about the neck as their painter does (and Ivy's face stretch). */
function onHead(g: G, h: Rig, paint: () => void): void {
  g.save();
  const py = h.y + h.r * 1.5;
  g.translate(h.x, py);
  g.rotate(h.tilt);
  g.translate(-h.x, -py);
  if (h.sx) {
    g.translate(h.x, h.y);
    g.scale(h.sx, h.sy ?? 1);
    g.translate(-h.x, -h.y);
  }
  paint();
  g.restore();
}

/** A point on Ivy's crown circlet, u −1 … 1 across her brow (in her head space). */
function ivyCrownAt(u: number): [number, number] {
  const { x, y, r } = IVY;
  const s = (u + 1) / 2;
  return [qd(x - r * 1.04, x, x + r * 1.04, s), qd(y - r * 0.2, y - r * 1.25, y - r * 0.2, s)];
}

/** An outfit effect drawn big round (x, y) on a portrait, `R` its radius. */
function fxAt(g: G, fx: OutfitFx, x: number, y: number, R: number): void {
  g.save();
  g.translate(x, y);
  fx(g, { t: bustTime(), R, hi: true, ph: 0 });
  g.restore();
}

// ------------------------------------------------------------------ battle headwear helpers

/** The battle head, in hat units: its centre and radius (see `outfitHat` in fighters.ts). */
const HX = 1;
const HY = -55.68;
const HRR = 9.5;

/** Over the figure's own grey pelt: the part of the hood seen behind and beside the face. */
function peltBack(g: C, col: string): void {
  const x = HX;
  const y = HY;
  const r = HRR;
  g.beginPath();
  g.moveTo(x - r * 0.62, y + r * 0.95);
  g.lineTo(x - r * 0.75, y + r * 1.78);
  g.lineTo(x - r * 0.92, y + r * 1.47);
  g.lineTo(x - r * 1.22, y + r * 1.74);
  g.quadraticCurveTo(x - r * 1.62, y + r * 1.1, x - r * 1.52, y);
  g.bezierCurveTo(x - r * 1.58, y - r * 1.48, x + r * 0.5, y - r * 1.66, x + r * 0.96, y - r * 0.62);
  g.lineTo(x + r * 1.2, y - r * 0.55);
  g.bezierCurveTo(x + r * 0.95, y - r * 1.35, x - r * 0.2, y - r * 1.45, x - r * 0.75, y - r * 0.92);
  g.quadraticCurveTo(x - r * 1.25, y - r * 0.2, x - r * 0.62, y + r * 0.95);
  g.closePath();
  fillInk(g, col, 0.9);
}

/** The hood's rim round the face (as the figure's own wolf pelt). */
function hoodRim(g: C): void {
  const x = HX;
  const y = HY;
  const r = HRR;
  g.beginPath();
  g.moveTo(x - r * 0.62, y + r * 0.95);
  g.quadraticCurveTo(x - r * 1.25, y - r * 0.2, x - r * 0.75, y - r * 0.92);
  g.bezierCurveTo(x - r * 0.2, y - r * 1.45, x + r * 0.95, y - r * 1.35, x + r * 1.2, y - r * 0.55);
  g.quadraticCurveTo(x + r * 1.25, y - r * 0.2, x + r * 1.12, y + r * 0.08);
  g.quadraticCurveTo(x + r * 0.7, y - r * 0.95, x - r * 0.15, y - r * 0.85);
  g.quadraticCurveTo(x - r * 0.75, y - r * 0.6, x - r * 0.72, y + r * 0.1);
  g.quadraticCurveTo(x - r * 0.72, y + r * 0.6, x - r * 0.62, y + r * 0.95);
  g.closePath();
}

interface WolfHood {
  fur: string;
  back: string;
  snout: string;
  inner: string;
  eye: string;
  trim?: string;
}

/** A wolf-pelt hood on the battle figure, ears up and the snout over the brow, in the given colours. */
function wolfHat(g: C, c: WolfHood, t: number, eyeGlow: number): void {
  const x = HX;
  const y = HY;
  const r = HRR;
  peltBack(g, c.back);
  for (const [ex, a, ph] of [
    [-0.55, -0.45, 0],
    [0.3, -0.12, 1.3],
  ] as const) {
    g.save();
    g.translate(x + r * ex, y - r * 1.05);
    g.rotate(a + (ph ? 0.05 * Math.sin(t * 3 + ph) : 0));
    g.beginPath();
    g.moveTo(-2.8, 1.2);
    g.lineTo(0, -6.2);
    g.lineTo(2.8, 1.2);
    g.closePath();
    fillInk(g, c.fur, 0.9);
    g.beginPath();
    g.moveTo(-1.2, 0.7);
    g.lineTo(0, -3.3);
    g.lineTo(1.2, 0.7);
    g.closePath();
    g.fillStyle = c.inner;
    g.fill();
    g.restore();
  }
  hoodRim(g);
  fillInk(g, c.fur, 1.05);
  if (c.trim) {
    g.beginPath();
    g.moveTo(x - r * 0.62, y + r * 0.86);
    g.quadraticCurveTo(x - r * 1.12, y - r * 0.2, x - r * 0.68, y - r * 0.82);
    g.bezierCurveTo(x - r * 0.2, y - r * 1.3, x + r * 0.85, y - r * 1.22, x + r * 1.08, y - r * 0.55);
    stroke(g, 1.3, c.trim);
  }
  g.beginPath();
  g.moveTo(x + r * 0.2, y - r * 1.05);
  g.quadraticCurveTo(x + r * 1.0, y - r * 1.12, x + r * 1.38, y - r * 0.72);
  g.quadraticCurveTo(x + r * 1.4, y - r * 0.5, x + r * 1.15, y - r * 0.45);
  g.quadraticCurveTo(x + r * 0.7, y - r * 0.62, x + r * 0.2, y - r * 0.72);
  g.closePath();
  fillInk(g, c.snout, 0.9);
  g.fillStyle = '#1d1416';
  g.beginPath();
  g.arc(x + r * 1.33, y - r * 0.66, 1.05, 0, TAU);
  g.fill();
  if (eyeGlow > 0) soft(g, x + r * 0.62, y - r * 0.9, 3.4, c.eye, eyeGlow);
  g.fillStyle = c.eye;
  g.beginPath();
  g.ellipse(x + r * 0.62, y - r * 0.9, 0.95, 0.6, -0.2, 0, TAU);
  g.fill();
}

// ================================================================== TORVIN

// ------------------------------------------------------------------ Ashwolf Torvin (rare)

/** A few embers drifting up round the figure, and flakes of ash. */
function ashSparksFx(g: C, { t, R, hi, ph }: Fx): void {
  const n = hi ? 6 : 4;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 2.4 + (k % 3) * 0.6, hash(k + 40));
    const x = (hash(k + 41) - 0.5) * R * 1.7 + Math.sin(t * 2 + k * 1.7) * R * 0.08;
    const y = R * 0.9 - u * R * 1.9;
    const r = R * (hi ? 0.02 : 0.03) * (0.7 + 0.5 * hash(k + 42));
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 2.5, u * 6);
    g.fillStyle = k % 3 === 2 ? '#8a8078' : '#ffb060';
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.restore();
    if (k % 3 !== 2) soft(g, x, y, r * 4, 'rgba(255,110,40,0.9)', 0.45 * (1 - u));
  }
}

function ashAuraFx(g: C, { t, R, ph }: Fx): void {
  soft(g, 0, R * 0.15, R * 1.05, 'rgba(255,100,50,0.75)', 0.26 + 0.08 * Math.sin(t * 2.3 + ph));
}

const torvinAsh: BustCostume = {
  recolor: hueRemap([
    // the war paint: ember red; the ice glows, gems and eyes: amber
    { hue: [204, 228], sat: [0.5, 1], to: 6, s: 1, l: -0.04 },
    { hue: [180, 204], sat: [0.5, 1], to: 24, s: 1, l: -0.02 },
    // the feathers on the spear: rust
    { hue: [212, 232], sat: [0.34, 0.5], to: 10, s: 1.5, l: 0.1 },
    // pelts, furs, jerkin and beard: charcoal and ash
    { hue: [180, 240], to: 18, s: 0.3, l: -0.07 },
  ]),
  back: ['#cc643a', '#1a0c0a', 'embers', false],
  behind(g) {
    fxAt(g, ashAuraFx, 52, 58, 46);
  },
  dress(g) {
    // a rust-red trim along the mantle's hem, a pale zigzag stitched along it
    const hem = (): void => {
      g.beginPath();
      g.moveTo(9, 99.4);
      g.bezierCurveTo(18, 92, 35, 87.6, 52, 87.6);
      g.bezierCurveTo(69, 87.6, 86, 92, 95, 99.4);
    };
    hem();
    stroke(g, 4.8, '#1c0a08');
    hem();
    stroke(
      g,
      3.3,
      lin(g, 0, 86, 0, 100, [
        [0, '#e8683e'],
        [1, '#8a2410'],
      ]),
    );
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const half = u < 0.5;
      const v = half ? u * 2 : u * 2 - 1;
      const px = half ? cb(9, 18, 35, 52, v) : cb(52, 69, 86, 95, v);
      const py = (half ? cb(99.4, 92, 87.6, 87.6, v) : cb(87.6, 87.6, 92, 99.4, v)) + (i % 2 ? 0.8 : -0.8);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    stroke(g, 0.45, 'rgba(255,200,150,0.9)');
    // iron clasps over the trim, set with embers
    for (const cx of [34, 70]) {
      ellipse(g, cx, 89.6, 3.3, 3.5);
      g.fillStyle = lin(g, cx - 3, 86, cx + 3, 93, [
        [0, '#8a8480'],
        [0.5, '#4a4442'],
        [1, '#221e1e'],
      ]);
      g.fill();
      stroke(g, 0.6, '#120c0c');
      gem(g, cx, 89.8, 1.6, '#ff5a2a', { setting: null, glow: 0.6 });
    }
  },
  front(g) {
    const T = bustTime();
    // a rust-red cloth wrapped and knotted on the spear's haft, its two tails stirring
    const hx = (u: number): number => 82.5 + 6.5 * u;
    const hy = (u: number): number => 108 - 81 * u;
    const wrap = (): void => {
      g.beginPath();
      for (const u of [0.8, 0.83, 0.86]) {
        g.moveTo(hx(u) - 1.9, hy(u) + 1);
        g.lineTo(hx(u) + 1.9, hy(u) - 1);
      }
      const [x0, y0] = [hx(0.8) - 0.6, hy(0.8) + 0.6];
      for (const k of [0, 1]) {
        const w = T ? Math.sin(T * 2.6 + k * 1.3) * 1.2 : 0;
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 - 3.4 - k * 1.4 + w * 0.5, y0 + 4.6, x0 - 2.6 - k * 3 + w, y0 + 9.5 + k * 1.6);
      }
    };
    g.lineCap = 'round';
    wrap();
    stroke(g, 2.1, '#1c0a08');
    wrap();
    stroke(g, 1.3, '#c8502a');
    g.lineCap = 'butt';
    // the spearhead smoulders
    soft(g, 89, 15, 8, 'rgba(255,120,50,0.9)', 0.3 + (T ? 0.1 * wave(1.7) : 0));
    fxAt(g, ashSparksFx, 50, 52, 46);
  },
};

const ashHat = (g: C, t: number): void => {
  wolfHat(
    g,
    { fur: '#4a4446', back: '#3a3436', snout: '#6a6264', inner: '#c86a4a', eye: '#ff7a3a', trim: '#c84a26' },
    t,
    0.35,
  );
  // ember war paint under the eyes
  g.beginPath();
  g.moveTo(-0.8, -50.6);
  g.quadraticCurveTo(2, -49.6, 4.6, -50.4);
  g.moveTo(6.2, -50.4);
  g.quadraticCurveTo(8, -49.6, 9.6, -50.3);
  stroke(g, 0.9, '#e0402a');
};

// ------------------------------------------------------------------ Bear King Torvin (epic)

const BEAR = {
  fur: '#6a4426',
  light: '#b07a48',
  dark: '#2e1a0c',
  line: '#170c05',
  muzzle: '#cfa06c',
  muzzleD: '#8a5e36',
} as const;
const BRONZE: Metal = { hi: '#ffe2a8', base: '#d08a40', mid: '#a8641e', low: '#5a3008', line: '#2a1404' };

/** Leaves blown past (forest browns and greens), and the warm glow of the bear king. */
function bearLeavesFx(g: C, { t, R, hi, ph }: Fx): void {
  const cols = ['#c8783a', '#8a9a3a', '#e0a040', '#a0502a'];
  const n = hi ? 6 : 4;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 3.6 + (k % 3) * 0.8, hash(k + 60));
    const x = R * (1.05 - u * 2.1) + Math.sin(t * 1.4 + k * 2) * R * 0.08;
    const y = (hash(k + 61) - 0.5) * R * 1.6 + u * R * 0.5 + Math.sin(t * 2.2 + k) * R * 0.06;
    const s = R * (hi ? 0.05 : 0.075) * (0.8 + 0.4 * hash(k + 62));
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 5);
    g.translate(x, y);
    g.rotate(t * (1.2 + (k % 3) * 0.4) + k);
    g.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(t * 2.1 + k)));
    g.beginPath();
    leafPath(g, -s, 0, s * 2, s * 1.2, 0);
    g.fillStyle = cols[k % cols.length]!;
    g.fill();
    g.restore();
  }
}

function bearAuraFx(g: C, { t, R, hi, ph }: Fx): void {
  soft(g, 0, 0, R * 1.08, 'rgba(255,170,80,0.7)', 0.28 + 0.1 * Math.sin(t * 1.8 + ph));
  // a slow ring of motes like pollen in the sun
  const n = hi ? 8 : 5;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(255,214,140,0.9)';
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const a = t * 0.5 + ph + (k * TAU) / n;
    const x = Math.cos(a) * R * 0.95;
    const y = Math.sin(a) * R * 0.3 + R * 0.1;
    const r = R * 0.018 * (1 + 0.4 * Math.sin(t * 3 + k));
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.globalAlpha *= 0.7;
  g.fill();
  g.restore();
}

/** Puffs of cold breath drifting from the mouth at (x, y), `s` their size; none at t = 0. */
function breath(g: C, x: number, y: number, s: number, t: number, ph: number): void {
  if (!t) return;
  const u = saw(t + ph, 3.4);
  if (u > 0.55) return;
  const f = u / 0.55;
  g.save();
  g.fillStyle = 'rgba(240,246,255,0.9)';
  for (let k = 0; k < 3; k++) {
    const v = f - k * 0.12;
    if (v <= 0) continue;
    g.globalAlpha = 0.55 * Math.sin(Math.min(1, v) * Math.PI);
    g.beginPath();
    g.arc(x + v * s * 3.2, y - v * s * 1.1 + Math.sin(v * 6) * s * 0.15, s * (0.35 + v * 0.55), 0, TAU);
    g.fill();
  }
  g.restore();
}

/** The bear's head worn as a hood over the wolf pelt: round ears, a bronze crown, the muzzle over his brow. */
function bearHood(g: G): void {
  const T = bustTime();
  // ears, behind the dome
  g.beginPath();
  for (const [ex, ey] of [
    [35.6, 15.6],
    [70.4, 15.6],
  ] as const) {
    g.moveTo(ex + 6.6, ey);
    g.arc(ex, ey, 6.6, 0, TAU);
  }
  g.fillStyle = lin(g, 0, 9, 0, 22, [
    [0, BEAR.light],
    [1, BEAR.fur],
  ]);
  g.fill();
  stroke(g, 1, BEAR.line);
  g.beginPath();
  for (const [ex, ey] of [
    [36.4, 16.6],
    [69.6, 16.6],
  ] as const) {
    g.moveTo(ex + 3.6, ey);
    g.ellipse(ex, ey, 3.6, 3.3, 0, 0, TAU);
  }
  g.fillStyle = '#3a2416';
  g.fill();
  // the dome of the head and the fur round his face, tufted along its lower edge
  const dome = (): void => {
    g.beginPath();
    // the outline, tufted with fur
    const arcs = [
      [29.2, 51, 25, 38, 24.6, 24, 32.6, 16],
      [32.6, 16, 38.4, 10.4, 46, 9, 53, 9],
      [53, 9, 60, 9, 67.6, 10.4, 73.4, 16],
      [73.4, 16, 81.4, 24, 81, 38, 76.8, 51],
    ] as const;
    const pts: [number, number][] = [];
    for (const [ax, ay, bx, by, cx, cy, dx, dy] of arcs)
      for (let i = pts.length ? 1 : 0; i <= 4; i++)
        pts.push([cb(ax, bx, cx, dx, i / 4), cb(ay, by, cy, dy, i / 4)]);
    g.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]!;
      const [bx, by] = pts[i]!;
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const o = i % 2 ? 2 : 1.3;
      g.quadraticCurveTo((ax + bx) / 2 + ((by - ay) / l) * o, (ay + by) / 2 - ((bx - ax) / l) * o, bx, by);
    }
    const edge: [number, number][] = [
      [76.8, 51],
      [73.4, 46],
      [70, 42.4],
      [66.6, 39.6],
      [62.6, 37.4],
      [59, 36.6],
      [46.2, 36.6],
      [42.6, 37.4],
      [38.6, 39.6],
      [35.2, 42.4],
      [31.8, 46],
      [29.2, 51],
    ];
    for (let i = 1; i < edge.length; i++) {
      const [ax, ay] = edge[i - 1]!;
      const [bx, by] = edge[i]!;
      g.quadraticCurveTo((ax + bx) / 2 + (i % 2 ? 0.3 : -0.3), (ay + by) / 2 + 2.6, bx, by);
    }
    g.closePath();
  };
  dome();
  g.fillStyle = lin(g, 0, 9, 0, 50, [
    [0, BEAR.light],
    [0.35, BEAR.fur],
    [1, BEAR.dark],
  ]);
  g.fill();
  stroke(g, 1.1, BEAR.line);
  // fur strokes and a sheen across the crown of the head
  g.beginPath();
  for (const [x0, y0, dx] of [
    [34, 26, -1.2],
    [31, 34, -1],
    [72, 26, 1.2],
    [75, 34, 1],
    [42, 15, -0.6],
    [64, 15, 0.6],
    [33, 41, -0.8],
    [73, 41, 0.8],
  ] as const) {
    g.moveTo(x0, y0);
    g.quadraticCurveTo(x0 + dx, y0 + 2, x0 + dx * 1.6, y0 + 4);
  }
  stroke(g, 0.5, 'rgba(30,14,4,0.6)');
  g.beginPath();
  g.ellipse(50, 22, 15, 10, -0.15, Math.PI * 1.12, Math.PI * 1.55);
  stroke(g, 1.4, 'rgba(255,220,170,0.45)');
  // heavy brows and small eyes catching the light
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(TFX + sd * 2.6, 26.2);
    g.quadraticCurveTo(TFX + sd * 6.8, 22.4, TFX + sd * 11.2, 25.2);
    g.quadraticCurveTo(TFX + sd * 7, 25, TFX + sd * 2.6, 27.4);
    g.closePath();
  }
  g.fillStyle = BEAR.dark;
  g.fill();
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(TFX + sd * 7 + 1.5, 28);
    g.ellipse(TFX + sd * 7, 28, 1.5, 1.2, 0, 0, TAU);
  }
  g.fillStyle = '#120a06';
  g.fill();
  const ga = 0.75 + (T ? 0.25 * wave(2.1, 0.4) : 0);
  for (const sd of [-1, 1] as const) halo(g, TFX + sd * 7, 27.8, 2.6, 'rgba(255,190,90,0.9)', 0.6 * ga);
  g.fillStyle = '#ffd890';
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(TFX + sd * 7 + 0.95, 27.6);
    g.arc(TFX + sd * 7 + 0.45, 27.6, 0.5, 0, TAU);
  }
  g.fill();
  // the muzzle hanging over his brow, the black nose at its end, two fangs
  const muzzle = (): void => {
    g.beginPath();
    g.moveTo(TFX - 7.2, 28.6);
    g.bezierCurveTo(TFX - 8, 33.5, TFX - 7, 38.8, TFX - 4.6, 40.8);
    g.quadraticCurveTo(TFX, 42.8, TFX + 4.6, 40.8);
    g.bezierCurveTo(TFX + 7, 38.8, TFX + 8, 33.5, TFX + 7.2, 28.6);
    g.quadraticCurveTo(TFX, 26, TFX - 7.2, 28.6);
    g.closePath();
  };
  muzzle();
  g.fillStyle = lin(g, 0, 27, 0, 42, [
    [0, BEAR.fur],
    [0.35, BEAR.muzzleD],
    [1, BEAR.muzzle],
  ]);
  g.fill();
  stroke(g, 0.8, BEAR.line);
  g.beginPath();
  g.moveTo(TFX - 3.6, 35.8);
  g.bezierCurveTo(TFX - 3.4, 33.6, TFX + 3.4, 33.6, TFX + 3.6, 35.8);
  g.quadraticCurveTo(TFX, 39.6, TFX - 3.6, 35.8);
  g.fillStyle = '#140c08';
  g.fill();
  ellipse(g, TFX - 1.2, 34.9, 1, 0.45, -0.2);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.fill();
  g.beginPath();
  g.moveTo(TFX, 38.2);
  g.lineTo(TFX, 39.8);
  g.moveTo(TFX - 2.8, 40.2);
  g.quadraticCurveTo(TFX, 41.4, TFX + 2.8, 40.2);
  stroke(g, 0.5, BEAR.line);
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(TFX + sd * 3.4, 40.6);
    g.lineTo(TFX + sd * 2.9, 43.4);
    g.lineTo(TFX + sd * 2.2, 41);
    g.closePath();
  }
  g.fillStyle = '#fff6e0';
  g.fill();
  stroke(g, 0.4, BEAR.line);
  // the bronze crown between the ears: a band and five points, an amber stone
  const crown = (): void => {
    g.beginPath();
    g.moveTo(41.6, 20.4);
    const pts = [
      [44, 13.6],
      [47, 18.4],
      [53, 10.6],
      [59, 18.4],
      [62, 13.6],
    ] as const;
    g.lineTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i]![0], pts[i]![1]);
    g.lineTo(64.4, 20.4);
    g.quadraticCurveTo(53, 17.6, 41.6, 20.4);
    g.closePath();
  };
  crown();
  g.fillStyle = lin(g, 0, 10, 0, 21, [
    [0, BRONZE.hi],
    [0.5, BRONZE.base],
    [1, BRONZE.low],
  ]);
  g.fill();
  stroke(g, 0.8, BRONZE.line);
  g.beginPath();
  g.moveTo(42, 20.2);
  g.quadraticCurveTo(53, 17.4, 64, 20.2);
  stroke(g, 1.6, BRONZE.mid);
  for (const [px, py] of [
    [44, 13.6],
    [53, 10.6],
    [62, 13.6],
  ] as const) {
    ellipse(g, px, py, 0.9, 0.9);
    g.fillStyle = BRONZE.hi;
    g.fill();
  }
  gem(g, 53, 17.6, 1.7, '#ffa82a', { setting: BRONZE, glow: 0.5 });
}

const torvinBear: BustCostume = {
  recolor: hueRemap([
    // war paint: rust red; ice glows, gems and eyes: amber
    { hue: [205, 228], sat: [0.5, 1], to: 12, s: 0.85, l: -0.06 },
    { hue: [180, 205], sat: [0.5, 1], to: 36, s: 1, l: -0.02 },
    // the spear's feathers: brown
    { hue: [212, 232], sat: [0.34, 0.5], to: 24, s: 1.2, l: 0.04 },
    // pelts and furs: bear browns; his beard: cream
    { hue: [180, 240], to: 28, s: 0.7, sAdd: 0.2, l: -0.05 },
  ]),
  back: ['#c88a42', '#1c0e06', 'light', false],
  behind(g) {
    fxAt(g, bearAuraFx, 50, 56, 46);
  },
  dress(g) {
    const T = bustTime();
    // the bronze torc round his neck, twisted, seen either side of the beard
    const torc = (): void => {
      g.beginPath();
      g.moveTo(29, 76.6);
      g.quadraticCurveTo(52, 90, 77, 76.6);
    };
    torc();
    stroke(g, 5.2, BRONZE.line);
    torc();
    stroke(g, 3.8, BRONZE.mid);
    g.save();
    g.translate(-0.3, -0.7);
    torc();
    stroke(g, 1.6, BRONZE.base);
    torc();
    stroke(g, 0.6, BRONZE.hi);
    g.restore();
    g.beginPath();
    for (let i = 1; i < 18; i++) {
      const u = i / 18;
      const px = qd(29, 52, 77, u);
      const py = qd(76.6, 90, 76.6, u);
      g.moveTo(px - 0.8, py - 1.5);
      g.lineTo(px + 0.8, py + 1.5);
    }
    stroke(g, 0.45, 'rgba(70,30,6,0.8)');
    // knobbed ends at his shoulders, where the torc shows past the beard
    for (const [kx, ky] of [
      [29, 76.6],
      [77, 76.6],
    ] as const) {
      ellipse(g, kx, ky, 2.6, 2.6);
      g.fillStyle = rad(
        g,
        kx,
        ky,
        2.6,
        [
          [0, BRONZE.hi],
          [0.6, BRONZE.base],
          [1, BRONZE.low],
        ],
        kx - 0.8,
        ky - 0.9,
        0,
      );
      g.fill();
      stroke(g, 0.6, BRONZE.line);
    }
    // the necklace of bear claws on a thong, bronze beads between
    const cord = (): void => {
      g.beginPath();
      g.moveTo(30, 82);
      g.quadraticCurveTo(52, 104, 76, 82);
    };
    cord();
    stroke(g, 0.9, '#3a2010');
    const at = [0.1, 0.2, 0.3, 0.7, 0.8, 0.9];
    const sway = T ? 0.06 * wave(1.6, 0.4) : 0;
    g.beginPath();
    for (const u of at) {
      const px = qd(30, 52, 76, u);
      const py = qd(82, 104, 82, u);
      const a = (u - 0.5) * 0.9 + sway;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const P = (lx: number, ly: number): [number, number] => [px + c * lx - s * ly, py + s * lx + c * ly];
      g.moveTo(...P(-1.4, 0.6));
      g.quadraticCurveTo(...P(-1.8, 4), ...P(0.9, 7.4));
      g.quadraticCurveTo(...P(0.3, 3.6), ...P(1.4, 0.6));
      g.closePath();
    }
    g.fillStyle = lin(g, 0, 82, 0, 100, [
      [0, '#fff4dc'],
      [1, '#c8a878'],
    ]);
    g.fill();
    stroke(g, 0.55, '#3a2412');
    g.beginPath();
    for (const u of [0.15, 0.25, 0.75, 0.85]) {
      const px = qd(30, 52, 76, u);
      const py = qd(82, 104, 82, u);
      g.moveTo(px + 1.1, py);
      g.arc(px, py, 1.1, 0, TAU);
    }
    g.fillStyle = BRONZE.base;
    g.fill();
    stroke(g, 0.4, BRONZE.line);
  },
  front(g) {
    onHead(g, TORVIN, () => bearHood(g));
    breath(g, 59, 63, 2.6, bustTime(), 0.2);
    fxAt(g, bearLeavesFx, 50, 50, 50);
  },
};

const bearHat = (g: C, t: number): void => {
  const x = HX;
  const y = HY;
  const r = HRR;
  peltBack(g, '#5a3a20');
  // round ears
  g.beginPath();
  for (const [ex, ey] of [
    [-0.66, -1.12],
    [0.42, -1.22],
  ] as const) {
    g.moveTo(x + r * ex + 2.9, y + r * ey);
    g.arc(x + r * ex, y + r * ey, 2.9, 0, TAU);
  }
  fillInk(g, '#7a4e2a', 0.9);
  g.fillStyle = '#3a2214';
  g.beginPath();
  for (const [ex, ey] of [
    [-0.66, -1.12],
    [0.42, -1.22],
  ] as const) {
    g.moveTo(x + r * ex + 1.4, y + r * ey + 0.3);
    g.arc(x + r * ex, y + r * ey + 0.3, 1.4, 0, TAU);
  }
  g.fill();
  hoodRim(g);
  fillInk(g, '#7a4e2a', 1.05);
  // the muzzle over the brow, round and tan, with a big black nose
  g.beginPath();
  g.moveTo(x + r * 0.15, y - r * 1.08);
  g.quadraticCurveTo(x + r * 0.95, y - r * 1.2, x + r * 1.26, y - r * 0.8);
  g.quadraticCurveTo(x + r * 1.34, y - r * 0.5, x + r * 1.02, y - r * 0.46);
  g.quadraticCurveTo(x + r * 0.62, y - r * 0.6, x + r * 0.15, y - r * 0.72);
  g.closePath();
  fillInk(g, '#c89664', 0.9);
  g.fillStyle = '#1d1416';
  g.beginPath();
  g.ellipse(x + r * 1.2, y - r * 0.72, 1.35, 1.05, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#ffc060';
  g.beginPath();
  g.arc(x + r * 0.58, y - r * 0.98, 0.7, 0, TAU);
  g.fill();
  // a little bronze crown on top
  g.beginPath();
  g.moveTo(x - r * 0.42, y - r * 1.3);
  g.lineTo(x - r * 0.3, y - r * 1.66);
  g.lineTo(x - r * 0.08, y - r * 1.4);
  g.lineTo(x + r * 0.12, y - r * 1.76);
  g.lineTo(x + r * 0.3, y - r * 1.42);
  g.lineTo(x + r * 0.52, y - r * 1.66);
  g.lineTo(x + r * 0.6, y - r * 1.3);
  g.quadraticCurveTo(x + r * 0.1, y - r * 1.4, x - r * 0.42, y - r * 1.3);
  g.closePath();
  fillInk(g, '#e0a050', 0.8);
  breath(g, x + r * 0.95, y + r * 0.78, 1.5, t, 0);
};

// ------------------------------------------------------------------ Spirit Wolf Torvin (legendary)

const SPIRIT_FIRE = ['#f0fdff', '#7ad8ff', '#2a5aff'] as const;

/** Ice-blue spirit flames licking up round the figure, and its cold glow. */
function spiritAuraFx(g: C, { t, R, hi, ph }: Fx): void {
  soft(g, 0, 0, R * 1.15, 'rgba(110,200,255,0.8)', 0.36 + 0.12 * Math.sin(t * 2 + ph));
  // two sheaths of cold fire round the figure, licking upward, the inner one paler
  flameSheath(
    g,
    R * 0.78,
    R * 1.02,
    hi ? 15 : 11,
    t,
    ph,
    'rgba(60,140,255,0)',
    'rgba(90,180,255,0.75)',
    0.75,
  );
  flameSheath(
    g,
    R * 0.62,
    R * 0.86,
    hi ? 13 : 9,
    t * 1.2,
    ph + 2,
    'rgba(120,220,255,0)',
    'rgba(220,250,255,0.8)',
    0.6,
  );
}

/**
 * A sheath of flame round an ellipse rx × ry: a scalloped outline with `n` tongues that rise and
 * flicker, filled additively from clear inside to `edge` at the rim.
 */
function flameSheath(
  g: C,
  rx: number,
  ry: number,
  n: number,
  t: number,
  ph: number,
  inner: string,
  edge: string,
  a: number,
): void {
  const at = (ang: number, k: number): [number, number] => [Math.cos(ang) * rx * k, Math.sin(ang) * ry * k];
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= a;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU;
    const a1 = a0 + Math.PI / n;
    const a2 = a0 + TAU / n;
    const f = t ? Math.sin(t * 6.3 + i * 2.3 + ph) : 0;
    // tongues on top reach higher than those below
    const up = 0.5 - 0.5 * Math.sin(a1);
    const [tx, ty0] = at(a1, 1.16 + 0.08 * f + 0.1 * up);
    const ty = ty0 - ry * (0.08 + 0.12 * up) * (1 + 0.3 * f);
    const sway = t ? Math.sin(t * 3.1 + i * 1.7 + ph) * rx * 0.05 : 0;
    const [v0x, v0y] = at(a0, 1);
    const [c1x, c1y] = at(a0 + Math.PI / (n * 2), 1.06);
    const [c2x, c2y] = at(a1 + Math.PI / (n * 2), 1.06);
    const [v2x, v2y] = at(a2, 1);
    if (i === 0) g.moveTo(v0x, v0y);
    g.quadraticCurveTo(c1x, c1y, tx + sway, ty);
    g.quadraticCurveTo(c2x, c2y, v2x, v2y);
  }
  g.closePath();
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, Math.max(rx, ry) * 1.3);
  gr.addColorStop(0.45, inner);
  gr.addColorStop(1, edge);
  g.fillStyle = gr;
  g.fill();
  g.restore();
}

/** Runes rising and fading round the figure, and ice sparkles. */
function spiritSparksFx(g: C, { t, R, hi, ph }: Fx): void {
  const n = hi ? 6 : 4;
  g.beginPath();
  const tw: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 3 + (k % 3) * 0.7, hash(k + 80));
    const x = (hash(k + 81) - 0.5) * R * 1.8 + Math.sin(t * 1.1 + k) * R * 0.05;
    const y = R * 0.7 - u * R * 1.7;
    const s = R * (hi ? 0.045 : 0.07) * Math.min(1, u * 4, (1 - u) * 3);
    if (s > 0.2) runePath(g, x, y, s, k);
    tw.push([x + R * 0.12, y - R * 0.2, Math.max(0, Math.sin(t * 3 + k * 2.3))]);
  }
  glowStroke(g, R * (hi ? 0.012 : 0.02), 'rgba(110,210,255,0.9)', 'rgba(220,250,255,1)', 1);
  if (!t) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = '#e8fbff';
  g.beginPath();
  for (const [x, y, a] of tw) if (a > 0.3) star4Path(g, x, y, R * (hi ? 0.035 : 0.05) * a);
  g.fill();
  g.restore();
}

/**
 * The giant ghost wolf behind him, head raised in a howl: its ears in the top corners, its eyes
 * burning either side of his hood, a ruff of cold fire down its cheeks; translucent blue, edged in
 * light, rings of its howl rising over his head.
 */
function spiritWolf(g: G): void {
  const T = bustTime();
  const fl = (k: number): number => (T ? Math.sin(T * 4.6 + k * 1.9) : 0);
  const cx = 50;
  /** Flame tufts from point to point down one cheek, pointing out (`sd`) and up. */
  const tufts = (pts: readonly (readonly [number, number])[], sd: -1 | 1): void => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]!;
      const [bx, by] = pts[i]!;
      const tx = (ax + bx) / 2 + sd * (4.6 + 0.9 * fl(i * sd));
      const ty = (ay + by) / 2 - 3.2 + 0.7 * fl(i + 4);
      g.quadraticCurveTo(ax + sd * 1.2, ay + 1.5, tx, ty);
      g.quadraticCurveTo(bx + sd * 0.6, by - 1.5, bx, by);
    }
  };
  const cheek = [
    [4.4, 33],
    [1.6, 42],
    [2.6, 51],
    [5.4, 59.5],
    [9.6, 67],
    [15, 74],
  ] as const;
  const head = (): void => {
    g.beginPath();
    g.moveTo(cx - 25.4, 24);
    g.quadraticCurveTo(cx - 34, 12, cx - 40.6, 4.2);
    g.quadraticCurveTo(cx - 47, 18, cx - 46.6, 33);
    tufts(
      cheek.map(([x, y]) => [x + cx - 51, y] as const),
      -1,
    );
    g.lineTo(cx - 12, 88);
    g.lineTo(cx + 12, 88);
    g.lineTo(cx + 36, 74);
    tufts(
      [...cheek].reverse().map(([x, y]) => [cx + (51 - x), y] as const),
      1,
    );
    g.quadraticCurveTo(cx + 47, 18, cx + 40.6, 4.2);
    g.quadraticCurveTo(cx + 34, 12, cx + 25.4, 24);
    g.quadraticCurveTo(cx, 16, cx - 25.4, 24);
    g.closePath();
  };
  glow(g, 16, 32, 24, 'rgba(110,200,255,0.9)', 0.6);
  glow(g, 84, 32, 24, 'rgba(110,200,255,0.9)', 0.6);
  head();
  g.fillStyle = lin(g, 0, 4, 0, 80, [
    [0, 'rgba(160,232,255,0.85)'],
    [0.5, 'rgba(80,170,255,0.75)'],
    [1, 'rgba(40,90,220,0.65)'],
  ]);
  g.globalAlpha = 0.55;
  g.fill();
  g.globalAlpha = 1;
  glowStroke(g, 1.3, 'rgba(110,210,255,0.9)', 'rgba(225,250,255,1)', 1);
  // the ears' hollows, fur down the cheeks, the brow over each eye
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    const X = (dx: number): number => cx + sd * dx;
    g.moveTo(X(28), 22);
    g.quadraticCurveTo(X(35), 13, X(39.6), 8.4);
    g.quadraticCurveTo(X(43.4), 19, X(42.6), 29);
    g.moveTo(X(46), 44);
    g.quadraticCurveTo(X(41.6), 52, X(42.4), 62);
    g.moveTo(X(42), 36);
    g.quadraticCurveTo(X(37.6), 44, X(36.4), 54);
  }
  glowStroke(g, 0.55, 'rgba(110,210,255,0.9)', 'rgba(200,244,255,0.85)', 0.6);
  // the eyes: slanted slits of white-blue fire, the brows over them
  const ea = 0.85 + (T ? 0.15 * wave(2.3) : 0);
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    const ex = cx + sd * 34;
    g.moveTo(ex + sd * 5.6, 25.4);
    g.quadraticCurveTo(ex + sd * 1, 24.4, ex - sd * 4.6, 29.2);
  }
  glowStroke(g, 0.8, 'rgba(110,210,255,0.9)', 'rgba(230,252,255,1)', ea);
  for (const sd of [-1, 1] as const) {
    const ex = cx + sd * 34;
    halo(g, ex, 31.4, 7, 'rgba(140,225,255,0.95)', 0.85 * ea);
    g.save();
    g.translate(ex, 31.4);
    g.rotate(-sd * 0.36);
    g.beginPath();
    g.moveTo(-4.6, 0);
    g.quadraticCurveTo(0, -2.6, 4.6, 0);
    g.quadraticCurveTo(0, 2, -4.6, 0);
    g.fillStyle = '#f0fdff';
    g.fill();
    g.beginPath();
    g.ellipse(sd * 0.6, 0, 0.7, 1.4, 0, 0, TAU);
    g.fillStyle = '#5ac8ff';
    g.fill();
    g.restore();
  }
  // the howl: rings of light rising over his head
  if (T) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgba(200,244,255,0.9)';
    g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const u = cyc(2.4, k * 0.8);
      g.globalAlpha = (1 - u) * 0.7;
      g.lineWidth = 0.4 + 1.3 * (1 - u);
      g.beginPath();
      g.arc(53, 18, 6 + u * 24, -Math.PI / 2 - 0.75, -Math.PI / 2 + 0.75);
      g.stroke();
    }
    g.restore();
  }
}

/** A full moon. */
function moon(g: G, x: number, y: number, r: number): void {
  glow(g, x, y, r * 3, 'rgba(200,236,255,0.9)', 0.55 + (bustTime() ? 0.08 * wave(1.1) : 0));
  ellipse(g, x, y, r, r);
  g.fillStyle = rad(
    g,
    x,
    y,
    r,
    [
      [0, '#ffffff'],
      [0.7, '#dcefff'],
      [1, '#9cc4ee'],
    ],
    x - r * 0.3,
    y - r * 0.3,
    0,
  );
  g.fill();
  g.beginPath();
  for (const [cx, cy, cr] of [
    [-0.3, -0.15, 0.22],
    [0.25, 0.3, 0.16],
    [0.32, -0.32, 0.1],
    [-0.1, 0.45, 0.09],
  ] as const) {
    g.moveTo(x + cx * r + cr * r, y + cy * r);
    g.arc(x + cx * r, y + cy * r, cr * r, 0, TAU);
  }
  g.fillStyle = 'rgba(130,170,220,0.32)';
  g.fill();
}

const torvinSpirit: BustCostume = {
  recolor: hueRemap([
    // glows, war paint, gems and eyes: bright spirit cyan
    { hue: [185, 230], sat: [0.5, 1], to: 192, s: 1, l: 0.06 },
    // pelts, furs and jerkin: deep spirit blue; his beard: ice white
    { hue: [180, 240], to: 210, s: 1.5, sAdd: 0.12, l: -0.03 },
  ]),
  back: ['#2a62b8', '#02060f', 'snow', true],
  behind(g) {
    moon(g, 53, 9, 7.5);
    spiritWolf(g);
    // a sheath of spirit fire round him, fainter than in battle so the wolf's eyes still burn
    fxAt(
      g,
      (c, o) =>
        flameSheath(
          c,
          o.R * 0.7,
          o.R * 0.92,
          15,
          o.t,
          o.ph,
          'rgba(60,140,255,0)',
          'rgba(90,180,255,0.6)',
          0.5,
        ),
      52,
      66,
      44,
    );
  },
  dress(g) {
    const T = bustTime();
    // a band of glowing runes along the mantle's hem
    const hem = (): void => {
      g.beginPath();
      g.moveTo(9, 99.2);
      g.bezierCurveTo(18, 91.8, 35, 87.4, 52, 87.4);
      g.bezierCurveTo(69, 87.4, 86, 91.8, 95, 99.2);
    };
    hem();
    stroke(g, 4.8, '#06101e');
    hem();
    stroke(g, 3.3, '#163a6a');
    g.beginPath();
    for (let i = 0; i < 13; i++) {
      const u = (i + 0.5) / 13;
      const half = u < 0.5;
      const v = half ? u * 2 : u * 2 - 1;
      const px = half ? cb(9, 18, 35, 52, v) : cb(52, 69, 86, 95, v);
      const py = half ? cb(99.2, 91.8, 87.4, 87.4, v) : cb(87.4, 87.4, 91.8, 99.2, v);
      runePath(g, px, py, 1.15, i);
    }
    glowStroke(g, 0.5, 'rgba(110,210,255,0.9)', 'rgba(210,250,255,1)', 0.8 + (T ? 0.2 * wave(2.2) : 0));
  },
  front(g) {
    const T = bustTime();
    onHead(g, TORVIN, () => {
      const { y, r } = TORVIN;
      // the pelt's eyes burning with spirit light, a rune on its brow
      const ea = 0.85 + (T ? 0.15 * wave(2.6, 0.3) : 0);
      for (const sd of [-1, 1] as const) {
        halo(g, TFX + sd * 0.4 * r, y - 1.03 * r, 3.8, 'rgba(120,220,255,0.95)', 0.75 * ea);
        sparkle(g, TFX + sd * 0.4 * r, y - 1.03 * r, 2.2 * ea, '#e8fdff', 0.9);
      }
      g.beginPath();
      runePath(g, TFX, y - 1.3 * r, 1.6, 1);
      glowStroke(g, 0.55, 'rgba(110,210,255,0.9)', 'rgba(230,252,255,1)', ea);
      // a crest of spirit fire rising off the wolf's head
      for (const [dx, h, w, ph] of [
        [-5.6, 8, 2.2, 0.4],
        [5.6, 8, 2.2, 2.2],
        [0, 13, 3, 1.3],
      ] as const)
        tongue(g, TFX + dx, y - 1.42 * r + Math.abs(dx) * 0.16, h, w, T, ph, SPIRIT_FIRE, 0.9);
    });
    // runes down the spear's haft, lighting up in turn
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const s = 0.43 + i * 0.1;
      runePath(g, 82.5 + 6.5 * s, 108 - 81 * s, 1.5, i + 2);
    }
    glowStroke(g, 0.55, 'rgba(110,210,255,0.9)', 'rgba(230,252,255,1)', 0.75 + (T ? 0.25 * wave(3.1) : 0));
    // runes glowing on the mantle at his shoulders
    g.beginPath();
    runePath(g, 37.6, 80.6, 1.9, 3);
    runePath(g, 68.6, 79.4, 1.9, 0);
    glowStroke(g, 0.6, 'rgba(110,210,255,0.9)', 'rgba(230,252,255,1)', 0.7 + (T ? 0.3 * wave(1.7, 1) : 0));
    fxAt(g, spiritSparksFx, 50, 52, 48);
  },
};

const spiritHat = (g: C, t: number): void => {
  const x = HX;
  const y = HY;
  const r = HRR;
  // a crest of spirit fire behind the ears
  for (const [dx, h, ph] of [
    [-0.25, 6, 0.3],
    [0.25, 8.5, 1.4],
    [0.7, 5.5, 2.6],
  ] as const)
    tongue(g, x + r * dx, y - r * 1.2, h, 1.8, t, ph, SPIRIT_FIRE, 0.9);
  wolfHat(g, { fur: '#2a5a9a', back: '#1a3a6a', snout: '#5a9ad8', inner: '#8ae8ff', eye: '#bff6ff' }, t, 0.9);
  // a glowing rune on the pelt's brow
  g.beginPath();
  runePath(g, x + r * 0.15, y - r * 1.12, 1.2, 1);
  glowStroke(g, 0.5, 'rgba(110,210,255,0.9)', 'rgba(230,252,255,1)', 0.8 + 0.2 * Math.sin(t * 3));
};

// ================================================================== ZARA

// ------------------------------------------------------------------ Berry Fizz Zara (rare)

/** Pink bubbles rising and wobbling. */
function berryBubblesFx(g: C, { t, R, hi, ph }: Fx): void {
  const n = hi ? 8 : 4;
  const pts: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 2.8 + (k % 3) * 0.7, hash(k + 90));
    const x = (hash(k + 91) - 0.5) * R * 1.8 + Math.sin(t * 2.2 + k * 1.3) * R * 0.05;
    const y = R * 0.8 - u * R * 1.8;
    const r = R * (hi ? 0.035 : 0.05) * (0.7 + 0.6 * hash(k + 92)) * Math.min(1, u * 5, (1 - u) * 4 + 0.3);
    pts.push([x, y, r]);
  }
  g.beginPath();
  for (const [x, y, r] of pts) {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fillStyle = 'rgba(255,150,210,0.6)';
  g.save();
  g.globalAlpha *= 0.35;
  g.fill();
  g.restore();
  stroke(g, Math.max(0.35, R * 0.008), 'rgba(255,200,236,0.95)');
  g.beginPath();
  for (const [x, y, r] of pts) {
    g.moveTo(x - r * 0.55, y - r * 0.1);
    g.arc(x, y, r * 0.55, Math.PI, Math.PI * 1.45);
  }
  stroke(g, Math.max(0.3, R * 0.007), '#ffffff');
}

/** A cluster of three berries and a leaf at (x, y). */
function berries(g: G, x: number, y: number, s: number): void {
  g.beginPath();
  for (const [bx, by] of [
    [-1.5, 0.5],
    [1.5, 0.5],
    [0, -1.4],
  ] as const) {
    g.moveTo(x + bx * s + 1.75 * s, y + by * s);
    g.arc(x + bx * s, y + by * s, 1.75 * s, 0, TAU);
  }
  g.fillStyle = rad(
    g,
    x,
    y,
    3.4 * s,
    [
      [0, '#ff7ac0'],
      [0.6, '#e0207a'],
      [1, '#8a0a46'],
    ],
    x - s,
    y - s,
    0,
  );
  g.fill();
  stroke(g, 0.5, '#4a0626');
  g.fillStyle = '#ffffff';
  g.beginPath();
  for (const [bx, by] of [
    [-1.5, 0.5],
    [1.5, 0.5],
    [0, -1.4],
  ] as const) {
    g.moveTo(x + (bx - 0.6) * s + 0.5 * s, y + (by - 0.6) * s);
    g.arc(x + (bx - 0.6) * s, y + (by - 0.6) * s, 0.5 * s, 0, TAU);
  }
  g.fill();
  g.beginPath();
  leafPath(g, x + 0.4 * s, y - 2.6 * s, 3.4 * s, 2 * s, -0.6);
  g.fillStyle = '#5ad06a';
  g.fill();
  stroke(g, 0.4, '#16401a');
}

const zaraBerry: BustCostume = {
  recolor: hueRemap([
    // purple hair: candy pink and magenta
    { hue: [250, 300], to: 322, s: 1.1, l: 0.08 },
    // green coat, piping, magic and brew: berry and pink
    { hue: [75, 165], to: 330, s: 1.45, l: 0.02 },
  ]),
  back: ['#ff6aac', '#2a0618', 'light', false],
  front(g) {
    const T = bustTime();
    // berries topping the rods through her bun
    onHead(g, ZARA, () => {
      const { x, y, r } = ZARA;
      const bx = x - r * 0.28;
      const by = y - r * 1.05;
      const br = r * 0.5;
      const wob = T ? 0.04 * wave(2.2, 0.3) : 0;
      for (const [an, l] of [
        [-0.75 + wob, 2.05],
        [-2.25 + wob, 1.9],
      ] as const)
        berries(g, bx + Math.cos(an) * br * l, by + Math.sin(an) * br * l, 1);
    });
    fxAt(g, berryBubblesFx, 52, 50, 46);
  },
};

const berryHat = (g: C): void => {
  const x = HX;
  const y = HY;
  const r = HRR;
  g.beginPath();
  for (const [px, py] of [
    [x - r * 0.95, y - r * 1.5],
    [x - r * 0.2, y - r * 1.62],
  ] as const)
    for (const [bx, by] of [
      [-1.1, 0.4],
      [1.1, 0.4],
      [0, -1],
    ] as const) {
      g.moveTo(px + bx + 1.25, py + by);
      g.arc(px + bx, py + by, 1.25, 0, TAU);
    }
  fillInk(g, '#e0207a', 0.7);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(x - r * 0.95 - 0.5, y - r * 1.5 - 1.3, 0.4, 0, TAU);
  g.arc(x - r * 0.2 - 0.5, y - r * 1.62 - 1.3, 0.4, 0, TAU);
  g.fill();
};

// ------------------------------------------------------------------ Midnight Witch Zara (epic)

const HAT = { base: '#2c1a46', light: '#5a3a86', dark: '#120a20', band: '#8a4af0' } as const;

/** Purple motes drifting up, and a bat or two flitting past. */
function witchSparksFx(g: C, { t, R, hi, ph }: Fx): void {
  const n = hi ? 8 : 5;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(200,140,255,0.95)';
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 2.6 + (k % 3) * 0.6, hash(k + 100));
    const x = (hash(k + 101) - 0.5) * R * 1.8 + Math.sin(t * 1.6 + k) * R * 0.06;
    const y = R * 0.85 - u * R * 1.9;
    const r = R * (hi ? 0.018 : 0.026) * Math.min(1, u * 5, (1 - u) * 3) * (0.8 + 0.4 * Math.sin(t * 6 + k));
    if (r <= 0.05) continue;
    g.moveTo(x + r * 2.4, y);
    g.arc(x, y, r * 2.4, 0, TAU);
  }
  g.globalAlpha *= 0.35;
  g.fill();
  g.restore();
  // bats
  const nb = hi ? 2 : 1;
  for (let k = 0; k < nb; k++) {
    const u = saw(t + ph, 5.5 + k * 1.7, 0.3 + k * 0.45);
    const x = R * (-1.1 + u * 2.2) * (k ? -1 : 1);
    const y = -R * (0.75 - 0.25 * k) + Math.sin(u * TAU * 2 + k) * R * 0.1;
    const s = R * (hi ? 0.07 : 0.11);
    const flap = Math.sin(t * 14 + k * 2);
    g.save();
    g.globalAlpha *= Math.min(1, u * 6, (1 - u) * 6);
    g.translate(x, y);
    g.scale(k ? -1 : 1, 1);
    g.beginPath();
    for (const sd of [-1, 1] as const) {
      g.moveTo(0, 0);
      g.quadraticCurveTo(sd * s * 0.5, -s * 0.7 * flap, sd * s * 1.3, -s * 0.4 * flap);
      g.quadraticCurveTo(sd * s * 1.05, s * 0.05, sd * s * 0.95, s * 0.28);
      g.quadraticCurveTo(sd * s * 0.72, s * 0.08, sd * s * 0.48, s * 0.32);
      g.quadraticCurveTo(sd * s * 0.3, s * 0.12, 0, s * 0.3);
      g.closePath();
    }
    g.moveTo(s * 0.26, 0);
    g.ellipse(0, s * 0.05, s * 0.26, s * 0.34, 0, 0, TAU);
    g.moveTo(-s * 0.2, -s * 0.2);
    g.lineTo(-s * 0.14, -s * 0.48);
    g.lineTo(-s * 0.04, -s * 0.26);
    g.moveTo(s * 0.2, -s * 0.2);
    g.lineTo(s * 0.14, -s * 0.48);
    g.lineTo(s * 0.04, -s * 0.26);
    g.fillStyle = '#1a0e2a';
    g.fill();
    g.restore();
  }
}

function witchAuraFx(g: C, { t, R, hi, ph }: Fx): void {
  soft(g, 0, 0, R * 1.1, 'rgba(160,90,255,0.75)', 0.32 + 0.12 * Math.sin(t * 1.9 + ph));
  // a faint ring of sigils turning slowly
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.rotate(t * 0.35 + ph);
  g.strokeStyle = 'rgba(200,150,255,0.85)';
  g.globalAlpha *= 0.3 + 0.1 * Math.sin(t * 2.4 + ph);
  g.lineWidth = R * (hi ? 0.012 : 0.02);
  g.setLineDash([R * 0.14, R * 0.08]);
  g.beginPath();
  g.arc(0, 0, R * 0.92, 0, TAU);
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

/** A floating candle at (x, y) (its base), `h` tall, bobbing with phase `ph`. */
function candle(g: G, x: number, y: number, h: number, ph: number): void {
  const T = bustTime();
  const by = y + (T ? 1.6 * wave(1.1, ph) : 0);
  const fl = T ? wave(9, ph) : 0;
  glow(g, x, by - h - 2.4, 10, 'rgba(255,190,110,0.9)', 0.42 + 0.08 * fl);
  g.beginPath();
  g.moveTo(x - 1.8, by);
  g.lineTo(x - 1.8, by - h + 0.6);
  g.quadraticCurveTo(x, by - h - 0.4, x + 1.8, by - h + 0.6);
  g.lineTo(x + 1.8, by - h + 3.6);
  g.quadraticCurveTo(x + 2.4, by - h + 5.4, x + 1.8, by - h + 6);
  g.lineTo(x + 1.8, by);
  g.quadraticCurveTo(x, by + 0.8, x - 1.8, by);
  g.closePath();
  g.fillStyle = lin(g, x - 2, 0, x + 2, 0, [
    [0, '#fffaf0'],
    [0.6, '#eadcf4'],
    [1, '#a894c4'],
  ]);
  g.fill();
  stroke(g, 0.55, '#2a1a40');
  g.beginPath();
  g.moveTo(x, by - h + 0.2);
  g.lineTo(x + 0.2, by - h - 1.2);
  stroke(g, 0.45, '#1a1020');
  g.beginPath();
  const fh = 3.6 * (1 + 0.12 * fl);
  g.moveTo(x + 0.2, by - h - 1 - fh);
  g.quadraticCurveTo(x + 1.6, by - h - 1.6, x + 0.2, by - h - 0.6);
  g.quadraticCurveTo(x - 1.2, by - h - 1.6, x + 0.2, by - h - 1 - fh);
  g.fillStyle = lin(g, 0, by - h - 1 - fh, 0, by - h, [
    [0, '#fffbe0'],
    [0.6, '#ffc850'],
    [1, '#ff7a2a'],
  ]);
  g.fill();
}

/** The crooked witch's hat on her head, a purple band and a gold star buckle, a moon charm at its tip. */
function witchHat(g: G): void {
  const T = bustTime();
  // the brim, round her head
  ellipse(g, 47.6, 30.2, 25.5, 6.4, -0.03);
  g.fillStyle = lin(g, 0, 24, 0, 37, [
    [0, HAT.light],
    [0.5, HAT.base],
    [1, HAT.dark],
  ]);
  g.fill();
  stroke(g, 1, INK);
  // the cone, bent over at the top, the tip flopping toward the back
  const cone = (): void => {
    g.beginPath();
    g.moveTo(33.4, 29.6);
    g.bezierCurveTo(36, 22, 38.4, 15.4, 40.6, 11);
    g.quadraticCurveTo(35, 7.6, 25.6, 10.6);
    g.quadraticCurveTo(37, 4.6, 46.4, 8.6);
    g.bezierCurveTo(51.6, 14.6, 57.2, 22, 61.8, 29.6);
    g.quadraticCurveTo(47.6, 33, 33.4, 29.6);
    g.closePath();
  };
  cone();
  g.fillStyle = lin(g, 30, 8, 62, 30, [
    [0, HAT.light],
    [0.45, HAT.base],
    [1, HAT.dark],
  ]);
  g.fill();
  stroke(g, 1, INK);
  // a crease and a shine down the cone
  g.beginPath();
  g.moveTo(42.5, 13.4);
  g.quadraticCurveTo(44, 16, 43, 19.4);
  g.moveTo(39.2, 26);
  g.quadraticCurveTo(40.6, 18, 43.6, 12.4);
  stroke(g, 0.6, 'rgba(190,150,255,0.55)');
  // the band and the star buckle
  g.beginPath();
  g.moveTo(34.6, 26.4);
  g.quadraticCurveTo(47.6, 29.6, 60.4, 26.4);
  g.lineTo(61.6, 29.4);
  g.quadraticCurveTo(47.6, 32.8, 33.6, 29.4);
  g.closePath();
  g.fillStyle = lin(g, 0, 26, 0, 31, [
    [0, '#b07aff'],
    [1, '#5a2aa8'],
  ]);
  g.fill();
  stroke(g, 0.6, INK);
  g.beginPath();
  star5Path(g, 49, 28.6, 3.3, 0.1);
  g.fillStyle = lin(g, 46, 25, 52, 32, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  stroke(g, 0.55, GOLD.line);
  // the brim's front lip, catching the light
  g.beginPath();
  g.ellipse(47.6, 30.2, 25.5, 6.4, -0.03, 0.15, Math.PI - 0.15);
  stroke(g, 0.7, 'rgba(170,130,240,0.7)');
  // a few stitched stars on the cone
  g.beginPath();
  star4Path(g, 54.6, 21.2, 1.2);
  star4Path(g, 45.4, 17.8, 0.9);
  g.fillStyle = '#ffe28a';
  g.fill();
  // the crescent charm hanging from the tip, swinging
  g.save();
  g.translate(26.4, 11);
  g.rotate(T ? 0.18 * wave(1.9, 0.6) : 0.05);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, 3.4);
  stroke(g, 0.4, '#3a2a10');
  g.beginPath();
  g.arc(0, 5.6, 2.3, 0, TAU);
  g.arc(0.9, 5, 1.9, 0, TAU, true);
  g.fillStyle = GOLD.base;
  g.fill('evenodd');
  g.restore();
  if (T) sparkle(g, 47.6, 26.6, 2.6 * Math.max(0, wave(1.3, 2)), '#fff6d0', 0.9);
}

const zaraWitch: BustCostume = {
  recolor: hueRemap([
    // hair: midnight indigo
    { hue: [250, 300], to: 262, s: 0.62, l: -0.2 },
    // magic, brew and piping: witch purple
    { hue: [75, 165], sat: [0.5, 1], to: 276, s: 1, l: 0.02 },
    // the coat: purple-black
    { hue: [75, 165], to: 272, s: 0.9, l: -0.11 },
  ]),
  back: ['#8a5ae8', '#0c0618', 'light', false],
  behind(g) {
    fxAt(g, witchAuraFx, 48, 52, 46);
    // a thin moon and floating candles
    glow(g, 16, 16, 18, 'rgba(220,200,255,0.9)', 0.4);
    g.beginPath();
    g.arc(16, 16, 7.4, 0, TAU);
    g.arc(19.4, 13.6, 6.6, 0, TAU, true);
    g.fillStyle = '#f6eeff';
    g.fill('evenodd');
    candle(g, 10, 52, 9, 0.3);
    candle(g, 70, 16, 6, 1.7);
    candle(g, 93, 28, 8, 2.9);
  },
  dress(g) {
    // a capelet with a tall pointed collar, purple-black lined in violet
    for (const sd of [-1, 1] as const) {
      const X = (dx: number): number => 47 + sd * dx;
      g.beginPath();
      g.moveTo(X(6.6), 70.4);
      g.quadraticCurveTo(X(15), 64, X(23), 58.6);
      g.quadraticCurveTo(X(21), 66, X(20), 72);
      g.quadraticCurveTo(X(26), 74.4, X(31), 80.4);
      g.lineTo(X(28), 85.4);
      g.lineTo(X(25.6), 82);
      g.lineTo(X(22), 88);
      g.lineTo(X(19), 83.4);
      g.lineTo(X(14.6), 89);
      g.lineTo(X(12.2), 82.6);
      g.lineTo(X(8.4), 86.6);
      g.quadraticCurveTo(X(7), 78, X(6.6), 70.4);
      g.closePath();
      g.fillStyle = lin(g, X(30), 60, X(5), 90, [
        [0, '#3a2260'],
        [0.5, '#22143a'],
        [1, '#0e0818'],
      ]);
      g.fill();
      stroke(g, 0.9, INK);
      // the collar's violet lining
      g.beginPath();
      g.moveTo(X(7.4), 70.2);
      g.quadraticCurveTo(X(14.6), 65, X(21.4), 60.6);
      g.quadraticCurveTo(X(19.8), 66, X(19.2), 71.4);
      g.quadraticCurveTo(X(13), 70, X(7.4), 70.2);
      g.closePath();
      g.fillStyle = lin(g, X(20), 60, X(8), 71, [
        [0, '#c08aff'],
        [1, '#6a36c0'],
      ]);
      g.fill();
      stroke(g, 0.5, INK);
    }
    // a silver star brooch at the collar
    g.beginPath();
    star5Path(g, 39.6, 73.8, 2.4, -0.2);
    g.fillStyle = '#eef0ff';
    g.fill();
    stroke(g, 0.45, '#3a3050');
  },
  front(g) {
    onHead(g, ZARA, () => witchHat(g));
    fxAt(g, witchSparksFx, 50, 50, 46);
  },
};

const witchHatBattle = (g: C, t: number): void => {
  const x = HX;
  const y = HY;
  const r = HRR;
  g.beginPath();
  g.ellipse(x + 0.6, y - r * 0.92, r * 1.42, r * 0.32, -0.1, 0, TAU);
  fillInk(g, HAT.base, 0.9);
  const sway = Math.sin(t * 2.1) * 0.6;
  g.beginPath();
  g.moveTo(x - r * 0.62, y - r * 0.98);
  g.bezierCurveTo(x - r * 0.45, y - r * 1.45, x - r * 0.25, y - r * 1.9, x - r * 0.05, y - r * 2.2);
  g.quadraticCurveTo(x - r * 0.5, y - r * 2.45, x - r * 1.2 + sway, y - r * 2.15);
  g.quadraticCurveTo(x - r * 0.3, y - r * 2.7, x + r * 0.35, y - r * 2.3);
  g.bezierCurveTo(x + r * 0.55, y - r * 1.85, x + r * 0.75, y - r * 1.4, x + r * 0.88, y - r * 1.02);
  g.quadraticCurveTo(x + r * 0.1, y - r * 0.82, x - r * 0.62, y - r * 0.98);
  g.closePath();
  fillInk(g, HAT.base, 0.9);
  g.beginPath();
  g.moveTo(x - r * 0.58, y - r * 1.12);
  g.quadraticCurveTo(x + r * 0.15, y - r * 0.94, x + r * 0.84, y - r * 1.15);
  stroke(g, 1.5, HAT.band);
  g.beginPath();
  star5Path(g, x + r * 0.18, y - r * 1.06, 1.5, 0);
  g.fillStyle = GOLD.base;
  g.fill();
  g.beginPath();
  g.ellipse(x + 0.6, y - r * 0.92, r * 1.42, r * 0.32, -0.1, 0.2, Math.PI - 0.2);
  stroke(g, 0.6, HAT.light);
};

// ------------------------------------------------------------------ Philosopher's Stone Zara (legendary)

/** The gold alchemy circle: face on behind a portrait, flat under the feet on the field. */
function philoAuraFx(g: C, { t, R, hi, ph }: Fx): void {
  soft(g, 0, 0, R * 1.15, 'rgba(255,200,90,0.8)', 0.38 + 0.12 * Math.sin(t * 2 + ph));
  g.save();
  g.globalCompositeOperation = 'lighter';
  if (!hi) {
    g.translate(0, R * 1.08);
    g.scale(1, 0.3);
  }
  const rot = t * 0.22 + ph;
  const a = 0.45 + 0.12 * Math.sin(t * 1.7 + ph);
  g.globalAlpha *= a;
  g.strokeStyle = 'rgba(255,222,130,0.95)';
  g.lineWidth = R * (hi ? 0.012 : 0.025);
  g.beginPath();
  g.arc(0, 0, R * 0.98, 0, TAU);
  g.moveTo(R * 0.86, 0);
  g.arc(0, 0, R * 0.86, 0, TAU);
  // a square and a triangle turning against each other, a circle at their heart
  for (let i = 0; i < 4; i++) {
    const an = rot + (i / 4) * TAU;
    if (i === 0) g.moveTo(Math.cos(an) * R * 0.86, Math.sin(an) * R * 0.86);
    else g.lineTo(Math.cos(an) * R * 0.86, Math.sin(an) * R * 0.86);
  }
  g.closePath();
  for (let i = 0; i < 3; i++) {
    const an = -rot * 1.3 - Math.PI / 2 + (i / 3) * TAU;
    if (i === 0) g.moveTo(Math.cos(an) * R * 0.84, Math.sin(an) * R * 0.84);
    else g.lineTo(Math.cos(an) * R * 0.84, Math.sin(an) * R * 0.84);
  }
  g.closePath();
  g.moveTo(R * 0.42, 0);
  g.arc(0, 0, R * 0.42, 0, TAU);
  g.stroke();
  // rune ticks round the ring
  if (hi) {
    g.beginPath();
    for (let i = 0; i < 24; i++) {
      const an = -rot * 0.5 + (i / 24) * TAU;
      const l = i % 3 ? 0.05 : 0.1;
      g.moveTo(Math.cos(an) * R * 0.88, Math.sin(an) * R * 0.88);
      g.lineTo(Math.cos(an) * R * (0.88 + l), Math.sin(an) * R * (0.88 + l));
    }
    g.lineWidth = R * 0.008;
    g.stroke();
    // small circles on the triangle's points
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const an = -rot * 1.3 - Math.PI / 2 + (i / 3) * TAU;
      const cx = Math.cos(an) * R * 0.84;
      const cy = Math.sin(an) * R * 0.84;
      g.moveTo(cx + R * 0.07, cy);
      g.arc(cx, cy, R * 0.07, 0, TAU);
    }
    g.stroke();
  }
  g.restore();
}

/** Transmutation sparks popping and gold dust sifting down; a crimson spark now and then. */
function philoSparksFx(g: C, { t, R, hi, ph }: Fx): void {
  const n = hi ? 8 : 5;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = '#fff2b0';
  g.beginPath();
  const reds: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 1.3 + (k % 4) * 0.35, hash(k + 110));
    const cyc0 = Math.floor((t + ph) / (1.3 + (k % 4) * 0.35) + hash(k + 110));
    const x = (hash(k * 7 + cyc0 * 13) - 0.5) * R * 1.9;
    const y = (hash(k * 11 + cyc0 * 17) - 0.5) * R * 1.8;
    const s = R * (hi ? 0.05 : 0.07) * Math.sin(u * Math.PI);
    if (s <= 0.05) continue;
    if (k % 4 === 3) reds.push([x, y, s]);
    else star4Path(g, x, y, s);
  }
  g.fill();
  g.fillStyle = 'rgba(255,80,90,0.95)';
  g.beginPath();
  for (const [x, y, s] of reds) star4Path(g, x, y, s);
  g.fill();
  // gold dust
  g.fillStyle = 'rgba(255,214,120,0.9)';
  g.beginPath();
  const m = hi ? 10 : 6;
  for (let k = 0; k < m; k++) {
    const u = saw(t + ph, 3.2 + (k % 3) * 0.8, hash(k + 120));
    const x = (hash(k + 121) - 0.5) * R * 1.9 + Math.sin(t * 1.7 + k) * R * 0.04;
    const y = -R * 0.95 + u * R * 1.9;
    const r = R * (hi ? 0.008 : 0.014) * (1 + hash(k + 122));
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.globalAlpha *= 0.85;
  g.fill();
  g.restore();
}

/** The philosopher's stone: a crimson crystal floating at (x, y), gold rings orbiting it. */
function philosopherStone(g: G, x: number, y0: number, k: number): void {
  const T = bustTime();
  const y = y0 + (T ? 1.4 * wave(1.3) : 0);
  const spin = T * 0.9;
  glow(g, x, y, 30, 'rgba(255,70,80,0.9)', 0.55 + (T ? 0.15 * wave(2.4) : 0));
  // a crown of golden rays fanning from the stone, slowly turning
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  for (let i = 0; i < 14; i++) {
    const a = (i * TAU) / 14 + T * 0.15;
    const L = (i % 2 ? 17 : 26) * k;
    const w = i % 2 ? 0.07 : 0.1;
    g.moveTo(x + Math.cos(a - w) * 5, y + Math.sin(a - w) * 5);
    g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L);
    g.lineTo(x + Math.cos(a + w) * 5, y + Math.sin(a + w) * 5);
  }
  g.fillStyle = rad(g, x, y, 26 * k, [
    [0, 'rgba(255,236,160,0.8)'],
    [1, 'rgba(255,170,60,0)'],
  ]);
  g.globalAlpha = 0.6 + (T ? 0.2 * wave(1.7) : 0);
  g.fill();
  g.restore();
  glow(g, x, y, 14, 'rgba(255,220,140,0.9)', 0.45);
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.translate(-x, -y);
  // the rings: the far halves first
  const rings: [number, number, number][] = [
    [12.5, 3.8, -0.42],
    [10.5, 3.2, 0.6],
  ];
  const ring = (front: boolean): void => {
    for (const [rx, ry, rot] of rings) {
      g.beginPath();
      g.ellipse(x, y, rx, ry, rot, front ? 0 : Math.PI, front ? Math.PI : TAU);
      goldEdge(g, () => g.ellipse(x, y, rx, ry, rot, front ? 0 : Math.PI, front ? Math.PI : TAU), 0.7);
    }
    // the gold beads riding the rings
    g.beginPath();
    rings.forEach(([rx, ry, rot], i) => {
      for (let k = 0; k < 2; k++) {
        const a = spin * (i ? -1.2 : 1) + k * Math.PI + i;
        if (Math.sin(a) >= 0 !== front) continue;
        const ex = Math.cos(a) * rx;
        const ey = Math.sin(a) * ry;
        const px = x + ex * Math.cos(rot) - ey * Math.sin(rot);
        const py = y + ex * Math.sin(rot) + ey * Math.cos(rot);
        g.moveTo(px + 1.2, py);
        g.arc(px, py, 1.2, 0, TAU);
      }
    });
    g.fillStyle = GOLD.hi;
    g.fill();
    stroke(g, 0.4, GOLD.line);
  };
  ring(false);
  // the stone: an eight-faced crystal turning slowly
  const w = 4.6 * (0.75 + 0.25 * Math.abs(Math.cos(spin * 0.6)));
  const mid = Math.sin(spin * 0.6) * w * 0.35;
  g.beginPath();
  g.moveTo(x, y - 6.4);
  g.lineTo(x + w, y - 1.4);
  g.lineTo(x + w * 0.8, y + 2.2);
  g.lineTo(x, y + 6.6);
  g.lineTo(x - w * 0.8, y + 2.2);
  g.lineTo(x - w, y - 1.4);
  g.closePath();
  g.fillStyle = lin(g, x - w, y - 6, x + w, y + 6, [
    [0, '#ff9a9a'],
    [0.35, '#e8102e'],
    [0.75, '#8a0418'],
    [1, '#4a0010'],
  ]);
  g.fill();
  stroke(g, 0.8, '#2a0008');
  g.beginPath();
  g.moveTo(x + mid, y - 6.4);
  g.lineTo(x + mid, y + 6.6);
  g.moveTo(x - w, y - 1.4);
  g.lineTo(x + mid, y + 0.2);
  g.lineTo(x + w, y - 1.4);
  stroke(g, 0.45, 'rgba(255,180,180,0.7)');
  g.beginPath();
  g.moveTo(x - w * 0.55, y - 2);
  g.lineTo(x - 0.4, y - 5.2);
  g.lineTo(x - 0.6, y - 1.2);
  g.closePath();
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.fill();
  halo(g, x, y + 0.6, 3.4, 'rgba(255,120,120,0.95)', 0.7);
  ring(true);
  g.restore();
  if (T) sparkle(g, x + 1.4 * k, y - 5.4 * k, 3.6 * k * Math.max(0, wave(1.6, 0.5)), '#fff6e0', 0.9);
}

/** The crimson-gem circlet on her brow: a gold band, little gold wings and a ruby. */
function circlet(g: G): void {
  const { x, y, r } = ZARA;
  const band = (): void => {
    g.beginPath();
    g.moveTo(x - r * 0.98, y - r * 0.5);
    g.bezierCurveTo(x - r * 0.5, y - r * 1.0, x + r * 0.55, y - r * 1.0, x + r * 1.0, y - r * 0.48);
  };
  goldEdge(g, band, 1.6);
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(ZFX + sd * 2.6, y - r * 0.88);
    g.bezierCurveTo(ZFX + sd * 5, y - r * 1.06, ZFX + sd * 8, y - r * 1.12, ZFX + sd * 10.6, y - r * 1.2);
    g.bezierCurveTo(ZFX + sd * 9, y - r * 0.98, ZFX + sd * 6.6, y - r * 0.86, ZFX + sd * 3, y - r * 0.8);
    g.closePath();
    g.fillStyle = lin(g, 0, y - r * 1.2, 0, y - r * 0.8, [
      [0, GOLD.hi],
      [1, GOLD.mid],
    ]);
    g.fill();
    stroke(g, 0.5, GOLD.line);
  }
  gem(g, ZFX, y - r * 0.86, 2.5, '#ff1a3a', { ry: 3, glow: 0.8 });
  gem(g, x - r * 0.62, y - r * 0.72, 1, '#ff3a4a', { glow: 0 });
  gem(g, x + r * 0.66, y - r * 0.7, 1, '#ff3a4a', { glow: 0 });
}

const zaraPhilosopher: BustCostume = {
  recolor: hueRemap([
    // hair: crimson red
    { hue: [250, 300], to: 352, s: 1.15, l: 0.0 },
    // magic, brew, piping and eyes: gold
    { hue: [75, 180], sat: [0.5, 1], to: 44, s: 1, l: 0.04 },
    // the coat: deep crimson
    { hue: [75, 180], to: 348, s: 1.3, l: -0.04 },
  ]),
  back: ['#e8963a', '#1e0604', 'light', true],
  behind(g) {
    fxAt(g, philoAuraFx, 48, 50, 47);
  },
  dress(g) {
    // gold trim down the lapels and along the shoulders, a gold epaulette on each
    for (const sd of [-1, 1] as const) {
      goldEdge(
        g,
        () => {
          g.beginPath();
          g.moveTo(47 + sd * 7.5, 70.5);
          g.lineTo(47 + sd * 15, 74);
          g.lineTo(47 + sd * 9, 86);
          g.lineTo(47 + sd * 6, 104);
        },
        1.3,
      );
    }
    for (const [cx, cy, a] of [
      [22, 79.2, -0.42],
      [71.6, 77.2, 0.3],
    ] as const) {
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, 0, 7.4, 3.4, 0, 0, TAU);
      g.fillStyle = lin(g, 0, -3, 0, 3, [
        [0, '#a8142e'],
        [1, '#4a0612'],
      ]);
      g.fill();
      goldEdge(g, () => g.ellipse(0, 0, 7.4, 3.4, 0, 0, TAU), 1);
      g.beginPath();
      for (let k = -3; k <= 3; k++) {
        g.moveTo(k * 2, 3.2);
        g.lineTo(k * 2.2, 6.4);
      }
      stroke(g, 1, GOLD.mid);
      gem(g, 0, 0, 1.3, '#ff2a40', { glow: 0 });
      g.restore();
    }
  },
  front(g) {
    onHead(g, ZARA, () => circlet(g));
    philosopherStone(g, 76, 19, 1.4);
    fxAt(g, philoSparksFx, 50, 50, 48);
  },
};

const philoHat = (g: C, t: number): void => {
  const x = HX;
  const y = HY;
  const r = HRR;
  g.beginPath();
  g.arc(x, y - r * 0.12, r * 0.98, Math.PI * 1.13, Math.PI * 1.9);
  stroke(g, 3.2, INK);
  g.beginPath();
  g.arc(x, y - r * 0.12, r * 0.98, Math.PI * 1.13, Math.PI * 1.9);
  stroke(g, 1.8, GOLD.base);
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(x + r * 0.15 + sd * 1.4, y - r * 1.0);
    g.quadraticCurveTo(x + r * 0.15 + sd * 4, y - r * 1.25, x + r * 0.15 + sd * 5.6, y - r * 1.5);
    g.quadraticCurveTo(x + r * 0.15 + sd * 3.4, y - r * 1.2, x + r * 0.15 + sd * 1.2, y - r * 1.12);
    g.closePath();
    fillInk(g, GOLD.base, 0.7);
  }
  soft(g, x + r * 0.15, y - r * 1.08, 4.4, 'rgba(255,60,80,0.9)', 0.55 + 0.25 * Math.sin(t * 3));
  g.beginPath();
  g.ellipse(x + r * 0.15, y - r * 1.08, 1.5, 1.8, 0, 0, TAU);
  fillInk(g, '#ff1a3a', 0.6);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(x + r * 0.15 - 0.5, y - r * 1.08 - 0.6, 0.45, 0, TAU);
  g.fill();
};

// ================================================================== IVY

// ------------------------------------------------------------------ Autumn Ivy (rare)

const AUTUMN = ['#e8542a', '#ff9a2a', '#c8301e', '#ffc040'] as const;

/** Autumn leaves, maple and oval, tumbling down. */
function autumnLeavesFx(g: C, { t, R, hi, ph }: Fx): void {
  const n = hi ? 6 : 4;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 3.8 + (k % 3) * 0.9, hash(k + 130));
    const x = (hash(k + 131) - 0.5) * R * 1.9 + Math.sin(t * 1.2 + k) * R * 0.12;
    const y = -R * 1.05 + u * R * 2.1;
    const s = R * (hi ? 0.055 : 0.08) * (0.8 + 0.4 * hash(k + 132));
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 6);
    g.translate(x, y);
    g.rotate(t * (0.9 + (k % 3) * 0.4) + k);
    g.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(t * 1.9 + k)));
    g.beginPath();
    if (k % 2) maplePath(g, 0, 0, s * 1.2, 0);
    else leafPath(g, -s, 0, s * 2, s * 1.2, 0);
    g.fillStyle = AUTUMN[k % AUTUMN.length]!;
    g.fill();
    g.restore();
  }
}

function autumnAuraFx(g: C, { t, R, ph }: Fx): void {
  soft(g, 0, 0, R * 1.05, 'rgba(255,150,60,0.7)', 0.24 + 0.08 * Math.sin(t * 1.7 + ph));
}

/** A maple leaf with its veins, in `col`. */
function mapleLeaf(g: G, x: number, y: number, s: number, rot: number, col: string): void {
  g.beginPath();
  maplePath(g, x, y, s, rot);
  g.fillStyle = lin(g, x, y - s, x, y + s, [
    [0, col],
    [1, '#8a1e0e'],
  ]);
  g.fill();
  stroke(g, 0.55, '#3a0c04');
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const P = (px: number, py: number): [number, number] => [
    x + (c * px - n * py) * s,
    y + (n * px + c * py) * s,
  ];
  g.beginPath();
  for (const [px, py] of [
    [0, -0.82],
    [0.78, -0.36],
    [-0.78, -0.36],
    [0.44, 0.24],
    [-0.44, 0.24],
  ] as const) {
    g.moveTo(...P(0, 0.3));
    g.lineTo(...P(px, py));
  }
  g.moveTo(...P(0, 0.3));
  g.lineTo(...P(0, 0.6));
  stroke(g, 0.35, 'rgba(90,20,6,0.7)');
}

const ivyAutumn: BustCostume = {
  recolor: hueRemap([
    // auburn hair and brows: deep red
    { hue: [10, 34], sat: [0.6, 1], to: 6, s: 1, l: -0.02 },
    // bright leaves, glows and spores: amber gold
    { hue: [60, 100], sat: [0.25, 1], to: 28, s: 1.4, l: -0.1 },
    // the deeper leaves, robe, vines and eyes: russet
    { hue: [100, 180], sat: [0.25, 1], to: 16, s: 1.05 },
    { hue: [60, 180], to: 20, s: 1.2 },
  ]),
  back: ['#f08a3a', '#2a0c04', 'light', false],
  behind(g) {
    fxAt(g, autumnAuraFx, 52, 50, 46);
  },
  front(g) {
    const T = bustTime();
    const sw = T ? 0.08 * wave(1.8) : 0;
    onHead(g, IVY, () => {
      const [ax, ay] = ivyCrownAt(-0.66);
      const [bx, by] = ivyCrownAt(-0.95);
      const [cx, cy] = ivyCrownAt(0.96);
      mapleLeaf(g, bx - 1, by + 1, 4.6, -1.15 + sw, '#ff9a2a');
      mapleLeaf(g, ax, ay - 1.4, 6.4, -0.5 + sw, '#ff4a26');
      mapleLeaf(g, cx + 1, cy, 5, 0.95 - sw, '#ffb43a');
    });
    fxAt(g, autumnLeavesFx, 50, 50, 50);
  },
};

const autumnHat = (g: C): void => {
  const x = HX;
  const y = HY;
  const r = HRR;
  for (const odd of [0, 1]) {
    g.beginPath();
    for (let k = odd; k < 6; k += 2) {
      const a = Math.PI * (1.1 + k * 0.16);
      const rot = a + Math.PI / 2 + (odd ? 0.3 : -0.3);
      const cx = x + Math.cos(a) * r * 0.98 + Math.sin(rot) * 2;
      const cy = y - r * 0.12 + Math.sin(a) * r * 0.98 - Math.cos(rot) * 2;
      g.moveTo(cx + Math.cos(rot) * 1.5, cy + Math.sin(rot) * 1.5);
      g.ellipse(cx, cy, 1.5, 2.8, rot, 0, TAU);
    }
    fillInk(g, odd ? '#c8401e' : '#ff9a2a', 0.8);
  }
  g.beginPath();
  maplePath(g, x + r * 0.72, y - r * 0.98, 3.4, 0.5);
  fillInk(g, '#ff4a26', 0.7);
};

// ------------------------------------------------------------------ Frostbloom Ivy (epic)

/** Snowflake petals swirling round the figure: the far half behind, the near half in front. */
function frostPetals(g: C, { t, R, hi, ph }: Fx, front: boolean): void {
  const n = hi ? 7 : 5;
  g.save();
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const a = t * 0.8 + ph + (k * TAU) / n;
    if (Math.sin(a) >= 0 !== front) continue;
    const depth = 0.5 + 0.5 * Math.sin(a);
    const x = Math.cos(a) * R * 0.92;
    const y = Math.sin(a) * R * 0.3 - R * 0.05 + Math.sin(t * 1.4 + k) * R * 0.06;
    frostPetalPath(g, x, y, R * (hi ? 0.055 : 0.075) * (0.7 + 0.3 * depth), t * 0.9 + k);
  }
  g.fillStyle = 'rgba(230,248,255,0.95)';
  g.globalAlpha *= front ? 0.95 : 0.6;
  g.fill();
  g.strokeStyle = 'rgba(90,170,230,0.9)';
  g.lineWidth = Math.max(0.3, R * 0.006);
  g.stroke();
  g.restore();
}

function frostAuraFx(g: C, o: Fx): void {
  soft(g, 0, 0, o.R * 1.08, 'rgba(140,215,255,0.8)', 0.36 + 0.12 * Math.sin(o.t * 2 + o.ph));
  frostPetals(g, o, false);
}

function frostSparksFx(g: C, o: Fx): void {
  frostPetals(g, o, true);
  const { t, R, hi, ph } = o;
  const n = hi ? 5 : 3;
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 3.4 + (k % 3) * 0.8, hash(k + 140));
    const x = (hash(k + 141) - 0.5) * R * 1.9 + Math.sin(t * 1.1 + k) * R * 0.1;
    const y = -R * 1.0 + u * R * 2;
    const s = R * (hi ? 0.035 : 0.05) * Math.min(1, u * 5, (1 - u) * 4);
    if (s > 0.1) frostPetalPath(g, x, y, s, t + k);
  }
  g.fillStyle = 'rgba(240,252,255,0.95)';
  g.fill();
}

/** An ice shard rising from (x, y) along `ang`, `len` long and `w` wide (path only). */
function shardPath(g: C, x: number, y: number, len: number, w: number, ang: number): void {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const P = (u: number, v: number): [number, number] => [x + c * u - s * v, y + s * u + c * v];
  g.moveTo(...P(0, -w));
  g.lineTo(...P(len * 0.68, -w * 0.7));
  g.lineTo(...P(len, 0));
  g.lineTo(...P(len * 0.68, w * 0.7));
  g.lineTo(...P(0, w));
  g.closePath();
}

const ICE: [number, string][] = [
  [0, '#ffffff'],
  [0.5, '#a8e6ff'],
  [1, '#4a9ae0'],
];

/** The crown of crystal twigs: ice branching up off her circlet, with small ice blossoms. */
function crystalCrown(g: G): void {
  const T = bustTime();
  g.beginPath();
  const twigs: [number, number, number][] = [
    [-0.88, 7, -0.25],
    [-0.55, 10.5, -0.12],
    [-0.2, 12.5, -0.05],
    [0.16, 11.5, 0.05],
    [0.5, 9.5, 0.14],
    [0.86, 6.5, 0.25],
  ];
  for (const [u, len, lean] of twigs) {
    const [px, py] = ivyCrownAt(u);
    // outward from the circlet: the normal of the arc, leaning out
    const ang = -Math.PI / 2 + u * 1.15 + lean;
    shardPath(g, px, py, len, 1.5, ang);
    const mx = px + Math.cos(ang) * len * 0.45;
    const my = py + Math.sin(ang) * len * 0.45;
    const side = u < 0 ? -1 : 1;
    shardPath(g, mx, my, len * 0.45, 0.9, ang + side * 0.7);
  }
  g.fillStyle = lin(g, 0, 10, 0, 34, ICE);
  g.fill();
  stroke(g, 0.55, '#16406a');
  // ice blossoms on the circlet
  const bl: [number, number, number][] = [
    [-0.36, 3, 0.2],
    [0.3, 2.6, 0.9],
    [-0.98, 2.2, 0.5],
  ];
  g.beginPath();
  for (const [u, r, rot] of bl) {
    const [px, py] = ivyCrownAt(u);
    flowerPath(g, px, py - 0.6, r, rot + T * 0.1, 6, 0.55);
  }
  g.fillStyle = '#eaf8ff';
  g.fill();
  stroke(g, 0.4, '#3a7ab8');
  g.beginPath();
  for (const [u] of bl) {
    const [px, py] = ivyCrownAt(u);
    g.moveTo(px + 0.8, py - 0.6);
    g.arc(px, py - 0.6, 0.8, 0, TAU);
  }
  g.fillStyle = '#6ac8ff';
  g.fill();
  const tw = T ? Math.max(0, wave(1.5, 0.8)) : 0;
  if (tw > 0.5) sparkle(g, ...ivyCrownAt(-0.2), 3.4 * tw, '#ffffff', 0.9);
}

/** The ice blossom opening round the staff's seed of light: crystal petals and a snowflake. */
function iceBlossom(g: G, x: number, y: number): void {
  const T = bustTime();
  const rot = T * 0.25;
  glow(g, x, y, 18, 'rgba(160,225,255,0.9)', 0.5 + (T ? 0.12 * wave(2) : 0));
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = rot + (i / 6) * TAU;
    shardPath(g, x + Math.cos(a) * 5.4, y + Math.sin(a) * 5.4, 8, 2.4, a);
  }
  g.fillStyle = rad(g, x, y, 14, [
    [0.3, '#ffffff'],
    [0.6, '#bfeaff'],
    [1, '#5aaae8'],
  ]);
  g.fill();
  stroke(g, 0.6, '#1e4a7a');
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = rot + ((i + 0.5) / 6) * TAU;
    shardPath(g, x + Math.cos(a) * 5.2, y + Math.sin(a) * 5.2, 4.6, 1.3, a);
  }
  g.fillStyle = '#e8f8ff';
  g.fill();
  stroke(g, 0.45, '#2a5a8a');
}

const ivyFrostbloom: BustCostume = {
  recolor: hueRemap([
    // auburn hair and brows: frost silver
    { hue: [10, 34], sat: [0.6, 1], to: 208, s: 0.32, l: 0.27 },
    // leaves, robe, vines, glows and eyes: ice blue
    { hue: [60, 180], to: 198, s: 0.85, l: 0.07 },
    // the pink blossom and the butterfly: ice-blue flowers
    { hue: [315, 360], to: 202, s: 0.85, l: 0.04 },
    // the cream blouse: frost white
    { hue: [34, 60], sat: [0.5, 1], to: 205, s: 0.5 },
  ]),
  back: ['#8ad0ff', '#081a30', 'snow', false],
  behind(g) {
    fxAt(g, frostAuraFx, 52, 52, 46);
  },
  dress(g) {
    // rime on the leaf mantle: frost flecks and two small ice flowers on the shoulders
    g.beginPath();
    const fr = [
      [26, 78],
      [31, 75.4],
      [36, 73.4],
      [70, 74],
      [75, 76.4],
      [80, 79],
      [22, 84],
      [84, 85],
      [29, 82],
      [77, 82.4],
    ] as const;
    for (const [fx, fy] of fr) star4Path(g, fx, fy, 1.3);
    g.fillStyle = '#f4fcff';
    g.fill();
    g.beginPath();
    frostPetalPath(g, 30.5, 79, 3, 0.3);
    frostPetalPath(g, 74.5, 78.6, 2.6, 0.8);
    g.fillStyle = '#eaf8ff';
    g.fill();
    stroke(g, 0.45, '#3a7ab8');
    g.beginPath();
    g.arc(30.5, 79, 0.8, 0, TAU);
    g.moveTo(75.3, 78.6);
    g.arc(74.5, 78.6, 0.7, 0, TAU);
    g.fillStyle = '#5ab8ff';
    g.fill();
  },
  front(g) {
    onHead(g, IVY, () => crystalCrown(g));
    iceBlossom(g, 22.1, 15.6);
    fxAt(g, frostSparksFx, 52, 52, 48);
  },
};

const frostHat = (g: C, t: number): void => {
  const x = HX;
  const y = HY;
  const r = HRR;
  g.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (1.1 + k * 0.133);
    const len = [3, 4.4, 5.6, 6.6, 5.6, 4.4, 3][k]!;
    shardPath(g, x + Math.cos(a) * r * 0.92, y - r * 0.12 + Math.sin(a) * r * 0.92, len, 1.1, a);
  }
  fillInk(g, '#bfeeff', 0.75);
  g.beginPath();
  frostPetalPath(g, x + r * 0.72, y - r * 0.92, 2.2, t * 0.3);
  fillInk(g, '#eaf8ff', 0.6);
  const tw = Math.max(0, Math.sin(t * 2.4));
  if (tw > 0.4) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    star4Path(g, x - r * 0.05, y - r * 1.75, 1.6 * tw);
    g.fill();
  }
};

// ------------------------------------------------------------------ World Tree Ivy (legendary)

/** Golden-green light, and leaves circling slowly: the far half behind. */
function treeLeaves(g: C, { t, R, hi, ph }: Fx, front: boolean): void {
  const n = hi ? 8 : 6;
  g.save();
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const a = t * 0.6 + ph + (k * TAU) / n;
    if (Math.sin(a) >= 0 !== front) continue;
    const depth = 0.5 + 0.5 * Math.sin(a);
    const x = Math.cos(a) * R * 0.95;
    const y = Math.sin(a) * R * 0.32 + R * 0.05 - Math.sin(a * 2 + t) * R * 0.08;
    const s = R * (hi ? 0.07 : 0.1) * (0.7 + 0.3 * depth);
    leafPath(g, x - s * 0.5, y, s, s * 0.6, a + t * 1.3);
  }
  g.fillStyle = front ? '#b8f05a' : '#7ac83a';
  g.globalAlpha *= front ? 1 : 0.7;
  g.fill();
  g.strokeStyle = '#2a5a12';
  g.lineWidth = Math.max(0.3, R * 0.008);
  g.stroke();
  g.restore();
}

function treeAuraFx(g: C, o: Fx): void {
  soft(g, 0, -o.R * 0.1, o.R * 1.2, 'rgba(220,255,130,0.8)', 0.42 + 0.14 * Math.sin(o.t * 1.6 + o.ph));
  treeLeaves(g, o, false);
}

/** Fireflies wandering and blinking, leaves circling in front, spores rising. */
function treeSparksFx(g: C, o: Fx): void {
  treeLeaves(g, o, true);
  const { t, R, hi, ph } = o;
  const n = hi ? 9 : 5;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const pts: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const bx = (hash(k + 150) - 0.5) * R * 1.8;
    const by = (hash(k + 151) - 0.5) * R * 1.7;
    const x = bx + Math.sin(t * (0.7 + 0.2 * (k % 3)) + k * 2 + ph) * R * 0.12;
    const y = by + Math.cos(t * (0.6 + 0.25 * (k % 4)) + k + ph) * R * 0.1;
    const b = 0.35 + 0.65 * Math.max(0, Math.sin(t * (1.6 + (k % 3) * 0.5) + k * 1.9));
    pts.push([x, y, b]);
  }
  g.fillStyle = 'rgba(230,255,110,0.9)';
  g.beginPath();
  for (const [x, y, b] of pts) {
    const r = R * (hi ? 0.05 : 0.07) * b;
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.globalAlpha *= 0.3;
  g.fill();
  g.globalAlpha /= 0.3;
  g.fillStyle = '#fbffd8';
  g.beginPath();
  for (const [x, y, b] of pts) {
    const r = R * (hi ? 0.014 : 0.02) * (0.5 + b);
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fill();
  g.restore();
}

/**
 * The world tree behind her: a great dark tree against radiant light, its limbs spreading from
 * behind her head to the corners of the sky, golden light running in its veins, a canopy of leaves
 * hung with glowing fruit.
 */
function worldTree(g: G): void {
  const T = bustTime();
  const br = T ? 0.5 + 0.5 * wave(1.1) : 0.5;
  glow(g, 52, 30, 34, 'rgba(255,240,170,0.9)', 0.32 + 0.1 * br);
  // the canopy: an arch of leaf masses framing her, backlit along its inner edge
  const sw = T ? 0.6 * wave(0.9) : 0;
  const blobs: [number, number, number][] = [];
  for (let k = 0; k <= 12; k++) {
    const a = Math.PI * (1.08 + (0.84 * k) / 12);
    const r = 12 + 3 * hash(k + 70);
    blobs.push([50 + Math.cos(a) * 54 + sw, 58 + Math.sin(a) * 58, r]);
  }
  for (let k = 0; k < 6; k++) {
    const a = Math.PI * (1.12 + (0.76 * (k + 0.5)) / 6);
    blobs.push([50 + Math.cos(a) * 64 + sw, 58 + Math.sin(a) * 64, 13]);
  }
  g.beginPath();
  for (const [bx, by, r] of blobs) {
    g.moveTo(bx + r, by);
    g.arc(bx, by, r, 0, TAU);
  }
  g.fillStyle = rad(g, 50, 52, 66, [
    [0.55, '#2e5e1a'],
    [0.8, '#163212'],
    [1, '#081606'],
  ]);
  g.fill();
  // backlit rims on the inner side of each leaf mass, and leaf scallops
  g.beginPath();
  for (const [bx, by, r] of blobs.slice(0, 13)) {
    const a = Math.atan2(58 - by, 50 - bx);
    g.moveTo(bx + Math.cos(a - 0.9) * r, by + Math.sin(a - 0.9) * r);
    g.arc(bx, by, r, a - 0.9, a + 0.9);
  }
  glowStroke(g, 0.7, 'rgba(255,224,110,0.85)', 'rgba(255,248,200,1)', 0.8 + 0.2 * br);
  g.beginPath();
  for (const [bx, by, r] of blobs) {
    g.moveTo(bx - r * 0.5, by - r * 0.05);
    g.arc(bx, by - r * 0.05, r * 0.5, Math.PI, Math.PI * 1.8);
  }
  stroke(g, 0.8, 'rgba(150,210,80,0.5)');
  // the limbs: from the trunk behind her out to the corners of the sky
  const limbs: [number, number, number, number, number, number, number, number][] = [
    [50, 64, 40, 48, 22, 38, 1, 36],
    [50, 64, 44, 38, 30, 20, 12, 8],
    [50, 64, 48, 42, 45, 22, 38, 4],
    [50, 64, 52, 42, 56, 22, 64, 4],
    [50, 64, 56, 38, 70, 20, 88, 8],
    [50, 64, 60, 48, 78, 38, 99, 36],
    [22, 38, 17, 33, 11, 30, 3, 26],
    [29, 20, 26, 14, 24, 10, 23, 2],
    [71, 20, 74, 14, 76, 10, 77, 2],
    [78, 38, 83, 33, 89, 30, 97, 26],
  ];
  const limbPath = (from: number, to: number): void => {
    g.beginPath();
    for (const [x0, y0, a, b, c, d, x1, y1] of limbs.slice(from, to)) {
      g.moveTo(x0, y0);
      g.bezierCurveTo(a, b, c, d, x1, y1);
    }
  };
  g.save();
  g.lineCap = 'round';
  for (const [from, to, w] of [
    [0, 6, 5.6],
    [6, 10, 2.6],
  ] as const) {
    limbPath(from, to);
    g.strokeStyle = '#1a240a';
    g.lineWidth = w;
    g.stroke();
    g.strokeStyle = '#4a5a22';
    g.lineWidth = w * 0.38;
    g.stroke();
  }
  g.restore();
  // golden light running in the veins of the limbs, pulsing
  limbPath(0, 10);
  glowStroke(g, 0.55, 'rgba(255,230,120,0.9)', 'rgba(255,250,210,0.9)', 0.55 + 0.45 * br);
  // golden fruit of light hung in the canopy
  const fruit: [number, number][] = [
    [8, 22],
    [20, 12],
    [34, 6],
    [66, 6],
    [80, 12],
    [92, 22],
    [14, 32],
    [86, 32],
    [50, 4],
    [27, 2],
    [73, 2],
  ];
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(255,224,110,0.9)';
  g.beginPath();
  fruit.forEach(([fx, fy], i) => {
    const r = 4.2 * (0.75 + 0.25 * (T ? Math.sin(T * 2 + i * 1.7) : 0.5));
    g.moveTo(fx + sw + r, fy);
    g.arc(fx + sw, fy, r, 0, TAU);
  });
  g.globalAlpha = 0.55;
  g.fill();
  g.restore();
  g.fillStyle = '#fff6c8';
  g.beginPath();
  for (const [fx, fy] of fruit) {
    g.moveTo(fx + sw + 1.1, fy);
    g.arc(fx + sw, fy, 1.1, 0, TAU);
  }
  g.fill();
}

/** The antler crown: two branching antlers of pale gold wood, vines and glowing golden blossoms on them. */
function antlerCrown(g: G): void {
  const T = bustTime();
  // each antler: beam and tines as [points…, width]
  const antler = (sd: -1 | 1): [number, number][][] => {
    const X = (dx: number): number => 52 + sd * dx;
    return [
      [
        [X(7.2), 29.4],
        [X(12), 22],
        [X(17.6), 15],
        [X(22.4), 6.4],
      ],
      [
        [X(11.4), 23],
        [X(10.8), 15.4],
        [X(8.6), 8.4],
      ],
      [
        [X(16.4), 16.6],
        [X(22.6), 15.4],
        [X(29.4), 11.4],
      ],
      [
        [X(20.4), 10.4],
        [X(25.6), 6],
        [X(27.6), 1.4],
      ],
    ];
  };
  const both = [...antler(-1), ...antler(1)];
  const widths = [2.6, 1.6, 1.6, 1.3, 2.6, 1.6, 1.6, 1.3];
  const path = (pts: [number, number][]): void => {
    g.moveTo(pts[0]![0], pts[0]![1]);
    if (pts.length === 4)
      g.bezierCurveTo(pts[1]![0], pts[1]![1], pts[2]![0], pts[2]![1], pts[3]![0], pts[3]![1]);
    else g.quadraticCurveTo(pts[1]![0], pts[1]![1], pts[2]![0], pts[2]![1]);
  };
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [k, col] of [
    [1.6, '#2a1c06'],
    [1, '#e8c070'],
    [0.35, '#fff4c8'],
  ] as const) {
    both.forEach((pts, i) => {
      g.beginPath();
      path(pts);
      g.strokeStyle = col;
      g.lineWidth = k === 1.6 ? widths[i]! + 1.2 : widths[i]! * k;
      g.stroke();
    });
  }
  g.restore();
  // vines winding up the beams, with small leaves
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      const bx = cb(52 + sd * 7.2, 52 + sd * 12, 52 + sd * 17.6, 52 + sd * 22.4, u * 0.85);
      const by = cb(29.4, 22, 15, 6.4, u * 0.85);
      const off = Math.sin(u * 14) * 1.3;
      if (i === 0) g.moveTo(bx + off, by);
      else g.lineTo(bx + off, by);
    }
  }
  stroke(g, 0.55, '#3a8a22');
  g.beginPath();
  for (const [lx, ly, a] of [
    [42, 25.2, -2.4],
    [37.8, 18.6, -2.9],
    [62, 25.2, -0.7],
    [66.2, 18.6, -0.2],
  ] as const)
    leafPath(g, lx, ly, 3.4, 2, a);
  g.fillStyle = '#9ae04a';
  g.fill();
  stroke(g, 0.35, '#1e4a10');
  // the golden blossoms, glowing
  const bl: [number, number, number][] = [
    [52 - 22.4, 6.4, 2.6],
    [52 + 22.4, 6.4, 2.6],
    [52 - 8.6, 8.4, 2.2],
    [52 + 8.6, 8.4, 2.2],
    [52 - 29.4, 11.4, 2.3],
    [52 + 29.4, 11.4, 2.3],
    [52 - 27.6, 1.8, 1.9],
    [52 + 27.6, 1.8, 1.9],
    [52 - 14.6, 18.6, 1.8],
    [52 + 14.6, 18.6, 1.8],
    [52 - 19.6, 12.4, 1.6],
    [52 + 19.6, 12.4, 1.6],
  ];
  const pulse = (i: number): number => 0.75 + 0.25 * (T ? Math.sin(T * 2.2 + i * 1.3) : 0.6);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(255,220,90,0.9)';
  g.beginPath();
  bl.forEach(([x, y, r], i) => {
    const rr = r * 2.6 * pulse(i);
    g.moveTo(x + rr, y);
    g.arc(x, y, rr, 0, TAU);
  });
  g.globalAlpha = 0.28;
  g.fill();
  g.restore();
  g.beginPath();
  bl.forEach(([x, y, r], i) => flowerPath(g, x, y, r, i * 0.7 + T * 0.2, 5, 0.7));
  g.fillStyle = '#fff4b8';
  g.fill();
  stroke(g, 0.4, '#a86a0a');
  g.beginPath();
  for (const [x, y, r] of bl) {
    g.moveTo(x + r * 0.32, y);
    g.arc(x, y, r * 0.32, 0, TAU);
  }
  g.fillStyle = '#ff9a1a';
  g.fill();
  const tw = T ? Math.max(0, wave(1.4, 0.3)) : 0;
  if (tw > 0.4) sparkle(g, 52 + 22.4, 6.4, 4 * tw, '#ffffff', 0.9);
}

const ivyWorldtree: BustCostume = {
  recolor: hueRemap([
    // auburn hair: golden blonde
    { hue: [10, 34], sat: [0.6, 1], to: 44, s: 1, l: 0.14 },
    // her pale green glows: a deeper gold, so the tree behind is not washed out
    { hue: [88, 101], sat: [0.97, 1], to: 50, s: 1, l: -0.24 },
    // glows and bright leaves: luminous gold-green
    { hue: [60, 180], sat: [0.5, 1], to: 86, s: 1, l: 0.06 },
    // the robe and deeper leaves: olive gold
    { hue: [60, 180], to: 82, s: 1.2 },
    // the pink blossom and the butterfly: gold
    { hue: [315, 360], to: 42, s: 1, l: 0.06 },
  ]),
  back: ['#f0d470', '#140f02', 'light', true],
  behind(g) {
    worldTree(g);
    // the circling leaves of the aura, without its glow (the tree has its own light)
    fxAt(g, (c, o) => treeLeaves(c, o, false), 52, 54, 46);
  },
  dress(g) {
    // a garland of golden flowers on vines along the neckline
    g.beginPath();
    for (const sd of [-1, 1] as const) {
      g.moveTo(51.5 + sd * 9.6, 69.4);
      g.quadraticCurveTo(51.5 + sd * 5.6, 80, 51.5 + sd * 1.6, 88.4);
    }
    stroke(g, 1, '#2e6a1a');
    const at: [number, number][] = [];
    for (const sd of [-1, 1] as const)
      for (const u of [0.08, 0.38, 0.68])
        at.push([qd(51.5 + sd * 9.6, 51.5 + sd * 5.6, 51.5 + sd * 1.6, u), qd(69.4, 80, 88.4, u)]);
    g.beginPath();
    at.forEach(([x, y], i) => leafPath(g, x, y, 3.2, 1.8, i < 3 ? 2.6 : 0.5));
    g.fillStyle = '#a8e04a';
    g.fill();
    stroke(g, 0.35, '#1e4a10');
    g.beginPath();
    at.forEach(([x, y], i) => flowerPath(g, x, y, 2.2, i, 5, 0.7));
    g.fillStyle = '#fff2b0';
    g.fill();
    stroke(g, 0.35, '#a86a0a');
    g.beginPath();
    for (const [x, y] of at) {
      g.moveTo(x + 0.7, y);
      g.arc(x, y, 0.7, 0, TAU);
    }
    g.fillStyle = '#ff9a1a';
    g.fill();
  },
  front(g) {
    onHead(g, IVY, () => antlerCrown(g));
    fxAt(g, treeSparksFx, 50, 50, 50);
  },
};

const treeHat = (g: C, t: number): void => {
  const x = HX;
  const y = HY;
  const r = HRR;
  for (const sd of [-1, 1] as const) {
    const bx = x + r * 0.05 + sd * r * 0.42;
    const by = y - r * 0.98;
    const tip: [number, number] = [bx + sd * 5, by - 8];
    g.beginPath();
    g.moveTo(bx, by);
    g.quadraticCurveTo(bx + sd * 1.6, by - 4.4, tip[0], tip[1]);
    g.moveTo(bx + sd * 1.2, by - 3.6);
    g.lineTo(bx - sd * 0.6, by - 7);
    g.moveTo(bx + sd * 3, by - 5.6);
    g.lineTo(bx + sd * 7, by - 5.8);
    stroke(g, 2.4, INK);
    stroke(g, 1.2, '#e8d49a');
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  const pts: [number, number][] = [];
  for (const sd of [-1, 1] as const) {
    const bx = x + r * 0.05 + sd * r * 0.42;
    const by = y - r * 0.98;
    pts.push([bx + sd * 5, by - 8], [bx - sd * 0.6, by - 7], [bx + sd * 7, by - 5.8]);
  }
  const b = 0.6 + 0.4 * Math.sin(t * 2.4);
  g.fillStyle = 'rgba(255,220,90,0.9)';
  g.globalAlpha *= 0.4 * b;
  g.beginPath();
  for (const [px, py] of pts) {
    g.moveTo(px + 2.4, py);
    g.arc(px, py, 2.4, 0, TAU);
  }
  g.fill();
  g.restore();
  g.fillStyle = '#fff2a0';
  g.beginPath();
  for (const [px, py] of pts) {
    g.moveTo(px + 1, py);
    g.arc(px, py, 1, 0, TAU);
  }
  g.fill();
  // a leafy circlet under the antlers
  g.beginPath();
  for (let k = 0; k < 5; k++) {
    const a = Math.PI * (1.15 + k * 0.17);
    g.moveTo(x + Math.cos(a) * r * 0.98 + 1.3, y - r * 0.12 + Math.sin(a) * r * 0.98);
    g.ellipse(
      x + Math.cos(a) * r * 0.98,
      y - r * 0.12 + Math.sin(a) * r * 0.98,
      1.3,
      2.3,
      a + Math.PI / 2,
      0,
      TAU,
    );
  }
  fillInk(g, '#9ae04a', 0.7);
};

// ================================================================== the pack

export const O4 = {
  torvin_ash: { bust: torvinAsh, aura: ashAuraFx, sparks: ashSparksFx, hat: ashHat, bare: true },
  torvin_bear: { bust: torvinBear, aura: bearAuraFx, sparks: bearLeavesFx, hat: bearHat, bare: true },
  torvin_spirit: {
    bust: torvinSpirit,
    aura: spiritAuraFx,
    sparks: spiritSparksFx,
    hat: spiritHat,
    bare: true,
  },
  zara_berry: { bust: zaraBerry, sparks: berryBubblesFx, hat: berryHat },
  zara_witch: { bust: zaraWitch, aura: witchAuraFx, sparks: witchSparksFx, hat: witchHatBattle },
  zara_philosopher: { bust: zaraPhilosopher, aura: philoAuraFx, sparks: philoSparksFx, hat: philoHat },
  ivy_autumn: { bust: ivyAutumn, aura: autumnAuraFx, sparks: autumnLeavesFx, hat: autumnHat, bare: true },
  ivy_frostbloom: {
    bust: ivyFrostbloom,
    aura: frostAuraFx,
    sparks: frostSparksFx,
    hat: frostHat,
    bare: true,
  },
  ivy_worldtree: { bust: ivyWorldtree, aura: treeAuraFx, sparks: treeSparksFx, hat: treeHat, bare: true },
} satisfies OutfitPack;
