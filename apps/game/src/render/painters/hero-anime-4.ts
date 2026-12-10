/**
 * Anime-style hero busts (see `hero-anime.ts` and the kit in `anime-kit.ts`): Solenne Sunforge, the
 * sun paladin, Zara Quickfuse, the alchemist, and Ivy Thornwood, the druid. hero-art imports this
 * file back (through hero-anime.ts), so the top level only declares functions and plain constants.
 */
import type { HeroId } from '@thawline/content';
import {
  EYES,
  GOLD,
  LW,
  SKINS,
  backHair,
  bodyPath,
  capPath,
  clothFill,
  ear,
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
  handOpen,
  locksPath,
  magicCircle,
  paintBrows,
  paintHead,
  paintLocks,
  paintNeck,
  ribbon,
  rimLight,
  sideLocks,
  sparkle,
  tint,
  withHead,
  type BodyRig,
  type FaceSpec,
  type HairTone,
  type HeadRig,
  type Lock,
  type Metal,
  type Pt,
} from './anime-kit';
import type { BustPainter } from './hero-anime';
import { bustDress, bustTime, cyc, ellipse, lin, rad, wave, type G } from './hero-art';

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ shared helpers

/** Where the head-space point (rig.x + dx, rig.y + dy) lands once the head is tilted. */
function headPt(rig: HeadRig, dx: number, dy: number): [number, number] {
  const t = rig.tilt ?? 0;
  const px = rig.x;
  const py = rig.y + rig.r * 1.5;
  const ux = dx;
  const uy = rig.y + dy - py;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [px + ux * c - uy * s, py + ux * s + uy * c];
}

/** `withHead`, with the face stretched by (sx, sy) about the skull centre: a longer or a rounder face. */
function withFace(g: G, rig: HeadRig, sx: number, sy: number, paint: () => void): void {
  withHead(g, rig, () => {
    g.save();
    g.translate(rig.x, rig.y);
    g.scale(sx, sy);
    g.translate(-rig.x, -rig.y);
    paint();
    g.restore();
  });
}

/** `paintNeck` under a face stretched by `withFace` (so the jaw's shadow lines up), still reaching `to`. */
function neckFor(g: G, rig: HeadRig, sx: number, sy: number, w: number, to: number): void {
  g.save();
  g.translate(rig.x, rig.y);
  g.scale(sx, sy);
  g.translate(-rig.x, -rig.y);
  paintNeck(g, rig, { w, to: rig.y + (to - rig.y) / sy });
  g.restore();
}

/**
 * Starts a path with the angel ring's band over the crown (the shape the kit's `angelRing` fills):
 * `rr` its radius in skull radii, a jagged lower edge. Fill it inside a clip to the hair.
 */
function ringBand(g: G, rig: HeadRig, rr: number): void {
  const { x, y, r } = rig;
  const cx = x - r * 0.06;
  const cy = y + r * 0.02;
  const R0 = r * rr;
  const n = 18;
  const A0 = Math.PI * 1.08;
  const A1 = Math.PI * 1.9;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const an = A0 + ((A1 - A0) * i) / n;
    g.lineTo(cx + Math.cos(an) * (R0 + r * 0.05), cy + Math.sin(an) * (R0 + r * 0.05));
  }
  for (let i = n; i >= 0; i--) {
    const an = A0 + ((A1 - A0) * i) / n;
    const R = R0 - r * (i % 2 ? 0.2 : 0.07) * (0.4 + 0.6 * Math.sin((i / n) * Math.PI));
    g.lineTo(cx + Math.cos(an) * R, cy + Math.sin(an) * R);
  }
  g.closePath();
}

/** Appends a leaf from its stem at (x, y) along `ang`, `len` long and about `w` wide. */
function leafPath(g: G, x: number, y: number, len: number, w: number, ang: number): void {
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

/** Appends a leaf's midrib (see `leafPath`). */
function ribPath(g: G, x: number, y: number, len: number, ang: number): void {
  g.moveTo(x, y);
  g.quadraticCurveTo(
    x + Math.cos(ang) * len * 0.5 - Math.sin(ang) * len * 0.04,
    y + Math.sin(ang) * len * 0.5 + Math.cos(ang) * len * 0.04,
    x + Math.cos(ang) * len * 0.86,
    y + Math.sin(ang) * len * 0.86,
  );
}

/** Ivory plate: lit top left, a warm honey shadow at the bottom right. */
const ivory = (g: G, x0: number, y0: number, x1: number, y1: number): CanvasGradient =>
  lin(g, x0, y0, x1, y1, [
    [0, '#fffaee'],
    [0.4, '#f3e3c6'],
    [0.76, '#d8b688'],
    [1, '#a07a4a'],
  ]);
/** The plate's line art and its cel shadow wash. */
const PLATE_LINE = '#4a2a14';
const PLATE_SHADE = 'rgba(176,104,40,0.32)';

/** A metal fill: highlight, base, shadow. */
const metalFill = (g: G, x0: number, y0: number, x1: number, y1: number, m: Metal): CanvasGradient =>
  lin(g, x0, y0, x1, y1, [
    [0, m.hi],
    [0.45, m.base],
    [1, m.low],
  ]);

// ------------------------------------------------------------------ Solenne Sunforge

/** Solenne's rigs: head tilted toward the sun she raises, face turned a little to the viewer's left. */
const SOL_HEAD = { x: 52.5, y: 37.5, r: 16.2, tilt: 0.1, turn: -0.12, shape: 'old' } as const;
/** Her face drawn a little longer and narrower: a mature, regal oval. */
const SOL_FACE = [0.95, 1.05] as const;
const SOL_BODY: BodyRig = { x: 53, neckY: 67, shoulderY: 74, w: 31, turn: 0.1, neck: 6.4 };
/** The sun disc behind her head. */
const SOL_SUN = { x: 54, y: 33, r: 24 } as const;
/** The spear: gripped at (x, y), the shaft running along `ang` to the sun blade `len` away. */
const SOL_SPEAR = { x: 17.5, y: 89, ang: -Math.PI / 2 + 0.13, len: 49 } as const;
/** Her free hand raised beside her shoulder: the palm's centre and the fingers' angle. */
const SOL_HAND = { x: 83.5, y: 64.5, ang: -Math.PI / 2 + 0.14 } as const;
const CRIMSON = '#c8202e';

function solenne(g: G): void {
  const T = bustTime();
  const rig: HeadRig = { ...SOL_HEAD, skin: SKINS.deep };
  // cream hair with honey cel shadows, and a deeper gold underneath, so it parts from the sun
  const hair = hairTone('#fcebc0', {
    light: '#fffaf0',
    dark: '#cc7e2c',
    line: '#5a2a08',
    sheen: '#ffffff',
  });
  const under = hairTone('#eab86c', { light: '#f8d898', dark: '#a05a1a', line: '#4a2206' });
  const pulse = T ? 0.5 + 0.5 * wave(1.4) : 0.5;
  solSun(g, pulse);
  solCape(g);
  withHead(g, rig, () =>
    paintLocks(g, backHair(rig, { n: 7, len: 1.9, flare: 0.3, w: 0.84, sway: 0.03 }), {
      tone: under,
      shadow: 0.4,
      sheen: 0,
      sep: 0,
      rim: 0.5,
      strands: false,
    }),
  );
  solArmour(g);
  bustDress(g);
  neckFor(g, rig, ...SOL_FACE, 4.6, 68.5);
  solGorget(g);
  solBraid(g, rig, hair);
  withFace(g, rig, ...SOL_FACE, () => solHead(g, rig, hair));
  solSpear(g, rig, pulse);
  solHand(g, rig, pulse);
  // golden motes rising through the light
  embers(g, {
    seed: 23,
    n: 16,
    x0: 6,
    x1: 94,
    y0: 8,
    y1: 102,
    speed: 7,
    size: 1.05,
    core: 'rgba(255,250,210,1)',
    halo: 'rgba(255,196,80,0.9)',
    drift: 2.5,
  });
}

/** The sun disc behind her head: a turning crown of rays, an engraved ring, a flare pulsing out. */
function solSun(g: G, pulse: number): void {
  const T = bustTime();
  const { x, y, r } = SOL_SUN;
  glow(g, x, y + 4, 58, 'rgba(255,206,100,0.9)', 0.42 + 0.12 * pulse);
  if (T) {
    const u = cyc(3.4, 0.6);
    g.beginPath();
    g.arc(x, y, r + 3 + u * 30, 0, TAU);
    g.strokeStyle = 'rgba(255,246,200,0.95)';
    g.globalAlpha = 0.7 * (1 - u);
    g.lineWidth = 2.4 * (1 - u) + 0.4;
    g.stroke();
    g.globalAlpha = 1;
  }
  g.save();
  g.translate(x, y);
  g.rotate(T * 0.16);
  g.beginPath();
  for (let k = 0; k < 16; k++) {
    const an = (k / 16) * TAU;
    const long = k % 2 === 0;
    const r1 = r * (long ? 1.78 : 1.42);
    const hw = long ? 0.13 : 0.1;
    g.moveTo(Math.cos(an - hw) * r * 0.96, Math.sin(an - hw) * r * 0.96);
    g.lineTo(Math.cos(an) * r1, Math.sin(an) * r1);
    g.lineTo(Math.cos(an + hw) * r * 0.96, Math.sin(an + hw) * r * 0.96);
    g.closePath();
  }
  g.fillStyle = rad(g, 0, 0, r * 1.78, [
    [0.5, 'rgba(255,250,222,1)'],
    [0.72, 'rgba(255,206,96,0.95)'],
    [1, 'rgba(255,150,40,0.7)'],
  ]);
  g.globalAlpha = 0.9;
  g.fill();
  g.strokeStyle = 'rgba(176,90,14,0.7)';
  g.lineWidth = 0.55;
  g.stroke();
  g.globalAlpha = 1;
  g.restore();
  // the disc: a deep amber heart behind her head (so the cream hair stands out), bright at the rim
  ellipse(g, x, y, r, r);
  g.fillStyle = rad(g, x, y, r, [
    [0, '#f07a1a'],
    [0.55, '#fa9a2c'],
    [0.8, '#ffc04a'],
    [0.94, '#ffe8a0'],
    [1, '#ffcc5a'],
  ]);
  g.fill();
  g.strokeStyle = '#a85a0a';
  g.lineWidth = 0.9;
  g.stroke();
  // the engraved ring, its ticks turning the other way
  g.save();
  g.translate(x, y);
  g.rotate(-T * 0.3);
  g.beginPath();
  g.arc(0, 0, r * 0.86, 0, TAU);
  for (let i = 0; i < 28; i++) {
    const an = (i / 28) * TAU;
    g.moveTo(Math.cos(an) * r * 0.86, Math.sin(an) * r * 0.86);
    g.lineTo(Math.cos(an) * r * (i % 2 ? 0.92 : 0.96), Math.sin(an) * r * (i % 2 ? 0.92 : 0.96));
  }
  g.strokeStyle = 'rgba(190,100,16,0.75)';
  g.lineWidth = 0.55;
  g.stroke();
  g.restore();
}

/** The crimson cape falling behind her shoulders. */
function solCape(g: G): void {
  const T = bustTime();
  const fl = T ? wave(1.3, 0.5) : 0;
  const cape = (): void => {
    g.beginPath();
    g.moveTo(32, 70);
    g.bezierCurveTo(16, 73, 8 - fl, 86, 2 - fl * 1.5, 104);
    g.lineTo(102 + fl * 1.5, 104);
    g.bezierCurveTo(98 + fl, 86, 90, 72, 74, 69);
    g.closePath();
  };
  cape();
  g.fillStyle = lin(g, 0, 68, 0, 104, [
    [0, '#f0404a'],
    [0.5, '#b8162a'],
    [1, '#5a0612'],
  ]);
  g.fill();
  g.strokeStyle = '#3a0408';
  g.lineWidth = LW.sil;
  g.stroke();
  folds(
    g,
    [
      { x0: 12, y0: 82, x1: 8 - fl, y1: 103, bend: -0.6, w: 1.4 },
      { x0: 17, y0: 80, x1: 15, y1: 103, bend: 0.5, w: 1.1 },
      { x0: 89, y0: 80, x1: 93 + fl, y1: 103, bend: 0.6, w: 1.4 },
      { x0: 85, y0: 82, x1: 86, y1: 103, bend: -0.4, w: 1 },
    ],
    'rgba(60,4,12,0.55)',
    'rgba(255,170,160,0.5)',
  );
}

/**
 * One domed pauldron: a lower lame and the dome in ivory plate, a warm cel shadow down its far side,
 * a gold rim inset round the dome with an engraved line inside it, and a small sun boss.
 */
function pauldron(g: G, cx: number, cy: number, sd: -1 | 1, sc: number, rot: number): void {
  g.save();
  g.translate(cx, cy);
  g.rotate(rot);
  g.scale(sd * sc, sc);
  const lame = (): void => {
    g.beginPath();
    g.moveTo(-11.5, 4);
    g.quadraticCurveTo(0, 0.5, 12.5, 3);
    g.lineTo(13.4, 10);
    g.quadraticCurveTo(0.5, 14, -11, 10.8);
    g.closePath();
  };
  const dome = (): void => {
    g.beginPath();
    g.moveTo(-12.4, 5.6);
    g.bezierCurveTo(-12.8, -4, -5, -9.6, 1, -9.6);
    g.bezierCurveTo(8, -9.6, 13.8, -4, 13.2, 4.6);
    g.quadraticCurveTo(0.4, 9.4, -12.4, 5.6);
    g.closePath();
  };
  // the lame under the dome, its hem a plain gold line
  lame();
  g.fillStyle = ivory(g, -8, 1, 8, 14);
  g.fill();
  g.strokeStyle = PLATE_LINE;
  g.lineWidth = LW.inner / sc;
  g.stroke();
  g.beginPath();
  g.moveTo(12.8, 9.2);
  g.quadraticCurveTo(0.5, 12.9, -10.6, 9.9);
  g.strokeStyle = GOLD.mid;
  g.lineWidth = 1.1 / sc;
  g.stroke();
  dome();
  g.fillStyle = ivory(g, -8, -10, 8, 9);
  g.fill();
  // the cel shadow: a crisp crescent down the far side and along the lower edge
  g.beginPath();
  g.moveTo(-12.2, 5.4);
  g.quadraticCurveTo(0.4, 9.2, 13.2, 4.6);
  g.bezierCurveTo(13.8, -4, 8, -9.6, 1, -9.6);
  g.bezierCurveTo(7.5, -6.5, 9.5, -1, 8.6, 3);
  g.quadraticCurveTo(0, 6.2, -12.4, 2.4);
  g.closePath();
  g.fillStyle = PLATE_SHADE;
  g.fill();
  dome();
  g.strokeStyle = PLATE_LINE;
  g.stroke();
  // the gold: the hem of the dome and a rim inset round it
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(13, 4.4);
      g.quadraticCurveTo(0.4, 9, -12.2, 5.4);
      g.moveTo(-10.4, 4.4);
      g.bezierCurveTo(-10.8, -3.2, -4.4, -7.8, 1, -7.8);
      g.bezierCurveTo(7, -7.8, 11.8, -3.2, 11.3, 3.8);
    },
    1.05 / sc,
  );
  // the engraved line inside the rim, and a gleam across the dome
  g.beginPath();
  g.moveTo(-7.8, 3.4);
  g.bezierCurveTo(-8, -1.8, -3.4, -5.4, 1, -5.4);
  g.bezierCurveTo(5.4, -5.4, 9, -1.8, 8.6, 3);
  g.strokeStyle = 'rgba(150,88,30,0.85)';
  g.lineWidth = 0.42 / sc;
  g.stroke();
  g.beginPath();
  g.moveTo(-6.6, -1.4);
  g.quadraticCurveTo(-3.6, -4.6, 0.5, -4.6);
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 0.9;
  g.stroke();
  // the sun boss
  ellipse(g, 1, 0.8, 2.5, 2.5);
  g.fillStyle = metalFill(g, -1.6, -1.8, 3.6, 3.4, GOLD);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5 / sc;
  g.stroke();
  gem(g, 1, 0.8, 1.35, '#ff6a1a', { setting: null, glow: 0 });
  g.restore();
}

function solArmour(g: G): void {
  const b = SOL_BODY;
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 18, 70, 88, 104, '#a8182a');
  g.fill();
  g.strokeStyle = '#1e0c04';
  g.lineWidth = LW.sil;
  g.stroke();
  // the breastplate: ivory, a warm shade down its far half, gold trims and the sun emblem
  const plate = (): void => {
    g.beginPath();
    g.moveTo(30.5, 104);
    g.bezierCurveTo(30.5, 92, 33, 82, 40, 76.5);
    g.quadraticCurveTo(53, 70.5, 66, 76.5);
    g.bezierCurveTo(73, 82, 75.5, 92, 75.5, 104);
    g.closePath();
  };
  plate();
  g.fillStyle = ivory(g, 36, 74, 74, 104);
  g.fill();
  g.beginPath();
  g.moveTo(54, 72.4);
  g.quadraticCurveTo(61, 73, 66, 76.5);
  g.bezierCurveTo(73, 82, 75.5, 92, 75.5, 104);
  g.lineTo(56, 104);
  g.quadraticCurveTo(57.5, 88, 54, 72.4);
  // and the gorget's shadow across the top of the plate
  g.moveTo(40.5, 76.2);
  g.quadraticCurveTo(53, 70.6, 65.5, 76.2);
  g.quadraticCurveTo(53, 81.5, 40.5, 76.2);
  g.fillStyle = PLATE_SHADE;
  g.fill();
  plate();
  g.strokeStyle = PLATE_LINE;
  g.lineWidth = LW.sil;
  g.stroke();
  // the gleam on the near side of the plate
  g.beginPath();
  g.moveTo(36.5, 96);
  g.quadraticCurveTo(37, 84, 43, 78.5);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 1.2;
  g.stroke();
  // the gold rim, the seams down the plate, and scrollwork flanking the emblem
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(31, 100);
      g.bezierCurveTo(31.5, 91, 34, 82, 40, 76.5);
      g.quadraticCurveTo(53, 70.5, 66, 76.5);
      g.bezierCurveTo(72, 82, 74.5, 91, 75, 100);
      g.moveTo(41.5, 78);
      g.bezierCurveTo(38.5, 85, 39, 95, 40.5, 104);
      g.moveTo(65, 78.4);
      g.bezierCurveTo(68, 85, 67.5, 95, 66, 104);
    },
    1.3,
  );
  for (const sd of [-1, 1] as const) {
    const sc: Pt[] = [];
    for (let i = 0; i <= 10; i++) {
      const an = Math.PI * (0.62 + (i / 10) * 0.9);
      sc.push([53 + sd * (7.5 - Math.cos(an) * 6), 92 - Math.sin(an) * 7]);
    }
    embroidery(g, sc, GOLD.mid, { kind: 'vine', step: 2.6, size: 0.9 });
  }
  const emb: Pt[] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const an = Math.PI * (1.12 + u * 0.76);
    emb.push([53 + Math.cos(an) * 15, 89 + Math.sin(an) * 11.5]);
  }
  embroidery(g, emb, GOLD.mid, { kind: 'dots', step: 2.4, size: 0.8 });
  solEmblem(g, 53, 93);
  // the pauldrons, kept small so her face leads; the near one larger
  pauldron(g, 26, 79, -1, 0.84, -0.36);
  pauldron(g, 81, 78.5, 1, 0.78, 0.32);
}

/** The sun emblem on her breastplate: gold rays round a sunstone. */
function solEmblem(g: G, x: number, y: number): void {
  g.beginPath();
  for (let k = 0; k < 12; k++) {
    const an = (k / 12) * TAU - Math.PI / 2;
    const r1 = k % 2 ? 7 : 9.6;
    g.moveTo(x + Math.cos(an - 0.22) * 4, y + Math.sin(an - 0.22) * 4);
    g.lineTo(x + Math.cos(an) * r1, y + Math.sin(an) * r1);
    g.lineTo(x + Math.cos(an + 0.22) * 4, y + Math.sin(an + 0.22) * 4);
    g.closePath();
  }
  g.moveTo(x + 4.4, y);
  g.ellipse(x, y, 4.4, 4.4, 0, 0, TAU);
  g.fillStyle = metalFill(g, x - 6, y - 7, x + 6, y + 7, GOLD);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.55;
  g.stroke();
  gem(g, x, y, 2.7, '#ff6a1a', { setting: null, glow: 0 });
  glint(g, x - 1.2, y - 1.4, 5.5, 4.8, 2.2);
}

/** The gold gorget round the base of her neck. */
function solGorget(g: G): void {
  const path = (): void => {
    g.beginPath();
    g.moveTo(44.2, 69.2);
    g.quadraticCurveTo(53.8, 64.6, 63.4, 69.2);
    g.lineTo(64.6, 72.6);
    g.quadraticCurveTo(53.8, 68.4, 43, 72.6);
    g.closePath();
  };
  path();
  g.fillStyle = metalFill(g, 46, 66, 60, 73, GOLD);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(45.5, 69.6);
  g.quadraticCurveTo(53.8, 65.8, 62, 69.6);
  g.strokeStyle = 'rgba(255,250,220,0.9)';
  g.lineWidth = 0.5;
  g.stroke();
  gem(g, 53.8, 69.4, 1.2, '#ff6a1a', { setting: null, glow: 0 });
}

/** Her long braid, from behind her right ear over the shoulder and down her chest. */
function solBraid(g: G, rig: HeadRig, hair: HairTone): void {
  const T = bustTime();
  const [rx, ry] = headPt(rig, rig.r * 0.7, rig.r * 0.66);
  const p0: Pt = [rx, ry];
  const p1: Pt = [rx + 6.5, ry + 13];
  const p2: Pt = [rx + 7.5, ry + 29];
  const p3: Pt = [rx + 4, ry + 47];
  const sw = T ? wave(1.4, 0.8) : 0;
  const at = (s: number): [number, number, number] => {
    const u = 1 - s;
    const a = u * u * u;
    const b = 3 * u * u * s;
    const c = 3 * u * s * s;
    const d = s * s * s;
    const x = a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0] + sw * 1.4 * s * s;
    const y = a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1];
    const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * s * (p2[0] - p1[0]) + 3 * s * s * (p3[0] - p2[0]);
    const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * s * (p2[1] - p1[1]) + 3 * s * s * (p3[1] - p2[1]);
    return [x, y, Math.atan2(dy, dx)];
  };
  const n = 8;
  const lobes: [number, number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const s = (i + 0.55) / (n + 0.4);
    const [cx, cy, a] = at(s);
    const sd = i % 2 ? 1 : -1;
    const w = 7 * (1 - 0.28 * s);
    const nx = -Math.sin(a);
    const ny = Math.cos(a);
    lobes.push([
      cx + nx * sd * w * 0.16,
      cy + ny * sd * w * 0.16,
      5.1 * (1 - 0.15 * s),
      w * 0.4,
      a - sd * 0.58,
    ]);
  }
  // the tuft at the end, under the cuff
  const [ex, ey, ea] = at(1);
  const tuft: Lock[] = [-0.35, 0, 0.35].map((d, i) => ({
    x: ex,
    y: ey - 1,
    ang: ea + d,
    len: 7.5 - Math.abs(d) * 4,
    w: 3.6,
    curve: d * 0.8,
    flick: d,
    sway: 0.08,
    ph: i * 1.3,
    taper: 1,
    sheen: [0.1, 0.4] as const,
  }));
  paintLocks(g, tuft, { tone: hair, line: LW.inner + 0.15, strands: false, sep: 0, shadow: 0 });
  // the plaits in two layers (the strands from her right cross over those from her left), each
  // with a cel shadow along its lower edge
  const fill = lin(g, rx - 5, ry, rx + 12, ry + 44, [
    [0, hair.light],
    [0.45, hair.base],
    [1, hair.dark],
  ]);
  for (const par of [0, 1]) {
    g.beginPath();
    for (let i = par; i < n; i += 2) {
      const [cx, cy, rx2, ry2, rot] = lobes[i]!;
      g.moveTo(cx + Math.cos(rot) * rx2, cy + Math.sin(rot) * rx2);
      g.ellipse(cx, cy, rx2, ry2, rot, 0, TAU);
    }
    g.fillStyle = fill;
    g.fill();
    g.beginPath();
    for (let i = par; i < n; i += 2) {
      const [cx, cy, rx2, ry2, rot] = lobes[i]!;
      g.moveTo(cx + Math.cos(rot + 0.5) * rx2, cy + Math.sin(rot + 0.5) * rx2);
      g.ellipse(cx, cy, rx2 * 0.96, ry2 * 0.9, rot, 0.5, Math.PI - 0.5);
      g.ellipse(cx, cy, rx2 * 0.8, ry2 * 0.3, rot, Math.PI - 0.5, 0.5, true);
      g.closePath();
    }
    g.fillStyle = hair.dark;
    g.globalAlpha = 0.55;
    g.fill();
    g.globalAlpha = 1;
    g.beginPath();
    for (let i = par; i < n; i += 2) {
      const [cx, cy, rx2, ry2, rot] = lobes[i]!;
      g.moveTo(cx + Math.cos(rot) * rx2, cy + Math.sin(rot) * rx2);
      g.ellipse(cx, cy, rx2, ry2, rot, 0, TAU);
    }
    g.strokeStyle = hair.line;
    g.lineWidth = LW.inner + 0.1;
    g.stroke();
  }
  g.beginPath();
  for (const [cx, cy, rx2, ry2, rot] of lobes) {
    g.moveTo(
      cx + Math.cos(rot + Math.PI * 1.15) * rx2 * 0.6,
      cy + Math.sin(rot + Math.PI * 1.15) * rx2 * 0.6,
    );
    g.ellipse(cx, cy, rx2 * 0.6, ry2 * 0.45, rot, Math.PI * 1.15, Math.PI * 1.7);
  }
  g.strokeStyle = hair.sheen;
  g.globalAlpha = 0.85;
  g.lineWidth = 0.8;
  g.stroke();
  g.globalAlpha = 1;
  // the gold cuff binding the end
  const [qx, qy, qa] = at(0.97);
  g.save();
  g.translate(qx, qy);
  g.rotate(qa);
  g.beginPath();
  g.rect(-1.8, -2.6, 3.6, 5.2);
  g.fillStyle = metalFill(g, 0, -2.6, 0, 2.6, GOLD);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.restore();
}

function solHead(g: G, rig: HeadRig, hair: HairTone): void {
  // wide-open, radiant eyes: big gold irises, bright catchlights, a winged lash line; arched brows
  const spec: FaceSpec = {
    eye: {
      ...EYES.female,
      w: 5.4,
      h: 6.6,
      iris: 0.8,
      irisH: 0.92,
      lid: 0,
      slant: 0.2,
      lash: 1.75,
      wing: 1.6,
      lower: 0.75,
      catch: 1.4,
    },
    iris: '#ffbc24',
    lash: '#1c0c06',
    brow: '#fff2d0',
    browW: 1.35,
    expr: { mouth: 'smile', tilt: 0.2, arch: 2, raise: 0.55, lid: 0, squint: 0.06, blush: 0.55 },
    irisGlow: 'rgba(255,210,90,0.85)',
    look: 0.04,
    ears: false,
    phase: 1.1,
  };
  ear(g, rig, 1);
  paintHead(g, rig, spec);
  const { x, y, r } = rig;
  // a gold sun earring on her right ear
  const ex = x + r * 0.98;
  const ey = y + r * 0.62;
  const T = bustTime();
  const swing = T ? 0.12 * wave(2.1, 0.4) : 0;
  const [dx, dy] = [Math.sin(swing) * 3.2, Math.cos(swing) * 3.2];
  g.beginPath();
  g.moveTo(ex, ey);
  g.lineTo(ex + dx, ey + dy);
  g.strokeStyle = GOLD.mid;
  g.lineWidth = 0.5;
  g.stroke();
  gem(g, ex + dx, ey + dy + 1, 1.3, '#ff7a1a', { setting: null, glow: 0 });
  hairCap(g, rig, hair, { vol: 0.12, ring: 0 });
  const fr = fringeLocks(rig, {
    n: 5,
    part: -0.75,
    sweep: 0.55,
    reach: -0.24,
    sideReach: 0.5,
    w: 0.62,
    jag: 0.07,
    seed: 21,
    strands: 1,
  });
  fringeShadow(g, rig, fr);
  const left = sideLocks(rig, { len: 2.2, n: 2, w: 0.38, curl: 0.45, sides: [-1] });
  paintLocks(g, left, { tone: hair, rim: 0.4, strands: false, shadow: 0.55 });
  paintLocks(g, fr, { tone: hair, y0: y - r * 1.2, y1: y + r * 0.15, rim: 0.4, shadow: 0.55, sep: 0.3 });
  // the angel ring across cap and fringe, a honey cel band under it so it reads on cream hair
  g.save();
  capPath(g, rig, 0.12);
  locksPath(g, fr);
  g.clip();
  ringBand(g, rig, 0.6);
  g.globalAlpha = 0.5;
  g.fillStyle = '#e8a24c';
  g.fill();
  ringBand(g, rig, 0.76);
  g.globalAlpha = 0.92;
  g.fillStyle = hair.sheen;
  g.fill();
  g.restore();
  solCrown(g, rig);
  // the brows: cream, with a darker edge so they read on her skin and over the fringe
  paintBrows(g, rig, { ...spec, brow: '#6a3410', browW: 1.9 }, 0.8);
  paintBrows(g, rig, spec, 1);
}

/**
 * The sun crown: a gold band over her brow, rays rising from it (short enough that the centre spike
 * stays inside the frame), a sunstone at the front.
 */
function solCrown(g: G, rig: HeadRig): void {
  const { x, y, r } = rig;
  const cx = x;
  const cy = y + r * 0.55;
  const R = r * 1.42;
  // rays rising from the band
  g.beginPath();
  const n = 11;
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    const an = -Math.PI / 2 + u * 0.66;
    const mid = i === (n - 1) / 2;
    const len = r * (mid ? 0.64 : i % 2 ? 0.34 : 0.54) * (1 - 0.35 * Math.abs(u));
    const hw = mid ? 0.075 : 0.05;
    const b0x = cx + Math.cos(an - hw) * R;
    const b0y = cy + Math.sin(an - hw) * R;
    const b1x = cx + Math.cos(an + hw) * R;
    const b1y = cy + Math.sin(an + hw) * R;
    const tx = cx + Math.cos(an) * (R + len);
    const ty = cy + Math.sin(an) * (R + len);
    const mx = cx + Math.cos(an) * (R + len * 0.45);
    const my = cy + Math.sin(an) * (R + len * 0.45);
    g.moveTo(b0x, b0y);
    g.quadraticCurveTo(mx + (b0x - b1x) * 0.2, my + (b0y - b1y) * 0.2, tx, ty);
    g.quadraticCurveTo(mx - (b0x - b1x) * 0.2, my - (b0y - b1y) * 0.2, b1x, b1y);
    g.closePath();
  }
  g.fillStyle = metalFill(g, 0, y - r * 1.9, 0, y - r * 0.7, GOLD);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  // the band
  const A0 = -Math.PI / 2 - 0.78;
  const A1 = -Math.PI / 2 + 0.78;
  const band = (): void => {
    g.beginPath();
    g.arc(cx, cy, R + 1.3, A0, A1);
    g.arc(cx, cy, R - 1.4, A1, A0, true);
    g.closePath();
  };
  band();
  g.fillStyle = metalFill(g, 0, y - r * 0.95, 0, y - r * 0.6, GOLD);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, R + 0.5, A0 + 0.05, A1 - 0.05);
  g.strokeStyle = GOLD.hi;
  g.lineWidth = 0.45;
  g.stroke();
  g.beginPath();
  for (const u of [-0.5, 0.5]) {
    const an = -Math.PI / 2 + u * 0.78;
    g.moveTo(cx + Math.cos(an) * R + 1.05, cy + Math.sin(an) * R);
    g.arc(cx + Math.cos(an) * R, cy + Math.sin(an) * R, 1.05, 0, TAU);
  }
  g.fillStyle = '#e8401c';
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.4;
  g.stroke();
  // the sun medallion at the front
  const mx = cx;
  const my = cy - R;
  ellipse(g, mx, my, 3.6, 3.6);
  g.fillStyle = metalFill(g, mx - 3, my - 3, mx + 3, my + 3, GOLD);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  gem(g, mx, my, 2.2, '#ff4a1a', { setting: null, glow: 0.6 });
  glint(g, mx - 0.8, my - 1, 6, 5.3, 0.9);
}

function solSpear(g: G, rig: HeadRig, pulse: number): void {
  const T = bustTime();
  const { x: gx, y: gy, ang, len } = SOL_SPEAR;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const W = (u: number, v: number): [number, number] => [gx + ca * u - sa * v, gy + sa * u + ca * v];
  const [bx, by] = W(len + 11, 0);
  glow(g, bx, by, 24, 'rgba(255,224,130,0.95)', 0.5 + 0.2 * pulse);
  // the forearm and its vambrace, up from below to the fist
  const arm = (): void => {
    g.beginPath();
    g.moveTo(gx - 1, gy + 3);
    g.lineTo(gx + 6.5, gy + 2);
    g.lineTo(gx + 15, 104);
    g.lineTo(gx + 1, 104);
    g.closePath();
  };
  arm();
  g.fillStyle = ivory(g, gx - 1, gy, gx + 14, 104);
  g.fill();
  g.strokeStyle = PLATE_LINE;
  g.lineWidth = LW.inner;
  g.stroke();
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(gx - 0.6, gy + 5);
      g.lineTo(gx + 7.4, gy + 4);
    },
    1.6,
  );
  g.save();
  g.translate(gx, gy);
  g.rotate(ang);
  // the shaft: ivory, banded with gold
  g.beginPath();
  g.rect(-30, -1.35, len + 30, 2.7);
  g.fillStyle = lin(g, 0, -1.35, 0, 1.35, [
    [0, '#fffaf0'],
    [0.5, '#e6d8be'],
    [1, '#9a8668'],
  ]);
  g.fill();
  g.strokeStyle = '#4a3010';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (const u of [-14, 14, 30, len - 3]) g.rect(u - 1.2, -1.75, 2.4, 3.5);
  g.fillStyle = metalFill(g, 0, -1.75, 0, 1.75, GOLD);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.stroke();
  // the sun at the blade's root: short rays round a gold disc and a sunstone
  g.beginPath();
  for (let k = 0; k < 12; k++) {
    const an = (k / 12) * TAU;
    const r1 = k % 2 ? 5.4 : 6.6;
    g.moveTo(len + Math.cos(an - 0.24) * 3.4, Math.sin(an - 0.24) * 3.4);
    g.lineTo(len + Math.cos(an) * r1, Math.sin(an) * r1);
    g.lineTo(len + Math.cos(an + 0.24) * 3.4, Math.sin(an + 0.24) * 3.4);
    g.closePath();
  }
  g.moveTo(len + 3.6, 0);
  g.ellipse(len, 0, 3.6, 3.6, 0, 0, TAU);
  g.fillStyle = metalFill(g, len - 5, -5, len + 5, 5, GOLD);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  // the blade: a long leaf of white-gold, its ridge catching the light
  const b0 = len + 4.5;
  const b1 = len + 24;
  const blade = (): void => {
    g.beginPath();
    g.moveTo(b0, -2);
    g.bezierCurveTo(b0 + 4, -4.6, b0 + 11, -4.4, b1, 0);
    g.bezierCurveTo(b0 + 11, 4.4, b0 + 4, 4.6, b0, 2);
    g.closePath();
  };
  blade();
  g.fillStyle = lin(g, 0, -4.4, 0, 4.4, [
    [0, '#ffffff'],
    [0.44, '#fff2c0'],
    [0.5, '#f2c453'],
    [1, '#b8781e'],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.6;
  g.stroke();
  g.beginPath();
  g.moveTo(b0 + 1, 0);
  g.lineTo(b1 - 1.5, 0);
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 0.45;
  g.stroke();
  g.restore();
  gem(g, ...W(len, 0), 2.1, '#ff5a1a', { setting: null, glow: 0 });
  // a crimson tassel streaming from under the sun
  const [tx, ty] = W(len - 6, 1.4);
  ribbon(g, tx, ty, 0.95, 15, 3.4, CRIMSON, { ph: 0.7, curl: 4, flutter: 1.8, edge: GOLD });
  handGrip(g, gx, gy, 1.05, ang, rig.skin);
  // the blade flares now and then; light motes spiral up round it
  const [px, py] = W(b1 - 0.5, 0);
  glint(g, px, py, 8, 4.6, 0.8);
  if (T) sparkle(g, ...W(len + 10, -1.6), 2.2 + 1.2 * pulse, '#ffffff', 0.5 + 0.4 * pulse);
}

/** Her free hand raised beside her shoulder, palm out, a small sun cupped in front of her fingers. */
function solHand(g: G, rig: HeadRig, pulse: number): void {
  const T = bustTime();
  const { x, y, ang } = SOL_HAND;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const fx = x + ca * 6.5;
  const fy = y + sa * 6.5;
  glow(g, fx, fy, 17, 'rgba(255,220,120,0.95)', 0.5 + 0.3 * pulse);
  // the forearm in its ivory vambrace, rising from below the frame to the wrist
  const wx = x - ca * 4.2;
  const wy = y - sa * 4.2;
  const arm = (): void => {
    g.beginPath();
    g.moveTo(wx - 3.6, wy);
    g.quadraticCurveTo(wx - 5, wy + 18, wx - 3, 104);
    g.lineTo(wx + 11, 104);
    g.quadraticCurveTo(wx + 6.4, wy + 18, wx + 3.8, wy);
    g.closePath();
  };
  // ivory with a crisp warm cel shadow down its far side, in one fill
  arm();
  g.fillStyle = lin(g, wx - 4.5, wy, wx + 9.5, wy + 3, [
    [0, '#fffaee'],
    [0.42, '#f1dfc0'],
    [0.43, '#dcbb8c'],
    [1, '#a8814e'],
  ]);
  g.fill();
  g.strokeStyle = PLATE_LINE;
  g.lineWidth = LW.inner;
  g.stroke();
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(wx - 3.7, wy + 3.6);
      g.quadraticCurveTo(wx + 0.2, wy + 5, wx + 4.2, wy + 3.6);
      g.moveTo(wx - 4.4, wy + 17);
      g.quadraticCurveTo(wx + 0.8, wy + 19, wx + 6.2, wy + 17);
    },
    1.3,
  );
  handOpen(g, x, y, 1.12, ang, rig.skin, { spread: 0.7, thumb: -1, curl: 0.55 });
  // the little sun: turning rays round a white-hot core
  const fr = 3.4 + 0.5 * pulse;
  g.save();
  g.translate(fx, fy);
  g.rotate(T * 0.9);
  g.beginPath();
  for (let k = 0; k < 8; k++) {
    const an = (k / 8) * TAU;
    const r1 = fr * (k % 2 ? 1.7 : 2.4);
    g.moveTo(Math.cos(an - 0.32) * fr * 0.9, Math.sin(an - 0.32) * fr * 0.9);
    g.lineTo(Math.cos(an) * r1, Math.sin(an) * r1);
    g.lineTo(Math.cos(an + 0.32) * fr * 0.9, Math.sin(an + 0.32) * fr * 0.9);
    g.closePath();
  }
  g.moveTo(fr, 0);
  g.ellipse(0, 0, fr, fr, 0, 0, TAU);
  g.fillStyle = rad(g, 0, 0, fr * 2.4, [
    [0, '#ffffff'],
    [0.34, '#fff4c0'],
    [0.55, '#ffc63a'],
    [1, '#ff8418'],
  ]);
  g.fill();
  g.strokeStyle = 'rgba(150,66,8,0.85)';
  g.lineWidth = 0.45;
  g.stroke();
  g.restore();
  // gold sparks spiralling up out of her palm (never at t = 0)
  if (T)
    for (let i = 0; i < 2; i++) {
      const u = cyc(1.9, i * 0.5);
      const sx = x + Math.sin(u * 7 + i * 3) * (2.5 + u * 4);
      sparkle(g, sx, y - 3 - u * 15, 1.6 * (1 - u) + 0.5, '#fff0a8', 1 - u * 0.7);
    }
}

// ------------------------------------------------------------------ Zara Quickfuse

/** Zara's rigs: head cocked toward the flask she raises on the viewer's right. */
const ZARA_HEAD = { x: 47, y: 44, r: 16.8, tilt: 0.12, turn: 0.14, shape: 'child' } as const;
const ZARA_BODY: BodyRig = { x: 47, neckY: 70, shoulderY: 77, w: 27.5, turn: -0.2, neck: 6 };
/** The flask's bowl. */
const ZARA_FLASK = { x: 80, y: 47.5, r: 8.6, rot: -0.16 } as const;
const BRASS: Metal = { hi: '#fff0c0', base: '#e0aa48', mid: '#b47c2a', low: '#6e4412', line: '#3a2008' };
const COAT = '#2a5a30';
const LEATHER = '#6a3e22';

function zara(g: G): void {
  const T = bustTime();
  const rig: HeadRig = { ...ZARA_HEAD, skin: SKINS.warm };
  const hair = hairTone('#8a4ac8', { light: '#b884f0', dark: '#4a1e80', line: '#22083e', sheen: '#efd2ff' });
  const bub = T ? 0.5 + 0.5 * wave(3.1) : 0.5;
  zaraSigil(g, bub);
  withHead(g, rig, () => zaraBack(g, rig, hair));
  zaraCoat(g);
  bustDress(g);
  paintNeck(g, rig, { w: 4, to: 71 });
  zaraCollar(g);
  zaraStraps(g);
  withHead(g, rig, () => zaraHead(g, rig, hair));
  zaraArm(g, rig);
  zaraFlask(g, rig, bub);
  // sparks spitting off the brew
  embers(g, {
    seed: 61,
    n: 10,
    x0: 64,
    x1: 96,
    y0: 6,
    y1: 46,
    speed: 10,
    size: 0.9,
    core: 'rgba(230,255,190,1)',
    halo: 'rgba(120,255,90,0.9)',
    drift: 3,
  });
}

/** The transmutation circle turning behind her, lit by the flask. */
function zaraSigil(g: G, bub: number): void {
  const T = bustTime();
  glow(g, 70, 44, 46, 'rgba(150,255,110,0.9)', 0.32 + 0.1 * bub);
  magicCircle(g, 46, 52, 40, 'rgba(190,255,150,0.9)', 0.26, T * 0.12, 1);
  // a square and a triangle inside, turning the other way
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.translate(46, 52);
  g.rotate(-T * 0.2 + 0.3);
  g.beginPath();
  const R = 28;
  for (let i = 0; i < 4; i++) {
    const an = (i / 4) * TAU + Math.PI / 4;
    if (i === 0) g.moveTo(Math.cos(an) * R, Math.sin(an) * R);
    else g.lineTo(Math.cos(an) * R, Math.sin(an) * R);
  }
  g.closePath();
  for (let i = 0; i < 3; i++) {
    const an = (i / 3) * TAU - Math.PI / 2;
    if (i === 0) g.moveTo(Math.cos(an) * R * 0.98, Math.sin(an) * R * 0.98);
    else g.lineTo(Math.cos(an) * R * 0.98, Math.sin(an) * R * 0.98);
  }
  g.closePath();
  g.moveTo(R * 0.5, 0);
  g.arc(0, 0, R * 0.5, 0, TAU);
  g.strokeStyle = 'rgba(190,255,150,0.9)';
  g.globalAlpha = 0.24;
  g.lineWidth = 0.7;
  g.stroke();
  g.restore();
}

/** Behind her head: the bob's back, and the bun on her crown pinned with two rods. */
function zaraBack(g: G, rig: HeadRig, hair: HairTone): void {
  const { x, y, r } = rig;
  const back = backHair(rig, { n: 7, len: 1.45, flare: 0.7, w: 0.82, sway: 0.05 }).map((l, i) => ({
    ...l,
    flick: (l.flick ?? 0) * 2 + (i < 3 ? 0.3 : i > 3 ? -0.3 : 0),
  }));
  paintLocks(g, back, { tone: hair, shadow: 0.45, rim: 0.55, strands: false });
  // the rods behind the bun, crossed
  const bx = x - r * 0.28;
  const by = y - r * 1.05;
  const br = r * 0.5;
  const T = bustTime();
  const wob = T ? 0.04 * wave(2.2, 0.3) : 0;
  const rods: [number, number, string][] = [
    [-0.75 + wob, 1.9, '#5ad06a'],
    [-2.25 + wob, 1.75, '#ff5ab4'],
  ];
  g.beginPath();
  for (const [an, l] of rods) {
    g.moveTo(bx - Math.cos(an) * br * 0.8, by - Math.sin(an) * br * 0.8);
    g.lineTo(bx + Math.cos(an) * br * l, by + Math.sin(an) * br * l);
  }
  g.lineCap = 'round';
  g.strokeStyle = BRASS.line;
  g.lineWidth = 2.1;
  g.stroke();
  g.strokeStyle = BRASS.base;
  g.lineWidth = 1.2;
  g.stroke();
  g.strokeStyle = BRASS.hi;
  g.lineWidth = 0.4;
  g.stroke();
  for (const [an, l, col] of rods)
    gem(g, bx + Math.cos(an) * br * (l + 0.15), by + Math.sin(an) * br * (l + 0.15), 1.5, col, {
      setting: BRASS,
      glow: 0.4,
    });
  // the bun: a ball of purple hair with swirling strands
  ellipse(g, bx, by, br, br * 0.9);
  g.fillStyle = rad(
    g,
    bx,
    by,
    br * 1.2,
    [
      [0, hair.light],
      [0.5, hair.base],
      [1, hair.dark],
    ],
    bx - br * 0.4,
    by - br * 0.45,
    0,
  );
  g.fill();
  g.strokeStyle = hair.line;
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    const rr = br * (0.35 + i * 0.22);
    g.moveTo(bx + Math.cos(i * 1.6) * rr, by + Math.sin(i * 1.6) * rr * 0.9);
    g.arc(bx, by, rr, i * 1.6, i * 1.6 + 2.3);
  }
  g.strokeStyle = hair.line;
  g.globalAlpha = 0.5;
  g.lineWidth = LW.fine;
  g.stroke();
  g.globalAlpha = 0.75;
  g.beginPath();
  g.arc(bx, by, br * 0.66, Math.PI * 1.1, Math.PI * 1.55);
  g.strokeStyle = hair.sheen;
  g.lineWidth = br * 0.2;
  g.lineCap = 'round';
  g.stroke();
  g.globalAlpha = 1;
  // the rods' front ends through the bun
  g.beginPath();
  for (const [an] of rods) {
    g.moveTo(bx - Math.cos(an) * br * 0.25, by - Math.sin(an) * br * 0.25);
    g.lineTo(bx - Math.cos(an) * br * 1.25, by - Math.sin(an) * br * 1.25);
  }
  g.strokeStyle = BRASS.line;
  g.lineWidth = 2.1;
  g.stroke();
  g.strokeStyle = BRASS.base;
  g.lineWidth = 1.2;
  g.stroke();
}

function zaraCoat(g: G): void {
  const b = ZARA_BODY;
  const body = (): void => bodyPath(g, b);
  body();
  g.fillStyle = clothFill(g, 18, 72, 84, 104, COAT);
  g.fill();
  g.strokeStyle = '#0a1c0c';
  g.lineWidth = LW.sil;
  g.stroke();
  // the shirt in the coat's opening
  g.beginPath();
  g.moveTo(39, 71);
  g.lineTo(55, 71);
  g.lineTo(52, 104);
  g.lineTo(42, 104);
  g.closePath();
  g.fillStyle = lin(g, 0, 70, 0, 104, [
    [0, '#fbf3e0'],
    [1, '#cdbf9c'],
  ]);
  g.fill();
  // the lapels, piped in bright green
  for (const sd of [-1, 1] as const) {
    const lap = (): void => {
      g.beginPath();
      g.moveTo(47 + sd * 7.5, 70.5);
      g.lineTo(47 + sd * 15, 74);
      g.lineTo(47 + sd * 9, 86);
      g.lineTo(47 + sd * 6, 104);
      g.lineTo(47 + sd * 3.4, 104);
      g.quadraticCurveTo(47 + sd * 3.8, 84, 47 + sd * 7.5, 70.5);
      g.closePath();
    };
    lap();
    g.fillStyle = clothFill(g, 47 + sd * 14, 70, 47, 100, tint(COAT, 0.12));
    g.fill();
    g.strokeStyle = '#5ad06a';
    g.lineWidth = 0.7;
    g.stroke();
  }
  folds(
    g,
    [
      { x0: 24, y0: 84, x1: 22, y1: 102, bend: -0.8, w: 1.4 },
      { x0: 68, y0: 82, x1: 71, y1: 102, bend: 0.8, w: 1.3 },
    ],
    'rgba(6,24,8,0.5)',
    'rgba(190,255,170,0.35)',
  );
  rimLight(g, body, 0.55);
}

/** The shirt's collar points and a mustard bow at her throat. */
function zaraCollar(g: G): void {
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(47 + sd * 0.5, 72);
    g.lineTo(47 + sd * 6.8, 68.6);
    g.lineTo(47 + sd * 7.6, 75.2);
    g.closePath();
  }
  g.fillStyle = '#fffaf0';
  g.fill();
  g.strokeStyle = '#6a5a48';
  g.lineWidth = LW.inner;
  g.stroke();
  // the bow
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(47, 73.5);
    g.quadraticCurveTo(47 + sd * 3, 70, 47 + sd * 5.2, 71.6);
    g.quadraticCurveTo(47 + sd * 5.6, 74.6, 47 + sd * 4.6, 76.6);
    g.quadraticCurveTo(47 + sd * 2.6, 76.4, 47, 73.5);
    g.closePath();
    g.moveTo(47 + sd * 0.6, 74.4);
    g.lineTo(47 + sd * 2.8, 81);
    g.lineTo(47 + sd * 1.4, 80.4);
    g.lineTo(47 + sd * 0.2, 81.6);
    g.closePath();
  }
  g.fillStyle = lin(g, 0, 70, 0, 81, [
    [0, '#ffd060'],
    [1, '#c87a18'],
  ]);
  g.fill();
  g.strokeStyle = '#5a3008';
  g.stroke();
  ellipse(g, 47, 73.8, 1.5, 1.7);
  g.fillStyle = '#e09a2a';
  g.fill();
  g.stroke();
}

/** A vial in the bandolier at (x, y), axis along `ang`: [glass, liquid level] outline builders. */
function vialPts(x: number, y: number, ang: number): (u: number, v: number) => [number, number] {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return (u, v) => [x + c * u - s * v, y + s * u + c * v];
}

/** The satchel strap and the bandolier of coloured vials crossing her chest, the satchel at her hip. */
function zaraStraps(g: G): void {
  const T = bustTime();
  // the satchel strap: viewer's right shoulder down to the bag at the lower left
  const s0: Pt = [69, 75];
  const s1: Pt = [20, 104];
  const strap = (a: Pt, b: Pt, w: number): void => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = (-(b[1] - a[1]) / l) * w;
    const ny = ((b[0] - a[0]) / l) * w;
    g.beginPath();
    g.moveTo(a[0] + nx, a[1] + ny);
    g.lineTo(b[0] + nx, b[1] + ny);
    g.lineTo(b[0] - nx, b[1] - ny);
    g.lineTo(a[0] - nx, a[1] - ny);
    g.closePath();
  };
  strap(s0, s1, 1.5);
  g.fillStyle = tint(LEATHER, -0.15);
  g.fill();
  g.strokeStyle = '#1e0e06';
  g.lineWidth = LW.inner;
  g.stroke();
  // the satchel peeking in at the lower left: a flap and a brass buckle
  const bag = (): void => {
    g.beginPath();
    g.moveTo(6, 104);
    g.lineTo(7.5, 92);
    g.quadraticCurveTo(18, 89, 29, 92.5);
    g.lineTo(28, 104);
    g.closePath();
  };
  bag();
  g.fillStyle = clothFill(g, 8, 90, 28, 104, '#8a5430');
  g.fill();
  g.strokeStyle = '#2a1408';
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  g.moveTo(7.2, 94);
  g.quadraticCurveTo(18, 91, 28.8, 94.5);
  g.lineTo(27.6, 99);
  g.quadraticCurveTo(18, 102, 8.2, 99);
  g.closePath();
  g.fillStyle = '#6a3a1c';
  g.fill();
  g.stroke();
  g.beginPath();
  g.rect(16, 98.2, 4.4, 3.6);
  g.fillStyle = metalFill(g, 16, 98, 20, 102, BRASS);
  g.fill();
  g.strokeStyle = BRASS.line;
  g.stroke();
  // the bandolier: viewer's left shoulder down to the lower right
  const a: Pt = [25, 76];
  const b: Pt = [76, 104];
  strap(a, b, 3.4);
  g.fillStyle = lin(g, a[0], a[1] - 3, a[0] + 3, a[1] + 3, [
    [0, '#8a5634'],
    [1, '#4a2614'],
  ]);
  g.fill();
  g.strokeStyle = '#1e0e06';
  g.lineWidth = LW.inner;
  g.stroke();
  // stitching along both edges
  const dl = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / dl;
  const uy = (b[1] - a[1]) / dl;
  g.beginPath();
  for (const off of [-2.5, 2.5]) {
    g.moveTo(a[0] - uy * off, a[1] + ux * off);
    g.lineTo(b[0] - uy * off, b[1] + ux * off);
  }
  g.setLineDash([1, 1]);
  g.strokeStyle = 'rgba(255,214,160,0.7)';
  g.lineWidth = 0.35;
  g.stroke();
  g.setLineDash([]);
  // the vials, standing up out of their loops
  const vang = Math.atan2(uy, ux) - Math.PI / 2;
  const cols = ['#ff5ab4', '#4ab4ff', '#ffe04a', '#ff8a3a'] as const;
  const at = [0.16, 0.32, 0.48, 0.64].map(
    (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as const,
  );
  const P = at.map(([x, y]) => vialPts(x, y, vang));
  const glass = (V: (u: number, v: number) => [number, number], top: number): void => {
    const [x0, y0] = V(-2, -1.5);
    g.moveTo(x0, y0);
    g.lineTo(...V(top, -1.5));
    g.lineTo(...V(top, 1.5));
    g.lineTo(...V(-2, 1.5));
    const [cx, cy] = V(-2, 0);
    g.arc(cx, cy, 1.5, vang + Math.PI / 2, vang + Math.PI * 1.5);
    g.closePath();
  };
  g.beginPath();
  for (const V of P) glass(V, 7);
  g.fillStyle = 'rgba(225,245,255,0.9)';
  g.globalAlpha = 0.55;
  g.fill();
  g.globalAlpha = 1;
  P.forEach((V, i) => {
    g.beginPath();
    glass(V, 3.2 + (T ? 0.25 * Math.sin(T * 4 + i) : 0));
    g.fillStyle = cols[i]!;
    g.fill();
  });
  g.beginPath();
  for (const V of P) glass(V, 7);
  g.strokeStyle = '#1e2a30';
  g.lineWidth = LW.inner;
  g.stroke();
  // corks, highlights and the loops holding them
  g.beginPath();
  for (const V of P) {
    g.moveTo(...V(6.6, -1.2));
    g.lineTo(...V(9, -1));
    g.lineTo(...V(9, 1));
    g.lineTo(...V(6.6, 1.2));
    g.closePath();
  }
  g.fillStyle = '#c8955a';
  g.fill();
  g.strokeStyle = '#4a2a10';
  g.stroke();
  g.beginPath();
  for (const V of P) {
    g.moveTo(...V(-1.5, -0.7));
    g.lineTo(...V(5.6, -0.7));
  }
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 0.5;
  g.stroke();
  g.beginPath();
  for (const V of P) {
    g.moveTo(...V(-0.8, -2.1));
    g.lineTo(...V(1.6, -2.1));
    g.lineTo(...V(1.6, 2.1));
    g.lineTo(...V(-0.8, 2.1));
    g.closePath();
  }
  g.fillStyle = '#5a321a';
  g.fill();
  g.strokeStyle = '#1e0e06';
  g.stroke();
  P.forEach((V, i) => {
    if (i % 2 === 0) halo(g, ...V(1.5, 0), 3.6, cols[i]!, T ? 0.45 + 0.25 * Math.sin(T * 3 + i * 2) : 0.5);
  });
  // a brass buckle on the bandolier
  const [kx, ky] = [a[0] + (b[0] - a[0]) * 0.82, a[1] + (b[1] - a[1]) * 0.82];
  g.save();
  g.translate(kx, ky);
  g.rotate(Math.atan2(uy, ux));
  g.beginPath();
  g.rect(-2.2, -3.8, 4.4, 7.6);
  g.rect(-1.1, -2.5, 2.2, 5);
  g.fillStyle = metalFill(g, 0, -3.8, 0, 3.8, BRASS);
  g.fill('evenodd');
  g.strokeStyle = BRASS.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.restore();
}

function zaraHead(g: G, rig: HeadRig, hair: HairTone): void {
  const spec: FaceSpec = {
    eye: { ...EYES.young, slant: 0.1, wing: 0.8, flicks: 2, lash: 1.3 },
    iris: '#22c4b2',
    lash: '#1e0a2a',
    brow: '#2e0c52',
    expr: {
      mouth: 'grin',
      tilt: 0.35,
      arch: 1.5,
      raise: 0.2,
      raiseR: 1.7,
      lid: 0.04,
      squint: 0.35,
      blush: 1.1,
    },
    look: -0.2,
    hatch: true,
    freckles: true,
    phase: 0.7,
  };
  paintHead(g, rig, spec);
  const m = faceMarks(rig);
  const k = m.k;
  // a little fang at the corner of her grin, and a smudge of soot on her cheek
  const [mx, my] = m.mouth;
  const ww = m.mouthW * 0.5 * 1.05;
  g.beginPath();
  g.moveTo(mx + ww * 0.25, my - 0.45 * k);
  g.lineTo(mx + ww * 0.62, my - 0.5 * k);
  g.lineTo(mx + ww * 0.46, my + 0.75 * k);
  g.closePath();
  g.fillStyle = '#ffffff';
  g.fill();
  g.beginPath();
  g.ellipse(m.eyeL[0] - 1.2 * k, m.eyeL[1] + 8 * k, 2.6 * k, 1.1 * k, -0.35, 0, TAU);
  g.moveTo(m.eyeL[0] + 2.6 * k, m.eyeL[1] + 9.6 * k);
  g.arc(m.eyeL[0] + 2 * k, m.eyeL[1] + 9.6 * k, 0.6 * k, 0, TAU);
  g.fillStyle = 'rgba(60,44,60,0.32)';
  g.fill();
  const { x, y, r } = rig;
  hairCap(g, rig, hair, { vol: 0.13, ring: 0.9 });
  const fr = fringeLocks(rig, {
    n: 7,
    part: 0.25,
    sweep: 0.15,
    reach: -0.22,
    sideReach: 0.4,
    w: 0.45,
    jag: 0.2,
    seed: 13,
  });
  fringeShadow(g, rig, fr);
  // the bob's side locks, flicking out at the jaw
  const sides = sideLocks(rig, { len: 1.2, n: 2, w: 0.42, curl: 0.25 }).map((l) => ({
    ...l,
    flick: (l.x < x ? 1 : -1) * 1.0,
  }));
  paintLocks(g, sides, { tone: hair, rim: 0.5, strands: false });
  zaraGlasses(g, rig);
  // the ahoge: one stubborn strand springing up off her crown
  const ahoge: Lock[] = [
    {
      x: x + r * 0.18,
      y: y - r * 1.02,
      ang: -Math.PI / 2 + 0.25,
      len: r * 0.72,
      w: r * 0.2,
      curve: -1.6,
      flick: 1.2,
      sway: 0.18,
      ph: 2,
      taper: 1.1,
      sheen: null,
    },
  ];
  paintLocks(g, [...fr, ...ahoge], { tone: hair, y0: y - r * 1.4, y1: y + r * 0.3, rim: 0.4, ring: rig });
  paintBrows(g, rig, spec, 0.95);
}

/** Big round brass spectacles, the lenses catching the light. */
function zaraGlasses(g: G, rig: HeadRig): void {
  const m = faceMarks(rig);
  const k = m.k;
  const R = 6.7 * k;
  const L: [number, number, number] = [m.eyeL[0], m.eyeL[1] - 0.3 * k, m.sxL];
  const Rr: [number, number, number] = [m.eyeR[0], m.eyeR[1] - 0.3 * k, m.sxR];
  const lenses = (): void => {
    g.beginPath();
    for (const [cx, cy, sx] of [L, Rr]) {
      g.moveTo(cx + R * sx, cy);
      g.ellipse(cx, cy, R * sx, R, 0, 0, TAU);
    }
  };
  lenses();
  g.fillStyle = 'rgba(210,255,240,0.9)';
  g.globalAlpha = 0.14;
  g.fill();
  g.globalAlpha = 1;
  // the reflections: two slanted streaks on each lens
  g.beginPath();
  for (const [cx, cy, sx] of [L, Rr]) {
    g.moveTo(cx - R * 0.62 * sx, cy + R * 0.05);
    g.lineTo(cx - R * 0.12 * sx, cy - R * 0.6);
    g.moveTo(cx - R * 0.5 * sx, cy + R * 0.42);
    g.lineTo(cx + R * 0.18 * sx, cy - R * 0.42);
  }
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.globalAlpha = 0.45;
  g.lineWidth = 0.9 * k;
  g.lineCap = 'round';
  g.stroke();
  g.globalAlpha = 1;
  goldEdge(
    g,
    () => {
      lenses();
      // the bridge and the arms back to the ears
      g.moveTo(L[0] + R * L[2] * 0.9, L[1] - R * 0.3);
      g.quadraticCurveTo((L[0] + Rr[0]) / 2, L[1] - R * 0.75, Rr[0] - R * Rr[2] * 0.9, Rr[1] - R * 0.3);
      g.moveTo(L[0] - R * L[2], L[1] - R * 0.1);
      g.lineTo(rig.x - rig.r * 1.02, L[1] - R * 0.2);
      g.moveTo(Rr[0] + R * Rr[2], Rr[1] - R * 0.1);
      g.lineTo(rig.x + rig.r * 1.02, Rr[1] - R * 0.2);
    },
    0.8 * k,
    BRASS,
  );
  glint(g, Rr[0] + R * 0.45, Rr[1] - R * 0.55, 5.5, 3.9, 0.4);
  glint(g, L[0] + R * 0.45, L[1] - R * 0.55, 4.5, 3.9, 2.3);
}

function zaraArm(g: G, rig: HeadRig): void {
  const sk = rig.skin;
  // the forearm raised beside her, sleeve rolled to the elbow
  g.beginPath();
  g.moveTo(77.5, 64);
  g.bezierCurveTo(78.5, 72, 80, 82, 80.5, 90);
  g.lineTo(90, 89);
  g.bezierCurveTo(89, 80, 87.5, 71, 86.5, 63.5);
  g.closePath();
  g.fillStyle = lin(g, 78, 0, 90, 0, [
    [0, sk.base],
    [1, sk.low],
  ]);
  g.fill();
  g.strokeStyle = sk.line;
  g.lineWidth = LW.inner;
  g.stroke();
  const sleeve = (): void => {
    g.beginPath();
    g.moveTo(73, 104);
    g.bezierCurveTo(74.5, 98, 76.5, 93, 78.5, 89.5);
    g.lineTo(93, 87);
    g.bezierCurveTo(95.5, 92, 98, 98, 99.5, 104);
    g.closePath();
  };
  sleeve();
  g.fillStyle = clothFill(g, 73, 87, 99, 104, COAT);
  g.fill();
  g.strokeStyle = '#0a1c0c';
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, sleeve, 0.55);
  // the rolled cuff
  ellipse(g, 85.6, 88.5, 8, 3.2, -0.16);
  g.fillStyle = lin(g, 0, 85, 0, 92, [
    [0, '#7ae08a'],
    [1, '#2e7a3a'],
  ]);
  g.fill();
  g.strokeStyle = '#0a1c0c';
  g.lineWidth = LW.inner;
  g.stroke();
  // a leather wrist strap
  g.beginPath();
  g.moveTo(77.4, 66.5);
  g.quadraticCurveTo(82, 68.6, 86.8, 66);
  g.lineTo(87, 69.4);
  g.quadraticCurveTo(82, 72, 77.8, 69.8);
  g.closePath();
  g.fillStyle = LEATHER;
  g.fill();
  g.strokeStyle = '#1e0e06';
  g.stroke();
  // the hand under the flask
  handOpen(g, 82, 60, 1.18, -Math.PI / 2 - 0.16, sk, { spread: 0.45, thumb: -1, curl: 0.35 });
}

function zaraFlask(g: G, rig: HeadRig, bub: number): void {
  const T = bustTime();
  const { x, y, r, rot } = ZARA_FLASK;
  glow(g, x, y + 1, r * 3.4, 'rgba(140,255,100,0.95)', 0.5 + 0.2 * bub);
  const ca = Math.cos(rot);
  const sa = Math.sin(rot);
  const F = (u: number, v: number): [number, number] => [x + ca * u - sa * v, y + sa * u + ca * v];
  const nw = r * 0.28;
  const top = -r * 2.05;
  const na = Math.asin(nw / r);
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  const glass = (): void => {
    g.beginPath();
    g.moveTo(-nw, top);
    g.lineTo(-nw, -Math.cos(na) * r);
    g.arc(0, 0, r, -Math.PI / 2 - na, -Math.PI / 2 + na, true);
    g.lineTo(nw, top);
    g.closePath();
  };
  glass();
  g.fillStyle = 'rgba(214,255,226,0.9)';
  g.globalAlpha = 0.22;
  g.fill();
  g.globalAlpha = 1;
  // the brew, sloshing
  const R = r - 0.7;
  const lvl = -r * 0.12 + (T ? 0.5 * Math.sin(T * 3.3) : 0);
  const sl = T ? 1.2 * Math.sin(T * 4.1) : 0.6;
  const th = Math.asin(lvl / R);
  const xr = Math.cos(th) * R;
  const liquid = (): void => {
    g.beginPath();
    g.arc(0, 0, R, th, Math.PI - th);
    g.bezierCurveTo(-xr * 0.4, lvl - sl, xr * 0.4, lvl + sl, xr, lvl);
    g.closePath();
  };
  liquid();
  g.fillStyle = rad(g, 0, r * 0.25, R, [
    [0, '#f4ffb8'],
    [0.45, '#8cf05a'],
    [1, '#2a9a3a'],
  ]);
  g.fill();
  // the surface's bright edge
  g.beginPath();
  g.moveTo(-xr, lvl);
  g.bezierCurveTo(-xr * 0.4, lvl - sl, xr * 0.4, lvl + sl, xr, lvl);
  g.strokeStyle = 'rgba(236,255,200,0.95)';
  g.lineWidth = 0.7;
  g.stroke();
  // bubbles rising through it
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const u = T ? cyc(1.3 + i * 0.21, i * 0.37) : (i * 0.17 + 0.08) % 1;
    const bx = (i / 5 - 0.5) * R * 1.1 + (T ? Math.sin(T * 5 + i * 2) * 0.6 : 0);
    const by = R * 0.75 - u * (R * 0.75 - lvl);
    const br = 0.5 + (i % 3) * 0.3 + u * 0.3;
    g.moveTo(bx + br, by);
    g.arc(bx, by, br, 0, TAU);
  }
  g.strokeStyle = 'rgba(245,255,225,0.95)';
  g.lineWidth = 0.4;
  g.stroke();
  // the glass: outline, the lip, a highlight
  glass();
  g.strokeStyle = '#163a20';
  g.lineWidth = LW.sil * 0.9;
  g.stroke();
  ellipse(g, 0, top, nw * 1.5, 1.1);
  g.fillStyle = 'rgba(214,255,226,0.9)';
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(0, 0, r * 0.74, Math.PI * 1.08, Math.PI * 1.42);
  g.moveTo(-nw * 0.45, top + 1.6);
  g.lineTo(-nw * 0.45, -r * 1.0);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 1.2;
  g.lineCap = 'round';
  g.stroke();
  ellipse(g, r * 0.42, -r * 0.5, 0.8, 0.8);
  g.fillStyle = '#ffffff';
  g.fill();
  g.restore();
  // the glow at its heart
  halo(g, ...F(0, r * 0.3), r * 0.9, 'rgba(220,255,160,0.95)', 0.6 + 0.3 * bub);
  // fingers curled round the front of the bowl
  const sk = rig.skin;
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const u0 = (i - 1.5) * 0.27 * r + 1.4;
    const v0 = Math.sqrt(r * r - (u0 - 0.4) ** 2) * 0.96 + 1.4;
    const ln = 4.4 - Math.abs(i - 1.6) * 0.7;
    g.moveTo(...F(u0, v0));
    g.quadraticCurveTo(...F(u0 * 1.06, v0 - ln * 0.55), ...F(u0 * 0.9, v0 - ln));
  }
  g.lineCap = 'round';
  g.strokeStyle = sk.line;
  g.lineWidth = 2.6;
  g.stroke();
  g.strokeStyle = sk.base;
  g.lineWidth = 1.85;
  g.stroke();
  // green smoke curling up out of the neck
  const [lx, ly] = F(0, top - 0.5);
  g.save();
  g.lineWidth = 0.5;
  for (let i = 0; i < 4; i++) {
    const u = T ? cyc(2.6, i * 0.65) : 0.12 + i * 0.22;
    const px = lx + Math.sin(u * 4.2 + i * 1.7) * 3.4 * u - u * 3;
    const py = ly - u * 24;
    const pr = 1.6 + u * 4;
    const a = Math.min(1, u * 6) * (1 - u);
    g.beginPath();
    g.arc(px, py, pr, 0, TAU);
    g.moveTo(px + pr * 1.45, py + pr * 0.35);
    g.arc(px + pr * 0.75, py + pr * 0.35, pr * 0.7, 0, TAU);
    g.moveTo(px - pr * 0.1, py + pr * 0.45);
    g.arc(px - pr * 0.75, py + pr * 0.45, pr * 0.65, 0, TAU);
    g.globalAlpha = 0.75 * a;
    g.fillStyle = 'rgba(206,255,180,0.95)';
    g.fill();
    g.globalAlpha = 0.6 * a;
    g.strokeStyle = 'rgba(40,130,50,0.9)';
    g.stroke();
  }
  g.restore();
  // bubbles escaping from the neck
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    const u = T ? cyc(1.9, i * 0.63) : 0.2 + i * 0.3;
    const px = lx + Math.sin(u * 6 + i * 2.2) * 2.6;
    const py = ly - 1 - u * 15;
    const pr = 0.7 + 0.5 * (i % 2) + u * 0.4;
    g.moveTo(px + pr, py);
    g.arc(px, py, pr, 0, TAU);
  }
  g.strokeStyle = 'rgba(220,255,200,0.95)';
  g.globalAlpha = 0.85;
  g.lineWidth = 0.5;
  g.stroke();
  g.globalAlpha = 1;
  glint(g, lx, ly, 6, 3.3, 1.2, 'rgba(230,255,180,1)');
}

// ------------------------------------------------------------------ Ivy Thornwood

/** Ivy's rigs: her head inclined gently toward the butterfly on the viewer's right. */
const IVY_HEAD = { x: 52, y: 39.5, r: 16.6, tilt: 0.1, turn: 0.1, shape: 'soft' } as const;
/** Her face a touch rounder and fuller than the pointed default: gentle. */
const IVY_FACE = [1.04, 0.97] as const;
const IVY_BODY: BodyRig = { x: 51.5, neckY: 68.5, shoulderY: 75.5, w: 29.5, turn: -0.1, neck: 6.2 };
/** The staff: gripped at (x, y), running along `ang` to the seed `len` away. */
const IVY_STAFF = { x: 19, y: 85, ang: -Math.PI / 2 + 0.04, len: 62 } as const;
const BARK = '#7a4a26';

function ivy(g: G): void {
  const rig: HeadRig = { ...IVY_HEAD, skin: SKINS.tan };
  const hair = hairTone('#c8642a', { light: '#f0904a', dark: '#702a0e', line: '#3a1206', sheen: '#ffd0a0' });
  const T = bustTime();
  const life = T ? 0.5 + 0.5 * wave(1.3) : 0.5;
  ivyBack(g, life);
  withHead(g, rig, () =>
    paintLocks(g, ivyBackHair(rig), {
      tone: hair,
      shadow: 0.5,
      sheen: 0,
      sep: 0,
      rim: 0.3,
      strands: false,
    }),
  );
  ivyBody(g);
  bustDress(g);
  neckFor(g, rig, ...IVY_FACE, 4.3, 70);
  withFace(g, rig, ...IVY_FACE, () => ivyHead(g, rig, hair));
  ivyStaff(g, rig, life);
  ivyButterfly(g);
  fallingLeaves(
    g,
    [
      [70, 7.6, 0.4],
      [88, 6.4, 3.1],
      [34, 8.2, 5.6],
    ],
    '#8ad65a',
  );
  // spores drifting up
  embers(g, {
    seed: 52,
    n: 14,
    x0: 4,
    x1: 96,
    y0: 10,
    y1: 100,
    speed: 4,
    size: 0.95,
    core: 'rgba(236,255,200,1)',
    halo: 'rgba(150,240,100,0.85)',
    drift: 4,
  });
}

/** The forest's glow behind her: dappled light and a leaf drifting down behind. */
function ivyBack(g: G, life: number): void {
  glow(g, 50, 42, 50, 'rgba(180,255,140,0.85)', 0.32 + 0.1 * life);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  for (const [bx, by, br] of [
    [16, 30, 7],
    [84, 18, 9],
    [90, 58, 6],
    [10, 62, 5],
    [70, 8, 5],
  ] as const) {
    g.moveTo(bx + br, by);
    g.arc(bx, by, br, 0, TAU);
  }
  g.fillStyle = 'rgba(220,255,190,0.9)';
  g.globalAlpha = 0.12 + 0.05 * life;
  g.fill();
  g.restore();
  fallingLeaves(g, [[22, 9.4, 1.8]], '#4a9032');
  ivyRoots(g, life);
}

/** A point on the chain of cubics `p` (p0 c c p1 c c p2 …) at `s` (0 … segments). */
function chainAt(p: readonly Pt[], s: number): [number, number] {
  const k = Math.min(Math.floor(s), (p.length - 1) / 3 - 1);
  const t = s - k;
  const u = 1 - t;
  const [a, b, c, d] = [p[k * 3]!, p[k * 3 + 1]!, p[k * 3 + 2]!, p[k * 3 + 3]!];
  return [
    u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
    u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
  ];
}

/** Thorn Roots: thorned vines writhing up from the bottom corners behind her, their tips glowing. */
function ivyRoots(g: G, life: number): void {
  const T = bustTime();
  const w = T ? wave(0.9, 0.4) : 0;
  const vines: Pt[][] = [
    [
      [2, 104],
      [10, 92],
      [1, 80],
      [8 + w, 66],
      [13 + w, 56],
      [7, 46],
      [3.5, 51],
    ],
    [
      [98, 104],
      [90, 93],
      [99, 82],
      [92 - w, 70],
      [86 - w, 60],
      [93, 52],
      [96.5, 57],
    ],
  ];
  const n = 12;
  const thorns: number[] = [];
  g.beginPath();
  for (const v of vines) {
    let px = 0;
    let py = 0;
    for (let i = 0; i <= n; i++) {
      const [x, y] = chainAt(v, (i / n) * 2);
      if (i === 0) g.moveTo(x, y);
      else {
        g.lineTo(x, y);
        if (i % 2 === 1 && i < n - 1) {
          const dx = x - px;
          const dy = y - py;
          const l = Math.hypot(dx, dy) || 1;
          const sd = i % 2 ? 1 : -1;
          thorns.push(x, y, dx / l, dy / l, sd);
        }
      }
      px = x;
      py = y;
    }
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#0e2a0a';
  g.lineWidth = 3.4;
  g.stroke();
  g.strokeStyle = '#3e7e2c';
  g.lineWidth = 2;
  g.stroke();
  g.strokeStyle = 'rgba(200,255,150,0.9)';
  g.globalAlpha = 0.45 + 0.3 * life;
  g.lineWidth = 0.6;
  g.stroke();
  g.globalAlpha = 1;
  g.beginPath();
  for (let i = 0; i < thorns.length; i += 5) {
    const [x, y, ux, uy, sd] = [thorns[i]!, thorns[i + 1]!, thorns[i + 2]!, thorns[i + 3]!, thorns[i + 4]!];
    const nx = -uy * sd;
    const ny = ux * sd;
    g.moveTo(x - ux * 1.2 + nx * 0.8, y - uy * 1.2 + ny * 0.8);
    g.lineTo(x + ux * 1.4 + nx * 3, y + uy * 1.4 + ny * 3);
    g.lineTo(x + ux * 1 + nx * 0.8, y + uy * 1 + ny * 0.8);
    g.closePath();
  }
  g.fillStyle = '#0e2a0a';
  g.fill();
  for (const v of vines) {
    const [x, y] = v[v.length - 1]!;
    halo(g, x, y, 4, 'rgba(190,255,130,0.9)', 0.5 + 0.35 * life);
  }
}

/** Leaves fluttering down, [x, period, phase] each, in `col`; still at t = 0. */
function fallingLeaves(g: G, list: readonly (readonly [number, number, number])[], col: string): void {
  const T = bustTime();
  g.beginPath();
  for (const [x0, period, ph] of list) {
    const u = cyc(period, ph);
    const x = x0 + 6 * Math.sin(u * TAU * 1.3 + ph);
    const y = -6 + u * 112;
    const a = ph + (T ? Math.sin(T * 1.7 + ph) * 1.1 : 0.4);
    leafPath(g, x, y, 6.5, 4.6, a);
  }
  g.fillStyle = col;
  g.fill();
  g.strokeStyle = '#1e4a16';
  g.lineWidth = LW.inner;
  g.stroke();
}

/** Long auburn waves behind her shoulders: out at the cheek, in at the neck, out again, curling at the tips. */
function ivyBackHair(rig: HeadRig): Lock[] {
  const { x, y, r } = rig;
  const out: Lock[] = [];
  for (const sd of [-1, 1] as const)
    for (let j = 0; j < 3; j++) {
      const th = -Math.PI / 2 + sd * (0.34 + j * 0.46);
      out.push({
        x: x + Math.cos(th) * r * 0.8,
        y: y + Math.sin(th) * r * 0.8 + r * 0.1,
        ang: Math.PI / 2 - sd * (0.62 - j * 0.05),
        len: r * (2.55 + j * 0.25),
        w: r * (0.96 - j * 0.08),
        curve: sd * (2 - j * 0.25),
        flick: -sd * (2.6 - j * 0.35),
        sway: 0.06,
        ph: j * 1.1 + sd * 2,
        taper: 0.9,
        sheen: null,
      });
    }
  // the middle, straight down behind her neck
  out.push({
    x,
    y: y - r * 0.6,
    ang: Math.PI / 2,
    len: r * 2.6,
    w: r * 1.2,
    curve: 0,
    sway: 0.03,
    ph: 0.5,
    taper: 0.8,
    sheen: null,
  });
  return out;
}

function ivyBody(g: G): void {
  const T = bustTime();
  const b = IVY_BODY;
  const body = (): void => bodyPath(g, b);
  body();
  g.fillStyle = clothFill(g, 18, 72, 86, 104, '#2e5a24');
  g.fill();
  g.strokeStyle = '#0c2008';
  g.lineWidth = LW.sil;
  g.stroke();
  // the cream blouse in the V of the mantle, a vine embroidered down its edges
  g.beginPath();
  g.moveTo(42, 69.5);
  g.lineTo(51.5, 90);
  g.lineTo(61, 69.5);
  g.closePath();
  g.fillStyle = lin(g, 0, 69, 0, 90, [
    [0, '#fbf2dc'],
    [1, '#d2bc90'],
  ]);
  g.fill();
  // the leaf mantle: rows of leaves over the shoulders, the upper rows over the lower
  const tones = ['#8ad65a', '#70c04a', '#52a038'] as const;
  const sway = T ? wave(1.6, 0.2) * 0.04 : 0;
  for (let row = 2; row >= 0; row--) {
    const leaves: [number, number, number][] = [];
    const step = 8.4;
    for (let i = -6; i <= 6; i++) {
      const sx = 51.5 + i * step + (row % 2 ? step / 2 : 0);
      const dx = sx - 51.5;
      const ax = Math.abs(dx);
      // the shoulder line, lower toward the arms, and the V opening at the front
      const sy = 68 + row * 7.4 + Math.min(1, ax / 30) ** 1.6 * 8 + (ax < 12 ? -1 : 0);
      if (ax < 11.5 - row * 1.2 + (sy - 68) * 0.1 && row < 2) continue;
      if (ax > 39 || ax < 6) continue;
      leaves.push([sx, sy, Math.PI / 2 + dx * 0.018 + sway * (row + 1)]);
    }
    g.beginPath();
    for (const [lx, ly, la] of leaves) leafPath(g, lx, ly, 12.5, 9.8, la);
    g.fillStyle = lin(g, 0, 66 + row * 7, 0, 86 + row * 7, [
      [0, tint(tones[row]!, 0.25)],
      [1, tint(tones[row]!, -0.2)],
    ]);
    g.fill();
    g.strokeStyle = '#1a4012';
    g.lineWidth = LW.inner;
    g.stroke();
    if (row < 2) {
      g.beginPath();
      for (const [lx, ly, la] of leaves) ribPath(g, lx, ly, 12.5, la);
      g.strokeStyle = 'rgba(26,64,18,0.55)';
      g.lineWidth = 0.45;
      g.stroke();
    }
  }
  rimLight(g, body, 0.45);
  // vines down the edges of the V, with the clasp at its point: wood round a living gem
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(51.5 + sd * 9, 69.5);
    g.quadraticCurveTo(51.5 + sd * 5, 80, 51.5 + sd * 1.2, 88.5);
  }
  g.strokeStyle = '#2e6a22';
  g.lineWidth = 1.2;
  g.stroke();
  embroidery(
    g,
    [
      [42.5, 70],
      [47, 80],
      [51, 88.5],
    ],
    '#4a9a32',
    { kind: 'vine', step: 3.2, size: 1 },
  );
  embroidery(
    g,
    [
      [60.5, 70],
      [56, 80],
      [52, 88.5],
    ],
    '#4a9a32',
    { kind: 'vine', step: 3.2, size: 1 },
  );
  ellipse(g, 51.5, 89.5, 4.6, 4.2);
  g.fillStyle = lin(g, 47, 85, 56, 94, [
    [0, '#c08a50'],
    [1, '#5a3418'],
  ]);
  g.fill();
  g.strokeStyle = '#2a1408';
  g.lineWidth = LW.inner;
  g.stroke();
  gem(g, 51.5, 89.5, 2.7, '#7aff6a', { setting: null, glow: 0.5 + (T ? 0.2 * wave(1.3) : 0) });
}

function ivyHead(g: G, rig: HeadRig, hair: HairTone): void {
  const spec: FaceSpec = {
    eye: { ...EYES.female, h: 5.9, lid: 0.16, slant: -0.22, wing: 0.5, lash: 1.35, lower: 0.8, catch: 1.05 },
    iris: '#5cc848',
    lash: '#3a1408',
    brow: '#9a4418',
    browW: 0.95,
    expr: { mouth: 'calm', tilt: -0.7, arch: 1.2, raise: 0.6, lid: 0.06, squint: 0.25, blush: 0.9 },
    irisGlow: 'rgba(170,255,120,0.75)',
    look: -0.12,
    ears: false,
    phase: 2.2,
  };
  paintHead(g, rig, spec);
  // a druid's mark under her right eye: a sprig of two leaves
  const m = faceMarks(rig);
  const mx = m.eyeR[0] + 1.2 * m.k;
  const my = m.eyeR[1] + 7.4 * m.k;
  g.beginPath();
  leafPath(g, mx, my, 3.2 * m.k, 2 * m.k, -Math.PI / 2 - 0.5);
  leafPath(g, mx, my, 2.6 * m.k, 1.7 * m.k, -Math.PI / 2 + 0.6);
  g.moveTo(mx, my);
  g.quadraticCurveTo(mx - 0.3 * m.k, my + 1.2 * m.k, mx - 1 * m.k, my + 2 * m.k);
  g.fillStyle = 'rgba(70,160,60,0.85)';
  g.fill();
  g.strokeStyle = 'rgba(30,96,30,0.9)';
  g.lineWidth = 0.35;
  g.stroke();
  const { x, y, r } = rig;
  hairCap(g, rig, hair, { vol: 0.15, ring: 1 });
  const fr = fringeLocks(rig, {
    n: 5,
    part: 0.05,
    reach: -0.34,
    sideReach: 0.8,
    w: 0.58,
    spread: 1,
    jag: 0.08,
    seed: 9,
    strands: 0,
  });
  fringeShadow(g, rig, fr);
  // one long wave falling over each shoulder in front
  const front: Lock[] = ([-1, 1] as const).map((sd) => ({
    x: x + sd * r * 0.96,
    y: y - r * 0.4,
    ang: Math.PI / 2 - sd * 0.44,
    len: r * 2.7,
    w: r * 0.47,
    curve: sd * 0.92,
    flick: -sd * 1.5,
    sway: 0.07,
    ph: sd * 2,
    taper: 0.9,
    sheen: [0.06, 0.26] as const,
  }));
  // clean cel locks: a light top, base, a honey-dark shadow down one edge, sheen and the angel ring
  const cel = { tone: hair, strands: false, sep: 0, shadow: 0.5 } as const;
  paintLocks(g, front, { ...cel, rim: 0.35 });
  paintLocks(g, fr, {
    ...cel,
    y0: y - r * 1.1,
    y1: y + r * 0.5,
    rim: 0.3,
    ring: rig,
    ringR: 0.6,
    ringA: 1.1,
  });
  ivyCrown(g, rig);
  paintBrows(g, rig, spec, 0.85);
}

/** The crown of twigs: a twisted circlet, branches rising like little antlers, leaves, a pink blossom. */
function ivyCrown(g: G, rig: HeadRig): void {
  const T = bustTime();
  const { x, y, r } = rig;
  const P = (u: number): [number, number] => {
    // along the circlet, u −1 … 1 (a quadratic over the brow)
    const s = (u + 1) / 2;
    const a: Pt = [x - r * 1.04, y - r * 0.2];
    const c: Pt = [x, y - r * 1.25];
    const b: Pt = [x + r * 1.04, y - r * 0.2];
    const v = 1 - s;
    return [v * v * a[0] + 2 * v * s * c[0] + s * s * b[0], v * v * a[1] + 2 * v * s * c[1] + s * s * b[1]];
  };
  g.beginPath();
  for (const off of [-0.6, 0.6]) {
    for (let i = 0; i <= 16; i++) {
      const u = (i / 16) * 2 - 1;
      const [px, py] = P(u);
      const w = off * Math.sin(u * 9 + off * 3);
      if (i === 0) g.moveTo(px, py + w);
      else g.lineTo(px, py + w);
    }
  }
  // branches forking up off the circlet
  const branches: [number, number, number][] = [
    [-0.78, -2.2, 9],
    [-0.42, -1.85, 7],
    [0.42, -1.25, 7],
    [0.78, -0.9, 9],
  ];
  for (const [u, an, len] of branches) {
    const [px, py] = P(u);
    const mx = px + Math.cos(an) * len * 0.55;
    const my = py + Math.sin(an) * len * 0.55;
    g.moveTo(px, py);
    g.quadraticCurveTo(px + Math.cos(an + 0.2) * len * 0.3, py + Math.sin(an + 0.2) * len * 0.3, mx, my);
    g.lineTo(mx + Math.cos(an - 0.25) * len * 0.5, my + Math.sin(an - 0.25) * len * 0.5);
    g.moveTo(mx, my);
    const fa = an + (u < 0 ? -0.75 : 0.75);
    g.lineTo(mx + Math.cos(fa) * len * 0.42, my + Math.sin(fa) * len * 0.42);
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#2a1608';
  g.lineWidth = 2.2;
  g.stroke();
  g.strokeStyle = '#8a5a30';
  g.lineWidth = 1.3;
  g.stroke();
  g.strokeStyle = 'rgba(214,170,110,0.9)';
  g.lineWidth = 0.4;
  g.stroke();
  // leaves along the circlet and on the branch tips
  const sw = T ? 0.12 * wave(1.8) : 0;
  const leaves: [number, number, number, number][] = [];
  for (const u of [-0.92, -0.6, -0.25, 0.1, 0.62, 0.95]) {
    const [px, py] = P(u);
    leaves.push([px, py, 5.6, -Math.PI / 2 + u * 1.3 + (u < 0 ? -0.9 : 0.9) + sw]);
  }
  for (const [u, an, len] of branches) {
    const [px, py] = P(u);
    leaves.push([
      px + Math.cos(an) * len * 0.75,
      py + Math.sin(an) * len * 0.75,
      4.4,
      an + (u < 0 ? 0.9 : -0.9) + sw,
    ]);
  }
  g.beginPath();
  for (const [lx, ly, ll, la] of leaves) leafPath(g, lx, ly, ll, ll * 0.62, la);
  g.fillStyle = lin(g, 0, y - r * 1.6, 0, y - r * 0.2, [
    [0, '#b8f070'],
    [1, '#3e8a2a'],
  ]);
  g.fill();
  g.strokeStyle = '#163a10';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (const [lx, ly, ll, la] of leaves) ribPath(g, lx, ly, ll, la);
  g.strokeStyle = 'rgba(22,58,16,0.6)';
  g.lineWidth = 0.35;
  g.stroke();
  // the pink blossom over her right temple, and a bud
  const [fx, fy] = P(0.72);
  blossom(g, fx + 0.5, fy + 1.5, 3.8, T * 0.15);
  blossom(g, ...P(0.38), 2.2, 0.6);
  glint(g, fx - 1, fy, 5, 5.6, 3.1);
}

/** A five-petalled pink blossom of radius `r` at (x, y), turned `rot`. */
function blossom(g: G, x: number, y: number, r: number, rot: number): void {
  g.beginPath();
  for (let i = 0; i < 5; i++) {
    const an = rot + (i / 5) * TAU - Math.PI / 2;
    const px = x + Math.cos(an) * r * 0.55;
    const py = y + Math.sin(an) * r * 0.55;
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + Math.cos(an - 0.6) * r * 1.1,
      y + Math.sin(an - 0.6) * r * 1.1,
      px + Math.cos(an) * r * 0.5,
      py + Math.sin(an) * r * 0.5,
    );
    g.quadraticCurveTo(x + Math.cos(an + 0.6) * r * 1.1, y + Math.sin(an + 0.6) * r * 1.1, x, y);
    g.closePath();
  }
  g.fillStyle = rad(g, x, y, r, [
    [0, '#fff0f6'],
    [0.5, '#ffb0d4'],
    [1, '#f070a8'],
  ]);
  g.fill();
  g.strokeStyle = '#8a2a52';
  g.lineWidth = 0.45;
  g.stroke();
  ellipse(g, x, y, r * 0.24, r * 0.24);
  g.fillStyle = '#ffd84a';
  g.fill();
}

function ivyStaff(g: G, rig: HeadRig, life: number): void {
  const T = bustTime();
  const { x: gx, y: gy, ang, len } = IVY_STAFF;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const W = (u: number, v: number): [number, number] => [gx + ca * u - sa * v, gy + sa * u + ca * v];
  const [ox, oy] = W(len + 7.5, 0.3);
  glow(g, ox, oy, 26, 'rgba(160,255,110,0.95)', 0.5 + 0.25 * life);
  // the arm: a flared green sleeve up to the wrist
  const sleeve = (): void => {
    g.beginPath();
    g.moveTo(gx - 3, gy + 4);
    g.lineTo(gx + 6, gy + 2.5);
    g.quadraticCurveTo(gx + 12, gy + 10, gx + 17, 104);
    g.lineTo(gx - 4, 104);
    g.quadraticCurveTo(gx - 2, gy + 12, gx - 3, gy + 4);
    g.closePath();
  };
  sleeve();
  g.fillStyle = clothFill(g, gx - 4, gy, gx + 16, 104, '#4a8a34');
  g.fill();
  g.strokeStyle = '#0c2008';
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  g.moveTo(gx - 2.8, gy + 6);
  g.quadraticCurveTo(gx + 1.5, gy + 7.4, gx + 6.6, gy + 4.6);
  g.strokeStyle = '#a8e070';
  g.lineWidth = 1;
  g.stroke();
  // the gnarled shaft: wobbling, knotted, tapering toward the head
  const n = 14;
  const L: number[] = [];
  const R: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = -30 + ((len + 30) * i) / n;
    const v = 0.7 * Math.sin(u * 0.13 + 0.5) + 0.4 * Math.sin(u * 0.31);
    const hw = 1.75 + 0.55 * Math.sin(u * 0.21 + 1) ** 4 - 0.3 * (u / len);
    L.push(...W(u, v - hw));
    R.push(...W(u, v + hw));
  }
  const shaft = (): void => {
    g.beginPath();
    g.moveTo(L[0]!, L[1]!);
    for (let i = 1; i <= n; i++) g.lineTo(L[i * 2]!, L[i * 2 + 1]!);
    for (let i = n; i >= 0; i--) g.lineTo(R[i * 2]!, R[i * 2 + 1]!);
    g.closePath();
  };
  shaft();
  g.fillStyle = lin(g, gx - 2.5, 0, gx + 2.5, 0, [
    [0, tint(BARK, 0.35)],
    [0.5, BARK],
    [1, tint(BARK, -0.5)],
  ]);
  g.fill();
  g.strokeStyle = '#2a1608';
  g.lineWidth = LW.inner;
  g.stroke();
  // bark lines and knots
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const u = -12 + i * 11;
    g.moveTo(...W(u, -0.4));
    g.quadraticCurveTo(...W(u + 3, 0.5), ...W(u + 6, -0.2));
  }
  g.strokeStyle = 'rgba(42,22,8,0.6)';
  g.lineWidth = 0.4;
  g.stroke();
  // a vine winding up it, with little leaves
  g.beginPath();
  for (let i = 0; i <= 20; i++) {
    const u = -8 + (len - 4) * (i / 20);
    const [px, py] = W(u, 2.1 * Math.sin(u * 0.35));
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.strokeStyle = '#2e7a22';
  g.lineWidth = 0.8;
  g.stroke();
  g.beginPath();
  for (const u of [6, 24, 41]) {
    const sd = Math.sin(u * 0.35) > 0 ? 1 : -1;
    const [px, py] = W(u, 2.1 * sd);
    leafPath(g, px, py, 4.6, 3.2, ang + (Math.PI / 2) * sd * 0.8 - 0.4);
  }
  g.fillStyle = '#6cc040';
  g.fill();
  g.strokeStyle = '#163a10';
  g.lineWidth = LW.fine;
  g.stroke();
  // the seed of light, gripped by the two gnarled branches the staff forks into
  const [hx, hy] = W(len - 1.5, 0);
  const wood = hairTone(BARK, { light: '#b88250', dark: '#3a2010', line: '#2a1608', sheen: '#d8aa78' });
  const T2 = T ? 0.03 * wave(1.2, 0.5) : 0;
  const orbR = 5.2;
  const pu = T ? 1 + 0.05 * wave(2.6) : 1;
  ellipse(g, ox, oy, orbR * pu, orbR * pu);
  g.fillStyle = rad(
    g,
    ox,
    oy,
    orbR,
    [
      [0, '#fbffe0'],
      [0.45, '#b4ff7a'],
      [1, '#3aa830'],
    ],
    ox - 1.4,
    oy - 1.6,
    0,
  );
  g.fill();
  g.strokeStyle = '#1e5a18';
  g.lineWidth = LW.inner;
  g.stroke();
  const fork: Lock[] = [
    { x: hx, y: hy, ang: ang - 1.1 + T2, len: 15, w: 3.2, curve: 1.15, flick: 0.9, taper: 1.2, sheen: null },
    { x: hx, y: hy, ang: ang + 1 + T2, len: 14, w: 3, curve: -1.1, flick: -0.8, taper: 1.2, sheen: null },
  ];
  paintLocks(g, fork, { tone: wood, sheen: 0, strands: false, sep: 0, shadow: 0.35, line: LW.inner + 0.1 });
  // the sprout inside it
  g.beginPath();
  g.moveTo(ox, oy + 2.8);
  g.quadraticCurveTo(ox - 0.5, oy + 0.6, ox, oy - 0.8);
  g.moveTo(ox, oy - 0.6);
  g.quadraticCurveTo(ox - 2.6, oy - 2.6, ox - 2.6, oy - 0.2);
  g.quadraticCurveTo(ox - 1.1, oy - 0.1, ox, oy - 0.6);
  g.moveTo(ox, oy - 0.8);
  g.quadraticCurveTo(ox + 2.4, oy - 3, ox + 2.8, oy - 0.6);
  g.quadraticCurveTo(ox + 1.1, oy - 0.3, ox, oy - 0.8);
  g.strokeStyle = '#2e8a22';
  g.lineWidth = 0.55;
  g.stroke();
  halo(g, ox, oy, orbR * 1.7, 'rgba(210,255,170,0.95)', 0.5 + 0.3 * life);
  // two leaves at the fork
  g.beginPath();
  leafPath(g, hx, hy + 0.5, 5.6, 3.8, ang - 1.5);
  leafPath(g, hx, hy, 5, 3.4, ang + 1.35);
  g.fillStyle = '#7ad04a';
  g.fill();
  g.strokeStyle = '#163a10';
  g.lineWidth = LW.fine;
  g.stroke();
  // the hand on the staff
  handGrip(g, gx, gy, 1.02, ang, rig.skin);
  if (T) sparkle(g, ox + 1.6, oy - 1.8, 2.4 * (0.7 + 0.3 * life), '#ffffff', 0.6 + 0.3 * life);
  glint(g, ox, oy, 7, 5.1, 1.7);
}

/** A glowing butterfly fluttering beside her. */
function ivyButterfly(g: G): void {
  const T = bustTime();
  const x = 82 + (T ? 5 * Math.sin(T * 0.7) : 0);
  const y = 30 + (T ? 4 * Math.sin(T * 1.1 + 0.6) : 0);
  const flap = T ? 0.3 + 0.7 * Math.abs(Math.cos(T * 7)) : 1;
  halo(g, x, y, 8.5, 'rgba(255,170,230,0.9)', 0.5);
  g.save();
  g.translate(x, y);
  g.scale(1.25, 1.25);
  g.rotate(-0.35 + (T ? 0.1 * Math.sin(T * 1.3) : 0));
  const wings = (): void => {
    g.beginPath();
    for (const sd of [-1, 1] as const) {
      g.moveTo(0, -0.5);
      g.bezierCurveTo(sd * 3 * flap, -6.5, sd * 7.5 * flap, -6, sd * 6.4 * flap, -1.2);
      g.quadraticCurveTo(sd * 5 * flap, 0.4, 0, 0.2);
      g.moveTo(0, 0.4);
      g.bezierCurveTo(sd * 5.2 * flap, 0.6, sd * 5.4 * flap, 5.2, sd * 2.2 * flap, 4.6);
      g.quadraticCurveTo(sd * 0.8 * flap, 3, 0, 0.8);
    }
  };
  wings();
  g.fillStyle = rad(g, 0, 0, 7, [
    [0, '#fff0fa'],
    [0.45, '#ff8ad6'],
    [1, '#b8288e'],
  ]);
  g.fill();
  g.strokeStyle = '#4a0a3a';
  g.lineWidth = 0.45;
  g.stroke();
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(sd * 4.6 * flap + 0.7, -3.4);
    g.arc(sd * 4.6 * flap, -3.4, 0.7, 0, TAU);
  }
  g.fillStyle = '#ffffff';
  g.fill();
  ellipse(g, 0, 1, 0.55, 2.6);
  g.fillStyle = '#3a1430';
  g.fill();
  g.beginPath();
  g.moveTo(-0.2, -1.4);
  g.quadraticCurveTo(-1, -3.6, -2, -4.4);
  g.moveTo(0.2, -1.4);
  g.quadraticCurveTo(1, -3.6, 2, -4.4);
  g.strokeStyle = '#3a1430';
  g.lineWidth = 0.3;
  g.stroke();
  g.restore();
}

export const P4 = { solenne, zara, ivy } satisfies Partial<Record<HeroId, BustPainter>>;
