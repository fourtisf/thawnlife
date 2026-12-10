/**
 * Fighters: heroes, troops (Shieldwall infantry, Lancer cavalry, Crossbows) and frost beasts with
 * their packs, in a cartoon style with dark outlines, plus the battlefield behind them. The
 * battle stage, the War Camp's cards and yard, and the recruits marching on the city map all
 * draw with them. Each figure painter draws one figure standing at (0, 0) and facing +x, in its
 * own units (a hero is about 76 tall); the caller scales, mirrors and places it.
 */
import { GAME_DATA } from '@thawline/content';
import type { Ctx2D } from '../ctx';
import { outfitAura, outfitSparks } from './outfit-fx';

const TAU = Math.PI * 2;
const INK = 'rgba(12,18,30,0.9)';
const SKIN = '#f2c9a0';
const SKIN_D = '#d6a47c';

/** A leader's colours (heroes: their data; the troops they lead wear them too). */
export interface Kit {
  col: string;
  col2: string;
  hair: string;
  proj: string;
  /** The hero outfit worn (its aura, particles and headwear); none for their own clothes. */
  skin?: string;
}

/** How a figure stands this frame. */
export interface Pose {
  /** Stage time (s), for the idle loops. */
  t: number;
  /** Attack progress 0..1, or -1 when not attacking. */
  p: number;
  /** Marching in (the cavalry gallops). */
  walk: boolean;
  /** Cheering the win. */
  cheer: boolean;
  /** Phase offset, so a squad does not move in lockstep. */
  ph: number;
}

export const ease = (v: number): number => v * v * (3 - 2 * v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const shades = new Map<string, string>();
/** `hex` (#rrggbb) toward black (k < 0) or white (k > 0). */
export function shade(hex: string, k: number): string {
  const key = hex + k;
  const hit = shades.get(key);
  if (hit) return hit;
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k),
  );
  const v = `rgb(${ch[0]},${ch[1]},${ch[2]})`;
  shades.set(key, v);
  return v;
}

export function rr(g: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function outline(g: Ctx2D, w = 1.5): void {
  g.strokeStyle = INK;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.stroke();
}

function fillOut(g: Ctx2D, col: string, w = 1.5): void {
  g.fillStyle = col;
  g.fill();
  outline(g, w);
}

/** A limb or pole: a thick line with a dark outline. */
function seg(g: Ctx2D, w: number, col: string, x0: number, y0: number, x1: number, y1: number): void {
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = w + 2.2;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}

/** A bent limb (hip-knee-foot), outlined. */
function seg2(
  g: Ctx2D,
  w: number,
  col: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): void {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = w + 2.2;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}

function boot(g: Ctx2D, x: number, y: number, s = 1): void {
  rr(g, x - 3.2 * s, y - 2 * s, 7.4 * s, 4.4 * s, 1.8 * s);
  fillOut(g, '#262a33', 1.2);
}

function dot(g: Ctx2D, x: number, y: number, r: number, col: string): void {
  g.fillStyle = col;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

/** A soft round glow fading out from (x, y): `rgb` as "r,g,b", `a` its brightness at the centre. */
function softGlow(g: Ctx2D, x: number, y: number, r: number, rgb: string, a: number): void {
  const gl = g.createRadialGradient(x, y, 0, x, y, r);
  gl.addColorStop(0, `rgba(${rgb},${a})`);
  gl.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gl;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

/**
 * Armour by troop tier: Recruit leather, Veteran iron, Elite steel, Champion gold, Warlord
 * blackened steel with crimson, Legend frost crystal.
 */
const METAL = [
  { a: '#8a6a48', b: '#5b432c', hi: '#d4b48a' },
  { a: '#8f9aa6', b: '#5d6873', hi: '#d5dde6' },
  { a: '#bcd0e2', b: '#7b94ab', hi: '#f2f8ff' },
  { a: '#ffd36b', b: '#b8822a', hi: '#fff4c8' },
  { a: '#4b5266', b: '#b3262e', hi: '#ff9a7a' },
  { a: '#a8ecff', b: '#3d93cc', hi: '#f4feff' },
] as const;
/** The highest tier the painters draw (later tiers keep its look). */
export const TOP_TIER = METAL.length - 1;
const tierOf = (tier: number): number => Math.max(0, Math.min(TOP_TIER, Math.floor(tier) || 0));
const metal = (tier: number) => METAL[tierOf(tier)]!;
/** The gem on Warlord and Legend gear. */
const GEM_OF = ['', '', '', '', '#ff4a3a', '#7fe0ff'] as const;

/** The weapon arm's angle through an attack (0 = forward, negative = up). */
export function armAngle(p: number, melee: boolean): number {
  if (p < 0) return 0.9;
  if (melee) {
    if (p < 0.4) return 0.9 - ease(p / 0.4) * 3.1; // wind up over the head
    if (p < 0.55) return -2.2 + ease((p - 0.4) / 0.15) * 3.3; // strike
    return 1.1 - ease((p - 0.55) / 0.45) * 0.2;
  }
  if (p < 0.3) return 0.9 - ease(p / 0.3) * 1.0; // aim
  if (p < 0.5) return -0.1 - Math.sin(((p - 0.3) / 0.2) * Math.PI) * 0.25; // recoil
  return -0.1 + ease((p - 0.5) / 0.5) * 1.0;
}

// ------------------------------------------------------------------ heroes

const LONG_HAIR = new Set(['sera', 'lyra', 'kaia', 'solenne', 'ivy']);

export function drawHero(g: Ctx2D, id: string, K: Kit, o: Pose, melee: boolean): void {
  const { t, p } = o;
  const run = o.walk ? Math.sin(t * 12 + o.ph) : 0;
  const stride = o.walk ? run * 4.5 : p >= 0 && melee ? Math.sin(p * TAU * 2) * 4 : 0;
  const bob = o.walk ? -Math.abs(run) * 2 : Math.sin(t * 3 + o.ph) * 1.1;
  if (o.cheer) g.translate(0, -Math.abs(Math.sin(t * 7 + o.ph)) * 9);
  const fx = { t, R: 34, hi: false, ph: o.ph };
  if (K.skin) {
    g.save();
    g.translate(0, -38);
    outfitAura(g, K.skin, fx);
    g.restore();
    if (K.skin === 'nika_fox') foxTail(g, t + o.ph, bob);
  }
  const trou = shade(K.col2, -0.35);
  // the cape, streaming back
  const wv = Math.sin(t * 3.4 + o.ph) * 2.5 - (o.walk || (melee && p >= 0) ? 5 : 0);
  g.beginPath();
  g.moveTo(-6, -46 + bob);
  g.quadraticCurveTo(-14 + wv * 0.3, -32, -18 + wv, -11);
  g.quadraticCurveTo(-11, -8, -4, -14);
  g.lineTo(5, -46 + bob);
  g.closePath();
  fillOut(g, shade(K.col, -0.32));
  // legs
  seg2(g, 5.5, shade(trou, -0.3), -2, -21 + bob, -3 - stride * 0.4, -11, -4 - stride, -3);
  boot(g, -4 - stride, -2);
  seg2(g, 5.5, trou, 3, -21 + bob, 4 + stride * 0.4, -11, 5 + stride, -3);
  boot(g, 5 + stride, -2);
  g.translate(0, bob);
  // back arm
  seg2(g, 4.6, shade(K.col2, -0.25), -5, -42, -9, -34, -8, -27);
  // torso, lit from the front
  g.beginPath();
  g.moveTo(-10, -47);
  g.lineTo(10, -47);
  g.lineTo(12.5, -19);
  g.lineTo(-12.5, -19);
  g.closePath();
  fillOut(g, K.col2);
  g.fillStyle = shade(K.col2, 0.16);
  g.beginPath();
  g.moveTo(3, -45.5);
  g.lineTo(9.4, -45.5);
  g.lineTo(11.4, -21);
  g.lineTo(4, -21);
  g.closePath();
  g.fill();
  // collar + hem in the hero colour, belt with a gold buckle
  g.fillStyle = K.col;
  g.beginPath();
  g.moveTo(-4.5, -47);
  g.lineTo(0.5, -36);
  g.lineTo(5.5, -47);
  g.closePath();
  g.fill();
  g.fillRect(-12.2, -22.6, 24.4, 3);
  g.fillStyle = '#3b2a1c';
  g.fillRect(-11.5, -29.2, 23, 3.4);
  g.fillStyle = '#ffcf5a';
  g.fillRect(2.2, -29.8, 4.4, 4.6);
  if (id === 'bram') {
    // the guardian's round shield, across his body (gold-rimmed crimson for the Golden Lion)
    g.beginPath();
    g.arc(-3, -32, 10.5, 0, TAU);
    fillOut(g, K.skin === 'bram_lion' ? '#c81e2e' : '#9fb6cc', 1.8);
    g.strokeStyle = K.col;
    g.lineWidth = 2.6;
    g.beginPath();
    g.arc(-3, -32, 8, 0, TAU);
    g.stroke();
    g.beginPath();
    g.arc(-3, -32, 3.2, 0, TAU);
    fillOut(g, '#e6eef6', 1.1);
  }
  // shoulder plate
  const steel = id === 'bram' || id === 'dax' || id === 'solenne' || id === 'kenji';
  g.beginPath();
  g.ellipse(4, -45, 6.6, 4.3, -0.2, 0, TAU);
  fillOut(g, steel ? '#b8c6d4' : shade(K.col, -0.08), 1.3);
  heroHead(g, id, K, t + o.ph);
  // front arm + weapon
  const a = o.cheer ? -1.9 : armAngle(p, melee);
  const hx = 3 + Math.cos(a) * 12;
  const hy = -42 + Math.sin(a) * 12;
  seg(g, 4.6, K.col2, 3, -42, hx, hy);
  g.save();
  g.translate(hx, hy);
  g.rotate(a);
  heroWeapon(g, id, K, p);
  g.restore();
  g.beginPath();
  g.arc(hx, hy, 2.8, 0, TAU);
  fillOut(g, SKIN, 1.1);
  if (K.skin) {
    g.save();
    g.translate(0, -38);
    outfitSparks(g, K.skin, fx);
    g.restore();
  }
}

/** Nika's fox tail, swishing behind her (Ember Fox outfit). */
function foxTail(g: Ctx2D, t: number, bob: number): void {
  const sw = Math.sin(t * 3.2) * 4;
  g.beginPath();
  g.moveTo(-6, -24 + bob);
  g.bezierCurveTo(-16, -22, -24 + sw * 0.5, -30, -27 + sw, -42);
  g.bezierCurveTo(-21 + sw, -36, -15, -30, -5, -20 + bob);
  g.closePath();
  fillOut(g, '#ff8a2a', 1.3);
  g.beginPath();
  g.moveTo(-27 + sw, -42);
  g.quadraticCurveTo(-25 + sw * 0.8, -35, -21 + sw * 0.6, -33);
  g.quadraticCurveTo(-23 + sw, -38, -27 + sw, -42);
  g.fillStyle = '#fff4e6';
  g.fill();
}

/** Headwear of the outfit worn, over the hero's own head (drawn last on the head). */
function outfitHat(g: Ctx2D, skin: string, t: number): void {
  switch (skin) {
    case 'sera_frost': {
      // a crown of ice crystals with a cold twinkle
      for (const [x, h, l] of [
        [-6, 5, -0.5],
        [-2.5, 7.5, -0.2],
        [1, 10, 0],
        [4.5, 7.5, 0.2],
        [8, 5, 0.5],
      ] as const) {
        g.save();
        g.translate(x, -66.5);
        g.rotate(l);
        g.beginPath();
        g.moveTo(-1.6, 0);
        g.lineTo(0, -h);
        g.lineTo(1.6, 0);
        g.closePath();
        fillOut(g, '#bdf0ff', 1);
        g.restore();
      }
      const tw = 0.5 + 0.5 * Math.sin(t * 3);
      dot(g, 1, -68, 1.6, '#5ad8ff');
      dot(g, 1, -77, 1.4 * tw, '#ffffff');
      break;
    }
    case 'kaia_crimson':
      // a gold circlet with swept wings and a ruby
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(1 + sd * 7, -64);
        g.quadraticCurveTo(1 + sd * 13, -68, 1 + sd * 15, -75);
        g.quadraticCurveTo(1 + sd * 11, -70, 1 + sd * 6, -66.5);
        g.closePath();
        fillOut(g, '#ffcf5a', 1);
      }
      rr(g, -8, -66, 18, 3, 1.2);
      fillOut(g, '#e0a43a', 1.1);
      dot(g, 1, -64.5, 1.8, '#ff2a4a');
      break;
    case 'bram_lion':
      rr(g, -8.6, -64.5, 19.2, 3, 1.2);
      fillOut(g, '#ffcf5a', 1.1);
      dot(g, 1, -63, 1.5, '#ff3a3a');
      break;
    case 'nika_fox':
      // fox ears on the hood, white inside
      for (const [x, a] of [
        [-5, -0.35],
        [6, 0.3],
      ] as const) {
        g.save();
        g.translate(x, -66);
        g.rotate(a + Math.sin(t * 4) * 0.05);
        g.beginPath();
        g.moveTo(-3.6, 1);
        g.lineTo(0, -8);
        g.lineTo(3.6, 1);
        g.closePath();
        fillOut(g, '#ff8a2a', 1.1);
        g.beginPath();
        g.moveTo(-1.7, 0);
        g.lineTo(0, -4.6);
        g.lineTo(1.7, 0);
        g.closePath();
        g.fillStyle = '#fff4e6';
        g.fill();
        g.restore();
      }
      break;
    case 'lyra_moon': {
      // a silver crescent floating over her head
      const y = -74 + Math.sin(t * 2) * 1;
      g.save();
      g.globalCompositeOperation = 'lighter';
      dot(g, 1, y, 6, 'rgba(200,210,255,0.35)');
      g.restore();
      g.beginPath();
      g.moveTo(3, y - 4.5);
      g.quadraticCurveTo(-5, y, 3, y + 4.5);
      g.quadraticCurveTo(-1.5, y, 3, y - 4.5);
      fillOut(g, '#eef0ff', 1);
      break;
    }
    case 'dax_lava': {
      // horns on the obsidian helm, its cracks glowing
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(1 + sd * 8.5, -64);
        g.quadraticCurveTo(1 + sd * 15, -66, 1 + sd * 15.5, -75);
        g.quadraticCurveTo(1 + sd * 12, -69, 1 + sd * 6.5, -67);
        g.closePath();
        fillOut(g, '#e8dccb', 1.1);
      }
      const gl = 0.6 + 0.4 * Math.sin(t * 3.1);
      g.strokeStyle = `rgba(255,${130 + Math.round(60 * gl)},40,1)`;
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(-5, -63);
      g.lineTo(-3, -67);
      g.lineTo(-4, -69);
      g.moveTo(6, -63);
      g.lineTo(5, -66.5);
      g.lineTo(7, -69);
      g.stroke();
      dot(g, 1, -66, 1.8 * gl + 0.6, '#ffb03a');
      break;
    }
  }
}

function heroHead(g: Ctx2D, id: string, K: Kit, hatT: number): void {
  g.fillStyle = SKIN_D;
  g.fillRect(-2.6, -50.5, 5.2, 5);
  if (LONG_HAIR.has(id)) {
    g.beginPath();
    g.moveTo(-8, -63);
    g.quadraticCurveTo(-17, -50, -12, -37);
    g.quadraticCurveTo(-7, -39, -3, -45);
    g.closePath();
    fillOut(g, shade(K.hair, -0.12));
  }
  if (id === 'nika') {
    // the hunter's hood, hanging down her back
    g.beginPath();
    g.moveTo(-9, -63);
    g.quadraticCurveTo(-16, -50, -11, -40);
    g.lineTo(-2, -46);
    g.closePath();
    fillOut(g, shade(K.col, -0.35));
  }
  // face, ear, eye, brow, mouth, cheek
  g.beginPath();
  g.arc(1, -57, 9.5, 0, TAU);
  fillOut(g, SKIN);
  g.beginPath();
  g.arc(-3.2, -56, 2.3, 0, TAU);
  fillOut(g, SKIN_D, 1.1);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(5.8, -57.6, 2.1, 2.5, 0, 0, TAU);
  g.fill();
  dot(g, 6.5, -57.4, 1.3, '#1d1416');
  g.lineCap = 'round';
  g.strokeStyle = shade(K.hair, -0.4);
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(3.6, -61.4);
  g.lineTo(8.4, -60.8);
  g.stroke();
  g.strokeStyle = '#8a4a3a';
  g.lineWidth = 1.1;
  g.beginPath();
  g.moveTo(5.8, -51.8);
  g.lineTo(8.6, -52.4);
  g.stroke();
  dot(g, 3.4, -53.6, 2, 'rgba(255,120,110,0.25)');
  if (id === 'nika') {
    // white fringe under the hood
    g.beginPath();
    g.arc(1, -58, 11.6, Math.PI * 0.95, Math.PI * 1.96);
    g.quadraticCurveTo(5, -66, -2, -62);
    g.quadraticCurveTo(-8, -58, -10, -50);
    g.closePath();
    fillOut(g, shade(K.col, -0.18));
    g.fillStyle = K.hair;
    g.beginPath();
    g.moveTo(1, -64);
    g.quadraticCurveTo(7, -64, 9.5, -59);
    g.quadraticCurveTo(5, -61, 1, -61);
    g.closePath();
    g.fill();
    if (K.skin) outfitHat(g, K.skin, hatT);
    return;
  }
  // hair
  g.beginPath();
  g.arc(0.5, -58.5, 10.2, Math.PI, Math.PI * 1.97);
  g.quadraticCurveTo(5, -64, -1, -60.5);
  g.lineTo(-7.5, -52);
  g.closePath();
  fillOut(g, K.hair);
  g.strokeStyle = shade(K.hair, 0.35);
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(0.5, -58.5, 7.4, Math.PI * 1.25, Math.PI * 1.55);
  g.stroke();
  switch (id) {
    case 'bram':
      // a full beard
      g.beginPath();
      g.moveTo(-1.5, -55);
      g.quadraticCurveTo(-1, -45.5, 5, -45.5);
      g.quadraticCurveTo(10.6, -46.5, 10.6, -55);
      g.lineTo(8.6, -53.4);
      g.quadraticCurveTo(5, -50.6, 1.6, -53.4);
      g.closePath();
      fillOut(g, K.hair, 1.2);
      break;
    case 'dax': {
      const lava = K.skin === 'dax_lava';
      g.beginPath();
      g.arc(1, -60.5, 10.8, Math.PI, 0);
      g.closePath();
      fillOut(g, lava ? '#2e2424' : '#ffc93c');
      rr(g, -10.5, -62, 24.5, 3.2, 1.4);
      fillOut(g, lava ? '#3e3030' : '#ffb21c', 1.2);
      g.fillStyle = lava ? '#ff6a2a' : '#ff8f1c';
      g.fillRect(-0.6, -71, 3, 9);
      g.beginPath();
      g.moveTo(3.8, -53.4);
      g.quadraticCurveTo(7, -55.4, 10, -53);
      g.quadraticCurveTo(7, -52.6, 3.8, -53.4);
      fillOut(g, K.hair, 1);
      break;
    }
    case 'oren': {
      const neon = K.skin === 'oren_neon';
      rr(g, -9.5, -64, 20.5, 4.2, 1.6);
      fillOut(g, neon ? '#2a3550' : '#c27a42', 1.2);
      if (neon) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        dot(g, 6.6, -62, 6, `rgba(255,74,224,${0.25 + 0.2 * Math.sin(hatT * 5)})`);
        g.restore();
      }
      g.beginPath();
      g.arc(6.6, -62, 3.5, 0, TAU);
      fillOut(g, neon ? '#ff4ae0' : '#8fe3ff', 1.3);
      dot(g, 7.6, -63, 1.1, '#ffffff');
      break;
    }
    case 'lyra':
      if (K.skin === 'lyra_moon') break;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = 'rgba(255,232,176,0.45)';
      g.lineWidth = 4.5;
      g.beginPath();
      g.ellipse(1, -71.5, 9, 2.6, 0, 0, TAU);
      g.stroke();
      g.restore();
      g.strokeStyle = '#ffe8b0';
      g.lineWidth = 1.8;
      g.beginPath();
      g.ellipse(1, -71.5, 9, 2.6, 0, 0, TAU);
      g.stroke();
      break;
    case 'kenji': {
      // a topknot and a crimson headband, its tails streaming back
      g.beginPath();
      g.ellipse(0, -69.5, 3.4, 4.2, -0.2, 0, TAU);
      fillOut(g, K.hair, 1.1);
      rr(g, -9.6, -62.8, 20.2, 3.2, 1.2);
      fillOut(g, K.col, 1.1);
      for (const k of [0, 1]) {
        const fl = Math.sin(hatT * 6 + k * 1.3) * 2;
        g.beginPath();
        g.moveTo(-9, -61.8 + k * 1.6);
        g.quadraticCurveTo(-15, -61 + fl + k * 2, -20 + k, -57 + fl * 1.4 + k * 3);
        g.lineTo(-18.5 + k, -55.2 + fl * 1.4 + k * 3);
        g.quadraticCurveTo(-13.5, -58.6 + fl + k * 2, -9, -59.6 + k * 1.6);
        g.closePath();
        fillOut(g, shade(K.col, -0.1 * k), 1);
      }
      // a thin scar under the eye
      g.strokeStyle = 'rgba(150,60,50,0.8)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(3.2, -55.6);
      g.lineTo(5.6, -53.2);
      g.stroke();
      break;
    }
    case 'solenne': {
      // a gold sun crown, softly glowing
      softGlow(g, 1, -69, 11, '255,214,110', 0.45 + 0.2 * Math.sin(hatT * 2.4));
      for (let k = 0; k < 5; k++) {
        const x = -6 + k * 3.6;
        const h = k === 2 ? 9.5 : k % 2 ? 6 : 4.5;
        g.beginPath();
        g.moveTo(x - 1.6, -65);
        g.lineTo(x, -65 - h);
        g.lineTo(x + 1.6, -65);
        g.closePath();
        fillOut(g, '#ffcf5a', 1);
      }
      rr(g, -8.6, -66.4, 19.2, 3.2, 1.3);
      fillOut(g, '#ffb43a', 1.1);
      dot(g, 1.2, -64.8, 1.6, '#ff5a3a');
      break;
    }
    case 'torvin': {
      // a long white beard and a wolf-pelt hood: ears up, the snout over his brow
      g.beginPath();
      g.moveTo(-1.5, -55);
      g.quadraticCurveTo(-1.5, -42, 5, -40.5);
      g.quadraticCurveTo(11.5, -42, 10.8, -55);
      g.lineTo(8.6, -53.4);
      g.quadraticCurveTo(5, -50.6, 1.6, -53.4);
      g.closePath();
      fillOut(g, K.hair, 1.2);
      dot(g, 5, -44.5, 1.3, '#9aa6b0');
      g.beginPath();
      g.moveTo(-11, -52);
      g.quadraticCurveTo(-13, -64, -3, -68.5);
      g.quadraticCurveTo(8, -71, 12, -62);
      g.lineTo(9, -60);
      g.quadraticCurveTo(2, -63, -6, -58);
      g.lineTo(-8, -50);
      g.closePath();
      fillOut(g, '#8a96a0', 1.3);
      for (const [x, y] of [
        [-5, -67],
        [3, -69.5],
      ] as const) {
        g.beginPath();
        g.moveTo(x - 3, y + 1);
        g.lineTo(x - 0.5, y - 6);
        g.lineTo(x + 2.5, y + 1);
        g.closePath();
        fillOut(g, '#7a8690', 1.1);
      }
      g.beginPath();
      g.ellipse(10.5, -61.4, 4.6, 2.5, 0.15, 0, TAU);
      fillOut(g, '#9aa6b0', 1.1);
      dot(g, 14.4, -61, 1.2, '#1d1416');
      dot(g, 6.5, -64.4, 0.9, '#cfe2f2');
      break;
    }
    case 'zara': {
      // a messy bun with two stirring rods, round brass spectacles
      g.beginPath();
      g.arc(-3.5, -68, 5, 0, TAU);
      fillOut(g, K.hair, 1.2);
      seg(g, 1.4, '#c9a24a', -9, -73.5, 0.5, -64.5);
      seg(g, 1.4, '#8a5a2a', 0.5, -75, -6.5, -63.5);
      g.strokeStyle = '#c9a24a';
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(6, -57.5, 3.4, 0, TAU);
      g.stroke();
      dot(g, 7.2, -58.8, 0.8, 'rgba(255,255,255,0.9)');
      break;
    }
    case 'ivy': {
      // a crown of leaves with a pink blossom
      for (let k = 0; k < 5; k++) {
        const a = Math.PI * (1.08 + k * 0.21);
        g.save();
        g.translate(1 + Math.cos(a) * 10, -59 + Math.sin(a) * 10);
        g.rotate(a + Math.PI / 2);
        g.beginPath();
        g.ellipse(0, -2, 1.8, 3.6, 0, 0, TAU);
        fillOut(g, k % 2 ? '#5aa83a' : '#78c850', 1);
        g.restore();
      }
      dot(g, 7.6, -66.4, 2.2, '#ff8ac0');
      dot(g, 7.6, -66.4, 0.9, '#ffe27a');
      break;
    }
    case 'pip': {
      // a tall puffy chef's hat and a grey handlebar moustache
      rr(g, -8, -66.5, 17.5, 4.5, 1.4);
      fillOut(g, '#f4f0ea', 1.2);
      g.beginPath();
      g.arc(-4, -71, 4.6, 0, TAU);
      g.arc(1.5, -74, 5.2, 0, TAU);
      g.arc(6.5, -70.5, 4.4, 0, TAU);
      fillOut(g, '#ffffff', 1.2);
      dot(g, 4, -70, 1.4, 'rgba(60,50,40,0.25)');
      g.beginPath();
      g.moveTo(3, -53.4);
      g.quadraticCurveTo(6.5, -55.8, 10, -53.2);
      g.quadraticCurveTo(12, -51.8, 12.6, -54);
      g.quadraticCurveTo(10, -50.2, 6.5, -52.4);
      g.quadraticCurveTo(4, -51.6, 2, -53.6);
      g.closePath();
      fillOut(g, K.hair, 1);
      break;
    }
    case 'hal':
      // a bushy black beard and a mustard beanie with a pompom
      g.beginPath();
      g.moveTo(-2, -56);
      g.quadraticCurveTo(-2.5, -44, 5, -44);
      g.quadraticCurveTo(12, -45, 11, -56);
      g.lineTo(8.6, -54);
      g.quadraticCurveTo(5, -51, 1.6, -54);
      g.closePath();
      fillOut(g, K.hair, 1.2);
      g.beginPath();
      g.arc(0.8, -61, 10.6, Math.PI, 0);
      g.closePath();
      fillOut(g, '#e0a83a', 1.3);
      rr(g, -10.4, -62.5, 22.6, 3.6, 1.4);
      fillOut(g, '#c88a2a', 1.1);
      g.beginPath();
      g.arc(0.8, -72.5, 3.2, 0, TAU);
      fillOut(g, '#f4e0b0', 1.1);
      break;
    case 'finn': {
      // a leather flying cap with a fur ear flap and a feather; a sky-blue scarf
      g.beginPath();
      g.arc(1, -59.5, 10.6, Math.PI * 1.02, Math.PI * 1.98);
      g.closePath();
      fillOut(g, '#7a5232', 1.3);
      rr(g, -9.8, -61.5, 21.6, 2.6, 1.2);
      fillOut(g, '#f0e6d4', 1);
      g.beginPath();
      g.ellipse(-3.4, -55, 3.2, 5.4, 0.15, 0, TAU);
      fillOut(g, '#7a5232', 1.1);
      g.beginPath();
      g.moveTo(-6, -66);
      g.quadraticCurveTo(-13, -72 + Math.sin(hatT * 3) * 1.2, -16, -78);
      g.quadraticCurveTo(-8, -74, -3, -66.5);
      g.closePath();
      fillOut(g, '#f6f2ea', 1);
      seg(g, 0.8, '#c8b89a', -5, -66.4, -14.5, -76);
      const fl = Math.sin(hatT * 7) * 1.8;
      rr(g, -6, -50, 13.5, 3.6, 1.4);
      fillOut(g, K.col, 1.1);
      g.beginPath();
      g.moveTo(-5, -49);
      g.quadraticCurveTo(-13, -48 + fl, -19, -44 + fl * 1.5);
      g.lineTo(-18, -41.5 + fl * 1.5);
      g.quadraticCurveTo(-12, -45 + fl, -4, -46.5);
      g.closePath();
      fillOut(g, K.col, 1);
      break;
    }
    case 'kaia':
      if (K.skin === 'kaia_crimson') break;
      g.beginPath();
      g.moveTo(-6, -65);
      g.lineTo(-4.5, -71);
      g.lineTo(-2, -66.5);
      g.lineTo(0.5, -77);
      g.lineTo(3, -66.5);
      g.lineTo(5.5, -71);
      g.lineTo(7, -65);
      g.closePath();
      fillOut(g, '#b48cff', 1.2);
      break;
  }
  if (K.skin) outfitHat(g, K.skin, hatT);
}

/** The hero's weapon in the hand, pointing along +x. */
function heroWeapon(g: Ctx2D, id: string, K: Kit, p: number): void {
  switch (id) {
    case 'bram':
      rr(g, -4.5, -1.7, 6.5, 3.4, 1);
      fillOut(g, '#6b4a2b', 1.1);
      rr(g, 1.5, -5.5, 2.8, 11, 1);
      fillOut(g, '#ffcf5a', 1.1);
      g.beginPath();
      g.moveTo(4.2, -2.3);
      g.lineTo(26, -1.7);
      g.lineTo(31, 0);
      g.lineTo(26, 1.7);
      g.lineTo(4.2, 2.3);
      g.closePath();
      fillOut(g, '#e6eef6', 1.2);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(6, -0.6);
      g.lineTo(25, -0.4);
      g.stroke();
      break;
    case 'dax':
      seg(g, 3.2, '#6b4a2b', -3, 0, 22, 0);
      rr(g, 16, -8.5, 11, 17, 2.4);
      fillOut(g, K.skin === 'dax_lava' ? '#3a2a28' : '#8a96a3', 1.4);
      g.fillStyle = K.skin === 'dax_lava' ? '#ff7a2a' : '#c3ccd6';
      g.fillRect(17.6, -7, 3, 14);
      break;
    case 'oren':
      if (p >= 0.3 && p < 0.75) break; // the bomb is in the air
      seg(g, 1.4, '#c9a24a', 7, -4, 9.5, -9);
      g.beginPath();
      g.arc(6, 0, 5.2, 0, TAU);
      fillOut(g, '#2b2f36', 1.3);
      dot(g, 4.4, -1.8, 1.4, 'rgba(255,255,255,0.45)');
      dot(g, 9.6, -9.4, 1.6 + Math.random() * 0.8, K.skin ? K.proj : '#ffd27a');
      break;
    case 'kenji': {
      // a katana: wrapped hilt, gold guard, a blade with an ember edge
      seg(g, 3, '#2a1a1e', -7, 0, 3, 0);
      g.beginPath();
      g.ellipse(3.6, 0, 1.4, 3.6, 0, 0, TAU);
      fillOut(g, '#ffcf5a', 1);
      g.beginPath();
      g.moveTo(4.6, -1.6);
      g.quadraticCurveTo(20, -3.4, 34, -2.6);
      g.lineTo(31, 0.4);
      g.quadraticCurveTo(19, 1, 4.6, 1.6);
      g.closePath();
      fillOut(g, '#e8eef4', 1.2);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = `rgba(255,${120 + Math.round(60 * Math.sin(p * 9))},70,0.75)`;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(6, -1.6);
      g.quadraticCurveTo(20, -3.2, 33, -2.6);
      g.stroke();
      g.restore();
      break;
    }
    case 'solenne':
    case 'torvin': {
      // a long spear: Solenne's sun blade, Torvin's bone tip with feathers
      const sun = id === 'solenne';
      seg(g, 2.6, sun ? '#c8902a' : '#6b4a2b', -14, 0, 27, 0);
      if (sun) softGlow(g, 32, 0, 10, '255,226,122', 0.7);
      g.beginPath();
      g.moveTo(26, -3.4);
      g.quadraticCurveTo(33, -3, 38, 0);
      g.quadraticCurveTo(33, 3, 26, 3.4);
      g.closePath();
      fillOut(g, sun ? '#ffd86a' : '#efe6d0', 1.2);
      if (!sun) {
        g.beginPath();
        g.ellipse(23, 3.4, 1.4, 3.6, 0.5, 0, TAU);
        fillOut(g, '#6aa8d8', 0.9);
        g.beginPath();
        g.ellipse(20.5, 3.6, 1.3, 3.2, 0.4, 0, TAU);
        fillOut(g, '#f4f6f8', 0.9);
      }
      break;
    }
    case 'zara':
      if (p >= 0.3 && p < 0.75) break; // the flask is in the air
      rr(g, 3.6, -7.4, 3.6, 4, 0.8);
      fillOut(g, '#d8e8f0', 1);
      g.beginPath();
      g.arc(5.4, 0, 5.4, 0, TAU);
      fillOut(g, 'rgba(216,240,255,0.9)', 1.2);
      g.beginPath();
      g.arc(5.4, 0.8, 4.2, 0, Math.PI);
      g.fillStyle = K.proj;
      g.fill();
      dot(g, 4, 1.6 - ((p + 1) % 1) * 3, 0.9, '#ffffff');
      break;
    case 'pip':
      // a big soup ladle
      seg(g, 2, '#b8c2cc', -4, 0, 18, 0);
      g.beginPath();
      g.arc(22, 0, 4.6, -Math.PI / 2, Math.PI / 2);
      g.closePath();
      fillOut(g, '#c8d2dc', 1.2);
      break;
    case 'hal':
      // a felling axe
      seg(g, 3, '#8a5a2a', -6, 0, 24, 0);
      g.beginPath();
      g.moveTo(19, -2);
      g.lineTo(21, -9);
      g.quadraticCurveTo(27, -8, 28, -1);
      g.lineTo(28, 1);
      g.quadraticCurveTo(27, 8, 21, 9);
      g.lineTo(19, 2);
      g.closePath();
      fillOut(g, '#b8c2cc', 1.3);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(26.6, -5);
      g.quadraticCurveTo(27.6, 0, 26.6, 5);
      g.stroke();
      break;
    case 'finn': {
      // a slingshot; the pebble sits in the band until it is let go
      const pull = p >= 0 && p < 0.3 ? (p / 0.3) * 5 : 0;
      seg(g, 2.6, '#8a5a2a', -2, 0, 7, 0);
      seg(g, 2.2, '#8a5a2a', 7, 0, 13, -5);
      seg(g, 2.2, '#8a5a2a', 7, 0, 13, 5);
      g.strokeStyle = '#6a3a2a';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(13, -5);
      g.lineTo(9 - pull, 0);
      g.lineTo(13, 5);
      g.stroke();
      if (p < 0.3) dot(g, 9 - pull, 0, 1.8, '#8a8a90');
      break;
    }
    case 'sera':
    case 'ivy':
    case 'lyra': {
      seg(g, 2.6, '#5a3a24', -13, 0, 24, 0);
      g.beginPath();
      g.arc(25.5, 0, 3, 0, TAU);
      fillOut(g, id === 'ivy' ? '#5aa83a' : '#ffcf5a', 1.1);
      const orb =
        id === 'ivy'
          ? ['235,255,210', '120,220,90']
          : K.skin === 'sera_frost'
            ? ['235,250,255', '90,200,255']
            : K.skin === 'lyra_moon'
              ? ['246,247,255', '170,180,255']
              : id === 'sera'
                ? ['255,232,170', '255,128,60']
                : ['255,250,225', '255,208,118'];
      const r = 4.6 + (p >= 0 && p < 0.35 ? (p / 0.35) * 2.6 : 0);
      const gl = g.createRadialGradient(30, 0, 0, 30, 0, r * 2.5);
      gl.addColorStop(0, `rgba(${orb[0]},1)`);
      gl.addColorStop(0.45, `rgba(${orb[1]},0.85)`);
      gl.addColorStop(1, `rgba(${orb[1]},0)`);
      g.fillStyle = gl;
      g.beginPath();
      g.arc(30, 0, r * 2.5, 0, TAU);
      g.fill();
      break;
    }
    default: {
      // a bow (nika, kaia), upright across the aim line
      const pull = p >= 0 && p < 0.3 ? (p / 0.3) * 6.5 : 0;
      const col = K.skin ? K.col : id === 'kaia' ? '#b48cff' : '#7ef0c8';
      g.lineCap = 'round';
      g.strokeStyle = INK;
      g.lineWidth = 5;
      g.beginPath();
      g.arc(-2, 0, 15, -1.25, 1.25);
      g.stroke();
      g.strokeStyle = col;
      g.lineWidth = 2.8;
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-2 + Math.cos(-1.25) * 15, Math.sin(-1.25) * 15);
      g.lineTo(-2 - pull, 0);
      g.lineTo(-2 + Math.cos(1.25) * 15, Math.sin(1.25) * 15);
      g.stroke();
      if (p < 0.3) {
        seg(g, 1.4, K.proj, -2 - pull, 0, 17, 0);
        g.beginPath();
        g.moveTo(21, 0);
        g.lineTo(16, -3);
        g.lineTo(16, 3);
        g.closePath();
        fillOut(g, '#ffffff', 1);
      }
    }
  }
}

// ------------------------------------------------------------------ troops

/** A soldier's head and helmet by tier, the face at (x, y). */
function helmHead(g: Ctx2D, tier: number, K: Kit, x: number, y: number, r: number): void {
  const M = metal(tier);
  g.beginPath();
  g.arc(x + 1, y, r, 0, TAU);
  fillOut(g, SKIN, 1.3);
  dot(g, x + 1 + r * 0.6, y - 0.4, 1.15, '#1d1416');
  switch (tierOf(tier)) {
    case 0: // a leather cap
      g.beginPath();
      g.arc(x + 0.5, y - 1, r + 0.8, Math.PI, 0);
      g.lineTo(x + r + 3, y - 0.5);
      g.closePath();
      fillOut(g, M.a, 1.3);
      break;
    case 1: // an iron kettle hat
      g.beginPath();
      g.arc(x + 0.5, y - 1.6, r + 0.4, Math.PI, 0);
      g.closePath();
      fillOut(g, M.a, 1.3);
      g.beginPath();
      g.ellipse(x + 0.5, y - 1.6, r + 4.2, 1.9, 0, 0, TAU);
      fillOut(g, M.b, 1.2);
      break;
    default: {
      // steel (Elite) or gold (Champion): a closed helm, a nose guard and a plume
      g.beginPath();
      g.moveTo(x - r - 0.5, y + r * 0.5);
      g.arc(x + 0.5, y - 1, r + 1, Math.PI * 0.95, Math.PI * 2.02);
      g.lineTo(x + r * 0.6, y - 1);
      g.lineTo(x - r * 0.3, y + r * 0.6);
      g.closePath();
      fillOut(g, M.a, 1.3);
      g.fillStyle = M.b;
      g.fillRect(x + r * 0.55, y - 1.5, 1.6, r * 0.9);
      const tall = tier >= 3 ? 1.5 : 1;
      g.beginPath();
      g.moveTo(x - 1, y - r - 0.5);
      g.quadraticCurveTo(x - r * 1.6, y - r * (1.6 * tall), x - r * 2.2, y - r * 0.4);
      g.quadraticCurveTo(x - r * 1.2, y - r * 1.05, x + 1.5, y - r - 0.5);
      g.closePath();
      fillOut(g, tier >= 4 ? M.b : K.col, 1.2);
      if (tierOf(tier) === 4) {
        // Warlord: two curved horns, tipped red-hot
        for (const sx of [-1, 1]) {
          const bx = x + 0.5 + sx * r * 0.7;
          const by = y - r * 0.55;
          g.beginPath();
          g.moveTo(bx - sx * 1.6, by);
          g.quadraticCurveTo(bx + sx * r * 0.9, by - r * 0.4, bx + sx * r * 0.75, by - r * 1.5);
          g.quadraticCurveTo(bx + sx * r * 0.35, by - r * 0.6, bx + sx * 1.4, by - 1.2);
          g.closePath();
          fillOut(g, '#e9dcc0', 1.1);
          dot(g, bx + sx * r * 0.74, by - r * 1.42, 1, M.hi);
        }
      } else if (tier >= 5) {
        // Legend: a crown of ice spikes with a glowing gem
        g.fillStyle = M.hi;
        for (const [dx, hh] of [
          [-0.55, 0.85],
          [0, 1.25],
          [0.55, 0.85],
        ] as const) {
          g.beginPath();
          g.moveTo(x + 0.5 + dx * r - 1.8, y - r * 0.85);
          g.lineTo(x + 0.5 + dx * r, y - r * (0.85 + hh));
          g.lineTo(x + 0.5 + dx * r + 1.8, y - r * 0.85);
          g.closePath();
          fillOut(g, M.hi, 1);
        }
        dot(g, x + 0.5, y - r * 0.95, 1.4, GEM_OF[5]);
      }
    }
  }
}

/** Shieldwall: a tower shield and a spear; thrusts on the attack. */
export function drawInfantry(g: Ctx2D, K: Kit, tier: number, o: Pose): void {
  const M = metal(tier);
  const { t, p } = o;
  const run = o.walk ? Math.sin(t * 12 + o.ph) : 0;
  const stride = run * 4;
  const bob = o.walk ? -Math.abs(run) * 1.6 : Math.sin(t * 2.6 + o.ph) * 0.8;
  const th =
    p < 0
      ? 0
      : p < 0.3
        ? -ease(p / 0.3) * 0.35
        : p < 0.5
          ? -0.35 + ease((p - 0.3) / 0.2) * 1.35
          : 1 - ease((p - 0.5) / 0.5);
  if (o.cheer) g.translate(0, -Math.abs(Math.sin(t * 7 + o.ph)) * 7);
  g.translate(Math.max(0, th) * 3, 0);
  seg2(g, 4.6, '#2c303b', -2, -18 + bob, -3 - stride * 0.4, -9, -4 - stride, -2.5);
  boot(g, -4 - stride, -2, 0.85);
  seg2(g, 4.6, '#3c4250', 2, -18 + bob, 3 + stride * 0.4, -9, 4 + stride, -2.5);
  boot(g, 4 + stride, -2, 0.85);
  g.translate(0, bob);
  // the spear arm, behind the shield
  const hx = 1 + Math.max(0, th) * 9;
  const hy = o.cheer ? -40 : -29;
  const ang = o.cheer ? -1.45 : -1.15 + Math.max(0, th) * 1.12 + Math.min(0, th) * 0.4;
  g.save();
  g.translate(hx, hy);
  g.rotate(ang);
  seg(g, 2, '#6b4a2b', -14, 0, 31, 0);
  g.beginPath();
  g.moveTo(30, -2.8);
  g.lineTo(39, 0);
  g.lineTo(30, 2.8);
  g.closePath();
  fillOut(g, M.hi, 1.2);
  g.restore();
  seg(g, 4, shade(K.col2, -0.25), -3, -35, hx, hy);
  // tabard over the mail, in the leader's colours
  g.beginPath();
  g.moveTo(-7.5, -38);
  g.lineTo(7.5, -38);
  g.lineTo(9, -16);
  g.lineTo(-9, -16);
  g.closePath();
  fillOut(g, K.col2, 1.4);
  g.fillStyle = K.col;
  g.fillRect(-1.8, -37.4, 3.6, 21);
  g.fillStyle = '#3b2a1c';
  g.fillRect(-8.5, -23.4, 17, 2.6);
  helmHead(g, tier, K, 0, -44.5, 7);
  // the tower shield
  const sx = 5 + Math.max(0, th) * 3.5;
  rr(g, sx, -39, 11.5, 31, 3.2);
  fillOut(g, M.a, 1.6);
  g.strokeStyle = M.b;
  g.lineWidth = 1.6;
  rr(g, sx + 1.8, -37, 7.9, 27, 2);
  g.stroke();
  if (tier === 0) {
    g.strokeStyle = M.b;
    g.lineWidth = 0.9;
    for (const y of [-30, -21, -13]) {
      g.beginPath();
      g.moveTo(sx + 2, y);
      g.lineTo(sx + 9.5, y);
      g.stroke();
    }
  } else {
    // the leader's colours on the shield: a chevron (gold for Champions)
    g.fillStyle = tier >= 3 ? K.col2 : K.col;
    g.beginPath();
    g.moveTo(sx + 2.4, -27);
    g.lineTo(sx + 5.75, -21);
    g.lineTo(sx + 9.1, -27);
    g.lineTo(sx + 9.1, -22);
    g.lineTo(sx + 5.75, -16);
    g.lineTo(sx + 2.4, -22);
    g.closePath();
    g.fill();
    dot(g, sx + 5.75, -32, 1.6, tier >= 4 ? GEM_OF[tierOf(tier)]! : M.hi);
    if (tier >= 4) {
      // Warlord and Legend: a rim of the tier's trim round the shield
      g.strokeStyle = M.hi;
      g.lineWidth = 0.9;
      rr(g, sx + 0.6, -38.4, 10.3, 29.8, 2.8);
      g.stroke();
    }
  }
}

/** Lancers: a rider on a horse with a lance; `charge` 0..1 lowers the lance and gallops. */
export function drawCavalry(g: Ctx2D, K: Kit, tier: number, o: Pose, charge: number): void {
  const M = metal(tier);
  const T = tierOf(tier);
  const HORSE = ['#8a5c3a', '#5a3a26', '#a8b2bc', '#f2f6fa', '#33303a', '#e4f6ff'][T]!;
  const MANE = ['#3a2416', '#24160e', '#5e6873', '#d9c58a', '#b3262e', '#6fcff5'][T]!;
  const gal = o.walk || charge > 0.05;
  const ph = o.t * (gal ? 13 : 2.2) + o.ph;
  const bob = gal ? Math.sin(ph * 2) * 1.8 : Math.sin(ph) * 0.5;
  const rear = o.cheer ? 0.2 * Math.abs(Math.sin(o.t * 5 + o.ph)) : gal ? Math.sin(ph) * 0.04 : 0;
  g.save();
  g.translate(-14, -6);
  g.rotate(-rear);
  g.translate(14, 6);
  // tail
  const tw = Math.sin(o.t * 6 + o.ph) * 3 + (gal ? -3 : 0);
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 6.4;
  g.beginPath();
  g.moveTo(-19, -33 + bob);
  g.quadraticCurveTo(-28, -30 + tw, -30 + tw, -16);
  g.stroke();
  g.strokeStyle = MANE;
  g.lineWidth = 4.2;
  g.stroke();
  // legs: far pair darker, then near
  const legs: readonly [number, number, boolean][] = [
    [-13, 0, true],
    [12, Math.PI * 0.5, true],
    [-9, Math.PI, false],
    [16, Math.PI * 1.5, false],
  ];
  for (const [x, lp, far] of legs) {
    const sw = gal ? Math.sin(ph + lp) * 0.6 : 0;
    const hy0 = -27 + bob;
    const kx = x + Math.sin(sw) * 9;
    const ky = hy0 + Math.cos(sw) * 9;
    const bend = gal ? Math.max(0, Math.sin(ph + lp + 1)) * 0.9 : 0;
    const fx = kx + Math.sin(sw - bend * (x > 0 ? 1 : -1)) * 11;
    const fy = Math.min(-1, ky + Math.cos(sw - bend) * 11);
    seg2(g, 3.8, far ? shade(HORSE, -0.3) : HORSE, x, hy0, kx, ky, fx, fy);
    dot(g, fx, fy + 0.8, 2.2, '#22252c');
  }
  // body
  g.beginPath();
  g.ellipse(-1, -30 + bob, 20, 9.5, 0, 0, TAU);
  fillOut(g, HORSE, 1.6);
  g.fillStyle = shade(HORSE, 0.18);
  g.beginPath();
  g.ellipse(2, -34 + bob, 12, 3.4, 0, 0, TAU);
  g.fill();
  // barding in the leader's colours (Veterans and up)
  if (T >= 1) {
    g.beginPath();
    g.moveTo(-12, -37 + bob);
    g.lineTo(6, -37 + bob);
    g.lineTo(8, -23 + bob);
    g.lineTo(-13, -23 + bob);
    g.closePath();
    fillOut(g, K.col2, 1.3);
    g.fillStyle = T >= 5 ? '#9fe6ff' : T >= 4 ? '#e0353d' : T >= 3 ? '#ffcf5a' : K.col;
    g.fillRect(-13, -25.6 + bob, 21, 2.6);
  }
  // neck + head
  g.beginPath();
  g.moveTo(9, -36 + bob);
  g.lineTo(18, -52 + bob);
  g.lineTo(25, -55 + bob);
  g.lineTo(34, -45 + bob);
  g.lineTo(31, -41 + bob);
  g.lineTo(23, -44 + bob);
  g.lineTo(17, -30 + bob);
  g.closePath();
  fillOut(g, HORSE, 1.6);
  g.beginPath();
  g.moveTo(19, -54 + bob);
  g.lineTo(20.5, -60 + bob);
  g.lineTo(23, -54.5 + bob);
  g.closePath();
  fillOut(g, HORSE, 1.2);
  dot(g, 25.5, -50 + bob, 1.3, '#1d1416');
  g.strokeStyle = MANE;
  g.lineWidth = 3.2;
  g.beginPath();
  g.moveTo(9, -38 + bob);
  g.lineTo(18.5, -54 + bob);
  g.stroke();
  if (T >= 2) {
    // a chamfron on the horse's face
    g.beginPath();
    g.moveTo(21, -53 + bob);
    g.lineTo(31, -45 + bob);
    g.lineTo(28, -43 + bob);
    g.lineTo(19.5, -50 + bob);
    g.closePath();
    fillOut(g, M.a, 1.1);
  }
  // the rider
  const rb = bob * 0.6;
  seg2(g, 4.2, '#3c4250', -1, -40 + rb, 5, -33 + rb, 3, -25 + rb);
  boot(g, 4, -25 + rb, 0.8);
  if (T >= 1) {
    g.beginPath();
    g.arc(-5, -47 + rb, 5.6, 0, TAU);
    fillOut(g, M.a, 1.3);
    dot(g, -5, -47 + rb, 1.6, K.col);
  }
  g.beginPath();
  g.moveTo(-6, -58 + rb);
  g.lineTo(5, -58 + rb);
  g.lineTo(6.5, -39 + rb);
  g.lineTo(-6.5, -39 + rb);
  g.closePath();
  fillOut(g, K.col2, 1.4);
  g.fillStyle = K.col;
  g.fillRect(-1.6, -57.4, 3.2, 18.4);
  helmHead(g, tier, K, 0, -64 + rb, 6.6);
  // the lance: up when idle, couched level for the charge
  const la = -1.05 + (o.cheer ? -0.35 : charge * 1.0);
  const hx = 5 + charge * 4;
  const hy = -50 + rb;
  g.save();
  g.translate(hx, hy);
  g.rotate(la);
  seg(g, 2.3, '#7a5534', -16, 0, 56, 0);
  g.beginPath();
  g.moveTo(54, -3);
  g.lineTo(66, 0);
  g.lineTo(54, 3);
  g.closePath();
  fillOut(g, M.hi, 1.2);
  const fl = Math.sin(o.t * 9 + o.ph) * 2;
  g.beginPath();
  g.moveTo(40, -1);
  g.lineTo(28, -9 + fl);
  g.lineTo(31, -1);
  g.closePath();
  fillOut(g, K.col, 1.1);
  g.restore();
  seg(g, 3.8, shade(K.col2, -0.2), 2, -55 + rb, hx, hy);
  g.restore();
}

/** Crossbows: aims, shoots, cranks the string back. */
export function drawCrossbow(g: Ctx2D, K: Kit, tier: number, o: Pose): void {
  const M = metal(tier);
  const { t, p } = o;
  const run = o.walk ? Math.sin(t * 12 + o.ph) : 0;
  const stride = run * 4;
  const bob = o.walk ? -Math.abs(run) * 1.6 : Math.sin(t * 2.4 + o.ph) * 0.7;
  const loaded = p < 0.3 ? 1 : p < 0.55 ? 0 : ease((p - 0.55) / 0.45);
  const recoil = p >= 0.3 && p < 0.5 ? Math.sin(((p - 0.3) / 0.2) * Math.PI) : 0;
  const aim = o.cheer ? -1.2 : p >= 0 && p < 0.5 ? -0.36 : -0.14;
  if (o.cheer) g.translate(0, -Math.abs(Math.sin(t * 7 + o.ph)) * 7);
  g.translate(-recoil * 2, 0);
  seg2(g, 4.4, '#2c303b', -3, -18 + bob, -4 - stride * 0.4, -9, -6 - stride, -2.5);
  boot(g, -6 - stride, -2, 0.85);
  seg2(g, 4.4, '#4a4436', 2, -18 + bob, 4 + stride * 0.4, -9, 6 + stride, -2.5);
  boot(g, 6 + stride, -2, 0.85);
  g.translate(0, bob);
  // quiver on the back
  rr(g, -11.5, -41, 5.6, 16, 1.6);
  fillOut(g, '#7a5534', 1.2);
  g.fillStyle = '#e6eef6';
  for (const x of [-10.6, -8.6]) g.fillRect(x, -44, 1.2, 4);
  // tunic + leather vest
  g.beginPath();
  g.moveTo(-7, -38);
  g.lineTo(7, -38);
  g.lineTo(8.5, -16);
  g.lineTo(-8.5, -16);
  g.closePath();
  fillOut(g, K.col2, 1.4);
  g.fillStyle = tier >= 2 ? M.a : '#6b4a2b';
  g.fillRect(-6.4, -36.5, 12.8, 12);
  g.fillStyle = K.col;
  g.fillRect(-8.2, -19.2, 16.4, 2.6);
  if (tier === 0) {
    // a hood
    g.beginPath();
    g.arc(1, -44.5, 8.4, 0, TAU);
    fillOut(g, '#6e5a40', 1.3);
    g.beginPath();
    g.arc(2.6, -44, 6, -1.1, 1.3);
    g.closePath();
    g.fillStyle = SKIN;
    g.fill();
    dot(g, 5.6, -44.6, 1.1, '#1d1416');
  } else helmHead(g, tier, K, 0, -44.5, 6.8);
  // the crossbow
  const cx = 5;
  const cy = -31;
  g.save();
  g.translate(cx, cy);
  g.rotate(aim);
  rr(g, -7, -1.8, 21, 3.6, 1.2);
  fillOut(g, '#6b4a2b', 1.2);
  g.strokeStyle = INK;
  g.lineWidth = 4.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(11, -9);
  g.quadraticCurveTo(16, 0, 11, 9);
  g.stroke();
  g.strokeStyle = M.b;
  g.lineWidth = 2.4;
  g.stroke();
  const sx = 11 - 6.5 * loaded;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(11, -9);
  g.lineTo(sx, 0);
  g.lineTo(11, 9);
  g.stroke();
  if (loaded > 0.95) {
    seg(g, 1.3, '#3b2a1c', sx, 0, 17, 0);
    g.beginPath();
    g.moveTo(20, 0);
    g.lineTo(16, -2.4);
    g.lineTo(16, 2.4);
    g.closePath();
    fillOut(g, M.hi, 1);
  }
  g.restore();
  // both hands on the stock
  const ca = Math.cos(aim);
  const sa = Math.sin(aim);
  seg(g, 3.8, shade(K.col2, -0.25), -3, -35, cx - 3 * ca, cy - 3 * sa);
  seg(g, 3.8, K.col2, 3, -35, cx + 7 * ca, cy + 7 * sa);
}

/** Troops without a hero to follow wear their type's colour (Shieldwall blue, Lancers amber, Crossbows green). */
export function troopKit(k: string): Kit {
  const col =
    (GAME_DATA.troops.types as Readonly<Record<string, { col: string } | undefined>>)[k]?.col ?? '#9fb6cc';
  return { col, col2: shade(col, -0.62), hair: '#5a3a24', proj: '#ffffff' };
}

/** One soldier of troop type `k` ('shield' | 'lance' | 'bow'). */
export function drawTroop(g: Ctx2D, k: string, K: Kit, tier: number, o: Pose, charge = 0): void {
  if (k === 'lance') drawCavalry(g, K, tier, o, charge);
  else if (k === 'bow') drawCrossbow(g, K, tier, o);
  else drawInfantry(g, K, tier, o);
}

/** A troop card portrait (`v` = "type:tier"): the soldier in that tier's armour, on their colour. */
export function troopPortrait(cv: HTMLCanvasElement, v: string): void {
  const g = cv.getContext('2d');
  if (!g) return;
  const [k = 'shield', ts = '0'] = v.split(':');
  const tier = tierOf(Number(ts) || 0);
  const K = troopKit(k);
  const W = cv.width;
  const H = cv.height;
  g.clearRect(0, 0, W, H);
  const bg = g.createRadialGradient(W * 0.5, H * 0.38, W * 0.05, W * 0.5, H * 0.55, W * 0.75);
  bg.addColorStop(0, shade(K.col, -0.25));
  bg.addColorStop(1, shade(K.col, -0.82));
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // a lighter glow for Elites, gold dust for Champions, embers for Warlords, frost for Legends
  if (tier >= 4) {
    const rim = g.createRadialGradient(W * 0.5, H * 0.5, W * 0.2, W * 0.5, H * 0.5, W * 0.72);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(1, tier >= 5 ? 'rgba(140,225,255,0.55)' : 'rgba(255,80,60,0.5)');
    g.fillStyle = rim;
    g.fillRect(0, 0, W, H);
  }
  if (tier >= 2) {
    g.fillStyle =
      tier >= 5
        ? 'rgba(200,245,255,0.7)'
        : tier >= 4
          ? 'rgba(255,120,80,0.6)'
          : tier >= 3
            ? 'rgba(255,214,107,0.5)'
            : 'rgba(255,255,255,0.28)';
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.arc(((i * 37) % 100) * W * 0.01, ((i * 53) % 70) * H * 0.01, W * 0.018, 0, TAU);
      g.fill();
    }
  }
  g.fillStyle = 'rgba(230,242,255,0.22)';
  g.beginPath();
  g.ellipse(W * 0.5, H * 0.88, W * 0.38, H * 0.08, 0, 0, TAU);
  g.fill();
  const sc = H / (k === 'lance' ? 86 : 74);
  g.save();
  g.translate(W * (k === 'lance' ? 0.47 : 0.45), H * 0.88);
  g.scale(sc, sc);
  drawTroop(g, k, K, tier, { t: 0.4, p: -1, walk: false, cheer: false, ph: 0 }, k === 'lance' ? 0.45 : 0);
  g.restore();
}

// ------------------------------------------------------------------ beasts

interface Fur {
  body: string;
  belly: string;
  dark: string;
  head: string;
}
export const WOLF_FUR: Fur = { body: '#a9bccf', belly: '#dfe8f0', dark: '#7f93a6', head: '#b6c8d9' };
export const PACK_FUR: Fur = { body: '#8a9eb2', belly: '#c6d4e0', dark: '#5d7287', head: '#97adc1' };

export function drawWolf(g: Ctx2D, o: Pose, busy: boolean, F: Fur = WOLF_FUR): void {
  const t = o.t + o.ph;
  const p = o.p;
  const run = busy || o.walk ? Math.sin(t * 22) : Math.sin(t * 2) * 0.15;
  const lunge = p >= 0 && p < 0.55 ? Math.sin((p / 0.55) * Math.PI) * 0.25 : 0;
  if (o.cheer) g.translate(0, -Math.abs(Math.sin(o.t * 7 + o.ph)) * 6);
  g.rotate(-lunge * 0.4 - (o.cheer ? 0.15 : 0));
  // tail
  const tw = Math.sin(t * 6) * 3;
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 8.2;
  g.beginPath();
  g.moveTo(-22, -26);
  g.quadraticCurveTo(-34, -30 + tw, -38, -40 + tw);
  g.stroke();
  g.strokeStyle = F.dark;
  g.lineWidth = 6;
  g.stroke();
  // legs
  for (const [x, ph] of [
    [-15, 0],
    [12, Math.PI],
    [-8, Math.PI],
    [19, 0],
  ] as const) {
    const sw = Math.sin(ph) * run * 6 + (ph ? run : -run) * 4;
    seg(g, 4.6, F.dark, x, -18, x + sw, -1);
  }
  // body + belly
  g.beginPath();
  g.ellipse(0, -24, 25, 12, 0, 0, TAU);
  fillOut(g, F.body, 1.6);
  g.fillStyle = F.belly;
  g.beginPath();
  g.ellipse(2, -17.5, 17, 5.2, 0, 0, TAU);
  g.fill();
  g.strokeStyle = F.dark;
  g.lineWidth = 1.6;
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    g.moveTo(-14 + k * 7, -34);
    g.lineTo(-10 + k * 7, -28);
    g.stroke();
  }
  // ears, head, snout
  for (const ex of [16, 23]) {
    g.beginPath();
    g.moveTo(ex - 4, -39);
    g.lineTo(ex, -49);
    g.lineTo(ex + 4, -39);
    g.closePath();
    fillOut(g, F.dark, 1.2);
  }
  g.beginPath();
  g.arc(22, -32, 10, 0, TAU);
  g.moveTo(26, -37);
  g.lineTo(41, -29 + lunge * 6);
  g.lineTo(28, -23);
  g.closePath();
  fillOut(g, F.head, 1.5);
  if (p >= 0 && p < 0.6) {
    g.beginPath();
    g.moveTo(28, -28);
    g.lineTo(39, -27);
    g.lineTo(28, -23);
    g.closePath();
    fillOut(g, '#7a2f3a', 1);
    g.fillStyle = '#ffffff';
    g.fillRect(31, -28, 1.4, 2);
    g.fillRect(35, -27.6, 1.4, 2);
  }
  dot(g, 41, -29 + lunge * 6, 1.9, '#1d2733');
  // glowing eye
  g.save();
  g.globalCompositeOperation = 'lighter';
  dot(g, 26, -34, 3.6, 'rgba(127,227,255,0.35)');
  g.restore();
  dot(g, 26, -34, 1.9, '#9ff0ff');
}

export function drawWraith(g: Ctx2D, o: Pose, small = false): void {
  const t = o.t + o.ph;
  const p = o.p;
  g.translate(0, -12 + Math.sin(t * 2.2) * 4);
  const cast = p >= 0 && p < 0.4 ? Math.sin((p / 0.4) * Math.PI) : 0;
  const gr = g.createLinearGradient(0, -64, 0, 0);
  gr.addColorStop(0, small ? 'rgba(200,230,255,0.9)' : 'rgba(228,242,255,0.96)');
  gr.addColorStop(0.7, 'rgba(150,200,240,0.72)');
  gr.addColorStop(1, 'rgba(120,180,230,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(0, -64);
  g.quadraticCurveTo(18, -60, 19, -30);
  for (let k = 0; k <= 6; k++) {
    const x = 19 - k * (38 / 6);
    g.lineTo(x, k % 2 ? -6 + Math.sin(t * 5 + k) * 3 : Math.sin(t * 4 + k) * 3);
  }
  g.lineTo(-19, -30);
  g.quadraticCurveTo(-18, -60, 0, -64);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(40,80,120,0.5)';
  g.lineWidth = 1.4;
  g.stroke();
  // hood + eyes
  g.fillStyle = '#0d1b2c';
  g.beginPath();
  g.ellipse(4, -46, 9, 10, 0, 0, TAU);
  g.fill();
  g.save();
  g.globalCompositeOperation = 'lighter';
  dot(g, 7, -47, 6, 'rgba(120,230,255,0.25)');
  g.restore();
  g.fillStyle = '#8ff0ff';
  g.beginPath();
  g.ellipse(4, -47, 1.8, 2.6, 0, 0, TAU);
  g.ellipse(10, -47, 1.8, 2.6, 0, 0, TAU);
  g.fill();
  // a claw, raised to cast
  g.strokeStyle = 'rgba(210,235,255,0.92)';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(10, -34);
  g.quadraticCurveTo(20, -36 - cast * 10, 26, -30 - cast * 14);
  g.stroke();
  if (cast > 0) dot(g, 27, -31 - cast * 14, 5 * cast + 1, `rgba(190,240,255,${cast.toFixed(2)})`);
}

interface Ice {
  leg: string;
  arm: string;
  body: string;
  facet: string;
  head: string;
  fist: string;
}
export const TITAN_ICE: Ice = {
  leg: '#5f7f99',
  arm: '#6f8ea8',
  body: '#8fb4cc',
  facet: '#7aa0ba',
  head: '#9fc2d8',
  fist: '#7fa4bd',
};
export const GOLEM_ICE: Ice = {
  leg: '#4f6a82',
  arm: '#5c7a94',
  body: '#7899b2',
  facet: '#6688a2',
  head: '#88a9c2',
  fist: '#6b8ea8',
};

export function drawTitan(g: Ctx2D, o: Pose, I: Ice = TITAN_ICE): void {
  const p = o.p;
  const bob = Math.sin(o.t * 2.2 + o.ph) * 1.2;
  const raise = p < 0 ? 0 : p < 0.45 ? ease(p / 0.45) : p < 0.55 ? 1 - ease((p - 0.45) / 0.1) : 0;
  if (o.cheer) g.translate(0, -Math.abs(Math.sin(o.t * 5 + o.ph)) * 5);
  rr(g, -16, -22, 12, 22, 3);
  fillOut(g, I.leg, 1.6);
  rr(g, 5, -22, 12, 22, 3);
  fillOut(g, I.leg, 1.6);
  g.translate(0, bob);
  rr(g, -30, -60, 12, 34, 5);
  fillOut(g, I.arm, 1.6);
  g.beginPath();
  g.moveTo(-22, -68);
  g.lineTo(18, -72);
  g.lineTo(26, -40);
  g.lineTo(18, -18);
  g.lineTo(-20, -18);
  g.lineTo(-26, -42);
  g.closePath();
  fillOut(g, I.body, 1.8);
  g.fillStyle = I.facet;
  g.beginPath();
  g.moveTo(-6, -64);
  g.lineTo(12, -50);
  g.lineTo(-2, -30);
  g.lineTo(-18, -46);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath();
  g.moveTo(4, -70);
  g.lineTo(18, -71);
  g.lineTo(22, -52);
  g.closePath();
  g.fill();
  for (const [x, hh] of [
    [-18, 16],
    [-10, 11],
    [12, 14],
  ] as const) {
    g.beginPath();
    g.moveTo(x - 4, -68);
    g.lineTo(x, -68 - hh);
    g.lineTo(x + 4, -68);
    g.closePath();
    fillOut(g, '#e6f8ff', 1.2);
  }
  rr(g, -2, -85, 19, 17, 4);
  fillOut(g, I.head, 1.6);
  g.save();
  g.globalCompositeOperation = 'lighter';
  dot(g, 11, -78, 7, 'rgba(120,230,255,0.3)');
  g.restore();
  g.fillStyle = '#8ff0ff';
  g.fillRect(7, -80, 3.2, 3.2);
  g.fillRect(12.4, -80, 3.2, 3.2);
  // the front arm, raised for the slam
  g.save();
  g.translate(16, -58);
  g.rotate(-raise * 2.2 + 0.25);
  rr(g, -6, 0, 13, 30, 5);
  fillOut(g, I.fist, 1.6);
  rr(g, -8.5, 26, 18, 14, 4);
  fillOut(g, I.head, 1.6);
  g.restore();
}

// ------------------------------------------------------------------ the Ice Wyrm (alliance boss)

type P2 = readonly [number, number];
/** A point on a cubic Bézier. */
const bz = (v: number, a: P2, b: P2, c: P2, d: P2): P2 => {
  const u = 1 - v;
  const k0 = u * u * u;
  const k1 = 3 * u * u * v;
  const k2 = 3 * u * v * v;
  const k3 = v * v * v;
  return [k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0], k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1]];
};

/** A thick outlined curve (the wyrm's body, neck and tail). */
function tube(g: Ctx2D, w: number, col: string, a: P2, b: P2, c: P2, d: P2): void {
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.bezierCurveTo(b[0], b[1], c[0], c[1], d[0], d[1]);
  g.strokeStyle = INK;
  g.lineWidth = w + 2.6;
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}

/** A frost wing from the shoulder (sx, sy): three bones and a scalloped membrane. */
function wyrmWing(g: Ctx2D, sx: number, sy: number, flap: number, s: number, front: boolean): void {
  const tips: P2[] = [
    [sx - 44 * s, sy - 40 * s + flap],
    [sx - 54 * s, sy - 14 * s + flap * 0.7],
    [sx - 44 * s, sy + 10 * s + flap * 0.4],
  ];
  g.beginPath();
  g.moveTo(sx, sy);
  g.lineTo(tips[0]![0], tips[0]![1]);
  for (let i = 1; i < tips.length; i++) {
    const a = tips[i - 1]!;
    const b = tips[i]!;
    g.quadraticCurveTo((a[0] + b[0]) / 2 + 8 * s, (a[1] + b[1]) / 2, b[0], b[1]);
  }
  g.quadraticCurveTo(sx - 18 * s, sy + 8 * s, sx + 4 * s, sy + 6 * s);
  g.closePath();
  g.fillStyle = front ? 'rgba(196,236,255,0.78)' : 'rgba(120,176,214,0.82)';
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.4;
  g.lineJoin = 'round';
  g.stroke();
  for (const tp of tips) seg(g, 1.6, front ? '#e8f8ff' : '#a9d2ec', sx, sy, tp[0], tp[1]);
}

/**
 * The Ice Wyrm, the weekly alliance boss: a frost serpent rearing out of its coils with ice wings,
 * swept horns and a crown of ice crystals in a cold aura. It rears back and breathes frost when it
 * attacks. About 110 units tall, standing at (0, 0) and facing +x like every figure here.
 */
export function drawWyrm(g: Ctx2D, o: Pose): void {
  const t = o.t + o.ph;
  const p = o.p;
  const rear = p < 0 ? 0 : p < 0.4 ? ease(p / 0.4) : p < 0.75 ? 1 - ease((p - 0.4) / 0.35) : 0;
  const lunge = p >= 0.4 && p < 0.75 ? Math.sin(((p - 0.4) / 0.35) * Math.PI) : 0;
  const jaw = 0.1 + (p < 0 ? 0.04 * Math.sin(t * 2) : 0.5 * lunge);
  const sway = Math.sin(t * 1.5) * 2.4;
  const flap = Math.sin(t * 2.2) * 4;
  if (o.cheer) g.translate(0, -Math.abs(Math.sin(t * 4)) * 3);
  // the cold aura
  g.save();
  g.globalCompositeOperation = 'lighter';
  const au = g.createRadialGradient(2, -62, 6, 2, -62, 70);
  au.addColorStop(0, 'rgba(140,220,255,0.30)');
  au.addColorStop(1, 'rgba(140,220,255,0)');
  g.fillStyle = au;
  g.beginPath();
  g.arc(2, -62, 70, 0, TAU);
  g.fill();
  g.restore();
  // the far wing, the tail coiled on the snow
  wyrmWing(g, -4, -60 - rear * 4, flap, 1, false);
  tube(g, 14, '#4f7fa3', [-20, -8], [-46, -2], [-66, -14], [-52, -26]);
  tube(g, 8, '#5e8fb3', [-52, -26], [-44, -32], [-34, -26], [-38, -20]);
  // the body rising from the coils
  const b0: P2 = [-26, -10];
  const b1: P2 = [6, -2];
  const b2: P2 = [12, -34];
  const b3: P2 = [-2, -50];
  tube(g, 26, '#7fb3d6', b0, b1, b2, b3);
  // belly plates
  g.lineCap = 'butt';
  for (let i = 1; i < 8; i++) {
    const q = bz(i / 8, b0, b1, b2, b3);
    g.fillStyle = '#d9f1ff';
    g.beginPath();
    g.ellipse(q[0] + 7, q[1], 5.5, 2.2, -0.5 + i * 0.12, 0, TAU);
    g.fill();
  }
  // the neck, arching up to the head
  const hx = 18 + sway - rear * 10 + lunge * 8;
  const hy = -86 - rear * 8 + lunge * 4;
  const n0: P2 = b3;
  const n1: P2 = [-12, -62];
  const n2: P2 = [hx - 18, hy + 10];
  const n3: P2 = [hx - 4, hy + 2];
  tube(g, 16, '#86bbdd', n0, n1, n2, n3);
  // ice spines down the back
  for (let i = 0; i < 9; i++) {
    const v = i / 9;
    const q = i < 5 ? bz(v * 1.6, n3, n2, n1, n0) : bz((v - 0.55) * 2, b3, b2, b1, b0);
    const hh = 9 - i * 0.6;
    g.beginPath();
    g.moveTo(q[0] - 9, q[1] - 2);
    g.lineTo(q[0] - 13 - hh * 0.4, q[1] - hh);
    g.lineTo(q[0] - 6, q[1] - 6);
    g.closePath();
    fillOut(g, '#e6f8ff', 1.1);
  }
  // the near wing over the body
  wyrmWing(g, 2, -56 - rear * 4, flap * 1.2, 0.82, true);
  // the head: horns, lower jaw (open to breathe), upper jaw, crown
  g.save();
  g.translate(hx, hy);
  g.rotate(-rear * 0.35 + lunge * 0.12);
  for (const [x0, y0, x1, y1] of [
    [-4, -6, -24, -20],
    [0, -7, -16, -24],
  ] as const) {
    g.beginPath();
    g.moveTo(x0 - 2, y0 + 2);
    g.quadraticCurveTo(x0 - 6, y1 + 6, x1, y1);
    g.quadraticCurveTo(x0 - 1, y0 - 4, x0 + 4, y0);
    g.closePath();
    fillOut(g, '#eaf8ff', 1.2);
  }
  g.save();
  g.translate(-2, 3);
  g.rotate(jaw);
  g.beginPath();
  g.moveTo(-6, -2);
  g.lineTo(20, 0);
  g.lineTo(18, 5);
  g.lineTo(-4, 6);
  g.closePath();
  fillOut(g, '#5f93ba', 1.4);
  g.fillStyle = '#f4fbff';
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    g.moveTo(3 + k * 4.5, 0);
    g.lineTo(5 + k * 4.5, -3);
    g.lineTo(7 + k * 4.5, 0);
    g.fill();
  }
  g.restore();
  g.beginPath();
  g.moveTo(-10, -4);
  g.quadraticCurveTo(-6, -12, 6, -10);
  g.lineTo(24, -3);
  g.lineTo(23, 2);
  g.lineTo(-6, 4);
  g.closePath();
  fillOut(g, '#9fcbe6', 1.5);
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.beginPath();
  g.moveTo(-4, -8);
  g.quadraticCurveTo(4, -11, 14, -7);
  g.lineTo(4, -5);
  g.closePath();
  g.fill();
  // glowing eye
  g.save();
  g.globalCompositeOperation = 'lighter';
  dot(g, 7, -5, 6, 'rgba(120,230,255,0.35)');
  g.restore();
  g.fillStyle = '#8ff0ff';
  g.beginPath();
  g.ellipse(7, -5, 2.6, 1.6, -0.2, 0, TAU);
  g.fill();
  // the crown of ice crystals
  for (const [x, hh, w] of [
    [-2, 14, 3.6],
    [4, 18, 4.2],
    [10, 12, 3.2],
  ] as const) {
    g.beginPath();
    g.moveTo(x - w, -9);
    g.lineTo(x, -9 - hh);
    g.lineTo(x + w, -9);
    g.closePath();
    fillOut(g, '#bff2ff', 1.1);
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.moveTo(x - w * 0.3, -10);
    g.lineTo(x, -9 - hh * 0.8);
    g.lineTo(x + w * 0.15, -10);
    g.fill();
  }
  // frost breath at the open jaw
  if (lunge > 0.05) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const br = g.createRadialGradient(26, 2, 1, 26, 2, 22 * lunge + 4);
    br.addColorStop(0, `rgba(230,250,255,${(0.9 * lunge).toFixed(2)})`);
    br.addColorStop(1, 'rgba(150,220,255,0)');
    g.fillStyle = br;
    g.beginPath();
    g.arc(26, 2, 22 * lunge + 4, 0, TAU);
    g.fill();
    g.restore();
  }
  g.restore();
}

// ------------------------------------------------------------------ banner

const EMBLEM: Readonly<Record<string, string>> = { shield: 'shield', lance: 'horse', bow: 'bow' };

/** A squad's banner on a pole held at (0, 0): the leader's colours and the troop emblem. */
export function drawBanner(g: Ctx2D, K: Kit, troop: string, t: number, ph: number): void {
  seg(g, 1.8, '#6b4a2b', 0, 0, 0, -50);
  dot(g, 0, -51, 2.2, '#ffcf5a');
  const w = Math.sin(t * 4 + ph) * 2.4;
  const w2 = Math.sin(t * 4 + ph + 1.4) * 2.4;
  g.beginPath();
  g.moveTo(0, -49);
  g.quadraticCurveTo(-10, -49 + w, -21, -48 + w2);
  g.lineTo(-19, -36 + w2);
  g.lineTo(-21, -27 + w2);
  g.quadraticCurveTo(-10, -30 + w, 0, -31);
  g.closePath();
  fillOut(g, K.col2, 1.3);
  g.fillStyle = K.col;
  g.fillRect(-2.4, -49, 2.4, 18);
  // the emblem
  const ex = -10;
  const ey = -40 + (w + w2) * 0.5;
  g.fillStyle = K.col;
  g.strokeStyle = K.col;
  g.lineWidth = 1.4;
  switch (EMBLEM[troop]) {
    case 'shield':
      g.beginPath();
      g.moveTo(ex - 4, ey - 4);
      g.lineTo(ex + 4, ey - 4);
      g.lineTo(ex + 4, ey + 1);
      g.lineTo(ex, ey + 5);
      g.lineTo(ex - 4, ey + 1);
      g.closePath();
      g.fill();
      break;
    case 'horse':
      g.beginPath();
      g.arc(ex, ey, 4, Math.PI * 0.85, Math.PI * 2.15);
      g.stroke();
      break;
    default:
      g.beginPath();
      g.moveTo(ex - 4, ey + 3);
      g.lineTo(ex + 4, ey - 3);
      g.moveTo(ex - 3, ey - 4);
      g.quadraticCurveTo(ex + 3, ey - 2, ex + 3, ey + 4);
      g.stroke();
  }
}

// ------------------------------------------------------------------ the battlefield

/**
 * The battlefield, painted once per size: night sky with aurora, mountains, the town's palisade
 * and torches behind the player's army, ice spires (beasts) or a war camp (rivals) behind the
 * enemy, and a trampled snowfield with rocks and broken spears.
 */
export function paintField(w: number, h: number, dpr: number, rivals: boolean): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const g: CanvasRenderingContext2D | null = c.getContext('2d');
  if (!g) return null;
  g.scale(dpr, dpr);
  const horizon = h * 0.5;
  const sky = g.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#081222');
  sky.addColorStop(1, '#1e3a58');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  for (const [col, y, a] of [
    ['94,234,212', 0.16, 0.16],
    ['167,139,250', 0.26, 0.1],
  ] as const) {
    g.strokeStyle = `rgba(${col},${a})`;
    g.lineWidth = h * 0.08;
    g.lineCap = 'round';
    g.beginPath();
    for (let x = -20; x <= w + 20; x += 20) {
      const yy = h * y + Math.sin(x * 0.012 + y * 9) * h * 0.04;
      if (x === -20) g.moveTo(x, yy);
      else g.lineTo(x, yy);
    }
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(255,255,255,0.7)';
  for (let k = 0; k < Math.round(w / 9); k++) {
    g.beginPath();
    g.arc((k * 97.3) % w, ((k * 53.7) % (horizon * 0.75)) + 2, (k % 3) * 0.35 + 0.4, 0, TAU);
    g.fill();
  }
  for (const [col, top, step, cap] of [
    ['#1b3150', 0.2, 0.17, 0.5],
    ['#223f60', 0.3, 0.12, 0.42],
  ] as const) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, horizon);
    let x = 0;
    let k = 0;
    const peaks: [number, number][] = [];
    while (x <= w + 40) {
      const py = h * (top + ((k * 37) % 10) / 100);
      peaks.push([x, py]);
      g.lineTo(x, py);
      x += w * step * 0.5;
      g.lineTo(x, horizon - h * 0.04);
      x += w * step * 0.5;
      k++;
    }
    g.lineTo(w, horizon);
    g.closePath();
    g.fill();
    g.fillStyle = `rgba(230,242,255,${cap})`;
    for (const [px, py] of peaks) {
      const d = (horizon - py) * 0.22;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + d * 0.9, py + d);
      g.lineTo(px - d * 0.9, py + d);
      g.closePath();
      g.fill();
    }
  }
  g.fillStyle = '#12243a';
  for (let k = 0; k < Math.round(w / 24); k++) {
    const x = (k * 61.7) % w;
    const th = h * (0.05 + ((k * 13) % 7) / 100);
    g.beginPath();
    g.moveTo(x, horizon - th);
    g.lineTo(x + th * 0.32, horizon + 2);
    g.lineTo(x - th * 0.32, horizon + 2);
    g.closePath();
    g.fill();
  }
  // the town's palisade, a watchtower and torches behind the player's army
  const ph = h * 0.075;
  g.fillStyle = '#3a2a1e';
  for (let x = -4; x < w * 0.24; x += 7) {
    const top = horizon - ph - ((x * 7) % 5);
    g.beginPath();
    g.moveTo(x, horizon + 2);
    g.lineTo(x, top + 3);
    g.lineTo(x + 3, top);
    g.lineTo(x + 6, top + 3);
    g.lineTo(x + 6, horizon + 2);
    g.closePath();
    g.fill();
  }
  const tx = w * 0.12;
  g.fillStyle = '#2e2118';
  g.fillRect(tx - 7, horizon - ph * 2.2, 14, ph * 2.2);
  g.beginPath();
  g.moveTo(tx - 11, horizon - ph * 2.2);
  g.lineTo(tx, horizon - ph * 3);
  g.lineTo(tx + 11, horizon - ph * 2.2);
  g.closePath();
  g.fill();
  g.globalCompositeOperation = 'lighter';
  for (const x of [w * 0.05, tx, w * 0.21]) {
    const y = x === tx ? horizon - ph * 1.8 : horizon - ph * 1.05;
    const gl = g.createRadialGradient(x, y, 0, x, y, h * 0.16);
    gl.addColorStop(0, 'rgba(255,190,110,0.55)');
    gl.addColorStop(1, 'rgba(255,140,60,0)');
    g.fillStyle = gl;
    g.fillRect(x - h * 0.16, y - h * 0.16, h * 0.32, h * 0.32);
    g.fillStyle = 'rgba(255,220,150,0.95)';
    g.beginPath();
    g.arc(x, y, 1.8, 0, TAU);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  if (rivals) {
    // a rival war camp: tents with red pennants
    for (let k = 0; k < 4; k++) {
      const x = w * (0.8 + k * 0.055);
      const s = h * (0.07 + (k % 2) * 0.015);
      g.fillStyle = k % 2 ? '#5a2a30' : '#6e343a';
      g.beginPath();
      g.moveTo(x - s, horizon + 2);
      g.lineTo(x, horizon - s);
      g.lineTo(x + s, horizon + 2);
      g.closePath();
      g.fill();
      g.strokeStyle = '#3a2a1e';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x, horizon - s);
      g.lineTo(x, horizon - s * 1.6);
      g.stroke();
      g.fillStyle = '#ff5a6e';
      g.beginPath();
      g.moveTo(x, horizon - s * 1.6);
      g.lineTo(x + s * 0.5, horizon - s * 1.45);
      g.lineTo(x, horizon - s * 1.3);
      g.closePath();
      g.fill();
    }
  } else {
    // ice spires where the beasts come from, with a cold glow
    g.globalCompositeOperation = 'lighter';
    const gl = g.createRadialGradient(w * 0.88, horizon, 0, w * 0.88, horizon, h * 0.35);
    gl.addColorStop(0, 'rgba(120,220,255,0.3)');
    gl.addColorStop(1, 'rgba(120,220,255,0)');
    g.fillStyle = gl;
    g.fillRect(w * 0.88 - h * 0.35, horizon - h * 0.35, h * 0.7, h * 0.7);
    g.globalCompositeOperation = 'source-over';
    for (let k = 0; k < 7; k++) {
      const x = w * (0.76 + k * 0.04);
      const s = h * (0.06 + ((k * 5) % 4) * 0.03);
      g.fillStyle = k % 2 ? '#7fb4d6' : '#a6d4ee';
      g.beginPath();
      g.moveTo(x - s * 0.22, horizon + 2);
      g.lineTo(x, horizon - s * 1.4);
      g.lineTo(x + s * 0.22, horizon + 2);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.beginPath();
      g.moveTo(x, horizon - s * 1.4);
      g.lineTo(x + s * 0.22, horizon + 2);
      g.lineTo(x + s * 0.06, horizon + 2);
      g.closePath();
      g.fill();
    }
  }
  // the snowfield
  const gr = g.createLinearGradient(0, horizon, 0, h);
  gr.addColorStop(0, '#9cb5ce');
  gr.addColorStop(0.3, '#cbdcec');
  gr.addColorStop(1, '#eaf2fa');
  g.fillStyle = gr;
  g.fillRect(0, horizon, w, h - horizon);
  // mist on the horizon
  const mist = g.createLinearGradient(0, horizon - h * 0.05, 0, horizon + h * 0.08);
  mist.addColorStop(0, 'rgba(210,228,245,0)');
  mist.addColorStop(0.5, 'rgba(210,228,245,0.5)');
  mist.addColorStop(1, 'rgba(210,228,245,0)');
  g.fillStyle = mist;
  g.fillRect(0, horizon - h * 0.05, w, h * 0.13);
  // the trampled middle of the field
  g.fillStyle = 'rgba(110,135,165,0.16)';
  g.beginPath();
  g.ellipse(w / 2, h * 0.8, w * 0.3, h * 0.13, 0, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(110,140,170,0.22)';
  g.lineWidth = 1.2;
  for (let k = 0; k < 6; k++) {
    const y = horizon + (h - horizon) * (0.14 + k * 0.15);
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= w; x += 30) g.lineTo(x, y + Math.sin(x * 0.02 + k) * 3);
    g.stroke();
  }
  // footprints, rocks and broken spears
  g.fillStyle = 'rgba(90,115,145,0.2)';
  for (let k = 0; k < Math.round(w / 14); k++) {
    const x = (k * 71.3) % w;
    const y = horizon + (h - horizon) * (0.2 + ((k * 37) % 70) / 100);
    g.beginPath();
    g.ellipse(x, y, 2.2, 1, 0, 0, TAU);
    g.ellipse(x + 5, y + 2, 2.2, 1, 0, 0, TAU);
    g.fill();
  }
  for (let k = 0; k < 6; k++) {
    const x = w * (0.08 + ((k * 0.17) % 0.86));
    const y = horizon + (h - horizon) * (0.1 + ((k * 29) % 30) / 100);
    const r = h * (0.016 + (k % 3) * 0.006);
    g.fillStyle = '#5f7289';
    g.beginPath();
    g.ellipse(x, y, r * 1.6, r, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#f2f7fc';
    g.beginPath();
    g.ellipse(x - r * 0.2, y - r * 0.5, r * 1.2, r * 0.45, 0, 0, TAU);
    g.fill();
  }
  // spears left in the snow from an older battle, out at the edges of the field: a shaft with an
  // iron head, its foot buried in a little drift (not bare lines that read as glitches in the sky)
  g.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    const x = w * [0.05, 0.13, 0.87, 0.95][k]!;
    const y = horizon + (h - horizon) * (0.34 + (k % 2) * 0.16);
    const a = [-0.32, 0.22, -0.2, 0.3][k]!;
    const len = h * (0.13 + (k % 2) * 0.03);
    const tx = x + Math.sin(a) * len;
    const ty = y - Math.cos(a) * len;
    g.strokeStyle = '#6b4a2e';
    g.lineWidth = Math.max(1.6, h * 0.008);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(tx, ty);
    g.stroke();
    const hx = Math.sin(a);
    const hy = -Math.cos(a);
    const sz = h * 0.022;
    g.fillStyle = '#c9d6e2';
    g.beginPath();
    g.moveTo(tx + hx * sz * 1.6, ty + hy * sz * 1.6);
    g.lineTo(tx - hy * sz * 0.45, ty + hx * sz * 0.45);
    g.lineTo(tx + hy * sz * 0.45, ty - hx * sz * 0.45);
    g.closePath();
    g.fill();
    if (k % 2) {
      // a torn pennant under the head
      g.fillStyle = 'rgba(150,60,50,0.85)';
      g.beginPath();
      g.moveTo(tx - hx * sz * 0.4, ty - hy * sz * 0.4);
      g.lineTo(tx - hx * sz * 0.4 + sz * 1.4, ty - hy * sz * 0.4 + sz * 0.5);
      g.lineTo(tx - hx * sz * 1.6, ty - hy * sz * 1.6);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#eef4fa';
    g.beginPath();
    g.ellipse(x, y, h * 0.03, h * 0.011, 0, 0, TAU);
    g.fill();
  }
  const v = g.createRadialGradient(w / 2, h * 0.6, h * 0.3, w / 2, h * 0.6, w * 0.7);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(4,10,20,0.45)');
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  return c;
}
