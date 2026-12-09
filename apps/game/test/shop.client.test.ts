/**
 * M7 client: the shop and live-ops view models, local play on the shared rules (the wheel rolls on
 * the city seed), the online port against a scripted server (store receipts to `/iap/validate`,
 * the transaction finished only after the grant, Idempotency-Keys on claims and spins, offers,
 * the admin switches), analytics batches, push registration and the sync's live block.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BUNDLE_IDS, HALL, PASS, PRODUCTS, SHOP, WHEEL, storeIdOf, t, type Reward } from '@thawline/content';
import type {
  AnalyticsBatchBody,
  FestivalBody,
  HallBody,
  LiveSync,
  PassBody,
  PurchaseResultBody,
  ShopBody,
  SyncPayload,
  WheelBody,
} from '@thawline/shared';
import { timerChips } from '../src/hud/model';
import {
  bundleViews,
  dealView,
  festView,
  firstStrip,
  fmtUsd,
  fmtOdds,
  fundView,
  gemWorth,
  hallView,
  liveDots,
  liveEventRows,
  offerView,
  passView,
  shopView,
  valueView,
  vipChip,
  vipOf,
  vipUp,
  vipView,
  wheelTarget,
  wheelView,
} from '../src/hud/shop-model';
import { Analytics } from '../src/net/analytics';
import { ApiClient } from '../src/net/api';
import { NoStore, TestStore, sha256Hex, storeProducts, type IapReceipt, type IapStore } from '../src/net/iap';
import { PushService, type PushTransport } from '../src/net/push';
import { applyServerState } from '../src/net/reconcile';
import { ServerSession } from '../src/net/session';
import { ALL_OPEN, LocalShopPort, localShopBody, type ShopPort } from '../src/net/shop-port';
import { memoryStore } from '../src/net/storage';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { restore, snapshot } from '../src/sim/save';
import { payloadOf } from './support/payload';

const NOW = 1_780_000_000_000;
const DAY = 86_400_000;

// ------------------------------------------------------------------ fixtures

const live = (o: Partial<LiveSync> = {}): LiveSync => ({
  firstTopUp: 0,
  offer: null,
  passXp: 0,
  passClaimable: 0,
  hallPoints: 0,
  hallClaimable: 0,
  wheelFree: false,
  fundClaimable: 0,
  ...o,
});

function shopBody(o: Partial<ShopBody> = {}, owned: string[] = []): ShopBody {
  return {
    products: PRODUCTS.map((p) => ({
      id: p.id,
      kind: p.kind,
      sku: storeIdOf(p.id),
      cents: p.cents,
      reward: p.reward,
      owned: owned.includes(p.id),
    })),
    vip: { pts: 0, lv: 0, next: 100 },
    firstTopUp: 0,
    firstTopUpGift: SHOP.firstTopUp,
    monthlyUntil: null,
    fund: { on: false, got: [], furnaceLvl: 1 },
    offer: null,
    ...o,
  };
}

function passBody(o: Partial<PassBody> = {}): PassBody {
  return {
    season: 2,
    endsAt: NOW + 3 * DAY,
    xp: 250,
    tier: 2,
    xpPerTier: 100,
    premium: false,
    free: PASS.free.map((reward, i) => ({ reward, claimed: i === 0 })),
    prem: PASS.premium.map((reward) => ({ reward, claimed: false })),
    ...o,
  };
}

const wheelBody = (o: Partial<WheelBody> = {}): WheelBody => {
  const tot = WHEEL.segments.reduce((a, s) => a + s.weight, 0);
  return {
    free: true,
    cost: WHEEL.cost,
    paidLeft: WHEEL.paidPerDay,
    segments: WHEEL.segments.map((s) => ({ reward: s.reward, color: s.color, odds: s.weight / tot })),
    ...o,
  };
};

const city = (seed = 4242, now = NOW): City => {
  const c = new City(seed, nullPresenter(), 'production');
  c.now = () => now;
  return c;
};

// ------------------------------------------------------------------ view models

describe('shop view models', () => {
  it('formats the reference price like the prototype', () => {
    expect(fmtUsd(399)).toBe('$3.99');
    expect(fmtUsd(9999)).toBe('$99.99');
    expect(fmtUsd(129900)).toBe('$1,299.00');
  });

  it('the shop: buttons off with the reason, owned items, the store price when known', () => {
    const o = { now: NOW, price: () => null, bannerHero: 'sera', offer: null };
    const web = shopView(shopBody(), { ...o, block: 'app' });
    expect(web.block).toBe(t('shop.needApp'));
    expect([web.starter, ...web.grid].every((c) => c.disabled)).toBe(true);
    expect(web.starter.btn).toBe('$3.99');
    expect(web.grid.find((c) => c.id === 'growth')!.desc).toContain('Sera');

    const app = shopView(shopBody({}, ['starter', 'pass', 'builder']), {
      ...o,
      block: null,
      price: (id) => (id === 'gems500' ? '$0.99' : null),
    });
    expect(app.block).toBeNull();
    expect(app.starter).toMatchObject({ btn: 'OWNED', disabled: true });
    expect(app.grid.find((c) => c.id === 'pass')).toMatchObject({ btn: 'ACTIVE', disabled: true });
    expect(app.grid.find((c) => c.id === 'builder')).toMatchObject({ btn: 'OWNED', disabled: true });
    expect(app.gems.find((c) => c.id === 'gems500')).toMatchObject({ btn: '$0.99', disabled: false });
    expect(app.grid.map((c) => c.id)).toEqual([
      'monthly',
      'pass',
      'builder',
      'speed',
      'growth',
      'coal',
      'warchest',
    ]);
    // the gem packs: cheapest first, the bonus inside the count, the two ribbons
    expect(app.gems.map((c) => [c.id, c.gems, c.bonus, c.more, c.tag?.kind ?? null])).toEqual([
      ['gems500', '680', null, null, null],
      ['gems1000', '1,000', '+150 bonus', '+18% more', null],
      ['gems2100', '2,100', '+400 bonus', '+24% more', 'popular'],
      ['gems4500', '4,500', '+1,100 bonus', '+32% more', null],
      ['gems12000', '12,000', '+3,500 bonus', '+41% more', null],
      ['gems26000', '26,000', '+9,000 bonus', '+53% more', 'best'],
    ]);
    expect(web.gems.map((c) => c.btn)).toEqual(['$3.99', '$4.99', '$9.99', '$19.99', '$49.99', '$99.99']);
    expect(web.gems.every((c) => c.disabled)).toBe(true);
  });

  it('M10: the Daily Deal, the legendary bundles and the Growth Fund', () => {
    const o = { now: NOW, block: null, price: () => null };
    const deal = dealView(shopBody(), o);
    expect(deal).toMatchObject({ btn: '$3.99', disabled: false, next: null });
    expect(deal.items.map((x) => x.label)).toEqual([
      '700',
      '3× 1h',
      '1× War Horn',
      '1× Frost Guard',
      "1× Chief's Fury",
    ]);
    expect(deal.items.map((x) => x.boost)).toEqual([null, null, 'atk', 'hp', 'chief']);
    const bought = dealView(shopBody({}, ['daily']), o);
    expect(bought).toMatchObject({ btn: 'PURCHASED', disabled: true });
    expect(bought.next).toMatch(/\d/);

    const b = bundleViews(shopBody({}, ['bundle.winterking']), { block: 'app', price: () => null });
    expect(b.map((x) => [x.id, x.name, x.owned, x.disabled])).toEqual([
      ['bundle.phoenix', 'Phoenix of the Thaw', false, true],
      ['bundle.winterking', 'Winter King', true, true],
      ['bundle.stormcaller', 'Storm Caller', false, true],
      ['bundle.frostempress', 'Frost Empress', false, true],
      ['bundle.sunforge', 'Sunforge Titan', false, true],
      ['bundle.shadowfang', 'Shadow Fang', false, true],
    ]);
    expect(b[0]!).toMatchObject({
      btn: '$9.99',
      aura: '#ff8a3a',
      bonus: '+12% troop ATK, +30% Chief damage',
    });
    expect(b[1]!.btn).toBe('OWNED');

    const off = fundView(shopBody(), o);
    expect(off).toMatchObject({ on: false, btn: '$9.99', progress: null });
    expect(off.desc).toContain('5,000');
    expect(off.steps.every((x) => x.state === 'off')).toBe(true);
    const on = fundView(shopBody({ fund: { on: true, got: [0], furnaceLvl: 7 } }), o);
    expect(on.btn).toBeNull();
    expect(on.progress).toBe('300 / 5,000 Gems claimed');
    expect(on.steps.map((x) => x.state)).toEqual([
      'got',
      'ready',
      'ready',
      'locked',
      'locked',
      'locked',
      'locked',
    ]);
    expect(on.steps[1]).toMatchObject({ lv: 'Furnace Lv.5', g: '400' });
  });

  it('an active Monthly Card shows its days left and can be renewed', () => {
    const v = shopView(shopBody({ monthlyUntil: NOW + 4.5 * DAY }), {
      now: NOW,
      block: null,
      price: () => null,
      bannerHero: 'sera',
      offer: null,
    });
    const m = v.grid.find((c) => c.id === 'monthly')!;
    expect(m.desc).toContain('5 days left');
    expect(m.disabled).toBe(false);
  });

  it('the active offer is highlighted with its items and countdown', () => {
    const offer = { id: 'builder' as const, until: NOW + 90_000 };
    const v = shopView(shopBody(), { now: NOW, block: null, price: () => null, bannerHero: 'sera', offer });
    expect(v.offer).toMatchObject({ id: 'builder', product: 'offer.builder', left: '1:30' });
    expect(v.offer!.items.some(([, s]) => s === t('offer.builder'))).toBe(true);
    const coal = offerView({ id: 'coal', until: NOW + 30_000 }, NOW, 'sera', () => null, 'app');
    expect(coal.disabled).toBe(true);
    expect(coal.items.map(([i]) => i)).toContain('coal');
  });

  it("pack value comes from the game's own gem prices, never from a made-up discount", () => {
    // 1,000 gems + 15 × 5-minute speed-ups (15 gems each); resources and the perk count for nothing
    expect(gemWorth('starter')).toBe(1225);
    // 700 gems + 3 × 1h (180 each) + War Horn 150 + Iron Ward 150 + Chief's Fury 120
    expect(gemWorth('daily')).toBe(1660);
    // 300 gems + Battle Banner 600 + Bulwark 600 + 3 × 150 + 3 × 150 + 3 × 120
    expect(gemWorth('warchest')).toBe(2760);
    expect(gemWorth('fund')).toBe(5000);
    // against the base rate of 170 gems a dollar: $3.99 buys 678.3 gems, so the Welcome Pack is +80%
    // and the War Chest ($4.99 → 848.3 gems) +225%, rounded down
    expect(valueView('starter')).toEqual({ worth: 'Worth 1,225 Gems', x: '+80% VALUE' });
    expect(valueView('warchest')!.x).toBe('+225% VALUE');
    expect(valueView('daily')!.x).toBe('+144% VALUE');
    expect(valueView('speed')!.x).toBe('+50% VALUE');
    expect(valueView('fund')!.x).toBe('+194% VALUE');
    // twice the gems is exactly +100% (Winter King: 1,000 + 2 × 600 + 2 × 600 = 3,400 for $9.99)
    expect(valueView('bundle.winterking')).toEqual({ worth: 'Worth 3,400 Gems', x: '+100% VALUE' });
    expect(BUNDLE_IDS.map((b) => valueView(`bundle.${b}`)!.x)).toEqual([
      '+64% VALUE',
      '+100% VALUE',
      '+64% VALUE',
      '+64% VALUE',
      '+76% VALUE',
      '+86% VALUE',
    ]);
    // no ribbon for gem packs, for what has no gem price, or below +30%
    expect(valueView('gems2100')).toBeNull();
    expect(valueView('coal')).toBeNull();
    expect(valueView('monthly')).toBeNull();
    expect(valueView('offer.coal')).toBeNull();
    for (const p of PRODUCTS) {
      const v = valueView(p.id);
      if (v) expect(Number(/^\+(\d+)% VALUE$/.exec(v.x)![1])).toBeGreaterThanOrEqual(30);
    }
    const offer = offerView({ id: 'gems', until: NOW + 60_000 }, NOW, 'sera', () => null, null);
    expect(offer.value?.x).toBe('+41% VALUE');
  });

  it('every product shows the VIP points it gives: its price in US cents', () => {
    expect(vipOf('gems500')).toBe(399);
    expect(vipOf('gems26000')).toBe(9999);
    expect(vipChip('fund')).toBe('+999 VIP');
    for (const p of PRODUCTS) expect(vipOf(p.id)).toBe(p.cents * SHOP.vipPerCent);
  });

  it('first top-up strip and VIP', () => {
    expect(firstStrip(0, '$3.99')!.btn).toBe('VIEW');
    expect(firstStrip(0, '$3.99')!.desc).toContain('from $3.99');
    expect(firstStrip(1, '$3.99')!.btn).toBe('CLAIM');
    expect(firstStrip(2, '$3.99')).toBeNull();
    const v = vipView(200);
    expect(v.lv).toBe(1);
    expect(v.pct).toBe(50);
    expect(v.rows).toHaveLength(SHOP.vipThresholds.length - 1);
    expect(v.rows.filter((r) => r.on)).toHaveLength(1);
    expect(vipView(99_999).note).toContain('MAX');
    expect(vipUp(90, 20)).toBe(1);
    expect(vipUp(110, 20)).toBeNull();
  });
});

describe('live view models', () => {
  it('Frost Pass: reached tiers, claimable cells, premium locked until bought', () => {
    const v = passView(passBody(), NOW);
    expect(v.rows).toHaveLength(PASS.tiers);
    expect(v.tier).toBe(`2 / ${PASS.tiers}`);
    expect(v.next).toBe('50 / 100 EXP');
    expect(v.kicker).toContain('Season 3');
    expect(v.rows[0]!.free).toMatchObject({ done: true, claim: false });
    expect(v.rows[1]!.free).toMatchObject({ done: false, claim: true });
    expect(v.rows[2]!.free.claim).toBe(false);
    expect(v.rows[0]!.prem).toMatchObject({ claim: false, lock: true });
    expect(v.claimable).toBe(1);
    const p = passView(passBody({ premium: true }), NOW);
    expect(p.claimable).toBe(3);
    expect(p.rows[0]!.prem.lock).toBe(false);
    expect(passView(passBody({ xp: 5000, tier: PASS.tiers }), NOW).next).toBe('MAX');
    // the hero at the end of the premium track shows as a portrait
    expect(p.rows.at(-1)!.prem.icon.kind).toBe('hero');
  });

  it('Hall of Chiefs: milestones and the board with me added below it', () => {
    const b: HallBody = {
      theme: 'builder',
      day: '2026-06-01',
      resetsAt: NOW + 3600_000,
      points: 450,
      milestones: HALL.milestones.map((m, i) => ({ ...m, claimed: i === 0 })),
      top: [{ rank: 1, id: 'p2', name: 'Brenna', tag: 'WLF', value: 3000, me: false } as never],
      me: { rank: 7, id: 'p1', name: 'Chief', tag: null, value: 450, me: true } as never,
    };
    const v = hallView(b, NOW, 'Ayu');
    expect(v.theme).toBe(t('hall.theme.builder'));
    expect(v.milestones.map((m) => m.state)).toEqual(['claimed', 'ready', 'locked', 'locked', 'locked']);
    expect(v.rows.map((r) => r.name)).toEqual(['[WLF] Brenna', 'Ayu']);
    expect(v.rows[1]).toMatchObject({ rank: 7, me: true });
  });

  it('Frost Festival: tokens decide, sold out and owned items are off', () => {
    const b: FestivalBody = {
      week: 1,
      endsAt: NOW + DAY,
      tokens: 100,
      items: [
        { id: 'pf', cost: 60, limit: 5, bought: 0, reward: { pf: 10 }, skin: null, owned: false },
        { id: 'sp', cost: 100, limit: 3, bought: 3, reward: { s60: 1 }, skin: null, owned: false },
        { id: 'sk', cost: 600, limit: 1, bought: 0, reward: null, skin: 'aurora', owned: true },
      ],
    };
    const v = festView(b, NOW, true);
    expect(v.items.map((i) => i.disabled)).toEqual([false, true, true]);
    expect(v.items[1]!.sold).toBe(true);
    expect(v.items[2]!.note).toBe(t('fest.owned'));
    expect(v.items[2]!.bonus).toBeTruthy();
    expect(festView(b, NOW, false).items[0]!.disabled).toBe(true);
  });

  it('Lucky Wheel: odds as percentages adding up to 100, the button, the landing angle', () => {
    const v = wheelView(wheelBody());
    expect(v.odds).toHaveLength(WHEEL.segments.length);
    expect(v.btn).toEqual({ free: true, text: 'FREE SPIN' });
    const sum = v.odds.reduce((a, o) => a + Number(o.pct.replace('%', '')), 0);
    expect(Math.abs(sum - 100)).toBeLessThan(0.5);
    expect(fmtOdds(0.01)).toBe('1%');
    expect(fmtOdds(0.005)).toBe('0.5%');
    expect(wheelView(wheelBody({ free: false })).btn.text).toBe(t('wheel.spin', { g: WHEEL.cost }));
    // the pin is at the top (-90°): segment i's middle ends there
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = wheelTarget(i, n);
      const mid = i * ((Math.PI * 2) / n) + Math.PI / n;
      const at = (((a + mid) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      expect(at).toBeCloseTo((Math.PI * 3) / 2, 6);
      expect(a).toBeGreaterThan(Math.PI * 2 * 4);
    }
  });

  it('Events rows and HUD dots follow the live block and the admin switches', () => {
    const o = { now: NOW, tokens: 40, season: 2, seasonEnd: NOW + 3 * DAY, theme: 'hunt' };
    const rows = liveEventRows(live({ wheelFree: true, hallPoints: 500, hallClaimable: 1 }), ALL_OPEN, o);
    expect(rows.map((r) => r.id)).toEqual(['hall', 'fest', 'wheel', 'pass']);
    expect(rows[0]!.title).toContain(t('hall.theme.hunt'));
    expect(rows[0]!.desc).toContain('1/5');
    expect(rows[2]!.desc).toBe(t('events.wheelFree'));
    const closed = liveEventRows(live(), { ...ALL_OPEN, wheel: false, hall: false }, o);
    expect(closed[0]!.btn).toBeNull();
    expect(closed[2]!).toMatchObject({ btn: null, desc: t('events.closed') });

    expect(liveDots(live(), ALL_OPEN)).toEqual({ shop: false, pass: false, events: false, first: 'idle' });
    expect(liveDots(live({ fundClaimable: 1 }), ALL_OPEN).shop).toBe(true);
    expect(liveDots(live({ passClaimable: 2, wheelFree: true, firstTopUp: 1 }), ALL_OPEN)).toEqual({
      shop: false,
      pass: true,
      events: true,
      first: 'ready',
    });
    expect(liveDots(live({ wheelFree: true, firstTopUp: 2 }), { ...ALL_OPEN, wheel: false })).toEqual({
      shop: false,
      pass: false,
      events: false,
      first: 'hide',
    });
  });

  it('the offer on screen is a timer chip (prototype `renderTrow`)', () => {
    const c = city();
    const chips = timerChips(c, 4, { id: 'coal', until: NOW + 65_000 });
    expect(chips.at(-1)).toMatchObject({ key: 'offer', cls: 'offer', time: '1:05' });
    expect(chips.at(-1)!.label).toContain(t('shop.offer.coal'));
    expect(timerChips(c, 4, { id: 'coal', until: NOW - 1 }).some((x) => x.key === 'offer')).toBe(false);
  });
});

// ------------------------------------------------------------------ local play

describe('LocalShopPort', () => {
  it('cannot buy: the shop shows the catalogue and a purchase toasts why', async () => {
    const toasts: string[] = [];
    const c = new City(4242, { ...nullPresenter(), toast: (h) => void toasts.push(h) }, 'production');
    c.now = () => NOW;
    const port: ShopPort = new LocalShopPort(c);
    expect(port.buyBlock).toBe('offline');
    expect(port.offer()).toBeNull();
    const body = await port.shop();
    expect(body!.products).toHaveLength(PRODUCTS.length);
    const gems = c.gems;
    expect(await port.buy('gems500')).toBeNull();
    expect(c.gems).toBe(gems);
    expect(toasts).toContain(t('shop.needOnline'));
    port.trigger('fire_out');
    expect(c.live.offer).toBeNull();
    expect(localShopBody(c).firstTopUp).toBe(0);
  });

  it('Frost Pass on the shared rules: a blizzard survived reaches tier 1, its reward is claimed once', async () => {
    let saved = 0;
    const c = city();
    const port = new LocalShopPort(c, () => void saved++);
    expect(c.live.passClaimable).toBe(0);
    c.st.storms += 1;
    port.tick();
    expect(c.live.passXp).toBe(120);
    expect(c.live.passClaimable).toBe(1);
    const before = { w: c.wood, c: c.coal, g: c.gems, t: c.tomes };
    const r = await port.claimPass('free', 0);
    expect(r!.reward).toEqual(PASS.free[0]);
    const got = PASS.free[0] as Reward;
    expect(c.wood - before.w + (c.coal - before.c) + (c.gems - before.g) + (c.tomes - before.t)).toBe(
      (got.w ?? 0) + (got.c ?? 0) + (got.g ?? 0) + (got.t ?? 0),
    );
    expect(r!.view.free[0]!.claimed).toBe(true);
    expect(c.live.passClaimable).toBe(0);
    expect(saved).toBe(1);
    // twice, a locked tier, the premium track: refused
    expect(await port.claimPass('free', 0)).toBeNull();
    expect(await port.claimPass('free', 5)).toBeNull();
    expect(await port.claimPass('prem', 0)).toBeNull();
  });

  it('a test build buys everything free on the shared rules, saved on this device only', async () => {
    let saved = 0;
    const c = new City(4242, { ...nullPresenter(), toast: () => undefined }, 'production');
    c.now = () => NOW;
    const port = new LocalShopPort(c, () => void saved++, true);
    expect(port.buyBlock).toBeNull();
    expect(port.testStore).toBe(true);
    const gems = c.gems;
    // the Welcome Pack: items, the perk, VIP points, the First Top-Up Gift unlocked
    const r = await port.buy('starter');
    expect(r).toMatchObject({ product: 'starter', reward: { g: 1000 }, vipPts: 399, vip: 2, firstTopUp: 1 });
    expect(c.gems).toBe(gems + 1000);
    expect(c.starter).toBe(true);
    expect(c.live.firstTopUp).toBe(1);
    expect(saved).toBe(1);
    expect(localShopBody(c).products.find((p) => p.id === 'starter')!.owned).toBe(true);
    // bought again: gems instead
    expect((await port.buy('starter'))!.duplicateGems).toBe(Math.round(399 * SHOP.duplicateGemsPerCent));
    // a legendary bundle: worn, boosts in the bag; the fund and the deal; the Pass
    expect(await port.buy('bundle.winterking')).toMatchObject({ skin: 'winterking', boosts: { banner: 2 } });
    expect(c.army.skin).toBe('winterking');
    expect(c.army.items.bulwark).toBe(2);
    await port.buy('fund');
    expect(localShopBody(c).fund.on).toBe(true);
    await port.buy('daily');
    expect(localShopBody(c).products.find((p) => p.id === 'daily')!.owned).toBe(true);
    await port.buy('pass');
    expect((await port.pass())!.premium).toBe(true);
    // the gift: outfit and pet, once
    const g = await port.claimFirstTopUp();
    expect(g).toMatchObject({ skin: 'ember', pet: 'hound' });
    expect(c.army.skins).toContain('ember');
    expect(c.army.pets.hound).toMatchObject({ lv: 1 });
    expect(c.live.firstTopUp).toBe(2);
    expect(await port.claimFirstTopUp()).toBeNull();
    // offers show, paced, and leave the screen once bought
    port.trigger('fire_out');
    expect(port.offer()).toMatchObject({ id: 'coal' });
    await port.buy('offer.coal');
    expect(port.offer()).toBeNull();
    // all of it survives a save and a load
    const back = restore(
      JSON.parse(JSON.stringify(snapshot(c))) as ReturnType<typeof snapshot>,
      nullPresenter(),
    ).city;
    expect([back.vipPts, back.starter, back.passPrem, back.lfirst]).toEqual([c.vipPts, true, true, 2]);
    expect(back.llive!.fund.on).toBe(true);
    expect(back.army.skins).toContain('winterking');
    // a normal local build still refuses
    const plain = new LocalShopPort(city());
    expect(await plain.buy('gems500')).toBeNull();
    expect(await plain.claimFirstTopUp()).toBeNull();
  });

  it('M10: the Growth Fund locally: refused until bought, then a milestone pays once; old saves load', async () => {
    const toasts: string[] = [];
    const c = new City(4242, { ...nullPresenter(), toast: (h) => void toasts.push(h) }, 'production');
    c.now = () => NOW;
    const port = new LocalShopPort(c);
    expect(await port.claimFund(0)).toBeNull();
    expect(toasts).toContain(t('net.error.fund_locked'));
    expect(localShopBody(c).fund).toEqual({ on: false, got: [], furnaceLvl: c.furnace.lvl });
    // a fund granted (online it comes with the purchase) and a furnace at Lv.3
    c.llive!.fund.on = true;
    c.furnace.lvl = 3;
    port.tick();
    expect(c.live.fundClaimable).toBe(1);
    const g0 = c.gems;
    const r = await port.claimFund(0);
    expect(r).toEqual({ reward: { g: 300 }, view: { on: true, got: [0], furnaceLvl: 3 } });
    expect(c.gems).toBe(g0 + 300);
    expect(c.live.fundClaimable).toBe(0);
    expect(await port.claimFund(0)).toBeNull();
    expect(await port.claimFund(1)).toBeNull();
    expect(toasts).toContain(t('net.error.fund_lv_locked'));
    // a save from before M10 (no deal, no fund) loads with both off
    const snap = JSON.parse(JSON.stringify(snapshot(c))) as ReturnType<typeof snapshot>;
    const raw = snap.llive as unknown as Record<string, unknown>;
    delete raw.fund;
    delete raw.deal;
    const back = restore(snap, nullPresenter()).city;
    expect(back.llive).toMatchObject({ deal: false, fund: { on: false, got: [] } });
    expect(localShopBody(back).fund.on).toBe(false);
  });

  it('the wheel rolls on the city seed and the day: the same city spins the same segment', async () => {
    const spin = async (seed: number) => {
      const c = city(seed);
      const p = new LocalShopPort(c);
      const w = await p.wheel();
      expect(w!.free).toBe(true);
      const r = await p.spin();
      return { i: r!.i, cost: r!.cost, free: (await p.wheel())!.free, c };
    };
    const a = await spin(77);
    const b = await spin(77);
    expect(a.i).toBe(b.i);
    expect(a.cost).toBe(0);
    expect(a.free).toBe(false);
    const seen = new Set<number>();
    for (let s = 1; s < 40; s++) seen.add((await spin(s)).i);
    expect(seen.size).toBeGreaterThan(3);
    // a paid spin needs the gems
    a.c.gems = 10;
    expect(await new LocalShopPort(a.c).spin()).toBeNull();
    a.c.gems = 100;
    const paid = await new LocalShopPort(a.c).spin();
    expect(paid!.cost).toBe(WHEEL.cost);
    expect(a.c.gems).toBeLessThanOrEqual(100 - WHEEL.cost + 500);
  });

  it('the festival spends tokens and keeps the weekly limit', async () => {
    const c = city();
    const p = new LocalShopPort(c);
    c.tokens = 100;
    const pf = c.petFood;
    const r = await p.festivalBuy('pf');
    expect(r!.reward).toEqual({ pf: 10 });
    expect(c.tokens).toBe(40);
    expect(c.petFood).toBe(pf + 10);
    expect(r!.view.items.find((x) => x.id === 'pf')!.bought).toBe(1);
    expect(await p.festivalBuy('pf')).toBeNull();
  });

  it('the hall has no state board in local play', async () => {
    const b = await new LocalShopPort(city()).hall();
    expect(b!.top).toEqual([]);
    expect(b!.me).toBeNull();
    expect(b!.milestones).toHaveLength(HALL.milestones.length);
  });

  it('the local live data travels with the save', () => {
    const c = city();
    const p = new LocalShopPort(c);
    c.st.storms += 2;
    p.tick();
    const snap = snapshot(c);
    expect(snap.llive).toBeTruthy();
    const d = restore(JSON.parse(JSON.stringify(snap)) as typeof snap, nullPresenter()).city;
    expect(d.llive).toEqual(c.llive);
    expect(d.llive).not.toBe(c.llive);
  });
});

// ------------------------------------------------------------------ online

interface Call {
  path: string;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
}
type Answer = { status?: number; body: unknown };

function harness(route: (c: Call, state: () => SyncPayload) => Answer | null = () => null) {
  const calls: Call[] = [];
  const toasts: string[] = [];
  const presenter: Presenter = { ...nullPresenter(), toast: (h) => void toasts.push(h) };
  const serverCity = new City(4242, nullPresenter(), 'production');
  const T = { now: NOW };
  serverCity.now = () => T.now;
  const srv = { live: live({ wheelFree: true }), monthlyUntil: null as number | null };
  const state = (): SyncPayload => {
    const s = payloadOf(serverCity, T.now);
    s.live = structuredClone(srv.live);
    s.perks.monthlyUntil = srv.monthlyUntil;
    return s;
  };
  const api = new ApiClient({
    baseUrl: 'http://api.test',
    store: memoryStore(),
    now: () => T.now,
    fetch: (async (url: string, init: RequestInit) => {
      const c: Call = {
        path: url.replace('http://api.test', ''),
        body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
        headers: (init.headers ?? {}) as Record<string, string>,
      };
      calls.push(c);
      let r: Answer;
      if (c.path === '/auth/guest')
        r = { body: { playerId: 'p1', isNew: false, accessToken: 'a', refreshToken: 'r', expiresIn: 900 } };
      else if (c.path === '/me/sync') r = { body: state() };
      else r = route(c, state) ?? { body: { result: null, state: state() } };
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
    }) as unknown as typeof fetch,
  });
  const session = new ServerSession(api, {
    ws: null,
    setTimeout: () => undefined,
    setInterval: () => undefined,
  });
  return { calls, toasts, presenter, serverCity, session, T, srv, state };
}

const keyOf = (c: Call | undefined): string | undefined => c?.headers['idempotency-key']?.split(':')[0];

const purchase = (o: Partial<PurchaseResultBody> = {}): PurchaseResultBody => ({
  product: 'gems500',
  reward: { g: 500 },
  duplicateGems: 0,
  vipPts: 299,
  vip: 1,
  firstTopUp: 1,
  replay: false,
  ...o,
});

/** A store whose transaction records when it was finished, relative to the server's answer. */
class SpyStore implements IapStore {
  readonly kind = 'native';
  readonly platform = 'google';
  onPending: ((r: IapReceipt) => void) | null = null;
  inited: { skus: string[]; player: string } | null = null;
  finished: string[] = [];
  constructor(private readonly log: string[]) {}
  init(products: readonly { sku: string }[], playerId: string): Promise<void> {
    this.inited = { skus: products.map((p) => p.sku), player: playerId };
    return Promise.resolve();
  }
  price(sku: string): string | null {
    return sku === storeIdOf('gems500') ? 'US$0.99' : null;
  }
  purchase(sku: string) {
    return Promise.resolve({
      platform: 'google' as const,
      sku,
      receipt: 'tok-' + sku,
      finish: () => {
        this.log.push('finish');
        this.finished.push(sku);
        return Promise.resolve();
      },
    });
  }
  restore(): Promise<void> {
    return Promise.resolve();
  }
}

describe('ServerShopPort', () => {
  it('reads the live block and the Monthly Card from the sync', async () => {
    const h = harness();
    h.srv.live = live({
      firstTopUp: 1,
      passXp: 340,
      passClaimable: 3,
      offer: { id: 'storm', until: NOW + 60_000 },
    });
    h.srv.monthlyUntil = NOW + 5 * DAY;
    const { city: c } = await h.session.open(h.presenter);
    expect(c.live).toEqual(h.srv.live);
    expect(c.live.offer).not.toBe(h.srv.live.offer);
    expect(c.monthlyUntil).toBe(NOW + 5 * DAY);
    expect(c.monthly).toBe(true);
    const s = h.state();
    s.live = live({ firstTopUp: 2 });
    applyServerState(c, s);
    expect(c.live.firstTopUp).toBe(2);
    expect(c.live.offer).toBeNull();
  });

  it('a test-store purchase: the receipt goes to /iap/validate, the grant is adopted, then finished', async () => {
    const h = harness((c, state) => {
      if (c.path !== '/iap/validate') return null;
      h.serverCity.gems += 160;
      return { body: { result: purchase(), state: state() } };
    });
    const { city: c } = await h.session.open(h.presenter);
    const store = new TestStore();
    const port = h.session.shopPort(c, store, null);
    expect(port.buyBlock).toBeNull();
    expect(port.testStore).toBe(true);
    const gems = c.gems;
    c.gems += 1000; // nothing is granted on the client
    const r = await port.buy('gems500');
    expect(r).toMatchObject({ product: 'gems500', vipPts: 299 });
    const call = h.calls.find((x) => x.path === '/iap/validate')!;
    expect(call.body).toMatchObject({ platform: 'apple', sku: 'thawline.gems500' });
    expect(String(call.body!.receipt)).toMatch(/^test:[\w.-]{1,64}$/);
    expect(store.finished).toEqual([call.body!.receipt]);
    expect(c.gems).toBe(gems + 160);
    expect(port.busy).toBe(false);
  });

  it('the native store gets the products and the player; finish only after the server granted', async () => {
    const log: string[] = [];
    const h = harness((c, state) => {
      if (c.path !== '/iap/validate') return null;
      log.push('validate');
      return { body: { result: purchase({ product: 'gems1000' }), state: state() } };
    });
    const { city: c } = await h.session.open(h.presenter);
    const store = new SpyStore(log);
    const port = h.session.shopPort(c, store, null);
    expect(store.inited!.player).toBe('p1');
    expect(store.inited!.skus).toEqual(storeProducts().map((p) => p.sku));
    expect(storeProducts().find((p) => p.sku === 'thawline.starter')!.consumable).toBe(false);
    expect(storeProducts().find((p) => p.sku === 'thawline.offer_coal')!.consumable).toBe(true);
    expect(port.price('gems500')).toBe('US$0.99');
    expect(port.canRestore).toBe(true);
    await port.buy('gems1000');
    expect(log).toEqual(['validate', 'finish']);
    expect(h.calls.find((x) => x.path === '/iap/validate')!.body).toEqual({
      platform: 'google',
      sku: 'thawline.gems1000',
      receipt: 'tok-thawline.gems1000',
    });
  });

  it('a receipt the server can never grant is finished; a network failure keeps it open', async () => {
    let code = 'receipt_invalid';
    const h = harness((c) => (c.path === '/iap/validate' ? { status: 400, body: { error: code } } : null));
    const { city: c } = await h.session.open(h.presenter);
    const log: string[] = [];
    const store = new SpyStore(log);
    const port = h.session.shopPort(c, store, null);
    expect(await port.buy('coal')).toBeNull();
    expect(store.finished).toEqual(['thawline.coal']);
    expect(h.toasts).toContain(t('net.error.receipt_invalid'));
    code = 'receipt_pending';
    expect(await port.buy('coal')).toBeNull();
    expect(store.finished).toEqual(['thawline.coal']);
  });

  it('a purchase found later (pending, restored) is validated and announced once', async () => {
    const h = harness((c, state) =>
      c.path === '/iap/validate'
        ? { body: { result: purchase({ product: 'offer.coal', vipPts: 150 }), state: state() } }
        : null,
    );
    const { city: c } = await h.session.open(h.presenter);
    const store = new SpyStore([]);
    h.session.shopPort(c, store, null);
    store.onPending!({
      platform: 'google',
      sku: 'thawline.offer_coal',
      receipt: 'late',
      finish: () => Promise.resolve(),
    });
    await h.session.idle();
    await new Promise((r) => setTimeout(r, 0));
    expect(h.calls.some((x) => x.path === '/iap/validate' && x.body!.receipt === 'late')).toBe(true);
    expect(h.toasts.some((x) => x.includes(t('shop.offer.coal')) && x.includes('+150'))).toBe(true);
  });

  it('without a store (the web) buying is off and nothing is sent', async () => {
    const h = harness();
    const { city: c } = await h.session.open(h.presenter);
    const port = h.session.shopPort(c, new NoStore(), null);
    expect(port.buyBlock).toBe('app');
    expect(await port.buy('gems500')).toBeNull();
    expect(h.toasts).toContain(t('shop.needApp'));
    expect(h.calls.some((x) => x.path === '/iap/validate')).toBe(false);
  });

  it('claims, buys and spins carry Idempotency-Keys; the first top-up claim too', async () => {
    const view = (p: string) =>
      p === '/pass/claim'
        ? passBody()
        : p === '/hall/claim'
          ? ({ milestones: [] } as unknown as HallBody)
          : ({ items: [] } as unknown as FestivalBody);
    const h = harness((c, state) => {
      if (c.path === '/wheel/spin')
        return {
          body: {
            result: { i: 3, reward: { tok: 30 }, cost: 0, wheel: wheelBody({ free: false }) },
            state: state(),
          },
        };
      if (c.path === '/firsttopup/claim')
        return { body: { result: { reward: { g: 500 }, skin: 'ember', pet: 'hound' }, state: state() } };
      if (['/pass/claim', '/hall/claim', '/festival/buy'].includes(c.path))
        return { body: { result: { reward: { g: 1 }, view: view(c.path) }, state: state() } };
      return null;
    });
    const { city: c } = await h.session.open(h.presenter);
    const port = h.session.shopPort(c, new NoStore(), null);
    expect((await port.claimPass('free', 1))!.view.tier).toBe(2);
    await port.claimHall(0);
    await port.festivalBuy('pf');
    expect((await port.spin())!.i).toBe(3);
    expect((await port.claimFirstTopUp())!.skin).toBe('ember');
    const byPath = (p: string) => h.calls.find((x) => x.path === p);
    expect(byPath('/pass/claim')!.body).toEqual({ track: 'free', i: 1 });
    expect(byPath('/hall/claim')!.body).toEqual({ i: 0 });
    expect(byPath('/festival/buy')!.body).toEqual({ id: 'pf' });
    expect(keyOf(byPath('/pass/claim'))).toBe('pass');
    expect(keyOf(byPath('/hall/claim'))).toBe('hall');
    expect(keyOf(byPath('/festival/buy'))).toBe('festival');
    expect(keyOf(byPath('/wheel/spin'))).toBe('wheel');
    expect(keyOf(byPath('/firsttopup/claim'))).toBe('firsttopup');
  });

  it('a refused claim toasts the server reason; event_closed closes that event here', async () => {
    const h = harness((c) =>
      c.path === '/wheel/spin' ? { status: 403, body: { error: 'event_closed' } } : null,
    );
    const { city: c } = await h.session.open(h.presenter);
    const port = h.session.shopPort(c, new NoStore(), null);
    expect(port.config.wheel).toBe(true);
    expect(await port.spin()).toBeNull();
    await h.session.idle();
    expect(h.toasts).toContain(t('net.error.event_closed'));
    expect(port.config.wheel).toBe(false);
  });

  it('/live/config switches and the motd; a failed read keeps everything open', async () => {
    let cfg: Answer = {
      body: { offers: false, wheel: true, festival: false, hall: true, motd: 'Double XP!' },
    };
    const h = harness((c) => (c.path === '/live/config' ? cfg : null));
    const { city: c } = await h.session.open(h.presenter);
    const port = h.session.shopPort(c, new NoStore(), null);
    const r = await port.loadConfig();
    expect(r).toEqual({ offers: false, wheel: true, festival: false, hall: true, motd: 'Double XP!' });
    // cached for a minute
    cfg = { status: 500, body: { error: 'internal' } };
    await port.loadConfig();
    expect(h.calls.filter((x) => x.path === '/live/config')).toHaveLength(1);
    expect(port.config.festival).toBe(false);
    // offers switched off: none on screen, none reported
    c.live = { ...c.live, offer: { id: 'coal', until: NOW + 60_000 } };
    expect(port.offer()).toBeNull();
    port.trigger('fire_out');
    expect(h.calls.some((x) => x.path === '/offers/trigger')).toBe(false);
  });

  it('offer moments go to /offers/trigger (paced); the shown offer appears, and goes once bought', async () => {
    const h = harness((c, state) => {
      if (c.path === '/offers/trigger')
        return { body: { result: { offer: { id: 'gems', until: h.T.now + 90_000 } }, state: state() } };
      if (c.path === '/iap/validate')
        return { body: { result: purchase({ product: 'offer.gems' }), state: state() } };
      return null;
    });
    const { city: c } = await h.session.open(h.presenter);
    const tracked: string[] = [];
    const a = new Analytics((b) => {
      tracked.push(...b.events.map((e) => e.name));
      return Promise.resolve();
    });
    const port = h.session.shopPort(c, new TestStore(), a);
    port.trigger('not_enough_gems');
    port.trigger('not_enough_gems');
    await new Promise((r) => setTimeout(r, 0));
    const sent = h.calls.filter((x) => x.path === '/offers/trigger');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({ trigger: 'not_enough_gems' });
    expect(keyOf(sent[0])).toBeUndefined();
    expect(port.offer()).toEqual({ id: 'gems', until: NOW + 90_000 });
    // an offer on screen: other moments are not reported
    port.trigger('fire_out');
    expect(h.calls.filter((x) => x.path === '/offers/trigger')).toHaveLength(1);
    await port.buy('offer.gems');
    expect(port.offer()).toBeNull();
    a.flush();
    expect(tracked).toEqual(expect.arrayContaining(['offer_shown', 'purchase_start']));
    // the offer is over
    h.T.now += 90_000;
    c.live = { ...c.live, offer: { id: 'gems', until: NOW + 90_000 } };
    expect(port.offer()).toBeNull();
  });

  it('the session reports a refusal for gems or builders as an offer moment', async () => {
    const h = harness((c) =>
      c.path === '/shield/activate' ? { status: 409, body: { error: 'not_enough_gems' } } : null,
    );
    const { city: c } = await h.session.open(h.presenter);
    const moments: string[] = [];
    c.onOffer = (m) => void moments.push(m);
    await h.session.request('/shield/activate', {}, 'shield:x').catch(() => undefined);
    await h.session.idle();
    expect(moments).toEqual(['not_enough_gems']);
  });
});

// ------------------------------------------------------------------ analytics

describe('Analytics', () => {
  it('sends batches of at most 50, drops failed ones and sanitizes props', async () => {
    const sent: AnalyticsBatchBody[] = [];
    let fail = false;
    const a = new Analytics(
      (b) => {
        sent.push(b);
        return fail ? Promise.reject(new Error('offline')) : Promise.resolve();
      },
      { now: () => NOW },
    );
    for (let i = 0; i < 120; i++) a.track('screen_view', { screen: 'x'.repeat(300), i });
    // 50 and 100 flushed on their own; 20 wait
    expect(sent.map((b) => b.events.length)).toEqual([50, 50]);
    expect(a.pending).toBe(20);
    a.flush();
    expect(sent.map((b) => b.events.length)).toEqual([50, 50, 20]);
    expect(sent[0]!.events[0]).toEqual({
      name: 'screen_view',
      at: NOW,
      props: { screen: 'x'.repeat(100), i: 0 },
    });
    fail = true;
    a.track('error');
    a.flush();
    await new Promise((r) => setTimeout(r, 0));
    expect(a.pending).toBe(0);
  });

  it('local play sends nothing; the page hiding flushes with session_end', () => {
    const none = new Analytics(null);
    none.track('shop_open');
    expect(none.enabled).toBe(false);
    expect(none.pending).toBe(0);

    const sent: string[] = [];
    let T = NOW;
    const a = new Analytics(
      (b) => {
        sent.push(...b.events.map((e) => e.name));
        return Promise.resolve();
      },
      { now: () => T },
    );
    const listeners: (() => void)[] = [];
    const doc = { hidden: false, addEventListener: (_: string, f: () => void) => void listeners.push(f) };
    let tick: (() => void) | null = null;
    a.attach((f) => (tick = f), doc as unknown as Pick<Document, 'addEventListener' | 'hidden'>);
    a.track('shop_open');
    tick!();
    expect(sent).toEqual(['shop_open']);
    doc.hidden = true;
    listeners[0]!();
    expect(sent).toEqual(['shop_open', 'session_end']);
    T += 90_000;
    doc.hidden = false;
    listeners[0]!();
    expect(a.pending).toBe(1);
  });
});

// ------------------------------------------------------------------ push

function fakeTransport(token: string | null, perm: 'granted' | 'denied' | 'prompt' = 'prompt') {
  const st = { asked: 0, perm };
  const tr: PushTransport = {
    platform: 'android',
    permission: () => Promise.resolve(st.perm),
    register: () => {
      st.asked++;
      st.perm = token ? 'granted' : 'denied';
      return Promise.resolve(token);
    },
    onOpen: () => undefined,
  };
  return { tr, st };
}

describe('PushService', () => {
  it('asks once after the tutorial, registers the token with zone, locale and switches', async () => {
    const posts: [string, unknown][] = [];
    const store = memoryStore();
    const { tr, st } = fakeTransport('tok-1');
    const p = new PushService({
      post: (path, body) => {
        posts.push([path, body]);
        return Promise.resolve({});
      },
      transport: tr,
      store,
      tzOffsetMin: () => 420,
      locale: () => 'id-ID-x-long-tag',
    });
    expect(p.available).toBe(true);
    expect(p.prefs()).toEqual({ off: [], quiet: true });
    await p.resume();
    expect(st.asked).toBe(0);
    await p.afterTutorial();
    await p.afterTutorial();
    expect(st.asked).toBe(1);
    expect(p.registered).toBe(true);
    expect(posts).toEqual([
      [
        '/push/register',
        { platform: 'android', token: 'tok-1', tzOffsetMin: 420, locale: 'id-ID-x-', off: [], quiet: true },
      ],
    ]);
    await p.set('storm', false);
    await p.set('quiet', false);
    expect(p.prefs()).toEqual({ off: ['storm'], quiet: false });
    expect(posts.at(-1)![1]).toMatchObject({ off: ['storm'], quiet: false });
    await p.set('storm', true);
    expect(p.prefs().off).toEqual([]);
    await p.unregister();
    expect(posts.at(-1)).toEqual(['/push/unregister', { token: 'tok-1' }]);
    expect(p.registered).toBe(false);
  });

  it('a refused permission is remembered; the web has no pushes but keeps the switches', async () => {
    const { tr } = fakeTransport(null);
    const p = new PushService({ post: () => Promise.resolve({}), transport: tr, store: memoryStore() });
    await p.afterTutorial();
    expect(p.blocked).toBe(true);
    expect(p.registered).toBe(false);
    const web = new PushService({ post: null, transport: null, store: memoryStore() });
    expect(web.available).toBe(false);
    await web.afterTutorial();
    await web.set('raid', false);
    expect(web.prefs().off).toEqual(['raid']);
  });
});

describe('sign-out', () => {
  it('unregisters the push token while still signed in, then forgets the session', async () => {
    const h = harness();
    await h.session.open(h.presenter);
    const { tr } = fakeTransport('tok-9');
    const push = new PushService({
      post: (path, body) => h.session.api.post(path, body),
      transport: tr,
      store: memoryStore(),
    });
    await push.afterTutorial();
    expect(h.calls.at(-1)!.path).toBe('/push/register');
    await h.session.signOut(() => push.unregister());
    const un = h.calls.at(-1)!;
    expect(un.path).toBe('/push/unregister');
    expect(un.body).toEqual({ token: 'tok-9' });
    expect(un.headers.authorization).toBe('Bearer a');
    expect(h.session.api.playerId).toBeNull();
    expect(h.session.api.accessToken).toBeNull();
  });
});

describe('store account ids', () => {
  it('Play gets the SHA-256 hex of the player id (the server checks the same)', async () => {
    const id = '0b6f1f7e-7c1a-4a51-9d0e-6f3d2b1a9c88';
    expect(await sha256Hex(id)).toBe(createHash('sha256').update(id).digest('hex'));
  });
});
