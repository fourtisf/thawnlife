import { describe, expect, it } from 'vitest';
import { mulberry32, weightedIndex, rngFor, hashString } from '../src';

describe('rng', () => {
  it('mulberry32 is deterministic', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 5 }, () => a());
    expect(xs).toEqual(Array.from({ length: 5 }, () => b()));
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
  it('weightedIndex respects weights roughly', () => {
    const r = mulberry32(7);
    const counts = [0, 0];
    for (let i = 0; i < 10000; i++) counts[weightedIndex(r, [1, 3])]!++;
    expect(counts[1]! / 10000).toBeGreaterThan(0.7);
    expect(counts[1]! / 10000).toBeLessThan(0.8);
  });
  it('labelled streams differ', () => {
    expect(rngFor(1, 'a')()).not.toBe(rngFor(1, 'b')());
    expect(hashString('abc')).toBe(hashString('abc'));
  });
});
