/**
 * Anime-style hero busts (see `hero-anime.ts` and the kit in `anime-kit.ts`): Kaia Stormwarden, the
 * storm archer, Nika Frostrunner, the hunter, and Lyra Dawnsong, the healer. hero-art imports this
 * file back (through hero-anime.ts), so the top level only declares functions and plain constants.
 */
import type { HeroId } from '@thawline/content';
import {
  EYES,
  GOLD,
  LW,
  SILVER,
  SKINS,
  bodyPath,
  celShade,
  clothFill,
  embers,
  embroidery,
  faceMarks,
  facePath,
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
  locksPath,
  paintBrows,
  paintHead,
  paintLocks,
  paintNeck,
  rimEdge,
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
} from './anime-kit';
import type { BustPainter } from './hero-anime';
import { bustDress, bustFlash, bustTime, ellipse, lin, rad, rnd, wave, type G } from './hero-art';

/** Appends a jagged bolt from (x0, y0) to (x1, y1): `n` kinks, each up to `amp` off the line. */
function boltPath(
  g: G,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  n: number,
  amp: number,
  r: () => number,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  g.moveTo(x0, y0);
  for (let i = 1; i < n; i++) {
    const s = i / n;
    const o = (r() - 0.5) * 2 * amp * Math.sin(s * Math.PI);
    g.lineTo(x0 + dx * s + nx * o, y0 + dy * s + ny * o);
  }
  g.lineTo(x1, y1);
}

/** Runs `paint` scaled `sx` × `sy` about the skull's centre: a narrower or longer face than the rig's shape. */
function faceScale(g: G, rig: HeadRig, sx: number, sy: number, paint: () => void): void {
  g.save();
  g.translate(rig.x, rig.y);
  g.scale(sx, sy);
  g.translate(-rig.x, -rig.y);
  paint();
  g.restore();
}

/** Strokes the current path as lightning: a wide additive glow in `col`, then a white core. */
function boltStroke(g: G, w: number, col: string, a: number): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = col;
  g.globalAlpha = 0.5 * a;
  g.lineWidth = w * 3.2;
  g.stroke();
  g.globalAlpha = a;
  g.strokeStyle = '#ffffff';
  g.lineWidth = w;
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ Kaia Stormwarden

/** Kaia's rigs: head turned toward the bow she draws on the viewer's left, chest turned with it. */
const KAIA_HEAD = { x: 56, y: 39, r: 17, tilt: 0.07, turn: -0.22, shape: 'soft' } as const;
const KAIA_BODY: BodyRig = { x: 55, neckY: 69, shoulderY: 76.5, w: 28, turn: 0.25, neck: 6.2 };
/** The bow: grip at (x, y), limbs `half` long each way, bowed `bend` back toward the nock (nx, ny). */
const KAIA_BOW = { x: 13, y: 83, half: 36, bend: 9, nx: 73, ny: 83 } as const;
const KAIA_BOLT = 'rgba(176,136,255,0.95)';
/** The underside of her hair: deep storm violet. */
const KAIA_HAIR_UNDER: HairTone = {
  base: '#5c40b4',
  light: '#7e62d6',
  dark: '#2a1468',
  line: '#140830',
  sheen: '#a48cf0',
};
/** Her face a little longer and narrower than the rig's shape (a mature oval). */
const KAIA_FACE = [0.95, 1.05] as const;

function kaia(g: G): void {
  const T = bustTime();
  const fl = bustFlash();
  const rig: HeadRig = { ...KAIA_HEAD, skin: SKINS.fair };
  const hair = hairTone('#cab8fa', {
    light: '#f4f0ff',
    dark: '#4a2e9e',
    line: '#1a0a3c',
    sheen: '#ffffff',
    tip: '#7452d6',
  });
  const col = '#b48cff';
  const col2 = '#24124a';
  // the crackle: re-rolled a dozen times a second
  const step = T ? Math.floor(T * 12) : 0;
  const cr = rnd(step * 13 + 5);
  const buzz = T ? 0.75 + 0.25 * cr() : 0.85;
  kaiaStorm(g, fl);
  kaiaWind(g);
  glow(g, 50, 46, 54, 'rgba(150,110,255,0.85)', 0.08 + 0.25 * fl);
  // a pool of storm-dark behind her head, so the pale hair stands off the sky
  g.fillStyle = rad(g, 60, 40, 40, [
    [0, 'rgba(26,10,66,0.7)'],
    [0.55, 'rgba(26,10,66,0.4)'],
    [1, 'rgba(26,10,66,0)'],
  ]);
  g.fillRect(14, 0, 92, 84);
  withHead(g, rig, () => {
    const stream = kaiaStream(rig);
    // the hair's shadowed underside, a deep violet layer peeking out below the stream
    paintLocks(
      g,
      stream.slice(4).map((l) => ({ ...l, y: l.y + 2.6, ang: l.ang + 0.1, w: l.w * 0.92 })),
      { tone: KAIA_HAIR_UNDER, shadow: 0.5, sheen: 0, sep: 0, strands: false },
    );
    paintLocks(g, stream, { tone: hair, shadow: 0.72, rim: 0.6 + 0.4 * fl, strands: false });
  });
  kaiaBody(g, col, col2, fl);
  bustDress(g);
  paintNeck(g, rig, { w: 4.2, to: 71 });
  kaiaCollar(g, col, col2);
  withHead(g, rig, () => faceScale(g, rig, KAIA_FACE[0], KAIA_FACE[1], () => kaiaHead(g, rig, hair, fl)));
  kaiaBow(g, rig, col, col2, buzz, fl, cr);
  embers(g, {
    seed: 23,
    n: 12,
    x0: 4,
    x1: 96,
    y0: 6,
    y1: 100,
    speed: 7,
    size: 0.9,
    drift: 7,
    core: 'rgba(245,238,255,1)',
    halo: 'rgba(170,130,255,0.9)',
  });
}

/** The storm behind her: banks of cloud rolling overhead, and on each strike a forked bolt. */
function kaiaStorm(g: G, fl: number): void {
  const T = bustTime();
  const clouds = (dy: number, k: number): void => {
    g.beginPath();
    for (const [cx, cy, r] of [
      [-8, 34, 14],
      [-4, 14, 15],
      [8, 1, 14],
      [24, -3, 13],
      [40, -1, 10],
      [54, -5, 11],
      [70, -2, 13],
      [86, 0, 12],
      [102, 8, 14],
      [107, 28, 14],
      [108, 48, 12],
    ] as const) {
      const x = cx + (T ? 1.6 * wave(0.3, cx) : 0);
      g.moveTo(x + r * k, cy + dy);
      g.arc(x, cy + dy, r * k, 0, Math.PI * 2);
    }
  };
  // a dark mass round the edges of the frame, and the lit undersides of the billows
  clouds(0, 1);
  g.fillStyle = 'rgba(14,6,38,0.82)';
  g.fill();
  clouds(-2.4, 0.86);
  g.fillStyle = 'rgba(52,30,112,0.9)';
  g.fill();
  if (fl > 0) {
    g.fillStyle = 'rgba(190,166,255,0.9)';
    g.globalAlpha = 0.45 * fl;
    g.fill();
    g.globalAlpha = 1;
  }
  if (fl > 0) {
    const strike = Math.floor((T + 2.6) / 5.2);
    const r = rnd(strike * 17 + 3);
    const x0 = 80 + r() * 12;
    g.beginPath();
    boltPath(g, x0, 4, x0 - 6, 30, 7, 4, r);
    const [fx, fy] = [x0 - 6, 30];
    boltPath(g, fx, fy, fx + 10, 58, 6, 3.5, r);
    g.moveTo(fx, fy);
    boltPath(g, fx, fy, fx - 9, 50, 5, 3, r);
    boltStroke(g, 1.1, KAIA_BOLT, fl);
    // the clouds lit from inside
    glow(g, x0, 6, 34, 'rgba(210,190,255,0.9)', 0.7 * fl);
  }
}

/** The long hair behind her head, whipped out to the viewer's right by the wind. */
function kaiaStream(rig: HeadRig): Lock[] {
  const { x, y, r } = rig;
  const out: Lock[] = [];
  for (let i = 0; i < 7; i++) {
    const u = i / 6;
    const th = -Math.PI * (0.86 - u * 0.82);
    out.push({
      x: x + Math.cos(th) * r * 0.78,
      y: y + Math.sin(th) * r * 0.78,
      ang: -0.62 + u * 0.95,
      len: r * (1.9 + 0.7 * Math.sin(u * Math.PI)),
      w: r * (0.86 - 0.12 * u),
      curve: 0.4 - 0.25 * u,
      flick: -0.55 + 0.3 * u,
      sway: 0.16,
      ph: i * 0.9,
      taper: 0.85,
      sheen: [0.05, 0.22],
    });
  }
  // long falls behind the shoulders, blown out to the right
  for (let i = 0; i < 3; i++) {
    out.push({
      x: x + r * (0.55 + i * 0.12),
      y: y + r * (0.2 + i * 0.25),
      ang: 0.95 - i * 0.18,
      len: r * (2.5 + i * 0.2),
      w: r * (0.8 - i * 0.1),
      curve: -0.55,
      flick: 0.35,
      sway: 0.14,
      ph: 3 + i * 1.3,
      taper: 0.85,
      sheen: [0.06, 0.2],
    });
  }
  return out;
}

function kaiaBody(g: G, col: string, col2: string, fl: number): void {
  const b = KAIA_BODY;
  const cx = 55.5;
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 18, 74, 88, 104, col2);
  g.fill();
  g.strokeStyle = tint(col2, -0.6);
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, () => bodyPath(g, b), 0.6 + 0.3 * fl);
  // the violet leather jacket, open down the front over the dark suit
  const jacket = '#6a3cc8';
  for (const sd of [-1, 1] as const) {
    const lapel = (): void => {
      g.beginPath();
      g.moveTo(cx + sd * 6, 70.5);
      g.bezierCurveTo(cx + sd * 4, 80, cx + sd * 4.5, 92, cx + sd * 6.5, 104);
      g.lineTo(cx + sd * 23, 104);
      g.bezierCurveTo(cx + sd * 22, 94, cx + sd * 20, 82, cx + sd * 15, 72.5);
      g.closePath();
    };
    lapel();
    g.fillStyle = clothFill(g, cx + sd * 4, 70, cx + sd * 21, 104, jacket);
    g.fill();
    g.strokeStyle = tint(col2, -0.5);
    g.lineWidth = LW.inner;
    g.stroke();
  }
  goldEdge(
    g,
    () => {
      g.beginPath();
      for (const sd of [-1, 1] as const) {
        g.moveTo(cx + sd * 6, 70.8);
        g.bezierCurveTo(cx + sd * 4, 80, cx + sd * 4.5, 92, cx + sd * 6.5, 104);
      }
    },
    1.1,
  );
  folds(
    g,
    [
      { x0: 40, y0: 82, x1: 37.5, y1: 101, bend: -0.8, w: 1.2 },
      { x0: 70.5, y0: 81, x1: 73.5, y1: 101, bend: 0.8, w: 1.3 },
      { x0: cx, y0: 88, x1: cx - 0.5, y1: 103, bend: 0.4, w: 1 },
    ],
    'rgba(16,6,40,0.5)',
    'rgba(220,200,255,0.55)',
  );
  // gold storm embroidery down the suit, a storm gem at its top
  embroidery(
    g,
    [
      [cx, 78],
      [cx, 104],
    ],
    GOLD.base,
    { kind: 'diamonds', step: 3.4, size: 0.8 },
  );
  gem(g, cx, 75.5, 1.8, '#c8a8ff', { glow: 0.5 });
  // the quiver strap across her chest
  const strap = (): void => {
    g.beginPath();
    g.moveTo(71, 72.5);
    g.lineTo(76.5, 74.5);
    g.lineTo(40, 104);
    g.lineTo(33.5, 104);
    g.closePath();
  };
  strap();
  g.fillStyle = lin(g, 40, 74, 76, 104, [
    [0, '#5a3a8a'],
    [1, '#2a1650'],
  ]);
  g.fill();
  g.strokeStyle = '#140a2a';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (const t of [0.12, 0.62]) {
    g.moveTo(73.8 - t * 37 + 0.75, 73.5 + t * 30.5);
    g.arc(73.8 - t * 37, 73.5 + t * 30.5, 0.75, 0, Math.PI * 2);
  }
  g.fillStyle = SILVER.base;
  g.fill();
  // the silver pauldron on her bow shoulder
  kaiaPauldron(g, col);
}

/** Layered storm-silver plates over her right shoulder (the viewer's left), a violet gem. */
function kaiaPauldron(g: G, col: string): void {
  for (let k = 2; k >= 0; k--) {
    const ox = 29 - k * 2.2;
    const oy = 76 + k * 3.6;
    const plate = (): void => {
      g.beginPath();
      g.moveTo(ox + 12, oy - 1.5);
      g.bezierCurveTo(ox + 4, oy - 5.5, ox - 6, oy - 2.5, ox - 8.5, oy + 6);
      g.quadraticCurveTo(ox + 2, oy + 4.5, ox + 11, oy + 5);
      g.closePath();
    };
    plate();
    g.fillStyle = lin(g, ox - 8, oy - 5, ox + 8, oy + 6, [
      [0, '#f4f0ff'],
      [0.45, '#bcb0e0'],
      [1, '#4c3e86'],
    ]);
    g.fill();
    g.strokeStyle = SILVER.line;
    g.lineWidth = LW.inner;
    g.stroke();
  }
  // the plates' gold rims, in one stroke
  g.beginPath();
  for (let k = 2; k >= 0; k--) {
    const ox = 29 - k * 2.2;
    const oy = 76 + k * 3.6;
    g.moveTo(ox - 8.2, oy + 5.8);
    g.quadraticCurveTo(ox + 2, oy + 4.3, ox + 10.6, oy + 4.8);
  }
  g.strokeStyle = GOLD.base;
  g.lineWidth = 0.9;
  g.stroke();
  gem(g, 27, 76.5, 1.6, col, { glow: 0 });
}

/** The high storm collar flaring behind her neck. */
function kaiaCollar(g: G, col: string, col2: string): void {
  const cx = 55.5;
  for (const sd of [-1, 1] as const) {
    const wing = (): void => {
      g.beginPath();
      g.moveTo(cx + sd * 4.5, 71.5);
      g.quadraticCurveTo(cx + sd * 5, 65, cx + sd * 9.5, 60.5);
      g.quadraticCurveTo(cx + sd * 11, 66, cx + sd * 13.5, 73);
      g.closePath();
    };
    wing();
    g.fillStyle = lin(g, cx + sd * 5, 60, cx + sd * 13, 73, [
      [0, tint(col, -0.1)],
      [1, tint(col2, 0.1)],
    ]);
    g.fill();
    g.strokeStyle = tint(col2, -0.5);
    g.lineWidth = LW.inner;
    g.stroke();
    g.beginPath();
    g.moveTo(cx + sd * 4.6, 71);
    g.quadraticCurveTo(cx + sd * 5, 65, cx + sd * 9.4, 60.8);
    g.strokeStyle = GOLD.base;
    g.lineWidth = 0.8;
    g.stroke();
  }
}

function kaiaHead(g: G, rig: HeadRig, hair: HairTone, fl: number): void {
  const spec: FaceSpec = {
    eye: { ...EYES.female, w: 5.5, h: 5.2, slant: 0.34, lid: 0.12, wing: 1.3, lower: 0.6 },
    iris: '#a874ff',
    lash: '#24123e',
    brow: '#7a66c0',
    expr: { mouth: 'grin', tilt: 0.9, arch: 1, raise: 0, raiseR: 0.8, lid: 0.06, squint: 0.3, blush: 0.55 },
    irisGlow: 'rgba(190,150,255,0.85)',
    look: -0.4,
    ears: false,
    phase: 1.5,
  };
  paintHead(g, rig, spec);
  // the lightning mark under her right eye
  const m = faceMarks(rig);
  const [ex, ey] = m.eyeR;
  g.beginPath();
  g.moveTo(ex + 3.4, ey + 4.6);
  g.lineTo(ex + 2, ey + 6.6);
  g.lineTo(ex + 3.4, ey + 6.6);
  g.lineTo(ex + 1.8, ey + 9.2);
  g.strokeStyle = '#9a62f0';
  g.lineWidth = 0.75;
  g.lineJoin = 'miter';
  g.stroke();
  g.lineJoin = 'round';
  hairCap(g, rig, hair, { vol: 0.12, ring: 0 });
  const fr = fringeLocks(rig, { n: 7, part: -0.5, sweep: 0.5, w: 0.48, seed: 21, sway: 0.08, reach: -0.26 });
  fringeShadow(g, rig, fr);
  const side = [
    ...sideLocks(rig, { len: 1.45, n: 2, w: 0.38, curl: 0.2, sides: [-1] }).map((l) => ({
      ...l,
      flick: -0.45,
    })),
    ...sideLocks(rig, { len: 2, n: 2, w: 0.42, curl: 0.3, sides: [1] }).map((l) => ({
      ...l,
      ang: l.ang - 0.78,
      curve: -0.2,
      flick: -0.45,
      sway: 0.15,
    })),
  ];
  paintLocks(g, side, { tone: hair, shadow: 0.74, rim: 0.6 + 0.4 * fl, strands: false });
  paintLocks(g, fr, {
    tone: hair,
    y0: rig.y - rig.r * 1.1,
    y1: rig.y + rig.r * 0.5,
    shadow: 0.6,
    rim: 0.5 + 0.4 * fl,
    ring: rig,
    ringA: 0.6,
  });
  kaiaHairpin(g, rig);
  paintBrows(g, rig, spec);
}

/** A gold lightning-bolt clip over her left temple (the viewer's right), a white feather streaming from it. */
function kaiaHairpin(g: G, rig: HeadRig): void {
  const T = bustTime();
  const px = rig.x + rig.r * 0.78;
  const py = rig.y - rig.r * 0.6;
  // the feather, stirring in the wind
  g.save();
  g.translate(px + 1, py);
  g.rotate(-0.25 + (T ? 0.1 * wave(3.1) + 0.04 * wave(7.3) : 0));
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(7, -5.5, 15, -3);
  g.quadraticCurveTo(8, 1.5, 0, 0);
  g.closePath();
  g.fillStyle = lin(g, 0, -4, 15, 0, [
    [0, '#ffffff'],
    [1, '#c4acff'],
  ]);
  g.fill();
  g.strokeStyle = '#4a3a7a';
  g.lineWidth = LW.fine;
  g.stroke();
  g.beginPath();
  g.moveTo(0.5, -0.2);
  g.quadraticCurveTo(7, -2.6, 14, -2.8);
  g.stroke();
  g.restore();
  // the bolt
  g.save();
  g.translate(px, py);
  g.rotate(0.35);
  g.beginPath();
  g.moveTo(-1.2, -4.6);
  g.lineTo(1.8, -4.6);
  g.lineTo(0.4, -1);
  g.lineTo(2.4, -1);
  g.lineTo(-1.6, 4.8);
  g.lineTo(-0.4, 0.6);
  g.lineTo(-2.2, 0.6);
  g.closePath();
  g.fillStyle = lin(g, -2, -4.6, 2, 4.8, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  g.restore();
  glint(g, px, py - 1, 4.5, 4.9, 3.1);
}

function kaiaBow(
  g: G,
  rig: HeadRig,
  col: string,
  col2: string,
  buzz: number,
  fl: number,
  cr: () => number,
): void {
  const T = bustTime();
  const sk = rig.skin;
  const { x: bx, y: by, half, bend, nx, ny } = KAIA_BOW;
  /** A point on the bow's centre line, u −1 (top tip) … 1 (bottom tip), with recurved tips. */
  const P = (u: number): [number, number] => {
    const a = Math.abs(u);
    const rc = a > 0.8 ? (a - 0.8) / 0.2 : 0;
    return [bx + bend * u * u - rc * rc * 4, by + half * u - Math.sign(u) * rc * 1.2];
  };
  const top = P(-1);
  const bot = P(1);
  const power = 0.7 + 0.3 * buzz + 0.4 * fl;
  // the storm gathered in the bow
  glow(g, bx + 8, by - 12, 28, 'rgba(160,120,255,0.9)', 0.24 * power);
  // the string, drawn to the nock
  g.beginPath();
  g.moveTo(top[0], top[1]);
  g.lineTo(nx, ny);
  g.lineTo(bot[0], bot[1]);
  boltStroke(g, 0.45, KAIA_BOLT, 0.8);
  // the limbs: a tapered blade of dark violet steel
  const n = 14;
  const Lp: number[] = [];
  const Rp: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = -1 + (2 * i) / n;
    const [x, y] = P(u);
    const [x2, y2] = P(Math.min(1, u + 0.02));
    const [x1, y1] = P(Math.max(-1, u - 0.02));
    const l = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ox = -(y2 - y1) / l;
    const oy = (x2 - x1) / l;
    const w = 0.85 + 1.9 * (1 - Math.abs(u)) ** 1.4;
    Lp.push(x + ox * w, y + oy * w);
    Rp.push(x - ox * w, y - oy * w);
  }
  const limb = (): void => {
    g.beginPath();
    g.moveTo(Lp[0]!, Lp[1]!);
    for (let i = 1; i <= n; i++) g.lineTo(Lp[i * 2]!, Lp[i * 2 + 1]!);
    for (let i = n; i >= 0; i--) g.lineTo(Rp[i * 2]!, Rp[i * 2 + 1]!);
    g.closePath();
  };
  limb();
  g.fillStyle = lin(g, bx - 3, 0, bx + 8, 0, [
    [0, '#6a4ab0'],
    [0.5, '#3a2470'],
    [1, '#1c0e3e'],
  ]);
  g.fill();
  g.strokeStyle = '#120828';
  g.lineWidth = LW.inner;
  g.stroke();
  // a vein of lightning along the limb (stroked with the arrow's bolt, below)
  const vein: number[] = [];
  for (let i = 1; i < n; i++) {
    const [x, y] = P(-1 + (2 * i) / n);
    vein.push(x + (T ? (cr() - 0.5) * 0.9 : 0), y);
  }
  // silver blade tips
  g.beginPath();
  for (const [tx, ty, sd] of [
    [top[0], top[1], -1],
    [bot[0], bot[1], 1],
  ] as const) {
    g.moveTo(tx + 1.2, ty - sd * 0.5);
    g.lineTo(tx - 3.2, ty + sd * 3.5);
    g.lineTo(tx - 0.6, ty + sd * 5.8);
    g.closePath();
  }
  g.fillStyle = lin(g, bx - 4, 0, bx + 10, 0, [
    [0, SILVER.hi],
    [1, SILVER.low],
  ]);
  g.fill();
  g.strokeStyle = SILVER.line;
  g.lineWidth = LW.fine;
  g.stroke();
  rimEdge(g, limb, 0.5 + 0.4 * fl, 0.8, 'rgba(230,220,255,0.9)', 0.6, 0);
  // the bow arm, reaching out to the grip, a silver bracer at the wrist
  const arm = (): void => {
    g.beginPath();
    g.moveTo(30, 78);
    g.quadraticCurveTo(24, 79.2, 17, 79.4);
    g.lineTo(17, 87.4);
    g.quadraticCurveTo(25, 89, 31, 92);
    g.closePath();
  };
  arm();
  g.fillStyle = clothFill(g, 18, 78, 30, 92, col2);
  g.fill();
  g.strokeStyle = tint(col2, -0.6);
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, arm, 0.5);
  const bracer = (): void => {
    g.beginPath();
    g.moveTo(16.5, 79);
    g.lineTo(23, 79.2);
    g.lineTo(23.4, 88.2);
    g.lineTo(16.5, 87.8);
    g.closePath();
  };
  bracer();
  g.fillStyle = lin(g, 0, 79, 0, 88, [
    [0, tint(col, -0.05)],
    [0.5, '#6a3cc8'],
    [1, '#2c1462'],
  ]);
  g.fill();
  g.strokeStyle = '#140a2a';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(22.6, 79.2);
  g.lineTo(23, 88.1);
  g.strokeStyle = GOLD.base;
  g.lineWidth = 1;
  g.stroke();
  gem(g, 19.8, 83.6, 1.1, col, { glow: 0 });
  // the arrow: a bolt of lightning on a shaft of light, the head a diamond of white fire; its glow
  // kept small and out past the bow, so it never washes over her bow hand
  const tipX = bx - 7;
  glow(g, tipX - 2.5, ny, 8, 'rgba(200,170,255,0.95)', 0.5 * power);
  g.beginPath();
  g.moveTo(nx, ny);
  g.lineTo(tipX + 4, ny);
  boltStroke(g, 0.8, KAIA_BOLT, 0.9);
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(nx - 2, ny);
    g.quadraticCurveTo(nx - 5, ny + sd * 3.4, nx - 10, ny + sd * 3);
    g.lineTo(nx - 8, ny);
    g.closePath();
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(214,190,255,0.9)';
  g.globalAlpha = 0.75;
  g.fill();
  g.restore();
  const ar = rnd((T ? Math.floor(T * 15) : 0) * 7 + 2);
  g.beginPath();
  boltPath(g, nx - 1, ny, tipX + 3, ny, 11, 2.3, ar);
  for (let i = 0; i < vein.length; i += 2) {
    if (i === 0) g.moveTo(vein[0]!, vein[1]!);
    else g.lineTo(vein[i]!, vein[i + 1]!);
  }
  // stray arcs leaping off the arrow
  if (T)
    for (let k = 0; k < 3; k++) {
      if (cr() < 0.4) continue;
      const sx = tipX + 8 + cr() * (nx - tipX - 16);
      const dir = cr() < 0.5 ? -1 : 1;
      boltPath(g, sx, ny, sx + (cr() - 0.5) * 8, ny + dir * (4 + cr() * 6), 4, 1.6, cr);
    }
  boltStroke(g, 0.45, KAIA_BOLT, 0.85 * power);
  // the bow hand closes over the shaft, so the light runs behind her fingers
  handGrip(g, bx + 1.2, by, 0.82, Math.PI / 2, sk);
  g.beginPath();
  g.moveTo(tipX - 5, ny);
  g.lineTo(tipX + 0.5, ny - 2.5);
  g.lineTo(tipX + 3, ny);
  g.lineTo(tipX + 0.5, ny + 2.5);
  g.closePath();
  g.fillStyle = '#ffffff';
  g.fill();
  g.strokeStyle = 'rgba(120,80,220,0.9)';
  g.lineWidth = LW.fine;
  g.stroke();
  halo(g, tipX - 1.5, ny, 3.6, 'rgba(220,200,255,0.95)', 0.9 * power);
  // the drawing hand pinching the nock, its wrist in the sleeve of the forearm running out of frame
  pinchHand(g, nx, ny, 0.95, sk);
  const fore = (): void => {
    g.beginPath();
    g.moveTo(nx + 7.4, ny - 4.6);
    g.lineTo(101, 88);
    g.lineTo(101, 102);
    g.lineTo(nx + 8.2, ny + 4.8);
    g.closePath();
  };
  fore();
  g.fillStyle = clothFill(g, nx, 79, 100, 100, col2);
  g.fill();
  g.strokeStyle = tint(col2, -0.6);
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, fore, 0.55);
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(nx + 9.6, ny - 3.6);
      g.lineTo(nx + 10.6, ny + 5.4);
    },
    1.1,
  );
  sparkle(g, nx - 1.5, ny, 2.6 + 2 * fl, '#ffffff', 0.4 + 0.4 * buzz);
}

/**
 * The drawing hand, seen from the back: thumb and index finger pinching the nock at (x, y), the other
 * fingers curled into the palm, the wrist running off to the right into the sleeve. Scale `s`.
 */
function pinchHand(g: G, x: number, y: number, s: number, skin: HeadRig['skin']): void {
  const ln = LW.inner / s;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  // index finger arched over the nock, thumb straight under it: round-capped strokes, ink then skin
  g.beginPath();
  g.moveTo(5.4, -2.8);
  g.quadraticCurveTo(1.4, -5.6, -0.5, -1.2);
  g.moveTo(7, 2.2);
  g.quadraticCurveTo(3, 2.4, -0.2, 0.9);
  g.lineCap = 'round';
  g.strokeStyle = skin.line;
  g.lineWidth = 2 + ln * 2;
  g.stroke();
  g.strokeStyle = skin.base;
  g.lineWidth = 2;
  g.stroke();
  // the back of the hand over the fingers' roots, the other three fingers curled under it
  g.beginPath();
  g.moveTo(4.4, -3.2);
  g.quadraticCurveTo(7.4, -4.4, 10.6, -3.4);
  g.lineTo(10.8, 4.2);
  g.quadraticCurveTo(8, 5.8, 5.2, 5.4);
  g.quadraticCurveTo(3.4, 5, 3.8, 3.4);
  g.quadraticCurveTo(4.4, 2.6, 3.8, 1.6);
  g.quadraticCurveTo(3, -0.4, 4.4, -3.2);
  g.closePath();
  g.fillStyle = lin(g, 0, -4, 0, 6, [
    [0, skin.base],
    [1, skin.low],
  ]);
  g.fill();
  g.strokeStyle = skin.line;
  g.lineWidth = ln;
  g.stroke();
  // the creases of the curled fingers, and a light along the knuckles
  g.beginPath();
  g.moveTo(4.2, 3.3);
  g.quadraticCurveTo(5.6, 3.8, 7, 3.2);
  g.moveTo(4.4, 0.8);
  g.quadraticCurveTo(5.6, 1.4, 6.8, 1);
  g.strokeStyle = 'rgba(150,60,70,0.5)';
  g.lineWidth = 0.4;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  ellipse(g, 7.4, -2.8, 2.2, 0.55, -0.1);
  g.fill();
  g.restore();
}

/** Streaks of wind racing across the frame, behind her. */
function kaiaWind(g: G): void {
  const T = bustTime();
  if (!T) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  const r = rnd(61);
  for (let k = 0; k < 6; k++) {
    const y = 8 + r() * 86;
    const sp = 40 + r() * 30;
    const len = 8 + r() * 10;
    const x = ((((r() * 140 + T * sp) % 140) + 140) % 140) - 20;
    g.moveTo(x, y);
    g.quadraticCurveTo(x + len * 0.5, y - 1.2, x + len, y - 0.4);
  }
  g.strokeStyle = 'rgba(220,206,255,0.8)';
  g.globalAlpha = 0.45;
  g.lineWidth = 0.5;
  g.lineCap = 'round';
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ Nika Frostrunner

/** Nika's rigs: her head in the hood, turned a little toward the bow she holds on the viewer's right. */
const NIKA_HEAD = { x: 46, y: 41, r: 16, tilt: -0.05, turn: 0.14, shape: 'square' } as const;
const NIKA_BODY: BodyRig = { x: 47, neckY: 70, shoulderY: 77.5, w: 29, turn: 0.12, neck: 6.4 };
/** The hood's opening round her face (an ellipse) and the clasp its fur trim runs down to. */
const NIKA_HOOD = { x: 46.6, y: 45, rx: 21, ry: 25.5, cx: 47.5, cy: 81 } as const;
/** The bow: grip at (x, y), limbs `half` long, bowed `bend` away from the string. */
const NIKA_BOW = { x: 85, y: 64, half: 43, bend: 10, cant: 0.1 } as const;
/** Her face a touch longer than the rig's shape, and large enough to read inside the hood. */
const NIKA_FACE = [1, 1.05] as const;

function nika(g: G): void {
  const T = bustTime();
  const rig: HeadRig = { ...NIKA_HEAD, skin: SKINS.deep };
  const hair = hairTone('#f2f2f2', {
    light: '#ffffff',
    dark: '#9aaebc',
    line: '#34424e',
    sheen: '#ffffff',
  });
  const col = '#7ef0c8';
  const col2 = '#0f3d33';
  const cloak = '#16806a';
  // the cold light round her
  glow(g, 48, 46, 50, 'rgba(120,240,210,0.85)', 0.22);
  nikaQuiver(g);
  withHead(g, rig, () => {
    nikaHoodBack(g, cloak, col2);
    paintLocks(g, nikaBackHair(rig), { tone: hair, shadow: 0.5, sheen: 0.4, strands: false });
  });
  nikaBody(g, col, col2, cloak);
  bustDress(g);
  paintNeck(g, rig, { w: 4.4, to: 72 });
  withHead(g, rig, () => {
    faceScale(g, rig, NIKA_FACE[0], NIKA_FACE[1], () => nikaHead(g, rig, hair));
    nikaFur(g);
    nikaBraid(g, rig, hair, col);
  });
  nikaBow(g, rig, col, cloak);
  nikaBreath(g, rig);
  // snow falling, and frost glittering in the air
  embers(g, {
    seed: 57,
    n: 16,
    x0: 2,
    x1: 98,
    y0: 2,
    y1: 102,
    speed: -8,
    size: 0.85,
    drift: 3,
    core: 'rgba(255,255,255,1)',
    halo: 'rgba(170,255,230,0.8)',
  });
  if (T)
    for (let i = 0; i < 2; i++) glint(g, 30 + i * 42, 30 + i * 30, 3.5, 3.7 + i * 1.3, i * 1.9, '#e6fff8');
}

/** Points round the hood's opening: up from the clasp, over her head, and back down to it. */
function hoodRim(): [number, number][] {
  const { x, y, rx, ry, cx, cy } = NIKA_HOOD;
  const out: [number, number][] = [[cx - 1, cy]];
  for (let i = 0; i <= 16; i++) {
    const th = Math.PI * (0.66 + (1.68 * i) / 16);
    out.push([x + Math.cos(th) * rx, y + Math.sin(th) * ry]);
  }
  out.push([cx + 1, cy]);
  return out;
}

/** The hood: its teal shell round her head and its shadowed inside. */
function nikaHoodBack(g: G, cloak: string, col2: string): void {
  const shell = (): void => {
    g.beginPath();
    g.moveTo(24, 86);
    g.bezierCurveTo(16, 66, 17, 34, 29, 22);
    g.bezierCurveTo(37, 14, 56, 12.5, 65, 19);
    g.bezierCurveTo(77, 28, 79, 58, 72, 86);
    g.closePath();
  };
  shell();
  g.fillStyle = clothFill(g, 18, 14, 78, 86, cloak);
  g.fill();
  g.strokeStyle = tint(col2, -0.5);
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, shell, 0.6);
  folds(
    g,
    [
      { x0: 30, y0: 22, x1: 21, y1: 56, bend: -1.2, w: 1.4 },
      { x0: 62, y0: 19, x1: 74, y1: 50, bend: 1.2, w: 1.5 },
    ],
    'rgba(6,40,32,0.45)',
    'rgba(200,255,236,0.5)',
  );
  const rim = hoodRim();
  g.beginPath();
  rim.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  g.fillStyle = lin(g, 0, 20, 0, 80, [
    [0, tint(col2, -0.35)],
    [1, tint(col2, 0.1)],
  ]);
  g.fill();
}

/** Short white hair behind her face, inside the hood. */
function nikaBackHair(rig: HeadRig): Lock[] {
  const { x, y, r } = rig;
  const out: Lock[] = [];
  for (const sd of [-1, 1] as const)
    for (let i = 0; i < 2; i++)
      out.push({
        x: x + sd * r * (0.62 + i * 0.2),
        y: y - r * (0.55 - i * 0.35),
        ang: Math.PI / 2 - sd * (0.25 + i * 0.1),
        len: r * (1.35 - i * 0.2),
        w: r * 0.7,
        curve: sd * 0.25,
        flick: -sd * 0.5,
        sway: 0.05,
        ph: i + sd,
        taper: 1,
        sheen: null,
      });
  return out;
}

/** Arrows in the quiver on her back, their fletchings over her right shoulder. */
function nikaQuiver(g: G): void {
  const arrows: [number, number, number][] = [
    [22, 66, -0.62],
    [25, 67, -0.5],
    [19, 68, -0.75],
  ];
  // shafts
  g.beginPath();
  for (const [x, y, a] of arrows) {
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a - Math.PI / 2) * 22, y + Math.sin(a - Math.PI / 2) * 22);
  }
  g.strokeStyle = '#2a1e18';
  g.lineWidth = 1.6;
  g.stroke();
  g.strokeStyle = '#a8845a';
  g.lineWidth = 0.8;
  g.stroke();
  // fletchings: white and teal feathers
  g.beginPath();
  for (const [x, y, a] of arrows) {
    const ux = Math.cos(a - Math.PI / 2);
    const uy = Math.sin(a - Math.PI / 2);
    const px = -uy;
    const py = ux;
    const ex = x + ux * 22;
    const ey = y + uy * 22;
    for (const sd of [-1, 1]) {
      g.moveTo(ex - ux * 1.5, ey - uy * 1.5);
      g.quadraticCurveTo(
        ex - ux * 4 + px * sd * 3.2,
        ey - uy * 4 + py * sd * 3.2,
        ex - ux * 8.5 + px * sd * 2.4,
        ey - uy * 8.5 + py * sd * 2.4,
      );
      g.lineTo(ex - ux * 7.5, ey - uy * 7.5);
      g.closePath();
    }
  }
  g.fillStyle = lin(g, 0, 40, 0, 56, [
    [0, '#ffffff'],
    [1, '#6ed8bc'],
  ]);
  g.fill();
  g.strokeStyle = '#1c3a34';
  g.lineWidth = LW.fine;
  g.stroke();
}

function nikaBody(g: G, col: string, col2: string, cloak: string): void {
  const b = NIKA_BODY;
  // the dark tunic
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 18, 74, 86, 104, col2);
  g.fill();
  g.strokeStyle = tint(col2, -0.6);
  g.lineWidth = LW.sil;
  g.stroke();
  // a fang-and-bead cord on the tunic
  g.beginPath();
  g.moveTo(40, 83);
  g.quadraticCurveTo(48, 92, 56, 83);
  g.strokeStyle = '#3a2a20';
  g.lineWidth = 0.6;
  g.stroke();
  g.beginPath();
  for (const [fx, fy, a] of [
    [44, 88.4, 0.4],
    [48, 89.6, 0],
    [52, 88.4, -0.4],
  ] as const) {
    g.moveTo(fx - 0.9, fy);
    g.quadraticCurveTo(fx + Math.sin(a) * 2, fy + 2, fx + Math.sin(a) * 2.6, fy + 3.6);
    g.quadraticCurveTo(fx + 0.4, fy + 1.6, fx + 0.9, fy);
    g.closePath();
  }
  g.fillStyle = '#f4f0e6';
  g.fill();
  g.strokeStyle = '#4a3a30';
  g.lineWidth = LW.fine;
  g.stroke();
  // the cloak over her shoulders, open down the front
  for (const sd of [-1, 1] as const) {
    const side = (): void => {
      g.beginPath();
      g.moveTo(47.5 + sd * 2, 81);
      g.bezierCurveTo(47.5 + sd * 6, 88, 47.5 + sd * 9, 96, 47.5 + sd * 10, 104);
      g.lineTo(47.5 + sd * 34, 104);
      g.bezierCurveTo(47.5 + sd * 33, 90, 47.5 + sd * 29, 80, 47.5 + sd * 19, 74);
      g.closePath();
    };
    side();
    g.fillStyle = clothFill(g, 47.5 + sd * 8, 74, 47.5 + sd * 32, 104, cloak);
    g.fill();
    g.strokeStyle = tint(col2, -0.5);
    g.lineWidth = LW.sil;
    g.stroke();
    rimLight(g, side, 0.55);
    goldEdge(
      g,
      () => {
        g.beginPath();
        g.moveTo(47.5 + sd * 2.6, 82);
        g.bezierCurveTo(47.5 + sd * 6.6, 88.5, 47.5 + sd * 9.4, 96, 47.5 + sd * 10.4, 104);
      },
      1.1,
      SILVER,
    );
    embroidery(
      g,
      [
        [47.5 + sd * 7.6, 90],
        [47.5 + sd * 9.6, 98],
        [47.5 + sd * 10.6, 104],
      ],
      tint(col, 0.3),
      { kind: 'diamonds', step: 3.2, size: 0.75 },
    );
  }
  folds(
    g,
    [
      { x0: 26, y0: 82, x1: 22, y1: 101, bend: -1, w: 1.4 },
      { x0: 69, y0: 81, x1: 73, y1: 101, bend: 1, w: 1.4 },
      { x0: 35, y0: 88, x1: 34, y1: 103, bend: 0.5, w: 1 },
    ],
    'rgba(6,40,32,0.5)',
    'rgba(200,255,236,0.5)',
  );
}

function nikaHead(g: G, rig: HeadRig, hair: HairTone): void {
  const spec: FaceSpec = {
    eye: {
      ...EYES.narrow,
      w: 5.8,
      h: 5.2,
      iris: 0.66,
      irisH: 1,
      lid: 0.2,
      slant: 0.4,
      lash: 1.4,
      wing: 0.8,
      flicks: 1,
      lower: 0.5,
      catch: 0.9,
    },
    iris: '#2ee0b8',
    lash: '#10141c',
    brow: '#c4d2da',
    browW: 1.3,
    expr: {
      mouth: 'calm',
      tilt: 1.2,
      arch: 0.7,
      raise: -0.2,
      raiseR: 0.3,
      lid: 0.04,
      squint: 0.1,
      blush: 0.4,
    },
    irisGlow: 'rgba(110,255,215,0.8)',
    look: -0.2,
    ears: false,
    phase: 0.9,
  };
  paintHead(g, rig, spec);
  const m = faceMarks(rig);
  const k = m.k;
  // war paint: two thin teal stripes on each cheek
  g.beginPath();
  for (const [p, sd] of [
    [m.eyeL, -1],
    [m.eyeR, 1],
  ] as const) {
    for (const dy of [0, 1.7]) {
      const x0 = p[0] - sd * 0.6 * k;
      const y0 = p[1] + (5.6 + dy) * k;
      g.moveTo(x0, y0);
      g.lineTo(x0 + sd * 3.4 * k, y0 - 0.7 * k);
    }
  }
  g.strokeStyle = 'rgba(52,222,178,0.85)';
  g.lineWidth = 0.5 * k;
  g.lineCap = 'round';
  g.stroke();
  // lips parted, breathing out
  const [mx, my] = m.mouth;
  ellipse(g, mx + 0.2 * k, my + 0.7 * k, 1.25 * k, 0.95 * k);
  g.fillStyle = '#5a1822';
  g.fill();
  g.strokeStyle = '#5a2430';
  g.lineWidth = 0.55 * k;
  g.stroke();
  hairCap(g, rig, hair, { vol: 0.1, ring: 0 });
  const fr = fringeLocks(rig, {
    n: 5,
    part: 0.25,
    sweep: -0.12,
    w: 0.56,
    reach: -0.22,
    jag: 0.06,
    seed: 33,
    sway: 0.04,
    strands: 0,
  });
  // a cool grey-blue shadow under the fringe
  g.save();
  facePath(g, rig);
  g.clip();
  g.translate(0.6, 2.2);
  g.beginPath();
  locksPath(g, fr);
  g.fillStyle = 'rgba(44,58,96,0.5)';
  g.fill();
  g.restore();
  const side = sideLocks(rig, { len: 1.15, n: 2, w: 0.34, curl: 0.08, sway: 0.05 });
  paintLocks(g, side, { tone: hair, sheen: 0.5, strands: false });
  paintLocks(g, fr, {
    tone: hair,
    y0: rig.y - rig.r * 1.1,
    y1: rig.y + rig.r * 0.4,
    shadow: 0.55,
    strands: false,
    sep: 0.3,
    ring: rig,
    ringA: 0.8,
  });
  paintBrows(g, rig, spec, 0.95);
}

/** A white braid over her right shoulder (the viewer's left), a teal bead at its end. */
function nikaBraid(g: G, rig: HeadRig, hair: HairTone, col: string): void {
  const T = bustTime();
  const { x, y, r } = rig;
  const sw = T ? wave(1.6, 0.5) : 0;
  const bx = x - r * 0.9;
  const by = y + r * 0.62;
  const lobes: Lock[] = [];
  for (let i = 0; i < 5; i++) {
    const sd = i % 2 ? 1 : -1;
    const dx = sw * i * 0.25 - i * 0.5;
    lobes.push({
      x: bx + dx + sd * 1.1,
      y: by + i * 4.6,
      ang: Math.PI / 2 - sd * 0.55,
      len: 6.4 - i * 0.3,
      w: 4.8 - i * 0.35,
      curve: -sd * 0.7,
      taper: 0.7,
      sheen: [0.1, 0.45],
    });
  }
  paintLocks(g, lobes, { tone: hair, shadow: 0.5, strands: false, sep: 0 });
  const ex = bx - 2.4 + sw;
  const ey = by + 24.4;
  gem(g, ex, ey, 1.5, col, { setting: SILVER, glow: 0.3 });
  // the tuft below the bead
  paintLocks(
    g,
    [{ x: ex, y: ey + 1.4, ang: Math.PI / 2 + 0.1, len: 5, w: 3.4, curve: 0.3, sway: 0.1, ph: 2, taper: 1 }],
    { tone: hair, strands: false, sep: 0 },
  );
}

/**
 * The white fur trim round the hood's opening, down to a silver clasp at her throat: soft, uneven
 * puffs of fur, each a blue-grey ball with its lit white top, a few strands flicking out of the edge.
 */
function nikaFur(g: G): void {
  const pts = hoodRim();
  // walk the rim, dropping a puff every few units, sizes and offsets a little uneven
  const r = rnd(71);
  const puffs: number[] = [];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!;
    const [bx, by] = pts[i]!;
    const l = Math.hypot(bx - ax, by - ay);
    const nx = (by - ay) / (l || 1);
    const ny = -(bx - ax) / (l || 1);
    for (let d = carry; d < l; d += 2.6 + r() * 1.8) {
      const s = d / l;
      const end = Math.min(1, (i - 1 + s) / 2.2, (pts.length - 1 - (i - 1 + s)) / 2.2);
      const rr = (2.7 + r() * 1.6) * (0.68 + 0.32 * end);
      const o = (r() - 0.3) * 1.6;
      const x = ax + (bx - ax) * s;
      const y = ay + (by - ay) * s;
      puffs.push(x + nx * o, y + ny * o, rr);
      // now and then a smaller tuft riding on the outer edge, so the fur clumps unevenly
      if (r() < 0.45) {
        const t = (r() - 0.5) * 2;
        puffs.push(
          x + nx * (o + rr * 0.7) + (bx - ax) * 0.1 * t,
          y + ny * (o + rr * 0.7) + (by - ay) * 0.1 * t,
          rr * 0.55,
        );
      }
      carry = d;
    }
    carry = Math.max(0, carry - l + 0.1);
  }
  const balls = (k: number, dx: number, dy: number, grow: number): void => {
    g.beginPath();
    for (let i = 0; i < puffs.length; i += 3) {
      const rr = puffs[i + 2]! * k + grow;
      const x = puffs[i]! + dx * puffs[i + 2]!;
      const y = puffs[i + 1]! + dy * puffs[i + 2]!;
      g.moveTo(x + rr, y);
      g.arc(x, y, rr, 0, Math.PI * 2);
    }
  };
  // the ink round the whole trim, the blue-grey shadow side, then the lit tops
  balls(1, 0, 0, LW.inner);
  g.fillStyle = '#3e4c5c';
  g.fill();
  balls(1, 0, 0, 0);
  g.fillStyle = lin(g, 30, 20, 64, 84, [
    [0, '#c4d2e0'],
    [1, '#8a9cb4'],
  ]);
  g.fill();
  balls(0.74, -0.2, -0.22, 0);
  g.fillStyle = lin(g, 30, 20, 64, 84, [
    [0, '#ffffff'],
    [0.6, '#f2f6fa'],
    [1, '#dce6ee'],
  ]);
  g.fill();
  // a few strands flicking out of the fur
  g.beginPath();
  for (let i = 0; i < puffs.length; i += 9) {
    const x = puffs[i]!;
    const y = puffs[i + 1]!;
    const rr = puffs[i + 2]!;
    const a = Math.atan2(y - NIKA_HOOD.y, x - NIKA_HOOD.x) + 0.5;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    g.moveTo(x + ux * rr * 0.6, y + uy * rr * 0.6);
    g.quadraticCurveTo(
      x + ux * (rr + 1),
      y + uy * (rr + 1) - 0.4,
      x + ux * (rr + 1.9) + uy,
      y + uy * (rr + 1.9) - ux,
    );
  }
  g.strokeStyle = '#6a7e94';
  g.lineWidth = LW.fine;
  g.lineCap = 'round';
  g.stroke();
  // the clasp: a silver snowflake with a teal stone
  const { cx, cy } = NIKA_HOOD;
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * 4.4, cy + Math.sin(a) * 4.4);
  }
  g.strokeStyle = SILVER.line;
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.stroke();
  g.strokeStyle = SILVER.base;
  g.lineWidth = 1.1;
  g.stroke();
  gem(g, cx, cy, 2, '#38e0b8', { setting: SILVER, glow: 0.5 });
  glint(g, cx - 0.8, cy - 1, 4.5, 4.3, 0.7);
}

function nikaBow(g: G, rig: HeadRig, col: string, cloak: string): void {
  const T = bustTime();
  const sk = rig.skin;
  const { x: bx, y: by, half, bend, cant } = NIKA_BOW;
  const ca = Math.cos(cant);
  const sa = Math.sin(cant);
  /** The bow's centre line, u −1 (top tip) … 1 (bottom), bowed away from the string, recurved tips. */
  const P = (u: number): [number, number] => {
    const a = Math.abs(u);
    const rc = a > 0.76 ? (a - 0.76) / 0.24 : 0;
    const lx = -bend * u * u + rc * rc * 4.6;
    const ly = half * u - Math.sign(u) * rc * 1.2;
    return [bx + lx * ca - ly * sa, by + lx * sa + ly * ca];
  };
  const top = P(-1);
  const bot = P(1);
  glow(g, bx - 2, by - 18, 22, 'rgba(150,255,226,0.9)', 0.16);
  // the string
  g.beginPath();
  g.moveTo(top[0], top[1]);
  g.lineTo(bot[0], bot[1]);
  g.strokeStyle = '#163a34';
  g.lineWidth = 0.9;
  g.stroke();
  g.strokeStyle = '#e6fff8';
  g.lineWidth = 0.4;
  g.stroke();
  // the limbs: pale frost-birch, a teal grip
  const n = 14;
  const Lp: number[] = [];
  const Rp: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = -1 + (2 * i) / n;
    const [x, y] = P(u);
    const [x2, y2] = P(Math.min(1, u + 0.02));
    const [x1, y1] = P(Math.max(-1, u - 0.02));
    const l = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ox = -(y2 - y1) / l;
    const oy = (x2 - x1) / l;
    const w = 0.8 + 1.6 * (1 - Math.abs(u)) ** 1.3;
    Lp.push(x + ox * w, y + oy * w);
    Rp.push(x - ox * w, y - oy * w);
  }
  const limb = (): void => {
    g.beginPath();
    g.moveTo(Lp[0]!, Lp[1]!);
    for (let i = 1; i <= n; i++) g.lineTo(Lp[i * 2]!, Lp[i * 2 + 1]!);
    for (let i = n; i >= 0; i--) g.lineTo(Rp[i * 2]!, Rp[i * 2 + 1]!);
    g.closePath();
  };
  // birch: an ink outline, pale wood darkening to a brown edge, the bark's dark marks
  limb();
  g.strokeStyle = '#0a1614';
  g.lineWidth = LW.sil * 1.6;
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = lin(g, bx - 9, 0, bx + 2, 0, [
    [0, '#ffffff'],
    [0.45, '#eee8d6'],
    [1, '#9a8664'],
  ]);
  g.fill();
  g.beginPath();
  for (let i = 1; i < n; i++) {
    if (i === 1) g.moveTo(Rp[2]!, Rp[3]!);
    else g.lineTo(Rp[i * 2]!, Rp[i * 2 + 1]!);
  }
  g.strokeStyle = '#4e3a26';
  g.lineWidth = 0.8;
  g.stroke();
  g.beginPath();
  for (const [u, l0] of [
    [-0.84, 1],
    [-0.3, 1.6],
    [-0.18, 1],
    [0.22, 1.4],
    [0.34, 1],
    [0.84, 1],
  ] as const) {
    const [x, y] = P(u);
    g.moveTo(x - 0.2, y);
    g.lineTo(x + l0, y + 0.3);
  }
  g.strokeStyle = '#2c2218';
  g.lineWidth = 0.55;
  g.stroke();
  // teal runes down the limbs
  g.beginPath();
  for (const u of [-0.62, -0.42, 0.42, 0.62]) {
    const [x, y] = P(u);
    g.moveTo(x, y - 1.4);
    g.lineTo(x - 0.6, y);
    g.lineTo(x, y + 1.4);
  }
  g.strokeStyle = tint(col, -0.1);
  g.lineWidth = 0.55;
  g.stroke();
  // ice crystals grown over both tips
  g.beginPath();
  for (const [tx, ty, sd] of [
    [top[0], top[1], -1],
    [bot[0], bot[1], 1],
  ] as const) {
    for (const [a, ln, wd] of [
      [-0.5, 6.5, 1.4],
      [0.15, 5, 1.2],
      [0.75, 4, 1],
    ] as const) {
      const ang = (sd < 0 ? -Math.PI / 2 : Math.PI / 2) + a * sd;
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      g.moveTo(tx - uy * wd, ty + ux * wd);
      g.lineTo(tx + ux * ln, ty + uy * ln);
      g.lineTo(tx + uy * wd, ty - ux * wd);
      g.closePath();
    }
  }
  g.fillStyle = lin(g, 0, top[1] - 6, 0, top[1] + 6, [
    [0, '#ffffff'],
    [1, '#9cf0e0'],
  ]);
  g.fill();
  g.strokeStyle = '#2a6a64';
  g.lineWidth = LW.fine;
  g.stroke();
  halo(g, top[0], top[1] - 2, 5, 'rgba(180,255,240,0.9)', 0.7);
  if (T) glint(g, top[0] + 1, top[1] - 4, 5, 4.6, 2.2, '#e6fff8');
  // the forearm rising to the grip: cloak sleeve, a fur cuff
  const fore = (): void => {
    g.beginPath();
    g.moveTo(bx - 4.4, by + 4);
    g.quadraticCurveTo(bx - 12, by + 22, bx - 20, 104);
    g.lineTo(bx - 7, 104);
    g.quadraticCurveTo(bx - 1, by + 22, bx + 4.6, by + 5.4);
    g.closePath();
  };
  fore();
  g.fillStyle = clothFill(g, bx - 16, by, bx + 4, 104, cloak);
  g.fill();
  g.strokeStyle = '#06261e';
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, fore, 0.55);
  ellipse(g, bx - 0.6, by + 6.4, 5.4, 2.4, 0.3);
  g.fillStyle = lin(g, 0, by + 4.4, 0, by + 9.6, [
    [0, '#ffffff'],
    [1, '#a8bcc8'],
  ]);
  g.fill();
  g.strokeStyle = '#4a5a68';
  g.lineWidth = LW.inner;
  g.stroke();
  handGrip(g, bx - 0.4, by - 0.5, 0.86, Math.PI / 2, sk);
  rimEdge(g, limb, 0.5, 0.8, 'rgba(230,255,250,0.9)', 0.6, 0);
}

/** A puff of frosty breath now and then, drifting out from her lips and up as it fades. */
function nikaBreath(g: G, rig: HeadRig): void {
  const T = bustTime();
  if (!T) return;
  const u = ((T + 1.2) % 3.6) / 3.6;
  if (u > 0.6) return;
  const v = u / 0.6;
  const m = faceMarks(rig);
  const [mx, my] = m.mouth;
  const x0 = mx + 2;
  const y0 = my + 1.5;
  g.save();
  g.fillStyle = 'rgba(236,255,250,0.9)';
  for (let k = 0; k < 3; k++) {
    const d = v - k * 0.16;
    if (d <= 0) continue;
    g.globalAlpha = 0.75 * (1 - d) ** 1.3;
    ellipse(g, x0 + d * 15 + k * 1.4, y0 - d * 4 - k * 0.6, 1.4 + d * 4.2, 1.1 + d * 2.8);
    g.fill();
  }
  g.restore();
}

// ------------------------------------------------------------------ Lyra Dawnsong

/** Lyra's rigs: a round, gentle face tilted softly toward the viewer's right, chest square on. */
const LYRA_HEAD = { x: 52, y: 40, r: 17, tilt: 0.1, turn: -0.06, shape: 'child' } as const;
const LYRA_BODY: BodyRig = { x: 52, neckY: 70, shoulderY: 77, w: 28, turn: -0.08, neck: 6 };
/** The staff in her right hand (the viewer's left): the orb at (x, y), the grip at (gx, gy). */
const LYRA_STAFF = { x: 20, y: 24, gx: 22.5, gy: 77 } as const;
const LYRA_LIGHT = 'rgba(255,236,170,0.95)';
/** The sky-blue stones set against all her gold, and the dusky line of her white robes. */
const LYRA_GEM = '#4cc4ff';
const LYRA_ROBE_LINE = '#463a62';
/** Her round face a touch longer than the rig's shape (gentle, not childish). */
const LYRA_FACE = [1, 1.06] as const;

function lyra(g: G): void {
  const T = bustTime();
  const rig: HeadRig = { ...LYRA_HEAD, skin: SKINS.warm };
  const hair = hairTone('#ffcc66', {
    light: '#fff0c0',
    dark: '#8c480c',
    line: '#4a2604',
    sheen: '#fffbe6',
    tip: '#c8741a',
  });
  const col = '#ffd27a';
  const col2 = '#4a3410';
  const breath = T ? 0.5 + 0.5 * wave(1.5) : 0.5;
  // the backdrop dimmed toward the edges, so the halo shines out of it
  g.fillStyle = rad(g, 52, 42, 64, [
    [0, 'rgba(62,48,0,0)'],
    [0.5, 'rgba(62,48,0,0)'],
    [1, 'rgba(62,48,0,0.58)'],
  ]);
  g.fillRect(0, 0, 100, 104);
  lyraHalo(g, rig, breath);
  withHead(g, rig, () =>
    paintLocks(g, lyraBackHair(rig), { tone: hair, shadow: 0.72, rim: 0.5, strands: false, sheen: 0.6 }),
  );
  lyraRobe(g, col, col2);
  bustDress(g);
  paintNeck(g, rig, { w: 4.2, to: 72 });
  lyraCollar(g);
  withHead(g, rig, () => faceScale(g, rig, LYRA_FACE[0], LYRA_FACE[1], () => lyraHead(g, rig, hair)));
  lyraStaff(g, rig, breath);
  // healing motes drifting up round her, a few little crosses of light among them
  embers(g, {
    seed: 88,
    n: 16,
    x0: 4,
    x1: 96,
    y0: 10,
    y1: 102,
    speed: 6,
    size: 1,
    drift: 2.5,
    core: 'rgba(255,252,228,1)',
    halo: 'rgba(255,214,120,0.9)',
  });
  if (T) lyraCrosses(g);
}

/** The halo: a ring of light behind her head, breathing, a soft glow and slow sparkles round it. */
function lyraHalo(g: G, rig: HeadRig, breath: number): void {
  const T = bustTime();
  const hx = rig.x + 1;
  const hy = rig.y - 5;
  const R = 23 + breath * 0.8;
  glow(g, hx, hy + 6, 50, 'rgba(255,226,150,0.9)', 0.2 + 0.1 * breath);
  g.save();
  g.globalCompositeOperation = 'lighter';
  // fine rays fanning out behind the ring
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + T * 0.08;
    const r0 = R + 2.5;
    const r1 = R + (i % 2 ? 7 : 12);
    g.moveTo(hx + Math.cos(a - 0.03) * r0, hy + Math.sin(a - 0.03) * r0);
    g.lineTo(hx + Math.cos(a) * r1, hy + Math.sin(a) * r1);
    g.lineTo(hx + Math.cos(a + 0.03) * r0, hy + Math.sin(a + 0.03) * r0);
    g.closePath();
  }
  g.globalAlpha = 0.35 + 0.15 * breath;
  g.fillStyle = 'rgba(255,240,190,0.9)';
  g.fill();
  // the ring: a wide warm band and a white core
  g.beginPath();
  g.arc(hx, hy, R, 0, Math.PI * 2);
  g.globalAlpha = 0.5;
  g.strokeStyle = LYRA_LIGHT;
  g.lineWidth = 3.4;
  g.stroke();
  g.globalAlpha = 0.9;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 0.9;
  g.stroke();
  g.restore();
  // sparkles riding the ring
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI * 0.75 + i * 2.1 + T * 0.35;
    const tw = T ? 0.55 + 0.45 * Math.sin(T * 2.4 + i * 2) : 0.8;
    sparkle(g, hx + Math.cos(a) * R, hy + Math.sin(a) * R, 2.4 + 1.6 * tw, '#ffffff', tw, 0.2);
  }
}

/** Her long golden hair falling straight behind her shoulders. */
function lyraBackHair(rig: HeadRig): Lock[] {
  const { x, y, r } = rig;
  const out: Lock[] = [];
  for (let i = 0; i < 9; i++) {
    const u = (i / 8) * 2 - 1;
    const th = -Math.PI / 2 + u * 1.3;
    out.push({
      x: x + Math.cos(th) * r * 0.82,
      y: y + Math.sin(th) * r * 0.82 + r * 0.1,
      ang: Math.PI / 2 - u * 0.62,
      len: r * (3.5 - 0.3 * Math.abs(u)),
      w: r * 0.95,
      curve: u * 0.68,
      flick: -u * 0.2 + (i % 2 ? 0.12 : -0.12),
      sway: 0.05,
      ph: i * 0.9,
      taper: 0.75,
      sheen: [0.04, 0.16],
    });
  }
  return out;
}

function lyraRobe(g: G, col: string, col2: string): void {
  const b = LYRA_BODY;
  const cx = 52;
  bodyPath(g, b);
  g.fillStyle = lin(g, 18, 74, 86, 104, [
    [0, '#ffffff'],
    [0.4, '#eeedf8'],
    [1, '#a6a4d0'],
  ]);
  g.fill();
  g.strokeStyle = LYRA_ROBE_LINE;
  g.lineWidth = LW.sil;
  g.stroke();
  // cool lilac cel shadows: under the collar and down the side turned from the light
  celShade(
    g,
    () => bodyPath(g, b),
    () => {
      g.beginPath();
      g.moveTo(40, 68);
      g.quadraticCurveTo(52, 80, 64, 68);
      g.lineTo(66, 74);
      g.quadraticCurveTo(52, 84, 38, 74);
      g.closePath();
      g.moveTo(67, 74);
      g.bezierCurveTo(72, 84, 70, 94, 73, 106);
      g.lineTo(96, 106);
      g.lineTo(90, 70);
      g.closePath();
    },
    'rgba(150,146,206,0.6)',
  );
  rimLight(g, () => bodyPath(g, b), 0.55);
  folds(
    g,
    [
      { x0: 32, y0: 82, x1: 28, y1: 102, bend: -1, w: 1.4 },
      { x0: 72, y0: 82, x1: 76, y1: 102, bend: 1, w: 1.4 },
      { x0: 44, y0: 90, x1: 42.5, y1: 104, bend: -0.5, w: 1 },
      { x0: 60, y0: 90, x1: 61.5, y1: 104, bend: 0.5, w: 1 },
    ],
    'rgba(112,104,178,0.55)',
    'rgba(255,255,255,0.7)',
  );
  // the golden stole over both shoulders, hanging down the front
  for (const sd of [-1, 1] as const) {
    const stole = (): void => {
      g.beginPath();
      g.moveTo(cx + sd * 7.5, 71);
      g.bezierCurveTo(cx + sd * 9, 80, cx + sd * 9.5, 92, cx + sd * 8.5, 104);
      g.lineTo(cx + sd * 17, 104);
      g.bezierCurveTo(cx + sd * 18, 92, cx + sd * 17.5, 80, cx + sd * 14.5, 73);
      g.closePath();
    };
    stole();
    g.fillStyle = clothFill(g, cx + sd * 8, 72, cx + sd * 16, 104, col);
    g.fill();
    g.strokeStyle = tint(col2, -0.1);
    g.lineWidth = LW.inner;
    g.stroke();
    goldEdge(
      g,
      () => {
        g.beginPath();
        g.moveTo(cx + sd * 7.8, 71.5);
        g.bezierCurveTo(cx + sd * 9.3, 80, cx + sd * 9.8, 92, cx + sd * 8.8, 104);
        g.moveTo(cx + sd * 16.7, 104);
        g.bezierCurveTo(cx + sd * 17.7, 92, cx + sd * 17.2, 80, cx + sd * 14.4, 73.4);
      },
      0.9,
    );
    embroidery(
      g,
      [
        [cx + sd * 11.6, 78],
        [cx + sd * 12.9, 90],
        [cx + sd * 12.8, 104],
      ],
      '#ffffff',
      { kind: 'vine', step: 3.4, size: 1 },
    );
  }
}

/** A white high collar with a gold rim, and the sun medallion at her breast. */
function lyraCollar(g: G): void {
  const cx = 52;
  const collar = (): void => {
    g.beginPath();
    g.moveTo(cx - 8.5, 70.5);
    g.quadraticCurveTo(cx - 9.5, 66.5, cx - 6.4, 64.5);
    g.quadraticCurveTo(cx, 68.6, cx + 6.4, 64.5);
    g.quadraticCurveTo(cx + 9.5, 66.5, cx + 8.5, 70.5);
    g.quadraticCurveTo(cx, 76.5, cx - 8.5, 70.5);
    g.closePath();
  };
  collar();
  g.fillStyle = lin(g, 0, 64, 0, 75, [
    [0, '#ffffff'],
    [1, '#cccae6'],
  ]);
  g.fill();
  g.strokeStyle = LYRA_ROBE_LINE;
  g.lineWidth = LW.inner;
  g.stroke();
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(cx - 8.4, 70.6);
      g.quadraticCurveTo(cx, 76.4, cx + 8.4, 70.6);
    },
    1.1,
  );
  // the sun medallion
  const my = 81;
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rr = i % 2 ? 3.6 : 5.4;
    if (i === 0) g.moveTo(cx + Math.cos(a) * rr, my + Math.sin(a) * rr);
    else g.lineTo(cx + Math.cos(a) * rr, my + Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = lin(g, cx - 5, my - 5, cx + 5, my + 5, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  gem(g, cx, my, 2.3, LYRA_GEM, { setting: GOLD, glow: 0.55 });
  glint(g, cx - 1, my - 1, 5, 4.7, 0.4);
}

function lyraHead(g: G, rig: HeadRig, hair: HairTone): void {
  const spec: FaceSpec = {
    eye: {
      ...EYES.young,
      w: 5.5,
      h: 6.4,
      slant: -0.14,
      lid: 0.12,
      lash: 1.4,
      wing: 0.7,
      flicks: 2,
      crease: true,
    },
    iris: '#3cb878',
    lash: '#3a2010',
    brow: '#c8903a',
    browW: 1,
    expr: { mouth: 'smile', tilt: -0.75, arch: 1.4, raise: 0.8, lid: 0.1, squint: 0.35, blush: 1.1 },
    look: 0.05,
    ears: false,
    hatch: false,
    phase: 2.1,
  };
  paintHead(g, rig, spec);
  hairCap(g, rig, hair, { vol: 0.12, ring: 0 });
  const fr = fringeLocks(rig, {
    n: 7,
    part: 0,
    sweep: 0,
    w: 0.54,
    reach: -0.3,
    sideReach: 0.68,
    jag: 0.03,
    spread: 0.92,
    seed: 44,
    sway: 0.05,
    strands: 1,
  });
  fringeShadow(g, rig, fr);
  paintLocks(g, lyraSideLocks(rig), { tone: hair, rim: 0.45, shadow: 0.68, strands: false, sheen: 0.7 });
  paintLocks(g, fr, {
    tone: hair,
    y0: rig.y - rig.r * 1.1,
    y1: rig.y + rig.r * 0.6,
    shadow: 0.6,
    rim: 0.4,
    ring: rig,
  });
  lyraCirclet(g, rig);
  paintBrows(g, rig, spec, 0.85);
}

/** Long, softly waving locks framing her face, falling in front of her shoulders. */
function lyraSideLocks(rig: HeadRig): Lock[] {
  const { x, y, r } = rig;
  const out: Lock[] = [];
  for (const sd of [-1, 1] as const)
    for (let i = 0; i < 3; i++)
      out.push({
        x: x + sd * r * (0.92 + i * 0.07),
        y: y - r * (0.5 - i * 0.22),
        ang: Math.PI / 2 - sd * (0.06 + i * 0.05),
        len: r * (2.9 - i * 0.35),
        w: r * (0.42 - i * 0.05),
        curve: sd * 0.3,
        flick: -sd * 0.65,
        sway: 0.07,
        ph: (sd + 2) * 1.4 + i,
        taper: 0.8,
        sheen: [0.05, 0.2],
      });
  return out;
}

/** A thin gold circlet across her brow with a sun gem at its heart. */
function lyraCirclet(g: G, rig: HeadRig): void {
  const { x, y, r } = rig;
  const band = (): void => {
    g.beginPath();
    g.moveTo(x - r * 0.98, y - r * 0.32);
    g.quadraticCurveTo(x, y - r * 0.92, x + r * 0.98, y - r * 0.32);
  };
  goldEdge(g, band, 1.2);
  const cy = y - r * 0.62;
  // the sun gem: a gold star round a warm stone
  g.beginPath();
  g.moveTo(x, cy - 4.6);
  g.lineTo(x + 1.6, cy - 1.2);
  g.lineTo(x + 3.6, cy);
  g.lineTo(x + 1.6, cy + 1.2);
  g.lineTo(x, cy + 3.8);
  g.lineTo(x - 1.6, cy + 1.2);
  g.lineTo(x - 3.6, cy);
  g.lineTo(x - 1.6, cy - 1.2);
  g.closePath();
  g.fillStyle = lin(g, x - 3, cy - 4, x + 3, cy + 4, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.45;
  g.stroke();
  gem(g, x, cy, 1.5, LYRA_GEM, { setting: null, glow: 0.6 });
  glint(g, x, cy - 1, 4.5, 5.3, 1.7);
}

function lyraStaff(g: G, rig: HeadRig, breath: number): void {
  const T = bustTime();
  const sk = rig.skin;
  const { x: ox, y: oy, gx, gy } = LYRA_STAFF;
  // the shaft: white wood bound in gold, running down out of the frame
  const dx = gx - ox;
  const dy = gy - oy;
  const l = Math.hypot(dx, dy);
  const ux = dx / l;
  const uy = dy / l;
  const ex = ox + ux * 100;
  const ey = oy + uy * 100;
  g.beginPath();
  g.moveTo(ox + ux * 8, oy + uy * 8);
  g.lineTo(ex, ey);
  g.lineCap = 'butt';
  g.strokeStyle = '#4a2c0c';
  g.lineWidth = 3.4;
  g.stroke();
  g.strokeStyle = lin(g, ox - 2, 0, ox + 2, 0, [
    [0, '#fffaf0'],
    [1, '#c8a878'],
  ]);
  g.lineWidth = 2.2;
  g.stroke();
  for (const t of [16, 40]) {
    goldEdge(
      g,
      () => {
        g.beginPath();
        g.moveTo(ox + ux * t - uy * 1.6, oy + uy * t + ux * 1.6);
        g.lineTo(ox + ux * t + uy * 1.6, oy + uy * t - ux * 1.6);
      },
      1.4,
    );
  }
  // the light orb in a gold sunburst cradle
  const pulse = T ? 1 + 0.07 * wave(2.9) : 1;
  glow(g, ox, oy, 26 * pulse, 'rgba(255,232,150,0.95)', 0.75);
  g.save();
  g.translate(ox, oy);
  g.rotate(T * 0.5);
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.moveTo(Math.cos(a - 0.2) * 6.4, Math.sin(a - 0.2) * 6.4);
    g.lineTo(Math.cos(a) * 10.6, Math.sin(a) * 10.6);
    g.lineTo(Math.cos(a + 0.2) * 6.4, Math.sin(a + 0.2) * 6.4);
    g.closePath();
  }
  g.fillStyle = lin(g, -8, -8, 8, 8, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.mid],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  g.restore();
  // the ring of the cradle, set with a sky-blue rim, and its collar on the shaft
  goldEdge(g, () => ellipse(g, ox, oy, 6.6, 6.6), 1.4);
  ellipse(g, ox, oy, 5.6, 5.6);
  g.strokeStyle = LYRA_GEM;
  g.lineWidth = 0.9;
  g.stroke();
  g.beginPath();
  g.moveTo(ox + ux * 6.4 - uy * 2.4, oy + uy * 6.4 + ux * 2.4);
  g.lineTo(ox + ux * 10 - uy * 1.4, oy + uy * 10 + ux * 1.4);
  g.lineTo(ox + ux * 10 + uy * 1.4, oy + uy * 10 - ux * 1.4);
  g.lineTo(ox + ux * 6.4 + uy * 2.4, oy + uy * 6.4 - ux * 2.4);
  g.closePath();
  g.fillStyle = GOLD.mid;
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  // the orb itself, white-hot at its heart
  g.save();
  g.globalCompositeOperation = 'lighter';
  ellipse(g, ox, oy, 5 * pulse, 5 * pulse);
  g.fillStyle = 'rgba(255,214,110,0.9)';
  g.fill();
  ellipse(g, ox - 0.5, oy - 0.5, 3.2 * pulse, 3.2 * pulse);
  g.fillStyle = 'rgba(255,255,236,1)';
  g.fill();
  g.restore();
  sparkle(g, ox, oy, 7 + 2.5 * breath, '#ffffff', 0.7 + 0.3 * breath, T * 0.4);
  // the sleeve and the hand on the staff
  const sleeve = (): void => {
    g.beginPath();
    g.moveTo(gx - 5.5, gy + 4.5);
    g.quadraticCurveTo(gx - 9, gy + 16, gx - 15, 104);
    g.lineTo(gx + 13, 104);
    g.quadraticCurveTo(gx + 8, gy + 14, gx + 5.5, gy + 5);
    g.closePath();
  };
  sleeve();
  g.fillStyle = lin(g, gx - 10, 0, gx + 12, 0, [
    [0, '#ffffff'],
    [0.5, '#eeedf8'],
    [1, '#a8a6d2'],
  ]);
  g.fill();
  g.strokeStyle = LYRA_ROBE_LINE;
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, sleeve, 0.5);
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(gx - 5.8, gy + 5);
      g.quadraticCurveTo(gx, gy + 7.2, gx + 5.8, gy + 5.4);
    },
    1.3,
  );
  handGrip(g, gx, gy, 0.84, -Math.PI / 2 + Math.atan2(uy, ux) - Math.PI / 2, sk);
}

/** Little crosses of healing light winking in and out as they rise. */
function lyraCrosses(g: G): void {
  const T = bustTime();
  const r = rnd(19);
  for (let i = 0; i < 4; i++) {
    const x = 10 + r() * 80;
    const sp = 5 + r() * 4;
    const y = 100 - ((r() * 90 + T * sp) % 90);
    const tw = Math.max(0, Math.sin(T * 1.7 + i * 1.9));
    if (tw > 0.05) sparkle(g, x, y, 2.6 * tw, 'rgba(255,240,180,1)', tw, 0);
  }
}

export const P2 = { kaia, nika, lyra } satisfies Partial<Record<HeroId, BustPainter>>;
