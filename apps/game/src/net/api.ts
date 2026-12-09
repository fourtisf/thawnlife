/**
 * HTTP client for the game server: guest login by device id, rotating refresh tokens, one
 * automatic re-auth on 401, request timeouts, idempotency keys and server-clock sampling.
 */
import type { ApiErrorBody, AuthTokens, SignInProvider } from '@thawline/shared';
import { deviceId, randomId, resetDeviceId, type KeyValueStore } from './storage';

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'ApiError';
  }
  /** Network failure or timeout (the request may or may not have reached the server). */
  get network(): boolean {
    return this.status === 0;
  }
}

const signedOut = (): ApiError => new ApiError('signed_out', 401);

export interface ApiOptions {
  baseUrl: string;
  store: KeyValueStore;
  fetch?: typeof fetch;
  /** Local wall clock (tests). */
  now?: () => number;
  timeoutMs?: number;
  /** `X-Client: <ios|android|web>/<x.y.z>` (M8): the server answers 426 to builds below its minimum. */
  client?: string;
}

/** What Sign in with Apple / Google hands the server (M8). */
export interface ProviderSignIn {
  idToken: string;
  authorizationCode?: string;
}

export interface RequestOptions {
  /** Send `Idempotency-Key` (claims, purchases, speed-ups). */
  idempotencyKey?: string;
  /** Skip the Authorization header (auth endpoints). */
  anonymous?: boolean;
  /**
   * Let the request outlive the page (fetch `keepalive`: analytics sent as the page is hidden or
   * closed). Browsers cap such bodies at 64 KB in all, so a larger one goes as a normal request.
   */
  keepalive?: boolean;
}

const REFRESH_KEY = 'thaw.refresh';
/** Below the browsers' 64 KB budget for `keepalive` bodies (counted in bytes; JSON is mostly ASCII). */
const KEEPALIVE_MAX = 60_000;

export class ApiClient {
  readonly baseUrl: string;
  private readonly store: KeyValueStore;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly timeoutMs: number;
  private readonly client: string | undefined;
  private access: string | null = null;
  private authing: Promise<AuthTokens> | null = null;
  playerId: string | null = null;
  /** The server answered 426 `update_required`: this build is below the live minimum (M8). */
  onUpdateRequired: (() => void) | null = null;
  /** serverNow − localNow, from the lowest-latency sample seen. */
  clockOffset = 0;
  private bestRtt = Infinity;
  private bestAt = 0;
  /** Set by `forgetDevice`: the page is about to reload, so nothing may log back in. */
  private ended = false;

  constructor(o: ApiOptions) {
    this.baseUrl = o.baseUrl.replace(/\/+$/, '');
    this.store = o.store;
    this.fetchImpl = o.fetch ?? ((...a) => fetch(...a));
    this.now = o.now ?? (() => Date.now());
    this.timeoutMs = o.timeoutMs ?? 15_000;
    this.client = o.client;
  }

  get deviceId(): string {
    return deviceId(this.store);
  }

  /** Server time estimate (ms). */
  serverNow(): number {
    return this.now() + this.clockOffset;
  }

  /** Feed a `serverNow` seen in a response sent at t0 and received at t1. */
  sampleClock(serverNow: number, t0: number, t1: number): void {
    const rtt = Math.max(0, t1 - t0);
    // keep the tightest sample, but let it age so drift and network changes are picked up
    const aged = this.bestRtt + (t1 - this.bestAt) / 60_000;
    if (rtt <= aged) {
      this.bestRtt = rtt;
      this.bestAt = t1;
      this.clockOffset = serverNow - (t0 + rtt / 2);
    }
  }

  /** Log in with the stored refresh token, or as the device's guest. */
  async login(): Promise<AuthTokens> {
    if (this.ended) throw signedOut();
    this.authing ??= this.doLogin().finally(() => (this.authing = null));
    return this.authing;
  }

  private async doLogin(): Promise<AuthTokens> {
    const refresh = this.store.get(REFRESH_KEY);
    if (refresh) {
      try {
        return this.adopt(
          await this.raw<AuthTokens>('POST', '/auth/refresh', { refreshToken: refresh }, { anonymous: true }),
          false,
        );
      } catch (e) {
        if (e instanceof ApiError && e.network) throw e;
        this.store.remove(REFRESH_KEY);
      }
    }
    return this.adopt(
      await this.raw<AuthTokens>('POST', '/auth/guest', { deviceId: this.deviceId }, { anonymous: true }),
      true,
    );
  }

  private adopt(t: AuthTokens, fromGuestLogin: boolean): AuthTokens {
    // a login still in flight when the device was forgotten must not store its tokens
    if (this.ended) throw signedOut();
    this.access = t.accessToken;
    this.playerId = t.playerId;
    this.store.set(REFRESH_KEY, t.refreshToken);
    // /auth/refresh omits `isNew`: a refreshed session is never a new account
    return { ...t, isNew: fromGuestLogin && !!t.isNew };
  }

  /**
   * Sign in with Apple / Google (M8): the account that has this identity, else this device's guest
   * when it has none of that provider yet, else a new account. The tokens replace the session's.
   */
  async signInWith(provider: SignInProvider, t: ProviderSignIn): Promise<AuthTokens> {
    const body = { idToken: t.idToken, deviceId: this.deviceId, authorizationCode: t.authorizationCode };
    return this.adopt(
      await this.raw<AuthTokens>('POST', `/auth/${provider}`, body, { anonymous: true }),
      false,
    );
  }

  /**
   * Email + password (any device): the tokens of the account with this address. Not yet used: the
   * caller finishes with the session on screen first, then hands them to `useTokens`.
   */
  emailLogin(email: string, password: string): Promise<AuthTokens> {
    return this.raw<AuthTokens>('POST', '/auth/email/login', { email, password }, { anonymous: true });
  }

  /** Forgot the password: the server emails a code when an account has the address. */
  emailForgot(email: string, lang: string): Promise<{ ok: boolean }> {
    return this.raw('POST', '/auth/email/forgot', { email, lang }, { anonymous: true });
  }

  /** A new password with the emailed code: the account's tokens (not yet used, as `emailLogin`). */
  emailReset(email: string, code: string, password: string): Promise<AuthTokens> {
    return this.raw<AuthTokens>('POST', '/auth/email/reset', { email, code, password }, { anonymous: true });
  }

  /** Make tokens from `emailLogin` / `emailReset` this session's. */
  useTokens(t: AuthTokens): AuthTokens {
    return this.adopt(t, false);
  }

  /** Forget the session (logout / account deletion). */
  forget(): void {
    this.access = null;
    this.playerId = null;
    this.store.remove(REFRESH_KEY);
  }

  /**
   * Forget the device's guest id too (sign-out of a linked account, account deletion): the next
   * guest login starts a new city instead of reopening the account the old id belongs to. From
   * here on the client refuses to log in: a request still in flight that the server now rejects
   * would otherwise sign in a new guest and store its token, and the reloaded page would open that
   * city as a saved one.
   */
  forgetDevice(): void {
    this.ended = true;
    this.forget();
    resetDeviceId(this.store);
  }

  get accessToken(): string | null {
    return this.access;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  post<T>(path: string, body: unknown = {}, o: RequestOptions = {}): Promise<T> {
    return this.request<T>('POST', path, body, o);
  }

  del<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }

  async request<T>(method: string, path: string, body?: unknown, o: RequestOptions = {}): Promise<T> {
    if (this.ended && !o.anonymous) throw signedOut();
    if (!this.access && !o.anonymous) await this.login();
    try {
      return await this.raw<T>(method, path, body, o);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && !o.anonymous && !this.ended) {
        this.access = null;
        await this.login();
        return this.raw<T>(method, path, body, o);
      }
      throw e;
    }
  }

  private async raw<T>(method: string, path: string, body: unknown, o: RequestOptions): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (!o.anonymous && this.access) headers.authorization = 'Bearer ' + this.access;
    if (o.idempotencyKey) headers['idempotency-key'] = o.idempotencyKey;
    if (this.client) headers['x-client'] = this.client;
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), this.timeoutMs) : null;
    const t0 = this.now();
    let res: Response;
    const payload = body === undefined ? undefined : JSON.stringify(body);
    try {
      res = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers,
        body: payload,
        signal: ctl?.signal,
        ...(o.keepalive && (payload?.length ?? 0) < KEEPALIVE_MAX ? { keepalive: true } : {}),
      });
    } catch (e) {
      throw new ApiError('network', 0, e instanceof Error ? e.message : String(e));
    } finally {
      if (timer) clearTimeout(timer);
    }
    const t1 = this.now();
    let data: unknown = null;
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!res.ok) {
      const b = (data ?? {}) as Partial<ApiErrorBody>;
      if (res.status === 426) this.onUpdateRequired?.();
      throw new ApiError(b.error ?? 'http_' + res.status, res.status, b.message);
    }
    const sn = serverNowOf(data);
    if (sn !== null) this.sampleClock(sn, t0, t1);
    return data as T;
  }

  /** WebSocket URL for push messages (token in the query, as browsers cannot set headers). */
  wsUrl(): string {
    const u = this.baseUrl.replace(/^http/, 'ws');
    return `${u}/ws?token=${encodeURIComponent(this.access ?? '')}`;
  }
}

function serverNowOf(d: unknown): number | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as { serverNow?: unknown; state?: { serverNow?: unknown } };
  if (typeof o.serverNow === 'number') return o.serverNow;
  if (o.state && typeof o.state.serverNow === 'number') return o.state.serverNow;
  return null;
}

export const newIdempotencyKey = (scope: string): string => `${scope}:${randomId()}`;
