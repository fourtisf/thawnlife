import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { checkPassword, hashPassword, parseAdmins } from '../src/admin/auth';
import { loadConfig } from '../src/config';
import { makeApp, type Harness } from './support/harness';

const DAY = 86_400_000;
const PASSWORD = 'correct horse battery staple';
// a day no other test file reaches: KPI windows see only this file's players and events
const DAY0 = Date.UTC(2031, 5, 10);
let h: Harness;
let admin: string;

type G = Awaited<ReturnType<Harness['guest']>>;
const as = (token: string) => ({
  get: (url: string) => h.call('GET', url, token),
  post: (url: string, body: unknown = {}) => h.call('POST', url, token, body),
  put: (url: string, body: unknown = {}) => h.call('PUT', url, token, body),
});
const ops = () => as(admin);

beforeAll(async () => {
  h = await makeApp({
    env: {
      ADMIN_USERS: `ops:${hashPassword(PASSWORD)},bad-entry,viewer:${hashPassword('another long password')}`,
      ADMIN_JWT_SECRET: 'admin-test-secret-0123456789',
      IAP_TEST_MODE: '1',
    },
  });
  h.clock.t = DAY0 + 10 * 3600_000;
});
// tests move the clock by days: sign in again each time (the token lasts 12 hours)
beforeEach(async () => {
  const r = await h.call('POST', '/admin/login', undefined, { name: 'ops', password: PASSWORD });
  admin = r.body.token as string;
});
afterAll(async () => {
  await h.db.liveConfig.deleteMany({});
  await h.close();
});

describe('admin sign-in', () => {
  it('hashes with scrypt and skips malformed entries', () => {
    const list = parseAdmins([`a:${hashPassword('pw-one-long-enough')}`, 'b:sha256:abc', 'c', '']);
    expect(list.map((x) => x.name)).toEqual(['a']);
    expect(checkPassword(list, 'a', 'pw-one-long-enough')).toBe('a');
    expect(checkPassword(list, 'a', 'pw-one-long-enougH')).toBeNull();
    expect(checkPassword(list, 'b', 'pw-one-long-enough')).toBeNull();
    // the same password hashes differently each time (random salt)
    expect(hashPassword('x'.repeat(12))).not.toBe(hashPassword('x'.repeat(12)));
  });

  it('refuses placeholder secrets in production', () => {
    const base = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@db:5432/x',
      JWT_SECRET: 'a'.repeat(48),
      JWT_REFRESH_SECRET: 'b'.repeat(48),
    };
    expect(() => loadConfig({ ...base, JWT_SECRET: 'change-me-access-secret' })).toThrow('JWT secrets');
    const ops = { ADMIN_USERS: `ops:${hashPassword('x'.repeat(12))}` };
    expect(() => loadConfig({ ...base, ...ops })).toThrow('ADMIN_JWT_SECRET');
    expect(() =>
      loadConfig({ ...base, ...ops, ADMIN_JWT_SECRET: 'change-me-admin-secret-0123456789' }),
    ).toThrow('ADMIN_JWT_SECRET');
    expect(loadConfig({ ...base, ...ops, ADMIN_JWT_SECRET: 'c'.repeat(48) }).ADMIN_USERS).toHaveLength(1);
  });

  it('refuses wrong passwords, unknown admins and player tokens', async () => {
    const bad = await h.call('POST', '/admin/login', undefined, { name: 'ops', password: 'nope' });
    expect([bad.status, bad.body.error]).toEqual([401, 'admin_login_failed']);
    // another admin's password does not open this account
    const swap = await h.call('POST', '/admin/login', undefined, {
      name: 'ops',
      password: 'another long password',
    });
    expect(swap.status).toBe(401);
    expect(
      (await h.call('POST', '/admin/login', undefined, { name: 'root', password: PASSWORD })).status,
    ).toBe(401);

    const g = await h.guest();
    const asPlayer = await as(g.token).get('/admin/kpi');
    expect([asPlayer.status, asPlayer.body.error]).toEqual([401, 'admin_token_invalid']);
    expect((await h.call('GET', '/admin/kpi')).status).toBe(401);
    // and an admin token is no player token
    expect((await ops().get('/me/sync')).status).toBe(401);

    const logins = await h.db.adminAudit.findMany({ where: { admin: 'ops', action: 'login' } });
    expect(logins.length).toBeGreaterThanOrEqual(1);
  });

  it('expires the admin token after 12 hours', async () => {
    const r = await h.call('POST', '/admin/login', undefined, {
      name: 'viewer',
      password: 'another long password',
    });
    expect(r.body.name).toBe('viewer');
    const t = r.body.token as string;
    expect((await as(t).get('/admin/audit')).status).toBe(200);
    const was = h.clock.t;
    h.clock.t += 12 * 3600_000 + 1000;
    expect((await as(t).get('/admin/audit')).status).toBe(401);
    h.clock.t = was;
  });

  it('drops an admin removed from ADMIN_USERS even with a valid token', async () => {
    const other = await makeApp({
      env: {
        ADMIN_USERS: `viewer:${hashPassword('another long password')}`,
        ADMIN_JWT_SECRET: 'admin-test-secret-0123456789',
      },
    });
    other.clock.t = h.clock.t;
    expect((await other.call('GET', '/admin/audit', admin)).status).toBe(401);
    await other.close();
  });
});

describe('KPIs', () => {
  it('counts daily actives, installs, revenue and retention by UTC day', async () => {
    const day = (n: number) => new Date(DAY0 + n * DAY + 9 * 3600_000);
    // the test database keeps earlier runs: clear this file's far-future days first
    const since = new Date(DAY0 - DAY);
    await h.db.analyticsEvent.deleteMany({ where: { at: { gte: since } } });
    await h.db.purchase.deleteMany({ where: { createdAt: { gte: since } } });
    await h.db.player.updateMany({
      where: { createdAt: { gte: since } },
      data: { createdAt: new Date(DAY0 - 400 * DAY) },
    });
    const a = await h.guest();
    const b = await h.guest();
    for (const g of [a, b])
      await h.db.player.update({ where: { id: g.playerId }, data: { createdAt: day(0) } });
    // the day's first request writes `day_active` once
    await a.get('/me/sync');
    await a.get('/me/sync');
    await b.get('/me/sync');
    expect(await h.db.analyticsEvent.count({ where: { playerId: a.playerId, name: 'day_active' } })).toBe(1);

    await h.advance(DAY);
    await a.get('/me/sync');
    expect(await h.db.analyticsEvent.count({ where: { playerId: a.playerId, name: 'day_active' } })).toBe(2);
    const sale = (g: G, idr: number, env: string) =>
      h.db.purchase.create({
        data: {
          playerId: g.playerId,
          platform: 'apple',
          storeTxId: 'kpi-' + randomUUID(),
          sku: 'thawline.gems980',
          productId: 'gems980',
          env,
          idr,
          vipPts: idr / 100,
          result: {},
          store: {},
          createdAt: day(1),
        },
      });
    await sale(a, 4_000_000, 'production');
    await sale(a, 79_000, 'production');
    await sale(b, 15_000, 'sandbox');
    await h.advance(DAY);
    admin = (await h.call('POST', '/admin/login', undefined, { name: 'ops', password: PASSWORD })).body.token;

    const k = (await ops().get('/admin/kpi?days=3')).body;
    expect(k.days.map((d: { day: string }) => d.day)).toEqual(['2031-06-12', '2031-06-11', '2031-06-10']);
    const [d2, d1, d0] = k.days;
    expect(d0).toMatchObject({ dau: 2, installs: 2, revenueIdr: 0, d1: 0.5, d7: null, d30: null });
    expect(d1).toMatchObject({
      dau: 1,
      installs: 0,
      revenueIdr: 4_079_000,
      payers: 1,
      purchases: 2,
      d1: null,
    });
    expect(d2).toMatchObject({ dau: 0, revenueIdr: 0 });
    expect(k.topSpenders[0]).toMatchObject({ id: a.playerId, idr: 4_079_000, purchases: 2 });
    expect(k.topSpenders.some((t: { id: string }) => t.id === b.playerId)).toBe(false);
    expect(Array.isArray(k.questFunnel)).toBe(true);

    // store testers count only when asked
    const all = (await ops().get('/admin/kpi?days=3&sandbox=true')).body;
    expect(all.days[1]).toMatchObject({ revenueIdr: 4_094_000, payers: 2, purchases: 3 });
    expect((await ops().get('/admin/kpi?days=0')).status).toBe(400);
  });
});

describe('players', () => {
  it('finds a player by name, id, email or device and shows their record', async () => {
    const g = await h.guest();
    const name = 'Zed' + randomUUID().slice(0, 6);
    const email = `${name.toLowerCase()}@gmail.com`;
    await h.db.player.update({ where: { id: g.playerId }, data: { name } });
    expect((await h.linkEmail(g, email, 'long-enough')).status).toBe(200);
    for (const q of [name.toLowerCase(), g.playerId, g.deviceId, email.toUpperCase()]) {
      const r = (await ops().get('/admin/players?q=' + encodeURIComponent(q))).body;
      expect(r.players.map((p: { id: string }) => p.id)).toContain(g.playerId);
    }
    expect((await ops().get('/admin/players')).status).toBe(400);

    await g.post('/iap/validate', {
      platform: 'apple',
      sku: 'thawline.gems160',
      receipt: 'test:adm-' + randomUUID(),
    });
    const d = (await ops().get('/admin/players/' + g.playerId)).body;
    expect(d.player).toMatchObject({ id: g.playerId, name, banned: false, appleSub: false, email });
    expect(d.player).not.toHaveProperty('passwordHash');
    expect(d.player.city.furnaceLvl).toBeGreaterThanOrEqual(1);
    expect(d.purchases).toHaveLength(1);
    expect(d.purchases[0]).not.toHaveProperty('token');
    expect(d.audits.some((x: { reason: string }) => x.reason === 'iap.purchase')).toBe(true);
    expect((await ops().get('/admin/players/' + randomUUID())).status).toBe(404);
  });

  it('bans and unbans: devices are signed out and cannot sign back in', async () => {
    const g = await h.guest();
    const ban = await ops().post(`/admin/players/${g.playerId}/ban`, {
      banned: true,
      reason: 'chargeback abuse',
    });
    expect(ban.body).toEqual({ ok: true });
    expect(await h.db.refreshToken.count({ where: { playerId: g.playerId } })).toBe(0);
    expect((await h.call('POST', '/auth/refresh', undefined, { refreshToken: g.refreshToken })).status).toBe(
      401,
    );
    const again = await h.call('POST', '/auth/guest', undefined, { deviceId: g.deviceId });
    expect([again.status, again.body.error]).toEqual([401, 'banned']);
    expect((await ops().post(`/admin/players/${g.playerId}/ban`, { banned: true, reason: '' })).status).toBe(
      400,
    );

    await ops().post(`/admin/players/${g.playerId}/ban`, { banned: false, reason: 'appeal accepted' });
    expect((await h.call('POST', '/auth/guest', undefined, { deviceId: g.deviceId })).status).toBe(200);
    const acts = (await ops().get('/admin/players/' + g.playerId)).body.adminActions;
    expect(acts.map((x: { action: string }) => x.action)).toEqual(['unban', 'ban']);
    expect(acts[1]).toMatchObject({ admin: 'ops', params: { reason: 'chargeback abuse' } });
  });

  it('deletes an account on a request made outside the app', async () => {
    const g = await h.guest();
    const url = `/admin/players/${g.playerId}/delete`;
    expect((await ops().post(url, { reason: 'web request' })).status).toBe(400);
    expect((await ops().post(url, { confirm: 'DELETE', reason: '' })).status).toBe(400);
    // a guest never signed in with Apple: nothing to revoke
    expect((await ops().post(url, { confirm: 'DELETE', reason: 'web request #12' })).body).toEqual({
      ok: true,
      appleRevoked: null,
    });
    expect(await h.db.player.findUnique({ where: { id: g.playerId } })).toBeNull();
    expect(await h.db.analyticsEvent.count({ where: { playerId: g.playerId } })).toBe(0);
    expect((await ops().post(url, { confirm: 'DELETE', reason: 'again' })).status).toBe(404);
    const acts = await h.db.adminAudit.findMany({ where: { target: g.playerId } });
    expect(acts.map((x) => [x.admin, x.action, x.params])).toEqual([
      ['ops', 'delete', { reason: 'web request #12', appleRevoked: null }],
    ]);
  });

  it('sends a compensation mail that the player claims once', async () => {
    const g = await h.guest();
    const r = await ops().post(`/admin/players/${g.playerId}/mail`, {
      title: 'Sorry for the outage',
      body: 'Here is something for the trouble.',
      reward: { g: 50, s5: 2 },
    });
    expect(r.status).toBe(200);
    const m = (await g.get('/mail/list')).body.mails.find((x: { id: string }) => x.id === r.body.mailId);
    expect(m).toMatchObject({ title: 'Sorry for the outage', claimed: false });
    const before = (await g.get('/me/sync')).body.player.gems;
    const c = await g.post('/mail/claim', { id: r.body.mailId });
    expect(c.status).toBe(200);
    expect(c.body.state.player.gems).toBe(before + 50);
    expect((await g.post('/mail/claim', { id: r.body.mailId })).body.error).toBe('already_claimed');

    // attachments are bounded and closed
    const big = { title: 'x', body: 'y', reward: { g: 1_000_000 } };
    expect((await ops().post(`/admin/players/${g.playerId}/mail`, big)).status).toBe(400);
    const odd = { title: 'x', body: 'y', reward: { diamonds: 5 } };
    expect((await ops().post(`/admin/players/${g.playerId}/mail`, odd)).status).toBe(400);
    expect(
      (await ops().post(`/admin/players/${randomUUID()}/mail`, { title: 'x', body: 'y', reward: null }))
        .status,
    ).toBe(404);
  });

  it('broadcasts to one state', async () => {
    // the test database is not wiped between runs: a wide range keeps earlier runs' players out
    const stateId = 100_000 + Math.floor(Math.random() * 1_000_000_000);
    const gs = [await h.guest(), await h.guest()];
    for (const g of gs) await h.db.player.update({ where: { id: g.playerId }, data: { stateId } });
    const r = await ops().post('/admin/broadcast', {
      title: 'Maintenance tonight',
      body: 'The servers rest at 02:00 UTC.',
      reward: { g: 20 },
      stateId,
      ttlDays: 3,
    });
    expect(r.body.sent).toBe(2);
    for (const g of gs) {
      const mails = (await g.get('/mail/list')).body.mails as { title: string }[];
      expect(mails.filter((x) => x.title === 'Maintenance tonight')).toHaveLength(1);
    }
    const audit = await h.db.adminAudit.findFirst({
      where: { action: 'broadcast' },
      orderBy: { id: 'desc' },
    });
    expect(audit).toMatchObject({ admin: 'ops', target: `state:${stateId}` });
  });

  it('lists purchases without their store tokens', async () => {
    const r = (await ops().get('/admin/purchases?limit=5')).body.purchases as Record<string, unknown>[];
    expect(r.length).toBeGreaterThan(0);
    expect(r[0]).toHaveProperty('player');
    expect(r[0]).not.toHaveProperty('token');
  });
});

describe('live config', () => {
  it('switches events and offers off and on, with a message of the day', async () => {
    const g = await h.guest();
    const cfg = (await ops().get('/admin/config')).body.values;
    expect(cfg).toMatchObject({ wheel: { enabled: true }, offers: { enabled: true } });
    expect((await g.get('/live/config')).body).toEqual({
      offers: true,
      wheel: true,
      festival: true,
      hall: true,
      motd: null,
    });

    const off = await ops().put('/admin/config/wheel', { value: { enabled: false } });
    expect(off.body.values.wheel).toEqual({ enabled: false });
    await ops().put('/admin/config/festival', { value: { enabled: false } });
    await ops().put('/admin/config/hall', { value: { enabled: false } });
    await ops().put('/admin/config/offers', { value: { enabled: false } });
    await ops().put('/admin/config/motd', { value: { text: 'Double coal weekend', until: h.clock.t + DAY } });
    expect((await g.get('/live/config')).body).toEqual({
      offers: false,
      wheel: false,
      festival: false,
      hall: false,
      motd: 'Double coal weekend',
    });
    const k = { 'idempotency-key': randomUUID() };
    const spin = await g.post('/wheel/spin', {}, k);
    expect([spin.status, spin.body.error]).toEqual([409, 'event_closed']);
    expect(
      (await g.post('/festival/buy', { id: 'sh' }, { 'idempotency-key': randomUUID() })).body.error,
    ).toBe('event_closed');
    expect((await g.post('/hall/claim', { i: 0 }, { 'idempotency-key': randomUUID() })).body.error).toBe(
      'event_closed',
    );
    expect((await g.post('/offers/trigger', { trigger: 'not_enough_gems' })).body.result).toEqual({
      offer: null,
    });

    // bad values and unknown keys are refused
    expect((await ops().put('/admin/config/wheel', { value: { enabled: 'no' } })).status).toBe(400);
    expect((await ops().put('/admin/config/prices', { value: {} })).status).toBe(400);

    await ops().put('/admin/config/wheel', { value: { enabled: true } });
    await ops().put('/admin/config/offers', { value: { enabled: true } });
    expect((await g.get('/live/config')).body).toMatchObject({ wheel: true, offers: true, festival: false });
    expect((await g.post('/offers/trigger', { trigger: 'not_enough_gems' })).body.result.offer?.id).toBe(
      'gems',
    );
    expect((await g.post('/wheel/spin', {}, { 'idempotency-key': randomUUID() })).status).toBe(200);
    const acts = (await ops().get('/admin/audit?limit=7')).body.actions as {
      action: string;
      target: string;
    }[];
    expect(acts[0]).toMatchObject({ action: 'config', target: 'offers' });
    expect(acts.filter((x) => x.action === 'config').length).toBe(7);
    // the message of the day ends on time
    h.clock.t += DAY + 1000;
    expect((await g.get('/live/config')).body.motd).toBeNull();
  });
});
