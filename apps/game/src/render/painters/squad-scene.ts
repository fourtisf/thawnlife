/**
 * The prep sheet's squad scenes (`canvas[data-squad]`): one squad standing on the snow, whole
 * bodies, alive. A hero in front with the troops they lead behind (Shieldwall, Lancers or
 * Crossbows in the hero's colours and the tier's armour), or a beast (frost wolf, ice wraith, ice
 * titan) with its pack. They breathe and sway, and every few seconds the leader attacks (a sword
 * or hammer slash, a fireball, a lightning arrow, a bite, an ice shard, a ground slam) and the
 * troops follow. Allies face right, enemies face left, so the two sides face each other across the
 * sheet. The figures are the battle stage's own painters (`fighters.ts`); the idle loop is the
 * portraits' shared clock (`portrait-anim.ts`), which also keeps the scene still under reduced motion.
 *
 * The value is `squadKey` (army-model): `side|lead|troop|tier|men`.
 */
import { GAME_DATA } from '@thawline/content';
import { TAU } from '../ctx';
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
  drawWyrm,
  drawWolf,
  drawWraith,
  ease,
  TOP_TIER,
  type Kit,
  type Pose,
} from './fighters';
import { animatePortrait } from './portrait-anim';

/** The scene's drawing space (the canvas is scaled to fit). */
const W = 200;
const H = 120;
/** Where the leader stands. */
const GROUND = 104;
const LEAD_X = 124;
/** One attack every this many seconds. */
const CYCLE = 4.6;
/** When in the cycle the leader strikes, and for how long. */
const STRIKE_AT = 1.2;
const STRIKE = 0.85;

type Attack = 'sword' | 'hammer' | 'fire' | 'bolt' | 'arrow' | 'orb' | 'bomb' | 'bite' | 'shard' | 'slam';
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

/** The leader's size in the scene. */
const LEAD_SCALE: Readonly<Record<string, number>> = { wolf: 1.32, wraith: 1.14, titan: 0.86, wyrm: 0.78 };
/** A soldier's size, and how far apart they stand. */
const MAN_SCALE: Readonly<Record<string, number>> = {
  shield: 0.8,
  bow: 0.8,
  lance: 0.66,
  wolf: 0.84,
  wisp: 0.7,
  golem: 0.56,
};
const SPREAD: Readonly<Record<string, number>> = { lance: 1.3, wolf: 1.3, golem: 1.15 };
/** Soldier spots behind the leader (back row, then the nearer row): distance back, depth. */
const SPOTS: readonly (readonly [number, number])[] = [
  [42, -12],
  [70, -10],
  [98, -13],
  [56, 4],
  [86, 5],
];

export interface SquadScene {
  side: 'ally' | 'enemy';
  lead: string;
  troop: string;
  tier: number;
  men: number;
}

/** Reads a `data-squad` value (unknown parts fall back to an ally Shieldwall squad). */
export function parseSquad(v: string): SquadScene {
  const [side = 'ally', lead = 'bram', troop = 'shield', tier = '0', men = '0'] = v.split('|');
  return {
    side: side === 'enemy' ? 'enemy' : 'ally',
    lead,
    troop,
    tier: Math.max(0, Math.min(TOP_TIER, Math.floor(Number(tier) || 0))),
    men: Math.max(0, Math.min(SPOTS.length, Math.floor(Number(men) || 0))),
  };
}

const isBeast = (lead: string): boolean =>
  lead === 'wolf' || lead === 'wraith' || lead === 'titan' || lead === 'wyrm';

function heroKit(id: string): Kit {
  const H0 = (GAME_DATA.heroes as Readonly<Record<string, Partial<Kit> | undefined>>)[id];
  return {
    col: H0?.col ?? '#9fb6cc',
    col2: H0?.col2 ?? '#24313e',
    hair: H0?.hair ?? '#3a2a20',
    proj: H0?.proj ?? '#ffffff',
  };
}

function attackOf(lead: string): Attack {
  if (lead === 'wolf') return 'bite';
  if (lead === 'wraith' || lead === 'wyrm') return 'shard';
  if (lead === 'titan') return 'slam';
  return HERO_ATTACK[lead] ?? 'sword';
}

/** A small, stable number from the value: so the scenes on one sheet do not move in step. */
function seedOf(v: string): number {
  let h = 2166136261;
  for (let i = 0; i < v.length; i++) h = Math.imul(h ^ v.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Where an attack is at time `t`: 0..1 while striking, -1 otherwise. `delay` puts a soldier a
 * little behind their leader; t = 0 (the still pose) never strikes.
 */
export function strikeAt(t: number, off: number, delay = 0, dur = STRIKE): number {
  if (t <= 0) return -1;
  const tc = (((t + off * CYCLE - delay) % CYCLE) + CYCLE) % CYCLE;
  return tc >= STRIKE_AT && tc < STRIKE_AT + dur ? (tc - STRIKE_AT) / dur : -1;
}

// ------------------------------------------------------------------ the backdrop (cached)

const backdrops = new Map<string, HTMLCanvasElement>();

function backdrop(s: SquadScene, k: Kit | null, pw: number, ph: number): HTMLCanvasElement | null {
  const key = `${s.side}|${s.lead}|${pw}x${ph}`;
  const hit = backdrops.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = pw;
  cv.height = ph;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.scale(pw / W, ph / H);
  const enemy = s.side === 'enemy';
  // night sky: the allies under a warm dusk, the beasts under a cold, red-tinged one
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, enemy ? '#2a1830' : '#182a44');
  sky.addColorStop(0.62, enemy ? '#15101e' : '#0f1a2a');
  sky.addColorStop(1, enemy ? '#0c0a12' : '#0a111b');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // an aurora ribbon
  const au = g.createLinearGradient(0, 10, W, 40);
  const ac = enemy
    ? s.lead === 'titan' || s.lead === 'wyrm'
      ? '127,227,255'
      : '255,110,140'
    : '120,255,214';
  au.addColorStop(0, `rgba(${ac},0)`);
  au.addColorStop(0.45, `rgba(${ac},0.16)`);
  au.addColorStop(1, `rgba(${ac},0)`);
  g.fillStyle = au;
  g.beginPath();
  g.moveTo(0, 30);
  g.bezierCurveTo(50, 6, 120, 34, W, 12);
  g.lineTo(W, 30);
  g.bezierCurveTo(120, 52, 50, 24, 0, 46);
  g.closePath();
  g.fill();
  // stars
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 18; i++) {
    const x = (i * 53.7) % W;
    const y = (i * 29.3) % 44;
    g.fillRect(x, y, i % 3 ? 0.8 : 1.3, i % 3 ? 0.8 : 1.3);
  }
  // two ranges of mountains, then a line of pines
  const ridge = (y0: number, amp: number, col: string, seed: number) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 10) {
      const y = y0 - Math.abs(Math.sin(x * 0.031 + seed) * amp) - Math.sin(x * 0.11 + seed * 3) * amp * 0.25;
      g.lineTo(x, y);
    }
    g.lineTo(W, H);
    g.closePath();
    g.fill();
  };
  ridge(70, 22, enemy ? '#211a2e' : '#1a2940', 0.7);
  ridge(84, 14, enemy ? '#191523' : '#142033', 2.1);
  g.fillStyle = enemy ? '#120f19' : '#0f1828';
  for (let i = 0; i < 16; i++) {
    const x = i * 13.5 + ((i * 7) % 5);
    const h = 9 + ((i * 11) % 7);
    g.beginPath();
    g.moveTo(x - 4, 90);
    g.lineTo(x, 90 - h);
    g.lineTo(x + 4, 90);
    g.closePath();
    g.fill();
  }
  // the snowfield, lit where the squad stands
  const snow = g.createLinearGradient(0, 86, 0, H);
  snow.addColorStop(0, enemy ? '#3a3a52' : '#34506c');
  snow.addColorStop(1, enemy ? '#24222f' : '#1f3146');
  g.fillStyle = snow;
  g.beginPath();
  g.moveTo(0, 90);
  g.quadraticCurveTo(W / 2, 84, W, 90);
  g.lineTo(W, H);
  g.lineTo(0, H);
  g.closePath();
  g.fill();
  const lx = enemy ? W - LEAD_X : LEAD_X;
  const lit = g.createRadialGradient(lx - (enemy ? -20 : 20), GROUND, 4, lx - (enemy ? -20 : 20), GROUND, 90);
  lit.addColorStop(0, 'rgba(230,242,255,0.22)');
  lit.addColorStop(1, 'rgba(230,242,255,0)');
  g.fillStyle = lit;
  g.fillRect(0, 80, W, H - 80);
  // the leader's colour glowing behind them
  const glowCol = k
    ? k.col
    : s.lead === 'wolf'
      ? '#7fe3ff'
      : s.lead === 'titan' || s.lead === 'wyrm'
        ? '#9fe8ff'
        : '#c9e6ff';
  const gl = g.createRadialGradient(lx, 62, 2, lx, 62, 62);
  gl.addColorStop(0, hexA(glowCol, 0.32));
  gl.addColorStop(1, hexA(glowCol, 0));
  g.fillStyle = gl;
  g.fillRect(0, 0, W, H);
  // vignette
  const vg = g.createRadialGradient(W / 2, H * 0.55, H * 0.4, W / 2, H * 0.55, W * 0.62);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
  if (backdrops.size > 48) backdrops.clear();
  backdrops.set(key, cv);
  return cv;
}

function hexA(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(200,220,255,${a})`;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ------------------------------------------------------------------ the scene

interface Fig {
  x: number;
  y: number;
  k: number;
  draw: (g: CanvasRenderingContext2D) => void;
}

/** Paints scene `s` at time `t` into a context already scaled to the 200×120 space. */
export function paintSquadScene(g: CanvasRenderingContext2D, s: SquadScene, t: number, seed: number): void {
  const enemy = s.side === 'enemy';
  const dir = enemy ? -1 : 1;
  const beast = isBeast(s.lead);
  const kit = beast ? null : heroKit(s.lead);
  const lx = enemy ? W - LEAD_X : LEAD_X;
  const atk = attackOf(s.lead);
  const lp = strikeAt(t, seed);
  const pose = (p: number, ph: number): Pose => ({ t, p, walk: false, cheer: false, ph });
  // falling snow (behind the squad)
  g.fillStyle = 'rgba(235,245,255,0.7)';
  for (let i = 0; i < 14; i++) {
    const sp = 6 + (i % 5) * 2.2;
    const x = (((i * 37.3 + Math.sin(t * 0.8 + i) * 6 + t * 3) % W) + W) % W;
    const y = (i * 23.1 + t * sp) % (H + 6);
    g.beginPath();
    g.arc(x, y - 3, i % 4 ? 0.7 : 1.1, 0, TAU);
    g.fill();
  }
  const figs: Fig[] = [];
  // the troops (or the pack) behind the leader
  const mk = MAN_SCALE[s.troop] ?? 0.7;
  const spread = SPREAD[s.troop] ?? 1;
  for (let j = 0; j < s.men; j++) {
    const [back, depth] = SPOTS[j]!;
    const near = depth > 0;
    const x = lx - dir * back * spread;
    const y = GROUND + depth;
    const k = mk * (near ? 1.06 : 0.94);
    const ph = j * 1.9 + seed * TAU;
    const p = strikeAt(t, seed, 0.25 + j * 0.09, 0.7);
    figs.push({
      x,
      y,
      k,
      draw: (c) => {
        const o = pose(p, ph);
        switch (s.troop) {
          case 'wolf':
            drawWolf(c, o, false, PACK_FUR);
            break;
          case 'wisp':
            drawWraith(c, o, true);
            break;
          case 'golem':
            drawTitan(c, o, GOLEM_ICE);
            break;
          default: {
            const K = kit ?? heroKit('bram');
            if (j === 0) {
              // the squad's banner, carried by the first soldier
              c.save();
              if (s.troop === 'lance') c.translate(-9, -44);
              else c.translate(-8, -20);
              drawBanner(c, K, s.troop, t, ph);
              c.restore();
            }
            if (s.troop === 'lance')
              drawCavalry(c, K, s.tier, o, p >= 0 ? (p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4) : 0);
            else if (s.troop === 'bow') drawCrossbow(c, K, s.tier, o);
            else drawInfantry(c, K, s.tier, o);
          }
        }
      },
    });
  }
  // the leader
  const lk = beast ? (LEAD_SCALE[s.lead] ?? 1) : 1.18;
  figs.push({
    x: lx,
    y: GROUND,
    k: lk,
    draw: (c) => {
      const o = pose(lp, seed * 3);
      if (!beast) drawHero(c, s.lead, kit!, o, MELEE.has(atk));
      else if (s.lead === 'wraith') drawWraith(c, o);
      else if (s.lead === 'titan') drawTitan(c, o);
      else if (s.lead === 'wyrm') drawWyrm(c, o);
      else drawWolf(c, o, false);
    },
  });
  figs.sort((a, b) => a.y - b.y);
  // a pulsing ring of light under the leader
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + seed * TAU);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const ringCol = kit ? kit.col : enemy ? '#ff6f8c' : '#7fe3ff';
  g.strokeStyle = hexA(ringCol, 0.18 + pulse * 0.22);
  g.lineWidth = 1.6;
  g.beginPath();
  g.ellipse(lx, GROUND + 1, 22 + pulse * 3, 5 + pulse * 0.8, 0, 0, TAU);
  g.stroke();
  g.restore();
  for (const f of figs) {
    // a soft shadow on the snow
    g.fillStyle = 'rgba(4,8,16,0.35)';
    g.beginPath();
    g.ellipse(f.x, f.y + 0.5, 16 * f.k, 3.6 * f.k, 0, 0, TAU);
    g.fill();
  }
  for (const f of figs) {
    g.save();
    g.translate(f.x, f.y);
    g.scale(f.k * dir, f.k);
    f.draw(g);
    g.restore();
  }
  // the leader's blow
  if (lp >= 0) strikeFx(g, atk, lx, dir, lp, kit ? kit.proj : beast ? '#bff4ff' : '#ffffff', lk);
  // breath in the cold air, now and then
  const br = ((t * 0.5 + seed) % 1) * 1;
  if (br < 0.5 && !beast) {
    g.fillStyle = `rgba(230,242,255,${0.22 * (1 - br * 2)})`;
    g.beginPath();
    g.arc(lx + dir * (10 + br * 14) * lk, GROUND - 52 * lk - br * 4, 2 + br * 5, 0, TAU);
    g.fill();
  }
}

/** The leader's attack picture: a slash for melee, a shot for ranged, a ground slam for the titan. */
function strikeFx(
  g: CanvasRenderingContext2D,
  atk: Attack,
  x: number,
  dir: number,
  p: number,
  col: string,
  k: number,
): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  if (atk === 'slam') {
    if (p > 0.45) {
      const q = clamp01((p - 0.45) / 0.55);
      g.strokeStyle = `rgba(190,240,255,${0.7 * (1 - q)})`;
      g.lineWidth = 2.4 * (1 - q) + 0.6;
      g.beginPath();
      g.ellipse(x + dir * 16, GROUND, 10 + q * 46, 3 + q * 9, 0, 0, TAU);
      g.stroke();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI + (i / 5) * Math.PI;
        g.fillStyle = `rgba(220,248,255,${0.8 * (1 - q)})`;
        g.fillRect(x + dir * 16 + Math.cos(a) * q * 30, GROUND - 4 + Math.sin(a) * q * 18, 2, 2);
      }
    }
  } else if (MELEE.has(atk)) {
    if (p > 0.38 && p < 0.8) {
      const q = clamp01((p - 0.38) / 0.42);
      const cx = x + dir * 22 * k;
      const cy = GROUND - 34 * k;
      g.strokeStyle = hexA(atk === 'bite' ? '#bff4ff' : col, 0.9 * (1 - q));
      g.lineWidth = 4 * (1 - q) + 1;
      g.beginPath();
      const a0 = dir > 0 ? -1.6 : Math.PI + 1.6;
      const sweep = (dir > 0 ? 1 : -1) * (0.6 + ease(q) * 2);
      g.arc(cx, cy, 20 * k, a0, a0 + sweep, dir < 0);
      g.stroke();
      // sparks off the blow
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3 + q * 2;
        g.fillStyle = hexA('#fff1c4', 0.9 * (1 - q));
        g.fillRect(cx + dir * (20 + q * 16) + Math.cos(a) * q * 8, cy + Math.sin(a) * q * 10, 1.6, 1.6);
      }
    }
  } else if (p > 0.32) {
    // a shot flying out toward the other side of the sheet
    const q = clamp01((p - 0.32) / 0.6);
    const sx = x + dir * 16 * k;
    const sy = GROUND - 38 * k;
    const px = sx + dir * ease(q) * 120;
    const py = sy - Math.sin(q * Math.PI) * (atk === 'bomb' ? 22 : 4);
    const r = atk === 'fire' || atk === 'bomb' ? 4 : atk === 'orb' ? 3.6 : 2.4;
    const tail = g.createLinearGradient(px - dir * 26, py, px, py);
    tail.addColorStop(0, hexA(col, 0));
    tail.addColorStop(1, hexA(col, 0.85 * (1 - q * 0.4)));
    g.strokeStyle = tail;
    g.lineWidth = r * 1.3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(px - dir * 26, py + (atk === 'bomb' ? 4 : 0));
    g.lineTo(px, py);
    g.stroke();
    const glow = g.createRadialGradient(px, py, 0, px, py, r * 3);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.35, hexA(col, 0.8));
    glow.addColorStop(1, hexA(col, 0));
    g.fillStyle = glow;
    g.beginPath();
    g.arc(px, py, r * 3, 0, TAU);
    g.fill();
    if (atk === 'bolt' && q < 0.7) {
      // a crackle of lightning along the arrow
      g.strokeStyle = 'rgba(220,240,255,0.8)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(px - dir * 20, py);
      for (let i = 1; i <= 4; i++) g.lineTo(px - dir * (20 - i * 5), py + (i % 2 ? -3 : 3));
      g.stroke();
    }
  }
  g.restore();
}

/** `canvas[data-squad]`: the animated scene for a `squadKey` value. */
export function squadScene(cv: HTMLCanvasElement, v: string): void {
  const s = parseSquad(v);
  const seed = seedOf(v);
  const kit = isBeast(s.lead) ? null : heroKit(s.lead);
  animatePortrait(cv, (t) => {
    const g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    const bd = backdrop(s, kit, cv.width, cv.height);
    if (bd) g.drawImage(bd, 0, 0);
    g.save();
    g.scale(cv.width / W, cv.height / H);
    paintSquadScene(g, s, t, seed);
    g.restore();
  });
}
