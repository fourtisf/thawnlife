/**
 * The art of the hero outfits added after the first seven (those live in `hero-costumes.ts`,
 * `outfit-fx.ts` and `fighters.ts`): each outfit's portrait costume, its moving aura and particles
 * (portraits and battle figures alike) and its battle headwear. Painted in `outfits-1.ts` …
 * `outfits-5.ts`, a few heroes per file. Looked up at call time, so import cycles are safe.
 */
import type { HeroSkinId } from '@thawline/content';
import type { Ctx2D } from '../ctx';
import type { BustCostume } from './hero-art';
import type { OutfitFxOpts } from './outfit-fx';
import { O1 } from './outfits-1';
import { O2 } from './outfits-2';
import { O3 } from './outfits-3';
import { O4 } from './outfits-4';
import { O5 } from './outfits-5';

/** The first seven outfits, painted in the older files. */
export type LegacyOutfitId =
  'sera_frost' | 'kaia_crimson' | 'bram_lion' | 'nika_fox' | 'lyra_moon' | 'oren_neon' | 'dax_lava';

/**
 * A moving effect round a figure centred on (0, 0) with radius `o.R`: big and rich on a portrait
 * (`o.hi`), small round the hero's body in battle. `o.t` = 0 is the still pose.
 */
export type OutfitFx = (g: Ctx2D, o: Required<OutfitFxOpts>) => void;

export interface OutfitArt {
  /** The portrait: recolour, backdrop and the layers behind, on (dress) and in front of the hero. */
  bust: BustCostume;
  /** Behind the battle figure (and wherever a portrait layer calls it). */
  aura?: OutfitFx;
  /** In front of the battle figure. */
  sparks?: OutfitFx;
  /**
   * Battle headwear, drawn last on the head, in the units of a head of radius 9.5 centred on
   * (1, -57) (see `outfitHat` in `fighters.ts`), `t` seconds in.
   */
  hat?: (g: Ctx2D, t: number) => void;
  /** Battle: leave off the hero's own headwear (the outfit's hat replaces it). */
  bare?: boolean;
}

export type OutfitPack = Partial<Record<HeroSkinId, OutfitArt>>;

let ALL: Record<Exclude<HeroSkinId, LegacyOutfitId>, OutfitArt> | undefined;

/** The art of outfit `id`; undefined for the first seven, none or an unknown id. */
export function outfitArt(id: string | null | undefined): OutfitArt | undefined {
  if (!id) return undefined;
  ALL ??= { ...O1, ...O2, ...O3, ...O4, ...O5 } satisfies Record<
    Exclude<HeroSkinId, LegacyOutfitId>,
    OutfitArt
  >;
  return Object.prototype.hasOwnProperty.call(ALL, id) ? ALL[id as keyof typeof ALL] : undefined;
}
