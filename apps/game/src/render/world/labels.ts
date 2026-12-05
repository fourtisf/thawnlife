/**
 * World labels and tags (prototype drawPlotLabel / costChips / drawFurnaceHud / drawPylonTag /
 * drawFrozenTag / drawBuildTag / drawLvTag / drawDeepLabels / zoneBox caption / "FULL" /
 * "NEEDS SHELTER" / floats / drawGuideWorld). Shapes and icons go to a `Surface`; strings go to a
 * `TextPool` (drawn above the shapes).
 */
import { t } from '@thawline/content';
import { clamp } from '@thawline/shared';
import { fmtT } from '../../hud/format';
import { TAU, rr, type Surface } from '../ctx';
import { hpBar, type ZoneLabelAnchor } from './actors';
import type { FloatText } from './fx';
import { measureWidth, type FontSpec, type TextPool } from './text';
import { iconOf, sprOf, type Atlas } from './views';

/** World-label keys; the strings live in the i18n dictionary under `world.*`. */
export type WorldTextKey =
  | 'dropResources'
  | 'frozenNeedsHeat'
  | 'ready'
  | 'outOfCoal'
  | 'noCoal'
  | 'frozen'
  | 'buildLv'
  | 'free'
  | 'deepIce'
  | 'needsHeatPower'
  | 'needsShelter'
  | 'full'
  | 'colossus'
  | 'colossusDmg';
export type WorldText = (key: WorldTextKey, vars?: Record<string, string | number>) => string;

export const defaultWorldText: WorldText = (key, vars) => t(`world.${key}`, vars);

const F800_9: FontSpec = { w: 800, s: 9 };
const F800_95: FontSpec = { w: 800, s: 9.5 };
const F800_10: FontSpec = { w: 800, s: 10 };
const F800_11: FontSpec = { w: 800, s: 11 };
const F800_12: FontSpec = { w: 800, s: 12 };
const F900_10: FontSpec = { w: 900, s: 10 };
const F900_11: FontSpec = { w: 900, s: 11 };

export interface LabelEnv {
  g: Surface;
  tx: TextPool;
  atlas: Atlas;
  time: number;
  t: WorldText;
}

/** zoneBox caption pill + text (the dashed box itself is drawn by `zoneBox`). */
export function zoneCaption(g: Surface, tx: TextPool, a: ZoneLabelAnchor, label: string): void {
  const tw = measureWidth(label, F800_10) + 18;
  g.fillStyle = a.bg;
  rr(g, a.x - tw / 2, a.top, tw, 15, 7);
  g.fill();
  tx.draw(label, a.x, a.baseline, F800_10, a.color);
}

/** Prototype costChips: icon + amount chips, centred on x (red amount when unaffordable). */
function costChips(
  e: LabelEnv,
  x: number,
  y: number,
  nw: number,
  nc: number,
  wood: number,
  coal: number,
): void {
  const parts: [string, string, boolean][] = [];
  if (nw > 0) parts.push(['wood', String(nw), wood >= nw]);
  if (nc > 0) parts.push(['coal', String(nc), coal >= nc]);
  if (!parts.length) parts.push(['flame', e.t('ready'), true]);
  let tw = 0;
  for (const p of parts) tw += 18 + measureWidth(p[1], F800_12) + 10;
  let cx = x - tw / 2 + 4;
  for (const p of parts) {
    e.g.sprite(iconOf(e.atlas, p[0]), cx + 7, y - 4, 0.62);
    e.tx.draw(p[1], cx + 16, y, F800_12, p[2] ? '#fff' : '#ff9cad', 'left');
    cx += 18 + measureWidth(p[1], F800_12) + 10;
  }
}

export interface PlotLabelView {
  name: string;
  spr: string;
  cost: { w: number; c: number };
  pw: number;
  pc: number;
}

/** Name pill above an unbuilt plot: cost chips when on warm land, otherwise "FROZEN — NEEDS HEAT". */
export function plotLabel(
  e: LabelEnv,
  b: PlotLabelView,
  r: { x: number; y: number; w: number; h: number },
  ok: boolean,
  wood: number,
  coal: number,
): void {
  const { g, tx } = e;
  const ly = r.y - r.h / 2 - (b.spr ? sprOf(e.atlas, b.spr).ay * 0.7 : 30);
  const name = b.name.toUpperCase();
  const w = Math.max(measureWidth(name, F800_10) + 24, 124);
  const x = r.x - w / 2;
  const y = ly - 26;
  g.fillStyle = 'rgba(6,14,24,0.84)';
  rr(g, x, y, w, 40, 10);
  g.fill();
  g.strokeStyle = ok ? 'rgba(255,170,100,0.45)' : 'rgba(140,200,240,0.5)';
  g.lineWidth = 1;
  g.stroke();
  tx.draw(name, r.x, y + 13, F800_10, ok ? '#ffd6b0' : '#bfe3ff');
  if (ok) costChips(e, r.x, y + 31, b.cost.w - b.pw, b.cost.c - b.pc, wood, coal);
  else tx.draw(e.t('frozenNeedsHeat'), r.x, y + 31, F800_95, '#9fd0ef');
}

export interface FurnaceHudState {
  x: number;
  y: number;
  fuel: number;
  fuelMax: number;
  storm: boolean;
  hp: number;
  maxhp: number;
}

/** Fuel gauge floating above the furnace (+ HP bar during storms / when damaged). */
export function furnaceHud(e: LabelEnv, s: FurnaceHudState): void {
  const { g } = e;
  const x = s.x;
  const y = s.y - 262;
  const f = s.fuel / s.fuelMax;
  g.fillStyle = 'rgba(6,14,24,0.78)';
  rr(g, x - 64, y - 12, 128, 24, 12);
  g.fill();
  g.sprite(iconOf(e.atlas, 'flame'), x - 48, y, 0.7);
  g.fillStyle = 'rgba(255,255,255,0.1)';
  rr(g, x - 34, y - 4, 88, 8, 4);
  g.fill();
  const gr = g.createLinearGradient(x - 34, 0, x + 54, 0);
  if (f < 0.25) {
    gr.addColorStop(0, '#9fdcff');
    gr.addColorStop(1, '#e6f6ff');
  } else {
    gr.addColorStop(0, '#ff5a2a');
    gr.addColorStop(1, '#ffc27a');
  }
  const fw = 88 * clamp(f, 0, 1);
  if (fw > 0.5) {
    g.fillStyle = gr;
    rr(g, x - 34, y - 4, fw, 8, 4);
    g.fill();
  }
  if (s.storm || s.hp < s.maxhp - 1) hpBar(g, x, y + 16, 128, s.hp / s.maxhp, '#ff7a8a');
  if (s.fuel <= 0)
    e.tx.draw(e.t('outOfCoal'), x, y - 18, F900_11, Math.sin(e.time * 6) > 0 ? '#bfe9ff' : '#fff');
}

/** Frost Colossus clock and my damage above it (prototype `drawColHud`). */
export function colossusHud(e: LabelEnv, c: { x: number; y: number; left: number; dmg: string }): void {
  const { g } = e;
  const y = c.y - 300;
  g.fillStyle = 'rgba(6,20,36,0.86)';
  rr(g, c.x - 96, y - 18, 192, 40, 12);
  g.fill();
  g.strokeStyle = 'rgba(150,220,255,.7)';
  g.lineWidth = 1.2;
  g.stroke();
  e.tx.draw(e.t('colossus', { t: fmtT(c.left) }), c.x, y - 2, F900_11, '#bfe9ff');
  e.tx.draw(e.t('colossusDmg', { n: c.dmg }), c.x, y + 14, F800_11, '#ffd6a8');
}

/** A tag's width: the prototype's fixed width, wider when a translation needs it. */
const pillWidth = (text: string, f: FontSpec, min: number): number =>
  Math.max(min, Math.ceil(measureWidth(text, f)) + 14);

/** "NO COAL" over a starved pylon. */
export function pylonTag(e: LabelEnv, b: { x: number; y: number; buf: number }): void {
  if (b.buf > 0) return;
  const text = e.t('noCoal');
  const w = pillWidth(text, F900_10, 68);
  e.g.fillStyle = 'rgba(6,14,24,.8)';
  rr(e.g, b.x - w / 2, b.y - 196, w, 16, 7);
  e.g.fill();
  e.tx.draw(text, b.x, b.y - 184, F900_10, '#9fdcff');
}

export function frozenTag(e: LabelEnv, b: { x: number; y: number; spr: string }): void {
  const y = b.y - sprOf(e.atlas, b.spr).ay * 0.6;
  const text = e.t('frozen');
  const w = pillWidth(text, F900_10, 60);
  e.g.fillStyle = 'rgba(6,14,24,.8)';
  rr(e.g, b.x - w / 2, y - 12, w, 16, 7);
  e.g.fill();
  e.tx.draw(text, b.x, y, F900_10, '#bfe9ff');
}

/** A small hammer tapping away (the construction card's icon); `time` drives the swing. */
function tapHammer(g: Surface, x: number, y: number, time: number): void {
  const ph = (time * 1.6) % 1;
  const raise = ph < 0.72 ? ph / 0.72 : 1 - (ph - 0.72) / 0.28;
  g.save();
  g.translate(x, y);
  g.rotate(-0.25 - raise * 0.9);
  g.strokeStyle = '#c99a62';
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-1, 4);
  g.lineTo(-1, -5);
  g.stroke();
  g.fillStyle = '#dfe6ee';
  rr(g, -5, -8, 9, 4, 1.2);
  g.fill();
  g.restore();
  if (ph > 0.94) {
    // a little spark on the strike
    g.fillStyle = 'rgba(255,214,140,0.9)';
    g.beginPath();
    g.arc(x + 4, y - 2, 1.6, 0, TAU);
    g.fill();
  }
}

/** Construction timer card: target level, time left (FREE when under the free-finish window), bar. */
export function buildTag(
  e: LabelEnv,
  b: { x: number; y: number; spr: string },
  bd: { toLvl: number; total: number },
  remainMs: number,
  freeMs: number,
): void {
  const { g, tx } = e;
  const sp = sprOf(e.atlas, b.spr);
  const y = b.y - Math.min(sp.ay * 0.85, 190) - 14;
  const p = clamp(1 - remainMs / bd.total, 0, 1);
  g.fillStyle = 'rgba(6,14,24,0.86)';
  rr(g, b.x - 62, y - 14, 124, 30, 10);
  g.fill();
  g.strokeStyle = 'rgba(255,170,100,.5)';
  g.lineWidth = 1;
  g.stroke();
  tapHammer(g, b.x - 49, y - 3, e.time);
  tx.draw(e.t('buildLv', { n: bd.toLvl }), b.x - 41, y, F800_10, '#ffd6b0', 'left');
  const free = remainMs <= freeMs;
  const tt = fmtT(remainMs / 1000);
  tx.draw(free ? e.t('free', { t: tt }) : tt, b.x + 54, y, F800_10, free ? '#b8ffe0' : '#fff', 'right');
  g.fillStyle = 'rgba(255,255,255,.1)';
  rr(g, b.x - 54, y + 5, 108, 5, 2.5);
  g.fill();
  if (p > 0) {
    g.fillStyle = '#ffa155';
    rr(g, b.x - 54, y + 5, 108 * p, 5, 2.5);
    g.fill();
  }
}

/** Level badge at a building's foot. */
export function lvTag(e: LabelEnv, b: { x: number; y: number; spr: string; lvl: number }): void {
  const { g } = e;
  const sp = sprOf(e.atlas, b.spr);
  const x = b.x + Math.min(sp.w * 0.32, 60);
  const y = b.y - 6;
  g.fillStyle = 'rgba(6,14,24,0.82)';
  g.beginPath();
  g.arc(x, y, 10, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(255,170,100,.7)';
  g.lineWidth = 1.5;
  g.stroke();
  e.tx.draw(String(b.lvl), x, y + 3.5, F900_10, '#ffd6b0');
}

export function deepLabel(e: LabelEnv, d: { x: number; y: number; need: number }): void {
  const { g, tx } = e;
  const need = e.t('needsHeatPower', { n: d.need });
  const w = pillWidth(need, F800_95, 160);
  g.fillStyle = 'rgba(6,20,36,0.82)';
  rr(g, d.x - w / 2, d.y - 22, w, 40, 10);
  g.fill();
  g.strokeStyle = 'rgba(150,220,255,.6)';
  g.lineWidth = 1;
  g.stroke();
  tx.draw(e.t('deepIce'), d.x, d.y - 6, F800_11, '#bfe9ff');
  tx.draw(need, d.x, d.y + 9, F800_95, '#8fd0f0');
}

export function needsShelter(e: LabelEnv, w: { x: number; y: number }): void {
  const text = e.t('needsShelter');
  const pw = pillWidth(text, F800_9, 72);
  e.g.fillStyle = 'rgba(6,14,24,.75)';
  rr(e.g, w.x - pw / 2, w.y - 58, pw, 14, 6);
  e.g.fill();
  e.tx.draw(text, w.x, w.y - 48, F800_9, '#9fdcff');
}

/** "FULL" above the Chief's stack. */
export function fullLabel(tx: TextPool, p: { x: number; y: number }, t: WorldText): void {
  tx.draw(t('full'), p.x, p.y, F900_10, '#ffcf9f');
}

const FLOAT_STROKE = { color: 'rgba(6,14,24,0.85)', width: 4 };

/** Floating combat / reward text with the prototype's pop-in scale. */
export function drawFloats(tx: TextPool, floats: readonly FloatText[]): void {
  for (const f of floats) {
    const ag = f.m - f.l;
    const fs = ag < 0.16 ? 1 + 0.7 * (1 - ag / 0.16) : 1;
    const base = f.big ? 19 : 14;
    const size = Math.round(base * fs);
    tx.draw(
      f.txt,
      f.x,
      f.y,
      { w: 800, s: base },
      f.col,
      'center',
      Math.min(1, (f.l / f.m) * 1.6),
      FLOAT_STROKE,
      size / base,
    );
  }
}

/** Bobbing chevrons over the current objective (prototype drawGuideWorld, in world space). */
export function guideWorld(g: Surface, x: number, y: number, time: number): void {
  const b = Math.sin(time * 5) * 6;
  g.save();
  g.translate(x, y - 64 + b);
  g.fillStyle = 'rgba(255,170,90,0.96)';
  g.strokeStyle = 'rgba(40,14,4,0.6)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-12, -10);
  g.lineTo(0, 4);
  g.lineTo(12, -10);
  g.lineTo(6, -10);
  g.lineTo(0, -3);
  g.lineTo(-6, -10);
  g.closePath();
  g.fill();
  g.stroke();
  g.globalAlpha = 0.5;
  g.beginPath();
  g.moveTo(-12, -24);
  g.lineTo(0, -10);
  g.lineTo(12, -24);
  g.lineTo(6, -24);
  g.lineTo(0, -17);
  g.lineTo(-6, -24);
  g.closePath();
  g.fill();
  g.restore();
}
