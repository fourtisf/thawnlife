/**
 * Pure HUD formatting helpers (prototype `fmtN`, `fmtT`, `rewardHtml`, `ic`, `icI`, `costHtml`).
 * No DOM access: these return strings so they can be unit-tested headless.
 */
import type { Reward } from '../sim/types';

/** Compact number: 1234 → "1,234", 12345 → "12.3K", 1.5e6 → "1.5M" (prototype `fmtN`). */
export function fmtN(n: number): string {
  const v = Math.floor(n);
  if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M';
  if (v >= 1e4) return (v / 1e3).toFixed(v >= 1e5 ? 0 : 1) + 'K';
  return v.toLocaleString('en-US');
}

/** Duration: 75 → "1:15", 3725 → "1h 02m" (prototype `fmtT`; rounds up). */
export function fmtT(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  if (s >= 3600)
    return Math.floor(s / 3600) + 'h ' + String(Math.floor((s % 3600) / 60)).padStart(2, '0') + 'm';
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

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
    r.s5 ? `${r.s5}×${icI('speed')}5m` : '',
    r.s60 ? `${r.s60}×${icI('speed')}1h` : '',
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
