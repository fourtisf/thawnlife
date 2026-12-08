/**
 * M8 account and moderation client: the account port against a fake server (link, switch to the
 * account a sign-in already has, sign out, delete, report, block), the update screen's 426 hook,
 * the session going quiet after it, the legal links and the sign-in providers per platform.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '@thawline/content';
import type { AccountInfo, AllianceEvent, ChatWire, SyncPayload } from '@thawline/shared';
import { codeOf, credError, deleteWordOk, hasLogin } from '../src/hud/screens/account';
import { termsHtml } from '../src/hud/markup';
import { ServerAccountPort } from '../src/net/account-port';
import { AllianceDedup, ServerAlliancePort } from '../src/net/alliance-port';
import { ApiClient } from '../src/net/api';
import { legalBase, legalUrl } from '../src/net/legal';
import { PushService, type PushTransport } from '../src/net/push';
import { ServerSession } from '../src/net/session';
import { isCancel, providersFor, type SignInDriver } from '../src/net/signin';
import { memoryStore, type KeyValueStore } from '../src/net/storage';
import { APP_STORE_SEARCH, PLAY_URL, storeUrl } from '../src/net/update-screen';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { payloadOf } from './support/payload';

const NOW = 1_780_000_000_000;

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
}
type Answer = { status?: number; body: unknown };

const auth = (playerId: string, n = 1) => ({
  playerId,
  isNew: false,
  accessToken: 'acc-' + playerId + n,
  refreshToken: 'ref-' + playerId + n,
  expiresIn: 900,
});

function harness(route: (c: Call) => Answer | null = () => null, store: KeyValueStore = memoryStore()) {
  const calls: Call[] = [];
  const toasts: string[] = [];
  const presenter: Presenter = { ...nullPresenter(), toast: (h) => void toasts.push(h) };
  const serverCity = new City(4242, nullPresenter(), 'production');
  serverCity.now = () => NOW;
  const state = (): SyncPayload => payloadOf(serverCity, NOW);
  const api = new ApiClient({
    baseUrl: 'http://api.test',
    store,
    now: () => NOW,
    client: 'ios/1.0.0',
    fetch: (async (url: string, init: RequestInit) => {
      const c: Call = {
        method: init.method ?? 'GET',
        path: url.replace('http://api.test', ''),
        body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
        headers: (init.headers ?? {}) as Record<string, string>,
      };
      calls.push(c);
      let r = route(c);
      if (!r) {
        if (c.path === '/auth/guest') r = { body: auth('p1') };
        else if (c.path === '/me/sync') r = { body: state() };
        else r = { body: { ok: true } };
      }
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
    }) as unknown as typeof fetch,
  });
  const session = new ServerSession(api, {
    ws: null,
    setTimeout: () => undefined,
    setInterval: () => undefined,
  });
  return { calls, toasts, presenter, session, api, store };
}

const driver = (tok: { idToken: string; authorizationCode?: string } | null | Error): SignInDriver => ({
  providers: ['apple', 'google'],
  token: () => (tok instanceof Error ? Promise.reject(tok) : Promise.resolve(tok)),
});

function pushFor(h: ReturnType<typeof harness>) {
  const tr: PushTransport = {
    platform: 'ios',
    permission: () => Promise.resolve('granted'),
    register: () => Promise.resolve('tok-7'),
    onOpen: () => undefined,
  };
  return new PushService({ post: (p, b) => h.api.post(p, b), transport: tr, store: memoryStore() });
}

async function opened(route?: (c: Call) => Answer | null, store?: KeyValueStore) {
  const h = harness(route, store);
  const boot = await h.session.open(h.presenter);
  const reloads = { n: 0 };
  return { ...h, city: boot.city, reloads };
}

describe('account port', () => {
  it('reads the account and links a sign-in, Apple code included', async () => {
    const h = await opened((c) =>
      c.path === '/account'
        ? { body: { id: 'p1', name: 'Ash', linked: { apple: false, google: false }, createdAt: NOW } }
        : null,
    );
    const port = new ServerAccountPort(h.city, {
      session: h.session,
      signIn: driver({ idToken: 'apple.jwt.token', authorizationCode: 'code-123456' }),
    });
    expect(port.online).toBe(true);
    expect(port.providers).toEqual(['apple', 'google']);
    expect((await port.info())?.id).toBe('p1');
    expect(await port.link('apple')).toEqual({ k: 'linked' });
    const link = h.calls.find((c) => c.path === '/auth/link')!;
    expect(link.body).toEqual({
      provider: 'apple',
      idToken: 'apple.jwt.token',
      authorizationCode: 'code-123456',
    });
    expect(link.headers.authorization).toBe('Bearer acc-p11');
  });

  it('a closed sheet is not an error; a failed sign-in says so', async () => {
    const h = await opened();
    const closed = new ServerAccountPort(h.city, { session: h.session, signIn: driver(null) });
    expect(await closed.link('google')).toEqual({ k: 'cancelled' });
    expect(h.toasts).toEqual([]);
    const broken = new ServerAccountPort(h.city, {
      session: h.session,
      signIn: driver(new Error('no network')),
    });
    expect(await broken.link('google')).toEqual({ k: 'failed' });
    expect(h.toasts).toEqual(['Sign-in failed — please retry']);
    expect(h.calls.some((c) => c.path === '/auth/link')).toBe(false);
  });

  it('a sign-in that has its own city: switch to it with the same token, then reload', async () => {
    const store = memoryStore();
    const h = await opened((c) => {
      if (c.path === '/auth/link') return { status: 409, body: { error: 'identity_in_use' } };
      if (c.path === '/auth/google') return { body: auth('p2') };
      return null;
    }, store);
    const push = pushFor(h);
    await push.afterTutorial();
    const port = new ServerAccountPort(h.city, {
      session: h.session,
      push,
      signIn: driver({ idToken: 'google.jwt.token' }),
      reload: () => void h.reloads.n++,
    });
    const r = await port.link('google');
    expect(r.k).toBe('in_use');
    if (r.k !== 'in_use') return;
    expect(await port.signIn('google', r.token)).toBe(true);
    const paths = h.calls.map((c) => c.path);
    // the old account's push token goes first, while it is still signed in
    expect(paths.indexOf('/push/unregister')).toBeLessThan(paths.indexOf('/auth/google'));
    const si = h.calls.find((c) => c.path === '/auth/google')!;
    expect(si.body).toMatchObject({ idToken: 'google.jwt.token', deviceId: h.api.deviceId });
    expect(si.headers.authorization).toBeUndefined();
    expect(h.api.playerId).toBe('p2');
    expect(store.get('thaw.refresh')).toBe('ref-p21');
    expect(h.reloads.n).toBe(1);
  });

  it('signing in to the account already on screen changes nothing', async () => {
    const h = await opened((c) => (c.path === '/auth/apple' ? { body: auth('p1', 2) } : null));
    const port = new ServerAccountPort(h.city, {
      session: h.session,
      signIn: driver({ idToken: 'apple.jwt.token' }),
      reload: () => void h.reloads.n++,
    });
    expect(await port.signIn('apple')).toBe(false);
    expect(h.reloads.n).toBe(0);
    expect(h.toasts.at(-1)).toBe('Linked to Apple');
  });

  it('creates an account with email + password: a code goes out, then the code confirms it', async () => {
    const h = await opened((c) => {
      if (c.path === '/auth/email/start' && c.body?.email === 'used@gmail.com')
        return { status: 409, body: { error: 'email_in_use' } };
      if (c.path === '/auth/email/verify' && c.body?.code === '000000')
        return { status: 400, body: { error: 'code_wrong' } };
      return null;
    });
    const port = new ServerAccountPort(h.city, { session: h.session, reload: () => void h.reloads.n++ });
    expect(port.playerId).toBe('p1');
    expect(await port.startEmail('chief@gmail.com', 'snowfall-77')).toBeNull();
    const start = h.calls.find((c) => c.path === '/auth/email/start')!;
    expect(start.body).toEqual({ email: 'chief@gmail.com', password: 'snowfall-77', lang: 'en' });
    expect(start.headers.authorization).toBe('Bearer acc-p11');
    // a wrong code is the text the screen shows (the toasts stay quiet)
    expect(await port.verifyEmail('chief@gmail.com', '000000')).toBe('Incorrect code — please retry');
    expect(await port.verifyEmail('chief@gmail.com', '123456')).toBeNull();
    const verify = h.calls.filter((c) => c.path === '/auth/email/verify').at(-1)!;
    expect(verify.body).toEqual({ email: 'chief@gmail.com', code: '123456' });
    expect(verify.headers.authorization).toBe('Bearer acc-p11');
    expect(await port.startEmail('used@gmail.com', 'snowfall-77')).toBe(
      'Email already in use by another account',
    );
    expect(h.toasts).toEqual([]);
    expect(h.reloads.n).toBe(0);
  });

  it('logs in with email + password: push first, then that city opens here', async () => {
    const store = memoryStore();
    const h = await opened((c) => (c.path === '/auth/email/login' ? { body: auth('p2') } : null), store);
    const push = pushFor(h);
    await push.afterTutorial();
    const port = new ServerAccountPort(h.city, {
      session: h.session,
      push,
      reload: () => void h.reloads.n++,
    });
    expect(await port.logInEmail('chief@gmail.com', 'snowfall-77')).toBeNull();
    const paths = h.calls.map((c) => c.path);
    expect(paths.indexOf('/auth/email/login')).toBeLessThan(paths.indexOf('/push/unregister'));
    const li = h.calls.find((c) => c.path === '/auth/email/login')!;
    expect(li.body).toEqual({ email: 'chief@gmail.com', password: 'snowfall-77' });
    expect(li.headers.authorization).toBeUndefined();
    // the push token left with the old account's session, before the new tokens came in
    const un = h.calls.find((c) => c.path === '/push/unregister')!;
    expect(un.headers.authorization).toBe('Bearer acc-p11');
    expect(h.api.playerId).toBe('p2');
    expect(store.get('thaw.refresh')).toBe('ref-p21');
    expect(h.reloads.n).toBe(1);
  });

  it('a wrong password keeps the city on screen; the same account changes nothing', async () => {
    let answer: Answer = { status: 401, body: { error: 'bad_login' } };
    const store = memoryStore();
    const h = await opened((c) => (c.path === '/auth/email/login' ? answer : null), store);
    const port = new ServerAccountPort(h.city, { session: h.session, reload: () => void h.reloads.n++ });
    expect(await port.logInEmail('chief@gmail.com', 'nope-nope')).toBe('Incorrect email or password');
    expect(h.api.playerId).toBe('p1');
    expect(store.get('thaw.refresh')).toBe('ref-p11');
    answer = { body: auth('p1', 2) };
    expect(await port.logInEmail('chief@gmail.com', 'snowfall-77')).toBe(
      'You are already logged in to this account',
    );
    expect(h.reloads.n).toBe(0);
    expect(h.toasts).toEqual([]);
  });

  it('forgot the password: the code and a new password open that account here', async () => {
    const store = memoryStore();
    let reset: Answer = { status: 400, body: { error: 'code_expired' } };
    const h = await opened((c) => (c.path === '/auth/email/reset' ? reset : null), store);
    const port = new ServerAccountPort(h.city, { session: h.session, reload: () => void h.reloads.n++ });
    expect(await port.forgotPassword('chief@gmail.com')).toBeNull();
    const fg = h.calls.find((c) => c.path === '/auth/email/forgot')!;
    expect(fg.body).toEqual({ email: 'chief@gmail.com', lang: 'en' });
    expect(fg.headers.authorization).toBeUndefined();
    expect(await port.resetPassword('chief@gmail.com', '123456', 'new-snow-88')).toBe(
      'Code expired — request a new one',
    );
    expect(h.reloads.n).toBe(0);
    // the reset signs the account out everywhere: the game reloads even into the same account
    reset = { body: auth('p1', 3) };
    expect(await port.resetPassword('chief@gmail.com', '123456', 'new-snow-88')).toBeNull();
    const rs = h.calls.filter((c) => c.path === '/auth/email/reset').at(-1)!;
    expect(rs.body).toEqual({ email: 'chief@gmail.com', code: '123456', password: 'new-snow-88' });
    expect(rs.headers.authorization).toBeUndefined();
    expect(store.get('thaw.refresh')).toBe('ref-p13');
    expect(h.reloads.n).toBe(1);
  });

  it('the web lets in an account with an email, Apple or Google; a guest is asked for one', () => {
    const info = (email: string | null, apple = false, google = false): AccountInfo => ({
      id: 'p1',
      name: 'Chief',
      linked: { apple, google },
      email,
      createdAt: NOW,
    });
    expect(hasLogin(info(null))).toBe(false);
    expect(hasLogin(info('chief@gmail.com'))).toBe(true);
    expect(hasLogin(info(null, true))).toBe(true);
    expect(hasLogin(info(null, false, true))).toBe(true);
  });

  it('reads a typed code: six digits, spaces and dashes dropped', () => {
    expect(codeOf('123456')).toBe('123456');
    expect(codeOf(' 123 456 ')).toBe('123456');
    expect(codeOf('123-456')).toBe('123456');
    expect(codeOf('12345')).toBeNull();
    expect(codeOf('1234567')).toBeNull();
    expect(codeOf('12a456')).toBeNull();
  });

  it('checks typed credentials before asking the server', () => {
    expect(credError('', 'x', false)).toBe('account.login.empty');
    expect(credError('a@b.co', '', false)).toBe('account.login.empty');
    expect(credError('not-an-email', 'long-enough', true)).toBe('account.email.bad');
    expect(credError('chief@gmail.com', 'short', true)).toBe('account.email.short');
    // logging in does not judge the length of an old password
    expect(credError(' chief@gmail.com ', 'short', false)).toBeNull();
    expect(credError('chief@gmail.com', 'long-enough', true)).toBeNull();
  });

  it('sign-out: push first, logout, then a new device id so the next guest is a new city', async () => {
    const store = memoryStore();
    const h = await opened(undefined, store);
    const oldDevice = h.api.deviceId;
    const push = pushFor(h);
    await push.afterTutorial();
    const port = new ServerAccountPort(h.city, {
      session: h.session,
      push,
      reload: () => void h.reloads.n++,
    });
    expect(await port.signOut()).toBe(true);
    const paths = h.calls.map((c) => c.path);
    expect(paths.slice(-2)).toEqual(['/push/unregister', '/auth/logout']);
    expect(store.get('thaw.refresh')).toBeNull();
    expect(h.api.deviceId).not.toBe(oldDevice);
    expect(h.reloads.n).toBe(1);
  });

  it('deletes with the confirmation the server asks for, then forgets the device', async () => {
    const store = memoryStore();
    const h = await opened(undefined, store);
    const oldDevice = h.api.deviceId;
    const port = new ServerAccountPort(h.city, { session: h.session });
    expect(await port.deleteAccount()).toBe(true);
    const del = h.calls.at(-1)!;
    expect(del.path).toBe('/account/delete');
    expect(del.body).toEqual({ confirm: 'DELETE' });
    expect(h.api.playerId).toBeNull();
    expect(h.api.deviceId).not.toBe(oldDevice);
    // the closed session sends nothing more (gathering, syncs)
    const n = h.calls.length;
    h.session.save();
    await h.session.idle();
    expect(h.calls.length).toBe(n);
  });

  it('a refused deletion keeps the account and says why', async () => {
    const h = await opened((c) =>
      c.path === '/account/delete' ? { status: 401, body: { error: 'banned' } } : null,
    );
    const port = new ServerAccountPort(h.city, { session: h.session });
    // the 401 re-auths once; the second answer is the same
    expect(await port.deleteAccount()).toBe(false);
    expect(h.toasts.at(-1)).toBe('This account is suspended');
  });

  it('reports, blocks and unblocks', async () => {
    const blocks = [{ id: 'b1', name: 'Grim', at: NOW }];
    const h = await opened((c) => {
      if (c.path === '/report') return { body: { id: 'r1', duplicate: false } };
      if (c.path === '/blocks' && c.method === 'POST') return { body: { blocks } };
      if (c.path === '/blocks') return { body: { blocks } };
      if (c.path.startsWith('/blocks/')) return { body: { blocks: [] } };
      return null;
    });
    const port = new ServerAccountPort(h.city, { session: h.session });
    expect(
      await port.report({ kind: 'chat', targetId: 'b1', ref: '42', reason: 'abuse', note: 'mean' }),
    ).toBe(true);
    expect(h.calls.at(-1)!.body).toEqual({
      kind: 'chat',
      targetId: 'b1',
      ref: '42',
      reason: 'abuse',
      note: 'mean',
    });
    expect(h.toasts.at(-1)).toContain('24 hours');
    expect(await port.block('b1')).toBe(true);
    expect(h.calls.at(-1)!.body).toEqual({ playerId: 'b1' });
    expect(await port.blocks()).toEqual(blocks);
    expect(await port.unblock('b1')).toEqual([]);
    expect(h.calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/blocks/b1', body: null });
  });

  it('a report the server turns down shows its reason', async () => {
    const h = await opened((c) =>
      c.path === '/report' ? { status: 429, body: { error: 'report_limit' } } : null,
    );
    const port = new ServerAccountPort(h.city, { session: h.session });
    expect(await port.report({ kind: 'player', targetId: 'x', reason: 'name' })).toBe(false);
    expect(h.toasts.at(-1)).toBe('Daily report limit reached — try again tomorrow');
  });
});

describe('update required (426)', () => {
  it('calls the hook and the session stops sending', async () => {
    let gate = false;
    const h = await opened((c) =>
      gate && c.path !== '/auth/guest' ? { status: 426, body: { error: 'update_required' } } : null,
    );
    let shown = 0;
    h.api.onUpdateRequired = () => void shown++;
    gate = true;
    h.session.requestSync('full');
    await h.session.idle();
    expect(shown).toBe(1);
    const n = h.calls.length;
    h.session.requestSync('full');
    await h.session.idle();
    expect(h.calls.length).toBe(n);
  });

  it('a read that keeps failing waits before trying again instead of looping', async () => {
    const timers: number[] = [];
    let fail = false;
    const calls: string[] = [];
    const api = new ApiClient({
      baseUrl: 'http://api.test',
      store: memoryStore(),
      fetch: (async (url: string) => {
        const path = url.replace('http://api.test', '');
        calls.push(path);
        if (path === '/auth/guest') return new Response(JSON.stringify(auth('p1')));
        const city = new City(4242, nullPresenter(), 'production');
        if (fail) return new Response(JSON.stringify({ error: 'internal' }), { status: 500 });
        return new Response(JSON.stringify(payloadOf(city, NOW)));
      }) as unknown as typeof fetch,
    });
    const s = new ServerSession(api, {
      ws: null,
      setTimeout: (_fn, ms) => void timers.push(ms),
      setInterval: () => undefined,
    });
    await s.open(nullPresenter());
    fail = true;
    s.requestSync('full');
    await s.idle();
    await s.idle();
    await s.idle();
    const reads = calls.filter((p) => p === '/me/sync').length;
    // the first read at boot, the failed one, one retry at once, then a timer
    expect(reads).toBe(3);
    expect(timers).toEqual([2000]);
  });

  it('sends players to their store', () => {
    expect(storeUrl('android')).toBe(PLAY_URL);
    expect(PLAY_URL).toContain('id=com.fourtis.thawline');
    expect(storeUrl('ios', 'https://apps.apple.com/app/id123')).toBe('https://apps.apple.com/app/id123');
    expect(storeUrl('ios')).toBe(APP_STORE_SEARCH);
    expect(storeUrl('web')).toBeNull();
  });
});

describe('moderated chat', () => {
  const line = (id: string, from: string): ChatWire => ({
    id,
    at: NOW,
    from: { id: from, name: from.toUpperCase(), rank: 1 },
    text: 'hi',
    key: null,
    params: null,
  });

  it('a line a moderator removed leaves every screen; a blocked chief’s lines go at once', async () => {
    const h = await opened();
    const port = new ServerAlliancePort(h.session, h.city);
    for (const [i, who] of ['a', 'b', 'a'].entries())
      port.onEvent({ type: 'alliance.chat', message: line(String(i + 1), who) });
    expect(port.chat().map((l) => l.id)).toEqual(['1', '2', '3']);
    const del: AllianceEvent = { type: 'alliance.chat.deleted', id: '2' };
    expect(port.onEvent(del)).toBe(true);
    expect(port.onEvent(del)).toBe(false);
    expect(port.chat().map((l) => l.id)).toEqual(['1', '3']);
    const v = port.version;
    port.hideFrom('a');
    expect(port.chat()).toEqual([]);
    expect(port.version).toBeGreaterThan(v);
    // a deletion changes nothing in the city: no resync is queued
    const n = h.calls.length;
    h.session.onPush(del);
    await h.session.idle();
    expect(h.calls.length).toBe(n);
  });

  it('dedups deletions by line id', () => {
    const d = new AllianceDedup(() => 0);
    expect(d.fresh({ type: 'alliance.chat.deleted', id: '9' })).toBe(true);
    expect(d.fresh({ type: 'alliance.chat.deleted', id: '9' })).toBe(false);
    expect(d.fresh({ type: 'alliance.chat.deleted', id: '10' })).toBe(true);
  });
});

describe('legal pages and sign-in providers', () => {
  afterEach(() => setLocale('en'));

  it('finds the legal pages for web and native builds', () => {
    expect(legalBase({ legalUrl: 'https://play.example.com/', apiUrl: 'https://api.other.com' })).toBe(
      'https://play.example.com',
    );
    expect(legalBase({ webOrigin: 'https://play.example.com' })).toBe('https://play.example.com');
    expect(legalBase({ apiUrl: 'https://api.example.com/' })).toBe('https://play.example.com');
    expect(legalBase({ apiUrl: 'http://localhost:4000' })).toBe('');
    expect(legalUrl('https://p.x', 'privacy', 'en')).toBe('https://p.x/privacy');
    expect(legalUrl('https://p.x', 'terms', 'id')).toBe('https://p.x/terms#id');
  });

  it('the start screen links the Terms and the Privacy Policy, in the player’s language', () => {
    const en = termsHtml('https://p.x');
    expect(en).toBe(
      'By playing, you agree to the <a href="https://p.x/terms" target="_blank" rel="noopener">Terms of Service</a> and <a href="https://p.x/privacy" target="_blank" rel="noopener">Privacy Policy</a>.',
    );
    setLocale('id');
    expect(termsHtml('https://p.x')).toContain('href="https://p.x/privacy#id"');
    expect(termsHtml('')).toBe('Dengan bermain, Anda menyetujui Ketentuan Layanan dan Kebijakan Privasi.');
  });

  it('offers Apple and Google on iOS, Google on Android, none on the web', () => {
    const env = { web: 'w.apps.googleusercontent.com', ios: 'i.apps.googleusercontent.com' };
    expect(providersFor('ios', env)).toEqual(['apple', 'google']);
    expect(providersFor('ios', {})).toEqual(['apple']);
    expect(providersFor('android', env)).toEqual(['google']);
    expect(providersFor('android', {})).toEqual([]);
    expect(providersFor('web', env)).toEqual([]);
  });

  it('tells a closed sheet from a failure', () => {
    expect(isCancel(new Error('The user canceled the sign-in flow.'))).toBe(true);
    expect(isCancel(new Error('com.apple.AuthenticationServices.AuthorizationError error 1001.'))).toBe(true);
    expect(isCancel(new Error('Network error'))).toBe(false);
  });

  it('confirms deletion with the word of the player’s language', () => {
    expect(deleteWordOk(' delete ')).toBe(true);
    expect(deleteWordOk('HAPUS')).toBe(false);
    setLocale('id');
    expect(deleteWordOk('hapus')).toBe(true);
    expect(deleteWordOk('DELETE')).toBe(false);
  });
});
