/** In-memory aggregate of one player's city, loaded inside a transaction and saved back. */
import type { PacingProfile } from '@thawline/content';
import type { LiveData } from '@thawline/shared';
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
  IncomingRaid,
  Point,
  RaidView,
  RallyView,
  WorldData,
  WorldObj,
} from '@thawline/shared';
import type { RealtimeMessage } from '../realtime/hub';
import type { PushNote } from '../push/push';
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

/** The city's PvP data (M6). */
export interface PvpData {
  /** Newbie protection given up by attacking. */
  givenUp: boolean;
  /** Recent scouts: target player id → when (ms). */
  scouts: Record<string, number>;
}

/** A `Raid` row as read with `SELECT … FOR UPDATE`. */
export interface RaidRow {
  id: string;
  stateId: number;
  attackerId: string;
  defenderId: string;
  marchId: string;
  troops: unknown;
  hero: string | null;
  bonus: unknown;
  attacker: unknown;
  fromX: number;
  fromY: number;
  sentAt: Date;
  arriveAt: Date;
  status: string;
  seed: number;
  result: unknown;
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
    /** 0 never paid, 1 first top-up gift waiting, 2 claimed (M7). */
    firstTopUp: 0 | 1 | 2;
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
  /** The city's `pvp` JSON: newbie protection given up, recent scouts (M6). */
  pvp: PvpData;
  /** Raids this city's raid marches wait on (loaded and locked before marches settle). */
  raids: Map<string, RaidView>;
  /** Raid rows marching on this city, locked at load (the arrived ones resolve after marches settle). */
  defend: RaidRow[];
  /** Raids still on their way to this city (set after they are resolved; for the sync). */
  incoming: IncomingRaid[];
  /** Live-ops progress (M7): rolled over to the current day, week and Pass season by `cityTx`. */
  live: LiveData;
  /** Today's Hall of Chiefs points when the city saved (the day's board after commit). */
  hallScore: number | null;
  /** Chief power written with the city (the power leaderboard after commit). */
  savedPower: number | null;
  /** Sent after commit: messages for other players and timer jobs for their cities. */
  fanout: { to: string[]; msg: RealtimeMessage; push?: PushNote }[];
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
