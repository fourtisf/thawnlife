/**
 * The world map's way to the source of truth (M4), like `ArmyPort` for the army screens.
 *
 * - Local play runs the shared world actions (`@thawline/shared` world module) on the prototype map
 *   of the city seed, with a seeded mulberry32 stream for march and cast seeds, and keeps a mailbox
 *   in the save. Marches settle from the sim tick (`sim/world.ts`).
 * - Online, every world intent waits for the server (`session.request`, no optimistic apply): the
 *   server owns march timing, battle and catch rolls. Shared objects come from `GET /world/view`,
 *   the mailbox from `/mail/*`.
 */
import { WORLD } from '@thawline/content';
import {
  ArmyError,
  buyBait,
  castLine,
  chooseStory,
  clamp,
  giveReward,
  mulberry32,
  recallMarch,
  resolveCast,
  sendMarch,
  siteOf,
  type CatchResult,
  type ChiefLevelUp,
  type CityTile,
  type FishCastResultBody,
  type GameEvent,
  type MailListBody,
  type MailWire,
  type March,
  type MarchSendResultBody,
  type MarchTarget,
  type MarchWire,
  type RivalDef,
  type Rng,
  type SendReq,
  type StoryChoiceResult,
  type WireReward,
  type WorldObj,
  type WorldViewBody,
} from '@thawline/shared';
import { announceLevelUps } from '../sim/army';
import type { City } from '../sim/city';
import { spawnWorker } from '../sim/systems';
import {
  addLocalMail,
  ensureLocalWorld,
  localObjMap,
  protoMapOf,
  refreshWorldInfo,
  worldCtx,
  worldWallet,
} from '../sim/world';
import { newIdempotencyKey } from './api';
import { armyErrorText } from './army-port';
import type { ServerSession } from './session';
import { unnamedChief } from '../hud/world-model';

/** World events (marches, reports, chapters, mail) the HUD announces. */
export type WorldEvent = Extract<
  GameEvent,
  { type: 'march.updated' | 'march.done' | 'report.new' | 'story.found' | 'mail.new' }
>;

export const isWorldEvent = (e: GameEvent): e is WorldEvent =>
  e.type === 'march.updated' ||
  e.type === 'march.done' ||
  e.type === 'report.new' ||
  e.type === 'story.found' ||
  e.type === 'mail.new';

/** Identity of a world event: the same event can arrive in an answer's state and over the socket. */
export function worldEventKey(e: WorldEvent): string {
  switch (e.type) {
    case 'march.updated':
      return `mu:${e.id}:${e.st}:${e.why ?? ''}`;
    case 'march.done':
      return `md:${e.id}`;
    case 'report.new':
      return `rn:${e.id}`;
    case 'story.found':
      return `sf:${e.ch}`;
    case 'mail.new':
      return `mn:${e.id}`;
  }
}

/** Drops world events already seen (bounded memory). */
export class EventDedup {
  private readonly seen = new Set<string>();
  constructor(private readonly cap = 500) {}

  /** The events not seen before, in order (world events and raids on my city are de-duplicated). */
  fresh<E extends GameEvent>(events: readonly E[]): E[] {
    const out: E[] = [];
    for (const e of events) {
      const k = isWorldEvent(e) ? worldEventKey(e) : e.type === 'raid.defended' ? `rd:${e.id}` : null;
      if (k !== null) {
        if (this.seen.has(k)) continue;
        this.seen.add(k);
        if (this.seen.size > this.cap) this.seen.delete(this.seen.values().next().value!);
      }
      out.push(e);
    }
    return out;
  }
}

/** A box of map units. */
export interface MapBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** An unresolved cast as the client sees it (never the seed). */
export type CastView = FishCastResultBody;

/** `READ ALL & CLAIM`: mails claimed and everything they held. */
export interface ClaimAllResult {
  ids: string[];
  reward: WireReward | null;
}

export interface WorldPort {
  readonly online: boolean;
  /** Shared objects known now (local: the whole prototype map; online: recent views). */
  objects(): ReadonlyMap<string, WorldObj>;
  /** Player cities in recent views (online). */
  cities(): readonly CityTile[];
  /** The prototype's simulated rivals (local only; raids arrive later). */
  rivals(): readonly RivalDef[];
  /** Bumped whenever objects or cities change. */
  readonly version: number;
  /** Load the shared objects in a box (online; local is a no-op). */
  refresh(box: MapBox): Promise<void>;
  send(req: SendReq): Promise<MarchWire | null>;
  recall(id: string): Promise<boolean>;
  choose(ch: number, choice: number): Promise<StoryChoiceResult | null>;
  cast(): Promise<CastView | null>;
  resolve(id: string, ok: boolean): Promise<CatchResult | null>;
  buyBait(): Promise<boolean>;
  mail(): Promise<MailListBody | null>;
  readMail(id: string): Promise<void>;
  claimMail(id: string): Promise<WireReward | null>;
  claimAllMail(): Promise<ClaimAllResult | null>;
}

const marchWire = ({ seed: _s, ...m }: March): MarchWire => m;

/** Sum of the attachments of `mails` (for the claim-all fly-out). */
export function sumAttachments(mails: readonly MailWire[]): WireReward | null {
  const out: Record<string, number> = {};
  let any = false;
  for (const m of mails) {
    const a = m.attachments;
    if (!a) continue;
    for (const [k, v] of Object.entries(a)) {
      if (typeof v !== 'number' || !v) continue;
      out[k] = (out[k] ?? 0) + v;
      any = true;
    }
  }
  return any ? (out as WireReward) : null;
}

function refused<T>(c: City, e: unknown, fallback: T): T {
  if (e instanceof ArmyError) {
    c.fx.toast(armyErrorText(e.code), 'bad');
    return fallback;
  }
  throw e;
}

/** Local play: grant a mail's attachments to the city. */
function grantLocal(c: City, r: WireReward): ChiefLevelUp[] {
  const W = worldWallet(c);
  const ups = giveReward(c.army, W, {
    w: r.w,
    c: r.c,
    m: r.m,
    g: r.g,
    t: r.t,
    a: r.a,
    pf: r.pf,
    xp: r.xp,
    sh: r.sh as Parameters<typeof giveReward>[2]['sh'],
  });
  if (r.tok) c.tokens += r.tok;
  if (r.bait) c.bait += r.bait;
  if (r.s5) c.sp5 += r.s5;
  if (r.s60) c.sp60 += r.s60;
  return ups;
}

/** Single-player: the shared world actions on the prototype map and the local mailbox. */
export class LocalWorldPort implements WorldPort {
  readonly online = false;
  private readonly rng: Rng;
  private cache: { src: Record<string, WorldObj>; map: Map<string, WorldObj> } | null = null;

  constructor(
    private readonly c: City,
    private readonly persist: () => void = () => undefined,
    rng?: Rng,
  ) {
    this.rng = rng ?? mulberry32((c.seed ^ Date.now() ^ 0x3c6ef372) >>> 0);
    ensureLocalWorld(c);
  }

  get version(): number {
    return 0;
  }

  objects(): ReadonlyMap<string, WorldObj> {
    const lw = this.c.lw ?? ensureLocalWorld(this.c);
    if (this.cache?.src !== lw.objs) this.cache = { src: lw.objs, map: localObjMap(lw) };
    return this.cache.map;
  }

  cities(): readonly CityTile[] {
    return [];
  }

  rivals(): readonly RivalDef[] {
    return protoMapOf(this.c.seed).rivals;
  }

  refresh(): Promise<void> {
    return Promise.resolve();
  }

  private seed(): number {
    return Math.floor(this.rng() * 0x7fffffff) >>> 0;
  }

  private nextId(prefix: string): string {
    const lw = this.c.lw ?? ensureLocalWorld(this.c);
    return `${prefix}${lw.seq++}`;
  }

  send(req: SendReq): Promise<MarchWire | null> {
    const c = this.c;
    try {
      refreshWorldInfo(c);
      let target: MarchTarget;
      if (req.tid.startsWith('site:')) {
        const s = siteOf(c.world, req.tid);
        if (!s) throw new ArmyError('bad_target');
        target = { kind: 'site', s };
      } else {
        const o = this.objects().get(req.tid);
        if (!o) throw new ArmyError('bad_target');
        target = { kind: 'obj', o };
      }
      const m = sendMarch(worldCtx(c), c.army, c.world, target, req, this.nextId('k'), this.seed());
      c.st2.marches = (c.st2.marches ?? 0) + 1;
      this.persist();
      return Promise.resolve(marchWire(m));
    } catch (e) {
      return Promise.resolve(refused(c, e, null));
    }
  }

  recall(id: string): Promise<boolean> {
    const c = this.c;
    try {
      recallMarch(worldCtx(c), c.world, id, localObjMap(c.lw ?? ensureLocalWorld(c)));
      this.persist();
      return Promise.resolve(true);
    } catch (e) {
      return Promise.resolve(refused(c, e, false));
    }
  }

  choose(ch: number, choice: number): Promise<StoryChoiceResult | null> {
    const c = this.c;
    try {
      const r = chooseStory(worldCtx(c), c.army, worldWallet(c), c.world, ch, choice);
      // city effects (server `applyStoryEffect`)
      const eff = r.effect;
      if (eff.fullFuel) {
        c.fuel = c.fuelMax();
        c.invalidateHeat();
      }
      for (let i = 0; i < (eff.survivors ?? 0); i++)
        spawnWorker(c, c.furnace.x + i * 20, c.furnace.y + 120, true);
      if (eff.hope) c.hope = clamp(c.hope + eff.hope, 0, 100);
      announceLevelUps(c, r.levelUps);
      if (r.next)
        addLocalMail(c, {
          cat: 'system',
          title: 'mail.story.lead.title',
          body: r.next.heat ? 'mail.story.leadHeat.body' : 'mail.story.lead.body',
          params: { ch: `@story.c${r.next.ch}.title`, ...(r.next.heat ? { lvl: r.next.heat } : {}) },
          scene: null,
          attachments: null,
          report: null,
        });
      this.persist();
      return Promise.resolve(r);
    } catch (e) {
      return Promise.resolve(refused(c, e, null));
    }
  }

  cast(): Promise<CastView | null> {
    const c = this.c;
    try {
      const { seed: _s, ...cast } = castLine(
        worldCtx(c),
        worldWallet(c),
        c.world,
        this.nextId('f'),
        this.seed(),
      );
      this.persist();
      return Promise.resolve(cast);
    } catch (e) {
      return Promise.resolve(refused(c, e, null));
    }
  }

  resolve(id: string, ok: boolean): Promise<CatchResult | null> {
    const c = this.c;
    try {
      const r = resolveCast(worldCtx(c), c.army, worldWallet(c), c.world, id, ok);
      if (r.ok) c.st2.fish = (c.st2.fish ?? 0) + 1;
      announceLevelUps(c, r.levelUps);
      this.persist();
      return Promise.resolve(r);
    } catch (e) {
      return Promise.resolve(refused(c, e, null));
    }
  }

  buyBait(): Promise<boolean> {
    const c = this.c;
    try {
      buyBait(worldWallet(c));
      this.persist();
      return Promise.resolve(true);
    } catch (e) {
      return Promise.resolve(refused(c, e, false));
    }
  }

  mail(): Promise<MailListBody | null> {
    const c = this.c;
    const lw = c.lw ?? ensureLocalWorld(c);
    const now = c.now();
    lw.mail = lw.mail.filter((m) => m.expiresAt > now);
    c.mailUnread = lw.mail.filter((m) => !m.read).length;
    return Promise.resolve({ mails: lw.mail.map((m) => ({ ...m })), unread: c.mailUnread });
  }

  readMail(id: string): Promise<void> {
    const c = this.c;
    const m = c.lw?.mail.find((x) => x.id === id);
    if (m && !m.read) {
      m.read = true;
      c.mailUnread = c.lw!.mail.filter((x) => !x.read).length;
      this.persist();
    }
    return Promise.resolve();
  }

  claimMail(id: string): Promise<WireReward | null> {
    const c = this.c;
    const m = c.lw?.mail.find((x) => x.id === id);
    try {
      if (!m) throw new ArmyError('mail_not_found');
      if (!m.attachments) throw new ArmyError('nothing_to_claim');
      if (m.claimed) throw new ArmyError('already_claimed');
      m.claimed = true;
      m.read = true;
      announceLevelUps(c, grantLocal(c, m.attachments));
      c.mailUnread = c.lw!.mail.filter((x) => !x.read).length;
      this.persist();
      return Promise.resolve(m.attachments);
    } catch (e) {
      return Promise.resolve(refused(c, e, null));
    }
  }

  claimAllMail(): Promise<ClaimAllResult | null> {
    const c = this.c;
    const lw = c.lw ?? ensureLocalWorld(c);
    const now = c.now();
    const take = lw.mail.filter((m) => m.attachments && !m.claimed && m.expiresAt > now);
    const ups: ChiefLevelUp[] = [];
    for (const m of take) {
      m.claimed = true;
      m.read = true;
      ups.push(...grantLocal(c, m.attachments!));
    }
    announceLevelUps(c, ups);
    c.mailUnread = lw.mail.filter((x) => !x.read).length;
    this.persist();
    return Promise.resolve({ ids: take.map((m) => m.id), reward: sumAttachments(take) });
  }
}

/** Objects kept from recent views (online); older ones are dropped first. */
const OBJ_CAP = 4000;

const inBox = (b: MapBox, x: number, y: number): boolean =>
  x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h;

/** Online: every world intent waits for the server; objects come from `GET /world/view`. */
export class ServerWorldPort implements WorldPort {
  readonly online = true;
  private objs = new Map<string, WorldObj>();
  private tiles: CityTile[] = [];
  private v = 0;
  private mails: MailWire[] = [];

  constructor(
    private readonly s: ServerSession,
    private readonly c: City,
  ) {}

  get version(): number {
    return this.v;
  }

  objects(): ReadonlyMap<string, WorldObj> {
    return this.objs;
  }

  cities(): readonly CityTile[] {
    return this.tiles;
  }

  rivals(): readonly RivalDef[] {
    return [];
  }

  async refresh(box: MapBox): Promise<void> {
    const q = (n: number) => String(Math.round(n));
    const b = {
      x: box.x,
      y: box.y,
      w: Math.min(box.w, WORLD.view.maxW),
      h: Math.min(box.h, WORLD.view.maxH),
    };
    let v: WorldViewBody;
    try {
      v = await this.s.api.get<WorldViewBody>(`/world/view?x=${q(b.x)}&y=${q(b.y)}&w=${q(b.w)}&h=${q(b.h)}`);
    } catch {
      return; // the next refresh tries again
    }
    this.adoptView(b, v);
  }

  /** Merge a view: objects inside the box are replaced by what the server sent. */
  adoptView(b: MapBox, v: WorldViewBody): void {
    const seen = new Set<string>();
    for (const o of v.objs) {
      seen.add(o.id);
      const prev = this.objs.get(o.id);
      if (prev) this.objs.delete(o.id);
      this.objs.set(o.id, {
        id: o.id,
        k: o.k,
        t: o.t as WorldObj['t'],
        lv: o.lv,
        x: o.x,
        y: o.y,
        left: o.left,
        readyAt: o.readyAt,
        occ: o.busy ? 'busy' : null,
        hp: o.hp,
      });
    }
    for (const [id, o] of this.objs) if (!seen.has(id) && inBox(b, o.x, o.y)) this.objs.delete(id);
    while (this.objs.size > OBJ_CAP) this.objs.delete(this.objs.keys().next().value!);
    const named = v.cities.map((c) => (c.name.trim() ? c : { ...c, name: unnamedChief(c.id) }));
    this.tiles = [...this.tiles.filter((t) => !inBox(b, t.x, t.y)), ...named].slice(-400);
    this.v++;
  }

  private async req<R>(path: string, body: unknown, key?: string): Promise<R | null> {
    try {
      return await this.s.request<R>(path, body, key);
    } catch {
      return null; // the session already showed the error and resyncs
    }
  }

  async send(req: SendReq): Promise<MarchWire | null> {
    const body = { k: req.k, tid: req.tid, ...(req.n ? { n: req.n } : {}), hero: req.hero ?? null };
    const r = await this.req<MarchSendResultBody>('/march/send', body, newIdempotencyKey('march'));
    return r?.march ?? null;
  }

  async recall(id: string): Promise<boolean> {
    return !!(await this.req<{ march: MarchWire }>('/march/recall', { id }));
  }

  choose(ch: number, choice: number): Promise<StoryChoiceResult | null> {
    return this.req<StoryChoiceResult>('/story/choose', { ch, choice }, newIdempotencyKey('story'));
  }

  cast(): Promise<CastView | null> {
    return this.req<CastView>('/fishing/cast', {}, newIdempotencyKey('cast'));
  }

  resolve(id: string, ok: boolean): Promise<CatchResult | null> {
    return this.req<CatchResult>('/fishing/resolve', { id, ok }, newIdempotencyKey('catch'));
  }

  async buyBait(): Promise<boolean> {
    return !!(await this.req<{ bait: number }>('/fishing/bait', {}, newIdempotencyKey('bait')));
  }

  async mail(): Promise<MailListBody | null> {
    try {
      const r = await this.s.api.get<MailListBody>('/mail/list');
      this.mails = r.mails;
      this.c.mailUnread = r.unread;
      return r;
    } catch {
      this.c.fx.toast(armyErrorText('network'), 'bad');
      return null;
    }
  }

  async readMail(id: string): Promise<void> {
    const m = this.mails.find((x) => x.id === id);
    if (m?.read) return;
    if (m) m.read = true;
    this.c.mailUnread = Math.max(0, this.c.mailUnread - 1);
    try {
      await this.s.api.post('/mail/read', { id });
    } catch {
      /* the next list shows the truth */
    }
  }

  async claimMail(id: string): Promise<WireReward | null> {
    const r = await this.req<{ id: string; reward: WireReward }>('/mail/claim', { id }, `mail:${id}`);
    if (!r) return null;
    const m = this.mails.find((x) => x.id === id);
    if (m) m.claimed = m.read = true;
    return r.reward;
  }

  async claimAllMail(): Promise<ClaimAllResult | null> {
    const r = await this.req<{ claimed: string[]; reward?: WireReward }>(
      '/mail/claimAll',
      {},
      newIdempotencyKey('mailAll'),
    );
    if (!r) return null;
    const got = this.mails.filter((m) => r.claimed.includes(m.id));
    for (const m of got) m.claimed = m.read = true;
    // the server totals what it granted; older servers only list the ids
    return { ids: r.claimed, reward: r.reward ?? sumAttachments(got) };
  }
}
