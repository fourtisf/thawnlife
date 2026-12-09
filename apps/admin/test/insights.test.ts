import { describe, expect, it } from 'vitest';
import { biggestDrop, pickSort, pickWindow, shares, type FunnelStep } from '../lib/insights';

const steps = (starters: number, players: number[]): FunnelStep[] => {
  let prev = starters;
  return players.map((n, i) => {
    const s = {
      step: i + 1,
      players: n,
      ofStarters: starters ? n / starters : null,
      drop: prev ? (prev - n) / prev : null,
    };
    prev = n;
    return s;
  });
};

describe('insights pages', () => {
  it('reads the window and the sort from the query, with defaults', () => {
    expect(pickWindow('1')).toBe(1);
    expect(pickWindow('30')).toBe(30);
    expect(pickWindow(undefined)).toBe(7);
    expect(pickWindow('14')).toBe(7);
    expect(pickSort('last')).toBe('last');
    expect(pickSort('name')).toBe('count');
    expect(pickSort(undefined)).toBe('count');
  });

  it('writes the top builds and platforms as shares of the reports', () => {
    expect(
      shares(
        [
          { value: '1.0.1', count: 2 },
          { value: '', count: 1 },
        ],
        3,
      ),
    ).toBe('1.0.1 67% · ? 33%');
    expect(shares([], 3)).toBe('–');
  });

  it('finds the step that loses the most players', () => {
    // 100 → 90 → 40 (50 lost) → 35 → 10 (25 lost)
    expect(biggestDrop(100, steps(100, [90, 40, 35, 10]))).toBe(2);
    // starting loses the most: step 1
    expect(biggestDrop(100, steps(100, [20, 15, 10]))).toBe(1);
    // most players lost, not the steepest share: 1,000 → 100 beats 100 → 2 (98%)
    expect(biggestDrop(1000, steps(1000, [100, 2, 1]))).toBe(1);
    // a tie goes to the earlier step
    expect(biggestDrop(100, steps(100, [70, 40, 39]))).toBe(1);
    expect(biggestDrop(10, steps(10, [5, 0]))).toBe(1);
    expect(biggestDrop(0, steps(0, [0, 0]))).toBeNull();
    expect(biggestDrop(4, steps(4, [4, 4]))).toBeNull();
  });
});
