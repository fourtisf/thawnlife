/** Survivor identity (name and trait) by arrival order: identical on client and server. */
import { GAME_DATA } from '@thawline/content';

const NAMES = GAME_DATA.survivors.names;
const TRAITS = Object.keys(GAME_DATA.survivors.traits);

export function survivorName(k: number): string {
  return NAMES[k % NAMES.length]! + (k >= NAMES.length ? ' II' : '');
}

export function survivorTrait(k: number, seed: number): string {
  return TRAITS[(k * 7 + (seed >>> 3)) % TRAITS.length]!;
}

/** Default job for the k-th survivor (prototype: alternate wood / coal). */
export const survivorDefaultJob = (k: number): 'wood' | 'coal' => (k % 2 ? 'coal' : 'wood');
