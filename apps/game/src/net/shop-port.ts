/**
 * The shop's and live ops' way to the source of truth (M7), like `PvpPort` for PvP.
 *
 * - Local play cannot buy anything (purchases need the store and the server): the shop shows the
 *   catalogue with its buy buttons off. The Frost Pass, the Hall of Chiefs (without the state
 *   board), the Frost Festival and the Lucky Wheel run on the shared rules with the city's own
 *   counters, as the prototype did; the wheel rolls on the city seed. No offers pop up.
 * - Online every claim, buy and spin waits for the server (`session.request` with an
 *   Idempotency-Key) and the client adopts its answer. Purchases go through the device's store
 *   (`IapStore`) and `/iap/validate`; the store transaction is finished only after the server
 *   granted it. Offer moments are reported to `/offers/trigger`; the server decides and paces.
 *   The admin switches (`/live/config`) hide or close the events and offers.
 */
import {
  PRODUCTS,
  en,
  productOf,
  storeIdOf,
  t,
  type I18nKey,
  type OfferTrigger,
  type ProductId,
  type Reward,
} from '@thawline/content';
import {
  LiveError,
  applyPurchase,
  bannerHero,
  claimFirstTopUp as claimFirstTopUpRule,
  grantBoosts,
  triggerOffer,
  type PerkState,
  claimHall as claimHallRule,
  claimFund as claimFundRule,
  claimPass as claimPassRule,
  festBuy,
  owns,
  vipLevel,
  wheelSpin,
  type ActiveOffer,
  type ClaimResultBody,
  type FestivalBody,
  type FirstTopUpResultBody,
  type FundBody,
  type HallBody,
  type IntentResponse,
  type OfferResultBody,
  type PassBody,
  type PurchaseResultBody,
  type ShopBody,
  type WheelBody,
  type WheelSpinResultBody,
  achievementsClaimable,
  canSignin,
  dailyClaimable,
  dayOf,
  type AchievementRow,
  type DailyBody,
  type SigninBody,
} from '@thawline/shared';
import { SHOP } from '@thawline/content';
import type { City } from '../sim/city';
import {
  achievementRows,
  localAchievements,
  localClaimAchievement,
  localClaimChest,
  localClaimSignin,
  localClaimTask,
  localDailyBody,
  localSigninBody,
} from '../sim/progress';
import {
  countersOf,
  grantLive,
  localFestBody,
  localHallBody,
  localLive,
  localLiveSync,
  localPassBody,
  localWheelBody,
  localWheelRng,
} from '../sim/live';
import type { Analytics } from './analytics';
import { ApiError, newIdempotencyKey } from './api';
import { armyErrorText } from './army-port';
import { storeProducts, type IapReceipt, type IapStore } from './iap';
import type { ServerSession } from './session';

/** The admin switches and the message of the day (`GET /live/config`). */
export interface LiveConfig {
  offers: boolean;
  wheel: boolean;
  festival: boolean;
  hall: boolean;
  motd: string | null;
}

export const ALL_OPEN: LiveConfig = { offers: true, wheel: true, festival: true, hall: true, motd: null };

/** Why buying is off here: no store on this device (web), or local play. */
export type BuyBlock = 'app' | 'offline' | null;

export type LiveEvent = 'hall' | 'festival' | 'wheel';

export interface ShopPort {
  readonly online: boolean;
  readonly buyBlock: BuyBlock;
  /** Purchases use test receipts (`?iap=test`, a server with `IAP_TEST_MODE=1`). */
  readonly testStore: boolean;
  /** The store can restore purchases (native builds). */
  readonly canRestore: boolean;
  /** A purchase is in flight (one at a time). */
  readonly busy: boolean;
  readonly config: LiveConfig;
  loadConfig(): Promise<LiveConfig>;
  /** The store's localized price, when it answered (native builds). */
  price(id: ProductId): string | null;
  shop(): Promise<ShopBody | null>;
  /** Buy through the store; resolves with the server's grant (null when cancelled or refused). */
  buy(id: ProductId): Promise<PurchaseResultBody | null>;
  restore(): Promise<void>;
  claimFirstTopUp(): Promise<FirstTopUpResultBody | null>;
  /** One Growth Fund milestone (M10). */
  claimFund(i: number): Promise<ClaimResultBody<FundBody> | null>;
  /** A moment that may show an offer (fire and forget). */
  trigger(t: OfferTrigger): void;
  /** The offer on screen: shown by the server, not over, not bought here, offers switched on. */
  offer(): ActiveOffer | null;
  pass(): Promise<PassBody | null>;
  claimPass(track: 'free' | 'prem', i: number): Promise<ClaimResultBody<PassBody> | null>;
  hall(): Promise<HallBody | null>;
  claimHall(i: number): Promise<ClaimResultBody<HallBody> | null>;
  festival(): Promise<FestivalBody | null>;
  festivalBuy(id: string): Promise<ClaimResultBody<FestivalBody> | null>;
  wheel(): Promise<WheelBody | null>;
  spin(): Promise<WheelSpinResultBody | null>;
  /** Daily tasks with today's and this week's activity chests (M9, the DAILY button). */
  daily(): Promise<DailyBody | null>;
  claimTask(id: string): Promise<TaskClaim | null>;
  claimChest(kind: 'day' | 'week', i: number): Promise<ChestClaim | null>;
  /** The 7-day sign-in. */
  signin(): Promise<SigninBody | null>;
  claimSignin(): Promise<SigninClaim | null>;
  /** Every achievement with its value and the tiers claimed (null online until the first read). */
  achievementsNow(): AchievementRow[] | null;
  achievements(): Promise<AchievementRow[] | null>;
  claimAchievement(id: string): Promise<AchievementClaim | null>;
  /** Badges: sign-in, tasks and chests ready (DAILY); achievement tiers ready (the profile). */
  progressDots(): { daily: number; ach: number };
  /** Today's tasks as last known, with the progress made since (null online until the first read). */
  dailyNow?(): DailyBody | null;
  /** Called by the HUD's refresh (local play recomputes the badges about once a second). */
  tick(): void;
}

export interface TaskClaim {
  points: number;
  daily: DailyBody;
}
export interface ChestClaim {
  reward: Reward;
  daily: DailyBody;
}
export interface SigninClaim {
  day: number;
  reward: Reward;
}
export interface AchievementClaim {
  id: string;
  tier: number;
  reward: Reward;
}

/** The Growth Fund as local play knows it (it can only be bought online). */
export const localFundBody = (c: City): FundBody => ({
  on: c.llive?.fund.on ?? false,
  got: [...(c.llive?.fund.got ?? [])],
  furnaceLvl: c.furnace.lvl,
});

/** The shop as the server would show it, for local play (nothing owned can be bought here). */
export function localShopBody(c: City): ShopBody {
  const s = {
    starter: c.starter,
    builder2: c.builder2,
    passPrem: c.passPrem,
    monthlyUntil: c.monthlyUntil,
    firstTopUp: c.live.firstTopUp,
    fund: c.llive?.fund.on ?? false,
    deal: c.llive?.deal ?? false,
    skins: c.army.skins,
  };
  const lv = vipLevel(c.vipPts);
  return {
    products: PRODUCTS.map((p) => ({
      id: p.id,
      kind: p.kind,
      sku: storeIdOf(p.id),
      cents: p.cents,
      reward: p.reward,
      owned: owns(p, s),
    })),
    vip: { pts: c.vipPts, lv, next: SHOP.vipThresholds[lv + 1] ?? null },
    firstTopUp: s.firstTopUp,
    firstTopUpGift: SHOP.firstTopUp,
    monthlyUntil: c.monthlyUntil,
    offer: null,
    fund: localFundBody(c),
  };
}

const errText = (code: string): string => armyErrorText(code);

// ------------------------------------------------------------------ local play

/**
 * Local play. Nothing can be bought, unless this is a test build (`VITE_TEST_SHOP=1`, or `?testshop`
 * on the web): then every product is granted for free on the shared purchase rules, on this
 * device's save only, so the whole shop (perks, outfits, boosts, the Growth Fund, the First Top-Up
 * Gift, triggered offers) can be tried without a store or a server. Release builds never set it.
 */
export class LocalShopPort implements ShopPort {
  readonly online = false;
  readonly buyBlock: BuyBlock;
  readonly testStore: boolean;
  readonly canRestore = false;
  readonly busy = false;
  readonly config: LiveConfig = { ...ALL_OPEN };
  private tickAt = -Infinity;
  /** Offers bought while on screen (`id:until`), so they leave the screen. */
  private readonly bought = new Set<string>();

  constructor(
    private readonly c: City,
    private readonly persist: () => void = () => undefined,
    private readonly test = false,
  ) {
    this.buyBlock = test ? null : 'offline';
    this.testStore = test;
    c.live = localLiveSync(c);
  }

  /** The perks as the purchase rules see them (the Pass, fund and deal live in the local live data). */
  private perks(): PerkState {
    const c = this.c;
    const { L } = localLive(c);
    return {
      starter: c.starter,
      builder2: c.builder2,
      passPrem: L.pass.premium,
      monthlyUntil: c.monthlyUntil,
      firstTopUp: c.lfirst,
      fund: L.fund.on,
      deal: L.deal,
      skins: c.army.skins,
    };
  }

  private setPerks(s: PerkState): void {
    const c = this.c;
    const { L } = localLive(c);
    c.starter = s.starter;
    c.builder2 = s.builder2;
    c.passPrem = L.pass.premium = s.passPrem;
    c.monthlyUntil = s.monthlyUntil;
    c.lfirst = s.firstTopUp;
    L.fund.on = s.fund;
    L.deal = s.deal;
  }

  /** A test build's free purchase, granted like the server grants a store purchase. */
  private testBuy(id: ProductId): PurchaseResultBody | null {
    const c = this.c;
    const p = productOf(id);
    if (!p) return null;
    const now = c.now();
    const o = applyPurchase(p, this.perks(), now, bannerHero(now, c.pacing.bannerRotationSec));
    this.setPerks(o.perks);
    grantLive(c, o.reward);
    if (o.skin) {
      if (!c.army.skins.includes(o.skin)) c.army.skins.push(o.skin);
      c.army.skin = o.skin;
    }
    grantBoosts(c.army, o.boosts);
    c.vipPts += o.vipPts;
    const on = c.live.offer;
    if (p.kind === 'offer' && on && `offer.${on.id}` === id) this.bought.add(`${on.id}:${on.until}`);
    c.live = localLiveSync(c);
    this.persist();
    return {
      product: id,
      reward: o.reward,
      duplicateGems: o.duplicateGems,
      vipPts: o.vipPts,
      vip: vipLevel(c.vipPts),
      firstTopUp: c.lfirst,
      replay: false,
      ...(o.skin ? { skin: o.skin } : {}),
      ...(Object.keys(o.boosts).length ? { boosts: o.boosts } : {}),
    };
  }

  loadConfig(): Promise<LiveConfig> {
    return Promise.resolve(this.config);
  }
  price(): string | null {
    return null;
  }
  shop(): Promise<ShopBody | null> {
    return Promise.resolve(localShopBody(this.c));
  }
  buy(id: ProductId): Promise<PurchaseResultBody | null> {
    if (this.test) return Promise.resolve(this.testBuy(id));
    this.c.fx.toast(t('shop.needOnline'), 'bad');
    return Promise.resolve(null);
  }
  restore(): Promise<void> {
    return Promise.resolve();
  }
  claimFirstTopUp(): Promise<FirstTopUpResultBody | null> {
    if (!this.test) return Promise.resolve(null);
    return this.run(() => {
      const c = this.c;
      const s = this.perks();
      const g = claimFirstTopUpRule(s);
      this.setPerks(s);
      grantLive(c, g.reward);
      if (!c.army.skins.includes(g.skin as never)) c.army.skins.push(g.skin as never);
      const pet = g.pet as keyof typeof c.army.pets;
      if (!c.army.pets[pet]) c.army.pets[pet] = { lv: 1, readyAt: 0 };
      return g;
    });
  }
  claimFund(i: number): Promise<ClaimResultBody<FundBody> | null> {
    return this.run(() => {
      const { L } = localLive(this.c);
      const reward = claimFundRule(L, this.c.furnace.lvl, i);
      grantLive(this.c, reward);
      return { reward, view: localFundBody(this.c) };
    });
  }
  /** Test builds show offers too, paced like the server paces them. */
  trigger(tr: OfferTrigger): void {
    if (!this.test) return;
    const c = this.c;
    const { L, now } = localLive(c);
    if (triggerOffer(L, now, tr, c.pacing, { builder2: c.builder2 })) {
      c.live = localLiveSync(c);
      this.persist();
    }
  }
  offer(): ActiveOffer | null {
    const o = this.c.live.offer;
    if (!this.test || !o || o.until <= this.c.now() || this.bought.has(`${o.id}:${o.until}`)) return null;
    return o;
  }

  private dots = { daily: 0, ach: 0 };
  private dailyBody: DailyBody | null = null;

  tick(): void {
    const now = this.c.now();
    if (now - this.tickAt < 1000) return;
    this.tickAt = now;
    this.c.live = localLiveSync(this.c);
    this.dailyBody = localDailyBody(this.c);
    this.dots = {
      daily: dailyClaimable(this.dailyBody) + (canSignin(this.c.signin, now) ? 1 : 0),
      ach: achievementsClaimable(localAchievements(this.c)),
    };
  }

  dailyNow(): DailyBody | null {
    return (this.dailyBody ??= localDailyBody(this.c));
  }

  progressDots(): { daily: number; ach: number } {
    return this.dots;
  }

  /** Run a local claim; refusals become the usual toast. */
  private run<R>(fn: () => R): Promise<R | null> {
    try {
      const r = fn();
      this.c.live = localLiveSync(this.c);
      this.persist();
      return Promise.resolve(r);
    } catch (e) {
      if (e instanceof LiveError) {
        this.c.fx.toast(errText(e.code), 'bad');
        return Promise.resolve(null);
      }
      throw e;
    }
  }

  pass(): Promise<PassBody | null> {
    return Promise.resolve(localPassBody(this.c));
  }

  claimPass(track: 'free' | 'prem', i: number): Promise<ClaimResultBody<PassBody> | null> {
    return this.run(() => {
      const { L, cs } = localLive(this.c);
      const reward = claimPassRule(L, cs, track, i);
      grantLive(this.c, reward);
      return { reward, view: localPassBody(this.c) };
    });
  }

  hall(): Promise<HallBody | null> {
    return Promise.resolve(localHallBody(this.c));
  }

  claimHall(i: number): Promise<ClaimResultBody<HallBody> | null> {
    return this.run(() => {
      const { L, cs, now } = localLive(this.c);
      const reward = claimHallRule(L, now, cs, i);
      grantLive(this.c, reward);
      return { reward, view: localHallBody(this.c) };
    });
  }

  festival(): Promise<FestivalBody | null> {
    return Promise.resolve(localFestBody(this.c));
  }

  festivalBuy(id: string): Promise<ClaimResultBody<FestivalBody> | null> {
    return this.run(() => {
      const c = this.c;
      const { L } = localLive(c);
      const f = festBuy(L, c.tokens, c.army.skins, id);
      c.tokens -= f.cost;
      if (f.reward) grantLive(c, f.reward);
      if (f.skin && !c.army.skins.includes(f.skin as never)) c.army.skins.push(f.skin as never);
      return { reward: f.reward ?? {}, view: localFestBody(c) };
    });
  }

  wheel(): Promise<WheelBody | null> {
    return Promise.resolve(localWheelBody(this.c));
  }

  spin(): Promise<WheelSpinResultBody | null> {
    return this.run(() => {
      const c = this.c;
      const { L } = localLive(c);
      const rng = localWheelRng(c, L);
      const s = wheelSpin(L, c.gems, rng);
      c.gems -= s.cost;
      grantLive(c, s.reward);
      return { ...s, wheel: localWheelBody(c) };
    });
  }

  /** A claim that also refreshes the badges right away. */
  private runNow<R>(fn: () => R): Promise<R | null> {
    const r = this.run(fn);
    this.tickAt = -Infinity;
    this.tick();
    return r;
  }

  daily(): Promise<DailyBody | null> {
    return Promise.resolve(localDailyBody(this.c));
  }
  claimTask(id: string): Promise<TaskClaim | null> {
    return this.runNow(() => localClaimTask(this.c, id));
  }
  claimChest(kind: 'day' | 'week', i: number): Promise<ChestClaim | null> {
    return this.runNow(() => localClaimChest(this.c, kind, i));
  }
  signin(): Promise<SigninBody | null> {
    return Promise.resolve(localSigninBody(this.c));
  }
  claimSignin(): Promise<SigninClaim | null> {
    return this.runNow(() => localClaimSignin(this.c));
  }
  achievementsNow(): AchievementRow[] | null {
    return localAchievements(this.c);
  }
  achievements(): Promise<AchievementRow[] | null> {
    return Promise.resolve(localAchievements(this.c));
  }
  claimAchievement(id: string): Promise<AchievementClaim | null> {
    return this.runNow(() => localClaimAchievement(this.c, id));
  }
}

// ------------------------------------------------------------------ online

/** Refusals after which the store transaction is closed (it can never be granted). */
const FINAL = new Set(['receipt_invalid', 'receipt_used', 'unknown_product']);
/** The same moment is not reported again within this window (the server paces offers anyway). */
const TRIGGER_GAP_MS = 20_000;
/** The switches are read again at most this often. */
const CONFIG_TTL_MS = 60_000;

export class ServerShopPort implements ShopPort {
  readonly online = true;
  config: LiveConfig = { ...ALL_OPEN };
  private configAt = -Infinity;
  private loading: Promise<LiveConfig> | null = null;
  private readonly sent = new Map<OfferTrigger, number>();
  /** Offers bought on this device (`id:until`): the server keeps them on screen until they end. */
  private readonly bought = new Set<string>();
  private buying = false;

  constructor(
    private readonly s: ServerSession,
    private readonly c: City,
    private readonly iap: IapStore,
    private readonly analytics: Analytics | null = null,
  ) {
    iap.onPending = (r) => void this.validate(r, true);
    if (iap.kind !== 'none')
      void iap.init(storeProducts(), s.api.playerId ?? '').catch((e: unknown) => console.warn(e));
  }

  get buyBlock(): 'app' | null {
    return this.iap.kind === 'none' ? 'app' : null;
  }
  get testStore(): boolean {
    return this.iap.kind === 'test';
  }
  get canRestore(): boolean {
    return this.iap.kind === 'native';
  }
  get busy(): boolean {
    return this.buying;
  }

  private track(...a: Parameters<Analytics['track']>): void {
    this.analytics?.track(...a);
  }

  /** A plain read: errors become the usual toast (`quiet`: no toast). */
  private async read<R>(path: string, quiet = false): Promise<R | null> {
    try {
      return await this.s.api.get<R>(path);
    } catch (e) {
      if (!quiet) this.c.fx.toast(errText(e instanceof ApiError ? e.code : 'network'), 'bad');
      return null;
    }
  }

  /** An intent through the session's queue (it shows refusals and resyncs). */
  private async req<R>(path: string, body: unknown, key?: string, event?: LiveEvent): Promise<R | null> {
    try {
      return await this.s.request<R>(path, body, key);
    } catch (e) {
      if (event && e instanceof ApiError && e.code === 'event_closed') {
        this.config = { ...this.config, [event]: false };
        this.configAt = -Infinity;
      }
      return null;
    }
  }

  /** The switches, read again after `CONFIG_TTL_MS` (or 10 s after a failed read). */
  loadConfig(force = false): Promise<LiveConfig> {
    const now = Date.now();
    if (!force && now - this.configAt < CONFIG_TTL_MS) return Promise.resolve(this.config);
    this.loading ??= this.read<LiveConfig>('/live/config', true).then((r) => {
      this.loading = null;
      if (!r) {
        this.configAt = Date.now() - CONFIG_TTL_MS + 10_000;
        return this.config;
      }
      this.config = {
        offers: r.offers !== false,
        wheel: r.wheel !== false,
        festival: r.festival !== false,
        hall: r.hall !== false,
        motd: typeof r.motd === 'string' && r.motd ? r.motd : null,
      };
      this.configAt = Date.now();
      return this.config;
    });
    return this.loading;
  }

  price(id: ProductId): string | null {
    return this.iap.price(storeIdOf(id));
  }

  shop(): Promise<ShopBody | null> {
    return this.read<ShopBody>('/shop');
  }

  async buy(id: ProductId): Promise<PurchaseResultBody | null> {
    if (this.buying) return null;
    this.buying = true;
    try {
      return await this.purchase(id);
    } finally {
      this.buying = false;
    }
  }

  private async purchase(id: ProductId): Promise<PurchaseResultBody | null> {
    const p = productOf(id);
    if (!p) return null;
    if (this.iap.kind === 'none') {
      this.c.fx.toast(t('shop.needApp'), 'bad');
      return null;
    }
    const sku = storeIdOf(id);
    this.track('purchase_start', { product: id });
    const r = await this.iap.purchase(sku).catch(() => 'failed' as const);
    if (r === 'cancelled') {
      this.track('purchase_cancel', { product: id });
      return null;
    }
    if (r === 'pending') {
      this.c.fx.toast(t('shop.pending'), '');
      return null;
    }
    if (r === 'failed') {
      this.track('purchase_fail', { product: id, code: 'store' });
      this.c.fx.toast(t('shop.storeError'), 'bad');
      return null;
    }
    const res = await this.validate(r, false);
    const o = this.c.live.offer;
    if (res && p.kind === 'offer' && o && `offer.${o.id}` === id) this.bought.add(`${o.id}:${o.until}`);
    return res;
  }

  offer(): ActiveOffer | null {
    const o = this.c.live.offer;
    if (!o || !this.config.offers || o.until <= this.c.now() || this.bought.has(`${o.id}:${o.until}`))
      return null;
    return o;
  }

  /**
   * Send a store purchase to the server; finish the store transaction once it is granted (or can
   * never be). A purchase found later (`pending`) announces itself.
   */
  private async validate(r: IapReceipt, pending: boolean): Promise<PurchaseResultBody | null> {
    let res: PurchaseResultBody;
    try {
      res = await this.s.request<PurchaseResultBody>('/iap/validate', {
        platform: r.platform,
        sku: r.sku,
        receipt: r.receipt,
      });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'network';
      if (FINAL.has(code)) await r.finish().catch(() => undefined);
      this.track('purchase_fail', { sku: r.sku, code });
      return null;
    }
    await r.finish().catch(() => undefined);
    if (pending && !res.replay) {
      const key = res.product.startsWith('offer.') ? `shop.${res.product}` : `shop.product.${res.product}`;
      const name = key in en ? t(key as I18nKey) : res.product;
      this.c.fx.toast(t('shop.vipGain', { name, n: res.vipPts }), 'ember');
    }
    return res;
  }

  async restore(): Promise<void> {
    if (this.iap.kind !== 'native') return;
    this.c.fx.toast(t('shop.restored'), '');
    await this.iap.restore().catch(() => this.c.fx.toast(t('shop.storeError'), 'bad'));
  }

  claimFirstTopUp(): Promise<FirstTopUpResultBody | null> {
    return this.req<FirstTopUpResultBody>('/firsttopup/claim', {}, newIdempotencyKey('firsttopup'));
  }
  claimFund(i: number): Promise<ClaimResultBody<FundBody> | null> {
    return this.req('/fund/claim', { i }, newIdempotencyKey('fund'));
  }

  trigger(tr: OfferTrigger): void {
    const now = this.c.now();
    const on = this.c.live.offer;
    if (!this.config.offers || (on && on.until > now)) return;
    if (now - (this.sent.get(tr) ?? -Infinity) < TRIGGER_GAP_MS) return;
    this.sent.set(tr, now);
    // outside the intent queue: nothing in the city changes, only the offer on screen
    void this.s.api.post<IntentResponse<OfferResultBody>>('/offers/trigger', { trigger: tr }).then(
      (res) => {
        const o = res?.result?.offer;
        if (!o) return;
        this.c.live = { ...this.c.live, offer: { ...o } };
        this.track('offer_shown', { id: o.id, trigger: tr });
      },
      () => undefined,
    );
  }

  pass(): Promise<PassBody | null> {
    return this.read<PassBody>('/pass');
  }
  claimPass(track: 'free' | 'prem', i: number): Promise<ClaimResultBody<PassBody> | null> {
    return this.req('/pass/claim', { track, i }, newIdempotencyKey('pass'));
  }
  hall(): Promise<HallBody | null> {
    return this.read<HallBody>('/hall');
  }
  claimHall(i: number): Promise<ClaimResultBody<HallBody> | null> {
    return this.req('/hall/claim', { i }, newIdempotencyKey('hall'), 'hall');
  }
  festival(): Promise<FestivalBody | null> {
    return this.read<FestivalBody>('/festival');
  }
  festivalBuy(id: string): Promise<ClaimResultBody<FestivalBody> | null> {
    return this.req('/festival/buy', { id }, newIdempotencyKey('festival'), 'festival');
  }
  wheel(): Promise<WheelBody | null> {
    return this.read<WheelBody>('/wheel');
  }
  spin(): Promise<WheelSpinResultBody | null> {
    return this.req('/wheel/spin', {}, newIdempotencyKey('wheel'), 'wheel');
  }

  // ---------------------------------------------------------------- daily tasks, sign-in, achievements

  /** The last task view and the counters when it was read (the DAILY dot counts on from there). */
  private dailyView: { v: DailyBody; cs: Record<string, number> } | null = null;
  /** Achievement tiers claimed, from the last read (values come from the city as it syncs). */
  private achTiers: Record<string, number> | null = null;
  private progAt = -Infinity;

  private keepDaily(v: DailyBody | null | undefined): void {
    if (v) this.dailyView = { v, cs: { ...countersOf(this.c) } };
  }

  async daily(): Promise<DailyBody | null> {
    const v = await this.read<DailyBody>('/tasks');
    this.keepDaily(v);
    return v;
  }
  async claimTask(id: string): Promise<TaskClaim | null> {
    const r = await this.req<TaskClaim>('/tasks/claim', { id }, newIdempotencyKey('task'));
    this.keepDaily(r?.daily);
    return r;
  }
  async claimChest(kind: 'day' | 'week', i: number): Promise<ChestClaim | null> {
    const r = await this.req<ChestClaim>('/tasks/chest', { kind, i }, newIdempotencyKey('chest'));
    this.keepDaily(r?.daily);
    return r;
  }
  signin(): Promise<SigninBody | null> {
    return this.read<SigninBody>('/signin');
  }
  claimSignin(): Promise<SigninClaim | null> {
    return this.req<SigninClaim>('/signin/claim', {}, newIdempotencyKey('signin'));
  }
  achievementsNow(): AchievementRow[] | null {
    return this.achTiers ? achievementRows(this.c, this.achTiers) : null;
  }
  async achievements(): Promise<AchievementRow[] | null> {
    const rows = await this.read<AchievementRow[]>('/achievements');
    if (rows) this.achTiers = Object.fromEntries(rows.map((r) => [r.id, r.tier]));
    return rows;
  }
  async claimAchievement(id: string): Promise<AchievementClaim | null> {
    const r = await this.req<AchievementClaim>('/achievements/claim', { id }, newIdempotencyKey('ach'));
    if (r && this.achTiers) this.achTiers[r.id] = r.tier;
    return r;
  }

  dailyNow(): DailyBody | null {
    const d = this.dailyView;
    if (!d || d.v.day !== dayOf(this.c.now())) return null;
    // progress since the read, from the synced counters (the server counts the same ones)
    const cs = countersOf(this.c) as unknown as Record<string, number>;
    return {
      ...d.v,
      tasks: d.v.tasks.map((t) => ({
        ...t,
        progress: t.progress + Math.max(0, (cs[t.id] ?? 0) - (d.cs[t.id] ?? 0)),
      })),
    };
  }

  progressDots(): { daily: number; ach: number } {
    const c = this.c;
    const now = c.now();
    let daily = canSignin(c.signin, now) ? 1 : 0;
    const live = this.dailyNow();
    if (live) daily += dailyClaimable(live);
    const rows = this.achievementsNow();
    return { daily, ach: rows ? achievementsClaimable(rows) : 0 };
  }

  tick(): void {
    void this.loadConfig();
    // the task view and the achievement tiers: once at the start, then again when the UTC day
    // turns (at most once a minute; screens read them fresh when they open)
    const now = this.c.now();
    const stale = !this.dailyView || this.dailyView.v.day !== dayOf(now) || !this.achTiers;
    if (stale && Date.now() - this.progAt > 60_000) {
      this.progAt = Date.now();
      void this.read<DailyBody>('/tasks', true).then((v) => this.keepDaily(v));
      if (!this.achTiers)
        void this.read<AchievementRow[]>('/achievements', true).then((rows) => {
          if (rows) this.achTiers = Object.fromEntries(rows.map((r) => [r.id, r.tier]));
        });
    }
  }
}
