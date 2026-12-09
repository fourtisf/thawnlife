import { describe, expect, it } from 'vitest';
import type { Surface } from '../src/render/ctx';
import type { BuildingView, FrameInfo } from '../src/render/world/views';
import {
  BOW_T,
  SPEAR_T,
  YARD,
  boltSpot,
  drawYardExtras,
  dummyLean,
  yardTier,
} from '../src/render/world/yard';

/** A drawing surface that only counts what is drawn, and how often the fire's glow blend is used. */
function surface() {
  const log = { ops: 0, lighter: 0 };
  const grad = { addColorStop() {} };
  const state: Record<string | symbol, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
  };
  const s = new Proxy(state, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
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
  }) as unknown as Surface;
  return { s, log };
}

const yard = (lvl: number, frozen: boolean): BuildingView =>
  ({
    id: 'yard',
    kind: 'yard',
    spr: 'yard',
    x: 500,
    y: 500,
    fw: 150,
    fh: 70,
    built: true,
    lvl,
    build: null,
    anim: 0,
    frozen,
    buf: 0,
    fade: 1,
  }) as unknown as BuildingView;

/** Plays the yard from 0 to `t1` s at 60 fps; counts the straw bursts from `t0` on. */
function play(b: BuildingView, t0: number, t1: number) {
  const { s, log } = surface();
  const shed = { dummy: 0, bolt: 0 };
  let counting = false;
  const fx = {
    chips: (_x: number, _y: number, _c: string, n: number) => {
      if (counting) shed[n === 5 ? 'dummy' : 'bolt']++;
    },
    embers: () => {},
  };
  for (let i = 0; i < t1 * 60; i++) {
    const time = i / 60;
    counting = time >= t0;
    drawYardExtras(s, b, { time, rand: () => 0.5, fx } as unknown as FrameInfo, 1.2);
  }
  return { shed, log };
}

describe('the Training Ground', () => {
  it('rocks the dummy after a thrust and lets it settle', () => {
    expect(dummyLean(-0.1)).toBe(0);
    expect(dummyLean(0)).toBe(0);
    expect(dummyLean(0.1)).toBeGreaterThan(0.15);
    expect(Math.abs(dummyLean(1.4))).toBeLessThan(0.01);
  });

  it('sticks every bolt inside the target, not all in one hole', () => {
    const spots = new Set<string>();
    for (let a = 0; a < 2; a++)
      for (let n = 0; n < 200; n++) {
        const p = boltSpot(n, a);
        expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(YARD.target.r);
        spots.add(`${Math.round(p.x)},${Math.round(p.y)}`);
      }
    expect(spots.size).toBeGreaterThan(40);
  });

  it('dresses the drilling soldiers better as the yard levels', () => {
    expect([1, 4, 5, 8, 9, 11, 13, 15].map(yardTier)).toEqual([0, 0, 1, 1, 2, 3, 4, 5]);
  });

  it('throws straw once per thrust and once per bolt; a second crossbowman joins at level 5', () => {
    const hits = (t0: number, t1: number, per: number, at: number) => {
      let n = 0;
      for (let k = -2; k < t1 / per + 2; k++) {
        const t = k * per + at;
        if (t >= t0 && t < t1) n++;
      }
      return n;
    };
    // the thrust lands half a second into each drill; a bolt lands 0.8 s into its archer's cycle
    const thrusts = hits(10, 20, SPEAR_T, 0.5);
    const bolts0 = hits(10, 20, BOW_T, 0.8 - YARD.archers[0].ph);
    const bolts1 = hits(10, 20, BOW_T, 0.8 - YARD.archers[1].ph);
    expect(thrusts).toBe(6);
    const one = play(yard(3, false), 10, 20);
    expect(one.shed).toEqual({ dummy: thrusts, bolt: bolts0 });
    const two = play(yard(5, false), 10, 20);
    expect(two.shed).toEqual({ dummy: thrusts, bolt: bolts0 + bolts1 });
    expect(two.log.lighter).toBeGreaterThan(0); // the braziers burn
  });

  it('stands still and cold while the yard is frozen', () => {
    const { shed, log } = play(yard(5, true), 0, 5);
    expect(shed).toEqual({ dummy: 0, bolt: 0 });
    expect(log.lighter).toBe(0);
    expect(log.ops).toBeGreaterThan(0); // the dummy and the old bolts are still drawn
  });
});
