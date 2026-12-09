/**
 * Server glue for the shared army rules (`@thawline/shared` army module): the wallet over the
 * city aggregate, the action context, queue settlement in the lazy tick, Chief XP from city
 * progress, the leader ultimate's economic effects, and the army part of the sync payload.
 */
import { CITY } from '@thawline/content';
import {
  addChiefXp,
  bannerEndsAt,
  bannerHero,
  chiefPower,
  cityXp,
  countWarm,
  energyCap,
  marchingTroops,
  regenEnergy,
  settleQueues,
  type ArmyCtx,
  type ArmyWire,
  type ChiefLevelUp,
  type HeroRow,
  type Wallet,
} from '@thawline/shared';
import { GameError } from '../errors';
import { builtLvl, fuelMaxOf, kindLvl, pacing, refreshWarm, vipLv } from './model';
import { finishTimers } from './tick';
import type { CityAgg } from './types';

/** The shared `Wallet` view over the aggregate (wood/coal/meat/alloy/pet food on the city, gems on the player, tomes in meta). */
export function wallet(a: CityAgg): Wallet {
  const C = a.city;
  return {
    get wood() {
      return C.wood;
    },
    set wood(v) {
      C.wood = v;
    },
    get coal() {
      return C.coal;
    },
    set coal(v) {
      C.coal = v;
    },
    get meat() {
      return C.meat;
    },
    set meat(v) {
      C.meat = v;
    },
    get alloy() {
      return C.alloy;
    },
    set alloy(v) {
      C.alloy = v;
    },
    get petFood() {
      return C.petFood;
    },
    set petFood(v) {
      C.petFood = v;
    },
    get gems() {
      return a.player.gems;
    },
    set gems(v) {
      a.player.gems = v;
    },
    get tomes() {
      return a.meta.tomes;
    },
    set tomes(v) {
      a.meta.tomes = v;
    },
  };
}

export function armyCtx(a: CityAgg, now: number): ArmyCtx {
  return {
    now,
    pacing: pacing(a),
    campLv: builtLvl(a, 'camp'),
    infirmaryLv: builtLvl(a, 'infirmary'),
    drills: a.laws.has('drills'),
    vip: vipLv(a),
    yardLv: kindLvl(a, 'yard'),
    herohallLv: kindLvl(a, 'herohall'),
    medtentLv: kindLvl(a, 'medtent'),
    petlodgeLv: kindLvl(a, 'petlodge'),
    outpostLv: kindLvl(a, 'outpost'),
  };
}

const WALLET_KEYS = [
  ['w', 'wood'],
  ['c', 'coal'],
  ['m', 'meat'],
  ['g', 'gems'],
  ['a', 'alloy'],
  ['pf', 'petFood'],
  ['t', 'tomes'],
] as const;

export type WalletSnap = Record<(typeof WALLET_KEYS)[number][0], number>;

export function snapWallet(a: CityAgg): WalletSnap {
  const W = wallet(a);
  return Object.fromEntries(WALLET_KEYS.map(([k, f]) => [k, W[f]])) as WalletSnap;
}

/**
 * Audit the wallet change since `before` (minus Chief level-up rewards, which have their own rows).
 * Nothing is written when nothing changed.
 */
export function auditSince(
  a: CityAgg,
  before: WalletSnap,
  reason: string,
  ref?: string,
  extra: Record<string, unknown> = {},
  ups: ChiefLevelUp[] = [],
): void {
  const now = snapWallet(a);
  const delta: Record<string, unknown> = {};
  for (const [k] of WALLET_KEYS) {
    let d = now[k] - before[k];
    for (const u of ups) if (k === 'g' || k === 'a') d -= u.reward[k];
    if (Math.abs(d) > 1e-9) delta[k] = Math.round(d * 1000) / 1000;
  }
  if (!Object.keys(delta).length && !Object.keys(extra).length) return;
  a.audits.push({ reason, ref, delta: { ...delta, ...extra } });
}

/** Record Chief level-ups: a `chief.level` event and an audit row each (the owl mail is sent after the request). */
export function pushLevelUps(a: CityAgg, ups: ChiefLevelUp[]): void {
  for (const u of ups) {
    a.events.push({ type: 'chief.level', lv: u.lv, reward: u.reward, owl: u.owl });
    a.audits.push({ reason: 'chief.level', ref: `L${u.lv}`, delta: { ...u.reward } });
  }
}

const st2 = (a: CityAgg, k: string, n: number) => {
  a.stats.st2 ??= {};
  a.stats.st2[k] = (a.stats.st2[k] ?? 0) + n;
};
export { st2 as addStat2 };

/** Finish training and healing whose end time has passed. Called wherever build timers finish. */
export function settleArmy(a: CityAgg, now: number): void {
  const r = settleQueues(a.army, wallet(a), now);
  if (r.trained) {
    const q = r.trained;
    st2(a, 'trained', q.n);
    a.events.push({ type: 'timer.done', kind: 'train', ref: `${q.k}:${q.t}`, lvl: q.n });
    a.events.push({
      type: 'army.trained',
      k: q.k,
      t: q.t,
      n: q.n,
      ...(q.from !== undefined ? { from: q.from } : {}),
    });
  }
  if (r.healed) {
    st2(a, 'healed', r.healed.n);
    a.events.push({ type: 'timer.done', kind: 'heal', ref: 'heal', lvl: r.healed.n });
    a.events.push({ type: 'army.healed', n: r.healed.n });
  }
  pushLevelUps(a, r.levelUps);
}

export const regenArmyEnergy = (a: CityAgg, now: number): void => regenEnergy(armyCtx(a, now), a.army);

/** Sum of built building levels, furnace and pylons included (prototype `bLvls`). */
export const buildingLevels = (a: CityAgg): number =>
  [...a.buildings.values()].reduce((n, b) => n + (b.built ? b.lvl : 0), 0);

/** Convert city progress since the last request into Chief XP (prototype `updXP`). */
export function progressXp(a: CityAgg): void {
  const xp = cityXp(a.army, {
    stats: a.stats as unknown as Record<string, number>,
    quest: a.quest.idx,
    buildingLevels: buildingLevels(a),
  });
  if (xp > 0) pushLevelUps(a, addChiefXp(a.army, wallet(a), xp));
}

/**
 * Leader ultimate (HERO skill). Only its economic effects run here; combat effects are client-side.
 * Oren refuels the furnace, Dax takes 60 s off every construction and research, Lyra cures the sick.
 */
export function useUlt(a: CityAgg, now: number): { hero: string; until: number } {
  const id = a.army.leader;
  if (!id) throw new GameError('hero_not_owned');
  if (a.ultCdUntil > now) throw new GameError('cooldown');
  a.ultCdUntil = now + CITY.skills.ult.cd * 1000;
  if (id === 'oren') {
    a.city.fuel = fuelMaxOf(a);
    refreshWarm(a, now);
  } else if (id === 'dax') {
    for (const b of a.buildings.values())
      if (b.buildEndsAt !== null) {
        b.buildEndsAt -= 60_000;
        a.dirtyBuildings.add(b.slot);
      }
    if (a.resQ) {
      a.resQ.endsAt -= 60_000;
      a.resQChanged = true;
    }
    finishTimers(a, now);
  } else if (id === 'lyra') {
    a.survivors.forEach((s, i) => {
      if (s.sickUntil !== null) {
        s.sickUntil = null;
        a.dirtySurvivors.add(i);
      }
    });
  }
  return { hero: id, until: a.ultCdUntil };
}

export function heroRows(a: CityAgg): HeroRow[] {
  return Object.entries(a.army.heroes).map(([heroId, h]) => ({
    heroId,
    lvl: h.lvl,
    stars: h.stars,
    shards: h.shards,
  }));
}

/** Chief power and its breakdown; troops away on marches count. */
export const powerOf = (a: CityAgg) =>
  chiefPower(
    {
      furnaceLvl: a.city.furnaceLvl,
      buildingLevels: [...a.buildings.values()].reduce(
        (n, b) => n + (b.built && b.kind !== 'furnace' ? b.lvl : 0),
        0,
      ),
      survivors: a.survivors.length,
      warmCells: countWarm(a.warm),
      ...(a.world ? { marching: marchingTroops(a.world.data) } : {}),
    },
    a.army,
  );

/** Power shown on the world map. */
export const cityPower = (a: CityAgg): number => Math.round(powerOf(a).total);

export function armyWire(a: CityAgg, now: number): ArmyWire {
  const { xpBase: _x, ...rest } = a.army;
  const rot = pacing(a).bannerRotationSec;
  return {
    ...rest,
    banner: bannerHero(now, rot),
    bannerEndsAt: bannerEndsAt(now, rot),
    energyCap: energyCap(vipLv(a)),
    power: powerOf(a),
  };
}
