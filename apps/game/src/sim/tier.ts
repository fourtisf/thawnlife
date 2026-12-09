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
 *
 * Past Legendary come the five endgame ("Ascended") levels, each adding an effect on top of the
 * ones before (`ASCEND_LV`; `render/painters/ascend.ts` paints them) and a new colour, while the
 * material, the decorations, the compound and the size stay as they were at Lv.15:
 *
 * | lvl | adds                                                        |
 * | --- | ----------------------------------------------------------- |
 * | 16  | Ember Runes: a ring of glowing runes turning on the ground   |
 * | 17  | Aurora Veil: a curtain of northern lights behind it          |
 * | 18  | Crystal Crown: crystals floating in a ring above the roof    |
 * | 19  | Star Pillar: a column of light rising into the sky           |
 * | 20  | Mythic Flame: wings of light and a halo of golden fire       |
 */
export type Tier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** First level of each material: Timber, Stone, Iron, Bronze, Silver, Gold, Crystal, Legendary. */
export const TIER_LV: readonly number[] = [1, 3, 5, 7, 9, 11, 13, 15];
/** The last level that changes the look. */
export const MAX_LOOK_LV = 20;
/** The last level with a new material, decoration or structure, and the last that grows the building. */
export const LEGEND_LV = 15;

export type Ascend = 'runes' | 'aurora' | 'crown' | 'pillar' | 'mythic';
/** The endgame effect each level past Legendary adds. */
export const ASCEND_LV: Readonly<Record<number, Ascend>> = {
  16: 'runes',
  17: 'aurora',
  18: 'crown',
  19: 'pillar',
  20: 'mythic',
};
/** How many endgame effects a building has at `lvl` (0 up to Lv.15, 5 at Lv.20). */
export const ascendCount = (lvl: number): number => Math.max(0, lookLv(lvl) - LEGEND_LV);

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

/** What reaching `lvl` adds to the look: a new material, a decoration or an endgame effect (null: nothing new). */
export type LookStep =
  | { tier: Tier; deco?: undefined; ascend?: undefined }
  | { deco: Deco; tier?: undefined; ascend?: undefined }
  | { ascend: Ascend; tier?: undefined; deco?: undefined };
export const lookStep = (lvl: number): LookStep | null => {
  if (lvl < 2 || lvl > MAX_LOOK_LV) return null;
  const ascend = ASCEND_LV[lvl];
  if (ascend) return { ascend };
  const deco = DECO_LV[lvl];
  return deco ? { deco } : { tier: buildingTier(lvl) };
};

/**
 * Each level from 2 also adds a real structure round the building, so the place grows into a
 * compound (`render/painters/compound.ts` paints it): supply crates, side sheds that grow into
 * two-storey wings, a timber fence that becomes a stone wall with corner turrets, watchtowers
 * that grow tall, and golden spires at the top. Tent buildings get tents instead of sheds.
 *
 * | lvl | adds              | lvl | adds                |
 * | --- | ----------------- | --- | ------------------- |
 * | 2   | supply crates     | 9   | stone wall          |
 * | 3   | side shed         | 10  | second watchtower   |
 * | 4   | timber fence      | 11  | tall towers         |
 * | 5   | second shed       | 12  | two-storey wing     |
 * | 6   | bigger annex      | 13  | second wing         |
 * | 7   | watchtower        | 14  | wall turrets        |
 * | 8   | second annex      | 15  | golden spires       |
 */
export type Piece =
  | 'crates'
  | 'shed'
  | 'fence'
  | 'shed2'
  | 'annex'
  | 'tower'
  | 'annex2'
  | 'wall'
  | 'tower2'
  | 'tall'
  | 'wing'
  | 'wing2'
  | 'turrets'
  | 'spires';
/** The structure each level adds. */
export const PIECE_LV: Readonly<Record<number, Piece>> = {
  2: 'crates',
  3: 'shed',
  4: 'fence',
  5: 'shed2',
  6: 'annex',
  7: 'tower',
  8: 'annex2',
  9: 'wall',
  10: 'tower2',
  11: 'tall',
  12: 'wing',
  13: 'wing2',
  14: 'turrets',
  15: 'spires',
};

/** The structure reaching `lvl` adds (null: none). */
export const pieceAt = (lvl: number): Piece | null => PIECE_LV[lvl] ?? null;

/** 0: none, 1: a shed (or small tent), 2: an annex, 3: a two-storey wing (or pavilion). */
export type WingStage = 0 | 1 | 2 | 3;

/** The structures round a building at `lvl` (a look level: higher levels keep the last one). */
export interface Compound {
  crates: boolean;
  /** The wings behind the building, left and right. */
  left: WingStage;
  right: WingStage;
  /** Watchtowers behind (0–2), and whether they are the tall kind with banners. */
  towers: 0 | 1 | 2;
  tall: boolean;
  /** 0: none, 1: timber fence, 2: stone wall, 3: stone wall with corner turrets. */
  fence: 0 | 1 | 2 | 3;
  /** Golden spires on the towers, turrets and wings. */
  spires: boolean;
}

export function compoundOf(lvl: number): Compound {
  const l = lookLv(lvl);
  return {
    crates: l >= 2,
    left: l >= 12 ? 3 : l >= 6 ? 2 : l >= 3 ? 1 : 0,
    right: l >= 13 ? 3 : l >= 8 ? 2 : l >= 5 ? 1 : 0,
    towers: l >= 10 ? 2 : l >= 7 ? 1 : 0,
    tall: l >= 11,
    fence: l >= 14 ? 3 : l >= 9 ? 2 : l >= 4 ? 1 : 0,
    spires: l >= 15,
  };
}

/**
 * The sprites that keep their own look and get no compound: the Furnace (its own crown and
 * bands), the pylons, the watchtowers and the ring wall.
 */
export const NO_COMPOUND: ReadonlySet<string> = new Set(['furnace', 'pylon', 'tower', 'palisade']);
/** The sprites whose wings are tents. */
export const TENT_COMPOUND: ReadonlySet<string> = new Set(['medtent', 'infirmary', 'camp', 'outpost']);

/** Whether a building sprite gets a compound. */
export const hasCompound = (spr: string): boolean => !NO_COMPOUND.has(spr);

/** The pieces a tent building builds as tents (named differently). */
type TentPiece = 'shed' | 'shed2' | 'annex' | 'annex2' | 'wing' | 'wing2';
const TENT_PIECES: ReadonlySet<Piece> = new Set<TentPiece>([
  'shed',
  'shed2',
  'annex',
  'annex2',
  'wing',
  'wing2',
]);
export type PieceKey = `city.piece.${Piece}` | `city.piece.tent.${TentPiece}`;
/** The text key naming `piece` on the sprite `spr` (tents for the tent buildings). */
export const pieceKey = (piece: Piece, spr: string): PieceKey =>
  TENT_COMPOUND.has(spr) && TENT_PIECES.has(piece)
    ? (`city.piece.tent.${piece}` as PieceKey)
    : `city.piece.${piece}`;

/** What reaching `lvl` builds on the sprite `spr`, as a text key (null: nothing). */
export const pieceKeyAt = (lvl: number, spr: string): PieceKey | null => {
  const p = hasCompound(spr) ? pieceAt(lvl) : null;
  return p ? pieceKey(p, spr) : null;
};

/**
 * How big a building is drawn at `lvl`. Town buildings start a quarter larger than their painted
 * sprite and grow a little each level up to Legendary (the town is laid out for that size); the
 * furnace, already the largest, grows more (it is the heart of the town).
 */
export const BUILDING_SIZE = 1.25;
export const buildingScale = (kind: string, lvl: number): number => {
  const up = Math.max(0, Math.min(LEGEND_LV, lvl) - 1);
  return kind === 'furnace' ? 1 + 0.04 * up : BUILDING_SIZE * (1 + 0.025 * up);
};

/** The level a look follows: 1 to `MAX_LOOK_LV` (higher levels keep the last look). */
export const lookLv = (lvl: number): number => Math.max(1, Math.min(MAX_LOOK_LV, Math.floor(lvl) || 1));

/**
 * The main colour each level paints a building (its roof or walls; the furnace its bands and an
 * enamel glaze). Level 1 keeps the painted colours. Most buildings are painted in warm reds, wood
 * and gold, so the palette leans to jewel tones that stand out against them; neighbouring levels
 * sit far apart on the colour wheel; Legendary (15) is ice blue and the endgame ends in mythic gold.
 */
export const LEVEL_PAINT: readonly string[] = [
  '',
  '',
  '#2fae62', // 2 emerald
  '#3d66dc', // 3 royal blue
  '#c04fd0', // 4 orchid
  '#1fa3ad', // 5 teal
  '#7d4fd8', // 6 purple
  '#7cc63a', // 7 spring green
  '#2f8fe0', // 8 azure
  '#d03a8a', // 9 magenta
  '#e0b43c', // 10 gold
  '#34b894', // 11 jade
  '#5a4fd8', // 12 indigo
  '#d6404f', // 13 crimson
  '#a35de8', // 14 violet
  '#5fc8ff', // 15 legendary ice
  '#ff8a3d', // 16 ember (Ascended)
  '#2fd6b4', // 17 aurora
  '#ff5fa2', // 18 rose crystal
  '#8f7bff', // 19 starlight
  '#ffc93a', // 20 mythic gold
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
/** Spare colours for a level whose own colour would look like the building's: pink, amber, red. */
const SPARE_PAINT: readonly string[] = ['#ff6fb5', '#e8892c', '#d94a3a'];

/**
 * The colour each level (index) paints a building whose own main colour has hue `own` (null: it
 * has none). A level whose colour would look like the building's own takes the least used colour
 * that looks like neither the building nor the levels next to it, furthest from the levels around
 * it, so every level up is a visible change. Indexes 0 and 1 are empty (level 1 keeps the painted look).
 */
export function levelPaints(own: number | null): string[] {
  const ok = (c: string): boolean => own === null || hueGap(hueOf(c), own) >= SAME_HUE;
  const out: string[] = ['', ''];
  // the spares count as used once, so the palette's own colours come first
  const uses = new Map<string, number>(SPARE_PAINT.map((c) => [c, 1]));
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
    // the colours of the levels around it (and the building's own), to stay clear of
    const near: number[] = own === null ? [] : [own];
    // (the endgame levels look further back, so Lv.20 never repeats the Legendary colour)
    for (let k = Math.max(2, lv - (lv > LEGEND_LV ? 5 : 3)); k < lv; k++) near.push(hueOf(out[k]!));
    for (let k = lv + 1; k <= Math.min(MAX_LOOK_LV, lv + 3); k++)
      if (ok(LEVEL_PAINT[k]!)) near.push(hueOf(LEVEL_PAINT[k]!));
    let pick = pool[0] ?? mine;
    let best = Infinity;
    for (const c of pool) {
      const h = hueOf(c);
      if (prev !== null && hueGap(h, prev) < SAME_HUE) continue;
      if (next !== null && hueGap(h, next) < SAME_HUE) continue;
      // the least used colour first, then the one furthest from its neighbours
      const score = (uses.get(c) ?? 0) * 360 - Math.min(180, ...near.map((n) => hueGap(h, n)));
      if (score < best) [pick, best] = [c, score];
    }
    uses.set(pick, (uses.get(pick) ?? 0) + 1);
    out.push(pick);
  }
  return out;
}
