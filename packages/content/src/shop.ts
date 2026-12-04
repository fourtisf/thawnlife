/**
 * Shop and monetization (M7), from GAME_DATA `economy` and the prototype `openShop`, `buy`,
 * `grantOffer`, `openFirstBuy` and `passXP` code. Every product is sold through Apple and Google
 * in-app purchases: the server grants it after validating the store's receipt. `idr` is the
 * prototype's reference price; the stores set real prices per country. VIP points are awarded
 * from the reference price (1 point per IDR 100), so every country earns the same points.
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
export type BundleId = 'phoenix' | 'winterking';
export const BUNDLE_IDS: readonly BundleId[] = ['phoenix', 'winterking'];

export type ProductId =
  | 'starter'
  | 'monthly'
  | 'pass'
  | 'builder'
  | 'speed'
  | 'growth'
  | 'gems160'
  | 'gems980'
  | 'gems4000'
  | 'coal'
  | 'daily'
  | 'fund'
  | 'warchest'
  | `bundle.${BundleId}`
  | `offer.${OfferId}`;

export interface ProductDef {
  id: ProductId;
  kind: ProductKind;
  /** Reference price in IDR (prototype `shopPacksIDR` / offer `rp`). */
  idr: number;
  /** Items granted. `shb` = shards of the banner hero at the time of purchase. */
  reward: Reward;
  perk?: PerkId;
  /** An outfit granted and worn (legendary bundles). Owned already: the price comes back as gems. */
  skin?: SkinId;
  /** Combat boost items granted (M10). */
  boosts?: Partial<Record<BoostId, number>>;
}

const offer = (id: OfferId): ProductDef => {
  const o = E.offers[id]!;
  const { builder, ...items } = o.items as Reward;
  return {
    id: `offer.${id}`,
    kind: 'offer',
    idr: o.rp,
    reward: items,
    ...(builder ? { perk: 'builder2' as const } : {}),
  };
};

const P = E.shopPacksIDR;

/** Reference prices of the M10 products (not in the prototype's data). */
const P10 = { daily: 15_000, fund: 99_000, warchest: 79_000, bundle: 149_000 } as const;

/** The catalog (prototype shop grid, offers last). */
export const PRODUCTS: readonly ProductDef[] = [
  // the Welcome Pack's +15% speed and +6 carry come with the `starter` perk
  {
    id: 'starter',
    kind: 'once',
    idr: P.starter!,
    reward: { w: 500, c: 300, g: 300, s5: 5 },
    perk: 'starter',
  },
  { id: 'monthly', kind: 'card', idr: P.monthly!, reward: { g: 300 }, perk: 'monthly' },
  { id: 'pass', kind: 'pass', idr: P.pass!, reward: {}, perk: 'passPrem' },
  { id: 'builder', kind: 'once', idr: P.builder!, reward: {}, perk: 'builder2' },
  { id: 'speed', kind: 'pack', idr: P.speed!, reward: { s5: 10, s60: 2 } },
  { id: 'growth', kind: 'pack', idr: P.growth!, reward: { t: 300, shb: 30 } },
  { id: 'gems160', kind: 'gems', idr: P.gems160!, reward: { g: 160 } },
  { id: 'gems980', kind: 'gems', idr: P.gems980!, reward: { g: 980 } },
  { id: 'gems4000', kind: 'gems', idr: P.gems4000!, reward: { g: 4000 } },
  { id: 'coal', kind: 'pack', idr: P.coal!, reward: { c: 2000, m: 500 } },
  // M10: the Daily Deal, the Growth Fund, the War Chest and the legendary outfit bundles
  {
    id: 'daily',
    kind: 'daily',
    idr: P10.daily,
    reward: { g: 120, s60: 1 },
    boosts: { horn: 1, ward: 1, fury: 1 },
  },
  { id: 'fund', kind: 'once', idr: P10.fund, reward: {}, perk: 'fund' },
  {
    id: 'warchest',
    kind: 'pack',
    idr: P10.warchest,
    reward: { g: 300 },
    boosts: { banner: 1, bulwark: 1, horn: 3, ward: 3, fury: 3 },
  },
  {
    id: 'bundle.phoenix',
    kind: 'once',
    idr: P10.bundle,
    reward: { g: 1000 },
    skin: 'phoenix',
    boosts: { fury: 5, banner: 2 },
  },
  {
    id: 'bundle.winterking',
    kind: 'once',
    idr: P10.bundle,
    reward: { g: 1000 },
    skin: 'winterking',
    boosts: { banner: 2, bulwark: 2 },
  },
  ...OFFER_IDS.map(offer),
];

export const productOf = (id: string): ProductDef | undefined => PRODUCTS.find((p) => p.id === id);

export const SHOP = {
  /** Store product id: `thawline.<id>` with dots as underscores (`thawline.offer_coal`). */
  storePrefix: 'thawline.',
  /** VIP points per reference IDR. */
  vipPerIdr: 1 / 100,
  vipThresholds: E.vipThresholds as readonly number[],
  /** Monthly Card length; a second card adds 30 days on top. */
  monthlyDays: 30,
  /**
   * Something owned bought again (a race between two devices, a restored purchase) turns into
   * gems at the Chest of Gems rate: a paid purchase is never lost.
   */
  duplicateGemsPerIdr: 980 / 79000,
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
