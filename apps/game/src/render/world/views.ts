/**
 * What the world drawers read. These mirror the prototype's runtime objects (trees, coal, B[id],
 * P, workers, enemies…) so the simulation's entities can satisfy them directly. Fields marked
 * "visual" are mutated by the drawers / FX updaters themselves (like the prototype does).
 */
import type { SpriteDef } from '../ctx';
import type { Fx } from './fx';

/** Painted sprite catalogue (prototype ICON / SPR). */
export interface Atlas {
  ICON: Record<string, SpriteDef>;
  SPR: Record<string, SpriteDef | SpriteDef[]>;
}

/** Chief outfit colours (prototype SKINS[id] drawing fields). */
export interface SkinPalette {
  /** The outfit, for its signature art (`painters/skin-art.ts`); absent: none. */
  id?: string;
  coat: readonly [string, string, string];
  hood: string;
  a1: string;
  a2: string;
  scarf: string;
  /** Legendary glow as "r,g,b" (M10); absent or null for the rest. */
  aura?: string | null;
}

export type ResourceItem = 'wood' | 'coal';

export interface Point {
  x: number;
  y: number;
}

export interface TreeView {
  x: number;
  y: number;
  /** Scale. */
  s: number;
  /** Sprite variant 0/1. */
  v: number;
  seed: number;
  logs: number;
  /** Seconds until regrown (> 0 = stump). */
  stumpT: number;
  /** visual: fall animation remaining (0.95 → 0). */
  fallT: number;
  fallDir: number;
  landed: boolean;
  /** visual: chop notch depth 0..4 and side. */
  notch: number;
  notchDir: number;
  /** visual: hit shake 0..1. */
  shake: number;
  /** visual: spring sway angle and velocity. */
  sa: number;
  sv: number;
  /** visual: regrow pop 0..1. */
  pop: number;
  /** visual: see-through fade when the Chief stands behind. */
  fade: number;
}

export interface CoalView {
  x: number;
  y: number;
  s: number;
  rich: boolean;
  coal: number;
  found: boolean;
  /** Hidden under a built Coal Drill. */
  hidden: boolean;
  /** visual */
  shake: number;
}

export interface IceView {
  x: number;
  y: number;
  found: boolean;
  /** Seconds left on the crack animation (1.1 → 0). */
  crack: number;
  done: boolean;
}

export interface ChestView {
  x: number;
  y: number;
  big: boolean;
  found: boolean;
  opened: boolean;
}

export interface PodView {
  x: number;
  y: number;
  found: boolean;
  opened: boolean;
}

export interface BuildTimer {
  first: boolean;
  toLvl: number;
  /** Epoch ms. */
  startAt: number;
  endAt: number;
  /** Total ms. */
  total: number;
}

export interface BuildingView {
  id: string;
  /** furnace | sawmill | pylon | hunter | tower | shelter | fish | camp | lab | infirmary | drill */
  kind: string;
  /** Sprite key in Atlas.SPR. */
  spr: string;
  x: number;
  y: number;
  fw: number;
  fh: number;
  built: boolean;
  lvl: number;
  build: BuildTimer | null;
  /** Pop-in after (up)grade 1 → 0. */
  anim: number;
  frozen: boolean;
  /** Pylon coal buffer. */
  buf: number;
  /** visual */
  fade: number;
  /** The builder on the scaffold (their number), 0 while they are still walking over. */
  crew?: number;
}

/** An unbuilt plot (prototype `plots` entry). */
export interface PlotView {
  x: number;
  y: number;
  fw: number;
  fh: number;
  spr: string;
  cost: { w: number; c: number };
  /** Wood / coal already paid in. */
  pw: number;
  pc: number;
}

export interface GatherAct {
  type: 'tree' | 'coal';
  /** Elapsed seconds and duration. */
  t: number;
  dur: number;
  hit: boolean;
}

export interface ChiefView {
  x: number;
  y: number;
  vx: number;
  vy: number;
  flip: boolean;
  /** Walking away from camera. */
  up: boolean;
  /** Walk cycle phase. */
  walk: number;
  moving: boolean;
  act: GatherAct | null;
  /** Torch cast pulse 0..1. */
  cast: number;
  /** Hurt flash 0..1. */
  hit: number;
  /** Carry stack lag. */
  lagX: number;
  carry: readonly ResourceItem[];
  cap: number;
  /** Collapsed seconds (> 0 = not drawn). */
  down: number;
}

export interface WorkerView {
  x: number;
  y: number;
  flip: boolean;
  /** Moving this frame. */
  mv: boolean;
  /** Phase seed / clock. */
  ph: number;
  /** Rescue shiver seconds. */
  shiver: number;
  state: string;
  /** Working: swing timer (0.9 → 0) and whether the target is a tree. */
  t: number;
  hasTarget: boolean;
  targetIsTree: boolean;
  carry: readonly ResourceItem[];
  /** Hat colour. */
  col: string;
  sick: boolean;
}

export interface EnemyView {
  x: number;
  y: number;
  kind: 'wolf' | 'wraith';
  raid: boolean;
  flip: boolean;
  moving: boolean;
  ph: number;
  hit: number;
  stun: number;
  /** Lunge pulse 1 → 0. */
  lunge: number;
  /** Spawn grow 0.6 → 0. */
  born: number;
}

export interface ColossusView {
  x: number;
  y: number;
  ph: number;
  hit: number;
  /** Slam wind-up seconds left (> 0 = arms raising). */
  warnT: number;
}

export interface Corpse {
  x: number;
  y: number;
  kind: 'wolf' | 'wraith';
  raid: boolean;
  flip: boolean;
  t: number;
  /** Shards spawned. */
  sh: boolean;
}

export interface PylonPipe {
  x: number;
  y: number;
  built: boolean;
  buf: number;
}

export interface Bolt {
  x: number;
  y: number;
  /** "r,g,b" */
  col: string;
}

export interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  /** Progress 0..1. */
  t: number;
  dur: number;
  /** "r,g,b" */
  c: string;
  w: number;
  a?: number;
}

export interface Fly {
  type: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  h: number;
  /** Re-aims at a moving target every frame (prototype `toP` → Chief's back). */
  to?: (() => Point) | null;
  done?: (() => void) | null;
}

export interface Zap {
  x: number;
  y: number;
  /** Seconds left (0.4 → 0). */
  l: number;
}

/** Everything a drawer may need besides its own entity. */
export interface FrameInfo {
  /** Game clock, seconds (prototype S.time). */
  time: number;
  /** Wall clock, epoch ms (build timers). */
  nowMs: number;
  /** Blizzard intensity 0..1. */
  stormIntensity: number;
  /** Night amount 0..1. */
  night: number;
  fuel: number;
  fuelMax: number;
  /** Overdrive seconds left (> 0 = active). */
  overdrive: number;
  furnaceLvl: number;
  furnaceX: number;
  furnaceY: number;
  wood: number;
  coal: number;
  meat: number;
  isWarm(x: number, y: number): boolean;
  playerX: number;
  playerY: number;
  skin: SkinPalette;
  atlas: Atlas;
  /** The prototype spawns a few cosmetic particles while drawing (sparkles, smoke, steam…). */
  fx?: Fx | null;
  rand: () => number;
  /** Low graphics quality: skip the costliest decoration (building lights, rays, floating crystals). */
  lite?: boolean;
}

export const sprOf = (a: Atlas, key: string): SpriteDef => {
  const s = a.SPR[key];
  if (!s) throw new Error(`missing sprite ${key}`);
  return Array.isArray(s) ? s[0]! : s;
};

export const sprVariant = (a: Atlas, key: string, i: number): SpriteDef => {
  const s = a.SPR[key];
  if (!s) throw new Error(`missing sprite ${key}`);
  return Array.isArray(s) ? (s[i] ?? s[0]!) : s;
};

export const iconOf = (a: Atlas, key: string): SpriteDef => {
  const s = a.ICON[key];
  if (!s) throw new Error(`missing icon ${key}`);
  return s;
};
