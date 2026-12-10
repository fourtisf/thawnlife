import { describe, expect, it } from 'vitest';
import { ARMY, GAME_DATA, dataText, type HeroSkinId } from '@thawline/content';
import { HERO_IDS, HERO_SKIN_IDS, SKIN_IDS } from '@thawline/shared';
import { paintReveal, REVEAL_SWAP } from '../src/hud/screens/outfit-reveal';
import { paintChiefBust } from '../src/render/painters/chief-busts';
import { drawHero } from '../src/render/painters/fighters';
import { hasOutfitFx, outfitAura, outfitSparks } from '../src/render/painters/outfit-fx';
import { paintHeroBust } from '../src/render/painters/hero-art';
import { HERO_COSTUMES, heroCostume } from '../src/render/painters/hero-costumes';
import { outfitArt } from '../src/render/painters/outfit-art';
import { heroKitOf, setHeroLookSource, wornSkin } from '../src/render/painters/hero-looks';
import { hueRemap, parseCss, recolorCtx, tone, toHsl } from '../src/render/painters/recolor';

/** A 2D context that logs the colours set and counts draw calls (and checks save/restore pair up). */
function fakeCtx() {
  const log = { ops: 0, depth: 0, minDepth: 0, cols: [] as string[], sig: [] as string[] };
  const state: Record<string | symbol, unknown> = { globalAlpha: 1, globalCompositeOperation: 'source-over' };
  const grad = () => ({ addColorStop: (_o: number, c: string) => void log.cols.push(c) });
  const g = new Proxy(state, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return grad;
      if (k === 'save') return () => void log.depth++;
      if (k === 'restore')
        return () => {
          log.depth--;
          log.minDepth = Math.min(log.minDepth, log.depth);
        };
      if (k in t) return t[k];
      return (...a: unknown[]) => {
        log.ops++;
        if (log.sig.length < 4000)
          log.sig.push(`${String(k)}:${a.map((v) => (typeof v === 'number' ? v.toFixed(1) : '')).join(',')}`);
      };
    },
    set(t, k, v) {
      if ((k === 'fillStyle' || k === 'strokeStyle') && typeof v === 'string') log.cols.push(v);
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, log };
}

const hueOf = (css: string): number => {
  const c = parseCss(css)!;
  return toHsl(c[0], c[1], c[2])[0];
};

describe('recolour', () => {
  it('moves the matching hues, keeps skin, ink, white and the alpha', () => {
    const f = hueRemap([{ hue: [340, 380], to: 220 }]);
    expect(hueOf(f('#e03030'))).toBeCloseTo(220, 0);
    expect(f('rgba(224,48,48,0.5)')).toMatch(/^rgba\(.*,0\.5\)$/);
    // skin tones, the ink and pure white stay
    for (const c of ['#f2c6a0', '#e8b48e', '#1c1322', '#ffffff']) expect(f(c)).toBe(c);
    // grey has no hue to move; unknown formats pass through
    expect(f('#808080')).toBe('#808080');
    expect(f('transparent')).toBe('transparent');
  });

  it('a recoloured context passes fills, strokes and gradient stops through the rule', () => {
    const { g, log } = fakeCtx();
    const p = recolorCtx(g, () => '#123456');
    p.fillStyle = '#ff0000';
    p.strokeStyle = '#00ff00';
    p.createLinearGradient(0, 0, 1, 1).addColorStop(0, '#0000ff');
    expect(log.cols).toEqual(['#123456', '#123456', '#123456']);
  });

  it('tone gives hex that can be toned again', () => {
    expect(tone('#808080', -0.5)).toBe('#404040');
    expect(tone(tone('#000000', 0.5), 0.5)).toMatch(/^#[0-9a-f]{6}$/);
    expect(tone('rgb(100,100,100)', 0)).toBe('#646464');
  });
});

describe('hero outfit art', () => {
  it('every outfit in the content has its painting and its name', () => {
    for (const id of HERO_SKIN_IDS) {
      expect(heroCostume(id), id).not.toBeNull();
      expect(dataText.heroSkinName(id), id).not.toBe('');
    }
    // the first seven live in hero-costumes.ts; the later ones in outfit-art.ts
    expect(Object.keys(HERO_COSTUMES)).toHaveLength(7);
    for (const id of HERO_SKIN_IDS) expect(id in HERO_COSTUMES || outfitArt(id) !== undefined, id).toBe(true);
    expect(heroCostume(null)).toBeNull();
    expect(heroCostume('')).toBeNull();
    expect(heroCostume('nope')).toBeNull();
  });

  it.each(HERO_SKIN_IDS)('%s: paints the hero in the outfit, unlike their own clothes', (id) => {
    const hero = ARMY.heroSkins.defs[id].hero;
    for (const t of [0, 1.3, 7.9]) {
      const own = fakeCtx();
      paintHeroBust(own.g, hero, t);
      const dressed = fakeCtx();
      paintHeroBust(dressed.g, hero, t, heroCostume(id));
      expect(dressed.log.depth, `${id} t=${t}`).toBe(0);
      expect(dressed.log.minDepth).toBe(0);
      // new parts on top of the hero, and a new palette
      expect(dressed.log.ops, id).toBeGreaterThan(own.log.ops);
      const ownCols = new Set(own.log.cols);
      const fresh = dressed.log.cols.filter((c) => !ownCols.has(c));
      expect(fresh.length, id).toBeGreaterThan(dressed.log.cols.length * 0.3);
    }
  });

  it.each(HERO_SKIN_IDS)('%s: the outfit portrait moves: frames differ over time', (id) => {
    const hero = ARMY.heroSkins.defs[id].hero;
    const frames = new Set(
      [0.2, 1.1, 2.6].map((t) => {
        const { g, log } = fakeCtx();
        paintHeroBust(g, hero, t, heroCostume(id));
        return log.sig.join('|');
      }),
    );
    expect(frames.size, id).toBeGreaterThan(1);
  });

  it.each(HERO_IDS)('%s: a rare, an epic and a legendary outfit, each grander than the last', (hero) => {
    const ops = (id: HeroSkinId) => {
      const { g, log } = fakeCtx();
      paintHeroBust(g, hero, 1.3, heroCostume(id));
      return log.ops;
    };
    const of = (r: string) =>
      HERO_SKIN_IDS.find(
        (id) => ARMY.heroSkins.defs[id].hero === hero && ARMY.heroSkins.defs[id].rarity === r,
      )!;
    const [rare, epic, legendary] = [of('rare'), of('epic'), of('legendary')];
    expect([rare, epic, legendary].every(Boolean), hero).toBe(true);
    expect(ops(legendary), legendary).toBeGreaterThan(ops(rare));
  });
});

describe('worn outfits', () => {
  it('only the player side wears them, and only the hero they belong to', () => {
    const look: Partial<Record<string, HeroSkinId>> = { sera: 'sera_frost', bram: 'sera_frost' };
    setHeroLookSource(() => look);
    expect(wornSkin('sera')).toBe('sera_frost');
    expect(wornSkin('bram')).toBeNull();
    expect(heroKitOf('sera', true)).toEqual({ ...ARMY.heroSkins.defs.sera_frost.kit, skin: 'sera_frost' });
    expect(heroKitOf('sera', false).skin).toBeUndefined();
    expect(heroKitOf('sera', false).col).toBe(GAME_DATA.heroes.sera.col);
    expect(heroKitOf('bram', true).col).toBe(GAME_DATA.heroes.bram.col);
    expect(heroKitOf('nobody', true).col).toBe('#9fb6cc');
    setHeroLookSource(() => undefined);
    expect(wornSkin('sera')).toBeNull();
    for (const h of HERO_IDS) expect(heroKitOf(h, true).col).toBe(GAME_DATA.heroes[h].col);
  });
});

describe('Chief busts', () => {
  it('paints every Chief outfit as its own character, at rest and moving', () => {
    const still = new Set<string>();
    for (const id of SKIN_IDS) {
      for (const t of [0, 0.9, 4.2]) {
        const { g, log } = fakeCtx();
        paintChiefBust(g, id, t);
        expect(log.depth, `${id} t=${t}`).toBe(0);
        expect(log.minDepth).toBe(0);
        expect(log.ops, id).toBeGreaterThan(150);
        if (t === 0) still.add(log.sig.join('|'));
      }
    }
    // sixteen outfits, sixteen different drawings
    expect(still.size).toBe(SKIN_IDS.length);
  });

  it('legendaries are the richest', () => {
    const ops = (id: (typeof SKIN_IDS)[number]) => {
      const { g, log } = fakeCtx();
      paintChiefBust(g, id, 0.7);
      return log.ops;
    };
    const legend = SKIN_IDS.filter((id) => GAME_DATA.skins[id].rarity === 'legendary');
    const rest = SKIN_IDS.filter((id) => GAME_DATA.skins[id].rarity !== 'legendary');
    const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
    expect(avg(legend.map(ops))).toBeGreaterThan(avg(rest.map(ops)));
  });
});

describe('outfit animation', () => {
  const frame = (fn: (g: CanvasRenderingContext2D) => void) => {
    const { g, log } = fakeCtx();
    fn(g);
    return log;
  };

  it('epic and legendary outfits have moving effects; unknown ids draw nothing', () => {
    const fancy = HERO_SKIN_IDS.filter((id) => ARMY.heroSkins.defs[id].rarity !== 'rare');
    expect(fancy.filter((id) => !hasOutfitFx(id))).toEqual([]);
    expect(hasOutfitFx(null)).toBe(false);
    expect(hasOutfitFx('frost')).toBe(false);
    expect(frame((g) => outfitAura(g, 'nope', { t: 1, R: 30, hi: false })).ops).toBe(0);
  });

  it.each(HERO_SKIN_IDS.filter((id) => hasOutfitFx(id)))(
    '%s: the aura and particles move, for portraits and the field',
    (id) => {
      for (const hi of [true, false]) {
        const sigs = new Set<string>();
        for (const t of [0.4, 1.3, 2.7, 5.1]) {
          const log = frame((g) => {
            outfitAura(g, id, { t, R: hi ? 46 : 34, hi, ph: 0.3 });
            outfitSparks(g, id, { t, R: hi ? 46 : 34, hi, ph: 0.3 });
          });
          expect(log.depth, `${id} hi=${hi} t=${t}`).toBe(0);
          expect(log.minDepth).toBe(0);
          expect(log.ops, id).toBeGreaterThan(5);
          sigs.add(log.sig.join('|'));
        }
        // it moves
        expect(sigs.size, id).toBeGreaterThan(2);
      }
    },
  );

  it.each(HERO_SKIN_IDS)('%s: a hero on the field wears the outfit', (id) => {
    const pose = { t: 1.7, p: -1, walk: false, cheer: false, ph: 0 };
    const d = ARMY.heroSkins.defs[id];
    const hero = d.hero;
    const own = frame((g) => drawHero(g, hero, heroKitOf(hero, false), pose, false));
    const kit = { ...d.kit, skin: id };
    const worn = frame((g) => drawHero(g, hero, kit, pose, false));
    expect(worn.depth, id).toBe(0);
    expect(worn.minDepth).toBe(0);
    // the outfit's colours on the figure
    expect(worn.cols.filter((c) => !own.cols.includes(c)).length, id).toBeGreaterThan(0);
    // epics and legendaries add headwear and moving magic round the figure
    if (d.rarity !== 'rare') expect(worn.ops, id).toBeGreaterThan(own.ops + 10);
    if (d.rarity === 'legendary') expect(worn.ops, id).toBeGreaterThan(own.ops + 25);
    // the field figure keeps moving in the outfit
    const later = frame((g) => drawHero(g, hero, kit, { ...pose, t: 3.2 }, false));
    expect(later.sig.join('|')).not.toBe(worn.sig.join('|'));
  });

  it('the buy reveal charges up, flashes white at the change, then shows the outfit', () => {
    const at = (s: number) => frame((g) => paintReveal(g, 220, 'kaia', 'kaia_crimson', s));
    for (const s of [0, 0.4, REVEAL_SWAP, REVEAL_SWAP + 0.2, REVEAL_SWAP + 2]) {
      const log = at(s);
      expect(log.depth, `s=${s}`).toBe(0);
      expect(log.minDepth).toBe(0);
    }
    // the flash peaks at the change
    expect(at(REVEAL_SWAP).cols.at(-1)).toBe('#ffffff');
    expect(at(0.2).cols.at(-1)).not.toBe('#ffffff');
    expect(at(REVEAL_SWAP + 2).cols.at(-1)).not.toBe('#ffffff');
    // before: the hero's own colours; after: the outfit's
    const before = new Set(at(0.5).cols);
    const after = at(REVEAL_SWAP + 1.5).cols;
    expect(after.filter((c) => !before.has(c)).length).toBeGreaterThan(after.length * 0.3);
  });
});
