/**
 * Outfits of Sera, Kaia and Kenji (see `outfit-art.ts`): their portrait costumes, the moving magic
 * round them (portraits and battle figures alike) and their battle headwear. Original designs for
 * THAWLINE, in the busts' 100×100 space; battle headwear in the units of a head of radius 9.5 at
 * (1, −57). Top level: functions, types and plain constants only (plus `hueRemap` rules).
 */
import { TAU, type Ctx2D } from '../ctx';
import { GOLD, LW, bodyPath, gem, glint, goldEdge, sparkle, tint, type BodyRig } from './anime-kit';
import { INK, bustTime, lin, wave, type BustCostume, type G } from './hero-art';
import type { OutfitFx, OutfitPack } from './outfit-art';
import { hueRemap, parseCss, toHsl } from './recolor';

type C = Ctx2D;

// ------------------------------------------------------------------ shared helpers

/** A repeatable pseudo-random 0 … 1 from a number. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** 0 … 1 sawtooth with period `p` seconds. */
const saw = (t: number, p: number, off = 0): number => (((t / p + off) % 1) + 1) % 1;

/** An additive soft glow; `a` multiplies the current alpha. */
function softGlow(g: C, x: number, y: number, r: number, col: string, a: number): void {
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

/** Fill the current path, then outline it in ink `w` wide (battle-figure style). */
function fillInk(g: C, col: string | ReturnType<C['createLinearGradient']>, w = 1, line = INK): void {
  g.fillStyle = col;
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

/** A disc of radius `r`. */
function disc(g: C, x: number, y: number, r: number, col: string): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = col;
  g.fill();
}

/** A four-pointed twinkle of reach `r` at (x, y), appended to the current path. */
function star4Path(g: C, x: number, y: number, r: number): void {
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r * 0.7, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r * 0.7, y);
  g.quadraticCurveTo(x, y, x, y - r);
}

/** A colour function picking the `dark` remap under lightness `cut`, else the `light` one (memoised). */
function byLight(
  cut: number,
  dark: (c: string) => string,
  light: (c: string) => string,
): (c: string) => string {
  const memo = new Map<string, string>();
  return (css: string): string => {
    let v = memo.get(css);
    if (v === undefined) {
      const c = parseCss(css);
      v = c && toHsl(c[0], c[1], c[2])[2] < cut ? dark(css) : light(css);
      if (memo.size > 3000) memo.clear();
      memo.set(css, v);
    }
    return v;
  };
}

/**
 * Into a head's standard frame: tilted `tilt` about the neck of a head of radius `r` at (x, y),
 * then mapped so the head's centre sits at (50, 41.5) with radius ~17.5 (the crowns of
 * `hero-costumes.ts` are drawn in that frame), squeezed `sx` across. `dy` nudges the centre down.
 */
function onHead(g: G, x: number, y: number, r: number, tilt: number, sx = 1, dy = 0, s = 1): void {
  g.translate(x, y + r * 1.5);
  g.rotate(tilt);
  g.translate(0, -r * 1.5 + dy);
  g.scale(sx * s, s);
  g.translate(-50, -41.5);
}

/**
 * A rose of radius `r` at (x, y), turned `a`: an outer ring of petals, an inner cup and a spiral
 * heart, in `col` (light) shading to `deep`. Batch-cheap: four fills and two strokes.
 */
function rose(g: C, x: number, y: number, r: number, a: number, col: string, deep: string, w = 0.5): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  // outer petals: five scallops
  g.beginPath();
  for (let k = 0; k < 5; k++) {
    const a0 = (k / 5) * TAU - Math.PI / 2;
    const a1 = ((k + 1) / 5) * TAU - Math.PI / 2;
    const am = (a0 + a1) / 2;
    if (!k) g.moveTo(Math.cos(a0) * r * 0.78, Math.sin(a0) * r * 0.78);
    g.quadraticCurveTo(
      Math.cos(am) * r * 1.28,
      Math.sin(am) * r * 1.28,
      Math.cos(a1) * r * 0.78,
      Math.sin(a1) * r * 0.78,
    );
  }
  g.closePath();
  const gr = g.createRadialGradient(-r * 0.2, -r * 0.3, 0, 0, 0, r * 1.1);
  gr.addColorStop(0, tint(col, 0.35));
  gr.addColorStop(0.55, col);
  gr.addColorStop(1, deep);
  fillInk(g, gr, w, tint(deep, -0.55));
  // the inner cup
  g.beginPath();
  g.moveTo(-r * 0.62, -r * 0.05);
  g.quadraticCurveTo(-r * 0.6, r * 0.62, 0, r * 0.6);
  g.quadraticCurveTo(r * 0.6, r * 0.62, r * 0.62, -r * 0.05);
  g.quadraticCurveTo(0, r * 0.2, -r * 0.62, -r * 0.05);
  g.fillStyle = tint(col, 0.15);
  g.fill();
  g.strokeStyle = tint(deep, -0.3);
  g.lineWidth = w * 0.8;
  g.stroke();
  // the furled heart: a spiral of petal edges
  g.beginPath();
  g.ellipse(0, -r * 0.08, r * 0.42, r * 0.34, 0, 0, TAU);
  g.fillStyle = deep;
  g.fill();
  g.beginPath();
  g.moveTo(-r * 0.3, -r * 0.1);
  g.quadraticCurveTo(-r * 0.05, -r * 0.42, r * 0.28, -r * 0.18);
  g.quadraticCurveTo(r * 0.22, r * 0.12, -r * 0.08, r * 0.08);
  g.quadraticCurveTo(-r * 0.18, -r * 0.12, r * 0.06, -r * 0.14);
  g.strokeStyle = tint(col, 0.45);
  g.lineWidth = w * 0.9;
  g.stroke();
  g.restore();
}

/** A rose petal path (a notched teardrop) of size `r` at (x, y), turned `a`, squashed `sq` across. */
function petalPath(g: C, x: number, y: number, r: number, a: number, sq: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const P = (u: number, v: number): [number, number] => [x + (u * sq * c - v * s), y + (u * sq * s + v * c)];
  const p = [
    P(0, -r * 0.55),
    P(r * 0.55, -r * 1.05),
    P(r * 0.75, -r * 0.2),
    P(r * 0.6, r * 0.65),
    P(0, r),
    P(-r * 0.6, r * 0.65),
    P(-r * 0.75, -r * 0.2),
    P(-r * 0.55, -r * 1.05),
  ];
  g.moveTo(p[0]![0], p[0]![1]);
  g.quadraticCurveTo(p[1]![0], p[1]![1], p[2]![0], p[2]![1]);
  g.quadraticCurveTo(p[3]![0], p[3]![1], p[4]![0], p[4]![1]);
  g.quadraticCurveTo(p[5]![0], p[5]![1], p[6]![0], p[6]![1]);
  g.quadraticCurveTo(p[7]![0], p[7]![1], p[0]![0], p[0]![1]);
  g.closePath();
}

// ------------------------------------------------------------------ Sera: Rose Ember (rare)

/** Sera's head rig (hero-anime-1): centre, radius, tilt. */
const SERA = { x: 45, y: 39.5, r: 17.5, tilt: -0.08 } as const;

/** Rose petals drifting down and turning (portrait: many; field: a few). */
const roseSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  const n = hi ? 7 : 3;
  const cols = ['#ff7fb4', '#ffb0d2', '#e8407e'];
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 4.2 + (k % 3) * 0.9, hash(k + 3));
    const x = (hash(k + 12) - 0.5) * R * 1.9 + Math.sin(t * 1.1 + k * 1.7) * R * 0.14;
    const y = -R * 1.05 + u * R * 2.1;
    const f = Math.sin(t * 2.3 + k * 1.9);
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 6) * 0.95;
    g.beginPath();
    petalPath(g, x, y, R * (hi ? 0.045 : 0.07), t * (0.7 + (k % 3) * 0.3) + k, 0.35 + 0.65 * Math.abs(f));
    g.fillStyle = cols[k % 3]!;
    g.fill();
    g.restore();
  }
};

/** A soft rose glow breathing behind her, two petals circling it. */
const roseAura: OutfitFx = (g, { t, R, hi, ph }) => {
  softGlow(
    g,
    0,
    -R * 0.05,
    R * (hi ? 1.05 : 0.95),
    'rgba(255,120,180,0.75)',
    0.3 + 0.12 * Math.sin(t * 1.8 + ph),
  );
  for (let k = 0; k < 2; k++) {
    const a = t * 0.8 + ph + k * Math.PI;
    if (Math.sin(a) > 0) continue;
    g.beginPath();
    petalPath(g, Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.3 - R * 0.1, R * (hi ? 0.04 : 0.06), a * 2, 0.7);
    g.fillStyle = 'rgba(255,150,200,0.8)';
    g.fill();
  }
};

const seraRose: BustCostume = {
  recolor: hueRemap([
    // reds (hair, mantle) to rose; orange light and fire to pink; the bright golds of her hair tips
    // and flame cores to blush (the trims' gold stays)
    { hue: [338, 372], to: 337, s: 0.92, l: 0.04 },
    { hue: [12, 31], to: 343, s: 0.88, l: 0.1 },
    { hue: [31, 64], sat: [0.95, 1], to: 345, s: 0.85, l: 0.1 },
  ]),
  behind(g) {
    g.save();
    g.translate(50, 54);
    roseAura(g, { t: bustTime(), R: 46, hi: true, ph: 0 });
    g.restore();
  },
  front(g) {
    // the rose hairpin over her temple, two leaves and a pearl spray, set on her tilted head
    g.save();
    g.translate(SERA.x, SERA.y + SERA.r * 1.5);
    g.rotate(SERA.tilt);
    g.translate(-SERA.x, -(SERA.y + SERA.r * 1.5));
    const px = SERA.x + SERA.r * 0.82;
    const py = SERA.y - SERA.r * 0.6;
    const sway = bustTime() ? 0.05 * wave(1.7) : 0;
    g.beginPath();
    for (const [a, l] of [
      [-0.5 + sway, 7.2],
      [1.15 - sway, 6],
    ] as const) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.moveTo(px, py);
      g.quadraticCurveTo(px + c * l * 0.5 - s * 2.2, py + s * l * 0.5 + c * 2.2, px + c * l, py + s * l);
      g.quadraticCurveTo(px + c * l * 0.5 + s * 2.2, py + s * l * 0.5 - c * 2.2, px, py);
    }
    g.fillStyle = lin(g, px, py - 4, px + 6, py + 6, [
      [0, '#8ae0a0'],
      [1, '#1e7a46'],
    ]);
    g.fill();
    g.strokeStyle = '#0e3a22';
    g.lineWidth = LW.fine;
    g.stroke();
    // pearls on fine gold wires
    g.beginPath();
    for (const [dx, dy] of [
      [-5.2, -4.6],
      [-3.4, -6.8],
      [-6.8, -1.8],
    ] as const) {
      g.moveTo(px - 1, py - 1);
      g.lineTo(px + dx, py + dy);
    }
    g.strokeStyle = GOLD.base;
    g.lineWidth = 0.45;
    g.stroke();
    g.beginPath();
    for (const [dx, dy] of [
      [-5.2, -4.6],
      [-3.4, -6.8],
      [-6.8, -1.8],
    ] as const) {
      g.moveTo(px + dx + 0.95, py + dy);
      g.arc(px + dx, py + dy, 0.95, 0, TAU);
    }
    g.fillStyle = '#fff2f6';
    g.fill();
    rose(g, px, py, 6.2, 0.3, '#ff6aa6', '#a8124e');
    glint(g, px - 1.6, py - 2.2, 4.5, 4.6, 1.1);
    g.restore();
    g.save();
    g.translate(50, 52);
    roseSparks(g, { t: bustTime(), R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle: a rose over the gold pin in her hair. */
function seraRoseHat(g: C): void {
  g.beginPath();
  g.moveTo(-3.6, -60.6);
  g.quadraticCurveTo(-7.4, -61.4, -8.6, -58.6);
  g.quadraticCurveTo(-5.6, -58.2, -3.6, -60.6);
  fillInk(g, '#3aa860', 0.6);
  rose(g, -3.4, -61, 2.9, 0.3, '#ff6aa6', '#a8124e', 0.7);
}

// ------------------------------------------------------------------ Sera: Phoenix Queen (legendary)

/** Sera's body rig (hero-anime-1), for the gown. */
const SERA_BODY: BodyRig = { x: 46, neckY: 69, shoulderY: 76, w: 28, turn: -0.35, neck: 6.5 };

/**
 * A phoenix wing's arm (its leading edge), × the reach, from the wings' centre: a quadratic from the
 * shoulder (x0, y0) through (x1, y1) to the tip (x2, y2); the feathers point `th0` (radians, down
 * from the outward horizontal) at the shoulder, turning to `th1` at the tip.
 */
const WING = [0.1, -0.02, 0.3, -0.72, 0.82, -0.86, 1.1, -0.5] as const;

/** Where along the arm (0 shoulder … 1 tip) a feather sits, from the shoulder, and which way it points. */
function wingArm(v: number): [number, number, number] {
  const [x0, y0, x1, y1, x2, y2, th0, th1] = WING;
  const a = (1 - v) ** 2;
  const b = 2 * v * (1 - v);
  const c = v * v;
  return [a * x0 + b * x1 + c * x2 - x0, a * y0 + b * y1 + c * y2 - y0, th0 + (th1 - th0) * v];
}

/** A wing row: feather count, where along the arm it starts, lengths at the shoulder and tip (× R), width (× length). */
type WingRow = readonly [n: number, v0: number, L0: number, L1: number, w: number];

/**
 * Appends one row of flame feathers on both wings to the current path. Each wing's arm (its
 * leading edge) runs from the shoulder out and up to the tip; the feathers hang off it, pointing
 * down by the shoulder and outward at the tip, their ends curling back. The wings spread from
 * (px, py), `R` the reach, lifted `flap` (radians). `spine` appends the feathers' quills instead.
 */
function wingRow(
  g: C,
  px: number,
  py: number,
  R: number,
  row: WingRow,
  t: number,
  flap: number,
  spine: boolean,
): void {
  const [n, v0, L0, L1, w] = row;
  const fc = Math.cos(flap);
  const fs = Math.sin(flap);
  for (const sd of [-1, 1] as const)
    for (let i = 0; i < n; i++) {
      const v = v0 + ((1 - v0) * i) / Math.max(1, n - 1);
      const [ax0, ay0, th] = wingArm(v);
      const ax = (WING[0] + ax0 * fc + ay0 * fs) * R;
      const ay = (WING[1] - ax0 * fs + ay0 * fc) * R;
      const L = (L0 + (L1 - L0) * v ** 0.9) * R;
      const W = L * w;
      const curl = L * (0.1 + (t ? 0.025 * Math.sin(t * 3.3 + i * 1.7 + sd) : 0));
      const c = Math.cos(th - flap * 0.8);
      const s = Math.sin(th - flap * 0.8);
      const P = (u: number, q: number): [number, number] => [
        px + sd * (ax + u * c - q * s),
        py + ay + u * s + q * c,
      ];
      if (spine) {
        const p0 = P(L * 0.12, 0);
        const p1 = P(L * 0.55, -curl * 0.25);
        const p2 = P(L * 0.88, -curl * 0.75);
        g.moveTo(p0[0], p0[1]);
        g.quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]);
        continue;
      }
      const p = [
        P(0, -W * 0.35),
        P(L * 0.4, -W * 1.0),
        P(L * 0.82, -W * 0.75 - curl * 0.7),
        P(L, -curl),
        P(L * 0.84, W * 0.05 - curl * 0.7),
        P(L * 0.9, W * 0.45 - curl * 0.5),
        P(L * 0.5, W * 1.05 - curl * 0.15),
        P(0, W * 0.35),
      ];
      g.moveTo(p[0]![0], p[0]![1]);
      g.bezierCurveTo(p[1]![0], p[1]![1], p[2]![0], p[2]![1], p[3]![0], p[3]![1]);
      g.lineTo(p[4]![0], p[4]![1]);
      g.lineTo(p[5]![0], p[5]![1]);
      g.quadraticCurveTo(p[6]![0], p[6]![1], p[7]![0], p[7]![1]);
      g.closePath();
    }
}

/** Each wing row's colours, from the shoulder out: crimson-tipped behind, gold, then white-gold in front. */
const WING_COLS: readonly (readonly [number, string][])[] = [
  [
    [0, '#ffcf4a'],
    [0.36, '#ff8a1e'],
    [0.66, '#e8301a'],
    [1, '#760610'],
  ],
  [
    [0, '#fff4b8'],
    [0.38, '#ffc23a'],
    [0.72, '#ff6a1a'],
    [1, '#c81e14'],
  ],
  [
    [0, '#ffffff'],
    [0.45, '#fff0a0'],
    [1, '#ffb43a'],
  ],
];

/** The phoenix wings spreading from (px, py), `R` their reach: three rows of burning feathers. */
function phoenixWings(g: C, px: number, py: number, R: number, t: number, hi: boolean): void {
  const flap = t ? 0.06 * Math.sin(t * 1.6) : 0;
  const pulse = t ? 0.5 + 0.5 * Math.sin(t * 2.3) : 0.5;
  if (!hi)
    for (const sd of [-1, 1])
      softGlow(g, px + sd * R * 0.55, py - R * 0.5, R * 0.6, 'rgba(255,110,30,0.8)', 0.22 + 0.12 * pulse);
  const rows: readonly WingRow[] = hi
    ? [
        [12, 0, 0.42, 0.76, 0.16],
        [10, 0.05, 0.27, 0.5, 0.19],
        [8, 0.1, 0.14, 0.24, 0.3],
      ]
    : [
        [6, 0, 0.36, 0.7, 0.2],
        [5, 0.1, 0.22, 0.4, 0.26],
      ];
  rows.forEach((row, k) => {
    g.beginPath();
    wingRow(g, px, py, R, row, t, flap * (1 + k * 0.25), false);
    const gr = g.createRadialGradient(px, py, R * 0.1, px, py, R * (hi ? 1 - k * 0.1 : 1.3));
    for (const [o, col] of WING_COLS[k]!) gr.addColorStop(o, col);
    g.fillStyle = gr;
    g.fill();
    g.strokeStyle = k ? '#6a1806' : '#3a0404';
    g.lineWidth = hi ? LW.inner : 0.9;
    g.lineJoin = 'round';
    g.stroke();
    if (hi && k === 0) {
      g.beginPath();
      wingRow(g, px, py, R, row, t, flap * (1 + k * 0.25), true);
      g.strokeStyle = 'rgba(255,246,210,0.7)';
      g.lineWidth = 0.45;
      g.stroke();
    }
  });
  if (!hi || !t) return;
  // flames licking off the long feathers' ends
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  const row = rows[0]!;
  for (const sd of [-1, 1] as const)
    for (let i = 1; i < row[0]; i += 2) {
      const v = i / (row[0] - 1);
      const [ax0, ay0, th0] = wingArm(v);
      const th = th0 - flap * 0.8;
      const L = (row[2] + (row[3] - row[2]) * v ** 0.9) * R;
      const x = px + sd * ((WING[0] + ax0) * R + Math.cos(th) * L * 0.92);
      const y = py + (WING[1] + ay0) * R + Math.sin(th) * L * 0.92 - L * 0.08;
      const h = R * (0.07 + 0.035 * Math.sin(t * 9 + i * 2.3 + sd));
      g.moveTo(x - h * 0.3, y);
      g.quadraticCurveTo(x - h * 0.25, y - h * 0.7, x + sd * h * 0.2, y - h * 1.3);
      g.quadraticCurveTo(x + h * 0.35, y - h * 0.5, x + h * 0.3, y);
      g.closePath();
    }
  g.fillStyle = 'rgba(255,190,80,0.8)';
  g.fill();
  g.restore();
}

/** Flame feathers and embers rising round her. */
const phoenixSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  const n = hi ? 7 : 3;
  g.save();
  g.beginPath();
  const glows: number[] = [];
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 3.4 + (k % 3) * 0.7, hash(k + 1));
    const x = (hash(k + 7) - 0.5) * R * 1.9 + Math.sin(t * 1.4 + k * 2.1) * R * 0.1;
    const y = R * 0.9 - u * R * 2;
    const e = Math.min(1, (1 - u) * 3, u * 6);
    if (e <= 0.05) continue;
    const s = R * (hi ? 0.06 : 0.09) * (0.6 + 0.4 * e);
    const a = Math.sin(t * 1.6 + k) * 0.6 + (k % 2 ? 0.4 : -0.4);
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const P = (u2: number, v2: number): [number, number] => [x + u2 * sn + v2 * c, y - u2 * c + v2 * sn];
    const p0 = P(-s, 0);
    const p1 = P(0, s * 0.42);
    const p2 = P(s * 1.15, 0);
    const p3 = P(0, -s * 0.42);
    g.moveTo(p0[0], p0[1]);
    g.quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]);
    g.quadraticCurveTo(p3[0], p3[1], p0[0], p0[1]);
    glows.push(x, y, s * 1.1 * e);
  }
  g.fillStyle = '#ffd25a';
  g.fill();
  g.strokeStyle = '#c8401a';
  g.lineWidth = hi ? 0.35 : 0.5;
  g.stroke();
  g.globalCompositeOperation = 'lighter';
  if (hi) {
    g.beginPath();
    for (let i = 0; i < glows.length; i += 3) {
      g.moveTo(glows[i]! + glows[i + 2]!, glows[i + 1]!);
      g.arc(glows[i]!, glows[i + 1]!, glows[i + 2]!, 0, TAU);
    }
    g.fillStyle = 'rgba(255,140,40,0.6)';
    g.globalAlpha *= 0.6;
    g.fill();
    g.globalAlpha /= 0.6;
  }
  // embers
  const m = hi ? 9 : 4;
  g.beginPath();
  for (let k = 0; k < m; k++) {
    const u = saw(t + ph, 1.9 + (k % 4) * 0.4, hash(k + 21));
    const x = (hash(k + 31) - 0.5) * R * 1.8 + Math.sin(t * 3 + k) * R * 0.06;
    const y = R * 0.95 - u * R * 2.1;
    const r = R * (hi ? 0.016 : 0.028) * (1 - u * 0.5) * (0.7 + 0.3 * Math.sin(t * 13 + k));
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fillStyle = '#fff0a0';
  g.fill();
  g.restore();
};

const phoenixAura: OutfitFx = (g, { t, R, hi, ph }) => {
  phoenixWings(g, 0, hi ? R * 0.25 : R * 0.12, R * (hi ? 1.3 : 0.8), t ? t + ph : 0, hi);
};

/** The phoenix gown: scarlet silk, a gold corset, flame-feather epaulettes and a phoenix brooch. */
function phoenixGown(g: G): void {
  bodyPath(g, SERA_BODY);
  g.fillStyle = lin(g, 20, 70, 80, 104, [
    [0, '#e83224'],
    [0.5, '#a80e14'],
    [1, '#4a0408'],
  ]);
  g.fill();
  g.strokeStyle = '#3a0406';
  g.lineWidth = LW.sil;
  g.stroke();
  // the gold corset down the front, flames embroidered in scarlet
  const corset = (): void => {
    g.beginPath();
    g.moveTo(37.5, 72);
    g.quadraticCurveTo(46.5, 77, 55.5, 72);
    g.lineTo(53, 104);
    g.lineTo(40, 104);
    g.closePath();
  };
  corset();
  g.fillStyle = lin(g, 38, 72, 55, 104, [
    [0, GOLD.hi],
    [0.35, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  for (const y of [86, 93, 100]) {
    g.moveTo(46.5, y + 3);
    g.bezierCurveTo(43.4, y + 1, 43.8, y - 2.2, 45.6, y - 4);
    g.quadraticCurveTo(45.6, y - 1.6, 46.5, y - 0.6);
    g.quadraticCurveTo(47.4, y - 1.6, 47.4, y - 4);
    g.bezierCurveTo(49.2, y - 2.2, 49.6, y + 1, 46.5, y + 3);
  }
  g.fillStyle = '#c8141a';
  g.fill();
  // flame-feather epaulettes: two layers of feathers spilling over each shoulder
  for (const [k, len] of [
    [0, 1],
    [1, 0.7],
  ] as const) {
    g.beginPath();
    for (const sd of [-1, 1] as const) {
      const sx = 46 + sd * 19;
      const sy = 74.5 + k * 1.2;
      for (let i = 0; i < 5; i++) {
        const a = Math.PI / 2 + sd * (0.15 + i * 0.26);
        const L = (15 - i * 1.4) * len;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const x0 = sx + sd * (i - 2) * 3.4;
        const y0 = sy - Math.abs(i - 2) * 0.6;
        const W = 2.8 * len + 0.4;
        g.moveTo(x0 - s * W, y0 + c * W);
        g.quadraticCurveTo(
          x0 + c * L * 0.5 - s * W * 1.2,
          y0 + s * L * 0.5 + c * W * 1.2,
          x0 + c * L,
          y0 + s * L,
        );
        g.quadraticCurveTo(
          x0 + c * L * 0.5 + s * W * 1.2,
          y0 + s * L * 0.5 - c * W * 1.2,
          x0 + s * W,
          y0 - c * W,
        );
        g.closePath();
      }
    }
    g.fillStyle = lin(
      g,
      0,
      70,
      0,
      92,
      k
        ? [
            [0, GOLD.hi],
            [0.5, '#ffb43a'],
            [1, '#ff6a1a'],
          ]
        : [
            [0, '#ffd25a'],
            [0.45, '#ff6a1a'],
            [1, '#a00c10'],
          ],
    );
    g.fill();
    g.strokeStyle = k ? GOLD.line : '#4a0406';
    g.lineWidth = LW.inner;
    g.stroke();
  }
  // gold trim round the corset's neckline, and the phoenix brooch at her breast
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(36, 71.6);
      g.quadraticCurveTo(46.5, 77.6, 57, 71.6);
    },
    1.3,
  );
  const bx = 46.5;
  const by = 81;
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(bx + sd * 1.5, by);
    g.bezierCurveTo(bx + sd * 4, by - 3.6, bx + sd * 7.6, by - 4.6, bx + sd * 9.6, by - 6.4);
    g.bezierCurveTo(bx + sd * 8.6, by - 2.6, bx + sd * 6.4, by + 0.4, bx + sd * 7.6, by + 1.8);
    g.bezierCurveTo(bx + sd * 5, by + 2, bx + sd * 3, by + 2.6, bx + sd * 1.5, by + 2.4);
    g.closePath();
  }
  g.moveTo(bx, by + 2);
  g.lineTo(bx - 2.2, by + 8);
  g.lineTo(bx, by + 6.6);
  g.lineTo(bx + 2.2, by + 8);
  g.closePath();
  g.fillStyle = lin(g, bx - 9, by - 6, bx + 9, by + 8, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.fine + 0.1;
  g.stroke();
  gem(g, bx, by + 0.6, 2.2, '#ff2a2a', { glow: 0 });
  glint(g, bx - 0.8, by - 0.4, 5.5, 3.9, 0.7);
}

/** The phoenix crown, in the standard head frame: a gold band, swept feather wings, three plumes. */
function phoenixCrown(g: G): void {
  const T = bustTime();
  // swept wings along the band, three feather blades a side
  g.beginPath();
  for (const sd of [-1, 1] as const)
    for (const [ox, len, lift, w] of [
      [6, 21, 15, 3.4],
      [9.5, 18, 10, 3],
      [13, 13, 5, 2.6],
    ] as const) {
      const x0 = 50 + sd * ox;
      const y0 = 25.2 + ox * 0.12;
      const x1 = x0 + sd * len;
      const y1 = y0 - lift;
      g.moveTo(x0, y0 + 1);
      g.bezierCurveTo(x0 + sd * len * 0.3, y0 - w, x1 - sd * len * 0.25, y1 - w * 0.4, x1, y1);
      g.bezierCurveTo(x1 - sd * len * 0.3, y1 + w * 1.2, x0 + sd * len * 0.35, y0 + w * 0.4, x0, y0 + 1);
      g.closePath();
    }
  g.fillStyle = lin(g, 50, 6, 50, 28, [
    [0, '#fff6c8'],
    [0.45, GOLD.base],
    [1, GOLD.mid],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.6;
  g.stroke();
  // scarlet inlay along the wing blades
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(50 + sd * 8, 25.6);
    g.quadraticCurveTo(50 + sd * 16, 19, 50 + sd * 25, 11.6);
    g.moveTo(50 + sd * 11, 26);
    g.quadraticCurveTo(50 + sd * 18, 21.6, 50 + sd * 25, 17.4);
  }
  g.strokeStyle = '#d81e1e';
  g.lineWidth = 0.7;
  g.stroke();
  // the band
  const band = (): void => {
    g.beginPath();
    g.moveTo(35.5, 28);
    g.bezierCurveTo(42, 22.8, 58, 22.8, 64.5, 28);
  };
  band();
  g.strokeStyle = INK;
  g.lineWidth = 3.8;
  g.stroke();
  goldEdge(g, band, 2.4);
  // three plumes rising from the front, the middle one tall, each a gold flame with a scarlet heart
  const plume = (x: number, y: number, h: number, w: number, a: number, inner: boolean): void => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const P = (u: number, v: number): [number, number] => [x + v * c + u * s, y + v * s - u * c];
    const k = inner ? 0.55 : 1;
    const p = [
      P(0, -w * k),
      P(h * 0.45 * k, -w * 1.3 * k),
      P(h * 0.8 * k, -w * 0.5 * k),
      P(h * k, w * 0.25 * k),
    ];
    const q = [P(h * 0.7 * k, w * 0.7 * k), P(h * 0.35 * k, w * 1.25 * k), P(0, w * k)];
    g.moveTo(p[0]![0], p[0]![1]);
    g.bezierCurveTo(p[1]![0], p[1]![1], p[2]![0], p[2]![1], p[3]![0], p[3]![1]);
    g.bezierCurveTo(q[0]![0], q[0]![1], q[1]![0], q[1]![1], q[2]![0], q[2]![1]);
    g.closePath();
  };
  const plumes = [
    [50, 24.2, 17, 3.1, 0],
    [45.4, 24.8, 11, 2.5, -0.42],
    [54.6, 24.8, 11, 2.5, 0.42],
  ] as const;
  g.beginPath();
  for (const [x, y, h, w, a] of plumes) plume(x, y, h, w, a, false);
  g.fillStyle = lin(g, 50, 7, 50, 26, [
    [0, '#fffbe6'],
    [0.4, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.6;
  g.stroke();
  g.beginPath();
  for (const [x, y, h, w, a] of plumes) plume(x, y + 0.6, h * 0.95, w, a, true);
  g.fillStyle = lin(g, 50, 10, 50, 25, [
    [0, '#ffb43a'],
    [1, '#c8101a'],
  ]);
  g.fill();
  // flames licking off the plume tips (one additive path)
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.85;
  g.beginPath();
  for (const [x, y, h, , a] of plumes) {
    const f = T ? Math.sin(T * 9.3 + x) : 0;
    const fh = h * 0.32 * (1 + 0.12 * f);
    const w = h * 0.13;
    const bx = x + Math.sin(a) * h;
    const by = y - Math.cos(a) * h + 1.2;
    const ln = a * 0.6 + (T ? 0.1 * Math.sin(T * 5.1 + x) : 0);
    const tx = bx + Math.sin(ln) * fh;
    const ty = by - Math.cos(ln) * fh;
    g.moveTo(bx - w, by);
    g.bezierCurveTo(bx - w * 1.1, by - fh * 0.45, tx - w * 0.5, ty + fh * 0.35, tx, ty);
    g.bezierCurveTo(tx + w * 0.2, ty + fh * 0.4, bx + w * 1.2, by - fh * 0.4, bx + w, by);
    g.quadraticCurveTo(bx, by + w * 0.7, bx - w, by);
    g.closePath();
  }
  g.fillStyle = lin(g, 50, 26, 50, 2, [
    [0, '#ff4a14'],
    [0.45, '#ffb030'],
    [1, '#fff6c0'],
  ]);
  g.fill();
  g.restore();
  gem(g, 50, 25.4, 2.6, '#ff2a2a', { glow: 0.9 });
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(50 + sd * 9.6 + 1.2, 25.2);
    g.arc(50 + sd * 9.6, 25.2, 1.2, 0, TAU);
  }
  g.fillStyle = '#ff5a2a';
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.5;
  g.stroke();
  const tw = T ? Math.max(0, wave(1.4, 0.6)) : 0;
  if (tw > 0.6) sparkle(g, 50.6, 6.4, 4.2 * tw, '#fffbe6', tw);
}

const seraPhoenix: BustCostume = {
  // her hair turns to gold (its shadows stay crimson, like the heart of a flame); dark reds deepen to scarlet
  recolor: byLight(
    0.3,
    hueRemap([{ hue: [338, 391], to: 357, s: 1.05, l: 0.01 }]),
    hueRemap([
      { hue: [338, 372], to: 39, s: 1, l: 0.08 },
      { hue: [12, 31], to: 43, s: 1, l: 0.07 },
    ]),
  ),
  back: ['#c42a18', '#120103', 'embers', true],
  behind(g) {
    const T = bustTime();
    // a radiant sunburst turning slowly behind her
    g.save();
    g.translate(46, 44);
    g.rotate(T * 0.15);
    g.globalAlpha = 0.17 + (T ? 0.05 * wave(1.6) : 0);
    g.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU;
      const L = k % 2 ? 62 : 78;
      const w = k % 2 ? 0.06 : 0.09;
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L);
      g.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L);
      g.closePath();
    }
    g.fillStyle = '#ffc870';
    g.fill();
    g.restore();
  },
  dress(g) {
    // the wings spread over her streaming hair (behind the gown, the head and the raised arm)
    phoenixWings(g, 46, 66, 64, bustTime(), true);
    phoenixGown(g);
  },
  front(g) {
    g.save();
    onHead(g, SERA.x, SERA.y, SERA.r, SERA.tilt, 0.94);
    phoenixCrown(g);
    g.restore();
    g.save();
    g.translate(50, 52);
    phoenixSparks(g, { t: bustTime(), R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle: the phoenix crown, a gold band with three burning plumes. */
function seraPhoenixHat(g: C, t: number): void {
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(1 + sd * 5, -65);
    g.quadraticCurveTo(1 + sd * 11, -67, 1 + sd * 14.5, -73.5);
    g.quadraticCurveTo(1 + sd * 10, -70, 1 + sd * 5.5, -67.6);
    g.closePath();
    fillInk(g, '#ffcf5a', 0.9);
  }
  g.beginPath();
  for (const [x, h, a] of [
    [1, 11, 0],
    [-2.6, 7, -0.45],
    [4.6, 7, 0.45],
  ] as const) {
    const s = Math.sin(a);
    const c = Math.cos(a);
    const fl = 1 + 0.08 * Math.sin(t * 9 + x);
    g.moveTo(x - c * 1.8, -65.5 - s * 1.8);
    g.quadraticCurveTo(x - c * 2.2 + s * h * 0.6, -65.5 - c * h * 0.6, x + s * h * fl, -65.5 - c * h * fl);
    g.quadraticCurveTo(
      x + c * 2.2 + s * h * 0.6,
      -65.5 - c * h * 0.6 + s * 0.4,
      x + c * 1.8,
      -65.5 + s * 1.8,
    );
    g.closePath();
  }
  fillInk(g, '#ffd25a', 0.9);
  g.beginPath();
  g.moveTo(-7.5, -64.4);
  g.quadraticCurveTo(1, -68.4, 9.5, -64.4);
  g.strokeStyle = INK;
  g.lineWidth = 3.6;
  g.stroke();
  g.strokeStyle = '#e8a83a';
  g.lineWidth = 2.2;
  g.stroke();
  disc(g, 1, -66.2, 1.7, '#ff2a2a');
  disc(g, 0.5, -66.8, 0.55, '#ffffff');
  const fl = 0.6 + 0.4 * Math.sin(t * 7);
  g.save();
  g.globalCompositeOperation = 'lighter';
  disc(g, 1, -77, 2.4 * fl, 'rgba(255,170,60,0.55)');
  g.restore();
}

// ------------------------------------------------------------------ Kaia: Jade Gale (rare)

/** Kaia's head rig (hero-anime-2), and her body's centre line. */
const KAIA = { x: 56, y: 39, r: 17, tilt: 0.07 } as const;
const KAIA_BODY: BodyRig = { x: 55, neckY: 69, shoulderY: 76.5, w: 28, turn: 0.25, neck: 6.2 };
/** Kaia's bow (hero-anime-2): grip, limb length and bend. */
const KAIA_BOW = { x: 13, y: 83, half: 36, bend: 9 } as const;

/** A willow leaf path of length `l` from (x, y) along angle `a`, `w` wide, appended to the current path. */
function leafPath(g: C, x: number, y: number, l: number, a: number, w: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  g.moveTo(x, y);
  g.quadraticCurveTo(x + c * l * 0.45 - s * w, y + s * l * 0.45 + c * w, x + c * l, y + s * l);
  g.quadraticCurveTo(x + c * l * 0.45 + s * w, y + s * l * 0.45 - c * w, x, y);
  g.closePath();
}

/** Jade leaves riding the gale across her, and a few streaks of wind. */
const jadeSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  const n = hi ? 6 : 3;
  g.save();
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 2.6 + (k % 3) * 0.6, hash(k + 40));
    const x = -R * 1.1 + u * R * 2.2;
    // in two bands, above and below the face
    const y =
      (k % 2 ? -0.62 : 0.5) * R + (hash(k + 50) - 0.5) * R * 0.4 + Math.sin(t * 2.2 + k * 1.9) * R * 0.1;
    const l = R * (hi ? 0.075 : 0.11);
    const a = t * (2 + (k % 3)) + k;
    g.moveTo(x, y);
    leafPath(
      g,
      x - Math.cos(a) * l * 0.5,
      y - Math.sin(a) * l * 0.5 * Math.abs(Math.sin(t * 3 + k)),
      l,
      a,
      l * 0.28,
    );
  }
  g.fillStyle = '#5ae0a0';
  g.fill();
  g.strokeStyle = '#0e4a30';
  g.lineWidth = hi ? 0.3 : 0.5;
  g.stroke();
  // streaks of wind racing past
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  for (let k = 0; k < (hi ? 4 : 2); k++) {
    const u = saw(t + ph, 1.3 + (k % 2) * 0.4, hash(k + 60));
    const y = (hash(k + 70) - 0.5) * R * 1.6;
    const x = -R * 1.3 + u * R * 2.8;
    const L = R * 0.45;
    g.moveTo(x, y);
    g.quadraticCurveTo(x + L * 0.5, y - R * 0.05, x + L, y - R * 0.01);
  }
  g.strokeStyle = 'rgba(190,255,225,0.8)';
  g.lineWidth = hi ? 0.5 : 0.8;
  g.lineCap = 'round';
  g.globalAlpha *= t ? 0.6 : 0.3;
  g.stroke();
  g.restore();
};

/** A soft jade swirl behind her: a glow and two gusts turning. */
const jadeAura: OutfitFx = (g, { t, R, hi, ph }) => {
  softGlow(g, 0, 0, R, 'rgba(70,230,160,0.7)', 0.28 + 0.1 * Math.sin(t * 2 + ph));
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = 'rgba(150,255,200,0.75)';
  g.lineWidth = R * (hi ? 0.018 : 0.03);
  g.lineCap = 'round';
  g.beginPath();
  for (let k = 0; k < 2; k++) {
    const a = t * 1.4 + ph + k * Math.PI;
    g.moveTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.45);
    g.ellipse(0, 0, R * 0.9, R * 0.45, 0, a, a + 1.4);
  }
  g.globalAlpha *= 0.55;
  g.stroke();
  g.restore();
};

const kaiaJade: BustCostume = {
  // the storm violets turn to jade: mint-white hair, a jade jacket, green lightning and sky
  recolor: hueRemap([{ hue: [228, 310], to: 156, s: 0.82, l: -0.01 }]),
  behind(g) {
    g.save();
    g.translate(52, 52);
    jadeAura(g, { t: bustTime(), R: 46, hi: true, ph: 0 });
    g.restore();
  },
  front(g) {
    // a spray of jade leaves over her bolt clip, a jade bead and a silk tassel in the wind
    const T = bustTime();
    g.save();
    g.translate(KAIA.x, KAIA.y + KAIA.r * 1.5);
    g.rotate(KAIA.tilt);
    g.translate(-KAIA.x, -(KAIA.y + KAIA.r * 1.5));
    const px = 68.6;
    const py = 28.4;
    const sw = T ? 0.08 * wave(3.1) + 0.03 * wave(7.7) : 0;
    // the tassel streaming right
    g.beginPath();
    g.moveTo(px + 1, py + 1.6);
    g.bezierCurveTo(px + 5, py + 4 + 2 * sw, px + 9, py + 1 - 3 * sw, px + 15, py + 3 + 4 * sw);
    g.bezierCurveTo(px + 9, py + 3.6 - 2 * sw, px + 5, py + 6 + sw, px + 0.6, py + 3);
    g.closePath();
    g.fillStyle = lin(g, px, py, px + 15, py + 3, [
      [0, '#e8fff4'],
      [1, '#5ad6a0'],
    ]);
    g.fill();
    g.strokeStyle = '#1a5a40';
    g.lineWidth = LW.fine;
    g.stroke();
    g.beginPath();
    for (const [a, l, w] of [
      [-2.1 + sw, 10, 2.3],
      [-1.45 + sw * 0.8, 11.5, 2.5],
      [-0.85 + sw * 0.6, 9, 2.1],
      [-2.75 + sw, 7, 1.8],
    ] as const)
      leafPath(g, px, py, l, a, w);
    g.fillStyle = lin(g, px - 6, py - 10, px + 4, py + 2, [
      [0, '#b8ffd8'],
      [0.5, '#3fd69a'],
      [1, '#0e6a44'],
    ]);
    g.fill();
    g.strokeStyle = '#0a3a26';
    g.lineWidth = LW.fine + 0.05;
    g.stroke();
    g.beginPath();
    for (const [a, l] of [
      [-2.1 + sw, 8],
      [-1.45 + sw * 0.8, 9.5],
      [-0.85 + sw * 0.6, 7],
    ] as const) {
      g.moveTo(px, py);
      g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
    }
    g.strokeStyle = 'rgba(230,255,240,0.8)';
    g.lineWidth = 0.35;
    g.stroke();
    gem(g, px, py + 0.4, 1.9, '#3fd69a', { glow: 0.5 });
    glint(g, px - 0.5, py - 0.8, 4.5, 4.4, 2.2);
    g.restore();
    g.save();
    g.translate(50, 52);
    jadeSparks(g, { t: T, R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle: a spray of jade leaves at the back of her head. */
function kaiaJadeHat(g: C, t: number): void {
  const sw = 0.08 * Math.sin(t * 3.1);
  g.beginPath();
  for (const [a, l] of [
    [-2.3 + sw, 7.5],
    [-1.75 + sw, 8.5],
    [-2.85 + sw, 6],
  ] as const)
    leafPath(g, -4.5, -62.5, l, a, 1.8);
  fillInk(g, '#3fd69a', 0.7, '#0a3a26');
  disc(g, -4.5, -62.3, 1.4, '#b8ffd8');
}

// ------------------------------------------------------------------ Kaia: Celestial Storm (legendary)

/** Points of the bow's centre line (hero-anime-2's `P`), u −1 (top tip) … 1 (bottom tip). */
function kaiaBowAt(u: number): [number, number] {
  const { x, y, half, bend } = KAIA_BOW;
  const a = Math.abs(u);
  const rc = a > 0.8 ? (a - 0.8) / 0.2 : 0;
  return [x + bend * u * u - rc * rc * 4, y + half * u - Math.sign(u) * rc * 1.2];
}

/** An eight-pointed star (long and short rays) of reach `r` at (x, y), appended to the current path. */
function star8Path(g: C, x: number, y: number, r: number, rot = 0): void {
  for (let k = 0; k < 16; k++) {
    const a = rot + (k / 16) * TAU - Math.PI / 2;
    const d = k % 2 ? r * 0.3 : k % 4 ? r * 0.62 : r;
    if (k) g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    else g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  g.closePath();
}

/** A jagged bolt from (x0, y0) to (x1, y1), `n` kinks of up to `amp`, seeded; appended to the current path. */
function boltTo(
  g: C,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  n: number,
  amp: number,
  seed: number,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  g.moveTo(x0, y0);
  for (let i = 1; i < n; i++) {
    const f = i / n;
    const o = (hash(seed * 7.3 + i) - 0.5) * 2 * amp * Math.sin(f * Math.PI);
    g.lineTo(x0 + dx * f - (dy / l) * o, y0 + dy * f + (dx / l) * o);
  }
  g.lineTo(x1, y1);
}

/** Stroke the current path as golden lightning: a wide additive glow and a white core. */
function goldBolt(g: C, w: number, a: number): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.globalAlpha *= 0.55 * a;
  g.strokeStyle = 'rgba(255,200,80,0.9)';
  g.lineWidth = w * 3.2;
  g.stroke();
  g.globalAlpha /= 0.55;
  g.strokeStyle = '#fff6d0';
  g.lineWidth = w;
  g.stroke();
  g.restore();
}

/**
 * The thunder halo: a gold ring of runes round (x, y), radius `r`, turning, with star nodes on its
 * rim and golden lightning leaping between them. `hi` adds the inner ring and the rune marks.
 */
function thunderHalo(g: C, x: number, y: number, r: number, t: number, hi: boolean, sq = 1): void {
  g.save();
  g.translate(x, y);
  g.scale(1, sq);
  softGlow(g, 0, 0, r * 1.2, 'rgba(255,214,120,0.85)', 0.5 + (t ? 0.12 * Math.sin(t * 2.1) : 0));
  // the rings: ink under gold, then a bright line
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  if (hi) {
    g.moveTo(r * 0.84, 0);
    g.arc(0, 0, r * 0.84, 0, TAU);
  }
  g.strokeStyle = 'rgba(40,24,6,0.85)';
  g.lineWidth = hi ? 2.6 : 2.4;
  g.stroke();
  g.strokeStyle = '#ffd86a';
  g.lineWidth = hi ? 1.5 : 1.4;
  g.stroke();
  g.strokeStyle = '#fffbe8';
  g.lineWidth = hi ? 0.45 : 0.5;
  g.stroke();
  if (hi) {
    // a tilted orbit through the halo, a star riding it
    g.save();
    g.rotate(-0.5);
    g.beginPath();
    g.ellipse(0, 0, r * 1.18, r * 0.36, 0, 0, TAU);
    g.strokeStyle = 'rgba(255,226,150,0.75)';
    g.lineWidth = 0.6;
    g.stroke();
    const oa = t * 0.9 + 1;
    g.beginPath();
    star8Path(g, Math.cos(oa) * r * 1.18, Math.sin(oa) * r * 0.36, 3, 0);
    g.fillStyle = '#ffffff';
    g.fill();
    g.restore();
  }
  // the runes between the rings, turning slowly
  if (hi) {
    const rot = t * 0.25;
    g.beginPath();
    for (let k = 0; k < 18; k++) {
      const a = rot + (k / 18) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const m = r * 0.92;
      const P = (u: number, v: number): [number, number] => [c * (m + v) - s * u, s * (m + v) + c * u];
      const kind = k % 3;
      const pts: [number, number][][] =
        kind === 0
          ? [
              [P(-1.1, -1.4), P(-1.1, 1.4), P(0.9, 1.4)],
              [P(0.4, -1.4), P(1.1, 0)],
            ]
          : kind === 1
            ? [
                [P(-1, 1.4), P(0, -1.4), P(1, 1.4)],
                [P(-0.5, 0.2), P(0.5, 0.2)],
              ]
            : [
                [P(0, -1.4), P(0, 1.4)],
                [P(-1, -0.6), P(1, 0.6)],
                [P(-1, 0.6), P(1, -0.6)],
              ];
      for (const line of pts) {
        g.moveTo(line[0]![0], line[0]![1]);
        for (const p of line.slice(1)) g.lineTo(p[0], p[1]);
      }
    }
    g.strokeStyle = '#fff0b8';
    g.lineWidth = 0.4;
    g.stroke();
  }
  // star nodes on the rim, turning the other way
  const nodes: [number, number][] = [];
  const rot2 = -t * 0.35;
  const nn = hi ? 8 : 6;
  g.beginPath();
  for (let k = 0; k < nn; k++) {
    const a = rot2 + (k / nn) * TAU;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    nodes.push([px, py]);
    star8Path(g, px, py, (hi ? 2.6 : 3.4) * (k % 2 ? 0.7 : 1), 0);
  }
  g.fillStyle = '#fffbe8';
  g.fill();
  g.strokeStyle = '#a0701a';
  g.lineWidth = hi ? 0.35 : 0.6;
  g.stroke();
  // lightning leaping along the rim between neighbouring nodes, re-rolled a few times a second
  if (t) {
    const step = Math.floor(t * 7);
    g.beginPath();
    for (let j = 0; j < (hi ? 2 : 1); j++) {
      if (hash(step * 3 + j) < 0.35) continue;
      const k = Math.floor(hash(step * 5 + j * 11) * nn);
      const [ax, ay] = nodes[k]!;
      const [bx, by] = nodes[(k + 1) % nn]!;
      boltTo(g, ax, ay, bx, by, 5, r * 0.12, step * 13 + j);
    }
    goldBolt(g, hi ? 0.5 : 0.7, 1);
  }
  g.restore();
}

/** Twinkling stars and golden sparks crackling about her. */
const celestialSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  const n = hi ? 9 : 4;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const tw = Math.max(0, Math.sin(t * (1.5 + (k % 3) * 0.6) + k * 2.3 + ph));
    if (tw < 0.08) continue;
    const x = (hash(k + 81) - 0.5) * R * 2;
    const y = (hash(k + 91) - 0.5) * R * 1.9;
    const r = R * (hi ? 0.055 : 0.08) * tw;
    g.moveTo(x, y - r);
    g.quadraticCurveTo(x, y, x + r * 0.7, y);
    g.quadraticCurveTo(x, y, x, y + r);
    g.quadraticCurveTo(x, y, x - r * 0.7, y);
    g.quadraticCurveTo(x, y, x, y - r);
  }
  g.fillStyle = '#fff4c8';
  g.fill();
  g.restore();
  // a spark of golden lightning now and then
  const u = saw(t + ph, 1.7, 0.2);
  if (t && u < 0.22) {
    const k = Math.floor((t + ph) / 1.7);
    const x = (hash(k + 5) - 0.5) * R * 1.6;
    const y = (hash(k + 9) - 0.5) * R * 1.4;
    g.beginPath();
    boltTo(g, x, y, x + R * 0.18, y + R * 0.3, 4, R * 0.06, k);
    goldBolt(g, hi ? 0.45 : 0.7, 1 - u / 0.22);
  }
};

/** Behind the battle figure: the thunder halo behind the head, starlight round her. */
const celestialAura: OutfitFx = (g, { t, R, hi, ph }) => {
  softGlow(g, 0, 0, R * 1.05, 'rgba(120,140,255,0.6)', 0.3 + 0.1 * Math.sin(t * 1.7 + ph));
  thunderHalo(g, hi ? 0 : 1, hi ? -R * 0.35 : -R * 0.52, R * (hi ? 0.62 : 0.42), t ? t + ph : 0, hi);
};

/** A celestial ribbon along a cubic chain `pts` (start, c1, c2, end, c1, c2, end …), `w` wide, waving. */
function celestialRibbon(
  g: G,
  pts: readonly (readonly [number, number])[],
  w: number,
  t: number,
  ph: number,
): void {
  const C2: [number, number][] = [];
  for (let s = 0; s + 3 < pts.length; s += 3) {
    const [p0, p1, p2, p3] = [pts[s]!, pts[s + 1]!, pts[s + 2]!, pts[s + 3]!];
    for (let i = s ? 1 : 0; i <= 10; i++) {
      const u = i / 10;
      const a = (1 - u) ** 3;
      const b = 3 * u * (1 - u) ** 2;
      const c = 3 * u * u * (1 - u);
      const d = u ** 3;
      C2.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
    }
  }
  const n = C2.length;
  const L: [number, number][] = [];
  const Rt: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [x0, y0] = C2[Math.max(0, i - 1)]!;
    const [x1, y1] = C2[Math.min(n - 1, i + 1)]!;
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / l;
    const ny = (x1 - x0) / l;
    const f = i / (n - 1);
    const wave1 = t ? Math.sin(t * 2.2 - f * 6 + ph) * 1.6 * f : 0;
    // the ribbon twists: its width breathes along its length
    const ww = w * (0.35 + 0.65 * Math.abs(Math.cos(f * 3.4 + ph + (t ? t * 0.9 : 0)))) * (1 - f * 0.35);
    const [x, y] = C2[i]!;
    L.push([x + nx * (ww + wave1), y + ny * (ww + wave1)]);
    Rt.push([x - nx * (ww - wave1), y - ny * (ww - wave1)]);
  }
  const path = (): void => {
    g.beginPath();
    g.moveTo(L[0]![0], L[0]![1]);
    for (const [x, y] of L.slice(1)) g.lineTo(x, y);
    for (let i = n - 1; i >= 0; i--) g.lineTo(Rt[i]![0], Rt[i]![1]);
    g.closePath();
  };
  path();
  g.fillStyle = lin(g, C2[0]![0], C2[0]![1], C2[n - 1]![0], C2[n - 1]![1], [
    [0, '#d8c8a0'],
    [0.35, '#fffaf0'],
    [1, '#bcd0ff'],
  ]);
  g.fill();
  g.strokeStyle = '#c8901e';
  g.lineWidth = 0.7;
  g.lineJoin = 'round';
  g.stroke();
  // stars sewn along it
  g.beginPath();
  for (let i = 2; i < n - 1; i += 3) {
    const [x, y] = C2[i]!;
    star8Path(g, x, y, 1.3 + 0.5 * (i % 2), 0);
  }
  g.fillStyle = '#3a4ab8';
  g.fill();
}

/** The celestial coat: ivory and gold over a night-blue suit sewn with stars, a star brooch. */
function celestialCoat(g: G): void {
  const cx = 55.5;
  bodyPath(g, KAIA_BODY);
  g.fillStyle = lin(g, 20, 72, 90, 104, [
    [0, '#ffffff'],
    [0.45, '#efe6d2'],
    [1, '#a89c86'],
  ]);
  g.fill();
  g.strokeStyle = '#3a3048';
  g.lineWidth = LW.sil;
  g.stroke();
  // the night-blue suit in the coat's opening
  const panel = (): void => {
    g.beginPath();
    g.moveTo(cx - 6.5, 70.5);
    g.bezierCurveTo(cx - 4.4, 80, cx - 4.8, 92, cx - 6.8, 104);
    g.lineTo(cx + 6.8, 104);
    g.bezierCurveTo(cx + 4.8, 92, cx + 4.4, 80, cx + 6.5, 70.5);
    g.closePath();
  };
  panel();
  g.fillStyle = lin(g, 0, 70, 0, 104, [
    [0, '#2a3488'],
    [1, '#0c1036'],
  ]);
  g.fill();
  // stars and a constellation on the suit
  g.beginPath();
  for (const [x, y, r] of [
    [cx - 1.6, 84, 1.5],
    [cx + 1.8, 90, 1.1],
    [cx - 1.2, 96, 1.3],
    [cx + 1.2, 101, 0.9],
  ] as const)
    star8Path(g, x, y, r);
  g.fillStyle = '#ffe08a';
  g.fill();
  g.beginPath();
  g.moveTo(cx - 1.6, 84);
  g.lineTo(cx + 1.8, 90);
  g.lineTo(cx - 1.2, 96);
  g.lineTo(cx + 1.2, 101);
  g.strokeStyle = 'rgba(255,224,138,0.6)';
  g.lineWidth = 0.3;
  g.stroke();
  goldEdge(
    g,
    () => {
      g.beginPath();
      for (const sd of [-1, 1] as const) {
        g.moveTo(cx + sd * 6.5, 70.8);
        g.bezierCurveTo(cx + sd * 4.4, 80, cx + sd * 4.8, 92, cx + sd * 6.8, 104);
      }
    },
    1.2,
  );
  // gold constellation embroidery on the coat's breast
  g.beginPath();
  for (const pts of [
    [
      [28, 86],
      [33, 82],
      [38, 85],
      [41, 80],
    ],
    [
      [70, 82],
      [75, 86],
      [80, 83],
    ],
  ] as const) {
    g.moveTo(pts[0]![0], pts[0]![1]);
    for (const [x, y] of pts.slice(1)) g.lineTo(x, y);
  }
  g.strokeStyle = 'rgba(200,150,50,0.75)';
  g.lineWidth = 0.35;
  g.stroke();
  g.beginPath();
  for (const [x, y, r] of [
    [28, 86, 0.9],
    [33, 82, 1.3],
    [38, 85, 0.8],
    [41, 80, 1.1],
    [70, 82, 1.1],
    [75, 86, 0.8],
    [80, 83, 1.2],
  ] as const)
    star8Path(g, x, y, r * 1.3);
  g.fillStyle = '#d8a030';
  g.fill();
  // the ivory-gold pauldron on her bow shoulder, a star sapphire at its crest
  for (let k = 2; k >= 0; k--) {
    const ox = 29 - k * 2.2;
    const oy = 75.5 + k * 3.6;
    g.beginPath();
    g.moveTo(ox + 12, oy - 1.5);
    g.bezierCurveTo(ox + 4, oy - 5.5, ox - 6, oy - 2.5, ox - 8.5, oy + 6);
    g.quadraticCurveTo(ox + 2, oy + 4.5, ox + 11, oy + 5);
    g.closePath();
    g.fillStyle = lin(g, ox - 8, oy - 5, ox + 8, oy + 6, [
      [0, '#ffffff'],
      [0.5, '#f0e4c4'],
      [1, '#a8885a'],
    ]);
    g.fill();
    g.strokeStyle = '#5a4020';
    g.lineWidth = LW.inner;
    g.stroke();
  }
  g.beginPath();
  for (let k = 2; k >= 0; k--) {
    const ox = 29 - k * 2.2;
    const oy = 75.5 + k * 3.6;
    g.moveTo(ox - 8.2, oy + 5.8);
    g.quadraticCurveTo(ox + 2, oy + 4.3, ox + 10.6, oy + 4.8);
  }
  g.strokeStyle = GOLD.base;
  g.lineWidth = 1;
  g.stroke();
  gem(g, 27.5, 76, 1.8, '#3a6aff', { glow: 0.5 });
  // the star brooch at her collar
  g.beginPath();
  star8Path(g, cx, 76, 4.6, 0.2);
  g.fillStyle = lin(g, cx - 4, 72, cx + 4, 80, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.fine;
  g.stroke();
  gem(g, cx, 76, 1.6, '#bfe0ff', { glow: 0.7, setting: null });
}

const kaiaCelestial: BustCostume = {
  // her pale violets turn white-gold (hair, eyes, lightning); the deep violets to a night blue
  recolor: byLight(
    0.6,
    hueRemap([{ hue: [225, 310], to: 232, s: 0.85, l: -0.02 }]),
    hueRemap([{ hue: [225, 310], to: 43, s: 1, l: -0.05 }]),
  ),
  back: ['#3c4cb4', '#03051a', 'light', true],
  behind(g) {
    const T = bustTime();
    // the night sky: stars blinking and a constellation in gold
    g.save();
    g.beginPath();
    for (let k = 0; k < 26; k++) {
      const x = hash(k + 300) * 100;
      const y = hash(k + 400) * 70;
      const tw = T ? 0.55 + 0.45 * Math.sin(T * (1.3 + (k % 4) * 0.5) + k) : 0.8;
      const r = (0.3 + hash(k + 500) * 0.55) * tw;
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, TAU);
    }
    g.fillStyle = '#fffbea';
    g.fill();
    const cons: [number, number][] = [
      [10, 30],
      [17, 21],
      [26, 24],
      [31, 14],
      [40, 11],
    ];
    g.beginPath();
    cons.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = 'rgba(255,220,130,0.6)';
    g.lineWidth = 0.35;
    g.stroke();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    cons.forEach(([x, y], i) => star4Path(g, x, y, 2.4 + (T ? 0.9 * Math.sin(T * 2.4 + i * 1.7) : 0)));
    g.fillStyle = '#ffe8a8';
    g.fill();
    g.restore();
    thunderHalo(g, 58, 33, 27, T, true);
  },
  dress(g) {
    // celestial ribbons floating over her streaming hair, behind the coat and her head
    const T = bustTime();
    celestialRibbon(
      g,
      [
        [40, 76],
        [24, 70],
        [4, 58],
        [8, 38],
        [11, 24],
        [22, 16],
        [24, 4],
      ],
      2.8,
      T,
      0,
    );
    celestialRibbon(
      g,
      [
        [72, 76],
        [86, 70],
        [100, 62],
        [94, 46],
        [90, 36],
        [96, 26],
        [102, 16],
      ],
      2.6,
      T,
      1.7,
    );
    celestialCoat(g);
  },
  front(g) {
    const T = bustTime();
    // the starlit bow: a gold inlay down each limb, stars glinting along it
    g.save();
    g.beginPath();
    for (const [u0, u1] of [
      [-0.96, -0.16],
      [0.16, 0.96],
    ] as const)
      for (let i = 0; i <= 10; i++) {
        const [x, y] = kaiaBowAt(u0 + ((u1 - u0) * i) / 10);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
    g.strokeStyle = GOLD.mid;
    g.lineWidth = 1.2;
    g.lineCap = 'round';
    g.stroke();
    g.strokeStyle = '#fff4c8';
    g.lineWidth = 0.45;
    g.stroke();
    g.beginPath();
    for (const u of [-1, 1]) {
      const [x, y] = kaiaBowAt(u * 0.99);
      star8Path(g, x, y, 3, 0.2);
    }
    g.fillStyle = '#fff4c8';
    g.fill();
    g.strokeStyle = GOLD.line;
    g.lineWidth = LW.fine;
    g.stroke();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    for (const [u, ph] of [
      [-0.72, 0],
      [-0.42, 1.7],
      [0.45, 3.1],
    ] as const) {
      const [x, y] = kaiaBowAt(u);
      star4Path(g, x, y, 1.8 + 2.4 * (T ? 0.5 + 0.5 * Math.sin(T * 2.6 + ph) : 0.6));
    }
    g.fillStyle = '#fff6d8';
    g.fill();
    g.restore();
    // the star tiara on her brow: a fine gold circlet, a crescent and an eight-pointed star
    g.save();
    onHead(g, KAIA.x, KAIA.y, KAIA.r, KAIA.tilt, 1, 3, 1.04);
    const band = (): void => {
      g.beginPath();
      g.moveTo(36, 28.5);
      g.bezierCurveTo(42, 23.2, 58, 23.2, 64, 28.5);
    };
    band();
    g.strokeStyle = INK;
    g.lineWidth = 2.6;
    g.stroke();
    goldEdge(g, band, 1.5);
    g.beginPath();
    g.arc(50, 21.5, 6.2, 0, TAU);
    g.arc(52.4, 19.6, 5.6, 0, TAU, true);
    g.fillStyle = lin(g, 44, 16, 56, 28, [
      [0, GOLD.hi],
      [1, GOLD.mid],
    ]);
    g.fill('evenodd');
    g.beginPath();
    star8Path(g, 50, 17.5, 6.4, 0);
    g.fillStyle = '#fffbea';
    g.fill();
    g.strokeStyle = GOLD.low;
    g.lineWidth = 0.45;
    g.stroke();
    gem(g, 50, 17.5, 1.5, '#7ab0ff', { setting: null, glow: 0.8 });
    g.beginPath();
    for (const sd of [-1, 1]) {
      g.moveTo(50 + sd * 9.5 + 1.1, 25.3);
      g.arc(50 + sd * 9.5, 25.3, 1.1, 0, TAU);
    }
    g.fillStyle = '#7ab0ff';
    g.fill();
    g.strokeStyle = GOLD.mid;
    g.lineWidth = 0.6;
    g.stroke();
    const tw = T ? Math.max(0, wave(1.5, 2)) : 0;
    if (tw > 0.55) sparkle(g, 50, 9.5, 4.4 * tw, '#ffffff', tw);
    g.restore();
    g.save();
    g.translate(50, 50);
    celestialSparks(g, { t: T, R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle: a gold star tiara. */
function kaiaCelestialHat(g: C, t: number): void {
  g.beginPath();
  g.moveTo(-7.5, -64.2);
  g.quadraticCurveTo(1, -68.4, 9.5, -64.2);
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = '#ffd86a';
  g.lineWidth = 1.7;
  g.stroke();
  g.beginPath();
  star8Path(g, 1, -70.5, 5, t * 0.6);
  fillInk(g, '#fff4c8', 0.8, '#8a5a10');
  disc(g, 1, -70.5, 1.3, '#7ab0ff');
}

// ------------------------------------------------------------------ Kenji: Wandering Ronin (rare)

/** Kenji's head rig (hero-anime-1). */
const KENJI = { x: 51, y: 38.5, r: 17, tilt: 0.06 } as const;

/** Into Kenji's standard head frame (head centre at (50, 41.5), radius 17.5, skull top at y 24). */
function onKenji(g: G): void {
  onHead(g, KENJI.x, KENJI.y, KENJI.r, KENJI.tilt, 1, 0, KENJI.r / 17.5);
}

/** A ragged cloth strip along the points `pts` (centre line), `w0` → `w1` wide, its end frayed; appended. */
function ragStrip(g: C, pts: readonly (readonly [number, number])[], w0: number, w1: number): void {
  const n = pts.length;
  const L: [number, number][] = [];
  const R: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[Math.max(0, i - 1)]!;
    const [x1, y1] = pts[Math.min(n - 1, i + 1)]!;
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    const w = w0 + ((w1 - w0) * i) / (n - 1);
    const [x, y] = pts[i]!;
    L.push([x - ((y1 - y0) / l) * w, y + ((x1 - x0) / l) * w]);
    R.push([x + ((y1 - y0) / l) * w, y - ((x1 - x0) / l) * w]);
  }
  g.moveTo(L[0]![0], L[0]![1]);
  for (const [x, y] of L.slice(1)) g.lineTo(x, y);
  // the frayed end: a zigzag across from one edge to the other
  const [lx, ly] = L[n - 1]!;
  const [rx, ry] = R[n - 1]!;
  const [px, py] = pts[n - 1]!;
  const [qx, qy] = pts[n - 2]!;
  const l = Math.hypot(px - qx, py - qy) || 1;
  for (let k = 1; k <= 5; k++) {
    const f = k / 6;
    const d = k % 2 ? 2.2 : 0.4;
    g.lineTo(lx + (rx - lx) * f + ((px - qx) / l) * d, ly + (ry - ly) * f + ((py - qy) / l) * d);
  }
  for (let i = n - 1; i >= 0; i--) g.lineTo(R[i]![0], R[i]![1]);
  g.closePath();
}

/** Points of a fluttering cloth tail from (x, y) along angle `a`, `len` long, `n` + 1 of them. */
function tailPts(
  x: number,
  y: number,
  a: number,
  len: number,
  t: number,
  ph: number,
  amp: number,
): [number, number][] {
  const out: [number, number][] = [];
  const c = Math.cos(a);
  const s = Math.sin(a);
  for (let i = 0; i <= 8; i++) {
    const f = i / 8;
    const wv = (t ? Math.sin(t * 5.2 - f * 5 + ph) : Math.sin(-f * 5 + ph)) * amp * f;
    out.push([x + c * len * f - s * wv, y + s * len * f + c * wv]);
  }
  return out;
}

/** Leaves blown past the wanderer (field and portrait). */
const roninSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  const n = hi ? 5 : 3;
  const cols = ['#d8a24a', '#b8702a', '#e8c070'];
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 3.6 + (k % 3) * 0.8, hash(k + 120));
    const x = R * 1.1 - u * R * 2.2;
    const y = (k % 2 ? -0.7 : 0.45) * R + (hash(k + 130) - 0.5) * R * 0.5 + Math.sin(t * 1.8 + k) * R * 0.12;
    const l = R * (hi ? 0.07 : 0.1);
    const a = t * (1.6 + (k % 3) * 0.5) + k;
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 4, u * 6);
    g.beginPath();
    leafPath(g, x, y, l, a, l * 0.32 * (0.4 + 0.6 * Math.abs(Math.sin(t * 2.4 + k))));
    g.fillStyle = cols[k % 3]!;
    g.fill();
    g.restore();
  }
};

/** A cool indigo haze behind him. */
const roninAura: OutfitFx = (g, { t, R, ph }) => {
  softGlow(g, 0, 0, R, 'rgba(90,130,230,0.65)', 0.26 + 0.1 * Math.sin(t * 1.6 + ph));
  softGlow(g, 0, R * 0.2, R * 0.6, 'rgba(160,190,255,0.6)', 0.15 + 0.08 * Math.sin(t * 2.3 + ph));
};

/** The worn scarf's cloth colours (faded indigo, its patch and its fringe). */
const SCARF = { hi: '#7a8ab8', base: '#4a5a8c', low: '#232c50', line: '#141a30' } as const;

const kenjiRonin: BustCostume = {
  // his crimson turns indigo; the blade's fire runs pale blue (his face keeps its warm tone)
  recolor: hueRemap([
    { hue: [330, 372], sat: [0.5, 1], to: 224, s: 0.7, l: -0.04 },
    { hue: [8, 34], sat: [0.9, 1], to: 214, s: 0.8, l: 0.06 },
  ]),
  behind(g) {
    const T = bustTime();
    g.save();
    g.translate(50, 54);
    roninAura(g, { t: T, R: 46, hi: true, ph: 0 });
    g.restore();
    // the scarf's long end flying out behind his shoulder
    g.beginPath();
    ragStrip(g, tailPts(68, 62, -0.28, 32, T, 0.4, 3.2), 3.6, 2.6);
    g.fillStyle = lin(g, 68, 56, 100, 56, [
      [0, SCARF.base],
      [1, SCARF.low],
    ]);
    g.fill();
    g.strokeStyle = SCARF.line;
    g.lineWidth = LW.inner;
    g.lineJoin = 'round';
    g.stroke();
  },
  dress(g) {
    // the worn scarf: a thick roll round his shoulders (the collar sits over it), one end hanging
    g.beginPath();
    g.moveTo(25, 70.5);
    g.quadraticCurveTo(51, 81, 77, 70.5);
    g.lineTo(76, 63.5);
    g.quadraticCurveTo(51, 73, 26, 63.5);
    g.closePath();
    g.fillStyle = lin(g, 0, 62, 0, 80, [
      [0, SCARF.hi],
      [0.5, SCARF.base],
      [1, SCARF.low],
    ]);
    g.fill();
    g.strokeStyle = SCARF.line;
    g.lineWidth = LW.sil;
    g.lineJoin = 'round';
    g.stroke();
    g.beginPath();
    for (const x of [30, 36, 66, 72]) {
      g.moveTo(x, 66.5 + Math.abs(x - 51) * -0.12 + 2);
      g.lineTo(x + 2.6, 70.5 + Math.abs(x - 51) * -0.12 + 2.4);
    }
    g.strokeStyle = 'rgba(20,26,48,0.55)';
    g.lineWidth = 0.6;
    g.stroke();
    const T = bustTime();
    g.beginPath();
    ragStrip(g, tailPts(34, 72, 1.72, 27, T * 0.5, 2, 1.2), 4.2, 3.6);
    g.fillStyle = lin(g, 28, 72, 40, 100, [
      [0, SCARF.hi],
      [0.45, SCARF.base],
      [1, SCARF.low],
    ]);
    g.fill();
    g.strokeStyle = SCARF.line;
    g.lineWidth = LW.inner;
    g.stroke();
    // a darned patch and its stitches, and the fringe threads
    g.beginPath();
    g.moveTo(29.6, 82);
    g.lineTo(35.4, 81.2);
    g.lineTo(35.8, 87);
    g.lineTo(30, 87.6);
    g.closePath();
    g.fillStyle = '#6a78a8';
    g.fill();
    g.beginPath();
    for (let k = 0; k < 4; k++) {
      g.moveTo(29.4 + k * 1.8, 81.4 + k * -0.2);
      g.lineTo(29.8 + k * 1.8, 82.8 - k * 0.2);
      g.moveTo(30 + k * 1.8, 86.8);
      g.lineTo(30.2 + k * 1.8, 88.2);
    }
    g.strokeStyle = '#d8d0b8';
    g.lineWidth = 0.35;
    g.stroke();
  },
  front(g) {
    const T = bustTime();
    // the straw kasa, worn low and rakish on his head
    g.save();
    onKenji(g);
    g.translate(50, 30);
    g.rotate(-0.07);
    g.translate(-50, -30);
    // its shadow across his brow
    g.beginPath();
    g.moveTo(31, 29);
    g.quadraticCurveTo(50, 37.5, 69, 29);
    g.quadraticCurveTo(50, 42, 31, 29);
    g.fillStyle = 'rgba(16,20,48,0.35)';
    g.fill();
    const cone = (): void => {
      g.beginPath();
      g.moveTo(50, 2.5);
      g.quadraticCurveTo(38, 15, 16, 28);
      g.quadraticCurveTo(50, 37, 84, 28);
      g.quadraticCurveTo(62, 15, 50, 2.5);
      g.closePath();
    };
    cone();
    g.fillStyle = lin(g, 30, 4, 70, 34, [
      [0, '#fbe6a8'],
      [0.45, '#dcb064'],
      [1, '#8a6228'],
    ]);
    g.fill();
    g.strokeStyle = '#3a2410';
    g.lineWidth = LW.sil;
    g.lineJoin = 'round';
    g.stroke();
    // the weave: ribs from the crown, two rings, a frayed brim
    g.beginPath();
    for (let k = 1; k < 10; k++) {
      const u = k / 10;
      const bx = 16 + 68 * u;
      const by = 28 + 9 * 4 * u * (1 - u) * 0.98;
      g.moveTo(50 + (bx - 50) * 0.06, 2.5 + (by - 2.5) * 0.06);
      g.lineTo(bx, by - 0.4);
    }
    for (const f of [0.42, 0.72]) {
      g.moveTo(50 + (16 - 50) * f, 2.5 + (28 - 2.5) * f);
      g.quadraticCurveTo(50, 2.5 + (37 - 2.5) * f, 50 + (84 - 50) * f, 2.5 + (28 - 2.5) * f);
    }
    g.strokeStyle = 'rgba(110,70,24,0.6)';
    g.lineWidth = 0.4;
    g.stroke();
    g.beginPath();
    g.moveTo(16.5, 28);
    g.quadraticCurveTo(50, 37, 83.5, 28);
    g.strokeStyle = '#6a4418';
    g.lineWidth = 1.2;
    g.stroke();
    g.beginPath();
    for (const [x, y] of [
      [22, 30.2],
      [31, 32.6],
      [44, 33.8],
      [61, 33.4],
      [74, 31.4],
    ] as const) {
      g.moveTo(x, y);
      g.lineTo(x - 0.4, y + 1.6);
    }
    g.strokeStyle = '#8a6228';
    g.lineWidth = 0.4;
    g.stroke();
    // a sheen on the straw, and the loose cord swinging from the brim
    g.beginPath();
    g.moveTo(44, 8);
    g.quadraticCurveTo(36, 16, 26, 24);
    g.strokeStyle = 'rgba(255,248,220,0.55)';
    g.lineWidth = 0.9;
    g.stroke();
    const sw = T ? 0.12 * wave(1.9) : 0;
    g.beginPath();
    g.moveTo(74, 31.4);
    g.quadraticCurveTo(77 + 3 * sw, 40, 75 + 8 * sw, 48);
    g.strokeStyle = '#2a1c14';
    g.lineWidth = 0.7;
    g.stroke();
    disc(g, 75 + 8 * sw, 48.5, 1.1, '#3a5aa8');
    g.restore();
    g.save();
    g.translate(50, 52);
    roninSparks(g, { t: T, R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle: a straw kasa over the headband. */
function kenjiRoninHat(g: C): void {
  g.beginPath();
  g.moveTo(1, -77);
  g.quadraticCurveTo(-4, -70, -13, -64.5);
  g.quadraticCurveTo(1, -60.6, 15, -64.5);
  g.quadraticCurveTo(6, -70, 1, -77);
  g.closePath();
  fillInk(g, '#dcb064', 1.1);
  g.beginPath();
  for (const x of [-7, -2.5, 2.5, 7]) {
    g.moveTo(1 + (x - 1) * 0.12, -75.6);
    g.lineTo(x * 1.25, -62.6 + Math.abs(x) * -0.25);
  }
  g.strokeStyle = 'rgba(110,70,24,0.75)';
  g.lineWidth = 0.6;
  g.stroke();
}

// ------------------------------------------------------------------ Kenji: Oni Mask (epic)

/** The flame-wisps of red spirit fire, `n` circling, each with a trail; half behind, half in front. */
function oniWisps(g: C, t: number, R: number, hi: boolean, ph: number, front: boolean): void {
  const n = hi ? 4 : 3;
  // on a portrait they circle low, round his waist, so none crosses his face
  const cy = hi ? R * 0.62 : -R * 0.05;
  for (let k = 0; k < n; k++) {
    const a0 = t * 1.1 + ph + (k * TAU) / n;
    if (Math.sin(a0) >= 0 !== front) continue;
    const depth = 0.65 + 0.35 * Math.sin(a0);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    for (let j = 1; j <= 4; j++) {
      const a = a0 - j * 0.12;
      const x = Math.cos(a) * R * 0.95;
      const y = Math.sin(a) * R * 0.34 + cy - j * R * 0.03;
      const r = R * (hi ? 0.05 : 0.07) * (1 - j * 0.18);
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, TAU);
    }
    g.fillStyle = 'rgba(255,60,70,0.8)';
    g.globalAlpha *= 0.45 * depth;
    g.fill();
    g.restore();
    const x = Math.cos(a0) * R * 0.95;
    const y = Math.sin(a0) * R * 0.34 + cy;
    const h = R * (hi ? 0.17 : 0.24) * depth;
    const fl = t ? Math.sin(t * 13 + k * 2) : 0;
    g.save();
    g.globalAlpha *= 0.6 + 0.4 * depth;
    g.beginPath();
    g.moveTo(x, y - h * (1 + 0.15 * fl));
    g.bezierCurveTo(x + h * 0.48, y - h * 0.35, x + h * 0.42, y + h * 0.1, x, y + h * 0.18);
    g.bezierCurveTo(x - h * 0.42, y + h * 0.1, x - h * 0.48, y - h * 0.35, x, y - h * (1 + 0.15 * fl));
    const gr = g.createLinearGradient(x, y - h, x, y + h * 0.2);
    gr.addColorStop(0, '#ffd0c8');
    gr.addColorStop(0.45, '#ff3a4a');
    gr.addColorStop(1, '#8a0418');
    g.fillStyle = gr;
    g.fill();
    g.restore();
    softGlow(g, x, y - h * 0.3, h * 1.3, 'rgba(255,40,60,0.85)', 0.5 * depth);
  }
}

const oniAura: OutfitFx = (g, { t, R, hi, ph }) => {
  softGlow(g, 0, R * 0.05, R * 1.05, 'rgba(220,20,50,0.7)', 0.32 + 0.12 * Math.sin(t * 2.6 + ph));
  oniWisps(g, t, R, hi, ph, false);
};

const oniSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  oniWisps(g, t, R, hi, ph, true);
  const n = hi ? 8 : 4;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 2 + (k % 4) * 0.4, hash(k + 140));
    const x = (hash(k + 150) - 0.5) * R * 1.8 + Math.sin(t * 2.5 + k) * R * 0.08;
    const y = R * 0.95 - u * R * 2.05;
    const r = R * (hi ? 0.018 : 0.03) * (1 - u * 0.5) * (0.7 + 0.3 * Math.sin(t * 15 + k * 3));
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fillStyle = 'rgba(255,120,120,0.95)';
  g.fill();
  g.restore();
};

/**
 * The oni half-mask, its brow at (0, 0), `s` its scale: red lacquer, ivory horns, gold eyes
 * under a scowl, a broad nose and two fangs at its lower edge.
 */
function oniMask(g: C, s: number, glowA: number): void {
  // horns
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(sd * 3.2 * s, -2.6 * s);
    g.bezierCurveTo(sd * 4.4 * s, -6 * s, sd * 5.2 * s, -9 * s, sd * 7.4 * s, -11.6 * s);
    g.bezierCurveTo(sd * 6.6 * s, -8.4 * s, sd * 7.2 * s, -5.4 * s, sd * 6.4 * s, -1.8 * s);
    g.closePath();
  }
  const hg = g.createLinearGradient(0, -11.6 * s, 0, -1.8 * s);
  hg.addColorStop(0, '#fffaf0');
  hg.addColorStop(0.6, '#e8d8b0');
  hg.addColorStop(1, '#9a7a48');
  fillInk(g, hg, 0.5 * s, '#2a1408');
  // the face: forehead, cheeks, the jagged lower edge with its fangs
  g.beginPath();
  g.moveTo(-6.8 * s, -1.5 * s);
  g.bezierCurveTo(-6.4 * s, -4.4 * s, 6.4 * s, -4.4 * s, 6.8 * s, -1.5 * s);
  g.bezierCurveTo(7.6 * s, 2 * s, 7 * s, 5.8 * s, 5.4 * s, 8.4 * s);
  g.lineTo(3.4 * s, 8);
  g.lineTo(2.6 * s, 10.6 * s);
  g.lineTo(1.6 * s, 8.6 * s);
  g.lineTo(-1.6 * s, 8.6 * s);
  g.lineTo(-2.6 * s, 10.6 * s);
  g.lineTo(-3.4 * s, 8 * s);
  g.lineTo(-5.4 * s, 8.4 * s);
  g.bezierCurveTo(-7 * s, 5.8 * s, -7.6 * s, 2 * s, -6.8 * s, -1.5 * s);
  g.closePath();
  const mg = g.createLinearGradient(-6 * s, -4 * s, 6 * s, 9 * s);
  mg.addColorStop(0, '#ff6a6a');
  mg.addColorStop(0.4, '#d01c2a');
  mg.addColorStop(1, '#5a0410');
  fillInk(g, mg, 0.55 * s, '#1a0206');
  // the fangs' white
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(sd * 3.1 * s, 8.1 * s);
    g.lineTo(sd * 2.6 * s, 10.3 * s);
    g.lineTo(sd * 1.9 * s, 8.5 * s);
    g.closePath();
  }
  g.fillStyle = '#fffaf0';
  g.fill();
  // the scowl: heavy black brows, gold eyes with slit pupils, the nose
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(sd * 6 * s, -1 * s);
    g.quadraticCurveTo(sd * 3.6 * s, -2.4 * s, sd * 0.8 * s, 0.6 * s);
    g.lineTo(sd * 1.4 * s, 1.4 * s);
    g.quadraticCurveTo(sd * 3.8 * s, -0.6 * s, sd * 5.8 * s, 0.4 * s);
    g.closePath();
  }
  g.fillStyle = '#1a0206';
  g.fill();
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(sd * 1.6 * s, 2.2 * s);
    g.quadraticCurveTo(sd * 3.6 * s, 0.9 * s, sd * 5.3 * s, 2.1 * s);
    g.quadraticCurveTo(sd * 3.6 * s, 3.9 * s, sd * 1.6 * s, 2.2 * s);
    g.closePath();
  }
  g.fillStyle = '#ffd23a';
  g.fill();
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(sd * 3.5 * s + 0.35 * s, 1.5 * s);
    g.ellipse(sd * 3.5 * s, 2.3 * s, 0.35 * s, 0.85 * s, 0, 0, TAU);
  }
  g.fillStyle = '#1a0206';
  g.fill();
  g.beginPath();
  g.moveTo(0, 2.2 * s);
  g.quadraticCurveTo(-1.6 * s, 5 * s, -2 * s, 6 * s);
  g.quadraticCurveTo(0, 6.8 * s, 2 * s, 6 * s);
  g.quadraticCurveTo(1.6 * s, 5 * s, 0, 2.2 * s);
  g.fillStyle = '#a80c1c';
  g.fill();
  g.strokeStyle = '#1a0206';
  g.lineWidth = 0.35 * s;
  g.stroke();
  // lacquer gleam
  g.beginPath();
  g.moveTo(-4.6 * s, -2.4 * s);
  g.quadraticCurveTo(-1 * s, -3.6 * s, 2.6 * s, -2.8 * s);
  g.strokeStyle = 'rgba(255,230,230,0.7)';
  g.lineWidth = 0.55 * s;
  g.stroke();
  if (glowA > 0)
    for (const sd of [-1, 1]) softGlow(g, sd * 3.5 * s, 2.3 * s, 2.4 * s, 'rgba(255,210,60,0.9)', glowA);
}

/** The black lacquer cuirass, laced in crimson, a gold horned crest at its heart. */
function oniCuirass(g: G): void {
  const plate = (): void => {
    g.beginPath();
    g.moveTo(23, 104);
    g.bezierCurveTo(23.5, 93, 27, 84.5, 35, 82.6);
    g.quadraticCurveTo(51, 79.4, 67, 82.6);
    g.bezierCurveTo(75, 84.5, 78.5, 93, 79, 104);
    g.closePath();
  };
  plate();
  g.fillStyle = lin(g, 30, 80, 70, 104, [
    [0, '#4a4a5a'],
    [0.3, '#16141c'],
    [1, '#050408'],
  ]);
  g.fill();
  g.strokeStyle = '#000000';
  g.lineWidth = LW.sil;
  g.stroke();
  // rows of crimson lacing across the lames
  g.beginPath();
  for (const y of [89, 95, 101]) {
    g.moveTo(24, y + 1.6);
    g.quadraticCurveTo(51, y - 3, 78, y + 1.6);
  }
  g.strokeStyle = '#b8101e';
  g.lineWidth = 1.6;
  g.stroke();
  g.beginPath();
  for (const y of [89, 95, 101])
    for (let k = 0; k < 9; k++) {
      const x = 28 + k * 5.8;
      const yy = y + 1.6 - 4.6 * (1 - ((x - 51) / 27) ** 2) * 1;
      g.moveTo(x - 1, yy - 1.2);
      g.lineTo(x + 1, yy + 1.2);
      g.moveTo(x + 1, yy - 1.2);
      g.lineTo(x - 1, yy + 1.2);
    }
  g.strokeStyle = '#ff6a6a';
  g.lineWidth = 0.45;
  g.stroke();
  g.beginPath();
  g.ellipse(42, 85.6, 12, 1.6, -0.08, 0, TAU);
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.fill();
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(24, 92);
      g.bezierCurveTo(27, 86, 30, 83.4, 35, 82.6);
      g.quadraticCurveTo(51, 79.4, 67, 82.6);
      g.bezierCurveTo(72, 83.4, 75, 86, 78, 92);
    },
    1.2,
  );
  // the crest: a gold disc between two gold horns, a ruby at its centre
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(51 + sd * 2.6, 89);
    g.quadraticCurveTo(51 + sd * 6, 86.6, 51 + sd * 6.8, 81.8);
    g.quadraticCurveTo(51 + sd * 4.8, 85.6, 51 + sd * 1.8, 87);
    g.closePath();
  }
  g.moveTo(54.4, 91);
  g.arc(51, 91, 3.4, 0, TAU);
  g.fillStyle = lin(g, 45, 82, 57, 95, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.fine + 0.1;
  g.stroke();
  gem(g, 51, 91, 1.7, '#ff1a2a', { setting: null, glow: 0.7 });
}

const kenjiOni: BustCostume = {
  // white hair (its darkest strands silver, so its lines still read); deep crimson lacquer; the
  // blade's fire burns red
  recolor: byLight(
    0.06,
    hueRemap([
      { hue: [232, 262], sat: [0.15, 0.6], to: 232, s: 0.3, l: 0.42 },
      { hue: [330, 372], sat: [0.5, 1], to: 352, s: 1, l: -0.1 },
    ]),
    hueRemap([
      { hue: [232, 262], sat: [0.15, 1], to: 230, s: 0.22, l: 0.72 },
      { hue: [330, 372], sat: [0.5, 1], to: 352, s: 1, l: -0.14 },
      { hue: [8, 36], sat: [0.9, 1], to: 354, s: 1, l: -0.02 },
    ]),
  ),
  back: ['#a0102a', '#0c0106', 'embers', true],
  behind(g) {
    g.save();
    g.translate(50, 54);
    oniAura(g, { t: bustTime(), R: 46, hi: true, ph: 0 });
    g.restore();
  },
  dress(g) {
    oniCuirass(g);
  },
  front(g) {
    const T = bustTime();
    // the mask pushed to the side of his head, over the headband's knot, its cord round his head
    g.save();
    onKenji(g);
    g.beginPath();
    g.moveTo(33, 31);
    g.quadraticCurveTo(50, 22.5, 64, 25.5);
    g.strokeStyle = '#1a0206';
    g.lineWidth = 1.1;
    g.stroke();
    g.translate(68, 26);
    g.rotate(0.6 + (T ? 0.025 * wave(1.3) : 0));
    oniMask(g, 1.25, T ? 0.35 + 0.25 * Math.max(0, wave(2.2)) : 0.35);
    g.restore();
    g.save();
    g.translate(50, 52);
    oniSparks(g, { t: T, R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle: the oni mask on the side of his head. */
function kenjiOniHat(g: C, t: number): void {
  g.save();
  g.translate(-5.5, -62.5);
  g.rotate(-0.55 + 0.04 * Math.sin(t * 1.3));
  oniMask(g, 0.62, 0);
  g.restore();
}

// ------------------------------------------------------------------ Kenji: Azure Dragon (legendary)

/** The spirit dragon's spine behind Kenji, from the head down the coils to the tail (bust space). */
const DRAGON_SPINE: readonly (readonly [number, number])[] = [
  [17, 46],
  [8, 36],
  [11, 19],
  [27, 8],
  [51, 3],
  [76, 9],
  [91, 25],
  [92, 47],
  [88, 67],
  [96, 88],
  [102, 104],
];

/** A Catmull-Rom point on `pts` at u (0 … 1), and the tangent. */
function spineAt(pts: readonly (readonly [number, number])[], u: number): [number, number, number, number] {
  const n = pts.length - 1;
  const f = Math.min(n - 1e-6, Math.max(0, u * n));
  const i = Math.floor(f);
  const s = f - i;
  const p0 = pts[Math.max(0, i - 1)]!;
  const p1 = pts[i]!;
  const p2 = pts[i + 1]!;
  const p3 = pts[Math.min(n, i + 2)]!;
  const cr = (a: number, b: number, c: number, d: number): number =>
    0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (-a + 3 * b - 3 * c + d) * s * s * s);
  const dr = (a: number, b: number, c: number, d: number): number =>
    0.5 * (-a + c + 2 * (2 * a - 5 * b + 4 * c - d) * s + 3 * (-a + 3 * b - 3 * c + d) * s * s);
  return [
    cr(p0[0], p1[0], p2[0], p3[0]),
    cr(p0[1], p1[1], p2[1], p3[1]),
    dr(p0[0], p1[0], p2[0], p3[0]),
    dr(p0[1], p1[1], p2[1], p3[1]),
  ];
}

/**
 * An eastern dragon's head facing +x, the back of its skull at (0, 0), `s` its scale: antlers,
 * a flame mane, an open jaw with fangs, a glowing eye and whiskers streaming back.
 */
function dragonHead(g: C, s: number, t: number, hi: boolean): void {
  const sw = t ? Math.sin(t * 2.1) : 0;
  const S = (x: number, y: number): [number, number] => [x * s, y * s];
  const path = (pts: [number, number][]): void => {
    g.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i + 2 < pts.length; i += 3) {
      const [a, b, c] = [pts[i]!, pts[i + 1]!, pts[i + 2]!];
      g.bezierCurveTo(a[0], a[1], b[0], b[1], c[0], c[1]);
    }
    g.closePath();
  };
  // mane: flame tufts streaming back from the skull and jaw
  g.beginPath();
  for (const [x, y, a, l] of [
    [-1, -4, -2.6, 9],
    [-2, -1, -2.9, 10],
    [-1.5, 2.5, 2.9, 9],
    [0.5, 5, 2.5, 7],
    [1, -6, -2.2, 7],
  ] as const) {
    const aa = a + (t ? 0.12 * Math.sin(t * 6 + x * 3 + y) : 0);
    const [bx, by] = S(x, y);
    const c = Math.cos(aa);
    const sn = Math.sin(aa);
    g.moveTo(bx - sn * 2 * s, by + c * 2 * s);
    g.quadraticCurveTo(
      bx + c * l * 0.5 * s - sn * 2.4 * s,
      by + sn * l * 0.5 * s + c * 2.4 * s,
      bx + c * l * s,
      by + sn * l * s,
    );
    g.quadraticCurveTo(
      bx + c * l * 0.4 * s + sn * 1.6 * s,
      by + sn * l * 0.4 * s - c * 1.6 * s,
      bx + sn * 2 * s,
      by - c * 2 * s,
    );
    g.closePath();
  }
  const mg = g.createLinearGradient(-10 * s, 0, 2 * s, 0);
  mg.addColorStop(0, '#e8fbff');
  mg.addColorStop(1, '#5ac8ff');
  fillInk(g, mg, 0.4 * s, '#0a2a60');
  // antlers sweeping back
  g.beginPath();
  for (const [dy, k] of [
    [-5.5, 1],
    [-4.2, 0.82],
  ] as const) {
    g.moveTo(...S(1.5, dy));
    g.quadraticCurveTo(...S(-4 * k, dy - 6 * k), ...S(-11 * k, dy - 8.5 * k));
    g.moveTo(...S(-3.6 * k, dy - 4.6 * k));
    g.quadraticCurveTo(...S(-4 * k, dy - 8.4 * k), ...S(-2.4 * k, dy - 10.6 * k));
  }
  g.lineCap = 'round';
  g.strokeStyle = '#2a1c08';
  g.lineWidth = 2.2 * s;
  g.stroke();
  g.strokeStyle = '#f2d27a';
  g.lineWidth = 1.3 * s;
  g.stroke();
  // the lower jaw, opening and closing a little
  const jo = 2.2 + 0.8 * sw;
  g.beginPath();
  path([
    S(1, 2),
    S(5, 3 + jo * 0.3),
    S(10, 3 + jo),
    S(14.5, 3.2 + jo * 1.25),
    S(13, 5 + jo * 1.2),
    S(6, 6.4 + jo * 0.5),
    S(0.5, 5),
  ]);
  const jg = g.createLinearGradient(0, 2 * s, 0, 8 * s);
  jg.addColorStop(0, '#bff0ff');
  jg.addColorStop(1, '#3a9ae8');
  fillInk(g, jg, 0.45 * s, '#0a2a60');
  // the mouth's inside, and fangs
  g.beginPath();
  g.moveTo(...S(4, 2.4));
  g.lineTo(...S(15, 1.4));
  g.lineTo(...S(14, 2.8 + jo * 1.1));
  g.lineTo(...S(5, 3.4 + jo * 0.3));
  g.closePath();
  g.fillStyle = '#4a0a2a';
  g.fill();
  g.beginPath();
  for (const [x, y, d] of [
    [13, 1.6, 1],
    [10.5, 1.9, 1],
    [12.6, 2.6 + jo * 1.1, -1],
    [9.6, 2.9 + jo * 0.9, -1],
  ] as const) {
    g.moveTo(...S(x - 0.6, y));
    g.lineTo(...S(x, y + d * 1.6));
    g.lineTo(...S(x + 0.6, y));
    g.closePath();
  }
  g.fillStyle = '#ffffff';
  g.fill();
  // the head: brow ridge, long snout, a bulb at the nose
  g.beginPath();
  path([
    S(-2, -3),
    S(0, -7.4),
    S(5, -7.6),
    S(7.5, -5.2),
    S(10, -4.6),
    S(14, -4.6),
    S(16.4, -2.8),
    S(17.6, -1.2),
    S(17, 1.6),
    S(15, 1.8),
    S(10, 2.2),
    S(4, 2.6),
    S(-1, 4),
    S(-3, 1.5),
    S(-3.2, -1),
    S(-2, -3),
  ]);
  const hg = g.createLinearGradient(0, -7 * s, 0, 3 * s);
  hg.addColorStop(0, '#9fe6ff');
  hg.addColorStop(0.5, '#2a90e8');
  hg.addColorStop(1, '#0c4aa8');
  fillInk(g, hg, 0.55 * s, '#061a48');
  // scales on the snout, the nostril, the brow
  g.beginPath();
  g.moveTo(...S(7.8, -4.6));
  g.quadraticCurveTo(...S(11, -3.4), ...S(15.5, -3));
  g.moveTo(...S(15.6, -1.4));
  g.arc(15 * s, -1.2 * s, 0.6 * s, 0, TAU);
  g.strokeStyle = 'rgba(6,26,72,0.8)';
  g.lineWidth = 0.4 * s;
  g.stroke();
  g.beginPath();
  g.moveTo(...S(-0.5, -5.6));
  g.quadraticCurveTo(...S(3, -7.2), ...S(6.4, -5.2));
  g.strokeStyle = 'rgba(230,250,255,0.85)';
  g.lineWidth = 0.6 * s;
  g.stroke();
  // the eye, burning gold
  g.beginPath();
  g.moveTo(...S(2.6, -3.6));
  g.quadraticCurveTo(...S(4.6, -5.4), ...S(6.8, -3.8));
  g.quadraticCurveTo(...S(4.6, -2.6), ...S(2.6, -3.6));
  g.fillStyle = '#ffe06a';
  g.fill();
  g.strokeStyle = '#061a48';
  g.lineWidth = 0.4 * s;
  g.stroke();
  g.beginPath();
  g.ellipse(4.8 * s, -3.8 * s, 0.35 * s, 0.9 * s, 0, 0, TAU);
  g.fillStyle = '#061a48';
  g.fill();
  if (hi)
    softGlow(
      g,
      4.8 * s,
      -3.8 * s,
      3.2 * s,
      'rgba(255,230,120,0.9)',
      0.5 + 0.3 * (t ? Math.max(0, Math.sin(t * 2.6)) : 0),
    );
  // whiskers streaming back
  g.beginPath();
  for (const [y0, k] of [
    [-0.5, 1],
    [1.2, 0.8],
  ] as const) {
    g.moveTo(...S(16, y0));
    g.bezierCurveTo(...S(18, y0 + 6 * k), ...S(8, y0 + 10 * k + sw * 2), ...S(-4, y0 + 9 * k + sw * 3));
  }
  g.strokeStyle = '#e8fbff';
  g.lineWidth = 0.6 * s;
  g.stroke();
}

/**
 * The azure dragon coiling behind him: a long body along `DRAGON_SPINE`, scaled back and pale
 * belly, fins along its back and a flame mane; its head turned toward him, jaws open.
 */
function azureDragon(g: G, t: number): void {
  const N = 34;
  const L: [number, number][] = [];
  const Rr: [number, number][] = [];
  const mid: [number, number, number, number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const [x0, y0, dx, dy] = spineAt(DRAGON_SPINE, u);
    const l = Math.hypot(dx, dy) || 1;
    // the inner side (toward him) is to the right of the way the body runs
    const nx = -dy / l;
    const ny = dx / l;
    const wv = t ? Math.sin(t * 1.6 - u * 9) * 1.3 * Math.min(1, u * 4) : 0;
    const x = x0 + nx * wv;
    const y = y0 + ny * wv;
    const w = (u < 0.06 ? 3.2 + u * 40 : 5.6 * (1 - Math.max(0, u - 0.35) * 1.15)) + 0.5;
    L.push([x - nx * w, y - ny * w]);
    Rr.push([x + nx * w, y + ny * w]);
    mid.push([x, y, nx, ny, w]);
  }
  const body = (): void => {
    g.beginPath();
    g.moveTo(L[0]![0], L[0]![1]);
    for (const [x, y] of L.slice(1)) g.lineTo(x, y);
    for (let i = N; i >= 0; i--) g.lineTo(Rr[i]![0], Rr[i]![1]);
    g.closePath();
  };
  // the dragon's glow
  softGlow(g, 50, 30, 44, 'rgba(60,170,255,0.8)', 0.22 + (t ? 0.08 * Math.sin(t * 1.8) : 0));
  // fins along its back (the outer side), drawn first so the body overlaps their roots
  g.beginPath();
  for (let i = 3; i < N - 2; i += 2) {
    const [x, y, nx, ny, w] = mid[i]!;
    const [x2, y2] = mid[i + 1]!;
    const h = w * 0.85 + 1.2;
    g.moveTo(x - nx * w * 0.6, y - ny * w * 0.6);
    g.lineTo(x - nx * (w + h) + (x2 - x) * 0.9, y - ny * (w + h) + (y2 - y) * 0.9);
    g.lineTo(x2 - nx * w * 0.6, y2 - ny * w * 0.6);
    g.closePath();
  }
  g.fillStyle = '#1e64c8';
  g.fill();
  g.strokeStyle = '#061a48';
  g.lineWidth = LW.inner;
  g.lineJoin = 'round';
  g.stroke();
  // the body: azure, a deep band down its back and pale belly plates along its inner side
  body();
  g.fillStyle = '#2a8ae8';
  g.fill();
  const band = (f0: number, f1: number): void => {
    g.beginPath();
    for (let i = 1; i <= N; i++) {
      const [x, y, nx, ny, w] = mid[i]!;
      if (i === 1) g.moveTo(x + nx * w * f0, y + ny * w * f0);
      else g.lineTo(x + nx * w * f0, y + ny * w * f0);
    }
    for (let i = N; i >= 1; i--) {
      const [x, y, nx, ny, w] = mid[i]!;
      g.lineTo(x + nx * w * f1, y + ny * w * f1);
    }
    g.closePath();
  };
  band(-1, -0.42);
  g.fillStyle = '#0e44a8';
  g.fill();
  band(0.22, 0.86);
  g.fillStyle = '#d4f4ff';
  g.fill();
  g.beginPath();
  for (let i = 2; i < N; i++) {
    const [x, y, nx, ny, w] = mid[i]!;
    g.moveTo(x + nx * w * 0.22, y + ny * w * 0.22);
    g.lineTo(x + nx * w * 0.86, y + ny * w * 0.86);
  }
  g.strokeStyle = 'rgba(40,120,200,0.7)';
  g.lineWidth = 0.4;
  g.stroke();
  body();
  g.strokeStyle = '#061a48';
  g.lineWidth = LW.sil;
  g.stroke();
  // scales on its back: rows of little arcs
  g.beginPath();
  for (let i = 2; i < N - 1; i++) {
    const [x, y, nx, ny, w] = mid[i]!;
    const [x2, y2] = mid[i + 1]!;
    const tx = (x2 - x) * 0.5;
    const ty = (y2 - y) * 0.5;
    for (const f of i % 2 ? [-0.25, -0.7] : [-0.48]) {
      const cx = x + nx * w * f;
      const cy = y + ny * w * f;
      g.moveTo(cx - ty * 0.9 - tx, cy + tx * 0.9 - ty);
      g.quadraticCurveTo(cx + tx * 0.6, cy + ty * 0.6, cx + ty * 0.9 - tx, cy - tx * 0.9 - ty);
    }
  }
  g.strokeStyle = 'rgba(170,225,255,0.7)';
  g.lineWidth = 0.4;
  g.stroke();
  // azure flames licking off its back
  if (t) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    for (let i = 5; i < N - 6; i += 3) {
      const [x, y, nx, ny, w] = mid[i]!;
      const h = 3.2 + 1.6 * Math.sin(t * 8 + i * 1.9);
      const bx = x - nx * w;
      const by = y - ny * w;
      g.moveTo(bx - ny * 1.4, by + nx * 1.4);
      g.quadraticCurveTo(
        bx - nx * h * 0.6 + ny * 0.8,
        by - ny * h * 0.6 - nx * 0.8,
        bx - nx * h + ny * 1.6,
        by - ny * h - nx * 1.6,
      );
      g.quadraticCurveTo(bx - nx * h * 0.4, by - ny * h * 0.4, bx + ny * 1.4, by - nx * 1.4);
      g.closePath();
    }
    g.fillStyle = 'rgba(120,230,255,0.75)';
    g.fill();
    g.restore();
  }
  // the head, turned in toward him
  const [hx, hy] = mid[0]!;
  g.save();
  g.translate(hx + 1, hy - 1);
  g.rotate(0.22 + (t ? 0.05 * Math.sin(t * 1.3) : 0));
  dragonHead(g, 1.15, t, true);
  g.restore();
}

/** Stylised clouds (a lobed body, a curl at its end), drifting; appended and filled by the caller. */
function cloudPath(g: C, x: number, y: number, s: number): void {
  g.moveTo(x - 9 * s, y + 2 * s);
  g.bezierCurveTo(x - 11 * s, y - 2 * s, x - 7 * s, y - 4 * s, x - 5 * s, y - 2.6 * s);
  g.bezierCurveTo(x - 5 * s, y - 7 * s, x + 1 * s, y - 7 * s, x + 1.6 * s, y - 3.4 * s);
  g.bezierCurveTo(x + 3 * s, y - 6 * s, x + 8 * s, y - 5 * s, x + 7.6 * s, y - 1 * s);
  g.bezierCurveTo(x + 11 * s, y - 1 * s, x + 11 * s, y + 3 * s, x + 7.6 * s, y + 3 * s);
  g.lineTo(x - 9 * s, y + 3 * s);
  g.closePath();
}

/** The dragon-scale breastplate: rows of azure scales, a gold rim and a dragon-pearl medallion. */
function dragonCuirass(g: G): void {
  const plate = (): void => {
    g.beginPath();
    g.moveTo(23, 104);
    g.bezierCurveTo(23.5, 93, 27, 84.5, 35, 82.6);
    g.quadraticCurveTo(51, 79.4, 67, 82.6);
    g.bezierCurveTo(75, 84.5, 78.5, 93, 79, 104);
    g.closePath();
  };
  plate();
  g.fillStyle = lin(g, 30, 80, 70, 104, [
    [0, '#3a8ae8'],
    [0.5, '#164aa8'],
    [1, '#081c50'],
  ]);
  g.fill();
  g.strokeStyle = '#040c28';
  g.lineWidth = LW.sil;
  g.stroke();
  // scales: rows of scallops, each row offset by half a scale
  g.save();
  plate();
  g.clip();
  g.beginPath();
  for (let r = 0; r < 6; r++) {
    const y = 84 + r * 3.6;
    for (let k = 0; k < 17; k++) {
      const x = 22 + k * 3.6 + (r % 2) * 1.8;
      g.moveTo(x - 1.8, y);
      g.quadraticCurveTo(x - 1.8, y + 3, x, y + 3.3);
      g.quadraticCurveTo(x + 1.8, y + 3, x + 1.8, y);
    }
  }
  g.strokeStyle = 'rgba(170,230,255,0.75)';
  g.lineWidth = 0.45;
  g.stroke();
  g.beginPath();
  g.ellipse(42, 86.4, 13, 2.2, -0.08, 0, TAU);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.fill();
  g.restore();
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(24, 92);
      g.bezierCurveTo(27, 86, 30, 83.4, 35, 82.6);
      g.quadraticCurveTo(51, 79.4, 67, 82.6);
      g.bezierCurveTo(72, 83.4, 75, 86, 78, 92);
    },
    1.3,
  );
  // gold cloud scrolls at its shoulders, and the pearl medallion
  g.beginPath();
  for (const [x, sd] of [
    [31, -1],
    [71, 1],
  ] as const) {
    g.moveTo(x - 3 * sd, 88);
    g.bezierCurveTo(x - 3 * sd, 85.4, x + 1 * sd, 85.4, x + 1 * sd, 87.4);
    g.bezierCurveTo(x + 1 * sd, 88.6, x - 1 * sd, 88.6, x - 0.8 * sd, 87.6);
    g.moveTo(x + 1 * sd, 87.4);
    g.quadraticCurveTo(x + 4 * sd, 85, x + 6 * sd, 87.6);
  }
  g.strokeStyle = GOLD.base;
  g.lineWidth = 0.7;
  g.stroke();
  g.beginPath();
  g.arc(51, 91, 4.4, 0, TAU);
  g.fillStyle = lin(g, 46, 86, 56, 96, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = LW.inner;
  g.stroke();
  gem(g, 51, 91, 2.6, '#5ae0ff', { setting: null, glow: 0.9 });
  glint(g, 50, 89.6, 5, 4.2, 1.4);
}

/** The dragon kabuto, in the standard head frame: a lacquered bowl, flared neck guards, gold horns. */
function dragonKabuto(g: G, t: number): void {
  // the neck guard flaring out both sides, three lames each
  for (const sd of [-1, 1] as const)
    for (let k = 2; k >= 0; k--) {
      const y0 = 29 + k * 3.6;
      g.beginPath();
      g.moveTo(50 + sd * 17, y0 - 1);
      g.quadraticCurveTo(50 + sd * (24 + k * 2), y0 - 0.5, 50 + sd * (29 + k * 3.2), y0 + 4);
      g.lineTo(50 + sd * (28 + k * 3), y0 + 7.4);
      g.quadraticCurveTo(50 + sd * (23 + k * 2), y0 + 3.8, 50 + sd * 17, y0 + 4);
      g.closePath();
      g.fillStyle = lin(g, 0, y0, 0, y0 + 7.4, [
        [0, '#5ab8ff'],
        [0.5, '#1c64c8'],
        [1, '#0a2a70'],
      ]);
      g.fill();
      g.strokeStyle = '#040c28';
      g.lineWidth = LW.inner;
      g.stroke();
      g.beginPath();
      g.moveTo(50 + sd * 17.5, y0 + 3.6);
      g.quadraticCurveTo(50 + sd * (23 + k * 2), y0 + 3.4, 50 + sd * (28 + k * 3), y0 + 7);
      g.strokeStyle = GOLD.base;
      g.lineWidth = 0.6;
      g.stroke();
    }
  // the bowl, its ridges and its gold band
  const bowl = (): void => {
    g.beginPath();
    g.moveTo(31.5, 30.5);
    g.bezierCurveTo(31, 17, 40, 10.5, 50, 10.5);
    g.bezierCurveTo(60, 10.5, 69, 17, 68.5, 30.5);
    g.closePath();
  };
  bowl();
  g.fillStyle = lin(g, 34, 10, 66, 31, [
    [0, '#4a6ab8'],
    [0.4, '#16245a'],
    [1, '#060a24'],
  ]);
  g.fill();
  g.strokeStyle = '#020410';
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  for (const k of [-3, -2, -1, 0, 1, 2, 3]) {
    g.moveTo(50 + k * 1.2, 11);
    g.quadraticCurveTo(50 + k * 4.4, 15, 50 + k * 5.6, 28.5);
  }
  g.strokeStyle = 'rgba(150,200,255,0.4)';
  g.lineWidth = 0.4;
  g.stroke();
  g.beginPath();
  g.ellipse(43, 16, 6, 2.2, -0.6, 0, TAU);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fill();
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(31.6, 28);
      g.quadraticCurveTo(50, 23.4, 68.4, 28);
    },
    1.5,
  );
  // the visor
  g.beginPath();
  g.moveTo(32, 30.2);
  g.quadraticCurveTo(50, 25.2, 68, 30.2);
  g.lineTo(66.5, 32.4);
  g.quadraticCurveTo(50, 28.4, 33.5, 32.4);
  g.closePath();
  g.fillStyle = '#0c1640';
  g.fill();
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(33.5, 32.4);
      g.quadraticCurveTo(50, 28.4, 66.5, 32.4);
    },
    0.9,
  );
  // the turned-back flaps, gold-crested
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 17.5, 22);
    g.quadraticCurveTo(50 + sd * 24, 21.5, 50 + sd * 25, 26);
    g.lineTo(50 + sd * 18.5, 31);
    g.closePath();
    g.fillStyle = lin(g, 50 + sd * 17, 22, 50 + sd * 25, 31, [
      [0, '#6ac8ff'],
      [1, '#1450b0'],
    ]);
    g.fill();
    g.strokeStyle = '#040c28';
    g.lineWidth = LW.inner;
    g.stroke();
    gem(g, 50 + sd * 21, 25.6, 0.9, '#5ae0ff', { glow: 0 });
  }
  // the crest: two gold dragon horns rising in a V, a dragon pearl between them
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(50 + sd * 1.8, 27);
    g.bezierCurveTo(50 + sd * 6, 20, 50 + sd * 9, 10, 50 + sd * 15.5, -2);
    g.bezierCurveTo(50 + sd * 9.6, 6, 50 + sd * 6.4, 16, 50 + sd * 4.4, 27.4);
    g.closePath();
  }
  g.fillStyle = lin(g, 50, -2, 50, 28, [
    [0, '#fffbe0'],
    [0.4, GOLD.base],
    [1, GOLD.low],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.6;
  g.stroke();
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(50 + sd * 3.4, 25);
    g.bezierCurveTo(50 + sd * 6.6, 18, 50 + sd * 9, 10, 50 + sd * 13.6, 1);
  }
  g.strokeStyle = 'rgba(255,255,240,0.8)';
  g.lineWidth = 0.5;
  g.stroke();
  gem(g, 50, 25.6, 2.9, '#5ae0ff', { glow: 1 });
  const tw = t ? Math.max(0, Math.sin(t * 1.5 + 0.8)) : 0;
  if (tw > 0.6) {
    sparkle(g, 50 - 15.2, -1.4, 4.6 * tw, '#ffffff', tw);
    sparkle(g, 50 + 15.2, -1.4, 3.6 * tw, '#ffffff', tw * 0.8);
  }
}

/** The battle dragon coiling round the figure on a tilted orbit: its far half behind, its near half in front. */
function dragonOrbit(g: C, t: number, R: number, hi: boolean, ph: number, front: boolean): void {
  const n = hi ? 22 : 14;
  const head = t * 0.9 + ph;
  const at = (a: number): [number, number] => [
    Math.cos(a) * R * 0.92,
    Math.sin(a) * R * 0.3 + R * 0.12 - Math.cos(a * 0.5) * R * 0.05,
  ];
  // runs of the body on this side, each a tapered strip (edges out, then back)
  const runs: [number, number, number][][] = [];
  let run: [number, number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const a = head - k * (hi ? 0.2 : 0.3);
    const on = Math.sin(a) >= 0 === front;
    const [x, y] = at(a);
    const w = R * (hi ? 0.06 : 0.085) * (1 - (k / n) * 0.75);
    if (on) run.push([x, y, w]);
    else if (run.length) {
      run.push([x, y, w]);
      runs.push(run);
      run = [];
    }
  }
  if (run.length > 1) runs.push(run);
  if (runs.length) {
    g.beginPath();
    for (const r of runs) {
      const m = r.length;
      const edge = (sd: number, i: number): [number, number] => {
        const [x0, y0] = r[Math.max(0, i - 1)]!;
        const [x1, y1] = r[Math.min(m - 1, i + 1)]!;
        const l = Math.hypot(x1 - x0, y1 - y0) || 1;
        const [x, y, w] = r[i]!;
        return [x - ((y1 - y0) / l) * w * sd, y + ((x1 - x0) / l) * w * sd];
      };
      for (let i = 0; i < m; i++) {
        const [x, y] = edge(1, i);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      for (let i = m - 1; i >= 0; i--) {
        const [x, y] = edge(-1, i);
        g.lineTo(x, y);
      }
      g.closePath();
    }
    g.fillStyle = '#2a8ae8';
    g.fill();
    g.strokeStyle = '#061a48';
    g.lineWidth = hi ? 0.5 : 0.7;
    g.lineJoin = 'round';
    g.stroke();
    // a pale belly line along each run
    g.beginPath();
    for (const r of runs)
      r.forEach(([x, y, w], i) => (i ? g.lineTo(x, y + w * 0.35) : g.moveTo(x, y + w * 0.35)));
    g.strokeStyle = '#c8f2ff';
    g.lineWidth = R * (hi ? 0.03 : 0.04);
    g.lineCap = 'round';
    g.stroke();
  }
  if (Math.sin(head) >= 0 === front) {
    const [x, y] = at(head);
    // the head faces the way it travels round
    g.save();
    g.translate(x, y);
    g.scale(-Math.sin(head) >= 0 ? 1 : -1, 1);
    dragonHead(g, R * (hi ? 0.016 : 0.019), t, false);
    g.restore();
  }
}

const dragonAura: OutfitFx = (g, { t, R, hi, ph }) => {
  softGlow(g, 0, 0, R * 1.1, 'rgba(60,170,255,0.75)', 0.35 + 0.12 * Math.sin(t * 2 + ph));
  dragonOrbit(g, t, R, hi, ph, false);
};

const dragonSparks: OutfitFx = (g, o) => {
  dragonOrbit(g, o.t, o.R, o.hi, o.ph, true);
  dragonFlames(g, o);
};

/** Azure flames rising round him. */
const dragonFlames: OutfitFx = (g, { t, R, hi, ph }) => {
  const n = hi ? 8 : 4;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 1.8 + (k % 4) * 0.4, hash(k + 160));
    const x = (hash(k + 170) - 0.5) * R * 1.8 + Math.sin(t * 2.4 + k) * R * 0.07;
    const y = R * 0.9 - u * R * 2;
    const h = R * (hi ? 0.05 : 0.08) * (1 - u * 0.6);
    g.moveTo(x - h * 0.35, y);
    g.quadraticCurveTo(x - h * 0.3, y - h * 0.6, x, y - h * 1.3);
    g.quadraticCurveTo(x + h * 0.3, y - h * 0.6, x + h * 0.35, y);
    g.closePath();
  }
  g.fillStyle = 'rgba(120,230,255,0.9)';
  g.fill();
  g.restore();
};

const kenjiDragon: BustCostume = {
  // ice-blue hair (its darkest strands steel, so its lines still read); crimson to azure; the
  // blade's fire and his eyes to dragon-blue
  recolor: byLight(
    0.06,
    hueRemap([
      { hue: [232, 262], sat: [0.15, 0.6], to: 214, s: 0.6, l: 0.36 },
      { hue: [330, 372], sat: [0.5, 1], to: 208, s: 0.95, l: 0.02 },
    ]),
    hueRemap([
      { hue: [232, 262], sat: [0.15, 1], to: 204, s: 0.7, l: 0.68 },
      { hue: [330, 372], sat: [0.5, 1], to: 208, s: 0.95, l: 0.02 },
      { hue: [8, 40], sat: [0.9, 1], to: 196, s: 1, l: 0.04 },
    ]),
  ),
  back: ['#1c48a8', '#020514', 'light', true],
  behind(g) {
    const T = bustTime();
    // clouds drifting low behind him
    g.save();
    g.beginPath();
    for (const [x, y, s, sp] of [
      [14, 94, 1.3, 1],
      [86, 86, 1.1, -0.8],
      [70, 100, 1, 0.6],
    ] as const)
      cloudPath(g, x + (T ? 2.5 * Math.sin(T * 0.4 * sp + x) : 0), y, s);
    g.fillStyle = 'rgba(200,236,255,0.75)';
    g.fill();
    g.strokeStyle = 'rgba(90,170,240,0.9)';
    g.lineWidth = 0.5;
    g.stroke();
    g.restore();
    azureDragon(g, T);
  },
  dress(g) {
    dragonCuirass(g);
  },
  front(g) {
    const T = bustTime();
    g.save();
    onKenji(g);
    dragonKabuto(g, T);
    g.restore();
    g.save();
    g.translate(50, 52);
    dragonFlames(g, { t: T, R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle: the dragon kabuto, a dark bowl with two gold horns and a dragon pearl. */
function kenjiDragonHat(g: C, t: number): void {
  g.beginPath();
  g.moveTo(-9.6, -61.5);
  g.bezierCurveTo(-9.6, -69.5, -4, -71.6, 1, -71.6);
  g.bezierCurveTo(6, -71.6, 11.6, -69.5, 11.6, -61.5);
  g.closePath();
  fillInk(g, '#16245a', 1.1);
  g.beginPath();
  g.moveTo(-10.2, -62.4);
  g.quadraticCurveTo(1, -65.8, 12.2, -62.4);
  g.strokeStyle = '#ffd25a';
  g.lineWidth = 1.3;
  g.stroke();
  // the gold V crest rising from the front of the band
  g.beginPath();
  for (const sd of [-1, 1]) {
    g.moveTo(1 + sd * 0.8, -64.6);
    g.quadraticCurveTo(1 + sd * 4.6, -70.5, 1 + sd * 12, -81);
    g.quadraticCurveTo(1 + sd * 7.4, -72, 1 + sd * 3.4, -63.8);
    g.closePath();
  }
  fillInk(g, '#ffd25a', 0.9);
  disc(g, 1, -65, 1.8, '#5ae0ff');
  g.save();
  g.globalCompositeOperation = 'lighter';
  disc(g, 1, -65, 3.4, `rgba(90,224,255,${0.3 + 0.2 * Math.sin(t * 3)})`);
  g.restore();
}

// ------------------------------------------------------------------ the pack

export const O1 = {
  // rare: Rose Ember Sera
  sera_rose: { bust: seraRose, aura: roseAura, sparks: roseSparks, hat: seraRoseHat },
  // legendary: Phoenix Queen Sera
  sera_phoenix: { bust: seraPhoenix, aura: phoenixAura, sparks: phoenixSparks, hat: seraPhoenixHat },
  // rare: Jade Gale Kaia
  kaia_jade: { bust: kaiaJade, aura: jadeAura, sparks: jadeSparks, hat: kaiaJadeHat },
  // legendary: Celestial Storm Kaia
  kaia_celestial: {
    bust: kaiaCelestial,
    aura: celestialAura,
    sparks: celestialSparks,
    hat: kaiaCelestialHat,
    bare: true,
  },
  // rare: Wandering Ronin Kenji
  kenji_ronin: { bust: kenjiRonin, aura: roninAura, sparks: roninSparks, hat: kenjiRoninHat },
  // epic: Oni Mask Kenji
  kenji_oni: { bust: kenjiOni, aura: oniAura, sparks: oniSparks, hat: kenjiOniHat },
  // legendary: Azure Dragon Kenji
  kenji_dragon: {
    bust: kenjiDragon,
    aura: dragonAura,
    sparks: dragonSparks,
    hat: kenjiDragonHat,
    bare: true,
  },
} satisfies OutfitPack;
