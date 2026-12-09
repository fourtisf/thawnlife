/**
 * Shop and monetization (M7), from GAME_DATA `economy` and the prototype `openShop`, `buy`,
 * `grantOffer`, `openFirstBuy` and `passXP` code. Every product is sold through Apple and Google
 * in-app purchases: the server grants it after validating the store's receipt. `cents` is the
 * reference price in US cents (the cheapest product is $3.99); the stores set real prices per
 * country. VIP points are awarded from the reference price (1 point per cent), so every country
 * earns the same points.
 */
import type { BoostId } from './army';
import { GAME_DATA } from './generated/gameData';
import type { ScoreTerm } from './live';
import type { Reward, SkinId } from './schema';

const E = GAME_DATA.economy;

/** Perks a purchase switches on (all in `PlayerMeta`). */
export type PerkId = 'starter' | 'builder2' | 'passPrem' | 'monthly' | 'fund';

/**
 * - `gems`: a gem pack, any number of times.
 * - `once`: a one-time pack (bought again: refused by the shop).
 * - `card`: the Monthly Card (30 days, renewable on top).
 * - `pass`: Frost Pass Premium for the current season.
 * - `pack`: a repeatable bundle.
 * - `offer`: a triggered offer (only while it is shown).
 * - `daily`: the Daily Deal (M10), once per UTC day.
 */
export type ProductKind = 'gems' | 'once' | 'card' | 'pass' | 'pack' | 'offer' | 'daily';

export type OfferId = 'coal' | 'storm' | 'hero' | 'builder' | 'gems';
export const OFFER_IDS: readonly OfferId[] = ['coal', 'storm', 'hero', 'builder', 'gems'];

/** Legendary outfits sold in top-up bundles (M10; `ARMY.skins.bundleOnly`). */
export type BundleId = 'phoenix' | 'winterking' | 'stormcaller' | 'frostempress' | 'sunforge' | 'shadowfang';
export const BUNDLE_IDS: readonly BundleId[] = [
  'phoenix',
  'winterking',
  'stormcaller',
  'frostempress',
  'sunforge',
  'shadowfang',
];

/**
 * The gem packs, cheapest first (named by the gems they gave at launch; the smallest gives 680 since
 * the $3.99 floor, the store id stays `thawline.gems500`).
 */
export type GemPackId = 'gems500' | 'gems1000' | 'gems2100' | 'gems4500' | 'gems12000' | 'gems26000';
export const GEM_PACK_IDS: readonly GemPackId[] = [
  'gems500',
  'gems1000',
  'gems2100',
  'gems4500',
  'gems12000',
  'gems26000',
];

export type ProductId =
  | 'starter'
  | 'monthly'
  | 'pass'
  | 'builder'
  | 'speed'
  | 'growth'
  | GemPackId
  | 'coal'
  | 'daily'
  | 'fund'
  | 'warchest'
  | `bundle.${BundleId}`
  | `offer.${OfferId}`;

export interface ProductDef {
  id: ProductId;
  kind: ProductKind;
  /** Reference price in US cents (399 = $3.99). */
  cents: number;
  /** Gem packs: the bonus gems inside `reward.g` (shown as "+N bonus"). */
  bonus?: number;
  /** Gem packs: the shop's ribbon. */
  tag?: 'popular' | 'best';
  /** Items granted. `shb` = shards of the banner hero at the time of purchase. */
  reward: Reward;
  perk?: PerkId;
  /** An outfit granted and worn (legendary bundles). Owned already: the price comes back as gems. */
  skin?: SkinId;
  /** Combat boost items granted (M10). */
  boosts?: Partial<Record<BoostId, number>>;
}

/**
 * Offer prices in US cents, and the bigger crates that came with the $3.99 floor (the rest keep the
 * prototype's items).
 */
const OFFER_USD: Record<OfferId, { cents: number; items?: Reward }> = {
  coal: { cents: 399, items: { c: 6000, s5: 7 } },
  storm: { cents: 399, items: { c: 2000, m: 700, g: 200 } },
  hero: { cents: 399, items: { t: 400, shb: 40 } },
  builder: { cents: 499 },
  gems: { cents: 499 },
};

const offer = (id: OfferId): ProductDef => {
  const o = E.offers[id]!;
  const { builder, ...items } = o.items as Reward;
  const usd = OFFER_USD[id];
  return {
    id: `offer.${id}`,
    kind: 'offer',
    cents: usd.cents,
    reward: usd.items ?? items,
    ...(builder ? { perk: 'builder2' as const } : {}),
  };
};

/** A gem pack: 170 gems a dollar (`SHOP.gemsPerDollar`), plus a bonus that grows with the pack. */
const gems = (id: GemPackId, cents: number, g: number, bonus = 0, tag?: 'popular' | 'best'): ProductDef => ({
  id,
  kind: 'gems',
  cents,
  reward: { g },
  ...(bonus ? { bonus } : {}),
  ...(tag ? { tag } : {}),
});

/** The catalog (prototype shop grid, offers last). */
export const PRODUCTS: readonly ProductDef[] = [
  // the Welcome Pack's +15% speed and +6 carry come with the `starter` perk
  {
    id: 'starter',
    kind: 'once',
    cents: 399,
    reward: { w: 2000, c: 1500, g: 1000, s5: 15 },
    perk: 'starter',
  },
  { id: 'monthly', kind: 'card', cents: 499, reward: { g: 300 }, perk: 'monthly' },
  { id: 'pass', kind: 'pass', cents: 999, reward: {}, perk: 'passPrem' },
  { id: 'builder', kind: 'once', cents: 499, reward: {}, perk: 'builder2' },
  { id: 'speed', kind: 'pack', cents: 399, reward: { s5: 20, s60: 4 } },
  { id: 'growth', kind: 'pack', cents: 399, reward: { t: 400, shb: 40 } },
  gems('gems500', 399, 680),
  gems('gems1000', 499, 1000, 150),
  gems('gems2100', 999, 2100, 400, 'popular'),
  gems('gems4500', 1999, 4500, 1100),
  gems('gems12000', 4999, 12000, 3500),
  gems('gems26000', 9999, 26000, 9000, 'best'),
  { id: 'coal', kind: 'pack', cents: 399, reward: { c: 8000, m: 2000 } },
  // M10: the Daily Deal, the Growth Fund, the War Chest and the legendary outfit bundles
  {
    id: 'daily',
    kind: 'daily',
    cents: 399,
    reward: { g: 700, s60: 3 },
    boosts: { horn: 1, ward: 1, fury: 1 },
  },
  { id: 'fund', kind: 'once', cents: 999, reward: {}, perk: 'fund' },
  {
    id: 'warchest',
    kind: 'pack',
    cents: 499,
    reward: { g: 300 },
    boosts: { banner: 1, bulwark: 1, horn: 3, ward: 3, fury: 3 },
  },
  {
    id: 'bundle.phoenix',
    kind: 'once',
    cents: 999,
    reward: { g: 1000 },
    skin: 'phoenix',
    boosts: { fury: 5, banner: 2 },
  },
  {
    id: 'bundle.winterking',
    kind: 'once',
    cents: 999,
    reward: { g: 1000 },
    skin: 'winterking',
    boosts: { banner: 2, bulwark: 2 },
  },
  {
    id: 'bundle.stormcaller',
    kind: 'once',
    cents: 999,
    reward: { g: 1000 },
    skin: 'stormcaller',
    boosts: { banner: 2, horn: 4 },
  },
  {
    id: 'bundle.frostempress',
    kind: 'once',
    cents: 999,
    reward: { g: 1000 },
    skin: 'frostempress',
    boosts: { bulwark: 2, ward: 4 },
  },
  {
    id: 'bundle.sunforge',
    kind: 'once',
    cents: 999,
    reward: { g: 1200 },
    skin: 'sunforge',
    boosts: { banner: 1, bulwark: 1, fury: 5 },
  },
  {
    id: 'bundle.shadowfang',
    kind: 'once',
    cents: 999,
    reward: { g: 1000 },
    skin: 'shadowfang',
    boosts: { banner: 3, fury: 3 },
  },
  ...OFFER_IDS.map(offer),
];

export const productOf = (id: string): ProductDef | undefined => PRODUCTS.find((p) => p.id === id);

export const SHOP = {
  /** Store product id: `thawline.<id>` with dots as underscores (`thawline.offer_coal`). */
  storePrefix: 'thawline.',
  /** VIP points per reference US cent ($3.99 = 399 points). */
  vipPerCent: 1,
  /**
   * Every gem pack's base rate before its bonus: the yardstick of a pack's value in the shop ("+64%
   * VALUE" = its contents cost 64% more gems in the game than its price buys at this rate).
   */
  gemsPerDollar: 170,
  vipThresholds: E.vipThresholds as readonly number[],
  /** Monthly Card length; a second card adds 30 days on top. */
  monthlyDays: 30,
  /**
   * Something owned bought again (a race between two devices, a restored purchase) turns into
   * gems (2 a cent, the Pouch of Gems rate): a paid purchase is never lost.
   */
  duplicateGemsPerCent: 2,
  /** First top-up gift (prototype `FB_REW` plus the Ember Lord outfit and the Ember Hound pet). */
  firstTopUp: { reward: E.firstTopUp as Reward, skin: 'ember', pet: 'hound' },
} as const;

/**
 * Growth Fund (M10): bought once, it pays gems at furnace levels, 5,000 in all. Each milestone is
 * claimed once (`POST /fund/claim { i }`).
 */
export const FUND = {
  milestones: [
    { lv: 3, g: 300 },
    { lv: 5, g: 400 },
    { lv: 7, g: 500 },
    { lv: 9, g: 600 },
    { lv: 11, g: 800 },
    { lv: 13, g: 1000 },
    { lv: 15, g: 1400 },
  ] as readonly { lv: number; g: number }[],
} as const;

export const fundTotal = (): number => FUND.milestones.reduce((a, m) => a + m.g, 0);

export const storeIdOf = (id: ProductId): string => SHOP.storePrefix + id.replace('.', '_');
export const productOfStoreId = (sku: string): ProductDef | undefined =>
  sku.startsWith(SHOP.storePrefix)
    ? productOf(sku.slice(SHOP.storePrefix.length).replace('_', '.'))
    : undefined;

// ------------------------------------------------------------------ offers

/**
 * What shows an offer (prototype `trigOffer` call sites). The client reports the moment; the
 * server checks what it can (the furnace is out, a storm is on, every builder is busy, the gems
 * fall short) and paces it (`offerShowSec`, `offerCooldownSec`). An offer bought after it left
 * the screen is still granted: showing an offer only decides what the shop highlights.
 */
export type OfferTrigger =
  'fire_out' | 'storm_start' | 'builders_busy' | 'not_enough_gems' | 'expedition_loss';
export const OFFER_TRIGGERS: Record<OfferTrigger, OfferId> = {
  fire_out: 'coal',
  storm_start: 'storm',
  builders_busy: 'builder',
  not_enough_gems: 'gems',
  expedition_loss: 'hero',
};

// ------------------------------------------------------------------ Frost Pass

/**
 * Frost Pass: 20 tiers of 100 XP with a free and a premium track. XP comes from the city's
 * counters (prototype `passXP` call sites, see `PASS.xp`), counted from the season's start, so
 * the server never has to hook each event. A season lasts 28 days from Monday 2026-01-05
 * 00:00 UTC; XP, claims and Premium reset with it.
 */
export const PASS = {
  tiers: E.passFree.length,
  xpPerTier: 100,
  seasonDays: 28,
  epochMs: Date.UTC(2026, 0, 5),
  free: E.passFree as readonly Reward[],
  premium: E.passPremium as readonly Reward[],
  /** XP per counted event: build 5, research 30, kill 2, rescue 10, storm 120, Colossus 100,
   *  quest 60, expedition win 25, arena win 15, 1 per 10 troops trained. */
  xp: [
    { c: 'build', w: 5 },
    { c: 'res', w: 30 },
    { c: 'kills', w: 2 },
    { c: 'rescue', w: 10 },
    { c: 'storm', w: 120 },
    { c: 'colossus', w: 100 },
    { c: 'quest', w: 60 },
    { c: 'exp', w: 25 },
    { c: 'arena', w: 15 },
    { c: 'train', w: 1, per: 10 },
  ] satisfies readonly ScoreTerm[],
} as const;

/**
 * The Second Builder for gems (the same perk as the `builder` product): what a $4.99 gem pack
 * holds, so gems earned in play can buy it too; the store purchase adds VIP points on top.
 */
export const BUILDER_GEMS = 1000;
