/**
 * View models for combat boosts (M10): the shop's ITEMS tab and the HUD chips of running boosts.
 */
import { ARMY, t, type BoostId, type BoostKind } from '@thawline/content';
import { BOOST_IDS, boostDef, runningBoosts, type BoostData } from '@thawline/shared';
import { fmtT } from './format';

const pct = (v: number): string => String(Math.round(v * 100));

export interface BoostItemView {
  id: BoostId;
  kind: BoostKind;
  name: string;
  /** "Troop attack +25% · 4h 0m". */
  effect: string;
  gems: number;
  held: number;
  canBuy: boolean;
  canUse: boolean;
  /** Why USE is off right now (a stronger boost of the kind runs, or 24 h are queued). */
  useBlock: 'none' | 'stronger' | 'max' | null;
}

export function boostItemViews(A: BoostData, gems: number, now: number): BoostItemView[] {
  return BOOST_IDS.map((id) => {
    const d = boostDef(id);
    const held = A.items[id] ?? 0;
    const cur = A.boosts[d.kind];
    const running = cur && cur.until > now ? cur : null;
    const useBlock =
      held < 1
        ? 'none'
        : running && running.v > d.v
          ? 'stronger'
          : running && running.v === d.v && running.until >= now + ARMY.boosts.maxSec * 1000
            ? 'max'
            : null;
    return {
      id,
      kind: d.kind,
      name: t(`boost.${id}.name`),
      effect: t('boost.effect', { kind: t(`boost.kind.${d.kind}`), pct: pct(d.v), time: fmtT(d.sec) }),
      gems: d.gems,
      held,
      canBuy: gems >= d.gems && held < ARMY.boosts.maxHeld,
      canUse: useBlock === null,
      useBlock,
    };
  });
}

export interface RunningBoostView {
  kind: BoostKind;
  /** "+25%". */
  short: string;
  /** "Troop attack +25% · 3h 12m left". */
  line: string;
  left: string;
}

export const runningBoostViews = (A: Partial<BoostData>, now: number): RunningBoostView[] =>
  runningBoosts(A, now).map((b) => {
    const left = fmtT((b.until - now) / 1000);
    return {
      kind: b.kind,
      short: `+${pct(b.v)}%`,
      line: t('boost.left', { kind: t(`boost.kind.${b.kind}`), pct: pct(b.v), time: left }),
      left,
    };
  });
