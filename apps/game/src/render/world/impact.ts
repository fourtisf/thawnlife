/**
 * Visual half of a gather hit and of the tree/coal idle animation (prototype impactGather +
 * updTrees/coal shake). Resource bookkeeping (logs/coal stock, carry, regrow timers, sounds,
 * hit-stop and screen shake) stays in the simulation.
 */
import type { Fx } from './fx';
import type { CoalView, Point, TreeView } from './views';

export interface ImpactResult {
  /** +1 when the target is right of the actor. */
  dir: 1 | -1;
  /** Impact point (prototype `ix, iy`): items fly from (ix, iy - 8). */
  ix: number;
  iy: number;
  /** Tree started falling on this hit. */
  felled: boolean;
}

/**
 * Particles only (impact star, dust, chips, splinters, shaken snow, coal sparkles). Used by the game,
 * whose simulation already applies the sway / notch / fall / shake bookkeeping of a hit.
 * `dir` = +1 when the target is right of the actor; `actor` = swinger position (x, ground y).
 */
export function impactParticles(
  fx: Fx,
  o: Point,
  type: 'tree' | 'coal',
  byChief: boolean,
  dir: number,
  actor: Point,
  near: boolean,
): void {
  if (!near) return;
  const isT = type === 'tree';
  const ix = o.x - dir * 6;
  const iy = o.y - (isT ? 15 : 16);
  const me = byChief;
  const r = (a: number, b: number) => fx.r(a, b);
  fx.add({
    k: 'impact',
    x: ix,
    y: iy,
    vx: 0,
    vy: 0,
    l: me ? 0.22 : 0.16,
    m: me ? 0.22 : 0.16,
    s: me ? 1 : 0.7,
  });
  fx.add({ k: 'dust', x: actor.x + r(-6, 6), y: actor.y, vx: r(-20, 20), vy: -8, l: 0.5, m: 0.5, s: 4 });
  if (isT) {
    for (let k = 0; k < (me ? 8 : 4); k++)
      fx.add({
        k: 'chip',
        x: ix,
        y: iy,
        vx: -dir * r(40, 190),
        vy: -r(60, 200),
        l: r(0.9, 1.4),
        m: 1.4,
        s: r(1.4, 2.8),
        c: k % 3 ? '#e2b77f' : '#a87a4c',
        g: 520,
        r: r(0, 6),
        gy: o.y + r(2, 14),
      });
    for (let k = 0; k < (me ? 3 : 1); k++)
      fx.add({
        k: 'splinter',
        x: ix,
        y: iy,
        vx: -dir * r(60, 150),
        vy: -r(80, 180),
        l: 1.1,
        m: 1.1,
        s: r(1.8, 3),
        g: 520,
        r: r(0, 6),
        gy: o.y + r(4, 12),
      });
    for (let k = 0; k < (me ? 6 : 2); k++)
      fx.add({
        k: 'snowfall',
        x: o.x + r(-30, 30),
        y: o.y - r(70, 125),
        vx: r(-12, 12) + dir * 10,
        vy: r(0, 30),
        l: r(0.8, 1.2),
        m: 1.2,
        s: r(1.5, 3),
        g: 160,
      });
  } else {
    fx.sparkle(ix, iy, me ? 8 : 4, '#ffe2b0');
    for (let k = 0; k < (me ? 7 : 3); k++)
      fx.add({
        k: 'chip',
        x: ix,
        y: iy,
        vx: -dir * r(30, 170),
        vy: -r(50, 190),
        l: r(0.8, 1.2),
        m: 1.2,
        s: r(1.3, 2.6),
        c: k % 2 ? '#2a2d33' : '#6c7480',
        g: 520,
        r: r(0, 6),
        gy: o.y + r(2, 12),
      });
  }
}

/**
 * Particles + visual state of a hit, for tools without a simulation (the game uses
 * `impactParticles`). Call AFTER `logs` / `coal` were decremented for this hit.
 * `actor` is the Chief or survivor swinging; `near` = within earshot of the Chief (prototype `near`).
 */
export function impactVisual(
  fx: Fx,
  target: TreeView | CoalView,
  type: 'tree' | 'coal',
  byChief: boolean,
  actor: Point,
  near: boolean,
): ImpactResult {
  const o = target;
  const dir: 1 | -1 = o.x >= actor.x ? 1 : -1;
  const isT = type === 'tree';
  const ix = o.x - dir * 6;
  const iy = o.y - (isT ? 15 : 16);
  impactParticles(fx, o, type, byChief, dir, actor, near);
  let felled = false;
  if (isT) {
    const t = o as TreeView;
    t.sv = (t.sv || 0) + dir * (byChief ? 0.75 : 0.5);
    t.notch = 4 - t.logs;
    t.notchDir = -dir;
    if (t.logs <= 0) {
      t.fallT = 0.95;
      t.fallDir = dir;
      t.landed = false;
      felled = true;
    }
  } else (o as CoalView).shake = 1;
  return { dir, ix, iy, felled };
}

/** Landing burst of a felled tree (snow puffs + splinters), prototype updTrees. */
export function treeLandParticles(fx: Fx, t: Point & { fallDir: number }): void {
  const d = t.fallDir;
  for (let k = 0; k < 4; k++) fx.puff(t.x + d * (30 + k * 28), t.y - 6, 5, '#f4fbff');
  for (let k = 0; k < 5; k++)
    fx.add({
      k: 'splinter',
      x: t.x + d * fx.r(40, 110),
      y: t.y - 8,
      vx: fx.r(-60, 60),
      vy: -fx.r(80, 200),
      l: 1.2,
      m: 1.2,
      s: fx.r(2, 3.5),
      g: 520,
      r: fx.r(0, 6),
      gy: t.y + fx.r(0, 12),
    });
}

/**
 * Per-frame tree animation: hit shake decay, sway spring, fall + landing, regrow pop.
 * Returns true on the frame a falling tree lands near the Chief (caller adds shake 0.12,
 * hit-stop 0.04 and the "timber" sound, as the prototype does).
 */
export function updateTreeVisual(t: TreeView, dt: number, fx: Fx, near: boolean): boolean {
  if (t.shake > 0) t.shake = Math.max(0, t.shake - dt * 3);
  if (t.sv || t.sa) {
    t.sv += (-120 * (t.sa || 0) - 6.5 * t.sv) * dt;
    t.sa = (t.sa || 0) + t.sv * dt;
    if (Math.abs(t.sa) < 0.0006 && Math.abs(t.sv) < 0.003) {
      t.sa = 0;
      t.sv = 0;
    }
  }
  let landedNow = false;
  if (t.fallT > 0) {
    t.fallT -= dt;
    if (!t.landed && t.fallT <= 0.16) {
      t.landed = true;
      if (near) {
        treeLandParticles(fx, t);
        landedNow = true;
      }
    }
  }
  if (t.pop < 1) t.pop = Math.min(1, t.pop + dt * 2);
  return landedNow;
}

/** Coal rock hit shake decay. */
export function updateCoalVisual(c: CoalView, dt: number): void {
  if (c.shake > 0) c.shake = Math.max(0, c.shake - dt * 3);
}

/** Visual reset when a stump regrows (prototype: logs=4 is sim; pop=0, notch=0 are visual). */
export function regrowTreeVisual(t: TreeView): void {
  t.pop = 0;
  t.notch = 0;
}
