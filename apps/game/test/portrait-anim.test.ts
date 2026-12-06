import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blinkAt } from '../src/render/painters/hero-art';
import {
  animatePortrait,
  animatedPortraits,
  setPortraitMotion,
  stillPortrait,
} from '../src/render/painters/portrait-anim';

/** A stand-in for a canvas on the page (the loop only reads `isConnected`). */
const fakeCanvas = (): HTMLCanvasElement & { isConnected: boolean } =>
  ({ isConnected: true }) as HTMLCanvasElement & { isConnected: boolean };

describe('hero portrait idle loop', () => {
  let frames: FrameRequestCallback[] = [];
  let ms = 0;
  /** Run the next queued animation frame, `step` ms after the last one. */
  const frame = (step = 1000): void => {
    const cb = frames.shift();
    ms += step;
    cb?.(ms);
  };

  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    setPortraitMotion(30);
  });
  afterEach(() => {
    setPortraitMotion(0);
    // let a frame already asked for run out (with motion off it does nothing)
    while (frames.length) frame();
    vi.unstubAllGlobals();
  });

  it('paints at once, keeps repainting on the shared clock, and drops canvases that leave the page', () => {
    const cv = fakeCanvas();
    const ts: number[] = [];
    animatePortrait(cv, (t) => ts.push(t));
    expect(ts).toHaveLength(1);
    expect(ts[0]).toBeGreaterThan(0);
    expect(animatedPortraits()).toBe(1);
    frame();
    frame();
    expect(ts.length).toBe(3);
    expect(ts[2]).toBeGreaterThanOrEqual(ts[1] ?? 0);
    cv.isConnected = false;
    frame();
    expect(ts.length).toBe(3);
    expect(animatedPortraits()).toBe(0);
    // nothing left: the loop stops asking for frames
    expect(frames).toHaveLength(0);
  });

  it('caps the frame rate', () => {
    const ts: number[] = [];
    animatePortrait(fakeCanvas(), (t) => ts.push(t));
    frame(1000);
    const n = ts.length;
    frame(10); // too soon for 30 fps
    expect(ts.length).toBe(n);
    frame(30);
    expect(ts.length).toBe(n + 1);
  });

  it('repaints a canvas handed a new hero with the new painter only', () => {
    const cv = fakeCanvas();
    const a: number[] = [];
    const b: number[] = [];
    animatePortrait(cv, (t) => a.push(t));
    animatePortrait(cv, (t) => b.push(t));
    frame();
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(2);
    expect(animatedPortraits()).toBe(1);
  });

  it('keeps portraits still with motion off, and for a still canvas', () => {
    const ts: number[] = [];
    const cv = fakeCanvas();
    animatePortrait(cv, (t) => ts.push(t));
    stillPortrait(cv, (t) => ts.push(t));
    expect(ts.at(-1)).toBe(0);
    expect(animatedPortraits()).toBe(0);
    setPortraitMotion(0);
    animatePortrait(fakeCanvas(), (t) => ts.push(t));
    expect(ts.at(-1)).toBe(0);
    expect(animatedPortraits()).toBe(0);
    // a frame asked for earlier repaints nothing and asks for no more
    const n = ts.length;
    while (frames.length) frame();
    expect(ts).toHaveLength(n);
  });
});

describe('hero blinks', () => {
  const phases = [0.3, 1.5, 2.6, 0.9, 2.1, 3.1, 1.2];

  it('start with the eyes open', () => {
    for (const ph of phases) expect(blinkAt(0, ph)).toBe(0);
  });

  it('shut fully for a moment every few seconds, and stay open most of the time', () => {
    for (const ph of phases) {
      let shut = 0;
      let open = 0;
      let peak = 0;
      for (let t = 0; t < 12.6; t += 0.01) {
        const b = blinkAt(t, ph);
        peak = Math.max(peak, b);
        if (b > 0) shut++;
        else open++;
      }
      expect(peak).toBeGreaterThan(0.95);
      expect(shut / (shut + open)).toBeLessThan(0.08);
    }
  });
});
