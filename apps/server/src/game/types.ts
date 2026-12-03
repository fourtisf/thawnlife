/** In-memory aggregate of one player's city, loaded inside a transaction and saved back. */
import type { PacingProfile } from '@thawline/content';
import type {
  ArmyData,
  BlizState,
  BuildingRow,
  GameEvent,
  ResearchQ,
  Spots,
  Stats,
  SurvivorRow,
} from '@thawline/shared';

export type {
  BlizState,
  BuildingRow,
  GameEvent,
  HeroRow,
  ResearchQ,
  Spots,
  StatKey,
  Stats,
  SurvivorRow,
} from '@thawline/shared';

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
  /** Overdrive active until (ms) and its cooldown end (ms); absent = never used. */
  over?: number;
  overCd?: number;
}

export interface AuditEntry {
  reason: string;
  ref?: string;
  delta: Record<string, unknown>;
}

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
  /**
   * Heroes, troops, expedition, Chief level, gear, pets and skins (shared `ArmyData`). The single
   * source of truth in memory: heroes, leader, team, pity and Chief level persist to `Hero` and
   * `PlayerMeta`, the rest to `Army`.
   */
  army: ArmyData;
  /** Leader ultimate cooldown end (ms). */
  ultCdUntil: number;

  // change tracking for persistence
  dirtyBuildings: Set<string>;
  dirtySurvivors: Set<number>;
  newLaws: Set<string>;
  dirtyResearch: Set<string>;
  resQChanged: boolean;
  /** Hero rows as loaded (JSON per hero) so only changed heroes are written back. */
  heroSnap: Map<string, string>;
  audits: AuditEntry[];
  events: GameEvent[];
}
