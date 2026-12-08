/**
 * The recruit reel (styles: `.reel`): every hero the recruit can give, side by side in a row that
 * slides slowly past a gold frame, so no card ever hides another. A recruit whips the row round,
 * then it slows down and stops with the best hero recruited in the frame, before the gift box
 * opens. The row is drawn REEL_COPIES times so it can slide and spin without running out.
 */
import { GAME_DATA } from '@thawline/content';
import type { HeroId, RecruitResult } from '@thawline/shared';

/** Copies of the hero row on the track. */
export const REEL_COPIES = 5;

/** Heroes in reel order: one of each rarity in turn (SSR, SR, R, SSR…) so the row looks varied. */
export function reelOrder<T>(groups: readonly (readonly T[])[]): T[] {
  const left = groups.map((g) => [...g]);
  const out: T[] = [];
  while (left.some((g) => g.length))
    for (const g of left) {
      const x = g.shift();
      if (x !== undefined) out.push(x);
    }
  return out;
}

const RANK = { SSR: 3, SR: 2, R: 1 } as const;

/** The hero the reel stops on: the best one recruited (the banner hero above other SSRs). */
export function reelTarget(ids: readonly HeroId[], banner: HeroId): HeroId {
  const rank = (id: HeroId) => RANK[GAME_DATA.heroes[id].rar] + (id === banner ? 0.5 : 0);
  return ids.reduce((a, b) => (rank(b) > rank(a) ? b : a));
}

/** The slow-down: from offset `x1`, travel `d` px left over `T` seconds onto card `k`. */
export interface ReelStop {
  x1: number;
  d: number;
  T: number;
  k: number;
}

/**
 * Where to stop. The track sits at offset `x` (px, ≤ 0) moving left at `v` px/s; card `k` starts
 * at `k * pitch` and is `cw` wide. Pick the first copy of hero column `j` whose centre can reach
 * the frame (`frame` px from the window's left) with a slow-down of at least `minS` seconds. The
 * slow-down eases out (cubic), which starts at speed 3d/T, so T = 3d/v keeps the speed smooth.
 */
export function planStop(
  x: number,
  v: number,
  j: number,
  n: number,
  pitch: number,
  cw: number,
  frame: number,
  minS = 1.1,
): ReelStop {
  const dMin = (v * minS) / 3;
  let stop: ReelStop = { x1: x, d: 0, T: 1, k: j };
  for (let c = 0; c < REEL_COPIES - 1; c++) {
    const k = c * n + j;
    const d = x - (frame - (k * pitch + cw / 2));
    stop = { x1: x, d, T: Math.min(2, Math.max(0.9, (3 * d) / Math.max(1, v))), k };
    if (d >= dMin) break;
  }
  return stop;
}

/** Seconds to reach full speed, the shortest spin before slowing down, and the pause on the hit. */
const ACCEL_S = 0.35;
const MIN_SPIN_S = 0.5;
const HIT_MS = 650;

/**
 * Spin the reel while the recruit goes through; resolves with the recruit once the reel has
 * stopped on the best hero recruited. A failed recruit puts the reel back to its slow slide.
 */
export function spinReel(
  reel: HTMLElement,
  banner: HeroId,
  recruit: Promise<RecruitResult>,
): Promise<RecruitResult> {
  const track = reel.querySelector<HTMLElement>('.rl-track');
  const win = reel.querySelector<HTMLElement>('.rl-win');
  const cards = Array.from(reel.querySelectorAll<HTMLElement>('.rl-card'));
  const n = cards.length / REEL_COPIES;
  if (!track || !win || n < 2 || !Number.isInteger(n)) return recruit;
  const pitch = cards[1]!.offsetLeft - cards[0]!.offsetLeft;
  const cw = cards[0]!.offsetWidth;
  const W = n * pitch;
  // take over from the slow CSS slide where it is, within the first copy of the row
  let x = new DOMMatrixReadOnly(getComputedStyle(track).transform).m41;
  x = (x % W) - (x % W > 0 ? W : 0);
  track.style.animation = 'none';
  track.style.transform = `translateX(${x}px)`;
  reel.classList.add('go');
  const vIdle = pitch / 4;
  const vMax = pitch * 22;
  return new Promise<RecruitResult>((done, fail) => {
    let res: RecruitResult | null = null;
    let failed = false;
    recruit.then(
      (r) => (res = r),
      (e: unknown) => {
        failed = true;
        track.style.animation = '';
        track.style.transform = '';
        track.classList.remove('fast');
        reel.classList.remove('go');
        fail(e);
      },
    );
    const t0 = performance.now();
    let last = t0;
    let stop: (ReelStop & { t1: number }) | null = null;
    const step = (now: number) => {
      if (failed) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = (now - t0) / 1000;
      if (!stop) {
        const v = vIdle + (vMax - vIdle) * Math.min(1, t / ACCEL_S) ** 2;
        x -= v * dt;
        if (x <= -W) x += W;
        track.classList.toggle('fast', v > pitch * 8);
        if (res && t >= MIN_SPIN_S) {
          const j = cards.slice(0, n).findIndex((el) => el.dataset.sel === reelTarget(res!.ids, banner));
          stop = { ...planStop(x, v, Math.max(0, j), n, pitch, cw, win.clientWidth / 2), t1: now };
        }
      }
      if (stop) {
        const s = Math.min(1, (now - stop.t1) / 1000 / stop.T);
        x = stop.x1 - stop.d * (1 - (1 - s) ** 3);
        if (s > 0.45) track.classList.remove('fast');
        if (s >= 1) {
          track.style.transform = `translateX(${x}px)`;
          cards[stop.k]?.classList.add('hit');
          reel.classList.add('land');
          const r = res!;
          setTimeout(() => done(r), HIT_MS);
          return;
        }
      }
      track.style.transform = `translateX(${x}px)`;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
