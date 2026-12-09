/**
 * Loading and saving the city aggregate. Mutating requests run inside one transaction that locks
 * the city row (`SELECT … FOR UPDATE`), ticks it to `now`, applies the intent and writes it back.
 */
import { CITY, pacingFor, type PacingProfile } from '@thawline/content';
import {
  countWarm,
  createHeatField,
  emptyGear,
  emptyTroops,
  fitTroops,
  isHeroId,
  isHeroSkinId,
  newArmy,
  type ArmyData,
  type HealQueue,
  type HeroId,
  heatSignature,
  heatSources,
  initialWarm,
  packWarm,
  pylonClearOfPlots,
  questBase,
  recomputeHeat,
  unpackWarm,
  liveOf,
} from '@thawline/shared';
import { counters } from './counters';
import { Prisma } from '@prisma/client';
import type { Tx } from '../db';
import { notFound } from '../errors';
import { heatInputsOf, initialBuildings, questView } from './model';
import type { Acc, BlizState, CityAgg, Spots, Stats } from './types';
import { layoutFor } from './world';
import { revealSpots } from './spots';
import { cityPower, progressXp } from './army';
import { placeCity, stateInfo } from './states';
import { newWorldAgg, worldData } from './worldplay';
import { pvpData } from './pvp';
import { loadAlly, socialData } from './social';

const emptySpots = (): Spots => ({ t: {}, k: {}, kf: [], ice: {}, ch: {}, dp: [], pod: [0, 0] });
const emptyStats = (): Stats => ({
  wood: 0,
  mined: 0,
  fed: 0,
  rescued: 0,
  storms: 0,
  kills: 0,
  chests: 0,
  research: 0,
  deep: 0,
});
const emptyAcc = (): Acc => ({ w: 0, c: 0, m: 0, burn: 0, eat: 0, hope: 0, feed: 0 });
const ms = (d: Date | null | undefined): number | null => (d ? d.getTime() : null);
const date = (n: number | null): Date | null => (n === null ? null : new Date(n));
const json = (v: unknown) => v as Prisma.InputJsonValue;

/** Create a new player city (fresh map from `seed`) and its meta rows. */
export async function createCity(
  tx: Tx,
  playerId: string,
  seed: number,
  profile: PacingProfile,
  now: number,
): Promise<void> {
  const L = layoutFor(seed);
  const f = createHeatField();
  const S = CITY.start;
  // a bare aggregate is enough for the starting heat (furnace Lv.1, no pylons)
  const fake = {
    city: { furnaceLvl: 1, fuel: S.fuel },
    bliz: { active: null },
    acc: emptyAcc(),
    research: {},
    buildings: new Map(),
  } as unknown as CityAgg;
  const src = heatSources(heatInputsOf(fake, now));
  recomputeHeat(f, L.noise, src);
  const warm = initialWarm(f, L.hard);
  const bliz: BlizState = {
    nextAt: now + pacingFor(profile).blizzardFirstSec * 1000,
    level: 1,
    active: null,
  };
  await tx.city.create({
    data: {
      playerId,
      seed,
      profile,
      fuel: S.fuel,
      hope: S.hope,
      wood: S.wood,
      coal: S.coal,
      meat: S.meat,
      furnaceHp: S.furnaceHp,
      bait: S.bait,
      warmBits: Buffer.from(packWarm(warm)),
      warmSig: heatSignature(src),
      spots: json(emptySpots()),
      stats: json(emptyStats()),
      acc: json(emptyAcc()),
      bliz: json(bliz),
      lastTickAt: new Date(now),
      lastHarvestAt: new Date(now),
      lawCdUntil: new Date(now),
      // no Peace Shield: newbie protection (M6) covers a new city
      shieldUntil: new Date(0),
      buildings: {
        create: initialBuildings().map((b) => ({
          slot: b.slot,
          kind: b.kind,
          x: b.x,
          y: b.y,
          lvl: b.lvl,
          built: b.built,
        })),
      },
      quest: { create: { idx: 0, base: 0 } },
    },
  });
  await tx.playerMeta.create({ data: { playerId } });
  await placeCity(tx, playerId);
  // reveal whatever the starting heat already reaches (coal near the furnace, …)
  const a = await loadCity(tx, playerId);
  revealSpots(a, now);
  a.quest.base = questBase(questView(a), 0);
  progressXp(a); // records the Chief XP baseline
  await saveCity(tx, a);
  if (S.gems) await tx.player.update({ where: { id: playerId }, data: { gems: S.gems } });
}

export async function lockCity(tx: Tx, playerId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "City" WHERE "playerId" = ${playerId}::uuid FOR UPDATE`;
}

export async function loadCity(tx: Tx, playerId: string): Promise<CityAgg> {
  const p = await tx.player.findUnique({
    where: { id: playerId },
    include: {
      meta: true,
      heroes: true,
      army: true,
      city: {
        include: {
          buildings: true,
          survivors: true,
          laws: true,
          researchLevels: true,
          researchQueue: true,
          quest: true,
        },
      },
    },
  });
  if (!p || !p.city || !p.meta) throw notFound('city_not_found');
  const c = p.city;
  const m = p.meta;
  const warm = unpackWarm(new Uint8Array(c.warmBits));
  let world: CityAgg['world'] = null;
  if (c.stateId !== null && c.slot !== null) {
    const st = await stateInfo(tx, c.stateId);
    world = newWorldAgg(st, c.slot, worldData(c.world, st, c.slot, p.lastSeenAt.getTime()));
  }
  const a: CityAgg = {
    playerId,
    seed: c.seed,
    profile: c.profile === 'demo' ? 'demo' : 'production',
    player: {
      gems: p.gems,
      vipPts: p.vipPts,
      name: p.name,
      lastSeenAt: p.lastSeenAt.getTime(),
      createdAt: p.createdAt.getTime(),
    },
    meta: {
      tomes: m.tomes,
      sp5: m.sp5,
      sp60: m.sp60,
      builder2: m.builder2,
      monthlyUntil: ms(m.monthlyUntil),
      starter: m.starter,
      passPrem: m.passPrem,
      signinDay: m.signinDay,
      signinLast: m.signinLast,
      firstTopUp: m.firstTopUp === 1 || m.firstTopUp === 2 ? m.firstTopUp : 0,
    },
    city: {
      furnaceLvl: c.furnaceLvl,
      furnaceHp: c.furnaceHp,
      fuel: c.fuel,
      hope: c.hope,
      wood: c.wood,
      coal: c.coal,
      meat: c.meat,
      alloy: c.alloy,
      petFood: c.petFood,
      tokens: c.tokens,
      allianceCoins: c.allianceCoins,
      bait: c.bait,
      packWood: c.packWood,
      packCoal: c.packCoal,
      harvestSeq: c.harvestSeq,
      lastHarvestAt: c.lastHarvestAt.getTime(),
      lawCdUntil: c.lawCdUntil.getTime(),
      lastTickAt: c.lastTickAt.getTime(),
      shieldUntil: c.shieldUntil.getTime(),
    },
    warm,
    warmSig: c.warmSig,
    spots: { ...emptySpots(), ...(c.spots as unknown as Spots) },
    stats: { ...emptyStats(), ...(c.stats as unknown as Stats) },
    acc: { ...emptyAcc(), ...(c.acc as unknown as Acc) },
    bliz: c.bliz as unknown as BlizState,
    buildings: new Map(
      c.buildings.map((b) => [
        b.slot,
        {
          slot: b.slot,
          kind: b.kind,
          x: b.x,
          y: b.y,
          lvl: b.lvl,
          built: b.built,
          buildEndsAt: ms(b.buildEndsAt),
          buildToLvl: b.buildToLvl,
          buildTotalMs: b.buildTotalMs,
          buildFirst: b.buildFirst,
        },
      ]),
    ),
    survivors: c.survivors
      .sort((x, y) => x.idx - y.idx)
      .map((s) => ({ idx: s.idx, name: s.name, trait: s.trait, job: s.job, sickUntil: ms(s.sickUntil) })),
    laws: new Set(c.laws.map((l) => l.lawId)),
    research: Object.fromEntries(c.researchLevels.map((r) => [r.techId, r.lvl])),
    resQ: c.researchQueue
      ? {
          techId: c.researchQueue.techId,
          toLvl: c.researchQueue.toLvl,
          endsAt: c.researchQueue.endsAt.getTime(),
          totalMs: c.researchQueue.totalMs,
        }
      : null,
    quest: { idx: c.quest?.idx ?? 0, base: c.quest?.base ?? 0 },
    army: armyFromRows(p, m),
    ultCdUntil: p.army ? p.army.ultCdUntil.getTime() : 0,
    world,
    mailUnread: 0,
    ally: await loadAlly(tx, playerId),
    social: socialData(c.social, p.lastSeenAt.getTime()),
    allyCounts: null,
    timersAtLoad: new Map(),
    rallies: new Map(),
    pvp: pvpData(c.pvp),
    raids: new Map(),
    defend: [],
    incoming: [],
    // set below, once the counters can be read
    live: null as unknown as CityAgg['live'],
    hallScore: null,
    savedPower: null,
    fanout: [],
    pokes: [],
    heroSnap: new Map(p.heroes.map((h) => [h.heroId, heroJson(h)])),
    dirtyBuildings: new Set(),
    dirtySurvivors: new Set(),
    newLaws: new Set(),
    dirtyResearch: new Set(),
    resQChanged: false,
    audits: [],
    events: [],
  };
  syncPlots(a);
  a.timersAtLoad = runningTimers(a);
  a.live = liveOf(m.live, a.city.lastTickAt, counters(a));
  return a;
}

/**
 * Building rows follow content: a plot added after the city was made (the later buildings) gets
 * its row, unbuilt; a plot that moved (the town was laid out wider) moves with what stands on it;
 * a free pylon that now stands on a plot slides clear. The next save writes what changed.
 */
export function syncPlots(a: CityAgg): void {
  const plots = initialBuildings();
  for (const row of plots) {
    const b = a.buildings.get(row.slot);
    if (!b) {
      a.buildings.set(row.slot, row);
      a.dirtyBuildings.add(row.slot);
    } else if (b.x !== row.x || b.y !== row.y) {
      b.x = row.x;
      b.y = row.y;
      a.dirtyBuildings.add(row.slot);
    }
  }
  const fixed = new Set(plots.map((r) => r.slot));
  for (const b of a.buildings.values()) {
    if (b.kind !== 'pylon' || fixed.has(b.slot)) continue;
    const to = pylonClearOfPlots(b.x, b.y);
    if (to.x === b.x && to.y === b.y) continue;
    b.x = to.x;
    b.y = to.y;
    a.dirtyBuildings.add(b.slot);
  }
}

/**
 * Build and research timers running now, `b:<slot>:<toLvl>` / `r:<tech>:<toLvl>` → end (ms). Help
 * requests follow them: a new key asks for help, a gone key closes its request.
 */
export function runningTimers(a: CityAgg): Map<string, number> {
  const out = new Map<string, number>();
  for (const b of a.buildings.values())
    if (b.buildEndsAt !== null) out.set(`b:${b.slot}:${b.buildToLvl}`, b.buildEndsAt);
  if (a.resQ) out.set(`r:${a.resQ.techId}:${a.resQ.toLvl}`, a.resQ.endsAt);
  return out;
}

export async function saveCity(tx: Tx, a: CityAgg): Promise<void> {
  const C = a.city;
  await tx.city.update({
    where: { playerId: a.playerId },
    data: {
      furnaceLvl: C.furnaceLvl,
      furnaceHp: C.furnaceHp,
      fuel: C.fuel,
      hope: C.hope,
      wood: C.wood,
      coal: C.coal,
      meat: C.meat,
      alloy: C.alloy,
      petFood: C.petFood,
      tokens: C.tokens,
      allianceCoins: C.allianceCoins,
      bait: C.bait,
      packWood: C.packWood,
      packCoal: C.packCoal,
      harvestSeq: C.harvestSeq,
      lastHarvestAt: new Date(C.lastHarvestAt),
      lawCdUntil: new Date(C.lawCdUntil),
      lastTickAt: new Date(C.lastTickAt),
      shieldUntil: new Date(C.shieldUntil),
      warmBits: Buffer.from(packWarm(a.warm)),
      warmSig: a.warmSig,
      spots: json(a.spots),
      stats: json(a.stats),
      acc: json(a.acc),
      bliz: json(a.bliz),
      power: (a.savedPower = cityPower(a)),
      ...(a.world ? { world: json(a.world.data) } : {}),
      social: json(a.social),
      pvp: json(a.pvp),
    },
  });
  await tx.player.update({
    where: { id: a.playerId },
    data: {
      gems: a.player.gems,
      vipPts: a.player.vipPts,
      name: a.player.name,
      lastSeenAt: new Date(a.player.lastSeenAt),
    },
  });
  const M = a.meta;
  await tx.playerMeta.update({
    where: { playerId: a.playerId },
    data: {
      tomes: M.tomes,
      sp5: M.sp5,
      sp60: M.sp60,
      builder2: M.builder2,
      monthlyUntil: date(M.monthlyUntil),
      starter: M.starter,
      passPrem: M.passPrem,
      signinDay: M.signinDay,
      signinLast: M.signinLast,
      firstTopUp: M.firstTopUp,
      live: json(a.live),
      chiefXp: a.army.chiefXp,
      chiefLv: a.army.chiefLv,
      pity: a.army.pity,
      leaderHeroId: a.army.leader,
      team: json(a.army.team),
    },
  });
  await saveArmy(tx, a);
  await tx.questProgress.upsert({
    where: { cityId: a.playerId },
    create: { cityId: a.playerId, idx: a.quest.idx, base: a.quest.base },
    update: { idx: a.quest.idx, base: a.quest.base },
  });
  for (const slot of a.dirtyBuildings) {
    const b = a.buildings.get(slot)!;
    const data = {
      kind: b.kind,
      x: b.x,
      y: b.y,
      lvl: b.lvl,
      built: b.built,
      buildEndsAt: date(b.buildEndsAt),
      buildToLvl: b.buildToLvl,
      buildTotalMs: b.buildTotalMs,
      buildFirst: b.buildFirst,
    };
    await tx.building.upsert({
      where: { cityId_slot: { cityId: a.playerId, slot } },
      create: { cityId: a.playerId, slot, ...data },
      update: data,
    });
  }
  for (const idx of a.dirtySurvivors) {
    const s = a.survivors[idx]!;
    const data = { name: s.name, trait: s.trait, job: s.job, sickUntil: date(s.sickUntil) };
    await tx.survivor.upsert({
      where: { cityId_idx: { cityId: a.playerId, idx } },
      create: { cityId: a.playerId, idx, ...data },
      update: data,
    });
  }
  if (a.newLaws.size)
    await tx.law.createMany({
      data: [...a.newLaws].map((lawId) => ({ cityId: a.playerId, lawId })),
      skipDuplicates: true,
    });
  for (const techId of a.dirtyResearch)
    await tx.researchLevel.upsert({
      where: { cityId_techId: { cityId: a.playerId, techId } },
      create: { cityId: a.playerId, techId, lvl: a.research[techId]! },
      update: { lvl: a.research[techId]! },
    });
  if (a.resQChanged) {
    if (a.resQ)
      await tx.researchQueue.upsert({
        where: { cityId: a.playerId },
        create: {
          cityId: a.playerId,
          techId: a.resQ.techId,
          toLvl: a.resQ.toLvl,
          endsAt: new Date(a.resQ.endsAt),
          totalMs: a.resQ.totalMs,
        },
        update: {
          techId: a.resQ.techId,
          toLvl: a.resQ.toLvl,
          endsAt: new Date(a.resQ.endsAt),
          totalMs: a.resQ.totalMs,
        },
      });
    else await tx.researchQueue.deleteMany({ where: { cityId: a.playerId } });
  }
  if (a.audits.length)
    await tx.auditLog.createMany({
      data: a.audits.map((e) => ({
        playerId: a.playerId,
        reason: e.reason,
        ref: e.ref ?? null,
        delta: json(e.delta),
      })),
    });
  a.dirtyBuildings.clear();
  a.dirtySurvivors.clear();
  a.newLaws.clear();
  a.dirtyResearch.clear();
  a.resQChanged = false;
  a.audits = [];
}

const heroJson = (h: { lvl: number; stars: number; shards: number }) => `${h.lvl}/${h.stars}/${h.shards}`;

type ArmyRow = NonNullable<Awaited<ReturnType<Tx['army']['findUnique']>>>;

/**
 * The in-memory army from its rows. Players created before M3 have no `Army` row yet: they get a
 * fresh one (starter troops, full energy) dated from their last visit, keeping their heroes.
 */
function armyFromRows(
  p: {
    lastSeenAt: Date;
    heroes: { heroId: string; lvl: number; stars: number; shards: number }[];
    army: ArmyRow | null;
  },
  m: { leaderHeroId: string | null; team: unknown; pity: number; chiefLv: number; chiefXp: number },
): ArmyData {
  const r = p.army;
  const A = newArmy(p.lastSeenAt.getTime());
  if (r) {
    const j = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : (v as T));
    // saves from before the Warlord and Legend tiers hold four counts per type: pad them
    A.troops = fitTroops(j(r.troops, emptyTroops()));
    A.wounded = fitTroops(j(r.wounded, emptyTroops()));
    A.trainQ = j(r.trainQ, null);
    const hq = j<HealQueue | null>(r.healQ, null);
    A.healQ = hq ? { ...hq, tr: fitTroops(hq.tr) } : null;
    A.gear = { ...emptyGear(), ...j(r.gear, {}) };
    A.pets = j(r.pets, A.pets);
    A.skins = j(r.skins, A.skins);
    A.skin = r.skin as ArmyData['skin'];
    A.xpBase = j(r.xpBase, null);
    A.counts = { ...A.counts, ...j(r.counts, {}) };
    A.stage = r.stage;
    A.energy = r.energy;
    A.energyAt = r.energyAt.getTime();
    A.afkAt = r.afkAt.getTime();
    A.warcry = r.warcry;
    A.firstRecruit = r.firstRecruit;
    A.items = j(r.items, {});
    A.boosts = j(r.boosts, {});
    A.lineup = j(r.lineup, {});
    const hs = j<{ own?: unknown; wear?: unknown }>(r.heroSkins, {});
    A.heroSkins = (Array.isArray(hs.own) ? hs.own : []).filter(isHeroSkinId);
    A.heroLook = Object.fromEntries(
      Object.entries(hs.wear && typeof hs.wear === 'object' ? hs.wear : {}).filter(
        ([h, id]) => isHeroId(h) && isHeroSkinId(id) && A.heroSkins.includes(id),
      ),
    ) as ArmyData['heroLook'];
  }
  for (const h of p.heroes)
    if (isHeroId(h.heroId)) A.heroes[h.heroId] = { lvl: h.lvl, stars: h.stars, shards: h.shards };
  A.leader = m.leaderHeroId && isHeroId(m.leaderHeroId) ? m.leaderHeroId : null;
  A.team = (Array.isArray(m.team) ? (m.team as string[]) : []).filter(isHeroId) as HeroId[];
  A.pity = m.pity;
  A.chiefLv = m.chiefLv;
  A.chiefXp = m.chiefXp;
  return A;
}

async function saveArmy(tx: Tx, a: CityAgg): Promise<void> {
  const A = a.army;
  const nul = (v: unknown) => (v === null ? Prisma.DbNull : json(v));
  const data = {
    troops: json(A.troops),
    wounded: json(A.wounded),
    trainQ: nul(A.trainQ),
    healQ: nul(A.healQ),
    gear: json(A.gear),
    pets: json(A.pets),
    skins: json(A.skins),
    skin: A.skin,
    items: json(A.items),
    boosts: json(A.boosts),
    lineup: json(A.lineup),
    heroSkins: json({ own: A.heroSkins, wear: A.heroLook }),
    xpBase: nul(A.xpBase),
    counts: json(A.counts),
    stage: A.stage,
    energy: A.energy,
    energyAt: new Date(A.energyAt),
    afkAt: new Date(A.afkAt),
    warcry: A.warcry,
    firstRecruit: A.firstRecruit,
    ultCdUntil: new Date(a.ultCdUntil),
  };
  await tx.army.upsert({
    where: { playerId: a.playerId },
    create: { playerId: a.playerId, ...data },
    update: data,
  });
  for (const [heroId, h] of Object.entries(A.heroes)) {
    const sig = heroJson(h);
    if (a.heroSnap.get(heroId) === sig) continue;
    await tx.hero.upsert({
      where: { playerId_heroId: { playerId: a.playerId, heroId } },
      create: { playerId: a.playerId, heroId, lvl: h.lvl, stars: h.stars, shards: h.shards },
      update: { lvl: h.lvl, stars: h.stars, shards: h.shards },
    });
    a.heroSnap.set(heroId, sig);
  }
}

export { countWarm };
