import { randomBytes, randomUUID } from 'node:crypto';
import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  APPLE_REVOKE_URL,
  APPLE_TOKEN_URL,
  appleTokensFromConfig,
  createAppleTokens,
  type AppleTokens,
} from '../src/auth/apple-tokens';
import { loadConfig } from '../src/config';
import { idToken, makeApp, type Harness } from './support/harness';

const RUN = randomUUID().slice(0, 8);
const TEAM = 'TEAM123456';
const KID = 'KEY1234567';
const CLIENT = 'com.fourtis.thawline';
const tokenKey = randomBytes(32).toString('base64');

interface Call {
  url: string;
  form: URLSearchParams;
}
/** A fake Apple: answers from `reply`, records every call. */
function fakeApple(reply: (url: string, form: URLSearchParams) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const form = new URLSearchParams(String(init?.body ?? ''));
    calls.push({ url, form });
    return reply(url, form);
  }) as typeof fetch;
  return { calls, fetch: f };
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let pem: string;
let publicKey: Awaited<ReturnType<typeof generateKeyPair>>['publicKey'];
beforeAll(async () => {
  const k = await generateKeyPair('ES256', { extractable: true });
  pem = await exportPKCS8(k.privateKey);
  publicKey = k.publicKey;
});

const service = (f: typeof fetch): AppleTokens =>
  createAppleTokens({ teamId: TEAM, keyId: KID, privateKey: pem, tokenKey, fetch: f });

describe('Apple token service', () => {
  it('exchanges a code with a client secret signed by the Sign in with Apple key', async () => {
    const a = fakeApple(() => json(200, { refresh_token: 'r-1', access_token: 'x', id_token: 'y' }));
    expect(await service(a.fetch).exchange('code-abc', CLIENT)).toBe('r-1');
    expect(a.calls).toHaveLength(1);
    const { url, form } = a.calls[0]!;
    expect(url).toBe(APPLE_TOKEN_URL);
    expect(form.get('grant_type')).toBe('authorization_code');
    expect(form.get('code')).toBe('code-abc');
    expect(form.get('client_id')).toBe(CLIENT);
    const { payload, protectedHeader } = await jwtVerify(form.get('client_secret')!, publicKey, {
      issuer: TEAM,
      audience: 'https://appleid.apple.com',
      subject: CLIENT,
    });
    expect(protectedHeader).toMatchObject({ alg: 'ES256', kid: KID });
    expect(payload.exp! - payload.iat!).toBe(300);
  });

  it('gives null when Apple refuses the code or cannot be reached', async () => {
    expect(
      await service(fakeApple(() => json(400, { error: 'invalid_grant' })).fetch).exchange('c', CLIENT),
    ).toBe(null);
    expect(await service(fakeApple(() => json(200, {})).fetch).exchange('c', CLIENT)).toBe(null);
    const down = fakeApple(() => {
      throw new TypeError('fetch failed');
    });
    expect(await service(down.fetch).exchange('c', CLIENT)).toBe(null);
  });

  it('revokes a refresh token', async () => {
    const a = fakeApple(() => new Response('', { status: 200 }));
    expect(await service(a.fetch).revoke('r-1', CLIENT)).toBe(true);
    const { url, form } = a.calls[0]!;
    expect(url).toBe(APPLE_REVOKE_URL);
    expect(form.get('token')).toBe('r-1');
    expect(form.get('token_type_hint')).toBe('refresh_token');
    expect(form.get('client_id')).toBe(CLIENT);
    expect(form.get('client_secret')).toBeTruthy();
    expect(
      await service(fakeApple(() => json(400, { error: 'invalid_client' })).fetch).revoke('r', CLIENT),
    ).toBe(false);
  });

  it('seals tokens so the database never holds them in clear', () => {
    const s = service(fakeApple(() => json(200, {})).fetch);
    const sealed = s.seal('r-secret-token');
    expect(sealed).not.toContain('r-secret-token');
    expect(s.seal('r-secret-token')).not.toBe(sealed); // fresh IV each time
    expect(s.open(sealed)).toBe('r-secret-token');
    const parts = sealed.split('.');
    parts[3] = parts[3]!.slice(0, -2) + (parts[3]!.endsWith('AA') ? 'BB' : 'AA');
    expect(s.open(parts.join('.'))).toBe(null);
    const other = createAppleTokens({
      teamId: TEAM,
      keyId: KID,
      privateKey: pem,
      tokenKey: randomBytes(32).toString('base64'),
    });
    expect(other.open(sealed)).toBe(null);
    expect(s.open('garbage')).toBe(null);
  });

  it('is off unless every setting is there, and the config refuses a half setup', () => {
    const base = {
      APPLE_TEAM_ID: TEAM,
      APPLE_SIGNIN_KEY_ID: KID,
      APPLE_SIGNIN_KEY: '',
      TOKEN_ENC_KEY: tokenKey,
    };
    expect(appleTokensFromConfig(base).enabled).toBe(false);
    expect(appleTokensFromConfig({ ...base, APPLE_SIGNIN_KEY: pem }).enabled).toBe(true);
    expect(appleTokensFromConfig({ ...base, APPLE_SIGNIN_KEY: pem.replace(/\n/g, '\\n') }).enabled).toBe(
      true,
    );
    expect(() =>
      createAppleTokens({ teamId: TEAM, keyId: KID, privateKey: pem, tokenKey: 'c2hvcnQ=' }),
    ).toThrow(/32 bytes/);
    expect(() => loadConfig({ NODE_ENV: 'test', APPLE_SIGNIN_KEY: pem })).toThrow(/TOKEN_ENC_KEY/);
  });
});

describe('Sign in with Apple keeps the token; deletion revokes it', () => {
  let h: Harness;
  let fail = false;
  const apple = fakeApple((url) => {
    if (url === APPLE_TOKEN_URL)
      return fail ? json(400, { error: 'invalid_grant' }) : json(200, { refresh_token: 'r-77' });
    return new Response('', { status: 200 });
  });
  beforeAll(async () => {
    h = await makeApp({ apple: service(apple.fetch) });
  });
  afterAll(async () => h.close());

  const row = (id: string) =>
    h.db.player.findUniqueOrThrow({ where: { id }, select: { appleRefresh: true, appleClientId: true } });

  it('stores the refresh token sealed on sign-in, and revokes it when the account is deleted', async () => {
    const r = await h.call('POST', '/auth/apple', undefined, {
      idToken: await idToken('apple', `apple-keep-${RUN}`),
      authorizationCode: 'code-from-the-native-button',
    });
    expect(r.status).toBe(200);
    const p = await row(r.body.playerId);
    expect(p.appleClientId).toBe(CLIENT);
    expect(p.appleRefresh).toBeTruthy();
    expect(p.appleRefresh).not.toContain('r-77');

    const del = await h.call('POST', '/account/delete', r.body.accessToken, { confirm: 'DELETE' });
    expect(del.status).toBe(200);
    const revoke = apple.calls.filter((c) => c.url === APPLE_REVOKE_URL);
    expect(revoke).toHaveLength(1);
    expect(revoke[0]!.form.get('token')).toBe('r-77');
    expect(revoke[0]!.form.get('client_id')).toBe(CLIENT);
    expect(await h.db.player.findUnique({ where: { id: r.body.playerId } })).toBe(null);
  });

  it('stores it when a guest links Apple too', async () => {
    const g = await h.guest();
    const r = await g.post('/auth/link', {
      provider: 'apple',
      idToken: await idToken('apple', `apple-link-${RUN}`),
      authorizationCode: 'code-on-link',
    });
    expect(r.status).toBe(200);
    expect((await row(g.playerId)).appleRefresh).toBeTruthy();
  });

  it('signs in even when Apple refuses the code, and deletion has nothing to revoke', async () => {
    fail = true;
    try {
      const r = await h.call('POST', '/auth/apple', undefined, {
        idToken: await idToken('apple', `apple-refused-${RUN}`),
        authorizationCode: 'expired-code-xyz',
      });
      expect(r.status).toBe(200);
      expect((await row(r.body.playerId)).appleRefresh).toBe(null);
      const before = apple.calls.length;
      expect(
        (await h.call('POST', '/account/delete', r.body.accessToken, { confirm: 'DELETE' })).status,
      ).toBe(200);
      expect(apple.calls.slice(before).filter((c) => c.url === APPLE_REVOKE_URL)).toEqual([]);
    } finally {
      fail = false;
    }
  });

  it('ignores a code on Google sign-in and works without one on Apple', async () => {
    const before = apple.calls.length;
    const g = await h.call('POST', '/auth/google', undefined, {
      idToken: await idToken('google', `google-code-${RUN}`),
      authorizationCode: 'not-for-google',
    });
    expect(g.status).toBe(200);
    const a = await h.call('POST', '/auth/apple', undefined, {
      idToken: await idToken('apple', `apple-nocode-${RUN}`),
    });
    expect(a.status).toBe(200);
    expect(apple.calls.length).toBe(before);
    expect((await row(a.body.playerId)).appleRefresh).toBe(null);
  });
});
