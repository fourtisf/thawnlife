import { en, type I18nKey } from './en';

export type Locale = 'en' | 'id';
export type Dictionary = Record<I18nKey, string>;

const dictionaries: Record<Locale, Partial<Dictionary>> = { en, id: {} };

/** Translate `key`, falling back to English, and fill `{name}` placeholders. */
export function t(key: I18nKey, vars?: Record<string, string | number>, locale: Locale = 'en'): string {
  const s = dictionaries[locale][key] ?? en[key];
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export { en };
export type { I18nKey };
