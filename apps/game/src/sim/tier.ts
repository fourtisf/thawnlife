/**
 * A building's look by level. Every level up to `MAX_LOOK_LV` changes it: the odd levels bring a
 * new material ("tier"), the even ones a new decoration, every level from 2 repaints the building's
 * main colour (`LEVEL_PAINT`), and each level draws it bigger. The sim celebrates the change, the
 * HUD names it and previews the next look, the renderer paints it (`render/painters/tiers.ts`) and
 * plays the level-up light show (`render/world/actors.ts`).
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
  kind === 'furnace' ? 1 + 0.04 * Math.max(0, lvl - 1) : BUILDING_SIZE * (1 + 0.018 * Math.max(0, lvl - 1));

/** The level a look follows: 1 to `MAX_LOOK_LV` (higher levels keep the last look). */
export const lookLv = (lvl: number): number => Math.max(1, Math.min(MAX_LOOK_LV, Math.floor(lvl) || 1));

/**
 * The main colour each level paints a building (its roof or walls; the furnace keeps its iron).
 * Level 1 keeps the painted colours. Neighbouring levels sit far apart on the colour wheel.
 */
export const LEVEL_PAINT: readonly string[] = [
  '',
  '',
  '#d6453d', // 2 red
  '#2f7fd8', // 3 blue
  '#2fa66a', // 4 green
  '#8a4fd6', // 5 purple
  '#e08a2c', // 6 orange
  '#1f9aa8', // 7 teal
  '#c2306e', // 8 magenta
  '#4a63d8', // 9 royal blue
  '#d8b040', // 10 gold
  '#b8343c', // 11 crimson
  '#3fae9a', // 12 jade
  '#9b5de5', // 13 violet
  '#ff7a45', // 14 coral
  '#5fc8ff', // 15 sky
];

/** Hue (0–360) of a `#rrggbb` colour. */
export function hueOf(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  if (d < 1e-6) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** How far apart two hues are on the colour wheel (0–180). */
export const hueGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** Hues closer than this read as "the same colour". */
const SAME_HUE = 45;
/** Spare colours for a level whose own colour would look like the building's: lime, pink, yellow. */
const SPARE_PAINT: readonly string[] = ['#8ccf3a', '#ff6fb5', '#f2d23a'];

/**
 * The colour each level (index) paints a building whose own main colour has hue `own` (null: it
 * has none, e.g. bare wood and iron). A level whose colour would look like the building's own
 * takes the least used colour that looks like neither the building nor the levels next to it, so
 * every level up is a visible change. Indexes 0 and 1 are empty (level 1 keeps the painted look).
 */
export function levelPaints(own: number | null): string[] {
  const ok = (c: string): boolean => own === null || hueGap(hueOf(c), own) >= SAME_HUE;
  const out: string[] = ['', ''];
  const uses = new Map<string, number>();
  for (let lv = 2; lv <= MAX_LOOK_LV; lv++) {
    const c = LEVEL_PAINT[lv]!;
    if (ok(c)) uses.set(c, (uses.get(c) ?? 0) + 1);
  }
  const pool = [...LEVEL_PAINT.slice(2), ...SPARE_PAINT].filter(ok);
  for (let lv = 2; lv <= MAX_LOOK_LV; lv++) {
    const mine = LEVEL_PAINT[lv]!;
    if (ok(mine)) {
      out.push(mine);
      continue;
    }
    const prev = lv > 2 ? hueOf(out[lv - 1]!) : own;
    const nextC = LEVEL_PAINT[lv + 1];
    const next = nextC && ok(nextC) ? hueOf(nextC) : null;
    let pick = pool[0] ?? mine;
    let best = Infinity;
    for (const c of pool) {
      const h = hueOf(c);
      if (prev !== null && hueGap(h, prev) < SAME_HUE) continue;
      if (next !== null && hueGap(h, next) < SAME_HUE) continue;
      const n = uses.get(c) ?? 0;
      if (n < best) [pick, best] = [c, n];
    }
    uses.set(pick, (uses.get(pick) ?? 0) + 1);
    out.push(pick);
  }
  return out;
}
