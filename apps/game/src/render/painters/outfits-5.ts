/**
 * Outfits of Pip, Hal and Finn (see `outfit-art.ts`), three each: a Rare colourway with an
 * accessory or two, an Epic costume and a Legendary transformation. The portraits paint over the
 * anime busts of `hero-anime-5.ts` (their rigs are copied here), the battle pieces over the field
 * figures of `fighters.ts`. Module-cycle rule: the top level only declares functions, types and
 * plain constants (and `hueRemap`, which imports nothing).
 */
import { TAU, rr, type Ctx2D, type GradientLike } from '../ctx';
import {
  GOLD,
  LW,
  SKINS,
  bodyPath,
  faceMarks,
  folds,
  gem,
  glint,
  glow,
  goldEdge,
  rimEdge,
  sparkle,
  type BodyRig,
  type FaceMarks,
  type Metal,
} from './anime-kit';
import { bustTime, cyc, ellipse, lin, rad, rimLight, wave, type G } from './hero-art';
import type { OutfitArt, OutfitFx, OutfitPack } from './outfit-art';
import { hueRemap } from './recolor';

// ------------------------------------------------------------------ rigs (copied from hero-anime-5)

type Shape = 'old' | 'square' | 'soft';
interface Rig {
  x: number;
  y: number;
  r: number;
  tilt: number;
  turn: number;
  shape: Shape;
}

const PIP: Rig = { x: 45, y: 53, r: 16.5, tilt: -0.06, turn: 0.1, shape: 'old' };
const PIP_BODY: BodyRig = { x: 47, neckY: 75, shoulderY: 81, w: 35, turn: 0.1, neck: 8.5 };
/** Pip's round face: his head is widened this much. */
const PIP_WIDE = 1.1;
const HAL: Rig = { x: 54, y: 44, r: 17.5, tilt: -0.05, turn: -0.12, shape: 'square' };
const HAL_BODY: BodyRig = { x: 53, neckY: 73, shoulderY: 77, w: 40, turn: -0.15, neck: 9.5 };
/** Hal's axe: the haft from below the bottom edge up to the head. */
const AXE = { x0: 39, y0: 106, x1: 23, y1: 25 } as const;
const FINN: Rig = { x: 45, y: 43.5, r: 15.5, tilt: 0.06, turn: 0.18, shape: 'soft' };
const FINN_BODY: BodyRig = { x: 45, neckY: 69, shoulderY: 75, w: 29, turn: 0.25, neck: 6.5 };
/** Finn's slingshot: the hand holding it out and the hand drawing the pouch back. */
const SLING = { fx: 85, fy: 60, px: 66, py: 61 } as const;

/** The face landmarks of `h` (eyes, nose, mouth, chin) in its head space. */
const marks = (h: Rig): FaceMarks => faceMarks({ ...h, skin: SKINS.warm });

/** Paint `paint` in the head space of `h`: tilted about the neck as `withHead` does, widened `wide`. */
function onHead(g: G, h: Rig, wide: number, paint: () => void): void {
  const px = h.x;
  const py = h.y + h.r * 1.5;
  g.save();
  g.translate(px, py);
  g.rotate(h.tilt);
  g.translate(-px, -py);
  if (wide !== 1) {
    g.translate(h.x, h.y);
    g.scale(wide, 1);
    g.translate(-h.x, -h.y);
  }
  paint();
  g.restore();
}

// ------------------------------------------------------------------ shared pieces (portraits)

/** An outfit effect drawn big round (x, y) on a portrait. */
function fxAt(g: G, f: OutfitFx, x: number, y: number, R: number): void {
  g.save();
  g.translate(x, y);
  f(g, { t: bustTime(), R, hi: true, ph: 0 });
  g.restore();
}

/** Fill the shape `path` builds with gingham: `base`, and bands of `band` both ways every `step`. */
function gingham(
  g: G,
  path: () => void,
  box: readonly [number, number, number, number],
  step: number,
  base: string,
  band: string,
  rule: CanvasFillRule = 'nonzero',
): void {
  const [x0, y0, x1, y1] = box;
  g.save();
  path();
  g.clip(rule);
  g.fillStyle = base;
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = band;
  g.globalAlpha = 0.5;
  g.beginPath();
  for (let x = x0; x < x1; x += step) g.rect(x, y0, step / 2, y1 - y0);
  g.fill();
  g.beginPath();
  for (let y = y0; y < y1; y += step) g.rect(x0, y, x1 - x0, step / 2);
  g.fill();
  g.restore();
}

/** Shade the shape `path` builds: light top-left, `dark` bottom-right, then ink it in `line`. */
function shadeInk(
  g: G,
  path: () => void,
  box: readonly [number, number, number, number],
  dark: string,
  line: string,
  w: number = LW.sil,
  rule: CanvasFillRule = 'nonzero',
): void {
  path();
  g.fillStyle = lin(g, box[0], box[1], box[2], box[3], [
    [0, 'rgba(255,250,240,0.28)'],
    [0.45, 'rgba(255,255,255,0)'],
    [1, dark],
  ]);
  g.fill(rule);
  g.strokeStyle = line;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.stroke();
}

/** A rounded rod along `path`: inked, filled with `col`, a highlight down it. */
function rodPath(
  g: G,
  path: () => void,
  w: number,
  col: string | CanvasGradient,
  line: string,
  hi?: string,
): void {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  path();
  g.strokeStyle = line;
  g.lineWidth = w + LW.sil * 2;
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
  if (hi) {
    g.save();
    g.translate(-w * 0.2, -w * 0.12);
    path();
    g.strokeStyle = hi;
    g.lineWidth = w * 0.28;
    g.stroke();
    g.restore();
  }
}

/** A star of `n` points of radius `r` (inner `ri`) at (x, y), added to the current path. */
function starPath(g: Ctx2D, x: number, y: number, r: number, ri: number, n = 5, rot = -Math.PI / 2): void {
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n;
    const rr = i % 2 ? ri : r;
    if (i === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

/** A metal gradient across a box. */
const metalFill = (g: G, x0: number, y0: number, x1: number, y1: number, m: Metal = GOLD): CanvasGradient =>
  lin(g, x0, y0, x1, y1, [
    [0, m.hi],
    [0.35, m.base],
    [0.75, m.mid],
    [1, m.low],
  ]);

/** A daisy of radius `s` at (x, y): white petals round a golden heart. */
function daisy(g: G, x: number, y: number, s: number, rot = 0): void {
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = rot + (i / 9) * TAU;
    const cx = x + Math.cos(a) * s * 0.55;
    const cy = y + Math.sin(a) * s * 0.55;
    g.moveTo(cx + Math.cos(a) * s * 0.5, cy + Math.sin(a) * s * 0.5);
    g.ellipse(cx, cy, s * 0.5, s * 0.2, a, 0, TAU);
  }
  g.fillStyle = '#fffdf6';
  g.fill();
  g.strokeStyle = '#8a7a6a';
  g.lineWidth = 0.35;
  g.stroke();
  ellipse(g, x, y, s * 0.3, s * 0.3);
  g.fillStyle = rad(g, x, y, s * 0.32, [
    [0, '#ffe680'],
    [1, '#e09a1a'],
  ]);
  g.fill();
  g.strokeStyle = '#8a5a10';
  g.stroke();
}

// ------------------------------------------------------------------ shared pieces (effects and battle)

type FxO = Parameters<OutfitFx>[1];

/** A repeatable pseudo-random 0 … 1 from an integer. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** 0 … 1 sawtooth with period `p` seconds, offset `off` (of a period). */
const loop = (t: number, p: number, off = 0): number => (((t / p + off) % 1) + 1) % 1;
/** Is a point at angle `a` on an orbit on the near side (`front`) or the far side? */
const near = (a: number, front: boolean): boolean => Math.sin(a) >= 0 === front;

/** A linear gradient on any context. */
function grad(
  g: Ctx2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: [number, string][],
): GradientLike {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

/** A soft added glow on any context. */
function fxGlow(g: Ctx2D, x: number, y: number, r: number, col: string, a: number): void {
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

/** A four-pointed twinkle on any context. */
function star4(g: Ctx2D, x: number, y: number, r: number, col: string): void {
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r * 0.75, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r * 0.75, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fillStyle = col;
  g.fill();
}

/** The ink round battle shapes (as fighters.ts draws it). */
const BINK = 'rgba(12,18,30,0.9)';

/** Fill the current path with `col` and ink it, battle style. */
function fo(g: Ctx2D, col: string | GradientLike, w = 1.1): void {
  g.fillStyle = col;
  g.fill();
  g.strokeStyle = BINK;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.stroke();
}

function dot(g: Ctx2D, x: number, y: number, r: number, col: string): void {
  g.fillStyle = col;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

// ================================================================== Pip

/** Pip's apron (as pipBody paints it), added to the current path when `begin` is false. */
function pipApron(g: G, begin = true): void {
  if (begin) g.beginPath();
  g.moveTo(35.5, 85);
  g.quadraticCurveTo(47.5, 87, 59.5, 85);
  g.bezierCurveTo(62, 92, 65, 97, 67.5, 104);
  g.lineTo(27.5, 104);
  g.bezierCurveTo(30, 97, 33, 92, 35.5, 85);
  g.closePath();
}

/** Pip's kerchief band and its two tails (as pipKerchief paints it). */
function pipKerchiefPath(g: G): void {
  g.beginPath();
  g.moveTo(38.4, 74.4);
  g.quadraticCurveTo(47.5, 79.2, 56.6, 74.4);
  g.lineTo(57.4, 77.6);
  g.quadraticCurveTo(47.5, 83.2, 37.6, 77.6);
  g.closePath();
  g.moveTo(46.4, 79.4);
  g.lineTo(43.2, 87.6);
  g.lineTo(46.7, 86.6);
  g.lineTo(47.6, 81);
  g.lineTo(49.4, 86.8);
  g.lineTo(52.4, 86.4);
  g.lineTo(48.8, 79.4);
  g.closePath();
}

/** The rolled sleeve of the ladle arm and its cuff roll (as pipLadle paints them). */
function pipSleeve(g: G): void {
  g.beginPath();
  g.moveTo(75.8, 104.5);
  g.lineTo(78.4, 94.8);
  g.lineTo(94.2, 92.1);
  g.lineTo(98.4, 104.5);
  g.closePath();
}
function pipRoll(g: G): void {
  g.beginPath();
  g.moveTo(78, 91.4);
  g.quadraticCurveTo(86, 88.3, 93.6, 89.1);
  g.lineTo(94.9, 94.9);
  g.quadraticCurveTo(86.4, 94.7, 78.5, 97.3);
  g.closePath();
}

/** The ladle's frame (pipLadle): its grip, rocking a little. Paint in it with `inLadle`. */
function inLadle(g: G, paint: () => void): void {
  const T = bustTime();
  g.save();
  g.translate(81.6, 66);
  g.rotate(T ? 0.05 * wave(2.2) : 0);
  paint();
  g.restore();
}

// ------------------------------------------------------------------ Picnic Pip (rare)

const PICNIC_RED = '#d8303a';

const pipPicnic: OutfitArt = {
  bust: {
    // the toque warms to linen, the kerchief and fire stay, the ladle gleams a touch warmer
    recolor: hueRemap([
      { hue: [245, 275], sat: [0.08, 0.4], to: 34, s: 1.2, l: 0.01 },
      { hue: [210, 240], sat: [0.08, 0.5], to: 205, s: 1.3 },
    ]),
    back: ['#ff9c8a', '#3e0a14', 'light', false],
    dress(g) {
      // a red-and-white gingham shirt round the apron (left white), its straps redone in cream
      const body = (): void => {
        bodyPath(g, PIP_BODY);
        pipApron(g, false);
      };
      gingham(g, body, [6, 70, 92, 105], 4.6, '#fff8f2', PICNIC_RED, 'evenodd');
      shadeInk(g, body, [14, 76, 86, 104], 'rgba(96,10,26,0.5)', '#4a0c14', LW.sil, 'evenodd');
      rimLight(g, () => bodyPath(g, PIP_BODY), 0.55);
      folds(
        g,
        [
          { x0: 20, y0: 88, x1: 17, y1: 102, bend: -0.8, w: 1.4 },
          { x0: 69, y0: 85, x1: 72, y1: 101, bend: 0.8, w: 1.3 },
        ],
        'rgba(110,16,30,0.45)',
      );
      rodPath(
        g,
        () => {
          g.beginPath();
          g.moveTo(36.4, 86);
          g.lineTo(40.6, 75.6);
          g.moveTo(58.6, 86);
          g.lineTo(54.4, 75.6);
        },
        2,
        '#fffaf0',
        '#6a3a34',
      );
      // a gingham patch pocket, a red heart stitched on the bib
      const pocket = (): void => {
        g.beginPath();
        g.moveTo(32.5, 95.5);
        g.lineTo(43.5, 95.5);
        g.lineTo(43.2, 104);
        g.lineTo(31.6, 104);
        g.closePath();
      };
      gingham(g, pocket, [31, 95, 44, 104], 2.4, '#fff8f2', PICNIC_RED);
      pocket();
      g.strokeStyle = '#6a1a1e';
      g.lineWidth = LW.inner;
      g.stroke();
      g.beginPath();
      g.moveTo(47.5, 93.6);
      g.bezierCurveTo(45.6, 91.2, 43.8, 93.4, 47.5, 96.2);
      g.bezierCurveTo(51.2, 93.4, 49.4, 91.2, 47.5, 93.6);
      g.fillStyle = PICNIC_RED;
      g.fill();
    },
    front(g) {
      // the kerchief retied in gingham, its knot plain red
      gingham(g, () => pipKerchiefPath(g), [36, 73, 59, 89], 2.6, '#fffaf4', PICNIC_RED);
      shadeInk(g, () => pipKerchiefPath(g), [38, 74, 56, 88], 'rgba(90,8,20,0.5)', '#4a0a12', LW.inner);
      ellipse(g, 47.6, 80, 2.3, 2);
      g.fillStyle = lin(g, 46, 78, 49, 82, [
        [0, '#ff6a6a'],
        [1, '#9a1420'],
      ]);
      g.fill();
      g.strokeStyle = '#4a0a12';
      g.lineWidth = LW.inner;
      g.stroke();
      // the rolled sleeve in gingham too
      gingham(g, () => pipSleeve(g), [75, 91, 99, 105], 4, '#fff8f2', PICNIC_RED);
      shadeInk(g, () => pipSleeve(g), [76, 92, 98, 104], 'rgba(96,10,26,0.5)', '#4a0c14');
      gingham(g, () => pipRoll(g), [77, 88, 96, 98], 2.6, '#fff8f2', PICNIC_RED);
      shadeInk(g, () => pipRoll(g), [78, 88, 95, 97], 'rgba(96,10,26,0.4)', '#4a0c14', LW.inner);
      // a gingham ribbon round the toque, a baguette tucked in it and a daisy
      onHead(g, PIP, PIP_WIDE, () => {
        const { x, y, r } = PIP;
        const ribbon = (): void => {
          g.beginPath();
          g.moveTo(x - 1.1 * r, y - 0.68 * r);
          g.quadraticCurveTo(x, y - 1.0 * r, x + 1.1 * r, y - 0.68 * r);
          g.lineTo(x + 1.08 * r, y - 0.42 * r);
          g.quadraticCurveTo(x, y - 0.74 * r, x - 1.08 * r, y - 0.42 * r);
          g.closePath();
        };
        gingham(g, ribbon, [x - 1.2 * r, y - 1.1 * r, x + 1.2 * r, y - 0.3 * r], 2.4, '#fffaf4', PICNIC_RED);
        shadeInk(g, ribbon, [x - r, y - r, x + r, y - 0.4 * r], 'rgba(90,8,20,0.45)', '#4a0a12', LW.inner);
        // the baguette, leaning back over the band
        g.save();
        g.translate(x + 0.72 * r, y - 0.92 * r);
        g.rotate(-1.05);
        ellipse(g, 0, 0, 8.4, 2.4);
        g.fillStyle = lin(g, 0, -2.4, 0, 2.4, [
          [0, '#ffd58a'],
          [0.5, '#d88a34'],
          [1, '#8a4a14'],
        ]);
        g.fill();
        g.strokeStyle = '#4a2208';
        g.lineWidth = LW.inner;
        g.stroke();
        g.beginPath();
        for (const sx of [-4.6, -1.2, 2.2, 5.4]) {
          g.moveTo(sx - 1.2, 0.9);
          g.quadraticCurveTo(sx, -0.6, sx + 1.4, -1.2);
        }
        g.strokeStyle = '#fff0c0';
        g.lineWidth = 0.6;
        g.lineCap = 'round';
        g.stroke();
        g.restore();
        // the daisy and two leaves
        const fx = x + 0.4 * r;
        const fy = y - 0.6 * r;
        g.beginPath();
        g.ellipse(fx - 3.4, fy + 0.8, 2.6, 1, 0.5, 0, TAU);
        g.moveTo(fx + 3.6 + 2.4, fy + 1.6);
        g.ellipse(fx + 3.6, fy + 1.6, 2.4, 0.95, -0.6, 0, TAU);
        g.fillStyle = '#5ab84a';
        g.fill();
        g.strokeStyle = '#1e5a1a';
        g.lineWidth = 0.4;
        g.stroke();
        daisy(g, fx, fy, 3.6, 0.2);
      });
      fxAt(g, picnicPetals, 50, 52, 48);
    },
  },
  sparks: picnicPetals,
  hat(g, t) {
    // a gingham band round the toque and a daisy on it
    g.beginPath();
    g.rect(-8.6, -62.8, 20.6, 3.9);
    fo(g, '#f4f0ea', 0.9);
    g.fillStyle = 'rgba(216,48,58,0.75)';
    g.beginPath();
    for (let x = -8; x < 12; x += 2.6) g.rect(x, -62.8, 1.3, 3.9);
    g.fill();
    g.fillStyle = 'rgba(216,48,58,0.55)';
    g.fillRect(-8.6, -61.5, 20.6, 1.3);
    const sw = Math.sin(t * 2.4) * 0.15;
    g.save();
    g.translate(9.4, -61);
    g.rotate(sw);
    g.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      g.moveTo(Math.cos(a) * 3.1, Math.sin(a) * 3.1);
      g.arc(Math.cos(a) * 1.9, Math.sin(a) * 1.9, 1.2, 0, TAU);
    }
    fo(g, '#ffffff', 0.6);
    dot(g, 0, 0, 1.2, '#ffc83a');
    g.restore();
  },
};

/** Picnic Pip: a few white petals and a red one drifting down. */
function picnicPetals(g: Ctx2D, { t, R, hi, ph }: FxO): void {
  const n = hi ? 6 : 4;
  for (let k = 0; k < n; k++) {
    const u = loop(t + ph, 5.2 + (k % 3) * 1.3, hash(k + 40));
    const x = (hash(k + 41) - 0.5) * R * 1.9 + Math.sin(t * 1.3 + k * 2) * R * 0.08;
    const y = -R * 1.02 + u * R * 2.05;
    const s = R * (hi ? 0.035 : 0.06);
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 4, u * 6) * 0.95;
    g.translate(x, y);
    g.rotate(t * (1 + (k % 3) * 0.5) + k);
    g.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + k)));
    g.beginPath();
    g.ellipse(0, 0, s * 1.4, s * 0.7, 0, 0, TAU);
    g.fillStyle = k % 3 === 2 ? '#ff6a72' : '#fffaf2';
    g.fill();
    g.restore();
  }
}

// ------------------------------------------------------------------ Pirate Cook Pip (epic)

/** The captain's tricorn, sitting low over the toque (bust space, under the head's tilt). */
function tricorn(g: G): void {
  const sil = (): void => {
    g.beginPath();
    g.moveTo(7.5, 34);
    g.bezierCurveTo(8.5, 14, 30, 7, 47, 8);
    g.bezierCurveTo(64, 7, 85, 12.5, 85.5, 31);
    g.bezierCurveTo(81, 40, 73, 48, 66.5, 50.5);
    g.quadraticCurveTo(57, 51.5, 46.5, 54);
    g.quadraticCurveTo(35, 52, 24.5, 51);
    g.bezierCurveTo(17.5, 47.5, 10.5, 41.5, 7.5, 34);
    g.closePath();
  };
  sil();
  g.fillStyle = lin(g, 20, 5, 70, 52, [
    [0, '#4a4a66'],
    [0.5, '#24243a'],
    [1, '#0e0e18'],
  ]);
  g.fill();
  g.strokeStyle = '#06060c';
  g.lineWidth = LW.sil * 1.2;
  g.lineJoin = 'round';
  g.stroke();
  // the crown's felt showing between the brims, its top lit
  g.beginPath();
  g.moveTo(16, 26);
  g.bezierCurveTo(26, 12, 66, 10, 78, 24);
  g.strokeStyle = 'rgba(150,150,200,0.35)';
  g.lineWidth = 1.2;
  g.stroke();
  // the two front brims turned up, meeting at the front point
  const brim = (sd: -1 | 1): void => {
    g.beginPath();
    if (sd < 0) {
      g.moveTo(7.5, 34);
      g.bezierCurveTo(10.5, 41.5, 17.5, 47.5, 24.5, 51);
      g.quadraticCurveTo(35, 52, 46.5, 54);
      g.lineTo(47, 30.5);
      g.bezierCurveTo(36, 25.5, 20, 25.5, 7.5, 34);
    } else {
      g.moveTo(85.5, 31);
      g.bezierCurveTo(81, 40, 73, 48, 66.5, 50.5);
      g.quadraticCurveTo(57, 51.5, 46.5, 54);
      g.lineTo(47, 30.5);
      g.bezierCurveTo(58, 23.5, 74, 22.5, 85.5, 31);
    }
    g.closePath();
  };
  for (const sd of [-1, 1] as const) {
    brim(sd);
    g.fillStyle = lin(g, 47 + sd * 30, 26, 47, 54, [
      [0, '#5a5a7c'],
      [0.55, '#2c2c44'],
      [1, '#141420'],
    ]);
    g.fill();
    g.strokeStyle = '#06060c';
    g.lineWidth = LW.sil;
    g.stroke();
  }
  // gold braid along the brims' edges and the back brim's crest
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(8.4, 33.2);
      g.bezierCurveTo(20, 25.8, 36, 25.8, 46.6, 30.8);
      g.moveTo(84.6, 30.4);
      g.bezierCurveTo(74, 23, 58, 24, 47.4, 30.8);
    },
    1.5,
  );
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(9.4, 26);
      g.bezierCurveTo(14, 12.5, 32, 8.1, 47, 8.9);
      g.bezierCurveTo(63, 8.1, 80, 12, 84.4, 24);
    },
    1,
  );
  // the emblem on the front point: a skull in a little toque over crossed bones
  const ex = 47;
  const ey = 42;
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(ex - 5.6 * sd, ey - 3.4);
    g.lineTo(ex + 5.6 * sd, ey + 4.6);
  }
  g.strokeStyle = '#1c1322';
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.stroke();
  g.strokeStyle = '#f4f0e6';
  g.lineWidth = 1.4;
  g.stroke();
  g.beginPath();
  g.moveTo(ex - 3.6, ey + 0.4);
  g.bezierCurveTo(ex - 3.8, ey - 4.6, ex + 3.8, ey - 4.6, ex + 3.6, ey + 0.4);
  g.quadraticCurveTo(ex + 3.2, ey + 2.2, ex + 1.8, ey + 2.6);
  g.lineTo(ex + 1.6, ey + 4);
  g.lineTo(ex - 1.6, ey + 4);
  g.lineTo(ex - 1.8, ey + 2.6);
  g.quadraticCurveTo(ex - 3.2, ey + 2.2, ex - 3.6, ey + 0.4);
  g.closePath();
  g.fillStyle = '#f6f2e8';
  g.fill();
  g.strokeStyle = '#1c1322';
  g.lineWidth = 0.6;
  g.stroke();
  g.beginPath();
  g.ellipse(ex - 1.5, ey - 0.6, 1.1, 1.2, 0, 0, TAU);
  g.moveTo(ex + 1.5 + 1.1, ey - 0.6);
  g.ellipse(ex + 1.5, ey - 0.6, 1.1, 1.2, 0, 0, TAU);
  g.moveTo(ex, ey + 0.8);
  g.lineTo(ex - 0.6, ey + 1.9);
  g.lineTo(ex + 0.6, ey + 1.9);
  g.closePath();
  g.fillStyle = '#1c1322';
  g.fill();
  // its toque
  g.beginPath();
  g.moveTo(ex - 2.6, ey - 3.2);
  g.bezierCurveTo(ex - 4.6, ey - 5, ex - 3, ey - 8.4, ex - 1, ey - 7);
  g.bezierCurveTo(ex - 0.2, ey - 9.2, ex + 2.6, ey - 8.6, ex + 2.2, ey - 6.6);
  g.bezierCurveTo(ex + 4.4, ey - 6.6, ex + 4.2, ey - 3.8, ex + 2.6, ey - 3.2);
  g.closePath();
  g.fillStyle = '#ffffff';
  g.fill();
  g.strokeStyle = '#1c1322';
  g.lineWidth = 0.5;
  g.stroke();
  // a red plume swept back along the left brim
  const T = bustTime();
  g.save();
  g.translate(18, 31);
  g.rotate(-2.55 + (T ? 0.05 * wave(2.6) : 0));
  const plume = (): void => {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(3, -4, 5, -12, 3, -22);
    g.bezierCurveTo(0.6, -14, -3.2, -6, 0, 0);
    g.closePath();
  };
  plume();
  g.fillStyle = lin(g, 0, 0, 3, -22, [
    [0, '#7a0e16'],
    [0.5, '#d82a34'],
    [1, '#ff9a8a'],
  ]);
  g.fill();
  g.strokeStyle = '#3a0408';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(0.4, -1);
  g.quadraticCurveTo(2.8, -10, 2.8, -20.5);
  g.strokeStyle = 'rgba(255,220,210,0.8)';
  g.lineWidth = LW.fine;
  g.stroke();
  g.restore();
}

/** A scarlet parrot perched on Pip's shoulder: it bobs its head and now and then flutters. */
function parrot(g: G, x: number, y: number, s: number): void {
  const T = bustTime();
  const bob = T ? Math.max(0, Math.sin(T * 3.1)) * 0.9 : 0;
  const flap = T ? Math.max(0, Math.sin(Math.min(1, cyc(5.3, 1.2) * 4) * Math.PI)) : 0;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  // the long tail feathers, blue and red
  g.beginPath();
  g.moveTo(-2.4, 6);
  g.quadraticCurveTo(-6, 14, -8.6, 21);
  g.lineTo(-5.6, 20.4);
  g.quadraticCurveTo(-3.4, 14, 0.6, 7);
  g.closePath();
  g.fillStyle = lin(g, 0, 6, -8, 21, [
    [0, '#2a6ad8'],
    [1, '#123a8a'],
  ]);
  g.fill();
  g.strokeStyle = '#0a1a3a';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(-0.6, 6.6);
  g.quadraticCurveTo(-2.4, 14, -3.2, 19.6);
  g.lineTo(-1, 18.4);
  g.quadraticCurveTo(0.2, 13, 2, 7);
  g.closePath();
  g.fillStyle = '#d82a2a';
  g.fill();
  g.stroke();
  // the body, leaning toward Pip
  const body = (): void => {
    g.beginPath();
    g.moveTo(1.4, -8.6);
    g.bezierCurveTo(6.6, -7.8, 6.8, 2, 3.4, 7.4);
    g.bezierCurveTo(1.6, 9.6, -2.6, 9.4, -3.6, 6.4);
    g.bezierCurveTo(-5, 2, -4.2, -7.4, 1.4, -8.6);
    g.closePath();
  };
  body();
  g.fillStyle = rad(g, 1, -2, 10, [
    [0, '#ff6a4a'],
    [0.6, '#e02a26'],
    [1, '#8a0e16'],
  ]);
  g.fill();
  g.strokeStyle = '#3a0408';
  g.lineWidth = LW.sil;
  g.stroke();
  // the wing: a yellow shoulder, green and blue flight feathers; lifts when it flutters
  g.save();
  g.translate(-1, -3);
  g.rotate(-0.15 - flap * 0.9);
  const wing = (): void => {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(4.4, 0.4, 4.6, 7, 1.8, 12.6);
    g.lineTo(0.4, 10.4);
    g.lineTo(-0.6, 12.2);
    g.bezierCurveTo(-2.6, 7, -3.2, 1.6, 0, 0);
    g.closePath();
  };
  wing();
  g.fillStyle = lin(g, 0, 0, 0, 12.6, [
    [0, '#ffd23a'],
    [0.3, '#ffb21a'],
    [0.42, '#3ab84a'],
    [0.7, '#2a7ae8'],
    [1, '#1a3a9a'],
  ]);
  g.fill();
  g.strokeStyle = '#1a1a2a';
  g.lineWidth = LW.inner;
  g.stroke();
  g.restore();
  // the feet round his shoulder
  g.beginPath();
  for (const dx of [-1.4, 1.6]) {
    g.moveTo(dx, 7.6);
    g.lineTo(dx + 0.4, 10);
    g.moveTo(dx - 1.2, 10.4);
    g.lineTo(dx + 1.6, 10.2);
  }
  g.strokeStyle = '#4a3a3a';
  g.lineWidth = 1;
  g.lineCap = 'round';
  g.stroke();
  // the head, bobbing: a white face patch, the eye, the hooked beak
  g.save();
  g.translate(2.2, -9.4 + bob * 0.5);
  g.rotate(bob * 0.12);
  ellipse(g, 0, 0, 4.6, 4.2);
  g.fillStyle = rad(g, -1, -1, 5.4, [
    [0, '#ff7a5a'],
    [0.7, '#e82a26'],
    [1, '#9a1018'],
  ]);
  g.fill();
  g.strokeStyle = '#3a0408';
  g.lineWidth = LW.sil;
  g.stroke();
  ellipse(g, 1.6, -0.2, 2.2, 1.8, 0.2);
  g.fillStyle = '#fff4ee';
  g.fill();
  ellipse(g, 1.7, -0.4, 0.85, 0.95);
  g.fillStyle = '#1c1322';
  g.fill();
  ellipse(g, 1.4, -0.8, 0.32, 0.32);
  g.fillStyle = '#ffffff';
  g.fill();
  g.beginPath();
  g.moveTo(3.2, -1.6);
  g.bezierCurveTo(6.6, -2.4, 7.8, 1.2, 6, 3.8);
  g.quadraticCurveTo(5.4, 1.6, 3.6, 1.4);
  g.closePath();
  g.fillStyle = lin(g, 3, -2, 7, 4, [
    [0, '#f4ece0'],
    [1, '#8a8278'],
  ]);
  g.fill();
  g.strokeStyle = '#2a2420';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(3.6, 1.4);
  g.quadraticCurveTo(5, 2.2, 4.4, 3.2);
  g.quadraticCurveTo(3.4, 2.8, 3.2, 1.8);
  g.fillStyle = '#2a2420';
  g.fill();
  g.restore();
  g.restore();
}

/** The open sea behind Pip: a swell at the horizon, foam on its crests, two gulls wheeling. */
function seaBehind(g: G): void {
  const T = bustTime();
  const sea = (): void => {
    g.beginPath();
    g.moveTo(0, 62);
    for (let i = 0; i <= 10; i++) {
      const x = i * 10;
      const y = 62 + Math.sin(i * 1.7 + T * 1.1) * 1.4;
      g.quadraticCurveTo(x - 5, y - 2.6, x, y);
    }
    g.lineTo(100, 104);
    g.lineTo(0, 104);
    g.closePath();
  };
  sea();
  g.fillStyle = lin(g, 0, 60, 0, 100, [
    [0, '#2a8ab0'],
    [0.4, '#145a80'],
    [1, '#06223a'],
  ]);
  g.fill();
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const x = i * 10 + 5;
    const y = 61 + Math.sin(i * 1.7 + 0.85 + T * 1.1) * 1.4;
    g.moveTo(x - 4, y + 1);
    g.quadraticCurveTo(x, y - 1.2, x + 4, y + 1);
  }
  for (const [x, y] of [
    [6, 72],
    [90, 70],
    [14, 80],
    [84, 82],
  ] as const) {
    const dx = T ? 1.5 * wave(0.9, x) : 0;
    g.moveTo(x - 4 + dx, y);
    g.quadraticCurveTo(x + dx, y - 1.4, x + 4 + dx, y);
  }
  g.strokeStyle = 'rgba(220,250,255,0.85)';
  g.lineWidth = 0.8;
  g.lineCap = 'round';
  g.stroke();
  // gulls in the corners, flapping
  g.beginPath();
  for (const [x, y, ph] of [
    [8, 14, 0],
    [93, 20, 2],
    [15, 23, 4],
  ] as const) {
    const f = T ? Math.sin(T * 5 + ph) : 0.4;
    const gx = x + (T ? 1.6 * wave(0.6, ph) : 0);
    const gy = y + (T ? 0.8 * wave(0.9, ph) : 0);
    g.moveTo(gx - 3.4, gy - 0.6 - f * 1.4);
    g.quadraticCurveTo(gx - 1.6, gy - 1.8 - f * 0.6, gx, gy);
    g.quadraticCurveTo(gx + 1.6, gy - 1.8 - f * 0.6, gx + 3.4, gy - 0.6 - f * 1.4);
  }
  g.strokeStyle = '#f4fbff';
  g.lineWidth = 0.9;
  g.stroke();
}

const pipPirate: OutfitArt = {
  bust: {
    // the toque goes dark under the hat; a cooler sea light on the fire
    recolor: hueRemap([
      { hue: [245, 275], sat: [0.08, 0.4], to: 236, s: 1.6, l: -0.45 },
      { hue: [26, 34], sat: [0.95, 1], to: 40, l: 0.04 },
      { hue: [210, 240], sat: [0.08, 0.5], to: 198, s: 1.6 },
    ]),
    back: ['#3ab0d0', '#061a2c', 'dust', false],
    behind(g) {
      seaBehind(g);
      fxAt(g, seaAura, 50, 56, 46);
    },
    dress(g) {
      const b = PIP_BODY;
      // the striped shirt
      g.save();
      bodyPath(g, b);
      g.clip();
      g.fillStyle = '#f8f4ec';
      g.fillRect(8, 70, 82, 36);
      g.beginPath();
      for (let yy = 76; yy < 106; yy += 3.6) {
        g.moveTo(8, yy);
        g.quadraticCurveTo(47, yy + 2.4, 90, yy);
        g.lineTo(90, yy + 1.7);
        g.quadraticCurveTo(47, yy + 4.1, 8, yy + 1.7);
        g.closePath();
      }
      g.fillStyle = '#26366a';
      g.fill();
      // the long coat over it, open down the front
      const coat = (sd: -1 | 1): void => {
        g.beginPath();
        if (sd < 0) {
          g.moveTo(0, 66);
          g.lineTo(39.4, 74.6);
          g.bezierCurveTo(37.6, 84, 35.6, 94, 33.4, 106);
          g.lineTo(0, 106);
        } else {
          g.moveTo(100, 66);
          g.lineTo(55.2, 74.6);
          g.bezierCurveTo(57.4, 84, 59.6, 94, 62, 106);
          g.lineTo(100, 106);
        }
        g.closePath();
      };
      for (const sd of [-1, 1] as const) {
        coat(sd);
        g.fillStyle = lin(g, 14, 76, 86, 104, [
          [0, '#5a5a78'],
          [0.45, '#2e2e44'],
          [1, '#12121e'],
        ]);
        g.fill();
        g.strokeStyle = '#06060c';
        g.lineWidth = LW.sil;
        g.stroke();
      }
      g.restore();
      bodyPath(g, b);
      g.strokeStyle = '#06060c';
      g.lineWidth = LW.sil;
      g.stroke();
      rimLight(g, () => bodyPath(g, b), 0.6);
      folds(
        g,
        [
          { x0: 20, y0: 88, x1: 17, y1: 102, bend: -0.8, w: 1.4 },
          { x0: 70, y0: 86, x1: 73, y1: 102, bend: 0.8, w: 1.3 },
        ],
        'rgba(0,0,10,0.5)',
        'rgba(170,170,220,0.35)',
      );
      // red lapels turned back, edged in gold
      for (const sd of [-1, 1] as const) {
        const lapel = (): void => {
          g.beginPath();
          if (sd < 0) {
            g.moveTo(39.4, 74.8);
            g.bezierCurveTo(38.4, 80, 37.4, 86, 36.2, 92);
            g.lineTo(28.4, 81);
          } else {
            g.moveTo(55.2, 74.8);
            g.bezierCurveTo(56.4, 80, 57.6, 86, 59, 92);
            g.lineTo(66.6, 81);
          }
          g.closePath();
        };
        lapel();
        g.fillStyle = lin(g, 47 + sd * 14, 76, 47 + sd * 8, 92, [
          [0, '#e04048'],
          [1, '#7a0e18'],
        ]);
        g.fill();
        goldEdge(g, lapel, 0.9);
      }
      // gold buttons down the coat, a red sash round the waist knotted at the side
      for (const [bx, by] of [
        [33.2, 95.6],
        [32.2, 100.4],
        [61.6, 95.6],
        [62.6, 100.4],
      ] as const)
        gem(g, bx, by, 1.15, '#ffd060', { setting: GOLD, glow: 0 });
      const sash = (): void => {
        g.beginPath();
        g.moveTo(34.6, 92.4);
        g.quadraticCurveTo(47.5, 95, 60.4, 92.4);
        g.lineTo(61.2, 98.6);
        g.quadraticCurveTo(47.5, 101.4, 33.8, 98.6);
        g.closePath();
      };
      sash();
      g.fillStyle = lin(g, 0, 92, 0, 100, [
        [0, '#ff5a5a'],
        [0.5, '#c81e2a'],
        [1, '#6a0a12'],
      ]);
      g.fill();
      g.strokeStyle = '#3a0408';
      g.lineWidth = LW.inner;
      g.stroke();
      g.beginPath();
      g.moveTo(37, 95.6);
      g.quadraticCurveTo(47.5, 97.8, 58, 95.6);
      g.strokeStyle = 'rgba(80,0,10,0.45)';
      g.lineWidth = 0.7;
      g.stroke();
    },
    front(g) {
      const T = bustTime();
      // the coat sleeve on the ladle arm, a deep red cuff with gold buttons
      pipSleeve(g);
      g.fillStyle = lin(g, 76, 92, 98, 104, [
        [0, '#5a5a78'],
        [0.5, '#2a2a40'],
        [1, '#10101a'],
      ]);
      g.fill();
      g.strokeStyle = '#06060c';
      g.lineWidth = LW.sil;
      g.stroke();
      pipRoll(g);
      g.fillStyle = lin(g, 0, 88.5, 0, 97, [
        [0, '#f04a52'],
        [1, '#7a0e18'],
      ]);
      g.fill();
      goldEdge(g, () => pipRoll(g), 0.8);
      g.beginPath();
      for (const [bx, by] of [
        [84, 92.6],
        [89.4, 92],
      ] as const) {
        g.moveTo(bx + 1.1, by);
        g.arc(bx, by, 1.1, 0, TAU);
      }
      g.fillStyle = GOLD.base;
      g.fill();
      g.strokeStyle = GOLD.line;
      g.lineWidth = 0.5;
      g.stroke();
      // the cutlass-ladle: a curved blade up to the bowl, a gold basket hilt round his fist
      inLadle(g, () => {
        const blade = (): void => {
          g.beginPath();
          g.moveTo(-1.5, -7.6);
          g.lineTo(-2.3, -31.6);
          g.quadraticCurveTo(0.6, -33, 3.4, -28.6);
          g.bezierCurveTo(5.6, -22, 4.2, -14, 2, -7.6);
          g.closePath();
        };
        blade();
        g.fillStyle = lin(g, -2, 0, 4.6, 0, [
          [0, '#8a94a6'],
          [0.4, '#eef2f8'],
          [1, '#b8c2d2'],
        ]);
        g.fill();
        g.strokeStyle = '#1c2230';
        g.lineWidth = LW.inner;
        g.stroke();
        g.beginPath();
        g.moveTo(-0.6, -9);
        g.lineTo(-1.1, -28);
        g.strokeStyle = 'rgba(70,80,100,0.55)';
        g.lineWidth = 0.5;
        g.stroke();
        g.beginPath();
        g.moveTo(2.4, -8.4);
        g.bezierCurveTo(4.4, -14, 5, -22, 3, -28.4);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 0.55;
        g.stroke();
        // the knuckle bow and the shell guard
        goldEdge(
          g,
          () => {
            g.beginPath();
            g.moveTo(4.6, -7.4);
            g.bezierCurveTo(10.6, -4, 10.4, 6, 1.2, 10.8);
          },
          1.3,
        );
        g.beginPath();
        g.ellipse(0.2, -7.4, 5.2, 1.7, 0, 0, TAU);
        g.fillStyle = metalFill(g, -5, -9, 5, -5.6);
        g.fill();
        g.strokeStyle = GOLD.line;
        g.lineWidth = LW.inner;
        g.stroke();
        gem(g, 0.2, -7.4, 1.1, '#e02a3a', { setting: null, glow: 0.3 });
        ellipse(g, 0.8, 12, 2, 2);
        g.fillStyle = metalFill(g, -1, 10, 2.8, 14);
        g.fill();
        g.strokeStyle = GOLD.line;
        g.stroke();
      });
      // the parrot on his other shoulder
      parrot(g, 18.5, 72, 1.08);
      // the tricorn over the toque and the eye patch, on his head
      onHead(g, PIP, PIP_WIDE, () => {
        const m = marks(PIP);
        const k = m.k;
        const [ex, ey] = m.eyeR;
        g.beginPath();
        g.moveTo(ex - 3.6 * k, ey - 2 * k);
        g.lineTo(PIP.x - 0.5 * PIP.r, PIP.y - 0.62 * PIP.r);
        g.moveTo(ex + 3.4 * k, ey - 1.4 * k);
        g.lineTo(PIP.x + 1.02 * PIP.r, PIP.y - 0.2 * PIP.r);
        g.strokeStyle = '#1c1322';
        g.lineWidth = 1.1;
        g.stroke();
        g.beginPath();
        g.moveTo(ex - 4 * k, ey - 1.6 * k);
        g.bezierCurveTo(ex - 3.6 * k, ey - 4.2 * k, ex + 3.8 * k, ey - 4.4 * k, ex + 4 * k, ey - 1 * k);
        g.bezierCurveTo(ex + 4 * k, ey + 3 * k, ex - 3.2 * k, ey + 3.6 * k, ex - 4 * k, ey - 1.6 * k);
        g.closePath();
        g.fillStyle = lin(g, ex - 4, ey - 4, ex + 4, ey + 4, [
          [0, '#3a3440'],
          [1, '#0c0a10'],
        ]);
        g.fill();
        g.strokeStyle = '#000000';
        g.lineWidth = LW.inner;
        g.stroke();
        ellipse(g, ex - 1.4 * k, ey - 1.6 * k, 1.4 * k, 0.6 * k, -0.3);
        g.fillStyle = 'rgba(255,255,255,0.3)';
        g.fill();
      });
      g.save();
      const px = PIP.x;
      const py = PIP.y + PIP.r * 1.5;
      g.translate(px, py);
      g.rotate(PIP.tilt + (T ? 0.012 * wave(1.9, 1) : 0));
      g.translate(-px, -py);
      tricorn(g);
      g.restore();
      fxAt(g, goldCoins, 50, 52, 48);
    },
  },
  aura: seaAura,
  sparks: goldCoins,
  bare: true,
  hat(g) {
    // a black tricorn, gold-braided, a little skull on its front point
    g.beginPath();
    g.moveTo(-13, -64);
    g.bezierCurveTo(-12, -73, -4, -76, 1.5, -76);
    g.bezierCurveTo(7, -76, 15, -73, 15.5, -65);
    g.quadraticCurveTo(10, -61, 1.5, -58.6);
    g.quadraticCurveTo(-7, -60.5, -13, -64);
    g.closePath();
    fo(g, '#24243a', 1.2);
    g.beginPath();
    g.moveTo(-12.2, -64.4);
    g.quadraticCurveTo(-6, -67.6, 1.4, -65.4);
    g.quadraticCurveTo(8, -68, 14.8, -65.4);
    g.strokeStyle = '#ffcf5a';
    g.lineWidth = 1.1;
    g.stroke();
    dot(g, 1.5, -62.4, 1.7, '#f6f2e8');
    dot(g, 0.9, -62.6, 0.45, '#1c1322');
    dot(g, 2.1, -62.6, 0.45, '#1c1322');
  },
};

/** Pirate Cook Pip: a sea-green glow and a ring of foam swirling round him (the far half). */
function seaAura(g: Ctx2D, o: FxO): void {
  fxGlow(g, 0, o.R * 0.1, o.R * 1.05, 'rgba(60,200,230,0.7)', 0.3 + 0.1 * Math.sin(o.t * 1.6 + o.ph));
  foamRing(g, o, false);
}

/** A ring of foam dashes swirling round the figure's middle; the near or far half. */
function foamRing(g: Ctx2D, { t, R, hi, ph }: FxO, front: boolean): void {
  const n = hi ? 14 : 9;
  g.save();
  g.lineCap = 'round';
  for (let k = 0; k < n; k++) {
    const a = t * 0.9 + ph + (k * TAU) / n;
    if (!near(a, front)) continue;
    const depth = 0.5 + 0.5 * Math.sin(a);
    const x = Math.cos(a) * R * 0.95;
    const y = Math.sin(a) * R * 0.26 + R * 0.45 + Math.sin(t * 2 + k) * R * 0.03;
    g.globalAlpha = 0.35 + 0.5 * depth;
    g.beginPath();
    g.moveTo(x - R * 0.09, y - Math.cos(a) * R * 0.02);
    g.quadraticCurveTo(x, y - R * 0.06, x + R * 0.09, y + Math.cos(a) * R * 0.02);
    g.strokeStyle = k % 3 ? '#d8fbff' : '#6ae0f0';
    g.lineWidth = R * (hi ? 0.03 : 0.045);
    g.stroke();
  }
  g.restore();
}

/** Pirate Cook Pip: gold doubloons spinning up past him, and the near half of the foam. */
function goldCoins(g: Ctx2D, o: FxO): void {
  foamRing(g, o, true);
  const { t, R, hi, ph } = o;
  const n = hi ? 6 : 4;
  for (let k = 0; k < n; k++) {
    const u = loop(t + ph, 3.1 + (k % 3) * 0.6, hash(k + 70));
    const x = (hash(k + 71) - 0.5) * R * 1.85 + Math.sin(t * 1.5 + k) * R * 0.06;
    const y = R * 0.85 - u * R * 1.95;
    const r = R * (hi ? 0.045 : 0.07);
    const spin = Math.cos(t * 4 + k * 1.7);
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 5);
    g.beginPath();
    g.ellipse(x, y, Math.max(0.3, Math.abs(spin) * r), r, 0, 0, TAU);
    g.fillStyle = spin > 0 ? '#ffd24a' : '#d8962a';
    g.fill();
    g.strokeStyle = '#7a4a08';
    g.lineWidth = Math.max(0.4, r * 0.18);
    g.stroke();
    g.restore();
    if (spin > 0.85) fxGlow(g, x, y, r * 2.4, 'rgba(255,220,110,0.9)', 0.5 * (1 - u));
  }
}

// ------------------------------------------------------------------ Feast Lord Pip (legendary)

/** The orbit of the golden dishes: centre, radii; each dish's angle offset. */
const FEAST_ORBIT = { x: 47, y: 50, rx: 42, ry: 30, speed: 0.42 } as const;
const FEAST_DISHES = [0.3, 2.25, 3.8] as const;

/** A golden platter with a glazed roast on it, two paper-frilled drumsticks (centred, `s` ≈ 1). */
function roastDish(g: G, s: number): void {
  g.save();
  g.scale(s, s);
  ellipse(g, 0, 3.2, 9.6, 3.2);
  g.fillStyle = metalFill(g, -9, 0, 9, 6);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  ellipse(g, 0, 2.6, 7.6, 2.2);
  g.fillStyle = '#fff2c0';
  g.fill();
  // greens round it
  g.beginPath();
  for (const dx of [-6.4, -3.6, 3.8, 6.6]) {
    g.moveTo(dx + 1.6, 2.6);
    g.arc(dx, 2.6, 1.6, 0, TAU);
  }
  g.fillStyle = '#4ab83a';
  g.fill();
  // the roast
  g.beginPath();
  g.moveTo(-6, 1.6);
  g.bezierCurveTo(-6.6, -4.4, 5.4, -6.4, 6.4, 0.2);
  g.bezierCurveTo(5.6, 3.2, -4.8, 4, -6, 1.6);
  g.closePath();
  g.fillStyle = rad(g, -1, -2.6, 7, [
    [0, '#ffd27a'],
    [0.5, '#d07a2a'],
    [1, '#7a3410'],
  ]);
  g.fill();
  g.strokeStyle = '#4a1e06';
  g.stroke();
  ellipse(g, -1.6, -2.2, 2.4, 0.9, -0.2);
  g.fillStyle = 'rgba(255,255,230,0.7)';
  g.fill();
  // drumsticks with paper frills
  g.beginPath();
  g.moveTo(4.4, -1.6);
  g.lineTo(8.4, -4.6);
  g.moveTo(-4.6, -1.2);
  g.lineTo(-8.6, -3.8);
  g.strokeStyle = '#f4e8d0';
  g.lineWidth = 1.3;
  g.lineCap = 'round';
  g.stroke();
  g.beginPath();
  g.arc(8.8, -4.9, 1.1, 0, TAU);
  g.moveTo(-8 + 1.1, -4.1);
  g.arc(-9, -4.1, 1.1, 0, TAU);
  g.fillStyle = '#ffffff';
  g.fill();
  g.restore();
}

/** A two-tier cake on a golden stand, a cherry on top. */
function cakeDish(g: G, s: number): void {
  g.save();
  g.scale(s, s);
  g.beginPath();
  g.moveTo(-1.2, 7.4);
  g.lineTo(1.2, 7.4);
  g.lineTo(2.6, 9.4);
  g.lineTo(-2.6, 9.4);
  g.closePath();
  g.moveTo(8.4, 6);
  g.ellipse(0, 6, 8.4, 1.8, 0, 0, TAU);
  g.fillStyle = metalFill(g, -8, 4, 8, 9.4);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  // the tiers: cream with pink icing and gold dots
  for (const [y0, w, h] of [
    [5.4, 6.6, 5.4],
    [0, 4.4, 4.6],
  ] as const) {
    g.beginPath();
    g.moveTo(-w, y0);
    g.lineTo(-w, y0 - h);
    g.lineTo(w, y0 - h);
    g.lineTo(w, y0);
    g.closePath();
    g.fillStyle = lin(g, -w, 0, w, 0, [
      [0, '#fff8ee'],
      [0.6, '#f6e2d0'],
      [1, '#c8a890'],
    ]);
    g.fill();
    g.strokeStyle = '#6a3a2a';
    g.stroke();
    g.beginPath();
    g.moveTo(-w - 0.3, y0 - h - 0.3);
    g.lineTo(w + 0.3, y0 - h - 0.3);
    g.lineTo(w + 0.3, y0 - h + 1.4);
    for (let i = 4; i >= 0; i--) {
      const xx = -w + ((w * 2) / 4) * i;
      g.quadraticCurveTo(xx + w / 4, y0 - h + 2.8, xx, y0 - h + 1.4);
    }
    g.closePath();
    g.fillStyle = '#ff8ab0';
    g.fill();
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const xx = -w + w * 0.25 + ((w * 2) / 4) * i;
      g.moveTo(xx + 0.5, y0 - h * 0.35);
      g.arc(xx, y0 - h * 0.35, 0.5, 0, TAU);
    }
    g.fillStyle = GOLD.base;
    g.fill();
  }
  ellipse(g, 0.4, -5.6, 1.5, 1.5);
  g.fillStyle = rad(g, 0, -6, 1.8, [
    [0, '#ff8a8a'],
    [1, '#b80a1a'],
  ]);
  g.fill();
  g.beginPath();
  g.moveTo(0.6, -7);
  g.quadraticCurveTo(1.4, -9, 2.8, -9.4);
  g.strokeStyle = '#3a6a1a';
  g.lineWidth = 0.5;
  g.stroke();
  g.restore();
}

/** A golden tureen, lid and handles, steam curling from it. */
function tureenDish(g: G, s: number): void {
  const T = bustTime();
  g.save();
  g.scale(s, s);
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(sd * 8.6 + 1.6, 0.6);
    g.arc(sd * 8.6, 0.6, 1.6, 0, TAU);
  }
  g.strokeStyle = GOLD.line;
  g.lineWidth = 1.6;
  g.stroke();
  g.strokeStyle = GOLD.base;
  g.lineWidth = 0.8;
  g.stroke();
  g.beginPath();
  g.moveTo(-7.6, -1);
  g.bezierCurveTo(-7.8, 5.6, -4, 7.4, 0, 7.4);
  g.bezierCurveTo(4, 7.4, 7.8, 5.6, 7.6, -1);
  g.closePath();
  g.fillStyle = metalFill(g, -8, -2, 8, 7.4);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  // the lid and its knob
  g.beginPath();
  g.moveTo(-8, -1);
  g.bezierCurveTo(-7, -5.4, 7, -5.4, 8, -1);
  g.closePath();
  g.fillStyle = metalFill(g, -6, -5, 6, -1);
  g.fill();
  g.stroke();
  ellipse(g, 0, -5.2, 1.3, 1.1);
  g.fillStyle = GOLD.hi;
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-5.6, 3);
  g.quadraticCurveTo(0, 4.6, 5.6, 3);
  g.strokeStyle = 'rgba(140,80,10,0.6)';
  g.lineWidth = 0.5;
  g.stroke();
  // steam
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,250,236,0.92)';
  for (let i = 0; i < 2; i++) {
    const u = T ? cyc(2.2 + i * 0.5, i * 0.9) : 0.4 + i * 0.25;
    const yy = -7 - u * 9;
    const xx = -1.6 + i * 3.2 + Math.sin(u * 5 + i * 2 + T) * 1.2;
    g.globalAlpha = 0.65 * Math.sin(Math.min(1, u * 1.15) * Math.PI);
    g.lineWidth = 1 + u * 1.4;
    g.beginPath();
    g.moveTo(xx, yy + 2.6);
    g.bezierCurveTo(xx + 1.8, yy + 1, xx - 1.8, yy - 1, xx + 0.4, yy - 3);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.restore();
}

/** The golden dishes of the feast on their orbit: those on the far (or near) side. */
function feastDishes(g: G, front: boolean): void {
  const T = bustTime();
  const o = FEAST_ORBIT;
  FEAST_DISHES.forEach((a0, i) => {
    const a = a0 + T * o.speed;
    if (!near(a, front)) return;
    const depth = 0.5 + 0.5 * Math.sin(a);
    const x = o.x + Math.cos(a) * o.rx;
    const y = o.y + Math.sin(a) * o.ry + (T ? 1.2 * wave(1.7, i * 2) : 0);
    const s = 1 + 0.32 * depth;
    glow(g, x, y, 13 * s, 'rgba(255,214,110,0.9)', 0.55);
    g.save();
    g.translate(x, y);
    g.rotate((T ? 0.06 * wave(1.3, i) : 0) + Math.cos(a) * 0.1);
    if (!front) g.globalAlpha = 0.75 + 0.25 * depth;
    if (i === 0) roastDish(g, s);
    else if (i === 1) cakeDish(g, s);
    else tureenDish(g, s);
    g.restore();
  });
}

/** A giant golden charger behind his head, its rim embossed, a ring of light turning on it. */
function goldCharger(g: G, x: number, y: number, r: number): void {
  const T = bustTime();
  glow(g, x, y, r * 1.35, 'rgba(255,214,120,0.9)', 0.55 + (T ? 0.1 * wave(1.4) : 0));
  ellipse(g, x, y, r, r);
  g.fillStyle = rad(
    g,
    x,
    y,
    r,
    [
      [0, 'rgba(255,246,200,0.5)'],
      [0.72, 'rgba(255,214,110,0.32)'],
      [0.8, '#f2c453'],
      [0.9, '#fff0a8'],
      [1, '#a8701a'],
    ],
    x - r * 0.2,
    y - r * 0.25,
    0,
  );
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 1;
  g.stroke();
  // the scalloped rim, its beads
  g.beginPath();
  const n = 28;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (T ? T * 0.12 : 0);
    const bx = x + Math.cos(a) * r * 0.86;
    const by = y + Math.sin(a) * r * 0.86;
    g.moveTo(bx + 1.2, by);
    g.arc(bx, by, 1.2, 0, TAU);
  }
  g.fillStyle = '#fff6c8';
  g.fill();
  g.strokeStyle = 'rgba(140,90,20,0.8)';
  g.lineWidth = 0.4;
  g.stroke();
  g.beginPath();
  g.arc(x, y, r * 0.74, 0, TAU);
  g.strokeStyle = 'rgba(255,240,180,0.8)';
  g.lineWidth = 0.8;
  g.stroke();
}

/** Gold dust and twinkles rising round the feast. */
function feastSparkles(g: Ctx2D, o: FxO, front: boolean): void {
  const { t, R, hi, ph } = o;
  const n = hi ? 9 : 5;
  for (let k = 0; k < n; k++) {
    if (k % 2 === (front ? 1 : 0) && hi) continue;
    const u = loop(t + ph, 2.8 + (k % 4) * 0.5, hash(k + 90));
    const x = (hash(k + 91) - 0.5) * R * 1.9 + Math.sin(t * 2 + k) * R * 0.05;
    const y = R * 0.9 - u * R * 2;
    const tw = 0.6 + 0.4 * Math.sin(t * 6 + k * 2);
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 5);
    star4(g, x, y, R * (hi ? 0.05 : 0.08) * tw, '#fff4c0');
    g.restore();
    fxGlow(g, x, y, R * 0.1, 'rgba(255,214,100,0.9)', 0.5 * tw * (1 - u));
  }
}

/** Tiny golden plates orbiting a battle figure: the far or near ones. */
function feastPlates(g: Ctx2D, { t, R, ph }: FxO, front: boolean): void {
  for (let k = 0; k < 3; k++) {
    const a = t * 1.1 + ph + (k * TAU) / 3;
    if (!near(a, front)) continue;
    const x = Math.cos(a) * R * 0.95;
    const y = Math.sin(a) * R * 0.3 - R * 0.05;
    const s = R * 0.09 * (0.8 + 0.2 * Math.sin(a));
    g.beginPath();
    g.ellipse(x, y, s * 1.4, s * 0.55, 0, 0, TAU);
    g.fillStyle = '#ffd24a';
    g.fill();
    g.strokeStyle = '#7a4a08';
    g.lineWidth = Math.max(0.4, s * 0.2);
    g.stroke();
    g.beginPath();
    if (k === 1) {
      g.rect(x - s * 0.6, y - s * 1.3, s * 1.2, s * 1.1);
      g.fillStyle = '#ff8ab0';
    } else {
      g.ellipse(x, y - s * 0.45, s * 0.8, s * 0.6, 0, Math.PI, TAU);
      g.fillStyle = k ? '#ffe680' : '#c8702a';
    }
    g.fill();
    fxGlow(g, x, y, s * 3, 'rgba(255,214,110,0.9)', 0.4);
  }
}

function feastAura(g: Ctx2D, o: FxO): void {
  const { t, R, hi, ph } = o;
  fxGlow(g, 0, 0, R * 1.1, 'rgba(255,206,90,0.8)', 0.42 + 0.14 * Math.sin(t * 2.2 + ph));
  // a slow fan of gold rays
  const n = hi ? 12 : 8;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.rotate(t * 0.22 + ph);
  for (let k = 0; k < n; k++) {
    const a = (k * TAU) / n;
    const len = R * (k % 2 ? 0.95 : 1.2);
    g.fillStyle = grad(g, 0, 0, Math.cos(a) * len, Math.sin(a) * len, [
      [0, 'rgba(255,220,120,0.5)'],
      [1, 'rgba(255,220,120,0)'],
    ]);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a - 0.08) * len, Math.sin(a - 0.08) * len);
    g.lineTo(Math.cos(a + 0.08) * len, Math.sin(a + 0.08) * len);
    g.closePath();
    g.fill();
  }
  g.restore();
  if (!hi) feastPlates(g, o, false);
  feastSparkles(g, o, false);
}

function feastSparks(g: Ctx2D, o: FxO): void {
  if (!o.hi) feastPlates(g, o, true);
  feastSparkles(g, o, true);
}

/** The crown round Pip's toque: a jewelled band and five pearl-tipped points (head space). */
function toqueCrown(g: G): void {
  const { x, y, r } = PIP;
  const band = (): void => {
    g.beginPath();
    g.moveTo(x - 1.11 * r, y - 0.22 * r);
    g.quadraticCurveTo(x, y - 0.56 * r, x + 1.11 * r, y - 0.22 * r);
    g.lineTo(x + 1.13 * r, y - 0.7 * r);
    g.quadraticCurveTo(x, y - 1.04 * r, x - 1.13 * r, y - 0.7 * r);
    g.closePath();
  };
  // the points first, the band over their feet
  const pts: [number, number, number][] = [
    [-0.92, -1.32, 0.17],
    [-0.47, -1.5, 0.2],
    [0, -1.66, 0.22],
    [0.47, -1.5, 0.2],
    [0.92, -1.32, 0.17],
  ];
  const points = (): void => {
    g.beginPath();
    g.moveTo(x - 1.13 * r, y - 0.7 * r);
    for (const [u, top, w] of pts) {
      const bx = x + u * r;
      const by = y - (0.86 - 0.18 * u * u) * r;
      g.lineTo(bx - w * r, by);
      g.quadraticCurveTo(bx - w * 0.2 * r, by - 0.1 * r, bx, y + top * r);
      g.quadraticCurveTo(bx + w * 0.2 * r, by - 0.1 * r, bx + w * r, by);
    }
    g.lineTo(x + 1.13 * r, y - 0.7 * r);
    g.quadraticCurveTo(x, y - 1.04 * r, x - 1.13 * r, y - 0.7 * r);
    g.closePath();
  };
  points();
  g.fillStyle = metalFill(g, x - r, y - 1.7 * r, x + r, y - 0.6 * r);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.sil;
  g.lineJoin = 'round';
  g.stroke();
  rimEdge(g, points, 0.6, 1.2, GOLD.hi);
  band();
  g.fillStyle = metalFill(g, x - r, y - 1.0 * r, x + r, y - 0.2 * r);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  g.moveTo(x - 1.1 * r, y - 0.36 * r);
  g.quadraticCurveTo(x, y - 0.7 * r, x + 1.1 * r, y - 0.36 * r);
  g.moveTo(x - 1.12 * r, y - 0.58 * r);
  g.quadraticCurveTo(x, y - 0.92 * r, x + 1.12 * r, y - 0.58 * r);
  g.strokeStyle = 'rgba(255,248,210,0.8)';
  g.lineWidth = 0.5;
  g.stroke();
  // pearls on the points, jewels round the band
  g.beginPath();
  for (const [u, top] of pts) {
    const px = x + u * r;
    const py = y + top * r - 0.4;
    g.moveTo(px + 1.4, py);
    g.arc(px, py, 1.4, 0, TAU);
  }
  g.fillStyle = rad(g, x - 2, y - 1.6 * r, r * 1.4, [
    [0, '#ffffff'],
    [1, '#e8dcc8'],
  ]);
  g.fill();
  g.strokeStyle = '#8a7a5a';
  g.lineWidth = 0.4;
  g.stroke();
  const T = bustTime();
  for (const [u, col, rr] of [
    [-0.72, '#2a8ae8', 1.5],
    [0, '#e8203a', 2.3],
    [0.72, '#2ac86a', 1.5],
  ] as const) {
    const gx = x + u * r;
    const gy = y - (0.47 - 0.17 * (1 - u * u)) * r - 0.17 * r;
    gem(g, gx, gy, rr, col, { setting: GOLD, glow: u ? 0.3 : 0.6 + (T ? 0.2 * wave(2.6) : 0) });
  }
}

const pipFeast: OutfitArt = {
  bust: {
    recolor: hueRemap([
      // the ladle, the pot and the toque turn to gold; the kerchief to royal wine; the fire golden
      { hue: [205, 242], sat: [0.07, 0.5], to: 44, sAdd: 0.45, l: 0.02 },
      { hue: [242, 275], to: 46, sAdd: 0.3, l: 0.01 },
      { hue: [348, 362], sat: [0.55, 1], to: 336, s: 1.05, l: -0.06 },
      { hue: [26, 34], sat: [0.95, 1], to: 44 },
    ]),
    back: ['#ffc24a', '#5a0a1e', 'light', true],
    behind(g) {
      fxAt(g, feastAura, 47, 52, 48);
      goldCharger(g, 46, 34, 34);
      feastDishes(g, false);
    },
    dress(g) {
      const b = PIP_BODY;
      // the royal chef's jacket: cream-gold brocade, double-breasted
      bodyPath(g, b);
      g.fillStyle = lin(g, 14, 76, 86, 104, [
        [0, '#fffaea'],
        [0.45, '#f4dc9a'],
        [1, '#a8782a'],
      ]);
      g.fill();
      g.strokeStyle = '#5a3a0a';
      g.lineWidth = LW.sil;
      g.stroke();
      rimLight(g, () => bodyPath(g, b), 0.6);
      embroidery5(g, [
        [
          [22, 92],
          [30, 86],
          [38, 92],
        ],
        [
          [58, 90],
          [66, 84],
          [74, 90],
        ],
      ]);
      folds(
        g,
        [
          { x0: 20, y0: 88, x1: 17, y1: 102, bend: -0.8, w: 1.4 },
          { x0: 70, y0: 86, x1: 73, y1: 102, bend: 0.8, w: 1.3 },
        ],
        'rgba(120,70,10,0.4)',
        'rgba(255,255,230,0.6)',
      );
      // the gold-edged placket and its two rows of buttons
      goldEdge(
        g,
        () => {
          g.beginPath();
          g.moveTo(41, 77);
          g.lineTo(39.6, 104);
          g.moveTo(55, 77);
          g.lineTo(56.6, 104);
        },
        1.4,
      );
      for (const by of [86, 92.4, 98.8])
        for (const bx of [43.6, 52.6])
          gem(g, bx + (by - 86) * (bx < 48 ? -0.04 : 0.04), by, 1.2, '#ffd86a', { glow: 0 });
      // the crimson velvet mantle on his shoulders, trimmed in ermine
      for (const sd of [-1, 1] as const) {
        const cape = (): void => {
          g.beginPath();
          if (sd < 0) {
            g.moveTo(39.6, 74.4);
            g.bezierCurveTo(30, 76, 20, 78.4, 14.4, 82);
            g.bezierCurveTo(10.4, 85, 9.2, 90, 8.8, 95);
            g.bezierCurveTo(16, 93.4, 24, 90, 33, 85.6);
          } else {
            g.moveTo(55.4, 74.4);
            g.bezierCurveTo(64, 76, 74, 78, 80, 81.6);
            g.bezierCurveTo(84, 84.6, 85.2, 89.4, 85.6, 94);
            g.bezierCurveTo(79, 92.6, 70, 89.4, 61.6, 85.4);
          }
          g.closePath();
        };
        cape();
        g.fillStyle = lin(g, 47 + sd * 10, 74, 47 + sd * 36, 96, [
          [0, '#e0405a'],
          [0.5, '#a01a3a'],
          [1, '#4a0618'],
        ]);
        g.fill();
        g.strokeStyle = '#2a0410';
        g.lineWidth = LW.sil;
        g.stroke();
        rimLight(g, cape, 0.5);
        // the ermine roll along its edge, black tail tips in it
        const edge = (): void => {
          g.beginPath();
          if (sd < 0) {
            g.moveTo(9.6, 94.6);
            g.bezierCurveTo(16, 93, 24, 89.6, 33.4, 85.4);
          } else {
            g.moveTo(85, 93.6);
            g.bezierCurveTo(79, 92.2, 70, 89, 61.4, 85.2);
          }
        };
        edge();
        g.strokeStyle = '#3a3040';
        g.lineWidth = 4.6;
        g.lineCap = 'round';
        g.stroke();
        g.strokeStyle = '#fbf8f2';
        g.lineWidth = 3.4;
        g.stroke();
        g.beginPath();
        for (const u of [0.18, 0.5, 0.82]) {
          const ex = sd < 0 ? 9.6 + (33.4 - 9.6) * u : 85 - (85 - 61.4) * u;
          const ey = sd < 0 ? 94.6 - (94.6 - 85.4) * u * u : 93.6 - (93.6 - 85.2) * u * u;
          g.moveTo(ex, ey - 0.9);
          g.lineTo(ex + 0.5, ey + 0.9);
          g.lineTo(ex - 0.5, ey + 0.9);
          g.closePath();
        }
        g.fillStyle = '#1c1322';
        g.fill();
      }
      // a royal sash across him, a star medal on it
      const sash = (): void => {
        g.beginPath();
        g.moveTo(30, 84);
        g.lineTo(36, 82.4);
        g.lineTo(66, 104);
        g.lineTo(58, 104);
        g.closePath();
      };
      sash();
      g.fillStyle = lin(g, 30, 82, 66, 104, [
        [0, '#5ac8ff'],
        [0.5, '#2a7ad8'],
        [1, '#0e3a8a'],
      ]);
      g.fill();
      goldEdge(
        g,
        () => {
          g.beginPath();
          g.moveTo(30, 84);
          g.lineTo(58, 104);
          g.moveTo(36, 82.4);
          g.lineTo(66, 104);
        },
        0.8,
      );
      const mx = 46.6;
      const my = 92.4;
      g.beginPath();
      starPath(g, mx, my, 4.4, 1.9, 8, -Math.PI / 2);
      g.fillStyle = metalFill(g, mx - 4, my - 4, mx + 4, my + 4);
      g.fill();
      g.strokeStyle = GOLD.line;
      g.lineWidth = 0.5;
      g.stroke();
      gem(g, mx, my, 1.6, '#e8203a', { setting: null, glow: 0.5 });
    },
    front(g) {
      // the ladle arm's sleeve in brocade, an ermine cuff
      pipSleeve(g);
      g.fillStyle = lin(g, 76, 92, 98, 104, [
        [0, '#fffaea'],
        [0.5, '#ecc870'],
        [1, '#8a5a1a'],
      ]);
      g.fill();
      g.strokeStyle = '#5a3a0a';
      g.lineWidth = LW.sil;
      g.stroke();
      pipRoll(g);
      g.fillStyle = lin(g, 0, 88.5, 0, 97, [
        [0, '#ffffff'],
        [1, '#d8d0c4'],
      ]);
      g.fill();
      g.strokeStyle = '#4a4050';
      g.lineWidth = LW.inner;
      g.stroke();
      g.beginPath();
      for (const [ex, ey] of [
        [81.4, 93.6],
        [86.6, 91.8],
        [91.8, 91.6],
      ] as const) {
        g.moveTo(ex, ey - 1);
        g.lineTo(ex + 0.55, ey + 1);
        g.lineTo(ex - 0.55, ey + 1);
        g.closePath();
      }
      g.fillStyle = '#1c1322';
      g.fill();
      // the crown on his toque
      onHead(g, PIP, PIP_WIDE, () => toqueCrown(g));
      feastDishes(g, true);
      fxAt(g, feastSparks, 47, 50, 48);
    },
  },
  aura: feastAura,
  sparks: feastSparks,
  hat(g, t) {
    // a jewelled gold crown round the toque's band
    g.beginPath();
    g.moveTo(-9.4, -58.6);
    g.lineTo(-9.6, -66.4);
    g.lineTo(-6.4, -63.6);
    g.lineTo(-3.4, -68.4);
    g.lineTo(1.2, -64);
    g.lineTo(5.8, -68.8);
    g.lineTo(8.8, -63.8);
    g.lineTo(12.6, -66.6);
    g.lineTo(12.4, -58.6);
    g.closePath();
    fo(g, '#ffcf3a', 1);
    g.fillStyle = '#fff2a0';
    g.fillRect(-9, -61.4, 21, 1);
    dot(g, 1.4, -61, 1.5, '#e8203a');
    dot(g, -5.6, -60.8, 1, '#2a8ae8');
    dot(g, 8.6, -60.8, 1, '#2ac86a');
    const tw = Math.max(0, Math.sin(t * 2.6));
    for (const [px, py] of [
      [-3.4, -68.4],
      [5.8, -68.8],
    ] as const)
      dot(g, px, py, 1.1, '#ffffff');
    if (tw > 0.3) star4(g, 6.4, -71, 2.6 * tw, '#ffffff');
  },
};

/** Gold brocade sprigs on Pip's royal jacket. */
function embroidery5(g: G, lines: readonly (readonly (readonly [number, number])[])[]): void {
  g.beginPath();
  for (const pts of lines) {
    const [a, b, c] = pts as [
      readonly [number, number],
      readonly [number, number],
      readonly [number, number],
    ];
    g.moveTo(a[0], a[1]);
    g.quadraticCurveTo(b[0], b[1] - 2, c[0], c[1]);
    for (const [px, py] of [a, b, c]) {
      g.moveTo(px + 1, py);
      g.arc(px, py, 1, 0, TAU);
    }
  }
  g.strokeStyle = 'rgba(200,140,30,0.75)';
  g.lineWidth = 0.6;
  g.stroke();
  g.fillStyle = 'rgba(214,160,50,0.85)';
  g.fill();
}

// ================================================================== Hal

/** A soft roll of fur: overlapping discs (x, y, r) as one inked, shaded shape with a sheen. */
function furDiscs(
  g: G,
  discs: readonly (readonly [number, number, number])[],
  cols: readonly [string, string, string],
  line: string,
  y0: number,
  y1: number,
): void {
  const add = (grow: number): void => {
    g.beginPath();
    for (const [x, y, r] of discs) {
      g.moveTo(x + r + grow, y);
      g.arc(x, y, r + grow, 0, TAU);
    }
  };
  add(LW.sil);
  g.fillStyle = line;
  g.fill();
  add(0);
  g.fillStyle = lin(g, 0, y0, 0, y1, [
    [0, cols[0]],
    [0.5, cols[1]],
    [1, cols[2]],
  ]);
  g.fill();
  g.beginPath();
  for (const [x, y, r] of discs) {
    g.moveTo(x - r * 0.5, y - r * 0.2);
    g.quadraticCurveTo(x, y - r * 0.75, x + r * 0.5, y - r * 0.3);
  }
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 0.7;
  g.lineCap = 'round';
  g.stroke();
}

/** Hal's axe head frame (halAxe): paint in the blade's own units. */
function inAxeHead(g: G, paint: () => void): void {
  const { x0, y0, x1, y1 } = AXE;
  g.save();
  g.translate(x1, y1);
  g.rotate(Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2);
  g.scale(0.92, 0.92);
  paint();
  g.restore();
}

// ------------------------------------------------------------------ Night Shift Hal (rare)

/** The head-lamp strapped round his beanie, its beam sweeping a little (head space). */
function headLamp(g: G): void {
  const T = bustTime();
  const { x, y, r } = HAL;
  // the elastic strap round the cuff, a reflective stripe on it
  g.beginPath();
  g.moveTo(x - 1.13 * r, y - 0.38 * r);
  g.quadraticCurveTo(x, y - 0.76 * r, x + 1.12 * r, y - 0.38 * r);
  g.strokeStyle = '#141420';
  g.lineWidth = 3.4;
  g.lineCap = 'round';
  g.stroke();
  g.strokeStyle = '#3a3e52';
  g.lineWidth = 2.4;
  g.stroke();
  g.beginPath();
  g.moveTo(x - 1.1 * r, y - 0.4 * r);
  g.quadraticCurveTo(x, y - 0.78 * r, x + 1.1 * r, y - 0.4 * r);
  g.strokeStyle = 'rgba(220,236,255,0.85)';
  g.lineWidth = 0.6;
  g.stroke();
  // the beam, sweeping slowly
  const lx = x - 0.04 * r;
  const ly = y - 0.58 * r;
  const a = Math.PI + 0.42 + (T ? 0.08 * wave(0.7) : 0);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.translate(lx, ly);
  g.rotate(a);
  g.fillStyle = lin(g, 0, 0, 44, 0, [
    [0, 'rgba(255,244,200,0.55)'],
    [1, 'rgba(255,244,200,0)'],
  ]);
  g.beginPath();
  g.moveTo(0, -2);
  g.lineTo(44, -13);
  g.lineTo(44, 13);
  g.lineTo(0, 2);
  g.closePath();
  g.fill();
  g.restore();
  // the housing and its lens
  g.beginPath();
  g.moveTo(lx - 4.4, ly - 2.4);
  g.quadraticCurveTo(lx, ly - 4.6, lx + 4.4, ly - 2.4);
  g.lineTo(lx + 4, ly + 2.6);
  g.quadraticCurveTo(lx, ly + 3.8, lx - 4, ly + 2.6);
  g.closePath();
  g.fillStyle = lin(g, lx - 4, ly - 4, lx + 4, ly + 3, [
    [0, '#7a8094'],
    [0.5, '#3a3e4c'],
    [1, '#16161e'],
  ]);
  g.fill();
  g.strokeStyle = '#08080c';
  g.lineWidth = LW.inner;
  g.stroke();
  const fl = T ? 0.92 + 0.08 * wave(11, 0.3) : 1;
  glow(g, lx, ly, 14 * fl, 'rgba(255,240,190,0.95)', 0.85);
  ellipse(g, lx, ly, 2.6, 2.4);
  g.fillStyle = rad(g, lx - 0.5, ly - 0.5, 2.8, [
    [0, '#ffffff'],
    [0.5, '#fff6c8'],
    [1, '#ffc850'],
  ]);
  g.fill();
  g.strokeStyle = '#c8ccd8';
  g.lineWidth = 0.7;
  g.stroke();
  sparkle(g, lx, ly, 6.5 * fl, '#ffffff', 0.85, 0.3);
}

/** A storm lantern hung from the axe, swinging gently, its flame flickering. */
function axeLantern(g: G): void {
  const T = bustTime();
  const hx = 26.4;
  const hy = 40.6;
  g.save();
  g.translate(hx, hy);
  g.rotate(T ? 0.09 * wave(1.5) : 0.04);
  const fl = T ? 0.9 + 0.1 * wave(9.1) + 0.05 * wave(14.3) : 1;
  glow(g, 0, 11, 22 * fl, 'rgba(255,186,90,0.95)', 0.7);
  // the bail and the hook round the haft
  g.beginPath();
  g.arc(0, 0.6, 1.6, Math.PI * 1.1, Math.PI * 2.2);
  g.moveTo(-3.4, 5.6);
  g.quadraticCurveTo(0, -1.6, 3.4, 5.6);
  g.strokeStyle = '#1c1612';
  g.lineWidth = 1.5;
  g.stroke();
  g.strokeStyle = '#a07a3a';
  g.lineWidth = 0.7;
  g.stroke();
  // the glass, glowing, the flame inside, the guard bars
  const glass = (): void => {
    g.beginPath();
    g.moveTo(-3.4, 7.8);
    g.bezierCurveTo(-4.8, 10.6, -4.8, 14.4, -3.4, 17.2);
    g.lineTo(3.4, 17.2);
    g.bezierCurveTo(4.8, 14.4, 4.8, 10.6, 3.4, 7.8);
    g.closePath();
  };
  glass();
  g.fillStyle = rad(g, 0, 12.6, 5.6, [
    [0, '#fffbe0'],
    [0.45, '#ffd060'],
    [1, '#e07a1a'],
  ]);
  g.fill();
  g.beginPath();
  g.moveTo(0, 15.4);
  g.bezierCurveTo(-1.6, 14, -1, 11.8, 0, 9.6 - (fl - 1) * 6);
  g.bezierCurveTo(1, 11.8, 1.6, 14, 0, 15.4);
  g.fillStyle = '#ffffff';
  g.fill();
  glass();
  g.strokeStyle = '#3a2410';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (const dx of [-2.2, 0, 2.2]) {
    g.moveTo(dx * 1.1, 7.8);
    g.quadraticCurveTo(dx * 1.6, 12.5, dx * 1.1, 17.2);
  }
  g.strokeStyle = 'rgba(40,24,10,0.85)';
  g.lineWidth = 0.6;
  g.stroke();
  // the brass cap and base
  for (const [y0, h, w] of [
    [5.2, 2.8, 4.4],
    [17, 2.4, 4.6],
  ] as const) {
    g.beginPath();
    g.moveTo(-w, y0 + h);
    g.quadraticCurveTo(-w, y0, 0, y0 - 0.4);
    g.quadraticCurveTo(w, y0, w, y0 + h);
    g.closePath();
    g.fillStyle = metalFill(g, -w, y0, w, y0 + h);
    g.fill();
    g.strokeStyle = GOLD.line;
    g.lineWidth = LW.inner;
    g.stroke();
  }
  g.restore();
}

const halNight: OutfitArt = {
  bust: {
    // the red plaid turns night blue, its threads silver, the beanie charcoal
    recolor: hueRemap([
      { hue: [3, 9], sat: [0.5, 1], to: 222, s: 1.05, l: 0.02 },
      { hue: [20, 24], sat: [0.95, 1], to: 210, l: 0.02 },
      // a charcoal knit beanie under the lamp
      { hue: [35.2, 52], sat: [0.4, 1], to: 224, s: 0.32, l: -0.22 },
    ]),
    back: ['#4a6cc4', '#060a1e', 'dust', false],
    dress(g) {
      // reflective night-work tape on his suspenders
      g.beginPath();
      for (const [x, y] of [
        [38.5, 81],
        [39.7, 99],
        [69.6, 81],
        [68.4, 99],
      ] as const)
        g.rect(x - 2.2, y - 1.2, 4.4, 2.4);
      g.fillStyle = lin(g, 0, 79, 0, 101, [
        [0, '#e4ecf8'],
        [0.5, '#9aa8bc'],
        [1, '#d0dcec'],
      ]);
      g.fill();
      g.strokeStyle = '#2a3242';
      g.lineWidth = LW.fine;
      g.stroke();
      glint(g, 69.6, 81, 3.4, 3.7, 0.4, '#e8f0ff');
    },
    front(g) {
      onHead(g, HAL, 1, () => headLamp(g));
      axeLantern(g);
    },
  },
  bare: true,
  hat(g, t) {
    // a charcoal knit beanie (the portrait's), a head-lamp strapped round it, its beam pointing ahead
    const x = 1;
    const y = -55.74;
    const r = 9.5;
    g.beginPath();
    g.arc(x - r * 0.12, y - r * 1.62, r * 0.32, 0, TAU);
    fo(g, '#8a92a4', 1.1);
    g.beginPath();
    g.moveTo(x - r * 1.06, y - r * 0.4);
    g.bezierCurveTo(x - r * 1.15, y - r * 1.75, x + r * 1.0, y - r * 1.7, x + r * 1.1, y - r * 0.42);
    g.closePath();
    fo(g, '#3a4052', 1.3);
    g.fillStyle = '#5a6276';
    g.beginPath();
    g.ellipse(x + r * 0.4, y - r * 1.1, r * 0.3, r * 0.14, -0.4, 0, TAU);
    g.fill();
    rr(g, x - r * 1.1, y - r * 0.66, r * 2.26, r * 0.36, r * 0.14);
    fo(g, '#2a3040', 1.1);
    g.beginPath();
    g.moveTo(-9.6, -59.8);
    g.quadraticCurveTo(1, -62.6, 12, -60);
    g.strokeStyle = '#1c1c28';
    g.lineWidth = 2;
    g.stroke();
    const fl = 0.9 + 0.1 * Math.sin(t * 9);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = grad(g, 8, 0, 30, 0, [
      [0, 'rgba(255,244,200,0.45)'],
      [1, 'rgba(255,244,200,0)'],
    ]);
    g.beginPath();
    g.moveTo(8, -62);
    g.lineTo(30, -66);
    g.lineTo(30, -55);
    g.lineTo(8, -59.6);
    g.closePath();
    g.fill();
    g.restore();
    g.beginPath();
    g.rect(4.4, -63.2, 4.6, 3.8);
    fo(g, '#3a3e4c', 0.8);
    fxGlow(g, 8.2, -61.3, 6 * fl, 'rgba(255,240,190,0.95)', 0.8);
    dot(g, 8.2, -61.3, 1.4, '#fffbe0');
  },
};

// ------------------------------------------------------------------ Viking Raider Hal (epic)

/** The horned helm over the beanie: a riveted iron cap, bronze bands, a nasal and two horns. */
function vikingHelm(g: G): void {
  const { x, y, r } = HAL;
  // the horns, sweeping out and up, their roots under the cap
  for (const sd of [-1, 1] as const) {
    const horn = (): void => {
      g.beginPath();
      g.moveTo(x + sd * 0.86 * r, y - 0.58 * r);
      g.bezierCurveTo(
        x + sd * 1.5 * r,
        y - 0.62 * r,
        x + sd * 1.78 * r,
        y - 1.2 * r,
        x + sd * 1.56 * r,
        y - 2.1 * r,
      );
      g.bezierCurveTo(
        x + sd * 1.5 * r,
        y - 1.5 * r,
        x + sd * 1.3 * r,
        y - 1.18 * r,
        x + sd * 0.92 * r,
        y - 1.12 * r,
      );
      g.closePath();
    };
    horn();
    g.fillStyle = lin(g, x + sd * 0.9 * r, y - 0.6 * r, x + sd * 1.56 * r, y - 2.1 * r, [
      [0, '#a8906a'],
      [0.4, '#f2e6c8'],
      [1, '#fffaf0'],
    ]);
    g.fill();
    g.strokeStyle = '#3a2a14';
    g.lineWidth = LW.sil;
    g.lineJoin = 'round';
    g.stroke();
    g.beginPath();
    for (const u of [0.25, 0.42, 0.58, 0.72]) {
      const cx = x + sd * (1.0 + 0.62 * u) * r;
      const cy = y - (0.7 + 0.9 * u * u + 0.2 * u) * r;
      g.moveTo(cx - sd * 0.12 * r, cy - 0.12 * r * (1 - u));
      g.quadraticCurveTo(cx + sd * 0.06 * r, cy + 0.04 * r, cx + sd * 0.2 * r, cy + 0.12 * r);
    }
    g.strokeStyle = 'rgba(110,84,50,0.6)';
    g.lineWidth = 0.6;
    g.stroke();
    rimEdge(g, horn, 0.6, 1.1);
  }
  // the iron cap
  const dome = (): void => {
    g.beginPath();
    g.moveTo(x - 1.16 * r, y - 0.16 * r);
    g.bezierCurveTo(x - 1.24 * r, y - 1.18 * r, x - 0.62 * r, y - 1.84 * r, x + 0.04 * r, y - 1.96 * r);
    g.bezierCurveTo(x + 0.7 * r, y - 1.84 * r, x + 1.24 * r, y - 1.16 * r, x + 1.15 * r, y - 0.16 * r);
    g.quadraticCurveTo(x, y - 0.5 * r, x - 1.16 * r, y - 0.16 * r);
    g.closePath();
  };
  dome();
  g.fillStyle = lin(g, x - r, y - 1.9 * r, x + r, y - 0.2 * r, [
    [0, '#c8d0dc'],
    [0.4, '#7a8494'],
    [1, '#2a303c'],
  ]);
  g.fill();
  g.strokeStyle = '#10141c';
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  g.ellipse(x - 0.42 * r, y - 1.36 * r, 0.3 * r, 0.12 * r, -0.6, 0, TAU);
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.fill();
  rimEdge(g, dome, 0.6, 1.3);
  // bronze bands: the brow band, the crest and two side straps, riveted
  const B: Metal = { hi: '#ffe6b0', base: '#d8a050', mid: '#a8702a', low: '#6a4012', line: '#3a2008' };
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(x + 0.04 * r, y - 1.94 * r);
      g.quadraticCurveTo(x + 0.08 * r, y - 1.2 * r, x + 0.02 * r, y - 0.62 * r);
      g.moveTo(x - 0.7 * r, y - 1.66 * r);
      g.quadraticCurveTo(x - 0.86 * r, y - 1.1 * r, x - 0.86 * r, y - 0.54 * r);
      g.moveTo(x + 0.76 * r, y - 1.64 * r);
      g.quadraticCurveTo(x + 0.92 * r, y - 1.1 * r, x + 0.9 * r, y - 0.54 * r);
    },
    2.2,
    B,
  );
  const band = (): void => {
    g.beginPath();
    g.moveTo(x - 1.17 * r, y - 0.56 * r);
    g.quadraticCurveTo(x, y - 0.94 * r, x + 1.16 * r, y - 0.56 * r);
    g.lineTo(x + 1.15 * r, y - 0.15 * r);
    g.quadraticCurveTo(x, y - 0.5 * r, x - 1.16 * r, y - 0.15 * r);
    g.closePath();
  };
  band();
  g.fillStyle = metalFill(g, x - r, y - 0.9 * r, x + r, y - 0.15 * r, B);
  g.fill();
  g.strokeStyle = B.line;
  g.lineWidth = LW.sil;
  g.stroke();
  helmRivets(g, x, y, r);
  // the nasal down to the bridge of his nose
  g.beginPath();
  g.moveTo(x - 0.11 * r, y - 0.36 * r);
  g.lineTo(x + 0.11 * r, y - 0.36 * r);
  g.lineTo(x + 0.07 * r, y + 0.1 * r);
  g.quadraticCurveTo(x - 0.02 * r, y + 0.16 * r, x - 0.09 * r, y + 0.1 * r);
  g.closePath();
  g.fillStyle = lin(g, x - 2, 0, x + 2, 0, [
    [0, '#d0d8e4'],
    [1, '#3a4250'],
  ]);
  g.fill();
  g.strokeStyle = '#10141c';
  g.lineWidth = LW.inner;
  g.stroke();
}

/** The rivets along the helm's brow band. */
function helmRivets(g: G, x: number, y: number, r: number): void {
  g.beginPath();
  for (let i = -4; i <= 4; i++) {
    const u = i / 4.4;
    const rx = x + u * 1.05 * r;
    const ry = y - (0.36 + 0.2 * (1 - u * u)) * r;
    g.moveTo(rx + 0.8, ry);
    g.arc(rx, ry, 0.8, 0, TAU);
  }
  g.fillStyle = '#ffe6b0';
  g.fill();
  g.strokeStyle = '#3a2008';
  g.lineWidth = 0.4;
  g.stroke();
}

/** A round shield slung on his back: painted planks, an iron rim and boss, rivets. */
function roundShield(g: G, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(0.18);
  g.scale(0.86, 1);
  ellipse(g, 0, 0, r, r);
  g.fillStyle = '#1a1410';
  g.fill();
  // the painted wedges, cream and red, alternating
  for (const k of [0, 1]) {
    g.beginPath();
    for (let i = k; i < 8; i += 2) {
      const a0 = (i / 8) * TAU - 0.2;
      g.moveTo(0, 0);
      g.arc(0, 0, r - 1.4, a0, a0 + TAU / 8);
      g.closePath();
    }
    g.fillStyle = k ? '#e8dcc0' : '#b82a26';
    g.fill();
  }
  // plank seams
  g.beginPath();
  for (const px of [-0.6, -0.2, 0.2, 0.6]) {
    const hh = Math.sqrt(1 - px * px) * (r - 1.4);
    g.moveTo(px * r, -hh);
    g.lineTo(px * r, hh);
  }
  g.strokeStyle = 'rgba(60,30,10,0.45)';
  g.lineWidth = 0.6;
  g.stroke();
  ellipse(g, 0, 0, r - 0.8, r - 0.8);
  g.strokeStyle = '#4a5260';
  g.lineWidth = 2.4;
  g.stroke();
  g.strokeStyle = 'rgba(220,228,240,0.6)';
  g.lineWidth = 0.6;
  g.stroke();
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    g.moveTo(Math.cos(a) * (r - 0.8) + 0.7, Math.sin(a) * (r - 0.8));
    g.arc(Math.cos(a) * (r - 0.8), Math.sin(a) * (r - 0.8), 0.7, 0, TAU);
  }
  g.fillStyle = '#d8dee8';
  g.fill();
  ellipse(g, 0, 0, r * 0.26, r * 0.26);
  g.fillStyle = rad(
    g,
    0,
    0,
    r * 0.28,
    [
      [0, '#ffffff'],
      [0.35, '#a8b2c0'],
      [1, '#3a4250'],
    ],
    -r * 0.08,
    -r * 0.1,
    0,
  );
  g.fill();
  g.strokeStyle = '#10141c';
  g.lineWidth = LW.sil;
  g.stroke();
  ellipse(g, 0, 0, r, r);
  g.strokeStyle = '#10141c';
  g.lineWidth = LW.sil;
  g.stroke();
  g.restore();
}

/** Two braids hanging from his beard, each through a bronze ring (head space). */
function beardBraids(g: G): void {
  const T = bustTime();
  const m = marks(HAL);
  const cx = m.chin[0];
  for (const [dx, len, ph] of [
    [-4.6, 11, 0],
    [4.2, 12.5, 1.4],
  ] as const) {
    const sw = T ? 0.06 * wave(2.1, ph) : 0;
    g.save();
    g.translate(cx + dx, 73.6);
    g.rotate(sw - dx * 0.012);
    // the plait: alternating lobes down its length
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const yy = (i / 5) * len;
      const sd = i % 2 ? 1 : -1;
      g.moveTo(sd * 1.6, yy + 0.3);
      g.ellipse(sd * 0.55, yy + 1.2, 1.55, 1.25, sd * 0.5, 0, TAU);
    }
    g.fillStyle = lin(g, -2, 0, 2, len, [
      [0, '#6a5040'],
      [0.5, '#3a2a20'],
      [1, '#160e08'],
    ]);
    g.fill();
    g.strokeStyle = '#060302';
    g.lineWidth = LW.inner;
    g.stroke();
    // the tuft at the end
    g.beginPath();
    g.moveTo(-1.4, len + 0.6);
    g.quadraticCurveTo(-1.6, len + 3.6, 0, len + 4.6);
    g.quadraticCurveTo(1.6, len + 3.6, 1.4, len + 0.6);
    g.closePath();
    g.fillStyle = '#2a1c16';
    g.fill();
    g.stroke();
    // a bronze ring round each, a bead at the end
    for (const ry of [len * 0.5, len + 0.6]) {
      g.beginPath();
      g.rect(-2.3, ry - 1.1, 4.6, 2.2);
      g.fillStyle = metalFill(g, -2.3, ry - 1.1, 2.3, ry + 1.1);
      g.fill();
      g.strokeStyle = GOLD.line;
      g.lineWidth = 0.5;
      g.stroke();
    }
    g.restore();
  }
}

/** A fringe of wolf fur along Hal's shoulders, its tufts hanging out and down from the collar (one path a layer). */
function furFringe(g: G, layer: 0 | 1): void {
  const T = bustTime();
  const n = layer ? 11 : 10;
  const roots: { x: number; y: number; dx: number; dy: number; len: number }[] = [];
  for (const sd of [-1, 1] as const) {
    for (let j = 0; j < n; j++) {
      const i = sd < 0 ? n - 1 - j : j;
      const u = (i + (layer ? 0.5 : 0)) / (n - 0.5);
      const ang =
        Math.PI / 2 + sd * (0.12 + 0.3 * u) + ((i % 3) - 1) * 0.08 + (T ? 0.04 * wave(1.3, i * 0.9 + sd) : 0);
      roots.push({
        x: 53 + sd * (8 + u * 42),
        y: 71.6 + u * u * 12 + (layer ? 1.4 : 0) - Math.sin(u * Math.PI) * 1.4,
        dx: Math.cos(ang),
        dy: Math.sin(ang),
        len: (layer ? 13 : 18) + (i % 3) * 2,
      });
    }
  }
  const fringe = (): void => {
    g.beginPath();
    roots.forEach((r, k) => (k ? g.lineTo(r.x, r.y - 4) : g.moveTo(r.x - 3, r.y - 4)));
    const last = roots[roots.length - 1]!;
    g.lineTo(last.x + 3, last.y - 4);
    for (let k = roots.length - 1; k >= 0; k--) {
      const r = roots[k]!;
      const tx = r.x + r.dx * r.len;
      const ty = r.y + r.dy * r.len;
      const w = layer ? 2.7 : 3;
      g.quadraticCurveTo(r.x + r.dx * r.len * 0.6 + r.dy * w, r.y + r.dy * r.len * 0.6 - r.dx * w, tx, ty);
      const p = roots[k - 1];
      if (p) {
        const vl = Math.min(r.len, p.len) * 0.38;
        g.quadraticCurveTo(
          (r.x + p.x) / 2 + ((r.dx + p.dx) / 2) * vl * 1.4,
          (r.y + p.y) / 2 + ((r.dy + p.dy) / 2) * vl * 1.4,
          (r.x + p.x) / 2 + ((r.dx + p.dx) / 2) * vl,
          (r.y + p.y) / 2 + ((r.dy + p.dy) / 2) * vl,
        );
      }
    }
    g.closePath();
  };
  fringe();
  g.fillStyle = layer
    ? lin(g, 0, 70, 0, 96, [
        [0, '#f2e8d8'],
        [0.5, '#a89884'],
        [1, '#4a3c30'],
      ])
    : lin(g, 0, 70, 0, 104, [
        [0, '#6a5a4a'],
        [1, '#1c140e'],
      ]);
  g.fill();
  g.strokeStyle = layer ? '#1c140c' : '#120c08';
  g.lineWidth = LW.inner;
  g.lineJoin = 'round';
  g.stroke();
  // strands down each tuft
  g.beginPath();
  for (const r of roots) {
    for (const f of [-1, 1]) {
      const ox = r.dy * f * 0.9;
      const oy = -r.dx * f * 0.9;
      g.moveTo(r.x + r.dx * r.len * 0.2 + ox, r.y + r.dy * r.len * 0.2 + oy);
      g.lineTo(
        r.x + r.dx * r.len * (0.7 - f * 0.08) + ox * 0.4,
        r.y + r.dy * r.len * (0.7 - f * 0.08) + oy * 0.4,
      );
    }
  }
  g.strokeStyle = layer ? 'rgba(60,44,30,0.45)' : 'rgba(200,184,160,0.3)';
  g.lineWidth = 0.5;
  g.stroke();
}

function wolfMantle(g: G): void {
  furFringe(g, 0);
  furFringe(g, 1);
}

const halViking: OutfitArt = {
  bust: {
    // the plaid sleeve and collar turn to brown leather, the threads to tan
    recolor: hueRemap([
      { hue: [3, 9], sat: [0.5, 1], to: 26, s: 0.6, l: -0.08 },
      { hue: [20, 24], sat: [0.95, 1], to: 36, s: 0.5 },
    ]),
    back: ['#7aa2cc', '#0a1626', 'snow', false],
    behind(g) {
      fxAt(g, blizzardAura, 54, 50, 46);
      roundShield(g, 84, 56, 24);
    },
    dress(g) {
      const b = HAL_BODY;
      // a mail shirt
      bodyPath(g, b);
      g.fillStyle = lin(g, 14, 72, 90, 104, [
        [0, '#aab4c2'],
        [0.5, '#6a7484'],
        [1, '#2a303c'],
      ]);
      g.fill();
      g.save();
      bodyPath(g, b);
      g.clip();
      g.beginPath();
      for (let row = 0; row < 8; row++) {
        const yy = 82 + row * 3;
        const off = (row % 2) * 1.7;
        for (let xx = 8 + off; xx < 98; xx += 3.4) {
          g.moveTo(xx - 1.7, yy);
          g.quadraticCurveTo(xx, yy + 2.3, xx + 1.7, yy);
        }
      }
      g.strokeStyle = 'rgba(20,24,34,0.5)';
      g.lineWidth = 0.5;
      g.stroke();
      g.restore();
      bodyPath(g, b);
      g.strokeStyle = '#10141c';
      g.lineWidth = LW.sil;
      g.stroke();
      rimLight(g, () => bodyPath(g, b), 0.6);
      // the shield's leather strap across his chest, bronze studs
      rodPath(
        g,
        () => {
          g.beginPath();
          g.moveTo(80, 76.6);
          g.lineTo(36, 104);
        },
        4.2,
        lin(g, 36, 76, 80, 104, [
          [0, '#9a6a3a'],
          [1, '#4a2a12'],
        ]),
        '#2a1608',
        'rgba(255,214,170,0.45)',
      );
      g.beginPath();
      for (const u of [0.15, 0.4, 0.65, 0.9]) {
        const sx = 80 - 44 * u;
        const sy = 76.6 + 27.4 * u;
        g.moveTo(sx + 0.9, sy);
        g.arc(sx, sy, 0.9, 0, TAU);
      }
      g.fillStyle = '#e8b868';
      g.fill();
      g.strokeStyle = '#3a2008';
      g.lineWidth = 0.4;
      g.stroke();
      // the wolf-fur mantle over his shoulders: a dark under-layer and a lighter top layer
      wolfMantle(g);
    },
    front(g) {
      onHead(g, HAL, 1, () => {
        vikingHelm(g);
        beardBraids(g);
      });
      fxAt(g, blizzardSparks, 54, 50, 48);
    },
  },
  aura: blizzardAura,
  sparks: blizzardSparks,
  bare: true,
  hat(g) {
    // a horned iron helm with a bronze brow band and a nasal
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(1 + sd * 7.6, -61);
      g.quadraticCurveTo(1 + sd * 14, -62, 1 + sd * 13.4, -74);
      g.quadraticCurveTo(1 + sd * 11, -67, 1 + sd * 7, -65.4);
      g.closePath();
      fo(g, '#f2e6c8', 1);
    }
    g.beginPath();
    g.moveTo(-9.4, -58.6);
    g.bezierCurveTo(-9.6, -66, -4, -70.4, 1.2, -70.6);
    g.bezierCurveTo(6.4, -70.4, 11.8, -66, 11.6, -58.6);
    g.closePath();
    fo(g, '#7a8494', 1.2);
    g.fillStyle = '#c8d0dc';
    g.beginPath();
    g.ellipse(-2.4, -66, 2.4, 1.1, -0.6, 0, TAU);
    g.fill();
    g.beginPath();
    g.rect(-9.8, -61, 21.8, 2.8);
    fo(g, '#d8a050', 0.9);
    g.beginPath();
    g.rect(5, -58.4, 1.8, 4.6);
    fo(g, '#8a94a4', 0.7);
  },
};

/** Viking Raider Hal: a cold sea light and gusts of wind streaming past (behind). */
function blizzardAura(g: Ctx2D, o: FxO): void {
  const { t, R, hi, ph } = o;
  fxGlow(g, 0, 0, R * 1.05, 'rgba(150,200,255,0.7)', 0.32 + 0.1 * Math.sin(t * 1.8 + ph));
  windGusts(g, o, false);
  if (hi) return;
  // a faint ring of frost under the figure
  g.save();
  g.globalAlpha *= 0.5;
  g.strokeStyle = 'rgba(210,236,255,0.9)';
  g.lineWidth = R * 0.03;
  g.beginPath();
  g.ellipse(0, R * 0.95, R * 0.7, R * 0.14, 0, 0, TAU);
  g.stroke();
  g.restore();
}

/** Streaks of wind blowing across the figure, the far or near ones. */
function windGusts(g: Ctx2D, { t, R, hi, ph }: FxO, front: boolean): void {
  const n = hi ? 4 : 3;
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = '#eaf6ff';
  g.lineWidth = R * (hi ? 0.022 : 0.035);
  for (let k = 0; k < n; k++) {
    if (k % 2 === (front ? 0 : 1)) continue;
    const u = loop(t + ph, 2.2 + k * 0.4, hash(k + 120));
    const x = R * (1.2 - u * 2.4);
    const y = (hash(k + 121) - 0.5) * R * 1.6;
    g.globalAlpha = 0.6 * Math.sin(u * Math.PI);
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x - R * 0.12, y - R * 0.05, x - R * 0.25, y + R * 0.04, x - R * 0.42, y - R * 0.02);
    g.stroke();
  }
  g.restore();
}

/** Viking Raider Hal: snow driven sideways by the wind, the near gusts. */
function blizzardSparks(g: Ctx2D, o: FxO): void {
  windGusts(g, o, true);
  const { t, R, hi, ph } = o;
  const n = hi ? 10 : 6;
  g.fillStyle = '#ffffff';
  for (let k = 0; k < n; k++) {
    const u = loop(t + ph, 2.6 + (k % 4) * 0.5, hash(k + 130));
    const x = R * (1.05 - u * 2.1);
    const y = (hash(k + 131) - 0.5) * R * 1.9 + u * R * 0.35 + Math.sin(t * 3 + k) * R * 0.04;
    const r = R * (hi ? 0.016 : 0.028) * (0.7 + 0.6 * hash(k + 132));
    g.globalAlpha = Math.min(1, u * 6, (1 - u) * 4) * 0.9;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
}

// ------------------------------------------------------------------ Forest Guardian Hal (legendary)

/** Glowing green rune strokes (one path), at strength `a`. */
function runes(g: G, path: () => void, a: number, w = 0.9): void {
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.globalCompositeOperation = 'lighter';
  path();
  g.strokeStyle = 'rgba(80,255,140,0.9)';
  g.globalAlpha = 0.35 * a;
  g.lineWidth = w * 3.4;
  g.stroke();
  g.globalAlpha = a;
  g.strokeStyle = 'rgba(210,255,220,0.95)';
  g.lineWidth = w;
  g.stroke();
  g.restore();
}

/** A tuft of moss along a line: lumpy green discs. */
function mossAlong(g: G, pts: readonly (readonly [number, number, number])[]): void {
  const ys = pts.map((p) => p[1]);
  furDiscs(g, pts, ['#9ae05a', '#4a9a2a', '#1e4a14'], '#0e2408', Math.min(...ys) - 3, Math.max(...ys) + 3);
}

/** The spirit stag at his shoulder: a stag of green light facing him, its antlers arching over his head. */
function spiritStag(g: G): void {
  const T = bustTime();
  const br = T ? 0.5 + 0.5 * wave(1.3) : 0.5;
  const dy = T ? 0.7 * wave(0.8) : 0;
  glow(g, 84, 34 + dy, 34, 'rgba(110,255,170,0.85)', 0.5 + 0.12 * br);
  glow(g, 66, 14 + dy, 30, 'rgba(110,255,170,0.85)', 0.3);
  g.save();
  g.translate(0, dy);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // the antlers: the near one sweeping over Hal's head, the far one up past the edge
  const antlers = (): void => {
    g.beginPath();
    g.moveTo(85.6, 26.4);
    g.quadraticCurveTo(80, 15, 71, 9.6);
    g.quadraticCurveTo(61, 4, 49, 3.4);
    g.moveTo(84.4, 22.6);
    g.quadraticCurveTo(80, 21.4, 76.6, 23);
    g.moveTo(79.2, 15.6);
    g.quadraticCurveTo(76, 9, 77.4, 2.6);
    g.moveTo(71, 9.6);
    g.quadraticCurveTo(68.4, 4, 70, -2);
    g.moveTo(61.4, 5);
    g.quadraticCurveTo(58, 0, 59, -5);
    g.moveTo(54, 3.6);
    g.quadraticCurveTo(49.6, 6, 46, 10.6);
    g.moveTo(90.4, 25.8);
    g.quadraticCurveTo(95, 16, 93, 5);
    g.moveTo(93.6, 17);
    g.quadraticCurveTo(98, 14, 101, 15);
    g.moveTo(93.8, 9.6);
    g.quadraticCurveTo(97, 6, 98, 1);
  };
  g.globalCompositeOperation = 'lighter';
  antlers();
  g.strokeStyle = 'rgba(120,255,170,0.85)';
  g.globalAlpha = 0.32;
  g.lineWidth = 6.6;
  g.stroke();
  g.globalAlpha = 0.85;
  g.strokeStyle = 'rgba(190,255,215,0.95)';
  g.lineWidth = 2.6;
  g.stroke();
  g.globalAlpha = 1;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 0.8;
  g.stroke();
  // the head and neck, a shape of light, an ear laid back
  const head = (): void => {
    g.beginPath();
    g.moveTo(88, 26.6);
    g.bezierCurveTo(82, 28.4, 77, 37, 73, 45.6);
    g.quadraticCurveTo(72, 49.6, 75, 50.6);
    g.bezierCurveTo(79, 53.4, 86, 53, 90.6, 50.4);
    g.bezierCurveTo(94, 58, 97, 66, 100.5, 72);
    g.lineTo(100.5, 28);
    g.bezierCurveTo(97, 26, 92, 25.4, 88, 26.6);
    g.closePath();
    g.moveTo(92.4, 29.4);
    g.quadraticCurveTo(98, 22.4, 102, 22);
    g.quadraticCurveTo(100, 28, 94, 32.6);
    g.closePath();
  };
  head();
  g.fillStyle = lin(g, 74, 26, 100, 70, [
    [0, 'rgba(200,255,220,0.95)'],
    [0.5, 'rgba(110,240,160,0.8)'],
    [1, 'rgba(40,160,100,0.6)'],
  ]);
  g.globalAlpha = 0.42 + 0.1 * br;
  g.fill();
  g.globalAlpha = 0.85;
  g.strokeStyle = 'rgba(220,255,230,0.95)';
  g.lineWidth = 1;
  g.stroke();
  // the face: brow, cheek, nostril, a white star on the brow
  g.beginPath();
  g.moveTo(86, 31.4);
  g.quadraticCurveTo(82, 32, 80, 35);
  g.moveTo(81, 44);
  g.quadraticCurveTo(85, 47, 89.6, 46);
  g.strokeStyle = 'rgba(220,255,230,0.8)';
  g.lineWidth = 0.6;
  g.stroke();
  g.globalAlpha = 1;
  g.beginPath();
  g.ellipse(82.2, 35.4, 1.7, 1, -0.5, 0, TAU);
  g.moveTo(74.6 + 0.9, 47.4);
  g.arc(74.6, 47.4, 0.9, 0, TAU);
  g.fillStyle = '#ffffff';
  g.fill();
  g.restore();
  const tw = T ? 0.5 + 0.5 * wave(2.2, 1) : 0.6;
  sparkle(g, 82.2, 35.4 + dy, 4 * tw, '#ffffff', 0.9);
}

/** Dark trunks at the card's edges, the deep wood behind him. */
function forestTrunks(g: G): void {
  g.beginPath();
  for (const [x0, w, lean] of [
    [-4, 13, 3],
    [11, 6, -1],
    [96, 8, 1],
  ] as const) {
    g.moveTo(x0, 104);
    g.bezierCurveTo(x0 + lean, 70, x0 + lean * 2, 30, x0 + lean * 3, -4);
    g.lineTo(x0 + lean * 3 + w, -4);
    g.bezierCurveTo(x0 + w + lean * 2, 30, x0 + w + lean, 70, x0 + w + 2, 104);
    g.closePath();
  }
  g.fillStyle = lin(g, 0, 0, 0, 100, [
    [0, 'rgba(10,40,24,0.75)'],
    [1, 'rgba(4,20,10,0.95)'],
  ]);
  g.fill();
}

/** Hal's wooden armour: a carved chest plate and pauldrons, moss on them, runes glowing. */
function woodArmour(g: G): void {
  const T = bustTime();
  const b = HAL_BODY;
  const pulse = T ? 0.75 + 0.25 * wave(2.1) : 0.85;
  // a deep green tunic under it
  bodyPath(g, b);
  g.fillStyle = lin(g, 14, 72, 90, 104, [
    [0, '#4a8a4a'],
    [0.5, '#24502a'],
    [1, '#0e2412'],
  ]);
  g.fill();
  g.strokeStyle = '#06140a';
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, () => bodyPath(g, b), 0.55);
  const bark = (x0: number, y0: number, x1: number, y1: number): CanvasGradient =>
    lin(g, x0, y0, x1, y1, [
      [0, '#d8a46a'],
      [0.4, '#9a6634'],
      [1, '#4a2a12'],
    ]);
  // the chest plate
  const plate = (): void => {
    g.beginPath();
    g.moveTo(30, 82);
    g.bezierCurveTo(38, 77, 68, 76, 76, 81);
    g.bezierCurveTo(78, 90, 76, 98, 74, 105);
    g.lineTo(32, 105);
    g.bezierCurveTo(30, 98, 28.6, 90, 30, 82);
    g.closePath();
  };
  plate();
  g.fillStyle = bark(30, 77, 76, 105);
  g.fill();
  g.strokeStyle = '#2a1608';
  g.lineWidth = LW.sil;
  g.stroke();
  // wood grain
  g.beginPath();
  for (const [x0, bend] of [
    [36, -2],
    [44, 1.4],
    [62, -1.2],
    [70, 2],
  ] as const) {
    g.moveTo(x0, 80);
    g.bezierCurveTo(x0 + bend, 88, x0 - bend, 96, x0 + bend * 0.5, 105);
  }
  g.strokeStyle = 'rgba(60,30,10,0.5)';
  g.lineWidth = 0.6;
  g.stroke();
  rimEdge(g, plate, 0.5, 1.2);
  // the shoulder plates
  for (const sd of [-1, 1] as const) {
    const pl = (): void => {
      g.beginPath();
      g.moveTo(53 + sd * 12, 74.4);
      g.bezierCurveTo(53 + sd * 24, 70, 53 + sd * 40, 74, 53 + sd * 45, 88);
      g.bezierCurveTo(53 + sd * 36, 90, 53 + sd * 24, 88, 53 + sd * 14, 83);
      g.closePath();
    };
    pl();
    g.fillStyle = bark(53 + sd * 12, 70, 53 + sd * 45, 90);
    g.fill();
    g.strokeStyle = '#2a1608';
    g.lineWidth = LW.sil;
    g.stroke();
    g.beginPath();
    g.moveTo(53 + sd * 16, 81.6);
    g.bezierCurveTo(53 + sd * 26, 86, 53 + sd * 36, 87.6, 53 + sd * 44, 86.4);
    g.strokeStyle = 'rgba(60,30,10,0.55)';
    g.lineWidth = 0.7;
    g.stroke();
    mossAlong(g, [
      [53 + sd * 14, 74.4, 1.8],
      [53 + sd * 17.6, 72.8, 2.3],
      [53 + sd * 21.6, 71.8, 2],
      [53 + sd * 25.4, 71.6, 2.4],
      [53 + sd * 29.4, 72.2, 1.9],
      [53 + sd * 33, 73.4, 2.2],
      [53 + sd * 36.6, 75.4, 1.7],
    ]);
    g.beginPath();
    for (const [mx, ml] of [
      [20, 4],
      [27, 6],
      [34, 3.4],
    ] as const) {
      const hx = 53 + sd * mx;
      const hy = 72.6 + (mx - 20) * 0.08;
      g.moveTo(hx - 0.7, hy);
      g.quadraticCurveTo(hx + sd * 0.6, hy + ml * 0.6, hx, hy + ml);
      g.quadraticCurveTo(hx + 0.6, hy + ml * 0.5, hx + 0.7, hy);
    }
    g.fillStyle = '#4a9a2a';
    g.fill();
    runes(
      g,
      () => {
        g.beginPath();
        const cx = 53 + sd * 31;
        g.moveTo(cx - 2, 79);
        g.lineTo(cx, 84);
        g.lineTo(cx + 2, 79);
        g.moveTo(cx, 84);
        g.lineTo(cx, 86);
      },
      pulse,
      0.7,
    );
  }
  // the big rune carved on the chest: a ring and a stag's-tine sigil
  runes(
    g,
    () => {
      g.beginPath();
      g.arc(53.4, 94, 5.6, 0, TAU);
      g.moveTo(53.4, 99.6);
      g.lineTo(53.4, 89.6);
      g.moveTo(53.4, 93);
      g.lineTo(49.4, 89.4);
      g.moveTo(53.4, 93);
      g.lineTo(57.4, 89.4);
      g.moveTo(53.4, 96.4);
      g.lineTo(50.4, 94.6);
      g.moveTo(53.4, 96.4);
      g.lineTo(56.4, 94.6);
    },
    pulse,
    0.8,
  );
  glow(g, 53.4, 94, 12, 'rgba(90,255,150,0.9)', 0.35 * pulse);
}

/** A crown of leaves round the beanie: tall leaves standing up, a wreath along the cuff (head space). */
function leafCrown(g: G): void {
  const T = bustTime();
  const { x, y, r } = HAL;
  const cuffTop = (u: number): number => y - (0.62 + 0.18 * (1 - u * u)) * r;
  // the tall leaves, longest in the middle, swaying a little
  const tall = (): void => {
    g.beginPath();
    for (let i = 0; i < 9; i++) {
      const u = (i / 8) * 2 - 1;
      const bx = x + u * 0.98 * r;
      const by = cuffTop(u) + 1.2;
      const len = (0.62 - 0.3 * Math.abs(u)) * r;
      const a = -Math.PI / 2 + u * 0.55 + (T ? 0.04 * wave(1.8, i) : 0);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const w = 2.6 - Math.abs(u);
      const tx = bx + c * len;
      const ty = by + s * len;
      g.moveTo(bx, by);
      g.quadraticCurveTo(bx + c * len * 0.5 - s * w, by + s * len * 0.5 + c * w, tx, ty);
      g.quadraticCurveTo(bx + c * len * 0.5 + s * w, by + s * len * 0.5 - c * w, bx, by);
    }
  };
  tall();
  g.fillStyle = lin(g, 0, y - 1.5 * r, 0, y - 0.6 * r, [
    [0, '#d8ff8a'],
    [0.5, '#6ad04a'],
    [1, '#1e6a24'],
  ]);
  g.fill();
  g.strokeStyle = '#0e2a0a';
  g.lineWidth = 0.55;
  g.lineJoin = 'round';
  g.stroke();
  // the wreath along the cuff: small leaves both ways
  g.beginPath();
  for (let i = 0; i <= 12; i++) {
    const u = (i / 12) * 2 - 1;
    const lx = x + u * 1.08 * r;
    const ly = y - (0.4 + 0.36 * (1 - u * u)) * r;
    const a = u * 0.5 + (i % 2 ? 0.9 : -0.9);
    const c = Math.cos(a);
    const s = Math.sin(a);
    g.moveTo(lx - c * 3.2, ly - s * 3.2);
    g.quadraticCurveTo(lx - s * 1.9, ly + c * 1.9, lx + c * 3.2, ly + s * 3.2);
    g.quadraticCurveTo(lx + s * 1.9, ly - c * 1.9, lx - c * 3.2, ly - s * 3.2);
  }
  g.fillStyle = lin(g, 0, y - r, 0, y - 0.3 * r, [
    [0, '#a8ec6a'],
    [1, '#2a7a2a'],
  ]);
  g.fill();
  g.strokeStyle = '#0e2a0a';
  g.lineWidth = 0.5;
  g.stroke();
  const pulse = T ? 0.7 + 0.3 * wave(2.4) : 0.8;
  for (const [u, rr] of [
    [-0.56, 1.2],
    [0, 2],
    [0.56, 1.2],
  ] as const) {
    const bx = x + u * 1.04 * r;
    const by = y - (0.5 + 0.36 * (1 - u * u)) * r;
    gem(g, bx, by, rr, '#6aff9a', { setting: u ? null : GOLD, glow: (u ? 0.6 : 0.9) * pulse });
  }
}

/** The jade axe: runes down its blade and a green glow (in the blade's units). */
function jadeAxe(g: G): void {
  const T = bustTime();
  const pulse = T ? 0.7 + 0.3 * wave(2.1, 1) : 0.8;
  inAxeHead(g, () => {
    glow(g, -8, 0, 22, 'rgba(90,255,150,0.9)', 0.5 * pulse);
    runes(
      g,
      () => {
        g.beginPath();
        g.moveTo(-6, -6);
        g.lineTo(-9, 0);
        g.lineTo(-6, 6);
        g.moveTo(-10.6, -4);
        g.lineTo(-10.6, 4);
        g.moveTo(-3, -2.4);
        g.lineTo(-3, 2.4);
        g.moveTo(-3, 0);
        g.lineTo(-0.6, -2);
      },
      pulse,
      0.7,
    );
  });
}

const halForest: OutfitArt = {
  bust: {
    recolor: hueRemap([
      // the plaid sleeve and collar to forest green; beanie, chips and motes to leaf green
      { hue: [3, 9], sat: [0.5, 1], to: 118, s: 0.8, l: -0.08 },
      { hue: [20, 24], sat: [0.95, 1], to: 110, l: -0.04 },
      { hue: [35.2, 52], sat: [0.4, 1], to: 80, s: 0.62, l: -0.15 },
      { hue: [28.5, 33.5], sat: [0.6, 1], to: 125, l: -0.02 },
      // the axe's steel to glowing jade
      { hue: [205, 235], sat: [0.08, 0.5], to: 150, sAdd: 0.35, l: 0.02 },
      { hue: [200, 215], sat: [0.9, 1], to: 140 },
    ]),
    back: ['#4ad890', '#020c06', 'dust', true],
    behind(g) {
      forestTrunks(g);
      spiritStag(g);
      fxAt(g, forestAura, 54, 52, 48);
    },
    dress(g) {
      woodArmour(g);
    },
    front(g) {
      onHead(g, HAL, 1, () => leafCrown(g));
      jadeAxe(g);
      fxAt(g, forestSparks, 54, 52, 48);
    },
  },
  aura: forestAura,
  sparks: forestSparks,
  bare: true,
  hat(g, t) {
    // a mossy wooden helm, antlers branching from it, a glowing seed on the brow
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(1 + sd * 6, -64);
      g.lineTo(1 + sd * 10, -73);
      g.lineTo(1 + sd * 14.5, -78);
      g.moveTo(1 + sd * 10, -73);
      g.lineTo(1 + sd * 7.4, -79);
      g.moveTo(1 + sd * 8, -69);
      g.lineTo(1 + sd * 13.6, -69.6);
      g.lineCap = 'round';
      g.strokeStyle = BINK;
      g.lineWidth = 3.4;
      g.stroke();
      g.strokeStyle = '#e8d4a8';
      g.lineWidth = 1.6;
      g.stroke();
    }
    g.beginPath();
    g.moveTo(-9.4, -58.6);
    g.bezierCurveTo(-9.6, -66, -4, -69.6, 1.2, -69.8);
    g.bezierCurveTo(6.4, -69.6, 11.8, -66, 11.6, -58.6);
    g.closePath();
    fo(g, '#9a6634', 1.2);
    g.beginPath();
    for (const [mx, my, mr] of [
      [-6, -64, 2.4],
      [-1.6, -67.6, 2.8],
      [3.6, -67.8, 2.6],
      [8, -64.4, 2.2],
    ] as const) {
      g.moveTo(mx + mr, my);
      g.arc(mx, my, mr, 0, TAU);
    }
    g.fillStyle = '#5aaa34';
    g.fill();
    const p = 0.7 + 0.3 * Math.sin(t * 2.4);
    fxGlow(g, 6, -60.4, 5 * p, 'rgba(90,255,150,0.9)', 0.9);
    dot(g, 6, -60.4, 1.3, '#d8ffe0');
  },
};

/** Forest Guardian Hal: a green glow, leaves drifting down and fireflies (the far ones). */
function forestAura(g: Ctx2D, o: FxO): void {
  fxGlow(g, 0, 0, o.R * 1.1, 'rgba(90,240,140,0.75)', 0.38 + 0.12 * Math.sin(o.t * 1.7 + o.ph));
  forestMotes(g, o, false);
}

function forestSparks(g: Ctx2D, o: FxO): void {
  forestMotes(g, o, true);
}

/** Leaves turning as they fall and fireflies blinking about, half behind and half in front. */
function forestMotes(g: Ctx2D, { t, R, hi, ph }: FxO, front: boolean): void {
  const cols = ['#8ae04a', '#4ab83a', '#d8e04a', '#2a8a3a'];
  const nl = hi ? 6 : 3;
  for (let k = 0; k < nl; k++) {
    if (k % 2 === (front ? 0 : 1)) continue;
    const u = loop(t + ph, 4.4 + (k % 3) * 0.9, hash(k + 150));
    const x = (hash(k + 151) - 0.5) * R * 1.9 + Math.sin(t * 1.2 + k) * R * 0.12;
    const y = -R * 1.05 + u * R * 2.1;
    const s = R * (hi ? 0.05 : 0.08);
    const flip = Math.sin(t * 2.3 + k);
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 6);
    g.translate(x, y);
    g.rotate(t * (0.9 + (k % 3) * 0.4) + k);
    g.scale(1, 0.35 + 0.65 * Math.abs(flip));
    g.beginPath();
    g.moveTo(-s, 0);
    g.quadraticCurveTo(0, -s * 0.8, s, 0);
    g.quadraticCurveTo(0, s * 0.8, -s, 0);
    g.fillStyle = cols[k % 4]!;
    g.fill();
    g.restore();
  }
  const nf = hi ? 8 : 5;
  for (let k = 0; k < nf; k++) {
    if (k % 2 === (front ? 1 : 0)) continue;
    const a = t * (0.5 + 0.2 * hash(k + 160)) + hash(k + 161) * TAU + ph;
    const x = Math.cos(a) * R * (0.5 + 0.5 * hash(k + 162)) + Math.sin(t * 1.7 + k) * R * 0.06;
    const y = Math.sin(a * 1.3) * R * 0.7 - R * 0.1;
    const tw = 0.5 + 0.5 * Math.sin(t * (2 + (k % 3)) + k * 1.9);
    if (tw < 0.15) continue;
    fxGlow(g, x, y, R * 0.1 * tw, 'rgba(170,255,120,0.95)', 0.8);
    dot(g, x, y, R * (hi ? 0.012 : 0.02), '#f4ffd0');
  }
}

// ================================================================== the pack

// ================================================================== Finn

/** Finn's scarf wrap round his neck (finnScarf), for pins on it. */
const FINN_PIN = { x: 51.4, y: 72.6 } as const;

/** Paint in the frame of one of Finn's cap's ear flaps (aviatorCap), side `sd`. */
function inFinnFlap(g: G, sd: -1 | 1, paint: () => void): void {
  const T = bustTime();
  const { x, y, r } = FINN;
  const sw = T ? 0.05 * wave(2.6, sd) : 0;
  g.save();
  g.translate(x + sd * 1.02 * r, y - 0.15 * r);
  g.rotate(sd * 0.08 + sw);
  paint();
  g.restore();
}

/** The cap's ear flap outline in its frame (aviatorCap), a touch larger to cover it. */
function finnFlapPath(g: G): void {
  const r = FINN.r;
  g.beginPath();
  g.moveTo(-0.27 * r, -0.02 * r);
  g.bezierCurveTo(-0.31 * r, 0.4 * r, -0.29 * r, 0.72 * r, -0.13 * r, 0.96 * r);
  g.quadraticCurveTo(0.04 * r, 1.05 * r, 0.22 * r, 0.94 * r);
  g.bezierCurveTo(0.33 * r, 0.68 * r, 0.33 * r, 0.36 * r, 0.27 * r, -0.02 * r);
  g.closePath();
}

/** The pouch of Finn's slingshot this frame (finnSlingshot), where the shot sits. */
function finnPouch(): [number, number] {
  const T = bustTime();
  const pull = T ? 0.6 * wave(1.7) : 0;
  return [SLING.px - pull + 2.8, SLING.py + pull * 0.3 - 3.6];
}

// ------------------------------------------------------------------ Sunny Day Finn (rare)

/** A sunflower of radius `s` at (x, y): two rings of petals round a seeded brown heart. */
function sunflower(g: G, x: number, y: number, s: number, rot = 0): void {
  for (const [k, col, line] of [
    [0, '#f4a21a', '#8a4a08'],
    [1, '#ffd23a', '#a86a08'],
  ] as const) {
    g.beginPath();
    for (let i = 0; i < 11; i++) {
      const a = rot + ((i + k * 0.5) / 11) * TAU;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const r0 = s * 0.42;
      const r1 = s * (k ? 0.98 : 1.06);
      const w = s * 0.17;
      g.moveTo(x + c * r0 - sn * w, y + sn * r0 + c * w);
      g.quadraticCurveTo(
        x + c * r1 * 0.75 - sn * w * 1.3,
        y + sn * r1 * 0.75 + c * w * 1.3,
        x + c * r1,
        y + sn * r1,
      );
      g.quadraticCurveTo(
        x + c * r1 * 0.75 + sn * w * 1.3,
        y + sn * r1 * 0.75 - c * w * 1.3,
        x + c * r0 + sn * w,
        y + sn * r0 - c * w,
      );
      g.closePath();
    }
    g.fillStyle = col;
    g.fill();
    g.strokeStyle = line;
    g.lineWidth = 0.4;
    g.stroke();
  }
  ellipse(g, x, y, s * 0.46, s * 0.46);
  g.fillStyle = rad(g, x - s * 0.1, y - s * 0.1, s * 0.5, [
    [0, '#a8642a'],
    [0.6, '#6a3410'],
    [1, '#3a1a06'],
  ]);
  g.fill();
  g.strokeStyle = '#2a1004';
  g.lineWidth = 0.5;
  g.stroke();
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const rr = s * 0.32 * Math.sqrt((i + 0.5) / 7);
    g.moveTo(x + Math.cos(a) * rr + 0.35, y + Math.sin(a) * rr);
    g.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, 0.35, 0, TAU);
  }
  g.fillStyle = 'rgba(255,214,120,0.75)';
  g.fill();
}

const finnSunny: OutfitArt = {
  bust: {
    recolor: hueRemap([
      // the scarf sunny yellow, the jacket warm orange, the feather and band golden
      { hue: [196, 200], to: 46, s: 1.15, l: 0.04 },
      { hue: [200.5, 203.4], sat: [0.08, 0.5], to: 24, sAdd: 0.48, l: 0.13 },
      { hue: [200, 210], sat: [0.95, 1], to: 44 },
      { hue: [212, 216], sat: [0.7, 1], to: 20 },
      { hue: [5, 18], sat: [0.7, 1], to: 30, l: 0.05 },
    ]),
    back: ['#ffcc4a', '#5a2206', 'light', false],
    front(g) {
      const T = bustTime();
      sunflower(g, FINN_PIN.x, FINN_PIN.y, 4.8, T ? 0.05 * wave(1.6) : 0);
      glint(g, FINN_PIN.x + 1.6, FINN_PIN.y - 2.4, 4, 4.6, 1.1);
      fxAt(g, sunnyPetals, 50, 52, 48);
    },
  },
  sparks: sunnyPetals,
  hat(g, t) {
    // a sunflower tucked into the cap's side
    const sw = Math.sin(t * 2.2) * 0.12;
    g.save();
    g.translate(9.6, -62);
    g.rotate(sw);
    g.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      g.moveTo(Math.cos(a) * 3.4 + 1, Math.sin(a) * 3.4);
      g.ellipse(Math.cos(a) * 2.4, Math.sin(a) * 2.4, 1.6, 0.9, a, 0, TAU);
    }
    fo(g, '#ffd23a', 0.6);
    dot(g, 0, 0, 1.6, '#6a3410');
    g.restore();
  },
};

/** Sunny Day Finn: sunflower petals twirling down through the light. */
function sunnyPetals(g: Ctx2D, { t, R, hi, ph }: FxO): void {
  const n = hi ? 5 : 3;
  for (let k = 0; k < n; k++) {
    const u = loop(t + ph, 4.8 + (k % 3) * 1.2, hash(k + 200));
    const x = (hash(k + 201) - 0.5) * R * 1.9 + Math.sin(t * 1.4 + k * 2) * R * 0.1;
    const y = -R * 1.02 + u * R * 2.05;
    const s = R * (hi ? 0.04 : 0.065);
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 4, u * 6);
    g.translate(x, y);
    g.rotate(t * (1.1 + (k % 3) * 0.4) + k);
    g.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * 2.1 + k)));
    g.beginPath();
    g.moveTo(-s * 1.5, 0);
    g.quadraticCurveTo(0, -s * 0.8, s * 1.5, 0);
    g.quadraticCurveTo(0, s * 0.8, -s * 1.5, 0);
    g.fillStyle = k % 2 ? '#ffd23a' : '#f4a21a';
    g.fill();
    g.restore();
  }
}

// ------------------------------------------------------------------ Sky Pirate Finn (epic)

/** A pirate bandana over Finn's cap, knotted at the back, brass goggles on it (head space). */
function skyBandana(g: G): void {
  const T = bustTime();
  const { x, y, r } = FINN;
  // the knot's tails streaming back in the wind
  const fl = T ? Math.sin(T * 6.2) : 0;
  const fl2 = T ? Math.sin(T * 7.3 + 1) : 0;
  const kx = x - 1.08 * r;
  const ky = y - 0.42 * r;
  g.beginPath();
  g.moveTo(kx, ky - 1.6);
  g.bezierCurveTo(kx - 5, ky - 3 + fl, kx - 9, ky - 1 + fl * 1.6, kx - 13.6, ky + 1.4 + fl * 2.4);
  g.lineTo(kx - 12, ky + 4.4 + fl * 2.2);
  g.bezierCurveTo(kx - 8, ky + 3 + fl, kx - 4, ky + 2.4, kx, ky + 1.6);
  g.closePath();
  g.moveTo(kx, ky + 1);
  g.bezierCurveTo(kx - 3.6, ky + 3 + fl2, kx - 6.4, ky + 6 + fl2 * 1.4, kx - 10, ky + 9.4 + fl2 * 2);
  g.lineTo(kx - 7.4, ky + 10.4 + fl2 * 1.8);
  g.bezierCurveTo(kx - 4.6, ky + 7 + fl2, kx - 2, ky + 4.6, kx + 0.8, ky + 3.2);
  g.closePath();
  g.fillStyle = lin(g, kx - 12, ky, kx, ky + 6, [
    [0, '#3a3448'],
    [1, '#141018'],
  ]);
  g.fill();
  g.strokeStyle = '#000000';
  g.lineWidth = LW.inner;
  g.lineJoin = 'round';
  g.stroke();
  // the cloth over the cap
  const cloth = (): void => {
    g.beginPath();
    g.moveTo(x - 1.2 * r, y + 0.1 * r);
    g.bezierCurveTo(x - 1.32 * r, y - 1.0 * r, x - 0.7 * r, y - 1.44 * r, x + 0.02 * r, y - 1.44 * r);
    g.bezierCurveTo(x + 0.72 * r, y - 1.44 * r, x + 1.3 * r, y - 1.0 * r, x + 1.2 * r, y + 0.1 * r);
    g.bezierCurveTo(x + 1.0 * r, y - 0.2 * r, x + 0.6 * r, y - 0.42 * r, x, y - 0.4 * r);
    g.bezierCurveTo(x - 0.6 * r, y - 0.42 * r, x - 1.0 * r, y - 0.2 * r, x - 1.2 * r, y + 0.1 * r);
    g.closePath();
  };
  cloth();
  g.fillStyle = lin(g, x - r, y - 1.4 * r, x + r, y, [
    [0, '#4a4460'],
    [0.5, '#24202e'],
    [1, '#0c0a10'],
  ]);
  g.fill();
  g.strokeStyle = '#000000';
  g.lineWidth = LW.sil;
  g.stroke();
  // white polka dots and the folds
  g.beginPath();
  for (const [u, v] of [
    [-0.8, -0.5],
    [-0.42, -0.9],
    [0.05, -1.18],
    [0.5, -0.92],
    [0.86, -0.5],
    [-0.12, -0.66],
    [0.32, -0.56],
    [-0.62, -0.18],
    [0.7, -0.14],
  ] as const) {
    g.moveTo(x + u * r + 0.75, y + v * r);
    g.arc(x + u * r, y + v * r, 0.75, 0, TAU);
  }
  g.fillStyle = '#f6f2ea';
  g.fill();
  g.beginPath();
  g.moveTo(x - 0.9 * r, y - 0.3 * r);
  g.quadraticCurveTo(x - 0.5 * r, y - 0.62 * r, x - 0.2 * r, y - 1.1 * r);
  g.moveTo(x + 0.8 * r, y - 0.34 * r);
  g.quadraticCurveTo(x + 0.6 * r, y - 0.8 * r, x + 0.3 * r, y - 1.2 * r);
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 0.6;
  g.stroke();
  rimEdge(g, cloth, 0.55, 1.2);
  // the knot
  ellipse(g, kx + 0.4, ky + 0.6, 2.4, 2.8, 0.3);
  g.fillStyle = '#2a2434';
  g.fill();
  g.strokeStyle = '#000000';
  g.lineWidth = LW.inner;
  g.stroke();
  // the goggles: a strap and two brass-rimmed amber lenses
  const gy = y - 0.86 * r;
  g.beginPath();
  g.moveTo(x - 1.18 * r, gy + 0.3 * r);
  g.quadraticCurveTo(x, gy - 0.26 * r, x + 1.18 * r, gy + 0.3 * r);
  g.strokeStyle = '#1a0e06';
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = '#6a3a1a';
  g.lineWidth = 2;
  g.stroke();
  for (const sd of [-1, 1] as const) {
    const lx = x + sd * 0.4 * r;
    ellipse(g, lx, gy, 0.34 * r, 0.3 * r);
    g.fillStyle = metalFill(g, lx - 4, gy - 4, lx + 4, gy + 4);
    g.fill();
    g.strokeStyle = GOLD.line;
    g.lineWidth = LW.inner;
    g.stroke();
    ellipse(g, lx, gy, 0.24 * r, 0.21 * r);
    g.fillStyle = lin(g, 0, gy - 3.4, 0, gy + 3.4, [
      [0, '#6a2a08'],
      [0.5, '#ff9a2a'],
      [1, '#ffe8a0'],
    ]);
    g.fill();
  }
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    const lx = x + sd * 0.4 * r;
    g.moveTo(lx - 0.16 * r, gy + 0.02 * r);
    g.lineTo(lx - 0.03 * r, gy - 0.14 * r);
    g.lineTo(lx + 0.03 * r, gy - 0.09 * r);
    g.lineTo(lx - 0.1 * r, gy + 0.07 * r);
    g.closePath();
  }
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill();
  glint(g, x + 0.5 * r, gy - 0.12 * r, 5, 4.4, 2.1);
}

/** A little sky-pirate tricorn on the owl's head. */
function owlHat(g: G): void {
  const x = 20.5;
  const y = 64 - 10 * 1.05 - 5.4;
  g.beginPath();
  g.moveTo(x - 7, y + 1.4);
  g.quadraticCurveTo(x - 6, y - 4.4, x, y - 4.6);
  g.quadraticCurveTo(x + 6, y - 4.4, x + 7, y + 1.4);
  g.quadraticCurveTo(x, y + 3.6, x - 7, y + 1.4);
  g.closePath();
  g.fillStyle = lin(g, x, y - 5, x, y + 3, [
    [0, '#4a4460'],
    [1, '#141018'],
  ]);
  g.fill();
  g.strokeStyle = '#000000';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(x - 6.4, y + 0.9);
  g.quadraticCurveTo(x, y - 1.2, x + 6.4, y + 0.9);
  g.strokeStyle = GOLD.base;
  g.lineWidth = 0.7;
  g.stroke();
  ellipse(g, x, y - 1.6, 1, 1);
  g.fillStyle = '#f6f2ea';
  g.fill();
}

/** A little airship cruising up in the corner: a striped envelope, a hull, a spinning propeller. */
function airship(g: G, x: number, y: number, s: number): void {
  const T = bustTime();
  g.save();
  g.translate(x + (T ? 1.6 * wave(0.4) : 0), y + (T ? 1.2 * wave(0.9, 1) : 0));
  g.rotate(T ? 0.03 * wave(0.9) : 0);
  g.scale(s, s);
  // rigging lines
  g.beginPath();
  for (const dx of [-7, -2, 3, 8]) {
    g.moveTo(dx, 4);
    g.lineTo(dx * 0.7, 10.6);
  }
  g.strokeStyle = 'rgba(40,30,30,0.8)';
  g.lineWidth = 0.4;
  g.stroke();
  // the envelope
  const env = (): void => {
    g.beginPath();
    g.ellipse(0, 0, 16, 6.6, 0, 0, TAU);
  };
  env();
  g.fillStyle = lin(g, 0, -6.6, 0, 6.6, [
    [0, '#ff8a6a'],
    [0.45, '#e0302a'],
    [1, '#7a0e12'],
  ]);
  g.fill();
  g.save();
  env();
  g.clip();
  g.beginPath();
  for (const sx of [-9, -3, 3, 9]) {
    g.moveTo(sx - 1.4, -7);
    g.quadraticCurveTo(sx * 1.25 - 1.4, 0, sx - 1.4, 7);
    g.lineTo(sx + 1.4, 7);
    g.quadraticCurveTo(sx * 1.25 + 1.4, 0, sx + 1.4, -7);
    g.closePath();
  }
  g.fillStyle = 'rgba(255,244,228,0.92)';
  g.fill();
  g.restore();
  env();
  g.strokeStyle = '#2a0808';
  g.lineWidth = 0.7;
  g.stroke();
  ellipse(g, -4, -3.2, 6, 1.6, -0.06);
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.fill();
  // tail fins
  g.beginPath();
  g.moveTo(13.6, -1);
  g.lineTo(19.6, -6);
  g.lineTo(18.4, 0);
  g.lineTo(19.6, 5.4);
  g.lineTo(13.6, 1.4);
  g.closePath();
  g.fillStyle = '#3a3448';
  g.fill();
  g.strokeStyle = '#120c14';
  g.lineWidth = 0.5;
  g.stroke();
  // the hull
  g.beginPath();
  g.moveTo(-8, 10.4);
  g.lineTo(8.6, 10.4);
  g.quadraticCurveTo(8, 14, 4, 14.4);
  g.lineTo(-5, 14.4);
  g.quadraticCurveTo(-8.6, 13.6, -8, 10.4);
  g.closePath();
  g.fillStyle = lin(g, 0, 10, 0, 14.4, [
    [0, '#c88a4a'],
    [1, '#5a3010'],
  ]);
  g.fill();
  g.strokeStyle = '#2a1408';
  g.stroke();
  g.beginPath();
  g.moveTo(-7.4, 12.2);
  g.lineTo(8, 12.2);
  g.strokeStyle = GOLD.base;
  g.lineWidth = 0.5;
  g.stroke();
  // the propeller at the stern, spinning
  const sp = T ? Math.abs(Math.cos(T * 18)) : 0.8;
  ellipse(g, -9.4, 12.2, 0.6, 3 * sp + 0.4);
  g.fillStyle = '#d8d0c0';
  g.fill();
  g.restore();
}

/** Puffy clouds drifting slowly at the bottom of the card (behind the figure). */
function skyClouds(g: G): void {
  const T = bustTime();
  g.beginPath();
  for (const [cx, cy, s, sp] of [
    [8, 86, 1.2, 0.5],
    [92, 90, 1.3, 0.4],
    [78, 30, 0.8, 0.6],
    [10, 40, 0.7, 0.7],
  ] as const) {
    const x = cx + (T ? 2.4 * wave(0.25 * sp, cx) : 0);
    for (const [dx, dy, r] of [
      [-8, 2, 5],
      [-2, -2, 7],
      [6, 0, 5.6],
      [12, 3, 4],
      [-13, 4, 3.4],
    ] as const) {
      g.moveTo(x + dx * s + r * s, cy + dy * s);
      g.arc(x + dx * s, cy + dy * s, r * s, 0, TAU);
    }
  }
  g.fillStyle = lin(g, 0, 20, 0, 100, [
    [0, 'rgba(255,255,255,0.92)'],
    [1, 'rgba(214,232,255,0.88)'],
  ]);
  g.fill();
}

const finnSkyPirate: OutfitArt = {
  bust: {
    recolor: hueRemap([
      // a red coat's sleeves, a cream silk scarf, a sunset glow, the snow turned to light
      { hue: [200.5, 203.4], sat: [0.08, 0.5], to: 356, sAdd: 0.5, l: 0.1 },
      { hue: [196, 200], to: 40, s: 0.42, l: 0.2 },
      { hue: [200, 204], sat: [0.95, 1], to: 32 },
      { hue: [205, 210], sat: [0.95, 1], to: 44, s: 0.5 },
      { hue: [212, 216], sat: [0.7, 1], to: 350 },
    ]),
    back: ['#8ad4ff', '#173a78', 'light', false],
    behind(g) {
      fxAt(g, cloudAura, 48, 54, 46);
      skyClouds(g);
      airship(g, 76, 14, 1);
    },
    dress(g) {
      const b = FINN_BODY;
      // the red frock coat
      bodyPath(g, b);
      g.fillStyle = lin(g, 16, 70, 80, 104, [
        [0, '#ff6a5a'],
        [0.45, '#d0242a'],
        [1, '#5a0810'],
      ]);
      g.fill();
      g.strokeStyle = '#2a0408';
      g.lineWidth = LW.sil;
      g.stroke();
      rimLight(g, () => bodyPath(g, b), 0.6);
      // a cream waistcoat in the opening, its gold buttons
      g.beginPath();
      g.moveTo(41, 72);
      g.lineTo(56, 72);
      g.lineTo(53, 104);
      g.lineTo(44, 104);
      g.closePath();
      g.fillStyle = lin(g, 41, 72, 56, 104, [
        [0, '#fff8ea'],
        [1, '#c8b494'],
      ]);
      g.fill();
      g.strokeStyle = '#4a3420';
      g.lineWidth = LW.inner;
      g.stroke();
      for (const by of [84, 90.4, 96.8]) gem(g, 48.6, by, 1.1, '#ffd060', { setting: GOLD, glow: 0 });
      // black lapels, gold-edged
      for (const sd of [-1, 1] as const) {
        const lapel = (): void => {
          g.beginPath();
          if (sd < 0) {
            g.moveTo(40.6, 71.6);
            g.lineTo(44.6, 100);
            g.lineTo(37.4, 86);
            g.lineTo(31.4, 77.6);
          } else {
            g.moveTo(56.6, 71.6);
            g.lineTo(53, 100);
            g.lineTo(59.6, 85);
            g.lineTo(64, 76.4);
          }
          g.closePath();
        };
        lapel();
        g.fillStyle = lin(g, 48 + sd * 12, 72, 48 + sd * 4, 100, [
          [0, '#4a4460'],
          [1, '#0e0c14'],
        ]);
        g.fill();
        goldEdge(g, lapel, 0.9);
      }
      // a brass-buckled belt across his chest
      rodPath(
        g,
        () => {
          g.beginPath();
          g.moveTo(26, 82);
          g.lineTo(70, 100);
        },
        3.4,
        lin(g, 26, 82, 70, 100, [
          [0, '#9a6a3a'],
          [1, '#4a2a12'],
        ]),
        '#2a1608',
        'rgba(255,214,170,0.45)',
      );
      goldEdge(g, () => {
        g.beginPath();
        g.rect(35.4, 84.2, 4.6, 4.2);
      });
    },
    front(g) {
      onHead(g, FINN, 1, () => skyBandana(g));
      owlHat(g);
      fxAt(g, cloudSparks, 48, 54, 46);
    },
  },
  aura: cloudAura,
  sparks: cloudSparks,
  bare: true,
  hat(g, t) {
    // a black polka-dot bandana, its tails flying, brass goggles with amber lenses
    const fl = Math.sin(t * 6.2) * 1.4;
    g.beginPath();
    g.moveTo(-8.6, -62);
    g.quadraticCurveTo(-13, -62 + fl, -16, -58 + fl);
    g.lineTo(-14.4, -56 + fl);
    g.quadraticCurveTo(-11.6, -59, -8.4, -59.4);
    g.closePath();
    fo(g, '#24202e', 0.8);
    g.beginPath();
    g.moveTo(-9.2, -58.4);
    g.bezierCurveTo(-9.8, -66, -4, -69.6, 1.4, -69.6);
    g.bezierCurveTo(6.8, -69.6, 11.8, -66, 11.4, -58.4);
    g.quadraticCurveTo(1, -61.6, -9.2, -58.4);
    g.closePath();
    fo(g, '#24202e', 1.1);
    for (const [dx, dy] of [
      [-4.6, -64.6],
      [0.6, -67.2],
      [6, -65],
    ] as const)
      dot(g, dx, dy, 0.8, '#f6f2ea');
    g.strokeStyle = '#6a3a1a';
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(-9, -61.6);
    g.quadraticCurveTo(1, -64.4, 11.4, -61.6);
    g.stroke();
    for (const lx of [3.4, 8.6]) {
      g.beginPath();
      g.arc(lx, -62.6, 2.3, 0, TAU);
      fo(g, '#ffcf5a', 0.8);
      dot(g, lx, -62.6, 1.4, '#ff9a2a');
    }
  },
};

/** One fluffy cloud puff (three discs) of radius `r`. */
function puff(g: Ctx2D, x: number, y: number, r: number): void {
  g.moveTo(x + r, y);
  g.arc(x, y, r, 0, TAU);
  g.moveTo(x - r * 0.4, y + r * 0.2);
  g.arc(x - r * 0.9, y + r * 0.25, r * 0.7, 0, TAU);
  g.moveTo(x + r * 1.6, y + r * 0.25);
  g.arc(x + r * 0.9, y + r * 0.25, r * 0.7, 0, TAU);
}

/** Cloud puffs drifting past the figure, the far or near ones. */
function cloudPuffs(g: Ctx2D, { t, R, hi, ph }: FxO, front: boolean): void {
  const n = hi ? 4 : 4;
  g.beginPath();
  for (let k = 0; k < n; k++) {
    if (k % 2 === (front ? 0 : 1)) continue;
    const u = loop(t + ph, 7 + k * 1.3, hash(k + 220));
    const x = R * (1.3 - u * 2.6);
    const y = (hash(k + 221) - 0.2) * R * (hi ? 1.4 : 1.1) + Math.sin(t * 0.9 + k) * R * 0.03;
    puff(g, x, y, R * (hi ? 0.09 : 0.13) * (0.8 + 0.4 * hash(k + 222)));
  }
  g.fillStyle = 'rgba(255,255,255,0.88)';
  g.fill();
}

/** Sky Pirate Finn: a warm sky glow and clouds drifting past behind. */
function cloudAura(g: Ctx2D, o: FxO): void {
  fxGlow(g, 0, -o.R * 0.1, o.R * 1.05, 'rgba(255,200,140,0.75)', 0.3 + 0.08 * Math.sin(o.t * 1.5 + o.ph));
  cloudPuffs(g, o, false);
}

/** Sky Pirate Finn: clouds drifting past in front, and a gust now and then. */
function cloudSparks(g: Ctx2D, o: FxO): void {
  cloudPuffs(g, o, true);
  const { t, R, ph } = o;
  if (!t) return;
  const u = loop(t + ph, 2.8, 0.2);
  g.save();
  g.globalAlpha *= 0.65 * Math.sin(u * Math.PI);
  g.strokeStyle = '#ffffff';
  g.lineWidth = R * 0.025;
  g.lineCap = 'round';
  const x = R * (1.1 - u * 2.2);
  g.beginPath();
  g.moveTo(x, R * 0.35);
  g.bezierCurveTo(x - R * 0.15, R * 0.3, x - R * 0.3, R * 0.4, x - R * 0.5, R * 0.33);
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ Starlight Scout Finn (legendary)

/** The cosmic cape billowing out behind him, a nebula sewn with stars, its high collar framing his head. */
function cosmicCape(g: G): void {
  const T = bustTime();
  const w1 = T ? 2.4 * wave(1.4) : 0;
  const w2 = T ? 2.4 * wave(1.4, 1.6) : 0;
  const cape = (): void => {
    g.beginPath();
    g.moveTo(34, 70);
    g.bezierCurveTo(30, 64, 24, 56, 18, 47);
    g.bezierCurveTo(12, 60, 4, 72, -2 + w1, 84);
    g.lineTo(-2, 105);
    g.lineTo(102, 105);
    g.lineTo(102 + w2, 82);
    g.bezierCurveTo(92, 70, 82, 58, 75, 44);
    g.bezierCurveTo(70, 54, 64, 62, 58, 70);
    g.closePath();
  };
  cape();
  g.fillStyle = lin(g, 0, 44, 40, 105, [
    [0, '#5a46d0'],
    [0.45, '#22157a'],
    [1, '#0c0634'],
  ]);
  g.fill();
  g.save();
  cape();
  g.clip();
  // nebula clouds in it
  glow(g, 10, 82, 22, 'rgba(255,90,200,0.75)', 0.55);
  glow(g, 90, 74, 20, 'rgba(90,200,255,0.75)', 0.55);
  // stars
  g.beginPath();
  const rr = [0.6, 0.9, 0.5, 1.1, 0.7];
  for (let i = 0; i < 24; i++) {
    const sx = hash(i + 300) * 100;
    const sy = 46 + hash(i + 301) * 58;
    const r = rr[i % 5]! * (T ? 0.7 + 0.3 * Math.sin(T * 3 + i) : 1);
    g.moveTo(sx + r, sy);
    g.arc(sx, sy, r, 0, TAU);
  }
  g.fillStyle = '#fffaf0';
  g.fill();
  g.restore();
  cape();
  g.strokeStyle = '#06041a';
  g.lineWidth = LW.sil;
  g.stroke();
  rimEdge(g, cape, 0.7, 1.6, '#b8a8ff', 0.9, -0.4);
  // gold piping up the collar's edges
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(34, 70);
      g.bezierCurveTo(30, 64, 24, 56, 18, 47);
      g.moveTo(58, 70);
      g.bezierCurveTo(64, 62, 70, 54, 75, 44);
    },
    1.3,
  );
  for (const [px, py] of [
    [18, 47],
    [75, 44],
  ] as const)
    gem(g, px, py, 1.3, '#a08aff', { glow: 0 });
}

/** A slowly turning ring of constellations behind his head. */
function starRing(g: G, x: number, y: number, r: number): void {
  const T = bustTime();
  const rot = T * 0.12;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.translate(x, y);
  g.rotate(rot);
  g.strokeStyle = 'rgba(210,190,255,0.8)';
  g.globalAlpha = 0.75;
  g.lineWidth = 0.7;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.moveTo(r * 0.86, 0);
  g.arc(0, 0, r * 0.86, 0, TAU);
  g.stroke();
  // ticks and twelve star signs round it
  g.beginPath();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU;
    const l = i % 3 ? 0.05 : 0.12;
    g.moveTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86);
    g.lineTo(Math.cos(a) * r * (0.86 + l), Math.sin(a) * r * (0.86 + l));
  }
  g.lineWidth = 0.5;
  g.stroke();
  g.fillStyle = 'rgba(255,240,200,0.95)';
  g.globalAlpha = 1;
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.13;
    starPath(g, Math.cos(a) * r * 0.93, Math.sin(a) * r * 0.93, 1.6, 0.6, 4, a);
  }
  g.fill();
  g.restore();
}

/** Glowing constellation lines through `pts`, a star at each. */
function constellation(g: G, pts: readonly (readonly [number, number])[], a: number, star = 1.6): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.strokeStyle = 'rgba(190,200,255,0.9)';
  g.globalAlpha = 0.35 * a;
  g.lineWidth = 2.2;
  g.stroke();
  g.globalAlpha = 0.9 * a;
  g.lineWidth = 0.6;
  g.strokeStyle = 'rgba(235,240,255,0.95)';
  g.stroke();
  g.restore();
  for (const [px, py] of pts) sparkle(g, px, py, star * 2, '#ffffff', a);
}

/** The star-owl: a constellation drawn through its body in violet, its stars twinkling (bust space). */
function owlStars(g: G, tw: number): void {
  const pts = [
    [15.4, 57.4],
    [19.2, 60.8],
    [22.4, 58],
    [25.6, 61.8],
    [23, 67.6],
    [17.6, 68.6],
    [19.2, 60.8],
  ] as const;
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.strokeStyle = 'rgba(150,130,255,0.5)';
  g.lineWidth = 2;
  g.stroke();
  g.strokeStyle = '#5a3ae8';
  g.lineWidth = 0.6;
  g.stroke();
  g.restore();
  g.beginPath();
  for (const [px, py] of pts.slice(0, 6)) starPath(g, px, py, 1.7 * (0.8 + 0.2 * tw), 0.6, 4, 0);
  g.fillStyle = '#4a2ad8';
  g.fill();
  g.beginPath();
  for (const [px, py] of pts.slice(0, 6)) {
    g.moveTo(px + 0.5, py);
    g.arc(px, py, 0.5, 0, TAU);
  }
  g.fillStyle = '#ffffff';
  g.fill();
  sparkle(g, 22.4, 58, 3.4 * tw, '#ffffff', tw);
}

/** The star cap: a dome of night sky over his cap, a gold star on its brow, its flaps sewn with stars (head space). */
function starCap(g: G): void {
  const T = bustTime();
  const { x, y, r } = FINN;
  const night = (x0: number, y0: number, x1: number, y1: number): CanvasGradient =>
    lin(g, x0, y0, x1, y1, [
      [0, '#6a5ae0'],
      [0.5, '#2a1a7a'],
      [1, '#0c0830'],
    ]);
  for (const sd of [-1, 1] as const)
    inFinnFlap(g, sd, () => {
      finnFlapPath(g);
      g.fillStyle = night(-0.3 * r, 0, 0.3 * r, r);
      g.fill();
      g.strokeStyle = '#06041a';
      g.lineWidth = LW.sil;
      g.stroke();
      g.beginPath();
      for (const [px, py] of [
        [-0.08, 0.3],
        [0.1, 0.55],
        [-0.04, 0.72],
      ] as const) {
        g.moveTo(px * r + 0.5, py * r);
        g.arc(px * r, py * r, 0.5, 0, TAU);
      }
      g.fillStyle = '#fffaf0';
      g.fill();
    });
  const dome = (): void => {
    g.beginPath();
    g.moveTo(x - 1.14 * r, y - 0.08 * r);
    g.bezierCurveTo(x - 1.24 * r, y - 1.02 * r, x - 0.67 * r, y - 1.37 * r, x, y - 1.37 * r);
    g.bezierCurveTo(x + 0.67 * r, y - 1.37 * r, x + 1.24 * r, y - 1.02 * r, x + 1.14 * r, y - 0.08 * r);
    g.quadraticCurveTo(x, y - 1.04 * r, x - 1.14 * r, y - 0.08 * r);
    g.closePath();
  };
  dome();
  g.fillStyle = night(x - r, y - 1.4 * r, x + r, y);
  g.fill();
  g.strokeStyle = '#06041a';
  g.lineWidth = LW.sil;
  g.lineJoin = 'round';
  g.stroke();
  g.save();
  dome();
  g.clip();
  glow(g, x + 0.5 * r, y - 0.9 * r, 0.8 * r, 'rgba(255,100,210,0.75)', 0.55);
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const sx = x + (hash(i + 330) * 2 - 1) * 1.05 * r;
    const sy = y - (0.6 + hash(i + 331) * 0.72) * r;
    const sr = 0.4 + hash(i + 332) * 0.5;
    g.moveTo(sx + sr, sy);
    g.arc(sx, sy, sr, 0, TAU);
  }
  g.fillStyle = '#fffaf0';
  g.fill();
  g.restore();
  rimEdge(g, dome, 0.6, 1.2, '#c8b8ff');
  // gold piping down its seams
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(x + 0.02 * r, y - 1.36 * r);
      g.quadraticCurveTo(x + 0.08 * r, y - 1.0 * r, x + 0.04 * r, y - 0.62 * r);
    },
    0.8,
  );
  // the big gold star on its brow, a crown of little stars circling above
  const sx = x + 0.06 * r;
  const sy = y - 0.92 * r;
  const pulse = T ? 0.8 + 0.2 * wave(2.3) : 0.85;
  glow(g, sx, sy, 12 * pulse, 'rgba(255,230,140,0.95)', 0.7);
  g.beginPath();
  starPath(g, sx, sy, 5.4, 2.3);
  g.fillStyle = metalFill(g, sx - 5, sy - 5, sx + 5, sy + 5);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.6;
  g.stroke();
  gem(g, sx, sy + 0.3, 1.5, '#8a6aff', { setting: null, glow: 0.6 });
  const rot = T * 0.7;
  for (const near of [false, true]) {
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = rot + (i / 5) * TAU;
      if (Math.sin(a) > 0 !== near) continue;
      const s = near ? 2.4 : 1.6;
      starPath(g, x + Math.cos(a) * 1.15 * r, y - 1.42 * r + Math.sin(a) * 0.22 * r, s, s * 0.45);
    }
    g.fillStyle = near ? '#fff4c0' : 'rgba(255,240,190,0.7)';
    g.fill();
  }
}

/** The comet in the pouch, and now and then one streaking away toward the sky. */
function cometShot(g: G): void {
  const T = bustTime();
  const [px, py] = finnPouch();
  const u = T ? cyc(3.4, 0.6) : 1;
  if (u < 0.32) {
    // a comet in flight: head racing up and away, a long tail behind it
    const f = u / 0.32;
    const hx = px + f * 30;
    const hy = py - f * 50;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 1 - f * 0.6;
    g.fillStyle = lin(g, hx, hy, hx - 15, hy + 26, [
      [0, 'rgba(220,240,255,0.95)'],
      [0.4, 'rgba(160,120,255,0.7)'],
      [1, 'rgba(120,60,255,0)'],
    ]);
    g.beginPath();
    g.moveTo(hx + 2.6, hy - 0.6);
    g.lineTo(hx - 15, hy + 26);
    g.lineTo(hx - 2.4, hy + 1.6);
    g.closePath();
    g.fill();
    g.restore();
    glow(g, hx, hy, 10, 'rgba(200,230,255,0.95)', 0.95);
    ellipse(g, hx, hy, 2.4, 2.4);
    g.fillStyle = '#ffffff';
    g.fill();
    sparkle(g, hx, hy, 7, '#ffffff', 1, f * 3);
  }
  // the next comet in the pouch, glowing brighter as it charges
  const c = u < 0.32 ? 0.3 : Math.min(1, (u - 0.32) * 2.5);
  glow(g, px, py, 10 + 4 * c, 'rgba(170,200,255,0.95)', 0.6 + 0.3 * c);
  ellipse(g, px, py, 2.4, 2.4);
  g.fillStyle = rad(g, px - 0.5, py - 0.5, 2.6, [
    [0, '#ffffff'],
    [0.5, '#d8e8ff'],
    [1, '#8a7aff'],
  ]);
  g.fill();
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = lin(g, px, py, px - 9, py + 5, [
    [0, 'rgba(200,220,255,0.9)'],
    [1, 'rgba(140,100,255,0)'],
  ]);
  g.beginPath();
  g.moveTo(px + 0.6, py - 2);
  g.lineTo(px - 9, py + 5);
  g.lineTo(px - 0.6, py + 2.2);
  g.closePath();
  g.fill();
  g.restore();
}

const finnStarlight: OutfitArt = {
  bust: {
    recolor: hueRemap([
      // the jacket deep indigo, the scarf a nebula pink, the owl to starlight lavender
      { hue: [200.5, 203.4], sat: [0.08, 0.5], to: 254, sAdd: 0.38, l: -0.04 },
      { hue: [196, 200], to: 296, s: 1.05, l: 0.02 },
      { hue: [205, 219], sat: [0.08, 0.45], to: 256, sAdd: 0.6, l: -0.03 },
      { hue: [200, 210], sat: [0.95, 1], to: 266 },
      { hue: [212, 216], sat: [0.7, 1], to: 256 },
      // the feather and the sling's band to comet cyan
      { hue: [5, 18], sat: [0.7, 1], to: 188, l: 0.08 },
    ]),
    back: ['#7a5ae8', '#04031a', 'light', true],
    behind(g) {
      fxAt(g, starAura, 48, 50, 48);
      starRing(g, 46, 38, 36);
      cosmicCape(g);
      // the star-owl's own light
      glow(g, 20.5, 61, 21, 'rgba(200,205,255,0.95)', 0.85);
    },
    dress(g) {
      const b = FINN_BODY;
      // the cosmic jacket: indigo, gold stars sewn on, a star clasp at the collar
      bodyPath(g, b);
      g.fillStyle = lin(g, 16, 70, 80, 104, [
        [0, '#6a5ae0'],
        [0.45, '#2a1c86'],
        [1, '#0c0830'],
      ]);
      g.fill();
      g.strokeStyle = '#06041a';
      g.lineWidth = LW.sil;
      g.stroke();
      rimLight(g, () => bodyPath(g, b), 0.6);
      g.beginPath();
      for (const [sx, sy, sr] of [
        [26, 92, 2],
        [36, 84, 1.4],
        [30, 100, 1.5],
        [62, 90, 1.6],
        [58, 99, 2],
      ] as const)
        starPath(g, sx, sy, sr, sr * 0.45);
      g.fillStyle = GOLD.base;
      g.fill();
      goldEdge(
        g,
        () => {
          g.beginPath();
          g.moveTo(47.5, 76);
          g.lineTo(48.5, 104);
        },
        1.2,
      );
    },
    front(g) {
      const T = bustTime();
      const tw = T ? 0.75 + 0.25 * wave(2.6) : 0.85;
      onHead(g, FINN, 1, () => starCap(g));
      owlStars(g, tw);
      // the constellation slingshot and its comet
      const { fx, fy } = SLING;
      constellation(
        g,
        [
          [fx - 6.4, fy - 19],
          [fx - 0.2, fy - 9],
          [fx + 5.2, fy - 18],
        ],
        tw,
        1.5,
      );

      cometShot(g);
      fxAt(g, starSparks, 48, 50, 48);
    },
  },
  aura: starAura,
  sparks: starSparks,
  bare: true,
  hat(g, t) {
    // a cap of night sky, a gold star on its brow, little stars circling it
    g.beginPath();
    g.moveTo(-9.2, -58.4);
    g.bezierCurveTo(-9.8, -66, -4, -69.6, 1.4, -69.6);
    g.bezierCurveTo(6.8, -69.6, 11.8, -66, 11.4, -58.4);
    g.quadraticCurveTo(1, -61.6, -9.2, -58.4);
    g.closePath();
    fo(g, '#2a1c86', 1.1);
    dot(g, -4, -64.4, 0.6, '#fffaf0');
    dot(g, 0.4, -67.4, 0.5, '#fffaf0');
    g.beginPath();
    g.rect(-9.4, -60.4, 21, 2.2);
    fo(g, '#ffcf5a', 0.7);
    g.beginPath();
    starPath(g, 6.6, -64.6, 3.4, 1.5);
    fo(g, '#ffd23a', 0.7);
    for (let i = 0; i < 3; i++) {
      const a = t * 1.4 + (i / 3) * TAU;
      const sx = 1 + Math.cos(a) * 12;
      const sy = -72 + Math.sin(a) * 2.4;
      g.beginPath();
      starPath(g, sx, sy, 1.8, 0.8);
      g.fillStyle = Math.sin(a) > 0 ? '#fff4c0' : 'rgba(255,240,190,0.6)';
      g.fill();
    }
  },
};

/** Starlight Scout Finn: a violet nebula glow and a field of twinkling stars, lines between some. */
function starAura(g: Ctx2D, o: FxO): void {
  const { t, R, hi, ph } = o;
  fxGlow(g, 0, -R * 0.05, R * 1.1, 'rgba(140,110,255,0.8)', 0.42 + 0.12 * Math.sin(t * 1.6 + ph));
  fxGlow(g, -R * 0.5, R * 0.3, R * 0.6, 'rgba(255,90,200,0.75)', 0.25 + 0.08 * Math.sin(t * 1.1 + ph));
  const n = hi ? 10 : 6;
  const pts: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const x = (hash(k + 340) - 0.5) * R * 2;
    const y = (hash(k + 341) - 0.5) * R * 1.9;
    const tw = 0.55 + 0.45 * Math.sin(t * (1.4 + (k % 3) * 0.6) + k * 2.3 + ph);
    pts.push([x, y, tw]);
  }
  g.save();
  g.strokeStyle = 'rgba(200,210,255,0.9)';
  g.globalAlpha *= 0.35;
  g.lineWidth = R * 0.012;
  g.beginPath();
  for (let k = 0; k + 1 < n; k++) {
    const [ax, ay] = pts[k]!;
    const [bx, by] = pts[k + 1]!;
    if (Math.hypot(bx - ax, by - ay) > R * 0.85) continue;
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
  }
  g.stroke();
  g.restore();
  for (const [x, y, tw] of pts) star4(g, x, y, R * (hi ? 0.04 : 0.06) * tw, '#f4f2ff');
}

/** Starlight Scout Finn: comet sparks streaking across, a twinkle here and there. */
function starSparks(g: Ctx2D, { t, R, hi, ph }: FxO): void {
  if (!t) return;
  const n = hi ? 3 : 2;
  for (let k = 0; k < n; k++) {
    const u = loop(t + ph, 2.4 + k * 0.7, hash(k + 350));
    if (u > 0.4) continue;
    const f = u / 0.4;
    const x0 = (hash(k + 351) - 0.2) * R * 1.4;
    const y0 = -R * (0.8 - hash(k + 352) * 0.5);
    const x = x0 - f * R * 0.9;
    const y = y0 + f * R * 0.6;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha *= 1 - f;
    g.strokeStyle = grad(g, x, y, x + R * 0.35, y - R * 0.23, [
      [0, 'rgba(230,240,255,1)'],
      [1, 'rgba(160,120,255,0)'],
    ]);
    g.lineWidth = R * (hi ? 0.022 : 0.035);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + R * 0.35, y - R * 0.23);
    g.stroke();
    g.restore();
    star4(g, x, y, R * (hi ? 0.04 : 0.06), '#ffffff');
  }
  const m = hi ? 4 : 3;
  for (let k = 0; k < m; k++) {
    const tw = Math.max(0, Math.sin(t * (2 + k * 0.4) + k * 2.2 + ph));
    if (tw < 0.1) continue;
    const x = (hash(k + 360) - 0.5) * R * 1.8;
    const y = (hash(k + 361) - 0.5) * R * 1.8;
    star4(g, x, y, R * (hi ? 0.05 : 0.07) * tw, '#fff4c0');
    fxGlow(g, x, y, R * 0.1 * tw, 'rgba(200,180,255,0.9)', 0.6);
  }
}

export const O5 = {
  pip_picnic: pipPicnic,
  pip_pirate: pipPirate,
  pip_feast: pipFeast,
  hal_night: halNight,
  hal_viking: halViking,
  hal_forest: halForest,
  finn_sunny: finnSunny,
  finn_skypirate: finnSkyPirate,
  finn_starlight: finnStarlight,
} satisfies OutfitPack;
