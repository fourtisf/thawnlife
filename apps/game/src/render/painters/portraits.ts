/**
 * Portraits and DOM icon helpers (prototype chiefPortrait / heroPortrait / beastPortrait / iconCanvas /
 * sprCanvas / fillIcons). These paint into <canvas> elements that live in the DOM HUD.
 */
import { GAME_DATA, type HeroId } from '@thawline/content';
import { TAU, rr, type SpriteDef } from '../ctx';
import { petPortrait, skinPortrait } from './army';
import { troopPortrait } from './fighters';
import { skinPalette } from './skins';
import type { SpriteAtlas } from './sprites';
import { tierSprite, type Tier } from './tiers';

const isHeroId = (id: string): id is HeroId => Object.prototype.hasOwnProperty.call(GAME_DATA.heroes, id);

/** Prepare a 100×100 logical drawing space on `cv` (prototype portraits all do this). */
function begin(cv: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const g = cv.getContext('2d');
  if (!g) return null;
  g.clearRect(0, 0, cv.width, cv.height);
  g.save();
  g.scale(cv.width / 100, cv.height / 100);
  return g;
}

/** The player's Chief avatar in the current outfit. */
export function chiefPortrait(cv: HTMLCanvasElement, skinId?: string | null): void {
  const g = begin(cv);
  if (!g) return;
  const SK = skinPalette(skinId);
  const bg = g.createRadialGradient(50, 40, 5, 50, 50, 70);
  bg.addColorStop(0, '#3d6f94');
  bg.addColorStop(1, '#12263a');
  g.fillStyle = bg;
  g.fillRect(0, 0, 100, 100);
  g.fillStyle = SK.scarf;
  rr(g, 24, 78, 52, 30, 12);
  g.fill();
  g.fillStyle = SK.hood;
  g.beginPath();
  g.arc(50, 48, 30, 0, TAU);
  g.fill();
  g.fillStyle = '#f3ecdf';
  g.beginPath();
  g.arc(50, 52, 22, 0, TAU);
  g.fill();
  g.fillStyle = '#f1c9a5';
  g.beginPath();
  g.arc(50, 54, 17, 0, TAU);
  g.fill();
  g.fillStyle = '#2a1d1a';
  g.beginPath();
  g.arc(44, 53, 2.2, 0, TAU);
  g.arc(56, 53, 2.2, 0, TAU);
  g.fill();
  g.strokeStyle = '#8a5a40';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(50, 58, 5, 0.2, Math.PI - 0.2);
  g.stroke();
  g.fillStyle = 'rgba(255,120,120,.4)';
  g.beginPath();
  g.arc(40, 59, 3, 0, TAU);
  g.arc(60, 59, 3, 0, TAU);
  g.fill();
  g.restore();
}

/** A hero's card portrait. Unknown ids leave the canvas cleared. */
export function heroPortrait(cv: HTMLCanvasElement, id: string): void {
  if (!isHeroId(id)) {
    cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
    return;
  }
  const H_ = GAME_DATA.heroes[id];
  const g = begin(cv);
  if (!g) return;
  const bg = g.createRadialGradient(50, 30, 5, 50, 55, 75);
  bg.addColorStop(0, H_.col);
  bg.addColorStop(1, H_.col2);
  g.fillStyle = bg;
  g.fillRect(0, 0, 100, 100);
  g.globalAlpha = 0.25;
  g.fillStyle = '#fff';
  for (let k = 0; k < 12; k++) {
    g.beginPath();
    g.arc((k * 37) % 100, (k * 53) % 100, 1.4, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
  g.fillStyle = H_.col2;
  g.beginPath();
  g.moveTo(14, 100);
  g.quadraticCurveTo(18, 70, 50, 66);
  g.quadraticCurveTo(82, 70, 86, 100);
  g.closePath();
  g.fill();
  g.fillStyle = H_.col;
  g.beginPath();
  g.moveTo(30, 100);
  g.lineTo(38, 72);
  g.lineTo(50, 80);
  g.lineTo(62, 72);
  g.lineTo(70, 100);
  g.closePath();
  g.fill();
  g.fillStyle = H_.hair;
  g.beginPath();
  g.arc(50, 42, 22, Math.PI, 0);
  g.lineTo(74, 62);
  g.lineTo(26, 62);
  g.closePath();
  g.fill();
  g.fillStyle = '#f0c8a4';
  g.beginPath();
  g.ellipse(50, 48, 15, 18, 0, 0, TAU);
  g.fill();
  g.fillStyle = H_.hair;
  g.beginPath();
  g.moveTo(34, 40);
  g.quadraticCurveTo(50, 22, 68, 38);
  g.quadraticCurveTo(56, 34, 46, 40);
  g.closePath();
  g.fill();
  g.fillStyle = '#1d1416';
  g.beginPath();
  g.ellipse(44, 49, 2, 2.6, 0, 0, TAU);
  g.ellipse(56, 49, 2, 2.6, 0, 0, TAU);
  g.fill();
  g.strokeStyle = '#9a5a44';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(46, 58);
  g.quadraticCurveTo(50, 60, 54, 58);
  g.stroke();
  switch (id) {
    case 'bram':
      g.fillStyle = '#8a5a3a';
      g.beginPath();
      g.moveTo(35, 48);
      g.quadraticCurveTo(35, 72, 50, 74);
      g.quadraticCurveTo(65, 72, 65, 48);
      g.quadraticCurveTo(60, 58, 50, 59);
      g.quadraticCurveTo(40, 58, 35, 48);
      g.fill();
      g.strokeStyle = '#5a3a24';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(46, 61);
      g.lineTo(54, 61);
      g.stroke();
      g.fillStyle = '#9fb6cc';
      rr(g, 18, 72, 18, 22, 4);
      g.fill();
      break;
    case 'sera': {
      g.globalCompositeOperation = 'lighter';
      const f = g.createRadialGradient(78, 78, 0, 78, 78, 18);
      f.addColorStop(0, 'rgba(255,230,180,1)');
      f.addColorStop(0.5, 'rgba(255,120,40,.8)');
      f.addColorStop(1, 'rgba(255,60,10,0)');
      g.fillStyle = f;
      g.fillRect(58, 58, 40, 40);
      g.globalCompositeOperation = 'source-over';
      break;
    }
    case 'nika':
      g.strokeStyle = '#d9fff0';
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(82, 64, 20, -1.3, 1.3);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.7)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(86, 45);
      g.lineTo(86, 83);
      g.stroke();
      break;
    case 'oren':
      g.fillStyle = '#c27a42';
      rr(g, 32, 34, 36, 8, 3);
      g.fill();
      g.fillStyle = '#8fe3ff';
      g.beginPath();
      g.arc(42, 38, 3.6, 0, TAU);
      g.arc(58, 38, 3.6, 0, TAU);
      g.fill();
      break;
    case 'kaia':
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = 'rgba(220,200,255,.95)';
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(80, 40);
      g.lineTo(72, 58);
      g.lineTo(80, 58);
      g.lineTo(70, 80);
      g.stroke();
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#b48cff';
      g.beginPath();
      g.moveTo(34, 30);
      g.lineTo(40, 18);
      g.lineTo(44, 30);
      g.closePath();
      g.fill();
      break;
    case 'lyra':
      g.strokeStyle = '#ffe8b0';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(50, 24, 16, 4, 0, 0, TAU);
      g.stroke();
      g.fillStyle = 'rgba(255,240,200,.6)';
      g.beginPath();
      g.arc(80, 74, 7, 0, TAU);
      g.fill();
      break;
    case 'dax':
      g.fillStyle = '#c27a42';
      g.beginPath();
      g.moveTo(32, 36);
      g.quadraticCurveTo(50, 18, 68, 36);
      g.closePath();
      g.fill();
      g.fillStyle = '#7a8592';
      rr(g, 72, 60, 8, 30, 2);
      g.fill();
      rr(g, 66, 56, 20, 10, 2);
      g.fill();
      break;
  }
  g.restore();
}

export type BeastPortraitKind = 'wolf' | 'wraith' | 'titan' | string;

/** Enemy portrait used in reports and battle panels (`wraith`, `titan`, anything else = wolf). */
export function beastPortrait(cv: HTMLCanvasElement, kind: BeastPortraitKind): void {
  const g = begin(cv);
  if (!g) return;
  const bg = g.createRadialGradient(50, 40, 5, 50, 55, 75);
  bg.addColorStop(0, kind === 'wraith' ? '#6fa8d6' : '#4a5868');
  bg.addColorStop(1, '#0e1a28');
  g.fillStyle = bg;
  g.fillRect(0, 0, 100, 100);
  if (kind === 'wraith') {
    g.fillStyle = 'rgba(235,248,255,.95)';
    g.beginPath();
    g.moveTo(26, 90);
    g.quadraticCurveTo(20, 30, 50, 24);
    g.quadraticCurveTo(80, 30, 74, 90);
    g.lineTo(62, 78);
    g.lineTo(50, 92);
    g.lineTo(38, 78);
    g.closePath();
    g.fill();
    g.fillStyle = '#0b2236';
    g.beginPath();
    g.ellipse(41, 50, 5, 7, 0, 0, TAU);
    g.ellipse(59, 50, 5, 7, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#8fe3ff';
    g.beginPath();
    g.arc(41, 50, 2.2, 0, TAU);
    g.arc(59, 50, 2.2, 0, TAU);
    g.fill();
  } else if (kind === 'titan') {
    g.fillStyle = '#bfe3f6';
    rr(g, 22, 30, 56, 62, 10);
    g.fill();
    g.fillStyle = '#e8f6ff';
    rr(g, 30, 14, 40, 30, 8);
    g.fill();
    g.fillStyle = '#8fe3ff';
    g.fillRect(36, 26, 10, 5);
    g.fillRect(54, 26, 10, 5);
    g.fillStyle = 'rgba(110,180,230,.6)';
    g.beginPath();
    g.moveTo(22, 40);
    g.lineTo(12, 22);
    g.lineTo(30, 32);
    g.closePath();
    g.moveTo(78, 40);
    g.lineTo(88, 22);
    g.lineTo(70, 32);
    g.closePath();
    g.fill();
  } else {
    g.fillStyle = '#c3ccd6';
    g.beginPath();
    g.ellipse(50, 58, 28, 24, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(28, 44);
    g.lineTo(30, 16);
    g.lineTo(44, 36);
    g.closePath();
    g.moveTo(72, 44);
    g.lineTo(70, 16);
    g.lineTo(56, 36);
    g.closePath();
    g.fill();
    g.fillStyle = '#e8eef4';
    g.beginPath();
    g.ellipse(50, 72, 14, 10, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#1a1d22';
    g.beginPath();
    g.ellipse(50, 68, 4, 3, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#8fe3ff';
    g.beginPath();
    g.arc(40, 54, 3, 0, TAU);
    g.arc(60, 54, 3, 0, TAU);
    g.fill();
  }
  g.restore();
}

/** Blit a sprite centred and fitted into `cv` (`fill` = fraction of the canvas to use). */
function fitSprite(cv: HTMLCanvasElement, s: SpriteDef | undefined, fill: number): void {
  const g = cv.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, cv.width, cv.height);
  if (!s || !s.c.width || !s.c.height) return;
  const sc = Math.min(cv.width / s.c.width, cv.height / s.c.height) * fill;
  g.drawImage(
    s.c,
    (cv.width - s.c.width * sc) / 2,
    (cv.height - s.c.height * sc) / 2,
    s.c.width * sc,
    s.c.height * sc,
  );
}

/** Paint ICON[`type`] into a DOM canvas (prototype `iconCanvas`). */
export function iconCanvas(cv: HTMLCanvasElement, atlas: SpriteAtlas, type: string): void {
  fitSprite(cv, (atlas.ICON as Record<string, SpriteDef | undefined>)[type], 0.95);
}

/** Paint SPR[`name`] into a DOM canvas (prototype `sprCanvas`); multi-variant sprites use variant 0. */
/** `name`: a sprite key, or `key@tier` for a building's look at that tier. */
export function sprCanvas(cv: HTMLCanvasElement, atlas: SpriteAtlas, name: string): void {
  const [key = '', at] = name.split('@');
  const s = (atlas.SPR as Record<string, SpriteDef | readonly SpriteDef[] | undefined>)[key];
  let sp = Array.isArray(s) ? (s as readonly SpriteDef[])[0] : (s as SpriteDef | undefined);
  const tier = Math.max(0, Math.min(7, Math.floor(Number(at) || 0))) as Tier;
  if (sp && tier) sp = tierSprite(sp, tier, key === 'furnace');
  fitSprite(cv, sp, 0.92);
}

/**
 * Paint every not-yet-painted
 * `canvas[data-ic|data-hero|data-spr|data-beast|data-pet|data-skin|data-chief|data-troop]`
 * under `root`
 * (prototype `fillIcons`). Painted canvases are marked with `data-done` and skipped next time.
 */
export function fillIcons(root: ParentNode, atlas: SpriteAtlas): void {
  const each = (attr: string, paint: (c: HTMLCanvasElement, v: string) => void) => {
    root.querySelectorAll<HTMLCanvasElement>(`canvas[data-${attr}]`).forEach((c) => {
      const v = c.getAttribute(`data-${attr}`);
      if (v == null || c.dataset.done) return;
      paint(c, v);
      c.dataset.done = '1';
    });
  };
  each('ic', (c, v) => iconCanvas(c, atlas, v));
  each('hero', (c, v) => heroPortrait(c, v));
  each('spr', (c, v) => sprCanvas(c, atlas, v));
  each('beast', (c, v) => beastPortrait(c, v));
  each('pet', (c, v) => petPortrait(c, v));
  each('skin', (c, v) => skinPortrait(c, v));
  each('chief', (c, v) => chiefPortrait(c, v));
  each('troop', (c, v) => troopPortrait(c, v));
}
