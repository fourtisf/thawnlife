/** Number and date formatting for the dashboard (pure, tested). */

const int = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export const fmtInt = (n: number): string => int.format(n);

/** 1,284 / 12.9K / 4.1M: full below 10,000, compact above. */
export const fmtCompact = (n: number): string => (Math.abs(n) < 10_000 ? int.format(n) : compact.format(n));

const usd = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Reference-price revenue in US cents (the stores pay in local currencies; the dashboard sums the
 * shop's dollar prices): `$104.98` below $10,000, `$40.8K` above.
 */
export const fmtUsd = (cents: number): string => {
  const d = cents / 100;
  return (
    (d < 0 ? '-$' : '$') + (Math.abs(d) < 10_000 ? usd.format(Math.abs(d)) : compact.format(Math.abs(d)))
  );
};

export const fmtPct = (r: number | null, digits = 1): string =>
  r === null || !Number.isFinite(r) ? '–' : (r * 100).toFixed(digits) + '%';

/** `2031-06-12` → `Jun 12`. */
export function fmtDay(day: string): string {
  const d = new Date(day + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '–';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '–' : d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

/** `Jun 12 09:30` (UTC, for columns whose header says so). */
export function fmtShortTime(iso: string | null | undefined): string {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  const s = d.toISOString();
  return `${fmtDay(s.slice(0, 10))} ${s.slice(11, 16)}`;
}

/** Clean axis ticks from 0 to at least `max` (1, 2 or 5 × 10^n steps, about `count` of them). */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  for (let v = 0; v < max + step * 0.999; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}
