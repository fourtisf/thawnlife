/**
 * Shop and live ops on the server (M7): perks, the HUD badges, and the views of the Frost Pass,
 * Hall of Chiefs, Frost Festival and Lucky Wheel. The rules live in `@thawline/shared` (live);
 * the player's progress is the `live` JSON of `PlayerMeta`, rolled over by `cityTx`.
 */
import { FESTIVAL, HALL, PASS, PRODUCTS, SHOP, WHEEL, storeIdOf } from '@thawline/content';
import {
  activeOffer,
  fundClaimable,
  hallPoints,
  hallTheme,
  nextDayAt,
  owns,
  passSeasonEnd,
  passTier,
  passXp,
  rollLive,
  vipLevel,
  weekEndAt,
  wheelOdds,
  type FestivalBody,
  type FundBody,
  type HallBody,
  type LiveSync,
  type PassBody,
  type PerkState,
  type ShopBody,
  type WheelBody,
} from '@thawline/shared';
import { counters } from './counters';
import { pacing } from './model';
import type { CityAgg } from './types';

/**
 * Start of the request: roll the day, week and Pass season over from the counters as they are.
 * Returns true on the player's first request of a UTC day (the `day_active` analytics event).
 */
export function rollCityLive(a: CityAgg, now: number): boolean {
  const day = a.live.day;
  rollLive(a.live, now, counters(a));
  a.meta.passPrem = a.live.pass.premium;
  return a.live.day !== day;
}

export const perkState = (a: CityAgg): PerkState => ({
  starter: a.meta.starter,
  builder2: a.meta.builder2,
  passPrem: a.live.pass.premium,
  monthlyUntil: a.meta.monthlyUntil,
  firstTopUp: a.meta.firstTopUp,
  fund: a.live.fund.on,
  deal: a.live.deal,
  skins: a.army.skins,
});

export function setPerks(a: CityAgg, s: PerkState): void {
  a.meta.starter = s.starter;
  a.meta.builder2 = s.builder2;
  a.live.pass.premium = s.passPrem;
  a.meta.passPrem = s.passPrem;
  a.meta.monthlyUntil = s.monthlyUntil;
  a.meta.firstTopUp = s.firstTopUp;
  a.live.fund.on = s.fund;
  a.live.deal = s.deal;
}

export const fundBody = (a: CityAgg): FundBody => ({
  on: a.live.fund.on,
  got: [...a.live.fund.got],
  furnaceLvl: a.city.furnaceLvl,
});

export function vipBody(pts: number): ShopBody['vip'] {
  const lv = vipLevel(pts);
  return { pts, lv, next: SHOP.vipThresholds[lv + 1] ?? null };
}

export function liveSync(a: CityAgg, now: number): LiveSync {
  const c = counters(a);
  const L = a.live;
  const tier = passTier(passXp(L, c));
  let passClaimable = 0;
  for (let i = 0; i < tier; i++) {
    if (!L.pass.free.includes(i)) passClaimable++;
    if (L.pass.premium && !L.pass.prem.includes(i)) passClaimable++;
  }
  const pts = hallPoints(L, now, c);
  return {
    firstTopUp: a.meta.firstTopUp,
    offer: activeOffer(L, now, pacing(a)),
    passXp: passXp(L, c),
    passClaimable,
    hallPoints: pts,
    hallClaimable: HALL.milestones.filter((m, i) => pts >= m.points && !L.hall.includes(i)).length,
    wheelFree: !L.wheelFree,
    fundClaimable: fundClaimable(L, a.city.furnaceLvl),
  };
}

export function shopBody(a: CityAgg, now: number): ShopBody {
  const s = perkState(a);
  return {
    products: PRODUCTS.map((p) => ({
      id: p.id,
      kind: p.kind,
      sku: storeIdOf(p.id),
      cents: p.cents,
      reward: p.reward,
      owned: owns(p, s),
    })),
    vip: vipBody(a.player.vipPts),
    firstTopUp: a.meta.firstTopUp,
    firstTopUpGift: SHOP.firstTopUp,
    monthlyUntil: a.meta.monthlyUntil,
    offer: activeOffer(a.live, now, pacing(a)),
    fund: fundBody(a),
  };
}

export function passBody(a: CityAgg): PassBody {
  const L = a.live;
  const xp = passXp(L, counters(a));
  return {
    season: L.pass.season,
    endsAt: passSeasonEnd(L.pass.season),
    xp,
    tier: passTier(xp),
    xpPerTier: PASS.xpPerTier,
    premium: L.pass.premium,
    free: PASS.free.map((reward, i) => ({ reward, claimed: L.pass.free.includes(i) })),
    prem: PASS.premium.map((reward, i) => ({ reward, claimed: L.pass.prem.includes(i) })),
  };
}

export function hallBody(a: CityAgg, now: number): Omit<HallBody, 'top' | 'me'> {
  const pts = hallPoints(a.live, now, counters(a));
  return {
    theme: hallTheme(now).id,
    day: a.live.day,
    resetsAt: nextDayAt(now),
    points: pts,
    milestones: HALL.milestones.map((m, i) => ({ ...m, claimed: a.live.hall.includes(i) })),
  };
}

export function festivalBody(a: CityAgg): FestivalBody {
  return {
    week: a.live.week,
    endsAt: weekEndAt(a.live.week),
    tokens: a.city.tokens,
    items: FESTIVAL.items.map((f) => ({
      ...f,
      bought: a.live.fest[f.id] ?? 0,
      owned: !!f.skin && a.army.skins.includes(f.skin as never),
    })),
  };
}

export function wheelBody(a: CityAgg): WheelBody {
  const odds = wheelOdds();
  return {
    free: !a.live.wheelFree,
    cost: WHEEL.cost,
    paidLeft: WHEEL.paidPerDay - a.live.wheelPaid,
    segments: WHEEL.segments.map((s, i) => ({ reward: s.reward, color: s.color, odds: odds[i]! })),
  };
}
