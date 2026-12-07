/**
 * Client glue for the shared world rules (`@thawline/shared` world module, M4): the wallet and
 * context adapters over the city, the world numbers both modes display (`WorldInfo`), the story and
 * artifact perks the economy reads, and local play's march settle.
 *
 * Local play runs the shared actions on the prototype map (`protoMap(city.seed)`). Settled outcomes
 * become the same `GameEvent`s the server pushes online, so one handler shows both; battle reports
 * and story mails go to the local mailbox.
 */
import { WORLD } from '@thawline/content';
import {
  baitMax,
  chiefPower,
  marchSlots,
  marchingTroops,
  newObj,
  newWorld,
  protoMap,
  setDone,
  settleBait,
  settleWorld,
  speedOf,
  storyHope as storyHopeOf,
  storyPerks,
  type GameEvent,
  type MailWire,
  type PowerBreakdown,
  type ProtoMap,
  type Troops,
  type WorldCtx,
  type WorldData,
  type WorldObj,
  type WorldWallet,
} from '@thawline/shared';
import { announceLevelUps, armyCtx, campLv, cityWallet, infirmaryLv } from './army';
import type { City } from './city';
import { localRaidView, pruneRaids } from './pvp';

/** World numbers shown on both paths (online they come from the server). */
export interface WorldInfo {
  stateId: number;
  seed: number;
  sectorsX: number;
  sectorsY: number;
  home: { x: number; y: number };
  slot: number;
  /** March slots and speed (map units per second). */
  slots: number;
  speed: number;
  baitMax: number;
}

/** Local play only: the prototype map's live objects, the mailbox and an id counter (saved). */
export interface LocalWorld {
  objs: Record<string, WorldObj>;
  mail: MailWire[];
  seq: number;
}

/** Local play shows the prototype's state number. */
export const LOCAL_STATE_ID = 219;
/** Local mails expire like the server's (30 days). */
const MAIL_TTL_MS = 30 * 86_400_000;
/** First local mail: the same supplies a new online account gets. */
const WELCOME_GIFT = { g: 50, w: 100, c: 50 };

const mapCache = new Map<number, ProtoMap>();
/** The prototype map of a city seed (cached). */
export function protoMapOf(seed: number): ProtoMap {
  let m = mapCache.get(seed);
  if (!m) {
    m = protoMap(seed);
    mapCache.set(seed, m);
    if (mapCache.size > 4) mapCache.delete(mapCache.keys().next().value!);
  }
  return m;
}

export const defaultWorldInfo = (seed: number): WorldInfo => ({
  stateId: LOCAL_STATE_ID,
  seed,
  sectorsX: 1,
  sectorsY: 1,
  home: { x: WORLD.sector.w / 2, y: WORLD.sector.h / 2 },
  slot: 0,
  slots: WORLD.march.slots,
  speed: WORLD.march.speed,
  baitMax: baitMax(1),
});

/** Ice Fishing Hut level (prototype `hutLv`: the hut is pre-built, at least Lv.1). */
export const hutLv = (c: City): number => Math.max(1, c.B.fishhut?.built ? c.B.fishhut.lvl : 1);

/** Live view of the city's currencies plus festival tokens and bait. */
export function worldWallet(c: City): WorldWallet {
  const w = cityWallet(c) as WorldWallet;
  Object.defineProperty(w, 'tokens', {
    get: () => c.tokens,
    set: (v: number) => (c.tokens = v),
    enumerable: true,
  });
  Object.defineProperty(w, 'bait', {
    get: () => c.bait,
    set: (v: number) => (c.bait = v),
    enumerable: true,
  });
  return w;
}

export function worldCtx(c: City): WorldCtx {
  const a = armyCtx(c);
  return {
    now: a.now,
    pacing: c.pacing,
    vip: a.vip,
    campLv: campLv(c),
    infirmaryLv: infirmaryLv(c),
    furnaceLvl: c.furnace.lvl,
    hutLv: hutLv(c),
    wagonLv: c.kindLvl('wagon'),
    barracksLv: c.kindLvl('barracks'),
    home: c.worldInfo.home,
    roadsLv: c.allyTech().roads,
    ironLv: c.allyTech().iron,
  };
}

/** Economy perks from the frontier story and artifact sets (prodMul / hopeTarget inputs). */
export function worldPerks(c: City): { lighthouseSet: boolean; pumpStory: boolean; storyHope: number } {
  const D = c.world;
  return {
    lighthouseSet: setDone(D.arts, 'light'),
    pumpStory: storyPerks(D).pump,
    storyHope: storyHopeOf(D),
  };
}

/** Troops away on marches (Chief power counts them). */
export const awayTroops = (c: City): Troops => marchingTroops(c.world);

/** Chief power and its breakdown (shared `chiefPower`, the prototype's `power` and profile bars). */
export function cityPowerBreakdown(c: City): PowerBreakdown {
  let bl = 0;
  for (const b of Object.values(c.B)) if (b.built && b.kind !== 'furnace') bl += b.lvl;
  return chiefPower(
    {
      furnaceLvl: c.furnace.lvl,
      buildingLevels: bl,
      survivors: c.workers.length,
      warmCells: c.warmN,
      marching: awayTroops(c),
    },
    c.army,
  );
}

/** Chief power (prototype `power`). */
export const cityPower = (c: City): number => cityPowerBreakdown(c).total;

// ------------------------------------------------------------------ local play

/** Local play: the prototype map's objects, sites and the welcome mail (idempotent). */
export function ensureLocalWorld(c: City): LocalWorld {
  const map = protoMapOf(c.seed);
  if (!c.world.sites.length) c.world.sites = map.sites.map((s) => ({ ...s }));
  let lw = c.lw;
  if (!lw) {
    lw = { objs: {}, mail: [], seq: 1 };
    c.lw = lw;
    addLocalMail(c, {
      cat: 'system',
      title: 'mail.welcome.title',
      body: 'mail.welcome.body',
      params: null,
      scene: null,
      attachments: WELCOME_GIFT,
      report: null,
    });
  }
  // every object of the map, keeping saved live state (a newer generator may add or drop some)
  const objs: Record<string, WorldObj> = {};
  for (const d of map.objs) {
    const s = lw.objs[d.id];
    objs[d.id] = s ? { ...newObj(d), left: s.left, readyAt: s.readyAt, occ: s.occ, hp: s.hp } : newObj(d);
  }
  lw.objs = objs;
  refreshWorldInfo(c);
  return lw;
}

/** Local play: march slots, speed and bait cap from the shared rules. */
export function refreshWorldInfo(c: City): void {
  if (c.serverAuth) return;
  const i = c.worldInfo;
  const ctx = worldCtx(c);
  i.home = protoMapOf(c.seed).home;
  i.seed = c.seed;
  i.slots = marchSlots(ctx.vip);
  i.speed = speedOf(ctx, c.army, c.world);
  i.baitMax = baitMax(ctx.hutLv);
}

export type NewMail = Omit<MailWire, 'id' | 'createdAt' | 'expiresAt' | 'read' | 'claimed' | 'scout'> &
  Partial<Pick<MailWire, 'scout'>>;

/** Put a mail in the local mailbox (newest first). */
export function addLocalMail(c: City, m: NewMail): MailWire {
  const lw = c.lw!;
  const now = c.now();
  const mail: MailWire = {
    ...m,
    scout: m.scout ?? null,
    id: `m${lw.seq++}`,
    createdAt: now,
    expiresAt: now + MAIL_TTL_MS,
    read: false,
    claimed: false,
  };
  lw.mail.unshift(mail);
  if (lw.mail.length > 100) lw.mail.length = 100;
  c.mailUnread = lw.mail.filter((x) => !x.read).length;
  return mail;
}

/** The local objects as the shared actions want them (same identities: mutations persist). */
export const localObjMap = (lw: LocalWorld): Map<string, WorldObj> => new Map(Object.entries(lw.objs));

const SETTLE_SEC = 0.25;

/** Local play: advance marches and bait on the city clock (every 0.25 s). Online is a no-op. */
export function updWorld(c: City, dt: number): void {
  if (c.serverAuth || !c.lw) return;
  c.worldT -= dt;
  if (c.worldT > 0) return;
  c.worldT = SETTLE_SEC;
  const ev = settleLocalWorld(c);
  if (ev.length) c.onWorldEvents?.(ev);
}

/** Settle local marches now and turn the outcome into events and mails. */
export function settleLocalWorld(c: City): GameEvent[] {
  const lw = c.lw;
  if (!lw) return [];
  const ctx = worldCtx(c);
  const W = worldWallet(c);
  settleBait(ctx, W, c.world);
  refreshWorldInfo(c);
  if (!c.world.marches.length) return [];
  const out = settleWorld(
    { ...ctx, raid: (rid) => localRaidView(c, rid) },
    c.army,
    W,
    c.world,
    localObjMap(lw),
  );
  pruneRaids(c);
  const ev: GameEvent[] = [];
  for (const [k, n] of Object.entries(out.stats)) c.st2[k] = (c.st2[k] ?? 0) + (n ?? 0);
  for (const id of out.changed) {
    const m = c.world.marches.find((x) => x.id === id);
    if (m && !out.turned.some((x) => x.id === id)) ev.push({ type: 'march.updated', id, k: m.k, st: m.st });
  }
  for (const tn of out.turned)
    ev.push({ type: 'march.updated', id: tn.id, k: tn.k, st: 'back', why: tn.why });
  for (const rep of out.reports) {
    const pvp = rep.kind === 'pvp';
    const mail = addLocalMail(c, {
      cat: 'report',
      title: pvp
        ? rep.win
          ? 'mail.report.pvp.win.title'
          : 'mail.report.pvp.lose.title'
        : rep.win
          ? 'mail.report.win.title'
          : 'mail.report.lose.title',
      body: 'mail.report.body',
      params: pvp
        ? { name: rep.city?.name ?? '', tag: rep.city?.tag ?? '@pvp.noTag' }
        : { target: '@world.beast.' + rep.target.t, lv: rep.target.lv },
      scene: null,
      attachments: null,
      report: rep,
    });
    ev.push({ type: 'report.new', id: rep.id, mailId: mail.id, win: rep.win, replay: rep.replay });
    ev.push({ type: 'mail.new', id: mail.id, cat: 'report' });
  }
  for (const ch of out.storyFound) ev.push({ type: 'story.found', ch });
  for (const r of out.returned) {
    const m = r.march;
    ev.push({ type: 'march.done', id: m.id, k: m.k, res: r.res, art: r.art });
    if (m.k === 'explore') {
      const ch = Number(m.tid.slice(5));
      const mail = addLocalMail(c, {
        cat: 'system',
        title: 'mail.story.found.title',
        body: 'mail.story.found.body',
        params: { n: ch + 1, ch: `@story.c${ch}.title` },
        scene: ch,
        attachments: null,
        report: null,
      });
      ev.push({ type: 'mail.new', id: mail.id, cat: 'system' });
    }
  }
  announceLevelUps(c, out.levelUps);
  if (out.returned.length) c.invalidateHeat();
  return ev;
}

/** A fresh world for a city (local play fills sites from the prototype map). */
export const freshWorld = (now: number): WorldData => newWorld(now, []);
