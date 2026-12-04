/** Transaction helper and the sync payload sent to clients. */
import { GAME_DATA, QUEST_BINDINGS } from '@thawline/content';
import { hallPoints, packWarm, settleColossus, type SyncPayload } from '@thawline/shared';

export type { SyncPayload } from '@thawline/shared';
import type { Db, Tx } from '../db';
import { applyHelps, requestHelps } from './alliance';
import { armyWire, heroRows, progressXp } from './army';
import { counters } from './counters';
import { liveSync, rollCityLive } from './live';
import { sendMail, unreadMails } from './mail';
import { fuelMaxOf, pacing, rates, vipLv, warmPct } from './model';
import { defendRaids, loadRaids, pvpSync } from './pvp';
import { loadRallies } from './rally';
import { allianceSync, allyCounts } from './social';
import { lockCity, loadCity, saveCity } from './state';
import { tickCity } from './tick';
import type { CityAgg, GameEvent } from './types';
import { ensureWorld, flushWorld, loadMarchObjects, settleMarches, tickBait, worldWire } from './worldplay';

export interface CityTxResult<T> {
  out: T;
  agg: CityAgg;
  now: number;
  events: GameEvent[];
}

/**
 * Lock → load → lazy tick → apply `fn` → save, in one transaction. A thrown `GameError` rolls the
 * whole thing back (including the tick, which is deterministic and simply re-runs next time).
 */
export async function withCity<T>(
  db: Db,
  playerId: string,
  clock: () => number,
  fn: (a: CityAgg, now: number, tx: Tx) => T | Promise<T>,
): Promise<CityTxResult<T>> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await cityTx(db, playerId, clock, fn);
    } catch (e) {
      // two marches locking the same world objects in opposite order: Postgres aborts one; retry it
      if (attempt < 2 && isRetryable(e)) continue;
      throw e;
    }
  }
}

const isRetryable = (e: unknown): boolean => {
  const err = e as { code?: string; message?: string; meta?: { code?: string } };
  return (
    err?.code === 'P2034' ||
    err?.meta?.code === '40P01' ||
    err?.meta?.code === '40001' ||
    /deadlock detected|could not serialize/i.test(err?.message ?? '')
  );
};

async function cityTx<T>(
  db: Db,
  playerId: string,
  clock: () => number,
  fn: (a: CityAgg, now: number, tx: Tx) => T | Promise<T>,
): Promise<CityTxResult<T>> {
  return db.$transaction(
    async (tx) => {
      // lock order: the player's city row first, then world objects (never the other way round)
      await lockCity(tx, playerId);
      const a = await loadCity(tx, playerId);
      const now = clock();
      // a new day, week or Pass season counts from the counters before anything happens
      if (rollCityLive(a, now))
        await tx.analyticsEvent.create({ data: { playerId, name: 'day_active', at: new Date(now) } });
      await ensureWorld(tx, a, now);
      await loadMarchObjects(tx, a);
      // members' helps cut running timers before the tick finishes them
      await applyHelps(tx, a, now);
      tickCity(a, now);
      // rally marches read their rally (resolving it when it has arrived) before marches settle
      await loadRallies(tx, a, now);
      // raid marches read their raids; raids on this city are locked here and resolved below
      await loadRaids(tx, a);
      settleMarches(a, now);
      // raids that reached this city fight the troops at home (this city's own marches settled first)
      await defendRaids(tx, a, now);
      tickBait(a, now);
      settleColossus(a.social.col, now, a.quest.idx, pacing(a));
      const out = await fn(a, now, tx);
      progressXp(a);
      await requestHelps(tx, a, now);
      for (const e of a.events)
        if (e.type === 'chief.level' && e.owl)
          await sendMail(tx, playerId, now, {
            cat: 'system',
            title: 'mail.owl.title',
            body: 'mail.owl.body',
            dedupeKey: 'pet:owl',
          });
      await flushWorld(tx, a, now);
      a.mailUnread = await unreadMails(tx, playerId, now);
      a.allyCounts = await allyCounts(tx, a, now);
      a.player.lastSeenAt = now;
      a.hallScore = hallPoints(a.live, now, counters(a));
      const events = a.events;
      await saveCity(tx, a);
      return { out, agg: a, now, events };
    },
    { timeout: 20_000, maxWait: 10_000 },
  );
}

const fl = (n: number) => Math.floor(n);

/** The full authoritative city state (GET /me/sync and every intent response). */
export function syncPayload(a: CityAgg, now: number, events: GameEvent[] = []): SyncPayload {
  const C = a.city;
  const r = rates(a, now);
  return {
    serverNow: now,
    player: {
      id: a.playerId,
      name: a.player.name,
      gems: a.player.gems,
      vipPts: a.player.vipPts,
      vip: vipLv(a),
    },
    inventory: {
      tomes: a.meta.tomes,
      sp5: a.meta.sp5,
      sp60: a.meta.sp60,
      alloy: C.alloy,
      petFood: C.petFood,
      tokens: C.tokens,
      allianceCoins: C.allianceCoins,
      bait: C.bait,
    },
    perks: {
      builder2: a.meta.builder2,
      starter: a.meta.starter,
      passPrem: a.meta.passPrem,
      monthlyUntil: a.meta.monthlyUntil,
    },
    city: {
      seed: a.seed,
      profile: a.profile,
      furnaceLvl: C.furnaceLvl,
      furnaceHp: C.furnaceHp,
      fuel: C.fuel,
      fuelMax: fuelMaxOf(a),
      hope: C.hope,
      wood: fl(C.wood),
      coal: fl(C.coal),
      meat: fl(C.meat),
      rates: r,
      packWood: C.packWood,
      packCoal: C.packCoal,
      harvestSeq: C.harvestSeq,
      lawCdUntil: C.lawCdUntil,
      overUntil: (a.acc.over ?? 0) > now ? a.acc.over! : 0,
      thawPct: warmPct(a),
    },
    warm: Buffer.from(packWarm(a.warm)).toString('base64'),
    spots: a.spots,
    stats: a.stats,
    bliz: a.bliz,
    buildings: [...a.buildings.values()],
    survivors: a.survivors,
    laws: [...a.laws],
    research: a.research,
    resQ: a.resQ,
    quest: {
      idx: a.quest.idx,
      base: a.quest.base,
      total: GAME_DATA.quests.length,
      metric: QUEST_BINDINGS[a.quest.idx]?.metric ?? null,
    },
    heroes: heroRows(a),
    leaderHeroId: a.army.leader,
    army: armyWire(a, now),
    world: worldWire(a, now),
    mail: { unread: a.mailUnread },
    live: liveSync(a, now),
    alliance: allianceSync(a, now),
    pvp: pvpSync(a, now),
    signin: { day: a.meta.signinDay, last: a.meta.signinLast },
    events,
  };
}
