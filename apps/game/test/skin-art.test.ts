import { describe, expect, it } from 'vitest';
import { GAME_DATA, type SkinId } from '@thawline/content';
import { SKIN_IDS } from '@thawline/shared';
import { drawSkinBehind, drawSkinFront, hasSkinArt, type SkinArtOpts } from '../src/render/painters/skin-art';
import type { Ctx2D } from '../src/render/ctx';

/** A 2D context that only counts what is drawn (and checks save/restore pair up). */
function fakeCtx() {
  const log = { ops: 0, lighter: 0, depth: 0, minDepth: 0 };
  const grad = { addColorStop: () => undefined };
  const state: Record<string | symbol, unknown> = { globalAlpha: 1, globalCompositeOperation: 'source-over' };
  const g = new Proxy(state, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      if (k === 'save') return () => void log.depth++;
      if (k === 'restore')
        return () => {
          log.depth--;
          log.minDepth = Math.min(log.minDepth, log.depth);
        };
      if (k in t) return t[k];
      return () => {
        log.ops++;
      };
    },
    set(t, k, v) {
      if (k === 'globalCompositeOperation' && v === 'lighter') log.lighter++;
      t[k] = v;
      return true;
    },
  }) as unknown as Ctx2D;
  return { g, log };
}

const draw = (id: string, o: SkinArtOpts) => {
  const { g, log } = fakeCtx();
  drawSkinBehind(g, id, o);
  drawSkinFront(g, id, o);
  return log;
};

const LEGENDARY = SKIN_IDS.filter((id) => GAME_DATA.skins[id].rarity === 'legendary');

describe('outfit art', () => {
  it('every outfit but the default one has signature art', () => {
    expect(SKIN_IDS.filter((id) => !hasSkinArt(id))).toEqual(['frost']);
    expect(LEGENDARY).toHaveLength(6);
    expect(hasSkinArt('nope')).toBe(false);
    // an unknown outfit (an old save) draws nothing
    expect(draw('nope', { R: 20, t: 1, hi: true }).ops).toBe(0);
  });

  it('draws every outfit in the portrait and in town, at rest and moving, with save/restore paired', () => {
    for (const id of SKIN_IDS)
      for (const hi of [true, false])
        for (const t of [0, 0.7, 1.9, 13.4]) {
          const log = draw(id, { R: hi ? 20 : 11, t, hi, eyes: [[-2, 3]] });
          expect(log.depth, `${id} hi=${hi} t=${t}`).toBe(0);
          expect(log.minDepth).toBe(0);
          if (id !== 'frost') expect(log.ops, id).toBeGreaterThan(0);
        }
  });

  it('legendaries are richer than the rest and move: their frames differ over time', () => {
    const ops = (id: SkinId) => draw(id, { R: 20, t: 0.7, hi: true }).ops;
    const maxOther = Math.max(...SKIN_IDS.filter((id) => !LEGENDARY.includes(id)).map(ops));
    for (const id of LEGENDARY) expect(ops(id), id).toBeGreaterThan(maxOther * 0.6);
    // the still pose is the same every time; the loop is not
    expect(draw('phoenix', { R: 20, t: 0, hi: true })).toEqual(draw('phoenix', { R: 20, t: 0, hi: true }));
    const frames = new Set([0.3, 1.1, 2.2, 3.5].map((t) => draw('stormcaller', { R: 20, t, hi: true }).ops));
    expect(frames.size).toBeGreaterThan(1);
  });

  it("Shadow Fang's eyes glow only when the face shows; the avatar skips the particles", () => {
    const eyes = [[-2, 3] as const, [6, 3] as const];
    const face = draw('shadowfang', { R: 20, t: 1, hi: true, eyes });
    const away = draw('shadowfang', { R: 20, t: 1, hi: true, eyes, away: true });
    expect(face.ops).toBeGreaterThan(away.ops);
    const still = draw('phoenix', { R: 30, t: 0, hi: true, fx: false });
    expect(still.ops).toBeLessThan(draw('phoenix', { R: 30, t: 0, hi: true }).ops);
  });
});
