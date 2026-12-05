/**
 * A building's look by level ("tier"): the sim celebrates a new look, the HUD names it, the
 * renderer paints it (`render/painters/tiers.ts`).
 */
export type Tier = 0 | 1 | 2 | 3 | 4;
/** First level of each tier: Timber, Reinforced, Bronze, Gold, Legendary. */
export const TIER_LV: readonly number[] = [1, 3, 6, 10, 14];

export const buildingTier = (lvl: number): Tier => {
  let t = 0;
  for (let k = 1; k < TIER_LV.length; k++) if (lvl >= TIER_LV[k]!) t = k;
  return t as Tier;
};

/** The level that brings the next look, or null at the last one. */
export const nextTierLv = (lvl: number): number | null => TIER_LV[buildingTier(lvl) + 1] ?? null;

/** How much bigger a building is drawn at `lvl` (the furnace grows more: it is the heart of the town). */
export const buildingScale = (kind: string, lvl: number): number =>
  1 + (kind === 'furnace' ? 0.04 : 0.03) * Math.max(0, lvl - 1);
