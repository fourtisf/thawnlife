/**
 * The battle stage: the fight as a small animated scene above the unit cards. Heroes (drawn from
 * their colours and kit) and frost beasts (wolf, wraith, titan) or rival heroes stand in two
 * lines in the snow. Each hit of the replayed battle script becomes an attack: a dash and a
 * swing for the melee fighters, an arrow, fireball, lightning arrow, light orb, bomb or ice shard
 * for the others, then the hit flash, knockback, damage number and HP bar on the target. Fallen
 * fighters drop into the snow; at the end the winners cheer. Purely visual: the outcome comes
 * from the rules (`battleScript`).
 */
import { GAME_DATA } from '@thawline/content';

const TAU = Math.PI * 2;

export type Fighter = { kind: 'hero'; id: string } | { kind: 'beast'; beast: string };
export type Side = 'ally' | 'enemy';
type Attack = 'sword' | 'hammer' | 'bomb' | 'fire' | 'bolt' | 'arrow' | 'orb' | 'bite' | 'shard' | 'slam';

interface Look {
  col: string;
  col2: string;
  hair: string;
  proj: string;
}

const HERO_ATTACK: Readonly<Record<string, Attack>> = {
  bram: 'sword',
  dax: 'hammer',
  oren: 'bomb',
  sera: 'fire',
  kaia: 'bolt',
  nika: 'arrow',
  lyra: 'orb',
};
const MELEE = new Set<Attack>(['sword', 'hammer', 'bite', 'slam']);

function heroLook(id: string): Look {
  const H = (GAME_DATA.heroes as Readonly<Record<string, Look | undefined>>)[id];
  return {
    col: H?.col ?? '#9fb6cc',
    col2: H?.col2 ?? '#24313e',
    hair: H?.hair ?? '#3a2a20',
    proj: H?.proj ?? '#ffffff',
  };
}

interface Act {
  t: number;
  dur: number;
  target: Unit;
  fired: boolean;
  impact: () => void;
}

interface Unit {
  side: Side;
  idx: number;
  f: Fighter;
  look: Look | null;
  attack: Attack;
  /** Home position (CSS px) and the 0..1 lane (back → front) it stands in. */
  hx: number;
  hy: number;
  big: number;
  hp: number;
  trail: number;
  dead: boolean;
  deadT: number;
  hurt: number;
  kb: number;
  act: Act | null;
  ph: number;
}

interface Proj {
  kind: Attack;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  col: string;
  hit: () => void;
}

type FxKind = 'slash' | 'claw' | 'burst' | 'ring' | 'zap' | 'num' | 'puff' | 'spark';
interface Fx {
  k: FxKind;
  x: number;
  y: number;
  t: number;
  dur: number;
  col: string;
  dir: number;
  text?: string;
  big?: boolean;
  pts?: number[];
}

interface Flake {
  x: number;
  y: number;
  r: number;
  v: number;
  w: number;
}

export interface StageText {
  victory: string;
  defeat: string;
}

const ease = (v: number): number => v * v * (3 - 2 * v);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export class BattleStage {
  private readonly g: CanvasRenderingContext2D | null;
  private readonly units: Unit[];
  private projs: Proj[] = [];
  private fx: Fx[] = [];
  private snow: Flake[] = [];
  private bg: HTMLCanvasElement | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private s = 1;
  private time = 0;
  private last = 0;
  private raf = 0;
  private stopped = false;
  private result: { win: boolean; t: number } | null = null;
  private font = 'Inter, system-ui, sans-serif';
  private seed = 1;

  constructor(
    private readonly cv: HTMLCanvasElement,
    allies: readonly Fighter[],
    enemies: readonly Fighter[],
    private readonly text: StageText,
  ) {
    this.g = cv.getContext('2d');
    const mk = (side: Side, list: readonly Fighter[]): Unit[] =>
      list.map((f, idx) => ({
        side,
        idx,
        f,
        look: f.kind === 'hero' ? heroLook(f.id) : null,
        attack:
          f.kind === 'hero'
            ? (HERO_ATTACK[f.id] ?? 'sword')
            : f.beast === 'wraith'
              ? 'shard'
              : f.beast === 'titan'
                ? 'slam'
                : 'bite',
        hx: 0,
        hy: 0,
        big: f.kind === 'beast' && f.beast === 'titan' ? 1.35 : 1,
        hp: 100,
        trail: 100,
        dead: false,
        deadT: 0,
        hurt: 0,
        kb: 0,
        act: null,
        ph: idx * 1.7 + (side === 'enemy' ? 0.9 : 0),
      }));
    this.units = [...mk('ally', allies), ...mk('enemy', enemies)];
    try {
      this.font = getComputedStyle(cv).fontFamily || this.font;
    } catch {
      /* not in a document */
    }
    if (!this.g) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  /** `att` (on `attSide`) attacks unit `tgt` on the other side, which drops to `hpAfter`. */
  attack(
    attSide: Side,
    att: number,
    tgtSide: Side,
    tgt: number,
    hpAfter: number,
    dmg: number,
    crit: boolean,
    durSec: number,
    onImpact: () => void,
  ): void {
    const a = this.unit(attSide, att);
    const d = this.unit(tgtSide, tgt);
    if (!a || !d || !this.g) {
      onImpact();
      return;
    }
    if (a.act) a.act.impact(); // a fast tick: land the previous blow now
    let landed = false;
    const impact = () => {
      if (landed) return; // once, whichever comes first: the blow, a projectile, a skip
      landed = true;
      this.land(a, d, hpAfter, dmg, crit, onImpact);
    };
    a.act = { t: 0, dur: Math.max(0.24, Math.min(0.5, durSec * 0.95)), target: d, fired: false, impact };
  }

  /** The end: the losing side falls, the winners cheer. */
  finish(win: boolean): void {
    for (const u of this.units) {
      if (u.act) u.act.impact();
      if (u.side === (win ? 'enemy' : 'ally')) {
        u.hp = 0;
        if (!u.dead) this.fall(u);
      }
    }
    this.result = { win, t: 0 };
  }

  /** Skip: drop every blow in flight and jump to the final HP. */
  skipTo(hp: { ally: number[]; enemy: number[] }): void {
    this.projs = [];
    for (const u of this.units) {
      u.act = null;
      u.hp = hp[u.side][u.idx] ?? u.hp;
      u.trail = u.hp;
      if (u.hp <= 0 && !u.dead) this.fall(u);
    }
  }

  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
  }

  // ---------------------------------------------------------------- simulation

  private unit(side: Side, idx: number): Unit | undefined {
    return this.units.find((u) => u.side === side && u.idx === idx);
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  private dir(u: Unit): number {
    return u.side === 'ally' ? 1 : -1;
  }

  private land(a: Unit, d: Unit, hpAfter: number, dmg: number, crit: boolean, done: () => void): void {
    const s = this.s;
    d.hp = hpAfter;
    d.hurt = 0.22;
    d.kb = this.dir(a) * (crit ? 14 : 9) * s;
    const p = this.chest(d);
    const col = a.look?.proj ?? (a.attack === 'shard' ? '#bfeaff' : '#ffffff');
    switch (a.attack) {
      case 'sword':
      case 'hammer':
        this.add('slash', p.x, p.y, 0.26, '#ffffff', this.dir(a));
        if (a.attack === 'hammer') this.add('ring', d.hx, d.hy, 0.4, '#e6eef6', 1);
        break;
      case 'bite':
        this.add('claw', p.x, p.y, 0.3, '#ffffff', this.dir(a));
        break;
      case 'slam':
        this.add('ring', d.hx, d.hy, 0.5, '#bfeaff', 1);
        this.add('burst', p.x, p.y + 10 * s, 0.32, '#dff6ff', 1);
        break;
      default:
        this.add('burst', p.x, p.y, 0.32, col, 1);
    }
    for (let k = 0; k < (crit ? 7 : 4); k++)
      this.add('spark', p.x, p.y, 0.35 + this.rand() * 0.2, col, this.rand() * TAU);
    const fx = this.add('num', p.x, p.y - 22 * s * d.big, 0.9, d.side === 'enemy' ? '#ffe08a' : '#ff9aa6', 1);
    fx.text = `-${dmg}${crit ? '!' : ''}`;
    fx.big = crit;
    if (hpAfter <= 0 && !d.dead) this.fall(d);
    done();
  }

  private fall(u: Unit): void {
    u.dead = true;
    u.deadT = 0;
    u.act = null;
    this.add('puff', u.hx, u.hy - 6 * this.s, 0.6, '#eef6ff', 1);
  }

  private add(k: FxKind, x: number, y: number, dur: number, col: string, dir: number): Fx {
    const f: Fx = { k, x, y, t: 0, dur, col, dir };
    if (k === 'zap') {
      // a jagged bolt from the sky down to (x, y)
      const pts: number[] = [];
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const v = i / n;
        pts.push(x + (i && i < n ? (this.rand() - 0.5) * 22 * this.s : 0), -10 + (y + 10) * v);
      }
      f.pts = pts;
    }
    this.fx.push(f);
    return f;
  }

  /** Where a unit's chest is (hits land there), in CSS px. */
  private chest(u: Unit): { x: number; y: number } {
    const p = this.pos(u);
    const tall = u.f.kind === 'beast' && u.f.beast === 'wolf' ? 22 : 36;
    return { x: p.x, y: p.y - tall * this.s * u.big };
  }

  /** A unit's current position: home + the melee dash + knockback + bob. */
  private pos(u: Unit): { x: number; y: number } {
    let x = u.hx + u.kb;
    let y = u.hy;
    const A = u.act;
    if (A && MELEE.has(u.attack) && !u.dead) {
      const p = clamp01(A.t / A.dur);
      const k = p < 0.45 ? ease(p / 0.45) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
      const reach = u.attack === 'slam' ? 0.55 : 1;
      const tx = A.target.hx - this.dir(u) * (22 + 14 * A.target.big) * this.s;
      x += (tx - u.hx) * k * reach;
      y += (A.target.hy - u.hy) * k * reach;
    }
    if (this.result && !u.dead && u.side === (this.result.win ? 'ally' : 'enemy'))
      y -= Math.abs(Math.sin(this.time * 7 + u.idx * 1.3)) * 10 * this.s;
    return { x, y };
  }

  private update(dt: number): void {
    this.time += dt;
    if (this.result) this.result.t += dt;
    for (const u of this.units) {
      u.hurt = Math.max(0, u.hurt - dt);
      u.kb *= Math.exp(-dt * 9);
      if (u.trail > u.hp) u.trail = Math.max(u.hp, u.trail - Math.max(8, (u.trail - u.hp) * 3) * dt);
      if (u.dead) u.deadT += dt;
      const A = u.act;
      if (!A) continue;
      A.t += dt;
      const p = A.t / A.dur;
      if (MELEE.has(u.attack)) {
        if (!A.fired && p >= 0.5) {
          A.fired = true;
          A.impact();
        }
      } else if (!A.fired && p >= 0.3) {
        A.fired = true;
        this.shoot(u, A);
      }
      if (p >= 1) u.act = null;
    }
    for (const pr of this.projs) pr.t += dt;
    const hit = this.projs.filter((p) => p.t >= p.dur);
    this.projs = this.projs.filter((p) => p.t < p.dur);
    for (const p of hit) p.hit();
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.dur);
    for (const fl of this.snow) {
      fl.y += fl.v * dt;
      fl.x += Math.sin(this.time * 0.8 + fl.w) * 8 * dt;
      if (fl.y > this.h + 4) {
        fl.y = -4;
        fl.x = this.rand() * this.w;
      }
    }
  }

  private shoot(u: Unit, A: Act): void {
    const s = this.s;
    const from = this.pos(u);
    const to = this.chest(A.target);
    const col = u.look?.proj ?? '#bfeaff';
    const x0 = from.x + this.dir(u) * 16 * s;
    const y0 = from.y - 40 * s * u.big;
    if (u.attack === 'bolt') this.add('zap', to.x, to.y, 0.22, '#d9c8ff', 1);
    this.projs.push({
      kind: u.attack,
      x0,
      y0,
      x1: to.x,
      y1: to.y,
      t: 0,
      dur: Math.max(0.12, A.dur * 0.35),
      col,
      hit: A.impact,
    });
  }

  // ---------------------------------------------------------------- frame

  private readonly frame = (now: number): void => {
    if (this.stopped || !this.cv.isConnected) {
      this.stopped = true;
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    this.fit();
    if (!this.w || !this.h) return;
    this.update(dt);
    this.draw();
  };

  /** Match the canvas to its box (and lay the fighters out again when it changes). */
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
    this.s = Math.min(1.25, Math.max(0.62, h / 210));
    this.layout();
    this.paintBg();
    this.snow = Array.from({ length: Math.round(w / 12) }, () => ({
      x: this.rand() * w,
      y: this.rand() * h,
      r: 0.6 + this.rand() * 1.6,
      v: 14 + this.rand() * 26,
      w: this.rand() * TAU,
    }));
  }

  private layout(): void {
    const { w, h } = this;
    const ground = h * 0.86;
    for (const side of ['ally', 'enemy'] as const) {
      const list = this.units.filter((u) => u.side === side);
      const n = list.length;
      list.forEach((u, i) => {
        const lane = n === 1 ? 0.6 : i / (n - 1); // 0 = back, 1 = front
        const col = i % 2; // stagger
        const x = w * (0.33 - col * 0.1 - (1 - lane) * 0.05) - (u.big - 1) * 30 * this.s;
        u.hx = side === 'ally' ? x : w - x;
        u.hy = ground - (1 - lane) * h * 0.2;
      });
    }
  }

  // ---------------------------------------------------------------- painting

  private paintBg(): void {
    const { w, h, dpr } = this;
    const c = document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    g.scale(dpr, dpr);
    const horizon = h * 0.52;
    const sky = g.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#0a1424');
    sky.addColorStop(1, '#1c3552');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // aurora
    g.globalCompositeOperation = 'lighter';
    for (const [col, y, a] of [
      ['94,234,212', 0.18, 0.16],
      ['167,139,250', 0.28, 0.1],
    ] as const) {
      g.strokeStyle = `rgba(${col},${a})`;
      g.lineWidth = h * 0.08;
      g.lineCap = 'round';
      g.beginPath();
      for (let x = -20; x <= w + 20; x += 20) {
        const yy = h * y + Math.sin(x * 0.012 + y * 9) * h * 0.04;
        if (x === -20) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    // stars
    g.fillStyle = 'rgba(255,255,255,0.7)';
    for (let k = 0; k < Math.round(w / 9); k++) {
      const x = (k * 97.3) % w;
      const y = ((k * 53.7) % (horizon * 0.8)) + 2;
      g.beginPath();
      g.arc(x, y, (k % 3) * 0.35 + 0.4, 0, TAU);
      g.fill();
    }
    // mountains: far, near
    for (const [col, top, step, cap] of [
      ['#1d3450', 0.24, 0.17, 0.5],
      ['#244263', 0.34, 0.12, 0.42],
    ] as const) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, horizon);
      let x = 0;
      let k = 0;
      const peaks: [number, number][] = [];
      while (x <= w + 40) {
        const py = h * (top + ((k * 37) % 10) / 100);
        peaks.push([x, py]);
        g.lineTo(x, py);
        x += w * step * 0.5;
        g.lineTo(x, horizon - h * 0.04);
        x += w * step * 0.5;
        k++;
      }
      g.lineTo(w, horizon);
      g.closePath();
      g.fill();
      g.fillStyle = `rgba(230,242,255,${cap})`;
      for (const [px, py] of peaks) {
        const d = (horizon - py) * 0.22;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + d * 0.9, py + d);
        g.lineTo(px - d * 0.9, py + d);
        g.closePath();
        g.fill();
      }
    }
    // pines on the horizon
    g.fillStyle = '#13263b';
    for (let k = 0; k < Math.round(w / 26); k++) {
      const x = (k * 61.7) % w;
      const th = h * (0.06 + ((k * 13) % 7) / 100);
      g.beginPath();
      g.moveTo(x, horizon - th);
      g.lineTo(x + th * 0.32, horizon + 2);
      g.lineTo(x - th * 0.32, horizon + 2);
      g.closePath();
      g.fill();
    }
    // the snowfield
    const gr = g.createLinearGradient(0, horizon, 0, h);
    gr.addColorStop(0, '#9fb7cf');
    gr.addColorStop(0.35, '#d3e2ef');
    gr.addColorStop(1, '#eef5fb');
    g.fillStyle = gr;
    g.fillRect(0, horizon, w, h - horizon);
    g.strokeStyle = 'rgba(120,150,180,0.25)';
    g.lineWidth = 1.2;
    for (let k = 0; k < 6; k++) {
      const y = horizon + (h - horizon) * (0.15 + k * 0.15);
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 30) g.lineTo(x, y + Math.sin(x * 0.02 + k) * 3);
      g.stroke();
    }
    // vignette
    const v = g.createRadialGradient(w / 2, h * 0.6, h * 0.3, w / 2, h * 0.6, w * 0.7);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(4,10,20,0.45)');
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
    this.bg = c;
  }

  private draw(): void {
    const g = this.g!;
    const { w, h, dpr, s } = this;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (this.bg) g.drawImage(this.bg, 0, 0, w, h);
    // shadows, then the fighters back to front
    const order = [...this.units].sort((a, b) => a.hy - b.hy);
    for (const u of order) {
      const p = this.pos(u);
      g.fillStyle = 'rgba(30,50,75,0.28)';
      g.beginPath();
      g.ellipse(
        p.x,
        u.hy + 1,
        (u.f.kind === 'beast' && u.f.beast !== 'wraith' ? 26 : 16) * s * u.big,
        4.5 * s * u.big,
        0,
        0,
        TAU,
      );
      g.fill();
    }
    for (const u of order) this.drawUnit(g, u);
    for (const p of this.projs) this.drawProj(g, p);
    for (const f of this.fx) this.drawFx(g, f);
    for (const u of order) if (!u.dead || u.deadT < 0.6) this.drawBar(g, u);
    // falling snow
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (const fl of this.snow) {
      g.beginPath();
      g.arc(fl.x, fl.y, fl.r, 0, TAU);
      g.fill();
    }
    if (this.result) this.drawResult(g);
  }

  private drawUnit(g: CanvasRenderingContext2D, u: Unit): void {
    const s = this.s * u.big;
    const p = this.pos(u);
    const dir = this.dir(u);
    g.save();
    g.translate(p.x, p.y);
    if (u.dead) {
      const k = ease(clamp01(u.deadT / 0.35));
      g.rotate(-dir * 1.35 * k);
      g.globalAlpha = 1 - 0.55 * clamp01(u.deadT / 0.6);
    }
    g.scale(s * dir, s);
    this.drawFigure(g, u);
    if (u.hurt > 0) {
      // the hit flash: the figure drawn again on top, added (brightened)
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha *= (u.hurt / 0.22) * 0.85;
      this.drawFigure(g, u);
    }
    g.restore();
  }

  private drawFigure(g: CanvasRenderingContext2D, u: Unit): void {
    const A = u.act;
    const pa = A ? clamp01(A.t / A.dur) : -1;
    const bob = u.dead ? 0 : Math.sin(this.time * 3 + u.ph) * 1.2;
    g.save();
    if (u.f.kind === 'hero') this.drawHero(g, u.f.id, u.look!, pa, bob, MELEE.has(u.attack));
    else if (u.f.beast === 'wraith') this.drawWraith(g, pa, bob);
    else if (u.f.beast === 'titan') this.drawTitan(g, pa, bob);
    else this.drawWolf(g, pa, bob, !!A);
    g.restore();
  }

  /** The front arm's angle through an attack (`p` 0..1; -1 idle): 0 = forward, negative = up. */
  private armAngle(p: number, melee: boolean): number {
    if (p < 0) return 0.9;
    if (melee) {
      if (p < 0.4) return 0.9 - ease(p / 0.4) * 3.1; // wind up over the head
      if (p < 0.55) return -2.2 + ease((p - 0.4) / 0.15) * 3.3; // strike
      return 1.1 - ease((p - 0.55) / 0.45) * 0.2;
    }
    if (p < 0.3) return 0.9 - ease(p / 0.3) * 1.0; // aim forward
    if (p < 0.5) return -0.1 - Math.sin(((p - 0.3) / 0.2) * Math.PI) * 0.25; // recoil
    return -0.1 + ease((p - 0.5) / 0.5) * 1.0;
  }

  private drawHero(
    g: CanvasRenderingContext2D,
    id: string,
    L: Look,
    pa: number,
    bob: number,
    melee: boolean,
  ): void {
    const stride = pa >= 0 && melee ? Math.sin(pa * TAU * 2) * 4 : 0;
    // boots + legs
    g.fillStyle = '#232833';
    rr(g, -9 + stride, -9, 8, 9, 2.5);
    g.fill();
    rr(g, 2 - stride, -9, 8, 9, 2.5);
    g.fill();
    g.fillStyle = L.col2;
    g.fillRect(-8 + stride * 0.6, -22, 6, 14);
    g.fillRect(2 - stride * 0.6, -22, 6, 14);
    g.translate(0, bob);
    // back arm (bram carries his shield on it)
    g.strokeStyle = L.col2;
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-5, -40);
    g.lineTo(-9, -27);
    g.stroke();
    // coat
    g.fillStyle = L.col2;
    g.beginPath();
    g.moveTo(-11, -45);
    g.lineTo(11, -45);
    g.lineTo(13, -18);
    g.lineTo(-13, -18);
    g.closePath();
    g.fill();
    g.fillStyle = L.col;
    g.beginPath();
    g.moveTo(-4, -45);
    g.lineTo(0, -33);
    g.lineTo(4, -45);
    g.closePath();
    g.fill();
    g.fillRect(-13, -21, 26, 3);
    g.fillStyle = '#3a2c20';
    g.fillRect(-12, -27, 24, 3.2);
    if (id === 'bram') {
      // the guardian's round shield, held across his body
      g.fillStyle = '#9fb6cc';
      g.beginPath();
      g.arc(-4, -31, 10, 0, TAU);
      g.fill();
      g.strokeStyle = L.col;
      g.lineWidth = 2.4;
      g.stroke();
      g.fillStyle = '#e6eef6';
      g.beginPath();
      g.arc(-4, -31, 3, 0, TAU);
      g.fill();
    }
    // head
    g.fillStyle = '#f0c8a4';
    g.beginPath();
    g.arc(1, -55, 10, 0, TAU);
    g.fill();
    g.fillStyle = L.hair;
    g.beginPath();
    g.arc(0, -57, 10.5, Math.PI * 1.05, Math.PI * 1.95);
    g.lineTo(-8, -52);
    g.closePath();
    g.fill();
    if (id === 'sera' || id === 'lyra' || id === 'nika' || id === 'kaia') {
      // long hair down the back
      g.beginPath();
      g.moveTo(-10, -58);
      g.quadraticCurveTo(-15, -46, -11, -38);
      g.lineTo(-4, -44);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#1d1416';
    g.beginPath();
    g.arc(5.5, -55, 1.5, 0, TAU);
    g.fill();
    // headgear
    if (id === 'dax') {
      g.fillStyle = '#ffc93c';
      g.beginPath();
      g.arc(1, -59, 10, Math.PI, 0);
      g.closePath();
      g.fill();
      g.fillRect(-10, -60, 23, 2.6);
    } else if (id === 'oren') {
      g.fillStyle = '#c27a42';
      g.fillRect(-9, -61, 20, 4);
      g.fillStyle = '#8fe3ff';
      g.beginPath();
      g.arc(6, -59, 3, 0, TAU);
      g.fill();
    } else if (id === 'lyra') {
      g.strokeStyle = '#ffe8b0';
      g.lineWidth = 1.8;
      g.beginPath();
      g.ellipse(1, -70, 9, 2.6, 0, 0, TAU);
      g.stroke();
    } else if (id === 'kaia') {
      g.fillStyle = '#b48cff';
      g.beginPath();
      g.moveTo(-4, -64);
      g.lineTo(-1, -74);
      g.lineTo(2, -64);
      g.closePath();
      g.fill();
    }
    // front arm + weapon
    const a = this.armAngle(pa, melee);
    const sx = 3;
    const sy = -41;
    const hx = sx + Math.cos(a) * 12;
    const hy = sy + Math.sin(a) * 12;
    g.strokeStyle = L.col2;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(hx, hy);
    g.stroke();
    g.save();
    g.translate(hx, hy);
    g.rotate(a);
    this.drawWeapon(g, id, L, pa);
    g.restore();
    g.fillStyle = '#f0c8a4';
    g.beginPath();
    g.arc(hx, hy, 2.6, 0, TAU);
    g.fill();
  }

  /** The weapon in the hand, pointing along +x. */
  private drawWeapon(g: CanvasRenderingContext2D, id: string, L: Look, pa: number): void {
    switch (id) {
      case 'bram':
        g.fillStyle = '#c9a24a';
        g.fillRect(-1, -4, 3, 8);
        g.fillStyle = '#e6eef6';
        g.beginPath();
        g.moveTo(2, -2);
        g.lineTo(24, -1);
        g.lineTo(27, 0);
        g.lineTo(24, 1);
        g.lineTo(2, 2);
        g.closePath();
        g.fill();
        break;
      case 'dax':
        g.fillStyle = '#6b4a2b';
        g.fillRect(-2, -1.5, 22, 3);
        g.fillStyle = '#7a8592';
        rr(g, 16, -7, 9, 14, 2);
        g.fill();
        break;
      case 'oren':
        g.fillStyle = '#9aa6b2';
        g.fillRect(0, -1.5, 13, 3);
        g.beginPath();
        g.arc(15, 0, 4, 0, TAU);
        g.fill();
        g.fillStyle = L.col2;
        g.fillRect(14, -1.2, 6, 2.4);
        break;
      case 'sera':
      case 'lyra': {
        g.fillStyle = '#5a3a24';
        g.fillRect(-10, -1.4, 34, 2.8);
        const orb = id === 'sera' ? ['255,224,160', '255,138,74'] : ['255,248,220', '255,210,122'];
        const r = 4.5 + (pa >= 0 && pa < 0.35 ? (pa / 0.35) * 2.5 : 0);
        const gl = g.createRadialGradient(26, 0, 0, 26, 0, r * 2.4);
        gl.addColorStop(0, `rgba(${orb[0]},1)`);
        gl.addColorStop(0.45, `rgba(${orb[1]},0.85)`);
        gl.addColorStop(1, `rgba(${orb[1]},0)`);
        g.fillStyle = gl;
        g.beginPath();
        g.arc(26, 0, r * 2.4, 0, TAU);
        g.fill();
        break;
      }
      default: {
        // a bow (nika, kaia): held upright across the aim line
        const pull = pa >= 0 && pa < 0.3 ? (pa / 0.3) * 6 : 0;
        g.strokeStyle = id === 'kaia' ? '#b48cff' : '#7ef0c8';
        g.lineWidth = 2.6;
        g.beginPath();
        g.arc(-2, 0, 14, -1.25, 1.25);
        g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.8)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(-2 + Math.cos(-1.25) * 14, Math.sin(-1.25) * 14);
        g.lineTo(-2 - pull, 0);
        g.lineTo(-2 + Math.cos(1.25) * 14, Math.sin(1.25) * 14);
        g.stroke();
        if (pa >= 0 && pa < 0.3) {
          g.strokeStyle = L.proj;
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(-2 - pull, 0);
          g.lineTo(16, 0);
          g.stroke();
        }
      }
    }
  }

  private drawWolf(g: CanvasRenderingContext2D, pa: number, bob: number, busy: boolean): void {
    const t = this.time;
    const run = busy ? Math.sin(t * 22) : Math.sin(t * 2) * 0.15;
    const lunge = pa >= 0 && pa < 0.55 ? Math.sin((pa / 0.55) * Math.PI) * 0.25 : 0;
    g.rotate(-lunge * 0.4);
    // tail
    g.strokeStyle = '#8fa4b8';
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-22, -26);
    g.quadraticCurveTo(-34, -30 + Math.sin(t * 6) * 3, -38, -40 + Math.sin(t * 6) * 4);
    g.stroke();
    // legs
    g.strokeStyle = '#7f93a6';
    g.lineWidth = 5;
    for (const [x, ph] of [
      [-15, 0],
      [-8, Math.PI],
      [12, Math.PI],
      [19, 0],
    ] as const) {
      const sw = Math.sin(ph) * run * 6 + (ph ? run : -run) * 4;
      g.beginPath();
      g.moveTo(x, -18);
      g.lineTo(x + sw, 0);
      g.stroke();
    }
    g.translate(0, bob * 0.6);
    // body + belly
    g.fillStyle = '#a9bccf';
    g.beginPath();
    g.ellipse(0, -24, 25, 12, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#dfe8f0';
    g.beginPath();
    g.ellipse(2, -18, 17, 5.5, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#7f93a6';
    g.lineWidth = 1.6;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.moveTo(-14 + k * 7, -34);
      g.lineTo(-10 + k * 7, -28);
      g.stroke();
    }
    // head
    g.fillStyle = '#b6c8d9';
    g.beginPath();
    g.arc(22, -32, 10, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(26, -36);
    g.lineTo(40, -29 + lunge * 6);
    g.lineTo(28, -24);
    g.closePath();
    g.fill();
    if (pa >= 0 && pa < 0.6) {
      // open jaws
      g.fillStyle = '#7a2f3a';
      g.beginPath();
      g.moveTo(28, -28);
      g.lineTo(39, -27);
      g.lineTo(28, -23);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#1d2733';
    g.beginPath();
    g.arc(40, -29 + lunge * 6, 1.8, 0, TAU);
    g.fill();
    g.fillStyle = '#8fa4b8';
    for (const ex of [16, 23]) {
      g.beginPath();
      g.moveTo(ex - 4, -39);
      g.lineTo(ex, -49);
      g.lineTo(ex + 4, -39);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#7fe3ff';
    g.beginPath();
    g.arc(26, -34, 2, 0, TAU);
    g.fill();
  }

  private drawWraith(g: CanvasRenderingContext2D, pa: number, bob: number): void {
    const t = this.time;
    g.translate(0, -12 + Math.sin(t * 2.2) * 4 + bob);
    const cast = pa >= 0 && pa < 0.4 ? Math.sin((pa / 0.4) * Math.PI) : 0;
    const gr = g.createLinearGradient(0, -62, 0, 0);
    gr.addColorStop(0, 'rgba(225,240,255,0.95)');
    gr.addColorStop(0.7, 'rgba(160,205,240,0.75)');
    gr.addColorStop(1, 'rgba(120,180,230,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, -64);
    g.quadraticCurveTo(18, -60, 19, -30);
    for (let k = 0; k <= 6; k++) {
      const x = 19 - k * (38 / 6);
      g.lineTo(x, k % 2 ? -6 + Math.sin(t * 5 + k) * 3 : 0 + Math.sin(t * 4 + k) * 3);
    }
    g.lineTo(-19, -30);
    g.quadraticCurveTo(-18, -60, 0, -64);
    g.closePath();
    g.fill();
    // hood + eyes
    g.fillStyle = '#0d1b2c';
    g.beginPath();
    g.ellipse(4, -46, 9, 10, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#8ff0ff';
    g.beginPath();
    g.ellipse(4, -47, 1.8, 2.6, 0, 0, TAU);
    g.ellipse(10, -47, 1.8, 2.6, 0, 0, TAU);
    g.fill();
    // a reaching claw (raised to cast)
    g.strokeStyle = 'rgba(210,235,255,0.9)';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(10, -34);
    g.quadraticCurveTo(20, -36 - cast * 10, 26, -30 - cast * 14);
    g.stroke();
    if (cast > 0) {
      g.fillStyle = `rgba(190,240,255,${cast})`;
      g.beginPath();
      g.arc(27, -31 - cast * 14, 5 * cast + 1, 0, TAU);
      g.fill();
    }
  }

  private drawTitan(g: CanvasRenderingContext2D, pa: number, bob: number): void {
    const raise = pa < 0 ? 0 : pa < 0.45 ? ease(pa / 0.45) : pa < 0.55 ? 1 - ease((pa - 0.45) / 0.1) : 0;
    g.fillStyle = '#5f7f99';
    rr(g, -16, -22, 12, 22, 3);
    g.fill();
    rr(g, 5, -22, 12, 22, 3);
    g.fill();
    g.translate(0, bob);
    // back arm
    g.fillStyle = '#6f8ea8';
    rr(g, -30, -60, 12, 34, 5);
    g.fill();
    // body
    g.fillStyle = '#8fb4cc';
    g.beginPath();
    g.moveTo(-22, -68);
    g.lineTo(18, -72);
    g.lineTo(26, -40);
    g.lineTo(18, -18);
    g.lineTo(-20, -18);
    g.lineTo(-26, -42);
    g.closePath();
    g.fill();
    g.fillStyle = '#7aa0ba';
    g.beginPath();
    g.moveTo(-6, -64);
    g.lineTo(12, -50);
    g.lineTo(-2, -30);
    g.lineTo(-18, -46);
    g.closePath();
    g.fill();
    // ice crystals on the shoulders
    g.fillStyle = '#e6f8ff';
    for (const [x, hh] of [
      [-18, 16],
      [-10, 11],
      [12, 14],
    ] as const) {
      g.beginPath();
      g.moveTo(x - 4, -68);
      g.lineTo(x, -68 - hh);
      g.lineTo(x + 4, -68);
      g.closePath();
      g.fill();
    }
    // head + eyes
    g.fillStyle = '#9fc2d8';
    rr(g, -2, -84, 18, 16, 4);
    g.fill();
    g.fillStyle = '#8ff0ff';
    g.fillRect(7, -79, 3, 3);
    g.fillRect(12, -79, 3, 3);
    // front arm: raised for the slam
    g.save();
    g.translate(16, -58);
    g.rotate(-raise * 2.2 + 0.25);
    g.fillStyle = '#7fa4bd';
    rr(g, -6, 0, 13, 30, 5);
    g.fill();
    g.fillStyle = '#9fc2d8';
    rr(g, -8, 26, 17, 13, 4);
    g.fill();
    g.restore();
  }

  private drawProj(g: CanvasRenderingContext2D, p: Proj): void {
    const s = this.s;
    const v = clamp01(p.t / p.dur);
    const lob = p.kind === 'bomb' ? Math.sin(v * Math.PI) * 40 * s : 0;
    const x = p.x0 + (p.x1 - p.x0) * v;
    const y = p.y0 + (p.y1 - p.y0) * v - lob;
    const ang = Math.atan2(p.y1 - p.y0, p.x1 - p.x0);
    g.save();
    g.translate(x, y);
    switch (p.kind) {
      case 'arrow':
      case 'bolt':
        g.rotate(ang);
        if (p.kind === 'bolt') {
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = 'rgba(190,160,255,0.5)';
          g.beginPath();
          g.ellipse(-4 * s, 0, 14 * s, 4 * s, 0, 0, TAU);
          g.fill();
          g.globalCompositeOperation = 'source-over';
        }
        g.strokeStyle = p.col;
        g.lineWidth = 2 * s;
        g.beginPath();
        g.moveTo(-14 * s, 0);
        g.lineTo(6 * s, 0);
        g.stroke();
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(9 * s, 0);
        g.lineTo(4 * s, -3 * s);
        g.lineTo(4 * s, 3 * s);
        g.closePath();
        g.fill();
        break;
      case 'bomb':
        g.fillStyle = '#2b2f36';
        g.beginPath();
        g.arc(0, 0, 5 * s, 0, TAU);
        g.fill();
        g.fillStyle = '#ffd27a';
        g.beginPath();
        g.arc(3 * s, -5 * s, 2 * s * (1 + Math.sin(this.time * 40) * 0.4), 0, TAU);
        g.fill();
        break;
      case 'shard':
        g.rotate(ang);
        g.fillStyle = '#dff6ff';
        g.beginPath();
        g.moveTo(10 * s, 0);
        g.lineTo(0, -4 * s);
        g.lineTo(-8 * s, 0);
        g.lineTo(0, 4 * s);
        g.closePath();
        g.fill();
        break;
      default: {
        // fire / orb: a glowing ball with a trail
        const [core, edge] =
          p.kind === 'fire' ? ['255,236,180', '255,110,40'] : ['255,252,230', '255,214,120'];
        g.globalCompositeOperation = 'lighter';
        for (let k = 3; k >= 1; k--) {
          g.fillStyle = `rgba(${edge},${0.18 * (4 - k)})`;
          g.beginPath();
          g.arc(-Math.cos(ang) * k * 6 * s, -Math.sin(ang) * k * 6 * s, (7 - k) * s, 0, TAU);
          g.fill();
        }
        const gl = g.createRadialGradient(0, 0, 0, 0, 0, 10 * s);
        gl.addColorStop(0, `rgba(${core},1)`);
        gl.addColorStop(0.5, `rgba(${edge},0.85)`);
        gl.addColorStop(1, `rgba(${edge},0)`);
        g.fillStyle = gl;
        g.beginPath();
        g.arc(0, 0, 10 * s, 0, TAU);
        g.fill();
      }
    }
    g.restore();
  }

  private drawFx(g: CanvasRenderingContext2D, f: Fx): void {
    const s = this.s;
    const v = clamp01(f.t / f.dur);
    g.save();
    switch (f.k) {
      case 'slash': {
        g.translate(f.x, f.y);
        g.scale(f.dir, 1);
        g.globalAlpha = 1 - v;
        g.strokeStyle = f.col;
        g.lineWidth = 5 * s * (1 - v) + 1;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(-6 * s, 0, 20 * s, -1.2 + v * 0.4, 1.0 + v * 0.4);
        g.stroke();
        break;
      }
      case 'claw':
        g.translate(f.x, f.y);
        g.scale(f.dir, 1);
        g.globalAlpha = 1 - v;
        g.strokeStyle = f.col;
        g.lineWidth = 2.6 * s;
        g.lineCap = 'round';
        for (let k = -1; k <= 1; k++) {
          g.beginPath();
          g.moveTo(-8 * s + k * 6 * s, -12 * s);
          g.lineTo(6 * s + k * 6 * s, 12 * s);
          g.stroke();
        }
        break;
      case 'burst': {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 1 - v;
        const r = (8 + 22 * ease(v)) * s;
        const gl = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
        gl.addColorStop(0, 'rgba(255,255,255,0.95)');
        gl.addColorStop(0.4, f.col);
        gl.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gl;
        g.beginPath();
        g.arc(f.x, f.y, r, 0, TAU);
        g.fill();
        break;
      }
      case 'ring':
        g.globalAlpha = (1 - v) * 0.9;
        g.strokeStyle = f.col;
        g.lineWidth = 3 * s;
        g.beginPath();
        g.ellipse(f.x, f.y, (10 + 46 * v) * s, (3 + 12 * v) * s, 0, 0, TAU);
        g.stroke();
        break;
      case 'zap': {
        const pts = f.pts ?? [];
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 1 - v;
        for (const [col, lw] of [
          ['rgba(180,140,255,0.6)', 7],
          ['rgba(245,240,255,1)', 2.2],
        ] as const) {
          g.strokeStyle = col;
          g.lineWidth = lw * s;
          g.lineJoin = 'round';
          g.beginPath();
          for (let i = 0; i < pts.length; i += 2) {
            if (i === 0) g.moveTo(pts[i]!, pts[i + 1]!);
            else g.lineTo(pts[i]!, pts[i + 1]!);
          }
          g.stroke();
        }
        break;
      }
      case 'num': {
        const y = f.y - 26 * s * ease(v);
        g.globalAlpha = v < 0.7 ? 1 : 1 - (v - 0.7) / 0.3;
        const size = (f.big ? 17 : 13) * s * (v < 0.12 ? 0.7 + (v / 0.12) * 0.5 : 1.2 - Math.min(0.2, v));
        g.font = `900 ${size.toFixed(1)}px ${this.font}`;
        g.textAlign = 'center';
        g.lineWidth = 3.4;
        g.strokeStyle = 'rgba(10,18,30,0.85)';
        g.strokeText(f.text ?? '', f.x, y);
        g.fillStyle = f.big ? '#ffd23f' : f.col;
        g.fillText(f.text ?? '', f.x, y);
        break;
      }
      case 'puff':
        g.globalAlpha = (1 - v) * 0.8;
        g.fillStyle = f.col;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU;
          g.beginPath();
          g.arc(f.x + Math.cos(a) * 18 * s * v, f.y + Math.sin(a) * 6 * s * v, (6 - 3 * v) * s, 0, TAU);
          g.fill();
        }
        break;
      case 'spark': {
        const d = 26 * s * ease(v);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 1 - v;
        g.fillStyle = f.col;
        g.beginPath();
        g.arc(f.x + Math.cos(f.dir) * d, f.y + Math.sin(f.dir) * d, 1.8 * s, 0, TAU);
        g.fill();
        break;
      }
    }
    g.restore();
  }

  private drawBar(g: CanvasRenderingContext2D, u: Unit): void {
    const s = this.s;
    const p = this.pos(u);
    const tall =
      (u.f.kind === 'beast' ? (u.f.beast === 'wolf' ? 52 : u.f.beast === 'wraith' ? 84 : 92) : 74) *
      s *
      u.big;
    const w = 34 * s;
    const x = p.x - w / 2;
    const y = (u.dead ? u.hy : p.y) - tall;
    g.save();
    if (u.dead) g.globalAlpha = 1 - clamp01(u.deadT / 0.6);
    g.fillStyle = 'rgba(8,14,24,0.75)';
    rr(g, x - 1.5, y - 1.5, w + 3, 7, 3);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    rr(g, x, y, (w * Math.max(0, u.trail)) / 100, 4, 2);
    g.fill();
    if (u.hp > 0) {
      g.fillStyle = u.side === 'ally' ? '#4fe0a6' : '#ff5a6e';
      rr(g, x, y, (w * u.hp) / 100, 4, 2);
      g.fill();
    }
    g.restore();
  }

  private drawResult(g: CanvasRenderingContext2D): void {
    const r = this.result!;
    const { w, h } = this;
    const k = ease(clamp01(r.t / 0.35));
    const label = r.win ? this.text.victory : this.text.defeat;
    g.save();
    g.globalAlpha = k;
    g.translate(w / 2, h * 0.3);
    g.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k);
    const size = Math.round(Math.min(46, h * 0.2));
    g.font = `900 ${size}px Cinzel, ${this.font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = r.win ? 'rgba(255,190,90,0.9)' : 'rgba(120,190,255,0.8)';
    g.shadowBlur = 18;
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(10,18,30,0.8)';
    g.strokeText(label, 0, 0);
    g.fillStyle = r.win ? '#ffd27a' : '#bfe2ff';
    g.fillText(label, 0, 0);
    g.restore();
    if (r.win && r.t < 2.5 && this.rand() < 0.5) {
      // confetti of embers over the winners
      const a = this.units.filter((u) => u.side === 'ally' && !u.dead);
      const u = a[Math.floor(this.rand() * a.length)];
      if (u) {
        const p = this.chest(u);
        this.add(
          'spark',
          p.x,
          p.y - 20 * this.s,
          0.6,
          this.rand() < 0.5 ? '#ffd27a' : '#ff9a5a',
          this.rand() * TAU,
        );
      }
    }
  }
}
