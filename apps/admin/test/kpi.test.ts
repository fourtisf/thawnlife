import { describe, expect, it } from 'vitest';
import { delta, questReach, summarize, type KpiDay } from '../lib/kpi';

const day = (day: string, o: Partial<KpiDay> = {}): KpiDay => ({
  day,
  dau: 0,
  installs: 0,
  revenueCents: 0,
  payers: 0,
  purchases: 0,
  d1: null,
  d7: null,
  d30: null,
  ...o,
});

describe('kpi summary', () => {
  it('reads yesterday, sums the window and weights retention by installs', () => {
    const s = summarize([
      day('2031-06-12', { dau: 5, revenueCents: 15_000, payers: 1 }),
      day('2031-06-11', { dau: 40, installs: 10, revenueCents: 79_000, payers: 2, d1: 0.5 }),
      day('2031-06-10', { dau: 50, installs: 30, d1: 0.3, d7: 0.1 }),
    ]);
    expect(s.dau).toBe(40);
    expect(s.dauPrev).toBe(50);
    expect(s.revenue).toBe(94_000);
    expect(s.installs).toBe(40);
    expect(s.arpdau).toBeCloseTo(94_000 / 95);
    expect(s.conversion).toBeCloseTo(3 / 95);
    expect(s.d1).toBeCloseTo((0.5 * 10 + 0.3 * 30) / 40);
    expect(s.d7).toBeCloseTo(0.1);
    expect(s.d30).toBeNull();
    expect(delta(s.dau, s.dauPrev)).toBeCloseTo(-0.2);
  });

  it('handles an empty window', () => {
    expect(summarize([])).toMatchObject({ dau: 0, dauPrev: null, arpdau: null, conversion: null, d1: null });
    expect(delta(5, null)).toBeNull();
    expect(delta(5, 0)).toBeNull();
  });

  it('turns players per current quest into players who reached each quest', () => {
    expect(
      questReach([
        { idx: 3, players: 1 },
        { idx: 0, players: 5 },
        { idx: 1, players: 3 },
      ]),
    ).toEqual([
      { idx: 0, players: 9 },
      { idx: 1, players: 4 },
      { idx: 2, players: 1 },
      { idx: 3, players: 1 },
    ]);
    expect(questReach([])).toEqual([]);
  });
});
