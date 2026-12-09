/**
 * Outfit art beyond the palette. Every outfit above common carries a signature piece, and the
 * legendaries an animated one:
 *  - Phoenix of the Thaw: flapping wings of fire, a flame crest and rising embers;
 *  - Winter King: a jewelled crown, ice spires behind the shoulders, snowflakes in orbit;
 *  - Storm Caller: storm clouds that throw lightning, a crackle of sparks, a lightning orb;
 *  - Frost Empress: fluttering crystal wings, a crystal tiara and twinkling frost;
 *  - Sunforge Titan: a halo of turning sun rays, golden pauldrons, rising gold motes;
 *  - Shadow Fang: wolf ears, glowing red eyes, a fang necklace, smoke and claw slashes.
 * Epics get a crest, horns, a helm or a blade; rares a smaller accent.
 *
 * Drawn in head space: the origin is the centre of the hood and `R` its radius in pixels. The body
 * hangs below in the same proportions in the wardrobe portrait and on the Chief in town (shoulders
 * ≈ 0.85R down, scarf 0.7–1.1R, hem ≈ 2.9R), so one drawing serves both. `t` is seconds into the
 * loop (0 = the still pose); `hi` adds the finer layers (soft glows, more particles) that only the
 * portraits paint. Only the `Ctx2D` subset is used, so the town's Pixi pen draws it too.
 */
import { TAU, type Ctx2D } from '../ctx';

export interface SkinArtOpts {
  /** Hood radius in pixels. */
  R: number;
  /** Seconds into the loop (0 = still). */
  t: number;
  /** Portrait detail (glows, more particles). */
  hi: boolean;
  /** Particles, sparks and twinkles (off for the small Chief avatar). Default on. */
  fx?: boolean;
  /** The face is turned away (walking up the screen): no glowing eyes. */
  away?: boolean;
  /** Eye centres in head space, in pixels. */
  eyes?: readonly (readonly [number, number])[];
}

type Layer = (g: Ctx2D, o: SkinArtOpts) => void;
interface Art {
  /** Behind the body: wings, halos, clouds, smoke. */
  behind?: Layer;
  /** On the hood and shoulders, and particles in front. */
  front?: Layer;
}

// ------------------------------------------------------------------ helpers

const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const fxOn = (o: SkinArtOpts): boolean => o.fx !== false;
/** A line width of `f`R that never goes thinner than a pixel in town. */
const lw = (o: SkinArtOpts, f: number): number => Math.max(o.hi ? 0.4 : 0.9, f * o.R);
/** 0 → 1 → 0 over a loop phase. */
const bell = (p: number): number => Math.sin(Math.max(0, Math.min(1, p)) * Math.PI);

/** A flame or feather: base at (x, y), tip `h` above (leaning `lean`), `w` wide. */
function teardrop(g: Ctx2D, x: number, y: number, w: number, h: number, lean = 0): void {
  g.beginPath();
  g.moveTo(x + lean, y - h);
  g.bezierCurveTo(x + w * 0.55, y - h * 0.45, x + w * 0.6, y + w * 0.15, x, y + w * 0.25);
  g.bezierCurveTo(x - w * 0.6, y + w * 0.15, x - w * 0.55, y - h * 0.45, x + lean, y - h);
  g.closePath();
}

/** A four-pointed twinkle. */
function star4(g: Ctx2D, x: number, y: number, s: number): void {
  g.beginPath();
  g.moveTo(x, y - s);
  g.quadraticCurveTo(x, y, x + s, y);
  g.quadraticCurveTo(x, y, x, y + s);
  g.quadraticCurveTo(x, y, x - s, y);
  g.quadraticCurveTo(x, y, x, y - s);
  g.closePath();
}

/** A six-armed snowflake (stroked with the current style). */
function flake(g: Ctx2D, x: number, y: number, s: number, rot: number): void {
  g.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = rot + (k * TAU) / 6;
    const c = Math.cos(a);
    const n = Math.sin(a);
    g.moveTo(x, y);
    g.lineTo(x + c * s, y + n * s);
    const bx = x + c * s * 0.58;
    const by = y + n * s * 0.58;
    g.moveTo(bx, by);
    g.lineTo(bx + Math.cos(a + 0.7) * s * 0.3, by + Math.sin(a + 0.7) * s * 0.3);
    g.moveTo(bx, by);
    g.lineTo(bx + Math.cos(a - 0.7) * s * 0.3, by + Math.sin(a - 0.7) * s * 0.3);
  }
  g.stroke();
}

/** A jagged line from one point to another (lightning, sparks); `seed` picks the jags. */
function zigzag(
  g: Ctx2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  seed: number,
  n: number,
  jit: number,
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  g.beginPath();
  g.moveTo(x0, y0);
  for (let i = 1; i < n; i++) {
    const f = i / n;
    const off = (hash(seed * 31 + i) * 2 - 1) * jit;
    g.lineTo(x0 + dx * f + nx * off, y0 + dy * f + ny * off);
  }
  g.lineTo(x1, y1);
  g.stroke();
}

/** A soft round glow (portraits only: a gradient with fixed stops). */
function glow(g: Ctx2D, x: number, y: number, r: number, col: string, a = 1): void {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `${col}aa`);
  gr.addColorStop(0.5, `${col}44`);
  gr.addColorStop(1, `${col}00`);
  const pa = g.globalAlpha;
  g.globalAlpha = pa * a;
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.globalAlpha = pa;
}

/**
 * Particles drifting up from the hem past the hood (embers, motes): `n` of them, `speed` loops a
 * second, spread `spread`R either side.
 */
function rising(
  g: Ctx2D,
  o: SkinArtOpts,
  n: number,
  speed: number,
  spread: number,
  seed: number,
  draw: (x: number, y: number, p: number) => void,
): void {
  const { R, t } = o;
  for (let i = 0; i < n; i++) {
    const p = (t * speed + i / n + hash(seed + i) * 0.3) % 1;
    const x = (hash(seed + i * 7) * 2 - 1) * spread * R + Math.sin(t * 2.1 + i * 1.7) * 0.16 * R;
    const y = 2.5 * R - p * 4.1 * R;
    draw(x, y, p);
  }
}

function embers(g: Ctx2D, o: SkinArtOpts, n: number, col: string, seed: number, size = 0.08): void {
  if (!fxOn(o)) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = col;
  rising(g, o, n, 0.4, 1.25, seed, (x, y, p) => {
    g.globalAlpha = bell(p) * 0.95;
    g.beginPath();
    g.arc(x, y, size * o.R * (o.hi ? 1 : 1.3) * (1 - 0.5 * p), 0, TAU);
    g.fill();
  });
  g.restore();
}

/** Twinkling four-pointed stars scattered around the figure. */
function sparkles(g: Ctx2D, o: SkinArtOpts, n: number, col: string, seed: number): void {
  if (!fxOn(o)) return;
  const { R, t } = o;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, Math.sin(t * 2.3 + i * 2.1 + seed));
    if (a < 0.05) continue;
    const x = (hash(seed + i * 3) * 2 - 1) * 1.7 * R;
    const y = (-1.3 + hash(seed + i * 5 + 1) * 3.9) * R;
    g.globalAlpha = a * a;
    star4(g, x, y, (o.hi ? 0.13 : 0.18) * R * (0.6 + 0.4 * a));
    g.fill();
  }
  g.restore();
}

/** Two pointed ears on the hood (wolf pelt, Shadow Fang). */
function ears(g: Ctx2D, o: SkinArtOpts, fur: string, inner: string, innerA: number): void {
  const { R, t } = o;
  for (const s of [-1, 1]) {
    g.save();
    // the right ear twitches now and then
    if (s === 1 && fxOn(o)) {
      g.translate(0.6 * R, -0.7 * R);
      g.rotate(0.16 * Math.max(0, Math.sin(t * 1.3)) ** 8);
      g.translate(-0.6 * R, 0.7 * R);
    }
    g.fillStyle = fur;
    g.beginPath();
    g.moveTo(s * 0.26 * R, -0.86 * R);
    g.lineTo(s * 0.84 * R, -1.48 * R);
    g.lineTo(s * 0.94 * R, -0.42 * R);
    g.closePath();
    g.fill();
    g.globalAlpha = innerA;
    g.fillStyle = inner;
    g.beginPath();
    g.moveTo(s * 0.44 * R, -0.84 * R);
    g.lineTo(s * 0.8 * R, -1.26 * R);
    g.lineTo(s * 0.84 * R, -0.6 * R);
    g.closePath();
    g.fill();
    g.restore();
  }
}

/** Rounded plates on both shoulders. */
function pauldrons(g: Ctx2D, o: SkinArtOpts, body: string, hi: string, rim: string): void {
  const { R } = o;
  for (const s of [-1, 1]) {
    g.fillStyle = body;
    g.beginPath();
    g.ellipse(s * 0.8 * R, 0.98 * R, 0.44 * R, 0.3 * R, s * 0.28, 0, TAU);
    g.fill();
    g.strokeStyle = rim;
    g.lineWidth = lw(o, 0.05);
    g.stroke();
    g.fillStyle = hi;
    g.globalAlpha = 0.8;
    g.beginPath();
    g.ellipse(s * 0.76 * R, 0.9 * R, 0.28 * R, 0.1 * R, s * 0.28, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
  }
}

/** A small sun disc with rays (Sunforge emblem, Solstice pin). */
function sunPin(g: Ctx2D, o: SkinArtOpts, x: number, y: number, r: number, col: string, spin: number) {
  g.save();
  g.translate(x, y);
  g.rotate(spin);
  g.fillStyle = col;
  for (let k = 0; k < 8; k++) {
    const a = (k * TAU) / 8;
    g.beginPath();
    g.moveTo(Math.cos(a - 0.22) * r, Math.sin(a - 0.22) * r);
    g.lineTo(Math.cos(a) * r * 1.75, Math.sin(a) * r * 1.75);
    g.lineTo(Math.cos(a + 0.22) * r, Math.sin(a + 0.22) * r);
    g.closePath();
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fill();
  g.strokeStyle = '#7a4a10';
  g.lineWidth = lw(o, 0.04);
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ legendaries

const phoenix: Art = {
  behind(g, o) {
    const { R, t, hi } = o;
    if (hi) glow(g, 0, 1.1 * R, 2.9 * R, '#ff8a3a', 0.85 + 0.15 * Math.sin(t * 3));
    const k = hi ? 1 : 1.1;
    const flap = Math.sin(t * 3.2) * 0.15;
    for (const s of [-1, 1]) {
      g.save();
      g.translate(s * 0.5 * R, 1.0 * R);
      g.rotate(-s * flap);
      for (let i = 4; i >= 0; i--) {
        const L = (2.0 - i * 0.2) * R * k * (1 + 0.07 * Math.sin(t * 9 + i * 1.7 + s));
        const w = (0.52 - i * 0.03) * R * k;
        g.save();
        g.rotate(s * (0.48 + i * 0.28));
        g.fillStyle = '#b81e0c';
        teardrop(g, 0, 0, w, L);
        g.fill();
        g.fillStyle = '#ff6a1a';
        teardrop(g, 0, -0.05 * R, w * 0.68, L * 0.82);
        g.fill();
        g.fillStyle = '#ffd96a';
        teardrop(g, 0, -0.1 * R, w * 0.34, L * 0.55);
        g.fill();
        g.restore();
      }
      g.restore();
    }
  },
  front(g, o) {
    const { R, t } = o;
    // a crest of fire on the hood
    for (let k = 0; k < 3; k++) {
      const h = (k === 1 ? 0.85 : 0.52) * R * (1 + 0.16 * Math.sin(t * 11 + k * 2.1));
      const x = (k - 1) * 0.32 * R;
      const lean = Math.sin(t * 5 + k) * 0.09 * R;
      g.fillStyle = '#ff5a14';
      teardrop(g, x, -0.78 * R, 0.34 * R, h, lean);
      g.fill();
      g.fillStyle = '#ffe27a';
      teardrop(g, x, -0.8 * R, 0.17 * R, h * 0.6, lean * 0.6);
      g.fill();
    }
    embers(g, o, o.hi ? 10 : 5, '#ffb347', 11);
  },
};

const winterking: Art = {
  behind(g, o) {
    const { R, t, hi } = o;
    if (hi) {
      // a great snowflake turning slowly behind the throne
      g.save();
      g.globalAlpha = 0.3;
      g.strokeStyle = '#d8f2ff';
      g.lineWidth = lw(o, 0.1);
      g.lineCap = 'round';
      flake(g, 0, 0.3 * R, 2.15 * R, t * 0.15);
      g.restore();
      glow(g, 0, 0.8 * R, 2.4 * R, '#8fdcff', 0.7);
    }
    // ice spires behind the shoulders, a shimmer running up them
    for (const s of [-1, 1]) {
      for (let i = 2; i >= 0; i--) {
        const bx = s * (0.7 + i * 0.32) * R;
        const by = 1.5 * R;
        const h = (2.05 - i * 0.45) * R * (hi ? 1 : 0.85);
        const w = 0.36 * R;
        const tip = bx + s * (0.14 + i * 0.12) * R;
        g.fillStyle = '#8fd0f0';
        g.beginPath();
        g.moveTo(bx - w / 2, by);
        g.lineTo(tip, by - h);
        g.lineTo(bx + w / 2, by);
        g.closePath();
        g.fill();
        g.fillStyle = '#e6f7ff';
        g.globalAlpha = 0.75;
        g.beginPath();
        g.moveTo(bx - (s * w) / 2, by);
        g.lineTo(tip, by - h);
        g.lineTo(bx, by);
        g.closePath();
        g.fill();
        g.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.6 - i * 0.8 - s));
        g.strokeStyle = '#ffffff';
        g.lineWidth = lw(o, 0.05);
        g.beginPath();
        g.moveTo(bx + (s * w) / 2, by);
        g.lineTo(tip, by - h);
        g.stroke();
        g.globalAlpha = 1;
      }
    }
    orbitFlakes(g, o, false);
  },
  front(g, o) {
    const { R, t } = o;
    // the crown: gold, five points, ice-blue gems
    const y0 = -0.64 * R;
    const w = 0.66 * R;
    const hs = [0.42, 0.52, 0.74, 0.52, 0.42];
    g.fillStyle = '#ffd25a';
    g.beginPath();
    g.moveTo(-w, y0);
    for (let k = 0; k < 5; k++) {
      const x = -w + (k * w) / 2;
      g.lineTo(x, y0 - hs[k]! * R);
      if (k < 4) g.lineTo(x + w / 4, y0 - 0.2 * R);
    }
    g.lineTo(w, y0);
    g.closePath();
    g.fill();
    g.strokeStyle = '#8a6410';
    g.lineWidth = lw(o, 0.04);
    g.stroke();
    g.fillStyle = '#c8961e';
    g.fillRect(-w, y0 - 0.13 * R, 2 * w, 0.14 * R);
    g.fillStyle = '#7fe0ff';
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      g.arc(-w + (k * w) / 2, y0 - hs[k]! * R, (k === 2 ? 0.1 : 0.07) * R, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#3a8fe0';
    g.beginPath();
    g.arc(0, y0 - 0.06 * R, 0.1 * R, 0, TAU);
    g.fill();
    if (fxOn(o)) {
      const a = Math.max(0, Math.sin(t * 2.4)) ** 4;
      if (a > 0.05) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = a;
        g.fillStyle = '#ffffff';
        star4(g, 0, y0 - 0.74 * R, 0.3 * R);
        g.fill();
        g.restore();
      }
    }
    orbitFlakes(g, o, true);
  },
};

/** The Winter King's snowflakes: an orbit round the waist; the far half is drawn behind. */
function orbitFlakes(g: Ctx2D, o: SkinArtOpts, near: boolean): void {
  if (!fxOn(o)) return;
  const { R, t } = o;
  g.save();
  g.strokeStyle = '#ffffff';
  g.lineWidth = lw(o, 0.05);
  g.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    const a = t * 0.9 + (k * TAU) / 6;
    const depth = Math.sin(a);
    if (depth > 0 !== near) continue;
    g.globalAlpha = 0.55 + 0.4 * Math.abs(depth);
    flake(g, Math.cos(a) * 1.6 * R, 1.5 * R + depth * 0.42 * R, (o.hi ? 0.16 : 0.22) * R, t * 1.5 + k);
  }
  g.restore();
}

const stormcaller: Art = {
  behind(g, o) {
    const { R, t, hi } = o;
    const drift = Math.sin(t * 0.5) * 0.12 * R;
    const k = hi ? 1 : 0.8;
    const clouds: [number, number][] = [
      [-1.35 * R + drift, -1.0 * R],
      [1.4 * R - drift, -1.25 * R],
    ];
    // lightning out of the clouds (always one in the still pose)
    for (let b = 0; b < 2; b++) {
      const period = 2.6 + b * 0.9;
      const tt = t + b * 1.3;
      const ph = t === 0 ? (b === 0 ? 0 : 1) : tt % period;
      if (ph >= 0.3) continue;
      const a = 1 - ph / 0.3;
      const seed = Math.floor(tt / period) + b * 7;
      const [cx, cy] = clouds[b === 0 ? 1 : 0]!;
      const x1 = cx + (hash(seed) - 0.5) * 0.9 * R;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      g.lineJoin = 'round';
      if (hi) glow(g, cx, cy, 1.6 * R, '#ffe35a', a * 0.6);
      g.globalAlpha = a * 0.35;
      g.strokeStyle = '#ffe35a';
      g.lineWidth = lw(o, 0.32);
      zigzag(g, cx, cy + 0.2 * R, x1, 2.9 * R, seed, 7, 0.3 * R);
      g.globalAlpha = a;
      g.strokeStyle = '#fffbe0';
      g.lineWidth = lw(o, 0.09);
      zigzag(g, cx, cy + 0.2 * R, x1, 2.9 * R, seed, 7, 0.3 * R);
      g.restore();
    }
    for (const [cx, cy] of clouds) {
      for (const [dx, dy, r, col] of [
        [-0.45, 0.05, 0.38, '#2a1c52'],
        [0.42, 0.05, 0.36, '#2a1c52'],
        [0, -0.12, 0.5, '#33246a'],
        [0.05, 0.14, 0.42, '#2a1c52'],
        [-0.1, -0.24, 0.3, '#5a4896'],
        [0.28, -0.12, 0.22, '#5a4896'],
      ] as const) {
        g.fillStyle = col;
        g.beginPath();
        g.arc(cx + dx * R * k, cy + dy * R * k, r * R * k, 0, TAU);
        g.fill();
      }
    }
  },
  front(g, o) {
    const { R, t, hi } = o;
    // a lightning-bolt pin on the hood
    const pin: [number, number][] = [
      [0.1, -0.5],
      [-0.22, 0.04],
      [-0.02, 0.04],
      [-0.14, 0.5],
      [0.24, -0.1],
      [0.03, -0.1],
      [0.16, -0.5],
    ];
    g.save();
    g.translate(-0.48 * R, -0.5 * R);
    g.fillStyle = '#ffe35a';
    g.beginPath();
    pin.forEach(([x, y], i) => (i ? g.lineTo(x * 0.5 * R, y * 0.5 * R) : g.moveTo(x * 0.5 * R, y * 0.5 * R)));
    g.closePath();
    g.fill();
    g.strokeStyle = '#8a5a00';
    g.lineWidth = lw(o, 0.03);
    g.stroke();
    g.restore();
    if (!fxOn(o)) return;
    // sparks crackling off the coat
    const seed = Math.floor(t * 14);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    g.strokeStyle = '#e9dcff';
    g.lineWidth = lw(o, 0.06);
    const arcs: [number, number, number, number][] = [
      [-0.85, 0.95, -1.4, 1.7],
      [0.85, 1.0, 1.4, 1.9],
      [-0.5, 2.55, -1.1, 2.95],
      [0.6, 2.4, 1.2, 2.7],
    ];
    arcs.forEach(([x0, y0, x1, y1], i) => {
      if (hash(seed * 3 + i) < 0.45) return;
      g.globalAlpha = 0.6 + 0.4 * hash(seed + i);
      zigzag(g, x0 * R, y0 * R, x1 * R, y1 * R, seed + i * 5, 4, 0.16 * R);
    });
    g.restore();
    if (hi) {
      // a lightning orb hovering by the hand
      const oy = 1.55 * R + Math.sin(t * 2.2) * 0.12 * R;
      glow(g, 1.45 * R, oy, 0.7 * R, '#b48cff');
      g.fillStyle = '#f6efff';
      g.beginPath();
      g.arc(1.45 * R, oy, 0.2 * R, 0, TAU);
      g.fill();
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = '#ffe35a';
      g.lineWidth = lw(o, 0.04);
      for (let i = 0; i < 3; i++) {
        const a = (seed + i * 2.1) * 1.7;
        zigzag(
          g,
          1.45 * R,
          oy,
          1.45 * R + Math.cos(a) * 0.45 * R,
          oy + Math.sin(a) * 0.45 * R,
          seed * 2 + i,
          3,
          0.08 * R,
        );
      }
      g.restore();
    }
  },
};

const frostempress: Art = {
  behind(g, o) {
    const { R, t, hi } = o;
    if (hi) glow(g, 0, 0.6 * R, 2.6 * R, '#a6f6ff', 0.8);
    const fl = 0.86 + 0.14 * Math.sin(t * 2.8);
    const k = hi ? 1 : 0.85;
    for (const s of [-1, 1]) {
      g.save();
      g.translate(s * 0.45 * R, 0.95 * R);
      g.scale(s * fl * k, k);
      g.fillStyle = 'rgba(190,248,255,0.5)';
      g.strokeStyle = 'rgba(255,255,255,0.92)';
      g.lineWidth = lw(o, 0.05);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(0.6 * R, -1.5 * R, 1.7 * R, -2.0 * R, 2.05 * R, -1.25 * R);
      g.bezierCurveTo(2.25 * R, -0.7 * R, 1.4 * R, -0.1 * R, 0, 0.18 * R);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(0, 0.15 * R);
      g.bezierCurveTo(0.9 * R, 0.2 * R, 1.7 * R, 0.7 * R, 1.45 * R, 1.35 * R);
      g.bezierCurveTo(1.1 * R, 1.6 * R, 0.4 * R, 1.0 * R, 0, 0.3 * R);
      g.closePath();
      g.fill();
      g.stroke();
      // veins
      g.globalAlpha = 0.55;
      g.beginPath();
      g.moveTo(0, 0.05 * R);
      g.lineTo(1.6 * R, -1.45 * R);
      g.moveTo(0.4 * R, -0.2 * R);
      g.lineTo(1.9 * R, -0.85 * R);
      g.moveTo(0, 0.25 * R);
      g.lineTo(1.25 * R, 1.05 * R);
      g.stroke();
      g.globalAlpha = 1;
      g.restore();
    }
  },
  front(g, o) {
    const { R, t, hi } = o;
    // the tiara: a silver band and three crystals
    g.strokeStyle = '#eaf8ff';
    g.lineWidth = lw(o, 0.09);
    g.lineCap = 'round';
    g.beginPath();
    g.ellipse(0, -0.3 * R, 0.78 * R, 0.5 * R, 0, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
    const gem = (x: number, y: number, h: number, w: number) => {
      g.fillStyle = '#c9f7ff';
      g.beginPath();
      g.moveTo(x, y - h);
      g.lineTo(x + w, y - h * 0.3);
      g.lineTo(x, y + h * 0.12);
      g.lineTo(x - w, y - h * 0.3);
      g.closePath();
      g.fill();
      g.strokeStyle = '#5fbcd8';
      g.lineWidth = lw(o, 0.03);
      g.stroke();
      g.fillStyle = '#ff9ad2';
      g.beginPath();
      g.moveTo(x, y - h * 0.62);
      g.lineTo(x + w * 0.45, y - h * 0.3);
      g.lineTo(x, y - h * 0.02);
      g.lineTo(x - w * 0.45, y - h * 0.3);
      g.closePath();
      g.fill();
    };
    gem(-0.45 * R, -0.7 * R, 0.32 * R, 0.1 * R);
    gem(0.45 * R, -0.7 * R, 0.32 * R, 0.1 * R);
    gem(0, -0.8 * R, 0.55 * R, 0.15 * R);
    if (fxOn(o)) {
      const a = Math.max(0, Math.sin(t * 2.1)) ** 3;
      if (a > 0.05) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = a;
        g.fillStyle = '#ffffff';
        star4(g, 0, -1.35 * R, 0.24 * R);
        g.fill();
        g.restore();
      }
      if (hi) {
        // soft snow drifting down
        g.save();
        g.fillStyle = '#ffffff';
        for (let i = 0; i < 7; i++) {
          const p = (t * 0.18 + i / 7) % 1;
          g.globalAlpha = 0.8 * bell(p);
          g.beginPath();
          g.arc(
            (hash(i + 40) * 2 - 1) * 1.9 * R + Math.sin(t + i) * 0.2 * R,
            -1.9 * R + p * 4.8 * R,
            0.055 * R,
            0,
            TAU,
          );
          g.fill();
        }
        g.restore();
      }
    }
    sparkles(g, o, hi ? 8 : 4, '#ffffff', 3);
  },
};

const sunforge: Art = {
  behind(g, o) {
    const { R, t, hi } = o;
    if (hi) glow(g, 0, 0, 2.5 * R, '#ffd24a', 0.85 + 0.15 * Math.sin(t * 2));
    const k = hi ? 1 : 0.85;
    g.save();
    g.rotate(t * 0.3);
    g.globalAlpha = (hi ? 0.62 : 0.5) + 0.12 * Math.sin(t * 2);
    g.fillStyle = '#ffd24a';
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12;
      const long = (i % 2 ? 1.8 : 2.25) * R * k;
      g.beginPath();
      g.moveTo(Math.cos(a - 0.1) * 1.2 * R, Math.sin(a - 0.1) * 1.2 * R);
      g.lineTo(Math.cos(a) * long, Math.sin(a) * long);
      g.lineTo(Math.cos(a + 0.1) * 1.2 * R, Math.sin(a + 0.1) * 1.2 * R);
      g.closePath();
      g.fill();
    }
    g.restore();
    g.strokeStyle = '#fff2b0';
    g.lineWidth = lw(o, 0.08);
    g.globalAlpha = 0.85;
    g.beginPath();
    g.arc(0, 0, 1.18 * R, 0, TAU);
    g.stroke();
    g.globalAlpha = 1;
  },
  front(g, o) {
    const { R, t } = o;
    pauldrons(g, o, '#e2aa32', '#fff2b0', '#6a4410');
    // a glint running over the right pauldron
    if (fxOn(o)) {
      const ph = (t * 0.5) % 1;
      if (ph < 0.3) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = bell(ph / 0.3);
        g.fillStyle = '#ffffff';
        star4(g, (0.5 + ph * 2) * R, 0.86 * R, 0.16 * R);
        g.fill();
        g.restore();
      }
    }
    sunPin(g, o, 0, -0.68 * R, 0.2 * R, '#ffd24a', t * 0.8);
    embers(g, o, o.hi ? 7 : 4, '#ffe27a', 23, 0.065);
  },
};

const shadowfang: Art = {
  behind(g, o) {
    const { R, t, hi } = o;
    if (hi) glow(g, 0, 1.0 * R, 2.6 * R, '#ff4a6a', 0.5);
    // smoke curling up from behind
    if (fxOn(o)) {
      const n = hi ? 7 : 4;
      g.fillStyle = '#1c0612';
      for (let i = 0; i < n; i++) {
        const p = (t * 0.28 + i / n) % 1;
        const x = (hash(i + 9) * 2 - 1) * 1.2 * R + Math.sin(t * 0.9 + i) * 0.25 * R;
        const y = 2.5 * R - p * 3.8 * R;
        const r = (0.28 + 0.45 * p) * R;
        g.globalAlpha = 0.42 * (1 - p) * Math.min(1, p * 4);
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.arc(x + r * 0.55, y + r * 0.25, r * 0.7, 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    // claw slashes now and then (one hangs in the still pose)
    const ph = t === 0 ? 0.08 : t % 3.2;
    if (ph < 0.42) {
      const a = 1 - ph / 0.42;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const x = (0.95 + k * 0.26) * R;
        for (const [col, w, al] of [
          ['#ff3a5a', 0.13, 0.7],
          ['#ffd0d8', 0.04, 1],
        ] as const) {
          g.globalAlpha = a * al;
          g.strokeStyle = col;
          g.lineWidth = lw(o, w);
          g.beginPath();
          g.moveTo(x, -0.95 * R);
          g.quadraticCurveTo(x + 0.75 * R, 0.1 * R, x + 0.55 * R, 1.25 * R);
          g.stroke();
        }
      }
      g.restore();
    }
  },
  front(g, o) {
    const { R, t } = o;
    ears(g, o, '#140a12', '#ff3a5a', 0.6);
    // a necklace of fangs over the scarf
    g.fillStyle = '#f4ecdf';
    g.strokeStyle = '#5a2030';
    g.lineWidth = lw(o, 0.025);
    for (const x of [-0.3, 0, 0.3]) {
      g.beginPath();
      g.moveTo((x - 0.08) * R, 1.0 * R);
      g.lineTo((x + 0.08) * R, 1.0 * R);
      g.lineTo(x * R, 1.26 * R);
      g.closePath();
      g.fill();
      g.stroke();
    }
    // glowing red eyes
    if (!o.away && o.eyes) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (const [ex, ey] of o.eyes) {
        g.globalAlpha = 0.5 + 0.25 * Math.sin(t * 4);
        g.fillStyle = '#ff2a4a';
        g.beginPath();
        g.arc(ex, ey, 0.2 * R, 0, TAU);
        g.fill();
        g.globalAlpha = 1;
        g.fillStyle = '#ffd6dc';
        g.beginPath();
        g.arc(ex, ey, 0.065 * R, 0, TAU);
        g.fill();
      }
      g.restore();
    }
    embers(g, o, o.hi ? 6 : 3, '#ff4a6a', 37, 0.06);
  },
};

// ------------------------------------------------------------------ epics

const ember: Art = {
  front(g, o) {
    const { R, t } = o;
    const h = 0.6 * R * (1 + 0.15 * Math.sin(t * 10));
    const lean = Math.sin(t * 4) * 0.08 * R;
    g.fillStyle = '#ff6a1a';
    teardrop(g, 0, -0.8 * R, 0.34 * R, h, lean);
    g.fill();
    g.fillStyle = '#ffe27a';
    teardrop(g, 0, -0.82 * R, 0.16 * R, h * 0.55, lean * 0.6);
    g.fill();
    embers(g, o, o.hi ? 5 : 3, '#ffb060', 51, 0.06);
  },
};

const blizzard: Art = {
  front(g, o) {
    const { R, t } = o;
    // a horned helm
    for (const s of [-1, 1]) {
      g.fillStyle = '#d8e2ea';
      g.beginPath();
      g.moveTo(s * 0.6 * R, -0.5 * R);
      g.quadraticCurveTo(s * 1.4 * R, -0.55 * R, s * 1.22 * R, -1.38 * R);
      g.quadraticCurveTo(s * 1.0 * R, -0.85 * R, s * 0.5 * R, -0.82 * R);
      g.closePath();
      g.fill();
      g.strokeStyle = '#6a7b8a';
      g.lineWidth = lw(o, 0.04);
      g.stroke();
    }
    if (!fxOn(o)) return;
    // a flurry swirling round
    g.save();
    g.fillStyle = '#ffffff';
    for (let k = 0; k < (o.hi ? 6 : 4); k++) {
      const a = t * 1.6 + k * 1.3;
      g.globalAlpha = 0.5 + 0.4 * Math.sin(a * 0.7);
      g.beginPath();
      g.arc(Math.cos(a) * 1.5 * R, (1.0 + Math.sin(a * 1.3) * 0.9) * R, 0.07 * R * (o.hi ? 1 : 1.4), 0, TAU);
      g.fill();
    }
    g.restore();
  },
};

const bastion: Art = {
  front(g, o) {
    const { R, t } = o;
    pauldrons(g, o, '#5e5e66', '#b8b8c4', '#2a2a2e');
    // a steel cap with a rim of rivets and a nose guard
    g.fillStyle = '#5e5e66';
    g.beginPath();
    g.arc(0, -0.02 * R, 1.05 * R, Math.PI * 1.08, Math.PI * 1.92);
    g.closePath();
    g.fill();
    g.strokeStyle = '#9a9aa6';
    g.lineWidth = lw(o, 0.12);
    g.beginPath();
    g.arc(0, -0.02 * R, 0.98 * R, Math.PI * 1.1, Math.PI * 1.9);
    g.stroke();
    g.fillStyle = '#5e5e66';
    g.fillRect(-0.06 * R, -0.62 * R, 0.12 * R, 0.36 * R);
    g.fillStyle = '#d0d0d8';
    for (let k = 0; k < 5; k++) {
      const a = Math.PI * (1.18 + k * 0.16);
      g.beginPath();
      g.arc(Math.cos(a) * 0.98 * R, -0.02 * R + Math.sin(a) * 0.98 * R, 0.045 * R, 0, TAU);
      g.fill();
    }
    if (fxOn(o)) {
      const ph = (t * 0.33) % 1;
      if (ph < 0.25) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = bell(ph / 0.25) * 0.9;
        g.fillStyle = '#ffffff';
        const a = Math.PI * (1.15 + (ph / 0.25) * 0.7);
        star4(g, Math.cos(a) * 0.9 * R, Math.sin(a) * 0.9 * R, 0.2 * R);
        g.fill();
        g.restore();
      }
    }
  },
};

const solstice: Art = {
  behind(g, o) {
    const { R, t } = o;
    // a greatsword slung across the back, a glint running down the blade
    g.save();
    g.translate(0.2 * R, 0.8 * R);
    g.rotate(0.55);
    g.fillStyle = '#dfe6ee';
    g.fillRect(-0.1 * R, -2.05 * R, 0.2 * R, 3.5 * R);
    g.fillStyle = '#9aa6b2';
    g.fillRect(0, -2.05 * R, 0.1 * R, 3.5 * R);
    g.fillStyle = '#e0c060';
    g.fillRect(-0.36 * R, -2.16 * R, 0.72 * R, 0.13 * R);
    g.fillStyle = '#6a4420';
    g.fillRect(-0.07 * R, -2.62 * R, 0.14 * R, 0.46 * R);
    g.fillStyle = '#e0c060';
    g.beginPath();
    g.arc(0, -2.68 * R, 0.1 * R, 0, TAU);
    g.fill();
    if (fxOn(o)) {
      const ph = (t * 0.4) % 1;
      if (ph < 0.35) {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = bell(ph / 0.35);
        g.fillStyle = '#ffffff';
        star4(g, 0, (-1.95 + (ph / 0.35) * 1.3) * R, 0.2 * R);
        g.fill();
      }
    }
    g.restore();
  },
  front(g, o) {
    sunPin(g, o, 0, -0.7 * o.R, 0.15 * o.R, '#ff8a3a', 0);
  },
};

// ------------------------------------------------------------------ rares

const pine: Art = {
  front(g, o) {
    const { R, t } = o;
    g.save();
    g.translate(-0.62 * R, -0.62 * R);
    g.rotate(-0.5 + (fxOn(o) ? Math.sin(t * 1.5) * 0.1 : 0));
    g.strokeStyle = '#2e6a2a';
    g.lineWidth = lw(o, 0.05);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, 0.1 * R);
    g.lineTo(0, -0.55 * R);
    for (let k = 0; k < 4; k++) {
      const y = -k * 0.14 * R;
      g.moveTo(0, y);
      g.lineTo(-0.22 * R, y - 0.12 * R);
      g.moveTo(0, y);
      g.lineTo(0.22 * R, y - 0.12 * R);
    }
    g.stroke();
    g.fillStyle = '#d23a3a';
    g.beginPath();
    g.arc(0.08 * R, 0.08 * R, 0.07 * R, 0, TAU);
    g.arc(-0.07 * R, 0.12 * R, 0.06 * R, 0, TAU);
    g.fill();
    g.restore();
  },
};

const aurora: Art = {
  behind(g, o) {
    if (!o.hi) return;
    const { R, t } = o;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    g.lineWidth = 0.3 * R;
    ['#5ff2d6', '#b48cff'].forEach((col, k) => {
      g.strokeStyle = col;
      g.globalAlpha = 0.32;
      g.beginPath();
      for (let i = 0; i <= 20; i++) {
        const x = (-2.5 + i * 0.25) * R;
        const y = (-1.35 + k * 0.38) * R + Math.sin(i * 0.4 + t * 1.2 + k) * 0.18 * R;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    });
    g.restore();
  },
  front(g, o) {
    const { R, t } = o;
    g.fillStyle = '#5ff2d6';
    star4(g, -0.52 * R, -0.55 * R, 0.2 * R * (fxOn(o) ? 0.85 + 0.15 * Math.sin(t * 3) : 1));
    g.fill();
  },
};

const glacier: Art = {
  front(g, o) {
    const { R } = o;
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const bx = s * (0.6 + k * 0.17) * R;
        const h = [0.42, 0.58, 0.38][k]! * R;
        g.fillStyle = '#dff4ff';
        g.beginPath();
        g.moveTo(bx - 0.08 * R, 0.92 * R);
        g.lineTo(bx + s * 0.12 * R, 0.92 * R - h);
        g.lineTo(bx + 0.08 * R, 0.92 * R);
        g.closePath();
        g.fill();
        g.strokeStyle = '#8fc4dc';
        g.lineWidth = lw(o, 0.03);
        g.stroke();
      }
    }
    sparkles(g, o, 2, '#ffffff', 61);
  },
};

const hunter: Art = {
  front(g, o) {
    ears(g, o, '#857262', '#c9b79c', 0.9);
    g.fillStyle = '#f4ecdf';
    g.beginPath();
    g.moveTo(-0.08 * o.R, 1.0 * o.R);
    g.lineTo(0.08 * o.R, 1.0 * o.R);
    g.lineTo(0, 1.24 * o.R);
    g.closePath();
    g.fill();
  },
};

const raven: Art = {
  front(g, o) {
    const { R, t } = o;
    const sway = fxOn(o) ? Math.sin(t * 1.4) * 0.08 : 0;
    for (const [dx, rot, len] of [
      [-0.5, -0.75, 0.8],
      [-0.32, -0.45, 0.95],
      [-0.12, -0.2, 0.7],
    ] as const) {
      g.save();
      g.translate(dx * R, -0.82 * R);
      g.rotate(rot + sway);
      g.fillStyle = '#2a2a3c';
      teardrop(g, 0, 0, 0.5 * R, len * R);
      g.fill();
      g.strokeStyle = '#4a4a66';
      g.lineWidth = lw(o, 0.02);
      g.stroke();
      g.strokeStyle = '#8a8aaa';
      g.lineWidth = lw(o, 0.025);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -len * 0.85 * R);
      g.stroke();
      g.restore();
    }
  },
};

const ART: Readonly<Record<string, Art>> = {
  pine,
  aurora,
  glacier,
  hunter,
  raven,
  ember,
  blizzard,
  bastion,
  solstice,
  phoenix,
  winterking,
  stormcaller,
  frostempress,
  sunforge,
  shadowfang,
};

/** Whether an outfit has signature art (every one but the default Frost Warden). */
export const hasSkinArt = (id: string): boolean => Object.prototype.hasOwnProperty.call(ART, id);

/** The outfit's art behind the body, in head space (see the file comment). */
export function drawSkinBehind(g: Ctx2D, id: string, o: SkinArtOpts): void {
  const a = hasSkinArt(id) ? ART[id]!.behind : undefined;
  if (!a) return;
  g.save();
  a(g, o);
  g.restore();
}

/** The outfit's art on the hood and shoulders, and its particles, in head space. */
export function drawSkinFront(g: Ctx2D, id: string, o: SkinArtOpts): void {
  const a = hasSkinArt(id) ? ART[id]!.front : undefined;
  if (!a) return;
  g.save();
  a(g, o);
  g.restore();
}
