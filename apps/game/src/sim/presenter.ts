/**
 * Everything the simulation asks the presentation layer to show or play. The sim never touches
 * Pixi, the DOM or Web Audio directly; the game wires these to the renderer, HUD and audio.
 */
import type { Enemy, Item } from './types';

export type ToastKind = 'good' | 'bad' | 'ember' | '';
export type BannerKind = 'ice' | '';

/** Particle/visual effects used by the sim (prototype FX helpers). */
export interface FxSink {
  puff(x: number, y: number, n: number, col?: string): void;
  sparkle(x: number, y: number, n: number, col?: string): void;
  embers(x: number, y: number, n: number, spd?: number): void;
  shards(x: number, y: number, n: number): void;
  ring(r: {
    x: number;
    y: number;
    r0: number;
    r1: number;
    dur: number;
    c: string;
    w: number;
    a?: number;
  }): void;
  zap(x: number, y: number): void;
  corpse(e: Enemy): void;
  /** Footprint left by the Chief. */
  footprint(x: number, y: number, a: number, cold: boolean): void;
  /** Ground melt flash where a cell thawed. */
  melt(x: number, y: number): void;
  /** Raw particle by prototype kind (steam, frost, dust, snowkick, smoke, glow, mist, shard, splinter, chip…). */
  particle(p: Record<string, unknown> & { k: string; x: number; y: number }): void;
  /** Resource icon arcing from the world into the Chief's pack / the furnace / a plot. */
  fly(type: Item | 'gem' | 'meat', x0: number, y0: number, x1: number, y1: number, o: FlyOpts): void;
  /** Soldiers marching on the map (cosmetic). */
  march(o: MarchOrder): void;
}

/**
 * A column of soldiers on the map: `in` walks from (x0, y0) into a building at (x1, y1) and
 * disappears inside; `out` comes out of the building at (x0, y0), forms up at (x1, y1), cheers
 * and leaves.
 */
export interface MarchOrder {
  /** Troop type: 'shield' | 'lance' | 'bow'. */
  k: string;
  tier: number;
  /** Troops in the batch (more troops, a longer column). */
  n: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  mode: 'in' | 'out';
}

export interface FlyOpts {
  dur?: number;
  h?: number;
  /** Track the Chief's back (pack) as the destination. */
  toP?: boolean;
  done?: () => void;
}

export interface Presenter {
  fx: FxSink;
  sfx(name: string): void;
  hiss(level: number): void;
  toast(html: string, kind?: ToastKind): void;
  banner(title: string, sub: string, kind?: BannerKind): void;
  /** Floating world text. */
  float(x: number, y: number, text: string, col?: string, big?: boolean): void;
  /** Resource icon flying from a world point into its HUD pill. */
  flyIcon(type: string, worldX: number, worldY: number, delayMs?: number): void;
  /** Called when the pack is full and the player tries to gather (HUD shake). */
  packFull(): void;
  /** Resource pill bump. */
  bump(res: 'wood' | 'coal' | 'meat' | 'gems'): void;
  /** Whether a world point is near the Chief (prototype `near`, for sounds/particles). */
  isNear?(x: number, y: number): boolean;
}

/** A no-op presenter for tests and headless simulation. */
export function nullPresenter(): Presenter {
  const noop = () => {};
  return {
    fx: {
      puff: noop,
      sparkle: noop,
      embers: noop,
      shards: noop,
      ring: noop,
      zap: noop,
      corpse: noop,
      march: noop,
      footprint: noop,
      melt: noop,
      particle: noop,
      fly: (_t, _x0, _y0, _x1, _y1, o) => o.done?.(),
    },
    sfx: noop,
    hiss: noop,
    toast: noop,
    banner: noop,
    float: noop,
    flyIcon: noop,
    packFull: noop,
    bump: noop,
  };
}
