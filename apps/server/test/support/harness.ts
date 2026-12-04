/** Builds the real app against the test database with a controllable clock and fake identity keys. */
import { randomUUID } from 'node:crypto';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import type { InjectOptions } from 'fastify';
import type { AppleTokens } from '../../src/auth/apple-tokens';
import { buildApp } from '../../src/app';
import { createIdentityVerifier } from '../../src/auth/providers';
import { loadConfig } from '../../src/config';
import { createDb } from '../../src/db';
import type { TimerScheduler } from '../../src/jobs/timers';
import { createHub } from '../../src/realtime/hub';
import type { IapVerifier } from '../../src/iap/verify';
import { createPush, memorySender } from '../../src/push/push';
import { TEST_DB } from './global-setup';
import { memoryEmail, type EmailSender } from '../../src/email/sender';

export const T0 = Date.UTC(2026, 11, 1, 10, 0, 0);
const APPLE_AUD = 'com.fourtis.thawline';
const GOOGLE_AUD = 'test-google-client';

const keysPromise = (async () => {
  const apple = await generateKeyPair('RS256');
  const google = await generateKeyPair('RS256');
  const jwk = async (k: Parameters<typeof exportJWK>[0], kid: string) => ({
    ...(await exportJWK(k)),
    kid,
    alg: 'RS256',
    use: 'sig',
  });
  return {
    apple,
    google,
    jwks: {
      apple: createLocalJWKSet({ keys: [await jwk(apple.publicKey, 'a1')] }),
      google: createLocalJWKSet({ keys: [await jwk(google.publicKey, 'g1')] }),
    },
  };
})();

/** Mint a provider identity token the way Apple/Google would. */
export async function idToken(
  provider: 'apple' | 'google',
  sub: string,
  opts: { aud?: string; iss?: string } = {},
) {
  const k = await keysPromise;
  const key = provider === 'apple' ? k.apple.privateKey : k.google.privateKey;
  return new SignJWT({ email: `${sub}@example.test` })
    .setProtectedHeader({ alg: 'RS256', kid: provider === 'apple' ? 'a1' : 'g1' })
    .setSubject(sub)
    .setIssuer(
      opts.iss ?? (provider === 'apple' ? 'https://appleid.apple.com' : 'https://accounts.google.com'),
    )
    .setAudience(opts.aud ?? (provider === 'apple' ? APPLE_AUD : GOOGLE_AUD))
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(key);
}

const sharedDb = createDb(TEST_DB);

export async function makeApp(
  opts: {
    profile?: 'production' | 'demo';
    env?: Record<string, string>;
    timers?: TimerScheduler;
    iap?: IapVerifier;
    apple?: AppleTokens;
    email?: EmailSender;
  } = {},
) {
  const k = await keysPromise;
  const clock = { t: T0 };
  const pushes = memorySender();
  const mails = memoryEmail();
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DB,
    // in-process hub, timers and rate-limit store: tests stay independent of a shared Redis
    REDIS_URL: '',
    APPLE_CLIENT_IDS: APPLE_AUD,
    GOOGLE_CLIENT_IDS: GOOGLE_AUD,
    PACING_PROFILE: opts.profile ?? 'production',
    RATE_LIMIT_PER_MIN: '100000',
    AUTH_RATE_LIMIT_PER_MIN: '100000',
    ...opts.env,
  });
  const hub = createHub('');
  const app = await buildApp(config, {
    db: sharedDb,
    clock: () => clock.t,
    hub,
    push: createPush(sharedDb, pushes, () => clock.t),
    ...(opts.timers ? { timers: opts.timers } : {}),
    ...(opts.iap ? { iap: opts.iap } : {}),
    ...(opts.apple ? { apple: opts.apple } : {}),
    email: opts.email ?? mails,
    verifier: createIdentityVerifier({
      appleClientIds: [APPLE_AUD],
      googleClientIds: [GOOGLE_AUD],
      keys: k.jwks,
    }),
  });
  await app.ready();

  const call = async (
    method: InjectOptions['method'],
    url: string,
    token?: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const res = await app.inject({
      method,
      url,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      ...(body !== undefined ? { payload: body as object } : {}),
    });
    return {
      status: res.statusCode,
      body: (res.body ? res.json() : null) as any, // eslint-disable-line @typescript-eslint/no-explicit-any
      headers: res.headers,
    };
  };

  /** Create a guest and return a small authenticated client. */
  const guest = async (deviceId = 'dev-' + randomUUID()) => {
    const r = await call('POST', '/auth/guest', undefined, { deviceId });
    if (r.status !== 200) throw new Error(JSON.stringify(r.body));
    return client(
      r.body.accessToken as string,
      r.body.playerId as string,
      deviceId,
      r.body.refreshToken as string,
    );
  };

  const client = (token: string, playerId: string, deviceId: string, refreshToken: string) => ({
    token,
    playerId,
    deviceId,
    refreshToken,
    get: (url: string) => call('GET', url, token),
    post: (url: string, body: unknown = {}, headers?: Record<string, string>) =>
      call('POST', url, token, body, headers),
  });

  /** Advance the server clock; `online` keeps the player "seen" by syncing every 30 s. */
  const advance = async (ms: number, c?: { get: (u: string) => Promise<unknown> }) => {
    if (!c) {
      clock.t += ms;
      return;
    }
    let left = ms;
    while (left > 0) {
      const step = Math.min(30_000, left);
      clock.t += step;
      left -= step;
      await c.get('/me/sync');
    }
  };

  /** The 6-digit code in the last email sent to `to`. */
  const codeFor = (to: string): string | null => {
    const m = mails.sent.filter((x) => x.to === to).at(-1);
    return m ? (/\b(\d{6})\b/.exec(m.text)?.[1] ?? null) : null;
  };

  /** Create an email account on a client's city: start, read the emailed code, verify. */
  const linkEmail = async (
    c: { post: (u: string, b?: unknown) => Promise<{ status: number; body: unknown }> },
    email: string,
    password: string,
  ) => {
    const s = await c.post('/auth/email/start', { email, password });
    if (s.status !== 200) return s;
    return c.post('/auth/email/verify', { email, code: codeFor(email.trim().toLowerCase()) });
  };

  return {
    app,
    clock,
    call,
    guest,
    client,
    advance,
    pushes,
    mails,
    codeFor,
    linkEmail,
    hub,
    db: sharedDb,
    close: () => app.close(),
  };
}

export type Harness = Awaited<ReturnType<typeof makeApp>>;
