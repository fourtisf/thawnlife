/**
 * The moving magic of each hero outfit, drawn round a figure centred on (0, 0) with radius `R`:
 * an aura behind it (frost shards orbiting, crimson lightning, turning gold rays, fox-fire wisps, a
 * crescent moon, neon rings, a lava glow) and particles in front (snowflakes, sparks, gold motes,
 * leaves, twinkling stars, data bits, embers). The hero portraits draw them big (`hi`), the battle
 * stage and the squad scenes small round the hero's body, so an outfit moves wherever it is worn.
 */
import type { Ctx2D } from '../ctx';
import { outfitArt } from './outfit-art';

type G = Ctx2D;
const TAU = Math.PI * 2;

export interface OutfitFxOpts {
  /** Seconds on the clock (0 = the still pose). */
  t: number;
  /** Radius of the figure the effect wraps. */
  R: number;
  /** A portrait (bigger, richer) rather than a figure on the field. */
  hi: boolean;
  /** Phase offset, so two heroes on the field do not move in step. */
  ph?: number;
}

/** 0..1 sawtooth with period `p` seconds. */
const cyc = (t: number, p: number, off = 0): number => (((t / p + off) % 1) + 1) % 1;
/** A repeatable pseudo-random 0..1 from an integer. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A soft added glow. */
function glow(g: G, x: number, y: number, r: number, col: string, a: number): void {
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

/** A four-pointed twinkle. */
function star4(g: G, x: number, y: number, r: number, col: string): void {
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fillStyle = col;
  g.fill();
}

/** A long ice crystal pointing along +x. */
function crystal(g: G, len: number, w: number): void {
  g.beginPath();
  g.moveTo(len * 0.5, 0);
  g.lineTo(0, -w);
  g.lineTo(-len * 0.5, 0);
  g.lineTo(0, w);
  g.closePath();
  const gr = g.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
  gr.addColorStop(0, '#5ac8ff');
  gr.addColorStop(0.6, '#d8f6ff');
  gr.addColorStop(1, '#ffffff');
  g.fillStyle = gr;
  g.fill();
  g.strokeStyle = 'rgba(28,19,34,0.7)';
  g.lineWidth = Math.max(0.5, w * 0.35);
  g.stroke();
}

/** A six-armed snowflake. */
function flake(g: G, x: number, y: number, r: number, a: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.strokeStyle = '#eefbff';
  g.lineWidth = Math.max(0.5, r * 0.28);
  g.lineCap = 'round';
  g.beginPath();
  for (let k = 0; k < 3; k++) {
    const c = Math.cos((k * TAU) / 6);
    const s = Math.sin((k * TAU) / 6);
    g.moveTo(-c * r, -s * r);
    g.lineTo(c * r, s * r);
  }
  g.stroke();
  g.restore();
}

/** A jagged bolt from (x0, y0) to (x1, y1) with `n` kinks set by `seed`. */
function bolt(
  g: G,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  n: number,
  seed: number,
  w: number,
): void {
  const pts: [number, number][] = [[x0, y0]];
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  for (let k = 1; k < n; k++) {
    const f = k / n;
    const off = (hash(seed * 13 + k) - 0.5) * len * 0.35;
    pts.push([x0 + dx * f + (-dy / len) * off, y0 + dy * f + (dx / len) * off]);
  }
  pts.push([x1, y1]);
  const path = (): void => {
    g.beginPath();
    g.moveTo(pts[0]![0], pts[0]![1]);
    for (const [x, y] of pts.slice(1)) g.lineTo(x, y);
  };
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.globalCompositeOperation = 'lighter';
  path();
  g.strokeStyle = 'rgba(255,60,100,0.55)';
  g.lineWidth = w * 3.2;
  g.stroke();
  path();
  g.strokeStyle = '#ffd0dc';
  g.lineWidth = w;
  g.stroke();
  g.restore();
}

/** A teardrop flame pointing up, `h` tall. */
function wisp(g: G, x: number, y: number, h: number, flick: number): void {
  const w = h * 0.42;
  g.beginPath();
  g.moveTo(x, y - h * (1 + 0.15 * flick));
  g.bezierCurveTo(x + w * 1.1, y - h * 0.35, x + w, y + h * 0.1, x, y + h * 0.18);
  g.bezierCurveTo(x - w, y + h * 0.1, x - w * 1.1, y - h * 0.35, x, y - h * (1 + 0.15 * flick));
  const gr = g.createLinearGradient(x, y - h, x, y + h * 0.2);
  gr.addColorStop(0, '#fff3b0');
  gr.addColorStop(0.45, '#ffb040');
  gr.addColorStop(1, '#ff5a1a');
  g.fillStyle = gr;
  g.fill();
}

/** A leaf turning as it falls. */
function leaf(g: G, x: number, y: number, r: number, a: number, flip: number, col: string): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(1, 0.35 + 0.65 * Math.abs(flip));
  g.beginPath();
  g.moveTo(-r, 0);
  g.quadraticCurveTo(0, -r * 0.8, r, 0);
  g.quadraticCurveTo(0, r * 0.8, -r, 0);
  g.fillStyle = col;
  g.fill();
  g.strokeStyle = 'rgba(60,20,8,0.6)';
  g.lineWidth = Math.max(0.4, r * 0.15);
  g.beginPath();
  g.moveTo(-r * 0.8, 0);
  g.lineTo(r * 0.8, 0);
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ orbits (half behind, half in front)

/** Is a point at angle `a` on an orbit on the near side (`front`) or the far side? */
const side = (a: number, front: boolean): boolean => Math.sin(a) >= 0 === front;

/** Sera's ice crystals circling her. */
function seraCrystals(g: G, { t, R, hi, ph }: Required<OutfitFxOpts>, front: boolean): void {
  const n = hi ? 7 : 5;
  for (let k = 0; k < n; k++) {
    const a = t * 0.9 + ph + (k * TAU) / n;
    if (!side(a, front)) continue;
    const depth = 0.5 + 0.5 * Math.sin(a);
    const x = Math.cos(a) * R * 0.92;
    const y = Math.sin(a) * R * 0.32 - R * 0.08;
    g.save();
    g.globalAlpha *= 0.45 + 0.55 * depth;
    g.translate(x, y);
    g.rotate(-0.9 + Math.sin(t * 1.3 + k) * 0.25);
    const s = (hi ? 0.2 : 0.26) * R * (0.7 + 0.3 * depth);
    crystal(g, s, s * 0.28);
    g.restore();
    glow(g, x, y, s * 0.9, 'rgba(160,230,255,0.9)', 0.35 * depth);
  }
}

/** Nika's three fox-fire wisps chasing round her, each with a fading trail. */
function nikaWisps(g: G, { t, R, hi, ph }: Required<OutfitFxOpts>, front: boolean): void {
  for (let k = 0; k < 3; k++) {
    const a0 = t * 1.5 + ph + (k * TAU) / 3;
    if (!side(a0, front)) continue;
    for (let j = 4; j >= 0; j--) {
      const a = a0 - j * 0.105;
      const x = Math.cos(a) * R * 0.95;
      const y = Math.sin(a) * R * 0.38 - R * 0.05;
      const h = R * (hi ? 0.16 : 0.22) * (1 - j * 0.16) * (0.8 + 0.2 * Math.sin(a0));
      g.save();
      g.globalAlpha *= j ? 0.5 - j * 0.09 : 1;
      if (j) {
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = 'rgba(255,150,60,0.9)';
        g.beginPath();
        g.arc(x, y - h * 0.3, h * 0.35, 0, TAU);
        g.fill();
      } else wisp(g, x, y, h, Math.sin(t * 14 + k));
      g.restore();
      if (!j) glow(g, x, y - h * 0.4, h * 1.4, 'rgba(255,170,70,0.9)', 0.6);
    }
  }
}

/** Oren's two neon rings, cyan and magenta, turning: the far half behind, the near half in front. */
function orenRings(g: G, { t, R, hi }: Required<OutfitFxOpts>, front: boolean): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  for (const [col, tilt, sp] of [
    ['rgba(54,224,255,0.9)', -0.28, 1],
    ['rgba(255,74,224,0.85)', 0.32, -1.3],
  ] as const) {
    g.save();
    g.rotate(tilt);
    g.setLineDash([R * 0.22, R * 0.12]);
    g.lineDashOffset = -t * R * 0.9 * sp;
    g.strokeStyle = col;
    g.lineWidth = R * (hi ? 0.03 : 0.045);
    g.beginPath();
    if (front) g.ellipse(0, 0, R * 0.98, R * 0.34, 0, 0, Math.PI);
    else g.ellipse(0, 0, R * 0.98, R * 0.34, 0, Math.PI, TAU);
    g.stroke();
    g.restore();
  }
  g.restore();
}

/** Dax's ring of molten rock turning slowly round his feet or shoulders. */
function daxRocks(g: G, { t, R, hi, ph }: Required<OutfitFxOpts>, front: boolean): void {
  const n = hi ? 9 : 7;
  for (let k = 0; k < n; k++) {
    const a = t * 0.6 + ph + (k * TAU) / n;
    if (!side(a, front)) continue;
    const x = Math.cos(a) * R * 0.95;
    const y = Math.sin(a) * R * 0.28 + R * 0.35;
    const r = R * (0.05 + 0.03 * hash(k)) * (0.8 + 0.2 * Math.sin(t * 5 + k));
    g.save();
    g.globalAlpha *= 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(a));
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fillStyle = '#2a1410';
    g.fill();
    g.beginPath();
    g.arc(x, y, r * 0.55, 0, TAU);
    g.fillStyle = '#ffb03a';
    g.fill();
    g.restore();
    glow(g, x, y, r * 2.4, 'rgba(255,120,40,0.9)', 0.4);
  }
}

// ------------------------------------------------------------------ auras (behind the figure)

type Fx = (g: G, o: Required<OutfitFxOpts>) => void;

const AURA: Readonly<Record<string, Fx>> = {
  sera_frost(g, o) {
    glow(g, 0, 0, o.R * 1.05, 'rgba(110,200,255,0.75)', 0.45 + 0.2 * Math.sin(o.t * 2.2 + o.ph));
    seraCrystals(g, o, false);
  },
  kaia_crimson(g, { t, R, hi, ph }) {
    glow(g, 0, 0, R * 1.05, 'rgba(255,50,90,0.7)', 0.35 + 0.15 * Math.sin(t * 5 + ph));
    // lightning strikes: a flash and two bolts at the start of each beat
    const beat = 1.6;
    const u = cyc(t + ph, beat);
    const n = Math.floor((t + ph) / beat);
    if (t > 0 && u < 0.28) {
      const f = 1 - u / 0.28;
      g.save();
      g.globalAlpha *= f;
      for (let k = 0; k < 2; k++) {
        const sx = (hash(n * 3 + k) - 0.5) * R * 1.8;
        const ex = sx * 0.4 + (hash(n * 5 + k) - 0.5) * R * 0.6;
        bolt(g, sx, -R * 1.15, ex, R * (0.1 + 0.4 * hash(n + k)), hi ? 7 : 5, n * 7 + k, R * 0.035);
      }
      g.restore();
      glow(g, 0, -R * 0.4, R * 1.3, 'rgba(255,120,150,0.8)', 0.5 * f);
    }
  },
  bram_lion(g, { t, R, hi, ph }) {
    // a slow sunburst of gold rays behind the lion
    const n = hi ? 14 : 10;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.rotate(t * 0.25 + ph);
    for (let k = 0; k < n; k++) {
      const a = (k * TAU) / n;
      const len = R * (k % 2 ? 1.0 : 1.25) * (0.92 + 0.08 * Math.sin(t * 2 + k));
      const gr = g.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
      gr.addColorStop(0, 'rgba(255,214,100,0.55)');
      gr.addColorStop(1, 'rgba(255,214,100,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a - 0.09) * len, Math.sin(a - 0.09) * len);
      g.lineTo(Math.cos(a + 0.09) * len, Math.sin(a + 0.09) * len);
      g.closePath();
      g.fill();
    }
    g.restore();
    glow(g, 0, 0, R * 0.8, 'rgba(255,220,120,0.8)', 0.35 + 0.15 * Math.sin(t * 2.4 + ph));
  },
  nika_fox(g, o) {
    glow(g, 0, 0, o.R, 'rgba(255,140,50,0.6)', 0.3 + 0.1 * Math.sin(o.t * 3 + o.ph));
    nikaWisps(g, o, false);
  },
  lyra_moon(g, { t, R, ph }) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.4 + ph);
    glow(g, 0, -R * 0.1, R * 1.1, 'rgba(170,180,255,0.75)', 0.35 + 0.2 * pulse);
    // a halo ring breathing out (the crescent is on her head, or behind her in the portrait)
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = `rgba(210,215,255,${0.25 + 0.3 * pulse})`;
    g.lineWidth = R * 0.03;
    g.beginPath();
    g.arc(0, -R * 0.1, R * (0.78 + 0.08 * pulse), 0, TAU);
    g.stroke();
    g.restore();
  },
  oren_neon(g, o) {
    glow(g, 0, 0, o.R, 'rgba(54,224,255,0.6)', 0.3 + 0.15 * Math.sin(o.t * 4 + o.ph));
    orenRings(g, o, false);
  },
  dax_lava(g, o) {
    const f = 0.5 + 0.5 * Math.sin(o.t * 3.1 + o.ph) * Math.sin(o.t * 1.7);
    glow(g, 0, o.R * 0.25, o.R * 1.15, 'rgba(255,100,30,0.8)', 0.4 + 0.25 * f);
    daxRocks(g, o, false);
  },
};

// ------------------------------------------------------------------ particles (in front)

const SPARKS: Readonly<Record<string, Fx>> = {
  sera_frost(g, o) {
    seraCrystals(g, o, true);
    const { t, R, hi, ph } = o;
    const n = hi ? 7 : 5;
    for (let k = 0; k < n; k++) {
      const u = cyc(t + ph, 3.2 + (k % 3) * 0.7, hash(k));
      const x = (hash(k + 9) - 0.5) * R * 1.9 + Math.sin(t * 1.2 + k) * R * 0.08;
      const y = -R * 1.05 + u * R * 2.1;
      g.save();
      g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 6);
      flake(g, x, y, R * (hi ? 0.045 : 0.07) * (0.7 + 0.5 * hash(k + 3)), t * 0.8 + k);
      g.restore();
    }
  },
  kaia_crimson(g, { t, R, hi, ph }) {
    const n = hi ? 6 : 4;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let k = 0; k < n; k++) {
      const u = cyc(t + ph, 0.9 + 0.2 * (k % 3), hash(k + 1));
      if (u > 0.45) continue;
      const a = hash(k + Math.floor((t + ph) / 2)) * TAU;
      const d = R * (0.55 + 0.45 * hash(k + 7));
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d * 0.8;
      const s = R * 0.09;
      g.globalAlpha = 1 - u / 0.45;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + s * 0.6, y + s * 0.5);
      g.lineTo(x + s * 0.2, y + s * 0.9);
      g.lineTo(x + s * 0.9, y + s * 1.6);
      g.strokeStyle = '#ff9ab0';
      g.lineWidth = Math.max(0.6, R * 0.022);
      g.stroke();
    }
    g.restore();
  },
  bram_lion(g, { t, R, hi, ph }) {
    const n = hi ? 9 : 6;
    for (let k = 0; k < n; k++) {
      const u = cyc(t + ph, 2.6 + (k % 4) * 0.5, hash(k + 2));
      const x = (hash(k + 4) - 0.5) * R * 1.8 + Math.sin(t * 2 + k) * R * 0.05;
      const y = R * 0.9 - u * R * 2;
      const tw = 0.6 + 0.4 * Math.sin(t * 6 + k * 2);
      g.save();
      g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 5);
      star4(g, x, y, R * (hi ? 0.04 : 0.06) * tw, '#fff1b0');
      g.restore();
      glow(g, x, y, R * 0.08, 'rgba(255,214,100,0.9)', 0.5 * tw * (1 - u));
    }
  },
  nika_fox(g, o) {
    nikaWisps(g, o, true);
    const { t, R, hi, ph } = o;
    const cols = ['#ff8a2a', '#ffb040', '#d84a1a', '#ffd070'];
    const n = hi ? 6 : 4;
    for (let k = 0; k < n; k++) {
      const u = cyc(t + ph, 3.6 + (k % 3) * 0.8, hash(k + 5));
      const x = (hash(k + 11) - 0.5) * R * 1.9 + Math.sin(t * 1.3 + k) * R * 0.12;
      const y = -R * 1.05 + u * R * 2.1;
      g.save();
      g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 6);
      leaf(
        g,
        x,
        y,
        R * (hi ? 0.05 : 0.075),
        t * (1 + (k % 3) * 0.4) + k,
        Math.sin(t * 2.2 + k),
        cols[k % 4]!,
      );
      g.restore();
    }
  },
  lyra_moon(g, { t, R, hi, ph }) {
    const n = hi ? 8 : 5;
    for (let k = 0; k < n; k++) {
      const tw = Math.max(0, Math.sin(t * (1.6 + (k % 3) * 0.5) + k * 2.1 + ph));
      if (tw <= 0.05) continue;
      const x = (hash(k + 21) - 0.5) * R * 2;
      const y = (hash(k + 31) - 0.5) * R * 1.9;
      star4(g, x, y, R * (hi ? 0.05 : 0.07) * tw, '#f2f4ff');
      glow(g, x, y, R * 0.1 * tw, 'rgba(200,210,255,0.9)', 0.6 * tw);
    }
    // a shooting star now and then
    const u = cyc(t + ph, 4.2, 0.3);
    if (t > 0 && u < 0.22) {
      const f = u / 0.22;
      const x = R * (0.9 - f * 1.9);
      const y = -R * (0.95 - f * 0.55);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha *= 1 - f;
      const gr = g.createLinearGradient(x, y, x + R * 0.5, y - R * 0.15);
      gr.addColorStop(0, 'rgba(240,244,255,1)');
      gr.addColorStop(1, 'rgba(240,244,255,0)');
      g.strokeStyle = gr;
      g.lineWidth = R * 0.025;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + R * 0.5, y - R * 0.15);
      g.stroke();
      g.restore();
      star4(g, x, y, R * 0.05, '#ffffff');
    }
  },
  oren_neon(g, o) {
    orenRings(g, o, true);
    const { t, R, hi, ph } = o;
    const n = hi ? 8 : 5;
    for (let k = 0; k < n; k++) {
      const u = cyc(t + ph, 2.2 + (k % 3) * 0.4, hash(k + 8));
      const x = (hash(k + 13) - 0.5) * R * 1.8;
      const y = R * 0.8 - u * R * 1.9;
      const s = R * (hi ? 0.035 : 0.05);
      const col = k % 2 ? '#ff4ae0' : '#36e0ff';
      g.save();
      g.globalAlpha *= Math.min(1, (1 - u) * 2.5, u * 5);
      g.translate(x, y);
      g.rotate(t * 2 + k);
      g.strokeStyle = col;
      g.lineWidth = Math.max(0.5, s * 0.4);
      g.beginPath();
      g.rect(-s, -s, s * 2, s * 2);
      g.stroke();
      g.restore();
      glow(g, x, y, s * 3, col, 0.4 * (1 - u));
    }
  },
  dax_lava(g, o) {
    daxRocks(g, o, true);
    const { t, R, hi, ph } = o;
    const n = hi ? 10 : 7;
    for (let k = 0; k < n; k++) {
      const u = cyc(t + ph, 1.8 + (k % 4) * 0.35, hash(k + 6));
      const x = (hash(k + 17) - 0.5) * R * 1.7 + Math.sin(t * 3 + k * 1.7) * R * 0.1 * u;
      const y = R * 0.95 - u * R * 2;
      const fl = 0.6 + 0.4 * Math.sin(t * 17 + k * 3);
      const r = R * (hi ? 0.022 : 0.032) * fl * (1 - u * 0.6);
      g.save();
      g.globalAlpha *= Math.min(1, (1 - u) * 2, u * 6);
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fillStyle = k % 3 ? '#ffb03a' : '#fff0a0';
      g.fill();
      g.restore();
      glow(g, x, y, r * 4, 'rgba(255,120,40,0.9)', 0.5 * (1 - u));
    }
  },
};

const full = (o: OutfitFxOpts): Required<OutfitFxOpts> => ({ ph: 0, ...o });

/** Does outfit `id` have moving effects? */
export const hasOutfitFx = (id: string | null | undefined): boolean => {
  if (!id) return false;
  if (Object.prototype.hasOwnProperty.call(AURA, id)) return true;
  const a = outfitArt(id);
  return !!(a?.aura || a?.sparks);
};

/** The outfit's aura, behind the figure. */
export function outfitAura(g: G, id: string | null | undefined, o: OutfitFxOpts): void {
  if (!id) return;
  const f = Object.prototype.hasOwnProperty.call(AURA, id) ? AURA[id] : outfitArt(id)?.aura;
  if (!f) return;
  g.save();
  f(g, full(o));
  g.restore();
}

/** The outfit's particles, in front of the figure. */
export function outfitSparks(g: G, id: string | null | undefined, o: OutfitFxOpts): void {
  if (!id) return;
  const f = Object.prototype.hasOwnProperty.call(SPARKS, id) ? SPARKS[id] : outfitArt(id)?.sparks;
  if (!f) return;
  g.save();
  f(g, full(o));
  g.restore();
}
