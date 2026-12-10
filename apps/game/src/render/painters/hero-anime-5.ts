/**
 * Anime-style hero busts (see `hero-anime.ts` and the kit in `anime-kit.ts`): Torvin Wolfheart, the
 * old wolf warden; Pip Kettleby, the camp cook; Hal Timberfall, the woodcutter; and Finn
 * Frostwhistle, the young scout. hero-art imports this file back (through hero-anime.ts), so the top
 * level only declares functions, types and plain constants.
 */
import type { HeroId } from '@thawline/content';
import { TAU } from '../ctx';
import {
  EXPRESSIONS,
  EYES,
  GOLD,
  LW,
  SILVER,
  SKINS,
  animeMouth,
  alpha as alphaCss,
  animeNose,
  backHair,
  bodyPath,
  clothFill,
  ear,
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
  hairTone,
  handGrip,
  paintBrows,
  paintEyes,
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
  type Pt,
} from './anime-kit';
import type { BustPainter } from './hero-anime';
import { bump, bustDress, bustTime, cyc, ellipse, lin, rad, rnd, wave, type G } from './hero-art';

// ------------------------------------------------------------------ shared helpers

/** `n` evenly spaced points along the polyline `pts`, each with the unit normal to the left of travel. */
function along(pts: readonly Pt[], n: number): [number, number, number, number][] {
  const acc: number[] = [0];
  for (let i = 1; i < pts.length; i++)
    acc.push(acc[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const total = acc[acc.length - 1]!;
  const out: [number, number, number, number][] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const d = n === 1 ? total / 2 : (k / (n - 1)) * total;
    while (j < pts.length - 1 && acc[j]! < d) j++;
    const a = pts[j - 1]!;
    const b = pts[j]!;
    const sl = acc[j]! - acc[j - 1]! || 1;
    const u = (d - acc[j - 1]!) / sl;
    const dx = (b[0] - a[0]) / sl;
    const dy = (b[1] - a[1]) / sl;
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, dy, -dx]);
  }
  return out;
}

/** Points along the cubic p0 … p3. */
function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 10): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
  }
  return out;
}

/**
 * A soft roll of fleece or fur: overlapping discs (x, y, radius) merged into one cloud-edged shape
 * with an inked silhouette, shaded from `y0` (light) to `y1` (dark), a soft sheen on top.
 */
function fluff(
  g: G,
  discs: readonly (readonly [number, number, number])[],
  tn: HairTone,
  y0: number,
  y1: number,
): void {
  const add = (grow: number, dy = 0): void => {
    g.beginPath();
    for (const [x, y, rr] of discs) {
      g.moveTo(x + rr + grow, y + dy);
      g.arc(x, y + dy, rr + grow, 0, TAU);
    }
  };
  add(LW.sil);
  g.fillStyle = tn.line;
  g.fill();
  add(0);
  g.fillStyle = lin(g, 0, y0, 0, y1, [
    [0, tn.light],
    [0.5, tn.base],
    [1, tn.dark],
  ]);
  g.fill();
  g.beginPath();
  for (const [x, y, rr] of discs) {
    g.moveTo(x + rr * 0.45, y - rr * 0.35);
    g.arc(x - rr * 0.1, y - rr * 0.35, rr * 0.55, 0, TAU);
  }
  g.fillStyle = tn.sheen;
  g.globalAlpha = 0.55;
  g.fill();
  g.globalAlpha = 1;
}

/**
 * The face as `paintHead` paints it (ears, face, cel shade, blush, rim, line, eyes, nose, mouth),
 * with `under` painted on the skin, inside the face, before the eyes go on: face paint, wrinkles,
 * shadows cast by a hood or a cap.
 */
function headUnder(
  g: G,
  rig: HeadRig,
  spec: FaceSpec,
  under: () => void,
  mouth: { w?: number; k?: number; dy?: number } = {},
): void {
  const sk = rig.skin;
  const m = faceMarks(rig);
  const { x, y, r } = rig;
  const t = rig.turn ?? 0;
  const ex = typeof spec.expr === 'string' ? EXPRESSIONS[spec.expr] : spec.expr;
  if (spec.ears !== false) for (const sd of [-1, 1] as const) ear(g, rig, sd);
  facePath(g, rig);
  g.fillStyle = lin(g, x - r * 0.6, y - r * 0.4, x + r * 0.7, y + r * 1.2, [
    [0, sk.base],
    [0.6, sk.base],
    [1, sk.low],
  ]);
  g.fill();
  g.save();
  facePath(g, rig);
  g.clip();
  // the cel shadow down the far cheek (as paintHead draws it)
  const sx = x + r * (0.62 - 0.2 * t);
  g.beginPath();
  g.moveTo(sx + r * 0.1, y - r * 0.9);
  g.bezierCurveTo(sx + r * 0.02, y - r * 0.2, sx + r * 0.16, y + r * 0.3, sx - r * 0.02, y + r * 0.62);
  g.bezierCurveTo(
    sx - r * 0.12,
    y + r * 0.85,
    m.chin[0] + r * 0.2,
    m.chin[1] - r * 0.12,
    m.chin[0],
    m.chin[1] + r,
  );
  g.lineTo(x + r * 2, y + r * 2);
  g.lineTo(x + r * 2, y - r * 1.2);
  g.closePath();
  g.fillStyle = sk.shade;
  g.fill();
  const bl = (spec.blush ?? 1) * ex.blush;
  if (bl > 0) {
    const k = m.k;
    g.globalAlpha = Math.min(1, bl);
    g.fillStyle = rad(g, 0, 0, 4.6 * k, [
      [0, sk.blush],
      [1, 'rgba(255,104,118,0)'],
    ]);
    for (const [p, sd] of [
      [m.eyeL, -1],
      [m.eyeR, 1],
    ] as const) {
      const bx = p[0] + sd * 1.2 * k;
      const by = p[1] + 6.6 * k;
      g.translate(bx, by);
      g.fillRect(-4.6 * k, -4.6 * k, 9.2 * k, 9.2 * k);
      g.translate(-bx, -by);
    }
    g.globalAlpha = 1;
  }
  under();
  g.restore();
  rimLight(g, () => facePath(g, rig), 0.7);
  facePath(g, rig);
  g.strokeStyle = sk.line;
  g.lineWidth = LW.sil;
  g.lineJoin = 'round';
  g.stroke();
  paintEyes(g, rig, spec);
  animeNose(g, rig);
  const mk = m.k * (mouth.k ?? 1);
  animeMouth(g, m.mouth[0], m.mouth[1] + (mouth.dy ?? 0) * m.k, ex.mouth, m.mouthW * (mouth.w ?? 1), mk);
}

/** Paint `paint` with the head widened `sx` times about its centre (a rounder, fuller face). */
function widen(g: G, rig: HeadRig, sx: number, paint: () => void): void {
  g.save();
  g.translate(rig.x, rig.y);
  g.scale(sx, 1);
  g.translate(-rig.x, -rig.y);
  paint();
  g.restore();
}

/** A rounded rod (haft, handle, strap): an inked line `w` wide, filled with `col`, a highlight down it. */
function rod(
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
    g.translate(-w * 0.22, -w * 0.12);
    path();
    g.strokeStyle = hi;
    g.lineWidth = w * 0.28;
    g.stroke();
    g.restore();
  }
}

/** Snow drifting down through the whole card (additive flakes; still at t = 0). */
function snowfall(g: G, seed: number, n: number, size = 1): void {
  embers(g, {
    seed,
    n,
    x0: 2,
    x1: 98,
    y0: 4,
    y1: 104,
    speed: -7,
    size,
    drift: 3,
    core: 'rgba(255,255,255,0.95)',
    halo: 'rgba(196,228,255,0.85)',
  });
}

/** Wisps of steam curling up from (x, y), `h` high, `n` of them, phase `ph`. */
function steam(g: G, x: number, y: number, n: number, h: number, ph: number, a = 0.6): void {
  const T = bustTime();
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,248,236,0.92)';
  for (let i = 0; i < n; i++) {
    const u = T ? cyc(2.4 + i * 0.37, ph + i * 0.61) : (i + 0.6) / (n + 0.4);
    const yy = y - u * h;
    const xx = x + (i - (n - 1) / 2) * 2.4 + Math.sin(u * 5 + i * 2 + T * 1.4) * 1.8;
    g.globalAlpha = a * Math.sin(Math.min(1, u * 1.15) * Math.PI);
    g.lineWidth = 1.3 + u * 2.4;
    g.beginPath();
    g.moveTo(xx, yy + 3.5);
    g.bezierCurveTo(xx + 2.4, yy + 1.2, xx - 2.4, yy - 1.4, xx + 0.6, yy - 4.2);
    g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------------ Torvin Wolfheart

/** Torvin's rigs: a little to the right of centre, the snow wolf at his side, the spear on the right. */
const TORVIN_HEAD = { x: 53, y: 45.5, r: 17.2, tilt: -0.04, turn: -0.14, shape: 'old' } as const;
const TORVIN_BODY: BodyRig = { x: 52, neckY: 72, shoulderY: 78, w: 34, turn: -0.12, neck: 7.5 };
/** The spear: the butt off the bottom edge, the bone head at the top. */
const SPEAR = { x0: 82.5, y0: 108, x1: 89, y1: 27 } as const;

function torvin(g: G): void {
  const rig: HeadRig = { ...TORVIN_HEAD, skin: SKINS.fair };
  const col = '#8aa4b8';
  const col2 = '#1e2a34';
  const fur = hairTone(tint(col, -0.12), {
    light: '#c6d4e0',
    dark: '#34424f',
    line: '#121a24',
    sheen: '#eef6ff',
  });
  // the wolf pelt of the hood, darker than his white hair and beard
  const pelt = hairTone('#66788a', { light: '#9aacbe', dark: '#28343f', line: '#0c1219', sheen: '#d4e2ee' });
  const white = hairTone('#e4e9ee', { light: '#ffffff', dark: '#8494aa', line: '#26303e', sheen: '#ffffff' });
  // a cold light behind him
  glow(g, 54, 46, 54, 'rgba(170,215,255,0.85)', 0.28);
  // the wolf pelt hanging from the hood down behind his shoulders
  withHead(g, rig, () =>
    paintLocks(g, backHair(rig, { n: 7, len: 2.45, w: 1.05, flare: 0.8, sway: 0.03 }), {
      tone: pelt,
      shadow: 0.5,
      rim: 0.5,
      strands: false,
    }),
  );
  torvinBody(g, col2, fur);
  bustDress(g);
  paintNeck(g, rig, { w: 5.6, to: 73 });
  withHead(g, rig, () => torvinHead(g, rig, pelt, white));
  snowWolf(g, 19, 85);
  torvinSpear(g, rig, col2, fur);
  // big flakes drifting past in front
  snowfall(g, 5813, 13, 1.15);
}

function torvinBody(g: G, col2: string, fur: HairTone): void {
  const b = TORVIN_BODY;
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 20, 74, 86, 104, col2);
  g.fill();
  g.strokeStyle = '#0a1016';
  g.lineWidth = LW.sil;
  g.stroke();
  // the jerkin's front edge, stitched in silver
  embroidery(
    g,
    [
      [44, 90],
      [43, 104],
    ],
    SILVER.base,
    { kind: 'diamonds', step: 3.2, size: 0.85 },
  );
  // the fur mantle over his shoulders
  const hem = [
    ...cubic([96, 101], [87, 93.6], [70, 89.2], [52, 89.2], 7),
    ...cubic([52, 89.2], [34, 89.2], [17, 93.6], [8, 101], 7).slice(1),
  ];
  const mantle = (): void => {
    g.beginPath();
    g.moveTo(8, 102);
    g.bezierCurveTo(8, 89, 13, 80.5, 23, 76.4);
    g.bezierCurveTo(32, 72.6, 42, 71, 52, 71);
    g.bezierCurveTo(62, 71, 72, 72.6, 81, 76.4);
    g.bezierCurveTo(91, 80.5, 96, 89, 96, 102);
    // the hem, shaggy with points of fur
    for (let i = 1; i < hem.length; i++) {
      const [ax, ay] = hem[i - 1]!;
      const [bx, by] = hem[i]!;
      const d = i % 2 ? 4.4 : 3.2;
      const tx = (ax + bx) / 2 + ((ax + bx) / 2 - 52) * 0.05;
      g.quadraticCurveTo(ax + (bx - ax) * 0.15, ay + d * 0.7, tx, (ay + by) / 2 + d);
      g.quadraticCurveTo(bx - (bx - ax) * 0.1, by + 1, bx, by);
    }
    g.closePath();
  };
  mantle();
  g.fillStyle = lin(g, 20, 70, 84, 100, [
    [0, fur.light],
    [0.45, fur.base],
    [1, fur.dark],
  ]);
  g.fill();
  g.strokeStyle = fur.line;
  g.lineWidth = LW.sil;
  g.stroke();
  // fur strokes combed down the mantle
  const fr = rnd(2203);
  g.beginPath();
  for (let k = 0; k < 22; k++) {
    const u = fr();
    const x = 14 + u * 76;
    const top = 74 + Math.abs(u - 0.5) * 12;
    const yy = top + fr() * (90 - top);
    const lean = (x - 52) * 0.05;
    g.moveTo(x, yy);
    g.quadraticCurveTo(x + lean + 0.8, yy + 2, x + lean * 1.5, yy + 4);
  }
  g.strokeStyle = fur.dark;
  g.globalAlpha = 0.5;
  g.lineWidth = LW.fine * 1.5;
  g.stroke();
  g.globalAlpha = 1;
  rimEdge(g, mantle, 0.5, 1.2);
  // snow settled on his shoulders
  g.beginPath();
  for (const [x, y, w] of [
    [16, 80.2, 4.6],
    [22.5, 77, 4],
    [83, 77.2, 4.2],
    [89, 80.6, 4.4],
  ] as const) {
    g.moveTo(x + w, y);
    g.ellipse(x, y, w, w * 0.42, (x - 52) * 0.012, 0, TAU);
  }
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.9;
  g.fill();
  g.globalAlpha = 1;
  // the silver wolf clasps holding the mantle, a chain slung between them
  g.beginPath();
  g.moveTo(35, 90.5);
  g.quadraticCurveTo(52, 99, 69, 90.5);
  g.strokeStyle = SILVER.line;
  g.lineWidth = 1.6;
  g.stroke();
  g.strokeStyle = SILVER.mid;
  g.lineWidth = 0.9;
  g.stroke();
  for (const cx of [34, 70]) {
    ellipse(g, cx, 89.6, 3.2, 3.4);
    g.fillStyle = lin(g, cx - 3, 86, cx + 3, 93, [
      [0, SILVER.hi],
      [0.5, SILVER.base],
      [1, SILVER.low],
    ]);
    g.fill();
    g.strokeStyle = SILVER.line;
    g.lineWidth = 0.6;
    g.stroke();
    gem(g, cx, 89.8, 1.5, '#5ac8ff', { setting: null, glow: 0 });
  }
  glint(g, 69, 88.6, 4.5, 5.3, 2.2);
}

function torvinHead(g: G, rig: HeadRig, pelt: HairTone, white: HairTone): void {
  const { x, y, r } = rig;
  const m = faceMarks(rig);
  const k = m.k;
  const fx = x + (rig.turn ?? 0) * 0.15 * r;
  const eye = {
    ...EYES.old,
    w: 5.5,
    h: 4.9,
    iris: 0.72,
    slant: -0.1,
    lid: 0.16,
    bags: false,
    catch: 1.25,
    wrinkles: 0.85,
  };
  const spec: FaceSpec = {
    eye,
    iris: '#9ee4ff',
    lash: '#2a2836',
    brow: '#f4f7fa',
    expr: { mouth: 'calm', tilt: 1.1, arch: 0.7, raise: -0.2, lid: 0.04, squint: 0.05, blush: 0.75 },
    irisGlow: 'rgba(170,232,255,0.8)',
    look: 0.12,
    ears: false,
    phase: 1.3,
  };
  // the hood: a dome over his head, open round the face
  const inner = [
    ...cubic(
      [x + 0.97 * r, y + 0.45 * r],
      [x + 1.02 * r, y - 0.1 * r],
      [x + 0.84 * r, y - 0.52 * r],
      [fx + 0.34 * r, y - 0.6 * r],
      5,
    ),
    [fx, y - 0.56 * r] as Pt,
    ...cubic(
      [fx - 0.34 * r, y - 0.6 * r],
      [x - 0.84 * r, y - 0.52 * r],
      [x - 1.02 * r, y - 0.1 * r],
      [x - 0.97 * r, y + 0.45 * r],
      5,
    ),
  ];
  // the hood's outer edge: a dome tufted into points of fur
  const edge = [
    ...cubic(
      [x - 1.2 * r, y + 0.62 * r],
      [x - 1.36 * r, y - 0.5 * r],
      [x - 0.92 * r, y - 1.3 * r],
      [x, y - 1.32 * r],
      7,
    ),
    ...cubic(
      [x, y - 1.32 * r],
      [x + 0.92 * r, y - 1.3 * r],
      [x + 1.36 * r, y - 0.5 * r],
      [x + 1.2 * r, y + 0.62 * r],
      7,
    ).slice(1),
  ];
  const hood = (): void => {
    g.beginPath();
    g.moveTo(edge[0]![0], edge[0]![1]);
    for (let i = 1; i < edge.length; i++) {
      const [ax, ay] = edge[i - 1]!;
      const [bx, by] = edge[i]!;
      // a tuft between each pair: out along the normal, leaning down the slope
      const nx = by - ay;
      const ny = ax - bx;
      const nl = Math.hypot(nx, ny) || 1;
      const out = i % 2 ? 2.2 : 1.5;
      g.quadraticCurveTo(
        (ax + bx) / 2 - (nx / nl) * out * 1.6,
        (ay + by) / 2 - (ny / nl) * out * 1.6,
        bx - (bx - ax) * 0.08,
        by - (by - ay) * 0.08,
      );
      g.lineTo(bx, by);
    }
    // the opening round his face, its fur hanging in points over his brow
    g.lineTo(inner[0]![0], inner[0]![1]);
    for (let i = 1; i < inner.length; i++) {
      const [ax, ay] = inner[i - 1]!;
      const [bx, by] = inner[i]!;
      g.lineTo((ax + bx) / 2 + (i % 2 ? 0.4 : -0.3), (ay + by) / 2 + (i % 2 ? 2.4 : 1.6));
      g.lineTo(bx, by);
    }
    g.closePath();
  };
  headUnder(g, rig, spec, () => {
    // the hood's shadow across his brow
    g.save();
    g.translate(0.8, 2.6 * k);
    hood();
    g.fillStyle = rig.skin.deep;
    g.fill();
    g.restore();
    const ey = m.eyeL[1];
    // wind-burnt cheeks: a warm flush on the cheekbones, above the beard
    g.fillStyle = rad(g, 0, 0, 4.6 * k, [
      [0, 'rgba(226,112,92,0.6)'],
      [1, 'rgba(226,112,92,0)'],
    ]);
    for (const [p, sd] of [
      [m.eyeL, -1],
      [m.eyeR, 1],
    ] as const) {
      const cx = p[0] + sd * 2 * k;
      const cy = ey + 8.2 * k;
      g.translate(cx, cy);
      g.fillRect(-4.6 * k, -4.6 * k, 9.2 * k, 9.2 * k);
      g.translate(-cx, -cy);
    }
    // blue war paint: a thin band over the bridge of the nose and under both eyes, brushed to points
    const lx = m.eyeL[0];
    const rx = m.eyeR[0];
    const aL = eye.w * k * m.sxL;
    const aR = eye.w * k * m.sxR;
    const ends: [[Pt, Pt], [Pt, Pt]] = [
      [
        [lx - 1.18 * aL, ey + 3.1 * k],
        [lx - 0.3 * aL, ey + 6.7 * k],
      ],
      [
        [rx + 1.18 * aR, ey + 3.1 * k],
        [rx + 0.3 * aR, ey + 6.7 * k],
      ],
    ];
    const [[p0, c0], [p3, c3]] = ends;
    g.beginPath();
    g.moveTo(p0[0], p0[1]);
    g.quadraticCurveTo(c0[0], c0[1], lx + 0.7 * aL, ey + 5.1 * k);
    g.quadraticCurveTo(fx, ey + 2.4 * k, rx - 0.7 * aR, ey + 5.1 * k);
    g.quadraticCurveTo(c3[0], c3[1], p3[0], p3[1]);
    g.strokeStyle = '#3c8ee2';
    g.lineWidth = 1.9 * k;
    g.lineCap = 'butt';
    g.lineJoin = 'round';
    g.stroke();
    // the brushed tails past the eyes: two points each
    g.beginPath();
    for (const [e, c] of ends) {
      const dx = e[0] - c[0];
      const dy = e[1] - c[1];
      const l = Math.hypot(dx, dy) || 1;
      const ux = dx / l;
      const uy = dy / l;
      const h = 0.95 * k;
      g.moveTo(e[0] - uy * h, e[1] + ux * h);
      g.lineTo(e[0] + ux * 3.4 * k - uy * 0.5 * k, e[1] + uy * 3.4 * k + ux * 0.5 * k);
      g.lineTo(e[0] + ux * 1.3 * k, e[1] + uy * 1.3 * k);
      g.lineTo(e[0] + ux * 2.4 * k + uy * 0.9 * k, e[1] + uy * 2.4 * k - ux * 0.9 * k);
      g.lineTo(e[0] + uy * h, e[1] - ux * h);
      g.closePath();
    }
    g.fillStyle = '#3c8ee2';
    g.fill();
    // weathered lines: the frown between the brows and the folds beside the nose
    g.beginPath();
    g.moveTo(fx - 1.2 * k, ey - 6.8 * k);
    g.lineTo(fx - 0.7 * k, ey - 4.2 * k);
    g.moveTo(fx + 1.2 * k, ey - 6.8 * k);
    g.lineTo(fx + 0.8 * k, ey - 4 * k);
    for (const sd of [-1, 1] as const) {
      g.moveTo(m.nose[0] + sd * 2.6 * k, m.nose[1] - 1.2 * k);
      g.quadraticCurveTo(
        m.nose[0] + sd * 4.6 * k,
        m.nose[1] + 2,
        m.mouth[0] + sd * 4.6 * k,
        m.mouth[1] + 1.4 * k,
      );
    }
    g.strokeStyle = 'rgba(150,60,70,0.55)';
    g.lineWidth = 0.5 * k;
    g.stroke();
  });
  // the hood over his head, its fur fluffed round the edge
  hood();
  g.fillStyle = lin(g, 0, y - 1.3 * r, 0, y + 0.6 * r, [
    [0, pelt.light],
    [0.4, pelt.base],
    [1, pelt.dark],
  ]);
  g.fill();
  g.strokeStyle = pelt.line;
  g.lineWidth = LW.sil;
  g.stroke();
  // fur hanging from the hood down beside his face
  const side = sideLocks(rig, { len: 2.1, n: 1, w: 0.62, curl: 0.18, sway: 0.04 }).map((l) => ({
    ...l,
    x: l.x + Math.sign(l.x - x) * 0.12 * r,
  }));
  paintLocks(g, side, { tone: pelt, shadow: 0.4, sheen: 0.5, rim: 0.55, strands: false, sep: 0 });
  wolfHood(g, rig, fx, pelt);
  // the long white beard, gathered into a braid with a bead
  const bx = m.chin[0] + 0.3;
  const by = y + 2.3 * r;
  beardMass(g, rig, bx, by, white);
  beardBraid(g, bx, by - 1, white);
  walrusMass(g, rig, white);
  heavyBrows(g, rig, eye.w, eye.h);
}

/** Heavy white brows, low and stern at the bridge, drooping past the eyes in tufts. */
function heavyBrows(g: G, rig: HeadRig, ew: number, eh: number): void {
  const m = faceMarks(rig);
  const k = m.k;
  const yb0 = m.eyeL[1] - eh * k - 2.9 * k;
  const brows = (): void => {
    g.beginPath();
    for (const [p, sd, sx] of [
      [m.eyeL, -1, m.sxL],
      [m.eyeR, 1, m.sxR],
    ] as const) {
      const w = ew * k * sx;
      const X = (u: number): number => p[0] + sd * u * w;
      const yb = p[1] - eh * k - 2.9 * k;
      g.moveTo(X(-0.95), yb + 1.5 * k);
      g.quadraticCurveTo(X(-0.66), yb - 2.2 * k, X(0.12), yb - 2.9 * k);
      g.quadraticCurveTo(X(1.02), yb - 3.1 * k, X(1.64), yb + 2.1 * k);
      // the lower edge back to the bridge, in hanging tufts
      g.lineTo(X(1.14), yb + 0.9 * k);
      g.lineTo(X(1.04), yb + 2.3 * k);
      g.lineTo(X(0.72), yb + 0.9 * k);
      g.lineTo(X(0.5), yb + 1.8 * k);
      g.lineTo(X(0.18), yb + 0.7 * k);
      g.quadraticCurveTo(X(-0.4), yb + 0.4 * k, X(-0.95), yb + 1.5 * k);
      g.closePath();
    }
  };
  // their shadow on the brow
  g.save();
  g.translate(0.3 * k, 0.9 * k);
  brows();
  g.fillStyle = 'rgba(70,40,50,0.32)';
  g.fill();
  g.restore();
  brows();
  g.fillStyle = lin(g, 0, yb0 - 3 * k, 0, yb0 + 2.3 * k, [
    [0, '#ffffff'],
    [0.5, '#e6ecf2'],
    [1, '#9eacbc'],
  ]);
  g.fill();
  g.strokeStyle = '#3a4454';
  g.lineWidth = LW.inner;
  g.lineJoin = 'round';
  g.stroke();
}

/** Torvin's walrus moustache, drawn: two heavy wings from under his nose drooping into the beard. */
function walrusMass(g: G, rig: HeadRig, tn: HairTone): void {
  const m = faceMarks(rig);
  const k = m.k;
  const [nx, ny] = m.nose;
  const X = (sd: number, u: number): number => nx + sd * u * k;
  const Y = (v: number): number => ny + v * k;
  g.beginPath();
  g.moveTo(nx, Y(0.9));
  for (const sd of [-1, 1] as const) {
    if (sd === -1) {
      g.quadraticCurveTo(X(sd, 5), Y(0.1), X(sd, 9.4), Y(4.4));
      g.quadraticCurveTo(X(sd, 12), Y(7), X(sd, 11.2), Y(10.8));
      g.quadraticCurveTo(X(sd, 8.6), Y(6.6), X(sd, 6), Y(6.4));
      g.quadraticCurveTo(X(sd, 3), Y(6.2), nx, Y(3.8));
    } else {
      g.quadraticCurveTo(X(sd, 3), Y(6.2), X(sd, 6), Y(6.4));
      g.quadraticCurveTo(X(sd, 8.6), Y(6.6), X(sd, 11.2), Y(10.8));
      g.quadraticCurveTo(X(sd, 12), Y(7), X(sd, 9.4), Y(4.4));
      g.quadraticCurveTo(X(sd, 5), Y(0.1), nx, Y(0.9));
    }
  }
  g.closePath();
  g.fillStyle = lin(g, 0, Y(0), 0, Y(9), [
    [0, '#ffffff'],
    [1, tn.base],
  ]);
  g.fill();
  g.strokeStyle = tn.line;
  g.lineWidth = LW.sil;
  g.lineJoin = 'round';
  g.stroke();
  // the cool shadow under each wing, and a lock line along it
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(X(sd, 0.6), Y(4.2));
    g.quadraticCurveTo(X(sd, 3), Y(6.1), X(sd, 6), Y(6.3));
    g.quadraticCurveTo(X(sd, 8.6), Y(6.5), X(sd, 11), Y(10.4));
    g.quadraticCurveTo(X(sd, 8.4), Y(4.6), X(sd, 4.6), Y(4.4));
    g.quadraticCurveTo(X(sd, 2.4), Y(4.2), X(sd, 0.6), Y(4.2));
  }
  g.fillStyle = alphaCss(tn.dark, 0.6);
  g.fill();
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(X(sd, 1.6), Y(2.2));
    g.quadraticCurveTo(X(sd, 6), Y(2.6), X(sd, 9.6), Y(7.2));
  }
  g.strokeStyle = tn.dark;
  g.lineWidth = LW.fine * 1.5;
  g.lineCap = 'round';
  g.stroke();
}

/**
 * Torvin's long beard as one drawn mass: rooted low on the cheeks under the sideburns, five big
 * scalloped lobes narrowing into the braid's top at (bx, by), a cool grey cel plane down the far
 * side, a shadow under the moustache and a few lock lines; its shadow cast on the mantle first.
 */
function beardMass(g: G, rig: HeadRig, bx: number, by: number, tn: HairTone): void {
  const { y, r } = rig;
  const m = faceMarks(rig);
  const k = m.k;
  const cx = m.chin[0];
  const X = (u: number): number => cx + u * r;
  const Y = (v: number): number => y + v * r;
  // the right half's outline, top to bottom: [ctrl, end] pairs (a bezier first)
  const side = (sd: 1 | -1, down: boolean): void => {
    const S = (u: number): number => X(sd * u);
    if (down) {
      g.bezierCurveTo(S(1.1), Y(0.8), S(1.1), Y(1.28), S(0.88), Y(1.6));
      g.quadraticCurveTo(S(0.92), Y(1.94), S(0.52), Y(2.04));
      g.quadraticCurveTo(S(0.5), Y(2.34), S(0.14), Y(2.3));
      g.quadraticCurveTo(S(0.06), Y(2.42), bx, Y(2.42));
    } else {
      g.quadraticCurveTo(S(0.06), Y(2.42), S(0.14), Y(2.3));
      g.quadraticCurveTo(S(0.5), Y(2.34), S(0.52), Y(2.04));
      g.quadraticCurveTo(S(0.92), Y(1.94), S(0.88), Y(1.6));
      g.bezierCurveTo(S(1.1), Y(1.28), S(1.1), Y(0.8), S(0.96), Y(0.52));
    }
  };
  const mass = (): void => {
    g.beginPath();
    g.moveTo(X(-0.96), Y(0.52));
    // the top edge: down the cheek from the sideburn, under the moustache, up the other cheek
    g.quadraticCurveTo(X(-0.76), Y(0.9), X(-0.4), Y(1.0));
    g.quadraticCurveTo(X(0), Y(1.1), X(0.4), Y(1.0));
    g.quadraticCurveTo(X(0.76), Y(0.9), X(0.96), Y(0.52));
    side(1, true);
    side(-1, false);
    g.closePath();
  };
  // its shadow on the mantle
  g.save();
  g.translate(1.8, 1.6);
  g.beginPath();
  g.moveTo(X(-0.9), Y(1.2));
  side(-1, true);
  side(1, false);
  g.closePath();
  g.fillStyle = 'rgba(6,12,22,0.42)';
  g.fill();
  g.restore();
  mass();
  g.fillStyle = lin(g, 0, Y(0.5), 0, Y(2.4), [
    [0, '#ffffff'],
    [0.45, tn.base],
    [1, tint(tn.dark, 0.25)],
  ]);
  g.fill();
  // the cel plane down the far side
  g.beginPath();
  g.moveTo(X(0.96), Y(0.52));
  side(1, true);
  g.quadraticCurveTo(X(0.44), Y(1.7), X(0.56), Y(0.97));
  g.quadraticCurveTo(X(0.8), Y(0.86), X(0.96), Y(0.52));
  g.fillStyle = alphaCss(tint(tn.dark, 0.15), 0.85);
  g.fill();
  // the shadow under the moustache
  g.beginPath();
  g.moveTo(X(-0.52), Y(1.04));
  g.quadraticCurveTo(X(0), Y(1.56), X(0.52), Y(1.04));
  g.quadraticCurveTo(X(0), Y(1.3), X(-0.52), Y(1.04));
  g.fillStyle = alphaCss(tn.dark, 0.5);
  g.fill();
  // the lock lines up from the notches between the lobes
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    const S = (u: number): number => X(sd * u);
    g.moveTo(S(0.88), Y(1.6));
    g.quadraticCurveTo(S(0.82), Y(1.24), S(0.7), Y(1.02));
    g.moveTo(S(0.52), Y(2.04));
    g.quadraticCurveTo(S(0.52), Y(1.64), S(0.4), Y(1.3));
    g.moveTo(S(0.14), Y(2.3));
    g.quadraticCurveTo(S(0.2), Y(1.94), S(0.14), Y(1.56));
  }
  g.strokeStyle = tn.dark;
  g.lineWidth = LW.inner;
  g.lineCap = 'round';
  g.stroke();
  // two sheen strokes on the lit lobes
  g.beginPath();
  g.moveTo(X(-0.74), Y(1.12));
  g.quadraticCurveTo(X(-0.72), Y(1.44), X(-0.62), Y(1.7));
  g.moveTo(X(-0.36), Y(1.46));
  g.quadraticCurveTo(X(-0.32), Y(1.74), X(-0.24), Y(1.96));
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 1.1 * k;
  g.stroke();
  mass();
  g.strokeStyle = tn.line;
  g.lineWidth = LW.sil * 1.2;
  g.lineJoin = 'round';
  g.stroke();
  // his lower lip under the moustache
  const [mx] = m.mouth;
  const my = Y(1.17);
  g.beginPath();
  g.moveTo(mx - 2.3 * k, my);
  g.quadraticCurveTo(mx, my + 1.7 * k, mx + 2.3 * k, my);
  g.quadraticCurveTo(mx, my + 0.5 * k, mx - 2.3 * k, my);
  g.fillStyle = '#c4707a';
  g.fill();
  g.strokeStyle = '#4a2228';
  g.lineWidth = 0.5 * k;
  g.stroke();
}

/** A heavy walrus moustache: two sweeps from under the nose drooping past the mouth into the beard. */
function walrus(rig: HeadRig, len = 0.78, w = 0.3, n = 2): Lock[] {
  const m = faceMarks(rig);
  const r = rig.r;
  const [nx, ny] = m.nose;
  const out: Lock[] = [];
  for (const sd of [-1, 1] as const)
    for (let i = 0; i < n; i++)
      out.push({
        x: nx + sd * (0.06 + i * 0.12) * r,
        y: ny + (0.1 + i * 0.05) * r,
        ang: (sd > 0 ? 0 : Math.PI) + sd * (0.32 + i * 0.25),
        len: r * (len - i * 0.12),
        w: r * (w - i * 0.04),
        curve: sd * 0.5,
        flick: sd * 0.7,
        sway: 0.04,
        ph: sd + i,
        taper: 0.9,
        sheen: [0.1, 0.4],
      });
  return out;
}

/**
 * The wolf's head worn over his own: big ears with dark insides, a dark skull and brow ridges,
 * small glowing eyes, a grey snout with a black nose and fangs over his brow.
 */
function wolfHood(g: G, rig: HeadRig, fx: number, pelt: HairTone): void {
  const T = bustTime();
  const { x, y, r } = rig;
  // ears: both outlines, then both dark insides, then the pale tufts along them (one pass each)
  const by = y - 1.08 * r;
  const ty = y - 2.0 * r;
  const ear = (part: 0 | 1 | 2): void => {
    g.beginPath();
    for (const sd of [-1, 1] as const) {
      const bx = x + sd * 0.6 * r;
      const tx = x + sd * 1.02 * r;
      if (part === 0) {
        g.moveTo(bx - sd * 0.4 * r, by + 0.12 * r);
        g.quadraticCurveTo(tx - sd * 0.24 * r, ty + 0.5 * r, tx, ty);
        g.quadraticCurveTo(tx + sd * 0.12 * r, ty + 0.55 * r, bx + sd * 0.36 * r, by + 0.3 * r);
        g.closePath();
      } else if (part === 1) {
        g.moveTo(bx - sd * 0.22 * r, by + 0.12 * r);
        g.quadraticCurveTo(tx - sd * 0.13 * r, ty + 0.62 * r, tx + sd * 0.01 * r, ty + 0.28 * r);
        g.quadraticCurveTo(tx + sd * 0.05 * r, ty + 0.64 * r, bx + sd * 0.2 * r, by + 0.22 * r);
        g.closePath();
      } else {
        g.moveTo(bx - sd * 0.24 * r, by + 0.08 * r);
        g.quadraticCurveTo(bx - sd * 0.06 * r, by - 0.2 * r, tx - sd * 0.12 * r, ty + 0.5 * r);
        g.moveTo(bx - sd * 0.16 * r, by + 0.12 * r);
        g.quadraticCurveTo(bx, by - 0.1 * r, bx - sd * 0.02 * r, by - 0.34 * r);
      }
    }
  };
  ear(0);
  g.fillStyle = lin(g, 0, ty, 0, by, [
    [0, pelt.base],
    [0.6, pelt.dark],
    [1, pelt.dark],
  ]);
  g.fill();
  g.strokeStyle = pelt.line;
  g.lineWidth = LW.sil;
  g.stroke();
  ear(1);
  g.fillStyle = '#1a141e';
  g.fill();
  ear(2);
  g.strokeStyle = pelt.light;
  g.lineWidth = LW.fine * 1.6;
  g.lineCap = 'round';
  g.stroke();
  // the skull between the ears: dark on top, paler toward the muzzle
  g.beginPath();
  g.moveTo(fx - 0.82 * r, y - 0.88 * r);
  g.bezierCurveTo(fx - 0.76 * r, y - 1.36 * r, fx - 0.38 * r, y - 1.5 * r, fx, y - 1.5 * r);
  g.bezierCurveTo(fx + 0.38 * r, y - 1.5 * r, fx + 0.76 * r, y - 1.36 * r, fx + 0.82 * r, y - 0.88 * r);
  g.quadraticCurveTo(fx + 0.5 * r, y - 0.78 * r, fx, y - 0.82 * r);
  g.quadraticCurveTo(fx - 0.5 * r, y - 0.78 * r, fx - 0.82 * r, y - 0.88 * r);
  g.closePath();
  g.fillStyle = lin(g, 0, y - 1.5 * r, 0, y - 0.8 * r, [
    [0, pelt.dark],
    [0.55, pelt.base],
    [1, pelt.light],
  ]);
  g.fill();
  g.strokeStyle = pelt.line;
  g.lineWidth = LW.inner + 0.15;
  g.stroke();
  // heavy brow ridges over the eyes, the dark mask
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(fx + sd * 0.08 * r, y - 0.98 * r);
    g.quadraticCurveTo(fx + sd * 0.34 * r, y - 1.34 * r, fx + sd * 0.74 * r, y - 1.12 * r);
    g.quadraticCurveTo(fx + sd * 0.5 * r, y - 1.08 * r, fx + sd * 0.26 * r, y - 0.92 * r);
    g.closePath();
  }
  g.fillStyle = '#141c26';
  g.globalAlpha = 0.75;
  g.fill();
  g.globalAlpha = 1;
  // the snout jutting down over his brow, grey fading paler to the muzzle
  g.beginPath();
  g.moveTo(fx - 0.25 * r, y - 1.16 * r);
  g.quadraticCurveTo(fx, y - 1.24 * r, fx + 0.25 * r, y - 1.16 * r);
  g.bezierCurveTo(fx + 0.42 * r, y - 0.92 * r, fx + 0.44 * r, y - 0.6 * r, fx + 0.33 * r, y - 0.48 * r);
  g.quadraticCurveTo(fx, y - 0.36 * r, fx - 0.33 * r, y - 0.48 * r);
  g.bezierCurveTo(fx - 0.44 * r, y - 0.6 * r, fx - 0.42 * r, y - 0.92 * r, fx - 0.25 * r, y - 1.16 * r);
  g.closePath();
  g.fillStyle = lin(g, 0, y - 1.2 * r, 0, y - 0.4 * r, [
    [0, pelt.base],
    [0.55, pelt.light],
    [1, '#ccd7e2'],
  ]);
  g.fill();
  g.strokeStyle = pelt.line;
  g.lineWidth = LW.inner + 0.15;
  g.stroke();
  // the bridge of the snout
  g.beginPath();
  g.moveTo(fx - 0.12 * r, y - 1.08 * r);
  g.quadraticCurveTo(fx - 0.17 * r, y - 0.84 * r, fx - 0.11 * r, y - 0.66 * r);
  g.moveTo(fx + 0.12 * r, y - 1.08 * r);
  g.quadraticCurveTo(fx + 0.17 * r, y - 0.84 * r, fx + 0.11 * r, y - 0.66 * r);
  g.strokeStyle = 'rgba(30,40,54,0.45)';
  g.lineWidth = LW.fine * 1.4;
  g.stroke();
  // fangs hanging over his brow
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(fx + sd * 0.3 * r, y - 0.5 * r);
    g.lineTo(fx + sd * 0.24 * r, y - 0.31 * r);
    g.lineTo(fx + sd * 0.15 * r, y - 0.44 * r);
    g.closePath();
  }
  g.fillStyle = '#fff8e6';
  g.fill();
  g.strokeStyle = pelt.line;
  g.lineWidth = LW.fine * 1.3;
  g.stroke();
  // the black nose
  g.beginPath();
  g.moveTo(fx + 0.21 * r, y - 0.56 * r);
  g.bezierCurveTo(fx + 0.24 * r, y - 0.72 * r, fx - 0.24 * r, y - 0.72 * r, fx - 0.21 * r, y - 0.56 * r);
  g.quadraticCurveTo(fx, y - 0.42 * r, fx + 0.21 * r, y - 0.56 * r);
  g.fillStyle = '#121018';
  g.fill();
  // small glowing ice-blue eyes under the brow ridges, slit pupils
  const ex0 = 0.4 * r;
  const ey0 = y - 1.03 * r;
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    const ex = fx + sd * ex0;
    g.moveTo(ex - sd * 0.15 * r, ey0 + 0.06 * r);
    g.quadraticCurveTo(ex, ey0 - 0.09 * r, ex + sd * 0.17 * r, ey0 - 0.06 * r);
    g.quadraticCurveTo(ex + sd * 0.03 * r, ey0 + 0.1 * r, ex - sd * 0.15 * r, ey0 + 0.06 * r);
    g.closePath();
  }
  g.moveTo(fx - 0.05 * r + 1, y - 0.62 * r);
  g.ellipse(fx - 0.05 * r, y - 0.62 * r, 1, 0.45, 0, 0, TAU);
  g.fillStyle = '#c6f2ff';
  g.fill();
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    const ex = fx + sd * ex0;
    g.moveTo(ex + 0.35, ey0);
    g.ellipse(ex, ey0, 0.35, 0.75, 0, 0, TAU);
  }
  g.fillStyle = '#0e1a26';
  g.fill();
  const ga = 0.85 + (T ? 0.15 * wave(2.2, 0.7) : 0);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(140,215,255,0.9)';
  for (const [kr, al] of [
    [2.4, 0.2],
    [1.2, 0.36],
  ] as const) {
    g.globalAlpha = al * ga;
    g.beginPath();
    for (const sd of [-1, 1] as const) {
      g.moveTo(fx + sd * ex0 + kr, ey0);
      g.arc(fx + sd * ex0, ey0, kr, 0, TAU);
    }
    g.fill();
  }
  g.restore();
}

/** The beard's braid hanging from (x, y): plaited lobes, a silver bead and a tuft at the end. */
function beardBraid(g: G, x: number, y: number, tn: HairTone): void {
  const T = bustTime();
  const sw = T ? 0.9 * Math.sin(T * 1.3 + 0.5) : 0;
  const n = 5;
  const step = 3.3;
  const P = (i: number): [number, number] => {
    const s = i / n;
    return [x + sw * s * s, y + i * step];
  };
  // the outline: one shape narrowing down, then the plait's crossings
  const half = (i: number): number => 2.9 - i * 0.25;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const [px, py] = P(i);
    if (i === 0) g.moveTo(px - half(i), py);
    else g.quadraticCurveTo(px - half(i) - 0.9, py - step / 2, px - half(i), py);
  }
  for (let i = n; i >= 0; i--) {
    const [px, py] = P(i);
    if (i === n) g.lineTo(px + half(i), py);
    else g.quadraticCurveTo(px + half(i + 1) + 0.9, py + step / 2, px + half(i), py);
  }
  g.closePath();
  g.fillStyle = lin(g, x - 3, 0, x + 3, 0, [
    [0, tn.light],
    [0.5, tn.base],
    [1, tn.dark],
  ]);
  g.fill();
  g.strokeStyle = tn.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const [px, py] = P(i);
    const [qx, qy] = P(i + 1);
    const h = half(i);
    g.moveTo(px - h * 0.9, py + 0.4);
    g.quadraticCurveTo((px + qx) / 2 - h * 0.1, (py + qy) / 2, qx + h * 0.7, qy - 0.2);
    g.moveTo(px + h * 0.9, py + 0.4 + step * 0.5);
    g.lineTo((px + qx) / 2 + 0.4, (py + qy) / 2 + 0.4);
  }
  g.strokeStyle = tn.dark;
  g.lineWidth = LW.fine * 1.4;
  g.stroke();
  // the silver bead with an ice-blue inlay
  const [bx, by] = P(2.5);
  g.beginPath();
  g.rect(bx - 2.4, by - 1.6, 4.8, 3.2);
  g.fillStyle = lin(g, bx - 2.4, 0, bx + 2.4, 0, [
    [0, SILVER.hi],
    [0.5, SILVER.base],
    [1, SILVER.low],
  ]);
  g.fill();
  g.strokeStyle = SILVER.line;
  g.lineWidth = LW.inner;
  g.stroke();
  gem(g, bx, by, 0.9, '#5ac8ff', { setting: null, glow: 0 });
  // the tuft at the end: three points flaring under a silver cord
  const [tx, ty] = P(n);
  const fl = T ? 0.5 * Math.sin(T * 1.6 + 1) : 0;
  g.beginPath();
  g.moveTo(tx - 2.1, ty - 0.6);
  g.quadraticCurveTo(tx - 3.4, ty + 2.6, tx - 2.6 + fl, ty + 4.6);
  g.quadraticCurveTo(tx - 1.4, ty + 3, tx - 0.8, ty + 3.4);
  g.quadraticCurveTo(tx - 0.2, ty + 4.6, tx + fl, ty + 6);
  g.quadraticCurveTo(tx + 0.6, ty + 4.4, tx + 0.9, ty + 3.4);
  g.quadraticCurveTo(tx + 1.6, ty + 3, tx + 2.6 + fl, ty + 4.6);
  g.quadraticCurveTo(tx + 3.4, ty + 2.6, tx + 2.1, ty - 0.6);
  g.closePath();
  g.fillStyle = lin(g, tx - 3, 0, tx + 3, 0, [
    [0, tn.light],
    [0.5, tn.base],
    [1, tn.dark],
  ]);
  g.fill();
  g.strokeStyle = tn.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(tx - 2.2, ty - 0.3);
  g.quadraticCurveTo(tx, ty + 0.6, tx + 2.2, ty - 0.3);
  g.strokeStyle = SILVER.line;
  g.lineWidth = 1.1;
  g.stroke();
}

function torvinSpear(g: G, rig: HeadRig, col2: string, fur: HairTone): void {
  const T = bustTime();
  const { x0, y0, x1, y1 } = SPEAR;
  const ang = Math.atan2(y1 - y0, x1 - x0);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
    },
    2.6,
    lin(g, x1 - 2, 0, x1 + 2, 0, [
      [0, '#c08a58'],
      [1, '#5a3a1e'],
    ]),
    '#2a180c',
    'rgba(255,225,190,0.7)',
  );
  // the cold glowing round the bone head, frost motes circling it
  const hx0 = x1 + ca * 9;
  const hy0 = y1 + sa * 9;
  glow(g, hx0, hy0, 15, 'rgba(170,225,255,0.9)', 0.42 + (T ? 0.1 * wave(2.4) : 0));
  if (T)
    for (let i = 0; i < 4; i++) {
      const u = cyc(2.2 + i * 0.3, i * 0.27);
      const an = i * 1.6 + u * TAU;
      sparkle(
        g,
        hx0 + Math.cos(an) * (5 + i),
        hy0 + Math.sin(an) * 7 - u * 4,
        1.6 * Math.sin(u * Math.PI),
        'rgba(220,244,255,1)',
        Math.sin(u * Math.PI),
      );
    }
  // the bone head, a carved groove down it
  g.save();
  g.translate(x1, y1);
  g.rotate(ang + Math.PI / 2);
  const blade = (): void => {
    g.beginPath();
    g.moveTo(-2.2, 0.5);
    g.bezierCurveTo(-3.6, -5, -2.4, -11, 0, -17.5);
    g.bezierCurveTo(2.4, -11, 3.6, -5, 2.2, 0.5);
    g.closePath();
  };
  blade();
  g.fillStyle = lin(g, -3, 0, 3, 0, [
    [0, '#fffaf0'],
    [0.5, '#efe4c8'],
    [1, '#b8a47e'],
  ]);
  g.fill();
  g.strokeStyle = '#4a3a24';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(0.2, -1.5);
  g.quadraticCurveTo(0.7, -8, 0, -15);
  g.moveTo(-1, -3);
  g.lineTo(-1.6, -5.4);
  g.moveTo(-0.9, -7);
  g.lineTo(-1.5, -9.2);
  g.strokeStyle = 'rgba(120,96,64,0.7)';
  g.lineWidth = LW.fine * 1.3;
  g.stroke();
  // the leather lashing
  g.beginPath();
  g.rect(-2.3, 0, 4.6, 4.6);
  g.fillStyle = '#4a2e1a';
  g.fill();
  g.beginPath();
  for (const yy of [1.1, 2.3, 3.5]) {
    g.moveTo(-2.3, yy + 0.5);
    g.lineTo(2.3, yy - 0.5);
  }
  g.strokeStyle = 'rgba(255,220,180,0.55)';
  g.lineWidth = 0.45;
  g.stroke();
  g.restore();
  // feathers on cords under the head, stirring in the wind
  for (const [dx, base, ph, len] of [
    [-1.4, 0.24, 0, 13.5],
    [1.2, -0.14, 1.4, 12],
  ] as const) {
    const fx0 = x1 + dx - ca * 6;
    const fy0 = y1 - sa * 6;
    g.save();
    g.translate(fx0, fy0);
    g.rotate(base + (T ? 0.13 * wave(2.1, ph) + 0.05 * wave(5.3, ph) : 0));
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, 2.4);
    g.strokeStyle = '#3a2414';
    g.lineWidth = 0.6;
    g.stroke();
    const vane = (): void => {
      g.beginPath();
      g.moveTo(0, 2);
      g.bezierCurveTo(-2.6, 4.5, -2.8, len - 3, -0.3, len + 2);
      g.bezierCurveTo(2.2, len - 3, 2.2, 4.5, 0, 2);
      g.closePath();
    };
    vane();
    g.fillStyle = lin(g, 0, 2, 0, len + 2, [
      [0, '#ffffff'],
      [0.62, '#dfe7ee'],
      [0.74, '#2a3e64'],
      [1, '#1c2a48'],
    ]);
    g.fill();
    g.strokeStyle = '#2a3446';
    g.lineWidth = LW.fine * 1.4;
    g.stroke();
    g.beginPath();
    g.moveTo(0, 2.4);
    g.lineTo(-0.3, len + 1);
    g.strokeStyle = 'rgba(80,90,110,0.7)';
    g.lineWidth = LW.fine;
    g.stroke();
    g.restore();
  }
  // frost glittering off the bone tip now and then
  const tipX = x1 + ca * 17.5;
  const tipY = y1 + sa * 17.5;
  glint(g, tipX, tipY, 6.5, 4.6, 0.9);
  glint(g, tipX - 2.4, tipY + 6, 3.2, 4.6, 3.1, 'rgba(200,236,255,1)');
  // the hand on the haft, a leather sleeve with a fur cuff
  const sleeve = (): void => {
    g.beginPath();
    g.moveTo(73.5, 104);
    g.bezierCurveTo(75, 96, 77, 89, 79, 84);
    g.lineTo(92.5, 83);
    g.bezierCurveTo(95, 89, 97, 96, 98, 104);
    g.closePath();
  };
  sleeve();
  g.fillStyle = clothFill(g, 74, 84, 98, 104, col2);
  g.fill();
  g.strokeStyle = '#0a1016';
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, sleeve, 0.55);
  folds(
    g,
    [
      { x0: 80, y0: 90, x1: 79, y1: 101, bend: -0.6, w: 1 },
      { x0: 88, y0: 89, x1: 91, y1: 101, bend: 0.6, w: 1.2 },
    ],
    'rgba(4,10,16,0.5)',
  );
  fluff(
    g,
    [
      [78.4, 85.6, 2.4],
      [81.6, 84.4, 2.8],
      [85.4, 83.8, 2.6],
      [89.2, 84, 2.8],
      [92.4, 85, 2.3],
    ],
    fur,
    82,
    88,
  );
  const hy = 79.5;
  const hx = x0 + ((hy - y0) / (y1 - y0)) * (x1 - x0) + 0.6;
  handGrip(g, hx, hy, 1.1, ang, rig.skin);
}

/** Torvin's snow wolf at his side: it blinks now and then and flicks an ear. */
function snowWolf(g: G, x: number, y: number): void {
  const T = bustTime();
  const fur = hairTone('#eef3f7', { light: '#ffffff', dark: '#a2b6c8', line: '#36465a', sheen: '#ffffff' });
  g.save();
  g.translate(x, y);
  // the chest ruff
  const ruff: Lock[] = [];
  for (let i = 0; i < 6; i++) {
    const u = i / 5 - 0.5;
    ruff.push({
      x: u * 14,
      y: 6 + Math.abs(u) * 2,
      ang: Math.PI / 2 - u * 1.4,
      len: 12 - Math.abs(u) * 5,
      w: 6.5,
      curve: u * 0.6,
      flick: -u * 0.4,
      sway: 0.04,
      ph: i,
      taper: 1,
      sheen: [0.1, 0.3],
    });
  }
  // fluffy cheeks poking out past the head (painted with the ruff, under the head)
  for (const sd of [-1, 1] as const)
    for (let i = 0; i < 2; i++)
      ruff.push({
        x: sd * (7.6 - i * 0.6),
        y: 1.5 + i * 3.4,
        ang: Math.PI / 2 - sd * (1.05 - i * 0.3),
        len: 7 - i,
        w: 4.6,
        curve: -sd * 0.3,
        sway: 0.05,
        ph: i + sd,
        taper: 1.1,
        sheen: null,
      });
  paintLocks(g, ruff, { tone: fur, shadow: 0.35, rim: 0.6, strands: false, sep: 0.3 });
  // ears, each flicking now and then
  for (const [sd, ph] of [
    [-1, 0.4],
    [1, 2.9],
  ] as const) {
    const u = cyc(5.6, ph);
    const tw = T ? bump(u, 0, 0.05) + 0.7 * bump(u, 0.06, 0.1) : 0;
    g.save();
    g.translate(sd * 6.4, -7.4);
    g.rotate(sd * (0.18 + 0.38 * tw));
    g.beginPath();
    g.moveTo(-4.2, 1.6);
    g.quadraticCurveTo(-2.6, -6, 0, -12.5);
    g.quadraticCurveTo(2.8, -6, 4.2, 1.6);
    g.closePath();
    g.fillStyle = lin(g, 0, -12, 0, 2, [
      [0, '#ffffff'],
      [1, '#c4d2de'],
    ]);
    g.fill();
    g.strokeStyle = fur.line;
    g.lineWidth = LW.sil;
    g.stroke();
    g.beginPath();
    g.moveTo(-2, 0.6);
    g.quadraticCurveTo(-1.2, -5, 0, -9.2);
    g.quadraticCurveTo(1.3, -5, 2.1, 0.6);
    g.closePath();
    g.fillStyle = '#e4b8c2';
    g.fill();
    g.restore();
  }
  // the head: a round skull, fluffy cheeks
  const head = (): void => {
    g.beginPath();
    g.moveTo(0, -10.5);
    g.bezierCurveTo(7, -10.5, 10.5, -5.5, 10.5, 0);
    g.bezierCurveTo(10.5, 6, 6, 10, 0, 10);
    g.bezierCurveTo(-6, 10, -10.5, 6, -10.5, 0);
    g.bezierCurveTo(-10.5, -5.5, -7, -10.5, 0, -10.5);
    g.closePath();
  };
  head();
  g.fillStyle = rad(
    g,
    -2,
    -3,
    14,
    [
      [0, '#ffffff'],
      [0.6, '#eef3f7'],
      [1, '#aabdce'],
    ],
    -3,
    -5,
    0,
  );
  g.fill();
  g.strokeStyle = fur.line;
  g.lineWidth = LW.sil;
  g.stroke();
  // soft grey marks over the eyes
  g.fillStyle = 'rgba(140,165,190,0.45)';
  g.beginPath();
  g.ellipse(-4.6, -4.4, 3.4, 1.7, -0.35, 0, TAU);
  g.moveTo(4.6 + 3.4, -4.8);
  g.ellipse(4.6, -4.8, 3.4, 1.7, 0.35, 0, TAU);
  g.fill();
  // the muzzle, turned a little toward him
  const muz = (): void => {
    g.beginPath();
    g.moveTo(-3.6, 0.4);
    g.bezierCurveTo(-3, -1.6, 4.6, -1.8, 6.2, 0.6);
    g.bezierCurveTo(7.6, 3, 6, 6.6, 1.8, 6.8);
    g.bezierCurveTo(-2.2, 7, -4.4, 3.6, -3.6, 0.4);
    g.closePath();
  };
  muz();
  g.fillStyle = lin(g, 0, -1, 0, 7, [
    [0, '#ffffff'],
    [1, '#d2dee8'],
  ]);
  g.fill();
  g.strokeStyle = fur.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(2.6, 3.4);
  g.lineTo(2.4, 4.8);
  g.quadraticCurveTo(0.8, 6, -0.8, 5);
  g.moveTo(2.4, 4.8);
  g.quadraticCurveTo(3.8, 6, 5.4, 4.8);
  g.strokeStyle = fur.line;
  g.lineWidth = LW.inner;
  g.stroke();
  ellipse(g, 2.6, 2.2, 2.2, 1.5, 0.1);
  g.fillStyle = '#1a1822';
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.75)';
  ellipse(g, 2, 1.6, 0.8, 0.45);
  g.fill();
  // ice-blue eyes that blink
  const bu = cyc(4.9, 1.7);
  const shut = T ? Math.max(bump(bu, 0.86, 0.92), bump(bu, 0.93, 0.99)) : 0;
  for (const [ex, ey, rot] of [
    [-4.4, -2.6, -0.2],
    [4.6, -3, 0.15],
  ] as const) {
    g.save();
    g.translate(ex, ey);
    g.rotate(rot);
    if (shut > 0.6) {
      g.beginPath();
      g.moveTo(-2.4, 0);
      g.quadraticCurveTo(0, 1.3, 2.4, 0);
      g.strokeStyle = '#1c1322';
      g.lineWidth = 0.9;
      g.stroke();
    } else {
      g.scale(1, 1 - shut);
      const eye = (): void => {
        g.beginPath();
        g.moveTo(-2.6, 0.3);
        g.quadraticCurveTo(-0.6, -2.7, 2.6, -0.6);
        g.quadraticCurveTo(0.6, 2.5, -2.6, 0.3);
        g.closePath();
      };
      eye();
      g.fillStyle = lin(g, 0, -2, 0, 2, [
        [0, '#1e5a8a'],
        [0.5, '#5ab8ec'],
        [1, '#c8f0ff'],
      ]);
      g.fill();
      g.strokeStyle = '#1c1322';
      g.lineWidth = 0.75;
      g.stroke();
      ellipse(g, 0.2, 0, 0.9, 1.2);
      g.fillStyle = '#121822';
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(-0.7, -0.7, 0.7, 0.5, -0.4, 0, TAU);
      g.moveTo(1.3, 0.8);
      g.arc(1, 0.8, 0.3, 0, TAU);
      g.fill();
    }
    g.restore();
  }
  g.restore();
}

// ------------------------------------------------------------------ Pip Kettleby

/** Pip's rigs: leaning back from the ladle he holds up, the stew pot steaming at his side. */
const PIP_HEAD = { x: 45, y: 53, r: 16.5, tilt: -0.06, turn: 0.1, shape: 'old' } as const;
const PIP_BODY: BodyRig = { x: 47, neckY: 75, shoulderY: 81, w: 35, turn: 0.1, neck: 8.5 };
/** His round face: the head widened this much. */
const PIP_WIDE = 1.1;

function pip(g: G): void {
  const T = bustTime();
  const rig: HeadRig = { ...PIP_HEAD, skin: SKINS.warm };
  const col = '#e8743a';
  const col2 = '#4a2010';
  const grey = hairTone('#b8b0a8', { light: '#f2eee8', dark: '#6a625a', line: '#36302a', sheen: '#ffffff' });
  // the warm light of the cook fire
  glow(g, 28, 94, 52, 'rgba(255,160,70,0.88)', 0.34 + (T ? 0.06 * wave(3.1) + 0.03 * wave(7.7) : 0));
  // grey tufts behind his ears
  withHead(g, rig, () =>
    widen(g, rig, PIP_WIDE, () =>
      paintLocks(g, backHair(rig, { n: 6, len: 1.05, w: 0.6, flare: 0.9, sway: 0.03 }), {
        tone: grey,
        shadow: 0.45,
        strands: false,
        rim: 0.4,
      }),
    ),
  );
  pipBody(g, col, col2);
  bustDress(g);
  paintNeck(g, rig, { w: 6.6, to: 75.5 });
  pipKerchief(g);
  withHead(g, rig, () => widen(g, rig, PIP_WIDE, () => pipHead(g, rig, grey)));
  stewPot(g, 18.5, 90.5);
  pipLadle(g, rig, col);
}

function pipBody(g: G, col: string, col2: string): void {
  const b = PIP_BODY;
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 14, 76, 86, 104, col);
  g.fill();
  g.strokeStyle = tint(col2, -0.3);
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, () => bodyPath(g, b), 0.6);
  folds(
    g,
    [
      { x0: 20, y0: 88, x1: 17, y1: 102, bend: -0.8, w: 1.4 },
      { x0: 26, y0: 84, x1: 25, y1: 100, bend: 0.6, w: 1.1 },
      { x0: 69, y0: 85, x1: 72, y1: 101, bend: 0.8, w: 1.3 },
    ],
    tint(col, -0.45),
    tint(col, 0.35),
  );
  // the apron's straps up round his neck
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(36.4, 86);
      g.lineTo(40.6, 75.6);
      g.moveTo(58.6, 86);
      g.lineTo(54.4, 75.6);
    },
    2,
    '#f2ede4',
    '#5a4a40',
  );
  // the apron
  const apron = (): void => {
    g.beginPath();
    g.moveTo(35.5, 85);
    g.quadraticCurveTo(47.5, 87, 59.5, 85);
    g.bezierCurveTo(62, 92, 65, 97, 67.5, 104);
    g.lineTo(27.5, 104);
    g.bezierCurveTo(30, 97, 33, 92, 35.5, 85);
    g.closePath();
  };
  apron();
  g.fillStyle = lin(g, 34, 84, 66, 104, [
    [0, '#ffffff'],
    [0.55, '#f2eee6'],
    [1, '#c4bcae'],
  ]);
  g.fill();
  g.strokeStyle = '#5a4a40';
  g.lineWidth = LW.sil;
  g.stroke();
  folds(
    g,
    [
      { x0: 41, y0: 92, x1: 38.5, y1: 104, bend: -0.5, w: 1.1 },
      { x0: 55, y0: 91, x1: 58.5, y1: 104, bend: 0.6, w: 1.2 },
    ],
    'rgba(120,100,90,0.32)',
  );
  // stew stains, one dribbled
  g.beginPath();
  g.moveTo(54, 94);
  g.bezierCurveTo(56.6, 92, 59.6, 93.6, 58.8, 96.4);
  g.bezierCurveTo(58.4, 98, 57.2, 97.4, 56.8, 99.8);
  g.bezierCurveTo(56, 97.6, 52.6, 97.6, 53, 95.6);
  g.closePath();
  g.moveTo(61 + 0.9, 99);
  g.arc(61, 99, 0.9, 0, TAU);
  g.moveTo(40 + 1.5, 88.6);
  g.ellipse(40, 88.6, 1.5, 1, 0.4, 0, TAU);
  g.moveTo(42.6 + 0.6, 90.4);
  g.arc(42.6, 90.4, 0.6, 0, TAU);
  g.fillStyle = 'rgba(176,84,32,0.5)';
  g.fill();
  // the hem along the bib, stitched in his orange
  embroidery(
    g,
    [
      [37, 87.4],
      [47.5, 89.2],
      [58, 87.4],
    ],
    col,
    { kind: 'diamonds', step: 2.8, size: 0.75 },
  );
  // the pocket and the wooden spoon in it
  g.save();
  g.translate(37.5, 95);
  g.rotate(-0.28);
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(0, 2);
      g.lineTo(0, -6);
    },
    1.6,
    '#d8a060',
    '#4a2a12',
  );
  ellipse(g, 0, -8.2, 1.8, 2.6);
  g.fillStyle = lin(g, -2, 0, 2, 0, [
    [0, '#f0c080'],
    [1, '#a06a30'],
  ]);
  g.fill();
  g.strokeStyle = '#4a2a12';
  g.lineWidth = LW.inner;
  g.stroke();
  g.restore();
  const pocket = (): void => {
    g.beginPath();
    g.moveTo(32.5, 95.5);
    g.lineTo(43.5, 95.5);
    g.lineTo(43.2, 104);
    g.lineTo(31.6, 104);
    g.closePath();
  };
  pocket();
  g.fillStyle = lin(g, 0, 95, 0, 104, [
    [0, '#fbf8f2'],
    [1, '#d2c8b8'],
  ]);
  g.fill();
  g.strokeStyle = '#5a4a40';
  g.lineWidth = LW.inner;
  g.stroke();
  // his golden ladle pin, an amber stone in it
  const gx = 53.5;
  const gy = 90.6;
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(gx - 2.6, gy + 3);
      g.lineTo(gx + 2.2, gy - 2.6);
    },
    1.1,
  );
  gem(g, gx + 2.4, gy - 2.8, 1.5, '#ffb030', { glow: 0.5 });
  glint(g, gx + 2, gy - 3.6, 4.5, 5.6, 1.6);
}

/** A red kerchief knotted at his throat, white polka dots. */
function pipKerchief(g: G): void {
  const red = '#c8262e';
  const band = (): void => {
    g.beginPath();
    g.moveTo(38.6, 74.6);
    g.quadraticCurveTo(47.5, 79.4, 56.4, 74.6);
    g.lineTo(57.2, 77.4);
    g.quadraticCurveTo(47.5, 83, 37.8, 77.4);
    g.closePath();
    // the two tails under the knot
    g.moveTo(46.4, 79.6);
    g.lineTo(43.4, 87.4);
    g.lineTo(46.6, 86.4);
    g.lineTo(47.6, 81);
    g.lineTo(49.4, 86.6);
    g.lineTo(52.2, 86.2);
    g.lineTo(48.8, 79.6);
    g.closePath();
  };
  band();
  g.fillStyle = lin(g, 38, 74, 56, 87, [
    [0, tint(red, 0.25)],
    [0.5, red],
    [1, tint(red, -0.45)],
  ]);
  g.fill();
  g.strokeStyle = tint(red, -0.7);
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (const [x, y] of [
    [41, 76.6],
    [44.4, 78.4],
    [51, 78.4],
    [54.2, 76.8],
    [45.4, 84],
    [50.4, 84],
  ] as const) {
    g.moveTo(x + 0.55, y);
    g.arc(x, y, 0.55, 0, TAU);
  }
  g.fillStyle = '#ffffff';
  g.fill();
  ellipse(g, 47.6, 80, 2.2, 1.9);
  g.fillStyle = tint(red, -0.15);
  g.fill();
  g.stroke();
}

function pipHead(g: G, rig: HeadRig, grey: HairTone): void {
  const { x, y, r } = rig;
  const m = faceMarks(rig);
  const k = m.k;
  const spec: FaceSpec = {
    eye: { ...EYES.old, w: 5, h: 4.4 },
    iris: '#8a5a2a',
    lash: '#3a2418',
    brow: '#eee8e0',
    browW: 2.1,
    expr: { ...EXPRESSIONS.laughing, blush: 1.2 },
    hatch: true,
    phase: 0.7,
  };
  const band = (): void => {
    g.beginPath();
    g.moveTo(x - 1.07 * r, y - 0.24 * r);
    g.quadraticCurveTo(x, y - 0.56 * r, x + 1.07 * r, y - 0.24 * r);
    g.lineTo(x + 1.1 * r, y - 0.84 * r);
    g.quadraticCurveTo(x, y - 1.16 * r, x - 1.1 * r, y - 0.84 * r);
    g.closePath();
  };
  headUnder(
    g,
    rig,
    spec,
    () => {
      // the toque's band shades his brow
      g.save();
      g.translate(0.6, 2.4 * k);
      band();
      g.fillStyle = rig.skin.deep;
      g.fill();
      g.restore();
      // apple cheeks and a rosy nose
      g.fillStyle = 'rgba(255,92,92,0.36)';
      g.beginPath();
      for (const [p, sd] of [
        [m.eyeL, -1],
        [m.eyeR, 1],
      ] as const) {
        const cx = p[0] + sd * 1.4 * k;
        const cy = p[1] + 5.6 * k;
        g.moveTo(cx + 4 * k, cy);
        g.ellipse(cx, cy, 4 * k, 3 * k, 0, 0, TAU);
      }
      g.moveTo(m.nose[0] + 2.6 * k, m.nose[1] - 0.6 * k);
      g.ellipse(m.nose[0], m.nose[1] - 0.6 * k, 2.6 * k, 2.1 * k, 0, 0, TAU);
      g.fill();
      // laugh lines: crow's feet, the cheeks pushed up, a double chin
      g.beginPath();
      for (const [p, sd] of [
        [m.eyeL, -1],
        [m.eyeR, 1],
      ] as const) {
        const ox = p[0] + sd * 6 * k;
        for (const [dy, ln] of [
          [-1.6, 2],
          [0, 2.4],
          [1.6, 2],
        ] as const) {
          g.moveTo(ox, p[1] + dy * k);
          g.lineTo(ox + sd * ln * k, p[1] + dy * 1.5 * k);
        }
        g.moveTo(p[0] - sd * 3 * k, p[1] + 3.2 * k);
        g.quadraticCurveTo(p[0] + sd * 1 * k, p[1] + 1.6 * k, p[0] + sd * 4.6 * k, p[1] + 3 * k);
      }
      g.moveTo(m.chin[0] - 4.6 * k, m.chin[1] - 1.2 * k);
      g.quadraticCurveTo(m.chin[0], m.chin[1] + 1 * k, m.chin[0] + 4.6 * k, m.chin[1] - 1.2 * k);
      g.strokeStyle = 'rgba(150,60,70,0.55)';
      g.lineWidth = 0.5 * k;
      g.stroke();
    },
    { w: 1.4, k: 1, dy: 0.1 },
  );
  // grey sideburns under the toque
  paintLocks(g, sideLocks(rig, { len: 0.78, n: 2, w: 0.36, curl: 0.4, sway: 0.04 }), {
    tone: grey,
    shadow: 0.4,
    strands: false,
    rim: 0.4,
  });
  // the grand handlebar moustache
  paintLocks(g, handlebar(rig), { tone: grey, shadow: 0.4, rim: 0.4, sep: 0.55 });
  toque(g, rig, band);
  g.save();
  g.translate(0.3, 0.7);
  paintBrows(g, rig, { ...spec, brow: '#5a4c44' }, 0.75);
  g.restore();
  paintBrows(g, rig, spec, 1);
}

/** A big handlebar moustache: two sweeps from under the nose, their tips curling up, a shorter layer under. */
function handlebar(rig: HeadRig): Lock[] {
  const m = faceMarks(rig);
  const r = rig.r;
  const [nx, ny] = m.nose;
  const out: Lock[] = [];
  for (const sd of [-1, 1] as const) {
    const base = sd > 0 ? 0 : Math.PI;
    out.push({
      x: nx + sd * 0.12 * r,
      y: ny + 0.12 * r,
      ang: base + sd * 0.45,
      len: r * 0.52,
      w: r * 0.26,
      curve: sd * 0.2,
      flick: sd * 0.5,
      sway: 0.03,
      ph: sd + 1,
      taper: 0.9,
      sheen: null,
    });
    out.push({
      x: nx + sd * 0.04 * r,
      y: ny + 0.04 * r,
      ang: base + sd * 0.3,
      len: r * 1.02,
      w: r * 0.33,
      curve: sd * 0.25,
      flick: -sd * 2.3,
      sway: 0.05,
      ph: sd + 3,
      taper: 0.8,
      sheen: [0.1, 0.4],
    });
  }
  return out;
}

/** The tall pleated chef's toque over the band `band` (head space), a sooty thumbprint on it. */
function toque(g: G, rig: HeadRig, band: () => void): void {
  const { x, y, r } = rig;
  const line = '#4a4658';
  const puff = (): void => {
    g.beginPath();
    g.moveTo(x - 1.08 * r, y - 0.86 * r);
    g.bezierCurveTo(x - 1.5 * r, y - 0.96 * r, x - 1.6 * r, y - 1.56 * r, x - 1.14 * r, y - 1.72 * r);
    g.bezierCurveTo(x - 1.2 * r, y - 2.12 * r, x - 0.62 * r, y - 2.3 * r, x - 0.26 * r, y - 2.06 * r);
    g.bezierCurveTo(x - 0.1 * r, y - 2.4 * r, x + 0.52 * r, y - 2.4 * r, x + 0.56 * r, y - 2.02 * r);
    g.bezierCurveTo(x + 0.96 * r, y - 2.22 * r, x + 1.46 * r, y - 1.94 * r, x + 1.2 * r, y - 1.6 * r);
    g.bezierCurveTo(x + 1.62 * r, y - 1.44 * r, x + 1.5 * r, y - 0.96 * r, x + 1.08 * r, y - 0.86 * r);
    g.closePath();
  };
  puff();
  g.fillStyle = lin(g, x - 1.2 * r, y - 2.3 * r, x + 1.3 * r, y - 0.8 * r, [
    [0, '#ffffff'],
    [0.5, '#f0edf4'],
    [1, '#b4b0c4'],
  ]);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = LW.sil;
  g.lineJoin = 'round';
  g.stroke();
  // the pleats gathering into the band and the creases between the puffs
  g.beginPath();
  for (const [x0, y0, x1, bend] of [
    [-0.7, -1.95, -0.62, -0.12],
    [-0.24, -2.04, -0.22, -0.06],
    [0.2, -2.1, 0.2, 0.04],
    [0.62, -1.95, 0.58, 0.1],
    [1.0, -1.7, 0.92, 0.14],
    [-1.06, -1.6, -0.96, -0.14],
  ] as const) {
    g.moveTo(x + x0 * r, y + y0 * r);
    g.quadraticCurveTo(x + (x0 + bend) * r, y - 1.4 * r, x + x1 * r, y - 0.98 * r);
  }
  g.strokeStyle = 'rgba(110,104,130,0.5)';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(x - 1.14 * r, y - 1.72 * r);
  g.quadraticCurveTo(x - 0.9 * r, y - 1.62 * r, x - 0.7 * r, y - 1.7 * r);
  g.moveTo(x - 0.26 * r, y - 2.06 * r);
  g.quadraticCurveTo(x - 0.05 * r, y - 1.9 * r, x + 0.12 * r, y - 1.96 * r);
  g.moveTo(x + 0.56 * r, y - 2.02 * r);
  g.quadraticCurveTo(x + 0.74 * r, y - 1.86 * r, x + 0.96 * r, y - 1.9 * r);
  g.moveTo(x + 1.2 * r, y - 1.6 * r);
  g.quadraticCurveTo(x + 1.02 * r, y - 1.5 * r, x + 0.92 * r, y - 1.56 * r);
  g.strokeStyle = line;
  g.lineWidth = LW.inner;
  g.stroke();
  rimEdge(g, puff, 0.75, 1.4);
  // a sooty thumbprint
  g.fillStyle = 'rgba(60,48,48,0.32)';
  g.beginPath();
  g.ellipse(x + 0.86 * r, y - 1.3 * r, 1.9, 1.3, -0.5, 0, TAU);
  g.moveTo(x + 1.08 * r + 0.8, y - 1.1 * r);
  g.ellipse(x + 1.08 * r, y - 1.1 * r, 0.8, 0.55, -0.3, 0, TAU);
  g.fill();
  // the band
  band();
  g.fillStyle = lin(g, 0, y - 1.1 * r, 0, y - 0.3 * r, [
    [0, '#ffffff'],
    [0.6, '#ece8f0'],
    [1, '#bab6c8'],
  ]);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  for (let i = -4; i <= 4; i++) {
    const u = i / 4.6;
    const bx = x + u * 1.02 * r;
    g.moveTo(bx, y - (0.92 + 0.22 * (1 - u * u)) * r);
    g.lineTo(bx + u * 0.04 * r, y - (0.3 + 0.24 * (1 - u * u)) * r);
  }
  g.strokeStyle = 'rgba(110,104,130,0.45)';
  g.lineWidth = LW.inner;
  g.stroke();
  rimEdge(g, band, 0.6, 1.1);
}

function pipLadle(g: G, rig: HeadRig, col: string): void {
  const T = bustTime();
  const sk = rig.skin;
  // the bare forearm raised, the sleeve rolled to the elbow
  const arm = (): void => {
    g.beginPath();
    g.moveTo(77.6, 70);
    g.lineTo(86.2, 69);
    g.bezierCurveTo(88, 77, 90, 84, 91.6, 92);
    g.lineTo(80.4, 93.4);
    g.bezierCurveTo(79.4, 85, 78.4, 77, 77.6, 70);
    g.closePath();
  };
  arm();
  g.fillStyle = lin(g, 78, 0, 91, 0, [
    [0, sk.base],
    [1, sk.low],
  ]);
  g.fill();
  g.strokeStyle = sk.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(80.6, 80);
  g.lineTo(81.4, 83.6);
  g.moveTo(83.6, 78.4);
  g.lineTo(84.2, 82);
  g.strokeStyle = 'rgba(110,70,60,0.45)';
  g.lineWidth = LW.fine * 1.3;
  g.stroke();
  const sleeve = (): void => {
    g.beginPath();
    g.moveTo(76, 104);
    g.lineTo(78.6, 95);
    g.lineTo(94, 92.4);
    g.lineTo(98, 104);
    g.closePath();
  };
  sleeve();
  g.fillStyle = clothFill(g, 76, 92, 98, 104, col);
  g.fill();
  g.strokeStyle = tint(col, -0.75);
  g.lineWidth = LW.sil;
  g.stroke();
  const roll = (): void => {
    g.beginPath();
    g.moveTo(78.2, 91.6);
    g.quadraticCurveTo(86, 88.6, 93.4, 89.4);
    g.lineTo(94.6, 94.6);
    g.quadraticCurveTo(86.4, 94.4, 78.6, 97);
    g.closePath();
  };
  roll();
  g.fillStyle = lin(g, 0, 89, 0, 97, [
    [0, tint(col, 0.4)],
    [1, tint(col, -0.3)],
  ]);
  g.fill();
  g.strokeStyle = tint(col, -0.75);
  g.lineWidth = LW.inner;
  g.stroke();
  rimLight(g, roll, 0.5);
  // the big ladle held high, rocking a little
  const hx = 81.6;
  const hy = 66;
  g.save();
  g.translate(hx, hy);
  g.rotate(T ? 0.05 * wave(2.2) : 0);
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(0.4, 12);
      g.lineTo(-0.6, -34);
      g.quadraticCurveTo(-0.8, -38, -4, -39.4);
    },
    2.2,
    lin(g, -1.5, 0, 1.5, 0, [
      [0, '#eef2f8'],
      [1, '#8a92a2'],
    ]),
    '#2a2e3a',
    'rgba(255,255,255,0.85)',
  );
  // the bowl, brimming with stew
  const bx = -9;
  const by = -41;
  g.beginPath();
  g.moveTo(bx - 8, by);
  g.bezierCurveTo(bx - 8, by + 7.5, bx - 3, by + 9, bx, by + 9);
  g.bezierCurveTo(bx + 3, by + 9, bx + 8, by + 7.5, bx + 8, by);
  g.closePath();
  g.fillStyle = lin(g, bx - 8, 0, bx + 8, 0, [
    [0, '#ffffff'],
    [0.35, '#d4dae4'],
    [1, '#6e7686'],
  ]);
  g.fill();
  g.strokeStyle = '#2a2e3a';
  g.lineWidth = LW.sil;
  g.stroke();
  ellipse(g, bx, by, 8, 2.6);
  g.fillStyle = lin(g, 0, by - 2.6, 0, by + 2.6, [
    [0, '#f4f6fa'],
    [1, '#9aa2b2'],
  ]);
  g.fill();
  g.stroke();
  ellipse(g, bx, by + 0.2, 6.6, 1.9);
  g.fillStyle = rad(g, bx, by, 6.6, [
    [0, '#f0a050'],
    [0.7, '#c06424'],
    [1, '#7a3412'],
  ]);
  g.fill();
  g.beginPath();
  for (const [dx, dy, rr2, c] of [
    [-2.6, -0.2, 1.2, 0],
    [1.4, 0.3, 1.1, 1],
    [3.6, -0.3, 0.9, 0],
  ] as const) {
    if (c) continue;
    g.moveTo(bx + dx + rr2 * 1.2, by + dy);
    g.ellipse(bx + dx, by + dy, rr2 * 1.2, rr2 * 0.6, 0, 0, TAU);
  }
  g.fillStyle = '#ffa040';
  g.fill();
  ellipse(g, bx + 1.4, by + 0.3, 1.2, 0.6);
  g.fillStyle = '#ffe0a0';
  g.fill();
  // a drip running over the rim
  g.beginPath();
  g.moveTo(bx + 6.2, by + 1);
  g.quadraticCurveTo(bx + 7.6, by + 5, bx + 6.8, by + 6.6);
  g.quadraticCurveTo(bx + 5.6, by + 5.6, bx + 6.2, by + 1);
  g.fillStyle = '#c8682a';
  g.fill();
  g.restore();
  glint(g, hx - 15, hy - 44, 5.5, 4.2, 0.6);
  steam(g, hx - 9.5, hy - 46, 3, 20, 1.1, 0.7);
  handGrip(g, hx, hy, 1.12, -Math.PI / 2 - 0.02, sk);
  // a sparkle or two off the hot stew
  if (T)
    for (let i = 0; i < 3; i++) {
      const u = cyc(2.2 + i * 0.3, i * 0.7);
      const b = bump(u, 0.1, 0.5);
      if (b > 0) sparkle(g, hx - 18 + i * 9, hy - 50 + i * 3 - u * 5, 2.4 * b, 'rgba(255,224,150,1)', b);
    }
}

/** The iron stew pot at his side, bubbling over the fire, steam curling up. */
function stewPot(g: G, px: number, py: number): void {
  const T = bustTime();
  glow(g, px, py - 2, 20, 'rgba(255,190,110,0.9)', 0.42 + (T ? 0.12 * wave(2.7) : 0));
  // the ring handles
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(px + sd * 16.6 + 3, py + 4);
    g.ellipse(px + sd * 16.6, py + 4, 3, 3.5, 0, 0, TAU);
  }
  g.strokeStyle = '#120c18';
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = '#6a6e7c';
  g.lineWidth = 1.4;
  g.stroke();
  const body = (): void => {
    g.beginPath();
    g.moveTo(px - 16, py);
    g.bezierCurveTo(px - 16.4, py + 12, px - 10, py + 17.5, px, py + 17.5);
    g.bezierCurveTo(px + 10, py + 17.5, px + 16.4, py + 12, px + 16, py);
    g.closePath();
  };
  body();
  g.fillStyle = lin(g, px - 16, 0, px + 16, 0, [
    [0, '#6e7282'],
    [0.3, '#3a3e4a'],
    [1, '#16181e'],
  ]);
  g.fill();
  g.strokeStyle = '#08060c';
  g.lineWidth = LW.sil;
  g.stroke();
  rimEdge(g, body, 0.6, 1.3, 'rgba(255,170,90,0.9)', 0.9, -1.2);
  g.beginPath();
  g.ellipse(px - 7, py + 8, 2.4, 5, 0.3, 0, TAU);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.fill();
  // the rim and the stew
  ellipse(g, px, py, 16.6, 4.2);
  g.fillStyle = lin(g, 0, py - 4, 0, py + 4, [
    [0, '#a4a8b6'],
    [1, '#4a4e5a'],
  ]);
  g.fill();
  g.strokeStyle = '#08060c';
  g.lineWidth = LW.inner;
  g.stroke();
  ellipse(g, px, py + 0.3, 14, 3);
  g.fillStyle = rad(g, px, py, 14, [
    [0, '#f09a46'],
    [0.7, '#c0622a'],
    [1, '#6a2a10'],
  ]);
  g.fill();
  // chunks bobbing, a bubble swelling and popping
  g.beginPath();
  for (const [dx, dy, rr2] of [
    [-6, -0.4, 1.4],
    [7, -0.6, 1.2],
    [-1, 1, 1],
  ] as const) {
    const yy = py + dy + (T ? 0.35 * wave(2.4, dx) : 0);
    g.moveTo(px + dx + rr2 * 1.25, yy);
    g.ellipse(px + dx, yy, rr2 * 1.25, rr2 * 0.6, 0, 0, TAU);
  }
  g.fillStyle = '#ffa448';
  g.fill();
  ellipse(g, px + 2.4, py + 0.4 + (T ? 0.3 * wave(2.4, 1) : 0), 1.5, 0.7);
  g.fillStyle = '#ffe2a2';
  g.fill();
  ellipse(g, px - 3.6, py - 0.6, 1.2, 0.5);
  g.fillStyle = '#78b848';
  g.fill();
  const bu = T ? cyc(1.8, 0.4) : 0.3;
  if (bu < 0.6) {
    ellipse(g, px + 5, py - 0.3, 0.5 + bu * 2.2, (0.5 + bu * 2.2) * 0.6);
    g.strokeStyle = 'rgba(255,226,176,0.95)';
    g.lineWidth = 0.6;
    g.stroke();
  }
  steam(g, px, py - 3, 4, 30, 0.3, 0.6);
  // sparks from the cook fire under it
  embers(g, { seed: 586, n: 8, x0: px - 18, x1: px + 18, y0: py - 22, y1: py + 16, speed: 10, size: 0.9 });
}

// ------------------------------------------------------------------ Hal Timberfall

/** Hal's rigs: a big frame a little right of centre, the felling axe leaning on his right shoulder. */
const HAL_HEAD = { x: 54, y: 44, r: 17.5, tilt: -0.05, turn: -0.12, shape: 'square' } as const;
const HAL_BODY: BodyRig = { x: 53, neckY: 73, shoulderY: 77, w: 40, turn: -0.15, neck: 9.5 };
/** The axe: the haft from below the bottom edge up to the head. */
const AXE = { x0: 39, y0: 106, x1: 23, y1: 25 } as const;

function hal(g: G): void {
  const rig: HeadRig = { ...HAL_HEAD, skin: SKINS.deep };
  const col = '#c8483a';
  const col2 = '#3a1410';
  const hair = hairTone('#2a1c16', { light: '#5e4436', dark: '#0e0806', line: '#060302', sheen: '#b48a72' });
  // warm workshop light behind him, sawdust and chips in the air
  glow(g, 52, 48, 54, 'rgba(255,176,104,0.85)', 0.26);
  woodChips(g, false);
  // short black hair at the back of his head
  withHead(g, rig, () =>
    paintLocks(g, backHair(rig, { n: 7, len: 0.95, w: 0.72, flare: 0.5, sway: 0.02 }), {
      tone: hair,
      shadow: 0.4,
      strands: false,
      rim: 0.5,
    }),
  );
  halBody(g, col, col2);
  bustDress(g);
  paintNeck(g, rig, { w: 7, to: 74 });
  halCollar(g, col);
  withHead(g, rig, () => halHead(g, rig, hair));
  halAxe(g, rig, col);
  embers(g, {
    seed: 61,
    n: 12,
    x0: 4,
    x1: 96,
    y0: 8,
    y1: 102,
    speed: 2.5,
    size: 0.75,
    drift: 4,
    core: 'rgba(255,234,196,0.95)',
    halo: 'rgba(232,170,100,0.75)',
  });
  woodChips(g, true);
}

/** Wood chips tumbling through the air (one path for all), behind or in front of him. */
function woodChips(g: G, front: boolean): void {
  const T = bustTime();
  const list = front
    ? ([
        [6, 5.6, 0.12, 1.5],
        [92, 6.4, 0.58, 1.3],
        [16, 7.1, 0.83, 1.1],
      ] as const)
    : ([
        [26, 6.8, 0.3, 1.2],
        [44, 7.6, 0.05, 0.9],
        [64, 6.2, 0.7, 1.1],
        [84, 7.4, 0.45, 1.3],
        [76, 5.9, 0.92, 0.85],
      ] as const);
  g.beginPath();
  for (const [x0, period, ph, s] of list) {
    const u = T ? cyc(period, ph * period) : ph;
    const cx = x0 + 5 * Math.sin(u * TAU + x0) + u * 8;
    const cy = -6 + u * 112;
    const rot = u * TAU * 2 + x0;
    const sq = 0.5 + 0.5 * Math.abs(Math.cos(u * TAU * 3 + x0));
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const P = (px: number, py: number): [number, number] => [
      cx + (px * c - py * sq * sn) * s,
      cy + (px * sn + py * sq * c) * s,
    ];
    const pts = [P(-2.4, -1), P(1.6, -1.6), P(2.6, 0.8), P(-1.6, 1.4)];
    g.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < 4; i++) g.lineTo(pts[i]![0], pts[i]![1]);
    g.closePath();
  }
  g.fillStyle = '#f2d49c';
  g.fill();
  g.strokeStyle = '#7a4a1e';
  g.lineWidth = LW.inner;
  g.stroke();
}

function halBody(g: G, col: string, col2: string): void {
  const b = HAL_BODY;
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 14, 72, 90, 104, col);
  g.fill();
  // the plaid: dark bands both ways, fine light threads between
  g.save();
  bodyPath(g, b);
  g.clip();
  g.beginPath();
  for (let x = 4; x < 100; x += 11) g.rect(x, 66, 5, 40);
  g.fillStyle = alphaCss(col2, 0.55);
  g.fill();
  g.beginPath();
  for (let y = 75; y < 104; y += 11) g.rect(0, y, 100, 5);
  g.fill();
  g.beginPath();
  for (let x = 12; x < 100; x += 11) {
    g.moveTo(x, 66);
    g.lineTo(x, 104);
  }
  for (let y = 83; y < 104; y += 11) {
    g.moveTo(0, y);
    g.lineTo(100, y);
  }
  g.strokeStyle = 'rgba(255,214,190,0.6)';
  g.globalAlpha = 0.4;
  g.lineWidth = 0.5;
  g.stroke();
  g.globalAlpha = 1;
  g.restore();
  bodyPath(g, b);
  g.strokeStyle = tint(col2, -0.5);
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, () => bodyPath(g, b), 0.6);
  folds(
    g,
    [
      { x0: 22, y0: 86, x1: 19, y1: 102, bend: -0.8, w: 1.6 },
      { x0: 78, y0: 84, x1: 82, y1: 101, bend: 0.8, w: 1.5 },
      { x0: 66, y0: 88, x1: 67, y1: 103, bend: 0.6, w: 1.1 },
    ],
    'rgba(30,6,6,0.42)',
  );
  // leather suspenders with brass buckles
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(38, 76);
      g.lineTo(40, 104);
      g.moveTo(70, 75.5);
      g.lineTo(68, 104);
    },
    3.6,
    lin(g, 0, 76, 0, 104, [
      [0, '#8a5630'],
      [1, '#5a3418'],
    ]),
    '#2a1608',
    'rgba(255,214,170,0.5)',
  );
  for (const [bx, by] of [
    [39.3, 92],
    [68.7, 92],
  ] as const) {
    g.beginPath();
    g.rect(bx - 2.8, by - 2, 5.6, 4);
    g.fillStyle = lin(g, bx - 3, by - 2, bx + 3, by + 2, [
      [0, GOLD.hi],
      [0.5, GOLD.base],
      [1, GOLD.low],
    ]);
    g.fill();
    g.strokeStyle = GOLD.line;
    g.lineWidth = LW.inner;
    g.stroke();
  }
  glint(g, 69.5, 91, 4, 5.9, 2.7);
}

/** The open collar: a cream henley under the plaid, its placket buttoned. */
function halCollar(g: G, col: string): void {
  g.beginPath();
  g.moveTo(45.6, 72.8);
  g.quadraticCurveTo(53, 76.4, 60.4, 72.8);
  g.lineTo(53.4, 90);
  g.closePath();
  g.fillStyle = lin(g, 46, 72, 60, 90, [
    [0, '#efe6d6'],
    [1, '#a89a86'],
  ]);
  g.fill();
  g.strokeStyle = '#4a3a2a';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(53.2, 76);
  g.lineTo(53.4, 86);
  g.strokeStyle = 'rgba(90,70,50,0.6)';
  g.stroke();
  g.beginPath();
  for (const yy of [78.6, 82.6]) {
    g.moveTo(54 + 0.75, yy);
    g.arc(54, yy, 0.75, 0, TAU);
  }
  g.fillStyle = '#f6f0e4';
  g.fill();
  g.strokeStyle = '#4a3a2a';
  g.lineWidth = LW.fine;
  g.stroke();
  // the plaid collar flaps
  for (const sd of [-1, 1] as const) {
    const flap = (): void => {
      g.beginPath();
      g.moveTo(53 + sd * 9.6, 71.8);
      g.lineTo(53 + sd * 1.4, 88);
      g.lineTo(53 + sd * 14.4, 80.4);
      g.closePath();
    };
    flap();
    g.fillStyle = lin(g, 53, 72, 53 + sd * 14, 86, [
      [0, tint(col, 0.15)],
      [1, tint(col, -0.4)],
    ]);
    g.fill();
    g.beginPath();
    g.moveTo(53 + sd * 6.4, 76);
    g.lineTo(53 + sd * 4.6, 82);
    g.moveTo(53 + sd * 3.8, 82.8);
    g.lineTo(53 + sd * 12.6, 79.4);
    g.strokeStyle = 'rgba(58,20,16,0.6)';
    g.lineWidth = 1.6;
    g.stroke();
    flap();
    g.strokeStyle = '#2a0c08';
    g.lineWidth = LW.inner;
    g.stroke();
  }
}

function halHead(g: G, rig: HeadRig, hair: HairTone): void {
  const { x, y, r } = rig;
  const m = faceMarks(rig);
  const k = m.k;
  const spec: FaceSpec = {
    eye: { ...EYES.male, w: 5.2, h: 5, slant: 0.04, lid: 0.1, iris: 0.7 },
    iris: '#e09a3a',
    lash: '#140a08',
    brow: '#140c0a',
    browW: 2.1,
    expr: { mouth: 'grin', tilt: -0.5, arch: 1.4, raise: 0.5, lid: 0.04, squint: 0.4, blush: 0.6 },
    look: -0.1,
    phase: 3.4,
  };
  const cuff = (): void => {
    g.beginPath();
    g.moveTo(x - 1.13 * r, y - 0.62 * r);
    g.quadraticCurveTo(x, y - 0.98 * r, x + 1.13 * r, y - 0.62 * r);
    g.lineTo(x + 1.11 * r, y - 0.17 * r);
    g.quadraticCurveTo(x, y - 0.5 * r, x - 1.11 * r, y - 0.17 * r);
    g.closePath();
  };
  headUnder(g, rig, spec, () => {
    g.save();
    g.translate(0.7, 2.4 * k);
    cuff();
    g.fillStyle = rig.skin.deep;
    g.fill();
    g.restore();
  });
  // hair at the temples under the beanie, running into the beard
  paintLocks(g, sideLocks(rig, { len: 0.7, n: 2, w: 0.4, curl: 0.1, sway: 0.02 }), {
    tone: hair,
    shadow: 0.3,
    sheen: 0.4,
    strands: false,
  });
  // the thick black beard, the grin showing through it, the moustache over it
  paintLocks(g, fullBeard(rig), { tone: hair, shadow: 0.45, sheen: 0.4, rim: 0.55, sep: 0.55 });
  animeMouth(g, m.mouth[0], m.mouth[1] + 1.7 * k, 'grin', m.mouthW * 1.5, k * 1.08);
  paintLocks(g, walrus(rig, 0.56, 0.27), { tone: hair, shadow: 0.4, sheen: 0.5, rim: 0.4 });
  beanie(g, rig, cuff);
  paintBrows(g, rig, spec, 0.95);
}

/** Hal's full, boxy beard: blunt locks from the cheeks and jaw, a little longer at the chin. */
function fullBeard(rig: HeadRig): Lock[] {
  const { y, r } = rig;
  const m = faceMarks(rig);
  const rr = rnd(57);
  const out: Lock[] = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    const au = Math.abs(u);
    out.push({
      x: m.chin[0] + u * r * 0.9,
      y: y + r * (0.5 + 0.44 * (1 - au * au)),
      ang: Math.PI / 2 - u * 0.3,
      len: r * (0.72 + 0.4 * (1 - au)) * (0.94 + rr() * 0.12),
      w: r * (0.44 - au * 0.06),
      curve: u * 0.4,
      flick: u * 0.25,
      sway: 0.03,
      ph: i * 0.7,
      taper: 0.7,
      sheen: [0.1, 0.3],
    });
  }
  return out.sort((a, b) => Math.abs(b.x - m.chin[0]) - Math.abs(a.x - m.chin[0]));
}

/** The mustard knit beanie: ribbed dome, folded cuff, a gold pine pin and a bobbing pompom. */
function beanie(g: G, rig: HeadRig, cuff: () => void): void {
  const T = bustTime();
  const { x, y, r } = rig;
  const col = '#e0a83a';
  const line = '#5a3608';
  const dome = (): void => {
    g.beginPath();
    g.moveTo(x - 1.08 * r, y - 0.4 * r);
    g.bezierCurveTo(x - 1.16 * r, y - 1.22 * r, x - 0.6 * r, y - 1.44 * r, x + 0.04 * r, y - 1.44 * r);
    g.bezierCurveTo(x + 0.7 * r, y - 1.44 * r, x + 1.16 * r, y - 1.18 * r, x + 1.08 * r, y - 0.4 * r);
    g.closePath();
  };
  // the pompom first, the dome over its root
  const bob = T ? 0.6 * wave(3, 0.5) : 0;
  const px = x + 0.1 * r + bob;
  const py = y - 1.5 * r - Math.abs(bob) * 0.3;
  const yarn = hairTone(col, { light: '#ffe6a0', dark: '#a0661a', line, sheen: '#fff6d8' });
  const pom: Lock[] = [];
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * TAU + 0.3;
    pom.push({
      x: px + Math.cos(a) * 0.2 * r,
      y: py + Math.sin(a) * 0.2 * r,
      ang: a + 0.25,
      len: 0.2 * r,
      w: 0.26 * r,
      curve: 0.5,
      sway: 0.04,
      ph: i,
      taper: 1,
      sheen: null,
    });
  }
  paintLocks(g, pom, { tone: yarn, shadow: 0, sheen: 0, strands: false, sep: 0 });
  ellipse(g, px, py, 0.3 * r, 0.28 * r);
  g.fillStyle = rad(
    g,
    px,
    py,
    0.34 * r,
    [
      [0, yarn.light],
      [0.55, col],
      [1, yarn.dark],
    ],
    px - 0.12 * r,
    py - 0.12 * r,
    0,
  );
  g.fill();
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    g.moveTo(px + Math.cos(a) * 0.08 * r, py + Math.sin(a) * 0.08 * r);
    g.lineTo(px + Math.cos(a) * 0.3 * r, py + Math.sin(a) * 0.28 * r);
  }
  g.strokeStyle = 'rgba(120,70,15,0.45)';
  g.lineWidth = LW.fine * 1.4;
  g.stroke();
  dome();
  g.fillStyle = lin(g, x - r, y - 1.44 * r, x + r, y - 0.4 * r, [
    [0, '#f8d478'],
    [0.5, col],
    [1, '#9a661a'],
  ]);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = LW.sil;
  g.lineJoin = 'round';
  g.stroke();
  // knit ribs converging on the crown
  g.beginPath();
  for (let i = -5; i <= 5; i++) {
    const u = i / 5.6;
    g.moveTo(x + u * 1.08 * r, y - (0.6 + 0.3 * (1 - u * u)) * r);
    g.quadraticCurveTo(x + u * 0.8 * r, y - 1.22 * r, x + 0.04 * r + u * 0.26 * r, y - 1.42 * r);
  }
  g.strokeStyle = 'rgba(120,70,10,0.4)';
  g.lineWidth = 0.7;
  g.stroke();
  rimEdge(g, dome, 0.7, 1.4);
  // the folded cuff, ribbed
  cuff();
  g.fillStyle = lin(g, 0, y - 0.95 * r, 0, y - 0.2 * r, [
    [0, '#f4c458'],
    [0.6, '#d89a2e'],
    [1, '#9a6618'],
  ]);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  for (let i = -9; i <= 9; i++) {
    const u = i / 9.6;
    const bx = x + u * 1.1 * r;
    g.moveTo(bx, y - (0.62 + 0.34 * (1 - u * u)) * r);
    g.lineTo(bx, y - (0.18 + 0.32 * (1 - u * u)) * r);
  }
  g.strokeStyle = 'rgba(110,60,10,0.45)';
  g.lineWidth = 0.75;
  g.stroke();
  rimEdge(g, cuff, 0.55, 1.1);
  // the gold pine pin on the cuff
  const qx = x + 0.6 * r;
  const qy = y - 0.5 * r;
  g.beginPath();
  g.moveTo(qx, qy - 3.4);
  g.lineTo(qx + 2.4, qy + 1.6);
  g.lineTo(qx - 2.4, qy + 1.6);
  g.closePath();
  g.fillStyle = lin(g, qx - 2, qy - 3, qx + 2, qy + 2, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  gem(g, qx, qy + 0.2, 0.95, '#4ac86a', { setting: null, glow: 0.4 });
  glint(g, qx - 0.6, qy - 1.4, 4, 6.3, 3.6);
}

function halAxe(g: G, rig: HeadRig, col: string): void {
  const T = bustTime();
  const { x0, y0, x1, y1 } = AXE;
  const ang = Math.atan2(y1 - y0, x1 - x0);
  // the hickory haft
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo((x0 + x1) / 2 + 1.2, (y0 + y1) / 2, x1, y1);
    },
    3.2,
    lin(g, x1 - 3, 0, x1 + 3, 0, [
      [0, '#e8b070'],
      [0.5, '#b87a40'],
      [1, '#6a4020'],
    ]),
    '#2a1608',
    'rgba(255,236,200,0.75)',
  );
  // the steel head: a poll behind, a broad curved bit
  g.save();
  g.translate(x1, y1);
  g.rotate(ang + Math.PI / 2);
  g.scale(0.92, 0.92);
  const head = (): void => {
    g.beginPath();
    g.moveTo(5, -6);
    g.lineTo(5, 5.4);
    g.lineTo(-2.6, 4.6);
    g.bezierCurveTo(-6.5, 6, -10.5, 8.5, -14.5, 12);
    g.quadraticCurveTo(-19.6, -0.5, -14.5, -13.4);
    g.bezierCurveTo(-10.5, -9.6, -6.5, -6.8, -2.6, -5.4);
    g.closePath();
  };
  head();
  g.fillStyle = lin(g, -16, -12, 6, 6, [
    [0, '#eef2f8'],
    [0.35, '#a8b2c0'],
    [0.7, '#6a7484'],
    [1, '#3a4250'],
  ]);
  g.fill();
  g.save();
  head();
  g.clip();
  // the honed edge
  g.beginPath();
  g.moveTo(-15.2, 13);
  g.quadraticCurveTo(-20.4, -0.5, -15.2, -14.4);
  g.strokeStyle = 'rgba(244,250,255,0.95)';
  g.lineWidth = 3.6;
  g.stroke();
  // a gleam sweeping across the steel now and then
  const u = T ? cyc(3.8, 1.4) : 1;
  if (u < 0.24) {
    const gx = 8 - (u / 0.24) * 30;
    g.fillStyle = lin(g, gx - 3.5, 0, gx + 3.5, 0, [
      [0, 'rgba(255,255,255,0)'],
      [0.5, 'rgba(255,255,255,0.9)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.beginPath();
    g.moveTo(gx - 3.5 - 6, -16);
    g.lineTo(gx + 3.5 - 6, -16);
    g.lineTo(gx + 3.5 + 6, 16);
    g.lineTo(gx - 3.5 + 6, 16);
    g.closePath();
    g.fill();
  }
  g.restore();
  head();
  g.strokeStyle = '#1c1e28';
  g.lineWidth = LW.sil / 0.92;
  g.lineJoin = 'round';
  g.stroke();
  // the bevel line and a brass collar round the eye
  g.beginPath();
  g.moveTo(-11.5, 9.4);
  g.quadraticCurveTo(-15.4, -0.5, -11.5, -10.6);
  g.strokeStyle = 'rgba(40,46,60,0.5)';
  g.lineWidth = 0.6;
  g.stroke();
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(1.2, -6);
      g.lineTo(1.2, 5.6);
    },
    1.6,
  );
  g.restore();
  // the blade's horn catches the light
  const hx = x1 + (-14.5 * Math.cos(ang + Math.PI / 2) - -13.4 * Math.sin(ang + Math.PI / 2)) * 0.92;
  const hy = y1 + (-14.5 * Math.sin(ang + Math.PI / 2) + -13.4 * Math.cos(ang + Math.PI / 2)) * 0.92;
  glint(g, hx, hy, 7, 3.8, 0.4);
  // the rolled sleeve, the forearm and the hand on the haft
  const sleeve = (): void => {
    g.beginPath();
    g.moveTo(25, 104);
    g.bezierCurveTo(27, 100, 29, 98, 31, 96.6);
    g.lineTo(45.6, 96.4);
    g.bezierCurveTo(47.4, 99, 49, 101.5, 50, 104);
    g.closePath();
  };
  const fore = (): void => {
    g.beginPath();
    g.moveTo(31.6, 88);
    g.lineTo(42.4, 87.4);
    g.lineTo(45, 98);
    g.lineTo(31, 98.4);
    g.closePath();
  };
  fore();
  g.fillStyle = lin(g, 31, 0, 45, 0, [
    [0, rig.skin.base],
    [1, rig.skin.low],
  ]);
  g.fill();
  g.strokeStyle = rig.skin.line;
  g.lineWidth = LW.inner;
  g.stroke();
  sleeve();
  g.fillStyle = clothFill(g, 26, 96, 50, 104, col);
  g.fill();
  g.strokeStyle = '#2a0c08';
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  g.moveTo(30, 96.8);
  g.quadraticCurveTo(38, 94.4, 46.4, 96.6);
  g.lineTo(47, 99.6);
  g.quadraticCurveTo(38.4, 97.8, 29.4, 100.2);
  g.closePath();
  g.fillStyle = tint(col, -0.25);
  g.fill();
  g.strokeStyle = '#2a0c08';
  g.lineWidth = LW.inner;
  g.stroke();
  const t0 = (86 - y0) / (y1 - y0);
  handGrip(g, x0 + (x1 - x0) * t0 + 0.6, 86, 1.2, ang, rig.skin);
}

// ------------------------------------------------------------------ Finn Frostwhistle

/** Finn's rigs: turned toward the slingshot he draws on the right, his owl on the other shoulder. */
const FINN_HEAD = { x: 45, y: 43.5, r: 15.5, tilt: 0.06, turn: 0.18, shape: 'soft' } as const;
const FINN_BODY: BodyRig = { x: 45, neckY: 69, shoulderY: 75, w: 29, turn: 0.25, neck: 6.5 };
/** The slingshot: the hand holding it out and the hand drawing the pouch back. */
const SLING = { fx: 85, fy: 60, px: 66, py: 61 } as const;

function finn(g: G): void {
  const rig: HeadRig = { ...FINN_HEAD, skin: SKINS.porcelain };
  const col = '#4ab8e8';
  const col2 = '#123448';
  const hair = hairTone('#e8c860', { light: '#fff2a8', dark: '#a8781e', line: '#5a3a0e', sheen: '#fffbe6' });
  glow(g, 48, 46, 52, 'rgba(160,220,255,0.85)', 0.26);
  // wind streaks blowing past
  windStreaks(g);
  // the long end of his scarf streaming out behind him
  scarfTail(g, 36, 70, Math.PI + 0.62, 46, 8.4, col, 0);
  finnBody(g, col, col2);
  bustDress(g);
  paintNeck(g, rig, { w: 4.6, to: 70 });
  finnScarf(g, col);
  withHead(g, rig, () => finnHead(g, rig, hair));
  owl(g, 20.5, 64, 1.05);
  finnSlingshot(g, rig, col2);
  snowfall(g, 1606, 12, 0.95);
}

/** Thin streaks of wind sweeping across the card (still at t = 0). */
function windStreaks(g: G): void {
  const T = bustTime();
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 0.7;
  for (let i = 0; i < 4; i++) {
    const u = T ? cyc(2.6 + i * 0.5, i * 0.37) : (i + 0.5) / 4;
    const x = 104 - u * 120;
    const y = 18 + i * 21 + (i % 2) * 6;
    g.globalAlpha = 0.5 * Math.sin(u * Math.PI);
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x - 6, y - 2.4, x - 12, y + 1.6, x - 20, y - 1);
    g.stroke();
  }
  g.restore();
}

/** A scarf end streaming from (x, y) along `ang`: white stripes, a fringed tip, fluttering. */
function scarfTail(
  g: G,
  x: number,
  y: number,
  ang: number,
  len: number,
  w: number,
  col: string,
  ph: number,
): void {
  const T = bustTime();
  const n = 14;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const L: number[] = [];
  const R: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const off =
      -5 * s * s + (T ? (1 + 3.4 * s) * Math.sin(T * 5.2 + ph - s * 6.5) * Math.min(1, s / 0.15) : 0);
    const px = x + ca * len * s - sa * off;
    const py = y + sa * len * s + ca * off;
    const hw = (w / 2) * (1 - 0.18 * s) * (0.82 + 0.18 * Math.cos(s * 3 - T * 5 + ph));
    L.push(px - sa * hw, py + ca * hw);
    R.push(px + sa * hw, py - ca * hw);
  }
  const at = (arr: number[], s: number): [number, number] => {
    const f = s * n;
    const i = Math.min(n - 1, Math.floor(f));
    const u = f - i;
    return [arr[i * 2]! * (1 - u) + arr[i * 2 + 2]! * u, arr[i * 2 + 1]! * (1 - u) + arr[i * 2 + 3]! * u];
  };
  const band = (): void => {
    g.beginPath();
    g.moveTo(L[0]!, L[1]!);
    for (let i = 1; i <= n; i++) g.lineTo(L[i * 2]!, L[i * 2 + 1]!);
    for (let i = n; i >= 0; i--) g.lineTo(R[i * 2]!, R[i * 2 + 1]!);
    g.closePath();
  };
  band();
  g.fillStyle = lin(g, x, y, x + ca * len, y + sa * len, [
    [0, tint(col, -0.45)],
    [0.45, col],
    [1, tint(col, 0.2)],
  ]);
  g.fill();
  // white stripes near the end
  g.beginPath();
  for (const [s0, s1] of [
    [0.6, 0.66],
    [0.72, 0.78],
  ] as const) {
    const a = at(L, s0);
    const b = at(L, s1);
    const c = at(R, s1);
    const d = at(R, s0);
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.lineTo(c[0], c[1]);
    g.lineTo(d[0], d[1]);
    g.closePath();
  }
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.92;
  g.fill();
  g.globalAlpha = 1;
  band();
  g.strokeStyle = tint(col, -0.72);
  g.lineWidth = LW.inner;
  g.lineJoin = 'round';
  g.stroke();
  // the fold down its middle and the fringe off the end
  g.beginPath();
  for (let i = 1; i < n; i++) {
    const mx = (L[i * 2]! + R[i * 2]!) / 2;
    const my = (L[i * 2 + 1]! + R[i * 2 + 1]!) / 2;
    if (i === 1) g.moveTo(mx, my);
    else g.lineTo(mx, my);
  }
  g.strokeStyle = tint(col, -0.5);
  g.globalAlpha = 0.5;
  g.lineWidth = LW.fine;
  g.stroke();
  g.globalAlpha = 1;
  const ex = L[n * 2]! - L[n * 2 - 2]!;
  const ey = L[n * 2 + 1]! - L[n * 2 - 1]!;
  const el = Math.hypot(ex, ey) || 1;
  g.beginPath();
  for (let k = 0; k <= 4; k++) {
    const u = k / 4;
    const bx = L[n * 2]! * (1 - u) + R[n * 2]! * u;
    const by = L[n * 2 + 1]! * (1 - u) + R[n * 2 + 1]! * u;
    g.moveTo(bx, by);
    g.lineTo(bx + (ex / el) * 2.6, by + (ey / el) * 2.6);
  }
  g.strokeStyle = tint(col, -0.2);
  g.lineWidth = 0.8;
  g.lineCap = 'round';
  g.stroke();
}

function finnBody(g: G, col: string, col2: string): void {
  const b = FINN_BODY;
  // a padded navy jacket, quilted
  bodyPath(g, b);
  g.fillStyle = clothFill(g, 16, 70, 80, 104, tint(col2, 0.2));
  g.fill();
  g.strokeStyle = '#050e16';
  g.lineWidth = LW.sil;
  g.stroke();
  g.save();
  bodyPath(g, b);
  g.clip();
  g.beginPath();
  for (const yy of [84, 94]) {
    g.moveTo(10, yy + 5);
    g.quadraticCurveTo(46, yy - 3, 84, yy + 5);
  }
  g.strokeStyle = 'rgba(2,10,20,0.55)';
  g.lineWidth = 0.9;
  g.stroke();
  g.beginPath();
  for (const yy of [85.1, 95.1]) {
    g.moveTo(10, yy + 5);
    g.quadraticCurveTo(46, yy - 3, 84, yy + 5);
  }
  g.strokeStyle = 'rgba(160,210,240,0.3)';
  g.lineWidth = 0.6;
  g.stroke();
  g.restore();
  rimLight(g, () => bodyPath(g, b), 0.65);
  // the front opening, brass buttons
  g.beginPath();
  g.moveTo(47.5, 76);
  g.lineTo(48.5, 104);
  g.strokeStyle = 'rgba(2,8,16,0.6)';
  g.lineWidth = 1;
  g.stroke();
  for (const yy of [86, 96]) gem(g, 51.2, yy, 1.1, '#e0b04a', { setting: GOLD, glow: 0 });
  // the satchel strap across his chest, a gold buckle and his scout badge
  const strap = (): void => {
    g.beginPath();
    g.moveTo(58, 72);
    g.lineTo(66, 74.6);
    g.lineTo(33, 104);
    g.lineTo(23.5, 104);
    g.closePath();
  };
  strap();
  g.fillStyle = lin(g, 30, 72, 64, 104, [
    [0, '#b07a42'],
    [1, '#5a3418'],
  ]);
  g.fill();
  g.strokeStyle = '#2a1608';
  g.lineWidth = LW.inner;
  g.stroke();
  embroidery(
    g,
    [
      [63.4, 75],
      [29.6, 104],
    ],
    'rgba(255,226,180,0.85)',
    { kind: 'dots', step: 2.4, size: 0.55 },
  );
  goldEdge(g, () => {
    g.beginPath();
    g.rect(49.4, 84.2, 5.2, 4.4);
  });
  // the scout badge: a gold star round an ice-blue stone
  const sx = 32.6;
  const sy = 98.6;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr2 = i % 2 ? 1.6 : 3.6;
    if (i === 0) g.moveTo(sx + Math.cos(a) * rr2, sy + Math.sin(a) * rr2);
    else g.lineTo(sx + Math.cos(a) * rr2, sy + Math.sin(a) * rr2);
  }
  g.closePath();
  g.fillStyle = lin(g, sx - 3, sy - 3, sx + 3, sy + 3, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  gem(g, sx, sy + 0.2, 1.1, col, { setting: null, glow: 0.5 });
  glint(g, sx - 0.8, sy - 1.6, 4.5, 5.1, 1.9);
}

/** The scarf wound round his neck, its short end hanging down his chest. */
function finnScarf(g: G, col: string): void {
  const T = bustTime();
  const sw = T ? 0.6 * wave(2.4) : 0;
  const tail = (): void => {
    g.beginPath();
    g.moveTo(37.6, 73);
    g.lineTo(45.6, 73.6);
    g.quadraticCurveTo(46.4, 86, 46.4 + sw, 95);
    g.lineTo(38.4 + sw, 96);
    g.quadraticCurveTo(38.6, 85, 37.6, 73);
    g.closePath();
  };
  tail();
  g.fillStyle = lin(g, 37, 73, 47, 96, [
    [0, tint(col, 0.2)],
    [1, tint(col, -0.4)],
  ]);
  g.fill();
  g.beginPath();
  g.rect(37 + sw * 0.8, 86, 10, 1.8);
  g.rect(37 + sw * 0.9, 89.4, 10, 1.8);
  g.fillStyle = '#ffffff';
  g.fill();
  tail();
  g.strokeStyle = tint(col, -0.72);
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (let k = 0; k < 5; k++) {
    g.moveTo(39 + sw + k * 1.75, 95.8 - k * 0.2);
    g.lineTo(38.8 + sw + k * 1.75, 98.6 - k * 0.2);
  }
  g.strokeStyle = tint(col, -0.25);
  g.lineWidth = 0.9;
  g.lineCap = 'round';
  g.stroke();
  const wrap = (): void => {
    g.beginPath();
    g.moveTo(34.6, 64.6);
    g.bezierCurveTo(41, 70, 54, 70, 60.4, 64.4);
    g.quadraticCurveTo(63.6, 69.4, 61.6, 75);
    g.bezierCurveTo(54, 80, 40, 80, 33.2, 75.4);
    g.quadraticCurveTo(31.4, 70, 34.6, 64.6);
    g.closePath();
  };
  wrap();
  g.fillStyle = lin(g, 33, 64, 62, 80, [
    [0, tint(col, 0.35)],
    [0.5, col],
    [1, tint(col, -0.45)],
  ]);
  g.fill();
  g.strokeStyle = tint(col, -0.72);
  g.lineWidth = LW.sil;
  g.stroke();
  folds(
    g,
    [
      { x0: 35, y0: 70, x1: 60, y1: 70.4, bend: 3.4, w: 1 },
      { x0: 38, y0: 74.6, x1: 57, y1: 74.8, bend: 2.2, w: 0.8 },
    ],
    tint(col, -0.5),
    tint(col, 0.5),
  );
  rimLight(g, wrap, 0.6);
}

function finnHead(g: G, rig: HeadRig, hair: HairTone): void {
  const { x, y, r } = rig;
  const m = faceMarks(rig);
  const k = m.k;
  const spec: FaceSpec = {
    eye: 'young',
    iris: '#2ea4f0',
    lash: '#3a2414',
    brow: '#c08a2a',
    browW: 1.3,
    expr: { mouth: 'grin', tilt: -0.4, arch: 1.5, raise: 0.5, raiseR: 1.2, lid: 0, squint: 0.35, blush: 1 },
    look: 0.3,
    ears: false,
    phase: 1.9,
  };
  headUnder(g, rig, spec, () => {
    // freckles across his nose and cheeks
    g.fillStyle = 'rgba(190,100,60,0.55)';
    g.beginPath();
    const fr = rnd(1606);
    for (const p of [m.eyeL, m.eyeR])
      for (let i = 0; i < 5; i++) {
        const fx = p[0] + (fr() - 0.5) * 6 * k + (m.nose[0] - p[0]) * 0.3;
        const fy = p[1] + (5.4 + fr() * 2.2) * k;
        g.moveTo(fx + 0.42 * k, fy);
        g.arc(fx, fy, 0.42 * k, 0, TAU);
      }
    g.fill();
  });
  // the blond fringe spilling out under the cap, its shadow on his brow
  const fr = fringeLocks(rig, {
    n: 7,
    part: -0.25,
    sweep: 0.35,
    reach: -0.1,
    sideReach: 0.5,
    w: 0.5,
    jag: 0.14,
    seed: 9,
    strands: 1,
  });
  fringeShadow(g, rig, fr, 2);
  paintLocks(g, fr, { tone: hair, y0: y - r, y1: y + 0.2 * r, rim: 0.5, ring: rig, ringR: 0.62 });
  // tufts sticking out at the sides
  paintLocks(
    g,
    sideLocks(rig, { len: 0.62, n: 2, w: 0.34, curl: -0.4, sway: 0.08 }).map((l) => ({
      ...l,
      ang: l.ang + Math.sign(l.x - x) * -0.5,
    })),
    { tone: hair, strands: false, rim: 0.4 },
  );
  aviatorCap(g, rig);
  paintBrows(g, rig, spec, 0.9);
}

/** The leather aviator cap: a stitched dome, brass goggles, a fleece rim, ear flaps and a feather. */
function aviatorCap(g: G, rig: HeadRig): void {
  const T = bustTime();
  const { x, y, r } = rig;
  const leather = '#8a5a32';
  const line = '#2a1608';
  const fleece = hairTone('#f2e4c8', {
    light: '#fffaf0',
    dark: '#b8a080',
    line: '#5a4630',
    sheen: '#ffffff',
  });
  // the ear flaps, swinging a little
  const flaps: [number, number, number][] = [];
  for (const sd of [-1, 1] as const) {
    const sw = T ? 0.05 * wave(2.6, sd) : 0;
    g.save();
    g.translate(x + sd * 1.02 * r, y - 0.15 * r);
    g.rotate(sd * 0.08 + sw);
    const flap = (): void => {
      g.beginPath();
      g.moveTo(-0.24 * r, 0);
      g.bezierCurveTo(-0.28 * r, 0.4 * r, -0.26 * r, 0.7 * r, -0.12 * r, 0.92 * r);
      g.quadraticCurveTo(0.04 * r, 1.0 * r, 0.2 * r, 0.9 * r);
      g.bezierCurveTo(0.3 * r, 0.66 * r, 0.3 * r, 0.36 * r, 0.24 * r, 0);
      g.closePath();
    };
    flap();
    g.fillStyle = lin(g, -0.25 * r, 0, 0.3 * r, r, [
      [0, '#c08a58'],
      [0.5, leather],
      [1, '#4a2a14'],
    ]);
    g.fill();
    g.strokeStyle = line;
    g.lineWidth = LW.sil;
    g.stroke();
    embroidery(
      g,
      [
        [-0.12 * r, 0.1 * r],
        [-0.14 * r, 0.6 * r],
        [0.02 * r, 0.82 * r],
        [0.14 * r, 0.6 * r],
        [0.12 * r, 0.1 * r],
      ],
      'rgba(255,226,180,0.8)',
      { kind: 'dots', step: 1.8, size: 0.45 },
    );
    g.restore();
    // the fleece lining fluffed out round the bottom (painted with the rim's fleece below)
    const c = Math.cos(sd * 0.08 + sw);
    const s = Math.sin(sd * 0.08 + sw);
    const ox = x + sd * 1.02 * r;
    const oy = y - 0.15 * r;
    const P = (px: number, py: number): Pt => [ox + px * c - py * s, oy + px * s + py * c];
    for (const [qx, qy] of [
      [-0.24, 0.78],
      [-0.1, 0.94],
      [0.08, 0.96],
      [0.22, 0.82],
    ] as const) {
      const p = P(qx * r, qy * r);
      flaps.push([p[0], p[1], 1.9]);
    }
  }
  // the dome
  const dome = (): void => {
    g.beginPath();
    g.moveTo(x - 1.12 * r, y - 0.02 * r);
    g.bezierCurveTo(x - 1.22 * r, y - 1.0 * r, x - 0.66 * r, y - 1.34 * r, x, y - 1.34 * r);
    g.bezierCurveTo(x + 0.66 * r, y - 1.34 * r, x + 1.22 * r, y - 1.0 * r, x + 1.12 * r, y - 0.02 * r);
    g.quadraticCurveTo(x, y - 1.0 * r, x - 1.12 * r, y - 0.02 * r);
    g.closePath();
  };
  dome();
  g.fillStyle = lin(g, x - r, y - 1.34 * r, x + r, y, [
    [0, '#d0a070'],
    [0.45, leather],
    [1, '#4a2a14'],
  ]);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = LW.sil;
  g.lineJoin = 'round';
  g.stroke();
  // seams and their stitching
  g.beginPath();
  g.moveTo(x + 0.02 * r, y - 1.34 * r);
  g.quadraticCurveTo(x + 0.08 * r, y - 0.95 * r, x + 0.04 * r, y - 0.56 * r);
  g.moveTo(x - 0.6 * r, y - 1.2 * r);
  g.quadraticCurveTo(x - 0.78 * r, y - 0.8 * r, x - 0.8 * r, y - 0.38 * r);
  g.moveTo(x + 0.62 * r, y - 1.2 * r);
  g.quadraticCurveTo(x + 0.8 * r, y - 0.8 * r, x + 0.82 * r, y - 0.38 * r);
  g.strokeStyle = 'rgba(42,22,8,0.6)';
  g.lineWidth = LW.inner;
  g.stroke();
  embroidery(
    g,
    [
      [x + 0.1 * r, y - 1.3 * r],
      [x + 0.15 * r, y - 0.95 * r],
      [x + 0.12 * r, y - 0.62 * r],
    ],
    'rgba(255,226,180,0.75)',
    { kind: 'dots', step: 1.8, size: 0.4 },
  );
  rimEdge(g, dome, 0.6, 1.3);
  g.fillStyle = 'rgba(255,240,220,0.3)';
  g.beginPath();
  g.ellipse(x - 0.4 * r, y - 1.05 * r, 0.36 * r, 0.14 * r, -0.4, 0, TAU);
  g.fill();
  // brass goggles pushed up on the cap
  const gy = y - 0.84 * r;
  g.beginPath();
  g.moveTo(x - 1.1 * r, gy + 0.22 * r);
  g.quadraticCurveTo(x, gy - 0.3 * r, x + 1.1 * r, gy + 0.22 * r);
  g.strokeStyle = '#2a1608';
  g.lineWidth = 2.6;
  g.stroke();
  g.strokeStyle = '#5a3a20';
  g.lineWidth = 1.6;
  g.stroke();
  for (const sd of [-1, 1] as const) {
    const lx = x + sd * 0.36 * r;
    ellipse(g, lx, gy, 0.3 * r, 0.26 * r);
    g.fillStyle = lin(g, lx - 3, gy - 3, lx + 3, gy + 3, [
      [0, GOLD.hi],
      [0.5, GOLD.base],
      [1, GOLD.low],
    ]);
    g.fill();
    g.strokeStyle = GOLD.line;
    g.lineWidth = LW.inner;
    g.stroke();
    ellipse(g, lx, gy, 0.21 * r, 0.18 * r);
    g.fillStyle = lin(g, 0, gy - 2.8, 0, gy + 2.8, [
      [0, '#1c4a6a'],
      [0.55, '#4ab8e8'],
      [1, '#c8f2ff'],
    ]);
    g.fill();
  }
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    const lx = x + sd * 0.36 * r;
    g.moveTo(lx - 0.14 * r, gy + 0.02 * r);
    g.lineTo(lx - 0.02 * r, gy - 0.12 * r);
    g.lineTo(lx + 0.03 * r, gy - 0.08 * r);
    g.lineTo(lx - 0.09 * r, gy + 0.06 * r);
    g.closePath();
  }
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.85;
  g.fill();
  g.globalAlpha = 1;
  glint(g, x + 0.3 * r, gy - 0.12 * r, 5.5, 4.8, 3.3);
  // the fleece rim along the front edge, and the flaps' lining
  const fr = rnd(83);
  const rim = along(
    cubic([x - 1.12 * r, y], [x - 0.6 * r, y - 0.64 * r], [x + 0.6 * r, y - 0.64 * r], [x + 1.12 * r, y], 12),
    15,
  ).map(([px, py, nx, ny], i): [number, number, number] => {
    const j = (fr() - 0.5) * 1.2 + (i % 2 ? 0.5 : -0.3);
    return [px + nx * j, py + ny * j, 1.6 + fr() * 0.9];
  });
  fluff(g, [...rim, ...flaps], fleece, y - 0.7 * r, y + r);
  // a feather tucked in at the side, streaming in the wind
  g.save();
  g.translate(x - 0.92 * r, y - 0.72 * r);
  g.rotate(-1.05 + (T ? 0.08 * wave(3.3) + 0.04 * wave(7.1) : 0));
  const bend = T ? 1.2 * wave(4.1, 0.6) : 0;
  const plume = (): void => {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-3.6, -5, -4 + bend * 0.4, -12, -1.4 + bend, -18.5);
    g.bezierCurveTo(2.6 + bend * 0.6, -12, 3, -5, 0, 0);
    g.closePath();
  };
  plume();
  g.fillStyle = lin(g, 0, 0, 0, -18, [
    [0, '#9a2a14'],
    [0.6, '#e8602a'],
    [1, '#fff0d8'],
  ]);
  g.fill();
  g.strokeStyle = '#3a0e06';
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (const yy of [-5, -9, -13]) {
    g.moveTo(-3.4, yy + 1.4);
    g.lineTo(-0.4 + bend * 0.2 * (-yy / 13), yy - 0.4);
  }
  g.moveTo(0, 0.8);
  g.quadraticCurveTo(0.2 + bend * 0.3, -9, -1.2 + bend, -17.6);
  g.strokeStyle = 'rgba(255,236,210,0.85)';
  g.lineWidth = LW.fine * 1.4;
  g.stroke();
  g.restore();
}

function finnSlingshot(g: G, rig: HeadRig, col2: string): void {
  const T = bustTime();
  const sk = rig.skin;
  const { fx, fy, px, py } = SLING;
  const pull = T ? 0.6 * wave(1.7) : 0;
  const pX = px - pull;
  const pY = py + pull * 0.3;
  // the drawing arm: a padded sleeve from below to the hand at his chin
  const arm = (): void => {
    g.beginPath();
    g.moveTo(53, 104);
    g.bezierCurveTo(56, 88, 60, 74, pX - 4, pY + 4);
    g.lineTo(pX + 5, pY + 6);
    g.bezierCurveTo(70, 80, 70, 92, 69, 104);
    g.closePath();
  };
  arm();
  g.fillStyle = clothFill(g, 54, 64, 72, 104, tint(col2, 0.25));
  g.fill();
  g.strokeStyle = '#050e16';
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, arm, 0.55);
  // the holding arm, from the right edge out to the slingshot
  const arm2 = (): void => {
    g.beginPath();
    g.moveTo(101, 76);
    g.bezierCurveTo(96, 72, 92, 68, fx + 1, fy + 3.6);
    g.lineTo(fx + 4, fy + 11);
    g.bezierCurveTo(92, 82, 97, 88, 101, 92);
    g.closePath();
  };
  arm2();
  g.fillStyle = clothFill(g, 84, 62, 100, 92, tint(col2, 0.25));
  g.fill();
  g.strokeStyle = '#050e16';
  g.lineWidth = LW.sil;
  g.stroke();
  rimLight(g, arm2, 0.55);
  // cuffs of cream fleece
  g.beginPath();
  g.moveTo(fx - 0.6, fy + 4.4);
  g.lineTo(fx + 4.6, fy + 10.6);
  g.moveTo(pX - 4.4, pY + 5);
  g.lineTo(pX + 5.6, pY + 6.6);
  g.strokeStyle = '#3a2a1a';
  g.lineWidth = 3.8;
  g.lineCap = 'round';
  g.stroke();
  g.strokeStyle = '#f4e8d0';
  g.lineWidth = 2.6;
  g.stroke();
  // the slingshot: a forked stick, the band drawn back to the pouch
  const tl: Pt = [fx - 6.4, fy - 19];
  const tr: Pt = [fx + 5.2, fy - 18];
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(fx, fy + 4);
      g.lineTo(fx - 0.2, fy - 9);
      g.quadraticCurveTo(fx - 5.4, fy - 12, tl[0], tl[1]);
      g.moveTo(fx - 0.2, fy - 9);
      g.quadraticCurveTo(fx + 4.6, fy - 11.5, tr[0], tr[1]);
    },
    2.8,
    '#b07a42',
    '#2a1608',
    'rgba(255,232,196,0.7)',
  );
  // the pellet's glow: a flare shot ready to fly
  const fl = T ? 0.85 + 0.15 * wave(6.3) : 0.85;
  glow(g, pX + 3, pY - 3, 12 * fl, 'rgba(255,240,150,0.95)', 0.75);
  g.beginPath();
  g.moveTo(tl[0], tl[1]);
  g.lineTo(pX + 1.6, pY - 3.4);
  g.lineTo(tr[0], tr[1]);
  g.strokeStyle = '#7a1a10';
  g.lineWidth = 1.5;
  g.lineJoin = 'round';
  g.stroke();
  g.strokeStyle = '#e04a32';
  g.lineWidth = 0.8;
  g.stroke();
  ellipse(g, pX + 2.2, pY - 2.4, 3.2, 2.2, -0.6);
  g.fillStyle = '#6a4022';
  g.fill();
  g.strokeStyle = '#2a1608';
  g.lineWidth = LW.inner;
  g.stroke();
  ellipse(g, pX + 2.8, pY - 3.6, 2.1, 2.1);
  g.fillStyle = rad(g, pX + 2.8, pY - 3.6, 2.3, [
    [0, '#ffffff'],
    [0.5, '#fff6c0'],
    [1, '#ffd060'],
  ]);
  g.fill();
  if (T) {
    sparkle(g, pX + 2.6, pY - 3.8, 4.5 * fl, '#ffffff', 0.9, T * 0.8);
    for (let i = 0; i < 3; i++) {
      const u = cyc(1.3 + i * 0.2, i * 0.4);
      sparkle(
        g,
        pX + 3 + Math.cos(i * 2.1) * (3 + u * 7),
        pY - 4 + Math.sin(i * 2.1) * (3 + u * 7) - u * 3,
        1.8 * (1 - u),
        'rgba(255,240,170,1)',
        1 - u,
      );
    }
  }
  // the hands: one round the handle, one pinching the pouch
  handGrip(g, fx, fy, 1.02, -Math.PI / 2 + 0.04, sk);
  handGrip(g, pX - 0.6, pY + 1.6, 0.92, -0.5, sk);
}

/** The snowy owl on his shoulder: it blinks, and now and then turns its head. */
function owl(g: G, x: number, y: number, s: number): void {
  const T = bustTime();
  const fur = hairTone('#f2f6f9', { light: '#ffffff', dark: '#9fb2c2', line: '#2e3a4a', sheen: '#ffffff' });
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  const tu = cyc(6.6, 2.2);
  const turn = T ? Math.min(1, 1.6 * bump(tu, 0.5, 0.86)) * (Math.floor((T + 2.2) / 6.6) % 2 ? 1 : -1) : 0;
  const bu = cyc(3.1, 0.7);
  const shut = T ? Math.max(bump(bu, 0.84, 0.94), bump(cyc(9.3, 4.4), 0.9, 0.96)) : 0;
  // the body and folded wings
  const body = (): void => {
    g.beginPath();
    g.moveTo(0, -8);
    g.bezierCurveTo(7.4, -8, 9.4, -2, 8.8, 4);
    g.bezierCurveTo(8.2, 9, 4.2, 11, 0, 11);
    g.bezierCurveTo(-4.2, 11, -8.2, 9, -8.8, 4);
    g.bezierCurveTo(-9.4, -2, -7.4, -8, 0, -8);
    g.closePath();
  };
  body();
  g.fillStyle = rad(
    g,
    -1,
    0,
    12,
    [
      [0, '#ffffff'],
      [0.6, '#eef3f7'],
      [1, '#a6b8c8'],
    ],
    -2,
    -2,
    0,
  );
  g.fill();
  g.strokeStyle = fur.line;
  g.lineWidth = LW.sil;
  g.stroke();
  // dark speckles in chevrons
  g.beginPath();
  for (const [dx, dy] of [
    [-3, 2],
    [2, 3.4],
    [-1, 6],
    [4, 6.4],
    [-5, 5],
    [0.6, 0],
  ] as const) {
    g.moveTo(dx - 1, dy);
    g.quadraticCurveTo(dx, dy + 0.9, dx + 1, dy);
    g.lineTo(dx, dy + 0.4);
    g.closePath();
  }
  g.fillStyle = 'rgba(52,64,84,0.65)';
  g.fill();
  const wings: Lock[] = [-1, 1].map((sd, i) => ({
    x: sd * 6.6,
    y: -4.4,
    ang: Math.PI / 2 - sd * 0.3,
    len: 14.5,
    w: 7.2,
    curve: sd * 0.5,
    flick: sd * 0.2,
    sway: 0.02,
    ph: i,
    taper: 0.9,
    sheen: [0.08, 0.3],
  }));
  paintLocks(g, wings, { tone: fur, shadow: 0.5, strands: false, sep: 0.5, rim: 0.5 });
  g.beginPath();
  for (const sd of [-1, 1] as const)
    for (const kk of [0, 1, 2]) {
      g.moveTo(sd * (7.6 - kk * 0.4) + 0.9, 0.6 + kk * 3);
      g.ellipse(sd * (7.6 - kk * 0.4), 0.6 + kk * 3, 0.9, 0.5, sd * 0.6, 0, TAU);
    }
  g.fill();
  // feet gripping his shoulder
  g.beginPath();
  for (const sd of [-1, 1] as const)
    for (const kk of [-1, 0, 1]) {
      g.moveTo(sd * 3 + kk * 1.1, 9.6);
      g.quadraticCurveTo(sd * 3 + kk * 1.6, 12, sd * 3 + kk * 1.9, 12.4);
    }
  g.strokeStyle = '#3a3036';
  g.lineWidth = 1.1;
  g.lineCap = 'round';
  g.stroke();
  // the head, turning
  g.save();
  g.translate(turn * 1.2, -10);
  g.rotate(turn * 0.12);
  const headP = (): void => {
    g.beginPath();
    g.moveTo(0, -6.8);
    g.bezierCurveTo(5.6, -6.8, 8.2, -3.6, 8, 0.6);
    g.bezierCurveTo(7.8, 4.6, 4.4, 6.6, 0, 6.6);
    g.bezierCurveTo(-4.4, 6.6, -7.8, 4.6, -8, 0.6);
    g.bezierCurveTo(-8.2, -3.6, -5.6, -6.8, 0, -6.8);
    g.closePath();
  };
  headP();
  g.fillStyle = rad(
    g,
    0,
    0,
    9,
    [
      [0, '#ffffff'],
      [0.7, '#eef3f7'],
      [1, '#aebecc'],
    ],
    -2,
    -2.5,
    0,
  );
  g.fill();
  g.strokeStyle = fur.line;
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  for (const [dx, dy] of [
    [-3, -4.6],
    [0.5, -5.4],
    [3.5, -4.4],
  ] as const) {
    g.moveTo(dx + turn * 2 + 0.8, dy);
    g.ellipse(dx + turn * 2, dy, 0.8, 0.45, 0, 0, TAU);
  }
  g.fillStyle = 'rgba(52,64,84,0.55)';
  g.fill();
  // the face disc and the big golden eyes, sliding round as the head turns
  const fx = turn * 2.6;
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    const ex = fx + sd * 2.9;
    g.moveTo(ex + 3.3, 0.4);
    g.ellipse(ex, 0.4, 3.3, 3.4, 0, 0, TAU);
  }
  g.fillStyle = 'rgba(196,210,222,0.6)';
  g.fill();
  for (const sd of [-1, 1] as const) {
    const far = sd === Math.sign(turn) ? 1 - 0.3 * Math.abs(turn) : 1;
    const ex = fx + sd * 2.9;
    const ew = 2.5 * far;
    if (shut > 0.6) {
      g.beginPath();
      g.moveTo(ex - ew, 0.4);
      g.quadraticCurveTo(ex, 1.6, ex + ew, 0.4);
      g.strokeStyle = '#1c1322';
      g.lineWidth = 0.8;
      g.stroke();
      continue;
    }
    ellipse(g, ex, 0.4, ew, 2.5 * (1 - shut));
    g.fillStyle = lin(g, 0, -2.1, 0, 2.9, [
      [0, '#c87a08'],
      [0.5, '#ffc828'],
      [1, '#fff4a0'],
    ]);
    g.fill();
    g.strokeStyle = '#1c1322';
    g.lineWidth = 0.7;
    g.stroke();
    ellipse(g, ex + turn * 0.4, 0.6, ew * 0.5, 1.3 * (1 - shut));
    g.fillStyle = '#120c18';
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(ex - 0.7, -0.4, 0.7, 0.55, -0.4, 0, TAU);
    g.moveTo(ex + 1.1, 1.3);
    g.arc(ex + 0.8, 1.3, 0.3, 0, TAU);
    g.fill();
  }
  g.beginPath();
  g.moveTo(fx - 1.1, 2.4);
  g.lineTo(fx + 1.1, 2.4);
  g.lineTo(fx, 4.6);
  g.closePath();
  g.fillStyle = '#3a3440';
  g.fill();
  rimEdge(g, headP, 0.5, 1);
  g.restore();
  g.restore();
}

export const P5 = { torvin, pip, hal, finn } satisfies Partial<Record<HeroId, BustPainter>>;
