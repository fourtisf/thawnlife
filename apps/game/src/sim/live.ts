/**
 * Live ops in local play (M7): the Frost Pass, the Hall of Chiefs, the Frost Festival and the Lucky
 * Wheel run on the shared rules (`@thawline/shared` live) with the city's own counters, like the
 * prototype did on the device. Online the server owns all of this and the client only adopts
 * `SyncPayload.live`; nothing here runs then.
 *
 * Counters are the same the server scores (`apps/server/src/game/counters.ts`), read from the local
 * city: the shared stats, the army's counts and the world counters.
 */
import { FESTIVAL, HALL, PASS, WHEEL, type Counters, type Reward } from '@thawline/content';
import {
  activeOffer,
  fundClaimable,
  giveReward,
  hallPoints,
  hallTheme,
  liveOf,
  mulberry32,
  nextDayAt,
  passSeasonEnd,
  passTier,
  passXp,
  rollLive,
  weekEndAt,
  wheelOdds,
  type FestivalBody,
  type HallBody,
  type LiveData,
  type LiveSync,
  type PassBody,
  type Rng,
  type WheelBody,
} from '@thawline/shared';
import type { City } from './city';
import { grantHero } from './systems';
import { worldWallet } from './world';

/** Nothing to show: no gift, no offer, no claims (before the first sync). */
export const noLiveSync = (): LiveSync => ({
  firstTopUp: 0,
  offer: null,
  passXp: 0,
  passClaimable: 0,
  hallPoints: 0,
  hallClaimable: 0,
  wheelFree: false,
  fundClaimable: 0,
});

/** The city's counters as the server counts them (every one only grows). */
export function countersOf(c: City): Counters {
  const s2 = c.st2;
  const n = c.army.counts;
  let build = 0;
  for (const b of Object.values(c.B)) if (b.built) build += b.lvl;
  return {
    chop: c.st.wood,
    mine: c.st.mined,
    feed: c.st.fed,
    train: Math.max(s2.trained ?? 0, n.trained),
    beast: s2.beasts ?? 0,
    gath: s2.gathered ?? 0,
    fish: s2.fish ?? 0,
    build,
    speed: s2.speeds ?? 0,
    hero: Math.max(s2.recruits ?? 0, n.recruits),
    help: s2.helps ?? 0,
    res: c.st.research,
    kills: c.st.kills,
    heal: Math.max(s2.healed ?? 0, n.healed),
    rescue: c.st.rescued,
    storm: c.st.storms,
    colossus: s2.colossus ?? 0,
    quest: c.quest,
    exp: Math.max(s2.expWins ?? 0, n.expWins),
    arena: s2.arenaWins ?? 0,
  };
}

/** The local live data, rolled over to the current day, week and Pass season. */
export function localLive(c: City): { L: LiveData; cs: Counters; now: number } {
  const now = c.now();
  const cs = countersOf(c);
  const L = (c.llive ??= liveOf(null, now, cs));
  rollLive(L, now, cs);
  return { L, cs, now };
}

/** The HUD badges for local play (mirrors the server's `liveSync`). */
export function localLiveSync(c: City): LiveSync {
  const { L, cs, now } = localLive(c);
  const xp = passXp(L, cs);
  const tier = passTier(xp);
  let passClaimable = 0;
  for (let i = 0; i < tier; i++) if (!L.pass.free.includes(i)) passClaimable++;
  const pts = hallPoints(L, now, cs);
  return {
    firstTopUp: c.lfirst,
    offer: activeOffer(L, now, c.pacing),
    passXp: xp,
    passClaimable,
    hallPoints: pts,
    hallClaimable: HALL.milestones.filter((m, i) => pts >= m.points && !L.hall.includes(i)).length,
    wheelFree: !L.wheelFree,
    fundClaimable: fundClaimable(L, c.furnace.lvl),
  };
}

export function localPassBody(c: City): PassBody {
  const { L, cs } = localLive(c);
  const xp = passXp(L, cs);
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

/** The Hall of Chiefs without the state board (it needs the server's players). */
export function localHallBody(c: City): HallBody {
  const { L, cs, now } = localLive(c);
  return {
    theme: hallTheme(now).id,
    day: L.day,
    resetsAt: nextDayAt(now),
    points: hallPoints(L, now, cs),
    milestones: HALL.milestones.map((m, i) => ({ ...m, claimed: L.hall.includes(i) })),
    top: [],
    me: null,
  };
}

export function localFestBody(c: City): FestivalBody {
  const { L } = localLive(c);
  return {
    week: L.week,
    endsAt: weekEndAt(L.week),
    tokens: c.tokens,
    items: FESTIVAL.items.map((f) => ({
      ...f,
      bought: L.fest[f.id] ?? 0,
      owned: !!f.skin && c.army.skins.includes(f.skin as never),
    })),
  };
}

export function localWheelBody(c: City): WheelBody {
  const { L } = localLive(c);
  const odds = wheelOdds();
  return {
    free: !L.wheelFree,
    cost: WHEEL.cost,
    paidLeft: WHEEL.paidPerDay - L.wheelPaid,
    segments: WHEEL.segments.map((s, i) => ({ reward: s.reward, color: s.color, odds: odds[i]! })),
  };
}

/**
 * The wheel's roll in local play: seeded by the city seed, the UTC day and the spin's number that
 * day (never `Math.random`), so a reload cannot re-roll a spin.
 */
export function localWheelRng(c: City, L: LiveData): Rng {
  const day = Math.floor(c.now() / 86_400_000);
  const n = (L.wheelFree ? 1 : 0) + L.wheelPaid;
  return mulberry32((c.seed ^ Math.imul(day + 1, 0x9e3779b1) ^ Math.imul(n + 1, 0x85ebca6b)) >>> 0);
}

/** Grant a live-ops reward to the local city (items, shards, a whole hero, tokens, bait). */
export function grantLive(c: City, r: Reward): void {
  giveReward(c.army, worldWallet(c), {
    w: r.w,
    c: r.c,
    m: r.m,
    g: r.g,
    t: r.t,
    a: r.a,
    pf: r.pf,
    sh: r.sh as Parameters<typeof giveReward>[2]['sh'],
  });
  if (r.tok) c.tokens += r.tok;
  if (r.bait) c.bait += r.bait;
  if (r.s5) c.sp5 += r.s5;
  if (r.s60) c.sp60 += r.s60;
  if (r.hero) grantHero(c, r.hero, true);
}
