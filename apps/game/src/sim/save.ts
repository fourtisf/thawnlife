/**
 * Local persistence for M1 (single-player). M2 replaces the storage with the server, but keeps
 * this snapshot shape as the client cache. Versioned; unknown versions start a fresh city.
 */
import { CITY } from '@thawline/content';
import {
  HX,
  HY,
  packWarm,
  unpackWarm,
  countWarm,
  productionRates,
  prodMul,
  offlineWindow,
  fitTroops,
  newArmy,
  pylonClearOfPlots,
  grantHero,
  type ArmyData,
  type ColossusState,
  type HeroId,
  type LiveData,
  type SigninState,
  type PvpSync,
  type WorldData,
  neverFreezes,
} from '@thawline/shared';
import { City, type LocalProgress } from './city';
import type { LocalBoss } from './boss';
import { createPylon } from './actions';
import { applyResearch, equipHero, spawnWorker } from './systems';
import { ensureLocalPvp, noPvp, type LocalPvp } from './pvp';
import { worldPerks, type LocalWorld } from './world';
import type { BuildTimer, Item, ResearchQueue } from './types';
import type { Presenter } from './presenter';
import type { PacingProfile } from '@thawline/content';

export const SAVE_VERSION = 1;

export interface CitySave {
  v: number;
  seed: number;
  savedAt: number;
  profile: PacingProfile;
  res: {
    wood: number;
    coal: number;
    meat: number;
    gems: number;
    fuel: number;
    tomes: number;
    sp5: number;
    sp60: number;
    alloy: number;
    /** added in M3; absent in older saves */
    petFood?: number;
  };
  research: City['res'];
  resQ: ResearchQueue | null;
  st: City['st'];
  quest: number;
  qBase: number;
  hope: number;
  laws: string[];
  lawCD: number;
  roles: Item[];
  /** owned hero ids and the leader (kept for older readers; the army is the source since M3) */
  heroes: string[];
  hero: string | null;
  /** heroes, troops, expedition, gear, pets and skins (M3); older saves migrate from `heroes` */
  army?: ArmyData;
  /** Chief name from the profile (M3). */
  chiefName?: string;
  /** World map (M4): marches, story, artifacts, fish, sites; local objects and mailbox. Absent in older saves. */
  world?: WorldData;
  lw?: LocalWorld;
  tokens?: number;
  bait?: number;
  st2?: Record<string, number>;
  /** Frost Colossus schedule and best damage (M5, local play). */
  colossus?: ColossusState;
  /** Ice Wyrm, the weekly alliance boss (local play): the pool, my attacks, the simulated members. */
  lboss?: LocalBoss;
  /** Peace Shield, NPC raid on its way and scouts (M6); rival memory, raids and the raid timer. */
  pvp?: PvpSync;
  lpvp?: LocalPvp;
  /** Frost Pass, Hall of Chiefs, festival and wheel progress (M7, local play). */
  llive?: LiveData;
  /** The 7-day sign-in and, in local play, daily tasks and achievements (M9). */
  signin?: SigninState;
  /** Purchases made in a local test build (`VITE_TEST_SHOP`): perks, VIP points, the gift. */
  perks?: {
    vipPts: number;
    starter: boolean;
    builder2: boolean;
    passPrem: boolean;
    monthlyUntil: number | null;
    first: 0 | 1 | 2;
  };
  lprog?: LocalProgress;
  day: number;
  bliz: { t: number; level: number };
  furnaceHp: number;
  P: { x: number; y: number };
  B: Record<
    string,
    {
      kind: string;
      x: number;
      y: number;
      built: boolean;
      lvl: number;
      build: BuildTimer | null;
      pw: number;
      pc: number;
      buf: number;
    }
  >;
  warm: string;
  trees: [number, number][];
  coals: [number, number][];
  ices: number[];
  chests: number[];
  deeps: number[];
  pod: [number, number];
  workers: number;
  sick: number[];
}

const b64 = (u: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]!);
  return btoa(s);
};
const unb64 = (s: string): Uint8Array => {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};

export function snapshot(c: City): CitySave {
  const B: CitySave['B'] = {};
  for (const id in c.B) {
    const b = c.B[id]!;
    B[id] = {
      kind: b.kind,
      x: b.x,
      y: b.y,
      built: b.built,
      lvl: b.lvl,
      build: b.build,
      pw: b.pw,
      pc: b.pc,
      buf: b.buf,
    };
  }
  return {
    v: SAVE_VERSION,
    seed: c.seed,
    savedAt: c.now(),
    profile: c.pacingProfile,
    res: {
      wood: c.wood,
      coal: c.coal,
      meat: c.meat,
      gems: c.gems,
      fuel: c.fuel,
      tomes: c.tomes,
      sp5: c.sp5,
      sp60: c.sp60,
      alloy: c.alloy,
      petFood: c.petFood,
    },
    research: { ...c.res },
    resQ: c.resQ,
    st: { ...c.st },
    quest: c.quest,
    qBase: c.qBase,
    hope: c.hope,
    laws: [...c.laws],
    lawCD: c.lawCD,
    roles: [...c.roles],
    heroes: [...c.heroes],
    hero: c.hero,
    army: JSON.parse(JSON.stringify(c.army)) as ArmyData,
    chiefName: c.chiefName,
    world: JSON.parse(JSON.stringify(c.world)) as WorldData,
    lw: c.lw ? (JSON.parse(JSON.stringify(c.lw)) as LocalWorld) : undefined,
    tokens: c.tokens,
    bait: c.bait,
    st2: { ...c.st2 },
    colossus: { ...c.colossus },
    lboss: c.lboss ? (JSON.parse(JSON.stringify(c.lboss)) as LocalBoss) : undefined,
    pvp: JSON.parse(JSON.stringify(c.pvp)) as PvpSync,
    lpvp: c.lpvp ? (JSON.parse(JSON.stringify(c.lpvp)) as LocalPvp) : undefined,
    llive: c.llive ? (JSON.parse(JSON.stringify(c.llive)) as LiveData) : undefined,
    signin: { ...c.signin },
    perks: {
      vipPts: c.vipPts,
      starter: c.starter,
      builder2: c.builder2,
      passPrem: c.passPrem,
      monthlyUntil: c.monthlyUntil,
      first: c.lfirst,
    },
    lprog: c.lprog ? (JSON.parse(JSON.stringify(c.lprog)) as LocalProgress) : undefined,
    day: c.day,
    bliz: { t: c.bliz.state === 'calm' ? c.bliz.t : 60, level: c.bliz.level },
    furnaceHp: c.furnace.hp ?? 0,
    P: { x: Math.round(c.P.x), y: Math.round(c.P.y) },
    B,
    warm: b64(packWarm(c.warm)),
    trees: c.trees.map((t) => [t.logs, Math.round(t.stumpT)]),
    coals: c.coals.map((k) => [k.found ? 1 : 0, k.coal]),
    ices: c.ices.map((o) => (o.done ? 2 : o.found ? 1 : 0)),
    chests: c.chests.map((o) => (o.found ? 1 : 0) + (o.opened ? 2 : 0)),
    deeps: c.deeps.map((d) => (d.done ? 1 : 0)),
    pod: [c.pod.found ? 1 : 0, c.pod.opened ? 1 : 0],
    workers: c.workers.length,
    sick: c.workers.map((w) => (w.sick ? 1 : 0)),
  };
}

export interface OfflineReport {
  secs: number;
  eff: number;
  w: number;
  c: number;
  m: number;
  builds: string[];
}

/** Rebuild a city from a snapshot; returns the city and an offline-earnings report (≥ 60 s away). */
export function restore(o: CitySave, fx: Presenter): { city: City; offline: OfflineReport | null } {
  const c = new City(o.seed, fx, o.profile);
  Object.assign(c, {
    wood: o.res.wood,
    coal: o.res.coal,
    meat: o.res.meat,
    gems: o.res.gems,
    fuel: o.res.fuel,
    tomes: o.res.tomes,
    sp5: o.res.sp5,
    sp60: o.res.sp60,
    alloy: o.res.alloy,
    resQ: o.resQ,
    quest: o.quest,
    qBase: o.qBase,
    hope: o.hope,
    lawCD: o.lawCD,
    roles: o.roles,
    day: o.day,
  });
  c.res = { ...c.res, ...o.research };
  c.st = { ...c.st, ...o.st };
  c.laws = new Set(o.laws);
  c.petFood = o.res.petFood ?? 0;
  c.chiefName = o.chiefName ?? '';
  c.army = restoreArmy(o, c.now());
  if (c.hero) equipHero(c, c.hero);
  restoreWorld(c, o);
  c.bliz.t = Math.max(60, o.bliz.t);
  c.bliz.level = o.bliz.level;
  for (const id in o.B) {
    const d = o.B[id]!;
    if (!c.B[id]) {
      if (d.kind !== 'pylon') continue;
      // a pylon placed before the town was laid out wide may stand on a plot now
      const at = pylonClearOfPlots(d.x, d.y);
      createPylon(c, id, at.x, at.y);
    }
    Object.assign(c.B[id]!, {
      built: d.built,
      lvl: d.lvl,
      build: d.build,
      pw: d.pw || 0,
      pc: d.pc || 0,
      buf: d.buf || 0,
    });
  }
  const F = CITY.furnace;
  c.furnace.maxhp = c.furnace.lvl === 1 ? CITY.start.furnaceHp : F.hpBase + F.hpPerLvl * c.furnace.lvl;
  c.furnace.hp = Math.min(c.furnace.maxhp, o.furnaceHp || c.furnace.maxhp);
  c.warm = unpackWarm(unb64(o.warm));
  c.warmN = countWarm(c.warm);
  o.trees.forEach((t, i) => {
    const tr = c.trees[i];
    if (tr) {
      tr.logs = t[0];
      tr.stumpT = t[1];
    }
  });
  o.coals.forEach((k, i) => {
    const co = c.coals[i];
    if (co) {
      co.found = !!k[0];
      co.coal = k[1];
    }
  });
  o.ices.forEach((v, i) => {
    const ic = c.ices[i];
    if (ic) {
      ic.found = v >= 1;
      ic.done = v === 2;
    }
  });
  o.chests.forEach((v, i) => {
    const ch = c.chests[i];
    if (ch) {
      ch.found = !!(v & 1);
      ch.opened = !!(v & 2);
    }
  });
  o.deeps.forEach((v, i) => {
    const d = c.deeps[i];
    if (d) d.done = !!v;
  });
  c.pod.found = !!o.pod[0];
  c.pod.opened = !!o.pod[1];
  for (let i = 0; i < o.workers; i++)
    spawnWorker(c, HX + (c.rand() - 0.5) * 180, HY + 40 + c.rand() * 70, true);
  c.P.x = o.P.x;
  c.P.y = o.P.y;
  applyResearch(c);
  c.P.hp = c.P.maxhp;
  c.rebuildSolids();
  c.updateHeatField(true);
  for (const b of Object.values(c.B))
    if (b.built && !neverFreezes(b.kind)) b.frozen = !c.isWarm(b.x, b.y - 6);

  // Offline earnings (prototype applySave): production while away, capped and scaled.
  const ow = offlineWindow(c.vipLv());
  const secs = Math.min(ow.capSec, Math.max(0, (c.now() - o.savedAt) / 1000));
  const m = prodMul({
    monthlyCard: c.monthly,
    vipLvl: c.vipLv(),
    sawsLvl: c.res.saws,
    laws: c.laws,
    hope: c.hope,
    lighthouseSet: worldPerks(c).lighthouseSet,
    pumpStory: worldPerks(c).pumpStory,
    allianceHearthLvl: c.allyTech().hearth,
  });
  const r = productionRates(
    {
      sawmill: { lvl: c.kindLvl('sawmill'), active: true },
      drill: { lvl: c.kindLvl('drill'), active: true },
      hunter: { lvl: c.kindLvl('hunter'), active: true },
    },
    m,
  );
  const builds = Object.values(c.B)
    .filter((b) => b.build && b.build.endAt <= c.now())
    .map((b) => b.name + (b.build!.first ? '' : ' Lv.' + b.build!.toLvl));
  const offline =
    secs >= CITY.offline.minSec
      ? {
          secs,
          eff: ow.efficiency,
          w: r.w * secs * ow.efficiency,
          c: r.c * secs * ow.efficiency,
          m: r.m * secs * ow.efficiency,
          builds,
        }
      : null;
  return { city: c, offline };
}

/** The saved army merged over a fresh one (new fields get defaults), or one built from M1 heroes. */
function restoreArmy(o: CitySave, now: number): ArmyData {
  const base = newArmy(now);
  if (o.army) {
    const A = { ...base, ...(JSON.parse(JSON.stringify(o.army)) as ArmyData) };
    // saves from before the Warlord and Legend tiers hold four counts per type: pad them
    A.troops = fitTroops(A.troops);
    A.wounded = fitTroops(A.wounded);
    if (A.healQ) A.healQ = { ...A.healQ, tr: fitTroops(A.healQ.tr) };
    return A;
  }
  for (const id of o.heroes ?? []) grantHero(base, id as HeroId);
  if (o.hero && base.heroes[o.hero as HeroId]?.stars) base.leader = o.hero as HeroId;
  return base;
}

/** The saved world merged over a fresh one (saves from before M4 start with an empty world). */
function restoreWorld(c: City, o: CitySave): void {
  if (o.world) {
    const w = JSON.parse(JSON.stringify(o.world)) as WorldData;
    c.world = { ...c.world, ...w, story: { ...c.world.story, ...w.story } };
  }
  c.lw = o.lw ? (JSON.parse(JSON.stringify(o.lw)) as LocalWorld) : null;
  c.tokens = o.tokens ?? 0;
  c.bait = o.bait ?? c.bait;
  c.st2 = { ...(o.st2 ?? {}) };
  if (o.colossus) c.colossus = { ...o.colossus };
  c.lboss = o.lboss ? (JSON.parse(JSON.stringify(o.lboss)) as LocalBoss) : null;
  // saves from before M6: no shield, nothing incoming; rivals start fresh
  c.pvp = { ...noPvp(), ...(o.pvp ? (JSON.parse(JSON.stringify(o.pvp)) as PvpSync) : {}) };
  c.lpvp = o.lpvp ? { ...ensureLocalPvp(c), ...(JSON.parse(JSON.stringify(o.lpvp)) as LocalPvp) } : null;
  c.mailUnread = c.lw ? c.lw.mail.filter((m) => !m.read).length : 0;
  // saves from before M7 start the Pass, the Hall and the festival from now (sim/live rolls it)
  // saves before M10 have no Daily Deal or Growth Fund
  c.llive = o.llive
    ? ({
        deal: false,
        fund: { on: false, got: [] },
        ...(JSON.parse(JSON.stringify(o.llive)) as Partial<LiveData>),
      } as LiveData)
    : null;
  // saves from before M9: no sign-in claimed, tasks start today
  c.signin = o.signin ? { day: o.signin.day ?? 0, last: o.signin.last ?? '' } : { day: 0, last: '' };
  if (o.perks) {
    c.vipPts = o.perks.vipPts ?? 0;
    c.starter = !!o.perks.starter;
    c.builder2 = !!o.perks.builder2;
    c.passPrem = !!o.perks.passPrem;
    c.monthlyUntil = o.perks.monthlyUntil ?? null;
    c.lfirst = o.perks.first === 1 || o.perks.first === 2 ? o.perks.first : 0;
  }
  c.lprog = o.lprog ? (JSON.parse(JSON.stringify(o.lprog)) as LocalProgress) : null;
}

/** Storage adapter; M2 swaps this for the server sync client. */
export interface CityRepository {
  load(): CitySave | null;
  save(s: CitySave): void;
  clear(): void;
}

export class LocalCityRepository implements CityRepository {
  constructor(private readonly key = 'thawline_city_v1') {}
  load(): CitySave | null {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return null;
      const o = JSON.parse(raw) as CitySave;
      return o && o.v === SAVE_VERSION ? o : null;
    } catch {
      return null;
    }
  }
  save(s: CitySave): void {
    try {
      localStorage.setItem(this.key, JSON.stringify(s));
    } catch {
      /* storage full or blocked: progress stays in memory */
    }
  }
  clear(): void {
    try {
      localStorage.removeItem(this.key);
    } catch {
      /* ignore */
    }
  }
}
