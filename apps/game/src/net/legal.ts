/**
 * Where the privacy policy, terms, support and account-deletion pages live (M8; both stores ask
 * for them inside the app). They are served by the web host, `https://play.<domain>/privacy` etc.
 * (`infra/www/legal`, English and Indonesian on one page: `#id` opens the Indonesian half).
 *
 * The native builds load the game from the app bundle, so their base comes from the build:
 * `VITE_LEGAL_URL`, else the API's host with `api.` swapped for `play.` (DEPLOY.md's naming).
 * The web build is served from that host already.
 */
import type { Locale } from '@thawline/content';

export type LegalPage = 'privacy' | 'terms' | 'support' | 'delete-account';

export interface LegalEnv {
  legalUrl?: string;
  apiUrl?: string;
  /** The page's own origin when it is served over http(s) by the web host (not the native shell). */
  webOrigin?: string;
}

export function legalBase(e: LegalEnv): string {
  const trim = (u: string) => u.replace(/\/+$/, '');
  if (e.legalUrl) return trim(e.legalUrl);
  if (e.webOrigin) return trim(e.webOrigin);
  const api = e.apiUrl ? /^(https?:\/\/)api\.(.+)$/.exec(trim(e.apiUrl)) : null;
  return api ? `${api[1]}play.${api[2]}` : '';
}

export function legalUrl(base: string, page: LegalPage, locale: Locale): string {
  return `${base}/${page}${locale === 'en' ? '' : '#' + locale}`;
}
