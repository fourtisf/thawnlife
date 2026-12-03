import { describe, expect, it } from 'vitest';
import { CITY } from '@thawline/content';
import type { SyncPayload } from '@thawline/shared';
import { ApiClient, ApiError } from '../src/net/api';
import { HarvestLog } from '../src/net/harvest';
import { ServerSession, type WebSocketLike } from '../src/net/session';
import { deviceId, memoryStore } from '../src/net/storage';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { payloadOf } from './support/payload';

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
    expect(log.pending()).toMatchObject({ wood: 2, coal: 1, meat: CITY.kills.wolfMeat });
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
});

// ------------------------------------------------------------------ session

/** Scripted server: answers with `payloadOf(city)` after applying simple economy rules. */
function harness(opts: { reject?: Record<string, string>; down?: Set<string> } = {}) {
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
  const api = new ApiClient({
    baseUrl: 'http://api.test',
    store: memoryStore(),
    now: () => T.now,
    fetch: fakeFetch((c) => {
      if (opts.down?.has(c.path)) return 'network';
      if (c.path === '/auth/guest') return { body: tokens(1) };
      if (c.path === '/me/sync') return { body: state() };
      const rej = opts.reject?.[c.path];
      if (rej) return { status: 409, body: { error: rej } };
      if (c.path === '/city/harvest') {
        const b = c.body as { seq: number; delivered: { w: number; c: number } };
        const dup = b.seq <= seq;
        if (!dup) {
          seq = b.seq;
          serverCity.wood += b.delivered.w;
          serverCity.coal += b.delivered.c;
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
      return { body: { result: null, state: state() } };
    }, calls),
  });
  const session = new ServerSession(api, {
    ws: null,
    setTimeout: (fn) => void timers.push(fn),
    setInterval: () => 0,
  });
  return { calls, toasts, presenter, serverCity, session, api, timers, T };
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
