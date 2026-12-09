/**
 * Portraits and DOM icon helpers (prototype chiefPortrait / heroPortrait / beastPortrait / iconCanvas /
 * sprCanvas / fillIcons). These paint into <canvas> elements that live in the DOM HUD.
 */
import { GAME_DATA, type HeroId } from '@thawline/content';
import { TAU, rr, type SpriteDef } from '../ctx';
import { petPortrait, skinPortrait } from './army';
import { drawWyrm, troopPortrait } from './fighters';
import { paintHeroBust, paintSurvivorBust } from './hero-art';
import { animatePortrait, stillPortrait } from './portrait-anim';
import { drawSkinFront } from './skin-art';
import { skinPalette } from './skins';
import { squadScene } from './squad-scene';
import type { SpriteAtlas } from './sprites';
import { tierSprite, type Tier } from './tiers';
import { compoundSprite } from './compound';
import { ascendSprite } from './ascend';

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
  // the outfit's crown, ears, tiara or helm (no particles at this size)
  g.save();
  g.translate(50, 48);
  drawSkinFront(g, SK.id, {
    R: 30,
    t: 0,
    hi: true,
    fx: false,
    eyes: [
      [-6, 5],
      [6, 5],
    ],
  });
  g.restore();
  g.restore();
}

/**
 * A hero's card portrait (a shaded cartoon bust, see `hero-art.ts`), alive with its idle loop
 * (`portrait-anim.ts`); a canvas marked `data-still` (a hero not owned yet) keeps the still pose.
 * Unknown ids leave the canvas cleared.
 */
export function heroPortrait(cv: HTMLCanvasElement, id: string): void {
  if (!isHeroId(id)) {
    stillPortrait(cv);
    cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
    return;
  }
  const paint = (t: number): void => {
    const g = begin(cv);
    if (!g) return;
    paintHeroBust(g, id, t);
    g.restore();
  };
  if (cv.hasAttribute('data-still')) stillPortrait(cv, paint);
  else animatePortrait(cv, paint);
}

/** The `data-surv` value for a survivor: name, city colour, trait and `1` when sick. */
export const survivorKey = (w: { name: string; col: string; trait: string; sick?: unknown }): string =>
  [w.name, w.col, w.trait, w.sick ? '1' : '0'].map((v) => String(v).replace(/\|/g, '')).join('|');

/** A survivor's round avatar (see `paintSurvivorBust`), idling like the heroes. */
export function survivorPortrait(cv: HTMLCanvasElement, key: string): void {
  const [name = '?', col = '', trait = '', sick = '0'] = key.split('|');
  const paint = (t: number): void => {
    const g = begin(cv);
    if (!g) return;
    paintSurvivorBust(g, { name, col, trait, sick: sick === '1' }, t);
    g.restore();
  };
  if (cv.hasAttribute('data-still')) stillPortrait(cv, paint);
  else animatePortrait(cv, paint);
}

export type BeastPortraitKind = 'wolf' | 'wraith' | 'titan' | 'wyrm' | string;

/** Enemy portrait used in reports and battle panels (`wraith`, `titan`, `wyrm`, anything else = wolf). */
export function beastPortrait(cv: HTMLCanvasElement, kind: BeastPortraitKind): void {
  const g = begin(cv);
  if (!g) return;
  const bg = g.createRadialGradient(50, 40, 5, 50, 55, 75);
  bg.addColorStop(0, kind === 'wraith' ? '#6fa8d6' : kind === 'wyrm' ? '#3f7fae' : '#4a5868');
  bg.addColorStop(1, '#0e1a28');
  g.fillStyle = bg;
  g.fillRect(0, 0, 100, 100);
  if (kind === 'wyrm') {
    // the Ice Wyrm, the alliance boss: the battle figure, rearing in its aura
    g.translate(58, 97);
    g.scale(0.78, 0.78);
    drawWyrm(g, { t: 0.6, p: -1, walk: false, cheer: false, ph: 0 });
  } else if (kind === 'wraith') {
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
/** `name`: a sprite key, or `key@tier[@lvl]` for a building's look at that tier (and level). */
export function sprCanvas(cv: HTMLCanvasElement, atlas: SpriteAtlas, name: string): void {
  const [key = '', at, lv] = name.split('@');
  const s = (atlas.SPR as Record<string, SpriteDef | readonly SpriteDef[] | undefined>)[key];
  let sp = Array.isArray(s) ? (s as readonly SpriteDef[])[0] : (s as SpriteDef | undefined);
  const tier = Math.max(0, Math.min(7, Math.floor(Number(at) || 0))) as Tier;
  const lvl = Math.max(1, Math.floor(Number(lv) || 1));
  if (sp && (tier || lvl > 1)) {
    const base = sp;
    sp = ascendSprite(
      base,
      compoundSprite(base, tierSprite(base, tier, key === 'furnace', lvl), key, lvl),
      key,
      lvl,
    );
  }
  fitSprite(cv, sp, 0.92);
}

/**
 * Paint every not-yet-painted
 * `canvas[data-ic|data-hero|data-spr|data-beast|data-pet|data-skin|data-chief|data-troop|data-surv|data-squad]`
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
  each('surv', (c, v) => survivorPortrait(c, v));
  each('squad', (c, v) => squadScene(c, v));
}
