import { afterEach, describe, expect, it } from 'vitest';
import {
  CITY_PLOTS,
  GAME_DATA,
  LOCALES,
  dataText,
  dictionary,
  en,
  getLocale,
  isLocale,
  pickLocale,
  setLocale,
  t,
  type I18nKey,
} from '../src';

const keys = Object.keys(en) as I18nKey[];
const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
const count = (s: string, needle: string): number => s.split(needle).length - 1;
/** Letters outside placeholders, so `CHIEF LV.{n}` reads as all caps. */
const letters = (s: string): string => s.replace(/\{\w+\}/g, '').replace(/[^\p{L}]/gu, '');

describe('i18n dictionaries', () => {
  for (const locale of LOCALES.filter((l) => l !== 'en')) {
    const d = dictionary(locale);
    describe(locale, () => {
      it('covers every English key and no others', () => {
        expect(Object.keys(d).sort()).toEqual([...keys].sort());
      });
      it('keeps every placeholder', () => {
        const bad = keys.filter((k) => placeholders(en[k]).join() !== placeholders(d[k]).join());
        expect(bad).toEqual([]);
      });
      it('keeps the <b> markup balanced as in English', () => {
        const bad = keys.filter(
          (k) => count(en[k], '<b>') !== count(d[k], '<b>') || count(en[k], '</b>') !== count(d[k], '</b>'),
        );
        expect(bad).toEqual([]);
      });
      it('keeps leading and trailing spaces, and empty strings empty', () => {
        const bad = keys.filter(
          (k) =>
            /^\s/.test(en[k]) !== /^\s/.test(d[k]) ||
            /\s$/.test(en[k]) !== /\s$/.test(d[k]) ||
            (en[k] === '') !== (d[k] === ''),
        );
        expect(bad).toEqual([]);
      });
      it('keeps ALL CAPS strings in caps (buttons, banners)', () => {
        const caps = (s: string): boolean => {
          const l = letters(s);
          return l.length > 1 && l === l.toUpperCase();
        };
        const bad = keys.filter((k) => caps(en[k]) && !caps(d[k]) && letters(d[k]).length > 1);
        expect(bad).toEqual([]);
      });
    });
  }
});

describe('locale selection', () => {
  afterEach(() => setLocale('en'));

  it('t() uses the default locale, and an explicit one wins', () => {
    expect(t('title.start')).toBe('START');
    setLocale('id');
    expect(getLocale()).toBe('id');
    expect(t('title.start')).toBe('MULAI');
    expect(t('title.start', undefined, 'en')).toBe('START');
    expect(t('army.heroes.level', { lvl: 3, cap: 20 })).toBe('Lv.3 / 20');
  });

  it('picks Indonesian for id, id-ID and the legacy in tag, English otherwise', () => {
    expect(pickLocale(['id-ID', 'en-US'])).toBe('id');
    expect(pickLocale(['in'])).toBe('id');
    expect(pickLocale(['en-GB', 'id'])).toBe('en');
    expect(pickLocale(['fr-FR', 'id_ID'])).toBe('id');
    expect(pickLocale(['ja'])).toBe('en');
    expect(pickLocale([])).toBe('en');
  });

  it('isLocale accepts only supported codes', () => {
    expect(isLocale('id')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('ID')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});

describe('dataText', () => {
  afterEach(() => setLocale('en'));

  /** Every display string the helpers can return, as [label, value] pairs. */
  const all = (): [string, string][] => {
    const out: [string, string][] = [];
    const add = (label: string, v: string): void => void out.push([label, v]);
    add('furnace', dataText.building('furnace'));
    for (const id of Object.keys(GAME_DATA.buildings.others)) add(`building ${id}`, dataText.building(id));
    for (const p of CITY_PLOTS) {
      add(`plot ${p.id}`, dataText.plotName(p.id));
      add(`plot desc ${p.id}`, dataText.plotDesc(p.id));
    }
    for (const [id, r] of Object.entries(GAME_DATA.research)) {
      add(`research ${id}`, dataText.researchName(id));
      add(`branch ${r.branch}`, dataText.researchBranch(r.branch));
      r.levels.forEach((_, i) => add(`research ${id}.${i}`, dataText.researchEffect(id, i)));
    }
    GAME_DATA.laws.forEach((_, i) => {
      add(`law ${i}`, dataText.lawName(i));
      add(`law desc ${i}`, dataText.lawDesc(i));
    });
    for (const id of Object.keys(GAME_DATA.heroes)) {
      add(`hero role ${id}`, dataText.heroRole(id));
      add(`hero desc ${id}`, dataText.heroDesc(id));
      add(`hero ult ${id}`, dataText.heroUlt(id));
    }
    for (const id of Object.keys(GAME_DATA.troops.types)) {
      add(`troop ${id}`, dataText.troopName(id));
      add(`troop role ${id}`, dataText.troopRole(id));
      add(`troop desc ${id}`, dataText.troopDesc(id));
    }
    GAME_DATA.troops.tiers.forEach((_, i) => add(`tier ${i}`, dataText.troopTier(i)));
    for (const id of Object.keys(GAME_DATA.pets)) {
      add(`pet passive ${id}`, dataText.petPassive(id));
      add(`pet skill ${id}`, dataText.petSkill(id));
      add(`pet sd ${id}`, dataText.petSkillDesc(id));
      add(`pet unlock ${id}`, dataText.petUnlock(id));
    }
    for (const id of Object.keys(GAME_DATA.chief.gear)) add(`gear ${id}`, dataText.gearName(id));
    GAME_DATA.chief.gearQuality.forEach((_, i) => add(`quality ${i}`, dataText.gearQuality(i)));
    for (const id of Object.keys(GAME_DATA.skins)) {
      add(`skin ${id}`, dataText.skinName(id));
      add(`skin bonus ${id}`, dataText.skinBonus(id));
    }
    for (const a of GAME_DATA.achievements) {
      add(`ach ${a.id}`, dataText.achievementName(a.id));
      add(`ach desc ${a.id}`, dataText.achievementDesc(a.id));
    }
    for (const d of GAME_DATA.dailyTasks) add(`daily ${d.id}`, dataText.daily(d.id));
    GAME_DATA.quests.forEach((_, i) => add(`quest ${i}`, dataText.questText(i)));
    return out;
  };

  it('English is the table itself', () => {
    expect(dataText.building('furnace')).toBe(GAME_DATA.buildings.furnace.name);
    expect(dataText.questText(7)).toBe(GAME_DATA.quests[7]!.text);
    expect(dataText.questHint(4)).toBe(''); // quest 4 has no hint
    expect(dataText.questHint(0)).toBe(GAME_DATA.quests[0]!.hint);
    expect(dataText.researchEffect('medic', 2)).toBe(GAME_DATA.research.medic!.levels[2]!.effect);
    expect(dataText.plotName('tower2')).toBe('Watchtower II');
    expect(all().filter(([, v]) => v === '')).toEqual([]);
  });

  it('Indonesian covers every row', () => {
    setLocale('id');
    expect(all().filter(([, v]) => v === '')).toEqual([]);
    expect(dataText.building('furnace')).toBe('Tungku');
    expect(dataText.troopName('shield')).toBe('Dinding Perisai');
  });

  it('unknown ids give an empty string, not a crash', () => {
    expect(dataText.building('nope')).toBe('');
    expect(dataText.questText(999)).toBe('');
  });
});
