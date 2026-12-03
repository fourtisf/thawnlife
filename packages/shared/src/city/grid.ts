import { GAME_DATA } from '@thawline/content';
import { clamp } from '../math';

/** Tile size in world px. */
export const C = GAME_DATA.meta.grid.tile;
/** Grid width/height in tiles. */
export const GW = GAME_DATA.meta.grid.cols;
export const GH = GAME_DATA.meta.grid.rows;
/** World size in px. */
export const W = GW * C;
export const H = GH * C;
/** Cell count. */
export const N = GW * GH;
/** Furnace centre (world px). */
export const HX = Math.floor(GW / 2) * C + C / 2;
export const HY = Math.floor(GH / 2) * C + C / 2;

export const idx = (x: number, y: number): number => y * GW + x;
export const cellX = (x: number): number => clamp(Math.floor(x / C), 0, GW - 1);
export const cellY = (y: number): number => clamp(Math.floor(y / C), 0, GH - 1);
export const cellAt = (x: number, y: number): number => idx(cellX(x), cellY(y));
export const cellCX = (i: number): number => i % GW;
export const cellCY = (i: number): number => (i / GW) | 0;

/** Packs a warm mask (0/1 per cell) into bytes (LSB first), matching the prototype save format. */
export function packWarm(warm: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.ceil(warm.length / 8));
  for (let i = 0; i < warm.length; i++) if (warm[i]) out[i >> 3]! |= 1 << (i & 7);
  return out;
}

export function unpackWarm(bits: Uint8Array, n: number = N): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (bits[i >> 3]! >> (i & 7)) & 1;
  return out;
}

export function countWarm(warm: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < warm.length; i++) n += warm[i]!;
  return n;
}
