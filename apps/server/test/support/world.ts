import { cellAt, generateCity, unpackWarm, type CityLayout } from '@thawline/shared';

const layouts = new Map<number, CityLayout>();
export const layout = (seed: number) => {
  let l = layouts.get(seed);
  if (!l) layouts.set(seed, (l = generateCity(seed)));
  return l;
};

/** Decode the sync payload's warm grid and list harvestable spots. */
export function warmInfo(state: { warm: string; city: { seed: number }; spots: { kf: number[] } }) {
  const warm = unpackWarm(new Uint8Array(Buffer.from(state.warm, 'base64')));
  const L = layout(state.city.seed);
  const isWarm = (x: number, y: number) => warm[cellAt(x, y)] === 1;
  return {
    warm,
    isWarm,
    trees: L.trees.map((t, i) => ({ ...t, i })).filter((t) => isWarm(t.x, t.y)),
    coldTrees: L.trees.map((t, i) => ({ ...t, i })).filter((t) => !isWarm(t.x, t.y)),
    coals: L.coals
      .map((k, i) => ({ ...k, i }))
      .filter((k) => isWarm(k.x, k.y) && state.spots.kf.includes(k.i)),
  };
}
