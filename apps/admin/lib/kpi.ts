/** Headline numbers from the API's per-day KPI rows (pure, tested). */

export interface KpiDay {
  day: string;
  dau: number;
  installs: number;
  revenueCents: number;
  payers: number;
  purchases: number;
  d1: number | null;
  d7: number | null;
  d30: number | null;
}

export interface KpiBody {
  days: KpiDay[];
  topSpenders: { id: string; name: string; cents: number; purchases: number }[];
  questFunnel: { idx: number; players: number }[];
}

export interface Summary {
  /** The last complete UTC day (yesterday), with the day before for the delta. */
  dau: number;
  dauPrev: number | null;
  revenue: number;
  installs: number;
  /** Revenue per daily active user over the window. */
  arpdau: number | null;
  /** Paying users per daily active user over the window. */
  conversion: number | null;
  /** Install-weighted retention of the cohorts whose day has come. */
  d1: number | null;
  d7: number | null;
  d30: number | null;
}

const weighted = (days: KpiDay[], k: 'd1' | 'd7' | 'd30'): number | null => {
  let n = 0;
  let w = 0;
  for (const d of days) {
    const r = d[k];
    if (r === null || d.installs === 0) continue;
    n += r * d.installs;
    w += d.installs;
  }
  return w ? n / w : null;
};

/** `days` newest first, as the API answers; the first row is today (still running). */
export function summarize(days: KpiDay[]): Summary {
  const done = days.slice(1);
  const sum = (k: 'dau' | 'revenueCents' | 'payers' | 'installs') => days.reduce((s, d) => s + d[k], 0);
  const dau = sum('dau');
  return {
    dau: done[0]?.dau ?? days[0]?.dau ?? 0,
    dauPrev: done[1]?.dau ?? null,
    revenue: sum('revenueCents'),
    installs: sum('installs'),
    arpdau: dau ? sum('revenueCents') / dau : null,
    conversion: dau ? sum('payers') / dau : null,
    d1: weighted(days, 'd1'),
    d7: weighted(days, 'd7'),
    d30: weighted(days, 'd30'),
  };
}

/**
 * Players who reached each quest (players on quest `i` or past it), from the first quest to the
 * furthest one anybody is on; quests nobody is on right now are kept.
 */
export function questReach(funnel: { idx: number; players: number }[]): { idx: number; players: number }[] {
  const on = new Map(funnel.map((x) => [x.idx, x.players]));
  const last = Math.max(-1, ...funnel.map((x) => x.idx));
  let left = funnel.reduce((s, x) => s + x.players, 0);
  const out: { idx: number; players: number }[] = [];
  for (let i = 0; i <= last; i++) {
    out.push({ idx: i, players: left });
    left -= on.get(i) ?? 0;
  }
  return out;
}

/** Signed change against the previous value, or null when there is none. */
export const delta = (now: number, prev: number | null): number | null =>
  prev === null || prev === 0 ? null : (now - prev) / prev;
