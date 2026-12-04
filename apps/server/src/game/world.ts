/**
 * The procedurally generated map is a pure function of the seed (same code as the client), so the
 * server regenerates it on demand (about 0.6 ms) and keeps an LRU cache of the active cities' layouts
 * (about 60 KB each).
 */
import { generateCity, type CityLayout } from '@thawline/shared';

const MAX = 1024;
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
