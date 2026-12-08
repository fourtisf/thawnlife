import { describe, expect, it } from 'vitest';
import { FrameCap, FrameWatch } from '../src/render/adaptive';

/** How many of a display's frames over `secs` seconds the cap lets through. */
function passed(hz: number, secs = 2, jitter = 0): number {
  const cap = new FrameCap(60);
  let n = 0;
  for (let i = 0; i < hz * secs; i++) {
    const wobble = jitter ? (i % 2 ? jitter : -jitter) : 0;
    if (cap.ready(1000 + (i * 1000) / hz + wobble)) n++;
  }
  return n / secs;
}

describe('FrameCap', () => {
  it('lets every frame of a 60 Hz screen through, jitter included', () => {
    expect(passed(60)).toBeGreaterThanOrEqual(59);
    expect(passed(60, 2, 1.5)).toBeGreaterThanOrEqual(59);
  });

  it('draws about 60 a second on 90, 120 and 144 Hz screens', () => {
    for (const hz of [90, 120, 144]) {
      const n = passed(hz);
      expect(n, `${hz} Hz`).toBeGreaterThanOrEqual(55);
      expect(n, `${hz} Hz`).toBeLessThanOrEqual(62);
    }
  });

  it('a slow screen keeps every frame', () => {
    expect(passed(30)).toBeGreaterThanOrEqual(30);
  });
});

/** Feeds `secs` seconds of frames at `fps` to the watch, from `t0` ms; returns the end time. */
function run(w: FrameWatch, fps: number, secs: number, t0: number, active = true): number {
  let t = t0;
  for (let i = 0; i < fps * secs; i++) {
    t += 1000 / fps;
    w.frame(t, active);
  }
  return t;
}

describe('FrameWatch', () => {
  it('leaves a smooth game alone', () => {
    const log: string[] = [];
    const w = new FrameWatch([() => (log.push('a'), true)]);
    run(w, 60, 20, 0);
    expect(log).toEqual([]);
  });

  it('takes one step per two slow windows, in order, skipping steps with nothing to change', () => {
    const log: string[] = [];
    const w = new FrameWatch([
      () => (log.push('blur'), true),
      () => (log.push('res'), false),
      () => (log.push('lite'), true),
    ]);
    let t = run(w, 20, 3, 0);
    expect(log).toEqual([]);
    t = run(w, 20, 2, t);
    expect(log).toEqual(['blur']);
    expect(w.taken).toBe(1);
    t = run(w, 20, 4.5, t);
    // the resolution had nothing left to lower: straight on to the lighter effects
    expect(log).toEqual(['blur', 'res', 'lite']);
    run(w, 20, 10, t);
    expect(log).toHaveLength(3);
  });

  it('a hidden tab or a long stall never counts as slow', () => {
    const log: string[] = [];
    const w = new FrameWatch([() => (log.push('a'), true)]);
    // the tab hidden: no frames for a while, then smooth again
    let t = run(w, 60, 1, 0);
    t = run(w, 60, 3, t + 30_000);
    // inactive frames (the start screen) are not measured
    t = run(w, 10, 10, t, false);
    // one 3 s stall between smooth frames restarts the window
    t = run(w, 60, 1, t);
    run(w, 60, 3, t + 3000);
    expect(log).toEqual([]);
  });

  it('short dips are forgiven: a smooth window in between resets the count', () => {
    const log: string[] = [];
    const w = new FrameWatch([() => (log.push('a'), true)]);
    let t = run(w, 60, 1, 0);
    for (let i = 0; i < 5; i++) {
      // a one-second hitch (opening a heavy screen), then smooth play
      t = run(w, 20, 1, t);
      t = run(w, 60, 4.5, t);
    }
    expect(log).toEqual([]);
  });
});
