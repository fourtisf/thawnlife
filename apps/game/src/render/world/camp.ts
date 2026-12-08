/**
 * The War Camp's live scene, drawn over its sprite (painters/town.ts `camp`): a roaring campfire
 * with a roast turning on the spit, torches burning on the gate, the war standard and two tent
 * pennants in the wind, strings of paper lanterns, lamp-lit doorways, soldiers warming
 * themselves at the fire and, from Lv.5, a guard on the gate. Like the Training Ground
 * (yard.ts) it runs off the frame clock and keeps no state.
 *
 * Coordinates are the sprite's own units around the building's foot (b.x, b.y): the caller has
 * already scaled the context round that point. Particles live in world units, so their spawn
 * points are scaled by hand (`sc`).
 */
import { TAU, type Surface } from '../ctx';
import type { BuildingView, FrameInfo } from './views';
import { troopFigure, yardTier } from './yard';

/** Where the live parts sit in the sprite (dx, dy from the foot). Keep in step with the painter. */
export const CAMP = {
  /** The fire's foot, inside the ring of stones. */
  fire: { x: 0, y: -7 },
  /** The spit rests on two forks this far either side of the fire. */
  spit: { y: -27, half: 13 },
  torches: [
    { x: -22, y: -75 },
    { x: 22, y: -75 },
  ],
  /** Top of the war standard's hoist, on the pole. */
  standard: { x: 0, y: -122 },
  /** Tops of the pennant poles on the two tent ridges. */
  pennants: [
    { x: -55, y: -51, col: '#d8402f' },
    { x: 53, y: -51, col: '#2f78d0' },
  ],
  /** The middle of each lamp-lit doorway. */
  doors: [
    { x: -55, y: -10 },
    { x: 53, y: -10 },
  ],
  /** Soldiers warming at the fire: the second joins at Lv.3. */
  warm: [
    { k: 'shield', x: -21, y: 4, dir: 1, ph: 0.4 },
    { k: 'bow', x: 21, y: 4, dir: -1, ph: 2.1 },
  ],
  /** The guard on the gate, in front of the spear rack (Lv.5+). */
  guard: { x: 32, y: -19 },
  /** Strings of paper lanterns from each tent's pennant pole to a gate post, and their sag. */
  garlands: [
    { ax: -55, ay: -46, bx: -17, by: -71 },
    { ax: 17, ay: -71, bx: 53, by: -46 },
  ],
  sag: 7,
} as const;

/** The paper lanterns' colours along a string, warm gold and red in turn. */
const LANTERN = ['#ffd36a', '#ff6a48', '#ffd36a'] as const;

/** The guard looks toward the fire, then out over the gate, `GUARD_T` seconds each way. */
export const GUARD_T = 3.5;
/** Each warming soldier laughs (a little jump) for a second in every `LAUGH_T`. */
export const LAUGH_T = 9;

/** How many soldiers stand at the fire at camp level `lvl`, and whether the gate has a guard. */
export const campCrew = (lvl: number): { warm: number; guard: boolean } => ({
  warm: lvl >= 3 ? 2 : 1,
  guard: lvl >= 5,
});

/** The fire grows a little with the camp's level. */
export const fireSize = (lvl: number): number => 1.1 + Math.min(14, Math.max(0, lvl - 1)) * 0.025;

/** Which way the guard faces at time `t`: -1 toward the fire, 1 out over the gate. */
export const guardDir = (t: number): number =>
  ((t % (2 * GUARD_T)) + 2 * GUARD_T) % (2 * GUARD_T) < GUARD_T ? -1 : 1;

/** Is warming soldier `i` laughing at time `t`? */
export const laughing = (t: number, i: number): boolean =>
  (((t + i * LAUGH_T * 0.5) % LAUGH_T) + LAUGH_T) % LAUGH_T < 1;

/** One layer of flame tongues fanned across the fire's foot. */
function tongues(
  g: Surface,
  x: number,
  y: number,
  t: number,
  s: number,
  n: number,
  w: number,
  h: number,
  seed: number,
): void {
  for (let k = 0; k < n; k++) {
    const u = n === 1 ? 0 : k / (n - 1) - 0.5;
    const ph = t * (7 + k * 1.3) + k * 2.4 + seed;
    const ox = u * w * 1.5 * s;
    const hh = h * s * (1 - Math.abs(u) * 0.75) * (0.85 + 0.18 * Math.sin(ph));
    const sway = Math.sin(ph * 1.3) * 2.4 * s;
    const ww = w * 0.55 * s;
    g.beginPath();
    g.moveTo(x + ox - ww, y);
    g.bezierCurveTo(
      x + ox - ww,
      y - hh * 0.55,
      x + ox + sway - ww * 0.25,
      y - hh * 0.72,
      x + ox + sway,
      y - hh,
    );
    g.bezierCurveTo(x + ox + sway + ww * 0.25, y - hh * 0.72, x + ox + ww, y - hh * 0.55, x + ox + ww, y);
    g.closePath();
    g.fill();
  }
}

/**
 * A fire at (x, y), `s` big: a soft halo, deep-orange tongues that read on snow, hotter tongues
 * added on top and a white-hot heart. Gradient stops never change (each new set is a new texture):
 * the flicker is in the sizes.
 */
function flames(g: Surface, x: number, y: number, t: number, s: number, halo: boolean): void {
  const fl = 1 + 0.1 * Math.sin(t * 13 + x) + 0.07 * Math.sin(t * 23 + y * 0.7);
  g.save();
  if (halo) {
    g.globalCompositeOperation = 'lighter';
    const r = 30 * s * fl;
    const gr = g.createRadialGradient(x, y - 9 * s, 0, x, y - 9 * s, r);
    gr.addColorStop(0, 'rgba(255,214,140,0.72)');
    gr.addColorStop(0.45, 'rgba(255,130,50,0.28)');
    gr.addColorStop(1, 'rgba(255,90,30,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y - 9 * s, r, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  g.fillStyle = '#e8501a';
  g.beginPath();
  g.ellipse(x, y, 8.5 * s, 2.6 * s, 0, 0, TAU);
  g.fill();
  tongues(g, x, y, t, s, 5, 7.4, 22, 0);
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(255,150,40,0.85)';
  tongues(g, x, y, t, s, 4, 5.6, 17.5, 1.7);
  g.fillStyle = 'rgba(255,222,110,0.9)';
  tongues(g, x, y, t, s, 3, 3.9, 12.5, 3.1);
  g.fillStyle = 'rgba(255,250,228,0.95)';
  tongues(g, x, y, t, s, 1, 3.2, 7.5 * fl, 4.4);
  g.restore();
}

/** The war standard: a swallow-tailed blue banner with a gold border and crossed swords. */
function standard(g: Surface, x: number, y: number, t: number, wind: number): void {
  const W = 30;
  const H = 21;
  const N = 8;
  const wave = (u: number) => Math.sin(t * 5.2 * wind - u * 4.2) * 2.6 * u * wind;
  const top: [number, number][] = [];
  const bot: [number, number][] = [];
  for (let k = 0; k <= N; k++) {
    const u = k / N;
    top.push([x + u * W, y + wave(u)]);
    bot.push([x + u * W, y + H + wave(u) * 1.1]);
  }
  const notch: [number, number] = [x + W - 6.5, y + H / 2 + wave(0.85)];
  const outline = () => {
    g.beginPath();
    g.moveTo(top[0]![0], top[0]![1]);
    for (const p of top) g.lineTo(p[0], p[1]);
    g.lineTo(notch[0], notch[1]);
    for (let k = N; k >= 0; k--) g.lineTo(bot[k]![0], bot[k]![1]);
    g.closePath();
  };
  const cloth = g.createLinearGradient(x, y, x, y + H);
  cloth.addColorStop(0, '#3a74d4');
  cloth.addColorStop(1, '#1a3a78');
  g.fillStyle = cloth;
  outline();
  g.fill();
  // folds: each strip darker or lighter as the cloth turns from the light
  const ga = g.globalAlpha;
  for (let k = 0; k < N; k++) {
    const slope = top[k + 1]![1] - top[k]![1];
    const a = Math.min(0.3, Math.abs(slope) * 0.14);
    if (a < 0.02) continue;
    const x1 = k === N - 1 ? notch[0] : top[k + 1]![0];
    g.fillStyle = slope > 0 ? 'rgba(8,16,40,1)' : 'rgba(255,255,255,1)';
    g.globalAlpha = ga * a * (slope > 0 ? 1 : 0.6);
    g.beginPath();
    g.moveTo(top[k]![0], top[k]![1]);
    g.lineTo(x1, k === N - 1 ? notch[1] - H * 0.3 : top[k + 1]![1]);
    g.lineTo(x1, k === N - 1 ? notch[1] + H * 0.3 : bot[k + 1]![1]);
    g.lineTo(bot[k]![0], bot[k]![1]);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = ga;
  g.strokeStyle = '#f0c85a';
  g.lineWidth = 1.4;
  g.lineJoin = 'round';
  outline();
  g.stroke();
  // the device: crossed swords over a gold boss, riding the wave
  const ex = x + W * 0.42;
  const ey = y + H / 2 + wave(0.42);
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.strokeStyle = '#eef3f7';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(ex - s * 5.5, ey + 5.5);
    g.lineTo(ex + s * 5, ey - 5);
    g.stroke();
    g.strokeStyle = '#f0c85a';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(ex - s * 6.6, ey + 2.6);
    g.lineTo(ex - s * 2.8, ey + 6.2);
    g.stroke();
  }
  g.fillStyle = '#f0c85a';
  g.beginPath();
  g.arc(ex, ey, 2.2, 0, TAU);
  g.fill();
  // the hoist ring and a gold tassel swinging under it
  g.strokeStyle = '#d4ac52';
  g.lineWidth = 1;
  const sw = Math.sin(t * 2.6 * wind) * 1.5;
  g.beginPath();
  g.moveTo(x, y + H);
  g.lineTo(x + 1 + sw, y + H + 6);
  g.stroke();
  g.fillStyle = '#f0c85a';
  g.beginPath();
  g.ellipse(x + 1 + sw, y + H + 7.2, 1.3, 2, 0, 0, TAU);
  g.fill();
}

/** A tent pennant: a long thin triangle snapping in the wind. */
function pennant(g: Surface, x: number, y: number, col: string, t: number, wind: number, ph: number): void {
  const L = 14;
  const H = 5.4;
  const N = 5;
  const wave = (u: number) => Math.sin(t * 6.6 * wind - u * 4 + ph) * 1.9 * u * wind;
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(x, y);
  for (let k = 1; k <= N; k++) {
    const u = k / N;
    g.lineTo(x + u * L, y + (H / 2) * u + wave(u));
  }
  for (let k = N - 1; k >= 0; k--) {
    const u = k / N;
    g.lineTo(x + u * L, y + H - (H / 2) * u + wave(u));
  }
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.beginPath();
  g.moveTo(x, y);
  for (let k = 1; k <= N; k++) {
    const u = k / N;
    g.lineTo(x + u * L, y + (H / 2) * u + wave(u));
  }
  g.lineTo(x, y + H * 0.45);
  g.closePath();
  g.fill();
}

/** The roast on the spit: a browned haunch turning, its sheen rolling over it, and the crank. */
function roast(g: Surface, x: number, y: number, half: number, t: number, meat: boolean): void {
  const a = t * 1.7;
  g.lineCap = 'round';
  g.strokeStyle = '#4a4e56';
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(x - half - 2, y);
  g.lineTo(x + half + 2.5, y);
  g.stroke();
  // the crank handle going round at the right end
  g.strokeStyle = '#2b2f36';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x + half + 2.5, y);
  g.lineTo(x + half + 2.5, y + Math.sin(a) * 3.2);
  g.lineTo(x + half + 4.6, y + Math.sin(a) * 3.2);
  g.stroke();
  if (!meat) return;
  const body = g.createLinearGradient(x, y - 5, x, y + 5);
  body.addColorStop(0, '#d0803e');
  body.addColorStop(0.55, '#9a4a20');
  body.addColorStop(1, '#5a2410');
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(x - 1.5, y, 7.4, 4.8, 0, 0, TAU);
  g.fill();
  // grill marks and the sheen, both carried round by the turning spit
  g.strokeStyle = 'rgba(60,22,8,0.7)';
  g.lineWidth = 0.9;
  for (let k = 0; k < 3; k++) {
    const c = Math.cos(a + k * 2.1);
    if (c < 0) continue;
    const yy = y + Math.sin(a + k * 2.1) * 3.6;
    g.beginPath();
    g.moveTo(x - 6, yy);
    g.lineTo(x + 3, yy - 0.6);
    g.stroke();
  }
  const ga = g.globalAlpha;
  g.fillStyle = 'rgba(255,224,160,0.8)';
  g.globalAlpha = ga * (0.55 + 0.35 * Math.abs(Math.cos(a)));
  g.beginPath();
  g.ellipse(x - 2.5, y - 2.2 * Math.cos(a), 4.2, 1.1, 0, 0, TAU);
  g.fill();
  g.globalAlpha = ga;
  // the bone, its knob bobbing round the spit
  const by = y + Math.sin(a) * 1.3;
  g.strokeStyle = '#efe6d2';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + 5, by);
  g.lineTo(x + 9, by);
  g.stroke();
  g.fillStyle = '#f8f2e4';
  g.beginPath();
  g.arc(x + 9.6, by - 1, 1.5, 0, TAU);
  g.arc(x + 9.6, by + 1, 1.5, 0, TAU);
  g.fill();
}

/** Point `u` along a sagging string from (ax, ay) to (bx, by). */
export function garlandAt(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  sag: number,
  u: number,
): { x: number; y: number } {
  const cx = (ax + bx) / 2;
  const cy = (ay + by) / 2 + sag * 2;
  const v = 1 - u;
  return { x: v * v * ax + 2 * u * v * cx + u * u * bx, y: v * v * ay + 2 * u * v * cy + u * u * by };
}

/** A string of three paper lanterns, swaying; lit ones glow (the glow is drawn by the caller). */
function garland(
  g: Surface,
  X: number,
  Y: number,
  G: { ax: number; ay: number; bx: number; by: number },
  t: number,
  lit: boolean,
  seed: number,
): void {
  g.strokeStyle = 'rgba(52,36,24,0.9)';
  g.lineWidth = 0.8;
  g.beginPath();
  for (let k = 0; k <= 12; k++) {
    const p = garlandAt(X + G.ax, Y + G.ay, X + G.bx, Y + G.by, CAMP.sag, k / 12);
    if (k) g.lineTo(p.x, p.y);
    else g.moveTo(p.x, p.y);
  }
  g.stroke();
  for (let i = 0; i < 3; i++) {
    const p = garlandAt(X + G.ax, Y + G.ay, X + G.bx, Y + G.by, CAMP.sag, (i + 1) / 4);
    const sw = Math.sin(t * 2.3 + i * 1.7 + seed) * 0.9;
    const x = p.x + sw;
    const y = p.y + 2.6;
    g.strokeStyle = 'rgba(52,36,24,0.9)';
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(x, y - 2);
    g.stroke();
    g.fillStyle = lit ? LANTERN[i]! : '#9aa4ae';
    g.beginPath();
    g.ellipse(x, y + 0.6, 2.4, 2.9, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    g.ellipse(x - 0.8, y - 0.2, 0.8, 1.6, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#3a2c20';
    g.fillRect(x - 1.5, y - 2.6, 3, 1);
    g.fillRect(x - 1.1, y + 3.3, 2.2, 0.9);
  }
}

/** A soft additive glow round (x, y) in a fixed warm colour; `a` pulses it. */
function glow(g: Surface, x: number, y: number, r: number, a: number): void {
  g.globalAlpha = a;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, 'rgba(255,168,80,1)');
  gr.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

export function drawCampExtras(g: Surface, b: BuildingView, f: FrameInfo, sc: number): void {
  const X = b.x;
  const Y = b.y;
  const t = f.time;
  const wind = 1 + f.stormIntensity * 2.5;
  const lit = !b.frozen;
  const F = CAMP.fire;
  const s = fireSize(b.lvl);
  const crew = campCrew(b.lvl);
  const tier = yardTier(b.lvl);
  const pulse = 0.85 + 0.1 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 17);
  g.save();
  g.globalAlpha *= b.fade;
  const base = g.globalAlpha;

  // the war standard and the pennants fly whatever the weather
  standard(g, X + CAMP.standard.x, Y + CAMP.standard.y, t, wind);
  CAMP.pennants.forEach((p, i) => pennant(g, X + p.x, Y + p.y, p.col, t, wind, i * 1.9));

  CAMP.garlands.forEach((G, i) => garland(g, X, Y, G, t, lit, i * 2.3));

  if (!lit) {
    // a cold camp: snow on the dead fire, an empty spit, dark doorways, nobody about
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(X + F.x, Y + F.y - 1.5, 9, 2.8, 0, 0, TAU);
    g.fill();
    roast(g, X + F.x, Y + CAMP.spit.y, CAMP.spit.half, 0, false);
    if (f.fx && f.rand() < 0.012)
      f.fx.add({
        k: 'smoke',
        x: X + F.x * sc,
        y: Y + (F.y - 6) * sc,
        vx: f.rand() * 6 - 3,
        vy: -14,
        l: 1.6,
        m: 1.6,
        s: 3,
      });
    g.restore();
    return;
  }

  // torch flames on the gate posts
  for (const T of CAMP.torches) flames(g, X + T.x, Y + T.y, t + T.x, 0.5, !f.lite);

  // lamp light in the doorways and a warm spill on the snow in front
  if (!f.lite) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    CAMP.doors.forEach((d, i) => {
      const fl = 0.8 + 0.12 * Math.sin(t * 5.3 + i * 2) + 0.08 * Math.sin(t * 11.7 + i);
      glow(g, X + d.x, Y + d.y, 13, base * 0.5 * fl);
      glow(g, X + d.x, Y + 3, 11, base * 0.28 * fl);
    });
    // the paper lanterns' glow
    CAMP.garlands.forEach((G) => {
      for (let i = 0; i < 3; i++) {
        const p = garlandAt(X + G.ax, Y + G.ay, X + G.bx, Y + G.by, CAMP.sag, (i + 1) / 4);
        glow(g, p.x, p.y + 3, 8, base * (0.5 + 0.1 * Math.sin(t * 4 + i * 2 + G.ax)));
      }
    });
    // the fire's light pooled on the ground: a row of soft lights makes it wide and flat
    for (let k = -3; k <= 3; k++)
      glow(g, X + F.x + k * 11, Y + F.y + 2, 17, base * 0.2 * pulse * (1 - Math.abs(k) * 0.12));
    g.restore();
  }

  // the guard on the gate, behind the fire
  if (crew.guard) troopFigure(g, 'shield', tier, X + CAMP.guard.x, Y + CAMP.guard.y, t, -1, 1.1, guardDir(t));

  // the fire, then the roast over it
  flames(g, X + F.x, Y + F.y, t, s, !f.lite);
  roast(g, X + F.x, Y + CAMP.spit.y, CAMP.spit.half, t, true);

  // the soldiers warming at the fire, now and then laughing at a story
  for (let i = 0; i < crew.warm; i++) {
    const W = CAMP.warm[i]!;
    troopFigure(g, W.k, tier, X + W.x, Y + W.y, t, -1, W.ph, W.dir, false, laughing(t, i));
  }

  // firelight on the soldiers' faces and the near ground
  if (!f.lite) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    glow(g, X + F.x, Y + F.y - 10, 40 * s, base * 0.22 * pulse);
    g.restore();
  }

  // sparks, smoke and the fat spitting on the coals
  if (f.fx) {
    if (f.rand() < 0.07) f.fx.embers(X + F.x * sc, Y + (F.y - 14) * sc, 1, 50);
    if (f.rand() < 0.05)
      f.fx.add({
        k: 'smoke',
        x: X + (F.x + f.rand() * 6 - 3) * sc,
        y: Y + (F.y - 34) * sc,
        vx: 4 + f.rand() * 8,
        vy: -26 + f.rand() * 8,
        l: 2.2,
        m: 2.2,
        s: 6,
      });
    if (f.rand() < 0.025) f.fx.sparkle(X + F.x * sc, Y + (CAMP.spit.y + 6) * sc, 1, '#ffd27a');
    for (const T of CAMP.torches) if (f.rand() < 0.015) f.fx.embers(X + T.x * sc, Y + (T.y - 4) * sc, 1, 30);
  }
  g.restore();
}

/** The fire's and the torches' world positions and reach, for the night lights. */
export function campLights(
  b: { x: number; y: number; lvl: number },
  sc: number,
  push: (x: number, y: number, r: number) => void,
): void {
  push(b.x + CAMP.fire.x * sc, b.y + (CAMP.fire.y - 12) * sc, 120 * fireSize(b.lvl));
  for (const T of CAMP.torches) push(b.x + T.x * sc, b.y + T.y * sc, 60);
}
