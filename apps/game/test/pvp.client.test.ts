/**
 * M6 online: the client adopts `SyncPayload.pvp`, takes PvP pushes, and sends scouting, raids, the
 * Peace Shield and arena fights through the session's queue with Idempotency-Keys (a scripted
 * server, like `net.client.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { PVP, t } from '@thawline/content';
import type {
  ArenaBattleResultBody,
  ArenaBody,
  GameEvent,
  IncomingRaid,
  MailWire,
  MarchWire,
  PvpEvent,
  RankBody,
  ScoutReport,
  SyncPayload,
} from '@thawline/shared';
import { ApiClient } from '../src/net/api';
import { isPvpEvent } from '../src/net/pvp-port';
import { applyServerState } from '../src/net/reconcile';
import { ServerSession } from '../src/net/session';
import { memoryStore } from '../src/net/storage';
import { EventDedup } from '../src/net/world-port';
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

type Answer = { status?: number; body: unknown };

function fakeFetch(handler: (c: Call) => Answer, calls: Call[]): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    const call: Call = {
      method: init.method ?? 'GET',
      path: url.replace('http://api.test', ''),
      body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
      headers: (init.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const r = handler(call);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
}

type Route = (c: Call, state: () => SyncPayload) => Answer | null;

/** A scripted server with the player's city; `route` answers the PvP endpoints. */
function harness(route: Route = () => null) {
  const calls: Call[] = [];
  const toasts: string[] = [];
  const presenter: Presenter = { ...nullPresenter(), toast: (h) => void toasts.push(h) };
  const serverCity = new City(4242, nullPresenter(), 'production');
  const T = { now: 1_780_000_000_000 };
  serverCity.now = () => T.now;
  const state = (): SyncPayload => payloadOf(serverCity, T.now);
  const timers: (() => void)[] = [];
  const api = new ApiClient({
    baseUrl: 'http://api.test',
    store: memoryStore(),
    now: () => T.now,
    fetch: fakeFetch((c) => {
      if (c.path === '/auth/guest')
        return {
          body: { playerId: 'p1', isNew: false, accessToken: 'a', refreshToken: 'r', expiresIn: 900 },
        };
      if (c.path === '/me/sync') return { body: state() };
      return route(c, state) ?? { body: { result: null, state: state() } };
    }, calls),
  });
  const session = new ServerSession(api, {
    ws: null,
    setTimeout: (fn) => void timers.push(fn),
    setInterval: () => undefined,
  });
  return { calls, toasts, presenter, serverCity, session, timers, T };
}

const key = (c: Call | undefined): string | undefined => c?.headers['idempotency-key']?.split(':')[0];

const raid = (id: string, ta: number): IncomingRaid => ({
  id,
  from: { id: 'p9', name: 'Vex', tag: 'ASH' },
  x: 10,
  y: 20,
  t0: ta - 60_000,
  ta,
  n: 40,
});

const scoutReport = (at: number): ScoutReport => ({
  id: 'p2',
  name: 'Brenna',
  tag: 'WLF',
  at,
  fl: 6,
  power: 9000,
  troops: { shield: [30, 0, 0, 0], lance: [0, 0, 0, 0], bow: [0, 0, 0, 0] },
  armyPow: 333,
  stock: { w: 100, c: 50, m: 25 },
  towers: 1,
});

const arenaBody = (now: number, o: Partial<ArenaBody> = {}): ArenaBody => ({
  season: 1,
  endsAt: now + 86_400_000,
  points: 1000,
  rank: null,
  wins: 0,
  losses: 0,
  tickets: 5,
  ticketsAt: now,
  ticketMax: 5,
  regenSec: 7200,
  team: ['lyra'],
  teamPow: 500,
  opps: [{ id: 'bot:0:1', name: 'Grim', state: 412, pow: 450, heroes: [], bot: true, pts: 990 }],
  refreshAt: now + 30_000,
  ...o,
});

// ------------------------------------------------------------------ reconcile

describe('PvP sync', () => {
  it('adopts shield, newbie protection, incoming raids (soonest first) and scouts', async () => {
    const h = harness();
    const T = h.T.now;
    h.serverCity.pvp = {
      shieldUntil: T + 5000,
      newbieUntil: T + 86_400_000,
      incoming: [raid('b', T + 90_000), raid('a', T + 30_000)],
      scouts: { p2: T - 1000 },
    };
    const { city } = await h.session.open(h.presenter);
    expect(city.pvp.shieldUntil).toBe(T + 5000);
    expect(city.pvp.newbieUntil).toBe(T + 86_400_000);
    expect(city.pvp.incoming.map((r) => r.id)).toEqual(['a', 'b']);
    expect(city.pvp.scouts).toEqual({ p2: T - 1000 });
    // the client's copy is its own
    expect(city.pvp.incoming).not.toBe(h.serverCity.pvp.incoming);

    // the server's word replaces it (a raid landed, protection given up)
    const s = payloadOf(h.serverCity, T);
    s.pvp = { shieldUntil: 0, newbieUntil: 0, incoming: [], scouts: {} };
    applyServerState(city, s);
    expect(city.pvp).toEqual({ shieldUntil: 0, newbieUntil: 0, incoming: [], scouts: {} });
  });
});

// ------------------------------------------------------------------ pushes

describe('PvP pushes', () => {
  it('raid.incoming / raid.cancelled / city.scouted reach the pvp hook, then a sync follows', async () => {
    const h = harness();
    await h.session.open(h.presenter);
    const pvp: PvpEvent[] = [];
    const push: string[] = [];
    h.session.hooks = { pvp: (e) => void pvp.push(e), push: (e) => void push.push(e.type) };
    const r = raid('r1', h.T.now + 60_000);
    h.session.onPush({ type: 'raid.incoming', raid: r });
    h.session.onPush({ type: 'city.scouted', by: { name: 'Vex', tag: 'ASH' } });
    h.session.onPush({ type: 'raid.cancelled', id: 'r1' });
    expect(pvp.map((e) => e.type)).toEqual(['raid.incoming', 'city.scouted', 'raid.cancelled']);
    expect(push).toEqual([]);
    expect(h.timers.length).toBeGreaterThan(0);
    h.timers.shift()!();
    await h.session.idle();
    expect(h.calls.at(-1)!.path).toBe('/me/sync');
  });

  it('the port takes a pushed raid at once and drops a cancelled one', async () => {
    const h = harness();
    const { city } = await h.session.open(h.presenter);
    const port = h.session.pvpPort(city);
    const r = raid('r1', h.T.now + 60_000);
    port.onEvent({ type: 'raid.incoming', raid: r });
    port.onEvent({ type: 'raid.incoming', raid: r });
    port.onEvent({ type: 'raid.incoming', raid: raid('r0', h.T.now + 10_000) });
    expect(city.pvp.incoming.map((x) => x.id)).toEqual(['r0', 'r1']);
    port.onEvent({ type: 'raid.cancelled', id: 'r0' });
    expect(city.pvp.incoming.map((x) => x.id)).toEqual(['r1']);
    port.onEvent({ type: 'city.scouted', by: { name: 'Vex', tag: null } });
    expect(city.pvp.incoming.map((x) => x.id)).toEqual(['r1']);
  });

  it('raid.defended (a game event) is pushed as a game event and announced once', async () => {
    const h = harness();
    await h.session.open(h.presenter);
    const push: GameEvent[] = [];
    const pvp: PvpEvent[] = [];
    h.session.hooks = { pvp: (e) => void pvp.push(e), push: (e) => void push.push(e) };
    const e: GameEvent = {
      type: 'raid.defended',
      id: 'rd1',
      raided: true,
      from: { name: 'Vex', tag: 'ASH' },
      lost: { w: 10, c: 0, m: 5 },
    };
    expect(isPvpEvent(e)).toBe(false);
    h.session.onPush(e);
    expect(push).toEqual([e]);
    expect(pvp).toEqual([]);
    // the push and the sync's state carry it: the second one is dropped
    const d = new EventDedup();
    expect(d.fresh([e])).toEqual([e]);
    expect(d.fresh([e, { ...e, id: 'rd2' }]).map((x) => (x as { id: string }).id)).toEqual(['rd2']);
  });
});

// ------------------------------------------------------------------ intents

describe('ServerPvpPort', () => {
  it('SCOUT posts the target with a key, adopts the state and keeps the report 10 minutes', async () => {
    const h = harness((c, state) => {
      if (c.path !== '/scout') return null;
      h.serverCity.meat -= PVP.scout.meat;
      h.serverCity.pvp.scouts.p2 = h.T.now;
      return { body: { result: { report: scoutReport(h.T.now), mailId: 'm1' }, state: state() } };
    });
    h.serverCity.meat = 100;
    const { city } = await h.session.open(h.presenter);
    const port = h.session.pvpPort(city);
    expect(port.report('p2')).toBeNull();
    const r = await port.scout('p2');
    const call = h.calls.find((c) => c.path === '/scout');
    expect(call?.body).toEqual({ playerId: 'p2' });
    expect(key(call)).toBe('scout');
    expect(r?.mailId).toBe('m1');
    expect(city.meat).toBe(70);
    expect(city.pvp.scouts.p2).toBe(h.T.now);
    expect(port.report('p2')?.armyPow).toBe(333);
    h.T.now += PVP.scout.freshSec * 1000;
    expect(port.report('p2')).toBeNull();
  });

  it('a refused scout toasts the server reason and resolves to null', async () => {
    const h = harness((c) =>
      c.path === '/scout' ? { status: 409, body: { error: 'target_protected' } } : null,
    );
    const { city } = await h.session.open(h.presenter);
    expect(await h.session.pvpPort(city).scout('p2')).toBeNull();
    expect(h.toasts).toContain(t('net.error.target_protected'));
  });

  it('scout reports in the mailbox count as fresh scouts', async () => {
    const h = harness();
    const { city } = await h.session.open(h.presenter);
    const port = h.session.pvpPort(city);
    const mail = { id: 'm1', scout: scoutReport(h.T.now - 1000) } as unknown as MailWire;
    port.noteMail([mail]);
    expect(port.report('p2')?.id).toBe('p2');
  });

  it('RAID posts troops and hero with a key; my newbie protection ends with the server state', async () => {
    const march = { id: 'k1', k: 'pvp', tid: 'city:7', rid: 'rd1' } as unknown as MarchWire;
    const h = harness((c, state) => {
      if (c.path !== '/raid/send') return null;
      h.serverCity.pvp.newbieUntil = 0;
      return { body: { result: { march, raidId: 'rd1' }, state: state() } };
    });
    h.serverCity.pvp.newbieUntil = h.T.now + 3600_000;
    const { city } = await h.session.open(h.presenter);
    expect(city.pvp.newbieUntil).toBeGreaterThan(h.T.now);
    const n = { shield: 5, lance: 0, bow: 2 };
    const r = await h.session.pvpPort(city).raid({ id: 'p2', n, hero: 'lyra' });
    const call = h.calls.find((c) => c.path === '/raid/send');
    expect(call?.body).toEqual({ playerId: 'p2', n, hero: 'lyra' });
    expect(key(call)).toBe('raid');
    expect(r).toEqual({ march, ended: true });
    expect(city.pvp.newbieUntil).toBe(0);
  });

  it('PEACE SHIELD posts with a key and adopts the shield and the gems from the server', async () => {
    const h = harness((c, state) => {
      if (c.path !== '/shield/activate') return null;
      h.serverCity.gems -= PVP.shield.gems;
      h.serverCity.pvp.shieldUntil = h.T.now + PVP.shield.sec * 1000;
      return { body: { result: { shieldUntil: h.serverCity.pvp.shieldUntil }, state: state() } };
    });
    h.serverCity.gems = 200;
    const { city } = await h.session.open(h.presenter);
    city.gems = 999; // nothing is spent on the client
    const until = await h.session.pvpPort(city).shield();
    expect(until).toBe(h.T.now + PVP.shield.sec * 1000);
    expect(city.pvp.shieldUntil).toBe(until);
    expect(city.gems).toBe(80);
    expect(key(h.calls.find((c) => c.path === '/shield/activate'))).toBe('shield');
  });

  it('a refused shield toasts and leaves the state as it was', async () => {
    const h = harness((c) =>
      c.path === '/shield/activate' ? { status: 409, body: { error: 'not_enough_gems' } } : null,
    );
    const { city } = await h.session.open(h.presenter);
    expect(await h.session.pvpPort(city).shield()).toBeNull();
    expect(h.toasts).toContain(t('net.error.not_enough_gems'));
    expect(city.pvp.shieldUntil).toBe(0);
  });

  it('rankings are a plain GET per board; errors toast', async () => {
    const body = { board: 'power', rows: [], me: null } as unknown as RankBody;
    const h = harness((c) => {
      if (c.path === '/rank/power') return { body };
      if (c.path === '/rank/arena') return { status: 400, body: { error: 'bad_board' } };
      return null;
    });
    const { city } = await h.session.open(h.presenter);
    const port = h.session.pvpPort(city);
    expect(await port.rank('power')).toEqual(body);
    const call = h.calls.find((c) => c.path === '/rank/power');
    expect(call?.method).toBe('GET');
    expect(await port.rank('arena')).toBeNull();
    expect(h.toasts).toContain(t('net.error.bad_board'));
  });

  it('arena: GET, REFRESH on cooldown toasts, FIGHT posts the index with a key', async () => {
    let fights = 0;
    const h = harness((c, state) => {
      if (c.path === '/arena' && c.method === 'GET') return { body: arenaBody(h.T.now) };
      if (c.path === '/arena/refresh') return { status: 409, body: { error: 'refresh_cooldown' } };
      if (c.path === '/arena/battle') {
        fights++;
        const after = arenaBody(h.T.now, { points: 1016, wins: 1, tickets: 4 });
        const result: ArenaBattleResultBody = {
          win: true,
          chance: 0.6,
          delta: 16,
          points: 1016,
          reward: { g: 5, xp: 40 },
          opp: after.opps[0]!,
          team: ['lyra'],
          teamPow: 500,
          anim: 12345,
          arena: after,
        };
        return { body: { result, state: state() } };
      }
      return null;
    });
    const { city } = await h.session.open(h.presenter);
    const port = h.session.pvpPort(city);
    expect(port.arenaState).toBeNull();
    const a = await port.arena();
    expect(a?.points).toBe(1000);
    expect(port.arenaState).toBe(a);
    expect(await port.arenaRefresh()).toBeNull();
    expect(h.toasts).toContain(t('net.error.refresh_cooldown'));
    expect(port.arenaState).toBe(a);
    const r = await port.arenaBattle(0);
    expect(fights).toBe(1);
    const call = h.calls.find((c) => c.path === '/arena/battle');
    expect(call?.body).toEqual({ i: 0 });
    expect(key(call)).toBe('arena');
    expect(r).toMatchObject({ win: true, delta: 16, anim: 12345 });
    expect(port.arenaState?.points).toBe(1016);
  });
});
