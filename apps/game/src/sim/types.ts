/**
 * City simulation entity types. Field names follow the prototype so the ported drawers read them
 * directly. Visual-only fields (shake, fade, pop, notch…) live on the entities because the
 * prototype animates them in its update step.
 */
import type { CoalSpot, DenSpot, DeepZone, RockSpot, Spot, TreeSpot } from '@thawline/shared';

export type Item = 'wood' | 'coal';

export interface Tree extends TreeSpot {
  /** Index into the generated layout (the server's spot key). */
  i: number;
  logs: number;
  stumpT: number;
  shake: number;
  fade: number;
  claimBy: Worker | null;
  pop: number;
  /** Sway spring (angle + velocity) after a hit. */
  sa: number;
  sv: number;
  notch: number;
  notchDir: number;
  fallT: number;
  fallDir: number;
  landed: boolean;
}

export interface Coal extends CoalSpot {
  i: number;
  coal: number;
  regen: number;
  found: boolean;
  shake: number;
  claimBy: Worker | null;
}

export interface Ice extends Spot {
  i: number;
  found: boolean;
  crack: number;
  done: boolean;
}

export interface Chest extends Spot {
  i: number;
  big: boolean;
  found: boolean;
  opened: boolean;
}

export interface Pod extends Spot {
  found: boolean;
  opened: boolean;
  t: number;
}

export interface Den extends DenSpot {
  spawnT: number;
}

export interface Deep extends DeepZone {
  done: boolean;
}

export type Rock = RockSpot;

export interface BuildTimer {
  first?: boolean;
  toLvl: number;
  /** Wall-clock ms. */
  startAt: number;
  endAt: number;
  total: number;
  helped?: boolean;
}

export interface Building {
  id: string;
  kind: string;
  spr: string;
  x: number;
  y: number;
  fw: number;
  fh: number;
  built: boolean;
  lvl: number;
  unlockQ: number | null;
  /** Furnace level the plot also needs (the later buildings). */
  unlockF?: number;
  name: string;
  desc: string;
  /** Plot cost (first construction) and paid-in amounts. */
  cost: { w: number; c: number } | null;
  pw: number;
  pc: number;
  anim: number;
  cd: number;
  frozen: boolean;
  /** Pylon coal buffer. */
  buf: number;
  pull: number;
  build: BuildTimer | null;
  hp?: number;
  maxhp?: number;
}

export type WorkerState = 'walkIn' | 'seek' | 'go' | 'work' | 'back' | 'idle' | 'sick';

export interface Worker {
  x: number;
  y: number;
  off: number;
  state: WorkerState;
  role: Item;
  target: Tree | Coal | null;
  carry: Item[];
  t: number;
  hit: boolean;
  ph: number;
  flip: boolean;
  shiver: number;
  mv: boolean;
  col: string;
  sick: number;
  sickT: number;
  name: string;
  trait: string;
  needs: boolean;
  /** Server survivor index (server mode). */
  sid?: number;
}

export type EnemyKind = 'wolf' | 'wraith';

export interface Enemy {
  kind: EnemyKind;
  raid: boolean;
  born: number;
  x: number;
  y: number;
  hp: number;
  maxhp: number;
  spd: number;
  den: Den | null;
  wx: number;
  wy: number;
  t: number;
  hit: number;
  kbx: number;
  kby: number;
  ph: number;
  stun: number;
  dead: boolean;
  flip: boolean;
  atk: number;
  lunge: number;
  moving: boolean;
}

/**
 * The Frost Colossus (M5): stands at COLPOS for one fight, takes no HP damage and scores every hit
 * (prototype `colossus`, an entry in `enemies` with `kind: 'colossus'`).
 */
export interface ColossusActor {
  kind: 'colossus';
  x: number;
  y: number;
  dead: boolean;
  hit: number;
  ph: number;
  stun: number;
}

/** Anything torch bolts, watchtowers and skills can hit. */
export type Target = Enemy | ColossusActor;

export interface Bolt {
  x: number;
  y: number;
  tgt: Target;
  dmg: number;
  /** "r,g,b". */
  col: string;
  spd: number;
  l: number;
  /** Alliance members' bolts at the Colossus (cosmetic: they never count toward the tier). */
  who?: 'ally';
}

export interface GatherAct {
  type: 'tree' | 'coal';
  tgt: Tree | Coal;
  t: number;
  dur: number;
  hit: boolean;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  flip: boolean;
  up: boolean;
  walk: number;
  moving: boolean;
  hp: number;
  maxhp: number;
  down: number;
  fireCD: number;
  hit: number;
  stepT: number;
  foot: boolean;
  feedT: number;
  payT: number;
  lagX: number;
  cast: number;
  act: GatherAct | null;
}

export interface Blizzard {
  state: 'calm' | 'storm';
  t: number;
  dur: number;
  level: number;
  intensity: number;
  queue: EnemyKind[];
  spawnT: number;
  gap: number;
  warned: boolean;
  kills: number;
}

export interface Stats {
  wood: number;
  mined: number;
  fed: number;
  rescued: number;
  storms: number;
  kills: number;
  chests: number;
  research: number;
  deep: number;
}

export interface ResearchQueue {
  id: string;
  toLvl: number;
  startAt: number;
  endAt: number;
  total: number;
  helped?: boolean;
}

export interface Reward {
  w?: number;
  c?: number;
  m?: number;
  g?: number;
  t?: number;
  s5?: number;
  s60?: number;
  a?: number;
  pf?: number;
}

/**
 * Gameplay facts the server must hear about (M2 server mode). The local single-player build leaves
 * `City.log` null.
 */
export interface SimLog {
  gathered(kind: 'tree' | 'coal', index: number, byChief: boolean): void;
  delivered(item: Item): void;
  chestOpened(index: number): void;
  killed(kind: EnemyKind): void;
}

/** Player intents the sim applied locally; server mode forwards them to the API. */
export type CityAction =
  | { t: 'build'; slot: string }
  | { t: 'pylon'; slot: string; x: number; y: number }
  | { t: 'speedup'; slot: string; kind: 'free' | 's5' | 's60' | 'gem' }
  | { t: 'research'; id: string }
  | { t: 'law'; id: string }
  | { t: 'job'; idx: number; job: Item }
  | { t: 'quest'; idx: number }
  | { t: 'questSkip'; idx: number }
  | { t: 'skill'; id: 'over' | 'ult' }
  | { t: 'builder' };
