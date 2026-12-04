import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
