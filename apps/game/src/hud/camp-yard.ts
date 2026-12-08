/**
 * The War Camp's yard: a small animated scene at the top of the camp sheet. The selected troops
 * drill in front of the camp (a Shieldwall soldier steps up and stabs the straw dummy, a
 * crossbowman shoots it, a lancer rides at it); while a batch trains, the recruits march in a
 * column through the camp gate; right after a batch finishes, the new troops cheer. Purely
 * visual: painters in `render/painters/fighters.ts`.
 */
import {
  clamp01,
  drawBanner,
  drawTroop,
  ease,
  shade,
  troopKit,
  type Kit,
  type Pose,
} from '../render/painters/fighters';
import { FrameCap } from '../render/adaptive';

const TAU = Math.PI * 2;

export interface YardScene {
  /** The troops drilling in the yard (the selected type and tier). */
  k: string;
  tier: number;
  /** Recruits marching into the camp: the batch in training. */
  march: { k: string; tier: number } | null;
  /** The batch just finished: the troops cheer for this many seconds (0: they drill). */
  cheer: number;
}

interface Walker {
  x: number;
  lane: number;
  ph: number;
}

interface Bolt {
  /** The dummy it flies at. */
  d: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  col: string;
}

/** Out to the dummy, strike, back. */
const dash = (p: number): number => (p < 0.4 ? ease(p / 0.4) : p < 0.6 ? 1 : 1 - ease((p - 0.6) / 0.4));

export class CampYard {
  private readonly g: CanvasRenderingContext2D | null;
  private readonly kit: Kit;
  private readonly marchKit: Kit | null;
  private readonly pose: Pose = { t: 0, p: -1, walk: false, cheer: false, ph: 0 };
  private bg: HTMLCanvasElement | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private s = 1;
  private time = 0;
  private last = 0;
  private raf = 0;
  private stopped = false;
  private walkers: Walker[] = [];
  private spawn = 0;
  private lane = 0;
  /** Which soldier drills now (-1: none) and how far into it. */
  private who = -1;
  private dt = 0;
  private wait = 0.5;
  private turn = 0;
  private bolts: Bolt[] = [];
  private bits: Bit[] = [];
  private wobble = [0, 0];
  private seed = 11;

  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly scene: YardScene,
  ) {
    this.g = cv.getContext('2d');
    this.kit = troopKit(scene.k);
    this.marchKit = scene.march ? troopKit(scene.march.k) : null;
    if (this.g) this.raf = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  /** At most 60 frames a second, also on 90–144 Hz screens. */
  private readonly cap = new FrameCap(60);

  private readonly frame = (now: number): void => {
    if (this.stopped || !this.cv.isConnected) {
      this.stopped = true;
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
    if (!this.cap.ready(now)) return;
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    this.fit();
    if (!this.w || !this.h) return;
    this.update(dt);
    this.draw();
  };

  private fit(): void {
    const w = Math.round(this.cv.clientWidth);
    const h = Math.round(this.cv.clientHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    if (!w || !h) return;
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
    this.s = Math.min(1.2, Math.max(0.6, Math.min(h / 155, w / 420)));
    this.bg = this.paintBg();
    if (this.scene.march && !this.walkers.length) {
      // the column is already on its way when the sheet opens
      const gap = this.gap();
      for (let x = this.gateX() - gap * 0.5, i = 0; x > -0.06 * w; x -= gap, i++)
        this.walkers.push({ x, lane: i % 2, ph: this.rand() * TAU });
    }
  }

  // ---------------------------------------------------------------- layout

  private ground(): number {
    return this.h * 0.62;
  }
  private gateX(): number {
    return this.w * 0.8;
  }
  private speed(): number {
    return Math.max(42, this.w * 0.11);
  }
  /** Room between two recruits of the column (so a narrow yard is not crowded). */
  private gap(): number {
    return Math.max(48 * this.s, this.w * 0.085);
  }
  /** The drill line: soldiers' feet, facing the dummies on the left. */
  private squad(): { x: number; y: number }[] {
    // while a batch trains, the yard belongs to the column marching in
    if (this.scene.march) return [];
    const n = this.scene.k === 'lance' ? 2 : 3;
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < n; i++)
      out.push({
        x: this.w * (0.36 + i * (this.scene.k === 'lance' ? 0.15 : 0.1)),
        y: this.h * (0.9 - (i % 2) * 0.05),
      });
    return out;
  }
  private dummy(i: number): { x: number; y: number } {
    return { x: this.w * (0.08 + i * 0.1), y: this.h * (0.84 + (i % 2) * 0.05) };
  }
  private figScale(k: string): number {
    return this.s * (k === 'lance' ? 0.82 : 0.95);
  }

  // ---------------------------------------------------------------- simulation

  private update(dt: number): void {
    this.time += dt;
    const { w } = this;
    // the column into the camp
    if (this.scene.march) {
      this.spawn -= dt;
      if (this.spawn <= 0) {
        this.spawn = this.gap() / this.speed();
        this.walkers.push({ x: -0.06 * w, lane: this.lane, ph: this.rand() * TAU });
        this.lane = 1 - this.lane;
      }
      for (const m of this.walkers) m.x += this.speed() * dt;
      this.walkers = this.walkers.filter((m) => m.x < this.gateX() + 4);
    }
    // the drill (not while cheering)
    const cheering = this.time < this.scene.cheer;
    if (this.who < 0 && !cheering) {
      this.wait -= dt;
      if (this.wait <= 0) {
        const n = this.squad().length;
        this.who = n ? this.turn++ % n : -1;
        this.wait = 0.5;
        this.dt = 0;
      }
    } else if (this.who >= 0) {
      const was = this.dt;
      this.dt += dt;
      const dur = this.drillDur();
      const hitAt = this.scene.k === 'bow' ? 0.3 : 0.5;
      if (was / dur < hitAt && this.dt / dur >= hitAt) this.strike();
      if (this.dt >= dur) {
        this.who = -1;
        this.wait = 0.5 + this.rand() * 0.5;
      }
    }
    for (let i = 0; i < 2; i++) this.wobble[i] = Math.max(0, this.wobble[i]! - dt);
    for (const b of this.bolts) b.t += dt;
    for (const b of this.bolts.filter((b) => b.t >= b.dur)) this.hitDummy(b.d, b.x1, b.y1);
    this.bolts = this.bolts.filter((b) => b.t < b.dur);
    for (const p of this.bits) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
    }
    this.bits = this.bits.filter((p) => p.t < 0.7);
    const line = this.squad();
    if (cheering && line.length && this.rand() < dt * 14) {
      const at = line[Math.floor(this.rand() * line.length)]!;
      this.bits.push({
        x: at.x + (this.rand() - 0.5) * 30 * this.s,
        y: at.y - 70 * this.s,
        vx: (this.rand() - 0.5) * 40,
        vy: -30 - this.rand() * 40,
        t: 0,
        col: this.rand() < 0.5 ? '#ffd27a' : '#fff3c4',
      });
    }
  }

  private drillDur(): number {
    return this.scene.k === 'lance' ? 1.3 : this.scene.k === 'bow' ? 0.8 : 0.9;
  }

  private strike(): void {
    const i = this.who;
    if (i < 0) return;
    const d = this.dummy(i % 2);
    if (this.scene.k === 'bow') {
      const at = this.squad()[i]!;
      const k = this.figScale('bow');
      this.bolts.push({
        d: i % 2,
        x0: at.x - 18 * k,
        y0: at.y - 34 * k,
        x1: d.x + 4 * this.s,
        y1: d.y - 30 * this.s,
        t: 0,
        dur: 0.22,
      });
    } else this.hitDummy(i % 2, d.x + 6 * this.s, d.y - 28 * this.s);
  }

  private hitDummy(i: number, x: number, y: number): void {
    this.wobble[i] = 0.5;
    for (let k = 0; k < 6; k++)
      this.bits.push({
        x,
        y,
        vx: -20 - this.rand() * 50,
        vy: -30 - this.rand() * 40,
        t: 0,
        col: this.rand() < 0.5 ? '#e6c46a' : '#c9a24a',
      });
  }

  // ---------------------------------------------------------------- painting

  private paintBg(): HTMLCanvasElement | null {
    const { w, h, dpr, s } = this;
    const c = document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    if (!g) return null;
    g.scale(dpr, dpr);
    const gy = this.ground();
    const sky = g.createLinearGradient(0, 0, 0, gy);
    sky.addColorStop(0, '#0b1830');
    sky.addColorStop(1, '#2a4566');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.65)';
    for (let k = 0; k < Math.round(w / 14); k++) {
      g.beginPath();
      g.arc((k * 97.3) % w, (k * 41.7) % (gy * 0.6), (k % 3) * 0.3 + 0.4, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#21395a';
    g.beginPath();
    g.moveTo(0, gy);
    for (let x = 0, k = 0; x <= w + 60; x += w * 0.09, k++)
      g.lineTo(x, gy - h * (0.16 + ((k * 37) % 9) / 60));
    g.lineTo(w, gy);
    g.closePath();
    g.fill();
    // the snow
    const sn = g.createLinearGradient(0, gy, 0, h);
    sn.addColorStop(0, '#a9c0d6');
    sn.addColorStop(0.4, '#d3e2ef');
    sn.addColorStop(1, '#eef5fb');
    g.fillStyle = sn;
    g.fillRect(0, gy, w, h - gy);
    g.fillStyle = 'rgba(110,135,165,0.18)';
    g.beginPath();
    g.ellipse(w * 0.42, h * 0.82, w * 0.36, h * 0.12, 0, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(110,140,170,0.25)';
    g.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      const y = gy + (h - gy) * (0.2 + k * 0.22);
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 24) g.lineTo(x, y + Math.sin(x * 0.03 + k) * 2);
      g.stroke();
    }
    // tents behind the wall
    const wx = w * 0.66;
    for (const [x, sz, col] of [
      [w * 0.72, 0.2, '#7a5236'],
      [w * 0.9, 0.24, '#6b4630'],
    ] as const) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(x - h * sz, gy - h * 0.02);
      g.lineTo(x, gy - h * (sz + 0.17));
      g.lineTo(x + h * sz, gy - h * 0.02);
      g.closePath();
      g.fill();
      g.fillStyle = shade(col, -0.35);
      g.beginPath();
      g.moveTo(x, gy - h * (sz + 0.17));
      g.lineTo(x + h * sz, gy - h * 0.02);
      g.lineTo(x + h * sz * 0.3, gy - h * 0.02);
      g.closePath();
      g.fill();
    }
    // the palisade with its gate
    const gx = this.gateX();
    const gw = Math.max(26, w * 0.075);
    const top = gy - h * 0.2;
    for (let x = wx; x < w + 8; x += 8 * s) {
      if (x > gx - gw / 2 - 4 * s && x < gx + gw / 2) continue;
      const ty = top - ((x * 7) % 5) * 0.6;
      g.fillStyle = '#5a3d27';
      g.beginPath();
      g.moveTo(x, gy + 3);
      g.lineTo(x, ty + 4 * s);
      g.lineTo(x + 3.5 * s, ty);
      g.lineTo(x + 7 * s, ty + 4 * s);
      g.lineTo(x + 7 * s, gy + 3);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(x + 5 * s, ty + 4 * s, 2 * s, gy + 3 - ty - 4 * s);
    }
    g.fillStyle = '#3e2a1a';
    g.fillRect(wx, gy - h * 0.09, w - wx, 3 * s);
    // the gate: an opening with warm light, doors swung open, a beam over it
    const gl = g.createLinearGradient(0, top, 0, gy);
    gl.addColorStop(0, '#2a1a10');
    gl.addColorStop(1, '#6a4020');
    g.fillStyle = gl;
    g.fillRect(gx - gw / 2, top + 6 * s, gw, gy - top - 3 * s);
    g.fillStyle = '#4a321f';
    g.fillRect(gx - gw / 2 - 8 * s, top - 2 * s, gw + 16 * s, 7 * s);
    for (const sd of [-1, 1]) {
      g.fillStyle = '#6b4a2b';
      g.beginPath();
      g.moveTo(gx + (sd * gw) / 2, top + 6 * s);
      g.lineTo(gx + (sd * gw) / 2 + sd * 10 * s, top + 10 * s);
      g.lineTo(gx + (sd * gw) / 2 + sd * 10 * s, gy + 4 * s);
      g.lineTo(gx + (sd * gw) / 2, gy + 2 * s);
      g.closePath();
      g.fill();
    }
    return c;
  }

  private draw(): void {
    const g = this.g!;
    const { w, h, dpr, s } = this;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (this.bg) g.drawImage(this.bg, 0, 0, w, h);
    const gy = this.ground();
    const gx = this.gateX();
    const gw = Math.max(26, w * 0.075);
    // torches either side of the gate
    for (const sd of [-1, 1]) {
      const x = gx + sd * (gw / 2 + 12 * s);
      const y = gy - h * 0.2;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.5 + Math.sin(this.time * 9 + sd) * 0.12;
      const gl = g.createRadialGradient(x, y, 0, x, y, 26 * s);
      gl.addColorStop(0, 'rgba(255,190,110,0.8)');
      gl.addColorStop(1, 'rgba(255,140,60,0)');
      g.fillStyle = gl;
      g.fillRect(x - 26 * s, y - 26 * s, 52 * s, 52 * s);
      g.restore();
      g.fillStyle = '#4a321f';
      g.fillRect(x - 1.2 * s, y, 2.4 * s, 14 * s);
      g.fillStyle = '#ffcf6a';
      g.beginPath();
      g.ellipse(x, y - 2 * s, 2.6 * s, (4.5 + Math.sin(this.time * 14 + sd) * 1.2) * s, 0, 0, TAU);
      g.fill();
    }
    // the camp banner in the troops' colour
    g.save();
    g.translate(w * 0.93, gy - h * 0.08);
    g.scale(0.9 * s, 0.9 * s);
    drawBanner(g, this.kit, this.scene.k, this.time, 0);
    g.restore();
    // the column marching in, two abreast, fading into the gate
    if (this.scene.march && this.marchKit) {
      const mk = this.scene.march.k;
      const k = this.figScale(mk) * 0.8;
      const list = [...this.walkers].sort((a, b) => a.lane - b.lane);
      for (const m of list) {
        const near = clamp01((m.x - (gx - w * 0.1)) / (w * 0.1));
        const y = gy + h * (0.06 + m.lane * 0.07) - near * h * (0.03 + m.lane * 0.07);
        g.save();
        g.translate(m.x, y);
        g.globalAlpha = 1 - ease(near) * 0.95;
        g.scale(k * (1 - near * 0.15), k * (1 - near * 0.15));
        drawTroop(g, mk, this.marchKit, this.scene.march.tier, this.setPose(-1, true, false, m.ph));
        g.restore();
      }
    }
    // the straw dummies
    for (let i = 0; i < 2; i++) this.drawDummy(g, i);
    // the drill line, facing the dummies
    const k = this.figScale(this.scene.k);
    this.squad().forEach((at, i) => {
      const drilling = i === this.who;
      const p = drilling ? clamp01(this.dt / this.drillDur()) : -1;
      let x = at.x;
      if (drilling && this.scene.k !== 'bow') {
        const d = this.dummy(i % 2);
        const reach = (this.scene.k === 'lance' ? 58 : 36) * k;
        x -= dash(p) * Math.max(0, at.x - d.x - reach);
      }
      g.save();
      g.fillStyle = 'rgba(30,50,75,0.25)';
      g.beginPath();
      g.ellipse(x, at.y + 1, (this.scene.k === 'lance' ? 24 : 12) * k, 3.4 * k, 0, 0, TAU);
      g.fill();
      g.translate(x, at.y);
      g.scale(-k, k);
      const charge = this.scene.k === 'lance' && drilling ? Math.min(1, Math.sin(p * Math.PI) * 1.6) : 0;
      // the lancer's horse gallops only while riding at the dummy
      const cheer = this.time < this.scene.cheer;
      drawTroop(g, this.scene.k, this.kit, this.scene.tier, this.setPose(p, false, cheer, i * 1.9), charge);
      g.restore();
    });
    // bolts in flight, straw and sparkles
    g.strokeStyle = '#3b2a1c';
    g.lineWidth = 1.6 * s;
    for (const b of this.bolts) {
      const v = b.t / b.dur;
      const x = b.x0 + (b.x1 - b.x0) * v;
      const y = b.y0 + (b.y1 - b.y0) * v - Math.sin(v * Math.PI) * 6 * s;
      g.beginPath();
      g.moveTo(x + 7 * s, y);
      g.lineTo(x - 5 * s, y);
      g.stroke();
    }
    for (const p of this.bits) {
      g.globalAlpha = 1 - p.t / 0.7;
      g.fillStyle = p.col;
      g.fillRect(p.x - 1.5 * s, p.y - 1.5 * s, 3 * s, 3 * s);
    }
    g.globalAlpha = 1;
    // falling snow
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (let k2 = 0; k2 < Math.round(w / 18); k2++) {
      const x = ((k2 * 83.1 + this.time * (6 + (k2 % 4) * 3)) % (w + 10)) - 5;
      const y = (k2 * 47.3 + this.time * (16 + (k2 % 5) * 5)) % h;
      g.beginPath();
      g.arc(x, y, 0.7 + (k2 % 3) * 0.45, 0, TAU);
      g.fill();
    }
  }

  private setPose(p: number, walk: boolean, cheer: boolean, ph: number): Pose {
    const o = this.pose;
    o.t = this.time;
    o.p = p;
    o.walk = walk;
    o.cheer = cheer;
    o.ph = ph;
    return o;
  }

  /** A straw training dummy on a post; it rocks when hit. */
  private drawDummy(g: CanvasRenderingContext2D, i: number): void {
    const d = this.dummy(i);
    const s = this.s;
    const wob = this.wobble[i]!;
    const a = wob > 0 ? Math.sin(wob * 30) * wob * 0.5 : 0;
    g.save();
    g.fillStyle = 'rgba(30,50,75,0.25)';
    g.beginPath();
    g.ellipse(d.x, d.y + 1, 10 * s, 3 * s, 0, 0, TAU);
    g.fill();
    g.translate(d.x, d.y);
    g.rotate(a);
    g.scale(s, s);
    g.strokeStyle = 'rgba(12,18,30,0.9)';
    g.lineWidth = 1.4;
    g.fillStyle = '#6b4a2b';
    g.fillRect(-1.8, -46, 3.6, 46);
    g.strokeRect(-1.8, -46, 3.6, 46);
    g.fillRect(-14, -36, 28, 3.4);
    g.strokeRect(-14, -36, 28, 3.4);
    g.fillStyle = '#e0bd62';
    g.beginPath();
    g.ellipse(0, -28, 9, 13, 0, 0, TAU);
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(0, -46, 7, 0, TAU);
    g.fill();
    g.stroke();
    g.strokeStyle = '#a8862f';
    g.lineWidth = 1;
    for (const y of [-34, -26, -18]) {
      g.beginPath();
      g.moveTo(-8, y);
      g.lineTo(8, y + 1);
      g.stroke();
    }
    // a red target on the chest, facing the drill line
    g.fillStyle = '#d94a4a';
    g.beginPath();
    g.arc(3, -29, 3.6, 0, TAU);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(3, -29, 1.4, 0, TAU);
    g.fill();
    g.restore();
  }
}
