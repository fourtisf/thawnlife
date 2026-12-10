/**
 * Hero busts: every hero as a chunky, shaded cartoon portrait — head and shoulders, big
 * expressive eyes, hair with volume and shine, armour with metal highlights, a signature prop and
 * a themed background (rarity glow, embers / storm / snow / light / sparks / dust). Original
 * designs for THAWLINE. Everything is painted in a 100×100 logical space.
 */
import { kenji, solenne, torvin, zara } from './hero-art-2';
import { finn, hal, ivy, pip } from './hero-art-3';
import type { HeroId } from '@thawline/content';
import { TAU } from '../ctx';
import { shade } from './fighters';
import { recolorCtx } from './recolor';

export type G = CanvasRenderingContext2D;

/** Outline colour and weight: a dark, warm ink around every shape. */
export const INK = '#1c1322';

export function ink(g: G, w = 1.5, col = INK): void {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

export function fill(g: G, style: string | CanvasGradient, w = 1.5): void {
  g.fillStyle = style;
  g.fill();
  if (w > 0) ink(g, w);
}

export function lin(
  g: G,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: [number, string][],
): CanvasGradient {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

export function rad(
  g: G,
  x: number,
  y: number,
  r: number,
  stops: [number, string][],
  x0 = x,
  y0 = y,
  r0 = 0,
) {
  const gr = g.createRadialGradient(x0, y0, r0, x, y, r);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

export function ellipse(g: G, x: number, y: number, rx: number, ry: number, rot = 0): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
}

/** A tiny deterministic random, so every portrait paints the same way each time. */
export function rnd(seed: number): () => number {
  let s = Math.max(1, Math.floor(seed) % 2147483646);
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ------------------------------------------------------------------ the idle loop

/** Seconds into the idle loop for the portrait being painted (0 = the still pose). */
let T = 0;
/** This frame: how far the eyelids are shut (0 open … 1 closed) and the extra sideways glance. */
let shut = 0;
let glance = 0;
/** This frame's lightning flash (0 … 1), for the storm backdrop and Kaia's bolt. */
let flash = 0;

export const wave = (speed: number, phase = 0): number => Math.sin(T * speed + phase);
/** 0 … 1 through a cycle of `period` seconds. */
export const cyc = (period: number, phase = 0): number =>
  ((((T + phase) % period) + period) % period) / period;
/** A soft 0 → 1 → 0 bump while `u` (0 … 1) runs from `a` to `b`, else 0. */
export const bump = (u: number, a: number, b: number): number =>
  u > a && u < b ? Math.sin(((u - a) / (b - a)) * Math.PI) : 0;

/** A blink every ~4 s (a double blink every third time); `phase` keeps heroes out of step. */
export function blinkAt(t: number, phase: number): number {
  const period = 4.2;
  const k = Math.floor((t + phase) / period);
  const u = (t + phase) % period;
  const one = (x: number): number => (x > 0 && x < 0.16 ? Math.sin((x / 0.16) * Math.PI) : 0);
  return Math.max(one(u - 3.7), k % 3 === 2 ? one(u - 3.95) : 0);
}

/** Now and then the eyes slide to one side for a moment (alternating), then back. */
export function glanceAt(t: number, phase: number): number {
  const period = 7.4;
  const k = Math.floor((t + phase) / period);
  const u = ((t + phase) % period) / period;
  return Math.min(1, 2.5 * bump(u, 0.62, 0.84)) * (k % 2 ? 0.55 : -0.55);
}

/** Two quick strikes every ~5 s, fading out. */
export function flashAt(t: number): number {
  const u = (t + 2.6) % 5.2;
  if (u > 0.55) return 0;
  return (1 - u / 0.55) * (u < 0.07 || (u > 0.14 && u < 0.26) ? 1 : 0.3);
}

// ------------------------------------------------------------------ background

export type Motif = 'embers' | 'storm' | 'steel' | 'snow' | 'light' | 'sparks' | 'dust';

export function background(g: G, inner: string, outer: string, motif: Motif, rays: boolean): void {
  g.fillStyle = rad(g, 50, 42, 78, [
    [0, shade(inner, 0.15)],
    [0.45, inner],
    [1, outer],
  ]);
  g.fillRect(0, 0, 100, 100);
  if (rays) {
    // a slowly turning fan of light behind the head (the rarest heroes)
    g.save();
    g.translate(50, 40);
    g.rotate(T * 0.12);
    g.globalAlpha = 0.13 + 0.04 * wave(1.3);
    g.fillStyle = '#fff6da';
    for (let k = 0; k < 12; k++) {
      g.rotate(TAU / 12);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(-5, -80);
      g.lineTo(5, -80);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
  const r = rnd(motif.length * 977 + inner.length);
  /** `v` wrapped into −m … 100 + m (particles leave one edge and come back at the other). */
  const wrap = (v: number, m: number): number =>
    ((((v + m) % (100 + 2 * m)) + 100 + 2 * m) % (100 + 2 * m)) - m;
  g.save();
  switch (motif) {
    case 'embers':
      // embers drifting up and flickering
      for (let k = 0; k < 16; k++) {
        const x0 = r() * 100;
        const y0 = r() * 100;
        const s0 = 0.6 + r() * 1.6;
        const sp = 5 + r() * 9;
        const x = x0 + 2.2 * wave(1.1 + s0 * 0.3, k * 1.7);
        const y = wrap(y0 - T * sp, 4);
        const s = s0 * (0.8 + 0.25 * wave(6 + k * 0.4, k * 2.1));
        g.fillStyle = rad(g, x, y, s * 2.4, [
          [0, 'rgba(255,236,170,0.95)'],
          [0.4, 'rgba(255,140,50,0.7)'],
          [1, 'rgba(255,80,20,0)'],
        ]);
        g.fillRect(x - s * 2.4, y - s * 2.4, s * 4.8, s * 4.8);
      }
      break;
    case 'storm': {
      // forks of lightning in the clouds, blazing on each strike
      const strike = Math.floor((T + 2.6) / 5.2);
      const fr = rnd(strike * 31 + 7);
      g.strokeStyle = `rgba(235,220,255,${0.4 + 0.55 * flash})`;
      g.lineWidth = 1.2 + 1.2 * flash;
      for (const [bx, y] of [
        [12, 4],
        [86, 10],
      ] as const) {
        const x = bx + (flash > 0 ? (fr() - 0.5) * 8 : 0);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 4, y + 12);
        g.lineTo(x + 1, y + 13);
        g.lineTo(x - 5, y + 28);
        g.stroke();
      }
      if (flash > 0) {
        g.fillStyle = `rgba(225,210,255,${0.28 * flash})`;
        g.fillRect(0, 0, 100, 100);
      }
      g.fillStyle = 'rgba(235,225,255,0.7)';
      for (let k = 0; k < 14; k++) {
        const x = wrap(r() * 100 + T * (1.5 + (k % 4)), 2);
        const y = r() * 100 + 1.5 * wave(0.9, k);
        ellipse(g, x, y, 0.6 + r() * 0.8, 0.6 + r() * 0.8);
        g.fill();
      }
      break;
    }
    case 'snow':
      // big crystals turning as they sink, small flakes falling and swaying
      g.strokeStyle = 'rgba(235,255,250,0.55)';
      g.lineWidth = 0.7;
      for (let k = 0; k < 9; k++) {
        const x = r() * 100 + 2 * wave(0.7, k);
        const y = wrap(r() * 100 + T * (2 + (k % 3)), 4);
        const s = 1.2 + r() * 1.6;
        const spin = T * (k % 2 ? 0.5 : -0.4);
        for (let a = 0; a < 3; a++) {
          const ang = a * 1.047 + spin;
          g.beginPath();
          g.moveTo(x + Math.cos(ang) * s, y + Math.sin(ang) * s);
          g.lineTo(x - Math.cos(ang) * s, y - Math.sin(ang) * s);
          g.stroke();
        }
      }
      g.fillStyle = 'rgba(255,255,255,0.6)';
      for (let k = 0; k < 16; k++) {
        const x = r() * 100 + 2.5 * wave(0.9 + (k % 3) * 0.2, k * 1.3);
        const y = wrap(r() * 100 + T * (5 + (k % 5) * 1.5), 2);
        ellipse(g, x, y, 0.5 + r() * 0.7, 0.5 + r() * 0.7);
        g.fill();
      }
      break;
    case 'light':
      // motes of light floating up and pulsing
      for (let k = 0; k < 14; k++) {
        const x = r() * 100 + 2 * wave(0.6, k * 2.3);
        const y = wrap(r() * 100 - T * (2 + (k % 4)), 5);
        const s = (1 + r() * 2.4) * (0.75 + 0.3 * wave(2.2, k * 1.9));
        g.fillStyle = rad(g, x, y, s * 2, [
          [0, 'rgba(255,250,225,0.85)'],
          [1, 'rgba(255,230,160,0)'],
        ]);
        g.fillRect(x - s * 2, y - s * 2, s * 4, s * 4);
      }
      break;
    case 'sparks': {
      // a coal glow rising from below, sparks shooting up and fading
      g.fillStyle = lin(g, 0, 100, 0, 55, [
        [0, `rgba(255,120,40,${0.5 + 0.12 * wave(2.6) + 0.05 * wave(7.3)})`],
        [1, 'rgba(255,120,40,0)'],
      ]);
      g.fillRect(0, 55, 100, 45);
      g.strokeStyle = 'rgba(255,210,140,0.85)';
      g.lineWidth = 0.8;
      for (let k = 0; k < 12; k++) {
        const x = r() * 100;
        const y = r() * 90;
        const a = -1.2 - r() * 0.7;
        const u = cyc(1.4 + (k % 4) * 0.35, k * 0.83);
        const d = u * 16;
        g.globalAlpha = 1 - u;
        g.beginPath();
        g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
        g.lineTo(x + Math.cos(a) * (d + 3), y + Math.sin(a) * (d + 3));
        g.stroke();
      }
      g.globalAlpha = 1;
      break;
    }
    case 'steel':
    case 'dust': {
      // a faint blueprint / plate grid with glints that twinkle
      g.strokeStyle = motif === 'dust' ? 'rgba(220,235,250,0.1)' : 'rgba(200,225,255,0.08)';
      g.lineWidth = 0.6;
      for (let x = 10; x < 100; x += 10) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, 100);
        g.stroke();
      }
      for (let y = 10; y < 100; y += 10) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(100, y);
        g.stroke();
      }
      g.fillStyle = 'rgba(255,255,255,0.55)';
      for (let k = 0; k < 10; k++) {
        const x = r() * 100;
        const y0 = r() * 100;
        const y = motif === 'dust' ? wrap(y0 + T * (1.5 + (k % 3)), 3) : y0;
        const tw = T ? 0.35 + 0.85 * Math.max(0, wave(1.7 + (k % 3) * 0.4, k * 1.9)) : 1;
        g.beginPath();
        g.moveTo(x, y - 2 * tw);
        g.lineTo(x + 0.6 * tw, y);
        g.lineTo(x, y + 2 * tw);
        g.lineTo(x - 0.6 * tw, y);
        g.closePath();
        g.fill();
      }
      break;
    }
  }
  g.restore();
  // vignette
  g.fillStyle = rad(g, 50, 46, 74, [
    [0.55, 'rgba(0,0,0,0)'],
    [1, 'rgba(0,0,0,0.45)'],
  ]);
  g.fillRect(0, 0, 100, 100);
}

// ------------------------------------------------------------------ body and face kit

/** Shoulders and chest (the outfit's base colour, lit from the upper left). */
export function torso(g: G, col: string, wide = 0): void {
  torsoPath(g, wide);
  fill(
    g,
    lin(g, 10, 70, 90, 100, [
      [0, shade(col, 0.18)],
      [0.55, col],
      [1, shade(col, -0.35)],
    ]),
    1.6,
  );
  rimLight(g, () => torsoPath(g, wide), 0.5);
}

export function torsoPath(g: G, wide: number): void {
  g.beginPath();
  g.moveTo(2, 101);
  g.bezierCurveTo(3, 88, 10 - wide, 79, 24 - wide, 75);
  g.bezierCurveTo(31, 73, 37, 70, 41, 68);
  g.lineTo(59, 68);
  g.bezierCurveTo(63, 70, 69, 73, 76 + wide, 75);
  g.bezierCurveTo(90 + wide, 79, 97, 88, 98, 101);
  g.closePath();
}

export function neck(g: G, skin: string, w = 8): void {
  g.beginPath();
  g.moveTo(50 - w, 56);
  g.lineTo(50 - w, 70);
  g.quadraticCurveTo(50, 74, 50 + w, 70);
  g.lineTo(50 + w, 56);
  g.closePath();
  fill(
    g,
    lin(g, 0, 56, 0, 72, [
      [0, shade(skin, -0.32)],
      [0.5, shade(skin, -0.12)],
      [1, skin],
    ]),
    1.4,
  );
}

export interface HeadOpts {
  cx?: number;
  cy?: number;
  rx?: number;
  ry?: number;
  /** 0 a soft, round jaw … 1 a square one. */
  jaw?: number;
  skin: string;
  /** Draw the ears (hidden under long hair or a hood otherwise). */
  ears?: boolean;
}

export function headPath(g: G, cx: number, cy: number, rx: number, ry: number, jaw: number): void {
  g.beginPath();
  g.moveTo(cx, cy - ry);
  g.bezierCurveTo(cx + rx * 0.62, cy - ry, cx + rx, cy - ry * 0.55, cx + rx, cy - ry * 0.05);
  g.bezierCurveTo(
    cx + rx,
    cy + ry * (0.35 + 0.15 * jaw),
    cx + rx * (0.75 + 0.15 * jaw),
    cy + ry * 0.72,
    cx + rx * (0.3 + 0.22 * jaw),
    cy + ry * 0.93,
  );
  g.quadraticCurveTo(cx, cy + ry * 1.05, cx - rx * (0.3 + 0.22 * jaw), cy + ry * 0.93);
  g.bezierCurveTo(
    cx - rx * (0.75 + 0.15 * jaw),
    cy + ry * 0.72,
    cx - rx,
    cy + ry * (0.35 + 0.15 * jaw),
    cx - rx,
    cy - ry * 0.05,
  );
  g.bezierCurveTo(cx - rx, cy - ry * 0.55, cx - rx * 0.62, cy - ry, cx, cy - ry);
  g.closePath();
}

/** The backdrop's light, caught on the edge of the face and the shoulders (set per portrait). */
let rim = '#ffffff';

/** A thin light line just inside the right-hand edge of a shape built by `path`. */
export function rimLight(g: G, path: () => void, a = 0.75): void {
  g.save();
  path();
  g.clip();
  g.translate(-1.5, -0.4);
  path();
  g.globalAlpha = a;
  g.strokeStyle = rim;
  g.lineWidth = 2.2;
  g.stroke();
  g.restore();
}

/** The shadow a fringe casts on the forehead: `path` drawn a little lower, clipped to the face. */
export function hairShadow(g: G, o: Omit<HeadOpts, 'skin'>, path: () => void): void {
  g.save();
  headPath(g, o.cx ?? 50, o.cy ?? 44, o.rx ?? 16.5, o.ry ?? 19, o.jaw ?? 0.3);
  g.clip();
  g.translate(0.8, 2.6);
  path();
  g.fillStyle = 'rgba(110,40,40,0.28)';
  g.fill();
  g.restore();
}

/** Ears, the face shape with soft shading, cheek blush. */
export function head(g: G, o: HeadOpts): void {
  const cx = o.cx ?? 50;
  const cy = o.cy ?? 44;
  const rx = o.rx ?? 16.5;
  const ry = o.ry ?? 19;
  const jaw = o.jaw ?? 0.3;
  const sk = o.skin;
  if (o.ears !== false)
    for (const sd of [-1, 1]) {
      ellipse(g, cx + sd * rx * 0.97, cy + ry * 0.1, 3.3, 4.8, sd * 0.2);
      fill(g, shade(sk, -0.06), 1.4);
      g.beginPath();
      g.arc(cx + sd * rx * 0.97, cy + ry * 0.1, 1.9, sd > 0 ? -1.6 : 1.6 - Math.PI, sd > 0 ? 1.6 : 4.7);
      ink(g, 0.9, shade(sk, -0.4));
    }
  headPath(g, cx, cy, rx, ry, jaw);
  fill(
    g,
    rad(
      g,
      cx + rx * 0.1,
      cy + ry * 0.1,
      ry * 1.35,
      [
        [0, shade(sk, 0.14)],
        [0.55, sk],
        [1, shade(sk, -0.28)],
      ],
      cx - rx * 0.35,
      cy - ry * 0.35,
      1,
    ),
    1.7,
  );
  rimLight(g, () => headPath(g, cx, cy, rx, ry, jaw), 0.6);
  // the shadow side and under the brow
  g.save();
  headPath(g, cx, cy, rx, ry, jaw);
  g.clip();
  g.fillStyle = 'rgba(120,50,40,0.14)';
  ellipse(g, cx + rx * 0.95, cy + ry * 0.2, rx * 0.45, ry * 0.9);
  g.fill();
  g.fillStyle = 'rgba(255,110,110,0.22)';
  for (const sd of [-1, 1]) {
    ellipse(g, cx + sd * rx * 0.55, cy + ry * 0.36, 3.6, 2.3);
    g.fill();
  }
  g.restore();
}

export interface EyeOpts {
  iris: string;
  /** How far the upper lid comes down (0 wide open … 0.45 narrowed, determined). */
  lid?: number;
  /** Slant of the lid toward the nose (>0 fierce). */
  slant?: number;
  /** Eyelashes flicking out at the outer corner. */
  lash?: boolean;
  /** A glow around the iris (magic). */
  glow?: string;
  /** Glance sideways (-1 … 1). */
  look?: number;
  size?: number;
}

export function eye(g: G, x: number, y: number, side: -1 | 1, o: EyeOpts, skin: string): void {
  const s = o.size ?? 1;
  const rx = 4.2 * s;
  const ry = 4.8 * s;
  // while blinking the upper lid comes all the way down to the lower one
  const lid = (o.lid ?? 0.12) + (1.22 - (o.lid ?? 0.12)) * shut;
  const slant = o.slant ?? 0;
  const outerX = x + side * (rx + 0.4);
  const innerX = x - side * (rx + 0.4);
  const outerY = y - ry * 0.18 - slant * 0.4;
  const innerY = y - ry * 0.12 + slant * 1.6;
  const topY = y - ry * (1.05 - lid * 1.4);
  const ctrlY = 2 * topY - (outerY + innerY) / 2;
  g.save();
  ellipse(g, x, y, rx, ry);
  g.fillStyle = lin(g, 0, y - ry, 0, y + ry, [
    [0, '#dfe2ee'],
    [0.35, '#ffffff'],
    [1, '#f1f2f8'],
  ]);
  g.fill();
  g.clip();
  const ix = x + Math.max(-1, Math.min(1, (o.look ?? 0) + glance)) * 1.3;
  const iy = y + 0.7 * s;
  if (o.glow) {
    g.fillStyle = rad(g, ix, iy, 5 * s, [
      [0, o.glow],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.fillRect(ix - 5 * s, iy - 5 * s, 10 * s, 10 * s);
  }
  ellipse(g, ix, iy, 3.2 * s, 3.4 * s);
  g.fillStyle = rad(
    g,
    ix,
    iy,
    3.4 * s,
    [
      [0, shade(o.iris, 0.45)],
      [0.55, o.iris],
      [1, shade(o.iris, -0.5)],
    ],
    ix,
    iy + 1.6 * s,
    0,
  );
  g.fill();
  ink(g, 0.6, shade(o.iris, -0.65));
  ellipse(g, ix, iy, 1.55 * s, 1.7 * s);
  g.fillStyle = '#120c18';
  g.fill();
  // the lid's shadow on the eyeball, then the lid itself (skin)
  g.beginPath();
  g.moveTo(outerX, outerY + 1.6);
  g.quadraticCurveTo(x, ctrlY + 1.6, innerX, innerY + 1.6);
  g.lineTo(innerX, y - ry - 4);
  g.lineTo(outerX, y - ry - 4);
  g.closePath();
  g.fillStyle = 'rgba(60,30,60,0.22)';
  g.fill();
  g.beginPath();
  g.moveTo(outerX, outerY);
  g.quadraticCurveTo(x, ctrlY, innerX, innerY);
  g.lineTo(innerX, y - ry - 4);
  g.lineTo(outerX, y - ry - 4);
  g.closePath();
  g.fillStyle = skin;
  g.fill();
  g.restore();
  // highlights (hidden by a closing lid)
  if (shut < 0.4) {
    g.fillStyle = '#ffffff';
    ellipse(g, ix - 1.2 * s, Math.max(iy - 1.3 * s, topY + 1.4), 1.15 * s, 1.15 * s);
    g.fill();
    ellipse(g, ix + 1.25 * s, iy + 1.25 * s, 0.55 * s, 0.55 * s);
    g.fill();
  }
  // lower lid, then the strong upper lid line and the lashes
  g.beginPath();
  g.moveTo(x - rx * 0.75, y + ry * 0.72);
  g.quadraticCurveTo(x, y + ry * 1.12, x + rx * 0.75, y + ry * 0.72);
  ink(g, 0.7, 'rgba(60,30,40,0.45)');
  g.beginPath();
  g.moveTo(outerX + side * 0.3, outerY + 0.6);
  g.quadraticCurveTo(x, ctrlY, innerX, innerY);
  ink(g, 1.9);
  if (o.lash) {
    g.beginPath();
    g.moveTo(outerX, outerY + 0.2);
    g.lineTo(outerX + side * 2.2, outerY - 1.4);
    g.moveTo(outerX - side * 1.3, outerY - 1.2);
    g.lineTo(outerX + side * 0.6, outerY - 3);
    ink(g, 1.2);
  }
}

export interface BrowOpts {
  col: string;
  len?: number;
  th?: number;
  /** >0 the inner end dips (fierce / focused), <0 it lifts (kind, surprised). */
  tilt?: number;
  arch?: number;
}

export function brow(g: G, ex: number, y: number, side: -1 | 1, o: BrowOpts): void {
  const len = o.len ?? 8;
  const th = o.th ?? 1.8;
  const tilt = o.tilt ?? 0;
  const arch = o.arch ?? 1.2;
  const xi = ex - side * len * 0.5;
  const xo = ex + side * len * 0.5;
  const yi = y + tilt;
  const yo = y - tilt * 0.35;
  g.beginPath();
  g.moveTo(xi, yi - th * 0.5);
  g.quadraticCurveTo(ex, y - arch - th * 0.65, xo, yo - th * 0.15);
  g.lineTo(xo + side * 0.4, yo + th * 0.25);
  g.quadraticCurveTo(ex, y - arch + th * 0.55, xi, yi + th * 0.5);
  g.closePath();
  fill(g, o.col, 0.8);
}

export function nose(g: G, x: number, y: number, skin: string, big = 0): void {
  if (big > 0) {
    ellipse(g, x, y, 3.4 + big, 2.9 + big * 0.8);
    fill(
      g,
      rad(
        g,
        x,
        y,
        4 + big,
        [
          [0, shade(skin, 0.12)],
          [1, shade(skin, -0.2)],
        ],
        x - 1,
        y - 1,
        0,
      ),
      1.3,
    );
    g.fillStyle = 'rgba(255,255,255,0.55)';
    ellipse(g, x - 1, y - 1.2, 1, 0.7);
    g.fill();
    return;
  }
  g.beginPath();
  g.moveTo(x + 0.4, y - 5.5);
  g.quadraticCurveTo(x + 2.7, y - 0.6, x + 1.3, y + 1.1);
  g.quadraticCurveTo(x - 0.2, y + 1.9, x - 1.8, y + 1);
  ink(g, 1.1, shade(skin, -0.42));
  g.fillStyle = 'rgba(255,255,255,0.5)';
  ellipse(g, x - 0.6, y - 1.6, 0.8, 1.1);
  g.fill();
}

export type MouthKind = 'smile' | 'smirk' | 'grin' | 'laugh' | 'set';

export function mouth(g: G, x: number, y: number, kind: MouthKind, w = 7): void {
  const h = w / 2;
  if (kind === 'smile' || kind === 'smirk' || kind === 'set') {
    g.beginPath();
    if (kind === 'smile') {
      g.moveTo(x - h, y - 0.4);
      g.quadraticCurveTo(x, y + 3.4, x + h, y - 0.4);
    } else if (kind === 'smirk') {
      g.moveTo(x - h, y + 0.5);
      g.quadraticCurveTo(x + 0.6, y + 2.4, x + h, y - 1.6);
    } else {
      g.moveTo(x - h, y + 0.6);
      g.quadraticCurveTo(x, y + 1.2, x + h, y + 0.2);
    }
    ink(g, 1.4, '#5a2430');
    // the lower lip's soft highlight
    g.beginPath();
    g.moveTo(x - h * 0.4, y + 2.4);
    g.quadraticCurveTo(x, y + 3.2, x + h * 0.4, y + 2.4);
    ink(g, 0.8, 'rgba(255,255,255,0.35)');
    return;
  }
  const open = kind === 'laugh' ? 6.2 : 4.4;
  g.save();
  g.beginPath();
  g.moveTo(x - h, y - 0.6);
  g.quadraticCurveTo(x, y + 0.8, x + h, y - 0.6);
  g.quadraticCurveTo(x + h * 0.6, y + open, x, y + open);
  g.quadraticCurveTo(x - h * 0.6, y + open, x - h, y - 0.6);
  g.closePath();
  g.fillStyle = '#5a1822';
  g.fill();
  g.clip();
  g.fillStyle = '#ffffff';
  g.fillRect(x - h, y - 1, w, 2.4);
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(x - 0.25, y - 1, 0.5, 2.4);
  ellipse(g, x, y + open + 0.6, h * 0.6, 2.4);
  g.fillStyle = '#e46a74';
  g.fill();
  g.restore();
  g.beginPath();
  g.moveTo(x - h, y - 0.6);
  g.quadraticCurveTo(x, y + 0.8, x + h, y - 0.6);
  g.quadraticCurveTo(x + h * 0.6, y + open, x, y + open);
  g.quadraticCurveTo(x - h * 0.6, y + open, x - h, y - 0.6);
  g.closePath();
  ink(g, 1.3);
}

/** A soft shine band across a hair (or metal) shape: call between `save()`+clip and `restore()`. */
export function shine(g: G, x: number, y: number, rx: number, ry: number, rot = -0.25, a = 0.35): void {
  g.save();
  g.globalAlpha = a;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2.2;
  g.lineCap = 'round';
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, Math.PI * 1.1, Math.PI * 1.65);
  g.stroke();
  g.lineWidth = 1;
  g.beginPath();
  g.ellipse(x, y, rx - 3, ry - 3, rot, Math.PI * 1.15, Math.PI * 1.5);
  g.stroke();
  g.restore();
}

/** A hand closed around something / held up (palm toward the viewer). */
export function hand(g: G, x: number, y: number, skin: string, s = 1): void {
  g.beginPath();
  g.moveTo(x - 5 * s, y + 2 * s);
  g.quadraticCurveTo(x - 6 * s, y - 4 * s, x - 3 * s, y - 5 * s);
  g.lineTo(x + 3.5 * s, y - 5.5 * s);
  g.quadraticCurveTo(x + 6.5 * s, y - 4 * s, x + 5.5 * s, y + 1 * s);
  g.quadraticCurveTo(x + 4 * s, y + 6 * s, x, y + 6 * s);
  g.quadraticCurveTo(x - 4 * s, y + 6 * s, x - 5 * s, y + 2 * s);
  g.closePath();
  fill(
    g,
    lin(g, x - 5 * s, y - 5 * s, x + 5 * s, y + 6 * s, [
      [0, shade(skin, 0.1)],
      [1, shade(skin, -0.22)],
    ]),
    1.3,
  );
  g.beginPath();
  for (const k of [-1.6, 0.6, 2.8]) {
    g.moveTo(x + k * s, y - 5.2 * s);
    g.lineTo(x + (k - 0.2) * s, y - 2.2 * s);
  }
  ink(g, 0.8, shade(skin, -0.4));
}

/** A metal plate shape's fill: bright top-left, dark bottom-right. */
export const metal = (g: G, x0: number, y0: number, x1: number, y1: number, col: string): CanvasGradient =>
  lin(g, x0, y0, x1, y1, [
    [0, shade(col, 0.55)],
    [0.35, col],
    [0.7, shade(col, -0.3)],
    [1, shade(col, -0.1)],
  ]);

export function rivet(g: G, x: number, y: number, r = 1.1): void {
  ellipse(g, x, y, r, r);
  g.fillStyle = rad(
    g,
    x,
    y,
    r,
    [
      [0, '#ffffff'],
      [1, '#7d8a99'],
    ],
    x - r * 0.4,
    y - r * 0.4,
    0,
  );
  g.fill();
  ink(g, 0.5);
}

/** A four-pointed star of light (a glint on metal or a gem). */
export function twinkle(g: G, x: number, y: number, r: number): void {
  glowAt(g, x, y, r * 1.4, 'rgba(255,255,255,0.7)');
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r * 0.7, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r * 0.7, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
}

export function glowAt(g: G, x: number, y: number, r: number, col: string, a = 1): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = a;
  g.fillStyle = rad(g, x, y, r, [
    [0, col],
    [1, 'rgba(0,0,0,0)'],
  ]);
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

// ------------------------------------------------------------------ the heroes

export const SKIN = {
  fair: '#f6cfae',
  warm: '#efbf96',
  tan: '#d9a074',
  deep: '#a86f4c',
};

function sera(g: G): void {
  const sk = SKIN.fair;
  // a fire aura blazing up behind her head and shoulders, every tongue flickering on its own
  glowAt(g, 50, 30, 40, 'rgba(255,150,50,0.6)', 0.85 + 0.15 * wave(5.2));
  let fk = 0;
  for (const [x, y, s2, lean] of [
    [24, 52, 1.2, -0.5],
    [33, 30, 1.35, -0.25],
    [50, 22, 1.55, 0],
    [67, 30, 1.35, 0.25],
    [76, 52, 1.2, 0.5],
  ] as const) {
    const ph = fk++ * 1.9;
    g.save();
    g.translate(x, y);
    g.rotate(lean + 0.07 * wave(3.1, ph));
    g.scale(s2, s2);
    // flicker about the flame's base
    g.translate(0, 8);
    g.scale(1 + 0.04 * wave(9.4, ph), 1 + 0.1 * wave(7.3, ph) + 0.05 * wave(13.1, ph * 0.7));
    g.translate(0, -8);
    g.beginPath();
    g.moveTo(-8, 8);
    g.bezierCurveTo(-10, -2, -3, -6, -2, -16);
    g.bezierCurveTo(1, -10, 3, -12, 2, -18);
    g.bezierCurveTo(8, -10, 10, -2, 8, 8);
    g.closePath();
    g.globalAlpha = 0.9;
    fill(
      g,
      lin(g, 0, -18, 0, 8, [
        [0, '#fff3b0'],
        [0.35, '#ffb02a'],
        [1, '#ff4a12'],
      ]),
      0,
    );
    g.globalAlpha = 1;
    g.restore();
  }
  // the back of her hair: long, flame-tipped
  const hair = '#ff5a24';
  g.beginPath();
  g.moveTo(26, 70);
  g.bezierCurveTo(20, 50, 22, 26, 34, 18);
  g.bezierCurveTo(44, 10, 60, 10, 68, 18);
  g.bezierCurveTo(80, 28, 80, 52, 74, 70);
  g.lineTo(66, 66);
  g.lineTo(34, 66);
  g.closePath();
  fill(g, shade(hair, -0.28), 1.6);
  // robe: deep red with a gold-trimmed high collar
  torso(g, '#8a1e1a');
  g.beginPath();
  g.moveTo(36, 68);
  g.lineTo(42, 84);
  g.lineTo(50, 76);
  g.lineTo(58, 84);
  g.lineTo(64, 68);
  g.quadraticCurveTo(50, 62, 36, 68);
  g.closePath();
  fill(
    g,
    lin(g, 36, 64, 64, 84, [
      [0, '#ffe08a'],
      [0.5, '#e0a43a'],
      [1, '#9a6418'],
    ]),
    1.4,
  );
  dress(g);
  neck(g, sk, 6.5);
  // an amber brooch
  ellipse(g, 50, 86, 4.2, 4.2);
  fill(
    g,
    rad(
      g,
      50,
      86,
      4.2,
      [
        [0, '#fff1b0'],
        [0.4, '#ffae2a'],
        [1, '#9a3a08'],
      ],
      48.6,
      84.6,
      0,
    ),
    1.3,
  );
  glowAt(g, 50, 86, 7, 'rgba(255,190,90,0.6)', 0.7 + 0.3 * wave(2.4));
  head(g, { skin: sk, rx: 15.5, ry: 18.5, jaw: 0.1, ears: false });
  // freckles
  g.fillStyle = 'rgba(190,100,60,0.55)';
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
  brow(g, 43, 38.5, -1, { col: '#b8341a', tilt: 0.6, len: 7.5, th: 1.6 });
  brow(g, 57, 37.2, 1, { col: '#b8341a', tilt: -0.6, len: 7.5, th: 1.6, arch: 1.8 });
  const eo: EyeOpts = { iris: '#ff9a1a', lid: 0.22, slant: 0.4, lash: true, glow: 'rgba(255,170,60,0.55)' };
  eye(g, 43, 46, -1, eo, sk);
  eye(g, 57, 46, 1, eo, sk);
  nose(g, 50, 52.5, sk);
  mouth(g, 51, 57.5, 'smirk', 7);
  const fringe = (): void => {
    g.beginPath();
    g.moveTo(32.5, 48);
    g.bezierCurveTo(29, 31, 36, 21, 49, 20.5);
    g.bezierCurveTo(62, 20, 71, 27, 68.5, 40);
    g.bezierCurveTo(68, 46, 67.5, 51, 66.5, 57);
    g.bezierCurveTo(64.5, 47, 62, 39, 57, 33.5);
    g.bezierCurveTo(52, 39, 44, 41, 38.5, 38.5);
    g.bezierCurveTo(36, 41.5, 34, 45, 32.5, 48);
    g.closePath();
  };
  hairShadow(g, { rx: 15.5, ry: 18.5, jaw: 0.1 }, fringe);
  fringe();
  fill(
    g,
    lin(g, 30, 18, 70, 56, [
      [0, '#ffb43a'],
      [0.35, hair],
      [1, '#b8280e'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  shine(g, 52, 34, 15, 11, -0.2, 0.5);
  g.strokeStyle = 'rgba(140,20,10,0.45)';
  g.lineWidth = 0.8;
  for (const [x0, x1] of [
    [44, 40],
    [52, 47],
    [58, 60],
  ] as const) {
    g.beginPath();
    g.moveTo(x0, 22);
    g.quadraticCurveTo((x0 + x1) / 2 + 2, 30, x1, 37);
    g.stroke();
  }
  g.restore();
  // side locks over the shoulders
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50 + sd * 16, 40);
    g.bezierCurveTo(50 + sd * 19, 52, 50 + sd * 21, 62, 50 + sd * 18, 74);
    g.bezierCurveTo(50 + sd * 15, 66, 50 + sd * 14.5, 56, 50 + sd * 14, 46);
    g.closePath();
    fill(
      g,
      lin(g, 0, 40, 0, 74, [
        [0, hair],
        [1, '#a8240c'],
      ]),
      1.4,
    );
  }
  // gold earring
  ellipse(g, 34, 56, 1.6, 2.4);
  fill(g, '#ffd36a', 0.8);
  // the fireball in her raised hand: it flickers, swells and throws off embers
  const fx = 84;
  const fy = 60;
  glowAt(g, fx, fy - 4, 22 * (1 + 0.08 * wave(6.1)), 'rgba(255,150,50,0.75)');
  for (let k = 0; k < 4; k++) {
    const u = cyc(1.1, k * 0.275);
    const ex = fx + 3 * Math.sin(u * 7 + k * 2) + (k - 1.5) * 1.6;
    const ey = fy - 12 - u * 20;
    glowAt(g, ex, ey, 2.6 * (1 - u) + 0.4, 'rgba(255,210,120,0.95)', 1 - u);
  }
  g.save();
  g.translate(fx, fy + 6);
  g.scale(1 + 0.05 * wave(11.2), 1 + 0.1 * wave(8.6) + 0.04 * wave(17));
  g.translate(-fx, -fy - 6);
  g.beginPath();
  g.moveTo(fx, fy - 18);
  g.bezierCurveTo(fx + 4, fy - 12, fx + 9, fy - 8, fx + 8, fy - 2);
  g.bezierCurveTo(fx + 8, fy + 4, fx + 4, fy + 6, fx, fy + 6);
  g.bezierCurveTo(fx - 5, fy + 6, fx - 9, fy + 3, fx - 8, fy - 3);
  g.bezierCurveTo(fx - 7, fy - 8, fx - 3, fy - 8, fx - 2, fy - 13);
  g.bezierCurveTo(fx - 1, fy - 15, fx - 1, fy - 17, fx, fy - 18);
  g.closePath();
  fill(
    g,
    rad(
      g,
      fx,
      fy,
      12,
      [
        [0, '#ffffe0'],
        [0.35, '#ffd24a'],
        [0.7, '#ff7a1a'],
        [1, '#d8380a'],
      ],
      fx,
      fy + 2,
      0,
    ),
    1.2,
  );
  ellipse(g, fx, fy, 3.6 + 0.5 * wave(9.3), 3.6 + 0.5 * wave(9.3));
  g.fillStyle = '#fffbe6';
  g.fill();
  g.restore();
  hand(g, fx, fy + 12, sk, 1);
  // her sleeve
  g.beginPath();
  g.moveTo(fx - 7, fy + 17);
  g.quadraticCurveTo(fx, fy + 15, fx + 7, fy + 16);
  g.lineTo(fx + 10, fy + 40);
  g.lineTo(fx - 10, fy + 40);
  g.closePath();
  fill(
    g,
    lin(g, fx - 8, 0, fx + 8, 0, [
      [0, '#b02a22'],
      [1, '#5a0e0c'],
    ]),
    1.4,
  );
  g.beginPath();
  g.moveTo(fx - 7.2, fy + 17.5);
  g.quadraticCurveTo(fx, fy + 15.5, fx + 7.2, fy + 16.5);
  ink(g, 2.2, '#f0b84a');
}

function kaia(g: G): void {
  const sk = SKIN.fair;
  // the bow behind her shoulder
  g.beginPath();
  g.moveTo(14, 26);
  g.bezierCurveTo(4, 46, 6, 74, 18, 96);
  ink(g, 5, INK);
  g.beginPath();
  g.moveTo(14, 26);
  g.bezierCurveTo(4, 46, 6, 74, 18, 96);
  ink(g, 3, '#cbb6ff');
  g.beginPath();
  g.moveTo(14, 26);
  g.lineTo(20, 96);
  ink(g, 0.7, 'rgba(255,255,255,0.8)');
  // long silver hair behind
  const hair = '#ece4ff';
  g.beginPath();
  g.moveTo(28, 76);
  g.bezierCurveTo(22, 56, 24, 30, 36, 20);
  g.bezierCurveTo(46, 12, 58, 12, 66, 20);
  g.bezierCurveTo(78, 30, 80, 56, 72, 78);
  g.closePath();
  fill(
    g,
    lin(g, 0, 20, 0, 78, [
      [0, '#d8ccf6'],
      [1, '#9a88cc'],
    ]),
    1.6,
  );
  // dark storm leathers with a silver pauldron and the quiver strap
  torso(g, '#3a2266');
  g.beginPath();
  g.moveTo(30, 72);
  g.lineTo(78, 100);
  g.lineTo(70, 101);
  g.lineTo(26, 76);
  g.closePath();
  fill(
    g,
    lin(g, 26, 72, 78, 100, [
      [0, '#a0703c'],
      [1, '#5a3a1a'],
    ]),
    1.2,
  );
  for (const t of [0.3, 0.62]) rivet(g, 30 + t * 46, 74 + t * 26, 1);
  g.beginPath();
  g.moveTo(62, 70);
  g.bezierCurveTo(74, 66, 88, 72, 92, 86);
  g.bezierCurveTo(84, 84, 72, 84, 64, 80);
  g.closePath();
  fill(g, metal(g, 62, 66, 92, 88, '#b8c2d8'), 1.5);
  g.beginPath();
  g.moveTo(66, 74);
  g.bezierCurveTo(76, 71, 84, 75, 88, 81);
  ink(g, 0.9, 'rgba(255,255,255,0.7)');
  dress(g);
  neck(g, sk, 6.5);
  head(g, { skin: sk, rx: 15.5, ry: 18.5, jaw: 0.1, ears: false });
  // a lightning mark under her eye
  g.beginPath();
  g.moveTo(61, 51);
  g.lineTo(59, 54.5);
  g.lineTo(61, 54.5);
  g.lineTo(58.6, 58.5);
  ink(g, 1.1, '#9a6cf0');
  brow(g, 43, 38.5, -1, { col: '#c8b8ee', tilt: 1, len: 7.5, th: 1.5 });
  brow(g, 57, 38.5, 1, { col: '#c8b8ee', tilt: 1, len: 7.5, th: 1.5 });
  const eo: EyeOpts = {
    iris: '#a978ff',
    lid: 0.26,
    slant: 0.6,
    lash: true,
    glow: 'rgba(200,170,255,0.7)',
    look: 0.25,
  };
  eye(g, 43, 46, -1, eo, sk);
  eye(g, 57, 46, 1, eo, sk);
  nose(g, 50, 52.5, sk);
  mouth(g, 50.5, 57.8, 'smile', 6);
  // front hair: a long side-swept fringe
  const fringe = (): void => {
    g.beginPath();
    g.moveTo(33, 50);
    g.bezierCurveTo(30, 34, 36, 24, 48, 22);
    g.bezierCurveTo(58, 21, 66, 26, 68, 36);
    g.bezierCurveTo(68, 44, 67, 52, 66, 60);
    g.bezierCurveTo(64, 50, 62, 40, 58, 34);
    g.bezierCurveTo(52, 40, 44, 42, 38, 40);
    g.bezierCurveTo(36, 44, 34, 47, 33, 50);
    g.closePath();
  };
  hairShadow(g, { rx: 15.5, ry: 18.5, jaw: 0.1 }, fringe);
  fringe();
  fill(
    g,
    lin(g, 30, 20, 68, 60, [
      [0, '#ffffff'],
      [0.5, hair],
      [1, '#b0a0dc'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  shine(g, 50, 36, 15, 11, -0.25, 0.5);
  g.restore();
  // the storm hood
  g.beginPath();
  g.moveTo(24, 74);
  g.bezierCurveTo(16, 50, 20, 18, 50, 12);
  g.bezierCurveTo(80, 18, 84, 50, 76, 74);
  g.lineTo(70, 72);
  g.bezierCurveTo(74, 52, 72, 30, 50, 22);
  g.bezierCurveTo(28, 30, 26, 52, 30, 72);
  g.closePath();
  fill(
    g,
    lin(g, 20, 12, 80, 74, [
      [0, '#6a46b8'],
      [0.6, '#3a2270'],
      [1, '#22124a'],
    ]),
    1.6,
  );
  g.beginPath();
  g.moveTo(31, 70);
  g.bezierCurveTo(27, 52, 29, 31, 50, 23.5);
  g.bezierCurveTo(71, 31, 73, 52, 69, 70);
  ink(g, 1.4, '#d4c0ff');
  // a feather pin on the hood, stirring in the wind
  g.save();
  g.translate(27, 32);
  g.rotate(0.07 * wave(2.3) + 0.03 * wave(5.1));
  g.translate(-27, -32);
  g.beginPath();
  g.moveTo(26, 34);
  g.quadraticCurveTo(14, 28, 12, 14);
  g.quadraticCurveTo(22, 20, 28, 30);
  g.closePath();
  fill(
    g,
    lin(g, 12, 14, 28, 34, [
      [0, '#ffffff'],
      [1, '#b48cff'],
    ]),
    1.1,
  );
  g.restore();
  // lightning crackling at her fingertips: it jitters, flares with each strike and throws arcs
  const step = Math.floor(T * 14);
  const cr = rnd(step * 13 + 5);
  const buzz = T ? 0.7 + 0.3 * cr() : 1;
  glowAt(
    g,
    84,
    58,
    T ? 20 * (0.9 + 0.15 * buzz + 0.35 * flash) : 20,
    'rgba(190,150,255,0.8)',
    Math.min(1, buzz + flash),
  );
  if (T) {
    g.strokeStyle = 'rgba(240,230,255,0.9)';
    g.lineWidth = 0.7;
    for (let k = 0; k < 2; k++) {
      if (cr() < 0.35) continue;
      let x = 80 + cr() * 8;
      let y = 40 + cr() * 22;
      const dir = cr() < 0.5 ? -1 : 1;
      g.beginPath();
      g.moveTo(x, y);
      for (let j = 0; j < 3; j++) {
        x += dir * (2 + cr() * 2.5);
        y += (cr() - 0.5) * 5;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  g.save();
  g.translate(82, 51);
  g.scale(1, 1 + (T ? (cr() - 0.5) * 0.08 : 0));
  g.translate(-82, -51);
  g.beginPath();
  g.moveTo(80, 36);
  g.lineTo(76, 50);
  g.lineTo(83, 49);
  g.lineTo(77, 66);
  g.lineTo(88, 50);
  g.lineTo(81, 51);
  g.lineTo(86, 36);
  g.closePath();
  fill(
    g,
    lin(g, 76, 36, 88, 66, [
      [0, '#ffffff'],
      [1, T && (buzz > 0.85 || flash > 0.5) ? '#efe4ff' : '#c8a8ff'],
    ]),
    1.2,
  );
  g.restore();
  hand(g, 80, 74, sk, 0.95);
  g.beginPath();
  g.moveTo(73, 79);
  g.quadraticCurveTo(80, 77, 87, 78);
  g.lineTo(90, 101);
  g.lineTo(70, 101);
  g.closePath();
  fill(
    g,
    lin(g, 72, 0, 88, 0, [
      [0, '#4a2c86'],
      [1, '#22124a'],
    ]),
    1.4,
  );
}

function bram(g: G): void {
  const sk = SKIN.warm;
  // heavy armour: blue tabard, chain collar and two big pauldrons
  torso(g, '#2a5aa8', 4);
  g.beginPath();
  g.moveTo(36, 66);
  g.quadraticCurveTo(50, 76, 64, 66);
  g.lineTo(66, 74);
  g.quadraticCurveTo(50, 84, 34, 74);
  g.closePath();
  fill(g, metal(g, 34, 66, 66, 84, '#8a98aa'), 1.4);
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(30,40,60,0.45)';
  g.lineWidth = 0.6;
  for (let x = 34; x < 68; x += 2.4) {
    g.beginPath();
    g.arc(x, 74, 1.4, 0, Math.PI);
    g.stroke();
  }
  g.restore();
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50 + sd * 18, 70);
    g.bezierCurveTo(50 + sd * 30, 60, 50 + sd * 48, 66, 50 + sd * 50, 84);
    g.bezierCurveTo(50 + sd * 40, 86, 50 + sd * 28, 84, 50 + sd * 18, 80);
    g.closePath();
    fill(g, metal(g, 50 + sd * 18, 62, 50 + sd * 50, 86, '#a8b6c8'), 1.6);
    g.beginPath();
    g.moveTo(50 + sd * 21, 72.5);
    g.bezierCurveTo(50 + sd * 31, 65, 50 + sd * 44, 69, 50 + sd * 47, 80);
    ink(g, 1.1, 'rgba(255,255,255,0.75)');
    for (const t of [0.25, 0.55, 0.85]) rivet(g, 50 + sd * (22 + t * 24), 79 + t * 2.5, 1.1);
  }
  // the furnace-sun emblem on the tabard
  ellipse(g, 50, 92, 5.5, 5.5);
  fill(
    g,
    rad(g, 50, 92, 5.5, [
      [0, '#fff2b0'],
      [0.5, '#ffb43a'],
      [1, '#b8600e'],
    ]),
    1.2,
  );
  glowAt(g, 50, 92, 9, 'rgba(255,190,90,0.55)', 0.5 + 0.4 * wave(2.2));
  dress(g);
  neck(g, sk, 8);
  head(g, { skin: sk, rx: 17.5, ry: 19, jaw: 1, cy: 43 });
  // short swept hair
  const hair = '#7a4a2a';
  const fringe = (): void => {
    g.beginPath();
    g.moveTo(33, 40);
    g.bezierCurveTo(30, 26, 38, 18, 50, 18);
    g.bezierCurveTo(62, 18, 70, 24, 68, 40);
    g.bezierCurveTo(66, 32, 62, 28, 56, 28);
    g.bezierCurveTo(50, 31, 42, 30, 38, 28);
    g.bezierCurveTo(35, 31, 34, 35, 33, 40);
    g.closePath();
  };
  hairShadow(g, { rx: 17.5, ry: 19, jaw: 1, cy: 43 }, fringe);
  fringe();
  fill(
    g,
    lin(g, 30, 18, 68, 40, [
      [0, '#a06a40'],
      [0.5, hair],
      [1, '#4a2a16'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  shine(g, 50, 30, 14, 9, -0.15, 0.4);
  g.restore();
  // brows (one cut by a scar), eyes, nose
  brow(g, 42.5, 37.5, -1, { col: '#5a3418', tilt: 1.2, len: 9, th: 2.6, arch: 0.6 });
  brow(g, 57.5, 37.5, 1, { col: '#5a3418', tilt: 1.2, len: 9, th: 2.6, arch: 0.6 });
  const eo: EyeOpts = { iris: '#4a8ae0', lid: 0.34, slant: 0.9, size: 0.9 };
  eye(g, 42.5, 45, -1, eo, sk);
  eye(g, 57.5, 45, 1, eo, sk);
  g.beginPath();
  g.moveTo(59, 33);
  g.lineTo(62.5, 42);
  ink(g, 1, '#b86a5a');
  nose(g, 50, 51.5, sk, 0.6);
  // the beard and moustache
  g.beginPath();
  g.moveTo(33.5, 46);
  g.bezierCurveTo(33, 60, 38, 70, 50, 74);
  g.bezierCurveTo(62, 70, 67, 60, 66.5, 46);
  g.bezierCurveTo(64, 54, 60, 56, 56, 55);
  g.quadraticCurveTo(50, 53.5, 44, 55);
  g.bezierCurveTo(40, 56, 36, 54, 33.5, 46);
  g.closePath();
  fill(
    g,
    lin(g, 0, 46, 0, 74, [
      [0, '#8a5a34'],
      [1, '#4a2a16'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(255,220,180,0.25)';
  g.lineWidth = 0.7;
  for (let k = 0; k < 9; k++) {
    g.beginPath();
    g.moveTo(38 + k * 3, 58 + (k % 2) * 2);
    g.lineTo(39 + k * 3 - (k - 4) * 0.4, 66 + (k % 3));
    g.stroke();
  }
  g.restore();
  mouth(g, 50, 58.5, 'grin', 7.5);
  g.beginPath();
  g.moveTo(41, 56.5);
  g.bezierCurveTo(44, 53, 48, 54, 50, 55.5);
  g.bezierCurveTo(52, 54, 56, 53, 59, 56.5);
  g.bezierCurveTo(56, 57.2, 53, 57, 50, 56.8);
  g.bezierCurveTo(47, 57, 44, 57.2, 41, 56.5);
  g.closePath();
  fill(g, '#6a3e22', 1.1);
  // the big round shield in front
  const sx = 16;
  const sy = 86;
  ellipse(g, sx, sy, 17, 17);
  fill(g, metal(g, sx - 17, sy - 17, sx + 17, sy + 17, '#b6c4d6'), 1.8);
  ellipse(g, sx, sy, 12.5, 12.5);
  fill(
    g,
    lin(g, sx - 12, sy - 12, sx + 12, sy + 12, [
      [0, '#3a74d0'],
      [1, '#14306a'],
    ]),
    1.2,
  );
  for (let a = 0; a < 8; a++)
    rivet(g, sx + Math.cos((a / 8) * TAU) * 14.8, sy + Math.sin((a / 8) * TAU) * 14.8, 0.9);
  ellipse(g, sx, sy, 5, 5);
  fill(
    g,
    rad(
      g,
      sx,
      sy,
      5,
      [
        [0, '#fff2b0'],
        [0.5, '#ffb43a'],
        [1, '#b8600e'],
      ],
      sx - 1.5,
      sy - 1.5,
      0,
    ),
    1.1,
  );
  glowAt(g, sx, sy, 8, 'rgba(255,190,90,0.6)', 0.4 + 0.35 * wave(2.2, 0.6));
  g.save();
  ellipse(g, sx, sy, 17, 17);
  g.clip();
  shine(g, sx, sy, 15, 15, -0.3, 0.45);
  // a gleam sweeping across the steel every few seconds
  const u = cyc(3.6, 1.2);
  if (u < 0.22) {
    const x = sx - 22 + (u / 0.22) * 44;
    g.translate(x, sy);
    g.rotate(0.5);
    g.fillStyle = lin(g, -5, 0, 5, 0, [
      [0, 'rgba(255,255,255,0)'],
      [0.5, 'rgba(255,255,255,0.6)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.fillRect(-5, -26, 10, 52);
  }
  g.restore();
  // and a star of light winking on the right pauldron
  const tw = bump(cyc(3.6, 2.4), 0, 0.2);
  if (tw > 0) twinkle(g, 86, 69, 4.5 * tw);
}

function nika(g: G): void {
  const sk = SKIN.tan;
  // the frost bow over her shoulder
  g.beginPath();
  g.moveTo(92, 18);
  g.bezierCurveTo(100, 40, 98, 70, 84, 98);
  ink(g, 5, INK);
  g.beginPath();
  g.moveTo(92, 18);
  g.bezierCurveTo(100, 40, 98, 70, 84, 98);
  ink(g, 3, '#bff6e6');
  g.beginPath();
  g.moveTo(92, 18);
  g.lineTo(82, 98);
  ink(g, 0.7, 'rgba(255,255,255,0.85)');
  for (const [x, y] of [
    [92, 18],
    [84, 98],
  ] as const) {
    g.beginPath();
    g.moveTo(x, y - 4);
    g.lineTo(x + 2, y);
    g.lineTo(x, y + 4);
    g.lineTo(x - 2, y);
    g.closePath();
    fill(g, '#e8fffa', 0.8);
  }
  const tw = bump(cyc(4.4, 0.8), 0, 0.16);
  if (tw > 0) twinkle(g, 92, 18, 5 * tw);
  // braid behind
  const hair = '#f4f7f8';
  // teal tunic and a thick white fur collar
  torso(g, '#127a62');
  g.beginPath();
  g.moveTo(14, 84);
  g.bezierCurveTo(16, 70, 30, 64, 40, 64);
  g.bezierCurveTo(46, 72, 54, 72, 60, 64);
  g.bezierCurveTo(70, 64, 84, 70, 86, 84);
  g.bezierCurveTo(78, 82, 70, 84, 64, 80);
  g.bezierCurveTo(56, 84, 44, 84, 36, 80);
  g.bezierCurveTo(30, 84, 22, 82, 14, 84);
  g.closePath();
  fill(
    g,
    lin(g, 0, 62, 0, 86, [
      [0, '#ffffff'],
      [1, '#c8d6dc'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(120,150,165,0.5)';
  g.lineWidth = 0.7;
  for (let k = 0; k < 14; k++) {
    const x = 18 + k * 5;
    g.beginPath();
    g.moveTo(x, 72 + (k % 2) * 3);
    g.quadraticCurveTo(x + 1.5, 76, x - 0.5, 80);
    g.stroke();
  }
  g.restore();
  dress(g);
  // a white wolf-fur hood, pushed back, its ears up
  const hood = (): void => {
    g.beginPath();
    g.moveTo(22, 80);
    g.bezierCurveTo(14, 58, 17, 32, 28, 23);
    g.lineTo(28, 8);
    g.lineTo(39, 16.5);
    g.bezierCurveTo(46, 14, 54, 14, 61, 16.5);
    g.lineTo(72, 8);
    g.lineTo(72, 23);
    g.bezierCurveTo(83, 32, 86, 58, 78, 80);
    g.closePath();
  };
  hood();
  fill(
    g,
    lin(g, 20, 8, 80, 80, [
      [0, '#ffffff'],
      [0.55, '#dfe8ec'],
      [1, '#9fb2bc'],
    ]),
    1.6,
  );
  g.save();
  hood();
  g.clip();
  ellipse(g, 50, 46, 21.5, 26);
  g.fillStyle = 'rgba(40,80,90,0.32)';
  g.fill();
  g.strokeStyle = 'rgba(120,150,165,0.55)';
  g.lineWidth = 0.7;
  for (let k = 0; k < 12; k++) {
    const a = Math.PI * (0.95 + k * 0.1);
    g.beginPath();
    g.moveTo(50 + Math.cos(a) * 27, 46 + Math.sin(a) * 31);
    g.lineTo(50 + Math.cos(a) * 31, 46 + Math.sin(a) * 34);
    g.stroke();
  }
  g.restore();
  rimLight(g, hood, 0.5);
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50 + sd * 21.5, 11.5);
    g.lineTo(50 + sd * 20.5, 20);
    g.lineTo(50 + sd * 14.5, 17.5);
    g.closePath();
    fill(g, '#c9a6a6', 0.9);
  }
  neck(g, sk, 6.5);
  head(g, { skin: sk, rx: 15.5, ry: 18.5, jaw: 0.2 });
  // war paint
  for (const sd of [-1, 1]) {
    g.beginPath();
    for (const dy of [0, 2.6]) {
      g.moveTo(50 + sd * 8, 51 + dy);
      g.lineTo(50 + sd * 13, 50 + dy);
    }
    ink(g, 1.3, '#1fb88e');
  }
  brow(g, 43, 38.5, -1, { col: '#c8d6dc', tilt: 0.2, len: 7.5, th: 1.7 });
  brow(g, 57, 37.6, 1, { col: '#c8d6dc', tilt: -0.5, len: 7.5, th: 1.7, arch: 1.6 });
  const eo: EyeOpts = { iris: '#2ed6b0', lid: 0.24, slant: 0.3, lash: true, look: -0.25 };
  eye(g, 43, 46, -1, eo, sk);
  eye(g, 57, 46, 1, eo, sk);
  nose(g, 50, 52.5, sk);
  mouth(g, 50.5, 57.6, 'smirk', 7);
  // white hair: long choppy locks over the brow and a braid over the shoulder
  const fringe = (): void => {
    g.beginPath();
    g.moveTo(32.5, 50);
    g.bezierCurveTo(29, 32, 37, 21.5, 50, 21.5);
    g.bezierCurveTo(63, 21.5, 71, 30, 67.5, 50);
    g.lineTo(65.5, 41);
    g.lineTo(63, 45);
    g.lineTo(61.5, 35.5);
    g.lineTo(57, 40.5);
    g.lineTo(54, 33);
    g.lineTo(49, 39.5);
    g.lineTo(46, 32.5);
    g.lineTo(41, 41.5);
    g.lineTo(39, 34.5);
    g.lineTo(35.5, 44.5);
    g.closePath();
  };
  hairShadow(g, { rx: 15.5, ry: 18.5, jaw: 0.2 }, fringe);
  fringe();
  fill(
    g,
    lin(g, 30, 20, 68, 50, [
      [0, '#ffffff'],
      [0.6, hair],
      [1, '#a8bcc8'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  shine(g, 50, 33, 14, 10, -0.2, 0.55);
  g.strokeStyle = 'rgba(110,140,160,0.5)';
  g.lineWidth = 0.7;
  for (const x of [41, 46, 49, 54, 57, 62]) {
    g.beginPath();
    g.moveTo(50, 22);
    g.quadraticCurveTo((50 + x) / 2, 28, x, 37);
    g.stroke();
  }
  g.restore();
  // the braid swings a little, more toward its tip
  const sway = 0.5 * wave(1.6);
  for (let k = 0; k < 4; k++) {
    ellipse(g, 66 + k * 1.2 + sway * k, 54 + k * 6.3, 3.6, 3.8, 0.3);
    fill(
      g,
      lin(g, 62, 50 + k * 6.3, 70, 58 + k * 6.3, [
        [0, '#ffffff'],
        [1, '#aebfc6'],
      ]),
      1.3,
    );
  }
  ellipse(g, 70.5 + sway * 4, 78.5, 2.4, 1.6);
  fill(g, '#1fb88e', 1);
  // a puff of frosty breath now and then, drifting out and up as it fades
  const u = cyc(3.4, 2);
  if (u < 0.55) {
    const v = u / 0.55;
    for (let k = 0; k < 3; k++) {
      const d = Math.max(0, v - k * 0.14);
      if (d <= 0) continue;
      ellipse(g, 54 + d * 13 + k * 1.2, 59.5 - d * 2.5 - k * 0.8, 1.8 + d * 3.8, 1.4 + d * 2.6);
      g.fillStyle = `rgba(245,255,253,${0.85 * (1 - d) ** 1.2})`;
      g.fill();
    }
  }
}

function lyra(g: G): void {
  const sk = SKIN.fair;
  // a soft halo of light behind her head, gently breathing
  glowAt(g, 50, 36, 34 + 2 * wave(1.5), 'rgba(255,240,190,0.7)', 0.8 + 0.2 * wave(1.5));
  g.beginPath();
  g.ellipse(50, 34, 24 + 0.9 * wave(1.5), 24 + 0.9 * wave(1.5), 0, 0, TAU);
  ink(g, 1.4, `rgba(255,248,215,${0.7 + 0.2 * wave(1.5)})`);
  // long golden hair behind
  const hair = '#ffd77a';
  g.beginPath();
  g.moveTo(24, 92);
  g.bezierCurveTo(16, 66, 20, 30, 34, 20);
  g.bezierCurveTo(44, 12, 58, 12, 66, 20);
  g.bezierCurveTo(80, 30, 84, 66, 76, 92);
  g.closePath();
  fill(
    g,
    lin(g, 0, 20, 0, 92, [
      [0, '#f0bc4a'],
      [1, '#a8741a'],
    ]),
    1.6,
  );
  // white-and-gold robes
  torso(g, '#f4ead4');
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50 + sd * 9, 68);
    g.quadraticCurveTo(50 + sd * 4, 84, 50 + sd * 6, 101);
    ink(g, 2.4, '#e0a43a');
  }
  g.beginPath();
  g.moveTo(38, 67);
  g.quadraticCurveTo(50, 74, 62, 67);
  ink(g, 2.2, '#e0a43a');
  dress(g);
  neck(g, sk, 6);
  head(g, { skin: sk, rx: 15.5, ry: 18.5, jaw: 0, ears: false });
  brow(g, 43, 38.8, -1, { col: '#c8943a', tilt: -0.8, len: 7.5, th: 1.4, arch: 1.6 });
  brow(g, 57, 38.8, 1, { col: '#c8943a', tilt: -0.8, len: 7.5, th: 1.4, arch: 1.6 });
  const eo: EyeOpts = { iris: '#3fae7a', lid: 0.2, slant: -0.4, lash: true };
  eye(g, 43, 46.5, -1, eo, sk);
  eye(g, 57, 46.5, 1, eo, sk);
  nose(g, 50, 53, sk);
  mouth(g, 50, 58, 'smile', 7.5);
  // front hair: a centre parting with soft waves down both sides
  const lock = (sd: number): void => {
    g.moveTo(50, 22);
    g.bezierCurveTo(50 + sd * 14, 22, 50 + sd * 19, 30, 50 + sd * 18, 42);
    g.bezierCurveTo(50 + sd * 21, 54, 50 + sd * 17, 64, 50 + sd * 21, 76);
    g.bezierCurveTo(50 + sd * 14, 70, 50 + sd * 14, 58, 50 + sd * 15, 48);
    g.bezierCurveTo(50 + sd * 14, 38, 50 + sd * 9, 30, 50, 28);
    g.closePath();
  };
  hairShadow(g, { rx: 15.5, ry: 18.5, jaw: 0 }, () => {
    g.beginPath();
    lock(-1);
    lock(1);
  });
  for (const sd of [-1, 1]) {
    g.beginPath();
    lock(sd);
    fill(
      g,
      lin(g, 50, 22, 50 + sd * 20, 76, [
        [0, '#fff2c0'],
        [0.4, hair],
        [1, '#c8902a'],
      ]),
      1.6,
    );
    g.save();
    g.clip();
    shine(g, 50 + sd * 10, 34, 10, 9, sd * 0.3, 0.55);
    g.restore();
  }
  // the golden circlet with a sun gem
  g.beginPath();
  g.moveTo(34.5, 33);
  g.bezierCurveTo(42, 28.5, 58, 28.5, 65.5, 33);
  ink(g, 1.8, '#a8741a');
  g.beginPath();
  g.moveTo(34.5, 33);
  g.bezierCurveTo(42, 28.5, 58, 28.5, 65.5, 33);
  ink(g, 1, '#ffe7a0');
  glowAt(g, 50, 30, 7, 'rgba(255,255,220,0.9)', 0.75 + 0.25 * wave(2.7));
  g.beginPath();
  g.moveTo(50, 26);
  g.lineTo(52.5, 30);
  g.lineTo(50, 34);
  g.lineTo(47.5, 30);
  g.closePath();
  fill(
    g,
    lin(g, 48, 26, 52, 34, [
      [0, '#ffffff'],
      [1, '#ffb43a'],
    ]),
    1,
  );
  // her staff topped with a glowing sun
  g.beginPath();
  g.moveTo(84, 101);
  g.lineTo(86, 46);
  ink(g, 4, INK);
  g.beginPath();
  g.moveTo(84, 101);
  g.lineTo(86, 46);
  ink(g, 2.4, '#c8903a');
  glowAt(g, 86, 40, 18 * (1 + 0.1 * wave(2.9)), 'rgba(255,240,170,0.95)');
  g.save();
  g.translate(86, 40);
  g.rotate(T * 0.7);
  for (let k = 0; k < 8; k++) {
    g.rotate(TAU / 8);
    g.beginPath();
    g.moveTo(-1.6, -5);
    g.lineTo(0, -10);
    g.lineTo(1.6, -5);
    g.closePath();
    fill(g, '#ffd24a', 0.8);
  }
  g.restore();
  ellipse(g, 86, 40, 5.5, 5.5);
  fill(
    g,
    rad(
      g,
      86,
      40,
      5.5,
      [
        [0, '#ffffff'],
        [0.5, '#fff0a0'],
        [1, '#f0a020'],
      ],
      84.5,
      38.5,
      0,
    ),
    1.2,
  );
  const tw = bump(cyc(3.9, 1.5), 0, 0.18);
  if (tw > 0) twinkle(g, 88, 38, 5 * tw);
  hand(g, 85.5, 70, sk, 0.9);
}

function oren(g: G): void {
  const sk = SKIN.deep;
  // shirt sleeves rolled, leather apron with brass buckles
  torso(g, '#d8c8a8', 2);
  g.beginPath();
  g.moveTo(32, 101);
  g.lineTo(34, 72);
  g.quadraticCurveTo(50, 78, 66, 72);
  g.lineTo(68, 101);
  g.closePath();
  fill(
    g,
    lin(g, 34, 72, 68, 101, [
      [0, '#a8683a'],
      [1, '#5a3218'],
    ]),
    1.5,
  );
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50 + sd * 15, 72);
    g.lineTo(50 + sd * 22, 64);
    ink(g, 2.6, INK);
    g.beginPath();
    g.moveTo(50 + sd * 15, 72);
    g.lineTo(50 + sd * 22, 64);
    ink(g, 1.4, '#7a4a24');
    g.beginPath();
    g.rect(50 + sd * 15 - 2, 72, 4, 3.4);
    fill(g, '#e8b64a', 0.9);
  }
  // a brass gear badge, slowly turning
  g.save();
  g.translate(50, 88);
  g.rotate(T * 0.9);
  g.beginPath();
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    const r = k % 2 ? 4.2 : 5.6;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  fill(g, metal(g, -5, -5, 5, 5, '#e0a84a'), 1.1);
  ellipse(g, 0, 0, 1.8, 1.8);
  fill(g, '#5a3218', 0.6);
  g.restore();
  dress(g);
  neck(g, sk, 7.5);
  head(g, { skin: sk, rx: 16.5, ry: 18.5, jaw: 0.6 });
  // soot smudges and stubble
  g.fillStyle = 'rgba(40,25,20,0.35)';
  ellipse(g, 60, 52, 3.2, 1.6, -0.3);
  g.fill();
  ellipse(g, 38, 40, 2, 1, 0.4);
  g.fill();
  g.fillStyle = 'rgba(40,25,20,0.18)';
  g.beginPath();
  g.moveTo(37, 52);
  g.quadraticCurveTo(40, 64, 50, 64.5);
  g.quadraticCurveTo(60, 64, 63, 52);
  g.quadraticCurveTo(58, 61, 50, 61);
  g.quadraticCurveTo(42, 61, 37, 52);
  g.fill();
  brow(g, 42.5, 39.5, -1, { col: '#2a1a12', tilt: -0.4, len: 8.5, th: 2.2, arch: 1.6 });
  brow(g, 57.5, 39.5, 1, { col: '#2a1a12', tilt: -0.4, len: 8.5, th: 2.2, arch: 1.6 });
  const eo: EyeOpts = { iris: '#8a5a2a', lid: 0.1, size: 0.95 };
  eye(g, 42.5, 46.5, -1, eo, sk);
  eye(g, 57.5, 46.5, 1, eo, sk);
  nose(g, 50, 53, sk, 0.3);
  mouth(g, 50, 58, 'grin', 8.5);
  // messy dark hair
  const fringe = (): void => {
    g.beginPath();
    g.moveTo(33, 42);
    g.bezierCurveTo(28, 30, 34, 16, 46, 16);
    g.lineTo(44, 12);
    g.lineTo(52, 15);
    g.lineTo(55, 10);
    g.lineTo(58, 16);
    g.bezierCurveTo(68, 18, 72, 30, 67, 42);
    g.bezierCurveTo(65, 34, 60, 30, 54, 30);
    g.bezierCurveTo(48, 33, 40, 32, 37, 30);
    g.bezierCurveTo(35, 34, 34, 38, 33, 42);
    g.closePath();
  };
  hairShadow(g, { rx: 16.5, ry: 18.5, jaw: 0.6 }, fringe);
  fringe();
  fill(
    g,
    lin(g, 30, 10, 70, 42, [
      [0, '#5a4234'],
      [0.5, '#2e2018'],
      [1, '#160e0a'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  shine(g, 50, 28, 14, 9, -0.2, 0.3);
  g.restore();
  // brass goggles pushed up, lenses glowing
  g.beginPath();
  g.moveTo(32.5, 33);
  g.bezierCurveTo(42, 28, 58, 28, 67.5, 33);
  g.lineTo(67.8, 36.5);
  g.bezierCurveTo(58, 31.5, 42, 31.5, 32.2, 36.5);
  g.closePath();
  fill(g, '#3a2a20', 1.1);
  for (const sd of [-1, 1]) {
    const x = 50 + sd * 7.5;
    ellipse(g, x, 31, 6, 5.2);
    fill(g, metal(g, x - 6, 26, x + 6, 36, '#e0a84a'), 1.4);
    ellipse(g, x, 31, 4.1, 3.4);
    fill(
      g,
      rad(
        g,
        x,
        31,
        4.2,
        [
          [0, '#e0ffff'],
          [0.5, '#5ae0ff'],
          [1, '#0a6a8a'],
        ],
        x - 1,
        30,
        0,
      ),
      1,
    );
    glowAt(g, x, 31, 7 + wave(3.3), 'rgba(110,230,255,0.5)', 0.65 + 0.35 * wave(3.3));
    g.fillStyle = 'rgba(255,255,255,0.8)';
    ellipse(g, x - 1.4, 29.8, 1.2, 0.8, -0.4);
    g.fill();
  }
  // a light sweeping across both lenses now and then
  const su = cyc(4.6, 2);
  if (su < 0.25) {
    const sx = 39 + (su / 0.25) * 22;
    for (const sd of [-1, 1]) {
      g.save();
      ellipse(g, 50 + sd * 7.5, 31, 4.1, 3.4);
      g.clip();
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.translate(sx, 31);
      g.rotate(0.45);
      g.fillRect(-1.2, -6, 2.4, 12);
      g.restore();
    }
  }
  // a big wrench over his shoulder
  g.save();
  g.translate(18, 74);
  g.rotate(-0.55 + 0.05 * wave(2.1));
  g.beginPath();
  g.rect(-2.8, -6, 5.6, 40);
  fill(g, metal(g, -3, 0, 3, 0, '#b8c2cc'), 1.4);
  g.beginPath();
  g.moveTo(-7, -6);
  g.lineTo(-7, -16);
  g.lineTo(-3, -18);
  g.lineTo(-3, -11);
  g.lineTo(3, -11);
  g.lineTo(3, -18);
  g.lineTo(7, -16);
  g.lineTo(7, -6);
  g.closePath();
  fill(g, metal(g, -7, -18, 7, -6, '#c8d2dc'), 1.4);
  g.restore();
  hand(g, 22, 82, sk, 1);
}

function dax(g: G): void {
  const sk = SKIN.warm;
  // grey work shirt, braces and a tool belt
  torso(g, '#5a6a7a', 3);
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50 + sd * 12, 70);
    g.lineTo(50 + sd * 14, 101);
    ink(g, 4, INK);
    g.beginPath();
    g.moveTo(50 + sd * 12, 70);
    g.lineTo(50 + sd * 14, 101);
    ink(g, 2.6, '#a8541e');
    rivet(g, 50 + sd * 12.6, 80, 1.2);
  }
  dress(g);
  neck(g, sk, 8);
  head(g, { skin: sk, rx: 17.5, ry: 18, jaw: 0.8, cy: 44 });
  brow(g, 42, 38.5, -1, { col: '#c26a2a', tilt: -0.6, len: 10, th: 3, arch: 1.6 });
  brow(g, 58, 38.5, 1, { col: '#c26a2a', tilt: -0.6, len: 10, th: 3, arch: 1.6 });
  const eo: EyeOpts = { iris: '#3a7ab8', lid: 0.08, size: 0.88 };
  eye(g, 42.5, 45.5, -1, eo, sk);
  eye(g, 57.5, 45.5, 1, eo, sk);
  // the great braided copper beard
  const beard = '#d2742e';
  g.beginPath();
  g.moveTo(32.5, 46);
  g.bezierCurveTo(30, 64, 36, 82, 50, 92);
  g.bezierCurveTo(64, 82, 70, 64, 67.5, 46);
  g.bezierCurveTo(64, 54, 58, 56, 50, 56);
  g.bezierCurveTo(42, 56, 36, 54, 32.5, 46);
  g.closePath();
  fill(
    g,
    lin(g, 0, 46, 0, 92, [
      [0, '#e88a3e'],
      [0.6, beard],
      [1, '#8a3e12'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(255,220,170,0.3)';
  g.lineWidth = 0.8;
  for (let k = 0; k < 10; k++) {
    g.beginPath();
    g.moveTo(36 + k * 3, 60);
    g.quadraticCurveTo(37 + k * 3, 72, 42 + k * 1.6, 86);
    g.stroke();
  }
  g.restore();
  for (const y of [80, 86]) {
    g.beginPath();
    g.rect(46.5, y, 7, 2.6);
    fill(g, metal(g, 46, y, 54, y + 3, '#c8d2dc'), 0.8);
  }
  mouth(g, 50, 58, 'laugh', 9);
  // moustache
  g.beginPath();
  g.moveTo(37, 58);
  g.bezierCurveTo(40, 52, 47, 53, 50, 55);
  g.bezierCurveTo(53, 53, 60, 52, 63, 58);
  g.bezierCurveTo(58, 57, 54, 57.5, 50, 57.4);
  g.bezierCurveTo(46, 57.5, 42, 57, 37, 58);
  g.closePath();
  fill(
    g,
    lin(g, 0, 52, 0, 58, [
      [0, '#f0964a'],
      [1, '#b85a1e'],
    ]),
    1.2,
  );
  nose(g, 50, 51.5, sk, 1.6);
  // a riveted copper builder's cap with a lamp
  const cap = (): void => {
    g.beginPath();
    g.moveTo(30, 38);
    g.bezierCurveTo(30, 20, 40, 14, 50, 14);
    g.bezierCurveTo(60, 14, 70, 20, 70, 38);
    g.closePath();
  };
  hairShadow(g, { rx: 17.5, ry: 18, jaw: 0.8, cy: 44 }, cap);
  cap();
  fill(g, metal(g, 30, 14, 70, 38, '#e0a050'), 1.6);
  g.beginPath();
  g.moveTo(26, 38.5);
  g.quadraticCurveTo(50, 33, 74, 38.5);
  g.lineTo(74, 41.5);
  g.quadraticCurveTo(50, 36, 26, 41.5);
  g.closePath();
  fill(g, metal(g, 26, 34, 74, 42, '#c8803a'), 1.4);
  for (const x of [36, 43, 57, 64]) rivet(g, x, 32 - Math.abs(x - 50) * 0.08, 0.9);
  g.save();
  g.beginPath();
  g.moveTo(30, 38);
  g.bezierCurveTo(30, 20, 40, 14, 50, 14);
  g.bezierCurveTo(60, 14, 70, 20, 70, 38);
  g.closePath();
  g.clip();
  shine(g, 50, 28, 15, 11, -0.2, 0.5);
  g.restore();
  glowAt(g, 50, 22, 9 * (1 + 0.15 * wave(2.6)), 'rgba(255,245,200,0.8)', 0.75 + 0.25 * wave(2.6));
  ellipse(g, 50, 22, 4.2, 3.6);
  fill(
    g,
    rad(
      g,
      50,
      22,
      4.2,
      [
        [0, '#ffffff'],
        [0.6, '#fff2b0'],
        [1, '#d8a040'],
      ],
      49,
      21,
      0,
    ),
    1.2,
  );
  // the hammer, raised: every couple of seconds he lifts it and gives it a tap
  const hu = cyc(2.6, 1.5);
  const lift = hu < 0.3 ? Math.sin((hu / 0.3) * Math.PI * 0.5) : hu < 0.4 ? 1 - (hu - 0.3) / 0.1 : 0;
  g.save();
  g.translate(84, 66);
  g.rotate(0.35);
  // swung about his grip
  g.translate(0, 6);
  g.rotate(-0.34 * lift + (hu > 0.4 && hu < 0.47 ? 0.05 : 0));
  g.translate(0, -6);
  g.beginPath();
  g.rect(-2.4, -10, 4.8, 44);
  fill(
    g,
    lin(g, -2.4, 0, 2.4, 0, [
      [0, '#c88a4a'],
      [1, '#6a3e1a'],
    ]),
    1.3,
  );
  g.beginPath();
  g.rect(-10, -20, 20, 11);
  fill(g, metal(g, -10, -20, 10, -9, '#9aa6b4'), 1.5);
  g.restore();
  hand(g, 82, 74, sk, 1);
}

const PAINT: Record<HeroId, (g: G) => void> = {
  sera,
  kaia,
  bram,
  nika,
  lyra,
  oren,
  dax,
  kenji,
  solenne,
  torvin,
  zara,
  ivy,
  pip,
  hal,
  finn,
};

/** Each hero's backdrop: inner and outer colour, motif, and the fan of rays (SSR). */
const BACK: Record<HeroId, [string, string, Motif, boolean]> = {
  sera: ['#ff7a3a', '#3a0b06', 'embers', true],
  kaia: ['#9a6cf0', '#140830', 'storm', true],
  bram: ['#5a94e8', '#0b1a34', 'steel', false],
  nika: ['#4ad0a8', '#06241f', 'snow', false],
  lyra: ['#ffc85a', '#3a2606', 'light', false],
  oren: ['#d89a5a', '#20130a', 'sparks', false],
  dax: ['#7f9ab4', '#111a24', 'dust', false],
  kenji: ['#e0484a', '#2a060c', 'embers', true],
  solenne: ['#ff9a3a', '#3a1006', 'light', true],
  torvin: ['#8ab0cc', '#0e1c2a', 'snow', false],
  zara: ['#6ad86a', '#0c2410', 'sparks', false],
  ivy: ['#7ad05a', '#0c2a10', 'dust', false],
  pip: ['#f0945a', '#2e1408', 'embers', false],
  hal: ['#c8784a', '#1e1008', 'dust', false],
  finn: ['#5ac0f0', '#0a2236', 'snow', false],
};

/** The figure is drawn a little larger than the frame, cropped at the chest (a chunky bust). */
const ZOOM = 1.07;

/** Each hero's offset into the idle loop, so they blink and breathe out of step. */
const PHASE: Record<HeroId, number> = {
  sera: 0.3,
  kaia: 1.5,
  bram: 2.6,
  nika: 0.9,
  lyra: 2.1,
  oren: 3.1,
  dax: 1.2,
  kenji: 0.6,
  solenne: 1.8,
  torvin: 2.9,
  zara: 0.15,
  ivy: 2.4,
  pip: 1.0,
  hal: 3.4,
  finn: 1.35,
};

/**
 * An alternate outfit for a hero's bust (see `hero-costumes.ts`). Everything the hero's own painter
 * draws goes through `recolor` (hair, outfit, props, effects); `dress` paints a new outfit over the
 * old one before the head goes on, and `behind` / `front` add pieces under and over the figure.
 * The layers draw with their own colours (not recoloured).
 */
export interface BustCostume {
  recolor?: (css: string) => string;
  /** Backdrop override: inner and outer colour, motif and rays (drawn without the recolour). */
  back?: [string, string, Motif, boolean];
  behind?: (g: G) => void;
  dress?: (g: G) => void;
  front?: (g: G) => void;
}

/** The costume being painted and the real (not recolouring) context, for `dress`. */
let COS: BustCostume | null = null;
let RAW: G | null = null;

/** The costume's outfit, painted by each hero's painter over its own before the head goes on. */
function dress(_g: G): void {
  if (COS?.dress && RAW) COS.dress(RAW);
}

/**
 * Set up the idle loop for a bust painted outside this file (the Chief's outfits): `t` seconds in,
 * `phase` keeping it out of step, `rimCol` the backdrop's light on its edges. Call `endBust` after.
 */
export function beginBust(t: number, phase: number, rimCol: string): void {
  T = Math.max(0, t);
  shut = T ? blinkAt(T, phase) : 0;
  glance = T ? glanceAt(T, phase * 1.7) : 0;
  flash = T ? flashAt(T) : 0;
  rim = rimCol;
}

export function endBust(): void {
  T = 0;
  shut = 0;
  glance = 0;
  flash = 0;
}

/** Seconds into the loop and this frame's lightning flash (0 … 1), for busts painted elsewhere. */
export const bustTime = (): number => T;
export const bustFlash = (): number => flash;

/**
 * Paint hero `id`'s bust into the current 100×100 space of `g`, `t` seconds into its idle loop:
 * breathing, blinking, a glance now and then, the backdrop drifting (embers, storm, snow, motes,
 * sparks, glints) and the hero's own effects. `t` = 0 is the still pose. `costume` dresses the
 * hero in an alternate outfit.
 */
export function paintHeroBust(g: G, id: HeroId, t = 0, costume?: BustCostume | null): void {
  const ph = PHASE[id];
  const [a, b, m, rays] = costume?.back ?? BACK[id];
  beginBust(t, ph, shade(a, 0.45));
  const p = costume?.recolor ? recolorCtx(g, costume.recolor) : g;
  COS = costume ?? null;
  RAW = g;
  g.save();
  background(costume?.back ? g : p, a, b, m, rays);
  // breathing: the bust swells from the bottom edge, so the head rises more than the shoulders
  const br = T ? wave(1.9, ph) : 0;
  g.translate(50, 108);
  g.scale(ZOOM * (1 + 0.006 * br), ZOOM * (1 + 0.016 * br));
  g.translate(-50, -108);
  costume?.behind?.(g);
  PAINT[id](p);
  costume?.front?.(g);
  g.restore();
  if (m === 'storm' && flash > 0) {
    // the strike lights up the hero too
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = `rgba(190,170,255,${0.14 * flash})`;
    g.fillRect(0, 0, 100, 100);
    g.restore();
  }
  COS = null;
  RAW = null;
  endBust();
}

// ------------------------------------------------------------------ survivors

/** What a survivor looks like comes from their name (stable), their city colour and trait. */
export interface SurvivorLook {
  name: string;
  /** Their colour in the city: hat, hood or earmuffs, and the scarf. */
  col: string;
  trait: string;
  sick?: boolean;
}

/** FNV-1a: the same name always gives the same face. */
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** `a` blended toward `b` by `k` (both #rrggbb), as #rrggbb. */
function mixHex(a: string, b: string, k: number): string {
  const p = (h: string) => {
    const n = parseInt(h.slice(1, 7), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const x = p(a);
  const y = p(b);
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + ((y[i] ?? v) - v) * k)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

const SURV_SKIN = [SKIN.fair, SKIN.warm, SKIN.tan, SKIN.deep, '#c98a62', '#f0c4a0'] as const;
const SURV_HAIR = ['#2a1d18', '#4a2e1c', '#7a4a2a', '#b8541e', '#e0b860', '#d8d4cc', '#1c1c24'] as const;
const SURV_IRIS = ['#4a8ae0', '#3fae7a', '#8a5a2a', '#5a3a22', '#6a8aa8', '#2e9a9a'] as const;
type Hat = 'beanie' | 'ushanka' | 'hood' | 'muffs';
const SURV_HAT: readonly Hat[] = ['beanie', 'ushanka', 'hood', 'muffs'];
const MOUTH_OF: Record<string, MouthKind> = {
  Cheerful: 'laugh',
  Strong: 'grin',
  Swift: 'smile',
  Frugal: 'smirk',
  Hardy: 'set',
};

/**
 * A survivor's round avatar: a villager bundled up against the cold, their face, hair, hat and
 * scarf picked from their name and city colour, their look from their trait (a laugh when
 * Cheerful, a grin when Strong…), pale and worried when sick. It idles like the heroes.
 */
export function paintSurvivorBust(g: G, o: SurvivorLook, t = 0): void {
  T = Math.max(0, t);
  const h = hashStr(o.name);
  const pick = <X>(arr: readonly X[], shift: number): X => arr[(h >>> shift) % arr.length] as X;
  const ph = (h % 997) / 240;
  shut = T ? blinkAt(T, ph) : 0;
  glance = T ? glanceAt(T, ph * 1.3) : 0;
  flash = 0;
  const col = /^#[0-9a-f]{6}$/i.test(o.col) ? o.col : '#7fb8e6';
  const skin = o.sick ? mixHex(pick(SURV_SKIN, 0), '#c8dcb8', 0.4) : pick(SURV_SKIN, 0);
  const hair = pick(SURV_HAIR, 3);
  const iris = pick(SURV_IRIS, 6);
  const hat = pick(SURV_HAT, 9);
  const long = (h >>> 12) % 2 === 0;
  const beard = !long && (h >>> 14) % 3 === 0;
  const freckles = (h >>> 16) % 3 === 0;
  const jaw = ((h >>> 18) % 5) / 5;
  const scarf = mixHex(col, '#ffffff', 0.15);
  const coat = mixHex(col, '#1c2430', 0.55);
  g.save();
  // a soft backdrop in their colour, snow drifting past
  g.fillStyle = rad(g, 50, 40, 72, [
    [0, mixHex(col, '#ffffff', 0.55)],
    [0.6, mixHex(col, '#ffffff', 0.15)],
    [1, mixHex(col, '#0b1a28', 0.45)],
  ]);
  g.fillRect(0, 0, 100, 100);
  const r = rnd(h % 100000);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  for (let k = 0; k < 9; k++) {
    const x = r() * 100 + 2 * wave(0.8, k);
    const y = ((((r() * 100 + T * (4 + (k % 3) * 2)) % 104) + 104) % 104) - 2;
    ellipse(g, x, y, 0.8 + r() * 0.8, 0.8 + r() * 0.8);
    g.fill();
  }
  rim = mixHex(col, '#ffffff', 0.6);
  const br = T ? wave(1.9, ph) : 0;
  // a close-up: the face fills the round frame (y 44 lands at 52), breathing from below
  const Z = 1.45;
  g.translate(50, 52 + 68 * Z);
  g.scale(Z * (1 + 0.006 * br), Z * (1 + 0.018 * br));
  g.translate(-50, -112);

  const headO = { rx: 16.5, ry: 18.5, jaw };
  // hood or long hair behind the head
  if (hat === 'hood') {
    g.beginPath();
    g.moveTo(24, 78);
    g.bezierCurveTo(16, 52, 20, 20, 50, 16);
    g.bezierCurveTo(80, 20, 84, 52, 76, 78);
    g.closePath();
    fill(
      g,
      lin(g, 20, 16, 80, 78, [
        [0, mixHex(col, '#ffffff', 0.2)],
        [1, mixHex(col, '#0b1a28', 0.35)],
      ]),
      1.6,
    );
  } else if (long) {
    g.beginPath();
    g.moveTo(29, 72);
    g.bezierCurveTo(24, 54, 26, 30, 36, 22);
    g.bezierCurveTo(46, 15, 56, 15, 64, 22);
    g.bezierCurveTo(74, 30, 76, 54, 71, 72);
    g.closePath();
    fill(g, shade(hair, -0.2), 1.5);
  }
  // a padded parka, a scarf wound twice
  torso(g, coat, 3);
  g.beginPath();
  g.moveTo(50, 74);
  g.lineTo(50, 101);
  ink(g, 1.2, 'rgba(0,0,0,0.35)');
  neck(g, skin, 7);
  const scarfP = (): void => {
    g.beginPath();
    g.moveTo(33, 66);
    g.bezierCurveTo(40, 72, 60, 72, 67, 66);
    g.lineTo(69, 75);
    g.bezierCurveTo(60, 82, 40, 82, 31, 75);
    g.closePath();
  };
  scarfP();
  fill(
    g,
    lin(g, 31, 66, 69, 82, [
      [0, mixHex(scarf, '#ffffff', 0.25)],
      [1, mixHex(scarf, '#1c2430', 0.3)],
    ]),
    1.4,
  );
  g.save();
  scarfP();
  g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = 1.6;
  for (const x of [38, 46, 54, 62]) {
    g.beginPath();
    g.moveTo(x, 64);
    g.lineTo(x - 2, 84);
    g.stroke();
  }
  g.restore();
  // the tail of the scarf
  g.beginPath();
  g.moveTo(56, 76);
  g.lineTo(60, 96);
  g.lineTo(66, 95);
  g.lineTo(63, 74);
  g.closePath();
  fill(g, mixHex(scarf, '#1c2430', 0.15), 1.3);

  head(g, { ...headO, skin, ears: hat === 'beanie' || hat === 'muffs' ? true : false });
  // cold cheeks and nose
  g.fillStyle = o.sick ? 'rgba(160,200,150,0.25)' : 'rgba(255,90,90,0.25)';
  for (const sd of [-1, 1]) {
    ellipse(g, 50 + sd * 9.5, 51, 3.6, 2.4);
    g.fill();
  }
  if (freckles) {
    g.fillStyle = 'rgba(170,90,50,0.5)';
    for (const [x, y] of [
      [41, 50.5],
      [43.5, 52],
      [59, 50.5],
      [56.5, 52],
    ] as const) {
      ellipse(g, x, y, 0.5, 0.5);
      g.fill();
    }
  }
  const worried = o.sick ? -1 : 0;
  brow(g, 43, 38.5, -1, { col: shade(hair, -0.1), tilt: worried || 0.2, len: 7.5, th: 2 });
  brow(g, 57, 38.5, 1, { col: shade(hair, -0.1), tilt: worried || 0.2, len: 7.5, th: 2 });
  const eo: EyeOpts = { iris, lid: o.sick ? 0.42 : 0.14, size: 0.95, lash: long };
  eye(g, 43, 46, -1, eo, skin);
  eye(g, 57, 46, 1, eo, skin);
  nose(g, 50, 52.5, skin, (h >>> 20) % 3 === 0 ? 0.4 : 0);
  if (beard) {
    g.beginPath();
    g.moveTo(34, 48);
    g.bezierCurveTo(34, 60, 39, 66, 50, 68);
    g.bezierCurveTo(61, 66, 66, 60, 66, 48);
    g.bezierCurveTo(63, 55, 58, 56, 50, 56);
    g.bezierCurveTo(42, 56, 37, 55, 34, 48);
    g.closePath();
    fill(
      g,
      lin(g, 0, 48, 0, 68, [
        [0, shade(hair, 0.15)],
        [1, shade(hair, -0.25)],
      ]),
      1.4,
    );
  }
  mouth(g, 50, 58, o.sick ? 'set' : (MOUTH_OF[o.trait] ?? 'smile'), 7);

  // hair under the hat: a fringe, and long locks down the sides
  const fringe = (): void => {
    g.beginPath();
    g.moveTo(33, 44);
    g.bezierCurveTo(31, 32, 38, 26, 50, 26);
    g.bezierCurveTo(62, 26, 69, 32, 67, 44);
    g.lineTo(64, 37);
    g.lineTo(60, 40);
    g.lineTo(57, 34);
    g.lineTo(52, 38);
    g.lineTo(48, 33.5);
    g.lineTo(43, 38.5);
    g.lineTo(40, 34.5);
    g.lineTo(36, 40);
    g.closePath();
  };
  if (hat !== 'hood') {
    hairShadow(g, headO, fringe);
    fringe();
    fill(
      g,
      lin(g, 30, 26, 68, 44, [
        [0, shade(hair, 0.3)],
        [1, shade(hair, -0.2)],
      ]),
      1.5,
    );
    if (long)
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(50 + sd * 15.5, 38);
        g.bezierCurveTo(50 + sd * 19, 50, 50 + sd * 20, 60, 50 + sd * 17, 70);
        g.bezierCurveTo(50 + sd * 14.5, 62, 50 + sd * 14, 54, 50 + sd * 14, 44);
        g.closePath();
        fill(
          g,
          lin(g, 0, 38, 0, 70, [
            [0, hair],
            [1, shade(hair, -0.3)],
          ]),
          1.3,
        );
      }
  } else {
    g.save();
    headPath(g, 50, 44, 16.5, 18.5, jaw);
    g.clip();
    fringe();
    fill(g, shade(hair, 0.1), 1.3);
    g.restore();
  }

  // the headwear, in their colour
  const knit = lin(g, 30, 10, 70, 40, [
    [0, mixHex(col, '#ffffff', 0.35)],
    [0.5, col],
    [1, mixHex(col, '#1c2430', 0.35)],
  ]);
  if (hat === 'beanie' || hat === 'ushanka') {
    const dome = (): void => {
      g.beginPath();
      g.moveTo(31.5, 36);
      g.bezierCurveTo(30.5, 18, 41, 11.5, 50, 11.5);
      g.bezierCurveTo(59, 11.5, 69.5, 18, 68.5, 36);
      g.closePath();
    };
    hairShadow(g, headO, dome);
    dome();
    fill(g, knit, 1.6);
    g.save();
    dome();
    g.clip();
    shine(g, 50, 26, 14, 11, -0.2, 0.4);
    if (hat === 'beanie') {
      g.strokeStyle = 'rgba(0,0,0,0.16)';
      g.lineWidth = 0.9;
      for (let x = 34; x <= 66; x += 4) {
        g.beginPath();
        g.moveTo(x, 36);
        g.quadraticCurveTo(50 + (x - 50) * 0.6, 20, 50 + (x - 50) * 0.2, 12);
        g.stroke();
      }
    }
    g.restore();
    if (hat === 'beanie') {
      // folded cuff and a bobbing pompom
      g.beginPath();
      g.moveTo(30.5, 31);
      g.quadraticCurveTo(50, 26, 69.5, 31);
      g.lineTo(69.5, 37.5);
      g.quadraticCurveTo(50, 32.5, 30.5, 37.5);
      g.closePath();
      fill(g, mixHex(col, '#ffffff', 0.2), 1.4);
      const bob = T ? 0.8 * wave(3.2, ph) : 0;
      ellipse(g, 50 + bob * 0.4, 10 - Math.abs(bob) * 0.3, 5.6, 5.4);
      fill(
        g,
        rad(
          g,
          50,
          10,
          6,
          [
            [0, '#ffffff'],
            [1, mixHex(col, '#ffffff', 0.5)],
          ],
          48.5,
          8.5,
          0,
        ),
        1.3,
      );
    } else {
      // fur front and earflaps
      const fur = '#efe2c8';
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(50 + sd * 18.5, 32);
        g.bezierCurveTo(50 + sd * 21, 40, 50 + sd * 21, 52, 50 + sd * 18, 58);
        g.bezierCurveTo(50 + sd * 15, 58, 50 + sd * 14, 50, 50 + sd * 15, 36);
        g.closePath();
        fill(g, knit, 1.4);
        g.beginPath();
        g.moveTo(50 + sd * 20.2, 50);
        g.bezierCurveTo(50 + sd * 20.5, 54, 50 + sd * 19.5, 57, 50 + sd * 18, 58);
        g.bezierCurveTo(50 + sd * 15.5, 58, 50 + sd * 14.6, 55, 50 + sd * 14.6, 51);
        g.closePath();
        fill(g, fur, 1.1);
      }
      g.beginPath();
      g.moveTo(30, 30.5);
      g.quadraticCurveTo(50, 22.5, 70, 30.5);
      g.lineTo(70.5, 37);
      g.quadraticCurveTo(50, 30, 29.5, 37);
      g.closePath();
      fill(
        g,
        lin(g, 0, 24, 0, 37, [
          [0, '#fff8ea'],
          [1, '#cdb89a'],
        ]),
        1.4,
      );
    }
  } else if (hat === 'hood') {
    // the hood's fur trim around the face
    g.beginPath();
    g.ellipse(50, 45, 19.5, 23, 0, 0, TAU);
    g.lineWidth = 7;
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = 5.2;
    g.strokeStyle = '#efe6d6';
    g.stroke();
    g.strokeStyle = 'rgba(150,130,110,0.55)';
    g.lineWidth = 0.7;
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * TAU;
      g.beginPath();
      g.moveTo(50 + Math.cos(a) * 17.8, 45 + Math.sin(a) * 21.2);
      g.lineTo(50 + Math.cos(a) * 21, 45 + Math.sin(a) * 24.6);
      g.stroke();
    }
  } else {
    // earmuffs on a band
    g.beginPath();
    g.moveTo(33.5, 42);
    g.bezierCurveTo(31, 18, 69, 18, 66.5, 42);
    ink(g, 4, INK);
    g.beginPath();
    g.moveTo(33.5, 42);
    g.bezierCurveTo(31, 18, 69, 18, 66.5, 42);
    ink(g, 2.4, mixHex(col, '#1c2430', 0.2));
    for (const sd of [-1, 1]) {
      ellipse(g, 50 + sd * 17.5, 46, 5.4, 6.2);
      fill(
        g,
        rad(
          g,
          50 + sd * 17.5,
          46,
          6.4,
          [
            [0, mixHex(col, '#ffffff', 0.6)],
            [1, col],
          ],
          50 + sd * 16.5,
          44.5,
          0,
        ),
        1.4,
      );
    }
  }
  if (o.sick) {
    // a cold sweat
    g.beginPath();
    g.moveTo(63.5, 33);
    g.quadraticCurveTo(66, 37, 63.5, 38.5);
    g.quadraticCurveTo(61, 37, 63.5, 33);
    fill(g, '#9fd8ff', 0.9);
  }
  g.restore();
  T = 0;
  shut = 0;
  glance = 0;
}
