/**
 * Anime-style hero busts (see `hero-anime.ts` and the kit in `anime-kit.ts`): Sera Emberveil, the
 * fire mage, and Kenji Ashblade, the blade master. hero-art imports this file back (through
 * hero-anime.ts), so the top level only declares functions and plain constants.
 */
import type { HeroId } from '@thawline/content';
import {
  EYES,
  GOLD,
  angelRing,
  capPath,
  LW,
  SKINS,
  bodyPath,
  clothFill,
  embers,
  embroidery,
  faceMarks,
  flame,
  folds,
  fringeLocks,
  fringeShadow,
  gem,
  glint,
  glow,
  goldEdge,
  hairCap,
  hairTone,
  handGrip,
  handOpen,
  magicCircle,
  paintBrows,
  paintHead,
  paintLocks,
  paintNeck,
  ribbon,
  rimEdge,
  rimLight,
  sideLocks,
  slashArc,
  sparkle,
  tint,
  topknot,
  withHead,
  type BodyRig,
  type FaceSpec,
  type HairTone,
  type HeadRig,
  type Lock,
  type SkinTone,
} from './anime-kit';
import type { BustPainter } from './hero-anime';
import { bustDress, bustTime, cyc, ellipse, lin, rad, wave, type G } from './hero-art';

// ------------------------------------------------------------------ Sera Emberveil

/** Sera's rigs: her head tilted away from the fireball she raises on the viewer's right. */
const SERA_HEAD = { x: 45, y: 39.5, r: 17.5, tilt: -0.08, turn: 0.18, shape: 'soft' } as const;
const SERA_BODY: BodyRig = { x: 46, neckY: 69, shoulderY: 76, w: 28, turn: -0.35, neck: 6.5 };
/** The fireball floating over her palm. */
const SERA_FIRE = { x: 79, y: 42, r: 8 } as const;

function sera(g: G): void {
  const T = bustTime();
  const rig: HeadRig = { ...SERA_HEAD, skin: SKINS.porcelain };
  const hair = hairTone('#f2401e', {
    tip: '#ffb23a',
    light: '#ff8040',
    dark: '#8a1006',
    line: '#4a0806',
    sheen: '#ffc48a',
  });
  const col = '#ff8a4a';
  const col2 = '#5a1a10';
  const pulse = T ? 0.5 + 0.5 * wave(2.3) : 0.5;
  // the heat behind her, leaning toward the fireball (which brings its own light)
  glow(g, 52, 44, 54, 'rgba(255,120,44,0.88)', 0.34 + 0.08 * pulse);
  // long hair streaming away from the fire, lifted by the heat
  withHead(g, rig, () =>
    paintLocks(g, seraStream(rig), { tone: hair, shadow: 0.45, rim: 0.55, strands: false }),
  );
  seraBody(g, col, col2);
  bustDress(g);
  paintNeck(g, rig, { w: 4.3, to: 70.5 });
  seraChoker(g);
  withHead(g, rig, () => seraHead(g, rig, hair));
  seraArm(g, rig, col, col2);
  seraFireball(g);
  handOpen(g, 81.2, 61.5, 1.22, -Math.PI / 2 - 0.16, rig.skin, { spread: 0.85, thumb: -1, curl: 0.4 });
  rimEdge(g, () => ellipse(g, 81, 57, 5.6, 6.4, -0.16), 0.5, 1.2, 'rgba(255,200,120,0.9)', 0.6, 1.2);
  // embers rising past her
  embers(g, { seed: 77, n: 18, x0: 4, x1: 96, y0: 8, y1: 102, speed: 11, size: 1.1 });
}

/** The long hair behind her head: streaming out to the viewer's left, a fall behind the right shoulder. */
function seraStream(rig: HeadRig): Lock[] {
  const { x, y, r } = rig;
  const out: Lock[] = [];
  for (let i = 0; i < 3; i++) {
    const u = i / 2;
    const th = -Math.PI * (0.3 - u * 0.42);
    out.push({
      x: x + Math.cos(th) * r * 0.8,
      y: y + Math.sin(th) * r * 0.8,
      ang: Math.PI / 2 - 0.42 + u * 0.12,
      len: r * (2.3 - u * 0.2),
      w: r * 0.86,
      curve: 0.42,
      flick: -0.25,
      sway: 0.06,
      ph: 4 + i,
      taper: 0.8,
      sheen: [0.05, 0.2],
    });
  }
  for (let i = 0; i < 5; i++) {
    const u = i / 4;
    const th = -Math.PI * (0.52 + u * 0.5);
    out.push({
      x: x + Math.cos(th) * r * 0.8,
      y: y + Math.sin(th) * r * 0.8,
      ang: Math.PI * (0.8 + u * 0.06),
      len: r * (2.1 + u * 0.9),
      w: r * (0.98 - u * 0.14),
      curve: -0.75 + u * 0.25,
      flick: 1.05 - u * 0.2,
      sway: 0.13,
      ph: i * 0.8,
      taper: 0.85,
      sheen: [0.06, 0.22],
    });
  }
  return out;
}

function seraBody(g: G, col: string, col2: string): void {
  const b = SERA_BODY;
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 16, 72, 84, 104, col2);
  g.fill();
  g.strokeStyle = tint(col2, -0.65);
  g.lineWidth = LW.sil;
  g.stroke();
  // the bodice: black-red, a gold plate down the front with the fire gem
  g.beginPath();
  g.moveTo(39, 71);
  g.quadraticCurveTo(46.5, 75, 54, 71);
  g.lineTo(52.5, 104);
  g.lineTo(40.5, 104);
  g.closePath();
  g.fillStyle = lin(g, 0, 70, 0, 104, [
    [0, '#2a0806'],
    [1, '#4a1008'],
  ]);
  g.fill();
  embroidery(
    g,
    [
      [46.5, 84],
      [46.5, 104],
    ],
    GOLD.base,
    { kind: 'vine', step: 3.4, size: 1.1 },
  );
  // the mantle over the shoulders: a flared back collar, a scalloped edge in gold, gems at the points
  const scal = (move: boolean): void => {
    if (move) g.moveTo(79, 92);
    for (let i = 0; i < 6; i++) {
      const x0 = 79 - i * 10.4;
      const x1 = x0 - 10.4;
      const yb = 92 + Math.sin(((i + 0.5) / 6) * Math.PI) * 3;
      g.quadraticCurveTo((x0 + x1) / 2, yb + 4.2, x1, yb + (i === 5 ? -1 : 0.4));
    }
  };
  const mantle = (): void => {
    g.beginPath();
    g.moveTo(16.6, 91);
    g.bezierCurveTo(17.5, 82, 25, 75.5, 35, 72.4);
    g.quadraticCurveTo(46, 69.4, 57, 71.8);
    g.bezierCurveTo(69, 74.5, 77.5, 81, 79, 92);
    scal(false);
    g.closePath();
  };
  mantle();
  g.fillStyle = lin(g, 22, 70, 76, 98, [
    [0, '#ef5a2c'],
    [0.45, '#b82a16'],
    [1, '#5e0e08'],
  ]);
  g.fill();
  // folds (kept inside the mantle, so no clip) and the shadow of her head across its top
  folds(
    g,
    [
      { x0: 27, y0: 77, x1: 24, y1: 92.5, bend: -1, w: 1.6 },
      { x0: 37, y0: 74.5, x1: 35.4, y1: 94.4, bend: 1, w: 1.1 },
      { x0: 60, y0: 75, x1: 63.2, y1: 94.4, bend: 1.2, w: 1.5 },
      { x0: 69, y0: 79, x1: 72.6, y1: 92.6, bend: 0.6, w: 1.1 },
    ],
    'rgba(70,6,4,0.5)',
    'rgba(255,190,140,0.55)',
  );
  g.beginPath();
  g.moveTo(33, 73.6);
  g.quadraticCurveTo(46, 68.9, 59.4, 72.9);
  g.quadraticCurveTo(46, 78.6, 33, 73.6);
  g.fillStyle = 'rgba(70,6,4,0.4)';
  g.fill();
  g.strokeStyle = tint(col2, -0.6);
  g.lineWidth = LW.sil;
  mantle();
  g.stroke();
  rimLight(g, mantle, 0.65);
  goldEdge(g, () => {
    g.beginPath();
    scal(true);
  });
  g.beginPath();
  g.moveTo(35.6, 72.6);
  g.quadraticCurveTo(46, 69.8, 56.4, 72);
  g.strokeStyle = GOLD.base;
  g.lineWidth = 1;
  g.stroke();
  const emb: [number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    emb.push([20 + u * 56, 88.4 + Math.sin(u * Math.PI) * 4.4]);
  }
  embroidery(g, emb, GOLD.base, { kind: 'diamonds', step: 3.6, size: 0.8 });
  // the brooch closing the mantle: a gold flame round a fire gem, a drop hanging under it
  const bx = 46.5;
  const by = 77.5;
  g.beginPath();
  g.moveTo(bx - 1.6, by + 4);
  g.lineTo(bx, by + 9.5);
  g.lineTo(bx + 1.6, by + 4);
  g.fillStyle = GOLD.mid;
  g.fill();
  gem(g, bx, by + 9.4, 1.3, '#ff6a2a', { setting: null, glow: 0, ry: 1.7 });
  g.beginPath();
  g.moveTo(bx, by - 6.5);
  g.bezierCurveTo(bx + 2.5, by - 3.5, bx + 4.6, by - 1.5, bx + 3.8, by + 2.6);
  g.quadraticCurveTo(bx, by + 5.4, bx - 3.8, by + 2.6);
  g.bezierCurveTo(bx - 4.6, by - 1.5, bx - 2.5, by - 3.5, bx, by - 6.5);
  g.fillStyle = lin(g, bx - 4, by - 6, bx + 4, by + 4, [
    [0, GOLD.hi],
    [0.45, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.6;
  g.stroke();
  gem(g, bx, by + 0.8, 2.5, '#ff6a2a', { setting: null, glow: 0.7 });
  glint(g, bx - 1, by - 0.5, 5.5, 4.4, 1.2);
  void col;
}

/** A black velvet choker with a small fire gem. */
function seraChoker(g: G): void {
  g.beginPath();
  g.moveTo(40.9, 66.2);
  g.quadraticCurveTo(45.4, 68.6, 49.9, 66);
  g.strokeStyle = '#1c0a0a';
  g.lineWidth = 1.9;
  g.stroke();
  g.strokeStyle = 'rgba(255,170,120,0.6)';
  g.lineWidth = 0.4;
  g.stroke();
  gem(g, 45.4, 68.4, 1.1, '#ff6a2a', { glow: 0 });
}

function seraHead(g: G, rig: HeadRig, hair: HairTone): void {
  const spec: FaceSpec = {
    eye: 'female',
    iris: '#ffa31f',
    lash: '#3a1210',
    brow: '#a8280e',
    expr: {
      mouth: 'smirk',
      tilt: 0.25,
      arch: 1.25,
      raise: 0.3,
      raiseR: 1,
      lid: 0.04,
      squint: 0.2,
      blush: 0.9,
    },
    irisGlow: 'rgba(255,170,60,0.8)',
    look: -0.12,
    ears: false,
    hatch: true,
    phase: 0.4,
  };
  paintHead(g, rig, spec);
  hairCap(g, rig, hair, { vol: 0.12, ring: 0 });
  const fr = fringeLocks(rig, { n: 7, part: 0.4, sweep: -0.35, w: 0.5, seed: 5 });
  fringeShadow(g, rig, fr);
  const left = sideLocks(rig, { len: 1.9, n: 2, w: 0.42, curl: 0.25, sides: [-1] }).map((l) => ({
    ...l,
    ang: l.ang + 0.35,
    flick: 0.9,
    sway: 0.12,
  }));
  const right = sideLocks(rig, { len: 2.2, n: 2, w: 0.42, curl: 0.45, sides: [1] });
  paintLocks(g, [...left, ...right], { tone: hair, rim: 0.6, strands: false });
  paintLocks(g, fr, { tone: hair, y0: rig.y - rig.r * 1.1, y1: rig.y + rig.r * 0.5, rim: 0.5, ring: rig });
  // a gold flame hairpin with a fire gem over her right temple
  const px = rig.x + rig.r * 0.8;
  const py = rig.y - rig.r * 0.55;
  g.save();
  g.translate(px, py);
  g.rotate(0.5);
  g.beginPath();
  for (const [dx, h, w] of [
    [-2.6, 5, 1.8],
    [2.6, 5, 1.8],
    [0, 7.5, 2.2],
  ] as const) {
    g.moveTo(dx - w, 1);
    g.quadraticCurveTo(dx - w * 0.6, -h * 0.6, dx, -h);
    g.quadraticCurveTo(dx + w * 0.6, -h * 0.6, dx + w, 1);
    g.closePath();
  }
  g.fillStyle = lin(g, 0, -7.5, 0, 1, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  gem(g, 0, 1.5, 2, '#ff4a1a', { glow: 0.6 });
  g.restore();
  glint(g, px - 1, py - 2, 5, 5.1, 2.4);
  paintBrows(g, rig, spec);
}

function seraArm(g: G, rig: HeadRig, col: string, col2: string): void {
  const sk = rig.skin;
  // the forearm raised beside her, a flared sleeve fallen back toward the elbow
  g.beginPath();
  g.moveTo(77.5, 65);
  g.bezierCurveTo(79, 74, 81, 84, 82, 92);
  g.lineTo(91.5, 90);
  g.bezierCurveTo(90, 82, 87.5, 72, 86, 64.5);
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
    g.bezierCurveTo(74, 97, 76, 91, 78.5, 87);
    g.lineTo(95, 84);
    g.bezierCurveTo(97.5, 91, 99.5, 97, 100.5, 104);
    g.closePath();
  };
  sleeve();
  g.fillStyle = clothFill(g, 73, 84, 100, 104, col2);
  g.fill();
  g.strokeStyle = tint(col2, -0.65);
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, sleeve, 0.55);
  ellipse(g, 86.8, 85.5, 8.6, 3.4, -0.18);
  g.fillStyle = lin(g, 0, 82, 0, 89, [
    [0, tint(col, -0.05)],
    [1, tint(col, -0.55)],
  ]);
  g.fill();
  goldEdge(g, () => ellipse(g, 86.8, 85.5, 8.6, 3.4, -0.18), 1.3);
  // a gold bracelet at the wrist
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(77.6, 69);
      g.quadraticCurveTo(81.6, 71, 86.4, 68.4);
    },
    1.6,
  );
  gem(g, 82, 70.4, 1, '#ff6a2a', { glow: 0 });
}

function seraFireball(g: G): void {
  const T = bustTime();
  const { x, y, r } = SERA_FIRE;
  const sw = T ? 1 + 0.06 * wave(6.1) + 0.03 * wave(11.3) : 1;
  // the rune circle turning behind it
  magicCircle(g, x, y, r * 1.85, 'rgba(255,196,96,0.9)', 0.6, T * 0.5, 1);
  glow(g, x, y, r * 3.6 * sw, 'rgba(255,150,50,0.95)', 0.7);
  // a teardrop of flame, layered from red to a white-hot core
  flame(g, x, y + r * 0.95, r * 2.7, 0, {
    w: 0.56,
    cols: ['#ffb43a', '#ff5a14', '#c81e06'],
    a: 0.92,
    add: false,
  });
  for (const [dx, sz, ln, ph] of [
    [-0.5, 1.3, -0.55, 2.1],
    [0.55, 1.2, 0.5, 3.7],
    [-0.1, 1.7, -0.12, 5.3],
  ] as const)
    flame(g, x + dx * r, y + r * 0.7, r * sz, ph, {
      lean: ln,
      w: 0.34,
      cols: ['#ffd25a', '#ff8a1a', '#e8380a'],
      a: 0.6,
    });
  flame(g, x, y + r * 0.75, r * 1.75, 1.3, { w: 0.44, cols: ['#fff2a0', '#ffb030', '#ff5a14'], a: 0.75 });
  g.save();
  g.globalCompositeOperation = 'lighter';
  ellipse(g, x, y + r * 0.42, r * 0.46 * sw, r * 0.44 * sw);
  g.fillStyle = rad(g, x, y + r * 0.42, r * 0.46, [
    [0, 'rgba(255,255,240,1)'],
    [0.6, 'rgba(255,230,150,0.9)'],
    [1, 'rgba(255,170,60,0.6)'],
  ]);
  g.fill();
  g.restore();
  // sparks spiralling up off it
  for (let i = 0; i < 4; i++) {
    const u = cyc(1.4 + i * 0.17, i * 0.31);
    const an = i * 2.4 + u * 3;
    const sx = x + Math.cos(an) * r * (0.6 + u * 1.2);
    const sy = y - u * r * 2.4 + Math.sin(an) * r * 0.3;
    sparkle(g, sx, sy, (1.6 - u) * 1.4, 'rgba(255,230,160,1)', T ? 1 - u : 0);
  }
}

// ------------------------------------------------------------------ Kenji Ashblade

/** Kenji's rigs: head turned a little to the viewer's left, chest turned the other way. */
const KENJI_HEAD = { x: 51, y: 38.5, r: 17, tilt: 0.06, turn: -0.16, shape: 'square' } as const;
const KENJI_BODY: BodyRig = { x: 50, neckY: 68, shoulderY: 74, w: 33, turn: 0.25, neck: 7.5 };
/** Kenji's skin: a clean light warm tone (it stays bright under the red backdrop) with soft washes. */
const KENJI_SKIN: SkinTone = {
  base: '#fbdcc0',
  low: '#efbd98',
  shade: 'rgba(226,128,108,0.24)',
  deep: 'rgba(184,82,78,0.32)',
  blush: 'rgba(255,112,112,0.42)',
  line: '#4e1e28',
};
/** The katana: the guard at (x, y), the blade along `ang`, `len` long. */
const KATANA = { x: 30, y: 87, ang: -0.62, len: 76 } as const;

function kenji(g: G): void {
  const T = bustTime();
  const rig: HeadRig = { ...KENJI_HEAD, skin: KENJI_SKIN };
  const hair = hairTone('#1d1a2e', { light: '#4e4c8a', dark: '#06050c', line: '#050308', sheen: '#b6bcff' });
  const col = '#e8484a';
  const col2 = '#2a0c12';
  const heat = T ? 0.82 + 0.12 * wave(3.3) + 0.06 * wave(8.7) : 0.85;
  // the heat behind him and the Ash Cyclone turning
  glow(g, 50, 46, 52, 'rgba(255,70,50,0.85)', 0.28 + 0.08 * heat);
  kenjiCyclone(g);
  // ash and embers swirling behind him
  embers(g, {
    seed: 9,
    n: 18,
    x0: 2,
    x1: 98,
    y0: 4,
    y1: 100,
    speed: 7,
    size: 1,
    drift: 6,
    core: 'rgba(255,226,190,0.95)',
    halo: 'rgba(255,120,80,0.7)',
  });
  withHead(g, rig, () => {
    // the headband's tails streaming from the knot behind his head
    const kx = rig.x + rig.r * 0.9;
    const ky = rig.y - rig.r * 0.36;
    ribbon(g, kx, ky + 1.4, 0.24, 32, 5.4, '#b01c2c', { ph: 1.9, curl: -5, flutter: 3 });
    ribbon(g, kx, ky - 0.6, -0.2, 38, 6.2, col, { ph: 0, curl: 6, flutter: 3.4, edge: GOLD });
    // spiky locks escaping round the back of his head: sharp, swept out and up
    const { x, y, r } = rig;
    const loose: Lock[] = [
      [-0.78, -0.62, 0.9, 0.78, 0.36, -0.55, 1],
      [-0.94, -0.22, 0.76, 0.72, 0.32, -0.5, 2],
      [-0.9, 0.16, 0.64, 0.5, 0.26, -0.4, 2.6],
      [0.8, -0.56, 0.1, 0.68, 0.34, 0.55, 3],
      [0.94, -0.16, 0.26, 0.6, 0.3, 0.5, 4],
    ].map(([dx, dy, a, len, w, curve, ph]) => ({
      x: x + dx! * r,
      y: y + dy! * r,
      ang: Math.PI * a!,
      len: r * len!,
      w: r * w!,
      curve: curve!,
      flick: curve! * 0.5,
      sway: 0.07,
      ph: ph!,
      taper: 1.35,
      sheen: [0.18, 0.5] as const,
    }));
    paintLocks(g, loose, { tone: hair, sheen: 0.4, rim: 0.6 });
  });
  kenjiArmour(g, col, col2);
  bustDress(g);
  paintNeck(g, rig, { w: 5.8, to: 69.5 });
  kenjiCollar(g, col2);
  withHead(g, rig, () => kenjiHead(g, rig, hair, col));
  kenjiKatana(g, rig, heat);
}

/** The Ash Cyclone: crescents of red light wheeling round him, ash riding them. */
function kenjiCyclone(g: G): void {
  const T = bustTime();
  for (let k = 0; k < 3; k++) {
    const a0 = T * 0.9 + k * 2.1 - 0.4;
    slashArc(g, 50, 54, 39 + k * 5, a0, a0 + 1.5, 6 - k * 1.4, 'rgba(255,96,60,0.9)', 0.3 - k * 0.06);
    slashArc(g, 50, 54, 39 + k * 5, a0 + 0.2, a0 + 1.3, 1.6, 'rgba(255,220,180,0.9)', 0.35 - k * 0.08);
  }
}

/** One layered shoulder guard (sode): three lacquered lames laced in gold, `sc` its scale. */
function sode(g: G, cx: number, cy: number, sd: -1 | 1, sc: number, rot: number, col: string): void {
  g.save();
  g.translate(cx, cy);
  g.rotate(rot);
  g.scale(sd * sc, sc);
  const X0 = (k: number): number => -9 - k * 0.9;
  const X1 = (k: number): number => 10.5 + k * 1.1;
  // a lame's lower edge at u (0 … 1 across), and its upper edge
  const lo = (k: number, u: number): number => k * 6.6 + 7.6 + 2.2 * Math.sin(u * Math.PI);
  const hi = (k: number, u: number): number => k * 6.6 - 1.2 * Math.sin(u * Math.PI);
  // three lacquered lames, the lowest first
  for (let k = 2; k >= 0; k--) {
    const y0 = k * 6.6;
    const x0 = X0(k);
    const x1 = X1(k);
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2, y0 - 2.4, x1, y0);
    g.lineTo(x1 + 0.4, y0 + 7.6);
    g.quadraticCurveTo((x0 + x1) / 2, y0 + 9.8, x0 + 0.3, y0 + 7.6);
    g.closePath();
    g.fillStyle = lin(g, 0, y0 - 2, 0, y0 + 9, [
      [0, tint(col, 0.2)],
      [0.35, col],
      [0.75, tint(col, -0.45)],
      [1, tint(col, -0.7)],
    ]);
    g.fill();
    g.strokeStyle = tint(col, -0.8);
    g.lineWidth = LW.inner / sc;
    g.stroke();
  }
  // over all three (each lame's visible band runs from the edge above it down to its own edge):
  // the shadow each lame casts on the next, the lamellar rows, lacing, lacquer gleams, gold edges
  const N = 9;
  const band = (k: number, u: number): [number, number] => [
    k ? lo(k - 1, u) + 0.2 : hi(0, u) + 0.4,
    lo(k, u),
  ];
  const xAt = (k: number, u: number): number => X0(k) + (X1(k) - X0(k)) * u;
  g.beginPath();
  for (let k = 1; k <= 2; k++) {
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const [t] = band(k, u);
      if (i) g.lineTo(xAt(k, u), t);
      else g.moveTo(xAt(k, u), t);
    }
    for (let i = N; i >= 0; i--) {
      const u = i / N;
      g.lineTo(xAt(k, u), band(k, u)[0] + 1.6);
    }
    g.closePath();
  }
  g.fillStyle = 'rgba(30,0,6,0.45)';
  g.fill();
  // the rows of small plates: a seam across each band, and the plates' edges
  g.beginPath();
  for (let k = 0; k <= 2; k++) {
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const [t, b] = band(k, u);
      if (i) g.lineTo(xAt(k, u), (t + b) / 2);
      else g.moveTo(xAt(k, u), (t + b) / 2);
    }
    for (let i = 1; i < 8; i++) {
      const u = (i - 0.25 * (k % 2)) / 8;
      const [t, b] = band(k, u);
      const xm = xAt(k, u);
      g.moveTo(xm, t + 0.5);
      g.lineTo(xm + 0.3, (t + b) / 2);
      g.moveTo(xm - 0.45, (t + b) / 2 + 0.3);
      g.lineTo(xm - 0.2, b - 0.6);
    }
  }
  g.strokeStyle = 'rgba(40,0,8,0.45)';
  g.lineWidth = 0.38;
  g.stroke();
  // lacquer gleams: a bright sliver along the top of each band, a hot spot on the near end
  g.beginPath();
  for (let k = 0; k <= 2; k++) {
    for (let i = 1; i <= N - 1; i++) {
      const u = i / N;
      const [t] = band(k, u);
      if (i > 1) g.lineTo(xAt(k, u), t + 0.5);
      else g.moveTo(xAt(k, u), t + 0.5);
    }
    for (let i = N - 1; i >= 1; i--) {
      const u = i / N;
      const [t] = band(k, u);
      g.lineTo(xAt(k, u), t + 0.5 + 1.1 * Math.sin(((i - 1) / (N - 2)) * Math.PI));
    }
    g.closePath();
    const [t] = band(k, 0.24);
    ellipse(g, xAt(k, 0.24), t + 2.4, 1.5, 0.7, -0.15);
  }
  g.fillStyle = 'rgba(255,226,214,0.6)';
  g.fill();
  // gold lacing knots in a row down each band
  g.beginPath();
  for (let k = 0; k <= 2; k++)
    for (const u of [0.14, 0.38, 0.62, 0.86]) {
      const [t, b] = band(k, u);
      const ky = (t + b) / 2;
      g.moveTo(xAt(k, u) + 0.75, ky);
      g.ellipse(xAt(k, u), ky, 0.75, 0.95, 0, 0, Math.PI * 2);
    }
  g.fillStyle = GOLD.base;
  g.fill();
  goldEdge(
    g,
    () => {
      g.beginPath();
      for (let k = 0; k <= 2; k++) {
        const x0 = X0(k);
        const x1 = X1(k);
        const y0 = k * 6.6;
        g.moveTo(x1 + 0.3, y0 + 7.4);
        g.quadraticCurveTo((x0 + x1) / 2, y0 + 9.5, x0 + 0.4, y0 + 7.4);
      }
    },
    0.9 / sc,
  );
  g.restore();
}

function kenjiArmour(g: G, col: string, col2: string): void {
  const b = KENJI_BODY;
  // the dark kimono
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 14, 70, 86, 104, col2);
  g.fill();
  g.strokeStyle = '#0c0204';
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, () => bodyPath(g, b), 0.6);
  // the lacquered breastplate: black-red lames, a gold rim, a gold flame crest
  const plate = (): void => {
    g.beginPath();
    g.moveTo(24, 104);
    g.bezierCurveTo(24.5, 95, 28, 88, 36, 86.6);
    g.quadraticCurveTo(51, 83.6, 66, 86.6);
    g.bezierCurveTo(74, 88, 77.5, 95, 78, 104);
    g.closePath();
  };
  plate();
  g.fillStyle = lin(g, 30, 84, 70, 104, [
    [0, '#5a2a34'],
    [0.4, '#22080e'],
    [1, '#0a0204'],
  ]);
  g.fill();
  g.save();
  plate();
  g.clip();
  g.strokeStyle = 'rgba(232,72,74,0.7)';
  g.lineWidth = 0.8;
  for (const y of [93, 98.5]) {
    g.beginPath();
    g.moveTo(20, y + 1.5);
    g.quadraticCurveTo(51, y - 3, 82, y + 1.5);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.12)';
  ellipse(g, 44, 89, 14, 3, -0.08);
  g.fill();
  g.restore();
  goldEdge(g, () => {
    g.beginPath();
    g.moveTo(25, 93);
    g.bezierCurveTo(28, 89, 31, 87.3, 36, 86.6);
    g.quadraticCurveTo(51, 83.6, 66, 86.6);
    g.bezierCurveTo(71, 87.3, 74, 89, 77, 93);
  });
  glow(g, 51, 93, 9, 'rgba(255,150,60,0.9)', 0.35);
  kenjiCrest(g, 51, 93.5, 0.95);
  // the shoulder guards, the near one larger
  sode(g, 20, 74, -1, 1.08, -0.42, col);
  sode(g, 81.5, 73.5, 1, 0.94, 0.4, col);
}

/** Kenji's crest: a gold flame with a crimson heart. */
function kenjiCrest(g: G, x: number, y: number, s: number): void {
  const fp = (k: number): void => {
    const b = (a: number, c: number, d: number, e: number, f: number, h: number): void =>
      g.bezierCurveTo(
        x + a * s * k,
        y + c * s * k,
        x + d * s * k,
        y + e * s * k,
        x + f * s * k,
        y + h * s * k,
      );
    g.beginPath();
    g.moveTo(x, y + 5 * s * k);
    b(-4.6, 5, -5.6, 0.5, -3.8, -3.4);
    b(-3.2, -1.4, -2.4, -0.6, -1.7, -0.9);
    b(-2.4, -3.6, -1, -5.2, 0, -7);
    b(1, -5.2, 2.4, -3.6, 1.8, -0.9);
    b(2.6, -0.6, 3.4, -1.4, 4, -3.4);
    b(5.8, 0.5, 4.6, 5, 0, 5);
    g.closePath();
  };
  fp(1);
  g.fillStyle = lin(g, x - 4, y - 6, x + 4, y + 5, [
    [0, GOLD.hi],
    [0.45, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.6;
  g.stroke();
  fp(0.45);
  g.fillStyle = '#c8202e';
  g.fill();
}

/** The kimono's collar crossing at his throat: white under-collar, dark lapels. */
function kenjiCollar(g: G, col2: string): void {
  for (const sd of [1, -1] as const) {
    g.beginPath();
    g.moveTo(51 + sd * 9.5, 67.5);
    g.lineTo(51 + sd * 5.6, 67);
    g.lineTo(51 - sd * 2, 82);
    g.lineTo(51 - sd * 1, 87);
    g.lineTo(51 + sd * 4.5, 87);
    g.closePath();
    g.fillStyle = lin(g, 51 + sd * 9, 67, 51, 86, [
      [0, '#ffffff'],
      [1, '#c8c0d2'],
    ]);
    g.fill();
    g.strokeStyle = '#3a2a3a';
    g.lineWidth = LW.inner;
    g.stroke();
    g.beginPath();
    g.moveTo(51 + sd * 13, 70);
    g.lineTo(51 + sd * 9.4, 68.6);
    g.lineTo(51 - sd * 0.2, 84.5);
    g.lineTo(51 + sd * 5, 87);
    g.lineTo(51 + sd * 9.5, 87);
    g.closePath();
    g.fillStyle = clothFill(g, 51 + sd * 12, 68, 51, 87, tint(col2, 0.12));
    g.fill();
    g.strokeStyle = '#0c0204';
    g.stroke();
  }
}

function kenjiHead(g: G, rig: HeadRig, hair: HairTone, col: string): void {
  const spec: FaceSpec = {
    // big, sharp male eyes: a heavy upper lash with a short wing, a vivid amber iris
    eye: {
      ...EYES.male,
      w: 5.8,
      h: 5.7,
      iris: 0.72,
      irisH: 0.97,
      lid: 0.06,
      slant: 0.3,
      lash: 1.8,
      wing: 0.6,
      lower: 0.62,
      catch: 1.2,
    },
    iris: '#ffa514',
    lash: '#120709',
    brow: '#0e0910',
    browW: 1.9,
    expr: {
      mouth: 'smirk',
      tilt: 1.5,
      arch: 0.6,
      raise: -0.3,
      raiseR: 0.3,
      lid: 0.03,
      squint: 0.05,
      blush: 0.3,
    },
    look: 0.15,
    phase: 2.1,
    // his side locks and the band's knot hide the ears
    ears: false,
  };
  paintHead(g, rig, spec);
  kenjiGloss(g, rig);
  // the old scar across his right cheek
  const m = faceMarks(rig);
  const [ex, ey] = m.eyeR;
  g.beginPath();
  g.moveTo(ex - 1.6, ey + 5.2);
  g.lineTo(ex + 3.6, ey + 11);
  g.strokeStyle = 'rgba(190,70,78,0.6)';
  g.lineWidth = 1.1;
  g.stroke();
  g.beginPath();
  g.moveTo(ex - 1, ey + 5.1);
  g.lineTo(ex + 4, ey + 10.6);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 0.4;
  g.stroke();
  g.beginPath();
  for (const t of [0.3, 0.6]) {
    const x = ex - 1.6 + 5.2 * t;
    const y = ey + 5.2 + 5.8 * t;
    g.moveTo(x - 1, y + 0.6);
    g.lineTo(x + 1, y - 0.7);
  }
  g.strokeStyle = 'rgba(190,70,78,0.55)';
  g.lineWidth = 0.4;
  g.stroke();
  const { x, y, r } = rig;
  hairCap(g, rig, hair, { vol: 0.08, focus: [x - r * 0.05, y - r * 1.02], ring: 0 });
  // the angel ring on the crown above the band
  angelRing(g, rig, hair, () => capPath(g, rig, 0.08), 0.9, 0.97);
  // the crimson headband round his brow, a gold crest at the front
  const band = (): void => {
    g.beginPath();
    g.moveTo(x - r * 1.03, y - r * 0.26);
    g.quadraticCurveTo(x, y - r * 0.82, x + r * 1.03, y - r * 0.26);
    g.lineTo(x + r * 1.02, y - r * 0.02);
    g.quadraticCurveTo(x, y - r * 0.56, x - r * 1.02, y - r * 0.02);
    g.closePath();
  };
  // sharp locks spilling over the band and framing his face down to the cheeks
  const spill: Lock[] = [
    // [root x, root y (skull radii), angle, length, width, curve, phase]
    [-0.5, -0.84, 0.62, 0.7, 0.3, 0.4, 1],
    [-0.08, -0.92, 0.52, 0.84, 0.3, 0.25, 2.4],
    [0.46, -0.84, 0.38, 0.62, 0.27, -0.35, 3.1],
    // side bangs beside the eyes
    [-0.9, -0.5, 0.53, 1.05, 0.3, 0.3, 4.2],
    [0.9, -0.48, 0.47, 0.95, 0.28, -0.32, 4.9],
  ].map(([dx, dy, a, len, w, curve, ph]) => ({
    x: x + dx! * r,
    y: y + dy! * r,
    ang: Math.PI * a!,
    len: r * len!,
    w: r * w!,
    curve: curve!,
    flick: curve! * 0.6,
    sway: 0.05,
    ph: ph!,
    taper: 1.4,
  }));
  fringeShadow(g, rig, spill, 1.8);
  band();
  g.fillStyle = lin(g, 0, y - r * 0.8, 0, y - r * 0.02, [
    [0, tint(col, 0.3)],
    [0.5, col],
    [1, tint(col, -0.5)],
  ]);
  g.fill();
  g.strokeStyle = tint(col, -0.75);
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(x - r * 0.95, y - r * 0.24);
  g.quadraticCurveTo(x, y - r * 0.74, x + r * 0.95, y - r * 0.24);
  g.strokeStyle = 'rgba(255,220,210,0.6)';
  g.lineWidth = 0.6;
  g.stroke();
  rimEdge(g, band, 0.7, 1);
  // the knot at the side of his head: two loops (their overlap hides under the knot)
  g.beginPath();
  for (const [dy, rot] of [
    [-1.4, -0.5],
    [1.6, 0.6],
  ] as const) {
    const ky = y - r * 0.32 + dy;
    g.moveTo(x + r * 0.98 + Math.cos(rot) * 2.8, ky + Math.sin(rot) * 2.8);
    g.ellipse(x + r * 0.98, ky, 2.8, 1.7, rot, 0, Math.PI * 2);
  }
  g.fillStyle = lin(g, 0, y - r * 0.32 - 3, 0, y - r * 0.32 + 3, [
    [0, tint(col, 0.25)],
    [1, tint(col, -0.45)],
  ]);
  g.fill();
  g.strokeStyle = tint(col, -0.75);
  g.lineWidth = LW.inner;
  g.stroke();
  ellipse(g, x + r * 0.96, y - r * 0.31, 1.6, 1.8);
  g.fillStyle = tint(col, -0.2);
  g.fill();
  g.stroke();
  // the locks over the band, a ring of sheen across them
  paintLocks(g, spill, {
    tone: hair,
    rim: 0.5,
    sheen: 0.4,
    ring: rig,
    ringR: 0.72,
    y0: y - r,
    y1: y + r * 0.5,
  });
  // the topknot, tied with a crimson cord
  topknot(g, x - r * 0.05, y - r * 1.02, hair, { size: 1.05, tie: col, ang: -0.1 });
  // the crest plate, catching the light now and then
  const cx = x + (rig.turn ?? 0) * r * 0.12;
  const cy = y - r * 0.47;
  g.beginPath();
  g.moveTo(cx - 3.4, cy - 1.8);
  g.lineTo(cx + 3.4, cy - 1.8);
  g.lineTo(cx + 2.6, cy + 2.2);
  g.lineTo(cx, cy + 3);
  g.lineTo(cx - 2.6, cy + 2.2);
  g.closePath();
  g.fillStyle = lin(g, cx - 3, cy - 2, cx + 3, cy + 3, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  gem(g, cx, cy + 0.4, 1.2, '#ff3a3a', { setting: null, glow: 0 });
  glint(g, cx - 1.4, cy - 1, 5, 5.7, 0.8);
  paintBrows(g, rig, spec, 0.95);
}

/** Warm gloss on Kenji's face: a soft highlight on the lit cheek and a sliver down the nose bridge. */
function kenjiGloss(g: G, rig: HeadRig): void {
  const m = faceMarks(rig);
  const k = m.k;
  const [lx, ly] = m.eyeL;
  const cx = lx - 0.6 * k;
  const cy = ly + 5.4 * k;
  ellipse(g, cx, cy, 3.6 * k, 2.2 * k, -0.2);
  g.fillStyle = rad(g, cx, cy, 3.6 * k, [
    [0, 'rgba(255,248,236,0.55)'],
    [1, 'rgba(255,248,236,0)'],
  ]);
  g.fill();
  const [nx, ny] = m.nose;
  g.beginPath();
  g.moveTo(nx - 0.9 * k, ny - 5.2 * k);
  g.quadraticCurveTo(nx - 1.35 * k, ny - 2.4 * k, nx - 0.75 * k, ny - 0.5 * k);
  g.quadraticCurveTo(nx - 0.95 * k, ny - 2.6 * k, nx - 0.5 * k, ny - 5.2 * k);
  g.closePath();
  g.fillStyle = 'rgba(255,250,240,0.5)';
  g.fill();
}

function kenjiKatana(g: G, rig: HeadRig, heat: number): void {
  const T = bustTime();
  const { x: ox, y: oy, ang, len: L } = KATANA;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const W = (u: number, v: number): [number, number] => [ox + ca * u - sa * v, oy + sa * u + ca * v];
  const f = (u: number): number => Math.max(0, u - 2) / (L - 2);
  const sori = (u: number): number => -2.4 * f(u) * f(u);
  const bw = (u: number): number => 1.9 - 0.45 * f(u);
  const back: number[] = [];
  const edge: number[] = [];
  for (let i = 0; i <= 12; i++) {
    const u = 2 + ((L - 9) * i) / 12;
    back.push(u, sori(u) - bw(u));
    edge.push(u, sori(u) + bw(u));
  }
  const blade = (): void => {
    g.beginPath();
    g.moveTo(back[0]!, back[1]!);
    for (let i = 1; i <= 12; i++) g.lineTo(back[i * 2]!, back[i * 2 + 1]!);
    g.quadraticCurveTo(L - 2, sori(L) - 1.6, L, sori(L) - 0.9);
    g.quadraticCurveTo(L - 2.5, sori(L - 3) + bw(L) * 1.1, L - 7, edge[25]!);
    for (let i = 12; i >= 0; i--) g.lineTo(edge[i * 2]!, edge[i * 2 + 1]!);
    g.closePath();
  };
  // the heat haze round the blade
  for (let i = 0; i < 3; i++) {
    const u = 14 + (L - 22) * (i / 2);
    const [px, py] = W(u, sori(u));
    glow(g, px, py, 11.5, 'rgba(255,110,40,0.9)', 0.34 * heat);
  }
  g.save();
  g.translate(ox, oy);
  g.rotate(ang);
  // the hilt: black wrap crossed with crimson cord, a gold pommel
  g.beginPath();
  g.rect(-20, -2.3, 19, 4.6);
  g.fillStyle = '#1a0e12';
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = '#d0303e';
  g.lineWidth = 1.2;
  g.beginPath();
  for (let u = -20; u < -1; u += 3.4) {
    g.moveTo(u, -2.3);
    g.lineTo(u + 3.4, 2.3);
    g.moveTo(u, 2.3);
    g.lineTo(u + 3.4, -2.3);
  }
  g.stroke();
  g.restore();
  g.strokeStyle = '#050204';
  g.lineWidth = LW.inner;
  g.strokeRect(-20, -2.3, 19, 4.6);
  g.beginPath();
  g.rect(-22.6, -2.7, 2.8, 5.4);
  g.fillStyle = lin(g, 0, -2.7, 0, 2.7, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.stroke();
  // the guard and the blade collar
  ellipse(g, 0.4, 0, 1.6, 6);
  g.fillStyle = lin(g, 0, -6, 0, 6, [
    [0, GOLD.hi],
    [0.4, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.stroke();
  g.beginPath();
  g.rect(1.8, -2.4, 2.2, 4.8);
  g.fillStyle = GOLD.base;
  g.fill();
  g.stroke();
  // the blade: bright steel, a wavy temper line, the edge glowing like a coal
  blade();
  g.fillStyle = lin(g, 0, -2, 0, 2, [
    [0, '#ffffff'],
    [0.35, '#d6dce8'],
    [0.75, '#8c96aa'],
    [1, '#646c80'],
  ]);
  g.fill();
  g.save();
  blade();
  g.clip();
  g.beginPath();
  g.moveTo(2, sori(2) + 0.4);
  for (let u = 2; u <= L + 1; u += 1.5) g.lineTo(u, sori(u) + 0.15 + 0.5 * Math.sin(u * 0.8));
  g.lineTo(L + 2, 6);
  g.lineTo(2, 6);
  g.closePath();
  g.globalAlpha = heat;
  g.fillStyle = lin(g, 0, -0.5, 0, 2.2, [
    [0, '#fff2bc'],
    [0.35, '#ffb24e'],
    [0.75, '#ff5a1a'],
    [1, '#e02c0a'],
  ]);
  g.fill();
  g.globalAlpha = 1;
  // a light running down the blade every few seconds
  const gu = T ? cyc(3.6, 1.6) : 1;
  if (gu < 0.3) {
    const p = 2 + (L + 4) * (gu / 0.3);
    g.fillStyle = lin(g, p - 7, 0, p + 7, 0, [
      [0, 'rgba(255,255,255,0)'],
      [0.5, 'rgba(255,255,255,0.95)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.fillRect(p - 7, -5, 14, 10);
  }
  g.restore();
  blade();
  g.strokeStyle = '#2a2232';
  g.lineWidth = LW.inner;
  g.stroke();
  // the hot edge
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  for (let i = 0; i <= 12; i++) {
    if (i === 0) g.moveTo(edge[0]!, edge[1]!);
    else g.lineTo(edge[i * 2]!, edge[i * 2 + 1]!);
  }
  g.strokeStyle = 'rgba(255,150,70,0.95)';
  g.globalAlpha = 0.6 * heat;
  g.lineWidth = 2;
  g.stroke();
  g.restore();
  g.restore();
  // flames licking up off the back of the blade, leaning with the cyclone
  for (let i = 0; i < 7; i++) {
    const u = 12 + (L - 20) * (i / 6);
    const [px, py] = W(u, sori(u) - bw(u) + 0.6);
    const sz = 5.5 + 3.2 * Math.sin(i * 1.7 + 0.5) ** 2;
    flame(g, px, py, sz, i * 1.9, { lean: 0.35, w: 0.32, a: 0.75 * heat });
  }
  if (gu > 0.27 && gu < 0.45) {
    const [tx, ty] = W(L + 0.4, sori(L) - 0.9);
    sparkle(g, tx, ty, 8 * bump01((gu - 0.27) / 0.18), '#ffffff', 1, 0.3);
  }
  // the hand on the hilt and a lacquered bracer
  const [hx, hy] = W(-10.5, 0);
  const brace = (): void => {
    g.beginPath();
    g.moveTo(hx - 9, 104);
    g.lineTo(hx - 6.4, hy + 3);
    g.lineTo(hx + 6.4, hy + 4.4);
    g.lineTo(hx + 9.5, 104);
    g.closePath();
  };
  brace();
  g.fillStyle = lin(g, hx - 8, 0, hx + 9, 0, [
    [0, tint('#e8484a', 0.15)],
    [0.5, '#c02a36'],
    [1, '#4a0610'],
  ]);
  g.fill();
  g.strokeStyle = '#2a0408';
  g.lineWidth = LW.inner;
  g.stroke();
  rimLight(g, brace, 0.55);
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(hx - 6.6, hy + 4.4);
      g.lineTo(hx + 6.6, hy + 5.8);
    },
    1.3,
  );
  handGrip(g, hx, hy, 1.05, ang, rig.skin);
}

/** 0 → 1 → 0 over 0 … 1. */
const bump01 = (u: number): number => (u > 0 && u < 1 ? Math.sin(u * Math.PI) : 0);

export const P1 = { sera, kenji } satisfies Partial<Record<HeroId, BustPainter>>;
