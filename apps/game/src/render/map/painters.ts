/**
 * World map painters, ported from the prototype (`drawNode`, `drawBeastCamp`, `drawRival`,
 * `drawTitan`, `drawHome`, `drawSite`, `drawDig`, `token`, `badge`, `label`, `beastIcon`,
 * `paintScene`). Each paints into a real 2D canvas with the object's anchor at (0, 0); the map view
 * bakes the static part once into a texture and animates the rest with a `Pen`.
 */
import type { SpriteDef } from '../ctx';
import { beastPortrait } from '../painters';

const TAU = Math.PI * 2;
const FONT = 'Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif';

/** Logical bounds of a baked sprite, relative to its anchor. */
export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const ell = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string) => {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fill();
};

let measure: CanvasRenderingContext2D | null = null;
function textW(font: string, s: string): number {
  measure ??= document.createElement('canvas').getContext('2d')!;
  measure.font = font;
  return measure.measureText(s).width;
}

// ------------------------------------------------------------------ text chips

/** Prototype `badge`: a small dark pill ("Lv.3"). */
export function badgeBounds(txt: string): Bounds {
  const w = textW(`900 10px ${FONT}`, txt) + 10;
  return { x: -w / 2 - 1, y: -9, w: w + 2, h: 18 };
}
export function paintBadge(g: CanvasRenderingContext2D, txt: string, col: string): void {
  g.font = `900 10px ${FONT}`;
  const w = g.measureText(txt).width + 10;
  g.fillStyle = 'rgba(8,18,30,.82)';
  rr(g, -w / 2, -8, w, 16, 8);
  g.fill();
  g.fillStyle = col || '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(txt, 0, 0.5);
}

/** Prototype `label`: a name plate with an optional second line. */
export function labelBounds(txt: string, sub?: string): Bounds {
  const w = Math.max(textW(`800 11px ${FONT}`, txt), sub ? textW(`800 11px ${FONT}`, sub) * 0.9 : 0) + 14;
  return { x: -w / 2 - 1, y: -10, w: w + 2, h: sub ? 32 : 20 };
}
export function paintLabel(
  g: CanvasRenderingContext2D,
  txt: string,
  col: string,
  sub?: string,
  subCol?: string,
): void {
  g.font = `800 11px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const w = Math.max(g.measureText(txt).width, sub ? g.measureText(sub).width * 0.9 : 0) + 14;
  g.fillStyle = 'rgba(8,18,30,.78)';
  rr(g, -w / 2, -9, w, sub ? 30 : 18, 8);
  g.fill();
  g.fillStyle = col || '#fff';
  g.fillText(txt, 0, 0.5);
  if (sub) {
    g.font = `700 9.5px ${FONT}`;
    g.fillStyle = subCol ?? 'rgba(220,235,250,.8)';
    g.fillText(sub, 0, 13);
  }
}

/** Prototype `token`: a march marker (circle with a glyph). */
export const TOKEN_BOUNDS: Bounds = { x: -15, y: -15, w: 30, h: 32 };
export function paintToken(g: CanvasRenderingContext2D, col: string, glyph: string): void {
  ell(g, 0, 12, 12, 4, 'rgba(10,20,30,.35)');
  g.fillStyle = col;
  g.beginPath();
  g.arc(0, 0, 12, 0, TAU);
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 2.5;
  g.stroke();
  g.fillStyle = '#fff';
  g.font = `900 12px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(glyph, 0, 1);
}

// ------------------------------------------------------------------ objects

const NODE_COL: Record<string, string> = {
  wood: '#7a5434',
  coal: '#2c3038',
  meat: '#a8483a',
  alloy: '#7f93a8',
};
const NODE_IC: Record<string, string> = { wood: 'wood', coal: 'coal', meat: 'meat', alloy: 'alloy' };

export const NODE_BOUNDS: Bounds = { x: -32, y: -40, w: 64, h: 56 };
/** Prototype `drawNode` (static part; the alloy sparkle and progress arc are animated). */
export function paintNode(g: CanvasRenderingContext2D, t: string, icon: SpriteDef | undefined): void {
  ell(g, 0, 6, 30, 9, 'rgba(30,50,70,.25)');
  const gg = g.createLinearGradient(0, -30, 0, 6);
  gg.addColorStop(0, 'rgba(255,255,255,.95)');
  gg.addColorStop(1, 'rgba(200,220,235,.95)');
  g.fillStyle = gg;
  g.beginPath();
  g.ellipse(0, 0, 26, 10, 0, 0, TAU);
  g.fill();
  if (icon && icon.c.width) g.drawImage(icon.c, -20, -38, 40, 40);
  else ell(g, 0, -16, 14, 12, NODE_COL[t] ?? '#7a5434');
}
export const nodeIconId = (t: string): string => NODE_IC[t] ?? 'wood';

/** Prototype `beastIcon`: the round portrait of a beast camp (titan: the boss portrait). */
export function beastIcon(cv: HTMLCanvasElement, k: string): void {
  const g = cv.getContext('2d');
  if (!g) return;
  const w = cv.width;
  const h = cv.height;
  g.clearRect(0, 0, w, h);
  if (k === 'titan') {
    beastPortrait(cv, 'titan');
    return;
  }
  g.save();
  g.scale(w / 100, h / 100);
  const bg = g.createRadialGradient(50, 38, 6, 50, 55, 70);
  bg.addColorStop(0, k === 'raider' ? '#7a4a3a' : k === 'bear' ? '#6f8fa8' : '#5a6e82');
  bg.addColorStop(1, '#101c2a');
  g.fillStyle = bg;
  g.fillRect(0, 0, 100, 100);
  if (k === 'wolf') {
    g.fillStyle = '#c9d4de';
    g.beginPath();
    g.moveTo(22, 30);
    g.lineTo(34, 10);
    g.lineTo(42, 32);
    g.lineTo(58, 32);
    g.lineTo(66, 10);
    g.lineTo(78, 30);
    g.quadraticCurveTo(84, 56, 64, 72);
    g.lineTo(50, 86);
    g.lineTo(36, 72);
    g.quadraticCurveTo(16, 56, 22, 30);
    g.fill();
    g.fillStyle = '#eef4f8';
    g.beginPath();
    g.moveTo(40, 58);
    g.quadraticCurveTo(50, 52, 60, 58);
    g.lineTo(50, 84);
    g.closePath();
    g.fill();
    ell(g, 50, 80, 5, 3.5, '#1d2a36');
    g.fillStyle = '#8fe3ff';
    g.beginPath();
    g.moveTo(32, 46);
    g.lineTo(44, 48);
    g.lineTo(36, 52);
    g.closePath();
    g.moveTo(68, 46);
    g.lineTo(56, 48);
    g.lineTo(64, 52);
    g.closePath();
    g.fill();
  } else if (k === 'bear') {
    g.fillStyle = '#eef4f8';
    g.beginPath();
    g.arc(28, 30, 11, 0, TAU);
    g.arc(72, 30, 11, 0, TAU);
    g.fill();
    ell(g, 50, 56, 32, 30, '#eef4f8');
    ell(g, 50, 68, 15, 11, '#c9d6e0');
    ell(g, 50, 63, 6, 4, '#1d2a36');
    g.beginPath();
    g.arc(38, 48, 3.4, 0, TAU);
    g.arc(62, 48, 3.4, 0, TAU);
    g.fill();
    g.strokeStyle = '#1d2a36';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(44, 74);
    g.quadraticCurveTo(50, 78, 56, 74);
    g.stroke();
  } else {
    g.fillStyle = '#3a2a26';
    g.beginPath();
    g.moveTo(50, 10);
    g.quadraticCurveTo(84, 22, 80, 64);
    g.lineTo(20, 64);
    g.quadraticCurveTo(16, 22, 50, 10);
    g.fill();
    ell(g, 50, 50, 20, 18, '#120c0b');
    g.fillStyle = '#ff5a3a';
    g.beginPath();
    g.arc(42, 50, 3.4, 0, TAU);
    g.arc(58, 50, 3.4, 0, TAU);
    g.fill();
    g.fillStyle = '#6b4a30';
    g.fillRect(18, 64, 64, 26);
    g.fillStyle = '#a8483a';
    g.fillRect(18, 72, 64, 6);
    g.strokeStyle = '#c3ccd6';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(80, 92);
    g.lineTo(92, 34);
    g.stroke();
  }
  g.restore();
}

const beastIcons = new Map<string, HTMLCanvasElement>();
/** Cached 96 px beast portrait canvas. */
export function beastIconCanvas(k: string): HTMLCanvasElement {
  let c = beastIcons.get(k);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 96;
    beastIcon(c, k);
    beastIcons.set(k, c);
  }
  return c;
}

export const BEAST_BOUNDS: Bounds = { x: -32, y: -44, w: 64, h: 60 };
/** Prototype `drawBeastCamp`: clipped portrait with a threat-coloured ring. */
export function paintBeastCamp(g: CanvasRenderingContext2D, t: string, ring: string): void {
  ell(g, 0, 6, 30, 9, 'rgba(30,50,70,.28)');
  const r = 22;
  g.save();
  g.beginPath();
  g.arc(0, -18, r, 0, TAU);
  g.clip();
  g.drawImage(beastIconCanvas(t), -r, -18 - r, r * 2, r * 2);
  g.restore();
  g.strokeStyle = ring;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, -18, r, 0, TAU);
  g.stroke();
}

export const CITY_BOUNDS: Bounds = { x: -50, y: -62, w: 100, h: 86 };
/** Prototype `drawRival` (static part): a walled town with a banner. */
export function paintCity(g: CanvasRenderingContext2D, col: string, shield: boolean): void {
  ell(g, 0, 8, 46, 14, 'rgba(30,50,70,.3)');
  ell(g, 0, 0, 40, 15, '#8a99a8');
  ell(g, 0, -6, 40, 15, '#a9b6c3');
  ell(g, 0, -6, 32, 11, '#d9e3eb');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const x = Math.cos(a) * 38;
    const y = -6 + Math.sin(a) * 14;
    g.fillStyle = '#7d8b99';
    g.fillRect(x - 4, y - 12, 8, 12);
    g.fillStyle = '#eef4f8';
    g.fillRect(x - 4, y - 14, 8, 3);
  }
  g.fillStyle = '#5f6d7b';
  rr(g, -13, -34, 26, 26, 4);
  g.fill();
  g.fillStyle = '#3a2a22';
  rr(g, -6, -20, 12, 12, 3);
  g.fill();
  ell(g, 0, -14, 4, 4, 'rgba(255,180,70,.9)');
  g.strokeStyle = '#4a3220';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(10, -34);
  g.lineTo(10, -58);
  g.stroke();
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(10, -58);
  g.quadraticCurveTo(20, -55, 30, -56);
  g.lineTo(30, -46);
  g.quadraticCurveTo(20, -45, 10, -48);
  g.closePath();
  g.fill();
  if (shield) {
    g.fillStyle = 'rgba(120,210,255,.18)';
    g.strokeStyle = 'rgba(170,230,255,.75)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(0, -14, 46, 40, 0, Math.PI, 0);
    g.lineTo(46, -6);
    g.ellipse(0, -6, 46, 14, 0, 0, Math.PI);
    g.closePath();
    g.fill();
    g.stroke();
  }
}

export const TITAN_BOUNDS: Bounds = { x: -66, y: -124, w: 132, h: 152 };
/** Prototype `drawTitan` body (it bobs; the eyes glow in the animated layer). */
export function paintTitan(g: CanvasRenderingContext2D): void {
  ell(g, 0, 8, 64, 18, 'rgba(30,50,70,.3)');
  const gr = g.createLinearGradient(0, -120, 0, 0);
  gr.addColorStop(0, '#eaf8ff');
  gr.addColorStop(1, '#7fb8de');
  g.fillStyle = gr;
  g.beginPath();
  const pts = [
    [-34, 0],
    [-40, -60],
    [-58, -70],
    [-48, -96],
    [-22, -92],
    [-18, -118],
    [18, -118],
    [22, -92],
    [48, -96],
    [58, -70],
    [40, -60],
    [34, 0],
    [12, 0],
    [8, -26],
    [-8, -26],
    [-12, 0],
  ];
  pts.forEach(([x, y], i) => (i ? g.lineTo(x!, y!) : g.moveTo(x!, y!)));
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)';
  g.beginPath();
  g.moveTo(-18, -118);
  g.lineTo(0, -118);
  g.lineTo(-10, -60);
  g.lineTo(-30, -64);
  g.closePath();
  g.fill();
}

/** Titan HP bar under the boss. */
export const HPBAR_BOUNDS: Bounds = { x: -48, y: 12, w: 96, h: 13 };
export function paintHpBar(g: CanvasRenderingContext2D, pct: number): void {
  g.fillStyle = 'rgba(8,18,30,.8)';
  rr(g, -46, 14, 92, 9, 4);
  g.fill();
  g.fillStyle = '#8fe3ff';
  rr(g, -44, 16, Math.max(4, 88 * pct), 5, 3);
  g.fill();
}

export const HOME_BOUNDS: Bounds = { x: -72, y: -60, w: 144, h: 94 };
/** Prototype `drawHome` (static part; the flame, glow and smoke are animated). */
export function paintHome(g: CanvasRenderingContext2D): void {
  ell(g, 0, 10, 70, 22, 'rgba(30,50,70,.3)');
  ell(g, 0, 0, 62, 22, '#8a7a6a');
  ell(g, 0, -8, 62, 22, '#b8a48e');
  ell(g, 0, -8, 52, 17, '#e6d7c2');
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const px = Math.cos(a) * 60;
    const py = -8 + Math.sin(a) * 21;
    g.fillStyle = '#6b5a4a';
    g.fillRect(px - 5, py - 16, 10, 16);
    g.fillStyle = '#f4ead8';
    g.fillRect(px - 5, py - 18, 10, 3);
  }
  g.fillStyle = '#3a3f48';
  rr(g, -20, -52, 40, 40, 6);
  g.fill();
  g.fillStyle = '#ff8a3d';
  rr(g, -12, -40, 24, 22, 5);
  g.fill();
}

export const SITE_BOUNDS: Bounds = { x: -36, y: -48, w: 72, h: 60 };
/** Prototype `drawSite` (static part; the beacon pulses in the animated layer). */
export function paintSite(g: CanvasRenderingContext2D, done: boolean): void {
  ell(g, 0, 6, 34, 10, 'rgba(30,50,70,.3)');
  g.fillStyle = done ? '#6f8ba1' : '#2a3a4c';
  g.beginPath();
  g.moveTo(-18, 0);
  g.lineTo(-10, -34);
  g.lineTo(10, -34);
  g.lineTo(18, 0);
  g.closePath();
  g.fill();
  g.fillStyle = '#e8f2f8';
  g.beginPath();
  g.moveTo(-12, -28);
  g.lineTo(0, -46);
  g.lineTo(12, -28);
  g.closePath();
  g.fill();
}

/** The "!" / "?" over an open frontier site. */
export const GLYPH_BOUNDS: Bounds = { x: -10, y: -11, w: 20, h: 22 };
export function paintGlyph(g: CanvasRenderingContext2D, ch: string): void {
  g.fillStyle = '#ffd27a';
  g.font = `900 14px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, 0, 0);
}

export const DIG_BOUNDS: Bounds = { x: -24, y: -18, w: 48, h: 30 };
/** Prototype `drawDig` (static part; the glint is animated). */
export function paintDig(g: CanvasRenderingContext2D): void {
  ell(g, 0, 4, 22, 7, 'rgba(30,50,70,.22)');
  g.fillStyle = '#f4f9fd';
  g.beginPath();
  g.ellipse(0, -4, 20, 11, 0, Math.PI, 0);
  g.lineTo(20, 0);
  g.lineTo(-20, 0);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffd27a';
  g.beginPath();
  g.moveTo(-3, -12);
  g.lineTo(0, -16);
  g.lineTo(3, -12);
  g.lineTo(0, -8);
  g.closePath();
  g.fill();
}

/** Screen vignette (prototype map render): transparent centre, dark edges. */
export function paintVignette(c: HTMLCanvasElement): void {
  const g = c.getContext('2d');
  if (!g) return;
  const w = c.width;
  const h = c.height;
  const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(5,15,25,0)');
  vg.addColorStop(1, 'rgba(5,15,25,.5)');
  g.fillStyle = vg;
  g.fillRect(0, 0, w, h);
}

/** Warm glow around the home (prototype map render). */
export function paintHomeGlow(c: HTMLCanvasElement): void {
  const g = c.getContext('2d');
  if (!g) return;
  const s = c.width / 2;
  const wg = g.createRadialGradient(s, s, s * (20 / 260), s, s, s);
  wg.addColorStop(0, 'rgba(255,170,90,.55)');
  wg.addColorStop(0.5, 'rgba(190,150,110,.25)');
  wg.addColorStop(1, 'rgba(190,150,110,0)');
  g.fillStyle = wg;
  g.fillRect(0, 0, c.width, c.height);
}

// ------------------------------------------------------------------ story scene

const SKIES: [string, string][] = [
  ['#1b3a5c', '#6fa8d6'],
  ['#2a2440', '#a07a6a'],
  ['#0e2a3c', '#4f8fb0'],
  ['#0b1430', '#3a4a8a'],
  ['#0a1622', '#2f6f8a'],
];

/** Prototype `paintScene`: the illustration of story chapter `i`. */
export function paintScene(cv: HTMLCanvasElement, i: number): void {
  const g = cv.getContext('2d');
  if (!g) return;
  const w = cv.width;
  const h = cv.height;
  const sky = SKIES[i] ?? SKIES[0]!;
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, sky[0]);
  gr.addColorStop(1, sky[1]);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.8)';
  for (let k = 0; k < 40; k++) {
    g.globalAlpha = 0.3 + ((k * 37) % 10) / 14;
    g.beginPath();
    g.arc((k * 97) % w, (k * 53) % (h * 0.55), 1 + (k % 3) * 0.6, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(230,240,250,.9)';
  g.beginPath();
  g.moveTo(0, h * 0.78);
  for (let x = 0; x <= w; x += 40) g.lineTo(x, h * 0.74 + Math.sin(x * 0.02 + i) * 10);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.closePath();
  g.fill();
  // the prototype draws at 900 × 380; small canvases (icons) scale the silhouettes
  const k = Math.min(1, h / 380);
  g.fillStyle = '#0d1a26';
  const cx = w * 0.5;
  const gy = h * 0.76;
  g.save();
  g.translate(cx, gy);
  g.scale(k, k);
  if (i === 0) {
    g.fillRect(-16, -150, 32, 150);
    g.beginPath();
    g.moveTo(-24, -150);
    g.lineTo(24, -150);
    g.lineTo(14, -176);
    g.lineTo(-14, -176);
    g.closePath();
    g.fill();
    const bg = g.createLinearGradient(0, -168, w / k - cx / k, -220);
    bg.addColorStop(0, 'rgba(140,220,255,.75)');
    bg.addColorStop(1, 'rgba(140,220,255,0)');
    g.fillStyle = bg;
    g.beginPath();
    g.moveTo(0, -168);
    g.lineTo((w - cx) / k, -250);
    g.lineTo((w - cx) / k, -120);
    g.closePath();
    g.fill();
    g.fillStyle = '#bff0ff';
    g.beginPath();
    g.arc(0, -166, 7, 0, TAU);
    g.fill();
  } else if (i === 1) {
    g.beginPath();
    g.moveTo(-60, 0);
    g.lineTo(-20, -130);
    g.lineTo(20, -130);
    g.lineTo(60, 0);
    g.lineTo(48, 0);
    g.lineTo(12, -110);
    g.lineTo(-12, -110);
    g.lineTo(-48, 0);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(0, -138, 16, 0, TAU);
    g.fill();
    g.fillRect(-140, -50, 70, 50);
    g.fillRect(90, -70, 50, 70);
    g.fillStyle = '#ffb35c';
    g.fillRect(-128, -38, 10, 10);
  } else if (i === 2) {
    g.fillStyle = 'rgba(120,190,230,.55)';
    g.beginPath();
    g.ellipse(0, 30, (w * 0.42) / k, 40, 0, 0, TAU);
    g.fill();
    ell(g, 0, 34, 120, 18, 'rgba(10,30,50,.55)');
    ell(g, 30, 32, 8, 4, '#8fe3ff');
  } else if (i === 3) {
    g.beginPath();
    g.moveTo(-220, 0);
    g.lineTo(-40, -150);
    g.lineTo(60, -60);
    g.lineTo(220, 0);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(-40, -150, 26, Math.PI, 0);
    g.fill();
    g.strokeStyle = '#0d1a26';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(-40, -170);
    g.lineTo(0, -210);
    g.stroke();
  } else {
    g.fillRect(-150, -90, 300, 90);
    for (let n = 0; n < 5; n++) g.fillRect(-140 + n * 62, -140, 26, 60);
    const cg = g.createRadialGradient(0, -50, 4, 0, -50, 90);
    cg.addColorStop(0, 'rgba(170,240,255,.95)');
    cg.addColorStop(1, 'rgba(120,210,255,0)');
    g.fillStyle = cg;
    g.beginPath();
    g.arc(0, -50, 90, 0, TAU);
    g.fill();
  }
  g.restore();
  const vg = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,.45)');
  g.fillStyle = vg;
  g.fillRect(0, 0, w, h);
}
