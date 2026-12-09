/** A builder's face (Builders screen, Build shop): a bundled-up villager in the builder's colour. */
import { CREW_COLS } from '../render/world/crew';

export const builderFace = (n: number): string =>
  `<canvas class="bs-av" data-surv="Builder ${n}|${CREW_COLS[(n - 1) % CREW_COLS.length]}|strong|0" width="96" height="96" aria-hidden="true"></canvas>`;
