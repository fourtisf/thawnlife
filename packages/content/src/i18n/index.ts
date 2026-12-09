import { en, type I18nKey } from './en';
import { id } from './id';

export const LOCALES = ['en', 'id'] as const;
export type Locale = (typeof LOCALES)[number];
export type Dictionary = Record<I18nKey, string>;

const dictionaries: Record<Locale, Dictionary> = { en, id };

/**
 * The default locale for `t()` calls that pass none. Only the game client sets it (one player per
 * process); the server serves many players and always passes the player's locale explicitly.
 */
let current: Locale = 'en';

export const isLocale = (x: unknown): x is Locale => LOCALES.includes(x as Locale);

/** True for a key of the English table (keys built at run time, such as `data.building.<kind>.name`). */
export const isI18nKey = (x: string): x is I18nKey => x in en;

export function setLocale(locale: Locale): void {
  current = locale;
}

export function getLocale(): Locale {
  return current;
}

/**
 * The best supported locale for a list of language tags in preference order (`navigator.languages`,
 * `Accept-Language`): Indonesian for `id` / `id-ID` (and the legacy `in`), otherwise English.
 */
export function pickLocale(tags: readonly string[]): Locale {
  for (const tag of tags) {
    const primary = tag.trim().toLowerCase().split(/[-_]/)[0];
    if (primary === 'id' || primary === 'in') return 'id';
    if (primary === 'en') return 'en';
  }
  return 'en';
}

/** Translate `key`, falling back to English, and fill `{name}` placeholders. */
export function t(key: I18nKey, vars?: Record<string, string | number>, locale: Locale = current): string {
  const s = dictionaries[locale][key] ?? en[key];
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Translate a key built at run time (game data ids); '' when the table has no such text. */
const tx = (key: string): string => (isI18nKey(key) ? t(key) : '');

/**
 * Display text of GAME_DATA (and the city plots) in the current locale. English comes from the
 * table itself (generated into en.data.ts), so these always match it; ids are the table's ids.
 */
export const dataText = {
  building: (kind: string): string => tx(`data.building.${kind}.name`),
  plotName: (plotId: string): string => tx(`data.plot.${plotId}.name`),
  plotDesc: (plotId: string): string => tx(`data.plot.${plotId}.desc`),
  researchName: (id: string): string => tx(`data.research.${id}.name`),
  /** `level` is the 0-based index into `research[id].levels`. */
  researchEffect: (id: string, level: number): string => tx(`data.research.${id}.effect.${level}`),
  researchBranch: (branch: string): string => tx(`data.research.branch.${branch}`),
  lawName: (index: number): string => tx(`data.law.${index}.name`),
  lawDesc: (index: number): string => tx(`data.law.${index}.desc`),
  heroRole: (id: string): string => tx(`data.hero.${id}.role`),
  heroDesc: (id: string): string => tx(`data.hero.${id}.desc`),
  heroUlt: (id: string): string => tx(`data.hero.${id}.ult`),
  troopName: (type: string): string => tx(`data.troop.${type}.name`),
  troopRole: (type: string): string => tx(`data.troop.${type}.role`),
  troopDesc: (type: string): string => tx(`data.troop.${type}.desc`),
  /** `tier` is the 0-based index into `troops.tiers`. */
  troopTier: (tier: number): string => tx(`data.troop.tier.${tier}`),
  petPassive: (id: string): string => tx(`data.pet.${id}.passive`),
  petSkill: (id: string): string => tx(`data.pet.${id}.skill`),
  petSkillDesc: (id: string): string => tx(`data.pet.${id}.sd`),
  petUnlock: (id: string): string => tx(`data.pet.${id}.unlock`),
  gearName: (slot: string): string => tx(`data.gear.${slot}.name`),
  gearQuality: (index: number): string => tx(`data.gear.quality.${index}`),
  skinName: (id: string): string => tx(`data.skin.${id}.name`),
  skinBonus: (id: string): string => tx(`data.skin.${id}.bonus`),
  heroSkinName: (id: string): string => tx(`army.outfit.name.${id}`),
  achievementName: (id: string): string => tx(`data.achievement.${id}.name`),
  achievementDesc: (id: string): string => tx(`data.achievement.${id}.desc`),
  daily: (id: string): string => tx(`data.daily.${id}`),
  questText: (index: number): string => tx(`data.quest.${index}.text`),
  /** '' for quests without a hint. */
  questHint: (index: number): string => tx(`data.quest.${index}.hint`),
};

/** The dictionary for a locale (tests and tooling). */
export const dictionary = (locale: Locale): Dictionary => dictionaries[locale];

export { en };
export type { I18nKey };
