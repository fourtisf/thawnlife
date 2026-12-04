/**
 * "Update the game" (M8): the server answered 426 `update_required` because this build is below
 * admin → Live config → Minimum app version. The overlay covers everything and sends the player to
 * their store (the web build reloads, which fetches the new client).
 */
import { t } from '@thawline/content';
import { esc } from '../hud/format';

export const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.fourtis.thawline';
/** Fallback when `VITE_APP_STORE_URL` is not set: the App Store app's search. */
export const APP_STORE_SEARCH =
  'itms-apps://search.itunes.apple.com/WebObjects/MZSearch.woa/wa/search?media=software&term=THAWLINE';

export function storeUrl(platform: 'ios' | 'android' | 'web', appStoreUrl?: string): string | null {
  if (platform === 'android') return PLAY_URL;
  if (platform === 'ios') return appStoreUrl || APP_STORE_SEARCH;
  return null;
}

/** Show the overlay once (later 426 answers find it already there). */
export function showUpdateRequired(root: HTMLElement, store: string | null): void {
  if (root.querySelector('#update')) return;
  const el = document.createElement('div');
  el.id = 'update';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'updTitle');
  el.innerHTML = `<div class="upd-card"><div class="m-kicker">THAWLINE</div><h2 id="updTitle">${esc(t('update.title'))}</h2><p>${esc(t('update.body'))}</p><button class="btn ember" id="updGo" type="button">${esc(t(store ? 'update.go' : 'update.web'))}</button></div>`;
  root.appendChild(el);
  el.querySelector<HTMLButtonElement>('#updGo')!.onclick = () => {
    if (store) location.href = store;
    else location.reload();
  };
}
