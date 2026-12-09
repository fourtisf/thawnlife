/**
 * Builders: who is working on what, who is free, and the builders still to get (the Second
 * Builder from the shop, one at each Furnace milestone, one more at VIP 3). Pure reads of the
 * city for the Builders screen, the HUD builder pill and the nudges to get a second builder.
 */
import { FURNACE_BUILDER_LVLS } from '@thawline/shared';
import { busyBuilders, maxBuilders, remainMs } from '../sim/actions';
import type { City } from '../sim/city';
import type { Building } from '../sim/types';

/** VIP level that adds a builder (see `buildersMax`). */
export const VIP_BUILDER_LV = 3;

/** The jobs that hold a builder, the one done first on top (a new building's first build does not). */
export const builderJobs = (c: City): Building[] =>
  Object.values(c.B)
    .filter((b) => b.build && !b.build.first)
    .sort((a, z) => (a.build?.endAt ?? 0) - (z.build?.endAt ?? 0));

export const freeBuilders = (c: City): number => Math.max(0, maxBuilders(c) - busyBuilders(c));

/** The Second Builder is still for sale (a one-time perk; VIP 3 adds another on top of it). */
export const canBuyBuilder = (c: City): boolean => !c.builder2;

/** Every builder is busy and one more can be bought: the moment to suggest it. */
export const wantBuilder = (c: City): boolean => canBuyBuilder(c) && freeBuilders(c) === 0;

export type BuilderSlot =
  | {
      k: 'busy';
      /** Builder number, from 1. */
      n: number;
      /** The building being worked on. */
      id: string;
      spr: string;
      name: string;
      lvl: number;
      /** Seconds left. */
      left: number;
      /** Done so far, 0..1. */
      pct: number;
    }
  | { k: 'free'; n: number }
  /** The Second Builder, for sale. */
  | { k: 'buy'; n: number }
  /** A builder the Furnace adds at `lvl`, not reached yet. */
  | { k: 'furn'; n: number; lvl: number }
  /** The VIP 3 builder, not reached yet. */
  | { k: 'vip'; n: number };

/** The Furnace levels still to reach for a builder, nearest first. */
export const furnaceBuildersAhead = (c: City): number[] =>
  FURNACE_BUILDER_LVLS.filter((l) => c.furnace.lvl < l);

/** Every builder the player has (busy ones first), then the ones still to get. */
export function builderSlots(c: City): BuilderSlot[] {
  const jobs = builderJobs(c);
  const have = Math.max(maxBuilders(c), jobs.length);
  const out: BuilderSlot[] = [];
  for (let i = 0; i < have; i++) {
    const j = jobs[i];
    const bd = j?.build;
    if (j && bd) {
      const ms = remainMs(c, bd);
      const pct = bd.total > 0 ? Math.min(1, Math.max(0, 1 - ms / bd.total)) : 1;
      out.push({
        k: 'busy',
        n: i + 1,
        id: j.id,
        spr: j.spr,
        name: j.name,
        lvl: bd.toLvl,
        left: ms / 1000,
        pct,
      });
    } else out.push({ k: 'free', n: i + 1 });
  }
  if (canBuyBuilder(c)) out.push({ k: 'buy', n: out.length + 1 });
  for (const lvl of furnaceBuildersAhead(c)) out.push({ k: 'furn', n: out.length + 1, lvl });
  if (c.vipLv() < VIP_BUILDER_LV) out.push({ k: 'vip', n: out.length + 1 });
  return out;
}

/** Changes when the screen has to be drawn again (a job starts or ends, a builder joins). */
export const builderSig = (c: City): string =>
  builderSlots(c)
    .map((s) => (s.k === 'busy' ? `${s.id}>${s.lvl}` : s.k === 'furn' ? `furn${s.lvl}` : s.k))
    .join(',');
