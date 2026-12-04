/**
 * The game's language (M8): the player's choice from Settings, else the device's languages. It is
 * set once at boot, before any text renders; changing it saves the choice and reloads the page.
 */
import { isLocale, pickLocale, setLocale, type Locale } from '@thawline/content';
import type { KeyValueStore } from '../net/storage';

export const LOCALE_KEY = 'thawline.locale';

/** The saved choice if valid, else the best match for the device's languages. */
export function chooseLocale(store: KeyValueStore, languages: readonly string[]): Locale {
  const saved = store.get(LOCALE_KEY);
  return isLocale(saved) ? saved : pickLocale(languages);
}

export const saveLocale = (store: KeyValueStore, locale: Locale): void => store.set(LOCALE_KEY, locale);

/** The device's languages in preference order (`navigator.languages`, else `navigator.language`). */
export function deviceLanguages(): string[] {
  try {
    const nav = globalThis.navigator;
    if (!nav) return [];
    return nav.languages?.length ? [...nav.languages] : nav.language ? [nav.language] : [];
  } catch {
    return [];
  }
}

/** Make `locale` the default for `t()` and the document's language. */
export function applyLocale(locale: Locale): void {
  setLocale(locale);
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}
