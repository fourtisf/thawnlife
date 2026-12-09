import { describe, expect, it } from 'vitest';
import { CITY } from '@thawline/content';
import {
  ARMY_INTENT_TYPES,
  applyArmyIntent,
  armyIntentPath,
  expeditionBattle,
  grantHero,
  mulberry32,
  recruit,
  type ArmyIntent,
  type SyncPayload,
} from '@thawline/shared';
import { armyCtx, cityWallet } from '../src/sim/army';
import { ApiClient, ApiError } from '../src/net/api';
import { HarvestLog } from '../src/net/harvest';
import { ServerSession, type WebSocketLike } from '../src/net/session';
import { deviceId, memoryStore } from '../src/net/storage';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { payloadOf } from './support/payload';
import type { MailWire, MarchWire, WorldObjWire } from '@thawline/shared';

// ------------------------------------------------------------------ fake server

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
}

type Handler = (c: Call) => { status?: number; body: unknown } | 'network';

function fakeFetch(handler: Handler, calls: Call[]): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    const path = url.replace('http://api.test', '');
    const call: Call = {
      method: init.method ?? 'GET',
      path,
      body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
      headers: (init.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const r = handler(call);
    if (r === 'network') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
}

const tokens = (n: number, isNew = false) => ({
  playerId: 'p1',
  isNew,
  accessToken: 'acc' + n,
  refreshToken: 'ref' + n,
  expiresIn: 900,
});

// ------------------------------------------------------------------ harvest log

describe('HarvestLog', () => {
  it('batches gathering into a report and re-sends an unacknowledged one unchanged', () => {
    const log = new HarvestLog(() => 1000);
    expect(log.empty).toBe(true);
    for (let i = 0; i < 6; i++) log.gathered('tree', 3, i < 4);
    log.gathered('coal', 1, true);
    log.delivered('wood');
    log.delivered('coal');
    log.chestOpened(2);
    log.chestOpened(2);
    log.killed('wolf');
    const r = log.next()!;
    expect(r).toMatchObject({
      seq: 1,
      chiefChops: 4,
      chiefMines: 1,
      delivered: { w: 1, c: 1 },
      chests: [2],
      kills: { wolf: 1, wraith: 0 },
    });
    // one entry is capped at a full tree
    expect(r.chops).toEqual([
      [3, CITY.gather.logsPerTree],
      [3, 6 - CITY.gather.logsPerTree],
    ]);
    log.delivered('wood');
    expect(log.next()).toBe(r);
    expect(log.pending()).toMatchObject({
      wood: 2,
      coal: CITY.gather.coalPerLump,
      meat: CITY.kills.wolfMeat,
    });
    log.ack(1);
    const r2 = log.next()!;
    expect(r2.seq).toBe(2);
    expect(r2.delivered).toEqual({ w: 1, c: 0 });
    log.ack(2);
    expect(log.empty).toBe(true);
    expect(log.next()).toBeNull();
  });
});

// ------------------------------------------------------------------ api client

describe('ApiClient', () => {
  it('logs in as the device guest, keeps the refresh token and re-auths once on 401', async () => {
    const calls: Call[] = [];
    let n = 0;
    let expired = false;
    const store = memoryStore();
    const api = new ApiClient({
      baseUrl: 'http://api.test/',
      store,
      fetch: fakeFetch((c) => {
        if (c.path === '/auth/guest') return { body: tokens(++n, true) };
        if (c.path === '/auth/refresh') return { body: tokens(++n) };
        if (c.path === '/me/x') {
          if (c.headers.authorization === 'Bearer acc1' && !expired) {
            expired = true;
            return { status: 401, body: { error: 'token_invalid' } };
          }
          return { body: { ok: c.headers.authorization } };
        }
        return { status: 404, body: { error: 'nope' } };
      }, calls),
    });
    const t = await api.login();
    expect(t.isNew).toBe(true);
    expect(calls[0]!.body).toEqual({ deviceId: deviceId(store) });
    expect(store.get('thaw.refresh')).toBe('ref1');
    const r = await api.get<{ ok: string }>('/me/x');
    // 401 → refresh with the stored token → retried with the new access token
    expect(r.ok).toBe('Bearer acc2');
    expect(calls.map((c) => c.path)).toEqual(['/auth/guest', '/me/x', '/auth/refresh', '/me/x']);
    expect(calls[2]!.body).toEqual({ refreshToken: 'ref1' });
  });

  it('falls back to the guest login when the refresh token is rejected', async () => {
    const calls: Call[] = [];
    const store = memoryStore({ 'thaw.refresh': 'stale-token-0000000000' });
    const api = new ApiClient({
      baseUrl: 'http://api.test',
      store,
      fetch: fakeFetch((c) => {
        if (c.path === '/auth/refresh') return { status: 401, body: { error: 'refresh_reused' } };
        return { body: tokens(9, false) };
      }, calls),
    });
    await api.login();
    expect(calls.map((c) => c.path)).toEqual(['/auth/refresh', '/auth/guest']);
    expect(store.get('thaw.refresh')).toBe('ref9');
  });

  it('after forgetDevice a rejected request does not sign in again or store a token', async () => {
    const calls: Call[] = [];
    const store = memoryStore();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const api = new ApiClient({
      baseUrl: 'http://api.test',
      store,
      fetch: (async (url: string, init: RequestInit) => {
        // the request is on the wire while the account is deleted, then the server rejects it
        if (url.endsWith('/me/x')) await gate;
        return fakeFetch((c) => {
          if (c.path === '/auth/guest') return { body: tokens(1, true) };
          return { status: 401, body: { error: 'token_invalid' } };
        }, calls)(url, init);
      }) as unknown as typeof fetch,
    });
    await api.login();
    const inFlight = api.get('/me/x');
    api.forgetDevice();
    release();
    await expect(inFlight).rejects.toMatchObject({ status: 401 });
    await expect(api.get('/me/y')).rejects.toMatchObject({ code: 'signed_out' });
    await expect(api.login()).rejects.toMatchObject({ code: 'signed_out' });
    expect(calls.map((c) => c.path)).toEqual(['/auth/guest', '/me/x']);
    expect(store.get('thaw.refresh')).toBeNull();
  });

  it('maps errors, sends idempotency keys and samples the server clock', async () => {
    let local = 10_000;
    const api = new ApiClient({
      baseUrl: 'http://api.test',
      store: memoryStore(),
      now: () => local,
      fetch: fakeFetch((c) => {
        local += 40; // 40 ms round trip
        if (c.path === '/auth/guest') return { body: tokens(1) };
        if (c.path === '/bad') return { status: 409, body: { error: 'builders_busy', message: 'busy' } };
        if (c.path === '/down') return 'network';
        return { body: { serverNow: 50_000, key: c.headers['idempotency-key'] ?? null } };
      }, []),
    });
    const r = await api.post<{ key: string }>('/ok', {}, { idempotencyKey: 'k1' });
    expect(r.key).toBe('k1');
    expect(api.serverNow() - local).toBe(50_000 - (local - 20));
    await expect(api.post('/bad')).rejects.toMatchObject({ code: 'builders_busy', status: 409 });
    const e = await api.get('/down').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).network).toBe(true);
  });

  it('names the build on every request (X-Client), auth included', async () => {
    const calls: Call[] = [];
    const api = new ApiClient({
      baseUrl: 'http://api.test',
      store: memoryStore(),
      client: 'android/1.2.3',
      fetch: fakeFetch((c) => ({ body: c.path === '/auth/guest' ? tokens(1) : {} }), calls),
    });
    await api.get('/me/sync');
    expect(calls.map((c) => [c.path, c.headers['x-client']])).toEqual([
      ['/auth/guest', 'android/1.2.3'],
      ['/me/sync', 'android/1.2.3'],
    ]);
  });

  it('lets a request outlive the page when asked, within the browsers’ keepalive budget', async () => {
    const seen: [string, boolean | undefined][] = [];
    const inner = fakeFetch((c) => ({ body: c.path === '/auth/guest' ? tokens(1) : {} }), []);
    const api = new ApiClient({
      baseUrl: 'http://api.test',
      store: memoryStore(),
      fetch: ((url: string, init: RequestInit) => {
        seen.push([url.replace('http://api.test', ''), init.keepalive]);
        return inner(url, init);
      }) as unknown as typeof fetch,
    });
    await api.post('/analytics/batch', { events: [] }, { keepalive: true });
    await api.post('/analytics/batch', { events: [], pad: 'x'.repeat(70_000) }, { keepalive: true });
    await api.post('/analytics/batch', { events: [] });
    expect(seen).toEqual([
      ['/auth/guest', undefined],
      ['/analytics/batch', true],
      ['/analytics/batch', undefined],
      ['/analytics/batch', undefined],
    ]);
  });
});

// ------------------------------------------------------------------ session

/** Scripted server: answers with `payloadOf(city)` after applying simple economy rules. */
type Route = (c: Call, state: () => SyncPayload) => { status?: number; body: unknown } | null;

function harness(
  opts: {
    reject?: Record<string, string>;
    down?: Set<string>;
    onCall?: (c: Call) => void;
    /** Extra server routes (world, mail, fishing). */
    route?: Route;
  } = {},
) {
  const calls: Call[] = [];
  const toasts: string[] = [];
  const presenter: Presenter = { ...nullPresenter(), toast: (h) => void toasts.push(h) };
  const serverCity = new City(4242, nullPresenter(), 'production');
  const T = { now: 1_780_000_000_000 };
  serverCity.now = () => T.now;
  let seq = 0;
  const state = (): SyncPayload => {
    const s = payloadOf(serverCity, T.now);
    s.city.harvestSeq = seq;
    return s;
  };
  const timers: (() => void)[] = [];
  const ticks: (() => void)[] = [];
  const api = new ApiClient({
    baseUrl: 'http://api.test',
    store: memoryStore(),
    now: () => T.now,
    fetch: fakeFetch((c) => {
      opts.onCall?.(c);
      if (opts.down?.has(c.path)) return 'network';
      if (c.path === '/auth/guest') return { body: tokens(1) };
      if (c.path === '/me/sync') return { body: state() };
      const rej = opts.reject?.[c.path];
      if (rej) return { status: 409, body: { error: rej } };
      const routed = opts.route?.(c, state);
      if (routed) return routed;
      if (c.path === '/city/harvest') {
        const b = c.body as { seq: number; delivered: { w: number; c: number } };
        const dup = b.seq <= seq;
        if (!dup) {
          seq = b.seq;
          serverCity.wood += b.delivered.w;
          serverCity.coal += b.delivered.c * CITY.gather.coalPerLump;
        }
        return {
          body: {
            result: { duplicate: dup, clamped: false, accepted: {}, chests: [], rngSeed: 1 },
            state: state(),
          },
        };
      }
      if (c.path === '/build/start') {
        serverCity.wood -= 50;
        return { body: { result: { slot: (c.body as { slot: string }).slot }, state: state() } };
      }
      // army: the shared rules on the server's own army (server RNG for recruits and battles)
      const W = cityWallet(serverCity);
      if (c.path === '/heroes/recruit') {
        const r = recruit(
          armyCtx(serverCity),
          serverCity.army,
          W,
          (c.body as { n: 1 | 10 }).n,
          mulberry32(5),
        );
        return { body: { result: r, state: state() } };
      }
      if (c.path === '/expedition/battle') {
        const r = expeditionBattle(armyCtx(serverCity), serverCity.army, W, mulberry32(5));
        return { body: { result: r, state: state() } };
      }
      const t = ARMY_INTENT_TYPES.find((x) => armyIntentPath(x) === c.path);
      if (t) {
        const r = applyArmyIntent(armyCtx(serverCity), serverCity.army, W, { t, ...c.body } as ArmyIntent);
        return { body: { result: r, state: state() } };
      }
      return { body: { result: null, state: state() } };
    }, calls),
  });
  const session = new ServerSession(api, {
    ws: null,
    setTimeout: (fn) => void timers.push(fn),
    setInterval: (fn) => void ticks.push(fn),
  });
  return { calls, toasts, presenter, serverCity, session, api, timers, ticks, T };
}

describe('ServerSession', () => {
  it('boots the city from the server and runs on server time', async () => {
    const h = harness();
    h.serverCity.wood = 777;
    const boot = await h.session.open(h.presenter);
    expect(boot.city.serverAuth).toBe(true);
    expect(boot.city.wood).toBe(777);
    expect(boot.allowNewGame).toBe(false);
    expect(boot.city.now()).toBe(h.T.now);
  });

  it('reports gathering before an intent and applies the answer', async () => {
    const h = harness();
    h.serverCity.wood = 100;
    const { city } = await h.session.open(h.presenter);
    city.log!.delivered('wood');
    city.wood += 1; // what the sim does on delivery
    city.onAction!({ t: 'build', slot: 'sawmill' });
    await h.session.idle();
    expect(
      h.calls.filter((c) => c.method === 'POST' && !c.path.startsWith('/auth')).map((c) => c.path),
    ).toEqual(['/city/harvest', '/build/start']);
    expect(city.wood).toBe(100 + 1 - 50);
    expect(h.session.log.empty).toBe(true);
  });

  it('backs off while the server is unreachable, then reads the state again', async () => {
    const down = new Set<string>();
    const h = harness({ down });
    h.serverCity.wood = 300;
    const { city } = await h.session.open(h.presenter);
    down.add('/build/start');
    down.add('/me/sync');
    const before = h.calls.length;
    city.onAction!({ t: 'build', slot: 'sawmill' });
    // without a backoff this never settles: each failed re-read queued the next one at once
    await h.session.idle();
    await h.session.idle();
    expect(h.calls.length - before).toBe(1);
    expect(h.timers.length).toBe(1);
    // still down: the next try waits again (one timer at a time)
    h.timers.shift()!();
    await h.session.idle();
    expect(h.calls.length - before).toBe(2);
    expect(h.timers.length).toBe(1);
    // back up: the retry reads the server's state, undoing the optimistic build
    down.clear();
    h.timers.shift()!();
    await h.session.idle();
    expect(h.calls.at(-1)!.path).toBe('/me/sync');
    expect(city.wood).toBe(300);
  });

  it('rolls back a rejected intent from the full server state and tells the player', async () => {
    const h = harness({ reject: { '/research/start': 'lab_required' } });
    h.serverCity.wood = 300;
    const { city } = await h.session.open(h.presenter);
    city.wood = 120; // optimistic local spend
    city.onAction!({ t: 'research', id: 'axes' });
    await h.session.idle();
    await h.session.idle();
    expect(h.toasts).toContain('Build the Research Lab first');
    expect(h.calls.at(-1)!.path).toBe('/me/sync');
    expect(city.wood).toBe(300);
  });

  it('applies an answer whose adopt was skipped when nothing after it adopted (an empty harvest)', async () => {
    const h = harness({
      route: (c, state) => {
        if (c.path !== '/mail/claimAll') return null;
        h.serverCity.gems += 50;
        const s = state();
        s.events = [{ type: 'quest.done', idx: 0 }];
        return { body: { result: { n: 1, reward: { g: 50 } }, state: s } };
      },
    });
    const { city } = await h.session.open(h.presenter);
    const events: string[] = [];
    h.session.hooks = { events: (e) => void events.push(...e.map((x) => x.type)) };
    const g0 = city.gems;
    city.log!.delivered('coal');
    h.session.flush();
    // the claim's answer arrives while more requests wait, so it is not applied on its own
    const claim = h.session.request('/mail/claimAll', {});
    // the 10 s save: a harvest whose report the first one already carries (it adopts nothing)
    h.session.save();
    await claim;
    await h.session.idle();
    await h.session.idle();
    const paths = h.calls.map((c) => c.path).filter((p) => p !== '/auth/guest');
    expect(paths.slice(-3)).toEqual(['/city/harvest', '/mail/claimAll', '/me/sync']);
    expect(city.gems).toBe(g0 + 50);
    // the skipped answer's events are delivered with the state that is applied
    expect(events.filter((e) => e === 'quest.done')).toHaveLength(1);
  });

  it('keeps a harvest report that failed in transit and re-sends it with the same seq', async () => {
    const down = new Set(['/city/harvest']);
    const h = harness({ down });
    const { city } = await h.session.open(h.presenter);
    city.log!.delivered('coal');
    h.session.flush();
    await h.session.idle();
    const first = h.calls.filter((c) => c.path === '/city/harvest');
    expect(first.length).toBe(1);
    expect(h.session.log.hasInflight).toBe(true);
    down.clear();
    h.timers.shift()!(); // the 5 s retry
    await h.session.idle();
    const sent = h.calls.filter((c) => c.path === '/city/harvest');
    expect(sent.length).toBe(2);
    expect(sent[1]!.body).toEqual(sent[0]!.body);
    expect(h.session.log.empty).toBe(true);
  });

  it('claims quests with a stable idempotency key and ignores pushes it already has', async () => {
    const h = harness();
    const { city } = await h.session.open(h.presenter);
    city.onAction!({ t: 'quest', idx: 0 });
    await h.session.idle();
    const claim = h.calls.find((c) => c.path === '/quests/claim')!;
    expect(claim.headers['idempotency-key']).toBe('quest:p1:0');
    const before = h.calls.length;
    h.session.onPush({ type: 'city.updated', serverNow: h.T.now });
    expect(h.timers.length).toBe(0);
    h.session.onPush({ type: 'timer.done', kind: 'build', ref: 'b:sawmill', lvl: 2 });
    h.timers.shift()!();
    await h.session.idle();
    expect(h.calls.length).toBe(before + 1);
    expect(h.calls.at(-1)!.path).toBe('/me/sync');
  });
});

// keep the WebSocketLike type exercised (native sockets plug in through it)
const _ws: WebSocketLike | null = null;
void _ws;

// ------------------------------------------------------------------ army

describe('ServerSession army', () => {
  it('applies army intents at once and queues them, with an Idempotency-Key where required', async () => {
    const h = harness();
    grantHero(h.serverCity.army, 'sera');
    grantHero(h.serverCity.army, 'bram');
    h.serverCity.army.afkAt = h.T.now - 2 * 3_600_000;
    const { city } = await h.session.open(h.presenter);
    const port = h.session.armyPort(city);
    expect(port.online).toBe(true);
    expect(port.act({ t: 'heroes.leader', id: 'bram' })).not.toBeNull();
    expect(city.hero).toBe('bram');
    const wood = city.wood;
    expect(port.act({ t: 'afk.collect' })).not.toBeNull();
    expect(city.wood).toBeGreaterThan(wood);
    await h.session.idle();
    const sent = h.calls.filter((c) => c.method === 'POST' && !c.path.startsWith('/auth'));
    expect(sent.map((c) => c.path)).toEqual(['/heroes/leader', '/afk/collect']);
    expect(sent[0]!.body).toEqual({ id: 'bram' });
    expect(sent[0]!.headers['idempotency-key']).toBeUndefined();
    expect(sent[1]!.headers['idempotency-key']).toMatch(/^afk\.collect:/);
    expect(city.hero).toBe('bram');
    expect(h.serverCity.army.leader).toBe('bram');
  });

  it('a stale answer does not undo a later optimistic intent still in the queue', async () => {
    let clientLvl = -1;
    let city: City | null = null;
    let n = 0;
    const h = harness({
      onCall: (c) => {
        if (c.path === '/heroes/levelup' && ++n === 2) clientLvl = city!.army.heroes.sera!.lvl;
      },
    });
    grantHero(h.serverCity.army, 'sera');
    h.serverCity.tomes = 100;
    city = (await h.session.open(h.presenter)).city;
    const port = h.session.armyPort(city);
    port.act({ t: 'heroes.levelup', id: 'sera' });
    port.act({ t: 'heroes.levelup', id: 'sera' });
    expect(city.army.heroes.sera!.lvl).toBe(3);
    await h.session.idle();
    // when the second request left, the first answer (Lv.2) had arrived but was not applied
    expect(clientLvl).toBe(3);
    expect(city.army.heroes.sera!.lvl).toBe(3);
    expect(city.tomes).toBe(h.serverCity.tomes);
  });

  it('recruits wait for the server roll and resolve with its result', async () => {
    const h = harness();
    h.serverCity.gems = 1000;
    const { city } = await h.session.open(h.presenter);
    const port = h.session.armyPort(city);
    const p = port.recruit(10);
    expect(city.gems).toBe(1000); // nothing is rolled or spent locally
    const r = await p;
    expect(r.ids).toHaveLength(10);
    expect(city.gems).toBe(100);
    for (const id of r.ids) expect(city.army.heroes[id]?.stars).toBeGreaterThan(0);
    const call = h.calls.find((c) => c.path === '/heroes/recruit')!;
    expect(call.body).toEqual({ n: 10 });
    expect(call.headers['idempotency-key']).toMatch(/^recruit:/);
  });

  it('renames the Chief at once and sends it to the server; an invalid name is refused locally', async () => {
    const h = harness();
    const { city } = await h.session.open(h.presenter);
    const port = h.session.armyPort(city);
    expect(port.rename('X')).toBe(false);
    expect(h.toasts).toContain('Name must be 2–16 letters or numbers');
    expect(port.rename('Ice Warden')).toBe(true);
    expect(city.chiefName).toBe('Ice Warden');
    await h.session.idle();
    const call = h.calls.find((c) => c.path === '/account/name')!;
    expect(call.body).toEqual({ name: 'Ice Warden' });
  });

  it('a refused recruit rejects, toasts the reason and resyncs', async () => {
    const h = harness({ reject: { '/heroes/recruit': 'not_enough_gems' } });
    const { city } = await h.session.open(h.presenter);
    const port = h.session.armyPort(city);
    await expect(port.recruit(1)).rejects.toThrow();
    await h.session.idle();
    await h.session.idle();
    expect(h.toasts).toContain('Insufficient Gems');
    expect(h.calls.at(-1)!.path).toBe('/me/sync');
  });

  it('expedition battles go to the server and return the replay seed', async () => {
    const h = harness();
    grantHero(h.serverCity.army, 'sera');
    const { city } = await h.session.open(h.presenter);
    const r = await h.session.armyPort(city).battle();
    expect(typeof r.anim).toBe('number');
    expect(city.army.energy).toBe(h.serverCity.army.energy);
    expect(h.calls.find((c) => c.path === '/expedition/battle')!.headers['idempotency-key']).toMatch(
      /^battle:/,
    );
  });

  it('queue speed-ups and the economic ultimate go through the city actions', async () => {
    const h = harness();
    const { city } = await h.session.open(h.presenter);
    city.onAction!({ t: 'speedup', slot: 'train', kind: 'gem' });
    city.onAction!({ t: 'skill', id: 'ult' });
    await h.session.idle();
    const sent = h.calls.filter((c) => c.method === 'POST' && !c.path.startsWith('/auth'));
    expect(sent.map((c) => [c.path, c.body])).toEqual([
      ['/build/speedup', { slot: 'train', kind: 'gem' }],
      ['/city/skill', { id: 'ult' }],
    ]);
  });
});

// ------------------------------------------------------------------ world map, mail, fishing

const wireObj = (id: string, x: number, y: number, busy = false): WorldObjWire => ({
  id,
  k: 'node',
  t: 'wood',
  lv: 2,
  x,
  y,
  left: 900,
  readyAt: null,
  busy,
  hp: null,
});

const wireMail = (id: string, over: Partial<MailWire> = {}): MailWire => ({
  id,
  cat: 'system',
  title: 'mail.welcome.title',
  body: 'mail.welcome.body',
  params: null,
  scene: null,
  attachments: null,
  createdAt: 1,
  expiresAt: 9e15,
  read: false,
  claimed: false,
  report: null,
  scout: null,
  ...over,
});

describe('ServerSession world', () => {
  it('sends a march with an Idempotency-Key, waits for the server and adopts its march list', async () => {
    let march: MarchWire | null = null;
    const h = harness({
      route: (c, state) => {
        if (c.path !== '/march/send') return null;
        const b = c.body as { k: 'gather'; tid: string };
        march = {
          id: 'k1',
          k: b.k,
          tid: b.tid,
          x: 10,
          y: 10,
          hx: 0,
          hy: 0,
          tr: { shield: [5, 0, 0, 0, 0], lance: [0, 0, 0, 0, 0], bow: [0, 0, 0, 0, 0] } as never,
          hero: null,
          t0: h.T.now,
          ta: h.T.now + 9000,
          tw: null,
          tb0: null,
          tb: null,
          st: 'out',
          want: 0,
          res: null,
          art: null,
          rep: null,
          note: null,
        };
        h.serverCity.world.marches.push({ ...march, seed: 1 });
        return { body: { result: { march }, state: state() } };
      },
    });
    const { city } = await h.session.open(h.presenter);
    const port = h.session.worldPort(city);
    expect(port.online).toBe(true);
    expect(h.session.worldPort(city)).toBe(port);
    const m = await port.send({ k: 'gather', tid: 'n7', n: { shield: 5, lance: 0, bow: 0 }, hero: null });
    expect(m?.id).toBe('k1');
    const sent = h.calls.find((c) => c.path === '/march/send')!;
    expect(sent.body).toEqual({ k: 'gather', tid: 'n7', n: { shield: 5, lance: 0, bow: 0 }, hero: null });
    expect(sent.headers['idempotency-key']).toMatch(/^march:/);
    // no optimistic apply: the march list is the server's
    expect(city.world.marches.map((x) => x.id)).toEqual(['k1']);
    // explore sends no troops
    await port.send({ k: 'explore', tid: 'site:0' });
    expect(h.calls.at(-1)!.body).toEqual({ k: 'explore', tid: 'site:0', hero: null });
  });

  it('asks for the state once when a march stage is overdue (the timer push did not come)', async () => {
    const h = harness();
    const { city } = await h.session.open(h.presenter);
    h.session.attach();
    const syncs = () => h.calls.filter((c) => c.path === '/me/sync').length;
    const m9 = {
      id: 'k9',
      k: 'gather' as const,
      tid: 'n7',
      x: 10,
      y: 10,
      hx: 0,
      hy: 0,
      tr: { shield: [5, 0, 0, 0, 0], lance: [0, 0, 0, 0, 0], bow: [0, 0, 0, 0, 0] } as never,
      hero: null,
      t0: h.T.now,
      ta: h.T.now + 9000,
      tw: null as number | null,
      tb0: null,
      tb: null,
      st: 'out' as 'out' | 'work',
      want: 0,
      res: null,
      art: null,
      rep: null,
      note: null,
      seed: 1,
    };
    // the scripted server knows no marches, so every sync drops it: put it back before each tick
    const tick = async () => {
      if (!city.world.marches.includes(m9)) city.world.marches.push(m9);
      h.ticks.forEach((f) => f());
      await h.session.idle();
    };
    const before = syncs();
    h.T.now += 9000 + 2000; // due, but within the grace
    await tick();
    expect(syncs()).toBe(before);
    h.T.now += 1500;
    await tick();
    expect(syncs()).toBe(before + 1);
    await tick(); // the same stage asks once
    expect(syncs()).toBe(before + 1);
    // the next stage comes due: ask again
    m9.st = 'work';
    m9.tw = h.T.now + 1000;
    h.T.now += 4500;
    await tick();
    expect(syncs()).toBe(before + 2);
    // a stage the newest state already showed overdue is waiting on the server (a blocked march)
    m9.tw = h.T.now - 3500;
    await tick();
    expect(syncs()).toBe(before + 2);
  });

  it('a refused march (titan) shows the reason and resolves to null', async () => {
    const h = harness({ reject: { '/march/send': 'needs_alliance' } });
    const { city } = await h.session.open(h.presenter);
    const m = await h.session
      .worldPort(city)
      .send({ k: 'beast', tid: 'titan', n: { shield: 1, lance: 0, bow: 0 } });
    expect(m).toBeNull();
    expect(h.toasts.join(' ')).toMatch(/alliance/i);
  });

  it('loads the objects around the camera and replaces what is inside the box', async () => {
    let objs = [wireObj('n1', 100, 100), wireObj('n2', 5000, 5000)];
    const h = harness({
      route: (c) =>
        c.path.startsWith('/world/view')
          ? { body: { serverNow: h.T.now, stateId: 7, objs, cities: [] } }
          : null,
    });
    const { city } = await h.session.open(h.presenter);
    const port = h.session.worldPort(city);
    await port.refresh({ x: 0, y: 0, w: 99_999, h: 99_999 });
    const view = h.calls.find((c) => c.path.startsWith('/world/view'))!;
    expect(view.method).toBe('GET');
    // the box is capped at the server's limit
    expect(view.path).toMatch(/w=9000&h=7000$/);
    expect([...port.objects().keys()].sort()).toEqual(['n1', 'n2']);
    objs = [wireObj('n3', 200, 200, true)];
    await port.refresh({ x: 0, y: 0, w: 1000, h: 1000 });
    // n1 (inside the box, not sent again) is gone; n2 (outside) is kept
    expect([...port.objects().keys()].sort()).toEqual(['n2', 'n3']);
    expect(port.objects().get('n3')!.occ).toBe('busy');
    expect(port.version).toBe(2);
  });

  it('mail: list, read, claim with a stable key; claim all sums the claimed attachments', async () => {
    const mails = [
      wireMail('m1', { attachments: { g: 5 } }),
      wireMail('m2', { attachments: { w: 100 }, cat: 'reward' as MailWire['cat'] }),
      wireMail('m3', { read: true }),
    ];
    const h = harness({
      route: (c, state) => {
        if (c.path === '/mail/list') return { body: { mails, unread: 2 } };
        if (c.path === '/mail/read') return { body: { ok: true, changed: true } };
        if (c.path === '/mail/claim')
          return { body: { result: { id: 'm1', reward: { g: 5 } }, state: state() } };
        if (c.path === '/mail/claimAll') return { body: { result: { claimed: ['m2'] }, state: state() } };
        return null;
      },
    });
    const { city } = await h.session.open(h.presenter);
    const port = h.session.worldPort(city);
    const box = await port.mail();
    expect(box!.mails.length).toBe(3);
    expect(city.mailUnread).toBe(2);
    await port.readMail('m3'); // already read: nothing sent
    expect(h.calls.some((c) => c.path === '/mail/read')).toBe(false);
    expect(await port.claimMail('m1')).toEqual({ g: 5 });
    expect(h.calls.find((c) => c.path === '/mail/claim')!.headers['idempotency-key']).toBe('mail:m1');
    const all = await port.claimAllMail();
    expect(all).toEqual({ ids: ['m2'], reward: { w: 100 } });
    expect(h.calls.find((c) => c.path === '/mail/claimAll')!.headers['idempotency-key']).toMatch(/^mailAll:/);
  });

  it('story choice and fishing go to the server with keys and return its rolls', async () => {
    const h = harness({
      route: (c, state) => {
        if (c.path === '/fishing/cast')
          return {
            body: { result: { id: 'f9', fish: 3, at: h.T.now, biteAt: h.T.now + 3000 }, state: state() },
          };
        if (c.path === '/fishing/resolve')
          return {
            body: {
              result: { id: 'f9', fish: 3, ok: true, reward: { g: 4 }, art: null, levelUps: [] },
              state: state(),
            },
          };
        if (c.path === '/fishing/bait') return { body: { result: { bait: 13 }, state: state() } };
        if (c.path === '/story/choose')
          return {
            body: {
              result: {
                ch: 0,
                choice: 1,
                reward: { c: 600 },
                art: null,
                effect: {},
                next: null,
                levelUps: [],
              },
              state: state(),
            },
          };
        return null;
      },
    });
    const { city } = await h.session.open(h.presenter);
    const port = h.session.worldPort(city);
    const cast = await port.cast();
    expect(cast).toEqual({ id: 'f9', fish: 3, at: h.T.now, biteAt: h.T.now + 3000 });
    const r = await port.resolve('f9', true);
    expect(r?.ok).toBe(true);
    expect(await port.buyBait()).toBe(true);
    expect((await port.choose(0, 1))?.choice).toBe(1);
    const keyed = h.calls.filter((c) => /^\/(fishing|story)\//.test(c.path));
    expect(keyed.map((c) => [c.path, c.headers['idempotency-key']?.split(':')[0]])).toEqual([
      ['/fishing/cast', 'cast'],
      ['/fishing/resolve', 'catch'],
      ['/fishing/bait', 'bait'],
      ['/story/choose', 'story'],
    ]);
    expect(keyed[1]!.body).toEqual({ id: 'f9', ok: true });
  });

  it('pushed world events reach the push hook before the sync they trigger', async () => {
    const h = harness();
    await h.session.open(h.presenter);
    const pushed: string[] = [];
    h.session.hooks = { push: (e) => void pushed.push(e.type) };
    h.session.onPush({ type: 'story.found', ch: 1 });
    expect(pushed).toEqual(['story.found']);
    h.timers.shift()!();
    await h.session.idle();
    expect(h.calls.at(-1)!.path).toBe('/me/sync');
  });
});
