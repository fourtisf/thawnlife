/** In-memory aggregate of one player's city, loaded inside a transaction and saved back. */
import type { PacingProfile } from '@thawline/content';

export type StatKey =
  'wood' | 'mined' | 'fed' | 'rescued' | 'storms' | 'kills' | 'chests' | 'research' | 'deep';
export type Stats = Record<StatKey, number> & {
  /** Systems from later milestones keep counters here (trained, beasts, fish, …). */
  st2?: Record<string, number>;
};

/** Sparse state of the generated map, keyed by index into `generateCity(seed)` arrays. */
export interface Spots {
  /** tree index → [logs, stumpUntil ms] (absent = untouched: 4 logs). */
  t: Record<string, [number, number]>;
  /** coal index → [coal left, regenAt ms] (absent = full). */
  k: Record<string, [number, number]>;
  /** coal rocks discovered (revealed by heat). */
  kf: number[];
  /** ice index → 1 found (cracking), 2 rescued. */
  ice: Record<string, 1 | 2>;
  /** chest index → 1 found, 3 opened. */
  ch: Record<string, 1 | 3>;
  /** deep-ice zones melted. */
  dp: number[];
  pod: [found: 0 | 1, opened: 0 | 1];
}

/** Fractional accumulators carried between ticks. */
export interface Acc {
  w: number;
  c: number;
  m: number;
  /** fuel burn progress, seconds. */
  burn: number;
  /** meat eaten progress. */
  eat: number;
  /** seconds since the last whole-second hope step. */
  hope: number;
  /** seconds since the last auto-feed. */
  feed: number;
}

export interface BlizState {
  /** When the next storm starts (ms). */
  nextAt: number;
  level: number;
  /** Active storm window (ms), set when `nextAt` passes while the player is online. */
  active: { startAt: number; endAt: number; level: number; kills: number } | null;
}

export interface BuildingRow {
  slot: string;
  kind: string;
  x: number;
  y: number;
  lvl: number;
  built: boolean;
  buildEndsAt: number | null;
  buildToLvl: number | null;
  buildTotalMs: number | null;
  buildFirst: boolean;
}

export interface SurvivorRow {
  idx: number;
  name: string;
  trait: string;
  job: string;
  sickUntil: number | null;
}

export interface ResearchQ {
  techId: string;
  toLvl: number;
  endsAt: number;
  totalMs: number;
}

export interface HeroRow {
  heroId: string;
  lvl: number;
  stars: number;
  shards: number;
}

export interface AuditEntry {
  reason: string;
  ref?: string;
  delta: Record<string, unknown>;
}

export type GameEvent =
  | { type: 'timer.done'; kind: 'build' | 'research'; ref: string; lvl: number }
  | { type: 'storm.start'; level: number; endAt: number }
  | { type: 'storm.end'; level: number; reward: Record<string, number> }
  | { type: 'survivor.rescued'; idx: number; name: string }
  | { type: 'offline'; secs: number; eff: number; w: number; c: number; m: number; builds: string[] }
  | { type: 'quest.done'; idx: number }
  | { type: 'furnace.out' };

export interface CityAgg {
  playerId: string;
  seed: number;
  profile: PacingProfile;
  player: { gems: number; vipPts: number; name: string; lastSeenAt: number; createdAt: number };
  meta: {
    tomes: number;
    sp5: number;
    sp60: number;
    builder2: boolean;
    monthlyUntil: number | null;
    starter: boolean;
    passPrem: boolean;
    signinDay: number;
    signinLast: string;
    chiefXp: number;
    chiefLv: number;
    pity: number;
    leaderHeroId: string | null;
  };
  city: {
    furnaceLvl: number;
    furnaceHp: number;
    fuel: number;
    hope: number;
    wood: number;
    coal: number;
    meat: number;
    alloy: number;
    petFood: number;
    tokens: number;
    allianceCoins: number;
    bait: number;
    packWood: number;
    packCoal: number;
    harvestSeq: number;
    lastHarvestAt: number;
    lawCdUntil: number;
    lastTickAt: number;
  };
  warm: Uint8Array;
  warmSig: string;
  spots: Spots;
  stats: Stats;
  acc: Acc;
  bliz: BlizState;
  buildings: Map<string, BuildingRow>;
  survivors: SurvivorRow[];
  laws: Set<string>;
  research: Record<string, number>;
  resQ: ResearchQ | null;
  quest: { idx: number; base: number };
  heroes: Map<string, HeroRow>;

  // change tracking for persistence
  dirtyBuildings: Set<string>;
  dirtySurvivors: Set<number>;
  newLaws: Set<string>;
  dirtyResearch: Set<string>;
  resQChanged: boolean;
  dirtyHeroes: Set<string>;
  audits: AuditEntry[];
  events: GameEvent[];
}
