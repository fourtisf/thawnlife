/**
 * The game's language (M8): the player's choice from Settings, else English (the owner's call: every
 * player starts in simple English; Indonesian is one tap away in Settings). It is set once at boot,
 * before any text renders; changing it saves the choice and reloads the page.
 */
import { isLocale, setLocale, type Locale } from '@thawline/content';
import type { KeyValueStore } from '../net/storage';

export const LOCALE_KEY = 'thawline.locale';
export const DEFAULT_LOCALE: Locale = 'en';

/** The saved choice if valid, else English. */
export function chooseLocale(store: KeyValueStore): Locale {
  const saved = store.get(LOCALE_KEY);
  return isLocale(saved) ? saved : DEFAULT_LOCALE;
}

export const saveLocale = (store: KeyValueStore, locale: Locale): void => store.set(LOCALE_KEY, locale);

/** Make `locale` the default for `t()` and the document's language. */
export function applyLocale(locale: Locale): void {
  setLocale(locale);
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}
