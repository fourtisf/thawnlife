/**
 * The town wall's pieces (the Palisade's ring, drawn by `render/world/wall.ts`): sharpened logs
 * like the ones beside the gate, a rail between them, watchtowers and the posts of the side gates.
 * Painted in the gate sprite's units, so the wall scales with the gate. Each level grade adds to
 * the look: 0 plain logs, 1 a stone footing, 2 iron bands and watchtowers, 3 roofed towers.
 */
import { makeSprite } from '../ctx';
import type { SpriteDef } from '../ctx';
import { post, pyramidRoof, shade } from './kit';

type G = CanvasRenderingContext2D;

export const WALL_GRADES = 4;
/** Log heights (sprite units), one per variant. */
const HEIGHTS = [52, 56, 60] as const;
const LOG = '#86592f';

export interface WallSprites {
  /** [grade][variant] */
  logs: SpriteDef[][];
  /** A rail, 16 long and 5 thick, stretched between two logs. */
  rail: SpriteDef;
  /** [grade]: a gate post at the side gates. */
  gatePost: SpriteDef[];
  /** [grade]: a watchtower on the wall (grade 2 and up). */
  tower: SpriteDef[];
}

/** The wall's grade at a Palisade level. */
export const wallGrade = (lvl: number): number => (lvl >= 9 ? 3 : lvl >= 5 ? 2 : lvl >= 3 ? 1 : 0);

function tip(g: G, x: number, top: number, w: number): void {
  const h = w * 1.1;
  const gr = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  gr.addColorStop(0, '#e8c08a');
  gr.addColorStop(1, '#8a5a30');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(x - w / 2, top);
  g.lineTo(x, top - h);
  g.lineTo(x + w / 2, top);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(x - w * 0.34, top - h * 0.33);
  g.lineTo(x, top - h * 0.95);
  g.lineTo(x + w * 0.22, top - h * 0.53);
  g.quadraticCurveTo(x, top - h * 0.42, x - w * 0.34, top - h * 0.33);
  g.fill();
}

function footing(g: G, cx: number, b: number, w: number, h: number): void {
  const gr = g.createLinearGradient(0, b - h, 0, b);
  gr.addColorStop(0, '#b6bec8');
  gr.addColorStop(1, '#6c7480');
  g.fillStyle = gr;
  g.beginPath();
  g.roundRect(cx - w / 2, b - h, w, h, 3);
  g.fill();
  g.fillStyle = 'rgba(40,46,56,0.55)';
  g.fillRect(cx - w / 2, b - h * 0.48, w, 1);
  g.fillRect(cx - 1, b - h, 1, h * 0.48);
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.fillRect(cx - w / 2 + 1, b - h, w - 2, 1.6);
}

function band(g: G, x: number, y: number, w: number): void {
  const ib = g.createLinearGradient(0, y - 1.6, 0, y + 1.6);
  ib.addColorStop(0, '#c8d0d8');
  ib.addColorStop(1, '#58626c');
  g.fillStyle = ib;
  g.fillRect(x - w / 2 - 0.5, y - 1.6, w + 1, 3.2);
  g.fillStyle = '#2f363e';
  g.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
}

function logSprite(grade: number, hgt: number): SpriteDef {
  const W = 18;
  const B = 92;
  return makeSprite(W, B + 4, W / 2, B, (g) => {
    const cx = W / 2;
    const foot = grade >= 1 ? 10 : 0;
    post(g, cx, B - foot, B - hgt, 10, LOG);
    // a darker seam down the log's right side
    g.fillStyle = 'rgba(40,24,12,0.35)';
    g.fillRect(cx + 3, B - hgt, 1, hgt - foot);
    if (grade >= 2) {
      band(g, cx, B - hgt + 12, 10);
      band(g, cx, B - foot - 10, 10);
    }
    tip(g, cx, B - hgt, 10);
    if (grade >= 1) footing(g, cx, B + 1, 16, 12);
  });
}

function railSprite(): SpriteDef {
  return makeSprite(16, 5, 0, 2.5, (g) => {
    g.fillStyle = shade('#4a2f1c', -0.1);
    g.fillRect(0, 0, 16, 5);
    g.fillStyle = shade('#4a2f1c', 0.25);
    g.fillRect(0, 0.6, 16, 1.4);
  });
}

function gatePostSprite(grade: number): SpriteDef {
  const W = 30;
  const B = 112;
  return makeSprite(W, B + 4, W / 2, B, (g) => {
    const cx = W / 2;
    const foot = grade >= 1 ? 14 : 0;
    post(g, cx, B - foot, B - 84, 16, '#7a5232');
    if (grade >= 2) for (const y of [B - 70, B - foot - 12]) band(g, cx, y, 16);
    // a flat cap with snow and a torch bracket on the inner side
    g.fillStyle = '#4a2f1c';
    g.fillRect(cx - 10, B - 90, 20, 6);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(cx, B - 90, 10, 3, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#3a2618';
    g.fillRect(cx - 2, B - 66, 4, 10);
    g.fillStyle = '#2a1a10';
    g.fillRect(cx - 4, B - 70, 8, 5);
    if (grade >= 1) footing(g, cx, B + 1, 26, 16);
  });
}

function towerSprite(grade: number): SpriteDef {
  const W = 76;
  const B = 168;
  return makeSprite(W, B + 6, W / 2, B, (g) => {
    const cx = W / 2;
    // stone base, four log legs with cross braces, a deck with a log railing
    if (grade >= 2) footing(g, cx, B + 1, 46, 18);
    const top = B - 104;
    for (const x of [cx - 17, cx + 17]) post(g, x, B - 14, top, 9, '#6e4a2c');
    for (const x of [cx - 9, cx + 9]) post(g, x, B - 18, top - 4, 7, '#5a3c24');
    g.strokeStyle = '#4a2f1c';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx - 17, B - 20);
    g.lineTo(cx + 17, top + 18);
    g.moveTo(cx + 17, B - 20);
    g.lineTo(cx - 17, top + 18);
    g.stroke();
    // the deck
    const dk = g.createLinearGradient(0, top - 8, 0, top + 4);
    dk.addColorStop(0, '#a87a4c');
    dk.addColorStop(1, '#5a3c24');
    g.fillStyle = dk;
    g.fillRect(cx - 26, top - 4, 52, 8);
    // railing logs with snowy tips
    for (let k = 0; k < 6; k++) {
      const x = cx - 23 + k * 9.2;
      post(g, x, top - 4, top - 24, 6, '#86592f');
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(x, top - 24, 3.4, 1.6, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#4a2f1c';
    g.fillRect(cx - 26, top - 18, 52, 3);
    if (grade >= 3) {
      // corner poles and a red pyramid roof
      for (const x of [cx - 24, cx + 24]) post(g, x, top - 4, top - 44, 4, '#5a3c24');
      pyramidRoof(g, cx - 32, cx + 32, top - 42, top - 82, 10, '#b8432c');
    } else {
      // a brazier on the deck
      g.fillStyle = '#2a2d33';
      g.beginPath();
      g.moveTo(cx - 8, top - 6);
      g.lineTo(cx + 8, top - 6);
      g.lineTo(cx + 5, top - 16);
      g.lineTo(cx - 5, top - 16);
      g.closePath();
      g.fill();
    }
  });
}

let cache: WallSprites | null = null;

/** Painted once, on first use. */
export function wallSprites(): WallSprites {
  if (cache) return cache;
  const logs: SpriteDef[][] = [];
  const gatePost: SpriteDef[] = [];
  const tower: SpriteDef[] = [];
  for (let gr = 0; gr < WALL_GRADES; gr++) {
    logs.push(HEIGHTS.map((h) => logSprite(gr, h)));
    gatePost.push(gatePostSprite(gr));
    tower.push(towerSprite(gr));
  }
  cache = { logs, rail: railSprite(), gatePost, tower };
  return cache;
}
