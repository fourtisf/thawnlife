/**
 * Sign in with Apple token revocation (Apple's account-deletion guidance for apps that offer Sign in
 * with Apple): the native button hands the app an authorization code with the identity token; the
 * server exchanges it for a refresh token, keeps it sealed (AES-256-GCM) on the player, and revokes
 * it when the account is deleted.
 *
 * Apple authenticates these calls with a client secret: a short-lived ES256 JWT signed with a Sign
 * in with Apple key (team id, key id, .p8 key). `fetch` is injectable for tests.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { SignJWT, importPKCS8 } from 'jose';
import { readSecret, type Config } from '../config';

export const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
export const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke';
const TIMEOUT_MS = 8000;

export interface AppleTokens {
  /** False when the Sign in with Apple key or the token key is not configured: nothing is stored. */
  readonly enabled: boolean;
  /** Exchange an authorization code for a refresh token (null when Apple refuses or is unreachable). */
  exchange(code: string, clientId: string): Promise<string | null>;
  /** Revoke a refresh token; true when Apple accepted it. */
  revoke(refreshToken: string, clientId: string): Promise<boolean>;
  /** Seal a token for the database. */
  seal(token: string): string;
  /** Open a sealed token; null when it was sealed with another key or tampered with. */
  open(sealed: string): string | null;
}

export interface AppleTokensConfig {
  teamId: string;
  keyId: string;
  /** The .p8 private key (PKCS#8 PEM). */
  privateKey: string;
  /** 32 bytes, base64: seals the stored refresh tokens. */
  tokenKey: string;
  fetch?: typeof fetch;
  now?: () => number;
}

/** A disabled service: sign-in works without storing anything, deletion has nothing to revoke. */
export const appleTokensOff: AppleTokens = {
  enabled: false,
  exchange: async () => null,
  revoke: async () => false,
  seal: () => {
    throw new Error('apple tokens disabled');
  },
  open: () => null,
};

export function createAppleTokens(cfg: AppleTokensConfig): AppleTokens {
  const key = Buffer.from(cfg.tokenKey, 'base64');
  if (key.length !== 32) throw new Error('TOKEN_ENC_KEY must be 32 bytes, base64');
  const doFetch = cfg.fetch ?? fetch;
  const now = cfg.now ?? Date.now;
  const signingKey = importPKCS8(cfg.privateKey.replace(/\\n/g, '\n'), 'ES256');

  /** Apple's client secret: valid five minutes, enough for one call. */
  const clientSecret = async (clientId: string): Promise<string> => {
    const iat = Math.floor(now() / 1000);
    return new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: cfg.keyId })
      .setIssuer(cfg.teamId)
      .setSubject(clientId)
      .setAudience('https://appleid.apple.com')
      .setIssuedAt(iat)
      .setExpirationTime(iat + 300)
      .sign(await signingKey);
  };

  const post = async (url: string, form: Record<string, string>) =>
    doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

  return {
    enabled: true,
    async exchange(code, clientId) {
      try {
        const res = await post(APPLE_TOKEN_URL, {
          client_id: clientId,
          client_secret: await clientSecret(clientId),
          code,
          grant_type: 'authorization_code',
        });
        if (!res.ok) return null;
        const body = (await res.json()) as { refresh_token?: unknown };
        return typeof body.refresh_token === 'string' && body.refresh_token ? body.refresh_token : null;
      } catch {
        return null;
      }
    },
    async revoke(refreshToken, clientId) {
      try {
        const res = await post(APPLE_REVOKE_URL, {
          client_id: clientId,
          client_secret: await clientSecret(clientId),
          token: refreshToken,
          token_type_hint: 'refresh_token',
        });
        return res.ok;
      } catch {
        return false;
      }
    },
    seal(token) {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', key, iv);
      const ct = Buffer.concat([c.update(token, 'utf8'), c.final()]);
      return ['v1', iv, c.getAuthTag(), ct]
        .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
        .join('.');
    },
    open(sealed) {
      const [v, iv, tag, ct] = sealed.split('.');
      if (v !== 'v1' || !iv || !tag || !ct) return null;
      try {
        const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
        d.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
      } catch {
        return null;
      }
    },
  };
}

/** The service from `.env`, or the disabled one when any of the four settings is missing. */
export function appleTokensFromConfig(
  c: Pick<Config, 'APPLE_TEAM_ID' | 'APPLE_SIGNIN_KEY_ID' | 'APPLE_SIGNIN_KEY' | 'TOKEN_ENC_KEY'>,
): AppleTokens {
  if (!c.APPLE_TEAM_ID || !c.APPLE_SIGNIN_KEY_ID || !c.APPLE_SIGNIN_KEY || !c.TOKEN_ENC_KEY)
    return appleTokensOff;
  const pem = c.APPLE_SIGNIN_KEY.includes('PRIVATE KEY')
    ? c.APPLE_SIGNIN_KEY
    : readSecret(c.APPLE_SIGNIN_KEY);
  return createAppleTokens({
    teamId: c.APPLE_TEAM_ID,
    keyId: c.APPLE_SIGNIN_KEY_ID,
    privateKey: pem,
    tokenKey: c.TOKEN_ENC_KEY,
  });
}
