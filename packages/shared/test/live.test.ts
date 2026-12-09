import { describe, expect, it } from 'vitest';
import {
  DEMO_PACING,
  FESTIVAL,
  FUND,
  GAME_DATA,
  HALL,
  PASS,
  PRODUCTION_PACING,
  GEM_PACK_IDS,
  PRODUCTS,
  SHOP,
  WHEEL,
  fundTotal,
  productOf,
  productOfStoreId,
  storeIdOf,
  type Counters,
} from '@thawline/content';
import {
  LiveError,
  activeOffer,
  applyPurchase,
  claimFirstTopUp,
  claimFund,
  claimHall,
  claimPass,
  dayOf,
  festBuy,
  fundClaimable,
  hallPoints,
  hallTheme,
  liveOf,
  mulberry32,
  newLive,
  passSeasonEnd,
  passSeasonOf,
  passTier,
  passXp,
  rollLive,
  score,
  triggerOffer,
  vipLevel,
  vipPtsOf,
  weekEndAt,
  weekOf,
  wheelOdds,
  wheelSpin,
  zeroCounters,
  type PerkState,
} from '../src';

const T0 = Date.UTC(2026, 11, 1, 10); // a Tuesday
const DAY = 86_400_000;
const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    if (e instanceof LiveError) return e.code;
    throw e;
  }
  return 'ok';
};
const C = (over: Partial<Counters> = {}): Counters => ({ ...zeroCounters(), ...over });

describe('periods', () => {
  it('weeks start on Monday 00:00 UTC', () => {
    const w = weekOf(T0);
    const end = weekEndAt(w);
    expect(new Date(end).getUTCDay()).toBe(1);
    expect(new Date(end).toISOString().slice(11, 19)).toBe('00:00:00');
    expect(weekOf(end - 1)).toBe(w);
    expect(weekOf(end)).toBe(w + 1);
  });
  it('pass seasons last 28 days from 2026-01-05', () => {
    expect(passSeasonOf(PASS.epochMs)).toBe(0);
    expect(passSeasonOf(PASS.epochMs + 28 * DAY - 1)).toBe(0);
    expect(passSeasonOf(PASS.epochMs + 28 * DAY)).toBe(1);
    expect(passSeasonEnd(0)).toBe(PASS.epochMs + 28 * DAY);
    expect(passSeasonEnd(passSeasonOf(T0))).toBeGreaterThan(T0);
  });
});

describe('scores', () => {
  it('count from the base, per-n terms round down, unseen counters start now', () => {
    expect(score([{ c: 'chop', w: 2 }], C({ chop: 15 }), { chop: 10 })).toBe(10);
    expect(score([{ c: 'gath', w: 1, per: 10 }], C({ gath: 129 }), { gath: 100 })).toBe(2);
    expect(score([{ c: 'heal', w: 1 }], C({ heal: 500 }), {})).toBe(0);
    expect(score([{ c: 'chop', w: 2 }], C({ chop: 5 }), { chop: 10 })).toBe(0);
  });

  it('the Hall theme rotates daily like the prototype and scores its terms', () => {
    const d = Math.floor(T0 / DAY);
    expect(hallTheme(T0).id).toBe(HALL.themes[d % 5]!.id);
    expect(hallTheme(T0 + DAY).id).toBe(HALL.themes[(d + 1) % 5]!.id);
    // prototype HOC formulas, one per theme
    const L = newLive(T0, C());
    const cur = C({
      build: 2,
      res: 1,
      train: 10,
      heal: 4,
      beast: 1,
      kills: 3,
      gath: 55,
      chop: 2,
      mine: 1,
      hero: 1,
      fish: 2,
      speed: 1,
    });
    const want: Record<string, number> = {
      builder: 2 * 300 + 400,
      drills: 30 + 4,
      hunt: 120 + 45,
      provider: 5 + 4 + 3,
      heroes: 150 + 80 + 60,
    };
    for (let i = 0; i < 5; i++) {
      const now = T0 + i * DAY;
      L.day = dayOf(now);
      expect(hallPoints(L, now, cur)).toBe(want[hallTheme(now).id]);
    }
  });
});

describe('live data', () => {
  it('rolls days, weeks and seasons over from the counters before the request', () => {
    const L = newLive(T0, C({ chop: 5 }));
    L.hall = [0];
    L.wheelFree = true;
    L.wheelPaid = 3;
    L.fest = { pf: 2 };
    expect(rollLive(L, T0 + 3600_000, C({ chop: 9 }))).toBe(false);
    expect(L.base.chop).toBe(5);
    // next day, same week (Tuesday → Wednesday)
    expect(rollLive(L, T0 + DAY, C({ chop: 9 }))).toBe(true);
    expect(L).toMatchObject({ base: { chop: 9 }, hall: [], wheelFree: false, wheelPaid: 0, fest: { pf: 2 } });
    // next Monday
    rollLive(L, weekEndAt(weekOf(T0)), C({ chop: 9 }));
    expect(L.fest).toEqual({});
    // next pass season: XP, claims and premium reset
    L.pass.premium = true;
    L.pass.free = [0];
    const next = passSeasonEnd(L.pass.season);
    rollLive(L, next, C({ chop: 9, res: 4 }));
    expect(L.pass).toMatchObject({ season: passSeasonOf(next), free: [], prem: [], premium: false });
    expect(L.pass.base.res).toBe(4);
  });

  it('reads older or missing JSON', () => {
    expect(liveOf(null, T0, C()).day).toBe(dayOf(T0));
    const L = liveOf({ day: '2026-11-30', hall: [1] }, T0, C());
    expect(L.hall).toEqual([1]);
    expect(L.pass.season).toBe(passSeasonOf(T0));
  });
});

describe('Hall of Chiefs', () => {
  it('claims milestones once, only when reached', () => {
    // a City Builder day
    let now = T0;
    while (hallTheme(now).id !== 'builder') now += DAY;
    const L = newLive(now, C());
    expect(code(() => claimHall(L, now, C({ build: 0 }), 0))).toBe('milestone_locked');
    const cur = C({ build: 1 }); // 300 points
    expect(claimHall(L, now, cur, 0)).toEqual(GAME_DATA.hallOfChiefs.milestones[0]!.reward);
    expect(code(() => claimHall(L, now, cur, 0))).toBe('already_claimed');
    expect(code(() => claimHall(L, now, cur, 1))).toBe('milestone_locked');
    expect(code(() => claimHall(L, now, cur, 9))).toBe('bad_request');
  });
});

describe('Frost Pass', () => {
  it('earns XP from counters, unlocks tiers of 100 and gates the premium track', () => {
    const L = newLive(T0, C());
    const cur = C({ storm: 1, res: 3, train: 25 }); // 120 + 90 + 2
    expect(passXp(L, cur)).toBe(212);
    expect(passTier(212)).toBe(2);
    expect(passTier(1e9)).toBe(PASS.tiers);
    expect(claimPass(L, cur, 'free', 1)).toEqual(PASS.free[1]);
    expect(code(() => claimPass(L, cur, 'free', 1))).toBe('already_claimed');
    expect(code(() => claimPass(L, cur, 'free', 2))).toBe('pass_tier_locked');
    expect(code(() => claimPass(L, cur, 'prem', 0))).toBe('premium_required');
    L.pass.premium = true;
    expect(claimPass(L, cur, 'prem', 0)).toEqual(PASS.premium[0]);
  });
});

describe('Frost Festival', () => {
  it('sells within the weekly limit for tokens, the outfit once', () => {
    const L = newLive(T0, C());
    const bt = FESTIVAL.items.find((f) => f.id === 'bt')!;
    for (let i = 0; i < bt.limit; i++) expect(festBuy(L, 1e6, [], 'bt').cost).toBe(bt.cost);
    expect(code(() => festBuy(L, 1e6, [], 'bt'))).toBe('sold_out');
    expect(code(() => festBuy(L, 10, [], 'pf'))).toBe('not_enough_tokens');
    expect(festBuy(L, 1e6, [], 'sk')).toMatchObject({ skin: 'aurora', reward: null });
    expect(code(() => festBuy(L, 1e6, ['aurora'], 'sk'))).toBe('already_owned');
    expect(code(() => festBuy(L, 1e6, [], 'nope'))).toBe('bad_request');
  });
});

describe('Lucky Wheel', () => {
  it('odds come from the GAME_DATA weights and add up to 1', () => {
    const o = wheelOdds();
    expect(o.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 10);
    expect(o[7]).toBeCloseTo(1 / 100, 10); // the 500-gem jackpot
  });
  it('one free spin a day, then paid spins up to the cap', () => {
    const L = newLive(T0, C());
    const rng = mulberry32(7);
    expect(wheelSpin(L, 0, rng).cost).toBe(0);
    expect(code(() => wheelSpin(L, 49, rng))).toBe('not_enough_gems');
    for (let i = 0; i < WHEEL.paidPerDay; i++) expect(wheelSpin(L, 1e6, rng).cost).toBe(WHEEL.cost);
    expect(code(() => wheelSpin(L, 1e6, rng))).toBe('wheel_limit');
  });
  it('lands on segments in proportion to their weights', () => {
    const rng = mulberry32(42);
    const hits = new Array(WHEEL.segments.length).fill(0);
    for (let i = 0; i < 20000; i++) hits[wheelSpin(newLive(T0, C()), 0, rng).i]++;
    wheelOdds().forEach((p, i) => expect(Math.abs(hits[i] / 20000 - p)).toBeLessThan(0.015));
  });
});

describe('offers', () => {
  it('show one at a time, respect cooldowns and skip owned perks', () => {
    const P = DEMO_PACING;
    const L = newLive(T0, C());
    const o = triggerOffer(L, T0, 'fire_out', P, { builder2: false });
    expect(o).toEqual({ id: 'coal', until: T0 + 90_000 });
    expect(activeOffer(L, T0 + 1000, P)).toEqual(o);
    // another moment while one is up: nothing new
    expect(triggerOffer(L, T0 + 1000, 'storm_start', P, { builder2: false })).toBeNull();
    // gone after 90 s; the coal crate waits for its cooldown (240 s from when it showed)
    expect(activeOffer(L, T0 + 90_000, P)).toBeNull();
    expect(triggerOffer(L, T0 + 100_000, 'fire_out', P, { builder2: false })).toBeNull();
    expect(triggerOffer(L, T0 + 240_000, 'fire_out', P, { builder2: false })?.id).toBe('coal');
    expect(triggerOffer(newLive(T0, C()), T0, 'builders_busy', P, { builder2: true })).toBeNull();
    expect(PRODUCTION_PACING.offerCooldownSec).toBeGreaterThan(PRODUCTION_PACING.offerShowSec);
  });
});

describe('purchases', () => {
  const none: PerkState = {
    starter: false,
    builder2: false,
    passPrem: false,
    monthlyUntil: null,
    firstTopUp: 0,
    fund: false,
    deal: false,
    skins: ['frost'],
  };

  it('the catalog has every prototype pack and offer with store ids that round-trip', () => {
    const ids = PRODUCTS.map((p) => p.id);
    for (const k of Object.keys(GAME_DATA.economy.shopPacksIDR))
      if (!k.startsWith('gems')) expect(ids).toContain(k);
    for (const k of GEM_PACK_IDS) expect(ids).toContain(k);
    // every price is in US cents, and nothing costs less than $3.99
    for (const p of PRODUCTS) expect(p.cents).toBeGreaterThanOrEqual(399);
    expect(Math.min(...PRODUCTS.map((p) => p.cents))).toBe(399);
    // a bigger gem pack always gives more gems a dollar
    const rate = GEM_PACK_IDS.map((id) => productOf(id)!.reward.g! / productOf(id)!.cents);
    for (let i = 1; i < rate.length; i++) expect(rate[i]).toBeGreaterThan(rate[i - 1]!);
    for (const k of Object.keys(GAME_DATA.economy.offers)) expect(ids).toContain(`offer.${k}`);
    for (const p of PRODUCTS) expect(productOfStoreId(storeIdOf(p.id))).toBe(p);
    expect(storeIdOf('offer.coal')).toBe('thawline.offer_coal');
    expect(productOfStoreId('other.gems1000')).toBeUndefined();
  });

  it('grants items, perks and VIP points; the first purchase unlocks the gift', () => {
    const p = productOf('gems1000')!;
    const o = applyPurchase(p, none, T0, 'sera');
    expect(o).toMatchObject({ reward: { g: 1000 }, vipPts: 499, duplicateGems: 0 });
    expect(o.perks.firstTopUp).toBe(1);
    expect(vipPtsOf(productOf('starter')!)).toBe(399);
    expect(vipLevel(vipPtsOf(productOf('starter')!))).toBe(2);
    const s = applyPurchase(productOf('starter')!, none, T0, 'sera');
    expect(s.perks.starter).toBe(true);
    expect(applyPurchase(productOf('offer.builder')!, none, T0, 'sera').perks.builder2).toBe(true);
    expect(applyPurchase(productOf('pass')!, none, T0, 'sera').perks.passPrem).toBe(true);
  });

  it('turns banner shards into the banner hero and stacks the Monthly Card', () => {
    expect(applyPurchase(productOf('growth')!, none, T0, 'kael').reward).toEqual({
      t: 400,
      sh: { kael: 40 },
    });
    const m1 = applyPurchase(productOf('monthly')!, none, T0, 'sera');
    expect(m1.reward).toEqual({ g: 300 });
    expect(m1.perks.monthlyUntil).toBe(T0 + 30 * DAY);
    const m2 = applyPurchase(productOf('monthly')!, m1.perks, T0 + DAY, 'sera');
    expect(m2.perks.monthlyUntil).toBe(T0 + 60 * DAY);
  });

  it('a duplicate becomes gems at the gem-pack rate (never lost)', () => {
    const owned = { ...none, starter: true, firstTopUp: 2 as const };
    const o = applyPurchase(productOf('starter')!, owned, T0, 'sera');
    expect(o.duplicateGems).toBe(Math.round(399 * SHOP.duplicateGemsPerCent));
    expect(o.reward).toEqual({ g: o.duplicateGems });
    expect(o.perks.firstTopUp).toBe(2);
  });

  it('the first top-up gift is claimed once, after a purchase', () => {
    expect(code(() => claimFirstTopUp({ ...none }))).toBe('nothing_to_claim');
    const s = { ...none, firstTopUp: 1 as const };
    expect(claimFirstTopUp(s)).toEqual({ reward: GAME_DATA.economy.firstTopUp, skin: 'ember', pet: 'hound' });
    expect(s.firstTopUp).toBe(2);
    expect(code(() => claimFirstTopUp(s))).toBe('already_claimed');
  });

  it('M10: a legendary bundle gives its outfit and boosts; owning the outfit makes it gems', () => {
    const p = productOf('bundle.phoenix')!;
    expect(storeIdOf(p.id)).toBe('thawline.bundle_phoenix');
    expect(p.kind).toBe('once');
    const o = applyPurchase(p, none, T0, 'sera');
    expect(o).toMatchObject({ reward: { g: 1000 }, skin: 'phoenix', boosts: { fury: 5, banner: 2 } });
    expect(o.perks.skins).toEqual(['frost', 'phoenix']);
    const again = applyPurchase(p, o.perks, T0, 'sera');
    expect(again).toMatchObject({
      skin: null,
      boosts: {},
      duplicateGems: Math.round(999 * SHOP.duplicateGemsPerCent),
    });
    // the War Chest is a repeatable pack of boosts
    const w = productOf('warchest')!;
    expect(applyPurchase(w, none, T0, 'sera')).toMatchObject({
      reward: { g: 300 },
      skin: null,
      duplicateGems: 0,
    });
    expect(Object.values(w.boosts!).reduce((a, n) => a + n, 0)).toBe(11);
  });

  it('M10: the Daily Deal sells once per UTC day', () => {
    const L = newLive(T0, C());
    const p = productOf('daily')!;
    const o = applyPurchase(p, { ...none, deal: L.deal }, T0, 'sera');
    expect(o).toMatchObject({ reward: { g: 700, s60: 3 }, boosts: { horn: 1, ward: 1, fury: 1 } });
    L.deal = o.perks.deal;
    expect(L.deal).toBe(true);
    // a second one today (two devices racing) comes back as gems
    expect(applyPurchase(p, { ...none, deal: L.deal }, T0, 'sera').duplicateGems).toBeGreaterThan(0);
    rollLive(L, T0 + DAY, C());
    expect(L.deal).toBe(false);
    // old saves start without the deal or the fund
    expect(liveOf({ day: dayOf(T0) }, T0, C())).toMatchObject({ deal: false, fund: { on: false, got: [] } });
  });

  it('M10: the Growth Fund pays each furnace milestone once, after it is bought', () => {
    expect(fundTotal()).toBe(5000);
    const L = newLive(T0, C());
    expect(code(() => claimFund(L, 15, 0))).toBe('fund_locked');
    expect(fundClaimable(L, 15)).toBe(0);
    const o = applyPurchase(productOf('fund')!, none, T0, 'sera');
    expect(o.reward).toEqual({});
    L.fund.on = o.perks.fund;
    expect(fundClaimable(L, 4)).toBe(1);
    expect(claimFund(L, 4, 0)).toEqual({ g: FUND.milestones[0]!.g });
    expect(code(() => claimFund(L, 4, 0))).toBe('already_claimed');
    expect(code(() => claimFund(L, 4, 1))).toBe('fund_lv_locked');
    expect(code(() => claimFund(L, 4, 99))).toBe('bad_request');
    expect(code(() => claimFund(L, 4, 0.5))).toBe('bad_request');
    expect(fundClaimable(L, 15)).toBe(FUND.milestones.length - 1);
    // the fund survives every rollover
    rollLive(L, T0 + 40 * DAY, C());
    expect(L.fund).toEqual({ on: true, got: [0] });
    expect(
      applyPurchase(productOf('fund')!, { ...none, fund: true }, T0, 'sera').duplicateGems,
    ).toBeGreaterThan(0);
  });
});
