/**
 * Sign in with Apple / Google: verify the identity token (a JWT signed by the provider) against the
 * provider's JWKS, issuer and our client ids (audience). Key sets are injectable for tests.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { unauthorized } from '../errors';

export interface IdentityVerifier {
  verify(
    provider: 'apple' | 'google',
    idToken: string,
  ): Promise<{ sub: string; email?: string; /** the client id the token was issued to */ aud?: string }>;
}

export interface ProviderConfig {
  appleClientIds: string[];
  googleClientIds: string[];
  /** Override key sets (tests). */
  keys?: Partial<Record<'apple' | 'google', JWTVerifyGetKey>>;
}

const ISSUERS = {
  apple: ['https://appleid.apple.com'],
  google: ['https://accounts.google.com', 'accounts.google.com'],
} as const;

const JWKS_URLS = {
  apple: 'https://appleid.apple.com/auth/keys',
  google: 'https://www.googleapis.com/oauth2/v3/certs',
} as const;

export function createIdentityVerifier(cfg: ProviderConfig): IdentityVerifier {
  const sets: Partial<Record<'apple' | 'google', JWTVerifyGetKey>> = { ...cfg.keys };
  const keyset = (p: 'apple' | 'google') => (sets[p] ??= createRemoteJWKSet(new URL(JWKS_URLS[p])));
  return {
    async verify(provider, idToken) {
      const audience = provider === 'apple' ? cfg.appleClientIds : cfg.googleClientIds;
      if (!audience.length) throw unauthorized('provider_disabled', `${provider} sign-in is not configured`);
      try {
        const { payload } = await jwtVerify(idToken, keyset(provider), {
          issuer: [...ISSUERS[provider]],
          audience,
        });
        if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('no sub');
        return {
          sub: payload.sub,
          email: typeof payload.email === 'string' ? payload.email : undefined,
          aud: typeof payload.aud === 'string' ? payload.aud : payload.aud?.[0],
        };
      } catch {
        throw unauthorized('id_token_invalid');
      }
    },
  };
}
