/**
 * Monetization and live-ops rules (M7): purchases and their perks, the first top-up, VIP points,
 * triggered offers, the Frost Pass, the Hall of Chiefs, the Frost Festival shop and the Lucky
 * Wheel. Pure: the server keeps `LiveData` in the player's row and calls these in the city's
 * transaction; the wheel rolls on a server seed.
 *
 * Every period is counted on UTC boundaries: days at 00:00, weeks on Monday 00:00, Pass seasons
 * every 28 days from Monday 2026-01-05.
 */
import {
  COUNTER_IDS,
  FESTIVAL,
  FUND,
  HALL,
  OFFER_TRIGGERS,
  PASS,
  SHOP,
  WHEEL,
  type BoostId,
  type Counters,
  type HallTheme,
  type OfferId,
  type OfferTrigger,
  type Pacing,
  type ProductDef,
  type Reward,
  type ScoreTerm,
  type SkinId,
} from '@thawline/content';
import { weightedIndex, type Rng } from '../rng';

const DAY = 86_400_000;

export class LiveError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}
const fail = (code: string): never => {
  throw new LiveError(code);
};

// ------------------------------------------------------------------ periods

export const dayOf = (now: number): string => new Date(now).toISOString().slice(0, 10);
export const nextDayAt = (now: number): number => (Math.floor(now / DAY) + 1) * DAY;
/** Monday-based week number (1970-01-01 was a Thursday). */
export const weekOf = (now: number): number => Math.floor((now / DAY + 3) / 7);
export const weekEndAt = (week: number): number => ((week + 1) * 7 - 3) * DAY;
export const passSeasonOf = (now: number): number =>
  Math.floor((now - PASS.epochMs) / (PASS.seasonDays * DAY));
export const passSeasonEnd = (s: number): number => PASS.epochMs + (s + 1) * PASS.seasonDays * DAY;

// ------------------------------------------------------------------ counters and scores

export type CounterBase = Partial<Counters>;

export const snapCounters = (c: Counters): CounterBase => ({ ...c });

/**
 * Points of `terms` since `base`. A counter the base has never seen (added in a later version)
 * starts counting now rather than paying out its whole history.
 */
export function score(terms: readonly ScoreTerm[], cur: Counters, base: CounterBase): number {
  let n = 0;
  for (const t of terms) {
    const from = base[t.c] ?? cur[t.c];
    n += t.w * Math.floor(Math.max(0, cur[t.c] - from) / (t.per ?? 1));
  }
  return n;
}

export const zeroCounters = (): Counters => Object.fromEntries(COUNTER_IDS.map((c) => [c, 0])) as Counters;

// ------------------------------------------------------------------ the player's live data

export interface PassData {
  season: number;
  base: CounterBase;
  /** Claimed tiers (0-based) on each track. */
  free: number[];
  prem: number[];
  premium: boolean;
}

export interface LiveData {
  /** UTC day the daily counters were snapshotted on. */
  day: string;
  base: CounterBase;
  /** Hall of Chiefs milestones claimed today. */
  hall: number[];
  /** Free wheel spin used today, paid spins today. */
  wheelFree: boolean;
  wheelPaid: number;
  week: number;
  /** Festival items bought this week. */
  fest: Record<string, number>;
  pass: PassData;
  /** When each offer was last shown (ms). */
  offers: Partial<Record<OfferId, number>>;
  /** The Daily Deal was bought today (M10). */
  deal: boolean;
  /** Growth Fund (M10): bought, and the milestones claimed. Never rolls over. */
  fund: FundData;
}

export interface FundData {
  on: boolean;
  got: number[];
}

export function newLive(now: number, c: Counters): LiveData {
  return {
    day: dayOf(now),
    base: snapCounters(c),
    hall: [],
    wheelFree: false,
    wheelPaid: 0,
    week: weekOf(now),
    fest: {},
    pass: { season: passSeasonOf(now), base: snapCounters(c), free: [], prem: [], premium: false },
    offers: {},
    deal: false,
    fund: { on: false, got: [] },
  };
}

/** Accept stored JSON from any older version (missing fields start fresh). */
export function liveOf(raw: unknown, now: number, c: Counters): LiveData {
  const fresh = newLive(now, c);
  if (!raw || typeof raw !== 'object') return fresh;
  const r = raw as Partial<LiveData>;
  return {
    day: typeof r.day === 'string' ? r.day : fresh.day,
    base: r.base ?? fresh.base,
    hall: Array.isArray(r.hall) ? r.hall : [],
    wheelFree: !!r.wheelFree,
    wheelPaid: r.wheelPaid ?? 0,
    week: r.week ?? fresh.week,
    fest: r.fest ?? {},
    pass: r.pass ?? fresh.pass,
    offers: r.offers ?? {},
    deal: !!r.deal,
    fund:
      r.fund && typeof r.fund === 'object'
        ? { on: !!r.fund.on, got: Array.isArray(r.fund.got) ? r.fund.got : [] }
        : { on: false, got: [] },
  };
}

/**
 * Roll the periods over (the first request of a new day, week or season). The new period's
 * counters start from `c`, the counters as they are before the request does anything.
 * Returns true when something changed.
 */
export function rollLive(L: LiveData, now: number, c: Counters): boolean {
  let changed = false;
  const day = dayOf(now);
  if (L.day !== day) {
    L.day = day;
    L.base = snapCounters(c);
    L.hall = [];
    L.wheelFree = false;
    L.wheelPaid = 0;
    L.deal = false;
    changed = true;
  }
  const week = weekOf(now);
  if (L.week !== week) {
    L.week = week;
    L.fest = {};
    changed = true;
  }
  const season = passSeasonOf(now);
  if (L.pass.season !== season) {
    L.pass = { season, base: snapCounters(c), free: [], prem: [], premium: false };
    changed = true;
  }
  return changed;
}

// ------------------------------------------------------------------ Hall of Chiefs

export const hallTheme = (now: number): HallTheme => HALL.themes[Math.floor(now / DAY) % HALL.themes.length]!;

export const hallPoints = (L: LiveData, now: number, c: Counters): number =>
  score(hallTheme(now).score, c, L.base);

export function claimHall(L: LiveData, now: number, c: Counters, i: number): Reward {
  const m = HALL.milestones[i] ?? fail('bad_request');
  if (L.hall.includes(i)) fail('already_claimed');
  if (hallPoints(L, now, c) < m.points) fail('milestone_locked');
  L.hall.push(i);
  return m.reward;
}

// ------------------------------------------------------------------ Frost Pass

export const passXp = (L: LiveData, c: Counters): number => score(PASS.xp, c, L.pass.base);
export const passTier = (xp: number): number => Math.min(PASS.tiers, Math.floor(xp / PASS.xpPerTier));

export function claimPass(L: LiveData, c: Counters, track: 'free' | 'prem', i: number): Reward {
  const list = track === 'free' ? PASS.free : PASS.premium;
  const reward = list[i] ?? fail('bad_request');
  if (passTier(passXp(L, c)) < i + 1) fail('pass_tier_locked');
  if (track === 'prem' && !L.pass.premium) fail('premium_required');
  const got = track === 'free' ? L.pass.free : L.pass.prem;
  if (got.includes(i)) fail('already_claimed');
  got.push(i);
  return reward;
}

// ------------------------------------------------------------------ Frost Festival

export interface FestBuy {
  cost: number;
  reward: Reward | null;
  skin: string | null;
}

export function festBuy(L: LiveData, tokens: number, skins: readonly string[], id: string): FestBuy {
  const f = FESTIVAL.items.find((x) => x.id === id) ?? fail('bad_request');
  if (f.skin && skins.includes(f.skin)) fail('already_owned');
  if ((L.fest[id] ?? 0) >= f.limit) fail('sold_out');
  if (tokens < f.cost) fail('not_enough_tokens');
  L.fest[id] = (L.fest[id] ?? 0) + 1;
  return { cost: f.cost, reward: f.reward, skin: f.skin };
}

// ------------------------------------------------------------------ Lucky Wheel

export const wheelOdds = (): number[] => {
  const total = WHEEL.segments.reduce((s, x) => s + x.weight, 0);
  return WHEEL.segments.map((x) => x.weight / total);
};

export interface WheelSpin {
  i: number;
  reward: Reward;
  /** Gems paid (0 for the free spin). */
  cost: number;
}

/** The day's free spin first, then paid ones up to the daily limit (the caller takes the gems). */
export function wheelSpin(L: LiveData, gems: number, rng: Rng): WheelSpin {
  let cost = 0;
  if (L.wheelFree) {
    if (L.wheelPaid >= WHEEL.paidPerDay) fail('wheel_limit');
    if (gems < WHEEL.cost) fail('not_enough_gems');
    cost = WHEEL.cost;
    L.wheelPaid++;
  } else L.wheelFree = true;
  const i = weightedIndex(
    rng,
    WHEEL.segments.map((s) => s.weight),
  );
  return { i, reward: WHEEL.segments[i]!.reward, cost };
}

// ------------------------------------------------------------------ offers

export interface ActiveOffer {
  id: OfferId;
  until: number;
}

/** The offer on screen: the most recently shown one still inside its window. */
export function activeOffer(L: LiveData, now: number, P: Pick<Pacing, 'offerShowSec'>): ActiveOffer | null {
  let best: ActiveOffer | null = null;
  for (const [id, at] of Object.entries(L.offers) as [OfferId, number][]) {
    const until = at + P.offerShowSec * 1000;
    if (until > now && (!best || until > best.until)) best = { id, until };
  }
  return best;
}

/**
 * Show the offer a moment calls for (prototype `trigOffer`): not while another offer is up, not
 * again within its cooldown, and never one for something already owned. Returns the offer shown.
 */
export function triggerOffer(
  L: LiveData,
  now: number,
  trigger: OfferTrigger,
  P: Pick<Pacing, 'offerShowSec' | 'offerCooldownSec'>,
  owned: { builder2: boolean },
): ActiveOffer | null {
  const id = OFFER_TRIGGERS[trigger];
  if (id === 'builder' && owned.builder2) return null;
  if (activeOffer(L, now, P)) return null;
  const last = L.offers[id];
  if (last !== undefined && now < last + P.offerCooldownSec * 1000) return null;
  L.offers[id] = now;
  return { id, until: now + P.offerShowSec * 1000 };
}

// ------------------------------------------------------------------ purchases

/** What a purchase can change beyond the items (all in the player's rows). */
export interface PerkState {
  starter: boolean;
  builder2: boolean;
  /** Frost Pass Premium for the current season. */
  passPrem: boolean;
  monthlyUntil: number | null;
  /** 0 never paid, 1 gift waiting, 2 gift claimed. */
  firstTopUp: 0 | 1 | 2;
  /** Growth Fund bought (M10). */
  fund: boolean;
  /** The Daily Deal bought today (M10). */
  deal: boolean;
  /** Outfits owned: a bundle's outfit owned already makes the bundle a duplicate (M10). */
  skins: readonly string[];
}

export interface PurchaseOutcome {
  /** Items to grant (`shb` already turned into the banner hero's shards). */
  reward: Reward;
  perks: PerkState;
  vipPts: number;
  /** The product was already owned: its price came back as these gems instead. */
  duplicateGems: number;
  /** An outfit to add and wear (legendary bundles), null otherwise. */
  skin: SkinId | null;
  /** Combat boost items to add (M10). */
  boosts: Partial<Record<BoostId, number>>;
}

export const owns = (p: ProductDef, s: PerkState): boolean =>
  (p.perk === 'starter' && s.starter) ||
  (p.perk === 'builder2' && s.builder2) ||
  (p.perk === 'passPrem' && s.passPrem) ||
  (p.perk === 'fund' && s.fund) ||
  (p.kind === 'daily' && s.deal) ||
  (!!p.skin && s.skins.includes(p.skin));

export const vipPtsOf = (p: ProductDef): number => Math.round(p.cents * SHOP.vipPerCent);

/** Grant a validated store purchase. Always grants something: a duplicate becomes gems. */
export function applyPurchase(p: ProductDef, s: PerkState, now: number, bannerHero: string): PurchaseOutcome {
  const perks: PerkState = { ...s, firstTopUp: s.firstTopUp === 0 ? 1 : s.firstTopUp };
  const vipPts = vipPtsOf(p);
  if (owns(p, s)) {
    const g = Math.round(p.cents * SHOP.duplicateGemsPerCent);
    return { reward: { g }, perks, vipPts, duplicateGems: g, skin: null, boosts: {} };
  }
  const { shb, ...rest } = p.reward;
  const reward: Reward = { ...rest };
  if (shb) reward.sh = { ...(reward.sh ?? {}), [bannerHero]: (reward.sh?.[bannerHero] ?? 0) + shb };
  if (p.perk === 'starter') perks.starter = true;
  if (p.perk === 'builder2') perks.builder2 = true;
  if (p.perk === 'passPrem') perks.passPrem = true;
  if (p.perk === 'monthly') perks.monthlyUntil = Math.max(now, s.monthlyUntil ?? 0) + SHOP.monthlyDays * DAY;
  if (p.perk === 'fund') perks.fund = true;
  if (p.kind === 'daily') perks.deal = true;
  if (p.skin) perks.skins = [...s.skins, p.skin];
  return { reward, perks, vipPts, duplicateGems: 0, skin: p.skin ?? null, boosts: { ...(p.boosts ?? {}) } };
}

// ------------------------------------------------------------------ Growth Fund (M10)

/** Milestones the fund can pay now (0 before it is bought). */
export const fundClaimable = (L: Pick<LiveData, 'fund'>, furnaceLvl: number): number =>
  L.fund.on ? FUND.milestones.filter((m, i) => furnaceLvl >= m.lv && !L.fund.got.includes(i)).length : 0;

/** Claim milestone `i` of the Growth Fund. */
export function claimFund(L: Pick<LiveData, 'fund'>, furnaceLvl: number, i: number): Reward {
  const m = (Number.isInteger(i) && FUND.milestones[i]) || fail('bad_request');
  if (!L.fund.on) fail('fund_locked');
  if (L.fund.got.includes(i)) fail('already_claimed');
  if (furnaceLvl < m.lv) fail('fund_lv_locked');
  L.fund.got.push(i);
  return { g: m.g };
}

/** The first top-up gift: items, the Ember Lord outfit and the Ember Hound. */
export function claimFirstTopUp(s: PerkState): { reward: Reward; skin: string; pet: string } {
  if (s.firstTopUp !== 1) fail(s.firstTopUp === 2 ? 'already_claimed' : 'nothing_to_claim');
  s.firstTopUp = 2;
  return { reward: SHOP.firstTopUp.reward, skin: SHOP.firstTopUp.skin, pet: SHOP.firstTopUp.pet };
}
