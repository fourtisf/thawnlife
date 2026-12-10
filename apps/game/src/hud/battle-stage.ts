/**
 * The battle stage: the fight as an animated army battle above the unit cards. Every hero leads a
 * squad of troops in their colours (Shieldwall infantry in front, Lancer cavalry on the flank,
 * Crossbows at the back; painters in `render/painters/fighters.ts`), frost beasts come with their packs
 * (wolves, wisps, ice golems) and arena rivals with troops of their own.
 *
 * The armies march in, then each hit of the replayed battle script becomes an attack: the leader
 * swings or shoots (a lunge with a wind-up and after-images, an arrow, fireball, lightning arrow,
 * light orb, bomb or ice shard, each leaving a streak) while the squad charges, thrusts or looses a
 * volley. A blow lands with a burst of light rays, a slash or claw marks, flying sparks, a brief
 * hit-stop and a shake (a crit also punches the camera in); the target flashes, is knocked back,
 * shows the damage (numbers never cover each other) and loses soldiers as its HP drops. Between
 * blows soldiers from the front lines run out and clash in the middle, and the archers keep
 * shooting. Heroes and their troops use skills (`skill`): the field dims, the caster lights up,
 * a banner shows the skill's name, then meteors, lightning, an arrow storm, a bomb, a quake, a
 * heal or a shield wall play on the squads it reaches. The fallen go down and fade away (the ice
 * titan and its golems shatter, wraiths thin into wisps). At the end the losers fall and the
 * winners cheer. Purely visual: the outcome comes from the rules (`battleScript`, `BattleReplay`).
 */
import type { SquadSpec, TroopKind } from './army-model';
import type { SkillFx } from './battle-replay';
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
  drawWyrm,
  ease,
  heroMuzzle,
  paintField,
  rr,
  type Kit,
  type Pose,
} from '../render/painters/fighters';
import { FrameCap } from '../render/adaptive';
import { heroKitOf } from '../render/painters/hero-looks';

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
  kenji: 'sword',
  solenne: 'sword',
  torvin: 'sword',
  zara: 'bomb',
  ivy: 'shard',
  pip: 'hammer',
  hal: 'sword',
  finn: 'arrow',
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
/**
 * Where the squads stand on the ally side (the enemy mirrors), by how many squads the side has:
 * front line, near flank, back line. The front lines keep a gap in the middle so the packs and
 * their numbers do not pile up on each other.
 */
const LANES: readonly (readonly (readonly [number, number])[])[] = [
  [[0.39, 0.8]],
  [
    [0.39, 0.73],
    [0.3, 0.92],
  ],
  [
    [0.39, 0.79],
    [0.31, 0.93],
    [0.22, 0.665],
  ],
];
/** How long a skill's name stays up (s). */
const BANNER = 1.35;

/** Out, hold, back: the shape of a dash or a lunge through `p` 0..1. */
const dash = (p: number): number => (p < 0.45 ? ease(p / 0.45) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45));
/** Fast start, soft landing. */
const outCubic = (v: number): number => 1 - (1 - v) ** 3;
/** Overshoots a little past 1 and settles (a number popping in). */
const outBack = (v: number): number => 1 + 2.7 * (v - 1) ** 3 + 1.7 * (v - 1) ** 2;
/**
 * A leader's melee lunge through `p` 0..1: a crouch back (wind-up), a burst forward, a hold
 * while the blow lands (it lands at 0.5), then the walk back. `lungeOut` is the way to the target
 * (0..1), `lungeBack` the wind-up's step back (0..1).
 */
const lungeOut = (p: number): number =>
  p < 0.16 ? 0 : p < 0.42 ? outCubic((p - 0.16) / 0.26) : p < 0.62 ? 1 : 1 - ease((p - 0.62) / 0.38);
const lungeBack = (p: number): number => (p < 0.16 ? ease(p / 0.16) : p < 0.24 ? 1 - (p - 0.16) / 0.08 : 0);
/** Two front-line soldiers run at each other and trade a blow between the big hits (s). */
const CLASH = 0.62;
/** How long the fallen stay on the field before they are gone (s): leaders, soldiers. */
const LEAD_GONE = 1.3;
const MAN_GONE = 1.05;
/** The Ice Wyrm (the alliance boss) towers over every squad on the stage. */
const WYRM_BIG = 1.8;
/** The ice titan and its golems shatter rather than topple; this fast (s). */
const CRUMBLE = 0.45;

interface Act {
  t: number;
  dur: number;
  target: Unit;
  fired: boolean;
  impact: () => void;
  /** A skill's wind-up: the leader swings where they stand (no dash). */
  inPlace?: boolean;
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
  /** Clash progress (s; 0 = none): the soldier runs to (cx, cy) and trades a blow there. */
  clash: number;
  cx: number;
  cy: number;
  /** This one of the pair shows the clash's sparks. */
  cfx: boolean;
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
  /** Lights up while using a skill (1 → 0). */
  glow: number;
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
  /** Bigger (meteors, the coal bomb), and how high a lobbed one flies (px at scale 1). */
  size?: number;
  lob?: number;
  /** The ground under a lobbed shot where it starts and lands (its shadow runs along it). */
  gy0?: number;
  gy1?: number;
}

type FxKind =
  | 'slash'
  | 'claw'
  | 'burst'
  | 'ring'
  | 'zap'
  | 'num'
  | 'puff'
  | 'spark'
  | 'dust'
  | 'pillar'
  | 'wave'
  | 'impact'
  | 'debris'
  | 'chunk'
  | 'smoke'
  | 'shock';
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
  /** Scale of a burst, ring, pillar, impact, chunk or smoke. */
  size?: number;
  /** Speed (px/s at scale 1) of debris and ice chunks, which fall as they fly. */
  v?: number;
  /** A number's push up out of the way of newer ones: now and where it is heading (px). */
  off?: number;
  offT?: number;
  /** A ground wave runs from (x, y) to here. */
  x2?: number;
  y2?: number;
  /** The squad a damage number belongs to (numbers on one squad stack). */
  key?: Unit;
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
  /** Shown instead when a fixed-length fight ends with both sides standing (the alliance boss). */
  end?: string;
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
  private result: { win: boolean; t: number; stand?: boolean } | null = null;
  private font = 'Inter, system-ui, sans-serif';
  private seed = 7;
  private readonly pose: Pose = { t: 0, p: -1, walk: false, cheer: false, ph: 0 };
  /** Things to do a moment from now on the stage's clock (a skill's beats). */
  private timers: { t: number; fn: () => void }[] = [];
  /** The skill name on screen. */
  private banner: { text: string; side: Side; t: number } | null = null;
  /** Guarded blows left, a shield's flash, stun time left, per side. */
  private guardN: Record<Side, number> = { ally: 0, enemy: 0 };
  private guardHit: Record<Side, number> = { ally: 0, enemy: 0 };
  private stunT: Record<Side, number> = { ally: 0, enemy: 0 };
  /** A white flash over the field (lightning, the bomb). */
  private flash = 0;
  /** Hit-stop: the stage all but freezes this long after a big blow lands (s). */
  private stopT = 0;
  /** A camera punch toward (zx, zy): extra zoom, easing back to 0. */
  private zoom = 0;
  private zx = 0;
  private zy = 0;
  /** Ally squads whose hero skill / troop skill is charged (a glow to tap). */
  private readyH = new Set<number>();
  private readyA = new Set<number>();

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

  /** How fast the stage's clock runs (the fight's speed: 1× is `BATTLE_PACE` of real time). */
  speed = 1;

  /** How long the armies march in before the first blow should land (ms of stage time). */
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
      a.sq = { t: 0, dur: CHARGE.has(a.troop) ? 0.8 : RANGED.has(a.troop) ? 0.7 : 0.62, target: d };
      for (const m of a.men) this.ready(m);
    }
  }

  /** A soldier joins the squad's move: whatever they were doing between the blows stops. */
  private ready(m: Man): void {
    m.shot = false;
    m.poke = 0;
    if (!m.dead) m.clash = 0;
  }

  /**
   * The end: the losing side falls, the winners cheer. `fall = false` (a fixed-length fight, the
   * alliance boss): nobody falls and the time-up call (`text.end`) shows.
   */
  finish(win: boolean, fall = true): void {
    this.timers = [];
    this.stunT = { ally: 0, enemy: 0 };
    this.readyH.clear();
    this.readyA.clear();
    for (const u of this.units) {
      if (u.act) u.act.impact();
      if (fall && u.side === (win ? 'enemy' : 'ally')) {
        u.hp = 0;
        u.sq = null;
        if (!u.dead) this.fall(u);
        for (const m of u.men) if (!m.dead) this.kill(u, m, this.rand() * 0.5);
      }
    }
    this.result = { win, t: 0, ...(fall ? {} : { stand: true }) };
  }

  /** Skip: drop every blow in flight and jump to the final HP. */
  skipTo(hp: { ally: number[]; enemy: number[] }): void {
    this.projs = [];
    this.timers = [];
    this.banner = null;
    this.guardN = { ally: 0, enemy: 0 };
    this.stunT = { ally: 0, enemy: 0 };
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

  // ---------------------------------------------------------------- skills

  /**
   * Squad `idx` of `side` uses a skill: its name in a banner, the caster lights up and the
   * skill's picture plays on `targets` (the squads it hits or heals). `onLand` runs once, when
   * the picture lands: the battle sheet shows the blows then (`blowAt`, `healAt`).
   */
  skill(
    side: Side,
    idx: number,
    fx: SkillFx,
    label: string,
    targets: readonly { side: Side; idx: number }[],
    onLand: () => void,
  ): void {
    const c = this.unit(side, idx);
    if (!c || !this.g || c.dead) {
      onLand();
      return;
    }
    this.introT = Math.max(this.introT, INTRO);
    if (c.act) c.act.impact();
    const s = this.s;
    const dir = this.dir(c);
    const hit = targets.map((x) => this.unit(x.side, x.idx)).filter((u): u is Unit => !!u && !u.dead);
    const foes = this.units.filter((u) => u.side !== side && !u.dead);
    const aim = hit.filter((u) => u.side !== side).length ? hit.filter((u) => u.side !== side) : foes;
    const mine = this.units.filter((u) => u.side === side && !u.dead);
    const front = aim.slice().sort((a, b) => a.rank - b.rank)[0];
    this.banner = { text: label, side, t: 0 };
    c.glow = 1;
    const windUp = (dur: number, dash = false) => {
      c.act = { t: 0, dur, target: front ?? c, fired: true, impact: () => {}, inPlace: !dash || !front };
    };
    const squad = (dur: number) => {
      if (!front || !c.men.some((m) => !m.dead)) return;
      c.sq = { t: 0, dur, target: front };
      for (const m of c.men) this.ready(m);
    };
    let at = 0.5;
    switch (fx) {
      case 'meteor':
        // fireballs out of the sky, two on every squad it hits
        windUp(0.5);
        at = 0.56;
        aim.forEach((u, i) => {
          for (let k = 0; k < 2; k++)
            this.later(0.1 + i * 0.06 + k * 0.12, () => {
              const x1 = u.hx + (k ? (this.rand() - 0.5) * 34 * s : 0);
              const y1 = u.hy - 6 * s;
              this.projs.push({
                kind: 'fire',
                x0: x1 - dir * 110 * s,
                y0: -30 * s,
                x1,
                y1,
                t: 0,
                dur: 0.42,
                col: '#ff8a3d',
                size: k ? 1.3 : 2,
                hit: () => this.boom(x1, y1, '#ff9a4a', k ? 0.7 : 1.1),
              });
            });
        });
        break;
      case 'thunder':
        windUp(0.45);
        at = 0.34;
        aim.forEach((u, i) =>
          this.later(0.16 + i * 0.08, () => {
            const p = this.chest(u);
            this.add('zap', p.x, u.hy - 4 * s, 0.34, '#d9c8ff', 1);
            this.add('zap', p.x + (this.rand() - 0.5) * 24 * s, u.hy - 4 * s, 0.26, '#d9c8ff', 1);
            this.add('burst', p.x, p.y, 0.34, 'rgba(200,170,255,0.9)', 1).size = 1.5;
            this.add('impact', p.x, p.y, 0.3, '#d9c8ff', 1).size = 1.2;
            this.add('shock', u.hx, u.hy, 0.4, '#c9b8ff', 1).size = 0.9;
            this.flash = Math.max(this.flash, 0.16);
            this.shake = Math.max(this.shake, 4 * s);
            this.punch(p.x, p.y, 0.05, 0.02);
          }),
        );
        break;
      case 'slam': {
        // the shield bash: a dash into the front squad, a shockwave, everyone dazed
        windUp(0.6, true);
        at = 0.3;
        this.later(0.3, () => {
          if (!front) return;
          const p = this.chest(front);
          this.add('ring', front.hx, front.hy, 0.6, '#ffe7a8', 1).size = 2;
          this.add('shock', front.hx, front.hy, 0.5, '#ffe7a8', 1).size = 1.6;
          this.add('burst', p.x, p.y, 0.36, '#fff1c8', 1).size = 1.5;
          this.add('impact', p.x, p.y, 0.32, '#ffe7a8', 1).size = 1.6;
          this.debris(p.x, p.y, '#fff1c8', 10, -dir);
          for (const u of aim) if (u !== front) this.add('ring', u.hx, u.hy, 0.5, '#ffe7a8', 1);
          this.shake = Math.max(this.shake, 8 * s);
          this.punch(p.x, p.y, 0.08, 0.04);
        });
        break;
      }
      case 'arrows':
        windUp(0.45);
        at = 0.6;
        for (let k = 0; k < 18; k++)
          this.later(0.08 + k * 0.025, () => {
            const u = aim[k % Math.max(1, aim.length)];
            if (!u) return;
            const to = this.aimAt(u);
            this.projs.push({
              kind: 'arrow',
              x0: to.x - dir * (70 + this.rand() * 50) * s,
              y0: -20 * s - this.rand() * 30 * s,
              x1: to.x + (this.rand() - 0.5) * 14 * s,
              y1: to.y,
              t: 0,
              dur: 0.38,
              col: c.kit?.proj ?? '#ffffff',
              hit: () => this.add('spark', to.x, to.y, 0.3, '#fff2c8', this.rand() * TAU),
            });
          });
        break;
      case 'heal': {
        windUp(0.5);
        at = 0.4;
        const who = hit.filter((u) => u.side === side);
        (who.length ? who : mine).forEach((u, i) =>
          this.later(0.1 + i * 0.07, () => {
            this.add('pillar', u.hx, u.hy, 1.1, '#9dffc0', 1);
            for (let k = 0; k < 7; k++)
              this.add(
                'spark',
                u.hx + (this.rand() - 0.5) * 50 * s,
                u.hy - this.rand() * 34 * s,
                0.8,
                '#c8ffd8',
                -Math.PI / 2 + (this.rand() - 0.5) * 0.6,
              );
          }),
        );
        break;
      }
      case 'bomb':
      case 'potion': {
        // a big coal bomb (or Zara's giant potion) lobbed into the middle of them
        const pot = fx === 'potion';
        windUp(0.45);
        at = 0.78;
        const mid = aim[Math.floor(aim.length / 2)] ?? front;
        if (!mid) break;
        this.later(0.18, () => {
          const from = this.pos(c);
          const x1 = mid.hx;
          const y1 = mid.hy - 6 * s;
          this.projs.push({
            kind: 'bomb',
            x0: from.x + dir * 14 * s,
            y0: from.y - 40 * s,
            x1,
            y1,
            t: 0,
            dur: 0.6,
            col: pot ? '#5ad06a' : '#2b2f36',
            size: 2,
            lob: 80,
            gy0: c.hy,
            gy1: mid.hy,
            hit: () => {
              this.boom(x1, y1, pot ? '#9dff6a' : '#ffb35a', 1.6);
              for (const u of aim)
                if (u !== mid) this.boom(u.hx, u.hy - 6 * s, pot ? '#6ae05a' : '#ff9a4a', 0.8);
              if (pot)
                for (let k = 0; k < 8; k++)
                  this.add('spark', x1, y1 - 10 * s, 0.7, k % 2 ? '#e8a0ff' : '#c8ff9a', (k / 8) * TAU);
              this.flash = Math.max(this.flash, 0.12);
            },
          });
        });
        break;
      }
      case 'quake':
        // the hammer hits the ground where Dax stands; the quake runs out to the enemy
        windUp(0.5);
        at = 0.55;
        this.later(0.25, () => {
          this.add('ring', c.hx, c.hy, 0.6, '#e6eef6', 1).size = 1.8;
          this.add('shock', c.hx, c.hy, 0.5, '#cfe6ff', 1).size = 1.5;
          this.add('dust', c.hx, c.hy, 0.7, '#e8f1fa', 1);
          this.debris(c.hx, c.hy - 4 * s, '#e8f1fa', 8, 0);
          this.shake = Math.max(this.shake, 7 * s);
          this.punch(c.hx, c.hy - 30 * s, 0.06, 0.025);
          for (const u of aim) {
            const f = this.add('wave', c.hx, c.hy, 0.32, '#cfe6ff', 1);
            f.x2 = u.hx;
            f.y2 = u.hy;
          }
        });
        this.later(0.55, () => {
          for (const u of aim) {
            this.add('ring', u.hx, u.hy, 0.45, '#cfe6ff', 1);
            this.debris(u.hx, u.hy - 4 * s, '#e8f1fa', 5, 0);
          }
        });
        break;
      case 'blades': {
        // Ash Cyclone: a dash into the front line, then fiery crescent slashes on every squad
        windUp(0.6, true);
        at = 0.42;
        const tint = c.kit?.col ?? '#ff6a4a';
        for (let k = 0; k < 10; k++)
          this.add(
            'spark',
            c.hx + Math.cos((k / 10) * TAU) * 26 * s,
            c.hy - 30 * s + Math.sin((k / 10) * TAU) * 14 * s,
            0.6,
            '#ffb08a',
            (k / 10) * TAU + Math.PI / 2,
          );
        aim.forEach((u, i) => {
          for (let k = 0; k < 3; k++)
            this.later(0.22 + i * 0.06 + k * 0.07, () => {
              const p = this.chest(u);
              const f = this.add(
                'slash',
                p.x + (this.rand() - 0.5) * 16 * s,
                p.y + (k - 1) * 8 * s,
                0.32,
                k === 1 ? '#fff1c8' : tint,
                k % 2 ? -dir : dir,
              );
              f.size = 1.3 + k * 0.15;
              if (k === 2) {
                this.add('ring', u.hx, u.hy, 0.45, '#ff9a6a', 1).size = 1.2;
                this.add('impact', p.x, p.y, 0.3, '#ffd2a8', 1).size = 1.4;
                this.debris(p.x, p.y, '#ffb08a', 6, dir);
              }
            });
        });
        this.later(0.36, () => {
          this.flash = Math.max(this.flash, 0.1);
          this.shake = Math.max(this.shake, 6 * s);
          if (front) {
            const p = this.chest(front);
            this.punch(p.x, p.y, 0.07, 0.035);
          }
        });
        break;
      }
      case 'sunburst': {
        // Solar Flare: a sun flares over the caster, then pillars of light strike every squad
        windUp(0.55);
        at = 0.5;
        this.add('burst', c.hx, c.hy - 70 * s, 0.7, '#fff2a8', 1).size = 2.2;
        this.add('ring', c.hx, c.hy - 70 * s, 0.6, '#ffd27a', 1).size = 1.4;
        aim.forEach((u, i) =>
          this.later(0.25 + i * 0.07, () => {
            const p = this.chest(u);
            this.add('pillar', u.hx, u.hy, 0.9, '#ffe27a', 1);
            this.add('burst', p.x, p.y, 0.4, '#fff2a8', 1).size = 1.5;
            this.add('ring', u.hx, u.hy, 0.5, '#ffd27a', 1).size = 1.3;
            for (let k = 0; k < 5; k++) this.add('spark', p.x, p.y, 0.5, '#fff6c8', (k / 5) * TAU);
          }),
        );
        this.later(0.25, () => {
          this.flash = Math.max(this.flash, 0.28);
          this.shake = Math.max(this.shake, 4 * s);
        });
        break;
      }
      case 'pack':
        // Wolf Pack: snow wolves leap onto each squad, one bite after another
        windUp(0.5);
        at = 0.45;
        aim.forEach((u, i) => {
          for (let k = 0; k < 2; k++)
            this.later(0.15 + i * 0.1 + k * 0.12, () => {
              const p = this.chest(u);
              this.add(
                'claw',
                p.x + (k ? 8 : -8) * s,
                p.y + (k ? 6 : -4) * s,
                0.36,
                '#e6f0f8',
                k ? -dir : dir,
              ).size = 1.4;
              this.add('puff', u.hx - dir * 18 * s, u.hy - 4 * s, 0.5, '#eef6ff', 1);
              if (k) {
                this.add('ring', u.hx, u.hy, 0.45, '#cfe2f2', 1);
                this.debris(p.x, p.y, '#e6f0f8', 5, dir);
                this.shake = Math.max(this.shake, 4 * s);
              }
            });
        });
        break;
      case 'roots':
        // Thorn Roots: the ground ripples out and roots burst up under every squad
        windUp(0.5);
        at = 0.5;
        this.add('ring', c.hx, c.hy, 0.6, '#9dff7a', 1).size = 1.6;
        aim.forEach((u, i) => {
          this.later(0.2 + i * 0.07, () => {
            const f = this.add('wave', c.hx, c.hy, 0.3, '#78c850', 1);
            f.x2 = u.hx;
            f.y2 = u.hy;
          });
          this.later(0.45 + i * 0.07, () => {
            this.add('ring', u.hx, u.hy, 0.55, '#78c850', 1).size = 1.4;
            this.add('shock', u.hx, u.hy, 0.5, '#9dff7a', 1).size = 1.1;
            this.debris(u.hx, u.hy - 2 * s, '#5a9a3a', 8, 0);
            for (let k = 0; k < 6; k++)
              this.add(
                'spark',
                u.hx + (this.rand() - 0.5) * 40 * s,
                u.hy - this.rand() * 10 * s,
                0.6,
                '#c8ff9a',
                -Math.PI / 2 + (this.rand() - 0.5) * 0.5,
              );
          });
        });
        break;
      case 'flare': {
        // Flare Shot: a flare arcs over the enemy and bursts in a blinding flash
        windUp(0.4);
        at = 0.62;
        const mid = aim[Math.floor(aim.length / 2)] ?? front;
        if (!mid) break;
        this.later(0.12, () => {
          const from = this.pos(c);
          const x1 = mid.hx;
          const y1 = mid.hy - 60 * s;
          this.projs.push({
            kind: 'orb',
            x0: from.x + dir * 10 * s,
            y0: from.y - 36 * s,
            x1,
            y1,
            t: 0,
            dur: 0.45,
            col: '#fff4b0',
            size: 1.4,
            hit: () => {
              this.add('burst', x1, y1, 0.5, '#fff8d0', 1).size = 2.4;
              this.add('ring', x1, y1, 0.6, '#fff4b0', 1).size = 2;
              for (let k = 0; k < 12; k++) this.add('spark', x1, y1, 0.7, '#fff4b0', (k / 12) * TAU);
              for (const u of aim) this.add('ring', u.hx, u.hy, 0.5, '#fff4b0', 1);
              this.flash = Math.max(this.flash, 0.35);
            },
          });
        });
        break;
      }
      case 'chop':
        // Timber: one huge axe swing into the front squad; the shock runs through the rest
        windUp(0.6, true);
        at = 0.32;
        this.later(0.3, () => {
          if (!front) return;
          const p = this.chest(front);
          this.add('slash', p.x, p.y, 0.36, '#ffd0a0', dir).size = 2;
          this.add('impact', p.x, p.y, 0.32, '#ffe2c0', 1).size = 1.6;
          this.debris(p.x, p.y, '#c8945a', 12, dir);
          for (const u of aim) {
            this.add('shock', u.hx, u.hy, 0.45, '#ffd0a0', 1).size = 1.2;
            if (u !== front) {
              const q = this.chest(u);
              this.add('slash', q.x, q.y, 0.3, '#ffd0a0', dir).size = 1.2;
            }
          }
          this.shake = Math.max(this.shake, 8 * s);
          this.punch(p.x, p.y, 0.08, 0.04);
        });
        break;
      case 'stew': {
        // Hot Stew: a warm glow and steam rising off every allied squad
        windUp(0.5);
        at = 0.4;
        const who = hit.filter((u) => u.side === side);
        (who.length ? who : mine).forEach((u, i) =>
          this.later(0.1 + i * 0.07, () => {
            this.add('pillar', u.hx, u.hy, 1, '#ffc27a', 1);
            for (let k = 0; k < 4; k++)
              this.add(
                'smoke',
                u.hx + (this.rand() - 0.5) * 40 * s,
                u.hy - 20 * s - this.rand() * 20 * s,
                1,
                'rgba(255,244,230,0.45)',
                1,
              ).size = 0.6;
            for (let k = 0; k < 5; k++)
              this.add(
                'spark',
                u.hx + (this.rand() - 0.5) * 44 * s,
                u.hy - this.rand() * 30 * s,
                0.8,
                '#ffe0b0',
                -Math.PI / 2 + (this.rand() - 0.5) * 0.6,
              );
          }),
        );
        break;
      }
      case 'wall':
        squad(0.5);
        at = 0.3;
        this.later(0.3, () => {
          for (const u of mine) this.add('ring', u.hx, u.hy, 0.5, '#9fd8ff', 1).size = 1.3;
        });
        break;
      case 'charge':
        squad(0.85);
        at = 0.45;
        break;
      case 'volley': {
        at = 0.55;
        const shooters = c.men.filter((m) => !m.dead);
        shooters.forEach((m, j) => {
          for (let k = 0; k < 2; k++)
            this.later(0.06 + j * 0.03 + k * 0.14, () => {
              const u = aim[(j + k) % Math.max(1, aim.length)];
              if (u && !m.dead) this.volley(c, m, u);
            });
        });
        break;
      }
    }
    let landed = false;
    this.later(at, () => {
      if (landed) return;
      landed = true;
      onLand();
    });
  }

  /** A skill's blow on squad `idx` of `side`: it drops to `hpAfter` (a big gold number). */
  blowAt(side: Side, idx: number, hpAfter: number, dmg: number): void {
    const d = this.unit(side, idx);
    if (!d || !this.g) return;
    this.struck(d, -this.dir(d), hpAfter, dmg, true);
    const p = this.chest(d);
    this.add('impact', p.x, p.y, 0.26, '#ffe7a8', 1).size = 1.1;
    this.punch(p.x, p.y, 0.07, 0.025);
  }

  /** A heal on squad `idx` of `side`: up to `hpAfter`; fallen soldiers stand up again. */
  healAt(side: Side, idx: number, hpAfter: number, amount: number): void {
    const u = this.unit(side, idx);
    if (!u || !this.g || u.dead) return;
    u.hp = hpAfter;
    u.trail = hpAfter;
    const n = u.men.length;
    const alive = Math.ceil((hpAfter / 100) * n);
    for (let j = n - 1; j >= Math.max(0, n - alive); j--) {
      const m = u.men[j]!;
      if (!m.dead) continue;
      m.dead = false;
      m.deadT = 0;
      m.kb = 0;
      m.hurt = 0.4;
      const q = this.manPos(u, m);
      this.add('spark', q.x, q.y - 14 * this.s, 0.6, '#c8ffd8', -Math.PI / 2);
    }
    this.number(u, `+${amount}`, '#7dffb0', false);
  }

  /** Blows the side still takes at half (a shield dome over its squads while > 0). */
  setGuard(side: Side, n: number): void {
    this.guardN[side] = Math.max(0, n);
  }

  /** The side's leaders see stars for `sec` (and their troops stop jabbing). */
  stun(side: Side, sec: number): void {
    this.stunT[side] = Math.max(this.stunT[side], sec);
  }

  /** Ally squad `idx`: its hero skill / troop skill is charged (a glow to tap). */
  setReady(idx: number, hero: boolean, troops: boolean): void {
    if (hero) this.readyH.add(idx);
    else this.readyH.delete(idx);
    if (troops) this.readyA.add(idx);
    else this.readyA.delete(idx);
  }

  /** What is under a tap at (x, y) (CSS px in the canvas): a leader or their troops. */
  pick(x: number, y: number): { side: Side; idx: number; part: 'lead' | 'men' } | null {
    let best: { side: Side; idx: number; part: 'lead' | 'men' } | null = null;
    let bd = Infinity;
    for (const u of this.units) {
      if (u.dead) continue;
      const k = this.s * u.persp;
      const p = this.pos(u);
      const dl = Math.hypot(x - p.x, (y - (p.y - 30 * k * u.big)) * 0.75);
      if (dl < 36 * k * u.big && dl < bd) {
        bd = dl;
        best = { side: u.side, idx: u.idx, part: 'lead' };
      }
      for (const m of u.men) {
        if (m.dead) continue;
        const q = this.manPos(u, m);
        const d = Math.hypot(x - q.x, (y - (q.y - 14 * k)) * 0.75) + 6;
        if (d < 26 * k && d < bd) {
          bd = d;
          best = { side: u.side, idx: u.idx, part: 'men' };
        }
      }
    }
    return best;
  }

  /** An explosion on the ground at (x, y): a fireball, a shockwave, flying bits and smoke. */
  private boom(x: number, y: number, col: string, k: number): void {
    const s = this.s;
    this.add('burst', x, y - 10 * s, 0.42, col, 1).size = 1.6 * k;
    this.add('impact', x, y - 12 * s, 0.3, col, 1).size = 1.3 * k;
    this.add('shock', x, y, 0.45, col, 1).size = 1.1 * k;
    this.add('ring', x, y, 0.5, col, 1).size = k;
    this.debris(x, y - 8 * s, col, Math.round(9 * k), 0);
    for (let i = 0; i < Math.round(3 + 2 * k); i++) {
      const f = this.add(
        'smoke',
        x + (this.rand() - 0.5) * 30 * s * k,
        y - 6 * s - this.rand() * 14 * s * k,
        0.9 + this.rand() * 0.5,
        this.rand() < 0.5 ? 'rgba(96,102,116,0.3)' : 'rgba(150,156,170,0.32)',
        1,
      );
      f.size = (0.5 + this.rand() * 0.4) * k;
    }
    this.add('dust', x, y, 0.6, '#e8f1fa', 1);
    this.shake = Math.max(this.shake, 5 * k * s);
    this.punch(x, y - 20 * s, 0.05 * Math.min(1.4, k), 0.022 * Math.min(1.4, k));
  }

  /** Bits flying out of a hit, falling as they go: `dir` -1/1 sprays them that way, 0 all round. */
  private debris(x: number, y: number, col: string, n: number, dir: number): void {
    for (let i = 0; i < n; i++) {
      const a = dir
        ? (dir > 0 ? 0 : Math.PI) + (this.rand() - 0.5) * 1.9 - dir * 0.35
        : -Math.PI * (0.08 + this.rand() * 0.84);
      const f = this.add('debris', x, y, 0.35 + this.rand() * 0.3, col, a);
      f.v = 120 + this.rand() * 170;
    }
  }

  /** Hit-stop for `stop` s and a camera punch toward (x, y). */
  private punch(x: number, y: number, stop: number, zoom: number): void {
    this.stopT = Math.max(this.stopT, stop);
    if (zoom >= this.zoom) {
      this.zoom = zoom;
      this.zx = Math.max(this.w * 0.3, Math.min(this.w * 0.7, x));
      this.zy = Math.max(this.h * 0.35, Math.min(this.h * 0.8, y));
    }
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
        clash: 0,
        cx: 0,
        cy: 0,
        cfx: false,
        banner: false,
        shot: false,
      });
    return {
      side,
      idx,
      spec: q,
      kit: f.kind === 'hero' ? heroKitOf(f.id, side === 'ally') : null,
      troop: q.troop,
      tier: q.tier,
      attack:
        f.kind === 'hero'
          ? (HERO_ATTACK[f.id] ?? 'sword')
          : f.beast === 'wraith' || f.beast === 'wyrm'
            ? 'shard'
            : f.beast === 'titan'
              ? 'slam'
              : 'bite',
      rank: RANK[q.troop],
      hx: 0,
      hy: 0,
      persp: 1,
      big:
        f.kind === 'beast'
          ? f.beast === 'wyrm'
            ? WYRM_BIG
            : f.beast === 'titan'
              ? 1.35
              : f.beast === 'wolf'
                ? 1.12
                : 1.05
          : 1,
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
      glow: 0,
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
    const dir = this.dir(a);
    this.struck(d, dir, hpAfter, dmg, crit);
    const p = this.chest(d);
    const col = a.kit?.proj ?? (a.attack === 'shard' ? '#bfeaff' : '#ffffff');
    // the blow's colour: the hero's own, ice for the frost beasts
    const tint = a.kit?.col ?? (a.attack === 'bite' ? '#cfe2f2' : '#bfeaff');
    switch (a.attack) {
      case 'sword':
      case 'hammer': {
        const f = this.add('slash', p.x, p.y, 0.3, tint, dir);
        f.size = crit ? 1.35 : 1.1;
        if (a.attack === 'hammer') {
          this.add('ring', d.hx, d.hy, 0.4, '#e6eef6', 1);
          this.add('shock', d.hx, d.hy, 0.4, '#e6eef6', 1).size = 0.9;
        }
        break;
      }
      case 'bite':
        this.add('claw', p.x, p.y, 0.32, tint, dir).size = crit ? 1.3 : 1.1;
        break;
      case 'slam':
        this.add('ring', d.hx, d.hy, 0.5, '#bfeaff', 1);
        this.add('shock', d.hx, d.hy, 0.45, '#bfeaff', 1).size = 1.3;
        this.add('burst', p.x, p.y + 10 * s, 0.32, '#dff6ff', 1);
        this.shake = Math.max(this.shake, 6 * this.s);
        break;
      default:
        this.add('burst', p.x, p.y, 0.32, col, 1);
    }
    this.add('impact', p.x, p.y, crit ? 0.3 : 0.22, a.kit?.proj ?? '#dff6ff', 1).size = crit ? 1.45 : 0.95;
    this.debris(p.x, p.y, col, crit ? 9 : 5, dir);
    if (crit) this.shake = Math.max(this.shake, 5 * this.s);
    else this.shake = Math.max(this.shake, 2.2 * this.s);
    this.punch(p.x, p.y, crit ? 0.1 : 0.05, crit ? 0.035 : 0);
    if (this.guardN[d.side] > 0 || this.guardHit[d.side] > 0) this.guardHit[d.side] = 0.3;
    done();
  }

  /** `d` takes a blow from the `from` direction (+1 = pushed right): HP, flash, number, losses. */
  private struck(d: Unit, from: number, hpAfter: number, dmg: number, crit: boolean): void {
    const s = this.s * d.persp;
    d.hp = hpAfter;
    d.hurt = 0.22;
    d.kb = from * (crit ? 18 : 11) * s;
    for (const m of d.men)
      if (!m.dead) {
        m.hurt = 0.2;
        m.kb = from * (4 + this.rand() * 5) * s;
      }
    this.number(d, `-${dmg}${crit ? '!' : ''}`, d.side === 'enemy' ? '#ffe08a' : '#ff9aa6', crit);
    this.casualties(d, false);
    if (hpAfter <= 0 && !d.dead) this.fall(d);
  }

  /**
   * A number's height over the field at progress `v`. Every number rises at the same steady rate,
   * so numbers kept apart when they appear stay apart.
   */
  private numY(f: Fx, v = clamp01(f.t / f.dur)): number {
    return f.y + (f.off ?? 0) - 26 * this.s * v;
  }

  /** Half a number's width (px), near enough to keep them apart. */
  private numHalf(text: string, big: boolean): number {
    return (text.length * (big ? 5.8 : 4.6) + 4) * this.s;
  }

  /**
   * A number over a squad. Numbers never cover each other: the newest stays where the hit was
   * and the ones already up (over this squad or a neighbour) are pushed up out of its way.
   */
  private number(u: Unit, text: string, col: string, big: boolean): void {
    const s = this.s * u.persp;
    const p = this.chest(u);
    const x = p.x + (this.rand() - 0.5) * 14 * s;
    // over the head (a hero's big chibi head stands taller than the chest)
    const y = Math.max(46 * this.s, p.y - (u.kit ? 32 : 26) * s * u.big);
    const fx = this.add('num', x, y, 1.05, col, 1);
    fx.text = text;
    fx.big = big;
    fx.key = u;
    fx.off = 0;
    fx.offT = 0;
    this.settleNums(fx);
  }

  /**
   * Keeps the numbers on screen apart: `first` stays put, then from the bottom up each one that
   * would overlap a number already placed (side by side and less than a line apart) is pushed
   * up just above it. Every number rises at the same rate, so once apart they stay apart.
   */
  private settleNums(first: Fx): void {
    // where a number will be once it has caught up with its push
    const at = (f: Fx) => this.numY(f) + ((f.offT ?? 0) - (f.off ?? 0));
    const line = (f: Fx) => (f.big ? 23 : 18) * this.s;
    const rest = this.fx
      .filter((f) => f.k === 'num' && f !== first && f.t < f.dur * 0.85)
      .sort((a, b) => at(b) - at(a));
    const placed: Fx[] = [first];
    for (const f of rest) {
      const half = this.numHalf(f.text ?? '', !!f.big);
      // push it up past every placed number it overlaps (each push can reveal another)
      for (let pass = 0; pass < placed.length; pass++) {
        let moved = false;
        for (const q of placed) {
          if (Math.abs(q.x - f.x) >= half + this.numHalf(q.text ?? '', !!q.big)) continue;
          const gap = Math.max(line(f), line(q));
          const d = at(f) - at(q);
          if (d > -gap && d < gap) {
            f.offT = (f.offT ?? 0) - (d + gap);
            moved = true;
          }
        }
        if (!moved) break;
      }
      placed.push(f);
    }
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
    m.kb += -this.dir(u) * (8 + this.rand() * 6) * this.s * u.persp;
  }

  private fall(u: Unit): void {
    u.dead = true;
    u.deadT = 0;
    // a blow it was still swinging lands now (the battle sheet waits for every blow to land)
    const A = u.act;
    u.act = null;
    if (A && !A.fired) A.impact();
    u.sq = null;
    const s = this.s * u.persp * u.big;
    const p = this.pos(u);
    const lead = u.spec.lead;
    if (lead.kind === 'beast' && lead.beast === 'titan') {
      // the ice titan shatters
      this.shatter(p.x, p.y - 34 * s, 16, 1.5);
      this.add('shock', p.x, u.hy, 0.55, '#bfeaff', 1).size = 1.8;
      this.add('burst', p.x, p.y - 36 * s, 0.4, '#dff6ff', 1).size = 2.2;
      this.shake = Math.max(this.shake, 9 * this.s);
      this.punch(p.x, p.y - 36 * s, 0.12, 0.04);
    } else if (lead.kind === 'beast' && lead.beast === 'wraith') {
      // the wraith comes apart in wisps
      for (let k = 0; k < 10; k++)
        this.add(
          'spark',
          p.x + (this.rand() - 0.5) * 30 * s,
          p.y - (20 + this.rand() * 40) * s,
          0.7 + this.rand() * 0.4,
          '#bfeaff',
          -Math.PI / 2 + (this.rand() - 0.5) * 1.2,
        );
      this.add('burst', p.x, p.y - 40 * s, 0.45, '#cfefff', 1).size = 1.6;
    } else this.add('dust', p.x, u.hy, 0.7, '#e8f1fa', 1);
    this.add('puff', p.x, u.hy - 6 * this.s, 0.6, '#eef6ff', 1);
  }

  /** Ice breaking into blocks that fly out and fall (the titan, its golems). */
  private shatter(x: number, y: number, n: number, k: number): void {
    for (let i = 0; i < n; i++) {
      const f = this.add(
        'chunk',
        x + (this.rand() - 0.5) * 16 * this.s * k,
        y + (this.rand() - 0.5) * 24 * this.s * k,
        0.6 + this.rand() * 0.35,
        this.rand() < 0.5 ? '#cfefff' : '#9fd2ee',
        -Math.PI * (0.05 + this.rand() * 0.9),
      );
      f.v = (70 + this.rand() * 150) * Math.sqrt(k);
      f.size = (0.6 + this.rand() * 0.8) * k;
    }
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
    // when the field is busy the small stuff is left out first
    if (this.fx.length < 240 || !(k === 'spark' || k === 'dust' || k === 'debris' || k === 'smoke'))
      this.fx.push(f);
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

  /**
   * A leader's current position: home + the march + the melee lunge (or a shot's recoil) +
   * knockback. `back` (attack progress) gives where they were a moment ago, for the after-images.
   */
  private pos(u: Unit, back = 0): { x: number; y: number } {
    let x = u.hx + u.kb + this.march(u);
    let y = u.hy;
    const A = u.act;
    if (A && !u.dead) {
      const p = clamp01(A.t / A.dur - back);
      const k = this.s * u.persp;
      if (MELEE.has(u.attack) && !A.inPlace) {
        const out = lungeOut(p);
        const reach = u.attack === 'slam' ? 0.55 : 1;
        const tx = A.target.hx - this.dir(u) * (22 + 14 * A.target.big) * this.s * A.target.persp;
        x += (tx - u.hx) * out * reach - this.dir(u) * lungeBack(p) * 12 * k;
        y += (A.target.hy - u.hy) * out * reach;
      } else if (!MELEE.has(u.attack) && p > 0.3 && p < 0.75)
        x -= this.dir(u) * Math.sin(((p - 0.3) / 0.45) * Math.PI) * 6 * k; // the shot's kick
    }
    return { x, y };
  }

  /** A melee leader in the burst of a lunge (out or back), for the after-images and dust. */
  private lunging(u: Unit): number {
    const A = u.act;
    if (!A || u.dead || A.inPlace || !MELEE.has(u.attack)) return 0;
    const p = A.t / A.dur;
    if (p > 0.16 && p < 0.46) return Math.sin(((p - 0.16) / 0.3) * Math.PI);
    if (p > 0.64 && p < 0.92) return Math.sin(((p - 0.64) / 0.28) * Math.PI) * 0.5;
    return 0;
  }

  /** A soldier's progress through the squad's move (0..1), or -1. */
  private manP(u: Unit, m: Man): number {
    if (m.dead && m.deadT >= 0) return -1;
    if (u.sq) {
      const p = (u.sq.t - m.delay) / u.sq.dur;
      if (p >= 0 && p < 1) return p;
    }
    if (m.clash > 0) return Math.min(0.999, m.clash / CLASH);
    return m.poke > 0 ? Math.min(0.999, m.poke / POKE) : -1;
  }

  /** The spot in its formation a soldier stands on (no squad move or clash). */
  private manHome(u: Unit, m: Man): { x: number; y: number } {
    const k = this.s * u.persp;
    return {
      x: u.hx - this.dir(u) * m.ox * k + this.march(u) + m.kb + u.kb * 0.4,
      y: u.hy + m.oy * k,
    };
  }

  private manPos(u: Unit, m: Man): { x: number; y: number } {
    const k = this.s * u.persp;
    const dir = this.dir(u);
    let { x, y } = this.manHome(u, m);
    if (m.clash > 0) {
      // out to the clash (a soldier who falls there stays where they fell)
      const c = dash(clamp01(m.clash / CLASH));
      x += (m.cx - x) * c;
      y += (m.cy - y) * c;
    }
    const S = u.sq;
    if (S && !(m.dead && m.deadT >= 0)) {
      const c = dash(clamp01((S.t - m.delay) / S.dur));
      if (CHARGE.has(u.troop)) {
        const tx = S.target.hx - dir * 26 * this.s * S.target.persp;
        x += (tx - u.hx) * c * 0.9;
        y += (S.target.hy - u.hy) * c * 0.55;
      } else if (!RANGED.has(u.troop)) x += dir * c * 22 * k; // the shield wall pushes in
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
    this.flash = Math.max(0, this.flash - dt);
    if (this.banner && (this.banner.t += dt) > BANNER) this.banner = null;
    for (const k of ['ally', 'enemy'] as const) {
      this.stunT[k] = Math.max(0, this.stunT[k] - dt);
      this.guardHit[k] = Math.max(0, this.guardHit[k] - dt);
    }
    const s = this.s;
    for (const u of this.units) {
      u.glow = Math.max(0, u.glow - dt / 0.9);
      u.hurt = Math.max(0, u.hurt - dt);
      u.kb *= Math.exp(-dt * 9);
      if (u.trail > u.hp) u.trail = Math.max(u.hp, u.trail - Math.max(8, (u.trail - u.hp) * 3) * dt);
      if (u.dead) u.deadT += dt;
      // the leader's blow
      const A = u.act;
      if (A) {
        const was = A.t / A.dur;
        A.t += dt;
        const p = A.t / A.dur;
        if (MELEE.has(u.attack)) {
          if (!A.inPlace && was < 0.16 && p >= 0.16) {
            // pushing off: a kick of snow behind them
            const q = this.pos(u);
            this.add('dust', q.x - this.dir(u) * 8 * s, u.hy, 0.55, '#e8f1fa', 1);
            this.add('dust', q.x - this.dir(u) * 16 * s, u.hy + 2 * s, 0.5, '#e8f1fa', 1);
          }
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
            this.add('impact', c.x + this.dir(u) * 10 * s, c.y, 0.2, '#fff6d8', 1).size = 0.55;
            this.debris(c.x + this.dir(u) * 10 * s, c.y, '#fff6d8', 3, this.dir(u));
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
            const k = s * u.persp * MAN_SCALE[u.troop];
            if (u.troop === 'golem') this.shatter(q.x, q.y - 30 * k, 6, 0.8);
            else if (u.troop === 'wisp')
              for (let j = 0; j < 4; j++)
                this.add('spark', q.x, q.y - 40 * k, 0.6, '#bfeaff', -Math.PI / 2 + (this.rand() - 0.5));
            this.add('puff', q.x, q.y - 4 * s, 0.5, '#eef6ff', 1);
          }
        }
        if (m.clash > 0 && !m.dead) {
          const was = m.clash;
          m.clash += dt;
          if (m.cfx && was < CLASH * 0.5 && m.clash >= CLASH * 0.5) {
            // steel on steel (or claw on shield) where the two meet
            const k = s * u.persp;
            const x = m.cx + this.dir(u) * 10 * s;
            const y = m.cy - 20 * k;
            this.add('impact', x, y, 0.2, '#fff6d8', 1).size = 0.6;
            this.debris(x, y, '#fff2c8', 4, 0);
          }
          if (m.clash >= CLASH) m.clash = 0;
        }
        if (m.poke > 0) {
          const was = m.poke;
          m.poke += dt;
          if (RANGED.has(u.troop) && was < POKE * 0.3 && m.poke >= POKE * 0.3) {
            const foe = this.foeOf(u);
            if (foe) this.volley(u, m, foe);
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
      // a lunging leader leaves a trail of snow
      if (this.lunging(u) > 0.4 && this.rand() < dt * 28) {
        const q = this.pos(u);
        this.add('dust', q.x - this.dir(u) * 6 * s, u.hy + (q.y - u.hy), 0.45, '#e8f1fa', 1);
      }
    }
    // the battle between the blows: the front lines clash, archers keep shooting
    this.amb -= dt;
    if (this.amb <= 0 && this.introT >= INTRO && !this.result) {
      this.amb = 0.14 + this.rand() * 0.24;
      if (this.rand() >= 0.6 || !this.clash()) {
        const ready = this.units.filter(
          (u) =>
            !u.dead && !u.sq && this.stunT[u.side] <= 0 && u.men.some((m) => !m.dead && !m.poke && !m.clash),
        );
        const u = ready[Math.floor(this.rand() * ready.length)];
        if (u) {
          const alive = u.men.filter((m) => !m.dead && !m.poke && !m.clash);
          const pick = RANGED.has(u.troop) ? alive : alive.slice(0, 2);
          const m = pick[Math.floor(this.rand() * pick.length)];
          if (m) m.poke = 0.0001;
        }
      }
    }
    for (const pr of this.projs) {
      pr.t += dt;
      // fire and light leave embers, the bomb a smoking fuse
      if ((pr.kind === 'fire' || pr.kind === 'orb' || pr.kind === 'bomb') && this.rand() < dt * 40) {
        const q = this.projAt(pr, clamp01(pr.t / pr.dur));
        if (pr.kind === 'bomb') {
          const f = this.add('smoke', q.x, q.y, 0.5, 'rgba(120,126,140,0.32)', 1);
          f.size = 0.35;
        } else
          this.add(
            'spark',
            q.x,
            q.y,
            0.35,
            pr.kind === 'fire' ? '#ffb35a' : '#fff1b8',
            Math.atan2(pr.y0 - pr.y1, pr.x0 - pr.x1) + (this.rand() - 0.5),
          );
      }
    }
    const hit = this.projs.filter((p) => p.t >= p.dur);
    this.projs = this.projs.filter((p) => p.t < p.dur);
    for (const p of hit) p.hit();
    for (const f of this.fx) {
      f.t += dt;
      if (f.offT !== undefined && f.off !== undefined) f.off += (f.offT - f.off) * Math.min(1, dt * 16);
    }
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

  /**
   * Two soldiers from the front lines run at each other and trade a blow halfway (purely for the
   * look of a battle between the big hits). False when no pair is free.
   */
  private clash(): boolean {
    const free = (u: Unit) =>
      !u.dead && !u.sq && this.stunT[u.side] <= 0 && !RANGED.has(u.troop) && u.men.some((m) => !m.dead);
    const pickMan = (u: Unit): Man | undefined => {
      // one of the front few of the squad who is not busy
      const ok = u.men.filter((m) => !m.dead && !m.poke && !m.clash).slice(0, 3);
      return ok[Math.floor(this.rand() * ok.length)];
    };
    const A = this.units.filter((u) => u.side === 'ally' && free(u));
    const E = this.units.filter((u) => u.side === 'enemy' && free(u));
    const a = A[Math.floor(this.rand() * A.length)];
    const e = E[Math.floor(this.rand() * E.length)];
    if (!a || !e) return false;
    const ma = pickMan(a);
    const me = pickMan(e);
    if (!ma || !me) return false;
    const pa = this.manHome(a, ma);
    const pe = this.manHome(e, me);
    const mx = (pa.x + pe.x) / 2 + (this.rand() - 0.5) * 30 * this.s;
    const my = (pa.y + pe.y) / 2;
    const gap = 11 * this.s;
    ma.cx = mx - gap;
    ma.cy = my + (pa.y - my) * 0.35;
    me.cx = mx + gap;
    me.cy = my + (pe.y - my) * 0.35;
    ma.clash = me.clash = 0.0001;
    ma.cfx = true;
    me.cfx = false;
    return true;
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
    // a hero's shot leaves from the orb, the arrow's tip or the thrown flask
    const lead = u.spec.lead;
    const m = lead.kind === 'hero' ? heroMuzzle(lead.id) : { x: 16, y: -40 };
    const x0 = from.x + this.dir(u) * m.x * s;
    const y0 = from.y + m.y * s * u.big;
    if (u.attack === 'bolt') this.add('zap', to.x, to.y, 0.22, '#d9c8ff', 1);
    // the flash where it leaves the hand
    this.add('burst', x0, y0, 0.2, col, 1).size = 0.7;
    this.add('impact', x0, y0, 0.16, col, 1).size = 0.45;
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

  /** At most 60 frames a second, also on 90–144 Hz screens. */
  private readonly cap = new FrameCap(60);

  private readonly frame = (now: number): void => {
    if (this.stopped || !this.cv.isConnected) {
      this.stopped = true;
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
    if (!this.cap.ready(now)) return;
    const raw = (this.last ? Math.min(0.05, (now - this.last) / 1000) : 0) * this.speed;
    this.last = now;
    // hit-stop: for a beat after a big blow the whole stage moves at a crawl
    let dt = raw;
    if (this.stopT > 0) {
      this.stopT = Math.max(0, this.stopT - raw);
      dt = raw * 0.1;
    }
    this.zoom *= Math.exp(-raw * 7);
    if (this.zoom < 0.001) this.zoom = 0;
    this.fit();
    this.runTimers(dt);
    if (!this.w || !this.h) return;
    this.update(dt);
    this.draw();
  };

  private later(sec: number, fn: () => void): void {
    this.timers.push({ t: sec, fn });
  }

  private runTimers(dt: number): void {
    if (!this.timers.length) return;
    for (const tm of this.timers) tm.t -= dt;
    const due = this.timers.filter((tm) => tm.t <= 0);
    this.timers = this.timers.filter((tm) => tm.t > 0);
    for (const tm of due) tm.fn();
  }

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
      const cap = w < 420 ? 4 : w < 620 ? 5 : 7;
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
      const lanes = LANES[Math.max(0, Math.min(list.length, LANES.length) - 1)]!;
      list.forEach((u, i) => {
        const sl = lanes[Math.min(i, lanes.length - 1)]!;
        const fx = sl[0] - Math.max(0, i - (lanes.length - 1)) * 0.06;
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
    // the camera punch: a quick zoom toward a big hit (the field included, so nothing slides)
    const z = 1 + this.zoom;
    if (z > 1.002) {
      g.translate(this.zx, this.zy);
      g.scale(z, z);
      g.translate(-this.zx, -this.zy);
    }
    if (this.bg) g.drawImage(this.bg, 0, 0, w, h);
    const cast = this.castDim();
    if (cast > 0) {
      // a skill dims the field for a moment, so the caster and the blow stand out
      g.fillStyle = `rgba(6,10,22,${0.34 * cast})`;
      g.fillRect(0, 0, w, h);
    }
    if (this.shake > 0.3)
      g.translate(Math.sin(this.time * 93) * this.shake, Math.cos(this.time * 71) * this.shake * 0.6);
    // everyone, back to front (the fallen until they are gone)
    const order: { y: number; u: Unit; m: Man | null }[] = [];
    for (const u of this.units) {
      if (!u.dead || u.deadT < this.goneT(u, null)) order.push({ y: u.hy, u, m: null });
      for (const m of u.men)
        if (!m.dead || m.deadT < this.goneT(u, m)) order.push({ y: u.hy + m.oy * s * u.persp, u, m });
    }
    order.sort((a, b) => a.y - b.y);
    // shadows, then hero auras
    g.fillStyle = 'rgba(30,50,75,0.26)';
    for (const o of order) {
      const u = o.u;
      if (o.m) {
        const m = o.m;
        if (m.dead && m.deadT > 0.45) continue;
        const p = this.manPos(u, m);
        const k = s * u.persp * MAN_SCALE[u.troop];
        const wide = u.troop === 'lance' || u.troop === 'wolf' ? 24 : u.troop === 'golem' ? 18 : 11;
        g.beginPath();
        g.ellipse(p.x, p.y + 1, wide * k, 3.6 * k, 0, 0, TAU);
        g.fill();
      } else {
        if (u.dead && u.deadT > 0.45) continue;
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
    this.drawReady(g);
    for (const u of this.units) {
      if (u.glow <= 0 || u.dead) continue;
      // the caster lights up in their colour, light rays turning behind them
      const p = this.chest(u);
      const r = 54 * s * u.persp * u.big;
      const col = u.kit?.col ?? '#ffd27a';
      const gl = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      gl.addColorStop(0, `rgba(255,240,200,${0.55 * u.glow})`);
      gl.addColorStop(0.5, hexA(col, 0.35 * u.glow));
      gl.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 1;
      g.fillStyle = gl;
      g.beginPath();
      g.arc(p.x, p.y, r, 0, TAU);
      g.fill();
      const R = r * 1.5 * (0.7 + 0.3 * (1 - u.glow));
      g.fillStyle = hexA(col, 0.22 * u.glow);
      for (let i = 0; i < 10; i++) {
        const a = this.time * 1.4 + (i / 10) * TAU;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x + Math.cos(a - 0.09) * R, p.y + Math.sin(a - 0.09) * R * 0.8);
        g.lineTo(p.x + Math.cos(a + 0.09) * R, p.y + Math.sin(a + 0.09) * R * 0.8);
        g.closePath();
        g.fill();
      }
    }
    g.restore();
    for (const o of order) {
      if (o.m) this.drawMan(g, o.u, o.m);
      else this.drawLeader(g, o.u);
    }
    this.drawGuard(g);
    this.drawStun(g);
    for (const p of this.projs) this.drawProj(g, p);
    for (const f of this.fx) this.drawFx(g, f);
    for (const u of this.units) if (!u.dead || u.deadT < 0.6) this.drawBar(g, u);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.flash > 0) {
      g.fillStyle = `rgba(235,228,255,${Math.min(0.4, this.flash * 2.2)})`;
      g.fillRect(0, 0, w, h);
    }
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (const fl of this.snow) {
      g.beginPath();
      g.arc(fl.x, fl.y, fl.r, 0, TAU);
      g.fill();
    }
    this.drawCall(g);
    this.drawSkillName(g);
    if (this.result) this.drawResult(g);
  }

  /** How dark a skill makes the field (0..1): in quickly with the skill's name, then back out. */
  private castDim(): number {
    const b = this.banner;
    if (!b || this.result) return 0;
    return b.t < 0.12 ? b.t / 0.12 : b.t < 0.55 ? 1 : Math.max(0, 1 - (b.t - 0.55) / 0.35);
  }

  /** How long a fallen leader (`m` null) or soldier stays on the field (s). */
  private goneT(u: Unit, m: Man | null): number {
    if (m) return u.troop === 'golem' ? CRUMBLE * 0.8 : u.troop === 'wisp' ? 0.6 : MAN_GONE;
    const lead = u.spec.lead;
    if (lead.kind === 'beast' && lead.beast === 'titan') return CRUMBLE;
    if (lead.kind === 'beast' && lead.beast === 'wraith') return 0.7;
    return LEAD_GONE;
  }

  /** The back of a squad's formation (its last soldier), in px behind the leader. */
  private depth(u: Unit): number {
    return u.men.reduce((a, m) => Math.max(a, m.ox), 0) * this.s * u.persp;
  }

  /** A charged skill to tap: a gold ring under the hero, a blue one under their troops. */
  private drawReady(g: CanvasRenderingContext2D): void {
    if (this.result) return;
    const pulse = 0.55 + Math.sin(this.time * 6) * 0.25;
    for (const u of this.units) {
      if (u.side !== 'ally' || u.dead) continue;
      const k = this.s * u.persp;
      if (this.readyH.has(u.idx)) {
        const p = this.pos(u);
        g.globalAlpha = pulse;
        g.strokeStyle = '#ffd27a';
        g.lineWidth = 3 * k;
        g.beginPath();
        g.ellipse(p.x, u.hy, (26 + pulse * 4) * k * u.big, (8 + pulse) * k, 0, 0, TAU);
        g.stroke();
        if (this.rand() < 0.08) this.add('spark', p.x, u.hy - 10 * k, 0.6, '#ffd27a', -Math.PI / 2);
      }
      if (this.readyA.has(u.idx) && u.men.some((m) => !m.dead)) {
        const d = this.depth(u);
        const cx = u.hx - this.dir(u) * (20 * k + d) * 0.6 + this.march(u);
        g.globalAlpha = pulse * 0.9;
        g.strokeStyle = '#8fd4ff';
        g.lineWidth = 2.4 * k;
        g.beginPath();
        g.ellipse(cx, u.hy, d * 0.55 + 16 * k, 10 * k, 0, 0, TAU);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }

  /** A shimmering shield dome over every squad of a guarded side. */
  private drawGuard(g: CanvasRenderingContext2D): void {
    for (const side of ['ally', 'enemy'] as const) {
      const flash = this.guardHit[side] / 0.3;
      if (this.guardN[side] <= 0 && flash <= 0) continue;
      for (const u of this.units) {
        if (u.side !== side || u.dead) continue;
        const k = this.s * u.persp;
        const d = this.depth(u);
        const dir = this.dir(u);
        const cx = u.hx - dir * d * 0.45 + u.kb + this.march(u);
        const rx = d * 0.5 + 34 * k;
        const ry = 46 * k * u.big;
        const cy = u.hy - 14 * k;
        const a = (this.guardN[side] > 0 ? 0.55 + Math.sin(this.time * 4 + u.ph) * 0.12 : 0) + flash * 0.5;
        g.save();
        g.globalAlpha = Math.min(1, a);
        const gl = g.createRadialGradient(cx, cy, ry * 0.2, cx, cy, Math.max(rx, ry));
        gl.addColorStop(0, 'rgba(150,215,255,0.04)');
        gl.addColorStop(0.8, 'rgba(150,215,255,0.16)');
        gl.addColorStop(1, 'rgba(190,235,255,0.32)');
        g.fillStyle = gl;
        g.beginPath();
        g.ellipse(cx, cy, rx, ry, 0, Math.PI, TAU);
        g.lineTo(cx + rx, u.hy + 4 * k);
        g.ellipse(cx, u.hy + 4 * k, rx, 6 * k, 0, 0, Math.PI);
        g.closePath();
        g.fill();
        // the side facing the enemy shines brighter
        g.strokeStyle = 'rgba(200,238,255,0.85)';
        g.lineWidth = (1.6 + flash * 2) * k;
        g.beginPath();
        if (dir > 0) g.ellipse(cx, cy, rx, ry, 0, -Math.PI / 2, 0);
        else g.ellipse(cx, cy, rx, ry, 0, Math.PI, Math.PI * 1.5);
        g.stroke();
        g.restore();
      }
    }
  }

  /** Stars circling a dazed leader's head. */
  private drawStun(g: CanvasRenderingContext2D): void {
    for (const side of ['ally', 'enemy'] as const) {
      const t = this.stunT[side];
      if (t <= 0) continue;
      for (const u of this.units) {
        if (u.side !== side || u.dead) continue;
        const k = this.s * u.persp * u.big;
        const p = this.chest(u);
        const y = p.y - (u.kit ? 32 : 26) * k;
        g.save();
        g.globalAlpha = Math.min(1, t / 0.3);
        g.fillStyle = '#ffe27a';
        for (let i = 0; i < 3; i++) {
          const a = this.time * 5 + (i * TAU) / 3;
          star(g, p.x + Math.cos(a) * 13 * k, y + Math.sin(a) * 4 * k, 4 * k);
        }
        g.restore();
      }
    }
  }

  /** The skill's name, sliding in from the caster's side. */
  private drawSkillName(g: CanvasRenderingContext2D): void {
    const b = this.banner;
    if (!b || this.result) return;
    const { w, h } = this;
    const kIn = outBack(clamp01(b.t / 0.24));
    const ally = b.side === 'ally';
    const size = Math.round(Math.min(22, Math.max(14, h * 0.075)));
    g.save();
    g.globalAlpha = b.t > BANNER - 0.3 ? Math.max(0, (BANNER - b.t) / 0.3) : clamp01(b.t / 0.08);
    g.font = `900 ${size}px Cinzel, ${this.font}`;
    const tw = g.measureText(b.text).width;
    const pw = tw + size * 3;
    const ph = size * 2;
    const x = w / 2 + (ally ? -1 : 1) * (1 - Math.min(1, kIn)) * w * 0.3;
    const y = h * 0.13;
    const sc = 0.8 + 0.2 * kIn;
    g.translate(x, y);
    g.scale(sc, sc);
    const edge = ally ? '#ffb45a' : '#ff6a7a';
    const deep = ally ? 'rgba(70,36,8,0.92)' : 'rgba(70,10,22,0.92)';
    // a glow behind the plate
    g.shadowColor = edge;
    g.shadowBlur = 18;
    const fill = g.createLinearGradient(0, -ph / 2, 0, ph / 2);
    fill.addColorStop(0, 'rgba(18,26,44,0.95)');
    fill.addColorStop(1, deep);
    g.fillStyle = fill;
    rr(g, -pw / 2, -ph / 2, pw, ph, ph / 2);
    g.fill();
    g.shadowBlur = 0;
    // a gold rim, brighter on top
    const rim = g.createLinearGradient(0, -ph / 2, 0, ph / 2);
    rim.addColorStop(0, '#fff1c4');
    rim.addColorStop(0.5, edge);
    rim.addColorStop(1, ally ? '#8a5a1c' : '#8a2434');
    g.strokeStyle = rim;
    g.lineWidth = 2.4;
    g.stroke();
    // a sheen sweeping across once
    const sw = clamp01((b.t - 0.15) / 0.5);
    if (sw > 0 && sw < 1) {
      g.save();
      rr(g, -pw / 2, -ph / 2, pw, ph, ph / 2);
      g.clip();
      const sx = -pw / 2 + (pw + ph) * sw - ph / 2;
      const sh = g.createLinearGradient(sx - ph, 0, sx + ph, 0);
      sh.addColorStop(0, 'rgba(255,255,255,0)');
      sh.addColorStop(0.5, 'rgba(255,248,220,0.35)');
      sh.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sh;
      g.fillRect(sx - ph, -ph / 2, ph * 2, ph);
      g.restore();
    }
    // a diamond on each end
    g.fillStyle = edge;
    for (const sx of [-pw / 2 + ph * 0.42, pw / 2 - ph * 0.42]) {
      g.beginPath();
      g.moveTo(sx, -size * 0.32);
      g.lineTo(sx + size * 0.22, 0);
      g.lineTo(sx, size * 0.32);
      g.lineTo(sx - size * 0.22, 0);
      g.closePath();
      g.fill();
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = edge;
    g.shadowBlur = 10;
    const tx = g.createLinearGradient(0, -size / 2, 0, size / 2);
    tx.addColorStop(0, '#ffffff');
    tx.addColorStop(1, ally ? '#ffd27a' : '#ffb0bc');
    g.fillStyle = tx;
    g.fillText(b.text, 0, 1);
    g.restore();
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
    const dir = this.dir(u);
    const lunge = this.lunging(u);
    if (lunge > 0.15) {
      // after-images trailing a lunge, in the hero's colour
      for (let i = 3; i >= 1; i--) {
        const q = this.pos(u, i * 0.055);
        g.save();
        g.translate(q.x, q.y);
        g.globalAlpha = lunge * (0.32 - i * 0.08);
        g.scale(k * dir, k);
        this.paintLeader(g, u);
        g.restore();
      }
    }
    const p = this.pos(u);
    g.save();
    g.translate(p.x, p.y);
    if (u.dead) {
      const T = u.deadT;
      const e = ease(clamp01(T / 0.35));
      const lead = u.spec.lead;
      const gone = this.goneT(u, null);
      if (lead.kind === 'beast' && lead.beast === 'titan') {
        // it shatters (the ice flies off as chunks) and the rest crumbles into the snow
        const c = clamp01(T / gone);
        g.scale(1 + 0.25 * c, 1 - 0.8 * ease(c));
        g.globalAlpha = 1 - c;
      } else if (lead.kind === 'beast' && lead.beast === 'wraith') {
        // it rises and thins away
        const c = clamp01(T / gone);
        g.translate(0, -16 * k * c);
        g.scale(1 - 0.4 * c, 1 + 0.35 * c);
        g.globalAlpha = 1 - c;
      } else {
        if (lead.kind === 'beast' && lead.beast === 'wolf') {
          // four legs: it collapses rather than topples
          g.rotate(-dir * 0.3 * e);
          g.scale(1, 1 - 0.45 * e);
        } else g.rotate(-dir * 1.35 * e);
        // down for a moment, then gone
        g.globalAlpha = 1 - clamp01((T - 0.45) / (gone - 0.45));
      }
    } else {
      // squash and stretch: crouching into the wind-up, stretched in the burst, squashed by a hit
      const A = u.act;
      let sx = 1;
      let sy = 1;
      if (A && MELEE.has(u.attack) && !A.inPlace) {
        const pa = A.t / A.dur;
        const crouch = lungeBack(pa);
        sx += crouch * 0.07 + lunge * 0.1;
        sy -= crouch * 0.08 + lunge * 0.05;
      }
      const hit = u.hurt / 0.22;
      sx -= hit * 0.08;
      sy += hit * 0.05;
      if (sx !== 1 || sy !== 1) g.scale(sx, sy);
    }
    g.scale(k * dir, k);
    this.paintLeader(g, u);
    if (u.hurt > 0 && !u.dead) {
      // the hit flash: the figure drawn again on top, added (brightened; less on the pale beasts)
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha *= (u.hurt / 0.22) * (u.kit ? 0.7 : 0.4);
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
    else if (lead.beast === 'wyrm') drawWyrm(g, o);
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
      const T = m.deadT;
      const e = ease(clamp01(T / 0.35));
      const gone = this.goneT(u, m);
      if (u.troop === 'wisp') {
        g.translate(0, -10 * k * clamp01(T / gone));
        g.globalAlpha = 1 - clamp01(T / gone);
      } else if (u.troop === 'golem') {
        // shattered: what is left crumbles away
        const c = clamp01(T / gone);
        g.scale(1 + 0.25 * c, 1 - 0.8 * ease(c));
        g.globalAlpha = 1 - c;
      } else {
        if (u.troop === 'wolf' || u.troop === 'lance') {
          // horses and wolves collapse rather than topple
          g.rotate(-dir * 0.3 * e);
          g.scale(1, 1 - 0.45 * e);
        } else g.rotate(-dir * 1.4 * e);
        g.globalAlpha = 1 - clamp01((T - 0.4) / (gone - 0.4));
      }
    }
    g.scale(k * dir, k);
    this.paintMan(g, u, m);
    if (m.hurt > 0 && !falling) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha *= (m.hurt / 0.2) * (u.kit ? 0.65 : 0.38);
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
          const charge = pm >= 0 && (u.sq || m.clash > 0) ? (pm < 0.6 ? 1 : 1 - (pm - 0.6) / 0.4) : 0;
          drawCavalry(g, K, u.tier, o, charge);
        }
        break;
      }
      case 'wolf':
        drawWolf(g, o, walk || (pm >= 0 && (!!u.sq || m.clash > 0)), PACK_FUR);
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

  /** Where a shot is at progress `v` along its path (arcing when lobbed), and its heading. */
  private projAt(p: Proj, v: number): { x: number; y: number; ang: number } {
    const s = this.s;
    const high = p.lob ?? (p.kind === 'bomb' ? 40 : p.kind === 'cbolt' ? 22 : 0);
    const dl = Math.cos(v * Math.PI) * high * s * Math.PI;
    return {
      x: p.x0 + (p.x1 - p.x0) * v,
      y: p.y0 + (p.y1 - p.y0) * v - Math.sin(v * Math.PI) * high * s,
      ang: Math.atan2(p.y1 - p.y0 - dl, p.x1 - p.x0),
    };
  }

  /** A shot's streak behind it: a fading line in its colour along the last stretch of its path. */
  private drawTrail(g: CanvasRenderingContext2D, p: Proj, v: number): void {
    const glow: Partial<Record<ProjKind, [string, number, number]>> = {
      arrow: ['255,255,255', 2.4, 0.16],
      bolt: ['200,170,255', 5, 0.22],
      fire: ['255,140,60', 8, 0.25],
      orb: ['255,230,150', 7, 0.25],
      shard: ['200,235,255', 4, 0.2],
      cbolt: ['255,255,255', 1.6, 0.12],
    };
    const tr = glow[p.kind];
    if (!tr || v <= 0) return;
    const [rgb, lw, len] = tr;
    const a = this.projAt(p, Math.max(0, v - len));
    const b = this.projAt(p, v);
    const gr = g.createLinearGradient(a.x, a.y, b.x, b.y);
    gr.addColorStop(0, `rgba(${rgb},0)`);
    gr.addColorStop(1, `rgba(${rgb},0.75)`);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = gr;
    g.lineCap = 'round';
    g.lineWidth = lw * this.s * (p.size ?? 1);
    g.beginPath();
    g.moveTo(a.x, a.y);
    // through the middle of the stretch, so a lobbed shot's streak bends with it
    const m = this.projAt(p, Math.max(0, v - len / 2));
    g.quadraticCurveTo(2 * m.x - (a.x + b.x) / 2, 2 * m.y - (a.y + b.y) / 2, b.x, b.y);
    g.stroke();
    g.restore();
  }

  private drawProj(g: CanvasRenderingContext2D, p: Proj): void {
    const s = this.s;
    const v = clamp01(p.t / p.dur);
    const { x, y, ang } = this.projAt(p, v);
    this.drawTrail(g, p, v);
    if (p.gy0 !== undefined && p.gy1 !== undefined) {
      // a lobbed shot's shadow on the snow, sharper as it comes down
      const gy = p.gy0 + (p.gy1 - p.gy0) * v;
      const up = clamp01((gy - y) / (120 * s));
      g.fillStyle = `rgba(20,30,45,${0.32 - up * 0.2})`;
      g.beginPath();
      g.ellipse(x, gy, (7 + up * 5) * s * (p.size ?? 1), (2.4 + up) * s * (p.size ?? 1), 0, 0, TAU);
      g.fill();
    }
    g.save();
    g.translate(x, y);
    if (p.size) g.scale(p.size, p.size);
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
      case 'bomb': {
        // a round coal bomb, tumbling, with a lit fuse
        g.rotate(this.time * 9);
        const R = 6 * s;
        const body = g.createRadialGradient(-2 * s, -2 * s, R * 0.1, 0, 0, R);
        body.addColorStop(0, '#6b7280');
        body.addColorStop(0.55, '#2b2f36');
        body.addColorStop(1, '#14161b');
        g.fillStyle = body;
        g.beginPath();
        g.arc(0, 0, R, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(10,12,16,0.9)';
        g.lineWidth = 1.2 * s;
        g.stroke();
        // the iron band and the fuse cap
        g.strokeStyle = '#8a6a3a';
        g.lineWidth = 1.6 * s;
        g.beginPath();
        g.ellipse(0, 0, R, R * 0.35, 0, 0, TAU);
        g.stroke();
        g.fillStyle = '#9aa3ad';
        g.fillRect(-1.6 * s, -R - 2 * s, 3.2 * s, 2.6 * s);
        // the spark on the fuse
        const fl = 1 + Math.sin(this.time * 47) * 0.35;
        g.globalCompositeOperation = 'lighter';
        const sp = g.createRadialGradient(0, -R - 3 * s, 0, 0, -R - 3 * s, 6 * s * fl);
        sp.addColorStop(0, 'rgba(255,250,220,1)');
        sp.addColorStop(0.4, 'rgba(255,190,90,0.85)');
        sp.addColorStop(1, 'rgba(255,120,40,0)');
        g.fillStyle = sp;
        g.beginPath();
        g.arc(0, -R - 3 * s, 6 * s * fl, 0, TAU);
        g.fill();
        break;
      }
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
        // a crescent swept through the target: a glow in the hero's colour, a white edge
        const k = s * (f.size ?? 1);
        g.translate(f.x, f.y);
        g.scale(f.dir, 1);
        g.rotate(-0.35 + ease(v) * 0.5);
        const sweep = outCubic(Math.min(1, v / 0.35));
        const a0 = -1.5;
        const a1 = a0 + 2.9 * sweep;
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = v < 0.35 ? 1 : 1 - (v - 0.35) / 0.65;
        g.fillStyle = hexA(f.col, 0.75);
        g.beginPath();
        g.arc(-6 * k, 0, 28 * k, a0, a1);
        g.arc(-12 * k, 0, 21 * k, a1, a0, true);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.95)';
        g.beginPath();
        g.arc(-6 * k, 0, 28 * k, a0 + 0.1, a1);
        g.arc(-8 * k, 0, 25 * k, a1, a0 + 0.1, true);
        g.closePath();
        g.fill();
        break;
      }
      case 'claw': {
        // three raking claw marks that tear in, then fade
        const k = s * (f.size ?? 1);
        g.translate(f.x, f.y);
        g.scale(f.dir, 1);
        const run = outCubic(Math.min(1, v / 0.3));
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = v < 0.3 ? 1 : 1 - (v - 0.3) / 0.7;
        g.lineCap = 'round';
        for (const [col, lw] of [
          [hexA(f.col, 0.7), 6],
          ['rgba(255,255,255,0.95)', 2.2],
        ] as const) {
          g.strokeStyle = col;
          g.lineWidth = lw * k;
          for (let j = -1; j <= 1; j++) {
            const x0 = -10 * k + j * 7 * k;
            const y0 = -15 * k;
            g.beginPath();
            g.moveTo(x0, y0);
            g.quadraticCurveTo(x0 + 9 * k, y0 + 12 * k * run, x0 + 15 * k * run, y0 + 30 * k * run);
            g.stroke();
          }
        }
        break;
      }
      case 'impact': {
        // a star of light rays and a hot core: the moment a blow lands
        const k = s * (f.size ?? 1);
        const e = outCubic(v);
        g.translate(f.x, f.y);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 1 - v;
        const core = g.createRadialGradient(0, 0, 0, 0, 0, 22 * k * (0.5 + e));
        core.addColorStop(0, 'rgba(255,255,255,1)');
        core.addColorStop(0.35, hexA(f.col, 0.8));
        core.addColorStop(1, hexA(f.col, 0));
        g.fillStyle = core;
        g.beginPath();
        g.arc(0, 0, 22 * k * (0.5 + e), 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.95)';
        const n = 9;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + f.dir * 0.4 + (i % 2) * 0.17;
          const len = (i % 2 ? 22 : 34) * k * (0.35 + e * 0.65);
          const w0 = (i % 2 ? 1.8 : 3) * k * (1 - v * 0.7);
          const r0 = 5 * k * e;
          g.beginPath();
          g.moveTo(Math.cos(a) * r0 - Math.sin(a) * w0, Math.sin(a) * r0 + Math.cos(a) * w0);
          g.lineTo(Math.cos(a) * len, Math.sin(a) * len);
          g.lineTo(Math.cos(a) * r0 + Math.sin(a) * w0, Math.sin(a) * r0 - Math.cos(a) * w0);
          g.closePath();
          g.fill();
        }
        break;
      }
      case 'debris': {
        // a hot streak flying out and falling
        const sp = (f.v ?? 150) * s;
        const at = (tt: number) => ({
          x: f.x + Math.cos(f.dir) * sp * tt,
          y: f.y + Math.sin(f.dir) * sp * tt + 260 * s * tt * tt,
        });
        const tt = f.t;
        const a = at(Math.max(0, tt - 0.035));
        const b = at(tt);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 1 - v;
        g.strokeStyle = f.col;
        g.lineCap = 'round';
        g.lineWidth = 2 * s * (1 - v * 0.5);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.9)';
        g.beginPath();
        g.arc(b.x, b.y, 1.1 * s, 0, TAU);
        g.fill();
        break;
      }
      case 'chunk': {
        // a block of ice tumbling out of a shattered titan or golem
        const k = s * (f.size ?? 1);
        const sp = (f.v ?? 120) * s;
        const tt = f.t;
        const x = f.x + Math.cos(f.dir) * sp * tt;
        const y = f.y + Math.sin(f.dir) * sp * tt + 320 * s * tt * tt;
        g.translate(x, y);
        g.rotate(tt * (6 + f.dir * 4));
        g.globalAlpha = v < 0.7 ? 1 : 1 - (v - 0.7) / 0.3;
        g.fillStyle = f.col;
        g.strokeStyle = 'rgba(40,80,110,0.8)';
        g.lineWidth = 1.1 * s;
        g.beginPath();
        g.moveTo(-5 * k, -3 * k);
        g.lineTo(2 * k, -5.5 * k);
        g.lineTo(6 * k, 1 * k);
        g.lineTo(1 * k, 5 * k);
        g.lineTo(-5.5 * k, 3 * k);
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.75)';
        g.beginPath();
        g.moveTo(-3.5 * k, -2.4 * k);
        g.lineTo(1.6 * k, -4 * k);
        g.lineTo(0, -0.5 * k);
        g.closePath();
        g.fill();
        break;
      }
      case 'smoke': {
        // a puff of smoke that swells and drifts up
        const k = s * (f.size ?? 1);
        g.globalAlpha = (v < 0.15 ? v / 0.15 : 1 - (v - 0.15) / 0.85) * 0.9;
        g.fillStyle = f.col;
        g.beginPath();
        g.arc(f.x + Math.sin(f.t * 3 + f.x) * 3 * s, f.y - 26 * s * v, (6 + 12 * outCubic(v)) * k, 0, TAU);
        g.fill();
        break;
      }
      case 'shock': {
        // a shockwave racing out along the ground
        const k = s * (f.size ?? 1);
        const e = outCubic(v);
        const rx = (12 + 62 * e) * k;
        const ry = (4 + 17 * e) * k;
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = (1 - v) * 0.8;
        g.fillStyle = hexA(f.col, 0.18);
        g.beginPath();
        g.ellipse(f.x, f.y, rx, ry, 0, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.9)';
        g.lineWidth = (4 - 3 * v) * k;
        g.beginPath();
        g.ellipse(f.x, f.y, rx, ry, 0, 0, TAU);
        g.stroke();
        break;
      }
      case 'burst': {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 1 - v;
        const r = (8 + 22 * ease(v)) * s * (f.size ?? 1);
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
        g.ellipse(f.x, f.y, (10 + 46 * v) * s * (f.size ?? 1), (3 + 12 * v) * s * (f.size ?? 1), 0, 0, TAU);
        g.stroke();
        break;
      case 'pillar': {
        // a column of healing light on a squad
        const a = v < 0.2 ? v / 0.2 : 1 - (v - 0.2) / 0.8;
        const pw = 30 * s * (f.size ?? 1);
        const ph = 120 * s;
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = a * 0.8;
        const gl = g.createLinearGradient(f.x - pw, 0, f.x + pw, 0);
        gl.addColorStop(0, 'rgba(120,255,170,0)');
        gl.addColorStop(0.5, 'rgba(190,255,215,0.75)');
        gl.addColorStop(1, 'rgba(120,255,170,0)');
        g.fillStyle = gl;
        g.fillRect(f.x - pw, f.y - ph, pw * 2, ph);
        g.strokeStyle = 'rgba(170,255,200,0.9)';
        g.lineWidth = 2 * s;
        g.beginPath();
        g.ellipse(f.x, f.y, pw * (0.8 + v * 0.6), 7 * s, 0, 0, TAU);
        g.stroke();
        break;
      }
      case 'wave': {
        // a crack running along the ground to (x2, y2)
        const x2 = f.x2 ?? f.x;
        const y2 = f.y2 ?? f.y;
        const e = ease(v);
        const hx = f.x + (x2 - f.x) * e;
        const hy = f.y + (y2 - f.y) * e;
        g.globalAlpha = 0.85 * (1 - v * 0.5);
        g.strokeStyle = f.col;
        g.lineWidth = 3 * s;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(f.x, f.y);
        const n = 6;
        for (let i = 1; i <= n; i++) {
          const q = i / n;
          g.lineTo(f.x + (hx - f.x) * q, f.y + (hy - f.y) * q + (i % 2 ? -3 : 3) * s);
        }
        g.stroke();
        g.fillStyle = 'rgba(232,241,250,0.8)';
        g.beginPath();
        g.arc(hx, hy - 4 * s, 7 * s * (1 - v * 0.4), 0, TAU);
        g.fill();
        break;
      }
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
        // pops in big, settles, drifts up and fades; a crit flares gold behind it
        const y = this.numY(f);
        const pop = v < 0.16 ? outBack(v / 0.16) : 1;
        const size = (f.big ? 19 : 14) * s * (0.5 + 0.5 * pop) * (v > 0.7 ? 1 - (v - 0.7) * 0.3 : 1);
        g.globalAlpha = v < 0.72 ? 1 : 1 - (v - 0.72) / 0.28;
        if (f.big && v < 0.45) {
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = (1 - v / 0.45) * 0.8;
          const r = size * 1.6;
          const gl = g.createRadialGradient(f.x, y - size * 0.35, 0, f.x, y - size * 0.35, r);
          gl.addColorStop(0, 'rgba(255,230,140,0.9)');
          gl.addColorStop(1, 'rgba(255,170,60,0)');
          g.fillStyle = gl;
          g.beginPath();
          g.arc(f.x, y - size * 0.35, r, 0, TAU);
          g.fill();
          g.restore();
        }
        g.font = `900 ${size.toFixed(1)}px ${this.font}`;
        g.textAlign = 'center';
        g.lineJoin = 'round';
        g.lineWidth = Math.max(3, size * 0.26);
        g.strokeStyle = 'rgba(10,18,30,0.9)';
        g.strokeText(f.text ?? '', f.x, y);
        if (f.big) {
          const gr = g.createLinearGradient(0, y - size, 0, y);
          gr.addColorStop(0, '#fffbe0');
          gr.addColorStop(0.5, '#ffd23f');
          gr.addColorStop(1, '#ff9a2e');
          g.fillStyle = gr;
        } else g.fillStyle = f.col;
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
        // a glowing mote: a soft halo round a bright core
        const d = 26 * s * ease(v);
        const x = f.x + Math.cos(f.dir) * d;
        const y = f.y + Math.sin(f.dir) * d;
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = (1 - v) * 0.35;
        g.fillStyle = f.col;
        g.beginPath();
        g.arc(x, y, 4.2 * s, 0, TAU);
        g.fill();
        g.globalAlpha = 1 - v;
        g.beginPath();
        g.arc(x, y, 1.8 * s, 0, TAU);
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
      (lead.kind === 'beast'
        ? lead.beast === 'wolf'
          ? 54
          : lead.beast === 'wraith'
            ? 86
            : lead.beast === 'wyrm'
              ? 112
              : 94
        : 85) *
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
    const label = r.stand && this.text.end ? this.text.end : r.win ? this.text.victory : this.text.defeat;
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

/** `#rrggbb` with an alpha, as `rgba()`. */
function hexA(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(255,210,122,${a})`;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** A small five-pointed star at (x, y). */
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * 0.45 : r;
    if (i) g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    else g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
  g.fill();
}
