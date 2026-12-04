/**
 * Pure HUD formatting helpers (prototype `fmtN`, `fmtT`, `rewardHtml`, `ic`, `icI`, `costHtml`).
 * No DOM access: these return strings so they can be unit-tested headless.
 */
import { getLocale, t, type Locale } from '@thawline/content';
import type { Reward } from '../sim/types';

/** Number formatting per locale: "1,234" / "12.3" in English, "1.234" / "12,3" in Indonesian. */
const NUMBER_TAG: Record<Locale, string> = { en: 'en-US', id: 'id-ID' };
const DECIMAL_MARK: Record<Locale, string> = { en: '.', id: ',' };
const grouped = new Map<Locale, Intl.NumberFormat>();

/** Grouped number, like `toLocaleString('en-US')`: 1234 → "1,234" ("1.234" in Indonesian). */
export function fmtInt(n: number): string {
  const loc = getLocale();
  let f = grouped.get(loc);
  if (!f) grouped.set(loc, (f = new Intl.NumberFormat(NUMBER_TAG[loc])));
  return f.format(n);
}

/**
 * Decimal number with the locale's decimal mark, ungrouped: `toFixed(digits)`, or the shortest
 * form without `digits` — (12.34, 1) → "12.3", 12.5 → "12.5" ("12,3", "12,5" in Indonesian).
 */
export const fmtDec = (n: number, digits?: number): string =>
  (digits === undefined ? String(n) : n.toFixed(digits)).replace('.', DECIMAL_MARK[getLocale()]);

/** Compact number: 1234 → "1,234", 12345 → "12.3K", 1.5e6 → "1.5M" (prototype `fmtN`). */
export function fmtN(n: number): string {
  const v = Math.floor(n);
  if (v >= 1e6) return t('fmt.millions', { n: fmtDec(v / 1e6, v >= 1e7 ? 0 : 1) });
  if (v >= 1e4) return t('fmt.thousands', { n: fmtDec(v / 1e3, v >= 1e5 ? 0 : 1) });
  return fmtInt(v);
}

/** Duration: 75 → "1:15", 3725 → "1h 02m" (prototype `fmtT`; rounds up). */
export function fmtT(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  if (s >= 3600)
    return t('fmt.hm', { h: Math.floor(s / 3600), m: String(Math.floor((s % 3600) / 60)).padStart(2, '0') });
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/** Speed-up sizes: "5m", "1h" ("1j" in Indonesian). */
export const fmtMin = (n: number): string => t('fmt.minutes', { n });
export const fmtHours = (n: number): string => t('fmt.hours', { n });

/** Locales for `toLocaleString` dates: the device's own in English, Indonesian otherwise. */
export const dateLocales = (): string[] => (getLocale() === 'en' ? [] : [NUMBER_TAG[getLocale()]]);

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** HTML-escape text before interpolating it into markup. */
export const esc = (s: string | number): string => String(s).replace(/[&<>"']/g, (c) => ESC[c]!);

/** Large icon canvas (filled later by `fillIcons`). */
export const ic = (type: string): string => `<canvas data-ic="${esc(type)}" width="48" height="48"></canvas>`;
/** Inline icon canvas. */
export const icI = (type: string): string =>
  `<canvas class="ici" data-ic="${esc(type)}" width="40" height="40"></canvas>`;

/** Reward chips (prototype `rewardHtml`). */
export function rewardHtml(r: Reward): string {
  return [
    r.a ? `+${r.a}${icI('alloy')}` : '',
    r.w ? `+${r.w}${icI('wood')}` : '',
    r.c ? `+${r.c}${icI('coal')}` : '',
    r.m ? `+${r.m}${icI('meat')}` : '',
    r.g ? `+${r.g}${icI('gem')}` : '',
    r.t ? `+${r.t}${icI('tome')}` : '',
    r.s5 ? `${r.s5}×${icI('speed')}${fmtMin(5)}` : '',
    r.s60 ? `${r.s60}×${icI('speed')}${fmtHours(1)}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export interface Have {
  wood: number;
  coal: number;
  meat: number;
}
export interface CostLike {
  w?: number;
  c?: number;
  m?: number;
}

/** Cost chips, red when unaffordable (prototype `costHtml`). */
export function costHtml(c: CostLike, have: Have): string {
  const keys = ['w', 'c', 'm'] as const;
  const type = { w: 'wood', c: 'coal', m: 'meat' } as const;
  const own = { w: have.wood, c: have.coal, m: have.meat };
  return keys
    .filter((k) => (c[k] ?? 0) > 0)
    .map((k) => `<span class="cost ${own[k] >= c[k]! ? '' : 'no'}">${ic(type[k])} ${fmtN(c[k]!)}</span>`)
    .join('');
}

export const canAffordHave = (c: CostLike, have: Have): boolean =>
  have.wood >= (c.w ?? 0) && have.coal >= (c.c ?? 0) && have.meat >= (c.m ?? 0);

/** Item chips for loot (prototype `rwHtml`): resources, tomes, alloy, pet food and hero shards. */
export function itemsHtml(
  r: Partial<Record<'w' | 'c' | 'm' | 'g' | 't' | 'a' | 'pf' | 'xp', number>> & {
    sh?: Partial<Record<string, number>>;
  },
  shardName: (id: string) => string = (id) => id,
): string {
  const o: string[] = [];
  const add = (type: string, v: number | undefined) => {
    if (v) o.push(`<span class="it">${ic(type)} ${fmtN(v)}</span>`);
  };
  add('wood', r.w);
  add('coal', r.c);
  add('meat', r.m);
  add('alloy', r.a);
  add('gem', r.g);
  add('food', r.pf);
  if (r.sh)
    for (const [k, n] of Object.entries(r.sh))
      if (n) o.push(`<span class="it">${ic('shard')} ${n} ${esc(shardName(k))}</span>`);
  add('tome', r.t);
  return o.join('');
}
