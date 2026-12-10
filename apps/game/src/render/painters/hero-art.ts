/**
 * Hero busts: the frame every portrait is painted in — a themed background (rarity glow, embers /
 * storm / snow / light / sparks / dust), the idle loop (breathing, blinks, glances, lightning) and
 * the outfit recolour — plus the shared paint helpers. The heroes themselves are anime-style
 * painters in `hero-anime-*.ts` (built from `anime-kit.ts`); the Chief's outfits and the survivors
 * reuse the older helpers here. Everything is painted in a 100×100 logical space.
 */
import { animePainter } from './hero-anime';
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

/** `dress` for painters in other files: call it after the clothing, before the neck and head. */
export const bustDress = (g: G): void => dress(g);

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
/** This frame's blink (0 open … 1 shut) and sideways glance (−1 … 1), for painters elsewhere. */
export const bustBlink = (): number => shut;
export const bustGlance = (): number => glance;
/** This bust's rim-light colour (the backdrop's light), for painters elsewhere. */
export const bustRim = (): string => rim;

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
  animePainter(id)(p);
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
