/**
 * The outfits the player's heroes wear, for every painter that draws them: the card portraits, the
 * battle stage and the squad scenes. The HUD points this at the live army once (nothing is copied),
 * so a hero changing clothes shows everywhere at once.
 */
import { ARMY, GAME_DATA, type HeroSkinId } from '@thawline/content';
import type { Kit } from './fighters';

let source: () => Readonly<Partial<Record<string, HeroSkinId>>> | undefined = () => undefined;

/** Where the worn outfits come from (the army's `heroLook`). */
export function setHeroLookSource(f: () => Readonly<Partial<Record<string, HeroSkinId>>> | undefined): void {
  source = f;
}

const known = (id: unknown): id is HeroSkinId =>
  typeof id === 'string' && Object.prototype.hasOwnProperty.call(ARMY.heroSkins.defs, id);

/** The outfit hero `hero` wears, or null for their own clothes. */
export function wornSkin(hero: string): HeroSkinId | null {
  const id = source()?.[hero];
  return known(id) && ARMY.heroSkins.defs[id].hero === hero ? id : null;
}

/**
 * A hero's battle colours: their own from GAME_DATA, or (`mine`, the player's side) those of the
 * outfit they wear, with its id (its moving aura and headwear). Unknown ids get neutral steel.
 */
export function heroKitOf(hero: string, mine: boolean): Kit {
  const worn = mine ? wornSkin(hero) : null;
  if (worn) return { ...ARMY.heroSkins.defs[worn].kit, skin: worn };
  const H = (GAME_DATA.heroes as Readonly<Record<string, Partial<Kit> | undefined>>)[hero];
  return {
    col: H?.col ?? '#9fb6cc',
    col2: H?.col2 ?? '#24313e',
    hair: H?.hair ?? '#3a2a20',
    proj: H?.proj ?? '#ffffff',
  };
}
