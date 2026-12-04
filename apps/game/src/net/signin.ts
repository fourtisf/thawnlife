/**
 * Sign in with Apple / Google on the device (M8), through @capgo/capacitor-social-login. The game
 * only needs the provider's identity token (and, for Apple, the authorization code the server trades
 * for a token it can revoke when the account is deleted); the server verifies both.
 *
 * - iOS: Apple, and Google when `VITE_GOOGLE_IOS_CLIENT_ID` is set (App Store 4.8 asks for Apple
 *   next to any other sign-in, and iOS always has it).
 * - Android: Google, when `VITE_GOOGLE_WEB_CLIENT_ID` is set (Apple on Android needs a web
 *   redirect flow the game does not run).
 * - Web: none (the browser build plays as a device guest).
 */
import type { SocialLogin } from '@capgo/capacitor-social-login';
import type { SignInProvider } from '@thawline/shared';
import { clientPlatform } from './native';

export interface IdentityToken {
  idToken: string;
  /** Apple only: the one-time code (the server exchanges it for a revocable refresh token). */
  authorizationCode?: string;
}

export interface SignInDriver {
  readonly providers: readonly SignInProvider[];
  /** The provider's identity token; null when the player closed the sheet. Throws on failure. */
  token(p: SignInProvider): Promise<IdentityToken | null>;
}

export const noSignIn: SignInDriver = { providers: [], token: () => Promise.resolve(null) };

/** Errors the providers raise when the player backs out of the sheet. */
export const isCancel = (e: unknown): boolean =>
  /cancel|1001|12501|16:/i.test(e instanceof Error ? e.message : String(e));

/** Which providers this build offers on this platform. */
export function providersFor(
  platform: 'ios' | 'android' | 'web',
  env: { web?: string; ios?: string },
): SignInProvider[] {
  if (platform === 'ios') return env.web && env.ios ? ['apple', 'google'] : ['apple'];
  if (platform === 'android') return env.web ? ['google'] : [];
  return [];
}

export function createSignIn(): SignInDriver {
  const web = (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined) || undefined;
  const ios = (import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID as string | undefined) || undefined;
  const platform = clientPlatform();
  const providers = providersFor(platform, { web, ios });
  if (!providers.length) return noSignIn;
  type Plugin = typeof SocialLogin;
  let ready: Promise<Plugin> | null = null;
  const plugin = (): Promise<Plugin> =>
    (ready ??= import('@capgo/capacitor-social-login')
      .then(async (m) => {
        await m.SocialLogin.initialize({
          ...(providers.includes('google')
            ? { google: { webClientId: web, iOSClientId: ios, mode: 'online' } }
            : {}),
          // iOS uses the system sheet: no redirect URL
          ...(providers.includes('apple') ? { apple: { redirectUrl: '' } } : {}),
        });
        return m.SocialLogin;
      })
      .catch((e: unknown) => {
        ready = null;
        throw e;
      }));
  return {
    providers,
    async token(p) {
      const login = await plugin();
      try {
        if (p === 'apple') {
          // no name or email: the game does not use them
          const r = await login.login({ provider: 'apple', options: { scopes: [] } });
          if (r.provider !== 'apple' || !r.result.idToken) return null;
          // legacy mode returns the authorization code as `accessToken.token`
          const code = r.result.authorizationCode ?? r.result.accessToken?.token;
          return { idToken: r.result.idToken, ...(code ? { authorizationCode: code } : {}) };
        }
        // the default scopes: extra ones would add an authorization step the game does not need
        const r = await login.login({ provider: 'google', options: {} });
        if (r.provider !== 'google' || r.result.responseType !== 'online' || !r.result.idToken) return null;
        return { idToken: r.result.idToken };
      } catch (e) {
        if (isCancel(e)) return null;
        throw e;
      }
    },
  };
}
