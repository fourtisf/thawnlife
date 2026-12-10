/**
 * Alliance tuning (M5), ported from the prototype (v0.7) code and GAME_DATA `alliance`. GAME_DATA
 * holds the tech and shop tables; the coefficients the prototype hard-coded live here.
 * `@thawline/shared/alliance` reads every value below.
 */
import { GAME_DATA } from './generated/gameData';

/** Reward keys (the wire reward's numeric keys). */
export type AllianceRewardKey =
  'w' | 'c' | 'm' | 'g' | 't' | 's5' | 's60' | 'a' | 'tok' | 'pf' | 'bait' | 'acoin' | 'xp';

export type AllianceTechId = 'hearth' | 'iron' | 'roads' | 'aid';
export const ALLIANCE_TECH_IDS: readonly AllianceTechId[] = ['hearth', 'iron', 'roads', 'aid'];

export type AllianceShopId = 's5' | 'bt' | 'al' | 'pf' | 's60' | 'sh';

/** R5 leader, R4 officers, R1–R3 members (prototype member list). */
export type AllianceRank = 1 | 2 | 3 | 4 | 5;

export const ALLIANCE = {
  /** Members per alliance (prototype "n/50"). */
  maxMembers: 50,
  /** Tag: 3 letters or digits; name 3–20 characters; description up to 120. */
  tag: { len: 3 },
  name: { min: 3, max: 20 },
  desc: { max: 120 },
  /** Creating an alliance (the prototype only joined simulated ones). */
  createCostGems: 0,
  /** Joining an alliance for the first time (prototype `grant({g:50})`). */
  joinGems: 50,
  tech: {
    /** Bonus per level: production, troop attack, march speed, help cut. */
    perLvl: { hearth: 0.04, iron: 0.03, roads: 0.04, aid: 0.02 } as Record<AllianceTechId, number>,
    max: 5,
    /** Progress needed for the next level: base + perLvl × level (prototype `atNeed`). */
    need: { base: 100, perLvl: 60 },
  },
  donate: {
    /** Wood per donation: base + perLvl × the tech's level. */
    wood: { base: 300, perLvl: 150 },
    progress: 12,
    coins: 15,
    /** Donations held at most, one back every `regenSec`. */
    max: 10,
    regenSec: 360,
  },
  coins: { helpRequest: 10, helpAll: 10, donate: 15, rally: 30 },
  help: {
    /** Each help cuts this share of the timer's total (+ Mutual Aid), at least `minSec`. */
    cutBase: 0.05,
    minSec: 10,
    /** Helps one request can receive (the prototype's members sent 2–5). */
    max: 5,
    /** HELP ALL: one gem per member helped, once per `cooldownSec` (prototype). */
    gemsPerHelp: 1,
    cooldownSec: 60,
    /** Help rewards (gems and coins) stop after this many helps per day (anti alt-farming). */
    dailyRewardCap: 60,
    /** Alliance coins from help requests per day (10 per request). */
    dailyRequestCoinCap: 100,
  },
  gifts: {
    /** Each gift: gems in this range; a claim also drops one 5-min speed-up with this chance. */
    gems: [10, 30] as [number, number],
    s5Chance: 0.5,
    /** Unclaimed gifts expire. */
    ttlSec: 3 * 24 * 3600,
    /** At most this many unclaimed gifts are kept per player. */
    keep: 50,
  },
  chat: {
    maxLen: 120,
    /** Messages kept per alliance; history pages. */
    keep: 500,
    page: 50,
    /** Rate limit: at most `burst` messages per `windowSec`. */
    burst: 5,
    windowSec: 10,
  },
  rally: {
    /** Damage = round(dA × (win ? winMul : 1) × dmgMul) (prototype). */
    dmgMul: 40,
    winMul: 1.6,
    /** Damage tier thresholds: above each, one tier more (tiers 1–4). */
    tiers: [3e4, 8e4, 2e5],
    /** Reward per tier t: base + per × t. */
    reward: {
      a: { base: 10, per: 15 },
      g: { base: 0, per: 20 },
      w: { base: 0, per: 600 },
      c: { base: 0, per: 300 },
      xp: { base: 0, per: 40 },
      pf: { base: 0, per: 2 },
      t: { base: 0, per: 10 },
    } as Partial<Record<AllianceRewardKey, { base: number; per: number }>>,
    /** Extra reward when the rally brings the titan down. */
    killBonus: { g: 200, a: 100 } as Partial<Record<AllianceRewardKey, number>>,
    /** A titan kill sends every alliance member one gift. */
    killGifts: 1,
  },
  /**
   * The weekly alliance boss, the Ice Wyrm: one shared HP pool per alliance in five phases,
   * reset at the UTC week boundary (Monday 00:00). It is fought from the ALLIANCE screen through
   * the battle stage, never in the town. `@thawline/shared` (alliance/boss) reads every value.
   */
  boss: {
    /** Free attacks per member per UTC day. */
    attacksPerDay: 3,
    /** HP of phases 1–5 at boss Lv.1; each level above 1 multiplies them by `hpGrowth`. */
    phaseHp: [500_000, 1_000_000, 1_500_000, 2_500_000, 4_500_000],
    hpGrowth: 1.5,
    maxLv: 30,
    /**
     * Next week's level: +1 after the alliance defeated it, −1 when it stopped before phase
     * `holdFrom` was broken (or nobody fought), otherwise the same.
     */
    holdFrom: 3,
    /** The troop type the boss fights like in each phase; the type that beats it is its weakness. */
    fightsLike: ['lance', 'bow', 'shield', 'lance', 'bow'] as const,
    /** Share of the boss's army of that type (the rest split evenly over the other two). */
    mainShare: 0.8,
    /**
     * An attack is a fixed-length fight with no troop losses. Damage = round((the lineup's
     * battle damage × troopMul + its Hero Power × heroMul) × (1 ± spread)). heroMul went from
     * 100 to 89 when hero power spread its rarities wider (expedition enemies ×1.12), so a usual
     * lineup hits the boss as hard as before.
     */
    troopMul: 10,
    heroMul: 89,
    spread: 0.05,
    /** Every attack pays this at once. */
    attackReward: { g: 10, t: 15, s5: 1 },
    /**
     * When the alliance breaks phase n, every member gets reward n by mail (`sh`: Hero Shards of
     * the banner hero). Gems and EXP Tomes grow by `rewardPerLv` for each boss level above 1.
     */
    phaseReward: [
      { g: 40, t: 40, s5: 2 },
      { g: 60, t: 60, s5: 3 },
      { g: 90, t: 90, s60: 1 },
      { g: 140, t: 140, s60: 1, sh: 5 },
      { g: 220, t: 220, s60: 2, sh: 10 },
    ] as readonly Partial<Record<'g' | 't' | 's5' | 's60' | 'sh', number>>[],
    rewardPerLv: 0.1,
    /** Local play: simulated alliance members and how hard each hits next to the player. */
    sim: { members: 6, mul: [1.3, 1.1, 0.9, 0.8, 0.6, 0.5] as readonly number[], minBase: 20_000 },
  },
} as const;

/** GAME_DATA tech rows (names and descriptions). */
export const ALLIANCE_TECH = GAME_DATA.alliance.tech as readonly {
  id: AllianceTechId;
  n: string;
  d: string;
  max: number;
}[];

/** GAME_DATA shop rows: price in alliance coins; `r` is the reward, `shield` a 2 h Peace Shield. */
export const ALLIANCE_SHOP = GAME_DATA.alliance.shop as readonly {
  id: AllianceShopId;
  n: string;
  r?: Partial<Record<AllianceRewardKey, number>>;
  shield?: number;
  c: number;
}[];

/** Peace Shield from the alliance shop (prototype: 2 h). */
export const ALLIANCE_SHIELD_SEC = 2 * 3600;
