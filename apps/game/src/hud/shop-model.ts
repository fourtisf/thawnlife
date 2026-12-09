/**
 * Pure view models for the shop and live-ops screens (M7): prices, the shop cards, the first
 * top-up strip, VIP, the offer pop-up, the Frost Pass, the Hall of Chiefs, the Frost Festival, the
 * Lucky Wheel, the Events rows and the HUD badges. No DOM: the screens render these and the unit
 * tests check them.
 */
import {
  BUNDLE_IDS,
  CITY,
  FUND,
  GAME_DATA,
  GEM_PACK_IDS,
  HALL,
  PASS,
  PRODUCTS,
  SHOP,
  dataText,
  fundTotal,
  productOf,
  t,
  type BoostId,
  type BoostKind,
  type OfferId,
  type ProductId,
  type Reward,
} from '@thawline/content';
import {
  boostDef,
  nextDayAt,
  vipLevel,
  type ActiveOffer,
  type FestivalBody,
  type HallBody,
  type LiveSync,
  type PassBody,
  type ShopBody,
  type WheelBody,
} from '@thawline/shared';
import type { BuyBlock, LiveConfig } from '../net/shop-port';
import { fmtDec, fmtHours, fmtMin, fmtN, fmtT } from './format';
import { tk } from './world-model';

const DAY = 86_400_000;

// ------------------------------------------------------------------ prices and names

/** The reference price in US cents as dollars: `$2.99`, `$99.99`. */
export const fmtUsd = (cents: number): string =>
  t('shop.price', { n: (Math.round(cents) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',') });

/** The store's localized price when known (the apps), else the reference price in dollars. */
export const priceOf = (id: ProductId, store: (id: ProductId) => string | null): string =>
  store(id) ?? fmtUsd(productOf(id)?.cents ?? 0);

export const productName = (id: ProductId): string =>
  tk('shop.' + (id.startsWith('offer.') ? id : 'product.' + id));

export const heroShort = (id: string): string =>
  (GAME_DATA.heroes as Record<string, { name: string } | undefined>)[id]?.name.split(' ')[0] ?? id;

// ------------------------------------------------------------------ rewards

/** One reward as an icon and a label (prototype `rwLabel`), for Pass cells and wheel segments. */
export function rewardLabel(r: Reward): { kind: 'ic' | 'hero'; v: string; label: string } {
  if (r.hero) return { kind: 'hero', v: r.hero, label: heroShort(r.hero) };
  if (r.w) return { kind: 'ic', v: 'wood', label: fmtN(r.w) };
  if (r.c) return { kind: 'ic', v: 'coal', label: fmtN(r.c) };
  if (r.m) return { kind: 'ic', v: 'meat', label: fmtN(r.m) };
  if (r.t) return { kind: 'ic', v: 'tome', label: fmtN(r.t) };
  if (r.g) return { kind: 'ic', v: 'gem', label: fmtN(r.g) };
  if (r.a) return { kind: 'ic', v: 'alloy', label: fmtN(r.a) };
  if (r.pf) return { kind: 'ic', v: 'food', label: fmtN(r.pf) };
  if (r.tok) return { kind: 'ic', v: 'tok', label: fmtN(r.tok) };
  if (r.bait) return { kind: 'ic', v: 'bait', label: fmtN(r.bait) };
  if (r.s5) return { kind: 'ic', v: 'speed', label: `${r.s5}× ${fmtMin(5)}` };
  if (r.s60) return { kind: 'ic', v: 'speed', label: `${r.s60}× ${fmtHours(1)}` };
  if (r.sh) {
    const [id, n] = Object.entries(r.sh)[0] ?? ['', 0];
    return { kind: 'ic', v: 'shard', label: `${n} ${heroShort(id)}` };
  }
  return { kind: 'ic', v: 'gem', label: '' };
}

// ------------------------------------------------------------------ shop

export interface ShopCardView {
  id: ProductId;
  title: string;
  desc: string;
  /** Button text: the price, OWNED or ACTIVE. */
  btn: string;
  disabled: boolean;
  /** Bought already (one-time products, the active Pass): no VIP line, no value ribbon. */
  owned: boolean;
}

/** A gem pack tile: the gems, the bonus inside them and the ribbon. */
export interface GemCardView {
  id: ProductId;
  /** 1 (cheapest) to 6: the size of the gem pile. */
  tier: number;
  title: string;
  gems: string;
  /** `+150 bonus`, null for the smallest pack. */
  bonus: string | null;
  /** `+18% more`, null for the smallest pack. */
  more: string | null;
  tag: { kind: 'popular' | 'best'; text: string } | null;
  btn: string;
  disabled: boolean;
}

export interface ShopView {
  kicker: string;
  /** Why the buy buttons are off (null: they work). */
  block: string | null;
  starter: ShopCardView;
  gems: GemCardView[];
  grid: ShopCardView[];
  offer: OfferView | null;
}

export interface ShopViewOptions {
  now: number;
  block: BuyBlock;
  price: (id: ProductId) => string | null;
  /** The banner hero whose shards the Hero Growth pack gives. */
  bannerHero: string;
  offer: ActiveOffer | null;
}

const GRID: readonly ProductId[] = ['monthly', 'pass', 'builder', 'speed', 'growth', 'coal', 'warchest'];

export function blockText(b: BuyBlock): string | null {
  return b === 'app' ? t('shop.needApp') : b === 'offline' ? t('shop.needOnline') : null;
}

export function shopView(b: ShopBody, o: ShopViewOptions): ShopView {
  const owned = new Set(b.products.filter((p) => p.owned).map((p) => p.id));
  const off = o.block !== null;
  const card = (id: ProductId): ShopCardView => {
    const price = priceOf(id, o.price);
    let desc = tk(`shop.product.${id}.desc`);
    if (id === 'growth') desc = t('shop.product.growth.short', { hero: heroShort(o.bannerHero) });
    let btn = price;
    let disabled = off;
    const has = owned.has(id);
    if (has) {
      btn = t(id === 'pass' ? 'shop.activeBtn' : 'shop.ownedBtn');
      disabled = true;
    }
    if (id === 'monthly' && b.monthlyUntil !== null && b.monthlyUntil > o.now)
      desc = t('shop.monthly.left', { n: Math.ceil((b.monthlyUntil - o.now) / DAY) });
    return { id, title: productName(id), desc, btn, disabled, owned: has };
  };
  return {
    kicker: t('shop.kicker', { lv: b.vip.lv }),
    block: blockText(o.block),
    starter: card('starter'),
    gems: GEM_PACK_IDS.map((id, i) => gemCard(id, i + 1, priceOf(id, o.price), off)),
    grid: GRID.map(card),
    offer: o.offer ? offerView(o.offer, o.now, o.bannerHero, o.price, o.block) : null,
  };
}

/** Every digit: 26,000 (a gem count is the point of the tile). */
const fullN = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function gemCard(id: ProductId, tier: number, price: string, off: boolean): GemCardView {
  const p = productOf(id)!;
  const g = p.reward.g ?? 0;
  const bonus = p.bonus ?? 0;
  return {
    id,
    tier,
    title: productName(id),
    gems: fullN(g),
    bonus: bonus ? t('shop.gems.bonus', { n: fullN(bonus) }) : null,
    more: bonus ? t('shop.gems.more', { p: Math.round((bonus / (g - bonus)) * 100) }) : null,
    tag: p.tag ? { kind: p.tag, text: t(p.tag === 'best' ? 'shop.gems.best' : 'shop.gems.popular') } : null,
    btn: price,
    disabled: off,
  };
}

// ------------------------------------------------------------------ honest value and VIP points

/** VIP points a product gives: its reference price in US cents ($2.99 = 299 points). */
export const vipOf = (id: ProductId): number => Math.round((productOf(id)?.cents ?? 0) * SHOP.vipPerCent);

/** "+299 VIP" for a buy button. */
export const vipChip = (id: ProductId): string => t('shop.vipChip', { n: fmtN(vipOf(id)) });

const REF_PACK = productOf('gems500');
/** Gems one US cent buys in the smallest gem pack: the yardstick of a pack's value. */
const GEMS_PER_CENT = (REF_PACK?.reward.g ?? 0) / (REF_PACK?.cents ?? 1);

/** A pack's value shows only from this multiple up (a smaller one is not worth a ribbon). */
const VALUE_MIN_X = 1.3;

/**
 * What a product's contents would cost in gems inside the game: its gems, its speed-ups at the gem
 * price of finishing a timer, its combat boosts at their gem price, and the Growth Fund's total.
 * Resources, shards, perks and outfits have no gem price and count for nothing, so the figure
 * never overstates a pack.
 */
export function gemWorth(id: ProductId): number {
  const p = productOf(id);
  if (!p) return 0;
  const r = p.reward;
  const sp = CITY.speedups;
  let g = (r.g ?? 0) + ((r.s5 ?? 0) * sp.s5Sec + (r.s60 ?? 0) * sp.s60Sec) / sp.secPerGem;
  for (const [b, n] of Object.entries(p.boosts ?? {}) as [BoostId, number][])
    g += boostDef(b).gems * (n ?? 0);
  if (p.perk === 'fund') g += fundTotal();
  return Math.round(g);
}

export interface ValueView {
  /** "Worth 950 Gems". */
  worth: string;
  /** "1.9× VALUE": the worth against what the price buys in the smallest gem pack. */
  x: string;
}

/**
 * A pack's value, worked out from the game's own gem prices (`gemWorth`) against the smallest gem
 * pack, rounded down. Null for gem packs (their bonus says it) and for packs below 1.3×.
 */
export function valueView(id: ProductId): ValueView | null {
  const p = productOf(id);
  if (!p || p.kind === 'gems' || GEMS_PER_CENT <= 0) return null;
  const w = gemWorth(id);
  const x = w / (p.cents * GEMS_PER_CENT);
  if (!(x >= VALUE_MIN_X)) return null;
  return {
    worth: t('shop.value.worth', { n: fmtN(w) }),
    x: t('shop.value.x', { x: fmtDec(Math.floor(x * 10) / 10) }),
  };
}

// ------------------------------------------------------------------ first top-up

export interface FirstStripView {
  desc: string;
  btn: string;
}

/**
 * The strip at the top of the shop (prototype `fbStrip`); null once the gift is claimed. `from` is
 * the cheapest price, so the player sees that the smallest pack is enough.
 */
export function firstStrip(state: 0 | 1 | 2, from: string): FirstStripView | null {
  if (state === 2) return null;
  return state === 1
    ? { desc: t('shop.firstTopUp.stripReady'), btn: t('shop.firstTopUp.claim') }
    : { desc: t('shop.firstTopUp.stripDesc', { price: from }), btn: t('shop.firstTopUp.view') };
}

// ------------------------------------------------------------------ VIP

export interface VipView {
  lv: number;
  pct: number;
  note: string;
  rows: { title: string; perk: string; on: boolean }[];
}

export function vipView(pts: number): VipView {
  const T = SHOP.vipThresholds;
  const lv = vipLevel(pts);
  const next = T[lv + 1];
  const pct = next === undefined ? 100 : Math.min(100, ((pts - T[lv]!) / (next - T[lv]!)) * 100);
  const note =
    next === undefined
      ? t('vip.max', { n: fmtN(pts) })
      : `${t('vip.points', { n: fmtN(pts) })} · ${t('vip.next', { n: fmtN(next - pts), lv: lv + 1 })}`;
  const rows = T.slice(1).map((p, i) => ({
    title: t('vip.row', { lv: i + 1, pts: fmtN(p) }),
    perk: tk(`vip.perk.${i + 1}`),
    on: lv >= i + 1,
  }));
  return { lv, pct, note, rows };
}

/** VIP level reached by adding `gain` points (null when the level stays). */
export function vipUp(before: number, gain: number): number | null {
  const a = vipLevel(before);
  const b = vipLevel(before + gain);
  return b > a ? b : null;
}

// ------------------------------------------------------------------ offers

export interface OfferView {
  id: OfferId;
  product: ProductId;
  title: string;
  desc: string;
  /** Item chips: [icon, text]. */
  items: [string, string][];
  left: string;
  price: string;
  disabled: boolean;
  /** The offer's value, where its contents have a gem price (null otherwise). */
  value: ValueView | null;
}

export function offerView(
  o: ActiveOffer,
  now: number,
  bannerHero: string,
  price: (id: ProductId) => string | null,
  block: BuyBlock,
): OfferView {
  const product = `offer.${o.id}` as ProductId;
  const p = productOf(product);
  const r = p?.reward ?? {};
  const items: [string, string][] = [];
  if (r.c) items.push(['coal', fmtN(r.c)]);
  if (r.m) items.push(['meat', fmtN(r.m)]);
  if (r.g) items.push(['gem', fmtN(r.g)]);
  if (r.t) items.push(['tome', fmtN(r.t)]);
  if (r.s5) items.push(['speed', `${r.s5}× ${fmtMin(5)}`]);
  if (r.shb) items.push(['shard', `${r.shb} ${heroShort(bannerHero)}`]);
  if (p?.perk === 'builder2') items.push(['', t('offer.builder')]);
  return {
    id: o.id,
    product,
    title: productName(product),
    desc: tk(`shop.offer.${o.id}.desc`),
    items,
    left: fmtT(Math.max(0, o.until - now) / 1000),
    price: priceOf(product, price),
    disabled: block !== null,
    value: valueView(product),
  };
}

// ------------------------------------------------------------------ Frost Pass

export interface PassCellView {
  track: 'free' | 'prem';
  i: number;
  icon: { kind: 'ic' | 'hero'; v: string };
  label: string;
  done: boolean;
  claim: boolean;
  lock: boolean;
}

export interface PassView {
  kicker: string;
  tier: string;
  next: string;
  premium: boolean;
  rows: { n: number; reached: boolean; free: PassCellView; prem: PassCellView }[];
  claimable: number;
}

export function passView(b: PassBody, now: number): PassView {
  const max = b.free.length;
  const cell = (track: 'free' | 'prem', i: number, x: { reward: Reward; claimed: boolean }): PassCellView => {
    const l = rewardLabel(x.reward);
    const prem = track === 'prem';
    return {
      track,
      i,
      icon: { kind: l.kind, v: l.v },
      label: l.label,
      done: x.claimed,
      claim: i < b.tier && (!prem || b.premium) && !x.claimed,
      lock: prem && !b.premium,
    };
  };
  const rows = b.free.map((f, i) => ({
    n: i + 1,
    reached: i < b.tier,
    free: cell('free', i, f),
    prem: cell('prem', i, b.prem[i] ?? { reward: {}, claimed: false }),
  }));
  return {
    kicker: t('pass.kicker', { n: b.season + 1, t: fmtT(Math.max(0, b.endsAt - now) / 1000) }),
    tier: t('pass.tierOf', { n: b.tier, max }),
    next: b.tier >= max ? t('pass.max') : t('pass.xp', { xp: b.xp % b.xpPerTier, need: b.xpPerTier }),
    premium: b.premium,
    rows,
    claimable: rows.reduce((n, r) => n + (r.free.claim ? 1 : 0) + (r.prem.claim ? 1 : 0), 0),
  };
}

/** The Pass tier of `xp` (for the "tier reached" toast). */
export const passTierOf = (xp: number): number => Math.min(PASS.tiers, Math.floor(xp / PASS.xpPerTier));

// ------------------------------------------------------------------ Hall of Chiefs

export interface HallView {
  kicker: string;
  theme: string;
  desc: string;
  points: string;
  milestones: {
    i: number;
    pts: string;
    pct: number;
    reward: Reward;
    state: 'claimed' | 'ready' | 'locked';
  }[];
  rows: { rank: number; name: string; value: string; me: boolean }[];
}

export function hallView(b: HallBody, now: number, myName: string): HallView {
  const rows = b.top.map((r) => ({
    rank: r.rank,
    name: (r.tag ? `[${r.tag}] ` : '') + (r.me ? myName : r.name || '—'),
    value: fmtN(r.value),
    me: r.me,
  }));
  if (b.me && !b.top.some((r) => r.me))
    rows.push({ rank: b.me.rank, name: myName, value: fmtN(b.me.value), me: true });
  return {
    kicker: t('hall.kicker', { t: fmtT(Math.max(0, b.resetsAt - now) / 1000) }),
    theme: tk(`hall.theme.${b.theme}`),
    desc: tk(`hall.theme.${b.theme}.desc`),
    points: fmtN(b.points),
    milestones: b.milestones.map((m, i) => ({
      i,
      pts: fmtN(m.points),
      pct: Math.min(100, (b.points / m.points) * 100),
      reward: m.reward,
      state: m.claimed ? 'claimed' : b.points >= m.points ? 'ready' : 'locked',
    })),
    rows,
  };
}

// ------------------------------------------------------------------ Frost Festival

export interface FestItemView {
  id: string;
  name: string;
  reward: Reward | null;
  /** The outfit's bonus (outfit items). */
  bonus: string | null;
  note: string;
  cost: number;
  sold: boolean;
  disabled: boolean;
}

export function festView(
  b: FestivalBody,
  now: number,
  open: boolean,
): { kicker: string; tokens: string; items: FestItemView[] } {
  return {
    kicker: t('fest.kicker', { t: fmtT(Math.max(0, b.endsAt - now) / 1000) }),
    tokens: fmtN(b.tokens),
    items: b.items.map((f) => {
      const sold = f.bought >= f.limit || f.owned;
      return {
        id: f.id,
        name: tk(`fest.item.${f.id}`),
        reward: f.reward,
        bonus: (f.skin && dataText.skinBonus(f.skin)) || null,
        note: f.owned ? t('fest.owned') : t('fest.left', { n: Math.max(0, f.limit - f.bought) }),
        cost: f.cost,
        sold,
        disabled: sold || b.tokens < f.cost || !open,
      };
    }),
  };
}

// ------------------------------------------------------------------ Lucky Wheel

/** Odds as a percentage with at most one decimal (`1%`, `16%`, `0.5%`). */
export const fmtOdds = (p: number): string => `${fmtDec(Math.round(p * 1000) / 10)}%`;

export interface WheelView {
  btn: { free: boolean; text: string };
  left: string;
  odds: { reward: Reward; color: string; pct: string }[];
  /** Segment labels for the canvas: icon and amount (prototype: the first item only). */
  segs: { color: string; icon: string; label: string }[];
}

const WHEEL_ICON: Record<string, string> = {
  g: 'gem',
  a: 'alloy',
  bait: 'bait',
  tok: 'tok',
  s60: 'speed',
  pf: 'food',
  w: 'wood',
  c: 'coal',
};

export function wheelView(b: WheelBody): WheelView {
  return {
    btn: { free: b.free, text: b.free ? t('wheel.free') : t('wheel.spin', { g: b.cost }) },
    left: t('wheel.left', { n: Math.max(0, b.paidLeft) }),
    odds: b.segments.map((s) => ({ reward: s.reward, color: s.color, pct: fmtOdds(s.odds) })),
    segs: b.segments.map((s) => {
      const [k, v] = (Object.entries(s.reward)[0] ?? ['g', 0]) as [string, number];
      return { color: s.color, icon: WHEEL_ICON[k] ?? 'gem', label: k === 's60' ? fmtHours(1) : fmtN(v) };
    }),
  };
}

/** The wheel's angle that brings segment `i` of `n` under the pin (prototype `openWheel`). */
export function wheelTarget(i: number, n: number, turns = 6): number {
  const seg = (Math.PI * 2) / n;
  return -Math.PI / 2 - (i * seg + seg / 2) + Math.PI * 2 * turns;
}

// ------------------------------------------------------------------ Events rows and badges

export type LiveRowId = 'hall' | 'fest' | 'wheel' | 'pass';

export interface LiveEventRow {
  id: LiveRowId;
  title: string;
  desc: string;
  icon: string;
  btn: string | null;
}

/** Hall of Chiefs, Frost Festival and Lucky Wheel (prototype `V7EV`) and the Frost Pass row. */
export function liveEventRows(
  live: LiveSync,
  cfg: LiveConfig,
  o: { now: number; tokens: number; seasonEnd: number; season: number; theme: string },
): LiveEventRow[] {
  const closed = t('events.closed');
  const tier = passTierOf(live.passXp);
  const hallDone = Math.max(
    0,
    HALL.milestones.filter((m) => live.hallPoints >= m.points).length - live.hallClaimable,
  );
  return [
    {
      id: 'hall',
      title: t('events.hall', { theme: tk(`hall.theme.${o.theme}`) }),
      desc: cfg.hall
        ? t('events.hallDesc', { n: fmtN(live.hallPoints), c: hallDone, max: HALL.milestones.length })
        : closed,
      icon: 'xp',
      btn: cfg.hall ? t('events.open') : null,
    },
    {
      id: 'fest',
      title: t('events.fest'),
      desc: cfg.festival ? t('events.festDesc', { n: fmtN(o.tokens) }) : closed,
      icon: 'tok',
      btn: cfg.festival ? t('events.open') : null,
    },
    {
      id: 'wheel',
      title: t('events.wheel'),
      desc: cfg.wheel ? (live.wheelFree ? t('events.wheelFree') : t('events.wheelPaid', { g: 50 })) : closed,
      icon: 'gem',
      btn: cfg.wheel ? t('events.spin') : null,
    },
    {
      id: 'pass',
      title: t('events.pass', { n: o.season + 1 }),
      desc: t('events.passDesc', {
        n: tier,
        max: PASS.tiers,
        d: Math.max(0, Math.ceil((o.seasonEnd - o.now) / DAY)),
      }),
      icon: 'pass',
      btn: t('events.open'),
    },
  ];
}

export interface LiveDots {
  /** Growth Fund milestones to claim (the shop button, M10). */
  shop: boolean;
  pass: boolean;
  /** Hall milestones to claim or the free spin (the Events button). */
  events: boolean;
  /** The 1ST TOP-UP button: hidden once claimed, glowing while the gift waits. */
  first: 'ready' | 'idle' | 'hide';
}

export function liveDots(live: LiveSync, cfg: LiveConfig): LiveDots {
  return {
    shop: (live.fundClaimable ?? 0) > 0,
    pass: live.passClaimable > 0,
    events: (cfg.hall && live.hallClaimable > 0) || (cfg.wheel && live.wheelFree),
    first: live.firstTopUp === 2 ? 'hide' : live.firstTopUp === 1 ? 'ready' : 'idle',
  };
}

// ------------------------------------------------------------------ M10 offers

/** One line of a pack's contents: a resource icon (`ic`) or a combat boost item. */
export interface PackItem {
  ic: string | null;
  boost: BoostKind | null;
  label: string;
}

/** Combat boost items as chips ("3× War Horn"). */
export function boostItems(boosts: Partial<Record<BoostId, number>> | null | undefined): PackItem[] {
  const out: PackItem[] = [];
  for (const [b, n] of Object.entries(boosts ?? {}) as [BoostId, number][])
    if (n) out.push({ ic: null, boost: boostDef(b).kind, label: `${n}× ${t(`boost.${b}.name`)}` });
  return out;
}

/** What a product gives, as chips: its items, then its combat boosts. */
export function packItems(id: ProductId): PackItem[] {
  const p = productOf(id);
  if (!p) return [];
  const out: PackItem[] = [];
  const r = p.reward;
  if (r.g) out.push({ ic: 'gem', boost: null, label: fmtN(r.g) });
  if (r.s60) out.push({ ic: 'speed', boost: null, label: `${r.s60}× ${fmtHours(1)}` });
  if (r.s5) out.push({ ic: 'speed', boost: null, label: `${r.s5}× ${fmtMin(5)}` });
  return out.concat(boostItems(p.boosts));
}

export interface DealView {
  title: string;
  desc: string;
  items: PackItem[];
  btn: string;
  disabled: boolean;
  /** Bought today: when the next deal comes ("5h 12m"), else null. */
  next: string | null;
}

/** The Daily Deal (once per UTC day). */
export function dealView(b: ShopBody, o: Pick<ShopViewOptions, 'now' | 'block' | 'price'>): DealView {
  const bought = !!b.products.find((p) => p.id === 'daily')?.owned;
  return {
    title: productName('daily'),
    desc: t('shop.product.daily.desc'),
    items: packItems('daily'),
    btn: bought ? t('shop.deal.bought') : priceOf('daily', o.price),
    disabled: bought || o.block !== null,
    next: bought ? fmtT((nextDayAt(o.now) - o.now) / 1000) : null,
  };
}

export interface BundleView {
  id: ProductId;
  skin: string;
  name: string;
  bonus: string;
  aura: string;
  items: PackItem[];
  btn: string;
  disabled: boolean;
  owned: boolean;
}

/** The legendary outfit bundles: the outfit, its bonus and what comes with it. */
export function bundleViews(b: ShopBody, o: Pick<ShopViewOptions, 'block' | 'price'>): BundleView[] {
  return BUNDLE_IDS.map((skin) => {
    const id: ProductId = `bundle.${skin}`;
    const owned = !!b.products.find((p) => p.id === id)?.owned;
    return {
      id,
      skin,
      name: dataText.skinName(skin),
      bonus: dataText.skinBonus(skin),
      aura: GAME_DATA.skins[skin].aura ?? '#ffd76a',
      items: packItems(id),
      btn: owned ? t('shop.ownedBtn') : priceOf(id, o.price),
      disabled: owned || o.block !== null,
      owned,
    };
  });
}

export type FundStep = 'got' | 'ready' | 'locked' | 'off';

export interface FundView {
  title: string;
  desc: string;
  on: boolean;
  /** The price while not bought (null once bought). */
  btn: string | null;
  disabled: boolean;
  /** "2,300 / 5,000 gems claimed" once bought. */
  progress: string | null;
  steps: { i: number; lv: string; g: string; state: FundStep }[];
}

export function fundView(b: ShopBody, o: Pick<ShopViewOptions, 'block' | 'price'>): FundView {
  const f = b.fund;
  const got = FUND.milestones.reduce((a, m, i) => a + (f.got.includes(i) ? m.g : 0), 0);
  return {
    title: productName('fund'),
    desc: t('shop.fund.desc', { g: fmtN(fundTotal()) }),
    on: f.on,
    btn: f.on ? null : priceOf('fund', o.price),
    disabled: o.block !== null,
    progress: f.on ? t('shop.fund.progress', { n: fmtN(got), total: fmtN(fundTotal()) }) : null,
    steps: FUND.milestones.map((m, i) => ({
      i,
      lv: t('shop.fund.lv', { lv: m.lv }),
      g: fmtN(m.g),
      state: !f.on ? 'off' : f.got.includes(i) ? 'got' : f.furnaceLvl >= m.lv ? 'ready' : 'locked',
    })),
  };
}

/** The product id of a shop button (`data-buy`), if it is one. */
export const isProduct = (s: string): s is ProductId => PRODUCTS.some((p) => p.id === s);
