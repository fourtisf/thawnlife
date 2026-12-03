/** Builds a server `SyncPayload` mirroring a client city (tests mutate it to simulate the server). */
import { CITY, GAME_DATA } from '@thawline/content';
import {
  bannerEndsAt,
  bannerHero,
  energyCap,
  noTech,
  packWarm,
  type AllianceSync,
  type ArmyWire,
  type SyncPayload,
  type WorldWire,
} from '@thawline/shared';
import { powerBreakdown } from '../../src/hud/model';
import type { City } from '../../src/sim/city';

const b64 = (u: Uint8Array): string => Buffer.from(u).toString('base64');

/** The city's alliance block (outside an alliance: nulls, as the server sends). */
function allianceOf(c: City): AllianceSync {
  const base: AllianceSync = c.ally ?? {
    id: null,
    tag: null,
    name: null,
    rank: null,
    tech: noTech(),
    don: 10,
    donAt: 0,
    donMax: 10,
    donRegenSec: 360,
    gifts: 0,
    helpable: 0,
    helpReadyAt: 0,
    myHelps: 0,
    rallies: { today: 0, limit: 3 },
    joinedOnce: false,
    colossus: { n: 0, at: null, best: 0, cap: 0 },
  };
  return {
    ...base,
    tech: { ...base.tech },
    colossus: { n: c.colossus.n, at: c.colossus.at, best: c.colossus.best, cap: c.colCap },
  };
}

export function payloadOf(c: City, now = c.now()): SyncPayload {
  return {
    serverNow: now,
    player: { id: 'p1', name: 'Chief', gems: c.gems, vipPts: c.vipPts, vip: c.vipLv() },
    inventory: {
      tomes: c.tomes,
      sp5: c.sp5,
      sp60: c.sp60,
      alloy: c.alloy,
      petFood: c.petFood,
      tokens: c.tokens,
      allianceCoins: 0,
      bait: c.bait,
    },
    perks: { builder2: false, starter: false, passPrem: false, monthlyUntil: null },
    city: {
      seed: c.seed,
      profile: c.pacingProfile,
      furnaceLvl: c.furnace.lvl,
      furnaceHp: c.furnace.hp ?? CITY.start.furnaceHp,
      fuel: c.fuel,
      fuelMax: c.fuelMax(),
      hope: c.hope,
      wood: c.wood,
      coal: c.coal,
      meat: c.meat,
      rates: { w: 0, c: 0, m: 0 },
      packWood: 0,
      packCoal: 0,
      harvestSeq: 0,
      lawCdUntil: c.lawCD,
      overUntil: 0,
      thawPct: c.pct(),
    },
    warm: b64(packWarm(c.warm)),
    spots: { t: {}, k: {}, kf: [], ice: {}, ch: {}, dp: [], pod: [0, 0] },
    stats: { ...c.st, st2: { ...c.st2 } },
    bliz: { nextAt: now + 600_000, level: c.bliz.level, active: null },
    buildings: Object.values(c.B).map((b) => ({
      slot: b.id,
      kind: b.kind,
      x: b.x,
      y: b.y,
      lvl: b.lvl,
      built: b.built,
      buildEndsAt: b.build?.endAt ?? null,
      buildToLvl: b.build?.toLvl ?? null,
      buildTotalMs: b.build?.total ?? null,
      buildFirst: !!b.build?.first,
    })),
    survivors: [],
    laws: [...c.laws],
    research: { ...c.res },
    resQ: null,
    quest: { idx: c.quest, base: c.qBase, total: GAME_DATA.quests.length, metric: null },
    heroes: Object.entries(c.army.heroes)
      .filter(([, h]) => h && h.stars > 0)
      .map(([heroId, h]) => ({ heroId, lvl: h!.lvl, stars: h!.stars, shards: h!.shards })),
    leaderHeroId: c.army.leader,
    army: armyOf(c, now),
    world: worldOf(c),
    mail: { unread: c.mailUnread },
    alliance: allianceOf(c),
    signin: { day: 0, last: '' },
    pvp: { shieldUntil: 0, newbieUntil: 0, incoming: [], scouts: {} },
    live: {
      firstTopUp: 0,
      offer: null,
      passXp: 0,
      passClaimable: 0,
      hallPoints: 0,
      hallClaimable: 0,
      wheelFree: true,
    },
    events: [],
  };
}

/** The wire army for a client city (`ArmyData` without `xpBase`, plus the derived fields). */
export function armyOf(c: City, now = c.now()): ArmyWire {
  const { xpBase: _x, ...rest } = JSON.parse(JSON.stringify(c.army)) as City['army'];
  const rot = c.pacing.bannerRotationSec;
  return {
    ...rest,
    banner: bannerHero(now, rot),
    bannerEndsAt: bannerEndsAt(now, rot),
    energyCap: energyCap(c.vipLv()),
    power: powerBreakdown(c),
  };
}

/** The wire world for a client city (marches and the cast without their seeds). */
export function worldOf(c: City): WorldWire {
  const D = JSON.parse(JSON.stringify(c.world)) as City['world'];
  const i = c.worldInfo;
  return {
    stateId: i.stateId,
    seed: i.seed,
    sectorsX: i.sectorsX,
    sectorsY: i.sectorsY,
    home: { ...i.home },
    slot: i.slot,
    slots: i.slots,
    speed: i.speed,
    marches: D.marches.map(({ seed: _s, ...m }) => m),
    sites: D.sites,
    story: D.story,
    arts: D.arts,
    fish: D.fish,
    baitMax: i.baitMax,
    baitAt: D.baitAt,
    cast: D.cast ? (({ seed: _s, ...x }) => x)(D.cast) : null,
  };
}
