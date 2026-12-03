/** Builds a server `SyncPayload` mirroring a client city (tests mutate it to simulate the server). */
import { CITY, GAME_DATA } from '@thawline/content';
import { chiefPower, newArmy, packWarm, type ArmyWire, type SyncPayload } from '@thawline/shared';
import type { City } from '../../src/sim/city';

const b64 = (u: Uint8Array): string => Buffer.from(u).toString('base64');

/** A fresh server army (the M3 client keeps its own; tests that need it set fields on it). */
function armyOf(now: number): ArmyWire {
  const { xpBase: _x, ...a } = newArmy(now);
  const power = chiefPower(
    { furnaceLvl: 1, buildingLevels: 0, survivors: 0, warmCells: 0 },
    { ...a, xpBase: null },
  );
  return { ...a, banner: 'kaia', bannerEndsAt: now + 900_000, energyCap: 10, power };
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
      petFood: 0,
      tokens: 0,
      allianceCoins: 0,
      bait: 0,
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
    stats: { ...c.st },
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
    heroes: [],
    leaderHeroId: null,
    army: armyOf(now),
    signin: { day: 0, last: '' },
    events: [],
  };
}
