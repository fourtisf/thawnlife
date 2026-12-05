/**
 * The battle stage: the fight as an animated army battle above the unit cards. Every hero leads a
 * squad of troops in their colours (Shieldwall infantry in front, Lancer cavalry on the flank,
 * Crossbows at the back; painters in `render/painters/fighters.ts`), frost beasts come with their packs
 * (wolves, wisps, ice golems) and arena rivals with troops of their own.
 *
 * The armies march in, then each hit of the replayed battle script becomes an attack: the leader
 * swings or shoots (a dash, an arrow, fireball, lightning arrow, light orb, bomb or ice shard)
 * while the squad charges, thrusts or looses a volley; the target flashes, is knocked back, shows
 * the damage, and loses soldiers as its HP drops. Between blows the front lines trade jabs and
 * the archers keep shooting. At the end the losers fall and the winners cheer. Purely visual: the
 * outcome comes from the rules (`battleScript`).
 */
import { GAME_DATA } from '@thawline/content';
import type { SquadSpec, TroopKind } from './army-model';
import {
  GOLEM_ICE,
  PACK_FUR,
  clamp01,
  drawBanner,
  drawCavalry,
  drawCrossbow,
  drawHero,
  drawInfantry,
  drawTitan,
  drawWolf,
  drawWraith,
  ease,
  paintField,
  rr,
  type Kit,
  type Pose,
} from '../render/painters/fighters';

export type { Fighter, SquadSpec } from './army-model';

const TAU = Math.PI * 2;

export type Side = 'ally' | 'enemy';
type Attack = 'sword' | 'hammer' | 'bomb' | 'fire' | 'bolt' | 'arrow' | 'orb' | 'bite' | 'shard' | 'slam';
type ProjKind = Attack | 'cbolt';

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

/** The armies march in for this long before the first blow (s). */
const INTRO = 1.3;
/** An ambient jab between blows (s). */
const POKE = 0.42;
/** Front line first, then the flank, then the back line. */
const RANK: Readonly<Record<TroopKind, number>> = { shield: 0, wolf: 0, lance: 1, golem: 1, bow: 2, wisp: 2 };
/** Spacing between soldiers in a squad (leader units). */
const SPACING: Readonly<Record<TroopKind, number>> = {
  shield: 16,
  bow: 15,
  lance: 30,
  wolf: 26,
  wisp: 20,
  golem: 24,
};
/** A soldier's size next to their leader. */
const MAN_SCALE: Readonly<Record<TroopKind, number>> = {
  shield: 0.7,
  lance: 0.68,
  bow: 0.7,
  wolf: 0.64,
  wisp: 0.56,
  golem: 0.52,
};
/** Troops that run all the way to the target; ranged ones loose a volley; the rest step in. */
const CHARGE = new Set<TroopKind>(['lance', 'wolf']);
const RANGED = new Set<TroopKind>(['bow', 'wisp']);
/** Where the squads stand on the ally side (the enemy mirrors): front line, near flank, back line. */
const SLOTS: readonly (readonly [number, number])[] = [
  [0.45, 0.79],
  [0.31, 0.93],
  [0.2, 0.665],
];

function heroKit(id: string): Kit {
  const H = (GAME_DATA.heroes as Readonly<Record<string, Kit | undefined>>)[id];
  return {
    col: H?.col ?? '#9fb6cc',
    col2: H?.col2 ?? '#24313e',
    hair: H?.hair ?? '#3a2a20',
    proj: H?.proj ?? '#ffffff',
  };
}

/** Out, hold, back: the shape of a dash or a lunge through `p` 0..1. */
const dash = (p: number): number => (p < 0.45 ? ease(p / 0.45) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45));

interface Act {
  t: number;
  dur: number;
  target: Unit;
  fired: boolean;
  impact: () => void;
}

/** The squad's part of an attack: a charge, a lunge or a volley. */
interface SquadAct {
  t: number;
  dur: number;
  target: Unit;
}

interface Man {
  /** Place in the formation behind the leader (leader units; +x = away from the enemy). */
  ox: number;
  oy: number;
  ph: number;
  /** How far behind the squad's move this soldier starts (s). */
  delay: number;
  dead: boolean;
  /** Time since falling (s); negative while the fall is still to come. */
  deadT: number;
  hurt: number;
  kb: number;
  /** Ambient jab progress (s); 0 = none. */
  poke: number;
  banner: boolean;
  /** Shot (or hit home) in the current squad move. */
  shot: boolean;
}

interface Unit {
  side: Side;
  idx: number;
  spec: SquadSpec;
  kit: Kit | null;
  troop: TroopKind;
  tier: number;
  attack: Attack;
  rank: number;
  /** The leader's home (CSS px); men stand behind it. */
  hx: number;
  hy: number;
  /** Nearer the viewer = bigger. */
  persp: number;
  big: number;
  hp: number;
  trail: number;
  dead: boolean;
  deadT: number;
  hurt: number;
  kb: number;
  act: Act | null;
  sq: SquadAct | null;
  ph: number;
  men: Man[];
}

interface Proj {
  kind: ProjKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  col: string;
  hit: () => void;
}

type FxKind = 'slash' | 'claw' | 'burst' | 'ring' | 'zap' | 'num' | 'puff' | 'spark' | 'dust';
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
  /** Shown as the armies meet. */
  fight?: string;
}

export class BattleStage {
  private readonly g: CanvasRenderingContext2D | null;
  private readonly units: Unit[];
  private readonly rivals: boolean;
  private projs: Proj[] = [];
  private fx: Fx[] = [];
  private snow: Flake[] = [];
  private bg: HTMLCanvasElement | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private s = 1;
  private time = 0;
  private introT = 0;
  private amb = 0.6;
  private shake = 0;
  private last = 0;
  private raf = 0;
  private stopped = false;
  private trimmed = false;
  private result: { win: boolean; t: number } | null = null;
  private font = 'Inter, system-ui, sans-serif';
  private seed = 7;
  private readonly pose: Pose = { t: 0, p: -1, walk: false, cheer: false, ph: 0 };

  constructor(
    private readonly cv: HTMLCanvasElement,
    allies: readonly SquadSpec[],
    enemies: readonly SquadSpec[],
    private readonly text: StageText,
  ) {
    this.g = cv.getContext('2d');
    this.rivals = enemies.some((q) => q.lead.kind === 'hero');
    this.units = [
      ...allies.map((q, i) => this.mkUnit('ally', i, q)),
      ...enemies.map((q, i) => this.mkUnit('enemy', i, q)),
    ];
    try {
      this.font = getComputedStyle(cv).fontFamily || this.font;
    } catch {
      /* not in a document */
    }
    if (!this.g) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  /** How long the armies march in before the first blow should land (ms). */
  get introMs(): number {
    return this.g ? INTRO * 1000 : 0;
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
    this.introT = Math.max(this.introT, INTRO);
    if (a.act) a.act.impact(); // a fast tick: land the previous blow now
    let landed = false;
    const impact = () => {
      if (landed) return; // once, whichever comes first: the blow, a projectile, a skip
      landed = true;
      this.land(a, d, hpAfter, dmg, crit, onImpact);
    };
    a.act = { t: 0, dur: Math.max(0.24, Math.min(0.5, durSec * 0.95)), target: d, fired: false, impact };
    if (a.men.some((m) => !m.dead)) {
      a.sq = { t: 0, dur: CHARGE.has(a.troop) ? 0.8 : RANGED.has(a.troop) ? 0.7 : 0.55, target: d };
      for (const m of a.men) {
        m.shot = false;
        m.poke = 0;
      }
    }
  }

  /** The end: the losing side falls, the winners cheer. */
  finish(win: boolean): void {
    for (const u of this.units) {
      if (u.act) u.act.impact();
      if (u.side === (win ? 'enemy' : 'ally')) {
        u.hp = 0;
        u.sq = null;
        if (!u.dead) this.fall(u);
        for (const m of u.men) if (!m.dead) this.kill(u, m, this.rand() * 0.5);
      }
    }
    this.result = { win, t: 0 };
  }

  /** Skip: drop every blow in flight and jump to the final HP. */
  skipTo(hp: { ally: number[]; enemy: number[] }): void {
    this.projs = [];
    this.introT = Math.max(this.introT, INTRO);
    for (const u of this.units) {
      u.act = null;
      u.sq = null;
      u.hp = hp[u.side][u.idx] ?? u.hp;
      u.trail = u.hp;
      this.casualties(u, true);
      if (u.hp <= 0 && !u.dead) this.fall(u);
    }
  }

  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
  }

  // ---------------------------------------------------------------- setup

  private mkUnit(side: Side, idx: number, q: SquadSpec): Unit {
    const f = q.lead;
    const men: Man[] = [];
    for (let j = 0; j < Math.max(0, Math.min(8, Math.round(q.size))); j++)
      men.push({
        ox: 0,
        oy: 0,
        ph: this.rand() * TAU,
        delay: Math.min(0.28, j * 0.035 + this.rand() * 0.06),
        dead: false,
        deadT: 0,
        hurt: 0,
        kb: 0,
        poke: 0,
        banner: false,
        shot: false,
      });
    return {
      side,
      idx,
      spec: q,
      kit: f.kind === 'hero' ? heroKit(f.id) : null,
      troop: q.troop,
      tier: q.tier,
      attack:
        f.kind === 'hero'
          ? (HERO_ATTACK[f.id] ?? 'sword')
          : f.beast === 'wraith'
            ? 'shard'
            : f.beast === 'titan'
              ? 'slam'
              : 'bite',
      rank: RANK[q.troop],
      hx: 0,
      hy: 0,
      persp: 1,
      big: f.kind === 'beast' ? (f.beast === 'titan' ? 1.35 : f.beast === 'wolf' ? 1.12 : 1.05) : 1,
      hp: 100,
      trail: 100,
      dead: false,
      deadT: 0,
      hurt: 0,
      kb: 0,
      act: null,
      sq: null,
      ph: idx * 1.7 + (side === 'enemy' ? 0.9 : 0),
      men,
    };
  }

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

  // ---------------------------------------------------------------- simulation

  private land(a: Unit, d: Unit, hpAfter: number, dmg: number, crit: boolean, done: () => void): void {
    const s = this.s * d.persp;
    d.hp = hpAfter;
    d.hurt = 0.22;
    d.kb = this.dir(a) * (crit ? 14 : 9) * s;
    for (const m of d.men)
      if (!m.dead) {
        m.hurt = 0.2;
        m.kb = this.dir(a) * (3 + this.rand() * 4) * s;
      }
    const p = this.chest(d);
    const col = a.kit?.proj ?? (a.attack === 'shard' ? '#bfeaff' : '#ffffff');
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
        this.shake = Math.max(this.shake, 6 * this.s);
        break;
      default:
        this.add('burst', p.x, p.y, 0.32, col, 1);
    }
    if (crit) this.shake = Math.max(this.shake, 4 * this.s);
    for (let k = 0; k < (crit ? 8 : 4); k++)
      this.add('spark', p.x, p.y, 0.35 + this.rand() * 0.2, col, this.rand() * TAU);
    const fx = this.add('num', p.x, p.y - 22 * s * d.big, 0.9, d.side === 'enemy' ? '#ffe08a' : '#ff9aa6', 1);
    fx.text = `-${dmg}${crit ? '!' : ''}`;
    fx.big = crit;
    this.casualties(d, false);
    if (hpAfter <= 0 && !d.dead) this.fall(d);
    done();
  }

  /** Soldiers fall as the squad's HP drops, the front ones first. */
  private casualties(u: Unit, quiet: boolean): void {
    const n = u.men.length;
    const alive = u.hp <= 0 ? 0 : Math.ceil((u.hp / 100) * n);
    for (let j = 0; j < n - alive; j++) {
      const m = u.men[j]!;
      if (m.dead) continue;
      if (quiet) {
        m.dead = true;
        m.deadT = 2;
      } else this.kill(u, m, this.rand() * 0.14);
    }
  }

  private kill(u: Unit, m: Man, delay: number): void {
    m.dead = true;
    m.deadT = -delay;
    m.poke = 0;
    m.kb = -this.dir(u) * (8 + this.rand() * 6) * this.s * u.persp;
  }

  private fall(u: Unit): void {
    u.dead = true;
    u.deadT = 0;
    u.act = null;
    u.sq = null;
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
    if (this.fx.length < 240 || (k !== 'spark' && k !== 'dust')) this.fx.push(f);
    return f;
  }

  /** Where a leader's chest is (hits land there), in CSS px. */
  private chest(u: Unit): { x: number; y: number } {
    const p = this.pos(u);
    const tall = u.spec.lead.kind === 'beast' && u.spec.lead.beast === 'wolf' ? 22 : 36;
    return { x: p.x, y: p.y - tall * this.s * u.persp * u.big };
  }

  /** How far a squad still has to march in (px, signed). */
  private march(u: Unit): number {
    if (this.introT >= INTRO) return 0;
    return -this.dir(u) * (1 - ease(this.marchV(u))) * this.w * 0.45;
  }

  private marchV(u: Unit): number {
    return clamp01((this.introT - u.rank * 0.12) / (INTRO - 0.36));
  }

  /** A leader's current position: home + the march + the melee dash + knockback. */
  private pos(u: Unit): { x: number; y: number } {
    let x = u.hx + u.kb + this.march(u);
    let y = u.hy;
    const A = u.act;
    if (A && MELEE.has(u.attack) && !u.dead) {
      const k = dash(clamp01(A.t / A.dur));
      const reach = u.attack === 'slam' ? 0.55 : 1;
      const tx = A.target.hx - this.dir(u) * (22 + 14 * A.target.big) * this.s * A.target.persp;
      x += (tx - u.hx) * k * reach;
      y += (A.target.hy - u.hy) * k * reach;
    }
    return { x, y };
  }

  /** A soldier's progress through the squad's move (0..1), or -1. */
  private manP(u: Unit, m: Man): number {
    if (m.dead && m.deadT >= 0) return -1;
    if (u.sq) {
      const p = (u.sq.t - m.delay) / u.sq.dur;
      return p >= 0 && p < 1 ? p : -1;
    }
    return m.poke > 0 ? Math.min(0.999, m.poke / POKE) : -1;
  }

  private manPos(u: Unit, m: Man): { x: number; y: number } {
    const k = this.s * u.persp;
    const dir = this.dir(u);
    let x = u.hx - dir * m.ox * k + this.march(u) + m.kb + u.kb * 0.4;
    let y = u.hy + m.oy * k;
    const S = u.sq;
    if (S && !(m.dead && m.deadT >= 0)) {
      const c = dash(clamp01((S.t - m.delay) / S.dur));
      if (CHARGE.has(u.troop)) {
        const tx = S.target.hx - dir * 26 * this.s * S.target.persp;
        x += (tx - u.hx) * c * 0.9;
        y += (S.target.hy - u.hy) * c * 0.55;
      } else if (!RANGED.has(u.troop)) x += dir * c * 12 * k;
    }
    return { x, y };
  }

  /** A soldier's chest (volleys aim there). */
  private manChest(u: Unit, m: Man): { x: number; y: number } {
    const p = this.manPos(u, m);
    const tall = u.troop === 'wolf' ? 22 : u.troop === 'lance' ? 44 : 30;
    return { x: p.x, y: p.y - tall * this.s * u.persp * MAN_SCALE[u.troop] };
  }

  /** Somewhere to aim at in `u`: a standing soldier, else the leader. */
  private aimAt(u: Unit): { x: number; y: number } {
    const alive = u.men.filter((m) => !m.dead);
    const m = alive[Math.floor(this.rand() * alive.length)];
    return m ? this.manChest(u, m) : this.chest(u);
  }

  private update(dt: number): void {
    this.time += dt;
    if (this.introT < INTRO + 1) this.introT += dt;
    this.shake *= Math.exp(-dt * 10);
    if (this.result) this.result.t += dt;
    const s = this.s;
    for (const u of this.units) {
      u.hurt = Math.max(0, u.hurt - dt);
      u.kb *= Math.exp(-dt * 9);
      if (u.trail > u.hp) u.trail = Math.max(u.hp, u.trail - Math.max(8, (u.trail - u.hp) * 3) * dt);
      if (u.dead) u.deadT += dt;
      // the leader's blow
      const A = u.act;
      if (A) {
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
      // the squad's move
      const S = u.sq;
      if (S) {
        S.t += dt;
        for (const m of u.men) {
          if (m.dead || m.shot) continue;
          const p = (S.t - m.delay) / S.dur;
          if (RANGED.has(u.troop) && p >= 0.3) {
            m.shot = true;
            this.volley(u, m, S.target);
          } else if (CHARGE.has(u.troop) && p >= 0.45) {
            // the charge hits home
            m.shot = true;
            const c = this.manChest(u, m);
            this.add('spark', c.x + this.dir(u) * 8 * s, c.y, 0.3, '#ffffff', this.rand() * TAU);
            this.add('dust', c.x, this.manPos(u, m).y, 0.5, '#e8f1fa', 1);
          } else if (!CHARGE.has(u.troop) && !RANGED.has(u.troop) && p >= 0.45) m.shot = true;
          if (CHARGE.has(u.troop) && p > 0.05 && p < 0.55 && this.rand() < dt * 9) {
            const q = this.manPos(u, m);
            this.add('dust', q.x, q.y, 0.5, '#e8f1fa', 1);
          }
        }
        if (S.t >= S.dur + 0.3) u.sq = null;
      }
      for (const m of u.men) {
        m.hurt = Math.max(0, m.hurt - dt);
        if (!m.dead) m.kb *= Math.exp(-dt * 8);
        if (m.dead) {
          const was = m.deadT;
          m.deadT += dt;
          if (was < 0 && m.deadT >= 0) {
            const q = this.manPos(u, m);
            if (u.troop === 'golem')
              for (let k = 0; k < 5; k++)
                this.add('spark', q.x, q.y - 14 * s, 0.45, '#dff6ff', this.rand() * TAU);
            this.add('puff', q.x, q.y - 4 * s, 0.5, '#eef6ff', 1);
          }
        }
        if (m.poke > 0) {
          const was = m.poke;
          m.poke += dt;
          if (RANGED.has(u.troop) && was < POKE * 0.3 && m.poke >= POKE * 0.3) {
            const foe = this.foeOf(u);
            if (foe) this.volley(u, m, foe);
          } else if (u.rank === 0 && was < POKE * 0.5 && m.poke >= POKE * 0.5) {
            const q = this.manChest(u, m);
            this.add(
              'spark',
              q.x + this.dir(u) * 26 * s * u.persp * MAN_SCALE[u.troop],
              q.y,
              0.25,
              '#fff6d8',
              this.rand() * TAU,
            );
          }
          if (m.poke >= POKE) m.poke = 0;
        }
      }
      // marching dust
      if (this.introT < INTRO && this.marchV(u) < 1 && this.rand() < dt * 10) {
        const alive = u.men.filter((m) => !m.dead);
        const m = alive[Math.floor(this.rand() * alive.length)];
        const q = m ? this.manPos(u, m) : this.pos(u);
        this.add('dust', q.x, q.y, 0.6, '#e8f1fa', 1);
      }
    }
    // the battle between the blows: jabs on the front lines, archers shooting
    this.amb -= dt;
    if (this.amb <= 0 && this.introT >= INTRO && !this.result) {
      this.amb = 0.22 + this.rand() * 0.35;
      const ready = this.units.filter((u) => !u.dead && !u.sq && u.men.some((m) => !m.dead && !m.poke));
      const u = ready[Math.floor(this.rand() * ready.length)];
      if (u) {
        const alive = u.men.filter((m) => !m.dead && !m.poke);
        const pick = RANGED.has(u.troop) ? alive : alive.slice(0, 2);
        const m = pick[Math.floor(this.rand() * pick.length)];
        if (m) m.poke = 0.0001;
      }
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

  private foeOf(u: Unit): Unit | undefined {
    const foes = this.units.filter((x) => x.side !== u.side && !x.dead);
    return foes[Math.floor(this.rand() * foes.length)];
  }

  /** The leader's own shot: it carries the blow. */
  private shoot(u: Unit, A: Act): void {
    const s = this.s * u.persp;
    const from = this.pos(u);
    const to = this.chest(A.target);
    const col = u.kit?.proj ?? '#bfeaff';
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

  /** A soldier's shot in a volley (or between the blows): a spark where it lands. */
  private volley(u: Unit, m: Man, target: Unit): void {
    const k = this.s * u.persp * MAN_SCALE[u.troop];
    const from = this.manPos(u, m);
    const to = this.aimAt(target);
    const wisp = u.troop === 'wisp';
    this.projs.push({
      kind: wisp ? 'shard' : 'cbolt',
      x0: from.x + this.dir(u) * 18 * k,
      y0: from.y - (wisp ? 40 : 34) * k,
      x1: to.x + (this.rand() - 0.5) * 8 * this.s,
      y1: to.y + (this.rand() - 0.5) * 8 * this.s,
      t: 0,
      dur: 0.32 + this.rand() * 0.12,
      col: wisp ? '#dff6ff' : '#3b2a1c',
      hit: () => this.add('spark', to.x, to.y, 0.3, wisp ? '#bfeaff' : '#fff2c8', this.rand() * TAU),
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

  /** Match the canvas to its box (and lay the armies out again when it changes). */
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
    this.s = Math.min(1.25, Math.max(0.6, Math.min(h / 250, w / 430)));
    if (!this.trimmed) {
      // a narrow stage holds smaller squads (the banner carrier at the back stays)
      this.trimmed = true;
      const cap = w < 520 ? 5 : 7;
      for (const u of this.units) if (u.men.length > cap) u.men = u.men.slice(u.men.length - cap);
      for (const u of this.units) {
        const last = u.men[u.men.length - 1];
        if (last && u.spec.lead.kind === 'hero') last.banner = true;
      }
    }
    this.layout();
    this.bg = paintField(w, h, dpr, this.rivals);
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
    for (const side of ['ally', 'enemy'] as const) {
      const list = this.units.filter((u) => u.side === side).sort((a, b) => a.rank - b.rank || a.idx - b.idx);
      list.forEach((u, i) => {
        const sl = SLOTS[Math.min(i, SLOTS.length - 1)]!;
        const fx = sl[0] - Math.max(0, i - (SLOTS.length - 1)) * 0.06;
        const x = w * fx;
        u.hx = side === 'ally' ? x : w - x;
        u.hy = h * sl[1];
        u.persp = 0.8 + 0.3 * ((sl[1] - 0.665) / (0.93 - 0.665));
        // the formation behind the leader, two rows deep, squeezed to fit the stage
        const n = u.men.length;
        const cols = Math.max(1, Math.ceil(n / 2));
        const room = (x - 8) / (this.s * u.persp);
        const lead = 20 * u.big;
        const sp = Math.max(9, Math.min(SPACING[u.troop], (room - lead) / (cols + 0.5)));
        u.men.forEach((m, j) => {
          const row = j % 2;
          m.ox = lead + Math.floor(j / 2) * sp + (row ? sp * 0.5 : 0);
          m.oy = row ? -8 : 5;
          if (u.troop === 'wisp') m.oy -= 4 + ((j * 7) % 5);
          if (u.troop === 'wolf') m.ox += ((j * 13) % 5) - 2;
        });
      });
    }
  }

  // ---------------------------------------------------------------- painting

  private draw(): void {
    const g = this.g!;
    const { w, h, dpr, s } = this;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (this.bg) g.drawImage(this.bg, 0, 0, w, h);
    if (this.shake > 0.3)
      g.translate(Math.sin(this.time * 93) * this.shake, Math.cos(this.time * 71) * this.shake * 0.6);
    // everyone, back to front
    const order: { y: number; u: Unit; m: Man | null }[] = [];
    for (const u of this.units) {
      order.push({ y: u.hy, u, m: null });
      for (const m of u.men) order.push({ y: u.hy + m.oy * s * u.persp, u, m });
    }
    order.sort((a, b) => a.y - b.y);
    // shadows, then hero auras
    g.fillStyle = 'rgba(30,50,75,0.26)';
    for (const o of order) {
      const u = o.u;
      if (o.m) {
        const m = o.m;
        if (m.dead && m.deadT > 1.5) continue;
        const p = this.manPos(u, m);
        const k = s * u.persp * MAN_SCALE[u.troop];
        const wide = u.troop === 'lance' || u.troop === 'wolf' ? 24 : u.troop === 'golem' ? 18 : 11;
        g.beginPath();
        g.ellipse(p.x, p.y + 1, wide * k, 3.6 * k, 0, 0, TAU);
        g.fill();
      } else {
        const p = this.pos(u);
        const k = s * u.persp * u.big;
        const lead = u.spec.lead;
        g.beginPath();
        g.ellipse(
          p.x,
          u.hy + 1,
          (lead.kind === 'beast' && lead.beast !== 'wraith' ? 26 : 16) * k,
          4.5 * k,
          0,
          0,
          TAU,
        );
        g.fill();
      }
    }
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const u of this.units) {
      if (!u.kit || u.dead) continue;
      const p = this.pos(u);
      const k = s * u.persp;
      g.globalAlpha = 0.3 + Math.sin(this.time * 3 + u.ph) * 0.1;
      g.strokeStyle = u.kit.col;
      g.lineWidth = 2.4 * k;
      g.beginPath();
      g.ellipse(p.x, u.hy, 20 * k, 6 * k, 0, 0, TAU);
      g.stroke();
    }
    g.restore();
    for (const o of order) {
      if (o.m) this.drawMan(g, o.u, o.m);
      else this.drawLeader(g, o.u);
    }
    for (const p of this.projs) this.drawProj(g, p);
    for (const f of this.fx) this.drawFx(g, f);
    for (const u of this.units) if (!u.dead || u.deadT < 0.6) this.drawBar(g, u);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (const fl of this.snow) {
      g.beginPath();
      g.arc(fl.x, fl.y, fl.r, 0, TAU);
      g.fill();
    }
    this.drawCall(g);
    if (this.result) this.drawResult(g);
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

  private winner(u: Unit): boolean {
    return !!this.result && !u.dead && u.side === (this.result.win ? 'ally' : 'enemy');
  }

  private drawLeader(g: CanvasRenderingContext2D, u: Unit): void {
    const k = this.s * u.persp * u.big;
    const p = this.pos(u);
    const dir = this.dir(u);
    g.save();
    g.translate(p.x, p.y);
    if (u.dead) {
      const e = ease(clamp01(u.deadT / 0.35));
      const lead = u.spec.lead;
      if (lead.kind === 'beast' && lead.beast === 'wolf') {
        // four legs: it collapses rather than topples
        g.rotate(-dir * 0.3 * e);
        g.scale(1, 1 - 0.45 * e);
      } else g.rotate(-dir * 1.35 * e);
      g.globalAlpha = 1 - 0.55 * clamp01(u.deadT / 0.6);
    }
    g.scale(k * dir, k);
    this.paintLeader(g, u);
    if (u.hurt > 0) {
      // the hit flash: the figure drawn again on top, added (brightened)
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha *= (u.hurt / 0.22) * 0.85;
      this.paintLeader(g, u);
    }
    g.restore();
  }

  private paintLeader(g: CanvasRenderingContext2D, u: Unit): void {
    const A = u.act;
    const pa = A && !u.dead ? clamp01(A.t / A.dur) : -1;
    const walk = !u.dead && this.introT < INTRO && this.marchV(u) < 1;
    const o = this.setPose(pa, walk, this.winner(u), u.ph);
    const lead = u.spec.lead;
    g.save();
    if (lead.kind === 'hero') drawHero(g, lead.id, u.kit!, o, MELEE.has(u.attack));
    else if (lead.beast === 'wraith') drawWraith(g, o);
    else if (lead.beast === 'titan') drawTitan(g, o);
    else drawWolf(g, o, !!A || walk);
    g.restore();
  }

  private drawMan(g: CanvasRenderingContext2D, u: Unit, m: Man): void {
    const falling = m.dead && m.deadT >= 0;
    if (falling && u.troop === 'wisp' && m.deadT > 0.6) return;
    const k = this.s * u.persp * MAN_SCALE[u.troop];
    const p = this.manPos(u, m);
    const dir = this.dir(u);
    g.save();
    g.translate(p.x, p.y);
    if (falling) {
      const e = ease(clamp01(m.deadT / 0.35));
      if (u.troop === 'wisp') g.globalAlpha = 1 - clamp01(m.deadT / 0.6);
      else {
        if (u.troop === 'wolf' || u.troop === 'lance') {
          // horses and wolves collapse rather than topple
          g.rotate(-dir * 0.3 * e);
          g.scale(1, 1 - 0.45 * e);
        } else g.rotate(-dir * 1.4 * e);
        g.globalAlpha = 1 - 0.55 * clamp01(m.deadT / 0.9);
      }
    }
    g.scale(k * dir, k);
    this.paintMan(g, u, m);
    if (m.hurt > 0 && !falling) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha *= (m.hurt / 0.2) * 0.8;
      this.paintMan(g, u, m);
    }
    g.restore();
  }

  private paintMan(g: CanvasRenderingContext2D, u: Unit, m: Man): void {
    const pm = this.manP(u, m);
    const walk = !m.dead && this.introT < INTRO && this.marchV(u) < 1;
    const cheer = this.winner(u) && !m.dead;
    const o = this.setPose(pm, walk, cheer, m.ph);
    const K = u.kit;
    g.save();
    switch (u.troop) {
      case 'shield':
      case 'lance':
      case 'bow': {
        if (!K) break;
        if (m.banner && !(m.dead && m.deadT >= 0)) {
          g.save();
          if (u.troop === 'lance') g.translate(-9, -44);
          else g.translate(-8, -20);
          drawBanner(g, K, u.troop, this.time, m.ph);
          g.restore();
        }
        if (u.troop === 'shield') drawInfantry(g, K, u.tier, o);
        else if (u.troop === 'bow') drawCrossbow(g, K, u.tier, o);
        else {
          const charge = pm >= 0 && u.sq ? (pm < 0.6 ? 1 : 1 - (pm - 0.6) / 0.4) : 0;
          drawCavalry(g, K, u.tier, o, charge);
        }
        break;
      }
      case 'wolf':
        drawWolf(g, o, walk || (pm >= 0 && !!u.sq), PACK_FUR);
        break;
      case 'wisp':
        drawWraith(g, o, true);
        break;
      case 'golem':
        drawTitan(g, o, GOLEM_ICE);
        break;
    }
    g.restore();
  }

  private drawProj(g: CanvasRenderingContext2D, p: Proj): void {
    const s = this.s;
    const v = clamp01(p.t / p.dur);
    const lob =
      p.kind === 'bomb'
        ? Math.sin(v * Math.PI) * 40 * s
        : p.kind === 'cbolt'
          ? Math.sin(v * Math.PI) * 22 * s
          : 0;
    const x = p.x0 + (p.x1 - p.x0) * v;
    const y = p.y0 + (p.y1 - p.y0) * v - lob;
    // the heading along the arc
    const dl =
      p.kind === 'cbolt' || p.kind === 'bomb'
        ? Math.cos(v * Math.PI) * (p.kind === 'bomb' ? 40 : 22) * s * Math.PI
        : 0;
    const ang = Math.atan2(p.y1 - p.y0 - dl, p.x1 - p.x0);
    g.save();
    g.translate(x, y);
    switch (p.kind) {
      case 'cbolt':
        g.rotate(ang);
        g.strokeStyle = 'rgba(255,255,255,0.35)';
        g.lineWidth = 3 * s;
        g.beginPath();
        g.moveTo(-12 * s, 0);
        g.lineTo(-4 * s, 0);
        g.stroke();
        g.strokeStyle = p.col;
        g.lineWidth = 1.6 * s;
        g.beginPath();
        g.moveTo(-8 * s, 0);
        g.lineTo(5 * s, 0);
        g.stroke();
        g.fillStyle = '#e6eef6';
        g.beginPath();
        g.moveTo(8 * s, 0);
        g.lineTo(4 * s, -2.4 * s);
        g.lineTo(4 * s, 2.4 * s);
        g.closePath();
        g.fill();
        break;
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
      case 'slash':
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
      case 'dust':
        g.globalAlpha = (1 - v) * 0.55;
        g.fillStyle = f.col;
        for (let k = 0; k < 3; k++) {
          g.beginPath();
          g.arc(
            f.x + (k - 1) * 5 * s * (0.5 + v),
            f.y - 3 * s - 8 * s * v * (k === 1 ? 1.3 : 1),
            (2.5 + 4 * v) * s,
            0,
            TAU,
          );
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
    const s = this.s * u.persp;
    const p = this.pos(u);
    const lead = u.spec.lead;
    const tall =
      (lead.kind === 'beast' ? (lead.beast === 'wolf' ? 54 : lead.beast === 'wraith' ? 86 : 94) : 82) *
      s *
      u.big;
    const w = 36 * s;
    const x = p.x - w / 2;
    const y = (u.dead ? u.hy : p.y) - tall;
    g.save();
    if (u.dead) g.globalAlpha = 1 - clamp01(u.deadT / 0.6);
    g.fillStyle = 'rgba(8,14,24,0.78)';
    rr(g, x - 1.5, y - 1.5, w + 3, 7.4, 3);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    rr(g, x, y, (w * Math.max(0, u.trail)) / 100, 4.4, 2);
    g.fill();
    if (u.hp > 0) {
      g.fillStyle = u.side === 'ally' ? '#4fe0a6' : '#ff5a6e';
      rr(g, x, y, (w * u.hp) / 100, 4.4, 2);
      g.fill();
    }
    g.restore();
  }

  /** "FIGHT!" as the armies meet. */
  private drawCall(g: CanvasRenderingContext2D): void {
    const label = this.text.fight;
    const t = this.introT - (INTRO - 0.15);
    if (!label || t < 0 || t > 0.8 || this.result) return;
    const { w, h } = this;
    const k = t < 0.15 ? ease(t / 0.15) : 1;
    g.save();
    g.globalAlpha = t > 0.55 ? 1 - (t - 0.55) / 0.25 : 1;
    g.translate(w / 2, h * 0.32);
    g.scale(1.6 - 0.6 * k, 1.6 - 0.6 * k);
    g.font = `900 ${Math.round(Math.min(40, h * 0.17))}px Cinzel, ${this.font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(255,120,60,0.9)';
    g.shadowBlur = 16;
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(10,18,30,0.85)';
    g.strokeText(label, 0, 0);
    g.fillStyle = '#ffb46a';
    g.fillText(label, 0, 0);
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
    const size = Math.round(Math.min(46, h * 0.19));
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
    if (r.win && r.t < 2.5 && this.rand() < 0.6) {
      // embers over the winners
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
