/**
 * Server glue for the shared world rules (`@thawline/shared` world module): placing the city on
 * its state, loading and locking the objects marches need, settling marches in the lazy tick
 * (battle reports and story mails go to an outbox written on save), story choice effects on the
 * city, and the world part of the sync payload.
 */
import { GAME_DATA, WORLD, type StoryChoiceEffect } from '@thawline/content';
import {
  baitMax,
  frontierSites,
  marchNeeds,
  newWorld,
  settleBait,
  settleWorld,
  slotsOf,
  speedOf,
  type MarchWire,
  type WorldCtx,
  type WorldData,
  type WorldObj,
  type WorldWallet,
  type WorldWire,
} from '@thawline/shared';
import type { Tx } from '../db';
import { addStat2, auditSince, pushLevelUps, snapWallet, wallet, type WalletSnap } from './army';
import { builtLvl, fuelMaxOf, kindLvl, pacing, refreshWarm, vipLv } from './model';
import { addSurvivor } from './spots';
import { placeCity, slotHome, type StateInfo } from './states';
import { objSig, lockObjects, saveObject, sectorOfObj } from './worldobjs';
import { sendMail } from './mail';
import type { CityAgg, WorldAgg } from './types';
import { notFound } from '../errors';

/** The world aggregate (always present inside `withCity`). */
export function worldOf(a: CityAgg): WorldAgg {
  if (!a.world) throw notFound('world_not_ready');
  return a.world;
}

/** Shared `WorldWallet`: the army wallet plus festival tokens and bait. */
export function worldWallet(a: CityAgg): WorldWallet {
  const W = wallet(a) as WorldWallet;
  const C = a.city;
  Object.defineProperty(W, 'tokens', {
    get: () => C.tokens,
    set: (v: number) => {
      C.tokens = v;
    },
    enumerable: true,
  });
  Object.defineProperty(W, 'bait', {
    get: () => C.bait,
    set: (v: number) => {
      C.bait = v;
    },
    enumerable: true,
  });
  // rally rewards carry alliance coins (M5)
  Object.defineProperty(W, 'allianceCoins', {
    get: () => C.allianceCoins,
    set: (v: number) => {
      C.allianceCoins = v;
    },
    enumerable: true,
  });
  return W;
}

export function worldCtx(a: CityAgg, now: number): WorldCtx {
  const w = worldOf(a);
  return {
    now,
    pacing: pacing(a),
    vip: vipLv(a),
    campLv: builtLvl(a, 'camp'),
    infirmaryLv: builtLvl(a, 'infirmary'),
    furnaceLvl: a.city.furnaceLvl,
    hutLv: builtLvl(a, 'fishhut'),
    wagonLv: kindLvl(a, 'wagon'),
    barracksLv: kindLvl(a, 'barracks'),
    home: w.home,
    roadsLv: a.ally?.tech.roads ?? 0,
    ironLv: a.ally?.tech.iron ?? 0,
    rally: (rid) => a.rallies.get(rid) ?? null,
    raid: (rid) => a.raids.get(rid) ?? null,
  };
}

/** World data from its JSON column, filling fields added later. */
export function worldData(raw: unknown, s: StateInfo, slot: number, now: number): WorldData {
  const r = raw && typeof raw === 'object' ? (raw as Partial<WorldData>) : null;
  // placing the frontier sites is the costliest part of a city load: only when none are stored
  const d = newWorld(now, r?.sites?.length ? r.sites : frontierSites(s, slot));
  if (!r) return d;
  return {
    marches: r.marches ?? d.marches,
    story: { ...d.story, ...(r.story ?? {}) },
    arts: r.arts ?? d.arts,
    fish: d.fish.map((n, i) => r.fish?.[i] ?? n),
    baitAt: r.baitAt ?? d.baitAt,
    cast: r.cast ?? null,
    sites: r.sites?.length ? r.sites : d.sites,
  };
}

export function newWorldAgg(s: StateInfo, slot: number, data: WorldData): WorldAgg {
  return {
    state: s,
    slot,
    home: slotHome(s, slot),
    data,
    objs: new Map(),
    objSnap: new Map(),
    dirtySectors: new Set(),
    outbox: [],
  };
}

/** Place a city that has no slot yet (players from before M4) and give it fresh world data. */
export async function ensureWorld(tx: Tx, a: CityAgg, now: number): Promise<void> {
  if (a.world) return;
  const { state, slot } = await placeCity(tx, a.playerId);
  a.world = newWorldAgg(state, slot, worldData(null, state, slot, now));
  a.world.dirtySectors.add(sectorOfSlot(state, slot));
}

export const sectorOfSlot = (s: StateInfo, slot: number): string => {
  const sec = Math.floor(slot / WORLD.state.citiesPerSector);
  return `${sec % s.sectorsX}.${Math.floor(sec / s.sectorsX)}`;
};

/** Lock objects into the aggregate (already locked ones are reused). Returns them by id. */
export async function useObjects(tx: Tx, a: CityAgg, ids: string[]): Promise<Map<string, WorldObj>> {
  const w = worldOf(a);
  const need = ids.filter((id) => !w.objs.has(id));
  for (const o of await lockObjects(tx, w.state, need)) {
    w.objs.set(o.id, o);
    w.objSnap.set(o.id, objSig(o));
  }
  return w.objs;
}

/** Lock the objects every running march may touch when it next changes stage. */
export async function loadMarchObjects(tx: Tx, a: CityAgg): Promise<void> {
  if (!a.world) return;
  const ids = a.world.data.marches.map(marchNeeds).filter((x): x is string => !!x);
  if (ids.length) await useObjects(tx, a, ids);
}

// ------------------------------------------------------------------ audit

export type WorldSnap = WalletSnap & { tok: number; bait: number };

export const snapWorld = (a: CityAgg): WorldSnap => ({
  ...snapWallet(a),
  tok: a.city.tokens,
  bait: a.city.bait,
});

/** Audit wallet, token and bait changes since `before`. */
export function auditWorld(
  a: CityAgg,
  before: WorldSnap,
  reason: string,
  ref: string | undefined,
  extra: Record<string, unknown> = {},
  ups: Parameters<typeof auditSince>[5] = [],
): void {
  const more: Record<string, unknown> = { ...extra };
  if (a.city.tokens !== before.tok) more.tok = a.city.tokens - before.tok;
  if (a.city.bait !== before.bait) more.bait = a.city.bait - before.bait;
  auditSince(a, before, reason, ref, more, ups);
}

// ------------------------------------------------------------------ settlement

const storyTitle = (ch: number) => `@story.c${ch}.title`;

/** Advance every march to `now` (arrivals, battles, work, returns). Called right after the city tick. */
export function settleMarches(a: CityAgg, now: number): void {
  const w = a.world;
  if (!w || !w.data.marches.length) return;
  const before = snapWorld(a);
  const ctx = worldCtx(a, now);
  const out = settleWorld(ctx, a.army, worldWallet(a), w.data, w.objs);
  if (!out.returned.length && !out.changed.size && !out.reports.length) return;
  for (const id of out.dirty) w.dirtySectors.add(sectorOfObj(id));
  const ms = new Map(w.data.marches.map((m) => [m.id, m]));
  for (const id of out.changed) {
    const m = ms.get(id);
    if (!m) continue;
    const t = out.turned.find((x) => x.id === id);
    a.events.push({ type: 'march.updated', id, k: m.k, st: m.st, ...(t ? { why: t.why } : {}) });
  }
  for (const rep of out.reports) {
    const rally = rep.kind === 'rally';
    if (rep.kind === 'pvp') {
      w.outbox.push({
        mail: {
          cat: 'report',
          title: rep.win ? 'mail.report.pvp.win.title' : 'mail.report.pvp.lose.title',
          body: 'mail.report.body',
          data: {
            params: { name: rep.city?.name ?? '', tag: rep.city?.tag ?? '@pvp.noTag' },
            report: rep,
          },
        },
        report: rep,
      });
      continue;
    }
    w.outbox.push({
      mail: {
        cat: 'report',
        title: rally
          ? 'mail.report.rally.title'
          : rep.win
            ? 'mail.report.win.title'
            : 'mail.report.lose.title',
        body: 'mail.report.body',
        data: {
          params: {
            target: rally ? '@world.titan.name' : `@world.beast.${rep.target.t}`,
            lv: rep.target.lv,
            ...(rep.rally ? { dmg: rep.rally.dmg, tier: rep.rally.tier } : {}),
          },
          report: rep,
        },
      },
      report: rep,
    });
  }
  for (const ch of out.storyFound) {
    a.events.push({ type: 'story.found', ch });
    w.outbox.push({
      mail: {
        cat: 'system',
        title: 'mail.story.found.title',
        body: 'mail.story.found.body',
        data: { params: { n: ch + 1, ch: storyTitle(ch) }, scene: ch },
        dedupeKey: `story:found:${ch}`,
      },
    });
  }
  for (const r of out.returned) {
    a.events.push({ type: 'march.done', id: r.march.id, k: r.march.k, res: r.res, art: r.art });
  }
  for (const [k, n] of Object.entries(out.stats)) addStat2(a, k, n);
  pushLevelUps(a, out.levelUps);
  auditWorld(
    a,
    before,
    'world.march',
    out.returned.map((r) => r.march.id).join(',') || undefined,
    out.returned.some((r) => r.art) ? { arts: out.returned.map((r) => r.art?.id).filter(Boolean) } : {},
    out.levelUps,
  );
}

/** Save changed objects and write queued mails (with `report.new` / `mail.new` events). */
export async function flushWorld(tx: Tx, a: CityAgg, now: number): Promise<void> {
  const w = a.world;
  if (!w) return;
  for (const o of w.objs.values()) {
    const sig = objSig(o);
    if (w.objSnap.get(o.id) === sig) continue;
    await saveObject(tx, w.state.id, o);
    w.objSnap.set(o.id, sig);
    w.dirtySectors.add(sectorOfObj(o.id));
  }
  for (const o of w.outbox) {
    const id = await sendMail(tx, a.playerId, now, o.mail);
    if (o.report)
      a.events.push({
        type: 'report.new',
        id: o.report.id,
        mailId: id,
        win: o.report.win,
        replay: o.report.replay,
      });
    a.events.push({ type: 'mail.new', id, cat: o.mail.cat === 'reward' ? 'system' : o.mail.cat });
  }
  w.outbox = [];
}

// ------------------------------------------------------------------ story

/** City effects of a story choice (prototype choice handlers): full furnace, survivors, Hope. */
export function applyStoryEffect(a: CityAgg, now: number, eff: StoryChoiceEffect): void {
  if (eff.fullFuel) {
    a.city.fuel = fuelMaxOf(a);
    refreshWarm(a, now);
  }
  for (let i = 0; i < (eff.survivors ?? 0); i++) addSurvivor(a);
  if (eff.hope) a.city.hope = Math.min(100, Math.max(0, a.city.hope + eff.hope));
}

/** The lead mail for the next chapter after a choice. */
export function queueLeadMail(a: CityAgg, next: { ch: number; heat: number | null } | null): void {
  if (!next) return;
  worldOf(a).outbox.push({
    mail: {
      cat: 'system',
      title: 'mail.story.lead.title',
      body: next.heat ? 'mail.story.leadHeat.body' : 'mail.story.lead.body',
      data: { params: { ch: storyTitle(next.ch), ...(next.heat ? { lvl: next.heat } : {}) } },
      dedupeKey: `story:lead:${next.ch}`,
    },
  });
}

/** Chapters explored (quest metric `storyExplored`). */
export const storyExplored = (a: CityAgg): number =>
  a.world ? a.world.data.story.done.length + a.world.data.story.pending.length : 0;

// ------------------------------------------------------------------ wire

const marchWire = ({ seed: _s, ...m }: WorldData['marches'][number]): MarchWire => m;

export function worldWire(a: CityAgg, now: number): WorldWire {
  const w = a.world;
  const hutLv = builtLvl(a, 'fishhut');
  if (!w) {
    return {
      stateId: 0,
      seed: 0,
      sectorsX: 0,
      sectorsY: 0,
      home: { x: 0, y: 0 },
      slot: -1,
      slots: 0,
      speed: 0,
      marches: [],
      sites: [],
      story: { done: [], choice: GAME_DATA.story.map(() => null), pending: [] },
      arts: [],
      fish: GAME_DATA.fishing.fish.map(() => 0),
      baitMax: baitMax(hutLv),
      baitAt: now,
      cast: null,
    };
  }
  const D = w.data;
  const cast = D.cast ? (({ seed: _s, ...c }) => c)(D.cast) : null;
  return {
    stateId: w.state.id,
    seed: w.state.seed,
    sectorsX: w.state.sectorsX,
    sectorsY: w.state.sectorsY,
    home: w.home,
    slot: w.slot,
    slots: slotsOf({ vip: vipLv(a) }),
    speed: speedOf({ roadsLv: a.ally?.tech.roads ?? 0 }, a.army, D),
    marches: D.marches.map(marchWire),
    sites: D.sites,
    story: D.story,
    arts: D.arts,
    fish: D.fish,
    baitMax: baitMax(hutLv),
    baitAt: D.baitAt,
    cast,
  };
}

/** Bait regenerates on read too, so the HUD count is current. */
export function tickBait(a: CityAgg, now: number): void {
  if (!a.world) return;
  const D = a.world.data;
  settleBait(worldCtx(a, now), worldWallet(a), D);
  // an abandoned cast lapses (its bait is spent)
  if (D.cast && now > D.cast.at + WORLD.fishing.castTtlSec * 1000) D.cast = null;
}
