/**
 * Chief outfit palettes (prototype `SKINS` / `skinPal`). Colours come from GAME_DATA.skins so live-ops
 * data stays the single source; unknown ids fall back to the default Frost Warden outfit.
 */
import { GAME_DATA, type SkinId } from '@thawline/content';

export interface SkinPalette {
  /** The outfit (its signature art, `skin-art.ts`). */
  id: SkinId;
  /** Coat gradient stops: left, middle (0.55), right. */
  coat: readonly [string, string, string];
  hood: string;
  /** Back arm sleeve. */
  a1: string;
  /** Front arm sleeve. */
  a2: string;
  scarf: string;
  /** Legendary glow as "r,g,b" (M10), or null. */
  aura: string | null;
}

/** "#rrggbb" → "r,g,b". */
export const rgbOf = (hex: string): string => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

export const DEFAULT_SKIN: SkinId = 'frost';

const isSkinId = (id: string): id is SkinId => Object.prototype.hasOwnProperty.call(GAME_DATA.skins, id);

export function skinPalette(id: string | null | undefined): SkinPalette {
  const sid = id && isSkinId(id) ? id : DEFAULT_SKIN;
  const s = GAME_DATA.skins[sid];
  return {
    id: sid,
    coat: s.coat,
    hood: s.hood,
    a1: s.a1,
    a2: s.a2,
    scarf: s.scarf,
    aura: s.aura ? rgbOf(s.aura) : null,
  };
}
