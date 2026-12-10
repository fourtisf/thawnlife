/**
 * Fighters: heroes (anime chibi), troops (Shieldwall infantry, Lancer cavalry, Crossbows) and
 * frost beasts with their packs, in a cartoon style with dark outlines, plus the battlefield behind
 * them. The battle stage, the War Camp's cards and yard, and the recruits marching on the city map
 * all draw with them. Each figure painter draws one figure standing at (0, 0) and facing +x, in its
 * own units (a hero is about 72 tall, 80 with headwear); the caller scales, mirrors and places it.
 */
import { GAME_DATA } from '@thawline/content';
import type { Ctx2D } from '../ctx';
import { outfitArt } from './outfit-art';
import { outfitAura, outfitSparks } from './outfit-fx';

const TAU = Math.PI * 2;
const INK = 'rgba(12,18,30,0.9)';
const SKIN = '#f2c9a0';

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

/*
 * Heroes are anime chibi: a big head in three-quarter view (about a third of the figure), large
 * eyes with a coloured iris and catchlights, layered hair with a sheen, a cel-shaded outfit in the
 * kit's colours with gold trims, mitten hands, shaped boots and a flowing cape. The feet stand on
 * (0, 0) and the figure faces +x; the head reaches about y = -71, headwear about -80.
 */

/** The head: centre and radius, before the breathing bob. */
const HX = 2.5;
const HY = -56.5;
const HR = 11.5;
/** Where the upper body pivots when the hero leans into a blow. */
const HIP = -22;
const GOLD = '#ffcf5a';
const GOLD_D = '#c8902a';
const LEATHER = '#4a3326';
const LASH = '#1c1424';

type Cut = 'long' | 'braid' | 'short' | 'top' | 'bun' | 'hood' | 'wolf' | 'cap';
type Mood = 'idle' | 'blink' | 'fierce' | 'happy';

/** What the kit does not carry: skin tone, iris, haircut and the cut of the clothes. */
interface Look {
  skin: string;
  eye: string;
  cut: Cut;
  /** A long robe (its hem at the knees). */
  robe?: boolean;
  /** A steel pauldron on the weapon shoulder. */
  steel?: boolean;
  /** Lashes with a flick at the outer corner. */
  lash?: boolean;
}

const LOOKS: Readonly<Record<string, Look>> = {
  sera: { skin: '#f8d6b8', eye: '#ff9a2a', cut: 'long', robe: true, lash: true },
  kaia: { skin: '#f8d8c0', eye: '#9a6aff', cut: 'long', lash: true },
  bram: { skin: '#efbf98', eye: '#3a86d8', cut: 'short', steel: true },
  nika: { skin: '#f8d8c0', eye: '#1fb890', cut: 'hood', lash: true },
  lyra: { skin: '#fadcc4', eye: '#2fae6e', cut: 'long', robe: true, lash: true },
  oren: { skin: '#b9805a', eye: '#6a3c22', cut: 'short' },
  dax: { skin: '#f2c6a0', eye: '#3a7ac8', cut: 'cap', steel: true },
  kenji: { skin: '#efbf94', eye: '#b03430', cut: 'top', steel: true },
  solenne: { skin: '#b4794c', eye: '#f0a020', cut: 'braid', steel: true, lash: true },
  torvin: { skin: '#efc6a2', eye: '#3aa0e0', cut: 'wolf' },
  zara: { skin: '#f8d4b6', eye: '#6cbc2c', cut: 'bun', lash: true },
  ivy: { skin: '#f8d6b8', eye: '#2fa848', cut: 'long', robe: true, lash: true },
  pip: { skin: '#f6caa6', eye: '#4a7aa8', cut: 'cap' },
  hal: { skin: '#efbe96', eye: '#6a4626', cut: 'cap' },
  finn: { skin: '#f8d4b2', eye: '#2a9ee0', cut: 'cap' },
};
const PLAIN: Look = { skin: SKIN, eye: '#4a7aa8', cut: 'short' };

/** Heroes who hold a staff upright, its orb above the hand. */
const STAFF = new Set(['sera', 'lyra', 'ivy']);
/** Heroes who thrust a spear rather than swing. */
const SPEAR = new Set(['solenne', 'torvin']);
/** Heroes who throw what they hold (a bomb, a flask). */
const THROW = new Set(['oren', 'zara']);
/** Heroes who draw a string with the other hand. */
const DRAW = new Set(['kaia', 'nika', 'finn']);

/** Outline the union of the current path's pieces (a wide stroke under the fill), then fill. */
function merged(g: Ctx2D, col: string, w = 1.3): void {
  g.strokeStyle = INK;
  g.lineWidth = w * 2;
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = col;
  g.fill();
}

/**
 * Adds a tapered lock to the path: `w` wide at (x0, y0), pointed at (x1, y1), bowed by `bend`.
 * Every piece that `merged` fills together winds clockwise on screen (as `arc` does), so where
 * pieces overlap the fill adds up instead of cancelling into a hole.
 */
function lock(g: Ctx2D, x0: number, y0: number, x1: number, y1: number, w: number, bend: number): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const mx = (x0 + x1) / 2 + nx * bend;
  const my = (y0 + y1) / 2 + ny * bend;
  g.moveTo(x0 - (nx * w) / 2, y0 - (ny * w) / 2);
  g.quadraticCurveTo(mx - nx * w * 0.32, my - ny * w * 0.32, x1, y1);
  g.quadraticCurveTo(mx + nx * w * 0.32, my + ny * w * 0.32, x0 + (nx * w) / 2, y0 + (ny * w) / 2);
  g.closePath();
}

/** Locks in head radii round (x, y): [root x, root y, tip x, tip y, width, bend]. */
type Locks = readonly (readonly [number, number, number, number, number, number])[];

function addLocks(g: Ctx2D, x: number, y: number, r: number, L: Locks, sw = 0): void {
  for (const [a, b, c, d, w, k] of L)
    lock(g, x + a * r, y + b * r, x + c * r + sw * Math.max(0, d), y + d * r, w * r, k * r);
}

/** The fringe over the brow and the side locks by the cheeks, from the far side round. */
const FRINGE: Locks = [
  [0.9, -0.52, 1.02, 0.62, 0.36, 0.05],
  [0.74, -0.68, 0.76, -0.02, 0.42, -0.04],
  [0.48, -0.76, 0.42, 0.24, 0.4, -0.05],
  [0.18, -0.76, 0.1, -0.04, 0.5, -0.05],
  [-0.14, -0.7, -0.26, 0.08, 0.42, -0.06],
  [-0.4, -0.46, -0.5, 0.82, 0.36, -0.05],
];
/** Longer side locks for the long-haired, down to the shoulders. */
const LONG_SIDES: Locks = [
  [0.88, -0.3, 1.06, 1.3, 0.4, 0.08],
  [-0.42, -0.3, -0.58, 1.45, 0.42, -0.1],
];
/** A short, spiky cut: a fringe of points and a few at the nape. */
const SPIKY: Locks = [
  [0.86, -0.56, 1.04, 0.3, 0.38, 0.06],
  [0.66, -0.74, 0.7, 0.02, 0.44, -0.04],
  [0.38, -0.84, 0.36, 0.14, 0.44, -0.08],
  [0.08, -0.84, -0.04, -0.06, 0.48, -0.08],
  [-0.22, -0.76, -0.4, 0.0, 0.44, -0.08],
  [-0.62, -0.5, -1.02, 0.36, 0.5, -0.08],
  [-0.4, -0.92, -0.98, -0.48, 0.5, -0.1],
  [-0.05, -1.0, -0.3, -1.3, 0.3, 0.06],
];
/** Kenji: swept back to the topknot, a couple of strands over the brow. */
const SWEPT: Locks = [
  [0.86, -0.5, 1.06, 0.52, 0.4, 0.06],
  [0.7, -0.76, 0.86, 0.08, 0.46, 0.02],
  [0.44, -0.86, 0.46, 0.32, 0.46, -0.06],
  [0.16, -0.88, 0.08, -0.04, 0.52, -0.08],
  [-0.14, -0.82, -0.34, 0.0, 0.48, -0.1],
  [-0.42, -0.55, -0.52, 0.76, 0.36, -0.05],
  [-0.55, -0.7, -1.16, -0.3, 0.46, -0.1],
  [-0.62, -0.3, -1.12, 0.3, 0.42, -0.08],
  [-0.3, -0.98, -0.85, -0.95, 0.4, -0.1],
];

/** The skull under the hair: from behind the ear, over the top, to the far temple. */
function capPath(g: Ctx2D, x: number, y: number, r: number, low: number): void {
  g.moveTo(x - r * 0.96, y + r * low);
  g.bezierCurveTo(x - r * 1.22, y - r * 1.22, x + r * 0.72, y - r * 1.58, x + r * 1.12, y - r * 0.3);
  g.quadraticCurveTo(x + r * 0.4, y - r * 0.62, x - r * 0.4, y - r * 0.3);
  g.quadraticCurveTo(x - r * 0.7, y + r * 0.1, x - r * 0.96, y + r * low);
  g.closePath();
}

/** The sheen on the hair: a bright band across the crown and a glint. */
function sheen(g: Ctx2D, x: number, y: number, r: number, hair: string): void {
  // black hair shines blue
  const n = parseInt(hair.slice(1, 7), 16);
  const dark = ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255) < 150;
  g.strokeStyle = dark ? '#6c7cae' : shade(hair, 0.55);
  g.lineCap = 'round';
  g.lineWidth = r * 0.13;
  g.beginPath();
  g.arc(x - r * 0.05, y - r * 0.12, r * 0.84, Math.PI * 1.13, Math.PI * 1.36);
  g.stroke();
  g.beginPath();
  g.arc(x - r * 0.05, y - r * 0.12, r * 0.84, Math.PI * 1.44, Math.PI * 1.6);
  g.stroke();
  dot(g, x + r * 0.62, y - r * 0.78, r * 0.07, 'rgba(255,255,255,0.9)');
}

/** Hair behind the head and shoulders (long hair, a braid, a bun, the back of a hood). */
function hairBack(g: Ctx2D, id: string, cut: Cut, K: Kit, x: number, y: number, sw: number): void {
  const r = HR;
  const dk = shade(K.hair, -0.2);
  if (cut === 'long') {
    g.beginPath();
    g.ellipse(x - r * 0.12, y - r * 0.15, r * 1.12, r * 1.08, 0, 0, TAU);
    addLocks(
      g,
      x,
      y,
      r,
      [
        [-0.5, -0.5, -1.3, 2.25, 1.0, -0.28],
        [-0.15, -0.3, -0.85, 2.45, 1.0, -0.12],
        [0.2, -0.2, -0.3, 2.2, 0.8, -0.06],
        [0.7, 0.1, 0.95, 1.7, 0.5, 0.1],
      ],
      sw,
    );
    merged(g, dk);
    // a darker fall of strands inside the mass
    g.strokeStyle = shade(K.hair, -0.38);
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(x - r * 0.75, y + r * 0.6);
    g.quadraticCurveTo(x - r * 0.95 + sw * 0.4, y + r * 1.5, x - r * 1.05 + sw, y + r * 2.05);
    g.moveTo(x - r * 0.3, y + r * 0.9);
    g.quadraticCurveTo(x - r * 0.45 + sw * 0.4, y + r * 1.7, x - r * 0.6 + sw * 0.8, y + r * 2.2);
    g.stroke();
  } else if (cut === 'braid') {
    g.beginPath();
    g.ellipse(x - r * 0.12, y - r * 0.12, r * 1.1, r * 1.06, 0, 0, TAU);
    merged(g, dk);
    // the braid, swinging down her back
    for (let k = 0; k < 5; k++) {
      const f = k / 4;
      g.beginPath();
      g.ellipse(
        x - r * (0.78 + f * 0.32) + sw * f,
        y + r * (0.55 + k * 0.38),
        r * (0.3 - f * 0.05),
        r * 0.24,
        -0.5,
        0,
        TAU,
      );
      fillOut(g, k % 2 ? K.hair : shade(K.hair, -0.1), 1.1);
    }
    const tx = x - r * 1.12 + sw;
    const ty = y + r * 2.25;
    g.beginPath();
    lock(g, tx, ty - 1, tx - 1.5, ty + 5.5, 3.4, -0.6);
    fillOut(g, K.hair, 1.1);
    dot(g, tx, ty - 1.4, 1.5, GOLD);
  } else if (cut === 'bun') {
    g.beginPath();
    g.ellipse(x - r * 0.12, y - r * 0.12, r * 1.1, r * 1.06, 0, 0, TAU);
    addLocks(g, x, y, r, [[-0.6, 0.2, -0.95, 1.05, 0.5, -0.1]], sw * 0.5);
    merged(g, dk);
  } else if (cut === 'hood') {
    // the hood's back, falling to the shoulders
    g.beginPath();
    g.moveTo(x + r * 0.9, y - r * 0.5);
    g.bezierCurveTo(x + r * 0.6, y - r * 1.55, x - r * 1.45, y - r * 1.45, x - r * 1.42, y - r * 0.1);
    g.quadraticCurveTo(x - r * 1.5 + sw * 0.3, y + r * 1.0, x - r * 1.05 + sw * 0.5, y + r * 1.55);
    g.lineTo(x + r * 0.2, y + r * 1.2);
    g.closePath();
    fillOut(g, shade(K.col, -0.42), 1.3);
    // a long white strand from under the hood
    g.beginPath();
    lock(g, x - r * 0.55, y + r * 0.2, x - r * 0.7 + sw * 0.6, y + r * 1.75, r * 0.4, -r * 0.1);
    merged(g, K.hair, 1.1);
  } else if (cut === 'wolf') {
    // the pelt down his back
    g.beginPath();
    g.moveTo(x + r * 0.9, y - r * 0.6);
    g.bezierCurveTo(x + r * 0.5, y - r * 1.55, x - r * 1.5, y - r * 1.4, x - r * 1.45, y);
    g.quadraticCurveTo(x - r * 1.55 + sw * 0.3, y + r * 1.1, x - r * 1.2 + sw * 0.5, y + r * 1.7);
    g.lineTo(x - r * 0.9 + sw * 0.4, y + r * 1.45);
    g.lineTo(x - r * 0.75 + sw * 0.4, y + r * 1.75);
    g.lineTo(x + r * 0.1, y + r * 1.2);
    g.closePath();
    fillOut(g, '#7d8a96', 1.3);
  }
  if (id === 'kenji') {
    // the topknot, tied with a crimson cord
    g.beginPath();
    g.ellipse(x - r * 0.28, y - r * 1.12, r * 0.3, r * 0.36, -0.5, 0, TAU);
    lock(g, x - r * 0.42, y - r * 1.3, x - r * 1.0 + sw * 0.4, y - r * 1.25, r * 0.34, -r * 0.12);
    merged(g, K.hair, 1.1);
    seg(g, 1.6, K.col, x - r * 0.12, y - r * 0.98, x - r * 0.44, y - r * 1.22);
  }
}

/** The face: skin (shaded toward the back), eyes, blush, nose and mouth. */
function face(g: Ctx2D, L: Look, K: Kit, x: number, y: number, mood: Mood, shout: boolean): void {
  const r = HR;
  const skin = L.skin;
  const skinD = shade(skin, -0.16);
  g.beginPath();
  g.moveTo(x - r, y + r * 0.05);
  g.bezierCurveTo(x - r, y - r * 1.36, x + r * 1.02, y - r * 1.36, x + r * 1.02, y - r * 0.05);
  g.bezierCurveTo(x + r * 1.03, y + r * 0.5, x + r * 0.82, y + r * 0.86, x + r * 0.42, y + r * 1.02);
  g.quadraticCurveTo(x - r * 0.18, y + r * 1.02, x - r * 0.62, y + r * 0.66);
  g.quadraticCurveTo(x - r * 1.0, y + r * 0.38, x - r, y + r * 0.05);
  g.closePath();
  fillOut(g, skin, 1.4);
  // the shaded side, toward the back of the head
  g.fillStyle = skinD;
  g.beginPath();
  g.moveTo(x - r * 0.62, y + r * 0.64);
  g.quadraticCurveTo(x - r * 0.98, y + r * 0.36, x - r * 0.98, y);
  g.lineTo(x - r * 0.6, y);
  g.quadraticCurveTo(x - r * 0.7, y + r * 0.4, x - r * 0.38, y + r * 0.78);
  g.closePath();
  g.fill();
  const iris = K.skin ? shade(K.col, -0.12) : L.eye;
  const ey = y + r * 0.29;
  animeEye(g, x + r * 0.08, ey, r * 0.39, r * 0.55, iris, mood, !!L.lash);
  animeEye(g, x + r * 0.72, ey, r * 0.28, r * 0.53, iris, mood, !!L.lash);
  // blush
  g.fillStyle = 'rgba(255,110,120,0.32)';
  g.beginPath();
  g.ellipse(x - r * 0.04, y + r * 0.66, r * 0.2, r * 0.09, 0, 0, TAU);
  g.ellipse(x + r * 0.8, y + r * 0.66, r * 0.13, r * 0.08, 0, 0, TAU);
  g.fill();
  // nose
  dot(g, x + r * 0.5, y + r * 0.52, r * 0.045, shade(skin, -0.32));
  mouthAt(g, x + r * 0.44, y + r * 0.8, shout, mood === 'happy');
}

/** One anime eye centred on (x, y): a coloured iris, a pupil, catchlights, a heavy upper lash. */
function animeEye(
  g: Ctx2D,
  x: number,
  y: number,
  w: number,
  h: number,
  iris: string,
  mood: Mood,
  flick: boolean,
): void {
  if (mood === 'blink' || mood === 'happy') {
    g.strokeStyle = LASH;
    g.lineWidth = 1.3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x - w * 0.55, y + h * 0.05);
    if (mood === 'happy') g.quadraticCurveTo(x, y - h * 0.55, x + w * 0.55, y + h * 0.05);
    else g.quadraticCurveTo(x, y + h * 0.3, x + w * 0.55, y);
    g.stroke();
    return;
  }
  if (mood === 'fierce') {
    // narrowed: the eye is shorter and sits a little lower
    y += h * 0.1;
    h *= 0.8;
  }
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(x, y, w * 0.52, h * 0.5, 0, 0, TAU);
  g.fill();
  const ix = x + w * 0.06;
  const iy = y + h * 0.04;
  g.fillStyle = iris;
  g.beginPath();
  g.ellipse(ix, iy, w * 0.42, h * 0.46, 0, 0, TAU);
  g.fill();
  g.fillStyle = shade(iris, -0.5);
  g.beginPath();
  g.ellipse(ix, iy, w * 0.42, h * 0.46, 0, Math.PI, TAU);
  g.fill();
  g.beginPath();
  g.ellipse(ix + w * 0.02, iy + h * 0.06, w * 0.2, h * 0.24, 0, 0, TAU);
  g.fillStyle = '#160c1c';
  g.fill();
  g.fillStyle = shade(iris, 0.5);
  g.beginPath();
  g.ellipse(ix, iy + h * 0.3, w * 0.26, h * 0.1, 0, 0, TAU);
  g.fill();
  dot(g, x - w * 0.12, y - h * 0.14, Math.max(0.65, w * 0.2), '#ffffff');
  dot(g, x + w * 0.22, y + h * 0.18, Math.max(0.35, w * 0.09), '#ffffff');
  // the upper lash, thick, with a flick at the outer corner
  const top = y - h * 0.5;
  g.fillStyle = LASH;
  g.beginPath();
  g.moveTo(x - w * 0.62, top + h * 0.26);
  g.quadraticCurveTo(x - w * 0.1, top - h * 0.12, x + w * 0.6, top + h * 0.1);
  if (flick) g.lineTo(x + w * 0.86, top - h * 0.04);
  g.lineTo(x + w * 0.62, top + h * 0.24);
  g.quadraticCurveTo(x - w * 0.1, top + h * 0.06, x - w * 0.62, top + h * 0.26);
  g.fill();
}

/** A small mouth: a smile, or open (a shout, a cheer). */
function mouthAt(g: Ctx2D, x: number, y: number, open: boolean, happy: boolean): void {
  if (open) {
    g.beginPath();
    g.moveTo(x - 1.5, y - 0.5);
    g.quadraticCurveTo(x, y - (happy ? 0.2 : 0.9), x + 1.5, y - 0.5);
    g.quadraticCurveTo(x + 1.1, y + 2.2, x, y + 2.2);
    g.quadraticCurveTo(x - 1.1, y + 2.2, x - 1.5, y - 0.5);
    g.fillStyle = '#6a2232';
    g.fill();
    dot(g, x + 0.1, y + 1.4, 0.75, '#ff8a96');
    return;
  }
  g.strokeStyle = '#8a3a34';
  g.lineWidth = 0.9;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 1.3, y - 0.3);
  g.quadraticCurveTo(x, y + 0.8, x + 1.2, y - 0.4);
  g.stroke();
}

/** Brows over the fringe: soft arcs, angled down toward the nose in a fight. */
function brows(g: Ctx2D, x: number, y: number, col: string, mood: Mood): void {
  const r = HR;
  const by = y - r * 0.12;
  const f = mood === 'fierce' ? 1 : 0;
  g.strokeStyle = col;
  g.lineWidth = 1;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - r * 0.12, by - r * 0.02);
  g.quadraticCurveTo(x + r * 0.08, by - r * 0.1, x + r * 0.28, by + f * r * 0.12);
  g.moveTo(x + r * 0.6, by + f * r * 0.1);
  g.quadraticCurveTo(x + r * 0.74, by - r * 0.08, x + r * 0.88, by - r * 0.02);
  g.stroke();
}

/** Hair over the face: the crown, the fringe and the side locks, with a sheen. */
function hairFront(g: Ctx2D, cut: Cut, K: Kit, x: number, y: number, sw: number): void {
  const r = HR;
  if (cut === 'wolf' || cut === 'hood') {
    // only a fringe shows under the hood
    g.beginPath();
    addLocks(g, x, y, r, FRINGE.slice(1, 5));
    if (cut === 'wolf') addLocks(g, x, y, r, [[-0.44, -0.3, -0.62, 0.62, 0.42, -0.06]]);
    else addLocks(g, x, y, r, [[0.86, -0.4, 1.0, 0.5, 0.34, 0.05]]);
    merged(g, K.hair, 1.1);
    return;
  }
  g.beginPath();
  capPath(g, x, y, r, cut === 'long' ? 0.5 : 0.62);
  if (cut === 'short') addLocks(g, x, y, r, SPIKY);
  else if (cut === 'top') addLocks(g, x, y, r, SWEPT);
  else {
    addLocks(g, x, y, r, FRINGE);
    if (cut === 'long') addLocks(g, x, y, r, LONG_SIDES, sw * 0.5);
  }
  merged(g, K.hair, 1.25);
  if (cut !== 'cap') sheen(g, x, y, r, K.hair);
}

/** A hero's head, from the hair behind the face to the headwear. */
function heroHead(
  g: Ctx2D,
  id: string,
  L: Look,
  K: Kit,
  x: number,
  y: number,
  T: number,
  mood: Mood,
  shout: boolean,
  sw: number,
): void {
  const r = HR;
  face(g, L, K, x, y, mood, shout);
  // the fringe's shadow on the brow
  g.beginPath();
  addLocks(
    g,
    x - 0.4,
    y + 1.4,
    r,
    (L.cut === 'short' ? SPIKY : L.cut === 'top' ? SWEPT : FRINGE).slice(1, 5),
  );
  g.fillStyle = shade(L.skin, -0.2);
  g.fill();
  beardOf(g, id, K, x, y, shout);
  hairFront(g, L.cut, K, x, y, sw);
  if (L.cut === 'short' || L.cut === 'top' || L.cut === 'cap' || L.cut === 'bun' || L.cut === 'braid') {
    // the ear, by the back of the jaw
    g.beginPath();
    g.ellipse(x - r * 0.68, y + r * 0.32, r * 0.18, r * 0.25, 0.2, 0, TAU);
    fillOut(g, L.skin, 1.1);
    g.strokeStyle = shade(L.skin, -0.3);
    g.lineWidth = 0.7;
    g.beginPath();
    g.arc(x - r * 0.66, y + r * 0.33, r * 0.09, -1.2, 1.6);
    g.stroke();
  }
  brows(g, x, y + r * 0.27, shade(K.hair, -0.45), mood);
  headwear(g, id, K, x, y, T, sw);
  if (K.skin) outfitHat(g, K.skin, T, x, y);
}

/** Beards and moustaches, over the jaw; the mouth is drawn again on top. */
function beardOf(g: Ctx2D, id: string, K: Kit, x: number, y: number, shout: boolean): void {
  const r = HR;
  let long = 0;
  switch (id) {
    case 'bram':
      long = 1.32;
      break;
    case 'dax':
      long = 1.45;
      break;
    case 'hal':
      long = 1.38;
      break;
    case 'torvin':
      long = 2.1;
      break;
    case 'pip':
      break;
    default:
      return;
  }
  if (long) {
    g.beginPath();
    g.moveTo(x - r * 0.62, y + r * 0.2);
    g.quadraticCurveTo(x - r * 0.62, y + r * (long - 0.2), x + r * 0.3, y + r * long);
    if (id === 'torvin') {
      g.lineTo(x + r * 0.22, y + r * (long + 0.15));
      g.lineTo(x + r * 0.48, y + r * (long - 0.05));
    }
    g.quadraticCurveTo(x + r * 1.0, y + r * (long - 0.4), x + r * 1.0, y + r * 0.3);
    g.lineTo(x + r * 0.9, y + r * 0.42);
    // the upper edge, under the cheeks and round the mouth
    g.quadraticCurveTo(x + r * 0.7, y + r * 0.62, x + r * 0.44, y + r * 0.6);
    g.quadraticCurveTo(x + r * 0.15, y + r * 0.62, x - r * 0.05, y + r * 0.58);
    g.quadraticCurveTo(x - r * 0.35, y + r * 0.5, x - r * 0.5, y + r * 0.1);
    g.closePath();
    fillOut(g, K.hair, 1.2);
    g.strokeStyle = shade(K.hair, id === 'torvin' ? -0.2 : 0.3);
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x + r * 0.1, y + r * 0.95);
    g.lineTo(x + r * 0.16, y + r * (long - 0.25));
    g.moveTo(x + r * 0.6, y + r * 0.92);
    g.lineTo(x + r * 0.56, y + r * (long - 0.35));
    g.stroke();
  }
  // a moustache over the mouth (Pip's a grey handlebar)
  const px = x + r * 0.44;
  const py = y + r * 0.72;
  const hb = id === 'pip' ? 1 : 0;
  g.beginPath();
  g.moveTo(px, py - 1.2);
  g.quadraticCurveTo(px + 3, py - 2.4, px + 4.2 + hb * 1.8, py - 0.2 - hb * 1.6);
  g.quadraticCurveTo(px + 3, py + 0.8, px, py + 0.2);
  g.quadraticCurveTo(px - 3, py + 0.8, px - 4.2 - hb * 1.2, py - 0.2 - hb * 1.4);
  g.quadraticCurveTo(px - 3, py - 2.4, px, py - 1.2);
  fillOut(g, id === 'pip' ? K.hair : shade(K.hair, 0.08), 0.9);
  if (shout) mouthAt(g, px, py + 1.6, true, false);
}

/** Each hero's headwear and hair ornaments. */
function headwear(g: Ctx2D, id: string, K: Kit, x: number, y: number, T: number, sw: number): void {
  if (outfitArt(K.skin)?.bare) return;
  const r = HR;
  switch (id) {
    case 'sera': {
      // a little gold flame pin in her hair
      const cx = x - r * 0.46;
      const cy = y - r * 0.5;
      g.beginPath();
      g.moveTo(cx, cy + 2.2);
      g.quadraticCurveTo(cx - 2.4, cy + 0.6, cx - 0.4, cy - 3.4);
      g.quadraticCurveTo(cx + 0.2, cy - 1.2, cx + 1.4, cy - 1.8);
      g.quadraticCurveTo(cx + 2.4, cy + 1.2, cx, cy + 2.2);
      fillOut(g, GOLD, 0.9);
      dot(g, cx, cy + 0.4, 0.9, K.proj);
      break;
    }
    case 'kaia':
      if (K.skin === 'kaia_crimson') break;
      // a silver circlet with a lightning bolt
      g.beginPath();
      g.moveTo(x - r * 0.1, y - r * 0.95);
      g.lineTo(x + r * 0.22, y - r * 1.5);
      g.lineTo(x + r * 0.26, y - r * 1.18);
      g.lineTo(x + r * 0.5, y - r * 1.62);
      g.lineTo(x + r * 0.42, y - r * 1.12);
      g.lineTo(x + r * 0.62, y - r * 1.02);
      g.closePath();
      fillOut(g, '#c9a8ff', 1);
      g.strokeStyle = '#e8eef6';
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(x, y - r * 0.15, r * 0.92, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
      break;
    case 'lyra':
      if (K.skin === 'lyra_moon') break;
      // a halo
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = 'rgba(255,232,176,0.45)';
      g.lineWidth = 4;
      g.beginPath();
      g.ellipse(x, y - r * 1.55, r * 0.8, r * 0.22, -0.08, 0, TAU);
      g.stroke();
      g.restore();
      g.strokeStyle = '#fff0c0';
      g.lineWidth = 1.6;
      g.beginPath();
      g.ellipse(x, y - r * 1.55, r * 0.8, r * 0.22, -0.08, 0, TAU);
      g.stroke();
      break;
    case 'bram':
      break;
    case 'nika':
    case 'torvin':
      hoodFront(g, id, K, x, y);
      break;
    case 'oren': {
      // goggles pushed up on the brow
      const neon = K.skin === 'oren_neon';
      g.strokeStyle = INK;
      g.lineWidth = 3.4;
      g.beginPath();
      g.arc(x, y - r * 0.05, r * 0.98, Math.PI * 1.05, Math.PI * 1.9);
      g.stroke();
      g.strokeStyle = neon ? '#2a3550' : '#7a4a2a';
      g.lineWidth = 1.8;
      g.stroke();
      for (const [lx, lr] of [
        [0.2, 0.3],
        [0.76, 0.24],
      ] as const) {
        g.beginPath();
        g.ellipse(x + r * lx, y - r * 0.68, r * lr, r * 0.27, 0, 0, TAU);
        fillOut(g, neon ? '#3a4560' : GOLD_D, 1.1);
        g.beginPath();
        g.ellipse(x + r * lx, y - r * 0.68, r * lr * 0.7, r * 0.19, 0, 0, TAU);
        g.fillStyle = neon ? '#ff4ae0' : '#8fe3ff';
        g.fill();
        dot(g, x + r * (lx - 0.08), y - r * 0.74, 0.8, '#ffffff');
      }
      if (neon) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        dot(g, x + r * 0.45, y - r * 0.68, 6, `rgba(255,74,224,${0.22 + 0.15 * Math.sin(T * 5)})`);
        g.restore();
      }
      break;
    }
    case 'dax': {
      // a hard hat (obsidian for the Lava outfit) with a ridge and a broad brim
      const lava = K.skin === 'dax_lava';
      g.beginPath();
      g.moveTo(x - r * 1.08, y - r * 0.45);
      g.bezierCurveTo(x - r * 1.1, y - r * 1.65, x + r * 1.15, y - r * 1.65, x + r * 1.12, y - r * 0.45);
      g.closePath();
      fillOut(g, lava ? '#2e2424' : '#ffc93c', 1.3);
      g.fillStyle = lava ? '#4a3a3a' : '#fff0a8';
      g.beginPath();
      g.ellipse(x + r * 0.45, y - r * 1.05, r * 0.22, r * 0.12, -0.5, 0, TAU);
      g.fill();
      g.fillStyle = lava ? '#ff6a2a' : '#ff9a1c';
      g.beginPath();
      g.moveTo(x - r * 0.08, y - r * 1.36);
      g.quadraticCurveTo(x + r * 0.08, y - r * 1.38, x + r * 0.2, y - r * 1.34);
      g.lineTo(x + r * 0.22, y - r * 0.5);
      g.lineTo(x - r * 0.08, y - r * 0.5);
      g.closePath();
      g.fill();
      rr(g, x - r * 1.2, y - r * 0.6, r * 2.62, r * 0.26, r * 0.12);
      fillOut(g, lava ? '#3e3030' : '#ffb21c', 1.2);
      break;
    }
    case 'kenji': {
      // a crimson headband over the brow, its tails streaming back
      g.beginPath();
      g.moveTo(x - r * 0.98, y - r * 0.34);
      g.quadraticCurveTo(x + r * 0.1, y - r * 0.78, x + r * 1.08, y - r * 0.36);
      g.lineTo(x + r * 1.06, y - r * 0.12);
      g.quadraticCurveTo(x + r * 0.1, y - r * 0.54, x - r * 0.96, y - r * 0.08);
      g.closePath();
      for (const k of [0, 1]) {
        const fl = Math.sin(T * 6 + k * 1.3) * 1.6 + sw * 0.8;
        lock(
          g,
          x - r * 0.96,
          y - r * 0.22 + k * 0.8,
          x - r * 1.85 + k * 1.2 + fl * 0.6,
          y + r * (0.45 + k * 0.4) + fl,
          2.6,
          1.8 - k * 0.8 + fl * 0.4,
        );
      }
      merged(g, K.col, 1.1);
      dot(g, x - r * 0.95, y - r * 0.22, 1.6, shade(K.col, -0.3));
      // a thin scar across the cheek
      g.strokeStyle = 'rgba(170,70,60,0.9)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(x - r * 0.2, y + r * 0.54);
      g.lineTo(x + r * 0.12, y + r * 0.76);
      g.stroke();
      break;
    }
    case 'solenne': {
      // a gold sun crown, softly glowing
      softGlow(g, x + r * 0.1, y - r * 1.2, r * 1.0, '255,214,110', 0.4 + 0.18 * Math.sin(T * 2.4));
      g.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = Math.PI * (1.2 + k * 0.1);
        const h = (k === 3 ? 0.78 : k % 2 ? 0.5 : 0.36) * r;
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        const bx = x + r * 0.05 + ux * (r * 0.9 - 0.5);
        const by = y - r * 0.2 + uy * (r * 0.9 - 0.5);
        g.moveTo(bx + uy * 1.6, by - ux * 1.6);
        g.lineTo(bx + ux * h, by + uy * h);
        g.lineTo(bx - uy * 1.6, by + ux * 1.6);
        g.closePath();
      }
      merged(g, GOLD, 1);
      g.strokeStyle = INK;
      g.lineWidth = 3.6;
      g.beginPath();
      g.arc(x + r * 0.05, y - r * 0.2, r * 0.9, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
      g.strokeStyle = '#ffb43a';
      g.lineWidth = 2;
      g.stroke();
      dot(g, x + r * 0.05, y - r * 1.1, 1.6, '#ff5a3a');
      break;
    }
    case 'zara': {
      // round brass spectacles over the eyes, and the rods through her bun
      seg(g, 1.3, GOLD_D, x - r * 0.95, y - r * 1.5, x - r * 0.1, y - r * 0.75);
      seg(g, 1.3, '#8a5a2a', x - r * 0.2, y - r * 1.62, x - r * 0.95, y - r * 0.7);
      g.beginPath();
      g.arc(x - r * 0.48, y - r * 1.05, r * 0.42, 0, TAU);
      fillOut(g, K.hair, 1.2);
      g.strokeStyle = shade(K.hair, 0.4);
      g.lineWidth = 0.9;
      g.beginPath();
      g.arc(x - r * 0.48, y - r * 1.05, r * 0.25, Math.PI * 1.1, Math.PI * 1.7);
      g.stroke();
      g.strokeStyle = '#b8862a';
      g.lineWidth = 1.1;
      g.beginPath();
      g.ellipse(x + r * 0.09, y + r * 0.3, r * 0.27, r * 0.3, 0, 0, TAU);
      g.moveTo(x + r * 0.95, y + r * 0.3);
      g.ellipse(x + r * 0.73, y + r * 0.3, r * 0.21, r * 0.29, 0, 0, TAU);
      g.moveTo(x + r * 0.36, y + r * 0.22);
      g.lineTo(x + r * 0.52, y + r * 0.22);
      g.moveTo(x - r * 0.18, y + r * 0.26);
      g.lineTo(x - r * 0.6, y + r * 0.18);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x + r * 0.0, y + r * 0.42);
      g.lineTo(x + r * 0.14, y + r * 0.2);
      g.stroke();
      break;
    }
    case 'ivy': {
      // a crown of leaves with a pink blossom
      for (const odd of [0, 1]) {
        g.beginPath();
        for (let k = odd; k < 6; k += 2) {
          const a = Math.PI * (1.1 + k * 0.16);
          const rot = a + Math.PI / 2 + (odd ? 0.3 : -0.3);
          const cx = x + Math.cos(a) * r * 0.98 + Math.sin(rot) * 2.4;
          const cy = y - r * 0.12 + Math.sin(a) * r * 0.98 - Math.cos(rot) * 2.4;
          g.moveTo(cx + Math.cos(rot) * 1.8, cy + Math.sin(rot) * 1.8);
          g.ellipse(cx, cy, 1.8, 3.4, rot, 0, TAU);
        }
        merged(g, odd ? '#5aa83a' : '#7ccc50', 1);
      }
      const bx = x + r * 0.72;
      const by = y - r * 0.92;
      g.fillStyle = '#ff8ac0';
      g.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + 0.3;
        g.moveTo(bx, by);
        g.arc(bx + Math.cos(a) * 1.6, by + Math.sin(a) * 1.6, 1.4, 0, TAU);
      }
      g.fill();
      dot(g, bx, by, 1, '#ffe27a');
      break;
    }
    case 'pip': {
      // a tall puffy chef's hat
      g.beginPath();
      g.moveTo(x + r * 0.05, y - r * 1.34);
      g.arc(x - r * 0.45, y - r * 1.34, r * 0.5, 0, TAU);
      g.moveTo(x + r * 0.75, y - r * 1.56);
      g.arc(x + r * 0.17, y - r * 1.56, r * 0.58, 0, TAU);
      g.moveTo(x + r * 1.27, y - r * 1.3);
      g.arc(x + r * 0.77, y - r * 1.3, r * 0.5, 0, TAU);
      g.moveTo(x - r * 0.88, y - r * 0.6);
      g.lineTo(x - r * 0.9, y - r * 1.35);
      g.lineTo(x + r * 1.08, y - r * 1.35);
      g.lineTo(x + r * 1.04, y - r * 0.6);
      g.closePath();
      merged(g, '#ffffff', 1.2);
      // soft folds
      g.fillStyle = '#e2e2ee';
      g.beginPath();
      g.ellipse(x - r * 0.7, y - r * 1.25, r * 0.2, r * 0.4, 0.2, 0, TAU);
      g.ellipse(x + r * 0.0, y - r * 1.45, r * 0.16, r * 0.3, 0.2, 0, TAU);
      g.fill();
      g.strokeStyle = '#cfd0dc';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x - r * 0.2, y - r * 0.78);
      g.lineTo(x - r * 0.24, y - r * 1.25);
      g.moveTo(x + r * 0.45, y - r * 0.78);
      g.lineTo(x + r * 0.48, y - r * 1.25);
      g.stroke();
      rr(g, x - r * 0.98, y - r * 0.72, r * 2.12, r * 0.36, r * 0.14);
      fillOut(g, '#f0ece4', 1.1);
      break;
    }
    case 'hal': {
      // a mustard beanie with a ribbed band and a pompom
      g.beginPath();
      g.arc(x - r * 0.12, y - r * 1.62, r * 0.32, 0, TAU);
      fillOut(g, '#f4e0b0', 1.1);
      g.beginPath();
      g.moveTo(x - r * 1.06, y - r * 0.4);
      g.bezierCurveTo(x - r * 1.15, y - r * 1.75, x + r * 1.0, y - r * 1.7, x + r * 1.1, y - r * 0.42);
      g.closePath();
      fillOut(g, '#e0a83a', 1.3);
      g.fillStyle = '#f4c45a';
      g.beginPath();
      g.ellipse(x + r * 0.4, y - r * 1.1, r * 0.3, r * 0.14, -0.4, 0, TAU);
      g.fill();
      rr(g, x - r * 1.1, y - r * 0.66, r * 2.26, r * 0.36, r * 0.14);
      fillOut(g, '#c88a2a', 1.1);
      g.strokeStyle = 'rgba(90,50,10,0.45)';
      g.lineWidth = 0.7;
      g.beginPath();
      for (let k = 1; k < 8; k++) {
        const lx = x - r * 1.1 + k * r * 0.28;
        g.moveTo(lx, y - r * 0.62);
        g.lineTo(lx, y - r * 0.34);
      }
      g.stroke();
      break;
    }
    case 'finn': {
      // a leather flying cap with a fur trim, an ear flap and a feather
      const ft = Math.sin(T * 3) * 0.8;
      g.beginPath();
      lock(g, x - r * 0.35, y - r * 0.95, x - r * 1.4, y - r * 1.6 + ft, 4.2, -1.4);
      fillOut(g, '#f6f2ea', 1);
      g.strokeStyle = '#b8a888';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x - r * 0.35, y - r * 0.95);
      g.quadraticCurveTo(x - r * 0.95, y - r * 1.35, x - r * 1.36, y - r * 1.58 + ft);
      g.stroke();
      g.beginPath();
      g.moveTo(x - r * 1.04, y - r * 0.3);
      g.bezierCurveTo(x - r * 1.12, y - r * 1.62, x + r * 1.0, y - r * 1.62, x + r * 1.1, y - r * 0.38);
      g.closePath();
      fillOut(g, '#8a5a36', 1.3);
      g.fillStyle = '#a8764a';
      g.beginPath();
      g.ellipse(x + r * 0.42, y - r * 1.05, r * 0.3, r * 0.14, -0.4, 0, TAU);
      g.fill();
      rr(g, x - r * 1.08, y - r * 0.56, r * 2.24, r * 0.3, r * 0.14);
      fillOut(g, '#f0e6d4', 1);
      // the ear flap, fur-edged
      g.beginPath();
      g.moveTo(x - r * 0.95, y - r * 0.32);
      g.lineTo(x - r * 0.36, y - r * 0.32);
      g.quadraticCurveTo(x - r * 0.3, y + r * 0.2, x - r * 0.42, y + r * 0.5);
      g.quadraticCurveTo(x - r * 0.68, y + r * 0.66, x - r * 0.9, y + r * 0.42);
      g.quadraticCurveTo(x - r * 1.02, y + r * 0.05, x - r * 0.95, y - r * 0.32);
      g.closePath();
      fillOut(g, '#8a5a36', 1.1);
      g.strokeStyle = '#f0e6d4';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x - r * 0.4, y + r * 0.1);
      g.quadraticCurveTo(x - r * 0.4, y + r * 0.42, x - r * 0.62, y + r * 0.52);
      g.stroke();
      break;
    }
  }
}

/** The front of Nika's hood or Torvin's wolf pelt, framing the face. */
function hoodFront(g: Ctx2D, id: string, K: Kit, x: number, y: number): void {
  const r = HR;
  const wolf = id === 'torvin';
  const col = wolf ? '#8f9ba6' : shade(K.col, -0.3);
  if (wolf) {
    // ears up
    for (const [ex, a] of [
      [-0.55, -0.45],
      [0.3, -0.12],
    ] as const) {
      g.save();
      g.translate(x + r * ex, y - r * 1.05);
      g.rotate(a);
      g.beginPath();
      g.moveTo(-3.4, 1.5);
      g.lineTo(0, -7.5);
      g.lineTo(3.4, 1.5);
      g.closePath();
      fillOut(g, '#7d8a96', 1.1);
      g.fillStyle = '#d8b8b0';
      g.beginPath();
      g.moveTo(-1.5, 0.8);
      g.lineTo(0, -4);
      g.lineTo(1.5, 0.8);
      g.closePath();
      g.fill();
      g.restore();
    }
  }
  // the rim of the hood round the face
  g.beginPath();
  g.moveTo(x - r * 0.62, y + r * 0.95);
  g.quadraticCurveTo(x - r * 1.25, y - r * 0.2, x - r * 0.75, y - r * 0.92);
  g.bezierCurveTo(x - r * 0.2, y - r * 1.45, x + r * 0.95, y - r * 1.35, x + r * 1.2, y - r * 0.55);
  g.quadraticCurveTo(x + r * 1.25, y - r * 0.2, x + r * 1.12, y + r * 0.08);
  g.quadraticCurveTo(x + r * 0.7, y - r * 0.95, x - r * 0.15, y - r * 0.85);
  g.quadraticCurveTo(x - r * 0.75, y - r * 0.6, x - r * 0.72, y + r * 0.1);
  g.quadraticCurveTo(x - r * 0.72, y + r * 0.6, x - r * 0.62, y + r * 0.95);
  g.closePath();
  fillOut(g, col, 1.3);
  g.strokeStyle = wolf ? '#c4ccd4' : shade(K.col, 0.1);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x - r * 0.5, y - r * 0.95);
  g.quadraticCurveTo(x + r * 0.4, y - r * 1.28, x + r * 0.95, y - r * 0.7);
  g.stroke();
  if (wolf) {
    // the snout over his brow, with a nose and the pelt's eyes
    g.beginPath();
    g.moveTo(x + r * 0.2, y - r * 1.05);
    g.quadraticCurveTo(x + r * 1.0, y - r * 1.12, x + r * 1.38, y - r * 0.72);
    g.quadraticCurveTo(x + r * 1.4, y - r * 0.5, x + r * 1.15, y - r * 0.45);
    g.quadraticCurveTo(x + r * 0.7, y - r * 0.62, x + r * 0.2, y - r * 0.72);
    g.closePath();
    fillOut(g, '#a2aeb8', 1.1);
    dot(g, x + r * 1.33, y - r * 0.66, 1.3, '#1d1416');
    dot(g, x + r * 0.62, y - r * 0.9, 0.9, '#cfe2f2');
  }
}

/** Nika's fox tail, swishing behind her (Ember Fox outfit). */
function foxTail(g: Ctx2D, t: number, bob: number): void {
  const sw = Math.sin(t * 3.2) * 4;
  g.beginPath();
  g.moveTo(-5, -24 + bob);
  g.bezierCurveTo(-16, -22, -25 + sw * 0.5, -30, -28 + sw, -43);
  g.bezierCurveTo(-21 + sw, -37, -14, -30, -4, -19 + bob);
  g.closePath();
  fillOut(g, '#ff8a2a', 1.3);
  g.beginPath();
  g.moveTo(-28 + sw, -43);
  g.quadraticCurveTo(-26 + sw * 0.8, -36, -22 + sw * 0.6, -34);
  g.quadraticCurveTo(-24 + sw, -39, -28 + sw, -43);
  g.fillStyle = '#fff4e6';
  g.fill();
}

/** The clothes' colours: a coat in the kit's colour, cel-shaded, over darker underclothes. */
interface Cloth {
  coat: string;
  coatD: string;
  coatL: string;
  under: string;
  trim: string;
}

function clothOf(K: Kit): Cloth {
  return {
    coat: K.col,
    coatD: shade(K.col, -0.32),
    coatL: shade(K.col, 0.3),
    under: shade(K.col2, 0.08),
    trim: K.col2,
  };
}

export function drawHero(g: Ctx2D, id: string, K: Kit, o: Pose, melee: boolean): void {
  const L = LOOKS[id] ?? PLAIN;
  const C = clothOf(K);
  const { t, p } = o;
  const T = t + o.ph;
  const atk = p >= 0;
  const run = o.walk ? Math.sin(t * 12 + o.ph) : 0;
  const bob = o.walk ? -Math.abs(run) * 2 : Math.sin(T * 2.6) * 0.8;
  if (o.cheer) g.translate(0, -Math.abs(Math.sin(t * 7 + o.ph)) * 9);
  // a melee blow steps in
  const step =
    !atk || !melee
      ? 0
      : p < 0.4
        ? -ease(p / 0.4) * 1.5
        : p < 0.55
          ? -1.5 + ease((p - 0.4) / 0.15) * 5.5
          : 4 * (1 - ease((p - 0.55) / 0.45));
  const lean = o.walk ? 0.06 : leanOf(p, melee);
  const gust = o.walk || (atk && melee) ? 1 : 0;
  const sw = Math.sin(T * 2.2) * 1.4 - gust * 2.4;
  const blink = !atk && !o.cheer && ((T % 3.7) + 3.7) % 3.7 < 0.13;
  const mood: Mood = o.cheer ? 'happy' : atk ? 'fierce' : blink ? 'blink' : 'idle';
  const shout = o.cheer || (atk && p > 0.3 && p < 0.72);
  const fx = { t, R: 35, hi: false, ph: o.ph };
  if (K.skin) {
    g.save();
    g.translate(0, -39);
    outfitAura(g, K.skin, fx);
    g.restore();
    if (K.skin === 'nika_fox') foxTail(g, T, bob);
  }
  cape(g, K, T, bob, gust, lean);
  legs(g, K, o.walk ? run : 0, step, bob);
  g.save();
  g.translate(0, bob);
  if (lean) {
    g.translate(0, HIP);
    g.rotate(lean);
    g.translate(0, -HIP);
  }
  const hy = HY + Math.sin(T * 2.6 - 0.8) * 0.35;
  hairBack(g, id, L.cut, K, HX, hy, sw);
  if (id === 'kaia' || id === 'nika') quiver(g, K);
  // the weapon arm: its angle, and how the weapon sits in the hand
  const [a, wa] = weaponPose(id, p, melee, o.cheer);
  const sx = SHOULDER_X;
  const sy = SHOULDER_Y;
  const hx = sx + Math.cos(a) * ARM;
  const hyy = sy + Math.sin(a) * ARM;
  // the other arm: swinging, raised in a cheer, casting, or drawing the string
  let ba = 1.85 + lean * 2.5;
  if (o.walk) ba = 1.8 - run * 0.6;
  if (o.cheer) ba = -2.25;
  else if (atk && STAFF.has(id))
    ba = 1.85 - 1.6 * (p < 0.3 ? ease(p / 0.3) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45));
  const bsx = -4.5;
  const bsy = -42.5;
  let bhx = bsx + Math.cos(ba) * 10.5;
  let bhy = bsy + Math.sin(ba) * 10.5;
  let pulling = false;
  if (DRAW.has(id) && atk && !o.cheer) {
    const pull = p < 0.3 ? p / 0.3 : 0;
    const k = id === 'finn' ? 9 - pull * 5 : -2 - pull * 6.5;
    const w = p < 0.12 ? ease(p / 0.12) : p < 0.5 ? 1 : 1 - ease(Math.min(1, (p - 0.5) / 0.3));
    bhx += (hx + Math.cos(wa) * k - bhx) * w;
    bhy += (hyy + Math.sin(wa) * k - bhy) * w;
    pulling = w > 0.4;
  }
  if (!pulling) arm(g, bsx, bsy, bhx, bhy, shade(C.coat, -0.4), shade(L.skin, -0.12), K.col2, -1);
  if (id === 'oren' && !pulling) wrench(g, bhx, bhy);
  torso(g, id, L, K, C);
  if (id === 'bram') shield(g, K, bhx + 2.5, bhy - 1.5);
  if (id === 'finn') scarf(g, K, T, gust);
  heroHead(g, id, L, K, HX, hy, T, mood, shout, sw);
  if (pulling) arm(g, bsx, bsy, bhx, bhy, shade(C.coat, -0.2), L.skin, K.col2, -1);
  // the weapon arm, the weapon, then the hand round its grip
  arm(g, sx, sy, hx, hyy, C.coat, null, K.col2, 1);
  if (L.steel) pauldron(g, sx, sy);
  g.save();
  g.translate(hx, hyy);
  g.rotate(wa);
  heroWeapon(g, id, K, p);
  g.restore();
  mitten(g, hx, hyy, a, L.skin);
  if (atk && melee) smear(g, id, K, sx, sy, p);
  g.restore();
  if (K.skin) {
    g.save();
    g.translate(0, -39);
    outfitSparks(g, K.skin, fx);
    g.restore();
  }
}

/** The weapon shoulder and the arm's length (shoulder to hand). */
const SHOULDER_X = 6;
const SHOULDER_Y = -42.6;
const ARM = 12.5;

/** How far the upper body leans: back into a wind-up, forward into the blow; a shot's kick rocks back. */
function leanOf(p: number, melee: boolean): number {
  if (p < 0) return 0;
  if (melee) {
    if (p < 0.4) return -0.12 * ease(p / 0.4);
    if (p < 0.55) return -0.12 + 0.34 * ease((p - 0.4) / 0.15);
    return 0.22 * (1 - ease((p - 0.55) / 0.45));
  }
  if (p < 0.3) return -0.03 * ease(p / 0.3);
  if (p < 0.5) return -0.03 - 0.09 * Math.sin(((p - 0.3) / 0.2) * Math.PI);
  return -0.03 * (1 - ease((p - 0.5) / 0.5));
}

/** [the weapon arm's angle, the weapon's angle in the hand] this frame. */
function weaponPose(id: string, p: number, melee: boolean, cheer: boolean): [number, number] {
  // a cheer raises the weapon high beside the head, clear of the face
  if (cheer) return [-0.75, DRAW.has(id) && id !== 'finn' ? -0.15 : -1.45];
  if (SPEAR.has(id)) return spearPose(p);
  const a = THROW.has(id) && p >= 0 ? throwAngle(p) : armAngle(p, melee);
  // a staff stays upright at rest and tips forward to cast
  if (STAFF.has(id)) return [a, -1.3 + (0.9 - a) * 0.8];
  return [a, a];
}

/**
 * Where a ranged hero's shot leaves, in figure units (feet at the origin, facing +x): the staff's
 * orb, the arrow's tip, the sling or the thrown flask at the moment of release (attack progress 0.3).
 */
export function heroMuzzle(id: string): { x: number; y: number } {
  const p = 0.3;
  const [a, wa] = weaponPose(id, p, false, false);
  const reach = STAFF.has(id) ? 30 : THROW.has(id) ? 6 : id === 'finn' ? 12 : 20;
  const x = SHOULDER_X + Math.cos(a) * ARM + Math.cos(wa) * reach;
  const y = SHOULDER_Y + Math.sin(a) * ARM + Math.sin(wa) * reach - HIP;
  const l = leanOf(p, false);
  return { x: x * Math.cos(l) - y * Math.sin(l), y: HIP + x * Math.sin(l) + y * Math.cos(l) };
}

/** A spear's thrust: [arm angle, spear angle]. Held upright, drawn back level, driven forward. */
function spearPose(p: number): [number, number] {
  if (p < 0) return [0.9, -1.3];
  if (p < 0.4) {
    const e = ease(p / 0.4);
    return [0.9 + e * 1.1, -1.3 + e * 1.18];
  }
  if (p < 0.55) {
    const e = ease((p - 0.4) / 0.15);
    return [2 - e * 1.95, -0.12 + e * 0.06];
  }
  const e = ease((p - 0.55) / 0.45);
  return [0.05 + e * 0.85, -0.06 - e * 1.24];
}

/** A throw: the arm swings back over the shoulder, flings forward at 0.3, and drops back. */
function throwAngle(p: number): number {
  if (p < 0.2) return 0.9 - ease(p / 0.2) * 3.4;
  if (p < 0.3) return -2.5 + ((p - 0.2) / 0.1) * 1.9; // whipping forward: let go at 0.3
  if (p < 0.42) return -0.6 + ease((p - 0.3) / 0.12) * 0.9;
  return 0.3 + ease((p - 0.42) / 0.58) * 0.6;
}

/** The cape, streaming back from the shoulders: the kit's colour, a dark fold, a gold hem. */
function cape(g: Ctx2D, K: Kit, T: number, bob: number, gust: number, lean: number): void {
  const wv = Math.sin(T * 3.1) * 2.2 - gust * 5;
  const top = -45 + bob;
  const lx = lean * 22;
  const path = (): void => {
    g.beginPath();
    g.moveTo(-5 + lx, top);
    g.bezierCurveTo(-12 + lx * 0.6 + wv * 0.2, top + 8, -16 + wv * 0.5, -24, -20 + wv, -7.5);
    g.quadraticCurveTo(-16 + wv * 0.8, -4.6, -12.5 + wv * 0.6, -7.8);
    g.quadraticCurveTo(-9 + wv * 0.4, -5.2, -5 + wv * 0.2, -9);
    g.lineTo(5 + lx, top + 1);
    g.closePath();
  };
  path();
  g.fillStyle = shade(K.col2, 0.12);
  g.fill();
  // the lining, turned out along the back edge
  g.fillStyle = shade(K.col, -0.12);
  g.beginPath();
  g.moveTo(-5 + lx, top);
  g.bezierCurveTo(-12 + lx * 0.6 + wv * 0.2, top + 8, -16 + wv * 0.5, -24, -20 + wv, -7.5);
  g.quadraticCurveTo(-17.5 + wv * 0.8, -7.2, -16 + wv * 0.7, -9.8);
  g.bezierCurveTo(-13 + wv * 0.4, -24, -9 + lx * 0.5, top + 9, -3 + lx, top + 1);
  g.closePath();
  g.fill();
  g.strokeStyle = GOLD;
  g.lineWidth = 1.1;
  g.beginPath();
  g.moveTo(-16 + wv * 0.8, -5.4);
  g.quadraticCurveTo(-14 + wv * 0.7, -5.8, -12.5 + wv * 0.6, -7.6);
  g.quadraticCurveTo(-9 + wv * 0.4, -5, -5 + wv * 0.2, -8.8);
  g.stroke();
  path();
  outline(g, 1.3);
}

/** Legs in the underclothes' colour, with shaped boots; `run` strides them, `step` lunges. */
function legs(g: Ctx2D, K: Kit, run: number, step: number, bob: number): void {
  const tr = shade(K.col2, 0.16);
  const stride = run * 4.5;
  const bf = -3 - stride - step * 0.5;
  const ff = 4 + stride + step;
  const bl = run > 0 ? run * 2.4 : 0;
  const fl = run < 0 ? -run * 2.4 : 0;
  const hip = HIP + bob;
  seg2(g, 5.4, shade(K.col2, -0.25), -2.2, hip, (bf - 2.2) / 2 - 0.8, -12 - bl * 0.6, bf, -7 - bl);
  boot2(g, bf, bl, shade(LEATHER, -0.2), shade(K.col2, -0.2));
  seg2(g, 5.6, tr, 2.8, hip, (ff + 2.8) / 2 + 0.8, -12 - fl * 0.6, ff, -7 - fl);
  boot2(g, ff, fl, LEATHER, K.col2);
}

/** A shaped boot: a shaft, a rounded toe forward, a heel, a cuff and a shine. */
function boot2(g: Ctx2D, x: number, lift: number, col: string, cuff: string): void {
  const y = -lift;
  g.beginPath();
  g.moveTo(x - 2.8, y - 10);
  g.lineTo(x + 2.6, y - 10);
  g.quadraticCurveTo(x + 2.7, y - 5.4, x + 3.2, y - 4);
  g.quadraticCurveTo(x + 6.6, y - 3.6, x + 6.4, y - 0.8);
  g.quadraticCurveTo(x + 6.2, y + 0.4, x + 4.6, y + 0.4);
  g.lineTo(x - 3, y + 0.4);
  g.quadraticCurveTo(x - 3.5, y - 4.5, x - 2.8, y - 10);
  g.closePath();
  fillOut(g, col, 1.3);
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.beginPath();
  g.ellipse(x + 4.2, y - 2.4, 1.3, 0.8, -0.3, 0, TAU);
  g.ellipse(x + 1.4, y - 7, 0.6, 1.8, 0, 0, TAU);
  g.fill();
  rr(g, x - 3.3, y - 11.4, 6.5, 2.8, 1.2);
  fillOut(g, cuff, 1.1);
}

/** The coat over the body: cel-shaded, with a collar, a belt with a gold buckle and a trimmed hem. */
function torso(g: Ctx2D, id: string, L: Look, K: Kit, C: Cloth): void {
  const hem = L.robe ? -12.5 : -19.5;
  const fl = L.robe ? 2.4 : 0.8;
  const path = (): void => {
    g.beginPath();
    g.moveTo(-6.8, -45.2);
    g.quadraticCurveTo(1, -47.2, 8.4, -45.2);
    g.quadraticCurveTo(9.4, -38, 7.4, -31.5);
    g.quadraticCurveTo(9 + fl * 0.5, hem + 5, 10.5 + fl, hem);
    g.quadraticCurveTo(0.5, hem + 2.6, -9.5 - fl, hem);
    g.quadraticCurveTo(-8 - fl * 0.5, hem + 5, -6.4, -31.5);
    g.quadraticCurveTo(-8.2, -38, -6.8, -45.2);
    g.closePath();
  };
  path();
  g.fillStyle = C.coat;
  g.fill();
  // shade on the back, light down the front
  g.fillStyle = C.coatD;
  g.beginPath();
  g.moveTo(-6.8, -45.2);
  g.lineTo(-2.4, -46);
  g.quadraticCurveTo(-3.8, -38, -2.8, -31.5);
  g.quadraticCurveTo(-3.8, hem + 4, -4.6, hem + 1.8);
  g.quadraticCurveTo(-7.5, hem + 1.2, -9.5 - fl, hem);
  g.quadraticCurveTo(-8 - fl * 0.5, hem + 5, -6.4, -31.5);
  g.quadraticCurveTo(-8.2, -38, -6.8, -45.2);
  g.fill();
  g.fillStyle = C.coatL;
  g.beginPath();
  g.moveTo(5.8, -45.7);
  g.lineTo(8.2, -45.3);
  g.quadraticCurveTo(9.1, -38, 7.2, -31.5);
  g.quadraticCurveTo(8.6 + fl * 0.5, hem + 5, 9.8 + fl, hem + 0.4);
  g.lineTo(8 + fl * 0.7, hem + 0.9);
  g.quadraticCurveTo(6.8 + fl * 0.3, hem + 5, 5.6, -31.5);
  g.quadraticCurveTo(7, -38, 5.8, -45.7);
  g.fill();
  // the front: a panel of the underclothes down to the hem, edged in gold
  g.fillStyle = C.under;
  g.beginPath();
  g.moveTo(-1.6, -45.8);
  g.lineTo(5.4, -45.8);
  g.lineTo(2.6, -36);
  g.lineTo(4.6, hem + 2.2);
  g.lineTo(0.2, hem + 2.4);
  g.lineTo(1.4, -36);
  g.closePath();
  g.fill();
  g.strokeStyle = GOLD;
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(-1.6, -45.8);
  g.lineTo(1.4, -36);
  g.lineTo(0.2, hem + 2.4);
  g.moveTo(5.4, -45.8);
  g.lineTo(2.6, -36);
  g.lineTo(4.6, hem + 2.2);
  g.stroke();
  // the hem band
  g.fillStyle = C.trim;
  g.beginPath();
  g.moveTo(-9.5 - fl, hem);
  g.quadraticCurveTo(0.5, hem + 2.6, 10.5 + fl, hem);
  g.lineTo(10.2 + fl * 0.95, hem - 2.4);
  g.quadraticCurveTo(0.5, hem, -9.2 - fl * 0.95, hem - 2.4);
  g.closePath();
  g.fill();
  g.strokeStyle = GOLD;
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(-9.2 - fl * 0.95, hem - 2.4);
  g.quadraticCurveTo(0.5, hem, 10.2 + fl * 0.95, hem - 2.4);
  g.stroke();
  bodyExtras(g, id, K, C, hem);
  // the belt and its buckle (Kenji: a crimson sash)
  g.fillStyle = id === 'kenji' ? shade(K.col, -0.1) : '#3b2a1c';
  g.beginPath();
  g.moveTo(-6.6, -32.4);
  g.quadraticCurveTo(0.6, -31, 7.6, -32.4);
  g.lineTo(7.7, -29.2);
  g.quadraticCurveTo(0.6, -27.8, -6.5, -29.2);
  g.closePath();
  g.fill();
  if (id !== 'kenji') {
    rr(g, 1.4, -32.6, 3.8, 4.4, 1);
    fillOut(g, GOLD, 0.9);
    g.fillStyle = GOLD_D;
    g.fillRect(2.5, -31.3, 1.6, 1.8);
  }
  path();
  outline(g, 1.4);
  // the collar, with a gem
  g.beginPath();
  g.moveTo(-4, -46.4);
  g.quadraticCurveTo(-1.5, -41.5, 2, -38.8);
  g.lineTo(0.6, -43.2);
  g.closePath();
  g.moveTo(7.2, -46.2);
  g.quadraticCurveTo(5.2, -41.5, 2, -38.8);
  g.lineTo(4, -43.4);
  g.closePath();
  fillOut(g, C.trim, 1);
  g.beginPath();
  g.arc(2, -39.2, 1.7, 0, TAU);
  fillOut(g, GOLD, 0.9);
  dot(g, 2, -39.2, 0.9, K.proj);
}

/** What a hero wears over the coat: an apron, plaid, a breastplate, a fur mantle, vials. */
function bodyExtras(g: Ctx2D, id: string, K: Kit, C: Cloth, hem: number): void {
  switch (id) {
    case 'pip':
    case 'oren': {
      const cook = id === 'pip';
      g.beginPath();
      g.moveTo(-3.2, -40);
      g.lineTo(6.2, -40);
      g.lineTo(7.4, -31);
      g.quadraticCurveTo(8.6, hem + 2, 8.4, hem - 1);
      g.quadraticCurveTo(2, hem + 1.5, -4.6, hem - 1);
      g.quadraticCurveTo(-4.8, hem + 2, -4.2, -31);
      g.closePath();
      fillOut(g, cook ? '#f8f6f0' : '#7a5232', 1.1);
      g.fillStyle = cook ? '#dcdae4' : '#5e3e26';
      g.fillRect(-4, hem - 0.8, 12, 1.4);
      if (!cook) {
        dot(g, 1.6, -35.5, 2.2, GOLD_D);
        dot(g, 1.6, -35.5, 0.9, '#7a5232');
      } else {
        rr(g, 3.4, -27, 3.4, 3, 0.8);
        g.fillStyle = '#e4e0d8';
        g.fill();
      }
      break;
    }
    case 'hal': {
      g.strokeStyle = 'rgba(20,8,8,0.55)';
      g.lineWidth = 1.1;
      g.beginPath();
      for (const y of [-41, -36, -25]) {
        g.moveTo(-7, y);
        g.lineTo(9, y);
      }
      for (const x of [-3.5, 5.5]) {
        g.moveTo(x, -45.5);
        g.lineTo(x + (x > 0 ? 1.5 : -1.5), hem + 1);
      }
      g.stroke();
      break;
    }
    case 'solenne':
    case 'bram': {
      // a breastplate (Solenne's with a sun)
      g.beginPath();
      g.moveTo(-5.6, -44.6);
      g.quadraticCurveTo(1.5, -46.4, 8, -44.6);
      g.quadraticCurveTo(8.8, -37, 6.6, -32.6);
      g.quadraticCurveTo(1, -30.6, -5.2, -32.6);
      g.quadraticCurveTo(-7, -38, -5.6, -44.6);
      g.closePath();
      fillOut(g, id === 'solenne' ? '#fbf3e0' : '#c4d2de', 1.1);
      g.fillStyle = id === 'solenne' ? '#dccaa4' : '#8a9cae';
      g.beginPath();
      g.moveTo(-5.6, -44.6);
      g.lineTo(-1.5, -45.4);
      g.quadraticCurveTo(-2.6, -38, -1.5, -31.4);
      g.quadraticCurveTo(-4, -31.6, -5.2, -32.6);
      g.quadraticCurveTo(-7, -38, -5.6, -44.6);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.beginPath();
      g.ellipse(5.4, -41, 1, 2.6, 0.15, 0, TAU);
      g.fill();
      if (id === 'solenne') {
        dot(g, 2.4, -38, 2.6, '#ffb43a');
        dot(g, 2.4, -38, 1.3, '#fff4c8');
      }
      break;
    }
    case 'torvin': {
      // a fur mantle over the shoulders
      g.beginPath();
      g.moveTo(-8, -46);
      g.quadraticCurveTo(1, -49, 10, -45.5);
      g.lineTo(9.6, -40);
      for (let k = 0; k < 6; k++) g.lineTo(8 - k * 3.2, k % 2 ? -40.6 : -38.6);
      g.lineTo(-8.8, -40);
      g.closePath();
      fillOut(g, '#dfe6ec', 1.1);
      g.fillStyle = '#b8c4ce';
      g.beginPath();
      g.moveTo(-8, -46);
      g.lineTo(-3, -47);
      g.lineTo(-4, -40);
      g.lineTo(-8.8, -40);
      g.closePath();
      g.fill();
      break;
    }
    case 'zara': {
      // vials on the belt
      for (const [x, c] of [
        [-4.8, '#ff6a5a'],
        [-2.4, K.proj],
        [6.2, '#5ac8ff'],
      ] as const) {
        rr(g, x - 1, -29.6, 2, 4.6, 0.9);
        fillOut(g, c, 0.8);
      }
      break;
    }
    case 'sera':
    case 'lyra':
    case 'ivy':
    case 'kaia': {
      // a short mantle over the shoulders (Ivy's cut like leaves)
      const leaf = id === 'ivy';
      g.beginPath();
      g.moveTo(-7.6, -46);
      g.quadraticCurveTo(1, -49, 9.6, -45.8);
      g.quadraticCurveTo(10.6, -42, 9.4, -39);
      for (let k = 0; k < 5; k++) {
        const x0 = 9.4 - k * 3.8;
        g.quadraticCurveTo(x0 - 1.9, leaf ? -35.6 : -37.4, x0 - 3.8, -39 + (k === 4 ? 0.6 : 0));
      }
      g.quadraticCurveTo(-9.2, -42, -7.6, -46);
      g.closePath();
      fillOut(g, leaf ? '#5aa83a' : C.trim, 1.1);
      g.strokeStyle = leaf ? '#8ad860' : GOLD;
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(-8, -40.4);
      for (let k = 0; k < 5; k++) {
        const x0 = 9 - k * 3.7;
        g.moveTo(x0, -39.6);
        g.quadraticCurveTo(x0 - 1.85, leaf ? -36.8 : -38.2, x0 - 3.7, -39.6);
      }
      g.stroke();
      break;
    }
  }
}

/** The steel pauldron over the weapon shoulder. */
function pauldron(g: Ctx2D, x: number, y: number): void {
  g.beginPath();
  g.moveTo(x - 2.8, y + 2.4);
  g.bezierCurveTo(x - 3.4, y - 3.6, x + 5.6, y - 4.2, x + 6.4, y + 2.2);
  g.quadraticCurveTo(x + 1.8, y + 0.8, x - 2.8, y + 2.4);
  g.closePath();
  fillOut(g, '#c4d2de', 1.2);
  g.strokeStyle = GOLD;
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(x - 2, y + 1.4);
  g.quadraticCurveTo(x + 1.8, y - 0.2, x + 5.6, y + 1.2);
  g.stroke();
  dot(g, x + 2.4, y - 1.6, 0.9, '#ffffff');
}

/** An arm from the shoulder to the hand, bent a little, with a cuff; a mitten hand unless `skin` is null. */
function arm(
  g: Ctx2D,
  sx: number,
  sy: number,
  hx: number,
  hy: number,
  col: string,
  skin: string | null,
  cuff: string,
  bend: number,
): void {
  const dx = hx - sx;
  const dy = hy - sy;
  const len = Math.hypot(dx, dy) || 1;
  const ex = sx + dx * 0.5 - (dy / len) * 1.6 * bend;
  const ey = sy + dy * 0.5 + (dx / len) * 1.6 * bend;
  seg2(g, 4.8, col, sx, sy, ex, ey, hx - dx * 0.12, hy - dy * 0.12);
  // the cuff: a band round the wrist
  const ux = hx - ex;
  const uy = hy - ey;
  const ul = Math.hypot(ux, uy) || 1;
  seg(g, 4.6, cuff, hx - (ux / ul) * 3.8, hy - (uy / ul) * 3.8, hx - (ux / ul) * 2.4, hy - (uy / ul) * 2.4);
  if (skin) mitten(g, hx, hy, Math.atan2(uy, ux), skin);
}

/** A round mitten hand with a thumb, turned along `ang`. */
function mitten(g: Ctx2D, x: number, y: number, ang: number, skin: string): void {
  g.beginPath();
  g.ellipse(x, y, 2.9, 2.5, ang, 0, TAU);
  fillOut(g, skin, 1.1);
  g.strokeStyle = shade(skin, -0.3);
  g.lineWidth = 0.7;
  g.beginPath();
  g.arc(x, y, 1.6, ang - 1.9, ang - 0.6);
  g.stroke();
}

/** Bram's round shield, on his other arm across his body (crimson for the Golden Lion). */
function shield(g: Ctx2D, K: Kit, x: number, y: number): void {
  g.beginPath();
  g.arc(x, y, 9.6, 0, TAU);
  fillOut(g, K.skin === 'bram_lion' ? '#c81e2e' : '#9fb6cc', 1.6);
  g.fillStyle = K.skin === 'bram_lion' ? '#8a1420' : '#7088a0';
  g.beginPath();
  g.arc(x, y, 9.6, Math.PI * 0.55, Math.PI * 1.45);
  g.arc(x - 3, y, 8.2, Math.PI * 1.36, Math.PI * 0.64, true);
  g.closePath();
  g.fill();
  g.strokeStyle = K.col;
  g.lineWidth = 2.2;
  g.beginPath();
  g.arc(x, y, 7.4, 0, TAU);
  g.stroke();
  g.beginPath();
  g.arc(x, y, 3, 0, TAU);
  fillOut(g, GOLD, 1.1);
  dot(g, x - 0.8, y - 0.8, 1, '#fff4c8');
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.beginPath();
  g.ellipse(x + 4.2, y - 4.6, 2.2, 1, -0.7, 0, TAU);
  g.fill();
}

/** Oren's wrench, in his other hand. */
function wrench(g: Ctx2D, x: number, y: number): void {
  seg(g, 2, '#9aa6b2', x, y, x - 2, y + 9);
  g.beginPath();
  g.arc(x - 2.2, y + 10.5, 2.6, -0.4, Math.PI * 1.4);
  g.lineTo(x - 2.6, y + 10.2);
  g.closePath();
  fillOut(g, '#b8c2cc', 1);
}

/** An archer's quiver on the back, arrows showing over the shoulder. */
function quiver(g: Ctx2D, K: Kit): void {
  g.save();
  g.translate(-6, -38);
  g.rotate(-0.5);
  for (const k of [-1.2, 1.2]) {
    seg(g, 0.9, '#e8e0d0', k, -6, k, -11);
    g.beginPath();
    g.moveTo(k - 1.4, -10);
    g.lineTo(k, -13.5);
    g.lineTo(k + 1.4, -10);
    g.closePath();
    fillOut(g, '#ffffff', 0.8);
  }
  rr(g, -3, -7, 6, 15, 2);
  fillOut(g, '#6b4a2b', 1.2);
  g.fillStyle = K.col;
  g.fillRect(-3, -5.5, 6, 1.6);
  g.restore();
}

/** Finn's sky-blue scarf, its tail fluttering back. */
function scarf(g: Ctx2D, K: Kit, T: number, gust: number): void {
  const fl = Math.sin(T * 7) * 1.8 - gust * 2;
  g.beginPath();
  g.moveTo(-6, -46.5);
  g.quadraticCurveTo(1.5, -43.4, 9, -46.8);
  g.lineTo(8.6, -43);
  g.quadraticCurveTo(1.5, -39.8, -6.2, -43.2);
  g.closePath();
  lock(g, -4.5, -44.4, -15 + fl * 0.4, -37 + fl * 1.5, 3.2, 1.2);
  lock(g, -4.5, -43.6, -11 + fl * 0.3, -33.5 + fl, 2.6, 0.6);
  merged(g, K.col, 1.1);
  g.strokeStyle = shade(K.col, 0.45);
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(-4, -44.6);
  g.quadraticCurveTo(1.5, -42.4, 7.6, -45);
  g.stroke();
}

/** The streak a melee blow leaves behind the weapon. */
function smear(g: Ctx2D, id: string, K: Kit, sx: number, sy: number, p: number): void {
  if (p < 0.4 || p > 0.68 || SPEAR.has(id)) return;
  const q = (p - 0.4) / 0.28;
  const r = 34;
  const a1 = armAngle(Math.min(p, 0.55), true);
  const a0 = Math.max(-1.5, a1 - 1.5);
  if (a1 - a0 < 0.2) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= 0.65 * (1 - q);
  g.fillStyle = K.proj;
  g.beginPath();
  g.arc(sx, sy, r, a0, a1);
  g.arc(sx, sy, r - 10, a1, a0 + 0.3, true);
  g.closePath();
  g.fill();
  g.restore();
}

/**
 * Headwear of the outfit worn, over the hero's own (drawn last on the head). Drawn in the units of
 * a head of radius 9.5 centred on (1, -57), fitted onto the hero's head at (x, y).
 */
function outfitHat(g: Ctx2D, skin: string, t: number, x: number, y: number): void {
  g.save();
  g.translate(x, y - 1.6);
  g.scale(HR / 9.5, HR / 9.5);
  g.translate(-1, 57);
  switch (skin) {
    case 'sera_frost': {
      // a crown of ice crystals with a cold twinkle
      for (const [cx, h, l] of [
        [-6, 5, -0.5],
        [-2.5, 7.5, -0.2],
        [1, 10, 0],
        [4.5, 7.5, 0.2],
        [8, 5, 0.5],
      ] as const) {
        g.save();
        g.translate(cx, -66.5);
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
      for (const [cx, a] of [
        [-5, -0.35],
        [6, 0.3],
      ] as const) {
        g.save();
        g.translate(cx, -66);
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
      const cy = -71.5 + Math.sin(t * 2) * 1;
      g.save();
      g.globalCompositeOperation = 'lighter';
      dot(g, 1, cy, 6, 'rgba(200,210,255,0.35)');
      g.restore();
      g.beginPath();
      g.moveTo(3, cy - 4.5);
      g.quadraticCurveTo(-5, cy, 3, cy + 4.5);
      g.quadraticCurveTo(-1.5, cy, 3, cy - 4.5);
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
    default:
      outfitArt(skin)?.hat?.(g, t);
  }
  g.restore();
}

/** The hero's weapon in the hand, pointing along +x. */
function heroWeapon(g: Ctx2D, id: string, K: Kit, p: number): void {
  switch (id) {
    case 'bram':
      // a broadsword: leather grip, gold guard, a bright blade with a fuller
      rr(g, -5, -1.7, 7, 3.4, 1);
      fillOut(g, '#6b4a2b', 1.1);
      dot(g, -5.6, 0, 2, GOLD);
      rr(g, 1.5, -5.8, 3, 11.6, 1.2);
      fillOut(g, GOLD, 1.1);
      g.beginPath();
      g.moveTo(4.4, -2.5);
      g.lineTo(27, -2);
      g.lineTo(32.5, 0);
      g.lineTo(27, 2);
      g.lineTo(4.4, 2.5);
      g.closePath();
      fillOut(g, '#e6eef6', 1.2);
      g.fillStyle = '#a9b8c8';
      g.beginPath();
      g.moveTo(4.4, 0.4);
      g.lineTo(27, 0.3);
      g.lineTo(32.5, 0);
      g.lineTo(27, 2);
      g.lineTo(4.4, 2.5);
      g.closePath();
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(6, -0.8);
      g.lineTo(25, -0.6);
      g.stroke();
      break;
    case 'dax': {
      // a big hammer (obsidian and lava for the Lava outfit)
      const lava = K.skin === 'dax_lava';
      seg(g, 3.2, '#7a5232', -4, 0, 22, 0);
      rr(g, 16, -9, 12, 18, 2.6);
      fillOut(g, lava ? '#3a2a28' : '#8a96a3', 1.4);
      g.fillStyle = lava ? '#2a1e1e' : '#66717c';
      g.fillRect(16.8, 2.5, 10.4, 5.6);
      g.fillStyle = lava ? '#ff7a2a' : '#d3dce6';
      g.fillRect(17.8, -7.4, 2.6, 14.8);
      rr(g, 15, -2.4, 14, 4.8, 1.2);
      fillOut(g, lava ? '#ff6a2a' : GOLD_D, 1.1);
      break;
    }
    case 'oren':
      if (p >= 0.3 && p < 0.75) break; // the bomb is in the air
      seg(g, 1.4, '#c9a24a', 7, -4.5, 9.5, -9.5);
      g.beginPath();
      g.arc(6, 0, 5.6, 0, TAU);
      fillOut(g, '#2b2f36', 1.3);
      g.fillStyle = '#4a505a';
      g.beginPath();
      g.arc(6, 0, 5.6, Math.PI * 0.9, Math.PI * 1.6);
      g.arc(6, 0, 3.6, Math.PI * 1.6, Math.PI * 0.9, true);
      g.fill();
      dot(g, 4.2, -2.2, 1.4, 'rgba(255,255,255,0.55)');
      rr(g, 4, -6.6, 4, 2.2, 0.6);
      fillOut(g, GOLD_D, 0.9);
      dot(g, 9.8, -10, 1.7 + Math.random() * 0.8, K.skin ? K.proj : '#ffd27a');
      dot(g, 9.8, -10, 0.8, '#ffffff');
      break;
    case 'kenji': {
      // a katana: wrapped hilt, gold guard, a blade with an ember edge
      seg(g, 3.2, '#2a1a1e', -8, 0, 3, 0);
      g.strokeStyle = shade(K.col, -0.1);
      g.lineWidth = 0.9;
      g.beginPath();
      for (const x of [-6.5, -4, -1.5]) {
        g.moveTo(x, -1.6);
        g.lineTo(x + 1.4, 1.6);
      }
      g.stroke();
      g.beginPath();
      g.ellipse(3.8, 0, 1.5, 3.8, 0, 0, TAU);
      fillOut(g, GOLD, 1);
      g.beginPath();
      g.moveTo(4.8, -1.7);
      g.quadraticCurveTo(21, -3.6, 36, -2.8);
      g.lineTo(32.5, 0.5);
      g.quadraticCurveTo(20, 1.1, 4.8, 1.7);
      g.closePath();
      fillOut(g, '#e8eef4', 1.2);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = `rgba(255,${120 + Math.round(60 * Math.sin(p * 9))},70,0.8)`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(6, -1.7);
      g.quadraticCurveTo(21, -3.4, 35, -2.8);
      g.stroke();
      g.restore();
      break;
    }
    case 'solenne':
    case 'torvin': {
      // a long spear: Solenne's sun blade, Torvin's bone tip with feathers
      const sun = id === 'solenne';
      seg(g, 2.6, sun ? '#c8902a' : '#6b4a2b', -14, 0, 28, 0);
      if (sun) {
        softGlow(g, 33, 0, 10, '255,226,122', 0.65);
        for (const x of [-10, 22]) {
          rr(g, x, -2, 3, 4, 0.8);
          fillOut(g, GOLD, 0.9);
        }
      }
      g.beginPath();
      g.moveTo(26, -3.6);
      g.quadraticCurveTo(33, -3.2, 39, 0);
      g.quadraticCurveTo(33, 3.2, 26, 3.6);
      g.quadraticCurveTo(27.5, 0, 26, -3.6);
      g.closePath();
      fillOut(g, sun ? '#ffd86a' : '#efe6d0', 1.2);
      g.strokeStyle = sun ? '#fff6d0' : '#ffffff';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(28, -1.2);
      g.lineTo(36, -0.3);
      g.stroke();
      if (!sun) {
        g.beginPath();
        g.ellipse(23, 3.6, 1.4, 3.8, 0.5, 0, TAU);
        fillOut(g, '#6aa8d8', 0.9);
        g.beginPath();
        g.ellipse(20.5, 3.8, 1.3, 3.4, 0.4, 0, TAU);
        fillOut(g, '#f4f6f8', 0.9);
      }
      break;
    }
    case 'zara':
      if (p >= 0.3 && p < 0.75) break; // the flask is in the air
      rr(g, 3.7, -8, 3.6, 4.4, 0.8);
      fillOut(g, '#d8e8f0', 1);
      rr(g, 3.3, -9.4, 4.4, 1.8, 0.6);
      fillOut(g, '#8a5a2a', 0.9);
      g.beginPath();
      g.arc(5.5, 0, 5.6, 0, TAU);
      fillOut(g, 'rgba(216,240,255,0.92)', 1.2);
      g.beginPath();
      g.arc(5.5, 0.6, 4.4, 0.15, Math.PI - 0.15);
      g.closePath();
      g.fillStyle = K.proj;
      g.fill();
      dot(g, 3.6, -2.2, 1.2, 'rgba(255,255,255,0.9)');
      dot(g, 4.4, 2 - ((p + 1) % 1) * 3, 0.9, '#ffffff');
      break;
    case 'pip':
      // a big soup ladle
      seg(g, 2.2, '#b8c2cc', -5, 0, 18, 0);
      g.beginPath();
      g.arc(22.5, 0, 5, -Math.PI / 2, Math.PI / 2);
      g.closePath();
      fillOut(g, '#c8d2dc', 1.2);
      g.fillStyle = K.proj;
      g.beginPath();
      g.ellipse(22.5, 0, 1.2, 4.2, 0, 0, TAU);
      g.fill();
      dot(g, -5, 0, 1.6, '#8a5a2a');
      break;
    case 'hal':
      // a felling axe
      seg(g, 3.2, '#8a5a2a', -6, 0, 25, 0);
      g.beginPath();
      g.moveTo(19, -2.2);
      g.lineTo(21, -9.5);
      g.quadraticCurveTo(27.6, -8.6, 28.6, -1);
      g.lineTo(28.6, 1);
      g.quadraticCurveTo(27.6, 8.6, 21, 9.5);
      g.lineTo(19, 2.2);
      g.closePath();
      fillOut(g, '#a9b4c0', 1.3);
      g.fillStyle = '#7d8894';
      g.fillRect(19.4, -2.2, 3, 4.4);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(27, -5.4);
      g.quadraticCurveTo(28.1, 0, 27, 5.4);
      g.stroke();
      break;
    case 'finn': {
      // a slingshot; the pebble sits in the band until it is let go
      const pull = p >= 0 && p < 0.3 ? (p / 0.3) * 5 : 0;
      seg(g, 2.8, '#8a5a2a', -2, 0, 7, 0);
      seg(g, 2.3, '#8a5a2a', 7, 0, 13, -5.5);
      seg(g, 2.3, '#8a5a2a', 7, 0, 13, 5.5);
      g.strokeStyle = '#6a3a2a';
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(13, -5.5);
      g.lineTo(9 - pull, 0);
      g.lineTo(13, 5.5);
      g.stroke();
      if (p < 0.3) dot(g, 9 - pull, 0, 1.9, '#8a8a90');
      break;
    }
    case 'sera':
    case 'ivy':
    case 'lyra':
      staff(g, id, K, p);
      break;
    default: {
      // a bow (nika, kaia), upright across the aim line
      const pull = p >= 0 && p < 0.3 ? (p / 0.3) * 6.5 : 0;
      const col = K.skin ? K.col : id === 'kaia' ? '#b48cff' : '#7ef0c8';
      g.lineCap = 'round';
      g.strokeStyle = INK;
      g.lineWidth = 5.2;
      g.beginPath();
      g.arc(-2, 0, 16, -1.25, 1.25);
      g.stroke();
      g.strokeStyle = col;
      g.lineWidth = 3;
      g.stroke();
      g.strokeStyle = shade(col, 0.5);
      g.lineWidth = 1;
      g.beginPath();
      g.arc(-2, 0, 16.6, -1.1, -0.3);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-2 + Math.cos(-1.25) * 16, Math.sin(-1.25) * 16);
      g.lineTo(-2 - pull, 0);
      g.lineTo(-2 + Math.cos(1.25) * 16, Math.sin(1.25) * 16);
      g.stroke();
      rr(g, 12.4, -2.6, 2.8, 5.2, 1);
      fillOut(g, '#6b4a2b', 0.9);
      if (p < 0.3) {
        seg(g, 1.4, K.proj, -2 - pull, 0, 18, 0);
        g.beginPath();
        g.moveTo(22, 0);
        g.lineTo(17, -3);
        g.lineTo(17, 3);
        g.closePath();
        fillOut(g, '#ffffff', 1);
      }
    }
  }
}

/** A mage's staff: a dark wooden shaft, gold prongs round a glowing orb that swells to cast. */
function staff(g: Ctx2D, id: string, K: Kit, p: number): void {
  const ivy = id === 'ivy';
  seg(g, 2.6, ivy ? '#6a4a2a' : '#5a3a24', -13, 0, 25, 0);
  const orb = ivy
    ? ['235,255,210', '120,220,90']
    : K.skin === 'sera_frost'
      ? ['235,250,255', '90,200,255']
      : K.skin === 'lyra_moon'
        ? ['246,247,255', '170,180,255']
        : id === 'sera'
          ? ['255,232,170', '255,128,60']
          : ['255,250,225', '255,208,118'];
  const r = 4.4 + (p >= 0 && p < 0.35 ? (p / 0.35) * 2.6 : 0);
  const gl = g.createRadialGradient(30, 0, 0, 30, 0, r * 2.4);
  gl.addColorStop(0, `rgba(${orb[0]},1)`);
  gl.addColorStop(0.42, `rgba(${orb[1]},0.9)`);
  gl.addColorStop(1, `rgba(${orb[1]},0)`);
  g.fillStyle = gl;
  g.beginPath();
  g.arc(30, 0, r * 2.4, 0, TAU);
  g.fill();
  // the prongs cradling the orb
  const pc = ivy ? '#5aa83a' : GOLD;
  g.beginPath();
  g.moveTo(24, -1.4);
  g.quadraticCurveTo(27, -6.4, 32.5, -5.2);
  g.quadraticCurveTo(28, -4.2, 26, -0.4);
  g.closePath();
  g.moveTo(24, 1.4);
  g.quadraticCurveTo(27, 6.4, 32.5, 5.2);
  g.quadraticCurveTo(28, 4.2, 26, 0.4);
  g.closePath();
  fillOut(g, pc, 1);
  rr(g, 22.5, -2.2, 3, 4.4, 1);
  fillOut(g, pc, 1);
  dot(g, 30, 0, r * 0.55, `rgba(${orb[0]},1)`);
  dot(g, 28.8, -1.2, r * 0.22, '#ffffff');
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
