/**
 * Live ops (M7): the daily Hall of Chiefs, the weekly Frost Festival shop, the Lucky Wheel, push
 * categories and analytics events. Data from GAME_DATA and the prototype (`HOC`, `FEST`, `WHEEL`).
 * Everything resets on UTC boundaries: days at 00:00, weeks on Monday 00:00.
 */
import { GAME_DATA } from './generated/gameData';
import type { Reward } from './schema';

/**
 * City counters events are scored on. The first thirteen are the prototype's `CNT` keys (daily
 * tasks use them too); the rest count what the Frost Pass and the Hall add.
 */
export const COUNTER_IDS = [
  'chop',
  'mine',
  'feed',
  'train',
  'beast',
  'gath',
  'fish',
  'build',
  'speed',
  'hero',
  'help',
  'res',
  'kills',
  'heal',
  'rescue',
  'storm',
  'colossus',
  'quest',
  'exp',
  'arena',
] as const;
export type CounterId = (typeof COUNTER_IDS)[number];
export type Counters = Record<CounterId, number>;

/** `w` points for every `per` (default 1) of counter `c` since the period started. */
export interface ScoreTerm {
  c: CounterId;
  w: number;
  per?: number;
}

// ------------------------------------------------------------------ Hall of Chiefs

export type HallThemeId = 'builder' | 'drills' | 'hunt' | 'provider' | 'heroes';

export interface HallTheme {
  id: HallThemeId;
  score: readonly ScoreTerm[];
}

const H = GAME_DATA.hallOfChiefs;

/**
 * One theme a day, in this order (prototype `hocDay`: UTC day number modulo 5). Points count
 * from the day's first visit, as the prototype's daily counters did.
 */
export const HALL = {
  themes: [
    {
      id: 'builder',
      score: [
        { c: 'build', w: 300 },
        { c: 'res', w: 400 },
      ],
    },
    {
      id: 'drills',
      score: [
        { c: 'train', w: 3 },
        { c: 'heal', w: 1 },
      ],
    },
    {
      id: 'hunt',
      score: [
        { c: 'beast', w: 120 },
        { c: 'kills', w: 15 },
      ],
    },
    {
      id: 'provider',
      score: [
        { c: 'gath', w: 1, per: 10 },
        { c: 'chop', w: 2 },
        { c: 'mine', w: 3 },
      ],
    },
    {
      id: 'heroes',
      score: [
        { c: 'hero', w: 150 },
        { c: 'fish', w: 40 },
        { c: 'speed', w: 60 },
      ],
    },
  ] satisfies readonly HallTheme[] as readonly HallTheme[],
  milestones: H.milestones.map((m) => ({ points: m.points, reward: m.reward as Reward })),
  /** Shown on the day's board (state-wide, real players). */
  show: 20,
} as const;

// ------------------------------------------------------------------ Frost Festival

export interface FestivalItem {
  id: string;
  /** Token price. */
  cost: number;
  /** Per week. */
  limit: number;
  reward: Reward | null;
  skin: string | null;
}

/** A weekly shop paid in festival tokens; stock resets every Monday 00:00 UTC. */
export const FESTIVAL = {
  items: GAME_DATA.festivalShop.map((f): FestivalItem => ({
    id: f.id,
    cost: f.c,
    limit: f.lim,
    reward: 'r' in f && f.r ? (f.r as Reward) : null,
    skin: 'skin' in f && f.skin ? f.skin : null,
  })),
} as const;

// ------------------------------------------------------------------ Lucky Wheel

/** Odds are shown in the wheel screen (weights / total). One free spin per UTC day. */
export const WHEEL = {
  segments: GAME_DATA.luckyWheel.map((s) => ({ reward: s.r as Reward, weight: s.w, color: s.c })),
  cost: 50,
  /** Paid spins per UTC day (the prototype had no limit). */
  paidPerDay: 30,
} as const;

// ------------------------------------------------------------------ push

/**
 * Push categories, each switchable in settings. `raid` is the only one sent in quiet hours: an
 * attack on the city is the one thing a player wants to be woken for (and can switch off).
 */
export const PUSH_CATEGORIES = ['raid', 'storm', 'timers', 'alliance', 'events'] as const;
export type PushCategory = (typeof PUSH_CATEGORIES)[number];

export const PUSH = {
  /** Default quiet hours, the device's local time: [from, to). */
  quiet: [22, 8] as const,
  /** Pushes per player per UTC day outside `raid`. */
  dailyCap: 6,
  /** Grouping: one push per category in this window. */
  collapseSec: 15 * 60,
} as const;

// ------------------------------------------------------------------ analytics

/**
 * Client events the server accepts (`POST /analytics/batch`), anything else is dropped. Purchases,
 * claims and spins are logged by the server itself; the client reports funnels and screens.
 */
export const ANALYTICS_EVENTS = [
  'session_start',
  'session_end',
  'tutorial_step',
  'screen_view',
  'shop_open',
  'offer_shown',
  'offer_click',
  'purchase_start',
  'purchase_cancel',
  'purchase_fail',
  'push_open',
  'settings_change',
  'error',
] as const;
export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

export const ANALYTICS = {
  /** Events per batch and per player per hour. */
  batchMax: 50,
  hourlyMax: 600,
  /** Kept in the database for this many days (older rows are deleted by the worker). */
  retainDays: 90,
  /** Longest string prop (an `error` event's message and stack may be longer: `errorProps`). */
  propMax: 100,
  /** The longer strings an `error` event carries: its message and the top of its stack. */
  errorProps: { msg: 300, stack: 1500 },
  /** `error` events one session reports at most (each place + message once). */
  errorsPerSession: 20,
} as const;

/**
 * Quests that make the tutorial (up to "Survive the Blizzard"): each one completed is reported as
 * `tutorial_step` (`quest` 1..N), the push prompt waits for them and the admin funnel counts them.
 */
export const TUTORIAL_QUESTS = 10;
