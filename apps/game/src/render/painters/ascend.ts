/**
 * The endgame looks past Legendary (`ASCEND_LV` in `sim/tier.ts`), each one added on top of the
 * ones before:
 *
 * - Lv.16 Ember Runes: a magic circle of glowing runes turning slowly on the ground.
 * - Lv.17 Aurora Veil: a curtain of northern lights waving behind the building.
 * - Lv.18 Crystal Crown: rose crystals circling above the roof.
 * - Lv.19 Star Pillar: a column of starlight rising into the sky, with stars drifting up it.
 * - Lv.20 Mythic Flame: two wings of golden light and a halo of fire behind the roof.
 *
 * Every shape is painted once into a cached sprite and only blitted (moved, turned, skewed) each
 * frame, so a town full of Lv.20 buildings stays cheap. The world layer draws `drawAscendBack`
 * before the building and `drawAscendFront` after it; the building sheet's look cards draw both
 * round the building at a fixed moment (`ascendSprite`).
 */
import { CanvasSurface, makeSprite, type SpriteDef, type Surface } from '../ctx';
import { ascendCount, lookLv } from '../../sim/tier';
import { plinthOf } from './tiers';

const TAU = Math.PI * 2;

let runeSp: SpriteDef | null = null;
/** The rune circle (seen from above; the caller squashes it onto the ground). Radius 120. */
function runes(): SpriteDef {
  return (runeSp ??= makeSprite(256, 256, 128, 128, (g) => {
    g.translate(128, 128);
    g.globalCompositeOperation = 'lighter';
    const glow = g.createRadialGradient(0, 0, 80, 0, 0, 126);
    glow.addColorStop(0, 'rgba(255,120,40,0)');
    glow.addColorStop(0.55, 'rgba(255,138,61,0.6)');
    glow.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(0, 0, 126, 0, TAU);
    g.fill();
    g.shadowColor = '#ff7a2a';
    g.shadowBlur = 7;
    g.strokeStyle = '#ffb36b';
    g.lineWidth = 3.2;
    for (const r of [96, 118]) {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
    }
    // a six-pointed star inside the ring
    g.lineWidth = 1.6;
    g.strokeStyle = 'rgba(255,190,120,0.8)';
    for (const off of [0, Math.PI / 3]) {
      g.beginPath();
      for (let k = 0; k <= 3; k++) {
        const a = off + (k / 3) * TAU - Math.PI / 2;
        if (k) g.lineTo(Math.cos(a) * 92, Math.sin(a) * 92);
        else g.moveTo(Math.cos(a) * 92, Math.sin(a) * 92);
      }
      g.stroke();
    }
    // the runes: small angular glyphs standing round the ring
    g.strokeStyle = '#ffe4bc';
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU;
      g.save();
      g.rotate(a);
      g.translate(0, -107);
      g.beginPath();
      g.moveTo(0, -6);
      g.lineTo(0, 6);
      switch (k % 4) {
        case 0:
          g.moveTo(0, -6);
          g.lineTo(4, -2);
          break;
        case 1:
          g.moveTo(-4, 0);
          g.lineTo(4, -4);
          break;
        case 2:
          g.moveTo(0, 0);
          g.lineTo(-4, 5);
          g.moveTo(0, 0);
          g.lineTo(4, 5);
          break;
        default:
          g.moveTo(-3, -6);
          g.lineTo(3, -6);
          g.moveTo(-3, 2);
          g.lineTo(3, 2);
      }
      g.stroke();
      g.restore();
    }
  }));
}

let auroraSp: SpriteDef | null = null;
/** A curtain of northern lights, 240 wide, its foot at the bottom middle. */
function aurora(): SpriteDef {
  return (auroraSp ??= makeSprite(240, 190, 120, 190, (g) => {
    g.globalCompositeOperation = 'lighter';
    const cols = ['47,214,180', '90,230,160', '143,123,255', '255,95,162'];
    for (let x = 4; x < 236; x += 3) {
      const u = x / 240;
      const top = 18 + 26 * Math.sin(u * 7.5) + 14 * Math.sin(u * 19 + 1);
      const ci = Math.min(cols.length - 1, Math.floor(u * 3.2 + 0.4 * Math.sin(u * 11)));
      const c = cols[Math.max(0, ci)]!;
      const edge = Math.min(1, Math.min(u, 1 - u) * 5);
      const gr = g.createLinearGradient(0, 190, 0, top);
      gr.addColorStop(0, `rgba(${c},0)`);
      gr.addColorStop(0.35, `rgba(${c},${(0.32 * edge).toFixed(3)})`);
      gr.addColorStop(0.8, `rgba(${c},${(0.18 * edge).toFixed(3)})`);
      gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr;
      g.fillRect(x, top, 3, 190 - top);
    }
  }));
}

let crystalSp: SpriteDef | null = null;
/** One floating rose crystal, 30×64, anchored at its middle. */
function crystal(): SpriteDef {
  return (crystalSp ??= makeSprite(30, 64, 15, 32, (g) => {
    g.translate(15, 32);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 15);
    glow.addColorStop(0, 'rgba(255,170,220,0.6)');
    glow.addColorStop(1, 'rgba(255,120,190,0)');
    g.fillStyle = glow;
    g.fillRect(-15, -32, 30, 64);
    const facet = (pts: number[], c: string): void => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(pts[0]!, pts[1]!);
      for (let k = 2; k < pts.length; k += 2) g.lineTo(pts[k]!, pts[k + 1]!);
      g.closePath();
      g.fill();
    };
    facet([0, -28, -8, -12, -8, 14, 0, 28], '#e2569b');
    facet([0, -28, 8, -12, 8, 14, 0, 28], '#ff9fd0');
    facet([0, -28, -3, -12, -3, 14, 0, 28, 3, 14, 3, -12], '#ffd9ef');
    g.strokeStyle = 'rgba(255,240,250,0.9)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, -28);
    g.lineTo(0, 28);
    g.stroke();
  }));
}

let pillarSp: SpriteDef | null = null;
/** The column of starlight, 90 wide and 400 tall, its foot at the bottom middle. */
function pillar(): SpriteDef {
  return (pillarSp ??= makeSprite(90, 400, 45, 400, (g) => {
    const across = g.createLinearGradient(0, 0, 90, 0);
    across.addColorStop(0, 'rgba(143,123,255,0)');
    across.addColorStop(0.3, 'rgba(160,145,255,0.35)');
    across.addColorStop(0.5, 'rgba(240,235,255,0.75)');
    across.addColorStop(0.7, 'rgba(160,145,255,0.35)');
    across.addColorStop(1, 'rgba(143,123,255,0)');
    g.fillStyle = across;
    g.fillRect(0, 0, 90, 400);
    // fade out towards the sky
    g.globalCompositeOperation = 'destination-in';
    const up = g.createLinearGradient(0, 400, 0, 0);
    up.addColorStop(0, 'rgba(0,0,0,0.25)');
    up.addColorStop(0.12, 'rgba(0,0,0,1)');
    up.addColorStop(0.55, 'rgba(0,0,0,0.6)');
    up.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = up;
    g.fillRect(0, 0, 90, 400);
  }));
}

let starSp: SpriteDef | null = null;
/** A four-pointed star, 24×24, anchored at its middle. */
function star(): SpriteDef {
  return (starSp ??= makeSprite(24, 24, 12, 12, (g) => {
    g.translate(12, 12);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 12);
    glow.addColorStop(0, 'rgba(230,225,255,0.85)');
    glow.addColorStop(1, 'rgba(143,123,255,0)');
    g.fillStyle = glow;
    g.fillRect(-12, -12, 24, 24);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, -11);
    g.quadraticCurveTo(1.2, -1.2, 11, 0);
    g.quadraticCurveTo(1.2, 1.2, 0, 11);
    g.quadraticCurveTo(-1.2, 1.2, -11, 0);
    g.quadraticCurveTo(-1.2, -1.2, 0, -11);
    g.fill();
  }));
}

let wingSp: SpriteDef | null = null;
/** The right wing of golden light, 160×130, anchored at its root (bottom left). */
function wing(): SpriteDef {
  return (wingSp ??= makeSprite(160, 130, 6, 110, (g) => {
    g.translate(6, 110);
    g.globalCompositeOperation = 'lighter';
    // feathers fan out from the root, the long ones on top
    const n = 7;
    for (let k = 0; k < n; k++) {
      const a = -1.25 + (k / (n - 1)) * 1.05;
      const len = 150 - k * 13;
      g.save();
      g.rotate(a);
      const gr = g.createLinearGradient(0, 0, len, 0);
      gr.addColorStop(0, 'rgba(255,236,170,0.85)');
      gr.addColorStop(0.55, 'rgba(255,190,70,0.6)');
      gr.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, -4);
      g.quadraticCurveTo(len * 0.55, -15, len, 0);
      g.quadraticCurveTo(len * 0.55, 9, 0, 5);
      g.closePath();
      g.fill();
      g.restore();
    }
  }));
}

let haloSp: SpriteDef | null = null;
/** A ring of golden fire, 220×220, anchored at its middle (flame tongues point outwards). */
function halo(): SpriteDef {
  return (haloSp ??= makeSprite(220, 220, 110, 110, (g) => {
    g.translate(110, 110);
    g.globalCompositeOperation = 'lighter';
    const ring = g.createRadialGradient(0, 0, 64, 0, 0, 92);
    ring.addColorStop(0, 'rgba(255,200,80,0)');
    ring.addColorStop(0.5, 'rgba(255,214,110,0.75)');
    ring.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = ring;
    g.beginPath();
    g.arc(0, 0, 92, 0, TAU);
    g.fill();
    const n = 18;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const len = 22 + (k % 3) * 8;
      g.save();
      g.rotate(a);
      g.translate(0, -76);
      const gr = g.createLinearGradient(0, 0, 0, -len);
      gr.addColorStop(0, 'rgba(255,220,120,0.9)');
      gr.addColorStop(0.6, 'rgba(255,150,50,0.55)');
      gr.addColorStop(1, 'rgba(255,90,30,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(-6, 0);
      g.quadraticCurveTo(-5, -len * 0.6, 0, -len);
      g.quadraticCurveTo(5, -len * 0.6, 6, 0);
      g.closePath();
      g.fill();
      g.restore();
    }
  }));
}

/** The building's measures the effects are placed by (its own units, foot at 0,0). */
interface Frame {
  /** Half the width, the roof's height above the foot, the plinth's ground ellipse. */
  hw: number;
  top: number;
  rx: number;
  cy: number;
}
/** Effects stop growing past this half width (the Furnace is far wider than the other buildings). */
const MAX_HW = 95;
const frameOf = (base: SpriteDef): Frame => {
  const P = plinthOf(base);
  return { hw: Math.min(MAX_HW, base.w / 2), top: base.ay, rx: P.rx, cy: P.cy };
};

/**
 * Behind the building: the rune circle on the ground, the aurora, the pillar of light, the wings
 * and the fire halo (whichever of them `lvl` has). `x, y` is the building's foot and `sc` its
 * scale; `t` is the time in seconds; `tall` shortens the pillar (1: full height).
 */
export function drawAscendBack(
  g: Surface,
  base: SpriteDef,
  x: number,
  y: number,
  sc: number,
  lvl: number,
  t: number,
  tall = 1,
): void {
  const n = ascendCount(lvl);
  if (!n) return;
  const F = frameOf(base);
  g.save();
  g.globalCompositeOperation = 'lighter';
  // Lv.17: the aurora sways behind, two curtains out of step
  if (n >= 2) {
    const sp = aurora();
    const k = ((F.hw * 2 * 1.55) / sp.w) * sc;
    const ay = y - F.top * 0.3 * sc;
    g.sprite(sp, x, ay, k, false, 0.55 + 0.15 * Math.sin(t * 0.9), 0.22 * Math.sin(t * 0.55));
    g.sprite(sp, x, ay, k * 0.86, true, 0.38 + 0.14 * Math.sin(t * 0.7 + 2), -0.18 * Math.sin(t * 0.45 + 1));
  }
  // Lv.19: the pillar of starlight, and stars drifting up it
  if (n >= 4) {
    const sp = pillar();
    const foot = y - F.top * 0.45 * sc;
    const h = Math.max(260, F.top * 2.1) * tall;
    const k = (h / sp.h) * sc;
    g.sprite(sp, x, foot, k * 0.8, false, 0.45 + 0.15 * Math.sin(t * 1.6));
    const st = star();
    for (let i = 0; i < 4; i++) {
      const u = (t * 0.22 + i * 0.25) % 1;
      const sx = x + Math.sin(t * 1.3 + i * 2.1) * 12 * sc;
      g.sprite(st, sx, foot - u * h * sc * 0.92, (0.6 + 0.5 * (1 - u)) * sc, false, Math.sin(u * Math.PI));
    }
  }
  // Lv.20: wings of light either side, and a halo of fire behind the roof
  if (n >= 5) {
    const ws = wing();
    const k = ((F.hw * 2) / 230) * sc * 1.45;
    const wy = y - F.top * 0.55 * sc;
    const flap = Math.sin(t * 1.5) * 0.09;
    for (const s of [1, -1]) {
      g.save();
      g.translate(x + s * F.hw * 0.45 * sc, wy);
      g.rotate(s * (0.05 + flap));
      g.sprite(ws, 0, 0, k, s < 0, 0.9);
      g.restore();
    }
    const hs = halo();
    g.save();
    g.translate(x, y - F.top * 0.86 * sc);
    g.rotate(t * 0.35);
    g.sprite(hs, 0, 0, ((F.hw * 1.1) / 110) * sc, false, 0.5 + 0.12 * Math.sin(t * 2.2));
    g.restore();
  }
  // Lv.16: the rune circle, flat on the ground (drawn last here so the building stands on it)
  {
    const sp = runes();
    const r = F.rx * sc * 1.32;
    g.save();
    g.translate(x, y + F.cy * sc);
    g.scale(1, 0.42);
    g.rotate(t * 0.22);
    g.sprite(sp, 0, 0, r / 120, false, 0.85 + 0.15 * Math.sin(t * 1.7));
    g.restore();
  }
  g.restore();
}

/** In front of the building: the crystal crown circling above the roof (Lv.18+). */
export function drawAscendFront(
  g: Surface,
  base: SpriteDef,
  x: number,
  y: number,
  sc: number,
  lvl: number,
  t: number,
): void {
  if (ascendCount(lvl) < 3) return;
  const F = frameOf(base);
  const sp = crystal();
  const cy = y - (F.top + 22) * sc;
  const rx = F.hw * 0.5 * sc;
  const ry = 10 * sc;
  const N = 6;
  // the far crystals first, so the near ones cover them
  const at: { a: number; s: number }[] = [];
  for (let k = 0; k < N; k++) {
    const a = t * 0.7 + (k / N) * TAU;
    at.push({ a, s: Math.sin(a) });
  }
  at.sort((p, q) => p.s - q.s);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = 'rgba(255,170,215,0.45)';
  g.lineWidth = 1.5 * sc;
  g.beginPath();
  g.ellipse(x, cy, rx, ry, 0, 0, TAU);
  g.stroke();
  g.restore();
  for (const { a, s } of at) {
    const px = x + Math.cos(a) * rx;
    const py = cy + s * ry + Math.sin(t * 2.4 + a * 3) * 3 * sc;
    g.sprite(sp, px, py, (0.48 + 0.12 * s) * sc, false, 0.75 + 0.25 * (s + 1) * 0.5);
  }
}

const cards = new Map<string, SpriteDef>();
/**
 * The building's look card past Legendary: `sp` (the building and its compound, foot at its
 * anchor) with the endgame effects round it, at a fixed moment. `base` is the plain sprite the
 * effects are placed by. Cached per card; levels up to Legendary return `sp` itself.
 */
export function ascendSprite(base: SpriteDef, sp: SpriteDef, key: string, lvl: number): SpriteDef {
  const look = lookLv(lvl);
  const n = ascendCount(look);
  if (!n) return sp;
  const id = `${key}|${look}|${sp.w}x${sp.h}`;
  let out = cards.get(id);
  if (out) return out;
  const F = frameOf(base);
  const tall = 0.5;
  const pillarTop = n >= 4 ? F.top * 0.45 + Math.max(260, F.top * 2.1) * tall : 0;
  const auroraTop = n >= 2 ? F.top * 0.3 + (aurora().h * F.hw * 2 * 1.55) / aurora().w : 0;
  const top = Math.max(sp.ay, F.top + 50, pillarTop, auroraTop);
  const half = Math.max(sp.ax, sp.w - sp.ax, F.hw * 1.6, F.rx * 1.4);
  const bottom = Math.max(sp.h - sp.ay, F.rx * 0.6);
  const W = half * 2;
  const H = top + bottom;
  out = makeSprite(
    W,
    H,
    half,
    top,
    (g) => {
      const s = CanvasSurface.wrap(g);
      drawAscendBack(s, base, half, top, 1, look, 0.6, tall);
      s.sprite(sp, half, top, 1);
      drawAscendFront(s, base, half, top, 1, look, 0.6);
    },
    1.5,
  );
  cards.set(id, out);
  if (cards.size > 24) cards.delete(cards.keys().next().value!);
  return out;
}
