/** In-memory aggregate of one player's city, loaded inside a transaction and saved back. */
import type { PacingProfile } from '@thawline/content';
import type {
  ArmyData,
  BattleReport,
  BlizState,
  BuildingRow,
  GameEvent,
  ResearchQ,
  Spots,
  Stats,
  SurvivorRow,
  Point,
  RallyView,
  WorldData,
  WorldObj,
} from '@thawline/shared';
import type { RealtimeMessage } from '../realtime/hub';
import type { MailInput } from './mail';
import type { AllyAgg, AllyCounts, SocialData } from './social';
import type { StateInfo } from './states';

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

/** A mail written when the transaction saves (battle reports and story mails from the world). */
export interface Outgoing {
  mail: MailInput;
  report?: BattleReport;
}

/** The player's place on the world map, world data and the shared objects this request locked. */
export interface WorldAgg {
  state: StateInfo;
  slot: number;
  home: Point;
  data: WorldData;
  /** Objects locked in this transaction, by id. */
  objs: Map<string, WorldObj>;
  /** Live state of each locked object as loaded (only changed objects are written back). */
  objSnap: Map<string, string>;
  /** Sectors whose cached views must be dropped after commit. */
  dirtySectors: Set<string>;
  outbox: Outgoing[];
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
    /** Peace Shield until (ms); raids arrive in M6. */
    shieldUntil: number;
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
  /** World map state (M4); null only for a pre-M4 city before its first transaction places it. */
  world: WorldAgg | null;
  /** Unread mails (set when the transaction saves). */
  mailUnread: number;
  /** Alliance membership and tech (M5); null outside an alliance. */
  ally: AllyAgg | null;
  /** The city's `social` JSON: donations, help/rally counters, Colossus schedule. */
  social: SocialData;
  /** Gifts waiting, requests to help, my open requests (set when the transaction saves). */
  allyCounts: AllyCounts | null;
  /** Timers running when the city loaded (`b:<slot>:<lvl>` / `r:<tech>:<lvl>` → end): new ones ask for help. */
  timersAtLoad: Map<string, number>;
  /** Rallies this city's rally marches belong to (loaded before marches settle). */
  rallies: Map<string, RallyView>;
  /** Sent after commit: messages for other players and timer jobs for their cities. */
  fanout: { to: string[]; msg: RealtimeMessage }[];
  pokes: { playerId: string; ref: string; at: number }[];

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
