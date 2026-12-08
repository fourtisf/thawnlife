/**
 * Keeping the game smooth on whatever the player runs it on.
 *
 * `FrameCap`: displays at 90, 120 or 144 Hz call every animation loop that often, which doubles
 * the drawing for no visible gain in a game like this. A loop asks `ready(now)` and does its work
 * at most 60 times a second (on 60 Hz screens, every frame).
 *
 * `FrameWatch`: counts the frames the page actually shows. When it stays under `minFps` for
 * `windows` windows in a row (the GPU or the compositor can't keep up), it takes the next step
 * down: the game decides what the steps are (live blur behind panels off, a lower resolution,
 * lighter effects). Steps only go down, once each; a pause (hidden tab, a long stall) restarts
 * the count, so loading or switching tabs never counts as slow.
 */

const STEP_SLACK_MS = 3;

export class FrameCap {
  private due = 0;
  private readonly step: number;

  constructor(fps = 60) {
    this.step = 1000 / fps;
  }

  /** True when the animation frame at `now` (ms) should do its work. */
  ready(now: number): boolean {
    if (now < this.due - STEP_SLACK_MS) return false;
    this.due = Math.max(this.due + this.step, now);
    return true;
  }
}

export interface FrameWatchOptions {
  /** Length of one measuring window. */
  windowMs: number;
  /** Below this many frames a second a window counts as slow. */
  minFps: number;
  /** Slow windows in a row before a step is taken. */
  windows: number;
  /** A gap between frames longer than this (hidden tab, stall) restarts the window. */
  gapMs: number;
}

const DEFAULTS: FrameWatchOptions = { windowMs: 2000, minFps: 42, windows: 2, gapMs: 1000 };

export class FrameWatch {
  private readonly o: FrameWatchOptions;
  private t0 = 0;
  private last = 0;
  private n = 0;
  private slow = 0;
  private level = 0;

  /** `steps`: tried in order; each returns false when it had nothing left to change. */
  constructor(
    private readonly steps: readonly (() => boolean)[],
    opts: Partial<FrameWatchOptions> = {},
  ) {
    this.o = { ...DEFAULTS, ...opts };
  }

  /** Steps taken so far. */
  get taken(): number {
    return this.level;
  }

  /** Every animation frame the page shows. `active`: the game is on screen and worth measuring. */
  frame(now: number, active = true): void {
    if (this.level >= this.steps.length) return;
    if (!active || !this.t0 || now - this.last > this.o.gapMs) {
      this.t0 = active ? now : 0;
      this.last = now;
      this.n = 0;
      return;
    }
    this.last = now;
    this.n++;
    const span = now - this.t0;
    if (span < this.o.windowMs) return;
    const fps = (this.n * 1000) / span;
    this.t0 = now;
    this.n = 0;
    if (fps >= this.o.minFps) {
      this.slow = 0;
      return;
    }
    if (++this.slow < this.o.windows) return;
    this.slow = 0;
    while (this.level < this.steps.length && !this.steps[this.level++]!()) {
      /* that step had nothing to change: take the next one */
    }
  }
}
