/**
 * Wire contract between the game client and the server (JSON over HTTPS + WebSocket).
 * The server annotates its responses with these types and the client reads them, so a change on
 * either side fails the typecheck of the other.
 */
import type {
  AllianceRank,
  AllianceShopId,
  AllianceTechId,
  AnalyticsEventName,
  ArtifactId,
  BoostId,
  HallThemeId,
  OfferTrigger,
  ProductId,
  ProductKind,
  PushCategory,
  QuestMetric,
  RankBoard,
  RankReward,
  ReportKind,
  ReportReason,
  Reward,
  SkinId,
} from '@thawline/content';
import type { ActiveOffer } from './live/rules';
import type { ColossusFinish, TechLevels } from './alliance/rules';
import type { BossAttackResult, BossRankRow, BossSummary } from './alliance/boss';
import type { Rates } from './city/economy';
import type { HeroId, Replay, TroopType, Troops } from './army/rules';
import type { ArenaOpp, Res3 } from './pvp/rules';
import type { ArmyData, ExpeditionResult, PowerBreakdown, RecruitResult } from './army/state';
import type { SiteDef, WorldObjKind } from './world/gen';
import type { TypeCounts } from './world/rules';
import type {
  ArtifactGrant,
  BattleReport,
  CatchResult,
  FishCast,
  March,
  MarchKind,
  MarchStage,
  StoryChoiceResult,
  StoryState,
} from './world/state';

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
  | { type: 'army.trained'; k: TroopType; t: number; n: number; from?: number }
  | { type: 'army.healed'; n: number }
  | { type: 'chief.level'; lv: number; reward: { g: number; a: number }; owl: boolean }
  | { type: 'storm.start'; level: number; endAt: number }
  | { type: 'storm.end'; level: number; reward: Record<string, number> }
  | { type: 'survivor.rescued'; idx: number; name: string }
  | { type: 'offline'; secs: number; eff: number; w: number; c: number; m: number; builds: string[] }
  | { type: 'quest.done'; idx: number }
  | { type: 'furnace.out' }
  /** A march changed stage (arrived, started working, turned back). `why` when it turned back. */
  | { type: 'march.updated'; id: string; k: MarchKind; st: MarchStage; why?: string }
  /** A march is home with its loot (and an artifact, if one was found). */
  | { type: 'march.done'; id: string; k: MarchKind; res: WireReward | null; art: ArtifactGrant | null }
  /** A battle report was mailed. */
  | { type: 'report.new'; id: string; mailId: string; win: boolean; replay: Replay }
  /** Scouts found a frontier chapter (it is ready to read). */
  | { type: 'story.found'; ch: number }
  | { type: 'mail.new'; id: string; cat: MailCat }
  /** A raid on my city was resolved (M6): `raided` when the attackers won and took `lost`. */
  | {
      type: 'raid.defended';
      id: string;
      raided: boolean;
      from: { name: string; tag: string | null };
      lost: Res3;
    };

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

/** A march on the wire: everything but its server seed. */
export type MarchWire = Omit<March, 'seed'>;

/** The player's world state (M4). Shared objects come from `GET /world/view`. */
export interface WorldWire {
  stateId: number;
  /** State seed and shape: terrain and object positions are generated client-side. */
  seed: number;
  sectorsX: number;
  sectorsY: number;
  home: { x: number; y: number };
  slot: number;
  /** March slots and speed (map units per second). */
  slots: number;
  speed: number;
  marches: MarchWire[];
  sites: SiteDef[];
  story: StoryState;
  arts: ArtifactId[];
  /** Catches per species. */
  fish: number[];
  baitMax: number;
  baitAt: number;
  /** An unresolved cast: the species and the bite time (never the seed). */
  cast: Omit<FishCast, 'seed'> | null;
}

/** A shared world object in a view. */
export interface WorldObjWire {
  id: string;
  k: WorldObjKind;
  t: string | null;
  lv: number;
  x: number;
  y: number;
  /** Node units left (null = full). */
  left: number | null;
  /** Refills / respawns at (ms), null when available. */
  readyAt: number | null;
  /** Someone is gathering or digging here. */
  busy: boolean;
  hp: number | null;
}

/** A player city on the state map. */
export interface CityTile {
  slot: number;
  x: number;
  y: number;
  name: string;
  power: number;
  furnaceLvl: number;
  chiefLv: number;
  me: boolean;
  /** The chief's player id (scout and raid target) and alliance tag (M6). */
  id: string;
  tag: string | null;
  /** Peace Shield or newbie protection until (ms): no scouting or raiding before then. */
  protectedUntil: number;
}

/** `GET /world/view?x&y&w&h`. */
export interface WorldViewBody {
  serverNow: number;
  stateId: number;
  objs: WorldObjWire[];
  cities: CityTile[];
}

/** `POST /march/send`. Gather and beast marches choose troops by type; explore and dig send scouts. */
export interface MarchSendBody {
  k: MarchKind;
  tid: string;
  n?: TypeCounts;
  hero?: HeroId | null;
}
export interface MarchSendResultBody {
  march: MarchWire;
}
export interface MarchRecallBody {
  id: string;
}
export interface StoryChooseBody {
  ch: number;
  choice: number;
}
export type StoryChooseResultBody = StoryChoiceResult;
/** `POST /fishing/cast` result: the species is fixed now (server roll); it bites at `biteAt`. */
export type FishCastResultBody = Omit<FishCast, 'seed'>;
export interface FishResolveBody {
  id: string;
  ok: boolean;
}
export type FishResolveResultBody = CatchResult;

export type MailCat = 'system' | 'report' | 'alliance' | 'event';

/** A mail. `title`/`body` are i18n keys with `params`; `scene` links a story chapter. */
export interface MailWire {
  id: string;
  cat: MailCat;
  title: string;
  body: string;
  params: Record<string, string | number> | null;
  scene: number | null;
  attachments: WireReward | null;
  createdAt: number;
  expiresAt: number;
  read: boolean;
  claimed: boolean;
  report: BattleReport | null;
  /** A scout report (M6). */
  scout: ScoutReport | null;
}

/** `GET /mail/list`. */
export interface MailListBody {
  mails: MailWire[];
  unread: number;
}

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
  world: WorldWire;
  mail: { unread: number };
  /** Alliance membership, donations, gifts, helps, rallies today and the Frost Colossus (M5). */
  alliance: AllianceSync;
  /** Peace Shield, newbie protection, raids on the way and recent scouts (M6). */
  pvp: PvpSync;
  /** Badges for the shop and the events (M7). */
  live: LiveSync;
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

/** Sign in with Apple / Google (`POST /auth/{provider}`, `POST /auth/link`). */
export type SignInProvider = 'apple' | 'google';

/** `GET /account` (M8): the player id support asks for, and the sign-ins that can restore it. */
export interface AccountInfo {
  id: string;
  name: string;
  linked: Record<SignInProvider, boolean>;
  /** The email this account logs in with (email + password), or null. */
  email: string | null;
  createdAt: number;
}

/** `POST /report` (M8): a chat line (`ref` = its id, `targetId` = its author), a chief or an alliance. */
export interface ReportBody {
  kind: ReportKind;
  targetId: string;
  ref?: string;
  reason: ReportReason;
  note?: string;
}

/** A row of `GET /blocks` (and of the answers to `POST /blocks`, `DELETE /blocks/:id`). */
export interface BlockWire {
  id: string;
  name: string;
  at: number;
}

/** Error body for any non-2xx answer. */
export interface ApiErrorBody {
  error: string;
  message?: string;
}

// ------------------------------------------------------------------ alliance (M5)

/** A row of `GET /alliance/list`. */
export interface AllianceSummary {
  id: string;
  tag: string;
  name: string;
  desc: string;
  lang: string;
  /** 1 + the sum of tech levels. */
  lvl: number;
  members: number;
  max: number;
  /** Sum of the members' power. */
  power: number;
}

export interface AllianceTechWire {
  id: AllianceTechId;
  lv: number;
  prog: number;
  /** Progress for the next level; 0 at max. */
  need: number;
}

export interface AllianceWire extends AllianceSummary {
  leaderId: string;
  techs: AllianceTechWire[];
}

export interface AllianceMemberWire {
  id: string;
  name: string;
  rank: AllianceRank;
  power: number;
  furnaceLvl: number;
  /** Best Frost Colossus damage (the alliance's damage board). */
  colBest: number;
  joinedAt: number;
  lastSeen: number;
}

/** A chat line. System lines have no `from` and carry an i18n `key` with `params` instead of `text`. */
export interface ChatWire {
  id: string;
  at: number;
  from: { id: string; name: string; rank: AllianceRank } | null;
  text: string | null;
  key: string | null;
  params: Record<string, string | number> | null;
}

/** An open help request (a member's build or research). */
export interface HelpWire {
  id: string;
  playerId: string;
  name: string;
  /** `b` building (ref = building id), `r` research (ref = research id). */
  kind: 'b' | 'r';
  ref: string;
  lvl: number;
  helps: number;
  max: number;
  /** I already helped this one. */
  helped: boolean;
}

export interface RallyMemberWire {
  id: string;
  name: string;
  power: number;
}

export interface RallyWire {
  id: string;
  leaderId: string;
  leaderName: string;
  /** The titan's object id, position and level at the start. */
  tid: string;
  x: number;
  y: number;
  titanLv: number;
  startAt: number;
  gatherEndsAt: number;
  arriveAt: number;
  status: 'gather' | 'march' | 'done' | 'cancelled';
  members: RallyMemberWire[];
  /** Damage, tier and kill once resolved. */
  result: { dmg: number; tier: number; kill: boolean; hpLeft: number; maxHp: number } | null;
}

/** `SyncPayload.alliance`. */
export interface AllianceSync {
  id: string | null;
  tag: string | null;
  name: string | null;
  rank: AllianceRank | null;
  /** Alliance tech levels (production, troop attack, march speed, help cuts); zeros outside one. */
  tech: TechLevels;
  /** Donations left, when the next one came back, and the stock's shape. */
  don: number;
  donAt: number;
  donMax: number;
  donRegenSec: number;
  /** Unclaimed gifts. */
  gifts: number;
  /** Members' requests I can still help, and when HELP ALL is ready again (ms). */
  helpable: number;
  helpReadyAt: number;
  /** My open help requests. */
  myHelps: number;
  /** Rallies started or joined today and the daily limit (null = unlimited). */
  rallies: { today: number; limit: number | null };
  /** Joining gives gems once. */
  joinedOnce: boolean;
  /** Frost Colossus: the fight number, start of the next or current fight, best damage, and the damage cap. */
  colossus: { n: number; at: number | null; best: number; cap: number };
  /** The weekly alliance boss (Ice Wyrm); null outside an alliance. */
  boss: BossSummary | null;
}

/** `GET /alliance/list?q=`. */
export interface AllianceListBody {
  alliances: AllianceSummary[];
}

/** `GET /alliance/me`: everything the ALLIANCE screen shows. */
export interface AllianceMeBody {
  alliance: AllianceWire | null;
  members: AllianceMemberWire[];
  helps: HelpWire[];
  rallies: RallyWire[];
  /** The weekly alliance boss and this week's damage ranking; null outside an alliance. */
  boss: { summary: BossSummary; ranking: BossRankRow[] } | null;
}

export interface AllianceCreateBody {
  tag: string;
  name: string;
  desc?: string;
  lang?: string;
}
export interface AllianceJoinBody {
  id: string;
}
export interface AllianceMemberBody {
  playerId: string;
}
export interface AllianceRankBody {
  playerId: string;
  rank: AllianceRank;
}
export interface AllianceResultBody {
  alliance: AllianceWire | null;
  /** Gems granted (first join). */
  gems?: number;
  /** Leaving as the last member disbands the alliance. */
  disbanded?: boolean;
}

/** `GET /alliance/chat?before=<id>`: newest last. */
export interface ChatPageBody {
  messages: ChatWire[];
  more: boolean;
}
export interface ChatSendBody {
  text: string;
}
export interface ChatSendResultBody {
  message: ChatWire;
}

/** `POST /alliance/help` (HELP ALL) result. */
export interface HelpAllResultBody {
  helped: number;
  gems: number;
  coins: number;
}
/** `POST /alliance/gifts/claim` result. */
export interface GiftClaimResultBody {
  n: number;
  reward: WireReward;
}
export interface DonateBody {
  tech: AllianceTechId;
}
export interface DonateResultBody {
  tech: AllianceTechId;
  wood: number;
  coins: number;
  levelUp: number | null;
  techs: AllianceTechWire[];
}
export interface AllianceShopBody {
  id: AllianceShopId;
}
export interface AllianceShopResultBody {
  id: AllianceShopId;
  reward: WireReward | null;
  shieldUntil: number | null;
}

export interface RallyStartBody {
  /** The titan's object id. */
  tid: string;
  n: TypeCounts;
  hero?: HeroId | null;
}
export interface RallyJoinBody {
  id: string;
  n: TypeCounts;
  hero?: HeroId | null;
}
export interface RallyResultBody {
  rally: RallyWire;
  march: MarchWire;
}

export interface ColossusFinishBody {
  n: number;
  dmg: number;
}
export type ColossusFinishResultBody = ColossusFinish;

/** `POST /alliance/boss/attack` (no body: the server uses the saved lineup). */
export type BossAttackResultBody = BossAttackResult & { boss: BossSummary };

/**
 * WebSocket events (server → client) added in M5:
 * - `alliance.chat` `{ message: ChatWire }`
 * - `alliance.help` `{ from: string; n: number }`: members helped my timers (resync to see the cut)
 * - `alliance.updated` `{ reason: 'join' | 'leave' | 'kick' | 'rank' | 'tech' | 'disband' | 'helps' | 'boss' }`
 * - `alliance.gift` `{ n: number }`
 * - `rally.updated` `{ rally: RallyWire }`
 * - `alliance.chat.deleted` `{ id: string }`: a moderator removed that line (M8)
 *
 * Client → server over the socket: `{ "type": "chat", "text": "…" }` (same rules as `POST /alliance/chat`).
 */
export type AllianceEvent =
  | { type: 'alliance.chat'; message: ChatWire }
  | { type: 'alliance.help'; from: string; n: number }
  | {
      type: 'alliance.updated';
      reason: 'join' | 'leave' | 'kick' | 'rank' | 'tech' | 'disband' | 'helps' | 'boss';
    }
  | { type: 'alliance.gift'; n: number }
  | { type: 'rally.updated'; rally: RallyWire }
  | { type: 'alliance.chat.deleted'; id: string };

// ------------------------------------------------------------------ PvP and rankings (M6)

/** A raid marching on my city. */
export interface IncomingRaid {
  id: string;
  from: { id: string; name: string; tag: string | null };
  /** Where it set off, when, and when it lands (ms). */
  x: number;
  y: number;
  t0: number;
  ta: number;
  /** Troops in the march (its size shows on the map). */
  n: number;
}

export interface PvpSync {
  shieldUntil: number;
  /** Newbie protection end (0 once given up by attacking). */
  newbieUntil: number;
  incoming: IncomingRaid[];
  /** Recent scouts: target player id → when (ms). */
  scouts: Record<string, number>;
}

/** `POST /scout`. */
export interface ScoutBody {
  playerId: string;
}

/** What scouts saw (prototype scout report): the army at home and what can be looted. */
export interface ScoutReport {
  id: string;
  name: string;
  tag: string | null;
  at: number;
  fl: number;
  power: number;
  troops: Troops;
  armyPow: number;
  stock: Res3;
  towers: number;
}

export interface ScoutResultBody {
  report: ScoutReport;
  mailId: string;
}

/** `POST /raid/send`. */
export interface RaidSendBody {
  playerId: string;
  n: TypeCounts;
  hero?: HeroId | null;
}

export interface RaidSendResultBody {
  march: MarchWire;
  raidId: string;
}

/** `POST /shield/activate` (120 gems). */
export interface ShieldResultBody {
  shieldUntil: number;
}

export interface RankRow {
  rank: number;
  /** Player id, or alliance id on the alliance board. */
  id: string;
  name: string;
  tag: string | null;
  value: number;
  /** Chief level (power board), members (alliance board), wins (arena). */
  lv: number;
  /** State number (cross-state arena board). */
  state: number | null;
  me: boolean;
}

/** `GET /rank/:board`. */
export interface RankBody {
  board: RankBoard;
  season: number;
  endsAt: number;
  /** The state ranked (null for the cross-state arena). */
  stateId: number | null;
  rows: RankRow[];
  /** My row (my alliance's on the alliance board); null when unranked. */
  me: RankRow | null;
  rewards: RankReward[];
}

/** An arena opponent on the wire. */
export type ArenaOppWire = ArenaOpp & { pts: number };

/** `GET /arena`. */
export interface ArenaBody {
  season: number;
  endsAt: number;
  points: number;
  /** Cross-state rank (null before the first fight). */
  rank: number | null;
  wins: number;
  losses: number;
  tickets: number;
  ticketsAt: number;
  ticketMax: number;
  regenSec: number;
  team: HeroId[];
  teamPow: number;
  opps: ArenaOppWire[];
  /** The list can be refreshed again from (ms). */
  refreshAt: number;
}

/** `POST /arena/battle`. */
export interface ArenaBattleBody {
  /** Index in the offered list. */
  i: number;
}

export interface ArenaBattleResultBody {
  win: boolean;
  chance: number;
  delta: number;
  points: number;
  reward: { g: number; xp: number } | null;
  opp: ArenaOppWire;
  team: HeroId[];
  teamPow: number;
  anim: number;
  arena: ArenaBody;
}

/**
 * WebSocket events (server → client) added in M6:
 * - `raid.incoming` `{ raid: IncomingRaid }`: a raid set off for my city
 * - `raid.cancelled` `{ id }`: it was recalled
 * - `city.scouted` `{ by: { name, tag } }`
 * The defender's result arrives as game events (`raid.defended`, `report.new`, `mail.new`).
 */
export type PvpEvent =
  | { type: 'raid.incoming'; raid: IncomingRaid }
  | { type: 'raid.cancelled'; id: string }
  | { type: 'city.scouted'; by: { name: string; tag: string | null } };

// ------------------------------------------------------------------ M7: shop and live ops

/** What the HUD needs without opening a screen. */
export interface LiveSync {
  /** 0 never paid, 1 gift waiting, 2 claimed. */
  firstTopUp: 0 | 1 | 2;
  offer: ActiveOffer | null;
  /** Frost Pass XP, tier and rewards waiting to be claimed. */
  passXp: number;
  passClaimable: number;
  hallPoints: number;
  hallClaimable: number;
  wheelFree: boolean;
  /** Growth Fund milestones waiting to be claimed (M10; the shop button's dot). */
  fundClaimable: number;
}

export interface ProductWire {
  id: ProductId;
  kind: ProductKind;
  /** Store product id (`thawline.gems1000`). */
  sku: string;
  /** Reference price in US cents (299 = $2.99); the store shows the real local price. */
  cents: number;
  reward: Reward;
  owned: boolean;
}

/** `GET /shop`. */
export interface ShopBody {
  products: ProductWire[];
  vip: { pts: number; lv: number; next: number | null };
  firstTopUp: 0 | 1 | 2;
  firstTopUpGift: { reward: Reward; skin: string; pet: string };
  monthlyUntil: number | null;
  offer: ActiveOffer | null;
  /** Growth Fund (M10). */
  fund: FundBody;
}

/** The Growth Fund (M10): bought, the milestones claimed, and the furnace level they count. */
export interface FundBody {
  on: boolean;
  got: number[];
  furnaceLvl: number;
}

/** `POST /iap/validate`: a store purchase to check and grant (idempotent per store transaction). */
export interface IapValidateBody {
  platform: 'apple' | 'google';
  sku: string;
  /** Apple: the signed transaction (JWS). Google: the purchase token. */
  receipt: string;
}

export interface PurchaseResultBody {
  product: ProductId;
  reward: Reward;
  /** Gems given instead of an item already owned (0 otherwise). */
  duplicateGems: number;
  vipPts: number;
  vip: number;
  firstTopUp: 0 | 1 | 2;
  /** True when this store transaction had been granted before (a retry or a restore). */
  replay: boolean;
  /** The outfit added and worn (legendary bundles, M10). */
  skin?: SkinId | null;
  /** Combat boost items added (M10). */
  boosts?: Partial<Record<BoostId, number>>;
}

export interface FirstTopUpResultBody {
  reward: Reward;
  skin: string;
  pet: string;
}

/** `POST /offers/trigger`. */
export interface OfferTriggerBody {
  trigger: OfferTrigger;
}

export interface OfferResultBody {
  offer: ActiveOffer | null;
}

/** `GET /pass`. */
export interface PassBody {
  season: number;
  endsAt: number;
  xp: number;
  tier: number;
  xpPerTier: number;
  premium: boolean;
  free: { reward: Reward; claimed: boolean }[];
  prem: { reward: Reward; claimed: boolean }[];
}

export interface PassClaimBody {
  track: 'free' | 'prem';
  i: number;
}

export interface ClaimResultBody<T> {
  reward: Reward;
  view: T;
}

/** `GET /hall`. */
export interface HallBody {
  theme: HallThemeId;
  day: string;
  resetsAt: number;
  points: number;
  milestones: { points: number; reward: Reward; claimed: boolean }[];
  /** Today's leaders in my state (real players). */
  top: RankRow[];
  me: RankRow | null;
}

/** `GET /festival`. */
export interface FestivalBody {
  week: number;
  endsAt: number;
  tokens: number;
  items: {
    id: string;
    cost: number;
    limit: number;
    bought: number;
    reward: Reward | null;
    skin: string | null;
    owned: boolean;
  }[];
}

/** `GET /wheel`. */
export interface WheelBody {
  free: boolean;
  cost: number;
  paidLeft: number;
  segments: { reward: Reward; color: string; odds: number }[];
}

export interface WheelSpinResultBody {
  i: number;
  reward: Reward;
  cost: number;
  wheel: WheelBody;
}

/** `POST /push/register`. */
export interface PushRegisterBody {
  platform: 'ios' | 'android';
  token: string;
  /** Minutes east of UTC (quiet hours are the device's local time). */
  tzOffsetMin: number;
  locale: string;
  /** Categories switched off. */
  off: PushCategory[];
  quiet: boolean;
}

/** `POST /analytics/batch`. */
export interface AnalyticsBatchBody {
  events: { name: AnalyticsEventName; at: number; props?: Record<string, string | number | boolean> }[];
}
