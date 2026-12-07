/**
 * Online mode (M2): the server owns the city. The client simulates for feel and sends intents;
 * every answer carries the authoritative state, which is reconciled into the local city.
 *
 * - Requests run one at a time, in order, so each answer reflects every earlier intent and the
 *   optimistic effects of later ones are never undone by a stale answer.
 * - Gathering is reported in batches (every `flushEverySec`, before spending intents, on hide).
 * - A rejected intent rolls back by re-reading the full state.
 * - Server pushes (timers, storms, other devices) arrive over WebSocket and trigger a sync.
 */
import { CITY, en, t as tr, type I18nKey } from '@thawline/content';
import type {
  GameEvent,
  HarvestReportBody,
  HarvestResultBody,
  IntentResponse,
  PushMessage,
  PvpEvent,
  SyncPayload,
  WireReward,
} from '@thawline/shared';
import { nextAt } from '@thawline/shared';
import { City } from '../sim/city';
import type { Presenter } from '../sim/presenter';
import type { OfflineReport } from '../sim/save';
import type { CityAction } from '../sim/types';
import { ServerAlliancePort, isAllianceEvent, type AllianceEvent, type AlliancePort } from './alliance-port';
import { ApiError, newIdempotencyKey, type ApiClient } from './api';
import { ServerArmyPort, type ArmyPort } from './army-port';
import type { Analytics } from './analytics';
import type { IapStore } from './iap';
import { ServerPvpPort, isPvpEvent, type PvpPort } from './pvp-port';
import { ServerShopPort, type ShopPort } from './shop-port';
import { ServerWorldPort, type WorldPort } from './world-port';
import { HarvestLog } from './harvest';
import { applyServerState } from './reconcile';

export interface WebSocketLike {
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: { code: number }) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  send(data: string): void;
  close(): void;
}

export interface SessionOptions {
  flushEverySec?: number;
  /** Override for tests / native sockets; `null` disables push. */
  ws?: ((url: string) => WebSocketLike) | null;
  /** Timers (tests drive them by hand). */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  setInterval?: (fn: () => void, ms: number) => unknown;
}

export interface CityBoot {
  city: City;
  offline: OfflineReport | null;
  hadSave: boolean;
  /** Local play can wipe the save from the start screen; an online account cannot. */
  allowNewGame: boolean;
}

export type NetStatus = 'online' | 'offline';

export interface SessionHooks {
  /** Events in an answer's state (tick events of intents and syncs). */
  events?(events: GameEvent[]): void;
  /** A game event pushed over the socket (before the sync it triggers). */
  push?(event: GameEvent): void;
  /** An alliance event pushed over the socket (M5: chat, helps, gifts, rallies). */
  alliance?(event: AllianceEvent): void;
  /** A PvP event pushed over the socket (M6: a raid on its way or called off, scouts came). */
  pvp?(event: PvpEvent): void;
  status?(s: NetStatus): void;
}

const ONLINE_GAP_MS = 60_000;
/** How long after a march stage comes due the client asks for the state itself. */
const MARCH_GRACE_MS = 3000;

/** An intent answer carries the authoritative state next to its result. */
function isIntent<R>(res: unknown): res is IntentResponse<R> {
  if (!res || typeof res !== 'object') return false;
  const o = res as { state?: { serverNow?: unknown }; result?: unknown };
  return 'result' in o && !!o.state && typeof o.state.serverNow === 'number';
}

export class ServerSession {
  readonly log: HarvestLog;
  hooks: SessionHooks = {};
  private city: City | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private queued = 0;
  private needResync: 'none' | 'soft' | 'full' = 'none';
  /**
   * An answer's state was not applied because more requests were waiting (a later answer is
   * fresher). Not every later request applies one (a harvest with nothing new to report, a report
   * kept for a retry), so when the queue drains with this still set the state is read once more.
   */
  private skipped = false;
  /** Events of skipped answers, delivered with the next state that is applied. */
  private skippedEvents: GameEvent[] = [];
  /**
   * After a network error the state is read again on a timer, not at once: retrying as soon as the
   * queue drains would loop on a server that is down (and every client would hammer it when it
   * comes back). 2 s, doubling to 30 s; back to 0 once a request goes through.
   */
  private retryMs = 0;
  private retryPending = false;
  /**
   * Refusals in a row with no state applied in between. The first one reads the state again at
   * once (an intent the server turned down); a second means the read itself fails (a server error),
   * so the next read waits like after a network error instead of looping.
   */
  private refusals = 0;
  private ws: WebSocketLike | null = null;
  private wsOpen = false;
  private wsBackoff = 1000;
  private status: NetStatus = 'online';
  private hiddenAt = 0;
  private syncTimer = false;
  /** serverNow of the newest state applied (pushes about older changes are already covered). */
  private seenServerNow = 0;
  private closed = false;
  private readonly flushMs: number;
  private readonly st: (fn: () => void, ms: number) => unknown;
  private readonly si: (fn: () => void, ms: number) => unknown;

  constructor(
    readonly api: ApiClient,
    private readonly o: SessionOptions = {},
  ) {
    this.log = new HarvestLog(() => api.serverNow());
    this.log.onUrgent = () => this.flush();
    this.flushMs = (o.flushEverySec ?? 10) * 1000;
    this.st = o.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
    this.si = o.setInterval ?? ((fn, ms) => setInterval(fn, ms));
  }

  // ------------------------------------------------------------------ boot

  private prepared: { isNew: boolean; s: SyncPayload } | null = null;

  /** Log in and fetch the city (the boot screen retries this until it succeeds). */
  async prepare(): Promise<void> {
    const auth = await this.api.login();
    const s = await this.api.get<SyncPayload>('/me/sync');
    this.prepared = { isNew: auth.isNew, s };
  }

  async open(fx: Presenter): Promise<CityBoot> {
    if (!this.prepared) await this.prepare();
    const { isNew, s } = this.prepared!;
    this.prepared = null;
    const c = new City(s.city.seed, fx, s.city.profile);
    c.now = () => this.api.serverNow();
    c.serverAuth = true;
    c.log = this.log;
    this.log.ack(s.city.harvestSeq);
    applyServerState(c, s, { initial: true });
    c.onAction = (a) => this.onAction(a);
    this.city = c;
    const off = s.events.find((e): e is Extract<GameEvent, { type: 'offline' }> => e.type === 'offline');
    return {
      city: c,
      offline:
        off && off.secs >= CITY.offline.minSec
          ? { secs: off.secs, eff: off.eff, w: off.w, c: off.c, m: off.m, builds: off.builds }
          : null,
      hadSave: !isNew,
      allowNewGame: false,
    };
  }

  /** Start the background loops once the game is running. */
  attach(): void {
    this.si(() => this.tick(), 1000);
    this.connectWs();
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', () => this.onVisibility(document.hidden));
  }

  close(): void {
    this.closed = true;
    this.ws?.close();
  }

  /**
   * Sign out of this device: `before` runs while the session is still signed in (M7: the push
   * token is unregistered), then the socket closes and the tokens are forgotten.
   */
  async signOut(before?: () => Promise<void>): Promise<void> {
    await before?.().catch(() => undefined);
    this.close();
    this.api.forget();
  }

  /** Called by the game's save cadence (every 10 s and on hide): report gathering. */
  save(): void {
    this.flush();
  }

  /** An online account is not wiped from the start screen (account deletion is in settings). */
  reset(): void {}

  private tick(): void {
    if (this.log.age() >= this.flushMs) this.flush();
    this.marchDue();
  }

  /** The stage that last asked for a sync (one request per march stage). */
  private dueKey = '';

  /**
   * A march stage that came due is settled by the server's timer job, which pushes a sync. Should
   * that push be late or missing (no worker, a dropped socket), ask for the state once per stage.
   */
  private marchDue(): void {
    const c = this.city;
    if (!c || this.queued || this.status === 'offline') return;
    const now = this.api.serverNow();
    let due: { id: string; at: number } | null = null;
    for (const m of c.world.marches) {
      const at = nextAt(m);
      if (at + MARCH_GRACE_MS <= now && (!due || at < due.at)) due = { id: m.id, at };
    }
    if (!due || this.seenServerNow >= due.at + MARCH_GRACE_MS) return;
    const key = due.id + ':' + due.at;
    if (key === this.dueKey) return;
    this.dueKey = key;
    this.requestSync('soft');
  }

  onVisibility(hidden: boolean): void {
    if (hidden) {
      this.hiddenAt = Date.now();
      this.flush();
    } else if (this.hiddenAt && Date.now() - this.hiddenAt >= ONLINE_GAP_MS) {
      // the server ran an offline catch-up meanwhile; take everything from it
      this.hiddenAt = 0;
      this.requestSync('full');
    } else this.hiddenAt = 0;
  }

  // ------------------------------------------------------------------ queue

  /** Number of requests waiting or in flight. */
  get busy(): number {
    return this.queued;
  }

  /** Resolves when every queued request has finished (tests). */
  idle(): Promise<void> {
    return this.chain.then(() => undefined);
  }

  private enqueue(run: () => Promise<void>): void {
    // signed out, deleted, or this build is too old: nothing more goes to the server
    if (this.closed) return;
    this.queued++;
    this.chain = this.chain
      .then(run)
      .catch((e: unknown) => this.fail(e))
      .finally(() => {
        this.queued--;
        if (this.queued || this.closed) return;
        if (this.needResync !== 'none') {
          const full = this.needResync === 'full';
          this.needResync = 'none';
          this.enqueue(() => this.resync(full));
        } else if (this.skipped && !this.retryPending) {
          // the last answer that came back was not applied, and nothing after it was
          this.enqueue(() => this.resync(false));
        }
      });
  }

  /** Apply an answer's state unless later optimistic intents are still waiting to be sent. */
  private adopt(state: SyncPayload, full = false): void {
    const c = this.city;
    if (!c) return;
    this.refusals = 0;
    if (this.queued > 1 && !full) {
      this.skipped = true;
      this.skippedEvents.push(...state.events);
      return;
    }
    this.skipped = false;
    applyServerState(c, state, { full, pending: this.log.pending() });
    this.seenServerNow = Math.max(this.seenServerNow, state.serverNow);
    const events = this.skippedEvents.length ? [...this.skippedEvents, ...state.events] : state.events;
    this.skippedEvents = [];
    if (events.length) this.hooks.events?.(events);
  }

  private fail(e: unknown): void {
    if (e instanceof ApiError) {
      if (e.network) {
        this.setStatus('offline');
        this.toast('net.error.network');
        this.retryLater();
        return;
      }
      // this build is below the live minimum (M8): the update screen takes over, nothing more is sent
      if (e.code === 'update_required') {
        this.close();
        return;
      }
      this.setStatus('online');
      const key = 'net.error.' + e.code;
      this.toast(key in en ? (key as I18nKey) : 'net.error.generic');
      // a moment the shop may answer with an offer (M7; the server decides)
      if (e.code === 'not_enough_gems' || e.code === 'builders_busy') this.city?.onOffer?.(e.code);
      if (++this.refusals > 1) this.retryLater();
      else this.needResync = 'full';
      return;
    }
    console.error(e);
    this.needResync = 'full';
  }

  private toast(key: I18nKey): void {
    this.city?.fx.toast(tr(key), 'bad');
  }

  /** Read the full state again after a backoff (one timer at a time). */
  private retryLater(): void {
    this.needResync = 'none';
    if (this.retryPending) return;
    this.retryPending = true;
    this.retryMs = Math.min(30_000, this.retryMs ? this.retryMs * 2 : 2000);
    this.st(() => {
      this.retryPending = false;
      if (this.queued) this.needResync = 'full';
      else this.enqueue(() => this.resync(true));
    }, this.retryMs);
  }

  private setStatus(s: NetStatus): void {
    if (s === 'online') this.retryMs = 0;
    if (s === this.status) return;
    this.status = s;
    this.hooks.status?.(s);
  }

  /** Read the state again once the queue is idle (`full`: take everything from the server). */
  requestSync(kind: 'soft' | 'full'): void {
    if (this.queued) {
      if (kind === 'full' || this.needResync === 'none') this.needResync = kind;
      return;
    }
    this.enqueue(() => this.resync(kind === 'full'));
  }

  private async resync(full: boolean): Promise<void> {
    const s = await this.api.get<SyncPayload>('/me/sync');
    this.setStatus('online');
    this.adopt(s, full);
  }

  // ------------------------------------------------------------------ harvest

  /** Send collected gathering now (no-op when there is nothing to report). */
  flush(): void {
    if (this.log.empty) return;
    this.enqueue(() => this.sendHarvest());
  }

  private async sendHarvest(): Promise<void> {
    const r: HarvestReportBody | null = this.log.next();
    if (!r) return;
    let res: IntentResponse<HarvestResultBody>;
    try {
      res = await this.api.post<IntentResponse<HarvestResultBody>>('/city/harvest', r);
    } catch (e) {
      // keep the report for a same-seq retry; the server dedupes it
      if (e instanceof ApiError && e.network) {
        this.setStatus('offline');
        this.st(() => this.flush(), 5000);
        return;
      }
      throw e;
    }
    this.log.ack(r.seq);
    this.setStatus('online');
    this.adopt(res.state, res.result.clamped);
    for (const ch of res.result.chests) this.showChest(ch.idx, ch.reward);
  }

  private showChest(idx: number, r: WireReward): void {
    const c = this.city;
    const ch = c?.chests[idx];
    if (!c || !ch) return;
    const txt = ch.big
      ? tr('sim.float.chestBig', { g: r.g ?? 0, t: r.t ?? 0 })
      : tr('sim.float.chestSmall', { g: r.g ?? 0, w: r.w ?? 0, t: r.t ?? 0 });
    c.fx.float(ch.x, ch.y - 60, txt, '#bfefff', true);
    for (let k = 0; k < 6; k++) c.fx.flyIcon('gem', ch.x, ch.y - 30, k * 60);
    if (r.w) for (let k = 0; k < 3; k++) c.fx.flyIcon('wood', ch.x, ch.y - 30, 200 + k * 60);
  }

  // ------------------------------------------------------------------ intents

  private onAction(a: CityAction): void {
    switch (a.t) {
      case 'build':
        return this.intent('/build/start', { slot: a.slot });
      case 'pylon':
        return this.intent('/build/pylon', { x: a.x, y: a.y });
      case 'speedup':
        return this.intent('/build/speedup', { slot: a.slot, kind: a.kind }, newIdempotencyKey('speedup'));
      case 'research':
        return this.intent('/research/start', { id: a.id });
      case 'law':
        return this.intent('/laws/sign', { id: a.id });
      case 'job':
        return this.intent('/survivors/job', { idx: a.idx, job: a.job });
      case 'quest':
        return this.intent(
          '/quests/claim',
          { idx: a.idx },
          `quest:${this.api.playerId ?? ''}:${a.idx}`,
          'quest_incomplete',
        );
      case 'questSkip':
        return this.intent('/quests/skip', { idx: a.idx });
      case 'skill':
        return this.intent('/city/skill', { id: a.id });
      case 'builder':
        return this.intent('/builder/buy', {}, newIdempotencyKey('builder'));
    }
  }

  /**
   * Queue an intent. Collected gathering is reported first so the server sees the same stock the
   * player spent from. `retryOn` names an error worth one delayed retry (a quest the server
   * completes a moment later, when a timer lands on its own tick).
   */
  intent(path: string, body: unknown, idempotencyKey?: string, retryOn?: string): void {
    this.flush();
    this.enqueue(async () => {
      let res: IntentResponse;
      try {
        res = await this.api.post<IntentResponse>(path, body, { idempotencyKey });
      } catch (e) {
        if (!(retryOn && e instanceof ApiError && e.code === retryOn)) throw e;
        await new Promise<void>((ok) => this.st(ok, 1500));
        res = await this.api.post<IntentResponse>(path, body, { idempotencyKey });
      }
      this.setStatus('online');
      this.adopt(res.state);
    });
  }

  /**
   * Queue an intent whose result the caller needs (recruits and battles roll on the server).
   * Resolves with the result once its state is applied; rejects (after the usual error toast and
   * resync) when the server refuses it.
   */
  request<R>(path: string, body: unknown, idempotencyKey?: string): Promise<R> {
    this.flush();
    return new Promise<R>((resolve, reject) => {
      this.enqueue(async () => {
        try {
          const res = await this.api.post<IntentResponse<R> | R>(path, body, { idempotencyKey });
          this.setStatus('online');
          if (isIntent<R>(res)) {
            this.adopt(res.state);
            resolve(res.result);
          } else {
            // a plain result (no state): read the city once the queue is idle
            if (this.needResync === 'none') this.needResync = 'soft';
            resolve(res);
          }
        } catch (e) {
          reject(e instanceof Error ? e : new Error(String(e)));
          throw e;
        }
      });
    });
  }

  /** The army port for this session's city (call after `open`). */
  armyPort(city: City): ArmyPort {
    return new ServerArmyPort(this, city);
  }

  private world: ServerWorldPort | null = null;

  /** The world port for this session's city (call after `open`). */
  worldPort(city: City): WorldPort {
    this.world ??= new ServerWorldPort(this, city);
    return this.world;
  }

  private alliance: ServerAlliancePort | null = null;

  /** The alliance port for this session's city (call after `open`). */
  alliancePort(city: City): AlliancePort {
    this.alliance ??= new ServerAlliancePort(this, city);
    return this.alliance;
  }

  private pvp: ServerPvpPort | null = null;

  /** The PvP port for this session's city (call after `open`). */
  pvpPort(city: City): PvpPort {
    this.pvp ??= new ServerPvpPort(this, city);
    return this.pvp;
  }

  private shop: ServerShopPort | null = null;

  /** The shop and live-ops port for this session's city (call after `open`). */
  shopPort(city: City, iap: IapStore, analytics: Analytics | null): ShopPort {
    this.shop ??= new ServerShopPort(this, city, iap, analytics);
    return this.shop;
  }

  /** Send a JSON frame over the socket; false when it is not open (callers fall back to HTTP). */
  sendSocket(msg: object): boolean {
    if (!this.ws || !this.wsOpen) return false;
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  // ------------------------------------------------------------------ push

  private connectWs(): void {
    if (this.closed || this.o.ws === null) return;
    const make =
      this.o.ws ??
      (typeof WebSocket !== 'undefined' ? (u: string) => new WebSocket(u) as unknown as WebSocketLike : null);
    if (!make) return;
    let ws: WebSocketLike;
    try {
      ws = make(this.api.wsUrl());
    } catch {
      this.retryWs();
      return;
    }
    this.ws = ws;
    let ping: unknown = null;
    ws.onopen = () => {
      this.wsBackoff = 1000;
      if (this.ws === ws) this.wsOpen = true;
      ping = this.si(() => {
        try {
          ws.send('ping');
        } catch {
          /* closing */
        }
      }, 25_000);
    };
    ws.onmessage = (ev) => {
      try {
        this.onPush(JSON.parse(String(ev.data)) as PushMessage | AllianceEvent | PvpEvent);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onerror = () => undefined;
    ws.onclose = (ev) => {
      if (ping !== null) clearInterval(ping as ReturnType<typeof setInterval>);
      if (this.ws === ws) {
        this.ws = null;
        this.wsOpen = false;
      }
      if (this.closed) return;
      if (ev.code === 4401)
        void this.api.login().then(
          () => this.connectWs(),
          () => this.retryWs(),
        );
      else this.retryWs();
    };
  }

  private retryWs(): void {
    const d = this.wsBackoff;
    this.wsBackoff = Math.min(30_000, this.wsBackoff * 2);
    this.st(() => this.connectWs(), d);
  }

  onPush(m: PushMessage | AllianceEvent | PvpEvent): void {
    if (isAllianceEvent(m)) {
      this.hooks.alliance?.(m);
      // chat (and a moderator removing a line) changes nothing in the city; helps, gifts, rallies and membership do
      if (m.type !== 'alliance.chat' && m.type !== 'alliance.chat.deleted') this.debouncedSync();
      return;
    }
    if (isPvpEvent(m)) {
      // a raid on its way (or called off) changes my incoming list; scouts leave a mail
      this.hooks.pvp?.(m);
      this.debouncedSync();
      return;
    }
    // a refused socket message (chat rate, not in an alliance)
    const err = m as { type: string; code?: unknown };
    if (err.type === 'error') {
      const key = 'net.error.' + String(err.code ?? 'generic');
      this.toast(key in en ? (key as I18nKey) : 'net.error.generic');
      return;
    }
    switch (m.type) {
      case 'hello':
      case 'pong':
        return;
      case 'city.updated':
        // our own intents already carry the new state; another device's do not
        if (!this.queued && m.serverNow > this.seenServerNow) this.debouncedSync();
        return;
      default:
        this.hooks.push?.(m);
        this.debouncedSync();
    }
  }

  private debouncedSync(): void {
    if (this.syncTimer) return;
    this.syncTimer = true;
    this.st(() => {
      this.syncTimer = false;
      this.requestSync('soft');
    }, 400);
  }
}
