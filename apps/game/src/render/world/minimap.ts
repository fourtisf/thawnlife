/**
 * HUD minimap: a small painted map of the valley, drawn onto the HUD's 2D canvas. Snow with a soft
 * sheen and rocks (kept until the size changes), the forest, frozen deep-snow zones (icier the
 * colder), the thawed ground around the Furnace as warm earth with a wet rim (smoothed from the
 * per-cell heat mask so it has no pixel steps, kept until the mask changes), buildings and plots,
 * coal, chests, survivors frozen in ice, wolf dens, raiders, heaters, the Frost Colossus, the
 * Furnace, workers and the Chief, and the frame of what is on screen.
 */
import { H, HX, HY, W, wallPath, type WallPoint } from '@thawline/shared';
import { TAU } from '../ctx';

/** The town wall's line, sampled once. */
let wallLine: WallPoint[] | null = null;

type P = { x: number; y: number };

export interface MinimapState {
  deeps: readonly (P & { r: number; need: number; done: boolean })[];
  ices: readonly (P & { done: boolean })[];
  dens: readonly P[];
  enemies: readonly (P & { raid: boolean })[];
  pylons: readonly (P & { built: boolean })[];
  player: P;
  /** The Frost Colossus while it is live (M5). */
  colossus?: P | null;
  /** Visible world rect. */
  view: { x: number; y: number; w: number; h: number };
  trees?: readonly (P & { logs: number; stumpT: number })[];
  rocks?: readonly (P & { s: number })[];
  coals?: readonly (P & { found: boolean; coal: number })[];
  chests?: readonly (P & { found: boolean; opened: boolean })[];
  /** Town buildings and plots (the Furnace is drawn on its own). */
  buildings?: readonly (P & { built: boolean; kind: string; fw: number; fh: number })[];
  workers?: readonly P[];
  /** Seconds, for the pulsing markers (0 = still). */
  time?: number;
}

type G = CanvasRenderingContext2D;

const make = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** Snow, sheen and rocks for a canvas size. */
let base: HTMLCanvasElement | null = null;
let baseKey = '';
/** The warm ground for a mask version and size. */
let warm: HTMLCanvasElement | null = null;
let warmKey = '';
let warmSize = '';
let warmAt = -Infinity;
/** The thawed ground is repainted at most this often while it keeps changing (a blizzard). */
const WARM_EVERY_MS = 1000;
/** Scratch canvases for smoothing the mask (downsample, then upsample). */
let small: HTMLCanvasElement | null = null;
let tiny: HTMLCanvasElement | null = null;

function circle(g: G, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
}

function roundRect(g: G, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

/** A tiny deterministic random, so the snow speckles stay put. */
function rnd(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function paintBase(
  w: number,
  h: number,
  sx: number,
  sy: number,
  rocks: MinimapState['rocks'],
): HTMLCanvasElement {
  const c = make(w, h);
  const g = c.getContext('2d')!;
  // fresh snow, a touch bluer away from the light
  const sn = g.createLinearGradient(0, 0, w, h);
  sn.addColorStop(0, '#f3f8fc');
  sn.addColorStop(0.55, '#e2edf6');
  sn.addColorStop(1, '#cbdcea');
  g.fillStyle = sn;
  g.fillRect(0, 0, w, h);
  // drifts: soft brighter ovals and faint blue hollows
  const r = rnd(9157);
  for (let k = 0; k < 26; k++) {
    const x = r() * w;
    const y = r() * h;
    const rr = 10 + r() * 26;
    const light = k % 3 !== 0;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, light ? 'rgba(255,255,255,0.55)' : 'rgba(150,185,215,0.22)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  g.fillStyle = 'rgba(140,175,205,0.35)';
  for (let k = 0; k < 140; k++) {
    circle(g, r() * w, r() * h, 0.4 + r() * 0.5);
    g.fill();
  }
  // rocks poking out of the snow
  for (const o of rocks ?? []) {
    const x = o.x * sx;
    const y = o.y * sy;
    const s = Math.max(1.6, 2.4 * (o.s || 1));
    g.fillStyle = 'rgba(40,60,80,0.18)';
    g.beginPath();
    g.ellipse(x + 0.6, y + s * 0.5, s * 1.1, s * 0.5, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#8a98a8';
    g.beginPath();
    g.ellipse(x, y, s, s * 0.75, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(x - s * 0.15, y - s * 0.35, s * 0.7, s * 0.35, 0, 0, TAU);
    g.fill();
  }
  return c;
}

/**
 * The thawed ground: the heat mask smoothed by drawing it small and back up again (no pixel
 * steps, and no reliance on canvas filters), tinted warm earth with a darker wet rim.
 */
function paintWarm(w: number, h: number, sx: number, sy: number, mask: HTMLCanvasElement): HTMLCanvasElement {
  const c = make(w, h);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  const soft = (div: number, scratch: HTMLCanvasElement | null): HTMLCanvasElement => {
    const sw = Math.max(8, Math.ceil(w / div));
    const sh = Math.max(6, Math.ceil(h / div));
    const s = scratch && scratch.width === sw && scratch.height === sh ? scratch : make(sw, sh);
    const sg = s.getContext('2d')!;
    sg.imageSmoothingEnabled = true;
    sg.imageSmoothingQuality = 'high';
    sg.clearRect(0, 0, sw, sh);
    sg.drawImage(mask, 0, 0, sw, sh);
    return s;
  };
  // the wet rim: a wider, blurrier copy in dark earth
  tiny = soft(6, tiny);
  const rimC = make(w, h);
  const rg = rimC.getContext('2d')!;
  rg.imageSmoothingEnabled = true;
  rg.imageSmoothingQuality = 'high';
  rg.drawImage(tiny, -2, -2, w + 4, h + 4);
  rg.globalCompositeOperation = 'source-in';
  rg.fillStyle = 'rgba(96,70,50,0.55)';
  rg.fillRect(0, 0, w, h);
  g.drawImage(rimC, 0, 0);
  // the ground itself, lighter and warmer toward the Furnace
  small = soft(3, small);
  const groundC = make(w, h);
  const gg = groundC.getContext('2d')!;
  gg.imageSmoothingEnabled = true;
  gg.imageSmoothingQuality = 'high';
  // twice: the soft edge firms up a little
  gg.drawImage(small, 0, 0, w, h);
  gg.drawImage(small, 0, 0, w, h);
  gg.globalCompositeOperation = 'source-in';
  const fx = HX * sx;
  const fy = HY * sy;
  const earth = gg.createRadialGradient(fx, fy, 0, fx, fy, Math.max(w, h) * 0.55);
  earth.addColorStop(0, '#d6a876');
  earth.addColorStop(0.35, '#b98a5e');
  earth.addColorStop(1, '#8c6444');
  gg.fillStyle = earth;
  gg.fillRect(0, 0, w, h);
  // a little texture: darker tufts of bare ground
  gg.globalCompositeOperation = 'source-atop';
  const r = rnd(4211);
  gg.fillStyle = 'rgba(90,60,40,0.22)';
  for (let k = 0; k < 90; k++) {
    gg.beginPath();
    gg.ellipse(r() * w, r() * h, 1 + r() * 2.2, 0.6 + r() * 1, r() * 3, 0, TAU);
    gg.fill();
  }
  gg.fillStyle = 'rgba(255,230,190,0.25)';
  for (let k = 0; k < 60; k++) {
    circle(gg, r() * w, r() * h, 0.5 + r() * 0.7);
    gg.fill();
  }
  g.drawImage(groundC, 0, 0);
  return c;
}

function tree(g: G, x: number, y: number, s: number): void {
  g.fillStyle = 'rgba(30,50,60,0.2)';
  g.beginPath();
  g.ellipse(x + 0.8, y + s * 0.9, s * 0.9, s * 0.4, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#2f6a52';
  g.beginPath();
  g.moveTo(x, y - s * 1.5);
  g.lineTo(x + s, y + s * 0.7);
  g.lineTo(x - s, y + s * 0.7);
  g.closePath();
  g.fill();
  g.fillStyle = '#4f9474';
  g.beginPath();
  g.moveTo(x, y - s * 1.5);
  g.lineTo(x - s * 0.15, y + s * 0.5);
  g.lineTo(x - s * 0.95, y + s * 0.6);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath();
  g.moveTo(x, y - s * 1.5);
  g.lineTo(x + s * 0.35, y - s * 0.75);
  g.lineTo(x - s * 0.35, y - s * 0.75);
  g.closePath();
  g.fill();
}

function snowflake(g: G, x: number, y: number, r: number, col: string): void {
  g.strokeStyle = col;
  g.lineWidth = Math.max(0.8, r * 0.22);
  g.lineCap = 'round';
  g.beginPath();
  for (let a = 0; a < 3; a++) {
    const ang = (a * Math.PI) / 3 + Math.PI / 6;
    g.moveTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r);
    g.lineTo(x - Math.cos(ang) * r, y - Math.sin(ang) * r);
  }
  g.stroke();
}

function glow(g: G, x: number, y: number, r: number, col: string): void {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, col);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

export function drawMinimap(
  cv: HTMLCanvasElement,
  mask: HTMLCanvasElement,
  version: number,
  s: MinimapState,
): void {
  const g = cv.getContext('2d');
  if (!g) return;
  const w = cv.width;
  const h = cv.height;
  const sx = w / W;
  const sy = h / H;
  const k = Math.min(w / 312, h / 234) || 1;
  const time = s.time ?? 0;
  const pulse = time ? 0.5 + 0.5 * Math.sin(time * 4) : 0.5;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.imageSmoothingEnabled = true;

  const bk = `${w}x${h}:${s.rocks?.length ?? 0}`;
  if (!base || baseKey !== bk) {
    base = paintBase(w, h, sx, sy, s.rocks);
    baseKey = bk;
  }
  g.drawImage(base, 0, 0);

  // frozen deep-snow zones: icy pools, bluer the more heat they need
  for (const d of s.deeps) {
    if (d.done) continue;
    const x = d.x * sx;
    const y = d.y * sy;
    const r = Math.max(4, d.r * sx);
    const cold = d.need >= 7;
    const ice = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
    ice.addColorStop(0, cold ? '#bfe0f6' : '#e4f4fd');
    ice.addColorStop(0.65, cold ? '#6fa6d6' : '#9fd0ee');
    ice.addColorStop(1, cold ? '#3f78b0' : '#6eaad8');
    circle(g, x, y, r);
    g.fillStyle = ice;
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.2 * k;
    g.stroke();
    g.strokeStyle = 'rgba(30,70,110,0.35)';
    g.lineWidth = 0.8 * k;
    circle(g, x, y, r + 0.9 * k);
    g.stroke();
    if (r > 7 * k) snowflake(g, x, y, Math.min(r * 0.42, 6 * k), 'rgba(255,255,255,0.9)');
  }

  // the thawed ground
  const wk = `${version}:${w}x${h}`;
  const size = `${w}x${h}`;
  const at = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!warm || warmSize !== size || (warmKey !== wk && at - warmAt >= WARM_EVERY_MS)) {
    warm = paintWarm(w, h, sx, sy, mask);
    warmKey = wk;
    warmSize = size;
    warmAt = at;
  }
  g.drawImage(warm, 0, 0);

  // the forest (a stump is just a dot)
  const ts = 3.1 * k;
  for (const t of s.trees ?? []) {
    const x = t.x * sx;
    const y = t.y * sy;
    if (t.logs > 0 && t.stumpT <= 0) tree(g, x, y, ts);
    else {
      g.fillStyle = '#8a6444';
      circle(g, x, y + ts * 0.3, ts * 0.45);
      g.fill();
    }
  }

  // coal deposits found so far
  for (const o of s.coals ?? []) {
    if (!o.found || o.coal <= 0) continue;
    const x = o.x * sx;
    const y = o.y * sy;
    g.fillStyle = '#2a2a33';
    g.beginPath();
    g.moveTo(x - 2.6 * k, y + 1.6 * k);
    g.lineTo(x - 1.4 * k, y - 1.8 * k);
    g.lineTo(x + 1.6 * k, y - 2 * k);
    g.lineTo(x + 2.8 * k, y + 1.4 * k);
    g.closePath();
    g.fill();
    g.fillStyle = '#ff9a4a';
    circle(g, x + 0.3 * k, y - 0.1 * k, 0.8 * k);
    g.fill();
  }

  // the town wall, once the Palisade stands
  if (s.buildings?.some((b) => b.kind === 'palisade' && b.built)) {
    const path = (wallLine ??= wallPath(36));
    g.beginPath();
    path.forEach((q, i) => (i ? g.lineTo(q.x * sx, q.y * sy) : g.moveTo(q.x * sx, q.y * sy)));
    g.closePath();
    g.strokeStyle = 'rgba(58,36,20,0.85)';
    g.lineWidth = 2.2 * k;
    g.stroke();
    g.strokeStyle = 'rgba(214,160,104,0.9)';
    g.lineWidth = 1 * k;
    g.stroke();
  }

  // buildings: little roofs; an empty plot is a dashed outline
  for (const b of s.buildings ?? []) {
    if (b.kind === 'furnace' || b.kind === 'pylon') continue;
    const bw = Math.max(5 * k, Math.min(12 * k, b.fw * sx));
    const bh = bw * 0.8;
    const x = b.x * sx - bw / 2;
    const y = b.y * sy - bh;
    if (!b.built) {
      g.setLineDash([1.6 * k, 1.4 * k]);
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = 1 * k;
      roundRect(g, x, y, bw, bh, 1.5 * k);
      g.stroke();
      g.setLineDash([]);
      continue;
    }
    g.fillStyle = 'rgba(40,25,15,0.25)';
    roundRect(g, x + 0.8 * k, y + 1 * k, bw, bh, 1.6 * k);
    g.fill();
    g.fillStyle = '#b07a4a';
    roundRect(g, x, y + bh * 0.35, bw, bh * 0.65, 1.2 * k);
    g.fill();
    g.fillStyle = '#e8eef4';
    g.beginPath();
    g.moveTo(x - 0.6 * k, y + bh * 0.42);
    g.lineTo(x + bw / 2, y);
    g.lineTo(x + bw + 0.6 * k, y + bh * 0.42);
    g.closePath();
    g.fill();
    g.strokeStyle = '#4a2e1c';
    g.lineWidth = 0.9 * k;
    g.stroke();
  }

  // chests waiting to be opened
  for (const o of s.chests ?? []) {
    if (!o.found || o.opened) continue;
    const x = o.x * sx;
    const y = o.y * sy;
    glow(g, x, y, 5 * k, `rgba(255,215,90,${0.35 + 0.35 * pulse})`);
    g.fillStyle = '#ffcf4a';
    roundRect(g, x - 2 * k, y - 1.6 * k, 4 * k, 3.2 * k, 0.8 * k);
    g.fill();
    g.strokeStyle = '#8a5a10';
    g.lineWidth = 0.8 * k;
    g.stroke();
  }

  // survivors frozen in ice: crystals with a beckoning glint
  for (const o of s.ices) {
    if (o.done) continue;
    const x = o.x * sx;
    const y = o.y * sy;
    glow(g, x, y, (4 + 2 * pulse) * k, 'rgba(120,220,255,0.55)');
    g.beginPath();
    g.moveTo(x, y - 3.4 * k);
    g.lineTo(x + 2.4 * k, y);
    g.lineTo(x, y + 3.4 * k);
    g.lineTo(x - 2.4 * k, y);
    g.closePath();
    g.fillStyle = '#7fdcff';
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1 * k;
    g.stroke();
  }

  // wolf dens
  for (const d of s.dens) {
    const x = d.x * sx;
    const y = d.y * sy;
    circle(g, x, y, 3.6 * k);
    g.fillStyle = '#3a2f36';
    g.fill();
    g.strokeStyle = '#ff6a5a';
    g.lineWidth = 1.3 * k;
    g.stroke();
    g.fillStyle = '#ffb0a6';
    for (const [dx, dy] of [
      [-1.1, -0.9],
      [0, -1.4],
      [1.1, -0.9],
    ] as const) {
      circle(g, x + dx * k, y + dy * k, 0.5 * k);
      g.fill();
    }
    circle(g, x, y + 0.7 * k, 1 * k);
    g.fill();
  }

  // heaters
  for (const b of s.pylons) {
    if (!b.built) continue;
    const x = b.x * sx;
    const y = b.y * sy;
    glow(g, x, y, 7 * k, 'rgba(255,150,60,0.45)');
    g.fillStyle = '#ffa155';
    roundRect(g, x - 2.4 * k, y - 2.4 * k, 4.8 * k, 4.8 * k, 1.2 * k);
    g.fill();
    g.strokeStyle = '#7a3a10';
    g.lineWidth = 0.8 * k;
    g.stroke();
  }

  // the Furnace: a glowing hearth with a flame
  const fx = HX * sx;
  const fy = HY * sy;
  glow(g, fx, fy, (16 + 3 * pulse) * k, 'rgba(255,140,50,0.55)');
  circle(g, fx, fy, 6 * k);
  g.fillStyle = '#4a3a34';
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.2 * k;
  g.stroke();
  g.fillStyle = '#ff7a2c';
  g.beginPath();
  g.moveTo(fx, fy - 4.2 * k);
  g.quadraticCurveTo(fx + 3.4 * k, fy - 0.2 * k, fx + 2.2 * k, fy + 2.2 * k);
  g.quadraticCurveTo(fx, fy + 3.8 * k, fx - 2.2 * k, fy + 2.2 * k);
  g.quadraticCurveTo(fx - 3.4 * k, fy - 0.2 * k, fx, fy - 4.2 * k);
  g.fill();
  g.fillStyle = '#ffe08a';
  circle(g, fx, fy + 1 * k, 1.3 * k);
  g.fill();

  // workers about their jobs
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.strokeStyle = 'rgba(40,60,80,0.6)';
  g.lineWidth = 0.6 * k;
  for (const o of s.workers ?? []) {
    circle(g, o.x * sx, o.y * sy, 1.2 * k);
    g.fill();
    g.stroke();
  }

  // raiders, pulsing red
  for (const e of s.enemies) {
    if (!e.raid) continue;
    const x = e.x * sx;
    const y = e.y * sy;
    glow(g, x, y, (4 + 3 * pulse) * k, 'rgba(255,70,90,0.6)');
    circle(g, x, y, 2 * k);
    g.fillStyle = '#ff4a62';
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 0.8 * k;
    g.stroke();
  }

  if (s.colossus) {
    const x = s.colossus.x * sx;
    const y = s.colossus.y * sy;
    glow(g, x, y, 12 * k, 'rgba(120,200,255,0.6)');
    circle(g, x, y, 6 * k);
    g.fillStyle = '#ffffff';
    g.fill();
    g.strokeStyle = '#2a9fd6';
    g.lineWidth = 2 * k;
    g.stroke();
  }

  // the Chief: a bright marker with a ring that breathes
  const px = s.player.x * sx;
  const py = s.player.y * sy;
  g.strokeStyle = `rgba(255,255,255,${0.35 + 0.4 * (1 - pulse)})`;
  g.lineWidth = 1.2 * k;
  circle(g, px, py, (5 + 3 * pulse) * k);
  g.stroke();
  circle(g, px, py, 3.6 * k);
  g.fillStyle = '#ffffff';
  g.fill();
  g.strokeStyle = '#ff7a2c';
  g.lineWidth = 1.8 * k;
  g.stroke();

  // what is on screen
  const v = s.view;
  const vx = v.x * sx;
  const vy = v.y * sy;
  const vw = v.w * sx;
  const vh = v.h * sy;
  roundRect(g, vx, vy, vw, vh, 4 * k);
  g.fillStyle = 'rgba(255,255,255,0.08)';
  g.fill();
  g.strokeStyle = 'rgba(10,30,50,0.4)';
  g.lineWidth = 3 * k;
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 1.3 * k;
  g.stroke();

  // a soft inner shadow at the edges
  const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
  vg.addColorStop(0, 'rgba(20,40,60,0)');
  vg.addColorStop(1, 'rgba(20,40,60,0.28)');
  g.fillStyle = vg;
  g.fillRect(0, 0, w, h);
}
