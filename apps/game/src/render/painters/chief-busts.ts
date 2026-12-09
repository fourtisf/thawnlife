/**
 * The Chief's outfits as characters: every outfit is its own hero-style bust, with its own face,
 * hair, headgear, armour, weapon and magic, painted with the hero busts' kit (`hero-art.ts`) so they
 * sit beside the heroes as equals. The legendaries add their animated signature from `skin-art.ts`
 * (wings, ice spires, storm clouds, crystal wings, a sun halo, smoke) behind the figure. Original
 * designs for THAWLINE, in a 100×100 space; `t` is seconds into the idle loop (0 = still).
 */
import type { SkinId } from '@thawline/content';
import { TAU } from '../ctx';
import { tone as shade } from './recolor';
import {
  INK,
  SKIN,
  background,
  beginBust,
  brow,
  bustFlash,
  bustTime,
  cyc,
  ellipse,
  endBust,
  eye,
  fill,
  glowAt,
  hairShadow,
  hand,
  head,
  ink,
  lin,
  metal,
  mouth,
  neck,
  nose,
  rad,
  rimLight,
  rivet,
  shine,
  torso,
  torsoPath,
  twinkle,
  wave,
  type EyeOpts,
  type G,
  type Motif,
  type MouthKind,
} from './hero-art';
import { drawSkinBehind, hasSkinArt } from './skin-art';

type HairKind = 'crop' | 'swept' | 'long' | 'pony' | 'wild' | 'bob' | 'none';
type HatKind =
  'hood' | 'cowl' | 'raven' | 'fang' | 'circlet' | 'wolf' | 'horned' | 'knight' | 'crown' | 'titan' | 'none';
type CrownStyle = 'flames' | 'rays' | 'bolts' | 'spires' | 'tiara' | 'phoenix';
type BodyKind = 'parka' | 'leather' | 'robe' | 'plate' | 'feathers' | 'regal';
type PropKind = 'torch' | 'bow' | 'staff' | 'shield' | 'axe' | 'dagger' | 'sword' | 'hammer' | 'claws';
type Fx = 'fire' | 'frost' | 'storm' | 'sun' | 'shadow' | 'aurora' | 'nature' | 'steel';

interface Look {
  back: [string, string, Motif, boolean];
  phase: number;
  skin: string;
  face: {
    jaw: number;
    rx?: number;
    iris: string;
    lid?: number;
    slant?: number;
    lash?: boolean;
    glow?: string;
    brow: string;
    tilt?: number;
    mouth: MouthKind;
    beard?: 'stubble' | 'short' | 'full';
    beardCol?: string;
    scar?: boolean;
    paint?: string;
    freckles?: boolean;
  };
  hair: { kind: HairKind; col: string };
  hat: { kind: HatKind; col: string; trim?: string; gem?: string; crown?: CrownStyle };
  body: { kind: BodyKind; col: string; trim: string; fur?: string };
  prop: { kind: PropKind; col: string; fx?: Fx };
  /** A glow behind the head. */
  aura?: string;
  /** Particles in front of the figure. */
  fx?: Fx;
}

// ------------------------------------------------------------------ small pieces

/** A cloud-edged strip (fur, a mane): circles of radius `r` along `pts`, outlined as one shape. */
function cloud(
  g: G,
  pts: readonly (readonly [number, number])[],
  r: number,
  col: string,
  col2?: string,
): void {
  g.beginPath();
  for (const [x, y] of pts) {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  ink(g, 3);
  g.fillStyle = col2
    ? lin(g, 0, Math.min(...pts.map((p) => p[1])) - r, 0, Math.max(...pts.map((p) => p[1])) + r, [
        [0, col],
        [1, col2],
      ])
    : col;
  g.fill();
}

/** Points along an ellipse arc (angles in radians, y down). */
function arcPts(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  n: number,
): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const a = a0 + ((a1 - a0) * k) / n;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}

function gem(g: G, x: number, y: number, r: number, col: string, glow = true): void {
  if (glow) glowAt(g, x, y, r * 3.2, col, 0.5 + 0.3 * wave(2.6, x));
  ellipse(g, x, y, r, r);
  fill(
    g,
    rad(
      g,
      x,
      y,
      r,
      [
        [0, '#ffffff'],
        [0.35, shade(col, 0.2)],
        [1, shade(col, -0.45)],
      ],
      x - r * 0.35,
      y - r * 0.35,
      0,
    ),
    0.9,
  );
}

/** A flame tongue: base at (x, y), `h` tall, flickering with the loop. */
function flame(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  ph: number,
  cols: readonly [string, string, string],
): void {
  g.save();
  g.translate(x, y);
  g.scale(1 + 0.05 * wave(9.4, ph), 1 + 0.12 * wave(7.3, ph) + 0.05 * wave(13.1, ph));
  g.beginPath();
  g.moveTo(-w / 2, 0);
  g.bezierCurveTo(-w * 0.62, -h * 0.4, -w * 0.15, -h * 0.55, 0, -h);
  g.bezierCurveTo(w * 0.15, -h * 0.55, w * 0.62, -h * 0.4, w / 2, 0);
  g.quadraticCurveTo(0, h * 0.18, -w / 2, 0);
  g.closePath();
  fill(
    g,
    lin(g, 0, -h, 0, 0, [
      [0, cols[0]],
      [0.45, cols[1]],
      [1, cols[2]],
    ]),
    1.1,
  );
  g.restore();
}

const FIRE: readonly [string, string, string] = ['#fff3b0', '#ffb02a', '#e8420e'];

function snowflake(g: G, x: number, y: number, r: number, a: number, col = '#eefbff'): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.strokeStyle = col;
  g.lineWidth = 0.8;
  g.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    g.rotate(TAU / 6);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r);
    g.moveTo(0, -r * 0.55);
    g.lineTo(r * 0.28, -r * 0.8);
    g.moveTo(0, -r * 0.55);
    g.lineTo(-r * 0.28, -r * 0.8);
    g.stroke();
  }
  g.restore();
}

function bolt(g: G, x: number, y: number, s: number, col: string, w = 1.4): void {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x - 2.4 * s, y + 5 * s);
  g.lineTo(x + 0.6 * s, y + 5.4 * s);
  g.lineTo(x - 2 * s, y + 11 * s);
  ink(g, w + 1.6, INK);
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x - 2.4 * s, y + 5 * s);
  g.lineTo(x + 0.6 * s, y + 5.4 * s);
  g.lineTo(x - 2 * s, y + 11 * s);
  ink(g, w, col);
}

/** A plain metal band across the brow, from (x0, y) to (x1, y) arching up by `up`. */
function band(g: G, x0: number, x1: number, y: number, up: number, col: string, w = 2.2): void {
  g.beginPath();
  g.moveTo(x0, y);
  g.bezierCurveTo(x0 + (x1 - x0) * 0.25, y - up, x0 + (x1 - x0) * 0.75, y - up, x1, y);
  ink(g, w + 1.4, INK);
  g.beginPath();
  g.moveTo(x0, y);
  g.bezierCurveTo(x0 + (x1 - x0) * 0.25, y - up, x0 + (x1 - x0) * 0.75, y - up, x1, y);
  ink(g, w, col);
}

function pauldron(g: G, sd: -1 | 1, col: string, trim: string, big = 0): void {
  g.beginPath();
  g.moveTo(50 + sd * 17, 70);
  g.bezierCurveTo(50 + sd * 30, 58 - big, 50 + sd * (48 + big), 63 - big, 50 + sd * (51 + big), 84);
  g.bezierCurveTo(50 + sd * 41, 87, 50 + sd * 28, 85, 50 + sd * 17, 80);
  g.closePath();
  fill(g, metal(g, 50 + sd * 17, 58, 50 + sd * 51, 87, col), 1.6);
  g.beginPath();
  g.moveTo(50 + sd * 19, 79.5);
  g.bezierCurveTo(50 + sd * 29, 84, 50 + sd * 41, 86, 50 + sd * (50 + big), 83.5);
  ink(g, 2, trim);
  g.beginPath();
  g.moveTo(50 + sd * 20, 72.5);
  g.bezierCurveTo(50 + sd * 31, 64.5 - big, 50 + sd * 44, 68.5 - big, 50 + sd * 48, 80);
  ink(g, 1, 'rgba(255,255,255,0.6)');
  for (const t of [0.3, 0.6]) rivet(g, 50 + sd * (22 + t * 24), 79.5 + t * 2.4, 1);
}

const hairGrad = (g: G, col: string, y0: number, y1: number): CanvasGradient =>
  lin(g, 30, y0, 70, y1, [
    [0, shade(col, 0.3)],
    [0.4, col],
    [1, shade(col, -0.35)],
  ]);

// ------------------------------------------------------------------ hair

function hairBack(g: G, L: Look): void {
  const c = L.hair.col;
  switch (L.hair.kind) {
    case 'long':
      g.beginPath();
      g.moveTo(25, 80);
      g.bezierCurveTo(18, 56, 21, 26, 34, 18);
      g.bezierCurveTo(44, 11, 58, 11, 67, 18);
      g.bezierCurveTo(80, 27, 82, 56, 75, 80);
      g.lineTo(66, 70);
      g.lineTo(34, 70);
      g.closePath();
      fill(
        g,
        lin(g, 0, 18, 0, 80, [
          [0, shade(c, -0.15)],
          [1, shade(c, -0.45)],
        ]),
        1.6,
      );
      break;
    case 'bob':
      g.beginPath();
      g.moveTo(30, 60);
      g.bezierCurveTo(24, 40, 30, 16, 50, 15);
      g.bezierCurveTo(70, 16, 76, 40, 70, 60);
      g.quadraticCurveTo(50, 64, 30, 60);
      g.closePath();
      fill(g, shade(c, -0.3), 1.6);
      break;
    case 'pony': {
      // the tail swings out behind the head
      const sw = 1.2 * wave(1.7, 0.4);
      g.beginPath();
      g.moveTo(58, 18);
      g.bezierCurveTo(74, 10, 88, 22, 86 + sw, 40);
      g.bezierCurveTo(85 + sw, 54, 80 + sw * 1.5, 66, 84 + sw * 2, 78);
      g.bezierCurveTo(74 + sw, 70, 72, 56, 74, 44);
      g.bezierCurveTo(75, 32, 70, 26, 62, 26);
      g.closePath();
      fill(g, hairGrad(g, c, 10, 78), 1.6);
      g.save();
      g.clip();
      shine(g, 80, 34, 9, 14, 0.3, 0.4);
      g.restore();
      ellipse(g, 61, 21, 3.2, 3.2);
      fill(g, L.hat.trim ?? '#ffcf5a', 1.1);
      break;
    }
    case 'wild': {
      g.beginPath();
      const n = 13;
      for (let k = 0; k <= n; k++) {
        const a = Math.PI * (0.92 + (1.16 * k) / n);
        const r = k % 2 ? 22 : 31 + 2 * wave(2.4, k);
        const x = 50 + Math.cos(a) * r * 1.05;
        const y = 40 + Math.sin(a) * r;
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.lineTo(72, 60);
      g.lineTo(28, 60);
      g.closePath();
      fill(
        g,
        lin(g, 0, 6, 0, 60, [
          [0, shade(c, 0.1)],
          [1, shade(c, -0.4)],
        ]),
        1.6,
      );
      break;
    }
    default:
      break;
  }
}

function hairFront(g: G, L: Look): void {
  const c = L.hair.col;
  const o = { rx: L.face.rx ?? 16, ry: 18.5, jaw: L.face.jaw };
  let path: (() => void) | null = null;
  switch (L.hair.kind) {
    case 'crop':
      path = () => {
        g.beginPath();
        g.moveTo(33.5, 42);
        g.bezierCurveTo(31, 27, 39, 19, 50, 19);
        g.bezierCurveTo(61, 19, 69, 27, 66.5, 42);
        for (const [x, y] of [
          [63.5, 33],
          [60, 36],
          [57, 30],
          [52.5, 34.5],
          [48, 29.5],
          [43.5, 34],
          [39.5, 30],
          [36, 36.5],
        ] as const)
          g.lineTo(x, y);
        g.closePath();
      };
      break;
    case 'swept':
      path = () => {
        g.beginPath();
        g.moveTo(33, 41);
        g.bezierCurveTo(29, 25, 38, 17, 50, 17);
        g.bezierCurveTo(63, 17, 71, 24, 67.5, 42);
        g.bezierCurveTo(66, 34, 63, 29, 57, 28);
        g.bezierCurveTo(50, 33, 42, 34, 36, 30);
        g.bezierCurveTo(35, 34, 34, 37, 33, 41);
        g.closePath();
      };
      break;
    case 'long':
      path = () => {
        g.beginPath();
        g.moveTo(32.5, 50);
        g.bezierCurveTo(29, 31, 36, 21, 49, 20.5);
        g.bezierCurveTo(62, 20, 71, 27, 68.5, 40);
        g.bezierCurveTo(68, 46, 67.5, 51, 66.5, 57);
        g.bezierCurveTo(64.5, 47, 62, 39, 57, 33.5);
        g.bezierCurveTo(52, 39, 44, 41, 38.5, 38.5);
        g.bezierCurveTo(36, 41.5, 34, 45, 32.5, 50);
        g.closePath();
      };
      break;
    case 'pony':
      path = () => {
        g.beginPath();
        g.moveTo(33, 46);
        g.bezierCurveTo(30, 28, 38, 19.5, 50, 19.5);
        g.bezierCurveTo(62, 19.5, 70, 27, 67, 44);
        g.bezierCurveTo(65, 35, 61, 30, 55, 29);
        g.bezierCurveTo(48, 31, 40, 33, 37, 37);
        g.bezierCurveTo(35, 39.5, 34, 42, 33, 46);
        g.closePath();
      };
      break;
    case 'bob':
      path = () => {
        g.beginPath();
        g.moveTo(32, 58);
        g.bezierCurveTo(28, 34, 36, 20, 50, 20);
        g.bezierCurveTo(64, 20, 72, 34, 68, 58);
        g.lineTo(65, 58);
        g.bezierCurveTo(66, 48, 65, 42, 64, 37);
        g.lineTo(36, 37);
        g.bezierCurveTo(35, 42, 34, 48, 35, 58);
        g.closePath();
      };
      break;
    case 'wild':
      path = () => {
        g.beginPath();
        g.moveTo(32, 44);
        g.bezierCurveTo(28, 26, 38, 17, 50, 17);
        g.bezierCurveTo(62, 17, 72, 26, 68, 44);
        for (const [x, y] of [
          [65, 36],
          [63, 40],
          [60, 31],
          [56, 37],
          [52, 30],
          [48, 36],
          [44, 30],
          [40, 37],
          [37, 32],
          [35, 39],
        ] as const)
          g.lineTo(x, y);
        g.closePath();
      };
      break;
    default:
      return;
  }
  hairShadow(g, o, path);
  path();
  fill(g, hairGrad(g, c, 17, 50), 1.6);
  g.save();
  g.clip();
  shine(g, 52, 32, 15, 11, -0.2, 0.45);
  g.restore();
  if (L.hair.kind === 'long')
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(50 + sd * 16, 40);
      g.bezierCurveTo(50 + sd * 19, 52, 50 + sd * 21, 64, 50 + sd * 18, 76);
      g.bezierCurveTo(50 + sd * 15, 67, 50 + sd * 14.5, 57, 50 + sd * 14, 46);
      g.closePath();
      fill(
        g,
        lin(g, 0, 40, 0, 76, [
          [0, c],
          [1, shade(c, -0.4)],
        ]),
        1.4,
      );
    }
  if (L.hair.kind === 'pony') {
    g.beginPath();
    g.moveTo(33.5, 40);
    g.bezierCurveTo(31, 48, 31.5, 56, 33, 62);
    g.bezierCurveTo(34.5, 55, 35, 48, 36, 42);
    g.closePath();
    fill(g, shade(c, -0.15), 1.2);
  }
}

// ------------------------------------------------------------------ face

function face(g: G, L: Look): void {
  const F = L.face;
  const sk = L.skin;
  const rx = F.rx ?? 16;
  const hooded = ['hood', 'cowl', 'raven', 'fang', 'wolf', 'knight', 'titan', 'horned'].includes(L.hat.kind);
  head(g, {
    skin: sk,
    rx,
    ry: 18.5,
    jaw: F.jaw,
    ears: !hooded && L.hair.kind !== 'long' && L.hair.kind !== 'bob',
  });
  if (F.paint) {
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(50 + sd * 4.5, 51.5);
      g.lineTo(50 + sd * 11.5, 50.5);
      g.moveTo(50 + sd * 5.5, 54);
      g.lineTo(50 + sd * 11, 53.4);
      ink(g, 1.3, F.paint);
    }
  }
  if (F.freckles) {
    g.fillStyle = 'rgba(190,100,60,0.5)';
    for (const [x, y] of [
      [41, 51],
      [43.5, 52.5],
      [39.5, 53],
      [59, 51],
      [56.5, 52.5],
      [60.5, 53],
    ] as const) {
      ellipse(g, x, y, 0.55, 0.55);
      g.fill();
    }
  }
  const tilt = F.tilt ?? 0.4;
  brow(g, 43, 38.5, -1, { col: F.brow, tilt, len: 8, th: F.beard ? 2.2 : 1.6 });
  brow(g, 57, 38.5, 1, { col: F.brow, tilt, len: 8, th: F.beard ? 2.2 : 1.6 });
  const eo: EyeOpts = { iris: F.iris, lid: F.lid ?? 0.16, slant: F.slant ?? 0.2, lash: F.lash, glow: F.glow };
  eye(g, 43, 46, -1, eo, sk);
  eye(g, 57, 46, 1, eo, sk);
  nose(g, 50, 52.5, sk);
  if (F.beard === 'stubble') {
    g.save();
    g.fillStyle = 'rgba(60,40,40,0.18)';
    g.beginPath();
    g.moveTo(37, 52);
    g.quadraticCurveTo(38, 63, 50, 63.5);
    g.quadraticCurveTo(62, 63, 63, 52);
    g.quadraticCurveTo(57, 59, 50, 59);
    g.quadraticCurveTo(43, 59, 37, 52);
    g.fill();
    g.restore();
  }
  if (F.beard === 'short' || F.beard === 'full') {
    const bc = F.beardCol ?? L.hair.col;
    const low = F.beard === 'full' ? 80 : 66;
    g.beginPath();
    g.moveTo(34, 47);
    g.bezierCurveTo(33, 58, 38, low - 4, 50, low);
    g.bezierCurveTo(62, low - 4, 67, 58, 66, 47);
    g.bezierCurveTo(63, 54, 58, 55.5, 50, 55.5);
    g.bezierCurveTo(42, 55.5, 37, 54, 34, 47);
    g.closePath();
    fill(
      g,
      lin(g, 0, 47, 0, low, [
        [0, shade(bc, 0.15)],
        [1, shade(bc, -0.3)],
      ]),
      1.5,
    );
    g.save();
    g.clip();
    g.strokeStyle = shade(bc, -0.45);
    g.lineWidth = 0.6;
    for (const x of [42, 46, 50, 54, 58]) {
      g.beginPath();
      g.moveTo(x, 58);
      g.quadraticCurveTo(x + (x - 50) * 0.1, low - 6, x + (x - 50) * 0.15, low - 2);
      g.stroke();
    }
    g.restore();
    // the mouth opening and moustache
    ellipse(g, 50, 58.6, 4.6, 2);
    g.fillStyle = shade(sk, -0.1);
    g.fill();
    mouth(g, 50, 57.4, F.mouth, 6.5);
    g.beginPath();
    g.moveTo(50, 55);
    g.bezierCurveTo(46, 53.6, 42, 55.4, 40.5, 58);
    g.bezierCurveTo(44, 57, 47, 56.8, 50, 57.2);
    g.bezierCurveTo(53, 56.8, 56, 57, 59.5, 58);
    g.bezierCurveTo(58, 55.4, 54, 53.6, 50, 55);
    g.closePath();
    fill(g, shade(bc, -0.05), 1.1);
  } else if (L.hat.kind !== 'fang') mouth(g, 50.5, 57.6, F.mouth, 7);
  if (F.scar) {
    g.beginPath();
    g.moveTo(39, 36);
    g.lineTo(44.5, 49);
    ink(g, 1.1, 'rgba(150,60,60,0.75)');
    g.beginPath();
    for (const k of [0.3, 0.6]) {
      g.moveTo(39 + 5.5 * k - 1.4, 36 + 13 * k + 0.4);
      g.lineTo(39 + 5.5 * k + 1.4, 36 + 13 * k - 0.6);
    }
    ink(g, 0.7, 'rgba(150,60,60,0.6)');
  }
}

// ------------------------------------------------------------------ headgear

function hatBack(g: G, L: Look): void {
  const H = L.hat;
  if (H.kind === 'hood' || H.kind === 'cowl' || H.kind === 'raven' || H.kind === 'fang') {
    const peak = H.kind === 'cowl' ? 1 : 0;
    g.beginPath();
    g.moveTo(22, 80);
    g.bezierCurveTo(14, 54, 17, 22, 36, 13);
    if (peak) {
      g.quadraticCurveTo(48, 6, 62, -2);
      g.quadraticCurveTo(66, 8, 66, 14);
    } else g.bezierCurveTo(44, 9, 56, 9, 64, 13);
    g.bezierCurveTo(83, 22, 86, 54, 78, 80);
    g.closePath();
    fill(
      g,
      lin(g, 20, 8, 80, 80, [
        [0, shade(H.col, 0.18)],
        [0.6, H.col],
        [1, shade(H.col, -0.4)],
      ]),
      1.7,
    );
    rimLight(
      g,
      () => {
        g.beginPath();
        g.moveTo(22, 80);
        g.bezierCurveTo(14, 54, 17, 22, 36, 13);
        g.bezierCurveTo(44, 9, 56, 9, 64, 13);
        g.bezierCurveTo(83, 22, 86, 54, 78, 80);
        g.closePath();
      },
      0.5,
    );
    // the shadowed inside of the hood round the face
    ellipse(g, 50, 46, 20, 25);
    g.fillStyle = shade(H.col, -0.55);
    g.fill();
    if (H.kind === 'fang')
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(50 + sd * 9, 14);
        g.lineTo(50 + sd * 19, -2 + 1.2 * wave(3, sd));
        g.lineTo(50 + sd * 23, 18);
        g.closePath();
        fill(
          g,
          lin(g, 0, -2, 0, 18, [
            [0, shade(H.col, 0.2)],
            [1, shade(H.col, -0.3)],
          ]),
          1.5,
        );
        g.beginPath();
        g.moveTo(50 + sd * 12, 14);
        g.lineTo(50 + sd * 18.6, 4);
        g.lineTo(50 + sd * 20.6, 16);
        g.closePath();
        g.fillStyle = H.trim ?? '#7a1a30';
        g.fill();
      }
  }
  if (H.kind === 'wolf') {
    // the pelt hangs behind the shoulders
    g.beginPath();
    g.moveTo(24, 82);
    g.bezierCurveTo(18, 60, 22, 34, 34, 26);
    g.lineTo(66, 26);
    g.bezierCurveTo(78, 34, 82, 60, 76, 82);
    g.closePath();
    fill(
      g,
      lin(g, 0, 26, 0, 82, [
        [0, shade(H.col, 0.1)],
        [1, shade(H.col, -0.45)],
      ]),
      1.6,
    );
  }
  if (H.kind === 'knight' && H.trim) {
    // a plume streaming back from the crest
    const sw = 1.5 * wave(2.2);
    g.beginPath();
    g.moveTo(50, 12);
    g.bezierCurveTo(62, 2, 78, 4, 88 + sw, 18);
    g.bezierCurveTo(84 + sw, 24, 78 + sw, 26, 74, 34);
    g.bezierCurveTo(70, 24, 62, 18, 54, 18);
    g.closePath();
    fill(
      g,
      lin(g, 50, 2, 88, 34, [
        [0, shade(H.trim, 0.3)],
        [1, shade(H.trim, -0.35)],
      ]),
      1.5,
    );
  }
}

function hatFront(g: G, L: Look): void {
  const H = L.hat;
  switch (H.kind) {
    case 'hood': {
      // a thick fur rim round the face
      const fur = H.trim ?? '#f4ecdc';
      cloud(
        g,
        arcPts(50, 47, 20.5, 26, Math.PI * 0.78, Math.PI * 2.22, 15),
        4.2,
        shade(fur, 0.1),
        shade(fur, -0.2),
      );
      break;
    }
    case 'cowl': {
      g.beginPath();
      g.moveTo(29, 74);
      g.bezierCurveTo(25, 52, 28, 26, 50, 19.5);
      g.bezierCurveTo(72, 26, 75, 52, 71, 74);
      ink(g, 3.4, INK);
      g.beginPath();
      g.moveTo(29, 74);
      g.bezierCurveTo(25, 52, 28, 26, 50, 19.5);
      g.bezierCurveTo(72, 26, 75, 52, 71, 74);
      ink(g, 2, H.trim ?? shade(H.col, 0.35));
      // a leaf clasp at the throat
      for (const sd of [-1, 1]) {
        g.save();
        g.translate(50 + sd * 2.4, 72);
        g.rotate(sd * 0.7);
        g.beginPath();
        g.moveTo(0, -4);
        g.quadraticCurveTo(3, 0, 0, 4);
        g.quadraticCurveTo(-3, 0, 0, -4);
        fill(g, '#7ac04a', 0.9);
        g.restore();
      }
      break;
    }
    case 'raven': {
      // feathers fringing the hood and a beak visor over the brow
      for (let k = 0; k < 11; k++) {
        const a = Math.PI * (0.82 + (1.36 * k) / 10);
        const x = 50 + Math.cos(a) * 21;
        const y = 47 + Math.sin(a) * 26;
        g.save();
        g.translate(x, y);
        g.rotate(a + Math.PI / 2);
        g.beginPath();
        g.moveTo(0, -5);
        g.quadraticCurveTo(3, 0, 0, 5);
        g.quadraticCurveTo(-3, 0, 0, -5);
        fill(
          g,
          lin(g, 0, -5, 0, 5, [
            [0, shade(H.col, 0.35)],
            [1, shade(H.col, -0.2)],
          ]),
          1,
        );
        g.restore();
      }
      g.beginPath();
      g.moveTo(36, 30);
      g.quadraticCurveTo(50, 22, 64, 30);
      g.lineTo(50, 41);
      g.closePath();
      fill(g, metal(g, 36, 22, 64, 41, shade(H.col, 0.25)), 1.5);
      g.beginPath();
      g.moveTo(44, 30);
      g.lineTo(50, 38);
      g.lineTo(56, 30);
      ink(g, 0.9, H.trim ?? '#c03a5a');
      break;
    }
    case 'fang': {
      // a mask over mouth and nose, with fangs
      g.beginPath();
      g.moveTo(34, 51);
      g.quadraticCurveTo(50, 47, 66, 51);
      g.bezierCurveTo(66, 60, 60, 66, 50, 67);
      g.bezierCurveTo(40, 66, 34, 60, 34, 51);
      g.closePath();
      fill(
        g,
        lin(g, 0, 48, 0, 67, [
          [0, '#3a2a32'],
          [1, '#120a10'],
        ]),
        1.5,
      );
      g.fillStyle = '#f4ece0';
      for (const x of [42, 46, 54, 58]) {
        g.beginPath();
        g.moveTo(x - 1.6, 57);
        g.lineTo(x, 62.5 - Math.abs(x - 50) * 0.12);
        g.lineTo(x + 1.6, 57);
        g.closePath();
        g.fill();
        ink(g, 0.6);
      }
      g.beginPath();
      g.moveTo(38, 56.5);
      g.quadraticCurveTo(50, 58.5, 62, 56.5);
      ink(g, 1, H.trim ?? '#ff3a5a');
      break;
    }
    case 'circlet': {
      band(g, 34, 66, 31.5, 4.6, H.trim ?? '#e8ecff', 1.8);
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(50 + sd * 14, 30);
        g.quadraticCurveTo(50 + sd * 15.5, 36, 50 + sd * 14.5, 40);
        ink(g, 0.8, H.trim ?? '#e8ecff');
        ellipse(g, 50 + sd * 14.5, 40.6, 0.9, 0.9);
        fill(g, H.gem ?? '#5ff2d6', 0.5);
      }
      g.beginPath();
      g.moveTo(50, 22);
      g.lineTo(53.4, 27.6);
      g.lineTo(50, 33);
      g.lineTo(46.6, 27.6);
      g.closePath();
      fill(
        g,
        lin(g, 47, 22, 53, 33, [
          [0, '#ffffff'],
          [1, H.gem ?? '#5ff2d6'],
        ]),
        1,
      );
      glowAt(g, 50, 27.6, 8, H.gem ?? '#5ff2d6', 0.5 + 0.35 * wave(2.4));
      break;
    }
    case 'wolf': {
      const c = H.col;
      // ears, the head pelt over the brow, the snout and its glinting eyes
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(50 + sd * 7, 16);
        g.lineTo(50 + sd * 16, 1 + 0.8 * wave(2.6, sd));
        g.lineTo(50 + sd * 21, 20);
        g.closePath();
        fill(g, shade(c, -0.1), 1.5);
        g.beginPath();
        g.moveTo(50 + sd * 10, 16);
        g.lineTo(50 + sd * 15.5, 6.5);
        g.lineTo(50 + sd * 18.6, 18);
        g.closePath();
        g.fillStyle = '#c8a28a';
        g.fill();
      }
      g.beginPath();
      g.moveTo(30, 42);
      g.bezierCurveTo(28, 22, 38, 12, 50, 12);
      g.bezierCurveTo(62, 12, 72, 22, 70, 42);
      g.bezierCurveTo(66, 36, 60, 34, 56, 35);
      g.lineTo(50, 38);
      g.lineTo(44, 35);
      g.bezierCurveTo(40, 34, 34, 36, 30, 42);
      g.closePath();
      fill(
        g,
        lin(g, 30, 12, 70, 42, [
          [0, shade(c, 0.25)],
          [0.6, c],
          [1, shade(c, -0.35)],
        ]),
        1.6,
      );
      g.save();
      g.clip();
      shine(g, 50, 26, 15, 10, -0.2, 0.3);
      g.restore();
      // the snout
      g.beginPath();
      g.moveTo(44, 26);
      g.quadraticCurveTo(50, 22, 56, 26);
      g.lineTo(54, 35);
      g.quadraticCurveTo(50, 37.5, 46, 35);
      g.closePath();
      fill(
        g,
        lin(g, 0, 22, 0, 37, [
          [0, shade(c, 0.35)],
          [1, shade(c, -0.1)],
        ]),
        1.3,
      );
      ellipse(g, 50, 34.6, 2.4, 1.6);
      fill(g, '#1c1416', 0.6);
      for (const sd of [-1, 1]) {
        ellipse(g, 50 + sd * 6.2, 25.5, 1.4, 1);
        g.fillStyle = '#ffd24a';
        g.fill();
        ink(g, 0.6);
      }
      // fur flaps down the sides of the face
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(50 + sd * 19, 34);
        g.bezierCurveTo(50 + sd * 22, 48, 50 + sd * 22, 62, 50 + sd * 17, 76);
        g.bezierCurveTo(50 + sd * 14, 66, 50 + sd * 15.5, 50, 50 + sd * 15, 40);
        g.closePath();
        fill(
          g,
          lin(g, 0, 34, 0, 76, [
            [0, c],
            [1, shade(c, -0.35)],
          ]),
          1.4,
        );
      }
      break;
    }
    case 'horned': {
      const c = H.col;
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(50 + sd * 17, 30);
        g.bezierCurveTo(50 + sd * 30, 30, 50 + sd * 38, 20, 50 + sd * 36, 4);
        g.bezierCurveTo(50 + sd * 33, 14, 50 + sd * 27, 20, 50 + sd * 16, 22);
        g.closePath();
        fill(
          g,
          lin(g, 50 + sd * 16, 30, 50 + sd * 36, 4, [
            [0, '#8a7a6a'],
            [1, '#f6eedc'],
          ]),
          1.5,
        );
        g.save();
        g.clip();
        g.strokeStyle = 'rgba(90,70,50,0.4)';
        g.lineWidth = 0.7;
        for (const k of [0.3, 0.55, 0.8]) {
          g.beginPath();
          g.arc(50 + sd * (17 + 19 * k), 30 - 22 * k, 3.5, 0, TAU);
          g.stroke();
        }
        g.restore();
      }
      g.beginPath();
      g.moveTo(31, 40);
      g.bezierCurveTo(30, 20, 40, 13, 50, 13);
      g.bezierCurveTo(60, 13, 70, 20, 69, 40);
      g.bezierCurveTo(63, 36, 57, 35, 53, 35.5);
      g.lineTo(53, 47);
      g.lineTo(50, 50);
      g.lineTo(47, 47);
      g.lineTo(47, 35.5);
      g.bezierCurveTo(43, 35, 37, 36, 31, 40);
      g.closePath();
      fill(g, metal(g, 30, 13, 70, 50, c), 1.6);
      g.save();
      g.clip();
      shine(g, 50, 28, 16, 12, -0.3, 0.35);
      g.restore();
      band(g, 31.5, 68.5, 38, 4.5, H.trim ?? '#9fe6ff', 1.6);
      for (const x of [38, 62]) rivet(g, x, 35.4, 1);
      break;
    }
    case 'knight': {
      const c = H.col;
      // dome, a brow band, and cheek guards down to the jaw
      g.beginPath();
      g.moveTo(30.5, 44);
      g.bezierCurveTo(29, 21, 39, 12, 50, 12);
      g.bezierCurveTo(61, 12, 71, 21, 69.5, 44);
      g.lineTo(68, 60);
      g.lineTo(62, 63);
      g.lineTo(63.5, 42);
      g.bezierCurveTo(60, 36, 55, 34, 50, 34);
      g.bezierCurveTo(45, 34, 40, 36, 36.5, 42);
      g.lineTo(38, 63);
      g.lineTo(32, 60);
      g.closePath();
      fill(g, metal(g, 29, 12, 71, 63, c), 1.6);
      g.save();
      g.clip();
      shine(g, 50, 26, 16, 11, -0.3, 0.4);
      g.restore();
      band(g, 33, 67, 37.5, 4.5, H.trim ?? '#ffcf5a', 1.8);
      g.beginPath();
      g.moveTo(50, 12.5);
      g.lineTo(50, 33.5);
      ink(g, 2.2, H.trim ?? '#ffcf5a');
      for (const [x, y] of [
        [34.5, 50],
        [65.5, 50],
        [35, 56],
        [65, 56],
      ] as const)
        rivet(g, x, y, 0.9);
      break;
    }
    case 'titan': {
      const c = H.col;
      // a tall crest fin, the helm, and a glowing sun stone at the brow
      g.beginPath();
      g.moveTo(42, 16);
      g.bezierCurveTo(44, 2, 56, -4, 66, -2);
      g.bezierCurveTo(62, 4, 60, 10, 58, 16);
      g.closePath();
      fill(
        g,
        lin(g, 42, -4, 66, 16, [
          [0, '#fff6c8'],
          [0.5, H.trim ?? '#ffcf5a'],
          [1, '#9a5a10'],
        ]),
        1.5,
      );
      g.beginPath();
      g.moveTo(30.5, 44);
      g.bezierCurveTo(29, 20, 39, 12, 50, 12);
      g.bezierCurveTo(61, 12, 71, 20, 69.5, 44);
      g.lineTo(67, 56);
      g.lineTo(63, 44);
      g.bezierCurveTo(60, 37, 55, 35, 50, 35);
      g.bezierCurveTo(45, 35, 40, 37, 37, 44);
      g.lineTo(33, 56);
      g.closePath();
      fill(g, metal(g, 29, 12, 71, 56, c), 1.6);
      g.save();
      g.clip();
      shine(g, 50, 26, 16, 11, -0.3, 0.5);
      g.restore();
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(50 + sd * 7, 33);
        g.lineTo(50 + sd * 18, 27);
        ink(g, 1.2, '#9a5a10');
      }
      gem(g, 50, 30.5, 2.8, H.gem ?? '#ffe35a');
      break;
    }
    case 'crown':
      crown(g, L);
      break;
    default:
      break;
  }
}

function crown(g: G, L: Look): void {
  const H = L.hat;
  const c = H.col;
  const style = H.crown ?? 'spires';
  const T = bustTime();
  if (style === 'flames' || style === 'phoenix') {
    // a ring of fire on a gold band (Ember Lord), or the Phoenix's flame crest of feathers
    const big = style === 'phoenix' ? 1.35 : 1;
    let k = 0;
    for (const [x, h] of [
      [38, 7],
      [44, 10],
      [50, 13],
      [56, 10],
      [62, 7],
    ] as const)
      flame(g, x, 27 - Math.abs(x - 50) * -0.12, 5.6 * big, h * big, k++ * 1.7, FIRE);
    band(g, 35, 65, 28.5, 4.5, c, 2.4);
    gem(g, 50, 25.4, 2, H.gem ?? '#ff4a1a');
    return;
  }
  if (style === 'rays') {
    // a sun diadem: a disc on the brow and rays fanning up, turning slowly
    g.save();
    g.translate(50, 25);
    g.rotate(T * 0.25);
    for (let k = 0; k < 12; k++) {
      g.rotate(TAU / 12);
      g.beginPath();
      g.moveTo(-1.4, -5);
      g.lineTo(0, k % 2 ? -10 : -13);
      g.lineTo(1.4, -5);
      g.closePath();
      fill(g, k % 2 ? '#ffe58a' : '#ffcf3a', 0.8);
    }
    g.restore();
    band(g, 34, 66, 31.5, 4.8, c, 2);
    ellipse(g, 50, 25, 5.2, 5.2);
    fill(
      g,
      rad(g, 50, 25, 5.2, [
        [0, '#ffffff'],
        [0.4, '#ffe35a'],
        [1, '#e0901a'],
      ]),
      1.2,
    );
    glowAt(g, 50, 25, 12, 'rgba(255,230,140,0.8)', 0.6 + 0.3 * wave(2.2));
    return;
  }
  if (style === 'bolts') {
    // a dark circlet with lightning horns and a storm gem
    band(g, 34, 66, 31, 4.6, c, 2.2);
    for (const sd of [-1, 1] as const) {
      g.beginPath();
      g.moveTo(50 + sd * 11, 28);
      g.lineTo(50 + sd * 16, 16);
      g.lineTo(50 + sd * 13, 17);
      g.lineTo(50 + sd * 19, 4);
      g.lineTo(50 + sd * 18, 15);
      g.lineTo(50 + sd * 21, 14);
      g.lineTo(50 + sd * 15, 28);
      g.closePath();
      fill(
        g,
        lin(g, 50, 4, 50, 28, [
          [0, '#ffffff'],
          [0.4, '#ffe35a'],
          [1, '#c08a10'],
        ]),
        1.1,
      );
    }
    gem(g, 50, 27.2, 2.6, H.gem ?? '#b48cff');
    const fl = bustFlash();
    if (fl > 0) glowAt(g, 50, 20, 26, 'rgba(230,215,255,0.9)', fl * 0.8);
    return;
  }
  // ice spires (Winter King) or a crystal tiara (Frost Empress)
  const tall = style === 'spires';
  const spikes: [number, number][] = tall
    ? [
        [37, 8],
        [43, 13],
        [50, 19],
        [57, 13],
        [63, 8],
      ]
    : [
        [40, 4],
        [45, 7],
        [50, 11],
        [55, 7],
        [60, 4],
      ];
  const base = tall ? 26.5 : 28;
  for (const [x, h] of spikes) {
    const y = base + Math.abs(x - 50) * 0.12;
    g.beginPath();
    g.moveTo(x - 2.6, y);
    g.lineTo(x - 1.2, y - h * 0.6);
    g.lineTo(x, y - h);
    g.lineTo(x + 1.2, y - h * 0.6);
    g.lineTo(x + 2.6, y);
    g.closePath();
    fill(
      g,
      lin(g, x - 2, y - h, x + 2, y, [
        [0, '#ffffff'],
        [0.45, c],
        [1, shade(c, -0.4)],
      ]),
      1.1,
    );
  }
  if (tall) {
    g.beginPath();
    g.moveTo(34.5, base + 2.5);
    g.bezierCurveTo(42, base - 2, 58, base - 2, 65.5, base + 2.5);
    g.lineTo(65.5, base + 6);
    g.bezierCurveTo(58, base + 1.6, 42, base + 1.6, 34.5, base + 6);
    g.closePath();
    fill(g, metal(g, 34, base - 2, 66, base + 6, H.trim ?? '#c8d8f0'), 1.3);
    for (const x of [40, 60]) gem(g, x, base + 2.6, 1.3, '#5ac8ff', false);
  } else band(g, 36, 64, base + 1.8, 4, H.trim ?? '#e8fbff', 1.6);
  gem(g, 50, base + (tall ? 1.6 : 0.2), tall ? 2.4 : 1.8, H.gem ?? '#5ad8ff');
  const tw = 0.5 + 0.5 * wave(1.9, 0.7);
  if (tw > 0.65) twinkle(g, 50, base - spikes[2]![1] - 1, 3.4 * tw);
}

// ------------------------------------------------------------------ outfits

function body(g: G, L: Look): void {
  const B = L.body;
  const c = B.col;
  switch (B.kind) {
    case 'parka': {
      torso(g, c, 2);
      g.beginPath();
      g.moveTo(50, 74);
      g.lineTo(50, 101);
      ink(g, 1.2, shade(c, -0.45));
      for (const y of [82, 90, 98]) {
        g.beginPath();
        g.moveTo(46, y);
        g.lineTo(54, y);
        ink(g, 2.8, INK);
        g.beginPath();
        g.moveTo(46, y);
        g.lineTo(54, y);
        ink(g, 1.6, '#c89a5a');
      }
      const fur = B.fur ?? '#f4ecdc';
      cloud(
        g,
        arcPts(50, 63, 22, 13, Math.PI * 0.12, Math.PI * 0.88, 8),
        4.6,
        shade(fur, 0.1),
        shade(fur, -0.2),
      );
      break;
    }
    case 'leather': {
      torso(g, c, 1);
      g.beginPath();
      g.moveTo(38, 67);
      g.lineTo(50, 82);
      g.lineTo(62, 67);
      ink(g, 1.6, B.trim);
      // the strap across the chest with a buckle
      g.beginPath();
      g.moveTo(24, 76);
      g.lineTo(76, 101);
      g.lineTo(67, 101);
      g.lineTo(21, 81);
      g.closePath();
      fill(
        g,
        lin(g, 21, 76, 76, 101, [
          [0, '#a0703c'],
          [1, '#5a3a1a'],
        ]),
        1.2,
      );
      g.beginPath();
      g.rect(42, 86, 6, 5);
      fill(g, '#e8c15a', 1);
      // a leather shoulder guard
      g.beginPath();
      g.moveTo(66, 70);
      g.bezierCurveTo(76, 64, 90, 70, 94, 84);
      g.bezierCurveTo(86, 82, 76, 82, 68, 79);
      g.closePath();
      fill(
        g,
        lin(g, 66, 64, 94, 84, [
          [0, shade(B.trim, 0.2)],
          [1, shade(B.trim, -0.35)],
        ]),
        1.4,
      );
      if (B.fur)
        cloud(
          g,
          arcPts(50, 66, 18, 7, Math.PI * 0.15, Math.PI * 0.85, 6),
          3.4,
          shade(B.fur, 0.1),
          shade(B.fur, -0.25),
        );
      break;
    }
    case 'robe': {
      torso(g, c);
      // a high flared collar standing behind the neck
      for (const sd of [-1, 1] as const) {
        g.beginPath();
        g.moveTo(50 + sd * 6, 70);
        g.bezierCurveTo(50 + sd * 12, 64, 50 + sd * 17, 56, 50 + sd * 21, 50);
        g.bezierCurveTo(50 + sd * 23, 58, 50 + sd * 22, 66, 50 + sd * 17, 74);
        g.closePath();
        fill(
          g,
          lin(g, 50, 50, 50 + sd * 22, 74, [
            [0, shade(B.trim, 0.3)],
            [1, shade(B.trim, -0.3)],
          ]),
          1.4,
        );
      }
      g.beginPath();
      g.moveTo(39, 70);
      g.lineTo(43, 101);
      g.moveTo(61, 70);
      g.lineTo(57, 101);
      ink(g, 2, B.trim);
      g.save();
      torsoPath(g, 0);
      g.clip();
      g.strokeStyle = shade(B.trim, -0.1);
      g.globalAlpha = 0.5;
      g.lineWidth = 0.8;
      for (const x of [20, 80]) {
        g.beginPath();
        g.arc(x, 94, 4, 0, TAU);
        g.moveTo(x - 6, 94);
        g.lineTo(x + 6, 94);
        g.stroke();
      }
      g.restore();
      break;
    }
    case 'plate':
    case 'regal': {
      torso(g, c, 4);
      g.beginPath();
      g.moveTo(50, 76);
      g.lineTo(50, 101);
      ink(g, 0.9, 'rgba(255,255,255,0.4)');
      g.beginPath();
      g.moveTo(36, 66);
      g.quadraticCurveTo(50, 77, 64, 66);
      g.lineTo(66, 74);
      g.quadraticCurveTo(50, 84, 34, 74);
      g.closePath();
      fill(g, metal(g, 34, 66, 66, 84, shade(c, 0.2)), 1.4);
      g.beginPath();
      g.moveTo(35, 74.2);
      g.quadraticCurveTo(50, 84.2, 65, 74.2);
      ink(g, 1.6, B.trim);
      for (const sd of [-1, 1] as const) pauldron(g, sd, shade(c, 0.15), B.trim, B.kind === 'regal' ? 2 : 0);
      if (B.kind === 'regal') {
        // an ermine mantle across the shoulders and a gold chain
        const fur = B.fur ?? '#f6f6fa';
        cloud(
          g,
          arcPts(50, 64, 30, 15, Math.PI * 0.08, Math.PI * 0.92, 10),
          4.4,
          '#ffffff',
          shade(fur, -0.12),
        );
        g.fillStyle = '#1c1c24';
        for (const [x, y] of [
          [26, 72],
          [36, 76],
          [64, 76],
          [74, 72],
          [50, 78],
        ] as const) {
          g.beginPath();
          g.moveTo(x, y - 1.6);
          g.lineTo(x + 1, y + 1.4);
          g.lineTo(x - 1, y + 1.4);
          g.closePath();
          g.fill();
        }
        for (let k = 0; k <= 8; k++) {
          const u = k / 8;
          ellipse(g, 38 + u * 24, 86 + Math.sin(u * Math.PI) * 5, 1.2, 0.9);
          fill(g, '#ffcf5a', 0.5);
        }
        gem(g, 50, 92, 2.4, '#5ac8ff');
      }
      break;
    }
    case 'feathers': {
      torso(g, c);
      // rows of feathers over the shoulders
      for (const [row, y0, n, w] of [
        [0, 84, 11, 6],
        [1, 76, 9, 5.4],
        [2, 69, 7, 4.8],
      ] as const) {
        for (let k = 0; k < n; k++) {
          const u = k / (n - 1);
          const x = 50 + (u - 0.5) * (84 - row * 16);
          const y = y0 - Math.sin(u * Math.PI) * (4 - row);
          g.save();
          g.translate(x, y);
          g.rotate((u - 0.5) * 0.9 + 0.04 * wave(2.2, k + row));
          g.beginPath();
          g.moveTo(0, 12);
          g.quadraticCurveTo(w, 4, 0, -4);
          g.quadraticCurveTo(-w, 4, 0, 12);
          fill(
            g,
            lin(g, 0, -4, 0, 12, [
              [0, shade(c, 0.45)],
              [1, shade(c, -0.15)],
            ]),
            1,
          );
          g.beginPath();
          g.moveTo(0, -3);
          g.lineTo(0, 11);
          ink(g, 0.5, shade(B.trim, -0.1));
          g.restore();
        }
      }
      gem(g, 50, 74, 2.6, B.trim);
      break;
    }
  }
}

// ------------------------------------------------------------------ weapons

const PROP_BEHIND = new Set<PropKind>(['bow', 'axe']);

function propBehind(g: G, L: Look): void {
  const P = L.prop;
  if (P.kind === 'bow') {
    g.beginPath();
    g.moveTo(14, 22);
    g.bezierCurveTo(3, 44, 5, 74, 18, 98);
    ink(g, 5.4, INK);
    g.beginPath();
    g.moveTo(14, 22);
    g.bezierCurveTo(3, 44, 5, 74, 18, 98);
    ink(g, 3.4, P.col);
    g.beginPath();
    g.moveTo(14, 22);
    g.lineTo(20, 98);
    ink(g, 0.7, 'rgba(255,255,255,0.8)');
    // arrows in a quiver over the other shoulder
    for (const [x, a] of [
      [76, 0.3],
      [80, 0.38],
      [84, 0.46],
    ] as const) {
      g.save();
      g.translate(x, 70);
      g.rotate(a);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -22);
      ink(g, 1.4, '#c8a070');
      g.beginPath();
      g.moveTo(0, -22);
      g.lineTo(-2.4, -27);
      g.lineTo(0, -25.5);
      g.lineTo(2.4, -27);
      g.closePath();
      fill(g, '#e8f0e0', 0.8);
      g.restore();
    }
  }
  if (P.kind === 'axe') {
    g.save();
    g.translate(84, 96);
    g.rotate(-0.42);
    g.beginPath();
    g.rect(-2, -62, 4, 64);
    fill(
      g,
      lin(g, -2, 0, 2, 0, [
        [0, '#8a5a34'],
        [1, '#4a2a16'],
      ]),
      1.2,
    );
    g.beginPath();
    g.moveTo(1.5, -58);
    g.bezierCurveTo(10, -60, 16, -66, 17, -72);
    g.bezierCurveTo(19, -62, 18, -50, 14, -42);
    g.bezierCurveTo(10, -46, 6, -48, 1.5, -48);
    g.closePath();
    fill(g, metal(g, 0, -72, 18, -42, P.col), 1.4);
    g.beginPath();
    g.moveTo(16.6, -70);
    g.bezierCurveTo(18, -62, 17, -52, 14, -44);
    ink(g, 1, 'rgba(255,255,255,0.8)');
    g.restore();
  }
}

function fxCol(fx: Fx | undefined): string {
  switch (fx) {
    case 'fire':
      return 'rgba(255,150,50,0.75)';
    case 'frost':
      return 'rgba(150,220,255,0.75)';
    case 'storm':
      return 'rgba(200,170,255,0.8)';
    case 'sun':
      return 'rgba(255,220,120,0.8)';
    case 'shadow':
      return 'rgba(255,60,90,0.7)';
    case 'aurora':
      return 'rgba(95,242,214,0.75)';
    case 'nature':
      return 'rgba(160,230,120,0.6)';
    default:
      return 'rgba(255,255,255,0.5)';
  }
}

function propFront(g: G, L: Look): void {
  const P = L.prop;
  const sk = L.skin;
  const T = bustTime();
  switch (P.kind) {
    case 'torch': {
      const x = 84;
      g.beginPath();
      g.moveTo(x - 2.4, 101);
      g.lineTo(x - 1.6, 60);
      g.lineTo(x + 1.6, 60);
      g.lineTo(x + 2.4, 101);
      g.closePath();
      fill(
        g,
        lin(g, x - 2, 0, x + 2, 0, [
          [0, '#9a6a3a'],
          [1, '#5a3a1a'],
        ]),
        1.2,
      );
      g.beginPath();
      g.moveTo(x - 4, 60);
      g.lineTo(x + 4, 60);
      g.lineTo(x + 3, 53);
      g.lineTo(x - 3, 53);
      g.closePath();
      fill(g, '#c8a070', 1.2);
      glowAt(g, x, 44, 20 * (1 + 0.06 * wave(6)), 'rgba(255,160,60,0.7)');
      flame(g, x, 54, 10, 18, 0.3, FIRE);
      flame(g, x, 54, 5, 10, 1.4, ['#ffffff', '#fff3b0', '#ffb02a']);
      for (let k = 0; k < 3; k++) {
        const u = cyc(1.2, k * 0.4);
        glowAt(
          g,
          x + 3 * Math.sin(u * 7 + k),
          38 - u * 18,
          2 * (1 - u) + 0.4,
          'rgba(255,210,120,0.95)',
          1 - u,
        );
      }
      hand(g, x, 76, sk, 1);
      break;
    }
    case 'staff': {
      const x = 85;
      g.beginPath();
      g.moveTo(x - 1.6, 104);
      g.lineTo(x - 1.2, 34);
      g.lineTo(x + 1.2, 34);
      g.lineTo(x + 1.6, 104);
      g.closePath();
      fill(
        g,
        lin(g, x - 2, 0, x + 2, 0, [
          [0, shade(P.col, 0.3)],
          [1, shade(P.col, -0.4)],
        ]),
        1.1,
      );
      const top = 26;
      glowAt(g, x, top, 18 * (1 + 0.08 * wave(2.6)), fxCol(P.fx));
      if (P.fx === 'frost') {
        g.beginPath();
        g.moveTo(x, top - 13);
        g.lineTo(x + 5, top - 2);
        g.lineTo(x + 2.5, top + 8);
        g.lineTo(x - 2.5, top + 8);
        g.lineTo(x - 5, top - 2);
        g.closePath();
        fill(
          g,
          lin(g, x - 5, top - 13, x + 5, top + 8, [
            [0, '#ffffff'],
            [0.5, '#9fe8ff'],
            [1, '#2a7ab8'],
          ]),
          1.2,
        );
        for (const sd of [-1, 1]) {
          g.beginPath();
          g.moveTo(x + sd * 3, top + 2);
          g.lineTo(x + sd * 8, top - 6);
          g.lineTo(x + sd * 5, top + 5);
          g.closePath();
          fill(g, '#cfefff', 0.9);
        }
      } else {
        // an orb in a claw
        for (const sd of [-1, 1]) {
          g.beginPath();
          g.moveTo(x + sd * 1, top + 9);
          g.quadraticCurveTo(x + sd * 8, top + 4, x + sd * 5.5, top - 6);
          ink(g, 2.4, INK);
          g.beginPath();
          g.moveTo(x + sd * 1, top + 9);
          g.quadraticCurveTo(x + sd * 8, top + 4, x + sd * 5.5, top - 6);
          ink(g, 1.2, shade(P.col, 0.3));
        }
        const core =
          P.fx === 'storm'
            ? '#d4c0ff'
            : P.fx === 'aurora'
              ? '#7ff8e0'
              : P.fx === 'sun'
                ? '#ffe58a'
                : '#ffffff';
        ellipse(g, x, top, 5.6, 5.6);
        fill(
          g,
          rad(g, x, top, 5.6, [
            [0, '#ffffff'],
            [0.45, core],
            [1, shade(core, -0.5)],
          ]),
          1.2,
        );
        if (P.fx === 'storm') {
          const fl = bustFlash();
          for (let k = 0; k < 3; k++) {
            const a = T * 3 + (k * TAU) / 3;
            g.beginPath();
            g.moveTo(x + Math.cos(a) * 3, top + Math.sin(a) * 3);
            g.lineTo(x + Math.cos(a + 0.4) * 7, top + Math.sin(a + 0.4) * 7);
            g.lineTo(x + Math.cos(a + 0.1) * 10, top + Math.sin(a + 0.1) * 10);
            ink(g, 0.9 + fl, '#f4eaff');
          }
        }
        if (P.fx === 'aurora') {
          // ribbons of aurora light curling round the orb
          g.save();
          g.globalCompositeOperation = 'lighter';
          for (let k = 0; k < 2; k++) {
            g.beginPath();
            for (let s = 0; s <= 14; s++) {
              const u = s / 14;
              const xx = x + Math.sin(u * 6 + T * 2 + k * 3) * (4 + u * 4);
              const yy = top - 4 - u * 18;
              if (s) g.lineTo(xx, yy);
              else g.moveTo(xx, yy);
            }
            g.strokeStyle = k ? 'rgba(180,120,255,0.6)' : 'rgba(95,242,214,0.7)';
            g.lineWidth = 1.6;
            g.stroke();
          }
          g.restore();
        }
      }
      hand(g, x, 74, sk, 1);
      break;
    }
    case 'shield': {
      // a tall ice shield in front of the left shoulder
      g.beginPath();
      g.moveTo(8, 66);
      g.quadraticCurveTo(22, 60, 36, 66);
      g.lineTo(36, 86);
      g.quadraticCurveTo(34, 98, 22, 106);
      g.quadraticCurveTo(10, 98, 8, 86);
      g.closePath();
      fill(g, metal(g, 8, 60, 36, 106, P.col), 1.7);
      g.beginPath();
      g.moveTo(11, 68.5);
      g.quadraticCurveTo(22, 63.6, 33, 68.5);
      g.lineTo(33, 86);
      g.quadraticCurveTo(31.5, 96, 22, 102.5);
      g.quadraticCurveTo(12.5, 96, 11, 86);
      g.closePath();
      ink(g, 1.4, shade(P.col, 0.45));
      if (P.fx === 'frost') {
        snowflake(g, 22, 82, 7, T * 0.3, '#ffffff');
        gem(g, 22, 82, 2, '#5ad8ff');
      } else {
        // a gold tower on the steel
        g.beginPath();
        g.moveTo(16, 92);
        g.lineTo(16, 76);
        g.lineTo(18, 76);
        g.lineTo(18, 78);
        g.lineTo(20.5, 78);
        g.lineTo(20.5, 76);
        g.lineTo(23.5, 76);
        g.lineTo(23.5, 78);
        g.lineTo(26, 78);
        g.lineTo(26, 76);
        g.lineTo(28, 76);
        g.lineTo(28, 92);
        g.closePath();
        fill(g, metal(g, 16, 76, 28, 92, '#ffcf5a'), 1.1);
        g.beginPath();
        g.moveTo(20.4, 92);
        g.lineTo(20.4, 86);
        g.quadraticCurveTo(22, 83.6, 23.6, 86);
        g.lineTo(23.6, 92);
        g.closePath();
        fill(g, '#3a2a1a', 0.7);
      }
      const sweep = cyc(4.5, 1);
      if (sweep < 0.3) {
        g.save();
        g.beginPath();
        g.moveTo(8, 66);
        g.quadraticCurveTo(22, 60, 36, 66);
        g.lineTo(36, 86);
        g.quadraticCurveTo(34, 98, 22, 106);
        g.quadraticCurveTo(10, 98, 8, 86);
        g.closePath();
        g.clip();
        const sx = 4 + (sweep / 0.3) * 40;
        g.fillStyle = 'rgba(255,255,255,0.4)';
        g.beginPath();
        g.moveTo(sx, 60);
        g.lineTo(sx + 5, 60);
        g.lineTo(sx - 10, 106);
        g.lineTo(sx - 15, 106);
        g.closePath();
        g.fill();
        g.restore();
      }
      break;
    }
    case 'dagger': {
      g.save();
      g.translate(80, 76);
      g.rotate(-0.18);
      g.beginPath();
      g.moveTo(-1.8, -6);
      g.lineTo(0, -30);
      g.lineTo(1.8, -6);
      g.closePath();
      fill(
        g,
        lin(g, -2, 0, 2, 0, [
          [0, '#ffffff'],
          [1, P.col],
        ]),
        1.1,
      );
      g.beginPath();
      g.rect(-5, -7, 10, 2.4);
      fill(g, '#c03a5a', 1);
      g.restore();
      hand(g, 80, 78, sk, 0.95);
      const gl = cyc(3, 0.5);
      if (gl < 0.2) twinkle(g, 79, 50, 4 * Math.sin((gl / 0.2) * Math.PI));
      break;
    }
    case 'sword': {
      const x = 85;
      const glow = P.fx === 'fire' ? 'rgba(255,140,50,0.75)' : 'rgba(255,230,140,0.8)';
      glowAt(g, x, 44, 20 * (1 + 0.06 * wave(4)), glow, 0.7);
      g.beginPath();
      g.moveTo(x - 3.2, 74);
      g.lineTo(x - 2.6, 18);
      g.lineTo(x, 10);
      g.lineTo(x + 2.6, 18);
      g.lineTo(x + 3.2, 74);
      g.closePath();
      fill(
        g,
        lin(g, x - 3, 0, x + 3, 0, [
          [0, '#ffffff'],
          [0.5, P.col],
          [1, shade(P.col, -0.4)],
        ]),
        1.3,
      );
      g.beginPath();
      g.moveTo(x, 14);
      g.lineTo(x, 72);
      ink(g, 0.7, 'rgba(255,255,255,0.8)');
      if (P.fx === 'fire') {
        let k = 0;
        for (const y of [26, 40, 54]) {
          flame(g, x - 3.5, y, 4.4, 9, k * 1.3, FIRE);
          flame(g, x + 3.5, y + 6, 4.4, 9, k * 2.1 + 0.6, FIRE);
          k++;
        }
      }
      // crossguard and grip
      g.beginPath();
      g.moveTo(x - 10, 74);
      g.quadraticCurveTo(x, 70, x + 10, 74);
      g.lineTo(x + 10, 77.4);
      g.quadraticCurveTo(x, 73.6, x - 10, 77.4);
      g.closePath();
      fill(g, metal(g, x - 10, 70, x + 10, 78, '#ffcf5a'), 1.2);
      gem(g, x, 75, 1.6, P.fx === 'fire' ? '#ff4a1a' : '#ffe35a', false);
      hand(g, x, 83, sk, 1);
      const gl = cyc(3.4, 0.2);
      if (gl < 0.25) twinkle(g, x, 12 + gl * 160, 3.4 * Math.sin((gl / 0.25) * Math.PI));
      break;
    }
    case 'hammer': {
      const x = 85;
      g.beginPath();
      g.moveTo(x - 1.8, 104);
      g.lineTo(x - 1.8, 34);
      g.lineTo(x + 1.8, 34);
      g.lineTo(x + 1.8, 104);
      g.closePath();
      fill(
        g,
        lin(g, x - 2, 0, x + 2, 0, [
          [0, '#8a5a34'],
          [1, '#3a2010'],
        ]),
        1.1,
      );
      glowAt(g, x, 28, 18 * (1 + 0.06 * wave(3)), fxCol(P.fx), 0.8);
      g.beginPath();
      g.rect(x - 11, 20, 22, 14);
      fill(g, metal(g, x - 11, 20, x + 11, 34, P.col), 1.6);
      g.beginPath();
      g.rect(x - 13, 22, 3, 10);
      g.rect(x + 10, 22, 3, 10);
      fill(g, metal(g, x - 13, 22, x + 13, 32, shade(P.col, -0.2)), 1.2);
      if (P.fx === 'frost') {
        for (const [dx, h] of [
          [-6, 7],
          [0, 10],
          [6, 6],
        ] as const) {
          g.beginPath();
          g.moveTo(x + dx - 2, 20.5);
          g.lineTo(x + dx, 20.5 - h);
          g.lineTo(x + dx + 2, 20.5);
          g.closePath();
          fill(
            g,
            lin(g, 0, 20 - h, 0, 21, [
              [0, '#ffffff'],
              [1, '#7fd4ff'],
            ]),
            0.9,
          );
        }
      } else {
        ellipse(g, x, 27, 3.6, 3.6);
        fill(
          g,
          rad(g, x, 27, 3.6, [
            [0, '#ffffff'],
            [0.4, '#ffe35a'],
            [1, '#e0701a'],
          ]),
          1,
        );
        for (let k = 0; k < 3; k++) {
          const u = cyc(1.4, k * 0.45);
          glowAt(
            g,
            x - 8 + k * 8 + 2 * Math.sin(u * 7),
            18 - u * 14,
            1.8 * (1 - u) + 0.4,
            'rgba(255,220,120,0.95)',
            1 - u,
          );
        }
      }
      hand(g, x, 70, sk, 1);
      break;
    }
    case 'claws': {
      // a clawed gauntlet raised, red slashes flashing in the air
      const x = 82;
      const y = 74;
      for (const k of [-1, 0, 1]) {
        g.beginPath();
        g.moveTo(x + k * 3.4 - 1.2, y - 4);
        g.quadraticCurveTo(x + k * 4.4 + 1, y - 16, x + k * 5.4 + 2.6, y - 22);
        g.lineTo(x + k * 3.4 + 1.6, y - 4);
        g.closePath();
        fill(
          g,
          lin(g, x, y - 22, x, y - 4, [
            [0, '#ffffff'],
            [1, '#8a8a9a'],
          ]),
          1,
        );
      }
      g.beginPath();
      g.moveTo(x - 7, y + 10);
      g.lineTo(x - 6, y - 5);
      g.lineTo(x + 6, y - 5);
      g.lineTo(x + 7, y + 10);
      g.closePath();
      fill(g, metal(g, x - 7, y - 5, x + 7, y + 10, '#4a3a44'), 1.3);
      const u = cyc(2.6, 0.3);
      if (u < 0.35) {
        const a = 1 - u / 0.35;
        g.save();
        g.globalAlpha = a;
        for (const k of [0, 1, 2]) {
          g.beginPath();
          g.moveTo(58 + k * 6, 20 + k * 3);
          g.quadraticCurveTo(70 + k * 5, 34 + k * 2, 74 + k * 4, 54);
          ink(g, 2.2, '#ff3a5a');
          g.beginPath();
          g.moveTo(58 + k * 6, 20 + k * 3);
          g.quadraticCurveTo(70 + k * 5, 34 + k * 2, 74 + k * 4, 54);
          ink(g, 0.8, '#ffd0d8');
        }
        g.restore();
      }
      break;
    }
    default:
      break;
  }
}

// ------------------------------------------------------------------ particles in front

function fxFront(g: G, L: Look): void {
  const T = bustTime();
  switch (L.fx) {
    case 'frost':
      for (let k = 0; k < 5; k++) {
        const u = cyc(6 + k, k * 1.9);
        snowflake(
          g,
          ((k * 23 + 9) % 92) + 3 * Math.sin(T + k),
          -4 + u * 108,
          1.5 + (k % 3) * 0.5,
          T * 0.6 + k,
        );
      }
      break;
    case 'fire':
      for (let k = 0; k < 6; k++) {
        const u = cyc(2.4 + (k % 3) * 0.5, k * 0.61);
        glowAt(
          g,
          ((k * 31 + 7) % 90) + 3 * Math.sin(u * 6 + k),
          104 - u * 110,
          2.2 * (1 - u) + 0.5,
          'rgba(255,200,110,0.95)',
          1 - u,
        );
      }
      break;
    case 'sun':
      for (let k = 0; k < 6; k++) {
        const u = cyc(3.2 + (k % 3) * 0.6, k * 0.77);
        glowAt(
          g,
          ((k * 29 + 11) % 90) + 2 * Math.sin(u * 5 + k),
          104 - u * 110,
          1.8 * (1 - u) + 0.6,
          'rgba(255,236,150,0.95)',
          1 - u,
        );
      }
      break;
    case 'shadow':
      for (let k = 0; k < 5; k++) {
        const u = cyc(3 + k * 0.4, k * 0.9);
        ellipse(g, ((k * 37 + 5) % 92) + 4 * Math.sin(T + k), 104 - u * 40, 4 + u * 6, 3 + u * 4);
        g.fillStyle = `rgba(20,8,16,${0.5 * (1 - u)})`;
        g.fill();
      }
      break;
    case 'storm': {
      const fl = bustFlash();
      if (fl > 0) {
        bolt(g, 14, 4, 1.3, `rgba(240,230,255,${fl})`, 1.4);
        bolt(g, 90, 10, 1, `rgba(240,230,255,${fl})`, 1.2);
      }
      break;
    }
    case 'nature':
    case 'aurora':
      for (let k = 0; k < 5; k++) {
        const u = cyc(4 + k * 0.5, k * 1.1);
        const a = Math.sin(u * Math.PI);
        glowAt(
          g,
          ((k * 27 + 13) % 90) + 3 * Math.sin(T + k),
          90 - u * 70,
          1.6 + a,
          L.fx === 'aurora' ? 'rgba(120,255,220,0.9)' : 'rgba(200,255,140,0.9)',
          a,
        );
      }
      break;
    default:
      break;
  }
}

// ------------------------------------------------------------------ the outfits

const S = SKIN;

const LOOKS: Readonly<Record<SkinId, Look>> = {
  frost: {
    back: ['#5aa8e0', '#0c2238', 'snow', false],
    phase: 0.4,
    skin: S.warm,
    face: { jaw: 0.5, iris: '#4a8ae0', brow: '#5a3a24', mouth: 'smile', beard: 'stubble' },
    hair: { kind: 'swept', col: '#6a4428' },
    hat: { kind: 'hood', col: '#2f6688', trim: '#f4ecdc' },
    body: { kind: 'parka', col: '#2f6688', trim: '#ff7a3a', fur: '#f4ecdc' },
    prop: { kind: 'torch', col: '#9a6a3a', fx: 'fire' },
  },
  pine: {
    back: ['#6ab858', '#0e2410', 'dust', false],
    phase: 1.1,
    skin: S.fair,
    face: {
      jaw: 0.1,
      iris: '#3fae7a',
      brow: '#8a3a1a',
      mouth: 'smirk',
      lash: true,
      freckles: true,
      slant: 0.4,
    },
    hair: { kind: 'pony', col: '#b8541e' },
    hat: { kind: 'cowl', col: '#3d6638', trim: '#e8c15a' },
    body: { kind: 'leather', col: '#3d6638', trim: '#6a4a2a' },
    prop: { kind: 'bow', col: '#c8a070', fx: 'nature' },
    fx: 'nature',
  },
  aurora: {
    back: ['#7d6ad8', '#120a34', 'light', true],
    phase: 2.2,
    skin: S.deep,
    face: {
      jaw: 0,
      iris: '#3ae0c0',
      brow: '#e8e4f4',
      mouth: 'smile',
      lash: true,
      glow: 'rgba(95,242,214,0.6)',
      lid: 0.22,
    },
    hair: { kind: 'long', col: '#f0ecff' },
    hat: { kind: 'circlet', col: '#e8ecff', trim: '#e8ecff', gem: '#5ff2d6' },
    body: { kind: 'robe', col: '#45378a', trim: '#5ff2d6' },
    prop: { kind: 'staff', col: '#c8b8ee', fx: 'aurora' },
    aura: 'rgba(95,242,214,0.45)',
    fx: 'aurora',
  },
  glacier: {
    back: ['#9fd4ec', '#123048', 'snow', false],
    phase: 0.9,
    skin: S.fair,
    face: { jaw: 0.8, iris: '#5aaee8', brow: '#c8a050', mouth: 'set', slant: 0.5, lid: 0.24 },
    hair: { kind: 'crop', col: '#f0d070' },
    hat: { kind: 'none', col: '#a9d4e8' },
    body: { kind: 'plate', col: '#7fb4d0', trim: '#e8f6ff' },
    prop: { kind: 'shield', col: '#a9d4e8', fx: 'frost' },
    fx: 'frost',
  },
  hunter: {
    back: ['#b08a64', '#24160c', 'dust', false],
    phase: 2.8,
    skin: S.tan,
    face: {
      jaw: 1,
      iris: '#8a6a2a',
      brow: '#3a2416',
      mouth: 'grin',
      beard: 'full',
      beardCol: '#5a3a22',
      lid: 0.2,
      slant: 0.5,
      scar: true,
    },
    hair: { kind: 'none', col: '#4a2e1c' },
    hat: { kind: 'wolf', col: '#857262' },
    body: { kind: 'leather', col: '#5e5044', trim: '#3b3229', fur: '#c9b79c' },
    prop: { kind: 'axe', col: '#c8d2dc' },
  },
  raven: {
    back: ['#5a4a8a', '#08060e', 'storm', false],
    phase: 1.7,
    skin: '#f4dccc',
    face: {
      jaw: 0,
      iris: '#d8304a',
      brow: '#1c1c24',
      mouth: 'smirk',
      lash: true,
      lid: 0.3,
      slant: 0.6,
      glow: 'rgba(255,60,90,0.45)',
    },
    hair: { kind: 'bob', col: '#22222e' },
    hat: { kind: 'raven', col: '#262636', trim: '#b33a5a' },
    body: { kind: 'feathers', col: '#262636', trim: '#b33a5a' },
    prop: { kind: 'dagger', col: '#d8dce8', fx: 'shadow' },
  },
  ember: {
    back: ['#ff6a2a', '#2a0804', 'embers', false],
    phase: 0.6,
    skin: S.warm,
    face: {
      jaw: 0.7,
      iris: '#ffae2a',
      brow: '#a82a12',
      mouth: 'grin',
      glow: 'rgba(255,160,60,0.6)',
      slant: 0.5,
      lid: 0.18,
      scar: true,
    },
    hair: { kind: 'wild', col: '#e8481a' },
    hat: { kind: 'crown', col: '#ffcf5a', crown: 'flames', gem: '#ff4a1a' },
    body: { kind: 'plate', col: '#5a2a24', trim: '#ffd27a' },
    prop: { kind: 'sword', col: '#ffd0a0', fx: 'fire' },
    fx: 'fire',
  },
  blizzard: {
    back: ['#7a98b8', '#0a1622', 'storm', false],
    phase: 2.4,
    skin: S.fair,
    face: {
      jaw: 1,
      iris: '#5fc8ff',
      brow: '#e6eef4',
      mouth: 'set',
      beard: 'full',
      beardCol: '#e6eef4',
      lid: 0.26,
      slant: 0.7,
      glow: 'rgba(95,200,255,0.5)',
    },
    hair: { kind: 'none', col: '#e6eef4' },
    hat: { kind: 'horned', col: '#7a8b9a', trim: '#5fc8ff' },
    body: { kind: 'regal', col: '#4b5a68', trim: '#5fc8ff', fur: '#e6eef4' },
    prop: { kind: 'hammer', col: '#9aaabc', fx: 'frost' },
    fx: 'frost',
  },
  bastion: {
    back: ['#8a8a96', '#121216', 'steel', false],
    phase: 3.1,
    skin: S.deep,
    face: { jaw: 0.6, iris: '#a87a3a', brow: '#2a1a14', mouth: 'smirk', lash: true, lid: 0.2, slant: 0.4 },
    hair: { kind: 'none', col: '#1c1418' },
    hat: { kind: 'knight', col: '#6a6a74', trim: '#d9a441' },
    body: { kind: 'plate', col: '#55555e', trim: '#d9a441' },
    prop: { kind: 'shield', col: '#7a7a86', fx: 'steel' },
  },
  solstice: {
    back: ['#ffd27a', '#3a2406', 'light', true],
    phase: 1.4,
    skin: S.tan,
    face: {
      jaw: 0.1,
      iris: '#e08a1a',
      brow: '#a87a2a',
      mouth: 'smile',
      lash: true,
      glow: 'rgba(255,220,120,0.5)',
    },
    hair: { kind: 'pony', col: '#ffd86a' },
    hat: { kind: 'crown', col: '#ffcf5a', crown: 'rays' },
    body: { kind: 'robe', col: '#f2ead2', trim: '#e0b040' },
    prop: { kind: 'sword', col: '#fff4c8', fx: 'sun' },
    aura: 'rgba(255,220,120,0.5)',
    fx: 'sun',
  },
  phoenix: {
    back: ['#ff7a2a', '#3a0806', 'embers', true],
    phase: 0.2,
    skin: S.warm,
    face: {
      jaw: 0,
      iris: '#ffb43a',
      brow: '#c8341a',
      mouth: 'smile',
      lash: true,
      glow: 'rgba(255,170,60,0.7)',
      lid: 0.2,
      slant: 0.4,
    },
    hair: { kind: 'long', col: '#ff6a24' },
    hat: { kind: 'crown', col: '#ffcf5a', crown: 'phoenix', gem: '#ff4a1a' },
    body: { kind: 'plate', col: '#c0301a', trim: '#ffcf5a' },
    prop: { kind: 'sword', col: '#ffe0b0', fx: 'fire' },
    fx: 'fire',
  },
  winterking: {
    back: ['#5a8ad8', '#06102a', 'snow', true],
    phase: 2.9,
    skin: S.fair,
    face: {
      jaw: 0.9,
      iris: '#8fdcff',
      brow: '#dfe6f0',
      mouth: 'set',
      beard: 'short',
      beardCol: '#e6ecf4',
      lid: 0.22,
      slant: 0.3,
      glow: 'rgba(143,220,255,0.5)',
    },
    hair: { kind: 'swept', col: '#e6ecf4' },
    hat: { kind: 'crown', col: '#bfe8ff', crown: 'spires', trim: '#c8d8f0', gem: '#5ac8ff' },
    body: { kind: 'regal', col: '#1f3f7a', trim: '#9fe6ff' },
    prop: { kind: 'staff', col: '#dfe9f7', fx: 'frost' },
    fx: 'frost',
  },
  stormcaller: {
    back: ['#8a6ae0', '#0e0628', 'storm', true],
    phase: 1.9,
    skin: S.deep,
    face: {
      jaw: 0.7,
      iris: '#d4c0ff',
      brow: '#f0ecff',
      mouth: 'smirk',
      glow: 'rgba(200,170,255,0.75)',
      lid: 0.2,
      slant: 0.5,
    },
    hair: { kind: 'wild', col: '#f4f0ff' },
    hat: { kind: 'crown', col: '#2e1a60', crown: 'bolts', gem: '#b48cff' },
    body: { kind: 'robe', col: '#45288a', trim: '#ffe35a' },
    prop: { kind: 'staff', col: '#3a2a5a', fx: 'storm' },
    fx: 'storm',
  },
  frostempress: {
    back: ['#7fd4e0', '#06222a', 'snow', true],
    phase: 0.8,
    skin: '#fbe4d6',
    face: {
      jaw: 0,
      iris: '#5ad8e8',
      brow: '#cfe8f0',
      mouth: 'smile',
      lash: true,
      glow: 'rgba(166,246,255,0.6)',
      lid: 0.2,
    },
    hair: { kind: 'long', col: '#eaf8ff' },
    hat: { kind: 'crown', col: '#c8f4ff', crown: 'tiara', trim: '#f4fbff', gem: '#ff9ad2' },
    body: { kind: 'robe', col: '#358c9e', trim: '#f4fbff' },
    prop: { kind: 'staff', col: '#e8fbff', fx: 'frost' },
    aura: 'rgba(166,246,255,0.5)',
    fx: 'frost',
  },
  sunforge: {
    back: ['#ffb43a', '#2a1404', 'sparks', true],
    phase: 2.6,
    skin: S.tan,
    face: {
      jaw: 1,
      iris: '#ffcf3a',
      brow: '#3c2a12',
      mouth: 'grin',
      beard: 'stubble',
      glow: 'rgba(255,210,80,0.6)',
      lid: 0.16,
      slant: 0.4,
    },
    hair: { kind: 'none', col: '#3c2a12' },
    hat: { kind: 'titan', col: '#e2aa32', trim: '#fff2b0', gem: '#ffe35a' },
    body: { kind: 'plate', col: '#c08a24', trim: '#fff2b0' },
    prop: { kind: 'hammer', col: '#e2aa32', fx: 'sun' },
    fx: 'sun',
  },
  shadowfang: {
    back: ['#8a1a3a', '#080306', 'storm', false],
    phase: 1.3,
    skin: '#e8cdbd',
    face: {
      jaw: 0.6,
      iris: '#ff2a4a',
      brow: '#140a12',
      mouth: 'set',
      glow: 'rgba(255,40,70,0.9)',
      lid: 0.32,
      slant: 0.8,
    },
    hair: { kind: 'none', col: '#140a12' },
    hat: { kind: 'fang', col: '#2a0e1c', trim: '#ff3a5a' },
    body: { kind: 'feathers', col: '#3c1226', trim: '#ff3a5a' },
    prop: { kind: 'claws', col: '#8a8a9a', fx: 'shadow' },
    fx: 'shadow',
  },
};

/** The figure is drawn a little larger than the frame, like the heroes. */
const ZOOM = 1.07;

/** Paint outfit `id` as its character's bust into the current 100×100 space of `g`. */
export function paintChiefBust(g: G, id: SkinId, t = 0): void {
  const L = LOOKS[id] ?? LOOKS.frost;
  const [a, b, m, rays] = L.back;
  beginBust(t, L.phase, shade(a, 0.45));
  g.save();
  background(g, a, b, m, rays);
  const T = bustTime();
  const br = T ? wave(1.9, L.phase) : 0;
  g.translate(50, 108);
  g.scale(ZOOM * (1 + 0.006 * br), ZOOM * (1 + 0.016 * br));
  g.translate(-50, -108);
  if (L.aura) glowAt(g, 50, 40, 40, L.aura, 0.8 + 0.2 * wave(1.4));
  if (hasSkinArt(id) && id !== 'frost') {
    // the legendary's signature behind the figure (wings, spires, clouds, halo, smoke)
    g.save();
    g.translate(50, 50);
    drawSkinBehind(g, id, { R: 25, t: T, hi: true });
    g.restore();
  }
  if (PROP_BEHIND.has(L.prop.kind)) propBehind(g, L);
  hatBack(g, L);
  hairBack(g, L);
  body(g, L);
  neck(g, L.skin, 7);
  face(g, L);
  hairFront(g, L);
  hatFront(g, L);
  propFront(g, L);
  fxFront(g, L);
  g.restore();
  endBust();
}
