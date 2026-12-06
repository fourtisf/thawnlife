/**
 * The idle loop for hero portraits. A canvas handed to `animatePortrait` is painted at once and
 * then joins one shared animation-frame loop that repaints it while it is on the page and on
 * screen, at a capped rate (`setPortraitMotion`). Every portrait runs on the same clock, so the same
 * hero shown twice moves in step. Canvases that leave the page drop out and the loop stops when
 * none are left. With a rate of 0, or reduced motion asked for by the system, portraits stay still.
 */

/** Paints the portrait `t` seconds into its loop (0 = the still pose). */
export type PortraitPaint = (t: number) => void;

const live = new Map<HTMLCanvasElement, PortraitPaint>();
/** Canvases on the page but scrolled out of view, inside a hidden panel, etc. */
const offscreen = new WeakSet<HTMLCanvasElement>();
let fps = 30;
let raf = 0;
let last = -Infinity;
let io: IntersectionObserver | null | undefined;

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const t0 = now();

/** Seconds on the shared portrait clock (never 0, which is the still pose). */
export const portraitClock = (): number => Math.max(0.001, (now() - t0) / 1000);

function reducedMotion(): boolean {
  try {
    return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function observer(): IntersectionObserver | null {
  if (io === undefined) {
    io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => {
            for (const e of entries) {
              const c = e.target as HTMLCanvasElement;
              if (e.isIntersecting) offscreen.delete(c);
              else offscreen.add(c);
            }
          })
        : null;
  }
  return io;
}

function forget(cv: HTMLCanvasElement): void {
  if (live.delete(cv)) io?.unobserve(cv);
}

function kick(): void {
  if (raf || !live.size || fps <= 0 || typeof requestAnimationFrame !== 'function') return;
  raf = requestAnimationFrame(tick);
}

function tick(ms: number): void {
  raf = 0;
  if (fps <= 0) return;
  // a little slack so a 30 fps cap lands on every other frame of a 60 Hz display
  if (ms - last >= 1000 / fps - 4) {
    last = ms;
    const t = portraitClock();
    for (const [cv, paint] of live) {
      if (!cv.isConnected) forget(cv);
      else if (!offscreen.has(cv)) paint(t);
    }
  }
  kick();
}

/** Frames a second for animated portraits (0 = keep them all still). */
export function setPortraitMotion(rate: number): void {
  fps = Math.max(0, rate);
  if (fps > 0) return kick();
  for (const cv of [...live.keys()]) forget(cv);
}

/** How many portraits the loop is keeping alive (tests, the perf probe). */
export const animatedPortraits = (): number => live.size;

/** Paint `cv` now and keep repainting it while motion is on. */
export function animatePortrait(cv: HTMLCanvasElement, paint: PortraitPaint): void {
  if (fps <= 0 || reducedMotion()) {
    forget(cv);
    paint(0);
    return;
  }
  paint(portraitClock());
  if (!live.has(cv)) observer()?.observe(cv);
  live.set(cv, paint);
  kick();
}

/** Paint `cv` once in the still pose and take it out of the loop. */
export function stillPortrait(cv: HTMLCanvasElement, paint?: PortraitPaint): void {
  forget(cv);
  paint?.(0);
}
