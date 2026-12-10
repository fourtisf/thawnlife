/**
 * The hero busts, painted anime-style in `hero-anime-*.ts` with the kit in `anime-kit.ts` (each
 * file paints a few heroes). Looked up at call time, so the import cycle with hero-art.ts is safe.
 */
import type { HeroId } from '@thawline/content';
import type { G } from './hero-art';
import { P1 } from './hero-anime-1';
import { P2 } from './hero-anime-2';
import { P3 } from './hero-anime-3';
import { P4 } from './hero-anime-4';
import { P5 } from './hero-anime-5';

export type BustPainter = (g: G) => void;

let ALL: Record<HeroId, BustPainter> | undefined;

/** Hero `id`'s bust painter (every hero has one: the record is checked at compile time). */
export function animePainter(id: HeroId): BustPainter {
  ALL ??= { ...P1, ...P2, ...P3, ...P4, ...P5 } satisfies Record<HeroId, BustPainter>;
  return ALL[id];
}
