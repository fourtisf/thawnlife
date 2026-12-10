import { describe, expect, it } from 'vitest';
import { ARMY, GAME_DATA, dataText, dictionary, type HeroId, type I18nKey } from '@thawline/content';
import { GACHA_ODDS, HERO_IDS } from '@thawline/shared';
import { HERO_SKILLS } from '../src/hud/battle-replay';
import {
  RARITY_RGB,
  SUMMON_FLASH,
  SUMMON_S,
  paintSpot,
  paintSummon,
  revealPlan,
  summonRgb,
} from '../src/hud/screens/recruit-reveal';
import { drawHero } from '../src/render/painters/fighters';
import { paintHeroBust } from '../src/render/painters/hero-art';
import { heroKitOf } from '../src/render/painters/hero-looks';

/** A 2D context that logs the colours set and counts draw calls (and checks save/restore pair up). */
function fakeCtx() {
  const log = { ops: 0, depth: 0, minDepth: 0, cols: [] as string[], sig: [] as string[] };
  const state: Record<string | symbol, unknown> = { globalAlpha: 1, globalCompositeOperation: 'source-over' };
  const grad = () => ({ addColorStop: (_o: number, c: string) => void log.cols.push(c) });
  const g = new Proxy(state, {
    get(tg, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return grad;
      if (k === 'save') return () => void log.depth++;
      if (k === 'restore')
        return () => {
          log.depth--;
          log.minDepth = Math.min(log.minDepth, log.depth);
        };
      if (k in tg) return tg[k];
      return (...a: unknown[]) => {
        log.ops++;
        if (log.sig.length < 4000)
          log.sig.push(`${String(k)}:${a.map((v) => (typeof v === 'number' ? v.toFixed(1) : '')).join(',')}`);
      };
    },
    set(tg, k, v) {
      if ((k === 'fillStyle' || k === 'strokeStyle') && typeof v === 'string') log.cols.push(v);
      tg[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, log };
}
const frame = (paint: (g: CanvasRenderingContext2D) => void) => {
  const { g, log } = fakeCtx();
  paint(g);
  return log;
};

const SECOND_WAVE: HeroId[] = ['kenji', 'solenne', 'torvin', 'zara', 'ivy', 'pip', 'hal', 'finn'];

describe('the roster', () => {
  it('has fifteen heroes: the first seven keep their place, the second wave follows', () => {
    expect(HERO_IDS).toHaveLength(15);
    expect(HERO_IDS.slice(7)).toEqual(SECOND_WAVE);
    const count = { SSR: 0, SR: 0, R: 0 } as Record<string, number>;
    for (const id of HERO_IDS) count[GAME_DATA.heroes[id].rar]!++;
    expect(count).toEqual({ SSR: 4, SR: 6, R: 5 });
    // the limited banner rotates over every SSR
    expect([...ARMY.gacha.bannerCycle].sort()).toEqual(
      HERO_IDS.filter((id) => GAME_DATA.heroes[id].rar === 'SSR').sort(),
    );
  });

  it('every new hero has a role, a story, a town skill and a battle skill, in both languages', () => {
    const idDict = dictionary('id') as Record<string, string | undefined>;
    for (const id of SECOND_WAVE) {
      expect(dataText.heroRole(id), id).not.toBe('');
      expect(dataText.heroDesc(id).toLowerCase(), id).toContain(
        `ult — ${GAME_DATA.heroes[id].ult.toLowerCase()}`,
      );
      expect(dataText.heroUlt(id), id).toBe(GAME_DATA.heroes[id].ult);
      const sk = HERO_SKILLS[id];
      expect(sk, id).toBeDefined();
      const keys = [
        `data.hero.${id}.role`,
        `data.hero.${id}.desc`,
        `data.hero.${id}.ult`,
        `army.skill.${sk.id}`,
        `army.skill.${sk.id}.d`,
      ];
      for (const k of keys) {
        expect(dictionary('en')[k as I18nKey], k).toBeTruthy();
        expect(idDict[k], k).toBeTruthy();
      }
    }
  });

  it('paints every hero as a portrait and a fighter of their own, still and moving', () => {
    const busts = new Set<string>();
    const pose = { t: 1.3, p: -1, walk: false, cheer: false, ph: 0 };
    for (const id of HERO_IDS) {
      const a = frame((g) => paintHeroBust(g, id, 0.4));
      const b = frame((g) => paintHeroBust(g, id, 2.1));
      expect(a.depth, id).toBe(0);
      expect(a.minDepth, id).toBe(0);
      expect(a.ops, id).toBeGreaterThan(200);
      expect(b.sig.join('|'), id).not.toBe(a.sig.join('|'));
      busts.add(a.sig.join('|'));
      for (const melee of [false, true]) {
        const idle = frame((g) => drawHero(g, id, heroKitOf(id, false), pose, melee));
        const hit = frame((g) => drawHero(g, id, heroKitOf(id, false), { ...pose, p: 0.5 }, melee));
        expect(idle.depth, id).toBe(0);
        expect(idle.minDepth, id).toBe(0);
        expect(hit.sig.join('|'), id).not.toBe(idle.sig.join('|'));
      }
    }
    expect(busts.size).toBe(HERO_IDS.length);
  });
});

describe('recruit reveal', () => {
  it('spotlights every first copy and every SSR; copies give shards', () => {
    const p = revealPlan({
      ids: ['dax', 'kenji', 'bram', 'sera', 'pip', 'oren', 'zara', 'oren', 'finn', 'hal'],
      news: [false, true, false, false, true, true, true, false, false, false],
    });
    expect(p.best).toBe('SSR');
    expect(p.cards.filter((c) => c.spot).map((c) => c.id)).toEqual(['kenji', 'sera', 'pip', 'oren', 'zara']);
    expect(p.newCount).toBe(4);
    expect(p.shards).toBe(6 * GACHA_ODDS.duplicateShards);
    const one = revealPlan({ ids: ['hal'], news: [false] });
    expect(one).toMatchObject({ best: 'R', newCount: 0, shards: GACHA_ODDS.duplicateShards });
    expect(one.cards[0]!.spot).toBe(false);
  });

  it("the portal's light climbs to the best rarity inside", () => {
    const rgb = (s: string) => s.split(',').map(Number);
    expect(summonRgb('R', 0)).toEqual(rgb(RARITY_RGB.R[0]));
    expect(summonRgb('R', SUMMON_S)).toEqual(rgb(RARITY_RGB.R[0]));
    expect(summonRgb('SR', SUMMON_S)).toEqual(rgb(RARITY_RGB.SR[0]));
    expect(summonRgb('SSR', 0.6)).not.toEqual(rgb(RARITY_RGB.SSR[0]));
    expect(summonRgb('SSR', SUMMON_S)).toEqual(rgb(RARITY_RGB.SSR[0]));
    expect(SUMMON_FLASH).toBeLessThan(SUMMON_S);
  });

  it('paints the summon, moving, with save/restore paired, and keeps glowing behind the cards', () => {
    for (const best of ['R', 'SR', 'SSR'] as const) {
      const sigs = [0.2, 0.9, SUMMON_FLASH + 0.05, SUMMON_S + 1].map((s) => {
        const f = frame((g) => paintSummon(g, 800, 600, best, s));
        expect(f.depth, `${best}@${s}`).toBe(0);
        expect(f.minDepth).toBe(0);
        expect(f.ops).toBeGreaterThan(20);
        return f.sig.join('|');
      });
      expect(new Set(sigs).size).toBe(sigs.length);
    }
    // an SSR summon turns gold
    const gold = frame((g) => paintSummon(g, 800, 600, 'SSR', 1.4));
    expect(gold.cols.join(' ')).toContain('255,196,74');
  });

  it('the spotlight pops the hero out and keeps turning, for every hero', () => {
    for (const id of HERO_IDS) {
      const a = frame((g) => paintSpot(g, 560, id, 0.15, 0.15));
      const b = frame((g) => paintSpot(g, 560, id, 1, 2));
      expect(a.depth, id).toBe(0);
      expect(b.minDepth, id).toBe(0);
      expect(b.ops, id).toBeGreaterThan(200);
      expect(b.sig.join('|')).not.toBe(a.sig.join('|'));
    }
  });
});
