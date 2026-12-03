/**
 * M5 client: the alliance port online (Idempotency-Keys, error mapping, socket chat with the HTTP
 * fallback), pushed alliance events (session routing and de-duplication) and the ALLIANCE screen's
 * view models.
 */
import { describe, expect, it } from 'vitest';
import {
  noTech,
  type AllianceEvent,
  type AllianceMeBody,
  type AllianceSync,
  type ChatWire,
  type RallyWire,
  type SyncPayload,
} from '@thawline/shared';
import type { ServerAlliancePort } from '../src/net/alliance-port';
import { AllianceDedup, mergeChat } from '../src/net/alliance-port';
import { ApiClient } from '../src/net/api';
import { ServerSession, type WebSocketLike } from '../src/net/session';
import { memoryStore } from '../src/net/storage';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { allyDotOn, chatLine, helpView, memberRows, shopRows, techRows } from '../src/hud/alliance-model';
import { allySync } from './support/alliance';
import { payloadOf } from './support/payload';

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
}

const T0 = 1_780_000_000_000;

const rally = (o: Partial<RallyWire> = {}): RallyWire => ({
  id: 'r1',
  leaderId: 'p2',
  leaderName: 'Mara',
  tid: '1.1.titan',
  x: 500,
  y: 500,
  titanLv: 3,
  startAt: T0,
  gatherEndsAt: T0 + 60_000,
  arriveAt: T0 + 120_000,
  status: 'gather',
  members: [{ id: 'p2', name: 'Mara', power: 1000 }],
  result: null,
  ...o,
});

const chat = (id: string, o: Partial<ChatWire> = {}): ChatWire => ({
  id,
  at: T0 + Number(id.replace(/\D/g, '') || 0),
  from: { id: 'p2', name: 'Mara', rank: 3 },
  text: 'hi ' + id,
  key: null,
  params: null,
  ...o,
});

const me = (): AllianceMeBody => ({
  alliance: {
    id: 'a1',
    tag: 'ICE',
    name: 'Ice Wolves',
    desc: '',
    lang: 'en',
    lvl: 1,
    members: 2,
    max: 50,
    power: 3000,
    leaderId: 'p1',
    techs: [],
  },
  members: [
    { id: 'p1', name: 'Chief', rank: 5, power: 1000, furnaceLvl: 3, colBest: 0, joinedAt: T0, lastSeen: T0 },
    { id: 'p2', name: 'Mara', rank: 3, power: 2000, furnaceLvl: 4, colBest: 0, joinedAt: T0, lastSeen: T0 },
  ],
  helps: [],
  rallies: [rally()],
});

class FakeWs implements WebSocketLike {
  onopen: ((ev: unknown) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  sent: string[] = [];
  send(d: string): void {
    this.sent.push(d);
  }
  close(): void {}
}

function harness(o: { reject?: Record<string, string>; ws?: FakeWs } = {}) {
  const calls: Call[] = [];
  const toasts: string[] = [];
  const presenter: Presenter = { ...nullPresenter(), toast: (h) => void toasts.push(h) };
  const serverCity = new City(4242, nullPresenter(), 'production');
  serverCity.now = () => T0;
  const srv = { ally: null as AllianceSync | null };
  const state = (): SyncPayload => ({
    ...payloadOf(serverCity, T0),
    ...(srv.ally ? { alliance: srv.ally } : {}),
  });
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const path = url.replace('http://api.test', '');
    const call: Call = {
      method: init.method ?? 'GET',
      path,
      body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
      headers: (init.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (path === '/auth/guest')
      return json({ playerId: 'p1', isNew: false, accessToken: 'a', refreshToken: 'r', expiresIn: 900 });
    if (path === '/me/sync') return json(state());
    const rej = o.reject?.[path.split('?')[0]!];
    if (rej) return json({ error: rej }, 409);
    if (path === '/alliance/me') return json(me());
    if (path.startsWith('/alliance/chat') && call.method === 'GET')
      return json({ messages: [chat('m1'), chat('m2')], more: true });
    if (path === '/alliance/chat')
      return json({ message: chat('m9', { from: { id: 'p1', name: 'Chief', rank: 5 } }) });
    if (path === '/alliance/create' || path === '/alliance/join') {
      srv.ally = allySync();
      return json({ result: { alliance: me().alliance, gems: 50 }, state: state() });
    }
    if (path === '/alliance/kick' || path === '/alliance/rank') return json({ result: me(), state: state() });
    if (path === '/rally/start' || path === '/rally/join')
      return json({ result: { rally: rally({ id: 'r7' }), march: null }, state: state() });
    if (path === '/colossus/finish')
      return json({
        result: { n: 0, dmg: 40_000, clamped: false, tier: 1, reward: { g: 45, t: 50, s5: 1 }, best: 40_000 },
        state: state(),
      });
    return json({ result: {}, state: state() });
  }) as unknown as typeof fetch;
  const api = new ApiClient({
    baseUrl: 'http://api.test',
    store: memoryStore(),
    now: () => T0,
    fetch: fetchImpl,
  });
  const timers: (() => void)[] = [];
  const session = new ServerSession(api, {
    ws: o.ws ? () => o.ws! : null,
    setTimeout: (fn) => void timers.push(fn),
    setInterval: () => 0,
  });
  return { calls, toasts, presenter, session, srv, timers };
}

async function online(o: Parameters<typeof harness>[0] = {}) {
  const h = harness(o);
  const { city } = await h.session.open(h.presenter);
  const port = h.session.alliancePort(city) as ServerAlliancePort;
  return { ...h, city, port };
}

const posts = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && !c.path.startsWith('/auth'));

describe('alliance port (online)', () => {
  it('sends intents with Idempotency-Keys where the contract asks and applies their state', async () => {
    const h = await online();
    expect(h.city.ally?.id ?? null).toBeNull(); // outside an alliance: the block carries id null
    const r = await h.port.create({ tag: 'ICE', name: 'Ice Wolves', lang: 'en' });
    expect(r?.gems).toBe(50);
    // the answer's state carried the new membership; /alliance/me was loaded after
    expect(h.city.ally?.id).toBe('a1');
    expect(h.port.me()?.alliance?.tag).toBe('ICE');
    expect(h.city.allyNames).toEqual(['Mara']);
    await h.port.join('a2');
    await h.port.helpAll();
    await h.port.claimGifts();
    await h.port.donate('hearth');
    await h.port.buy('bt');
    await h.port.startRally('1.1.titan', { shield: 10, lance: 0, bow: 0 }, null);
    // the started rally is known before any push arrives
    expect(h.port.rallies().map((r) => r.id)).toEqual(['r1', 'r7']);
    await h.port.joinRally('r7', { shield: 5, lance: 0, bow: 0 }, 'bram');
    await h.port.finishColossus({ n: 0, dmg: 40_123.6, ally: 999, tier: 1 });
    await h.port.kick('p2');
    await h.port.setRank('p2', 4);
    await h.port.leave();
    const key = (p: string) => posts(h.calls).find((c) => c.path === p)?.headers['idempotency-key'];
    expect(key('/alliance/create')).toMatch(/^allyCreate:/);
    expect(key('/alliance/join')).toMatch(/^allyJoin:/);
    expect(key('/alliance/help')).toMatch(/^allyHelp:/);
    expect(key('/alliance/gifts/claim')).toMatch(/^allyGifts:/);
    expect(key('/alliance/donate')).toMatch(/^allyDonate:/);
    expect(key('/alliance/shop')).toMatch(/^allyShop:/);
    expect(key('/rally/start')).toMatch(/^rally:/);
    expect(key('/rally/join')).toMatch(/^rallyJoin:/);
    // a finish names its fight, so a retry is the same request
    expect(key('/colossus/finish')).toBe('colossus:p1:0');
    expect(key('/alliance/kick')).toBeUndefined();
    expect(key('/alliance/rank')).toBeUndefined();
    const body = (p: string) => posts(h.calls).find((c) => c.path === p)?.body;
    expect(body('/rally/start')).toEqual({
      tid: '1.1.titan',
      n: { shield: 10, lance: 0, bow: 0 },
      hero: null,
    });
    expect(body('/rally/join')).toEqual({ id: 'r7', n: { shield: 5, lance: 0, bow: 0 }, hero: 'bram' });
    // only my damage, whole points
    expect(body('/colossus/finish')).toEqual({ n: 0, dmg: 40_123 });
    expect(body('/alliance/rank')).toEqual({ playerId: 'p2', rank: 4 });
    // leaving clears what the screen showed
    expect(h.port.me()).toBeNull();
    expect(h.port.rallies()).toEqual([]);
  });

  it('maps refusals to their net.error text and returns null', async () => {
    const h = await online({ reject: { '/alliance/donate': 'no_donations', '/alliance/chat': 'chat_rate' } });
    expect(await h.port.donate('iron')).toBeNull();
    await h.session.idle();
    expect(h.toasts).toContain('No donations left — one comes back every 6 minutes');
    // chat is not an intent: its refusal is toasted by the port
    expect(await h.port.send('hello')).toBe(false);
    expect(h.toasts).toContain('Slow down — wait a moment before sending more');
    expect(await h.port.send('   ')).toBe(false);
    expect(h.toasts).toContain('Type a message first');
    const h2 = await online({ reject: { '/alliance/list': 'weird_code' } });
    expect(await h2.port.list('ice')).toBeNull();
    expect(h2.toasts).toContain('That did not go through — try again');
  });

  it('sends chat over the socket when it is open and falls back to POST /alliance/chat', async () => {
    const h = await online();
    expect(await h.port.send('hi all')).toBe(true);
    const post = posts(h.calls).find((c) => c.path === '/alliance/chat');
    expect(post?.body).toEqual({ text: 'hi all' });
    expect(h.port.chat().map((m) => m.id)).toEqual(['m9']);

    const ws = new FakeWs();
    const h2 = await online({ ws });
    h2.session.attach();
    ws.onopen?.({});
    expect(await h2.port.send('over the socket')).toBe(true);
    expect(ws.sent).toContain(JSON.stringify({ type: 'chat', text: 'over the socket' }));
    expect(posts(h2.calls).some((c) => c.path === '/alliance/chat')).toBe(false);
    ws.onclose?.({ code: 1006 });
    expect(await h2.port.send('after close')).toBe(true);
    expect(posts(h2.calls).some((c) => c.path === '/alliance/chat')).toBe(true);
  });

  it('loads chat history newest-last and older pages before it', async () => {
    const h = await online();
    h.city.ally = allySync();
    await h.port.loadChat();
    expect(h.port.chat().map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(h.port.chatMore()).toBe(true);
    await h.port.loadChat(true);
    expect(h.calls.some((c) => c.path === '/alliance/chat?before=m1')).toBe(true);
    expect(mergeChat([chat('m3'), chat('m1')], [chat('m2'), chat('m3')]).map((m) => m.id)).toEqual([
      'm1',
      'm2',
      'm3',
    ]);
  });

  it('loads /alliance/me once the city is in an alliance and clears the store on leaving', async () => {
    const h = await online();
    h.city.ally = allySync();
    h.port.tick();
    await h.port.refresh();
    expect(h.port.me()?.members).toHaveLength(2);
    expect(h.city.allyNames).toEqual(['Mara']);
    h.city.ally = allySync({ id: null });
    h.port.tick();
    expect(h.port.me()).toBeNull();
    expect(h.city.allyNames).toEqual([]);
  });
});

describe('alliance events', () => {
  it('routes alliance pushes to the hook, resyncs for all but chat, and toasts socket errors', async () => {
    const h = await online();
    const got: AllianceEvent[] = [];
    h.session.hooks = { alliance: (e) => void got.push(e) };
    h.session.onPush({ type: 'alliance.chat', message: chat('m5') });
    expect(h.timers).toHaveLength(0);
    h.session.onPush({ type: 'alliance.help', from: 'Mara', n: 2 });
    expect(h.timers).toHaveLength(1); // the debounced sync
    h.session.onPush({ type: 'rally.updated', rally: rally() });
    h.session.onPush({ type: 'alliance.gift', n: 1 });
    expect(got.map((e) => e.type)).toEqual([
      'alliance.chat',
      'alliance.help',
      'rally.updated',
      'alliance.gift',
    ]);
    h.session.onPush({ type: 'error', code: 'chat_rate' } as never);
    expect(h.toasts).toContain('Slow down — wait a moment before sending more');
  });

  it('de-duplicates: chat by id, rallies by state, helps and gifts within a short window', async () => {
    let now = 0;
    const d = new AllianceDedup(() => now);
    const c1: AllianceEvent = { type: 'alliance.chat', message: chat('m1') };
    expect(d.fresh(c1)).toBe(true);
    expect(d.fresh(c1)).toBe(false);
    const r1: AllianceEvent = { type: 'rally.updated', rally: rally() };
    expect(d.fresh(r1)).toBe(true);
    expect(d.fresh(r1)).toBe(false);
    const r2: AllianceEvent = {
      type: 'rally.updated',
      rally: rally({ members: [...rally().members, { id: 'p1', name: 'Chief', power: 9 }] }),
    };
    expect(d.fresh(r2)).toBe(true);
    expect(d.fresh({ type: 'rally.updated', rally: rally({ status: 'cancelled' }) })).toBe(true);
    const help: AllianceEvent = { type: 'alliance.help', from: 'Mara', n: 1 };
    expect(d.fresh(help)).toBe(true);
    now = 500;
    expect(d.fresh(help)).toBe(false);
    now = 5000;
    expect(d.fresh(help)).toBe(true);

    // the port keeps one copy of a line and announces it once
    const h = await online();
    expect(h.port.onEvent(c1)).toBe(true);
    expect(h.port.onEvent(c1)).toBe(false);
    expect(h.port.chat()).toHaveLength(1);
    expect(h.port.onEvent(r1)).toBe(true);
    expect(h.port.rallies().map((r) => r.id)).toEqual(['r1']);
  });
});

describe('alliance view models', () => {
  it('sorts members by power and offers kick / rank buttons only where the rank allows', () => {
    const m = me().members.concat([
      {
        id: 'p3',
        name: 'Oro',
        rank: 4,
        power: 500,
        furnaceLvl: 2,
        colBest: 1500,
        joinedAt: T0,
        lastSeen: T0,
      },
    ]);
    const lead = memberRows(m, 'p1');
    expect(lead.map((r) => r.name)).toEqual(['Mara', 'Chief', 'Oro']);
    expect(lead.find((r) => r.id === 'p1')).toMatchObject({
      you: true,
      canKick: false,
      up: null,
      canLead: false,
    });
    expect(lead.find((r) => r.id === 'p1')!.badge).toEqual({ cls: 'SSR', text: 'R5' });
    expect(lead.find((r) => r.id === 'p3')).toMatchObject({
      canKick: true,
      up: null,
      down: 3,
      canLead: true,
    });
    expect(lead.find((r) => r.id === 'p3')!.badge.cls).toBe('SR');
    expect(lead.find((r) => r.id === 'p2')).toMatchObject({ canKick: true, up: 4, down: 2 });
    expect(lead.find((r) => r.id === 'p2')!.badge.cls).toBe('R');
    // an R4 kicks lower ranks only and sets no ranks
    const r4 = memberRows(m, 'p3');
    expect(r4.find((r) => r.id === 'p2')).toMatchObject({
      canKick: true,
      up: null,
      down: null,
      canLead: false,
    });
    expect(r4.find((r) => r.id === 'p1')!.canKick).toBe(false);
    // an R3 does nothing
    expect(memberRows(m, 'p2').some((r) => r.canKick || r.up || r.down || r.canLead)).toBe(false);
  });

  it('marks own and system lines and offers JOIN while a rally still gathers', () => {
    const rs = [rally()];
    expect(chatLine(chat('m1'), 'p1', rs, [], T0).cls).toBe('');
    expect(chatLine(chat('m1', { from: { id: 'p1', name: 'Chief', rank: 5 } }), 'p1', rs, [], T0).cls).toBe(
      'me',
    );
    const sys = chat('m2', {
      from: null,
      text: null,
      key: 'ally.sys.rally',
      params: { name: 'Mara', lv: 3, id: 'r1' },
    });
    const l = chatLine(sys, 'p1', rs, [], T0);
    expect(l).toMatchObject({
      cls: 'sys',
      text: 'Mara started a rally on the Ice Titan Lv.3',
      rallyId: 'r1',
    });
    expect(chatLine(sys, 'p1', rs, [], T0 + 61_000).rallyId).toBeNull();
    expect(chatLine(sys, 'p1', rs, [{ rid: 'r1' }], T0).rallyId).toBeNull();
    const tech = chat('m3', {
      from: null,
      text: null,
      key: 'ally.sys.tech',
      params: { tech: 'roads', lv: 2 },
    });
    expect(chatLine(tech, 'p1', rs, [], T0).text).toBe('Swift Roads reached Lv.2');
    const rank = chat('m4', {
      from: null,
      text: null,
      key: 'ally.sys.rank',
      params: { name: 'Oro', rank: 4 },
    });
    expect(chatLine(rank, 'p1', rs, [], T0).text).toBe('Oro is now R4');
  });

  it('builds the help, tech and shop tabs and the nav dot', () => {
    const v = helpView(allySync({ gifts: 3, helpable: 4, helpReadyAt: T0 + 30_000 }), T0);
    expect(v.giftLabel).toBe('OPEN 3 GIFTS');
    expect(v.helpDisabled).toBe(true);
    expect(v.helpLabel).toBe('HELP MEMBERS · 0:30');
    const ready = helpView(allySync({ helpable: 4 }), T0);
    expect(ready).toMatchObject({ helpDisabled: false, helpLabel: 'HELP MEMBERS · 4' });
    const tr = techRows(null, { hearth: 2, iron: 5, roads: 0, aid: 0 }, 1);
    expect(tr.map((r) => r.id)).toEqual(['hearth', 'iron', 'roads', 'aid']);
    expect(tr[0]).toMatchObject({
      lv: 2,
      cost: 600,
      need: 220,
      canDonate: true,
      title: 'Shared Hearth · Lv.2/5',
    });
    expect(tr[1]).toMatchObject({ maxed: true, canDonate: false });
    expect(techRows(null, noTech(), 0)[0]!.canDonate).toBe(false);
    const shop = shopRows(50);
    expect(shop).toHaveLength(6);
    expect(shop.find((i) => i.id === 'bt')).toMatchObject({ afford: true, cost: 40, reward: { bait: 5 } });
    expect(shop.find((i) => i.id === 'sh')).toMatchObject({ afford: false, desc: 'Blocks rival raids' });
    expect(allyDotOn(null)).toBe(false);
    expect(allyDotOn(allySync())).toBe(false);
    expect(allyDotOn(allySync({ gifts: 1 }))).toBe(true);
    expect(allyDotOn(allySync({ helpable: 2 }))).toBe(true);
    expect(allyDotOn(allySync({ id: null, gifts: 1 }))).toBe(false);
  });
});
