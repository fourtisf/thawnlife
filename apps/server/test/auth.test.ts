import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { noEmail } from '../src/email/sender';
import { idToken, makeApp, type Harness } from './support/harness';

/** Identities are unique per run: the test database is not wiped between runs. */
const RUN = randomUUID().slice(0, 8);
let h: Harness;
beforeAll(async () => {
  h = await makeApp();
});
afterAll(async () => h.close());

describe('health', () => {
  it('GET /health', async () => {
    const r = await h.call('GET', '/health');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, game: 'THAWLINE' });
  });
});

describe('CORS', () => {
  it('lets the browser and app WebViews send every method the API uses', async () => {
    const r = await h.call('OPTIONS', '/blocks/00000000-0000-4000-8000-000000000000', undefined, undefined, {
      origin: 'capacitor://localhost',
      'access-control-request-method': 'DELETE',
      'access-control-request-headers': 'authorization,x-client',
    });
    expect(r.status).toBe(204);
    expect(String(r.headers['access-control-allow-methods'])).toContain('DELETE');
  });
});

describe('POST /auth/guest', () => {
  it('creates a guest with a city, and the same device logs back into it', async () => {
    const a = await h.call('POST', '/auth/guest', undefined, { deviceId: `device-abc-123-${RUN}` });
    expect(a.status).toBe(200);
    expect(a.body.isNew).toBe(true);
    expect(a.body.accessToken).toBeTruthy();
    const b = await h.call('POST', '/auth/guest', undefined, { deviceId: `device-abc-123-${RUN}` });
    expect(b.body.playerId).toBe(a.body.playerId);
    expect(b.body.isNew).toBe(false);
  });

  it('rejects malformed device ids', async () => {
    const r = await h.call('POST', '/auth/guest', undefined, { deviceId: 'x' });
    expect(r.status).toBe(400);
  });

  it('requires a token for game routes', async () => {
    expect((await h.call('GET', '/me/sync')).status).toBe(401);
    expect((await h.call('GET', '/me/sync', 'not-a-jwt')).status).toBe(401);
  });

  it('rate-limits sign-in attempts per client IP, which a client cannot forge', async () => {
    const lim = await makeApp({ env: { AUTH_RATE_LIMIT_PER_MIN: '2' } });
    try {
      // Nginx appends the real client address; anything to its left came from the client
      const login = (n: number, token?: string) =>
        lim.call(
          'POST',
          '/auth/guest',
          token,
          { deviceId: `device-rl-${n}-${RUN}` },
          { 'x-forwarded-for': `10.9.9.${n}, 198.51.100.7` },
        );
      expect((await login(1)).status).toBe(200);
      expect((await login(2)).status).toBe(200);
      const r = await login(3);
      expect(r.status).toBe(429);
      expect(r.body.error).toBe('rate_limited');
      // a made-up bearer token does not open a fresh bucket either
      expect((await login(4, 'forged.token.' + RUN)).status).toBe(429);
      // another real client is unaffected
      const other = await lim.call(
        'POST',
        '/auth/guest',
        undefined,
        { deviceId: `device-rl-5-${RUN}` },
        { 'x-forwarded-for': '198.51.100.8' },
      );
      expect(other.status).toBe(200);
    } finally {
      await lim.close();
    }
  });
});

describe('POST /auth/refresh + /auth/logout', () => {
  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const g = await h.guest();
    const r1 = await h.call('POST', '/auth/refresh', undefined, { refreshToken: g.refreshToken });
    expect(r1.status).toBe(200);
    expect(r1.body.playerId).toBe(g.playerId);
    // reusing the old token is theft: rejected and the new one dies too
    const reuse = await h.call('POST', '/auth/refresh', undefined, { refreshToken: g.refreshToken });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error).toBe('refresh_reused');
    const r2 = await h.call('POST', '/auth/refresh', undefined, { refreshToken: r1.body.refreshToken });
    expect(r2.status).toBe(401);
  });

  it('logout revokes refresh tokens', async () => {
    const g = await h.guest();
    expect((await g.post('/auth/logout')).status).toBe(200);
    expect((await h.call('POST', '/auth/refresh', undefined, { refreshToken: g.refreshToken })).status).toBe(
      401,
    );
  });
});

describe('Sign in with Apple / Google', () => {
  it('verifies the identity token and creates an account', async () => {
    const r = await h.call('POST', '/auth/apple', undefined, {
      idToken: await idToken('apple', `apple-user-1-${RUN}`),
    });
    expect(r.status).toBe(200);
    expect(r.body.isNew).toBe(true);
    const again = await h.call('POST', '/auth/apple', undefined, {
      idToken: await idToken('apple', `apple-user-1-${RUN}`),
    });
    expect(again.body.playerId).toBe(r.body.playerId);
  });

  it('rejects tokens for another audience or issuer', async () => {
    const bad1 = await h.call('POST', '/auth/google', undefined, {
      idToken: await idToken('google', 'g1', { aud: 'someone-else' }),
    });
    expect(bad1.status).toBe(401);
    const bad2 = await h.call('POST', '/auth/google', undefined, {
      idToken: await idToken('google', 'g1', { iss: 'https://evil.example' }),
    });
    expect(bad2.status).toBe(401);
  });

  it('M2 pass: reinstall + login restores the city', async () => {
    // play as a guest, link Google, then "reinstall" (new device id) and sign in again
    const g = await h.guest();
    const s0 = await g.get('/me/sync');
    await g.post('/account/name', { name: 'Frostbite' });
    const link = await g.post('/auth/link', {
      provider: 'google',
      idToken: await idToken('google', `google-user-7-${RUN}`),
    });
    expect(link.status).toBe(200);
    const back = await h.call('POST', '/auth/google', undefined, {
      idToken: await idToken('google', `google-user-7-${RUN}`),
      deviceId: `brand-new-device-0001-${RUN}`,
    });
    expect(back.status).toBe(200);
    expect(back.body.playerId).toBe(g.playerId);
    const s1 = await h.call('GET', '/me/sync', back.body.accessToken);
    expect(s1.body.city.seed).toBe(s0.body.city.seed);
    expect(s1.body.player.name).toBe('Frostbite');
  });

  it('links a provider to the guest on the same device', async () => {
    const g = await h.guest(`device-link-me-01-${RUN}`);
    const r = await h.call('POST', '/auth/apple', undefined, {
      idToken: await idToken('apple', `apple-linker-${RUN}`),
      deviceId: `device-link-me-01-${RUN}`,
    });
    expect(r.body.playerId).toBe(g.playerId);
  });

  it('a second identity on a device whose guest is linked gets its own account', async () => {
    const dev = `device-shared-01-${RUN}`;
    const g = await h.guest(dev);
    await g.post('/auth/link', { provider: 'google', idToken: await idToken('google', `shared-a-${RUN}`) });
    const b = await h.call('POST', '/auth/google', undefined, {
      idToken: await idToken('google', `shared-b-${RUN}`),
      deviceId: dev,
    });
    expect(b.status).toBe(200);
    expect(b.body.isNew).toBe(true);
    expect(b.body.playerId).not.toBe(g.playerId);
    // the device's guest login still opens the first account
    expect((await h.call('POST', '/auth/guest', undefined, { deviceId: dev })).body.playerId).toBe(
      g.playerId,
    );
  });

  it('refuses to link an identity used by another account', async () => {
    await h.call('POST', '/auth/apple', undefined, { idToken: await idToken('apple', `apple-taken-${RUN}`) });
    const g = await h.guest();
    const r = await g.post('/auth/link', {
      provider: 'apple',
      idToken: await idToken('apple', `apple-taken-${RUN}`),
    });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe('identity_in_use');
  });
});

describe('email + password', () => {
  const mail = (tag: string) => `chief.${tag}.${RUN}@gmail.com`;
  const after = (ms: number) => (h.clock.t += ms);

  it('creates an account with an emailed code, and any device logs back in to it', async () => {
    const g = await h.guest();
    const email = mail('one');
    expect((await g.get('/account')).body.email).toBeNull();
    const s = await g.post('/auth/email/start', {
      email: `  ${email.toUpperCase()} `,
      password: 'snowfall-77',
      lang: 'id',
    });
    expect(s.status).toBe(200);
    expect(s.body).toEqual({ ok: true, email, resendInSec: 60 });
    // the code went to the address, in the player's language; nothing is on the account yet
    const sent = h.mails.sent.at(-1)!;
    expect(sent.to).toBe(email);
    expect(sent.subject).toMatch(/^\d{6} adalah kode THAWLINE kamu$/);
    expect(sent.html).toContain(h.codeFor(email)!);
    expect((await g.get('/account')).body.email).toBeNull();
    const bad = await g.post('/auth/email/verify', {
      email,
      code: h.codeFor(email) === '000000' ? '111111' : '000000',
    });
    expect([bad.status, bad.body.error]).toEqual([400, 'code_wrong']);
    const v = await g.post('/auth/email/verify', { email, code: h.codeFor(email) });
    expect(v.status).toBe(200);
    expect(v.body).toEqual({ ok: true, email });
    expect((await g.get('/account')).body.email).toBe(email);
    // a code works once
    expect((await g.post('/auth/email/verify', { email, code: h.codeFor(email) })).status).toBe(409);
    // a fresh device: same city, case and spaces do not matter
    const back = await h.call('POST', '/auth/email/login', undefined, {
      email: email.toUpperCase(),
      password: 'snowfall-77',
    });
    expect(back.status).toBe(200);
    expect(back.body.playerId).toBe(g.playerId);
    expect(back.body.isNew).toBe(false);
    const fresh = h.client(back.body.accessToken, back.body.playerId, 'none', back.body.refreshToken);
    expect((await fresh.get('/account')).body.id).toBe(g.playerId);
    // only hashes are stored
    const row = await h.db.player.findUnique({ where: { id: g.playerId } });
    expect(row!.passwordHash).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    const codes = await h.db.emailCode.findMany({ where: { email } });
    expect(codes.every((c) => !c.codeHash.includes(h.codeFor(email)!))).toBe(true);
  });

  it('codes expire, allow 5 tries, and are sent once a minute and 5 times an hour', async () => {
    const g = await h.guest();
    const email = mail('tries');
    await g.post('/auth/email/start', { email, password: 'long-enough' });
    const again = await g.post('/auth/email/start', { email, password: 'long-enough' });
    expect([again.status, again.body.error]).toEqual([429, 'code_cooldown']);
    const code = h.codeFor(email)!;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++)
      expect((await g.post('/auth/email/verify', { email, code: wrong })).body.error).toBe('code_wrong');
    expect((await g.post('/auth/email/verify', { email, code: wrong })).body.error).toBe('code_expired');
    expect((await g.post('/auth/email/verify', { email, code })).body.error).toBe('code_expired');
    // a new code a minute later replaces the old one, and runs out after 10 minutes
    after(61_000);
    await g.post('/auth/email/start', { email, password: 'long-enough' });
    after(10 * 60_000 + 1);
    expect((await g.post('/auth/email/verify', { email, code: h.codeFor(email) })).body.error).toBe(
      'code_expired',
    );
    for (let i = 0; i < 3; i++) {
      after(61_000);
      expect((await g.post('/auth/email/start', { email, password: 'long-enough' })).status).toBe(200);
    }
    after(61_000);
    const limit = await g.post('/auth/email/start', { email, password: 'long-enough' });
    expect([limit.status, limit.body.error]).toEqual([429, 'code_limit']);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const g = await h.guest();
    const email = mail('two');
    expect((await h.linkEmail(g, email, 'right-password')).status).toBe(200);
    const wrong = await h.call('POST', '/auth/email/login', undefined, { email, password: 'wrong-password' });
    const nobody = await h.call('POST', '/auth/email/login', undefined, {
      email: mail('nobody'),
      password: 'right-password',
    });
    expect([wrong.status, wrong.body.error]).toEqual([401, 'bad_login']);
    expect([nobody.status, nobody.body.error]).toEqual([401, 'bad_login']);
    // a malformed address is a bad request, not a failed login
    expect(
      (await h.call('POST', '/auth/email/login', undefined, { email: 'not-an-email', password: 'x' })).status,
    ).toBe(400);
  });

  it('validates, keeps one address per account and each address on one account', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const email = mail('three');
    expect((await a.post('/auth/email/start', { email, password: 'short' })).status).toBe(400);
    expect((await a.post('/auth/email/start', { email: 'nope', password: 'long-enough' })).status).toBe(400);
    expect(
      (await h.call('POST', '/auth/email/start', undefined, { email, password: 'long-enough' })).status,
    ).toBe(401);
    // b asks first, a finishes first: b's code no longer puts the address anywhere
    await b.post('/auth/email/start', { email, password: 'long-enough' });
    const bCode = h.codeFor(email)!;
    after(61_000);
    expect((await h.linkEmail(a, email, 'long-enough')).status).toBe(200);
    const late = await b.post('/auth/email/verify', { email, code: bCode });
    expect([late.status, late.body.error]).toEqual([409, 'email_in_use']);
    const again = await a.post('/auth/email/start', { email: mail('other'), password: 'long-enough' });
    expect([again.status, again.body.error]).toEqual([409, 'email_already_set']);
    const used = await b.post('/auth/email/start', { email: email.toUpperCase(), password: 'long-enough' });
    expect([used.status, used.body.error]).toEqual([409, 'email_in_use']);
  });

  it('forgot password: a code by email sets a new one, signs out other devices and logs in', async () => {
    const g = await h.guest();
    const email = mail('reset');
    await h.linkEmail(g, email, 'old-password');
    const before = h.mails.sent.length;
    // an unknown address gets the same answer and no email
    const unknown = await h.call('POST', '/auth/email/forgot', undefined, { email: mail('ghost') });
    expect(unknown.body).toEqual({ ok: true, resendInSec: 60 });
    after(61_000);
    const f = await h.call('POST', '/auth/email/forgot', undefined, { email: email.toUpperCase() });
    expect(f.body).toEqual({ ok: true, resendInSec: 60 });
    await vi.waitFor(() => expect(h.mails.sent.length).toBe(before + 1));
    expect(h.mails.sent.at(-1)!.to).toBe(email);
    expect(h.mails.sent.at(-1)!.subject).toMatch(/^\d{6} is your THAWLINE code$/);
    expect(h.mails.sent.at(-1)!.text).toContain('set a new password');
    const code = h.codeFor(email)!;
    const short = await h.call('POST', '/auth/email/reset', undefined, { email, code, password: 'short' });
    expect(short.status).toBe(400);
    const r = await h.call('POST', '/auth/email/reset', undefined, { email, code, password: 'new-password' });
    expect(r.status).toBe(200);
    expect(r.body.playerId).toBe(g.playerId);
    // the old device is signed out; the old password no longer works, the new one does
    expect((await h.call('POST', '/auth/refresh', undefined, { refreshToken: g.refreshToken })).status).toBe(
      401,
    );
    const old = await h.call('POST', '/auth/email/login', undefined, { email, password: 'old-password' });
    expect(old.body.error).toBe('bad_login');
    const now = await h.call('POST', '/auth/email/login', undefined, { email, password: 'new-password' });
    expect(now.body.playerId).toBe(g.playerId);
    // the code is spent
    const twice = await h.call('POST', '/auth/email/reset', undefined, {
      email,
      code,
      password: 'other-password',
    });
    expect(twice.body.error).toBe('code_expired');
  });

  it('without a mail server there are no email accounts', async () => {
    const off = await makeApp({ email: noEmail });
    try {
      const g = await off.guest();
      const s = await g.post('/auth/email/start', { email: mail('off'), password: 'long-enough' });
      expect([s.status, s.body.error]).toEqual([503, 'mail_unavailable']);
      const f = await off.call('POST', '/auth/email/forgot', undefined, { email: mail('off') });
      expect(f.body.error).toBe('mail_unavailable');
    } finally {
      await off.close();
    }
  });

  it('deleting the account frees the address', async () => {
    const g = await h.guest();
    const email = mail('four');
    await h.linkEmail(g, email, 'long-enough');
    expect((await g.post('/account/delete', { confirm: 'DELETE' })).status).toBe(200);
    const login = await h.call('POST', '/auth/email/login', undefined, { email, password: 'long-enough' });
    expect(login.body.error).toBe('bad_login');
    after(61_000);
    const next = await h.guest();
    expect((await h.linkEmail(next, email, 'long-enough')).status).toBe(200);
  });
});

describe('account', () => {
  it('shows the player id and which sign-ins are linked', async () => {
    const g = await h.guest();
    expect((await h.call('GET', '/account')).status).toBe(401);
    const a = await g.get('/account');
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ id: g.playerId, linked: { apple: false, google: false } });
    expect(typeof a.body.createdAt).toBe('number');
    await g.post('/auth/link', { provider: 'google', idToken: await idToken('google', `acct-g-${RUN}`) });
    expect((await g.get('/account')).body.linked).toEqual({ apple: false, google: true });
  });

  it('renames with validation', async () => {
    const g = await h.guest();
    expect((await g.post('/account/name', { name: 'A' })).status).toBe(400);
    const r = await g.post('/account/name', { name: 'Ash Warden' });
    expect(r.status).toBe(200);
    expect(r.body.state.player.name).toBe('Ash Warden');
  });

  it('deletes the account and everything it owns', async () => {
    const g = await h.guest();
    expect((await g.post('/account/delete', {})).status).toBe(400);
    const events = await h.db.analyticsEvent.count({ where: { playerId: g.playerId } });
    expect(events).toBeGreaterThan(0); // at least the install day's `day_active`
    const total = await h.db.analyticsEvent.count();
    expect((await g.post('/account/delete', { confirm: 'DELETE' })).status).toBe(200);
    // the access token is still within its lifetime: the account is gone all the same
    const gone = await g.get('/account');
    expect(gone.status).toBe(401);
    expect(gone.body.error).toBe('account_gone');
    expect(await h.db.player.findUnique({ where: { id: g.playerId } })).toBeNull();
    // analytics keep the event, not the player
    expect(await h.db.analyticsEvent.count({ where: { playerId: g.playerId } })).toBe(0);
    expect(await h.db.analyticsEvent.count()).toBe(total);
    expect(await h.db.city.findUnique({ where: { playerId: g.playerId } })).toBeNull();
    expect((await h.call('POST', '/auth/refresh', undefined, { refreshToken: g.refreshToken })).status).toBe(
      401,
    );
  });
});
