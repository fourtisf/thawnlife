import { afterEach, describe, expect, it } from 'vitest';
import { GAME_DATA, en, setLocale, t, type I18nKey } from '@thawline/content';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';
import { dateLocales, fmtDec, fmtHours, fmtInt, fmtMin, fmtN, fmtT, rewardHtml } from '../src/hud/format';
import { questView } from '../src/hud/model';
import { heroDetail, oddsText, tierName, troopName } from '../src/hud/army-model';
import { fmtOdds } from '../src/hud/shop-model';
import { LOCALE_KEY, chooseLocale, saveLocale } from '../src/core/locale';
import { memoryStore } from '../src/net/storage';

afterEach(() => setLocale('en'));

describe('formatters by locale', () => {
  it('English keeps the prototype output', () => {
    expect(fmtInt(1234567)).toBe('1,234,567');
    expect(fmtDec(12.345, 1)).toBe('12.3');
    expect(fmtDec(0.5)).toBe('0.5');
    expect(fmtMin(5)).toBe('5m');
    expect(fmtHours(1)).toBe('1h');
    expect(fmtOdds(0.125)).toBe('12.5%');
    expect(dateLocales()).toEqual([]);
  });

  it('Indonesian uses its grouping, decimal comma and units', () => {
    setLocale('id');
    expect(fmtN(999.9)).toBe('999');
    expect(fmtN(1234)).toBe('1.234');
    expect(fmtN(12345)).toBe('12,3rb');
    expect(fmtN(123456)).toBe('123rb');
    expect(fmtN(1_500_000)).toBe('1,5jt');
    expect(fmtN(15_000_000)).toBe('15jt');
    expect(fmtInt(1234567)).toBe('1.234.567');
    expect(fmtDec(12.345, 1)).toBe('12,3');
    expect(fmtDec(0.5)).toBe('0,5');
    expect(fmtOdds(0.125)).toBe('12,5%');
    expect(fmtOdds(0.02)).toBe('2%');
    expect(dateLocales()).toEqual(['id-ID']);
  });

  it('Indonesian durations keep m:ss and say "j" for hours', () => {
    setLocale('id');
    expect(fmtT(75)).toBe('1:15');
    expect(fmtT(3725)).toBe('1j 02m');
    expect(fmtHours(1)).toBe('1j');
    expect(rewardHtml({ s60: 2 })).toContain('1j');
  });
});

describe('locale choice', () => {
  it('uses a valid saved choice, else English (whatever the device language)', () => {
    const store = memoryStore();
    expect(chooseLocale(store)).toBe('en');
    saveLocale(store, 'id');
    expect(store.get(LOCALE_KEY)).toBe('id');
    expect(chooseLocale(store)).toBe('id');
    store.set(LOCALE_KEY, 'xx');
    expect(chooseLocale(store)).toBe('en');
  });
});

describe('game data text', () => {
  it('survivor trait texts match GAME_DATA in English', () => {
    const traits = GAME_DATA.survivors.traits as Record<string, string>;
    for (const [id, desc] of Object.entries(traits)) {
      // the trait id stays (rules use it); the shown name may be simpler (Frugal → Saver)
      expect(en[`city.surv.trait.${id}` as I18nKey]).toBeTruthy();
      expect(en[`city.surv.trait.${id}.desc` as I18nKey]).toBe(desc);
    }
  });

  it('a city built in Indonesian names its buildings and quests in Indonesian', () => {
    setLocale('id');
    const c = new City(1234, nullPresenter());
    expect(c.furnace.name).toBe('Tungku');
    expect(c.B.sawmill?.name).toBe('Penggergajian');
    const q = questView(c);
    expect(q.text).toBe('Tebang 8 kayu dari pohon pinus yang sudah cair');
    expect(q.hint).toBe('Berjalanlah ke dekat pohon');
  });

  it('army texts follow the locale; hero names stay English', () => {
    setLocale('id');
    const c = new City(1234, nullPresenter());
    expect(troopName('shield')).toBe('Dinding Perisai');
    expect(tierName(0)).toBe('Rekrutan');
    const d = heroDetail(c.army, 'sera', 0);
    expect(d.name).toBe(GAME_DATA.heroes.sera.name);
    expect(d.role).toBe('Penyihir Api');
    expect(oddsText(100)).toBe(
      t('army.heroes.odds', { ssr: '5%', sr: '35%', r: '60%', pity: 50, banner: '70%', gems: 100 }),
    );
  });
});
