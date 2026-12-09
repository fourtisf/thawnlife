/**
 * Client glue for the shared army rules (`@thawline/shared` army module): the wallet and context
 * adapters over the city, the per-frame settle of training/healing/energy, queue speed-ups, Chief
 * level-up announcements and the leader hero's multiplier.
 */
import { CITY, dataText, t as tr } from '@thawline/content';
import {
  addChiefXp,
  chiefDamageMul,
  cityXp,
  formula,
  freeFinishSec,
  heroMul,
  queueRemainMs,
  regenEnergy,
  settleQueues,
  type ArmyCtx,
  type ChiefLevelUp,
  type HeroId,
  type Wallet,
  HX,
} from '@thawline/shared';
import type { City } from './city';

// (not imported from ./actions: systems → army → actions → systems would be a cycle)
const freeMs = (c: City): number => freeFinishSec(c.vipLv()) * 1000;
const gemCostFor = (ms: number): number => formula.speedUpGems(ms / 1000);

/** Live view of the city's currencies for the shared army actions. */
export function cityWallet(c: City): Wallet {
  return {
    get wood() {
      return c.wood;
    },
    set wood(v) {
      c.wood = v;
    },
    get coal() {
      return c.coal;
    },
    set coal(v) {
      c.coal = v;
    },
    get meat() {
      return c.meat;
    },
    set meat(v) {
      c.meat = v;
    },
    get gems() {
      return c.gems;
    },
    set gems(v) {
      c.gems = v;
    },
    get alloy() {
      return c.alloy;
    },
    set alloy(v) {
      c.alloy = v;
    },
    get petFood() {
      return c.petFood;
    },
    set petFood(v) {
      c.petFood = v;
    },
    get tomes() {
      return c.tomes;
    },
    set tomes(v) {
      c.tomes = v;
    },
  };
}

export const campLv = (c: City): number => (c.B.camp?.built ? c.B.camp.lvl : 0);
export const infirmaryLv = (c: City): number => (c.B.infirmary?.built ? c.B.infirmary.lvl : 0);

export function armyCtx(c: City): ArmyCtx {
  return {
    now: c.now(),
    pacing: c.pacing,
    campLv: campLv(c),
    infirmaryLv: infirmaryLv(c),
    drills: c.law('drills'),
    vip: c.vipLv(),
    yardLv: c.kindLvl('yard'),
    herohallLv: c.kindLvl('herohall'),
    medtentLv: c.kindLvl('medtent'),
    petlodgeLv: c.kindLvl('petlodge'),
    outpostLv: c.kindLvl('outpost'),
  };
}

/** Leader hero multiplier for ultimates and torch bolts (prototype `heroMul(S.hero)`). */
export function leaderMul(c: City): number {
  const id = c.hero as HeroId | null;
  const h = id ? c.army.heroes[id] : undefined;
  return h && h.stars > 0 ? heroMul(h.lvl, h.stars) : 1;
}

/** The Chief's own hits in the city (torch, Flare, hero skill): the outfit and Chief's Fury (M10). */
export const chiefMul = (c: City): number => chiefDamageMul(c.army, c.now());

/** Sum of built building levels, furnace included (prototype `bLvls`). */
export const buildingLevels = (c: City): number =>
  Object.values(c.B).reduce((a, b) => a + (b.built ? b.lvl : 0), 0);

const SETTLE_SEC = 0.5;

/**
 * Finish training/healing on time, regenerate energy and (local play only) turn city progress into
 * Chief XP. Online, the server owns XP and announces level-ups and finished queues as events; the
 * local settle only keeps the display current between answers.
 */
export function updArmy(c: City, dt: number): void {
  c.armyT -= dt;
  if (c.armyT > 0) return;
  c.armyT = SETTLE_SEC;
  const A = c.army;
  const W = cityWallet(c);
  regenEnergy(armyCtx(c), A);
  const s = settleQueues(A, W, c.now());
  if (c.serverAuth) return;
  if (s.trained) announceTrained(c, s.trained.k, s.trained.t, s.trained.n, s.trained.from);
  if (s.healed) announceHealed(c, s.healed.n);
  const stats = c.st as unknown as Record<string, number>;
  const xp = cityXp(A, { stats, quest: c.quest, buildingLevels: buildingLevels(c) });
  announceLevelUps(c, [...s.levelUps, ...addChiefXp(A, W, xp)]);
}

/** A batch is done: trained (or, `from` given, promoted from that tier). */
export function announceTrained(c: City, k: string, tier: number, n: number, from?: number): void {
  const name = dataText.troopName(k) || k;
  const key = from === undefined ? 'army.toast.trained' : 'army.toast.promoted';
  c.fx.toast(tr(key, { n, tier: dataText.troopTier(tier), name }), 'ember');
  c.fx.sfx('done');
  recruitMarch(c, k, tier, n, 'out');
}

/**
 * Soldiers on the map (cosmetic): new recruits march from the Furnace into the War Camp to train
 * (`in`), and a trained batch comes out of the camp, forms up in front of it and cheers (`out`).
 */
export function recruitMarch(c: City, k: string, tier: number, n: number, mode: 'in' | 'out'): void {
  const b = c.B.camp;
  if (!b?.built) return;
  // the gate is at the front of the camp (its base); the road runs along the front, from the side
  // the Furnace is on, so the soldiers never walk through the palisade behind it
  const door = { x: b.x, y: b.y + 6 };
  const side = HX < b.x ? -1 : 1;
  if (mode === 'in')
    c.fx.fx.march({ k, tier, n, x0: door.x + side * 170, y0: door.y + 52, x1: door.x, y1: door.y, mode });
  else c.fx.fx.march({ k, tier, n, x0: door.x, y0: door.y, x1: door.x + side * 120, y1: door.y + 46, mode });
}

export function announceHealed(c: City, n: number): void {
  c.fx.toast(tr('army.toast.healed', { n }), 'good');
  c.fx.sfx('done');
}

export function announceLevelUps(c: City, ups: readonly ChiefLevelUp[]): void {
  if (!ups.length) return;
  const last = ups[ups.length - 1]!;
  c.fx.banner(tr('army.banner.chiefLevel', { n: last.lv }), tr('army.banner.chiefLevelSub'), '');
  c.fx.sfx('win');
  if (ups.some((u) => u.owl)) c.fx.toast(tr('army.toast.owl'), 'good');
}

export type QueueSlot = 'train' | 'heal';
export type QueueSpeedKind = 'free' | 's5' | 's60' | 'gem';

/** Speed up the training or healing queue (prototype `speedBtns` on `S.trainQ` / `S.healQ`). */
export function speedUpQueue(c: City, slot: QueueSlot, kind: QueueSpeedKind): boolean {
  const q = slot === 'train' ? c.army.trainQ : c.army.healQ;
  if (!q) return false;
  const now = c.now();
  const r = queueRemainMs(q, now);
  const S = CITY.speedups;
  if (kind === 'free' && r <= freeMs(c)) q.endAt = now;
  else if (kind === 's5' && c.sp5 > 0) {
    c.sp5--;
    q.endAt -= S.s5Sec * 1000;
  } else if (kind === 's60' && c.sp60 > 0) {
    c.sp60--;
    q.endAt -= S.s60Sec * 1000;
  } else if (kind === 'gem') {
    const k = gemCostFor(r);
    if (c.gems < k) {
      c.fx.toast(tr('sim.toast.noGems'), 'bad');
      c.onOffer?.('not_enough_gems');
      return false;
    }
    c.gems -= k;
    q.endAt = now;
  } else return false;
  c.fx.sfx('coin');
  c.onAction?.({ t: 'speedup', slot, kind });
  c.armyT = 0;
  updArmy(c, 0);
  return true;
}
