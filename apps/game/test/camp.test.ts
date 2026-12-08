import { describe, expect, it } from 'vitest';
import type { Surface } from '../src/render/ctx';
import type { BuildingView, FrameInfo } from '../src/render/world/views';
import {
  CAMP,
  GUARD_T,
  LAUGH_T,
  campCrew,
  campLights,
  drawCampExtras,
  fireSize,
  garlandAt,
  guardDir,
  laughing,
} from '../src/render/world/camp';

/** A drawing surface that only counts what is drawn, and how often the additive glow blend is used. */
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

const camp = (lvl: number, frozen: boolean): BuildingView =>
  ({
    id: 'camp',
    kind: 'camp',
    spr: 'camp',
    x: 500,
    y: 500,
    fw: 100,
    fh: 34,
    built: true,
    lvl,
    build: null,
    anim: 0,
    frozen,
    buf: 0,
    fade: 1,
  }) as unknown as BuildingView;

/** Draws one frame; `roll` is what every dice throw returns (low = every effect fires). */
function frame(b: BuildingView, o: { time?: number; roll?: number; lite?: boolean } = {}) {
  const { s, log } = surface();
  const fx = { embers: 0, smoke: 0, sparkle: 0 };
  const f = {
    time: o.time ?? 3.2,
    stormIntensity: 0,
    rand: () => o.roll ?? 0.5,
    lite: o.lite ?? false,
    fx: {
      embers: () => fx.embers++,
      add: () => fx.smoke++,
      sparkle: () => fx.sparkle++,
    },
  } as unknown as FrameInfo;
  drawCampExtras(s, b, f, 1.2);
  return { log, fx };
}

describe('the War Camp', () => {
  it('puts more soldiers out as the camp levels', () => {
    expect([1, 2, 3, 4, 5, 15].map(campCrew)).toEqual([
      { warm: 1, guard: false },
      { warm: 1, guard: false },
      { warm: 2, guard: false },
      { warm: 2, guard: false },
      { warm: 2, guard: true },
      { warm: 2, guard: true },
    ]);
    const ops = [1, 3, 5].map((l) => frame(camp(l, false)).log.ops);
    expect(ops[1]).toBeGreaterThan(ops[0]!);
    expect(ops[2]).toBeGreaterThan(ops[1]!);
  });

  it('builds a bigger fire up to Lv.15', () => {
    expect(fireSize(1)).toBeCloseTo(1.1);
    expect(fireSize(8)).toBeGreaterThan(fireSize(4));
    expect(fireSize(30)).toBe(fireSize(15));
    const l1: number[] = [];
    const l15: number[] = [];
    campLights(camp(1, false), 1, (_x, _y, r) => l1.push(r));
    campLights(camp(15, false), 1, (_x, _y, r) => l15.push(r));
    expect(l1).toHaveLength(1 + CAMP.torches.length);
    expect(l15[0]).toBeGreaterThan(l1[0]!);
  });

  it('turns the guard toward the fire and back, and the soldiers laugh in turn', () => {
    expect(guardDir(0.1)).toBe(-1);
    expect(guardDir(GUARD_T + 0.1)).toBe(1);
    expect(guardDir(2 * GUARD_T + 0.1)).toBe(-1);
    const laughs = [0, 1].map((i) => {
      let n = 0;
      let both = 0;
      for (let k = 0; k < LAUGH_T * 100; k++) {
        const t = k / 100;
        if (laughing(t, i)) n++;
        if (laughing(t, 0) && laughing(t, 1)) both++;
      }
      return { n, both };
    });
    for (const l of laughs) {
      expect(l.n).toBe(100); // one second in every LAUGH_T
      expect(l.both).toBe(0); // never both at once
    }
  });

  it('hangs the lantern strings between their poles with a sag', () => {
    for (const G of CAMP.garlands) {
      expect(garlandAt(G.ax, G.ay, G.bx, G.by, CAMP.sag, 0)).toEqual({ x: G.ax, y: G.ay });
      const end = garlandAt(G.ax, G.ay, G.bx, G.by, CAMP.sag, 1);
      expect(end.x).toBeCloseTo(G.bx);
      expect(end.y).toBeCloseTo(G.by);
      const mid = garlandAt(G.ax, G.ay, G.bx, G.by, CAMP.sag, 0.5);
      expect(mid.y).toBeGreaterThan((G.ay + G.by) / 2);
    }
  });

  it('keeps every live part on the sprite', () => {
    // camp sprite: 180 × 150, anchored at (90, 132)
    const inside = (x: number, y: number) => x >= -90 && x <= 90 && y >= -132 && y <= 18;
    const spots = [
      CAMP.fire,
      CAMP.standard,
      CAMP.guard,
      ...CAMP.torches,
      ...CAMP.pennants,
      ...CAMP.doors,
      ...CAMP.warm,
      ...CAMP.garlands.flatMap((G) => [
        { x: G.ax, y: G.ay },
        { x: G.bx, y: G.by },
      ]),
    ];
    for (const p of spots) expect(inside(p.x, p.y), `${p.x},${p.y}`).toBe(true);
  });

  it('burns, glows, sparks and smokes while warm; less glow on low graphics', () => {
    const full = frame(camp(5, false), { roll: 0.001 });
    expect(full.log.lighter).toBeGreaterThan(0);
    expect(full.fx.embers).toBeGreaterThan(0);
    expect(full.fx.smoke).toBeGreaterThan(0);
    expect(full.fx.sparkle).toBeGreaterThan(0);
    const lite = frame(camp(5, false), { roll: 0.001, lite: true });
    expect(lite.log.lighter).toBeLessThan(full.log.lighter);
  });

  it('goes dark and empty while frozen, the flags still flying', () => {
    const cold = frame(camp(5, true), { roll: 0.001 });
    expect(cold.log.lighter).toBe(0);
    expect(cold.fx.embers).toBe(0);
    expect(cold.fx.sparkle).toBe(0);
    expect(cold.log.ops).toBeGreaterThan(0);
    expect(cold.log.ops).toBeLessThan(frame(camp(5, false)).log.ops);
  });
});
