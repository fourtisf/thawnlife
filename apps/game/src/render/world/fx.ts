/**
 * Cosmetic particle + ambient FX (prototype FX section, updFx, updAmbient, drawParticles).
 * Nothing here affects gameplay; it runs on the client only.
 */
import { clamp } from '@thawline/shared';
import { TAU, type Surface } from '../ctx';
import type { MarchOrder } from '../../sim/presenter';
import type { Corpse, Fly, PylonPipe, Ring, Zap } from './views';

export type ParticleKind =
  | 'puff'
  | 'chip'
  | 'ember'
  | 'spark'
  | 'shard'
  | 'steam'
  | 'frost'
  | 'splinter'
  | 'snowfall'
  | 'impact'
  | 'dust'
  | 'snowkick'
  | 'smoke'
  | 'glow'
  | 'mist';

export interface Particle {
  k: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Life left and max life, seconds. */
  l: number;
  m: number;
  /** Size (radius / length / impact scale). */
  s: number;
  /** Colour: CSS colour, or "r,g,b" for `glow`. */
  c?: string;
  /** Gravity px/s². */
  g?: number;
  /** Rotation. */
  r?: number;
  /** Ground line to bounce on. */
  gy?: number;
}

/** One soldier of a march on the map (see `MarchOrder`). */
export interface Marcher {
  k: string;
  tier: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Time since setting off (s); negative while waiting for their turn in the column. */
  t: number;
  /** Seconds on the road, then standing (cheering) at the end. */
  walk: number;
  hold: number;
  /** Walking into a building (vanishes there) rather than out of it. */
  inward: boolean;
  ph: number;
}

/** Walking pace of a marching soldier (world units/s). */
const MARCH_SPEED = 42;
/** Fading in at a door, or out of it (s). */
export const MARCH_FADE = 0.35;

export interface Footprint {
  x: number;
  y: number;
  a: number;
  t: number;
  cold: boolean;
}
export interface TimedSpot {
  x: number;
  y: number;
  t: number;
}
export interface Bird {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ph: number;
  h: number;
}
export interface FloatText {
  x: number;
  y: number;
  txt: string;
  col: string;
  l: number;
  m: number;
  big: boolean;
}

export interface FlyOptions {
  dur?: number;
  h?: number;
  to?: Fly['to'];
  done?: Fly['done'];
}

export interface AmbientWorker {
  x: number;
  y: number;
  mv: boolean;
  sick: boolean;
  flip: boolean;
}

/** Game state the ambient FX look at (prototype updAmbient + the furnace ember line of updFx). */
export interface AmbientEnv {
  camX: number;
  camY: number;
  /** Visible world size (VW/Z, VH/Z). */
  viewW: number;
  viewH: number;
  isWarm(x: number, y: number): boolean;
  near(x: number, y: number): boolean;
  workers: readonly AmbientWorker[];
  fuel: number;
  overdrive: number;
  stormIntensity: number;
  storm: boolean;
  night: number;
  started: boolean;
  furnaceX: number;
  furnaceY: number;
  furnaceLvl: number;
  pylons: readonly PylonPipe[];
}

export const PARTICLE_CAP = 1500;
const FOOTPRINT_CAP = 240;
const MELT_CAP = 500;

export class Fx {
  readonly parts: Particle[] = [];
  readonly foots: Footprint[] = [];
  readonly melts: TimedSpot[] = [];
  readonly ripples: TimedSpot[] = [];
  readonly glints: TimedSpot[] = [];
  readonly birds: Bird[] = [];
  readonly rings: Ring[] = [];
  readonly flies: Fly[] = [];
  readonly floats: FloatText[] = [];
  readonly zaps: Zap[] = [];
  readonly corpses: Corpse[] = [];
  readonly marchers: Marcher[] = [];
  private pulseT = 0;
  private birdT = 6;

  constructor(readonly rand: () => number = Math.random) {}

  /** Uniform in [a, b). */
  r(a: number, b: number): number {
    return a + this.rand() * (b - a);
  }
  /** Integer in [a, b]. */
  ri(a: number, b: number): number {
    return Math.floor(a + this.rand() * (b - a + 1));
  }

  add(p: Particle): void {
    this.parts.push(p);
  }

  puff(x: number, y: number, n: number, col = '#eef6ff'): void {
    for (let i = 0; i < n; i++) {
      const a = this.r(0, TAU);
      const s = this.r(30, 110);
      this.add({
        k: 'puff',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s * 0.6 - 20,
        l: this.r(0.5, 0.9),
        m: 0.9,
        s: this.r(4, 10),
        c: col,
      });
    }
  }

  chips(x: number, y: number, col: string, n = 5): void {
    for (let i = 0; i < n; i++) {
      const a = this.r(-Math.PI, 0);
      const s = this.r(60, 160);
      this.add({
        k: 'chip',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        l: this.r(0.35, 0.6),
        m: 0.6,
        s: this.r(1.5, 3),
        c: col,
        g: 420,
        r: this.r(0, 6),
      });
    }
  }

  embers(x: number, y: number, n: number, spd = 160): void {
    for (let i = 0; i < n; i++) {
      const a = this.r(0, TAU);
      const s = this.r(30, spd);
      this.add({
        k: 'ember',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s * 0.7 - 60,
        l: this.r(0.5, 1.1),
        m: 1.1,
        s: this.r(1.5, 3),
        g: -20,
      });
    }
  }

  sparkle(x: number, y: number, n: number, c = '#fff4dc'): void {
    for (let i = 0; i < n; i++) {
      const a = this.r(0, TAU);
      const s = this.r(60, 200);
      this.add({
        k: 'spark',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        l: this.r(0.25, 0.5),
        m: 0.5,
        s: this.r(1.5, 2.8),
        c,
        g: 200,
      });
    }
  }

  shards(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = this.r(-Math.PI, 0);
      const s = this.r(80, 220);
      this.add({
        k: 'shard',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        l: this.r(0.5, 0.9),
        m: 0.9,
        s: this.r(3, 6),
        g: 500,
        r: this.r(0, 6),
      });
    }
  }

  /** Floating world text (drawn by the label layer). */
  float(x: number, y: number, txt: string, col = '#fff', big = false): void {
    this.floats.push({ x, y, txt, col, l: 1.2, m: 1.2, big });
  }

  /** An item arcing through the world (prototype `fly`). */
  fly(type: string, x0: number, y0: number, x1: number, y1: number, o: FlyOptions = {}): void {
    this.flies.push({
      type,
      x0,
      y0,
      x1,
      y1,
      t: 0,
      dur: o.dur || 0.4,
      h: o.h || 50,
      to: o.to ?? null,
      done: o.done ?? null,
    });
  }

  ring(r: Omit<Ring, 't'>): void {
    this.rings.push({ ...r, t: 0 });
  }

  /** Chief / worker footprint (prototype keeps the newest 240). */
  footprint(x: number, y: number, a: number, t: number, cold: boolean): void {
    this.foots.push({ x, y, a, t, cold });
    if (this.foots.length > FOOTPRINT_CAP) this.foots.shift();
  }

  /** Step kick-up under the Chief's feet (prototype updPlayer). */
  stepKick(x: number, y: number, warm: boolean): void {
    this.add({
      k: warm ? 'dust' : 'snowkick',
      x: x + this.r(-5, 5),
      y,
      vx: this.r(-15, 15),
      vy: this.r(-16, -4),
      l: 0.6,
      m: 0.6,
      s: this.r(2.5, 4.5),
    });
  }

  /** A cell thawed on screen (prototype updThaw): melt glow + 40% chance of steam. */
  thawCell(x: number, y: number): void {
    if (this.melts.length < MELT_CAP) this.melts.push({ x: x + this.r(-6, 6), y: y + this.r(-6, 6), t: 0.9 });
    if (this.rand() < 0.4)
      this.add({
        k: 'steam',
        x: x + this.r(-8, 8),
        y: y + this.r(-8, 8),
        vx: this.r(-6, 6),
        vy: this.r(-26, -12),
        l: this.r(0.8, 1.4),
        m: 1.4,
        s: this.r(5, 10),
      });
  }

  /** A cell refroze on screen (prototype updThaw): 30% chance of frost motes. */
  freezeCell(x: number, y: number): void {
    if (this.rand() < 0.3)
      this.add({
        k: 'frost',
        x: x + this.r(-8, 8),
        y: y + this.r(-8, 8),
        vx: this.r(-10, 10),
        vy: this.r(-10, 4),
        l: 0.7,
        m: 0.7,
        s: this.r(1.5, 3),
      });
  }

  /** Furnace chimney smoke (prototype updEconomy). `hx,hy` = furnace position. */
  chimneySmoke(hx: number, hy: number, stormIntensity: number): void {
    this.add({
      k: 'smoke',
      x: hx + 36 + this.r(-4, 4),
      y: hy - 236,
      vx: this.r(10, 30) + stormIntensity * 90,
      vy: this.r(-40, -24),
      l: this.r(2.2, 3.4),
      m: 3.4,
      s: this.r(8, 14),
    });
  }

  /** Bolt trail glow (prototype updBolts). `col` = "r,g,b". */
  boltTrail(x: number, y: number, col: string): void {
    this.add({ k: 'glow', x, y, vx: this.r(-10, 10), vy: this.r(-10, 10), l: 0.25, m: 0.25, s: 2.6, c: col });
  }

  /** Wraith mist (prototype updEnemies). */
  mist(x: number, y: number): void {
    this.add({
      k: 'mist',
      x: x + this.r(-12, 12),
      y: y - this.r(4, 30),
      vx: this.r(-8, 8),
      vy: this.r(-10, 4),
      l: 0.8,
      m: 0.8,
      s: this.r(4, 8),
    });
  }

  /** Lightning zap (Kaia). */
  zap(x: number, y: number): void {
    this.zaps.push({ x, y, l: 0.4 });
  }

  /** A column of soldiers, two abreast: more troops, a longer column (3–8). */
  march(o: MarchOrder): void {
    const n = Math.max(3, Math.min(8, Math.round(Math.sqrt(Math.max(1, o.n)) * 0.9)));
    const d = Math.max(1, Math.hypot(o.x1 - o.x0, o.y1 - o.y0));
    // across the road, for the second file
    const px = -(o.y1 - o.y0) / d;
    const py = (o.x1 - o.x0) / d;
    const ux = (o.x1 - o.x0) / d;
    const uy = (o.y1 - o.y0) / d;
    for (let i = 0; i < n; i++) {
      const file = (i % 2) * 2 - 1;
      const row = Math.floor(i / 2);
      const side = file * (o.k === 'lance' ? 11 : 8);
      // going out, the column forms up in rows at the end; going in, it follows one road
      const back = o.mode === 'out' ? row * (o.k === 'lance' ? 26 : 16) : 0;
      this.marchers.push({
        k: o.k,
        tier: o.tier,
        ax: o.x0 + px * side,
        ay: o.y0 + py * side,
        bx: o.x1 + px * side - ux * back,
        by: o.y1 + py * side - uy * back,
        t: -(row * (o.k === 'lance' ? 0.7 : 0.5) + (i % 2) * 0.12),
        walk: Math.max(0.6, (d - back) / MARCH_SPEED),
        hold: o.mode === 'out' ? 2.6 : 0,
        inward: o.mode === 'in',
        ph: this.r(0, TAU),
      });
    }
  }

  corpse(x: number, y: number, kind: Corpse['kind'], raid: boolean, flip: boolean): void {
    this.corpses.push({ x, y, kind, raid, flip, t: 0, sh: false });
  }

  /** Particle physics + timed lists (prototype updFx, minus updAmbient). */
  update(dt: number): void {
    const parts = this.parts;
    let n = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]!;
      p.l -= dt;
      if (p.l <= 0) continue;
      if (p.g) p.vy += p.g * dt;
      if (p.k === 'puff' || p.k === 'dust' || p.k === 'snowkick' || p.k === 'frost') {
        p.vx *= Math.pow(0.1, dt);
        p.vy *= Math.pow(0.2, dt);
      }
      if (p.k === 'chip' || p.k === 'shard' || p.k === 'splinter')
        p.r = (p.r ?? 0) + dt * (p.vy === 0 ? 0 : 12);
      if (p.gy != null && p.y > p.gy && p.vy > 0) {
        p.y = p.gy;
        p.vy *= -0.32;
        p.vx *= 0.5;
        if (Math.abs(p.vy) < 26) {
          p.vy = 0;
          p.g = 0;
          p.vx *= 0.6;
        }
      }
      if (p.k === 'steam') p.s += dt * 8;
      if (p.k === 'smoke') p.s += dt * 10;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      parts[n++] = p;
    }
    parts.length = n;
    if (parts.length > PARTICLE_CAP) parts.splice(0, parts.length - PARTICLE_CAP);

    for (let i = this.flies.length - 1; i >= 0; i--) {
      const f = this.flies[i]!;
      f.t += dt / f.dur;
      if (f.to) {
        const p = f.to();
        f.x1 = p.x;
        f.y1 = p.y;
      }
      if (f.t >= 1) {
        this.flies.splice(i, 1);
        f.done?.();
      }
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]!;
      f.l -= dt;
      f.y -= 30 * dt;
      if (f.l <= 0) this.floats.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.t += dt / r.dur;
      if (r.t >= 1) this.rings.splice(i, 1);
    }
    for (let i = this.zaps.length - 1; i >= 0; i--) {
      const z = this.zaps[i]!;
      z.l -= dt;
      if (z.l <= 0) this.zaps.splice(i, 1);
    }
  }

  /** Footprints, melts, glints, ripples, corpses, furnace pulse, chimney embers, birds (prototype updAmbient). */
  updateAmbient(dt: number, env: AmbientEnv): void {
    const decay = (list: { t: number }[]) => {
      for (let i = list.length - 1; i >= 0; i--) {
        list[i]!.t -= dt;
        if (list[i]!.t <= 0) list.splice(i, 1);
      }
    };
    decay(this.foots);
    decay(this.melts);
    decay(this.glints);
    decay(this.ripples);
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i]!;
      c.t += dt;
      if (c.t > 0.5 && !c.sh) {
        c.sh = true;
        this.shards(c.x, c.y - 12, c.kind === 'wraith' ? 12 : 8);
      }
      if (c.t > 0.9) this.corpses.splice(i, 1);
    }
    for (let i = this.marchers.length - 1; i >= 0; i--) {
      const m = this.marchers[i]!;
      m.t += dt;
      if (m.t > m.walk + m.hold + MARCH_FADE) this.marchers.splice(i, 1);
    }
    const hw = env.viewW / 2;
    const hh = env.viewH / 2;
    const vx = env.camX + this.r(-hw, hw);
    const vy = env.camY + this.r(-hh, hh);
    if (this.rand() < dt * 9 && this.glints.length < 30 && !env.isWarm(vx, vy))
      this.glints.push({ x: vx, y: vy, t: 0.8 });
    const rx = env.camX + this.r(-hw, hw);
    const ry = env.camY + this.r(-hh, hh);
    if (this.rand() < dt * 7 && this.ripples.length < 24 && env.isWarm(rx, ry))
      this.ripples.push({ x: rx, y: ry, t: 1.2 });
    for (const w of env.workers)
      if (w.mv && !w.sick && this.rand() < dt * 5)
        this.footprint(w.x + this.r(-3, 3), w.y, w.flip ? Math.PI : 0, 5, !env.isWarm(w.x, w.y));

    this.pulseT -= dt;
    if (this.pulseT <= 0 && env.started) {
      this.pulseT = 1.7;
      if (env.fuel > 0)
        this.ring({
          x: env.furnaceX,
          y: env.furnaceY - 8,
          r0: 70,
          r1: 150 + env.furnaceLvl * 12,
          dur: 1.7,
          c: '255,175,95',
          w: 3,
          a: 0.35,
        });
      for (const b of env.pylons)
        if (b.built && b.buf > 0 && env.near(b.x, b.y))
          this.ring({ x: b.x, y: b.y - 6, r0: 20, r1: 110, dur: 1.5, c: '255,170,90', w: 2.5, a: 0.3 });
    }
    if (env.fuel > 0 && this.rand() < dt * (env.overdrive > 0 ? 10 : 3))
      this.add({
        k: 'ember',
        x: env.furnaceX + 36 + this.r(-6, 6),
        y: env.furnaceY - 238,
        vx: this.r(-20, 20) + env.stormIntensity * 60,
        vy: this.r(-90, -50),
        l: this.r(0.6, 1.2),
        m: 1.2,
        s: this.r(1.2, 2.2),
        g: -10,
      });
    // prototype updFx: embers rising out of the firebox
    if (env.fuel > 0 && this.rand() < dt * 10)
      this.embers(env.furnaceX + this.r(-20, 20), env.furnaceY - 70, 1, 60);

    this.birdT -= dt;
    if (this.birdT <= 0) {
      this.birdT = this.r(16, 30);
      if (env.night < 0.45 && !env.storm) {
        const dir = this.rand() < 0.5 ? 1 : -1;
        const y0 = env.camY + this.r(-env.viewH / 3, env.viewH / 3);
        const x0 = env.camX - dir * (hw + 80);
        const n = this.ri(3, 6);
        const bvy = this.r(-18, 18);
        for (let k = 0; k < n; k++)
          this.birds.push({
            x: x0 - dir * k * 26,
            y: y0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 16,
            vx: dir * this.r(115, 135),
            vy: bvy,
            ph: this.r(0, 6),
            h: this.r(70, 110),
          });
      }
    }
    for (let i = this.birds.length - 1; i >= 0; i--) {
      const b = this.birds[i]!;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.ph += dt;
      if (Math.abs(b.x - env.camX) > env.viewW + 300) this.birds.splice(i, 1);
    }
  }
}

/** Prototype drawParticles: normal-blended kinds first, then the additive pass. */
export function drawParticles(
  g: Surface,
  parts: readonly Particle[],
  vis: (x: number, y: number, m: number) => boolean,
): void {
  for (const p of parts) {
    if (!vis(p.x, p.y, 40)) continue;
    const a = clamp(p.l / p.m, 0, 1);
    switch (p.k) {
      case 'dust':
        g.globalAlpha = a * 0.4;
        g.fillStyle = '#8a7a66';
        g.beginPath();
        g.arc(p.x, p.y, p.s * (1.4 - a * 0.4), 0, TAU);
        g.fill();
        break;
      case 'splinter':
        g.globalAlpha = Math.min(1, a * 2);
        g.fillStyle = '#e8c18e';
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.r ?? 0);
        g.fillRect(-p.s * 2, -0.9, p.s * 4, 1.8);
        g.fillStyle = '#a87a4c';
        g.fillRect(-p.s * 2, 0.3, p.s * 4, 0.6);
        g.restore();
        break;
      case 'snowfall':
        g.globalAlpha = a;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(p.x, p.y, p.s, 0, TAU);
        g.fill();
        break;
      case 'mist':
        g.globalAlpha = a * 0.35;
        g.fillStyle = '#dff4ff';
        g.beginPath();
        g.arc(p.x, p.y, p.s * (1.6 - a * 0.6), 0, TAU);
        g.fill();
        break;
      case 'snowkick':
      case 'frost':
        g.globalAlpha = a * 0.85;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(p.x, p.y, p.s * (1.3 - a * 0.3), 0, TAU);
        g.fill();
        break;
      case 'puff':
        g.globalAlpha = a * 0.65;
        g.fillStyle = p.c ?? '#eef6ff';
        g.beginPath();
        g.arc(p.x, p.y, p.s * (1.6 - a * 0.6), 0, TAU);
        g.fill();
        break;
      case 'steam':
        g.globalAlpha = a * 0.35;
        g.fillStyle = '#f4fbff';
        g.beginPath();
        g.arc(p.x, p.y, p.s, 0, TAU);
        g.fill();
        break;
      case 'smoke':
        g.globalAlpha = a * 0.32;
        g.fillStyle = '#5d6672';
        g.beginPath();
        g.arc(p.x, p.y, p.s, 0, TAU);
        g.fill();
        break;
      case 'chip':
        g.globalAlpha = Math.min(1, a * 2);
        g.fillStyle = p.c ?? '#e2b77f';
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.r ?? 0);
        g.fillRect(-p.s, -p.s / 2, p.s * 2, p.s);
        g.restore();
        break;
      case 'shard':
        g.globalAlpha = a;
        g.fillStyle = 'rgba(215,242,255,0.95)';
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.r ?? 0);
        g.beginPath();
        g.moveTo(0, -p.s);
        g.lineTo(p.s * 0.5, 0);
        g.lineTo(0, p.s);
        g.lineTo(-p.s * 0.5, 0);
        g.closePath();
        g.fill();
        g.restore();
        break;
      default:
        break;
    }
  }
  g.globalCompositeOperation = 'lighter';
  for (const p of parts) {
    if (!vis(p.x, p.y, 40)) continue;
    const a = clamp(p.l / p.m, 0, 1);
    if (p.k === 'impact') {
      const q = 1 - a;
      g.globalAlpha = a;
      g.strokeStyle = '#fffbe8';
      g.lineWidth = (2.6 * a + 0.6) * p.s;
      for (let k = 0; k < 7; k++) {
        const an = (k / 7) * TAU + 0.35;
        g.beginPath();
        g.moveTo(p.x + Math.cos(an) * 4 * p.s, p.y + Math.sin(an) * 4 * p.s);
        g.lineTo(p.x + Math.cos(an) * (8 + 20 * q) * p.s, p.y + Math.sin(an) * (8 + 20 * q) * 0.75 * p.s);
        g.stroke();
      }
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(p.x, p.y, 6 * a * p.s, 0, TAU);
      g.fill();
    } else if (p.k === 'ember') {
      g.globalAlpha = a;
      g.fillStyle = a > 0.5 ? '#ffd28a' : '#ff7a3a';
      g.beginPath();
      g.arc(p.x, p.y, p.s, 0, TAU);
      g.fill();
    } else if (p.k === 'spark') {
      g.globalAlpha = a;
      g.strokeStyle = p.c ?? '#fff4dc';
      g.lineWidth = p.s;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      g.stroke();
    } else if (p.k === 'glow') {
      g.globalAlpha = a * 0.8;
      g.fillStyle = `rgb(${p.c || '255,200,140'})`;
      g.beginPath();
      g.arc(p.x, p.y, p.s, 0, TAU);
      g.fill();
    }
  }
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
}
