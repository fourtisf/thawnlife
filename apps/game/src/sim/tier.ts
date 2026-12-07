/**
 * A building's look by level. Every level up to `MAX_LOOK_LV` changes it: the odd levels bring a
 * new material ("tier"), the even ones a new decoration, and each level draws it a little
 * bigger. The sim celebrates the change, the HUD names it, the renderer paints it
 * (`render/painters/tiers.ts`).
 *
 * | lvl | adds                       | lvl | adds                        |
 * | --- | -------------------------- | --- | --------------------------- |
 * | 1   | Timber (the plain sprite)  | 9   | Silver                      |
 * | 2   | a flag                     | 10  | sparkles (furnace: crown)   |
 * | 3   | Stone: a stone plinth      | 11  | Gold: a gem emblem          |
 * | 4   | a lantern                  | 12  | a second brazier            |
 * | 5   | Iron: banner, ground light | 13  | Crystal: crystal clusters   |
 * | 6   | a brazier                  | 14  | floating crystals           |
 * | 7   | Bronze: studded plinth     | 15  | Legendary: aura, light rays |
 * | 8   | a second banner            |     |                             |
 */
export type Tier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** First level of each material: Timber, Stone, Iron, Bronze, Silver, Gold, Crystal, Legendary. */
export const TIER_LV: readonly number[] = [1, 3, 5, 7, 9, 11, 13, 15];
/** The last level that changes the look. */
export const MAX_LOOK_LV = 15;

export type Deco = 'flag' | 'lantern' | 'brazier' | 'banner2' | 'sparkle' | 'brazier2' | 'orbit';
/** The decoration each even level adds. */
export const DECO_LV: Readonly<Record<number, Deco>> = {
  2: 'flag',
  4: 'lantern',
  6: 'brazier',
  8: 'banner2',
  10: 'sparkle',
  12: 'brazier2',
  14: 'orbit',
};

export const buildingTier = (lvl: number): Tier => {
  let t = 0;
  for (let k = 1; k < TIER_LV.length; k++) if (lvl >= TIER_LV[k]!) t = k;
  return t as Tier;
};

/** The level that brings the next material, or null at the last one. */
export const nextTierLv = (lvl: number): number | null => TIER_LV[buildingTier(lvl) + 1] ?? null;

/** What reaching `lvl` adds to the look: a new material or a decoration (null: nothing new). */
export type LookStep = { tier: Tier; deco?: undefined } | { deco: Deco; tier?: undefined };
export const lookStep = (lvl: number): LookStep | null => {
  if (lvl < 2 || lvl > MAX_LOOK_LV) return null;
  const deco = DECO_LV[lvl];
  return deco ? { deco } : { tier: buildingTier(lvl) };
};

/**
 * How big a building is drawn at `lvl`. Town buildings start a quarter larger than their painted
 * sprite and grow a little each level; the furnace, already the largest, grows more (it is the heart
 * of the town).
 */
export const BUILDING_SIZE = 1.25;
export const buildingScale = (kind: string, lvl: number): number =>
  kind === 'furnace' ? 1 + 0.04 * Math.max(0, lvl - 1) : BUILDING_SIZE * (1 + 0.012 * Math.max(0, lvl - 1));
