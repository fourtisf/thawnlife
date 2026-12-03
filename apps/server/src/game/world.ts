/**
 * The procedurally generated map is a pure function of the seed (same code as the client), so the
 * server regenerates it on demand and keeps a small LRU cache.
 */
import { generateCity, type CityLayout } from '@thawline/shared';

const MAX = 256;
const cache = new Map<number, CityLayout>();

export function layoutFor(seed: number): CityLayout {
  let l = cache.get(seed);
  if (l) {
    cache.delete(seed);
    cache.set(seed, l);
    return l;
  }
  l = generateCity(seed);
  cache.set(seed, l);
  if (cache.size > MAX) cache.delete(cache.keys().next().value!);
  return l;
}
