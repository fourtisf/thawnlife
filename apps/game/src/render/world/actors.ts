/**
 * Per-frame world drawers ported from the prototype RENDER + EXTRA ANIMATION sections.
 * Every function draws onto a `Surface` (Pen in game, CanvasSurface in tools) and reads only its
 * view + `FrameInfo`. Text is never drawn here: functions that had a label return its anchor.
 */
import { clamp, easeBack, easeInOut, easeOut, lerp } from '@thawline/shared';
import { TAU, rr, type SpriteDef, type Surface } from '../ctx';
import {
  T,
  TIER_STYLE,
  buildingScale,
  buildingTier,
  paintOf,
  paintRgb,
  plinthOf,
  tierSprite,
  type Tier,
} from '../painters/tiers';
import { drawTroop, troopKit, type Kit, type Pose } from '../painters/fighters';
import { compoundPieces, drawCompound } from '../painters/compound';
import { drawAscendBack, drawAscendFront } from '../painters/ascend';
import { drawSkinBehind, drawSkinFront, hasSkinArt, type SkinArtOpts } from '../painters/skin-art';
import { LEGEND_LV, MAX_LOOK_LV } from '../../sim/tier';
import { MARCH_FADE, type Bird, type Footprint, type Marcher, type TimedSpot } from './fx';
import { drawCampExtras } from './camp';
import { drawYardExtras } from './yard';
import { CREW_COLS } from './crew';
import {
  iconOf,
  sprOf,
  sprVariant,
  type Atlas,
  type Bolt,
  type BuildingView,
  type ChestView,
  type ChiefView,
  type CoalView,
  type ColossusView,
  type Corpse,
  type EnemyView,
  type Fly,
  type FrameInfo,
  type IceView,
  type PlotView,
  type PodView,
  type PylonPipe,
  type ResourceItem,
  type Ring,
  type TreeView,
  type WorkerView,
  type Zap,
} from './views';

const rnd = (f: FrameInfo, a: number, b: number) => a + f.rand() * (b - a);
const remainMs = (bd: { endAt: number }, nowMs: number) => Math.max(0, bd.endAt - nowMs);

// ------------------------------------------------------------------ resources on the map

export function drawTree(g: Surface, t: TreeView, f: FrameInfo): void {
  const s = t.s;
  const pine = sprVariant(f.atlas, 'pine', t.v);
  const flip = t.seed > 4.5;
  if (t.stumpT > 0) {
    g.sprite(sprOf(f.atlas, 'stump'), t.x, t.y, s);
    if (t.fallT > 0) {
      const e = 1 - t.fallT / 0.95;
      let a: number;
      if (e < 0.18) a = Math.sin(e * 90) * 0.012 + e * 0.12;
      else {
        const q = (e - 0.18) / 0.82;
        a =
          q < 0.8 ? 0.02 + Math.pow(q / 0.8, 2.4) * 1.5 : 1.52 - Math.sin(((q - 0.8) / 0.2) * Math.PI) * 0.1;
      }
      a *= t.fallDir;
      const al = e > 0.86 ? 1 - (e - 0.86) / 0.14 : 1;
      g.save();
      g.translate(t.x, t.y - 6);
      g.rotate(a);
      g.globalAlpha = al;
      g.sprite(pine, 0, 6, s, flip);
      g.restore();
    } else if (t.stumpT < 5) {
      const gr = 1 - t.stumpT / 5;
      g.sprite(pine, t.x, t.y, s * 0.25 * gr, flip, 0.8);
    }
    return;
  }
  const behind = f.playerY < t.y - 4 && f.playerY > t.y - 150 * s && Math.abs(f.playerX - t.x) < 44 * s;
  t.fade = lerp(t.fade || 1, behind ? 0.45 : 1, 0.15);
  const w = f.isWarm(t.x, t.y);
  const time = f.time;
  const sway =
    Math.sin(time * 1.1 + t.seed) * (w ? 0.016 : 0.008) +
    Math.sin(time * 2.4 + t.seed * 2) * 0.004 +
    Math.sin(time * 40) * 0.06 * t.shake +
    f.stormIntensity * 0.05 * Math.sin(time * 3 + t.seed);
  const p = t.pop < 1 ? easeBack(t.pop) : 1;
  g.sprite(w ? pine : sprVariant(f.atlas, 'pineF', t.v), t.x, t.y, s * p, flip, t.fade, sway + (t.sa || 0));
  if (t.notch > 0) {
    const sd = t.notchDir || 1;
    const ex = t.x + sd * 5 * s;
    const y = t.y - 14 * s;
    const d = (2.5 + t.notch * 1.7) * s;
    const h = (4 + t.notch * 1.3) * s;
    g.fillStyle = '#2a1a10';
    g.beginPath();
    g.moveTo(ex, y - h);
    g.lineTo(ex - sd * d, y);
    g.lineTo(ex, y + h * 0.55);
    g.closePath();
    g.fill();
    g.fillStyle = '#e8c18e';
    g.beginPath();
    g.moveTo(ex - sd * d * 0.15, y - h * 0.7);
    g.lineTo(ex - sd * d * 0.85, y - 0.4);
    g.lineTo(ex - sd * d * 0.15, y - h * 0.1);
    g.closePath();
    g.fill();
  }
}

/** Caller draws only `found` rocks (prototype display list). */
export function drawCoal(g: Surface, c: CoalView, f: FrameInfo): void {
  if (c.hidden) return;
  const sh = c.shake > 0 ? Math.sin(f.time * 50) * 2 * c.shake : 0;
  g.sprite(sprOf(f.atlas, c.coal > 0 ? 'coal' : 'coalEmpty'), c.x + sh, c.y, c.s);
}

/** Caller draws only ices that are not `done`. */
export function drawIce(g: Surface, o: IceView, f: FrameInfo): void {
  const spr = sprOf(f.atlas, 'iceSurv');
  if (o.found) {
    const t = 1 - o.crack / 1.1;
    const j = Math.sin(f.time * 60) * 2 * t;
    g.sprite(spr, o.x + j, o.y, 1);
    if (f.fx && f.rand() < 0.3)
      f.fx.add({
        k: 'shard',
        x: o.x + rnd(f, -20, 20),
        y: o.y - rnd(f, 10, 50),
        vx: rnd(f, -40, 40),
        vy: rnd(f, -80, -20),
        l: 0.5,
        m: 0.5,
        s: rnd(f, 2, 3.5),
        g: 500,
        r: 0,
      });
  } else g.sprite(spr, o.x, o.y, 1);
}

export function drawChest(g: Surface, o: ChestView, f: FrameInfo): void {
  const A = f.atlas;
  if (!o.found) {
    g.sprite(sprOf(A, 'iceChest'), o.x, o.y, o.big ? 1.15 : 0.85);
    return;
  }
  if (o.opened) {
    g.sprite(sprOf(A, 'chestOpen'), o.x, o.y, o.big ? 1.4 : 1);
    return;
  }
  g.sprite(sprOf(A, o.big ? 'bigChest' : 'chest'), o.x, o.y + Math.sin(f.time * 3) * 0.8, 1);
  if (f.fx && f.rand() < 0.08) f.fx.sparkle(o.x + rnd(f, -12, 12), o.y - rnd(f, 10, 30), 1, '#bfefff');
}

export function drawPod(g: Surface, pod: PodView, f: FrameInfo): void {
  if (pod.opened) {
    g.sprite(sprOf(f.atlas, 'podOpen'), pod.x, pod.y);
    return;
  }
  const j = pod.found ? Math.sin(f.time * 50) * 2 : 0;
  g.sprite(sprOf(f.atlas, 'pod'), pod.x + j, pod.y);
}

// ------------------------------------------------------------------ fire

export function drawFlame(g: Surface, x: number, y: number, s: number, time: number): void {
  const fl = 1 + 0.15 * Math.sin(time * 20 + x) + 0.1 * Math.sin(time * 33 + y);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const gr = g.createRadialGradient(x, y, 0, x, y, 16 * s * fl);
  gr.addColorStop(0, 'rgba(255,240,200,1)');
  gr.addColorStop(0.4, 'rgba(255,150,60,0.85)');
  gr.addColorStop(1, 'rgba(255,80,20,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, 16 * s * fl, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,245,210,.95)';
  g.beginPath();
  g.moveTo(x - 4 * s, y + 2);
  g.quadraticCurveTo(x, y - 16 * s * fl, x + 4 * s, y + 2);
  g.closePath();
  g.fill();
  g.restore();
}

/**
 * Firebox glow + flame tongues + grate. The prototype clipped a gradient rectangle to the door
 * arch; here the arch itself is filled with the gradient, and the tongues (which always peak
 * below the arch) need no clip.
 */
/**
 * Firebox colours by tier: orange, hotter and hotter up to white-gold, a violet crystal flame,
 * then the blue-white flame of a legendary furnace.
 */
const FIRE: readonly { glow: [string, string, string]; tongue: (k: number) => string }[] = [
  { glow: ['255,240,190', '255,140,50', '120,30,10'], tongue: (k) => `255,${160 + k * 10},${60 + k * 8}` },
  { glow: ['255,240,190', '255,140,50', '120,30,10'], tongue: (k) => `255,${160 + k * 10},${60 + k * 8}` },
  { glow: ['255,244,200', '255,156,56', '135,36,10'], tongue: (k) => `255,${170 + k * 9},${64 + k * 8}` },
  { glow: ['255,248,214', '255,172,64', '150,42,12'], tongue: (k) => `255,${178 + k * 9},${70 + k * 9}` },
  { glow: ['255,252,228', '255,192,90', '170,60,18'], tongue: (k) => `255,${192 + k * 8},${96 + k * 10}` },
  { glow: ['255,252,232', '255,206,92', '190,72,20'], tongue: (k) => `255,${204 + k * 7},${110 + k * 10}` },
  { glow: ['255,240,255', '214,140,255', '90,30,160'], tongue: (k) => `${220 + k * 5},${150 + k * 12},255` },
  { glow: ['236,250,255', '150,214,255', '40,80,170'], tongue: (k) => `${170 + k * 10},${220 + k * 4},255` },
];

export function drawFurnaceFire(g: Surface, sc: number, fade: number, f: FrameInfo, tier: Tier = 0): void {
  const t = f.time;
  const C = FIRE[tier]!;
  g.save();
  g.translate(f.furnaceX, f.furnaceY);
  g.scale(sc, sc);
  g.globalAlpha = fade;
  const on = f.fuel > 0;
  const pow = on ? (f.overdrive > 0 ? 1.3 : 0.7 + 0.3 * Math.min(1, f.fuel / 10)) : 0.15;
  const gr = g.createRadialGradient(0, -40, 2, 0, -50, 60);
  gr.addColorStop(0, `rgba(${C.glow[0]},${pow})`);
  gr.addColorStop(0.4, `rgba(${C.glow[1]},${pow})`);
  gr.addColorStop(1, `rgba(${C.glow[2]},${pow * 0.8})`);
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(-32, -32);
  g.lineTo(-32, -76);
  g.quadraticCurveTo(0, -108, 32, -76);
  g.lineTo(32, -32);
  g.closePath();
  g.fill();
  if (on) {
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 7; k++) {
      const ph = t * (3 + k * 0.7) + k;
      const fx = -24 + k * 8;
      const h = 20 + 12 * Math.sin(ph) + (f.overdrive > 0 ? 14 : 0);
      g.fillStyle = `rgba(${C.tongue(k)},0.55)`;
      g.beginPath();
      g.moveTo(fx - 7, -32);
      g.quadraticCurveTo(fx + Math.sin(ph * 1.3) * 4, -32 - h * 1.6, fx + 7, -32);
      g.closePath();
      g.fill();
    }
  }
  g.globalCompositeOperation = 'source-over';
  g.restore();
  g.save();
  g.translate(f.furnaceX, f.furnaceY);
  g.scale(sc, sc);
  g.globalAlpha = fade;
  g.strokeStyle = '#3a3f46';
  g.lineWidth = 3;
  for (let k = -2; k <= 2; k++) {
    g.beginPath();
    g.moveTo(k * 11, -32);
    g.lineTo(k * 11, -80 + Math.abs(k) * 5);
    g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------------ building extras

export function drawFlag(g: Surface, x: number, y: number, col: string, sc: number, f: FrameInfo): void {
  const t = f.time;
  const wind = 1 + f.stormIntensity * 2.5;
  const wave = (u: number, base: number) => base + Math.sin(t * 7 * wind - u * 4) * 2.4 * u * wind;
  g.save();
  g.translate(x, y);
  g.scale(sc, sc);
  g.strokeStyle = '#4a3a2a';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -26);
  g.stroke();
  const segs = 6;
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(0, -26);
  for (let k = 0; k <= segs; k++) g.lineTo((k / segs) * 20, wave(k / segs, -26));
  for (let k = segs; k >= 0; k--) g.lineTo((k / segs) * 20, wave(k / segs, -16));
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.25)';
  g.beginPath();
  g.moveTo(0, -26);
  for (let k = 0; k <= segs; k++) g.lineTo((k / segs) * 20, wave(k / segs, -26));
  g.lineTo(20, -23);
  g.lineTo(0, -23);
  g.closePath();
  g.fill();
  g.restore();
}

const gear = (g: Surface, teeth: number, rOut: number, rIn: number) => {
  g.beginPath();
  for (let k = 0; k < teeth; k++) {
    const a = (k / teeth) * TAU;
    const r = k % 2 ? rIn : rOut;
    if (k === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
};

/** The furnace's metal by tier (gears, piston cap): copper ×2, steel, bronze, silver, gold, amethyst, frost. */
const FURNACE_METAL: readonly [string, string][] = [
  ['#8a6a40', '#c27a42'],
  ['#8a6a40', '#c27a42'],
  ['#4f5b68', '#96a4b3'],
  ['#9a5a2a', '#d6702c'],
  ['#8b97a5', '#e6edf4'],
  ['#b8902e', '#f0c048'],
  ['#6b3fa0', '#c9a2ff'],
  ['#8fb4cc', '#ceecff'],
];

export function drawFurnaceExtras(g: Surface, sc: number, f: FrameInfo, tier: Tier = 0, lvl = 1): void {
  const [metalDark, metal] = FURNACE_METAL[tier]!;
  const t = f.time;
  const on = f.fuel > 0;
  const spd = on ? (f.overdrive > 0 ? 4 : 1.4) : 0;
  const HX = f.furnaceX;
  const HY = f.furnaceY;
  g.save();
  g.translate(HX, HY);
  g.scale(sc, sc);
  g.save();
  g.translate(66, -118);
  g.rotate(t * spd);
  g.fillStyle = metalDark;
  gear(g, 20, 12, 9);
  g.fillStyle = '#4a535e';
  g.beginPath();
  g.arc(0, 0, 4, 0, TAU);
  g.fill();
  g.restore();
  g.save();
  g.translate(54, -104);
  g.rotate(-t * spd * 1.6);
  g.fillStyle = metal;
  gear(g, 14, 7.5, 5.5);
  g.restore();
  const pz = on ? Math.sin(t * spd * 3) * 5 : 0;
  g.fillStyle = '#59636f';
  rr(g, -84, -70 + pz, 12, 18, 3);
  g.fill();
  g.fillStyle = metal;
  g.fillRect(-86, -72 + pz, 16, 4);
  g.fillStyle = '#e8eef4';
  g.beginPath();
  g.arc(-38, -122, 7, 0, TAU);
  g.fill();
  g.strokeStyle = '#3a434e';
  g.lineWidth = 1.5;
  g.stroke();
  const na = -2.2 + (f.fuel / Math.max(1, f.fuelMax)) * 2.4 + Math.sin(t * 9) * 0.06 * (on ? 1 : 0);
  g.strokeStyle = '#ff4a1a';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(-38, -122);
  g.lineTo(-38 + Math.cos(na) * 5.5, -122 + Math.sin(na) * 5.5);
  g.stroke();
  if (on && f.fx && f.rand() < 0.25)
    f.fx.add({
      k: 'steam',
      x: HX - 88 * sc,
      y: HY - 60 * sc,
      vx: rnd(f, -20, -6),
      vy: rnd(f, -30, -14),
      l: 0.9,
      m: 0.9,
      s: rnd(f, 4, 7),
    });
  if (lvl >= 10) {
    // a glowing crown ring on the dome (Lv.10+)
    const S = TIER_STYLE[tier]!;
    const p = 0.55 + 0.25 * Math.sin(t * 2.4);
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = `rgba(${S.light},${p})`;
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(0, -172, 40, 11, 0, 0, TAU);
    g.stroke();
    g.strokeStyle = `rgba(255,255,255,${p * 0.6})`;
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(0, -172, 40, 11, 0, 0, TAU);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  g.restore();
  drawFlag(g, HX - 2, HY - 176 * sc, tier ? TIER_STYLE[tier]!.banner : '#ff6b2c', 1.05, f);
}

// ------------------------------------------------------------------ building tiers (look by level)

/** Magic flames by tier: crystal burns violet, legendary blue-white (the others burn orange). */
const MAGIC_FLAME: Readonly<Partial<Record<number, [string, string, string, string]>>> = {
  6: ['rgba(255,240,255,1)', 'rgba(204,140,255,0.85)', 'rgba(130,60,255,0)', 'rgba(250,236,255,.95)'],
  7: ['rgba(240,252,255,1)', 'rgba(120,200,255,0.85)', 'rgba(40,110,255,0)', 'rgba(235,250,255,.95)'],
};

/** A small flame in the tier's colour. */
function tierFlame(g: Surface, x: number, y: number, s: number, tier: Tier, time: number): void {
  const M = MAGIC_FLAME[tier];
  if (!M) {
    drawFlame(g, x, y, s, time);
    return;
  }
  const fl = 1 + 0.15 * Math.sin(time * 20 + x) + 0.1 * Math.sin(time * 33 + y);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const gr = g.createRadialGradient(x, y, 0, x, y, 16 * s * fl);
  gr.addColorStop(0, M[0]);
  gr.addColorStop(0.4, M[1]);
  gr.addColorStop(1, M[2]);
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, 16 * s * fl, 0, TAU);
  g.fill();
  g.fillStyle = M[3];
  g.beginPath();
  g.moveTo(x - 4 * s, y + 2);
  g.quadraticCurveTo(x, y - 16 * s * fl, x + 4 * s, y + 2);
  g.closePath();
  g.fill();
  g.restore();
}

/** A soft round glow in "r,g,b" (fixed gradient stops: callers pulse it with `globalAlpha`). */
function softGlow(g: Surface, x: number, y: number, r: number, light: string, a: number): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= a;
  const gl = g.createRadialGradient(x, y, 0, x, y, r);
  gl.addColorStop(0, `rgba(${light},1)`);
  gl.addColorStop(1, `rgba(${light},0)`);
  g.fillStyle = gl;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.restore();
}

/**
 * A tall hanging banner on a pole (Lv.5+), swaying in the wind; `dir` = which way it faces,
 * `glow` lights its finial (Lv.10+).
 */
function drawBanner(
  g: Surface,
  x: number,
  y: number,
  sc: number,
  tier: Tier,
  dir: number,
  f: FrameInfo,
  glow: boolean,
  cloth: string = TIER_STYLE[tier]!.banner,
): void {
  const S = TIER_STYLE[tier]!;
  const t = f.time;
  const wind = 1 + f.stormIntensity * 2.5;
  const sway = (u: number) => Math.sin(t * 2.6 * wind + u * 2.2 + x * 0.01) * 3 * u * wind;
  g.save();
  g.translate(x, y);
  g.scale(sc, sc);
  // pole + finial
  g.strokeStyle = '#3a2c20';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -64);
  g.stroke();
  g.strokeStyle = S.bannerTrim;
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(-2 * dir, -60);
  g.lineTo(18 * dir, -60);
  g.stroke();
  g.fillStyle = S.bannerTrim;
  g.beginPath();
  g.arc(0, -66, glow ? 3.4 : 2.6, 0, TAU);
  g.fill();
  if (glow) softGlow(g, 0, -66, 10, S.light, 0.7 + 0.3 * Math.sin(t * 3));
  // cloth (swallowtail)
  const x0 = 2 * dir;
  const x1 = 16 * dir;
  const top = -59;
  const bot = -26;
  g.fillStyle = cloth;
  g.beginPath();
  g.moveTo(x0, top);
  g.lineTo(x1, top);
  g.lineTo(x1 + sway(1), bot);
  g.lineTo((x0 + x1) / 2 + sway(0.8), bot + -6);
  g.lineTo(x0 + sway(1), bot);
  g.closePath();
  g.fill();
  // trim + emblem: a flame, a crystal (crystal tier) or a snowflake (legendary)
  g.strokeStyle = S.bannerTrim;
  g.lineWidth = 1.4;
  g.stroke();
  const ex = (x0 + x1) / 2 + sway(0.45);
  const ey = -46;
  g.fillStyle = S.bannerTrim;
  g.beginPath();
  if (tier >= T.legend) {
    g.strokeStyle = S.bannerTrim;
    g.lineWidth = 1.3;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI;
      g.moveTo(ex - Math.cos(a) * 4.5, ey - Math.sin(a) * 4.5);
      g.lineTo(ex + Math.cos(a) * 4.5, ey + Math.sin(a) * 4.5);
    }
    g.stroke();
  } else if (tier >= T.crystal) {
    g.moveTo(ex, ey - 6);
    g.lineTo(ex + 3.6, ey);
    g.lineTo(ex, ey + 5);
    g.lineTo(ex - 3.6, ey);
    g.closePath();
    g.fill();
  } else {
    g.moveTo(ex, ey - 5);
    g.quadraticCurveTo(ex + 4.5, ey + 1, ex, ey + 4);
    g.quadraticCurveTo(ex - 4.5, ey + 1, ex, ey - 5);
    g.fill();
  }
  g.restore();
}

/** A lantern on a post (Lv.4–7), swinging a little in the wind; `dir` = where its arm points. */
function drawLantern(
  g: Surface,
  x: number,
  y: number,
  sc: number,
  tier: Tier,
  dir: number,
  f: FrameInfo,
  lit: boolean,
): void {
  const S = TIER_STYLE[tier]!;
  const t = f.time;
  const wind = 1 + f.stormIntensity * 2.5;
  g.save();
  g.translate(x, y);
  g.scale(sc, sc);
  g.strokeStyle = '#3a2c20';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -48);
  g.lineTo(11 * dir, -48);
  g.stroke();
  g.translate(10 * dir, -47);
  g.rotate(Math.sin(t * 2.2 * wind + x * 0.02) * 0.09 * wind);
  // chain, cap, glass, base
  g.strokeStyle = '#2b2f36';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, 4);
  g.stroke();
  g.fillStyle = '#2f343c';
  g.beginPath();
  g.moveTo(-5.5, 7);
  g.lineTo(0, 3);
  g.lineTo(5.5, 7);
  g.closePath();
  g.fill();
  g.fillStyle = lit ? '#ffd27a' : '#5a6470';
  g.fillRect(-4, 7, 8, 10);
  g.strokeStyle = S.trim;
  g.lineWidth = 1.2;
  g.beginPath();
  g.rect(-4, 7, 8, 10);
  g.stroke();
  g.beginPath();
  g.moveTo(0, 7);
  g.lineTo(0, 17);
  g.stroke();
  g.fillStyle = '#2f343c';
  g.fillRect(-5, 17, 10, 2.2);
  if (lit && !f.lite) softGlow(g, 0, 12, 18, '255,200,120', 0.55 + 0.12 * Math.sin(t * 5 + x));
  g.restore();
}

/** An iron brazier with a live flame (Lv.6+). */
function drawBrazier(
  g: Surface,
  x: number,
  y: number,
  sc: number,
  tier: Tier,
  f: FrameInfo,
  lit: boolean,
): void {
  const S = TIER_STYLE[tier]!;
  g.save();
  g.translate(x, y);
  g.scale(sc, sc);
  g.strokeStyle = '#2b2f36';
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-5, 0);
  g.lineTo(-2, -12);
  g.moveTo(5, 0);
  g.lineTo(2, -12);
  g.moveTo(0, 1);
  g.lineTo(0, -12);
  g.stroke();
  g.fillStyle = '#3a414b';
  g.beginPath();
  g.moveTo(-9, -14);
  g.quadraticCurveTo(0, -4, 9, -14);
  g.closePath();
  g.fill();
  g.strokeStyle = S.trim;
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(-9, -14);
  g.lineTo(9, -14);
  g.stroke();
  g.restore();
  if (lit) tierFlame(g, x, y - 16 * sc, 0.62 * sc, tier, f.time);
}

/** Behind the building: a glow in the level's colour on the ground (Lv.2+) and slow light rays (furnace Lv.15). */
function drawTierBack(
  g: Surface,
  b: BuildingView,
  base: SpriteDef,
  sc: number,
  tier: Tier,
  lvl: number,
  f: FrameInfo,
): void {
  if (lvl < 2 || b.frozen || f.lite) return;
  const S = TIER_STYLE[tier]!;
  const P = plinthOf(base);
  const t = f.time;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const cy = b.y + P.cy * sc;
  const r = P.rx * sc * 1.35;
  // gradient colours stay fixed (each new colour is a new texture): the pulse is the alpha
  g.globalAlpha = 0.85 + 0.15 * Math.sin(t * 1.8 + b.x * 0.01);
  const gr = g.createRadialGradient(b.x, cy, 0, b.x, cy, r);
  // the ground glows in the level's colour
  const glow = paintRgb(base, lvl);
  gr.addColorStop(0, `rgba(${glow},${(0.1 + 0.025 * tier).toFixed(3)})`);
  gr.addColorStop(1, `rgba(${glow},0)`);
  g.fillStyle = gr;
  g.beginPath();
  g.ellipse(b.x, cy, r, r * 0.42, 0, 0, TAU);
  g.fill();
  g.globalAlpha = 1;
  if (lvl >= 15 && b.kind === 'furnace') {
    const ox = b.x;
    const oy = b.y - base.ay * 0.55 * sc;
    const len = base.h * 0.95 * sc;
    const rays = g.createRadialGradient(ox, oy, 0, ox, oy, len);
    rays.addColorStop(0, `rgba(${S.light},0.13)`);
    rays.addColorStop(1, `rgba(${S.light},0)`);
    g.fillStyle = rays;
    for (let k = 0; k < 8; k++) {
      const a = t * 0.25 + (k / 8) * TAU;
      g.beginPath();
      g.moveTo(ox, oy);
      g.lineTo(ox + Math.cos(a - 0.09) * len, oy + Math.sin(a - 0.09) * len);
      g.lineTo(ox + Math.cos(a + 0.09) * len, oy + Math.sin(a + 0.09) * len);
      g.closePath();
      g.fill();
    }
  }
  g.restore();
}

/**
 * In front of the building, the decorations its level has earned (`sim/tier.ts`): a flag (Lv.2)
 * that becomes a banner (Lv.5), a lantern (Lv.4) that becomes a second banner (Lv.8), braziers
 * (Lv.6, Lv.12), sparkles (Lv.10) and floating crystals (Lv.14, one more at Lv.15).
 */
function drawTierFront(
  g: Surface,
  b: BuildingView,
  base: SpriteDef,
  sc: number,
  tier: Tier,
  lvl: number,
  f: FrameInfo,
): void {
  if (lvl < 2) return;
  const P = plinthOf(base);
  const t = f.time;
  const cy = b.y + P.cy * sc;
  const side = P.rx * sc * 0.97;
  const bs = clamp(0.7 + base.h / 320, 0.75, 1.25) * (1 + 0.025 * tier);
  const lit = !b.frozen;
  const glow = lvl >= 10;
  // flags and banners fly the level's colour, like the building
  const cloth = paintOf(base, lvl);
  if (lvl >= 5) drawBanner(g, b.x - side, cy, bs, tier, -1, f, glow, cloth);
  else drawFlag(g, b.x - side, cy, cloth, bs * 1.05, f);
  if (lvl >= 8) drawBanner(g, b.x + side, cy, bs, tier, 1, f, glow, cloth);
  else if (lvl >= 4) drawLantern(g, b.x + side, cy, bs, tier, 1, f, lit);
  const braziers = lvl >= 12 ? [Math.PI * 0.2, Math.PI * 0.8] : lvl >= 6 ? [Math.PI * 0.2] : [];
  for (const a of braziers) {
    const x = b.x + Math.cos(a) * P.rx * sc * 0.82;
    const y = cy + Math.sin(a) * P.ry * sc * 0.82;
    drawBrazier(g, x, y, bs * 0.95, tier, f, lit);
  }
  if (b.frozen || f.lite) return;
  const spark = tier >= T.legend ? '#dcf6ff' : tier >= T.crystal ? '#f3d9ff' : '#ffe08a';
  if (lvl >= 10 && f.fx && f.rand() < 0.03 + 0.012 * (lvl - 10)) {
    const w = base.w * 0.38 * sc;
    f.fx.sparkle(b.x + rnd(f, -w, w), b.y - rnd(f, 0.25, 0.9) * base.ay * sc, 1, spark);
  }
  if (lvl >= 14) {
    const hall = b.kind === 'furnace';
    const [halo, edge, core] =
      tier >= T.legend
        ? ['rgba(200,240,255,0.55)', 'rgba(120,200,255,0)', 'rgba(235,250,255,0.95)']
        : ['rgba(232,200,255,0.55)', 'rgba(170,110,255,0)', 'rgba(250,238,255,0.95)'];
    g.save();
    g.globalCompositeOperation = 'lighter';
    const oy = b.y - base.ay * 0.62 * sc;
    const n = (hall ? 3 : 2) + (lvl >= 15 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const a = t * 0.9 + (k / n) * TAU + b.x * 0.01;
      const x = b.x + Math.cos(a) * base.w * 0.46 * sc;
      const y = oy + Math.sin(a) * 16 * sc + Math.sin(t * 2 + k) * 5;
      const s = (hall ? 4.5 : 3.2) * (1 + Math.sin(a) * 0.3) * sc;
      const gl = g.createRadialGradient(x, y, 0, x, y, s * 3);
      gl.addColorStop(0, halo);
      gl.addColorStop(1, edge);
      g.fillStyle = gl;
      g.beginPath();
      g.arc(x, y, s * 3, 0, TAU);
      g.fill();
      g.fillStyle = core;
      g.beginPath();
      g.moveTo(x, y - s * 1.6);
      g.lineTo(x + s, y);
      g.lineTo(x, y + s * 1.6);
      g.lineTo(x - s, y);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
}

export function drawSawExtras(g: Surface, b: BuildingView, f: FrameInfo, k = 1): void {
  if (b.frozen) return;
  const u = (f.time * 0.35) % 1;
  g.fillStyle = '#8a5a36';
  rr(g, b.x + 12 + u * 30, b.y - 36, 22, 6, 3);
  g.fill();
  g.fillStyle = '#e0b47c';
  g.beginPath();
  g.ellipse(b.x + 34 + u * 30, b.y - 33, 2, 3, 0, 0, TAU);
  g.fill();
  if (f.fx && f.rand() < 0.25)
    f.fx.add({
      k: 'chip',
      x: b.x + 55 * k,
      y: b.y - 30 * k,
      vx: rnd(f, -40, 40),
      vy: rnd(f, -80, -30),
      l: 0.5,
      m: 0.5,
      s: rnd(f, 1, 2),
      c: '#e0b47c',
      g: 300,
      r: 0,
    });
}

export function drawPylonExtras(g: Surface, b: BuildingView, f: FrameInfo): void {
  if (!b.built || b.buf <= 0) return;
  const t = f.time;
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 3; k++) {
    const u = (t * 0.9 + k / 3) % 1;
    const y = b.y - 26 - u * 104;
    g.fillStyle = `rgba(255,180,100,${0.9 * (1 - u)})`;
    g.beginPath();
    g.arc(b.x, y, 2.6, 0, TAU);
    g.fill();
  }
  g.strokeStyle = 'rgba(255,200,130,0.8)';
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(b.x, b.y - 145, 14, 4, 0, t * 4, t * 4 + 2);
  g.stroke();
  g.restore();
}

export function drawLabExtras(g: Surface, b: BuildingView, f: FrameInfo, k = 1): void {
  if (b.frozen) return;
  const t = f.time;
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 3; k++) {
    const a = t * 1.6 + k * 2.1;
    g.fillStyle = 'rgba(170,235,255,0.85)';
    g.beginPath();
    g.arc(b.x + Math.cos(a) * 30, b.y - 92 + Math.sin(a) * 9, 2, 0, TAU);
    g.fill();
  }
  g.restore();
  if (f.fx && f.rand() < 0.04)
    f.fx.add({
      k: 'smoke',
      x: b.x + 52 * k,
      y: b.y - 126 * k,
      vx: rnd(f, 5, 15),
      vy: rnd(f, -30, -18),
      l: 2,
      m: 2,
      s: 5,
    });
}

/** The builders' coats and hard hats. */
const CREW: readonly [string, string][] = [
  ['#3f7fbf', '#ffc93c'],
  ['#d9622b', '#ffe066'],
];

/**
 * A builder on the scaffold swinging a hammer at the wall; `ph` runs 0..1 through one swing
 * (a slow raise, then a fast strike at the end). Returns where the hammer head is.
 */
function drawBuilder(
  g: Surface,
  x: number,
  y: number,
  s: number,
  dir: number,
  ph: number,
  coat: string,
  hat: string,
): { x: number; y: number } {
  const raise = ph < 0.72 ? ph / 0.72 : 1 - (ph - 0.72) / 0.28;
  const a = 0.6 - raise * 2.6; // forward-down (strike) → up behind the head
  const bob = Math.sin(ph * TAU) * 0.5;
  g.save();
  g.translate(x, y);
  g.scale(s * dir, s);
  g.lineCap = 'round';
  g.strokeStyle = '#2b3440';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(-2, -8);
  g.lineTo(-3.2, 0);
  g.moveTo(2, -8);
  g.lineTo(3.2, 0);
  g.stroke();
  g.fillStyle = coat;
  rr(g, -4.5, -19 + bob, 9, 12, 3);
  g.fill();
  g.fillStyle = '#f2c9a0';
  g.beginPath();
  g.arc(0.6, -23 + bob, 3.6, 0, TAU);
  g.fill();
  g.fillStyle = hat;
  g.beginPath();
  g.arc(0.6, -24 + bob, 4.1, Math.PI, 0);
  g.closePath();
  g.fill();
  g.fillRect(-4, -24.6 + bob, 10, 1.6);
  // arm, handle, head
  const sx = 1.5;
  const sy = -17 + bob;
  const hx = sx + Math.cos(a) * 7;
  const hy = sy + Math.sin(a) * 7;
  const ex = hx + Math.cos(a) * 6;
  const ey = hy + Math.sin(a) * 6;
  g.strokeStyle = coat;
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(sx, sy);
  g.lineTo(hx, hy);
  g.stroke();
  g.strokeStyle = '#6b4a2b';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(hx, hy);
  g.lineTo(ex, ey);
  g.stroke();
  g.save();
  g.translate(ex, ey);
  g.rotate(a);
  g.fillStyle = '#4a525c';
  g.fillRect(-1.6, -3.2, 3.2, 6.4);
  g.restore();
  g.restore();
  return { x: x + ex * s * dir, y: y + ey * s };
}

/** A wooden crate or a bundle of logs on the crane hook. */
function drawLoad(g: Surface, x: number, y: number, s: number, logs: boolean): void {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  if (logs) {
    for (const [dx, dy] of [
      [-5, 0],
      [5, 0],
      [0, -6],
    ] as const) {
      g.fillStyle = '#8a5a36';
      rr(g, dx - 9, dy - 3, 18, 6, 3);
      g.fill();
      g.fillStyle = '#e0b07a';
      g.beginPath();
      g.arc(dx + 8, dy, 2.6, 0, TAU);
      g.fill();
    }
    g.strokeStyle = '#3a2c20';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(-6, 3);
    g.moveTo(0, -9);
    g.lineTo(6, 3);
    g.stroke();
  } else {
    g.fillStyle = '#b07d4a';
    g.fillRect(-8, -12, 16, 12);
    g.strokeStyle = '#6b4a2b';
    g.lineWidth = 1.4;
    g.beginPath();
    g.rect(-8, -12, 16, 12);
    g.moveTo(-8, -12);
    g.lineTo(8, 0);
    g.moveTo(8, -12);
    g.lineTo(-8, 0);
    g.stroke();
  }
  g.restore();
}

/**
 * A live construction site: a plank scaffold with two builders hammering at the walls (sparks
 * and chips on each strike), a crane hoisting crates and logs up and down, a pile of materials
 * that shrinks as the work goes on (`p`, 0..1) and dust at the base. `sc`: the building's scale.
 */
export function drawScaffold(g: Surface, b: BuildingView, sp: SpriteDef, f: FrameInfo, p = 0, sc = 1): void {
  const t = f.time;
  const seed = (b.x * 0.013 + b.y * 0.007) % 1;
  const w = Math.min(sp.w * 0.62, 150) * sc;
  const h = Math.min(sp.ay * 0.72, 170) * sc;
  const x0 = b.x - w / 2;
  const y1 = b.y - 4;
  const y0 = y1 - h;
  const fx = !f.lite && f.fx ? f.fx : null;
  const s = clamp(1.2 * sc, 1.1, 1.7);

  // pile of materials at the foot, shrinking with progress
  const px = x0 - 16 * s;
  const rows = Math.max(1, Math.ceil((1 - p) * 3));
  for (let r = 0; r < rows; r++)
    for (let k = 0; k < rows - r; k++) {
      const lx = px - (rows - r - 1) * 5 * s + k * 10 * s;
      const ly = y1 - 3 * s - r * 6 * s;
      g.fillStyle = '#8a5a36';
      rr(g, lx - 8 * s, ly - 3 * s, 16 * s, 6 * s, 3 * s);
      g.fill();
      g.fillStyle = '#e0b07a';
      g.beginPath();
      g.arc(lx + 7 * s, ly, 2.4 * s, 0, TAU);
      g.fill();
    }
  g.fillStyle = '#7d8893';
  g.fillRect(px + 10 * s, y1 - 9 * s, 9 * s, 7 * s);
  g.fillStyle = '#9aa6b2';
  g.fillRect(px + 12 * s, y1 - 15 * s, 8 * s, 6 * s);

  // scaffold: poles, braces, plank decks
  g.save();
  g.lineCap = 'round';
  g.globalAlpha = 0.95;
  g.strokeStyle = '#8a6440';
  g.lineWidth = 3;
  for (const x of [x0, b.x, x0 + w]) {
    g.beginPath();
    g.moveTo(x, y1);
    g.lineTo(x, y0 - 6 * s);
    g.stroke();
  }
  g.lineWidth = 1.8;
  g.strokeStyle = '#a87a4c';
  g.beginPath();
  for (let k = 0; k < 3; k++) {
    const ya = y1 - (h * k) / 3;
    const yb = y1 - (h * (k + 1)) / 3;
    g.moveTo(k % 2 ? x0 : b.x, ya);
    g.lineTo(k % 2 ? b.x : x0, yb);
    g.moveTo(k % 2 ? b.x : x0 + w, ya);
    g.lineTo(k % 2 ? x0 + w : b.x, yb);
  }
  g.stroke();
  for (let k = 1; k <= 3; k++) {
    const y = y1 - (h * k) / 3;
    g.fillStyle = '#7a5434';
    g.fillRect(x0 - 5, y - 1, w + 10, 4.5);
    g.fillStyle = '#c99a62';
    g.fillRect(x0 - 5, y - 1.5, w + 10, 1.6);
  }
  g.restore();

  // crane: lattice mast, jib with a counterweight, a trolley and a hook that hoists loads
  const xm = x0 + w + 18 * s;
  const yt = y0 - 30 * s;
  const xj = b.x + w * 0.02; // the hook hangs between the two builders
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = '#e0a030';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(xm - 3 * s, y1);
  g.lineTo(xm - 3 * s, yt);
  g.moveTo(xm + 3 * s, y1);
  g.lineTo(xm + 3 * s, yt);
  const seg = Math.max(3, Math.round((y1 - yt) / (10 * s)));
  for (let k = 0; k < seg; k++) {
    const ya = y1 - ((y1 - yt) * k) / seg;
    const yb = y1 - ((y1 - yt) * (k + 1)) / seg;
    g.moveTo(xm + (k % 2 ? 3 : -3) * s, ya);
    g.lineTo(xm + (k % 2 ? -3 : 3) * s, yb);
  }
  g.moveTo(xj - 4 * s, yt);
  g.lineTo(xm + 26 * s, yt);
  g.moveTo(xj, yt);
  g.lineTo(xm, yt - 14 * s);
  g.lineTo(xm + 26 * s, yt);
  g.stroke();
  g.fillStyle = '#5b6672';
  g.fillRect(xm + 16 * s, yt - 1, 11 * s, 9 * s);
  g.fillStyle = '#e0a030';
  g.fillRect(xm - 6 * s, yt - 4 * s, 12 * s, 8 * s);
  // hoist cycle: lift the load (0–0.5), hold (0.5–0.6), lower the empty hook (0.6–1)
  const cyc = t * 0.2 + seed;
  const u = cyc % 1;
  const lo = y1 - 6 * s;
  const hi = y1 - (h * 2) / 3 - 4 * s; // up to the second deck
  const ease = (v: number) => v * v * (3 - 2 * v);
  const k = u < 0.5 ? ease(u / 0.5) : u < 0.6 ? 1 : 1 - ease((u - 0.6) / 0.4);
  const yl = lo + (hi - lo) * k;
  const sway = Math.sin(t * 1.7 + seed * 9) * 2 * s;
  g.strokeStyle = '#2b2f36';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(xj, yt + 3 * s);
  g.lineTo(xj + sway, yl - 4 * s);
  g.stroke();
  // trolley pulley (turns with the rope)
  g.fillStyle = '#3a414b';
  g.fillRect(xj - 5 * s, yt - 1, 10 * s, 5 * s);
  g.save();
  g.translate(xj, yt + 3 * s);
  g.rotate(yl * 0.15);
  g.strokeStyle = '#c9d2da';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(0, 0, 2.6 * s, 0, TAU);
  g.moveTo(-2.6 * s, 0);
  g.lineTo(2.6 * s, 0);
  g.stroke();
  g.restore();
  // hook + load
  g.strokeStyle = '#3a414b';
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(xj + sway, yl - 1 * s, 2.4 * s, 0, Math.PI);
  g.stroke();
  if (u < 0.6) drawLoad(g, xj + sway, yl + 11 * s, s, Math.floor(cyc) % 2 === 1);
  g.restore();

  // the builder who walked over (in their own hard hat) and a helper, hammering on the lower decks
  // once they are there (the timer card sits over the top one)
  const who = b.crew ?? 1;
  const crew =
    who > 0
      ? [
          { x: x0 + w * 0.26, deck: 2, dir: 1 },
          { x: x0 + w * 0.76, deck: 1, dir: -1 },
        ]
      : [];
  crew.forEach((m, i) => {
    const y = y1 - (h * m.deck) / 3 - 1.5;
    const ph = (t * 1.5 + i * 0.47 + seed) % 1;
    const [coat, hat] = i === 0 ? ['#36577f', CREW_COLS[(who - 1) % CREW_COLS.length]!] : CREW[i]!;
    const head = drawBuilder(g, m.x, y, s, m.dir, ph, coat, hat);
    if (fx && ph > 0.95 && f.rand() < 0.35) {
      fx.sparkle(head.x, head.y, 1, '#ffd6a8');
      if (f.rand() < 0.5) fx.chips(head.x, head.y, '#c9a77a', 1);
    }
  });

  // dust at the base
  if (fx && f.rand() < 0.03) fx.puff(b.x + rnd(f, -w / 2, w / 2), y1 - 2, 1, '#d8cbb8');
}

// ------------------------------------------------------------------ level-up light show

/** A level-up being celebrated: when it started, the new level and its colour. */
interface LevelUp {
  t0: number;
  lvl: number;
  col: string;
  rgb: string;
  /** Where the "LV n" plaque starts (world y; it rises with its text). */
  ty: number;
}
/** How long the "LV n" plaque and its text float up (s), and how fast (px/s, as `Fx` floats). */
const PLAQUE_S = 2.2;
const FLOAT_RISE = 30;
/** How long the level-up light show lasts (s). */
const LEVEL_UP_S = 2.6;
/** The level each building was last drawn at (0: not built yet), and the shows playing. */
const seenLv = new Map<string, number>();
const showing = new Map<string, LevelUp>();

const rgbStr = (hex: string): string =>
  `${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)}`;

/**
 * The level-up show for `b`, if one is playing. A show starts when a building is drawn at a higher
 * level than last time right after finishing a build (`b.anim`, so a loaded save does not set every
 * building off), and bursts its sparkles, rings and "LV n" once at the start.
 */
function levelUpOf(
  b: BuildingView,
  lvl: number,
  base: SpriteDef,
  metal: boolean,
  f: FrameInfo,
): LevelUp | null {
  const now = b.built && !(b.build && b.build.first) ? lvl : 0;
  const was = seenLv.get(b.id);
  seenLv.set(b.id, now);
  if (was !== undefined && now > was && b.anim > 0) {
    const col = paintOf(base, now);
    const top = b.y - base.ay * buildingScale(b.kind, now);
    const up: LevelUp = { t0: f.time, lvl: now, col, rgb: rgbStr(col), ty: top - 34 };
    showing.set(b.id, up);
    if (f.fx && !f.lite) {
      f.fx.ring({ x: b.x, y: b.y - 6, r0: 20, r1: 190, dur: 0.9, c: up.rgb, w: 12 });
      f.fx.ring({ x: b.x, y: b.y - 6, r0: 10, r1: 130, dur: 1.2, c: '255,236,180', w: 5, a: 0.8 });
      f.fx.sparkle(b.x, top + base.ay * 0.4, 26, col);
      f.fx.sparkle(b.x, top + base.ay * 0.2, 14, '#fff4dc');
    }
    f.fx?.floats.push({
      x: b.x,
      y: up.ty,
      txt: `LV ${now}`,
      col: '#ffffff',
      l: PLAQUE_S,
      m: PLAQUE_S,
      big: true,
    });
  }
  const up = showing.get(b.id);
  if (!up) return null;
  if (f.time - up.t0 > LEVEL_UP_S || f.time < up.t0) {
    showing.delete(b.id);
    return null;
  }
  return up;
}

/** Behind the building: a column of light in the level's colour and a glowing ground disc. */
function drawLevelUpBack(
  g: Surface,
  b: BuildingView,
  base: SpriteDef,
  sc: number,
  up: LevelUp,
  f: FrameInfo,
): void {
  const u = (f.time - up.t0) / LEVEL_UP_S;
  const env = u < 0.12 ? u / 0.12 : Math.max(0, 1 - (u - 0.12) / 0.88) ** 1.4;
  const P = plinthOf(base);
  const hgt = base.ay * sc * 1.9 + 120;
  const w = Math.max(40, base.w * 0.34 * sc) * (0.75 + 0.25 * Math.min(1, u * 4));
  g.save();
  g.globalCompositeOperation = 'lighter';
  // the pillar: a wide soft beam in the level's colour around a white-hot core, in bands that fade
  // towards the sky
  const beam = g.createLinearGradient(b.x - w, 0, b.x + w, 0);
  beam.addColorStop(0, `rgba(${up.rgb},0)`);
  beam.addColorStop(0.5, `rgba(${up.rgb},0.55)`);
  beam.addColorStop(1, `rgba(${up.rgb},0)`);
  const cw = w * 0.32;
  const core = g.createLinearGradient(b.x - cw, 0, b.x + cw, 0);
  core.addColorStop(0, 'rgba(255,250,235,0)');
  core.addColorStop(0.5, 'rgba(255,250,235,0.7)');
  core.addColorStop(1, 'rgba(255,250,235,0)');
  const BANDS = 6;
  for (let k = 0; k < BANDS; k++) {
    const y0 = b.y - (hgt * k) / BANDS;
    const y1 = b.y - (hgt * (k + 1)) / BANDS;
    const w0 = w * (0.8 + (0.2 * k) / BANDS);
    const w1 = w * (0.8 + (0.2 * (k + 1)) / BANDS);
    const a = env * (1 - k / BANDS) ** 1.3;
    g.beginPath();
    g.moveTo(b.x - w0, y0);
    g.lineTo(b.x - w1, y1);
    g.lineTo(b.x + w1, y1);
    g.lineTo(b.x + w0, y0);
    g.closePath();
    // painted first so the colour reads on bright snow, then lit up
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = a * 0.75;
    g.fillStyle = beam;
    g.fill();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = a * 0.6;
    g.fill();
    g.globalAlpha = a * 0.9;
    g.fillStyle = core;
    g.fillRect(b.x - cw, y1, cw * 2, y0 - y1);
  }
  g.restore();
  // a glowing disc on the ground
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = env;
  const cy = b.y + P.cy * sc;
  const r = P.rx * sc * (1.2 + 0.5 * Math.min(1, u * 2));
  const disc = g.createRadialGradient(b.x, cy, 0, b.x, cy, r);
  disc.addColorStop(0, `rgba(${up.rgb},0.6)`);
  disc.addColorStop(0.6, `rgba(${up.rgb},0.22)`);
  disc.addColorStop(1, `rgba(${up.rgb},0)`);
  g.fillStyle = disc;
  g.beginPath();
  g.ellipse(b.x, cy, r, r * 0.42, 0, 0, TAU);
  g.fill();
  g.restore();
}

/** The building itself flashes bright as it takes its new look. */
function drawLevelUpFlash(
  g: Surface,
  b: BuildingView,
  sp: SpriteDef,
  sc: number,
  up: LevelUp,
  f: FrameInfo,
): void {
  const u = (f.time - up.t0) / LEVEL_UP_S;
  // two pulses: a strong one as the new look lands, a softer echo
  const k = Math.max(0, 1 - u / 0.22) * 0.75 + Math.max(0, 1 - Math.abs(u - 0.36) / 0.1) * 0.3;
  if (k <= 0.01) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.sprite(sp, b.x, b.y, sc, false, k * b.fade);
  g.restore();
}

/** In front: rising light motes and two shimmering rings climbing the building. */
function drawLevelUpFront(
  g: Surface,
  b: BuildingView,
  base: SpriteDef,
  sc: number,
  up: LevelUp,
  f: FrameInfo,
): void {
  const u = (f.time - up.t0) / LEVEL_UP_S;
  const env = u < 0.1 ? u / 0.1 : Math.max(0, 1 - (u - 0.1) / 0.9);
  const P = plinthOf(base);
  const H = base.ay * sc;
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 2; k++) {
    const v = (u * 1.6 - k * 0.32) % 1;
    if (v < 0 || u * 1.6 - k * 0.32 > 1.6) continue;
    const y = b.y + P.cy * sc - v * H * 1.05;
    const rx = P.rx * sc * (1.05 - 0.45 * v);
    g.globalAlpha = env * (1 - v) * 0.9;
    g.strokeStyle = `rgba(${up.rgb},0.95)`;
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(b.x, y, rx, rx * 0.3, 0, 0, TAU);
    g.stroke();
    g.strokeStyle = 'rgba(255,248,225,0.9)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(b.x, y, rx, rx * 0.3, 0, 0, TAU);
    g.stroke();
  }
  g.restore();
  // the "LV n" plaque under its rising text: the level's colour in a gold frame
  const age = f.time - up.t0;
  if (age < PLAQUE_S) {
    const pop = age < 0.16 ? 1 + 0.7 * (1 - age / 0.16) : 1;
    const pw = (up.lvl >= 10 ? 74 : 64) * pop;
    const ph = 28 * pop;
    const px = b.x - pw / 2;
    const py = up.ty - FLOAT_RISE * age - 7 * pop - ph / 2;
    g.save();
    g.globalAlpha = Math.min(1, ((PLAQUE_S - age) / PLAQUE_S) * 1.6);
    g.globalCompositeOperation = 'lighter';
    const halo = g.createRadialGradient(b.x, py + ph / 2, 0, b.x, py + ph / 2, pw * 0.9);
    halo.addColorStop(0, `rgba(${up.rgb},0.55)`);
    halo.addColorStop(1, `rgba(${up.rgb},0)`);
    g.fillStyle = halo;
    g.fillRect(b.x - pw, py - pw * 0.4, pw * 2, ph + pw * 0.8);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(8,14,24,0.45)';
    rr(g, px + 1.5, py + 3, pw, ph, ph / 2);
    g.fill();
    const body = g.createLinearGradient(0, py, 0, py + ph);
    body.addColorStop(0, `rgba(${up.rgb},1)`);
    body.addColorStop(1, 'rgba(14,22,36,1)');
    g.fillStyle = body;
    rr(g, px, py, pw, ph, ph / 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.22)';
    rr(g, px + 4, py + 2, pw - 8, ph * 0.38, ph * 0.19);
    g.fill();
    g.strokeStyle = '#ffd36a';
    g.lineWidth = 2;
    rr(g, px, py, pw, ph, ph / 2);
    g.stroke();
    g.restore();
  }
  if (f.fx && !f.lite && u < 0.75 && f.rand() < 0.5) {
    const x = b.x + rnd(f, -1, 1) * P.rx * sc * 0.8;
    f.fx.add({
      k: 'glow',
      x,
      y: b.y - rnd(f, 0, H * 0.6),
      vx: rnd(f, -8, 8),
      vy: rnd(f, -110, -60),
      l: 1.1,
      m: 1.1,
      s: rnd(f, 2, 3.5),
      c: up.rgb,
    });
  }
}

export function drawBuilding(g: Surface, b: BuildingView, f: FrameInfo): void {
  const base = sprOf(f.atlas, b.spr);
  const first = !!b.build && b.build.first;
  const lvl = b.kind === 'furnace' ? f.furnaceLvl : b.lvl;
  const look = first || !b.built ? 1 : lvl; // the level the look follows (a first build is plain)
  const tier: Tier = buildingTier(look);
  const metal = b.kind === 'furnace';
  const sp = tierSprite(base, tier, metal, look);
  const lvUp = levelUpOf(b, lvl, base, metal, f);
  const a = b.anim > 0 ? easeBack(1 - b.anim) : 1;
  const k0 = buildingScale(b.kind, lvl);
  // the structures the level has added round the building (sheds, fence, towers…)
  const cp = compoundPieces(base, b.spr, look);
  const behind =
    f.playerY < b.y - b.fh &&
    f.playerY > b.y - base.ay * 0.95 * k0 &&
    Math.abs(f.playerX - b.x) < base.w * (cp.back.length ? 0.52 : 0.42) * k0;
  b.fade = lerp(b.fade || 1, behind ? 0.5 : 1, 0.15);
  if (first && b.build) {
    const p = clamp(1 - remainMs(b.build, f.nowMs) / b.build.total, 0, 1);
    const k1 = buildingScale(b.kind, 1);
    g.sprite(sp, b.x, b.y, (0.85 + 0.15 * p) * k1, false, 0.25 + 0.5 * p);
    drawScaffold(g, b, sp, f, p, k1);
    return;
  }
  const sc = (0.6 + 0.4 * a) * k0;
  drawTierBack(g, b, base, sc, tier, look, f);
  // past Legendary: the endgame effects (runes, aurora, starlight, wings of fire)
  const ascended = look > LEGEND_LV && !b.frozen;
  if (ascended) drawAscendBack(g, base, b.x, b.y, sc, look, f.time);
  if (lvUp) drawLevelUpBack(g, b, base, sc, lvUp, f);
  drawCompound(g, cp.back, b.x, b.y, sc, b.fade);
  g.sprite(sp, b.x, b.y, sc, false, b.fade);
  if (lvUp) drawLevelUpFlash(g, b, sp, sc, lvUp, f);
  if (b.kind === 'furnace') {
    drawFurnaceFire(g, sc, b.fade, f, tier);
    drawFurnaceExtras(g, sc, f, tier, look);
  }
  // The extras below are placed in the sprite's own units, so they scale with the building around
  // its foot; particles live in world units, so their spawn points are scaled by hand (wx, wy).
  const wx = (dx: number): number => b.x + dx * sc;
  const wy = (dy: number): number => b.y + dy * sc;
  g.save();
  g.translate(b.x, b.y);
  g.scale(sc, sc);
  g.translate(-b.x, -b.y);
  if (b.kind === 'sawmill') {
    drawSawExtras(g, b, f, sc);
    const r = b.frozen ? 0 : f.time * 12;
    g.save();
    g.translate(b.x + 55, b.y - 30);
    g.rotate(r);
    g.globalAlpha = b.fade;
    // prototype: drawImage(blade, -14, -14, 28, 28) — blade is 40×40 anchored at its centre
    const blade = sprOf(f.atlas, 'blade');
    g.sprite(blade, 0, 0, 28 / blade.w);
    g.restore();
  }
  if (b.kind === 'pylon' && b.buf > 0) {
    const x = b.x;
    const y = b.y - 148;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(x, y, 0, x, y, 22 + b.lvl * 2);
    gr.addColorStop(0, 'rgba(255,240,200,0.95)');
    gr.addColorStop(0.4, 'rgba(255,140,60,0.75)');
    gr.addColorStop(1, 'rgba(255,100,30,0)');
    g.fillStyle = gr;
    g.fillRect(x - 30, y - 30, 60, 60);
    g.restore();
    if (f.fx && f.rand() < 0.15) f.fx.embers(x, wy(-148), 1, 40);
  }
  if (b.kind === 'tower') {
    drawFlame(g, b.x, b.y - 114, 1, f.time);
    drawFlag(g, b.x + 30, b.y - 128, '#ff7a3a', 0.9, f);
  }
  if (b.kind === 'pylon') drawPylonExtras(g, b, f);
  if (b.kind === 'shelter') drawFlag(g, b.x - 6, b.y - 98, '#3fb8ea', 0.8, f);
  if (b.kind === 'hunter') drawFlag(g, b.x + 60, b.y - 50, '#c9a77a', 0.7, f);
  if (b.kind === 'lab') drawLabExtras(g, b, f, sc);
  if (b.kind === 'yard') {
    drawFlag(g, b.x + 16, b.y - 98, '#d8382c', 0.95, f);
    drawYardExtras(g, b, f, sc);
  }
  if (b.kind === 'camp') drawCampExtras(g, b, f, sc);
  if (b.kind === 'barracks') drawFlag(g, b.x + 2, b.y - 128, '#c4452e', 0.75, f);
  if (b.kind === 'outpost') drawFlag(g, b.x + 2, b.y - 166, '#ffd25a', 0.6, f);
  if (b.kind === 'drill' && !b.frozen) {
    const y = b.y - 50 + Math.abs(Math.sin(f.time * 8)) * 4;
    g.fillStyle = '#ffa155';
    g.fillRect(b.x - 8, y - 6, 16, 4);
    if (f.fx && f.rand() < 0.1) f.fx.chips(b.x, wy(-6), '#2a2d33', 2);
  }
  if ((b.kind === 'shelter' || b.kind === 'hunter') && f.fx && f.rand() < 0.05)
    f.fx.add({
      k: 'smoke',
      x: wx(b.kind === 'hunter' ? -6 : 0) + rnd(f, -3, 3),
      y: wy(b.kind === 'hunter' ? -96 : -104),
      vx: rnd(f, 5, 15),
      vy: rnd(f, -30, -18),
      l: 2,
      m: 2,
      s: 6,
    });
  // the later buildings: chimney smoke, the stew pot's steam, the forge's glow
  if ((b.kind === 'workshop' || b.kind === 'cookhouse') && !b.frozen && f.fx && f.rand() < 0.06) {
    const cook = b.kind === 'cookhouse';
    f.fx.add({
      k: 'smoke',
      x: wx(cook ? -34 : 52) + rnd(f, -3, 3),
      y: wy(cook ? -130 : -114),
      vx: rnd(f, 5, 15),
      vy: rnd(f, -30, -18),
      l: 2,
      m: 2,
      s: cook ? 7 : 6,
    });
    if (cook && f.rand() < 0.5)
      f.fx.add({
        k: 'smoke',
        x: wx(62) + rnd(f, -6, 6),
        y: wy(-24),
        vx: rnd(f, -4, 4),
        vy: rnd(f, -22, -12),
        l: 1.2,
        m: 1.2,
        s: 4,
      });
  }
  if (b.kind === 'workshop' && !b.frozen) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const x = b.x + 50;
    const y = b.y - 18;
    const gr = g.createRadialGradient(x, y, 0, x, y, 30);
    gr.addColorStop(0, `rgba(255,170,80,${0.35 + 0.15 * Math.sin(f.time * 7)})`);
    gr.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = gr;
    g.fillRect(x - 30, y - 30, 60, 60);
    g.restore();
    if (f.fx && f.rand() < 0.04) f.fx.embers(wx(50), wy(-24), 1, 30);
  }
  if (b.kind === 'hall' && !b.frozen) {
    // the lantern on the ridge breathes
    g.save();
    g.globalCompositeOperation = 'lighter';
    const y = b.y - 138;
    const gr = g.createRadialGradient(b.x, y, 0, b.x, y, 46);
    gr.addColorStop(0, `rgba(255,214,120,${0.4 + 0.15 * Math.sin(f.time * 2.4)})`);
    gr.addColorStop(1, 'rgba(255,170,80,0)');
    g.fillStyle = gr;
    g.fillRect(b.x - 46, y - 46, 92, 92);
    g.restore();
  }
  if (b.kind === 'lab' && !b.frozen) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const y = b.y - 96;
    const gr = g.createRadialGradient(b.x, y, 0, b.x, y, 40);
    gr.addColorStop(0, `rgba(150,230,255,${0.3 + 0.15 * Math.sin(f.time * 3)})`);
    gr.addColorStop(1, 'rgba(150,230,255,0)');
    g.fillStyle = gr;
    g.fillRect(b.x - 40, y - 40, 80, 80);
    g.restore();
  }
  g.restore();
  drawCompound(g, cp.front, b.x, b.y, sc, b.fade);
  drawTierFront(g, b, base, sc, tier, look, f);
  if (ascended) {
    drawAscendFront(g, base, b.x, b.y, sc, look, f.time);
    // the mythic flame sheds embers
    if (look >= MAX_LOOK_LV && f.fx && !f.lite && f.rand() < 0.06)
      f.fx.embers(b.x + rnd(f, -0.3, 0.3) * base.w * sc, b.y - base.ay * 0.8 * sc, 1, 60);
  }
  if (lvUp) drawLevelUpFront(g, b, base, sc, lvUp, f);
  if (b.build)
    drawScaffold(g, b, base, f, clamp(1 - remainMs(b.build, f.nowMs) / Math.max(1, b.build.total), 0, 1), sc);
  if (b.frozen) {
    g.save();
    g.globalAlpha = 0.45;
    g.fillStyle = '#dff3ff';
    g.beginPath();
    g.ellipse(b.x, b.y - base.ay * 0.45 * sc, base.w * 0.4 * sc, base.ay * 0.42 * sc, 0, 0, TAU);
    g.fill();
    g.restore();
  }
}

// ------------------------------------------------------------------ bars, carried items

export function hpBar(g: Surface, x: number, y: number, w: number, frac: number, c: string): void {
  g.fillStyle = 'rgba(6,12,20,0.78)';
  rr(g, x - w / 2, y, w, 7, 3.5);
  g.fill();
  g.fillStyle = c;
  rr(g, x - w / 2 + 1, y + 1, (w - 2) * clamp(frac, 0, 1), 5, 2.5);
  g.fill();
}

function carryItem(g: Surface, it: ResourceItem, x0: number, yy: number, sw: number): void {
  if (it === 'wood') {
    g.fillStyle = '#7a4e2c';
    rr(g, x0 - 10 + sw, yy - 4, 20, 6, 3);
    g.fill();
    g.fillStyle = '#e0b47c';
    g.beginPath();
    g.ellipse(x0 + 10 + sw, yy - 1, 2.4, 3, 0, 0, TAU);
    g.fill();
  } else {
    g.fillStyle = '#1d2026';
    g.beginPath();
    g.arc(x0 - 3 + sw, yy - 1, 4.2, 0, TAU);
    g.arc(x0 + 4 + sw, yy - 2, 3.6, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.fillRect(x0 - 4 + sw, yy - 3, 2, 1.4);
  }
}

export function drawCarry(
  g: Surface,
  list: readonly ResourceItem[],
  x0: number,
  y0: number,
  bob: number,
  t: number,
): void {
  for (let i = 0; i < list.length && i < 24; i++) {
    const yy = y0 - bob - i * 5.2;
    const sw = Math.sin(t * 3 + i * 0.35) * i * 0.12;
    carryItem(g, list[i]!, x0, yy, sw);
  }
}

export function drawCarryLag(
  g: Surface,
  list: readonly ResourceItem[],
  x0: number,
  y0: number,
  bob: number,
  t: number,
  lag: number,
): void {
  const n = list.length;
  for (let i = 0; i < n && i < 24; i++) {
    const k = Math.pow((i + 1) / Math.max(1, n), 1.3);
    const yy = y0 - bob - i * 5.2;
    const sw = Math.sin(t * 3 + i * 0.35) * i * 0.12 + lag * k;
    carryItem(g, list[i]!, x0, yy, sw);
  }
}

// ------------------------------------------------------------------ gather animation

export interface ToolPose {
  /** Tool angle. */
  a: number;
  lean: number;
  /** Vertical squash. */
  sq: number;
  /** Motion blur on the down-swing. */
  blur: 0 | 1;
}

/** Wind-up → strike → recoil → settle, by swing progress p ∈ [0,1] (prototype `toolPose`). */
export function toolPose(p: number): ToolPose {
  if (p < 0.45) {
    const e = easeInOut(p / 0.45);
    return { a: lerp(0.5, 3.7, e), lean: lerp(0, -0.13, e), sq: 1 - 0.06 * e, blur: 0 };
  }
  if (p < 0.6) {
    const e = Math.pow((p - 0.45) / 0.15, 1.7);
    return {
      a: lerp(3.7, 1.42, e),
      lean: lerp(-0.13, 0.18, e),
      sq: 0.94 + 0.12 * e,
      blur: e > 0.15 && e < 0.97 ? 1 : 0,
    };
  }
  if (p < 0.74) {
    const e = (p - 0.6) / 0.14;
    return { a: 1.42 + Math.sin(e * Math.PI) * 0.3, lean: 0.18 - 0.05 * e, sq: 1.06 - 0.06 * e, blur: 0 };
  }
  const e = easeOut((p - 0.74) / 0.26);
  return { a: lerp(1.42, 0.5, e), lean: lerp(0.13, 0.02, e), sq: 1, blur: 0 };
}

export function drawTool(
  g: Surface,
  gx: number,
  gy: number,
  A: number,
  type: 'tree' | 'coal',
  al: number,
): void {
  g.save();
  g.translate(gx, gy);
  g.rotate(-A);
  if (al < 1) g.globalAlpha *= al;
  g.lineCap = 'round';
  g.strokeStyle = '#6b4a30';
  g.lineWidth = 2.8;
  g.beginPath();
  g.moveTo(0, -5);
  g.lineTo(0, 22);
  g.stroke();
  if (type === 'tree') {
    g.scale(-1, 1);
    g.fillStyle = '#5a6470';
    g.beginPath();
    g.moveTo(-3, 15);
    g.lineTo(2, 15);
    g.lineTo(2, 24);
    g.lineTo(-3, 24);
    g.closePath();
    g.fill();
    g.fillStyle = '#c9d3dd';
    g.beginPath();
    g.moveTo(1.5, 14);
    g.lineTo(10, 11.5);
    g.quadraticCurveTo(12.5, 19, 10.5, 26.5);
    g.lineTo(1.5, 24);
    g.closePath();
    g.fill();
    g.fillStyle = '#f4f8fb';
    g.beginPath();
    g.moveTo(9.4, 12.2);
    g.quadraticCurveTo(11.8, 19, 10, 25.8);
    g.lineTo(11, 26.2);
    g.quadraticCurveTo(13, 19, 10.6, 11.8);
    g.closePath();
    g.fill();
  } else {
    g.strokeStyle = '#59636f';
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(-11, 24.5);
    g.quadraticCurveTo(0, 17, 11, 24.5);
    g.stroke();
    g.strokeStyle = '#c9d3dd';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(-10, 23.2);
    g.quadraticCurveTo(0, 16.3, 10, 23.2);
    g.stroke();
  }
  g.restore();
}

export function drawToolArms(
  g: Surface,
  A: number,
  type: 'tree' | 'coal',
  blur: 0 | 1,
  col1: string,
  col2: string,
  sx: number,
): void {
  const gx = 1 * sx + Math.sin(A) * 12 * sx;
  const gy = -26 * sx + Math.cos(A) * 12 * sx;
  g.lineCap = 'round';
  g.lineWidth = 5 * sx;
  g.strokeStyle = col1;
  g.beginPath();
  g.moveTo(-5 * sx, -26 * sx);
  g.lineTo(gx, gy);
  g.stroke();
  if (blur) {
    for (let k = 3; k >= 1; k--) {
      const a2 = A + 0.3 * k;
      drawTool(g, 1 * sx + Math.sin(a2) * 12 * sx, -26 * sx + Math.cos(a2) * 12 * sx, a2, type, 0.16);
    }
    const c0 = Math.PI / 2 - A;
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.lineWidth = 4 * sx;
    g.beginPath();
    g.arc(1 * sx, -26 * sx, 34 * sx, c0 - 1.15, c0);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.25)';
    g.lineWidth = 9 * sx;
    g.beginPath();
    g.arc(1 * sx, -26 * sx, 31 * sx, c0 - 0.9, c0 - 0.15);
    g.stroke();
  }
  if (sx === 1) drawTool(g, gx, gy, A, type, 1);
  else {
    g.save();
    g.translate(gx, gy);
    g.scale(sx, sx);
    drawTool(g, 0, 0, A, type, 1);
    g.restore();
  }
  g.strokeStyle = col2;
  g.lineWidth = 5 * sx;
  g.beginPath();
  g.moveTo(6 * sx, -26 * sx);
  g.lineTo(gx, gy);
  g.stroke();
  g.fillStyle = '#e8dcc6';
  g.beginPath();
  g.arc(gx, gy, 2.6 * sx, 0, TAU);
  g.fill();
}

// ------------------------------------------------------------------ the Chief

/** Where the prototype wrote "FULL" above a full pack (label layer draws the text). */
export function chiefFullLabel(P: ChiefView): { x: number; y: number } | null {
  return P.carry.length >= P.cap ? { x: P.x, y: P.y - 62 - P.carry.length * 5.7 } : null;
}

export function drawChief(g: Surface, P: ChiefView, f: FrameInfo): void {
  const SK = f.skin;
  const t = f.time;
  const s = 1.1;
  const mv = P.moving;
  const ph = P.walk;
  const sp = Math.hypot(P.vx, P.vy);
  const dir = P.flip ? -1 : 1;
  const act = P.act;
  const prog = act ? clamp(act.t / act.dur, 0, 1) : 0;
  const tp = act ? toolPose(prog) : null;
  const step = mv ? Math.sin(ph) : 0;
  const bob = mv ? Math.abs(Math.sin(ph)) * 3 : tp ? (1 - tp.sq) * 20 : Math.sin(t * 2.2) * 0.7;
  const sqY = tp ? tp.sq : mv ? 1 - 0.05 * Math.cos(ph * 2) : 1 + 0.02 * Math.sin(t * 2.2);
  const sqX = 2 - sqY;
  const lean = tp ? tp.lean : P.up ? 0 : 0.09 * clamp(sp / 225, 0, 1);
  g.save();
  g.translate(P.x, P.y);
  const shw = 1 - bob * 0.04;
  g.fillStyle = 'rgba(20,35,55,0.3)';
  g.beginPath();
  g.ellipse(0, 1, 13 * shw, 4.5 * shw, 0, 0, TAU);
  g.fill();
  if (SK.aura) {
    // legendary outfits glow (M10)
    const p = 0.5 + 0.5 * Math.sin(t * 3);
    g.fillStyle = `rgba(${SK.aura},${0.16 + 0.12 * p})`;
    g.beginPath();
    g.ellipse(0, 1, 25 + 3 * p, 9.5 + p, 0, 0, TAU);
    g.fill();
  }
  g.strokeStyle = SK.aura ? `rgba(${SK.aura},0.9)` : 'rgba(255,170,90,0.6)';
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(0, 1, 17, 6, 0, 0, TAU);
  g.stroke();
  g.scale(dir * s, s);
  g.rotate(lean);
  drawCarryLag(g, P.carry, -4, -40, Math.max(0, bob), t, (P.lagX || 0) * dir);
  const stance = tp ? 2.5 : 0;
  const l1 = mv ? Math.max(0, Math.sin(ph)) * 3.2 : 0;
  const l2 = mv ? Math.max(0, -Math.sin(ph)) * 3.2 : 0;
  g.fillStyle = '#2a2f38';
  rr(g, -8 + step * 2.2 - stance, -8 - l1, 7, 8, 3);
  g.fill();
  rr(g, 1 - step * 2.2 + stance, -8 - l2, 7, 8, 3);
  g.fill();
  g.save();
  g.translate(0, -Math.max(0, bob));
  g.scale(sqX, sqY);
  g.lineCap = 'round';
  const hb = mv ? Math.sin(ph * 2 + 0.6) * 0.7 : tp ? tp.lean * 6 : 0;
  const look = !mv && !act && Math.sin(t * 0.45) > 0.9 ? 1.6 : 0;
  const hy = -39 + hb;
  // the outfit's signature art (wings, halo, crown, sparks…), drawn around the hood
  const art: SkinArtOpts | null =
    SK.id && hasSkinArt(SK.id)
      ? {
          R: 11,
          t,
          hi: false,
          away: P.up,
          eyes: [
            [-0.1 + look, 1.7],
            [4.7 + look, 1.7],
          ],
        }
      : null;
  if (art) {
    g.save();
    g.translate(0, hy);
    drawSkinBehind(g, SK.id!, art);
    g.restore();
  }
  if (act) {
    // spare tool on the back
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(-6, -20);
    g.lineTo(-12, -42);
    g.stroke();
    g.fillStyle = '#3a434e';
    g.save();
    g.translate(-12, -42);
    g.rotate(-0.27);
    g.fillRect(-2.5, -3, 5, 4);
    g.restore();
  } else {
    const ba = mv ? -step * 0.75 : Math.sin(t * 2.2) * 0.05;
    g.strokeStyle = SK.a1;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-7, -26);
    g.lineTo(-7 + Math.sin(ba) * 11, -26 + Math.cos(ba) * 11);
    g.stroke();
  }
  const cg = g.createLinearGradient(-13, 0, 13, 0);
  cg.addColorStop(0, SK.coat[0]);
  cg.addColorStop(0.55, SK.coat[1]);
  cg.addColorStop(1, SK.coat[2]);
  g.fillStyle = cg;
  const fl = mv ? Math.sin(ph * 2) * 1.3 : tp ? tp.lean * 8 : 0;
  g.beginPath();
  g.moveTo(-9, -30);
  g.quadraticCurveTo(-15 - fl, -14, -13 - fl, -4);
  g.lineTo(13 + fl, -4);
  g.quadraticCurveTo(15 + fl, -14, 9, -30);
  g.closePath();
  g.fill();
  g.fillStyle = '#efe6d6';
  rr(g, -14 - fl, -7, 28 + fl * 2, 5, 2.5);
  g.fill();
  g.fillStyle = '#4a3220';
  g.fillRect(-12, -18, 24, 3);
  g.fillStyle = '#d9a066';
  g.fillRect(-2, -18.5, 4, 4);
  const amp = 2 + Math.min(6, sp / 40) + f.stormIntensity * 4 + (tp && tp.blur ? 4 : 0);
  const w1 = Math.sin(t * 9) * amp * 0.5;
  const w2 = Math.sin(t * 9 + 1.3) * amp;
  g.fillStyle = SK.scarf;
  rr(g, -9, -32, 18, 5, 2.5);
  g.fill();
  g.beginPath();
  g.moveTo(-6, -29);
  g.quadraticCurveTo(-11 + w1, -24, -15 + w2 - amp * 0.4, -18 - amp * 0.25);
  g.lineTo(-10 + w2 - amp * 0.4, -16 - amp * 0.25);
  g.quadraticCurveTo(-7 + w1, -23, -3, -28);
  g.closePath();
  g.fill();
  g.fillStyle = SK.hood;
  g.beginPath();
  g.arc(0, hy, 11, 0, TAU);
  g.fill();
  g.fillStyle = '#f3ecdf';
  g.beginPath();
  g.arc(P.up ? 0 : 1.5 + look, hy + 1, 8.6, 0, TAU);
  g.fill();
  if (!P.up) {
    g.fillStyle = '#f1c9a5';
    g.beginPath();
    g.arc(1.5 + look, hy + 1.5, 6.4, 0, TAU);
    g.fill();
    const squint = !!tp && prog > 0.42 && prog < 0.75;
    const bl = squint || (t + 1.3) % 3.7 < 0.13;
    g.fillStyle = '#2a1d1a';
    if (bl) {
      g.fillRect(-1 + look, hy + 1.5, 2.2, 1);
      g.fillRect(3.8 + look, hy + 1.5, 2.2, 1);
    } else {
      g.fillRect(-1 + look, hy + 0.5, 1.8, 2.4);
      g.fillRect(3.8 + look, hy + 0.5, 1.8, 2.4);
    }
    if (squint) {
      g.fillStyle = '#8a4a3a';
      g.beginPath();
      g.ellipse(3 + look, hy + 5, 1.6, 1, 0, 0, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(255,120,150,0.45)';
    g.beginPath();
    g.arc(-2.4 + look, hy + 4, 1.5, 0, TAU);
    g.arc(6.4 + look, hy + 4, 1.5, 0, TAU);
    g.fill();
    if (f.stormIntensity > 0.3 || !f.isWarm(P.x, P.y) || squint) {
      const bp = (t * 0.9) % 1;
      g.fillStyle = `rgba(255,255,255,${0.45 * (1 - bp)})`;
      g.beginPath();
      g.arc(9 + look + bp * 6, hy + 4 - bp * 4, 1.5 + bp * 3, 0, TAU);
      g.fill();
    }
  } else {
    g.fillStyle = '#24506f';
    g.beginPath();
    g.arc(0, hy + 1, 8, 0, TAU);
    g.fill();
  }
  if (art) {
    g.save();
    g.translate(0, hy);
    drawSkinFront(g, SK.id!, art);
    g.restore();
  }
  let hx = 0;
  let hyy = 0;
  let fa = 0;
  if (tp && act) drawToolArms(g, tp.a, act.type, tp.blur, SK.a1, SK.a2, 1);
  else {
    fa = (mv ? step * 0.55 : Math.sin(t * 1.7) * 0.08) + (P.cast || 0) * 1.4;
    hx = 7 + Math.sin(fa) * 11;
    hyy = -26 + Math.cos(fa) * 11;
    g.strokeStyle = SK.a2;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(7, -26);
    g.lineTo(hx, hyy);
    g.stroke();
    g.save();
    g.translate(hx, hyy);
    g.rotate(fa * 0.5);
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 4);
    g.lineTo(0, -16);
    g.stroke();
    g.fillStyle = '#3a434e';
    g.fillRect(-2.5, -19, 5, 4);
    g.restore();
  }
  g.restore();
  if (P.hit > 0) {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = P.hit * 0.6;
    g.fillStyle = '#ff6080';
    g.beginPath();
    g.ellipse(0, -20 - bob, 14, 22, 0, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
  g.restore();
  let lx: number;
  let ly: number;
  if (tp) {
    lx = -13 * sqX;
    ly = -46 * sqY - Math.max(0, bob);
  } else {
    lx = (hx + Math.sin(fa * 0.5) * 19) * sqX;
    ly = (hyy - Math.cos(fa * 0.5) * 19) * sqY - bob;
  }
  const cl = Math.cos(lean);
  const sl = Math.sin(lean);
  const rx = lx * cl - ly * sl;
  const ry = lx * sl + ly * cl;
  drawFlame(g, P.x + dir * s * rx, P.y + s * ry, tp ? 0.6 : 0.85, t);
}

// ------------------------------------------------------------------ survivors

function drawWorkerBody(g: Surface, w: WorkerView, f: FrameInfo): void {
  const t = f.time;
  const work = w.state === 'work' && w.hasTarget;
  g.save();
  g.translate(w.x + (w.shiver > 0 ? Math.sin(t * 60) * 1.2 : 0), w.y);
  g.fillStyle = 'rgba(20,35,55,0.28)';
  g.beginPath();
  g.ellipse(0, 1, 10, 3.5, 0, 0, TAU);
  g.fill();
  const s = 0.86;
  g.scale(w.flip ? -s : s, s);
  const tp = work ? toolPose(clamp(1 - w.t / 0.9, 0, 1)) : null;
  const ph = w.ph * 9;
  const step = w.mv ? Math.sin(ph) : 0;
  const bob = w.mv ? Math.abs(Math.sin(ph)) * 2.4 : tp ? (1 - tp.sq) * 16 : Math.sin(t * 2 + w.ph) * 0.5;
  const sq = tp ? tp.sq : w.mv ? 1 - 0.05 * Math.cos(ph * 2) : 1 + 0.02 * Math.sin(t * 2 + w.ph);
  g.rotate(w.mv ? 0.08 : tp ? tp.lean : 0);
  const st = tp ? 2 : 0;
  const l1 = w.mv ? Math.max(0, Math.sin(ph)) * 2.6 : 0;
  const l2 = w.mv ? Math.max(0, -Math.sin(ph)) * 2.6 : 0;
  g.fillStyle = '#2a2f38';
  rr(g, -7 + step * 1.8 - st, -7 - l1, 6, 7, 3);
  g.fill();
  rr(g, 1 - step * 1.8 + st, -7 - l2, 6, 7, 3);
  g.fill();
  g.save();
  g.translate(0, -Math.max(0, bob));
  g.scale(2 - sq, sq);
  g.lineCap = 'round';
  if (!tp) {
    const ba = w.mv ? -step * 0.7 : 0;
    g.strokeStyle = '#5f4430';
    g.lineWidth = 4.4;
    g.beginPath();
    g.moveTo(-6, -22);
    g.lineTo(-6 + Math.sin(ba) * 9, -22 + Math.cos(ba) * 9);
    g.stroke();
  }
  const fl = w.mv ? Math.sin(ph * 2) * 1 : 0;
  g.fillStyle = '#7a5a3e';
  g.beginPath();
  g.moveTo(-8, -26);
  g.quadraticCurveTo(-12 - fl, -12, -11 - fl, -4);
  g.lineTo(11 + fl, -4);
  g.quadraticCurveTo(12 + fl, -12, 8, -26);
  g.closePath();
  g.fill();
  g.fillStyle = '#d9c9a8';
  rr(g, -11 - fl, -6, 22 + fl * 2, 4, 2);
  g.fill();
  const hy = -33 + (w.mv ? Math.sin(ph * 2 + 0.6) * 0.5 : tp ? tp.lean * 5 : 0);
  g.fillStyle = '#f0c8a4';
  g.beginPath();
  g.arc(0, hy + 1, 6.4, 0, TAU);
  g.fill();
  g.fillStyle = w.col;
  g.beginPath();
  g.arc(0, hy - 1, 6.8, Math.PI, 0);
  g.fill();
  g.fillRect(-7, hy - 2, 14, 3);
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(-1, hy - 8 + (w.mv ? Math.sin(ph * 2) * 1.2 : tp ? -tp.lean * 8 : 0), 2.3, 0, TAU);
  g.fill();
  g.fillStyle = '#2a1d1a';
  if ((t * 0.9 + w.ph) % 3.3 < 0.12) {
    g.fillRect(1, hy + 1, 1.6, 0.8);
    g.fillRect(4, hy + 1, 1.6, 0.8);
  } else {
    g.fillRect(1, hy, 1.5, 2);
    g.fillRect(4, hy, 1.5, 2);
  }
  if (tp) {
    g.save();
    g.scale(0.86, 0.86);
    g.translate(0, 4);
    drawToolArms(g, tp.a, w.targetIsTree ? 'tree' : 'coal', tp.blur, '#5f4430', '#7a5a3e', 1);
    g.restore();
  } else {
    const fa = w.mv ? step * 0.6 : 0;
    g.strokeStyle = '#7a5a3e';
    g.lineWidth = 4.4;
    g.beginPath();
    g.moveTo(6, -22);
    g.lineTo(6 + Math.sin(fa) * 9, -22 + Math.cos(fa) * 9);
    g.stroke();
  }
  g.restore();
  drawCarry(g, w.carry, 5, -22, Math.max(0, bob) + (w.mv ? Math.abs(Math.cos(ph)) * 1.5 : 0), t);
  g.restore();
}

/** A survivor: lying sick in a bed, or walking/working with a hunger bubble when meat runs out. */
export function drawWorker(g: Surface, w: WorkerView, f: FrameInfo): void {
  if (w.sick) {
    g.save();
    g.translate(w.x, w.y);
    g.fillStyle = 'rgba(20,35,55,0.28)';
    g.beginPath();
    g.ellipse(0, 1, 14, 4, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#c8a77a';
    rr(g, -14, -8, 28, 9, 4);
    g.fill();
    g.fillStyle = '#7a5a3e';
    rr(g, -10, -11, 18, 8, 4);
    g.fill();
    g.fillStyle = '#d9e8f0';
    g.beginPath();
    g.arc(10, -9, 5.5, 0, TAU);
    g.fill();
    g.fillStyle = w.col;
    g.beginPath();
    g.arc(11, -11, 5, Math.PI, 0);
    g.fill();
    const bob = Math.sin(f.time * 3 + w.ph) * 2;
    g.fillStyle = 'rgba(6,14,24,.8)';
    rr(g, -11, -34 + bob, 22, 16, 6);
    g.fill();
    g.fillStyle = '#9fdcff';
    g.fillRect(-1.5, -31 + bob, 3, 8);
    g.beginPath();
    g.arc(0, -22 + bob, 3, 0, TAU);
    g.fill();
    g.restore();
    return;
  }
  drawWorkerBody(g, w, f);
  if (f.meat <= 0 && Math.sin(f.time * 2.5 + w.ph) > 0.4) {
    g.save();
    g.translate(w.x, w.y - 46);
    g.fillStyle = 'rgba(6,14,24,.8)';
    rr(g, -11, -9, 22, 16, 6);
    g.fill();
    g.sprite(iconOf(f.atlas, 'meat'), 0, -1, 0.55);
    g.strokeStyle = '#ff5a6e';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-6, -5);
    g.lineTo(6, 5);
    g.stroke();
    g.restore();
  }
}

// ------------------------------------------------------------------ beasts

// ------------------------------------------------------------------ marching troops

const marchKits = new Map<string, Kit>();
const marchPose: Pose = { t: 0, p: -1, walk: false, cheer: false, ph: 0 };

/** Where a marching soldier is now. */
export function marcherPos(m: Marcher): { x: number; y: number } {
  const p = clamp(m.t / m.walk, 0, 1);
  return { x: lerp(m.ax, m.bx, p), y: lerp(m.ay, m.by, p) };
}

/** A soldier marching into the War Camp, or out of it to cheer (painters shared with battles). */
export function drawMarcher(g: Surface, m: Marcher, f: FrameInfo): void {
  if (m.t < 0) return;
  const walking = m.t < m.walk;
  const a = m.inward
    ? 1 - clamp((m.t - m.walk) / MARCH_FADE, 0, 1)
    : Math.min(clamp(m.t / MARCH_FADE, 0, 1), 1 - clamp((m.t - m.walk - m.hold) / MARCH_FADE, 0, 1));
  if (a <= 0.01) return;
  const p = marcherPos(m);
  let K = marchKits.get(m.k);
  if (!K) {
    K = troopKit(m.k);
    marchKits.set(m.k, K);
  }
  const k = m.k === 'lance' ? 0.56 : 0.64;
  g.save();
  g.globalAlpha *= a;
  g.fillStyle = 'rgba(20,35,55,0.26)';
  g.beginPath();
  g.ellipse(p.x, p.y + 1, (m.k === 'lance' ? 13 : 7.5) * (k / 0.58), 3, 0, 0, TAU);
  g.fill();
  g.translate(p.x, p.y);
  g.scale(m.bx < m.ax ? -k : k, k);
  marchPose.t = f.time;
  marchPose.walk = walking;
  marchPose.cheer = !walking && !m.inward;
  marchPose.ph = m.ph;
  drawTroop(g, m.k, K, m.tier, marchPose);
  g.restore();
}

export function stunStars(g: Surface, x: number, y: number, time: number): void {
  g.fillStyle = '#ffe28a';
  for (let k = 0; k < 3; k++) {
    const a = time * 5 + k * 2.1;
    g.beginPath();
    g.arc(x + Math.cos(a) * 10, y + Math.sin(a) * 3, 2, 0, TAU);
    g.fill();
  }
}

/** Wolf or frost wraith (prototype `drawEnemy`, minus the colossus branch). */
export function drawEnemy(g: Surface, e: EnemyView, f: FrameInfo): void {
  const t = e.ph;
  if (e.kind === 'wraith') {
    const y = e.y - 26 + Math.sin(t * 2.5) * 5;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gl = g.createRadialGradient(e.x, y, 0, e.x, y, 40);
    gl.addColorStop(0, 'rgba(190,235,255,0.5)');
    gl.addColorStop(1, 'rgba(120,190,255,0)');
    g.fillStyle = gl;
    g.fillRect(e.x - 40, y - 40, 80, 80);
    g.restore();
    g.save();
    g.translate(e.x, y);
    if (e.flip) g.scale(-1, 1);
    const bg = g.createLinearGradient(0, -26, 0, 26);
    bg.addColorStop(0, 'rgba(240,250,255,0.95)');
    bg.addColorStop(1, 'rgba(140,190,230,0.15)');
    g.fillStyle = bg;
    g.beginPath();
    g.moveTo(-14, -6);
    g.quadraticCurveTo(-16, -28, 0, -30);
    g.quadraticCurveTo(16, -28, 14, -6);
    for (let k = 0; k < 5; k++) {
      const xx = 14 - k * 7;
      g.quadraticCurveTo(xx - 2, 22 + Math.sin(t * 6 + k) * 5, xx - 7, 10);
    }
    g.closePath();
    g.fill();
    g.fillStyle = '#0b2236';
    g.beginPath();
    g.ellipse(-4, -16, 3, 4, 0, 0, TAU);
    g.ellipse(6, -16, 3, 4, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#8fe3ff';
    g.beginPath();
    g.arc(-4, -16, 1.4, 0, TAU);
    g.arc(6, -16, 1.4, 0, TAU);
    g.fill();
    if (e.hit > 0) {
      g.globalAlpha = e.hit * 0.7;
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(0, -10, 16, 0, TAU);
      g.fill();
    }
    g.restore();
    if (e.stun > 0) stunStars(g, e.x, e.y - 62, f.time);
    return;
  }
  g.save();
  g.translate(e.x, e.y);
  g.fillStyle = 'rgba(20,35,55,0.3)';
  g.beginPath();
  g.ellipse(0, 1, 18, 5, 0, 0, TAU);
  g.fill();
  if (e.raid) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gl = g.createRadialGradient(0, -12, 0, 0, -12, 30);
    gl.addColorStop(0, 'rgba(150,220,255,0.35)');
    gl.addColorStop(1, 'rgba(150,220,255,0)');
    g.fillStyle = gl;
    g.fillRect(-30, -42, 60, 60);
    g.restore();
  }
  g.scale(e.flip ? -1 : 1, 1);
  const run = e.moving ? Math.sin(t * 14) : 0;
  const body = e.raid ? ['#93a3b5', '#4a5868'] : ['#c3ccd6', '#7d8a99'];
  g.strokeStyle = body[1]!;
  g.lineWidth = 3.4;
  g.lineCap = 'round';
  for (const [lx, lph] of [
    [-10, 0],
    [-5, Math.PI],
    [7, Math.PI],
    [12, 0],
  ] as const) {
    g.beginPath();
    g.moveTo(lx, -8);
    g.lineTo(lx + Math.sin(t * 14 + lph) * (e.moving ? 5 : 0), 0);
    g.stroke();
  }
  g.strokeStyle = body[1]!;
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(-15, -14);
  g.quadraticCurveTo(-26, -18 - run * 2, -28, -10);
  g.stroke();
  const bgr = g.createLinearGradient(0, -24, 0, -4);
  bgr.addColorStop(0, body[0]!);
  bgr.addColorStop(1, body[1]!);
  g.fillStyle = bgr;
  g.beginPath();
  g.ellipse(0, -13, 17, 8.5, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.ellipse(15, -19, 8, 7, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.ellipse(23, -17, 6, 3.6, 0.15, 0, TAU);
  g.fill();
  g.beginPath();
  g.moveTo(11, -24);
  g.lineTo(13, -33);
  g.lineTo(17, -25);
  g.closePath();
  g.moveTo(16, -25);
  g.lineTo(19, -33);
  g.lineTo(21, -24);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.45)';
  g.beginPath();
  g.ellipse(-2, -18, 10, 3, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#1a1d22';
  g.beginPath();
  g.arc(28, -17, 1.6, 0, TAU);
  g.fill();
  g.fillStyle = e.raid ? '#8fe3ff' : '#d8f4ff';
  g.beginPath();
  g.arc(17, -21, 1.8, 0, TAU);
  g.fill();
  if (e.hit > 0) {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = e.hit * 0.7;
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(4, -14, 20, 10, 0, 0, TAU);
    g.fill();
  }
  g.restore();
  if (e.stun > 0) stunStars(g, e.x, e.y - 40, f.time);
}

/** Enemy with spawn grow-in and attack lunge (prototype EXTRA ANIMATION `drawEnemyW`). */
export function drawEnemyW(g: Surface, e: EnemyView, f: FrameInfo): void {
  const bs = e.born > 0 ? easeBack(1 - e.born / 0.6) : 1;
  const lg = e.lunge || 0;
  if (bs < 1 && e.born > 0.45 && f.fx && f.rand() < 0.3) f.fx.puff(e.x + rnd(f, -10, 10), e.y, 1, '#f4fbff');
  if (bs === 1 && !lg) {
    drawEnemy(g, e, f);
    return;
  }
  g.save();
  g.translate(e.x + (e.flip ? -1 : 1) * Math.sin(lg * Math.PI) * 10, e.y);
  g.scale(bs, bs);
  g.translate(-e.x, -e.y);
  drawEnemy(g, e, f);
  g.restore();
}

export function drawCorpse(g: Surface, c: Corpse, f: FrameInfo): void {
  const p = clamp(c.t / 0.28, 0, 1);
  const a = easeOut(p) * 1.35 * (c.flip ? -1 : 1);
  const al = c.t > 0.5 ? Math.max(0, 1 - (c.t - 0.5) / 0.35) : 1;
  if (al <= 0) return;
  g.save();
  g.globalAlpha = al;
  g.translate(c.x, c.y);
  g.rotate(a);
  g.translate(-c.x, -c.y);
  drawEnemy(
    g,
    {
      x: c.x,
      y: c.y,
      kind: c.kind,
      raid: c.raid,
      flip: c.flip,
      ph: 0,
      moving: false,
      hit: Math.max(0, 1 - c.t * 4),
      stun: 0,
      lunge: 0,
      born: 0,
    },
    f,
  );
  g.restore();
}

/** Slam wind-up ring under the colossus (prototype `drawColWarn`). */
export function drawColWarn(g: Surface, c: ColossusView): void {
  if (c.warnT <= 0) return;
  const p = 1 - c.warnT / 1.2;
  g.save();
  g.fillStyle = `rgba(160,220,255,${0.12 + 0.18 * p})`;
  g.beginPath();
  g.ellipse(c.x, c.y, 210 * p, 210 * p * 0.72, 0, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(220,245,255,0.85)';
  g.lineWidth = 3;
  g.setLineDash([12, 8]);
  g.beginPath();
  g.ellipse(c.x, c.y, 210, 151, 0, 0, TAU);
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

export function drawColossus(g: Surface, e: ColossusView): void {
  const t = e.ph;
  const warn = e.warnT > 0;
  const lift = warn ? 1 - e.warnT / 1.2 : 0;
  const bob = Math.sin(t * 1.6) * 3;
  g.save();
  g.translate(e.x, e.y);
  g.fillStyle = 'rgba(20,40,70,0.35)';
  g.beginPath();
  g.ellipse(0, 2, 96, 24, 0, 0, TAU);
  g.fill();
  const ice = (x: number, y: number, w: number, h: number, r: number) => {
    const gr = g.createLinearGradient(x, y, x + w, y + h);
    gr.addColorStop(0, '#eef9ff');
    gr.addColorStop(0.5, '#a9d2ec');
    gr.addColorStop(1, '#5f8db0');
    g.fillStyle = gr;
    rr(g, x, y, w, h, r);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.lineWidth = 2;
    g.stroke();
  };
  ice(-44, -70, 34, 70, 10);
  ice(10, -70, 34, 70, 10);
  g.save();
  g.translate(0, bob);
  g.save();
  g.translate(-82, -176);
  g.rotate(-lift * 1.2);
  ice(-20, 0, 38, 118, 16);
  g.restore();
  g.save();
  g.translate(82, -176);
  g.rotate(lift * 1.2);
  ice(-18, 0, 38, 118, 16);
  g.restore();
  ice(-72, -196, 144, 140, 26);
  g.fillStyle = 'rgba(120,190,235,.75)';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 62, -190);
    g.lineTo(s * 96, -246);
    g.lineTo(s * 78, -188);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(s * 40, -196);
    g.lineTo(s * 56, -236);
    g.lineTo(s * 30, -196);
    g.closePath();
    g.fill();
  }
  g.globalCompositeOperation = 'lighter';
  const cg = g.createRadialGradient(0, -128, 0, 0, -128, 34);
  cg.addColorStop(0, `rgba(200,245,255,${0.85 + 0.15 * Math.sin(t * 4)})`);
  cg.addColorStop(1, 'rgba(90,190,255,0)');
  g.fillStyle = cg;
  g.fillRect(-36, -164, 72, 72);
  g.globalCompositeOperation = 'source-over';
  ice(-38, -252, 76, 60, 16);
  g.fillStyle = '#0b2236';
  rr(g, -26, -232, 20, 9, 3);
  g.fill();
  rr(g, 6, -232, 20, 9, 3);
  g.fill();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = warn ? '#ffffff' : '#8fe3ff';
  rr(g, -24, -231, 16, 7, 3);
  g.fill();
  rr(g, 8, -231, 16, 7, 3);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  if (e.hit > 0) {
    g.globalAlpha = e.hit * 0.35;
    g.fillStyle = '#fff';
    rr(g, -72, -252, 144, 196, 26);
    g.fill();
  }
  g.restore();
  g.restore();
}

// ------------------------------------------------------------------ town furniture

/** Heat pipes from the furnace to each built pylon, with flowing coal-glow dashes. */
export function drawPipes(g: Surface, pylons: readonly PylonPipe[], f: FrameInfo): void {
  const HX = f.furnaceX;
  const HY = f.furnaceY;
  g.lineCap = 'round';
  for (const b of pylons) {
    if (!b.built) continue;
    const x0 = HX + (b.x > HX ? 40 : b.x < HX ? -40 : 0);
    const y0 = HY - 8;
    const x1 = b.x;
    const y1 = b.y - 8;
    const mx = (x0 + x1) / 2 + (y1 - y0) * 0.15;
    const my = (y0 + y1) / 2 - (x1 - x0) * 0.15;
    g.strokeStyle = 'rgba(20,30,40,.35)';
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(x0, y0 + 4);
    g.quadraticCurveTo(mx, my + 4, x1, y1 + 4);
    g.stroke();
    g.strokeStyle = '#4a535e';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(mx, my, x1, y1);
    g.stroke();
    if (b.buf > 0) {
      g.strokeStyle = `rgba(255,${(150 + Math.sin(f.time * 4) * 30) | 0},70,0.95)`;
      g.lineWidth = 3;
      g.setLineDash([10, 14]);
      g.lineDashOffset = -f.time * 60;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(mx, my, x1, y1);
      g.stroke();
      g.setLineDash([]);
      g.lineDashOffset = 0;
    }
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x0, y0 - 3);
    g.quadraticCurveTo(mx, my - 3, x1, y1 - 3);
    g.stroke();
  }
}

/** Log and coal piles beside the furnace, sized by the stock. */
export function drawStockpile(g: Surface, f: FrameInfo): void {
  const HX = f.furnaceX;
  const HY = f.furnaceY;
  const wx = HX - 92;
  const wy = HY + 26;
  const cx = HX + 92;
  const cy = HY + 30;
  const nw = Math.min(15, Math.ceil(f.wood / 12));
  const nc = Math.min(14, Math.ceil(f.coal / 8));
  const wood = iconOf(f.atlas, 'wood');
  const coal = iconOf(f.atlas, 'coal');
  let k = 0;
  for (let r = 0; r < 5 && k < nw; r++)
    for (let j = 0; j < 5 - r && k < nw; j++, k++) g.sprite(wood, wx - 24 + j * 11 + r * 5.5, wy - r * 8, 1);
  k = 0;
  for (let r = 0; r < 4 && k < nc; r++)
    for (let j = 0; j < 5 - r && k < nc; j++, k++) g.sprite(coal, cx - 22 + j * 10 + r * 5, cy - r * 7, 0.9);
}

/** Where the label layer puts a zone's caption (pill top-centre, text baseline, colours). */
export interface ZoneLabelAnchor {
  x: number;
  /** Top of the caption pill (pill height 15, width = text width + 18). */
  top: number;
  /** Text baseline (800 10px Inter, centred). */
  baseline: number;
  color: string;
  bg: string;
}

/** Pulsing dashed drop zone (prototype `zoneBox` without its caption). `col` = "r,g,b". */
export function zoneBox(
  g: Surface,
  x: number,
  y: number,
  w: number,
  h: number,
  act: boolean,
  col: string,
  time: number,
): ZoneLabelAnchor {
  g.save();
  g.translate(x, y);
  g.fillStyle = act ? `rgba(${col},0.3)` : `rgba(${col},0.13)`;
  rr(g, -w / 2, -h / 2, w, h, 16);
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = `rgba(${col},${0.55 + 0.35 * Math.sin(time * 4)})`;
  g.setLineDash([10, 7]);
  g.lineDashOffset = -time * 22;
  g.stroke();
  g.setLineDash([]);
  g.lineDashOffset = 0;
  g.restore();
  return { x, top: y + h / 2 + 4, baseline: y + h / 2 + 15, color: `rgb(${col})`, bg: 'rgba(6,14,24,0.7)' };
}

/** The furnace drop zone + its wood/coal icons; returns the caption anchor ("DROP RESOURCES"). */
export function drawFeedZone(
  g: Surface,
  z: { x: number; y: number; w: number; h: number },
  active: boolean,
  f: FrameInfo,
): ZoneLabelAnchor {
  const anchor = zoneBox(g, z.x, z.y, z.w, z.h, active, '255,170,100', f.time);
  g.sprite(iconOf(f.atlas, 'wood'), z.x - 16, z.y, 1.1);
  g.sprite(iconOf(f.atlas, 'coal'), z.x + 16, z.y, 1.1);
  return anchor;
}

/** Plot hit area (prototype `plotRect`). */
export const plotRect = (b: { x: number; y: number; fw: number; fh: number }) => ({
  x: b.x,
  y: b.y - b.fh / 2 + 10,
  w: Math.max(b.fw, 70) + 20,
  h: Math.max(b.fh, 50) + 30,
});

/** Unbuilt plot: ghost building, dashed outline, payment progress (label drawn elsewhere). */
export function drawPlot(g: Surface, b: PlotView, ok: boolean, f: FrameInfo): void {
  const r = plotRect(b);
  const t = f.time;
  g.save();
  if (b.spr) {
    g.globalAlpha = ok ? 0.3 + 0.08 * Math.sin(t * 2) : 0.14;
    g.sprite(sprOf(f.atlas, b.spr), b.x, b.y, 1);
    g.globalAlpha = 1;
  }
  g.fillStyle = ok ? 'rgba(255,170,100,0.14)' : 'rgba(160,210,240,0.12)';
  rr(g, r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 14);
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = ok ? `rgba(255,190,130,${0.55 + 0.35 * Math.sin(t * 4)})` : 'rgba(140,200,240,0.6)';
  g.setLineDash([12, 8]);
  g.lineDashOffset = -t * 18;
  g.stroke();
  g.setLineDash([]);
  g.lineDashOffset = 0;
  const tot = b.cost.w + b.cost.c;
  const pd = b.pw + b.pc;
  if (pd > 0 && tot > 0) {
    g.strokeStyle = '#ffb06a';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(r.x - r.w / 2 + 10, r.y + r.h / 2 - 8);
    g.lineTo(r.x - r.w / 2 + 10 + ((r.w - 20) * pd) / tot, r.y + r.h / 2 - 8);
    g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------------ ambient + effects

export function drawBirds(g: Surface, birds: readonly Bird[]): void {
  for (const b of birds) {
    g.fillStyle = 'rgba(20,35,55,0.16)';
    g.beginPath();
    g.ellipse(b.x, b.y, 5, 2, 0, 0, TAU);
    g.fill();
    const wy = Math.sin(b.ph * 11) * 4.5 - 1.5;
    const d = b.vx > 0 ? 1 : -1;
    g.strokeStyle = 'rgba(38,46,62,0.9)';
    g.lineWidth = 1.8;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(b.x - 7 * d, b.y - b.h + wy);
    g.quadraticCurveTo(b.x - 3 * d, b.y - b.h - 1, b.x, b.y - b.h + 1);
    g.quadraticCurveTo(b.x + 3 * d, b.y - b.h - 1, b.x + 7 * d, b.y - b.h + wy);
    g.stroke();
  }
}

/** Footprints, thaw melt glows, ice glints, puddle ripples (prototype `drawGroundFx`). */
export function drawGroundFx(
  g: Surface,
  fx: {
    foots: readonly Footprint[];
    melts: readonly TimedSpot[];
    glints: readonly TimedSpot[];
    ripples: readonly TimedSpot[];
  },
  vis: (x: number, y: number, m: number) => boolean,
): void {
  for (const f of fx.foots) {
    if (!vis(f.x, f.y, 10)) continue;
    const a = Math.min(1, f.t / 7) * (f.cold ? 0.42 : 0.22);
    g.save();
    g.translate(f.x, f.y);
    g.rotate(f.a);
    g.fillStyle = f.cold ? `rgba(105,140,178,${a})` : `rgba(60,42,26,${a})`;
    g.beginPath();
    g.ellipse(0, 0, 4, 2.3, 0, 0, TAU);
    g.fill();
    g.restore();
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const m of fx.melts) {
    if (!vis(m.x, m.y, 20)) continue;
    const a = m.t / 0.9;
    g.fillStyle = `rgba(255,190,120,${0.16 * a})`;
    g.beginPath();
    g.arc(m.x, m.y, 10 + 14 * (1 - a), 0, TAU);
    g.fill();
    g.fillStyle = `rgba(210,240,255,${0.3 * a})`;
    g.beginPath();
    g.ellipse(m.x, m.y, 6 * (1.4 - a), 2.4 * (1.4 - a), 0, 0, TAU);
    g.fill();
  }
  for (const gl of fx.glints) {
    const p = gl.t / 0.8;
    const a = Math.sin(p * Math.PI);
    g.strokeStyle = `rgba(255,255,255,${0.85 * a})`;
    g.lineWidth = 1.3;
    const r = 2 + 3 * a;
    g.beginPath();
    g.moveTo(gl.x - r, gl.y);
    g.lineTo(gl.x + r, gl.y);
    g.moveTo(gl.x, gl.y - r);
    g.lineTo(gl.x, gl.y + r);
    g.stroke();
  }
  g.restore();
  for (const r of fx.ripples) {
    const p = 1 - r.t / 1.2;
    g.strokeStyle = `rgba(220,240,255,${0.35 * (1 - p)})`;
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(r.x, r.y, 2 + 12 * p, (2 + 12 * p) * 0.45, 0, 0, TAU);
    g.stroke();
  }
}

/** Kaia's lightning strikes. */
export function drawZaps(g: Surface, zaps: readonly Zap[], rand: () => number): void {
  if (!zaps.length) return;
  const r = (a: number, b: number) => a + rand() * (b - a);
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const z of zaps) {
    g.strokeStyle = `rgba(220,200,255,${z.l / 0.4})`;
    g.lineWidth = 3;
    g.beginPath();
    let x = z.x + r(-30, 30);
    let y = z.y - 420;
    g.moveTo(x, y);
    for (let k = 0; k < 7; k++) {
      x = lerp(x, z.x, 0.35) + r(-14, 14);
      y += (z.y - y) / (7 - k);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.restore();
}

/** Glowing projectiles (torch bolts, tower arrows, hero shots). */
export function drawBolts(g: Surface, bolts: readonly Bolt[]): void {
  for (const o of bolts) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(o.x, o.y, 0, o.x, o.y, 9);
    gr.addColorStop(0, 'rgba(255,255,240,1)');
    gr.addColorStop(0.4, `rgba(${o.col},0.9)`);
    gr.addColorStop(1, `rgba(${o.col},0)`);
    g.fillStyle = gr;
    g.fillRect(o.x - 9, o.y - 9, 18, 18);
    g.restore();
  }
}

/** Expanding shock / pulse rings. */
export function drawRings(g: Surface, rings: readonly Ring[]): void {
  for (const r of rings) {
    const t = easeOut(r.t);
    const rad = lerp(r.r0, r.r1, t);
    g.strokeStyle = `rgba(${r.c},${(1 - r.t) * (r.a || 0.85)})`;
    g.lineWidth = r.w * (1 - r.t) + 1;
    g.beginPath();
    g.ellipse(r.x, r.y, rad, rad * 0.72, 0, 0, TAU);
    g.stroke();
  }
}

/** Resource icons arcing through the world (gathered logs into the pack, coal into the furnace). */
export function drawFlies(g: Surface, flies: readonly Fly[], atlas: Atlas): void {
  for (const fl of flies) {
    const icon = atlas.ICON[fl.type];
    if (!icon) continue;
    const t = easeOut(Math.min(1, fl.t));
    const x = lerp(fl.x0, fl.x1, t);
    const y = lerp(fl.y0, fl.y1, t) - fl.h * 4 * fl.t * (1 - fl.t);
    const s = 0.9 + 0.25 * Math.sin(fl.t * Math.PI);
    if (fl.type !== 'coal') {
      g.sprite(icon, x, y, s);
      continue;
    }
    // coal tumbles and glows hotter as it nears the fire
    g.fillStyle = `rgba(255,130,50,${(0.18 + 0.3 * fl.t).toFixed(3)})`;
    g.beginPath();
    g.arc(x, y + 1, 9 * s, 0, TAU);
    g.fill();
    g.save();
    g.translate(x, y);
    g.rotate(fl.t * 5.5 * (fl.x1 >= fl.x0 ? 1 : -1));
    g.sprite(icon, 0, 0, s);
    g.restore();
  }
}
