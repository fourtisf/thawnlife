/**
 * Applies authoritative server state to the client city. The client keeps simulating between
 * syncs (rendering optimistically); each server answer replaces the economy with the server's
 * numbers, plus what the client already did but has not reported yet.
 *
 * - `initial`: first load. Everything is taken from the server, including the warm grid and spots.
 * - `full`: rollback after a rejected intent or a clamped report. Spots are re-applied too.
 * - otherwise: a routine answer. Map spots only gain discoveries (the client's own thaw animation
 *   and gathering stay authoritative for feel until the next full resync).
 */
import { CITY } from '@thawline/content';
import {
  HX,
  HY,
  coalCapacity,
  countWarm,
  unpackWarm,
  type ArmyData,
  type ArmyWire,
  type HeroId,
  type SyncPayload,
  type WorldData,
  type WorldWire,
  neverFreezes,
} from '@thawline/shared';
import { createPylon } from '../sim/actions';
import type { City } from '../sim/city';
import { applyResearch, equipHero, spawnWorker, startStorm } from '../sim/systems';
import type { Item, ResearchQueue } from '../sim/types';
import type { WorldInfo } from '../sim/world';
import type { PendingEffects } from './harvest';

export const NO_PENDING: PendingEffects = {
  wood: 0,
  coal: 0,
  meat: 0,
  stats: { wood: 0, mined: 0, fed: 0, kills: 0, chests: 0 },
};

export interface ApplyOptions {
  initial?: boolean;
  full?: boolean;
  pending?: PendingEffects;
}

const unb64 = (s: string): Uint8Array => {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};

export function applyServerState(c: City, s: SyncPayload, o: ApplyOptions = {}): void {
  const now = c.now();
  const p = o.pending ?? NO_PENDING;
  const deep = !!(o.initial || o.full);

  // ---------------------------------------------------------------- player, inventory, perks
  c.gems = s.player.gems;
  c.vipPts = s.player.vipPts;
  c.tomes = s.inventory.tomes;
  c.sp5 = s.inventory.sp5;
  c.sp60 = s.inventory.sp60;
  c.alloy = s.inventory.alloy;
  c.builder2 = s.perks.builder2;
  c.starter = s.perks.starter;
  c.passPrem = s.perks.passPrem;
  c.monthly = s.perks.monthlyUntil !== null && s.perks.monthlyUntil > now;
  c.monthlyUntil = s.perks.monthlyUntil;
  c.tokens = s.inventory.tokens;
  c.bait = s.inventory.bait;

  // ---------------------------------------------------------------- buildings (before resources:
  // unpaid plot deposits are subtracted from the stock below)
  const rows = new Map(s.buildings.map((r) => [r.slot, r]));
  let layoutChanged = false;
  for (const r of s.buildings) {
    let b = c.B[r.slot];
    if (!b) {
      if (r.kind !== 'pylon') continue;
      b = createPylon(c, r.slot, r.x, r.y);
      layoutChanged = true;
    }
    // a timer the client already finished a moment early stays finished
    const finishedLocally = r.buildEndsAt !== null && !b.build && b.lvl >= (r.buildToLvl ?? Infinity);
    if (finishedLocally) continue;
    if (b.built !== r.built || b.lvl !== r.lvl) layoutChanged = true;
    b.built = r.built;
    b.lvl = r.lvl;
    if (r.buildEndsAt !== null) {
      const total = r.buildTotalMs ?? 0;
      const prev = b.build;
      b.build = {
        first: r.buildFirst || undefined,
        toLvl: r.buildToLvl ?? r.lvl + 1,
        startAt: r.buildEndsAt - total,
        endAt: r.buildEndsAt,
        total,
        helped: prev?.helped,
      };
      if (!prev) layoutChanged = true;
    } else if (b.build) {
      b.build = null;
      layoutChanged = true;
    }
    if (b.built || b.build) {
      b.pw = 0;
      b.pc = 0;
    }
  }
  // pylons the server does not know were rejected
  for (const id of Object.keys(c.B))
    if (c.B[id]!.kind === 'pylon' && !rows.has(id)) {
      delete c.B[id];
      layoutChanged = true;
    }
  const F = CITY.furnace;
  c.furnace.maxhp = c.furnace.lvl === 1 ? CITY.start.furnaceHp : F.hpBase + F.hpPerLvl * c.furnace.lvl;
  c.furnace.hp = Math.min(c.furnace.maxhp, s.city.furnaceHp);

  // ---------------------------------------------------------------- economy
  let deposits = { w: 0, c: 0 };
  for (const b of c.plots)
    if (!b.built && !b.build) deposits = { w: deposits.w + b.pw, c: deposits.c + b.pc };
  c.wood = Math.max(0, s.city.wood + p.wood - deposits.w);
  c.coal = Math.max(0, s.city.coal + p.coal - deposits.c);
  c.meat = Math.max(0, s.city.meat + p.meat);
  c.fuel = s.city.fuel;
  c.hope = s.city.hope;
  c.lawCD = s.city.lawCdUntil;
  if (deep || c.overdrive <= 0) c.overdrive = Math.max(0, (s.city.overUntil - now) / 1000);

  c.laws = new Set(s.laws);
  c.res = { ...c.res, ...(s.research as Partial<City['res']>) };
  c.resQ = s.resQ ? toResQ(s.resQ) : finishedEarly(c.resQ, s) ? c.resQ : null;
  applyResearch(c);

  const st = s.stats;
  c.st = {
    wood: st.wood + p.stats.wood,
    mined: st.mined + p.stats.mined,
    fed: st.fed + p.stats.fed,
    rescued: st.rescued,
    storms: st.storms,
    kills: st.kills + p.stats.kills,
    chests: st.chests + p.stats.chests,
    research: st.research,
    deep: st.deep,
  };

  // ---------------------------------------------------------------- quest
  if (!c.qDone) {
    c.quest = s.quest.idx;
    c.qBase = s.quest.base;
  }

  // ---------------------------------------------------------------- map
  if (o.initial) {
    c.warm = unpackWarm(unb64(s.warm));
    c.warmN = countWarm(c.warm);
  }
  syncSpots(c, s, now, deep);

  // ---------------------------------------------------------------- heroes and army
  c.petFood = s.inventory.petFood;
  c.chiefName = s.player.name;
  c.army = fromWire(s.army);
  // the pod hero joins when the client's pod-cracking animation ends (it announces the hero)
  if (s.spots.pod[1] && c.pod.found && !c.pod.opened) holdPodHero(c);
  const lead = c.army.leader;
  if (lead && c.hero !== lead) equipHero(c, lead);
  else if (!lead && c.hero) c.hero = null;
  c.armyT = 0;

  // ---------------------------------------------------------------- world map and mail
  c.world = worldFromWire(s.world);
  c.worldInfo = worldInfoOf(s.world);
  c.st2 = { ...(s.stats.st2 ?? {}) };
  c.mailUnread = s.mail.unread;
  if (s.signin) c.signin = { day: s.signin.day, last: s.signin.last };

  // ---------------------------------------------------------------- alliance and Frost Colossus (M5)
  c.allianceCoins = s.inventory.allianceCoins ?? 0;
  const al = s.alliance;
  if (al) {
    c.ally = { ...al, tech: { ...al.tech } };
    if (!al.id) c.allyNames = [];
    c.colossus = { n: al.colossus.n, at: al.colossus.at, best: al.colossus.best };
    c.colCap = al.colossus.cap;
  }

  // ---------------------------------------------------------------- PvP (M6): protection, raids on
  // their way here and recent scouts, as the server sees them
  const pv = s.pvp;
  if (pv)
    c.pvp = {
      shieldUntil: pv.shieldUntil,
      newbieUntil: pv.newbieUntil,
      incoming: pv.incoming.map((r) => ({ ...r, from: { ...r.from } })).sort((a, b) => a.ta - b.ta),
      scouts: { ...pv.scouts },
    };

  // ---------------------------------------------------------------- shop and live ops (M7): the HUD
  // badges as the server counts them
  if (s.live) c.live = { ...s.live, offer: s.live.offer ? { ...s.live.offer } : null };

  // ---------------------------------------------------------------- survivors
  syncSurvivors(c, s, now, deep);

  // ---------------------------------------------------------------- blizzard
  syncBlizzard(c, s, now, !!o.initial);

  if (layoutChanged || deep) c.rebuildSolids();
  if (o.initial) c.updateHeatField(true);
  else c.invalidateHeat();
  if (deep)
    for (const b of Object.values(c.B))
      if (b.built && !neverFreezes(b.kind)) b.frozen = !c.isWarm(b.x, b.y - 6);
}

/** The wire army without its derived fields; `xpBase` is server bookkeeping (local XP is off). */
export function fromWire(w: ArmyWire): ArmyData {
  const { banner: _b, bannerEndsAt: _e, energyCap: _c, power: _p, ...rest } = w;
  const a = JSON.parse(JSON.stringify(rest)) as Partial<Omit<ArmyData, 'xpBase'>> &
    Omit<ArmyData, 'xpBase' | 'heroSkins' | 'heroLook'>;
  // a server from before hero outfits sends none
  return { ...a, heroSkins: a.heroSkins ?? [], heroLook: a.heroLook ?? {}, xpBase: null };
}

/** The wire world as shared `WorldData` (marches and the cast carry no seed on the client). */
export function worldFromWire(w: WorldWire): WorldData {
  const j = JSON.parse(JSON.stringify(w)) as WorldWire;
  return {
    marches: j.marches.map((m) => ({ ...m, seed: 0 })),
    story: j.story,
    arts: j.arts,
    fish: j.fish,
    baitAt: j.baitAt,
    cast: j.cast ? { ...j.cast, seed: 0 } : null,
    sites: j.sites,
  };
}

export const worldInfoOf = (w: WorldWire): WorldInfo => ({
  stateId: w.stateId,
  seed: w.seed,
  sectorsX: w.sectorsX,
  sectorsY: w.sectorsY,
  home: { x: w.home.x, y: w.home.y },
  slot: w.slot,
  slots: w.slots,
  speed: w.speed,
  baitMax: w.baitMax,
});

function holdPodHero(c: City): void {
  const id = CITY.pod.hero as HeroId;
  const A = c.army;
  const h = A.heroes[id];
  if (!h || h.stars <= 0) return;
  h.stars = 0;
  A.team = A.team.filter((x) => x !== id);
  if (A.leader === id) A.leader = null;
}

function toResQ(q: NonNullable<SyncPayload['resQ']>): ResearchQueue {
  return { id: q.techId, toLvl: q.toLvl, startAt: q.endsAt - q.totalMs, endAt: q.endsAt, total: q.totalMs };
}

/** The client finished the research a moment before the server tick saw it. */
function finishedEarly(q: ResearchQueue | null, s: SyncPayload): boolean {
  return !!q && (s.research[q.id] ?? 0) < q.toLvl && q.endAt <= s.serverNow + 2000;
}

function syncSurvivors(c: City, s: SyncPayload, now: number, deep: boolean): void {
  const rows = [...s.survivors].sort((a, b) => a.idx - b.idx);
  // ice blocks still cracking here will release their survivor themselves (updIces)
  const cracking = deep ? 0 : c.ices.filter((o) => o.found && !o.done).length;
  while (c.workers.length > rows.length) {
    const w = c.workers.pop()!;
    if (w.target && w.target.claimBy === w) w.target.claimBy = null;
  }
  while (c.workers.length < rows.length - cracking)
    spawnWorker(c, HX + (c.rand() - 0.5) * 180, HY + 40 + c.rand() * 70, true);
  rows.forEach((r, k) => {
    const w = c.workers[k];
    if (!w) return;
    const role: Item = r.job === 'coal' ? 'coal' : 'wood';
    w.sid = r.idx;
    w.name = r.name;
    w.trait = r.trait;
    c.roles[k] = role;
    if (w.role !== role) {
      w.role = role;
      if (w.target) {
        w.target.claimBy = null;
        w.target = null;
      }
      if (w.state === 'go' || w.state === 'work') w.state = 'seek';
    }
    if (deep && r.sickUntil !== null && r.sickUntil > now && !w.sick) {
      w.sick = 1;
      w.sickT = (r.sickUntil - now) / 1000;
      w.state = 'sick';
    }
  });
  c.roles.length = Math.min(c.roles.length, rows.length);
}

function syncBlizzard(c: City, s: SyncPayload, now: number, initial: boolean): void {
  const z = c.bliz;
  const a = s.bliz.active;
  if (a && now < a.endAt) {
    if (z.state === 'calm') {
      z.level = a.level;
      startStorm(c);
      const left = Math.max(1, (a.endAt - now) / 1000);
      z.gap = (left * CITY.blizzard.spawnSpread) / Math.max(1, z.queue.length);
      z.t = left;
      if (initial) z.intensity = 1;
    }
    return;
  }
  // calm on the server: a storm still running here finishes by itself (its reward matches the
  // server's, both use stormReward(level))
  if (z.state === 'storm') return;
  z.level = s.bliz.level;
  z.t = Math.max(0, (s.bliz.nextAt - now) / 1000);
  if (z.t > c.pacing.blizzardWarnSec) z.warned = false;
}

function syncSpots(c: City, s: SyncPayload, now: number, deep: boolean): void {
  const sp = s.spots;
  const G = CITY.gather;
  if (deep) {
    c.trees.forEach((t, i) => {
      const e = sp.t[i];
      if (!e || (e[0] <= 0 && now >= e[1])) {
        t.logs = G.logsPerTree;
        t.stumpT = 0;
      } else {
        t.logs = e[0];
        t.stumpT = e[0] <= 0 ? (e[1] - now) / 1000 : 0;
      }
      t.landed = t.logs <= 0;
      t.fallT = 0;
    });
    c.coals.forEach((k, i) => {
      const e = sp.k[i];
      if (!e || (e[0] <= 0 && now >= e[1])) {
        k.coal = coalCapacity(k);
        k.regen = 0;
      } else {
        k.coal = e[0];
        k.regen = e[0] <= 0 ? (e[1] - now) / 1000 : 0;
      }
    });
  }
  for (const i of sp.kf) {
    const k = c.coals[i];
    if (k) k.found = true;
  }
  for (const [key, v] of Object.entries(sp.ice)) {
    const o = c.ices[+key];
    if (!o) continue;
    if (deep) {
      o.found = true;
      o.done = v === 2;
    } else if (!o.found) {
      // the server's heat reached it first: crack it open here too
      o.found = true;
      o.crack = CITY.ice.crackSec;
    }
  }
  for (const [key, v] of Object.entries(sp.ch)) {
    const o = c.chests[+key];
    if (!o) continue;
    o.found = true;
    if (v === 3) o.opened = true;
  }
  for (const i of sp.dp) {
    const d = c.deeps[i];
    if (d) d.done = true;
  }
  if (sp.pod[0] && !c.pod.found) {
    c.pod.found = true;
    c.pod.t = deep ? 0 : CITY.pod.crackSec;
  }
  if (sp.pod[1] && deep) c.pod.opened = true;
}
