import { describe, expect, it } from 'vitest';
import { REEL_COPIES, planStop, reelOrder, reelTarget } from '../src/hud/screens/hero-reel';

describe('recruit reel', () => {
  it('takes one hero of each rarity in turn', () => {
    expect(
      reelOrder([
        ['kaia', 'sera'],
        ['bram', 'nika', 'lyra'],
        ['oren', 'dax'],
      ]),
    ).toEqual(['kaia', 'bram', 'oren', 'sera', 'nika', 'dax', 'lyra']);
  });

  it('stops on the best hero recruited, the banner hero above other SSRs', () => {
    expect(reelTarget(['oren', 'bram', 'dax'], 'kaia')).toBe('bram');
    expect(reelTarget(['oren', 'sera', 'kaia', 'nika'], 'kaia')).toBe('kaia');
    expect(reelTarget(['sera', 'kaia'], 'sera')).toBe('sera');
    expect(reelTarget(['dax'], 'kaia')).toBe('dax');
  });

  it('lands the chosen hero in the frame after a smooth slow-down', () => {
    const n = 7;
    const pitch = 116;
    const cw = 104;
    const frame = 318;
    const v = pitch * 22;
    for (const x of [0, -100, -400, -n * pitch + 1])
      for (let j = 0; j < n; j++) {
        const s = planStop(x, v, j, n, pitch, cw, frame);
        // the card's centre ends in the middle of the frame
        expect(s.x1 - s.d + s.k * pitch + cw / 2).toBeCloseTo(frame);
        expect(s.k % n).toBe(j);
        expect(s.k).toBeLessThan((REEL_COPIES - 1) * n);
        // long enough to read as a slow-down, and the track never runs out
        expect(s.d).toBeGreaterThanOrEqual((v * 1.1) / 3);
        expect(s.T).toBeGreaterThanOrEqual(0.9);
        expect(s.T).toBeLessThanOrEqual(2);
      }
  });
});
