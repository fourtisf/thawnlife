import { describe, expect, it } from 'vitest';
import { fmtCompact, fmtDay, fmtShortTime, fmtUsd, fmtPct, fmtTime, niceTicks } from '../lib/format';

describe('format', () => {
  it('writes numbers in full below 10,000 and compact above', () => {
    expect(fmtCompact(1284)).toBe('1,284');
    expect(fmtCompact(12_900)).toBe('12.9K');
    expect(fmtUsd(4_079_000)).toBe('$40.8K');
    expect(fmtUsd(10_498)).toBe('$104.98');
    expect(fmtUsd(299)).toBe('$2.99');
    expect(fmtPct(0.5)).toBe('50.0%');
    expect(fmtPct(null)).toBe('–');
    expect(fmtDay('2031-06-12')).toBe('Jun 12');
    expect(fmtTime('2031-06-12T09:30:00.000Z')).toBe('2031-06-12 09:30 UTC');
    expect(fmtTime(null)).toBe('–');
    expect(fmtShortTime('2031-06-02T09:30:00.000Z')).toBe('Jun 2 09:30');
    expect(fmtShortTime('nope')).toBe('–');
  });

  it('picks clean axis ticks that cover the maximum', () => {
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(4_079_000)).toEqual([0, 2_000_000, 4_000_000, 6_000_000]);
    for (const m of [3, 99, 101, 1234, 55_555]) {
      const t = niceTicks(m);
      expect(t[0]).toBe(0);
      expect(t[t.length - 1]!).toBeGreaterThanOrEqual(m);
      expect(t.length).toBeLessThanOrEqual(7);
    }
  });
});
