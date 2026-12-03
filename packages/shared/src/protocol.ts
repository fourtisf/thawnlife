/**
 * Wire contract between the game client and the server (JSON over HTTPS + WebSocket).
 * The server annotates its responses with these types and the client reads them, so a change on
 * either side fails the typecheck of the other.
 */
import type { QuestMetric } from '@thawline/content';
import type { Rates } from './city/economy';
import type { HeroId, TroopType } from './army/rules';
import type { ArmyData, ExpeditionResult, PowerBreakdown, RecruitResult } from './army/state';

export type StatKey =
  'wood' | 'mined' | 'fed' | 'rescued' | 'storms' | 'kills' | 'chests' | 'research' | 'deep';
export type Stats = Record<StatKey, number> & {
  /** Systems from later milestones keep counters here (trained, beasts, fish, …). */
  st2?: Record<string, number>;
};

/** Sparse state of the generated map, keyed by index into `generateCity(seed)` arrays. */
export interface Spots {
  /** tree index → [logs, stumpUntil ms] (absent = untouched: full logs). */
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

export type WireReward = Partial<
  Record<'w' | 'c' | 'm' | 'g' | 't' | 's5' | 's60' | 'a' | 'tok' | 'pf' | 'bait' | 'acoin' | 'xp', number>
> & { sh?: Record<string, number>; hero?: string };

export type GameEvent =
  | { type: 'timer.done'; kind: 'build' | 'research' | 'train' | 'heal'; ref: string; lvl: number }
  | { type: 'army.trained'; k: TroopType; t: number; n: number }
  | { type: 'army.healed'; n: number }
  | { type: 'chief.level'; lv: number; reward: { g: number; a: number }; owl: boolean }
  | { type: 'storm.start'; level: number; endAt: number }
  | { type: 'storm.end'; level: number; reward: Record<string, number> }
  | { type: 'survivor.rescued'; idx: number; name: string }
  | { type: 'offline'; secs: number; eff: number; w: number; c: number; m: number; builds: string[] }
  | { type: 'quest.done'; idx: number }
  | { type: 'furnace.out' };

/** Messages pushed over `/ws` (game events plus connection housekeeping). */
export type PushMessage =
  | GameEvent
  | { type: 'hello'; serverNow: number }
  | { type: 'pong'; serverNow: number }
  | { type: 'city.updated'; serverNow: number };

/** Army state on the wire: `ArmyData` without server bookkeeping, plus derived values. */
export type ArmyWire = Omit<ArmyData, 'xpBase'> & {
  /** Limited-banner SSR right now and when it rotates (ms). */
  banner: HeroId;
  bannerEndsAt: number;
  energyCap: number;
  power: PowerBreakdown;
};

/** `POST /heroes/recruit` result. */
export type RecruitResultBody = RecruitResult;
/** `POST /expedition/battle` result. */
export type ExpeditionResultBody = ExpeditionResult;

/** `GET /me/sync` and the `state` of every intent response. */
export interface SyncPayload {
  serverNow: number;
  player: { id: string; name: string; gems: number; vipPts: number; vip: number };
  inventory: {
    tomes: number;
    sp5: number;
    sp60: number;
    alloy: number;
    petFood: number;
    tokens: number;
    allianceCoins: number;
    bait: number;
  };
  perks: { builder2: boolean; starter: boolean; passPrem: boolean; monthlyUntil: number | null };
  city: {
    seed: number;
    profile: 'demo' | 'production';
    furnaceLvl: number;
    furnaceHp: number;
    fuel: number;
    fuelMax: number;
    hope: number;
    wood: number;
    coal: number;
    meat: number;
    rates: Rates;
    packWood: number;
    packCoal: number;
    harvestSeq: number;
    lawCdUntil: number;
    /** Overdrive active until (ms); 0 when off. */
    overUntil: number;
    thawPct: number;
  };
  /** Base64 of the packed warm bitset. */
  warm: string;
  spots: Spots;
  stats: Stats;
  bliz: BlizState;
  buildings: BuildingRow[];
  survivors: SurvivorRow[];
  laws: string[];
  research: Record<string, number>;
  resQ: ResearchQ | null;
  quest: { idx: number; base: number; total: number; metric: QuestMetric | null };
  heroes: HeroRow[];
  leaderHeroId: string | null;
  army: ArmyWire;
  signin: { day: number; last: string };
  events: GameEvent[];
}

/** Intent responses: the intent's own result plus the authoritative state after it. */
export interface IntentResponse<R = unknown> {
  result: R;
  state: SyncPayload;
}

/** `POST /city/harvest` body. Indices are into the `generateCity(seed)` arrays. */
export interface HarvestReportBody {
  seq: number;
  /** [treeIndex, logs] */
  chops: [number, number][];
  /** [coalIndex, units] */
  mines: [number, number][];
  chiefChops: number;
  chiefMines: number;
  delivered: { w: number; c: number };
  chests: number[];
  kills: { wolf: number; wraith: number };
}

export interface HarvestResultBody {
  duplicate: boolean;
  clamped: boolean;
  accepted: { wood: number; coal: number; deliveredW: number; deliveredC: number; kills: number };
  chests: { idx: number; reward: WireReward }[];
  rngSeed: number;
}

export interface AuthTokens {
  playerId: string;
  isNew: boolean;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/** Error body for any non-2xx answer. */
export interface ApiErrorBody {
  error: string;
  message?: string;
}
