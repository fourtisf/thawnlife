/** Shapes and helpers of the Errors and Funnel pages (`/admin/errors`, `/admin/funnel`; pure, tested). */

/** Window choices, in days (the Errors page counts back 24 h each; the Funnel page whole UTC days). */
export const WINDOWS = [1, 7, 30] as const;
export type Window = (typeof WINDOWS)[number];

export const pickWindow = (v: string | undefined): Window => WINDOWS.find((w) => String(w) === v) ?? 7;

// ------------------------------------------------------------------ errors

export interface ErrorCount {
  value: string;
  count: number;
}

export interface ErrorGroup {
  where: string;
  msg: string;
  count: number;
  players: number;
  firstSeen: string;
  lastSeen: string;
  stack: string;
  builds: ErrorCount[];
  platforms: ErrorCount[];
}

export type ErrorSort = 'count' | 'last';

export interface ErrorsBody {
  days: number;
  sort: ErrorSort;
  from: string;
  total: number;
  players: number;
  distinct: number;
  groups: ErrorGroup[];
}

export const pickSort = (v: string | undefined): ErrorSort => (v === 'last' ? 'last' : 'count');

/** `1.0.1 67% · 1.0.0 33%`: the top values with their share of the group's reports. */
export function shares(xs: ErrorCount[], total: number): string {
  if (!xs.length || total <= 0) return '–';
  return xs.map((x) => `${x.value || '?'} ${Math.round((x.count / total) * 100)}%`).join(' · ');
}

// ------------------------------------------------------------------ funnel

export interface FunnelStep {
  step: number;
  players: number;
  ofStarters: number | null;
  drop: number | null;
}

export interface FunnelDay {
  day: string;
  newPlayers: number;
  d1Players: number;
  d7Players: number;
  d1: number | null;
  d7: number | null;
}

export interface FunnelBody {
  days: number;
  from: string;
  to: string;
  tutorialQuests: number;
  starters: number;
  steps: FunnelStep[];
  daily: FunnelDay[];
  retention: { d1: number | null; d7: number | null };
}

/**
 * The step that loses the most players since the one before (starting counts as step 0; ties: the
 * earlier step), or null when no step loses anybody.
 */
export function biggestDrop(starters: number, steps: FunnelStep[]): number | null {
  let best: number | null = null;
  let most = 0;
  let prev = starters;
  for (const s of steps) {
    const lost = prev - s.players;
    if (lost > most) {
      most = lost;
      best = s.step;
    }
    prev = s.players;
  }
  return best;
}
