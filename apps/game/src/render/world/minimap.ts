/** HUD minimap (prototype drawMini) painted onto the HUD's 2D canvas. */
import { H, HX, HY, W } from '@thawline/shared';
import { TAU } from '../ctx';

export interface MinimapState {
  deeps: readonly { x: number; y: number; r: number; need: number; done: boolean }[];
  ices: readonly { x: number; y: number; done: boolean }[];
  dens: readonly { x: number; y: number }[];
  enemies: readonly { x: number; y: number; raid: boolean }[];
  pylons: readonly { x: number; y: number; built: boolean }[];
  player: { x: number; y: number };
  /** The Frost Colossus while it is live (M5). */
  colossus?: { x: number; y: number } | null;
  /** Visible world rect. */
  view: { x: number; y: number; w: number; h: number };
}

/** The warm area tinted earth-brown, kept until the mask changes (`version`) or the size does. */
let tmp: HTMLCanvasElement | null = null;
let tmpVersion = -1;

export function drawMinimap(
  cv: HTMLCanvasElement,
  mask: HTMLCanvasElement,
  version: number,
  s: MinimapState,
): void {
  const mn = cv.getContext('2d');
  if (!mn) return;
  const w = cv.width;
  const h = cv.height;
  mn.setTransform(1, 0, 0, 1, 0, 0);
  mn.globalCompositeOperation = 'source-over';
  mn.fillStyle = '#dbe8f2';
  mn.fillRect(0, 0, w, h);
  mn.imageSmoothingEnabled = true;
  const sx = w / W;
  const sy = h / H;
  for (const d of s.deeps) {
    if (d.done) continue;
    mn.fillStyle = d.need >= 7 ? '#5a96cc' : '#8cc4e8';
    mn.beginPath();
    mn.arc(d.x * sx, d.y * sy, d.r * sx, 0, TAU);
    mn.fill();
  }
  tmp ??= document.createElement('canvas');
  if (tmp.width !== w || tmp.height !== h) {
    tmp.width = w;
    tmp.height = h;
    tmpVersion = -1;
  }
  if (tmpVersion !== version) {
    tmpVersion = version;
    const tg = tmp.getContext('2d')!;
    tg.globalCompositeOperation = 'source-over';
    tg.clearRect(0, 0, w, h);
    tg.drawImage(mask, 0, 0, w, h);
    tg.globalCompositeOperation = 'source-in';
    tg.fillStyle = '#9a6c45';
    tg.fillRect(0, 0, w, h);
  }
  mn.drawImage(tmp, 0, 0);
  mn.fillStyle = '#2a9fd6';
  for (const o of s.ices) {
    if (o.done) continue;
    mn.beginPath();
    mn.arc(o.x * sx, o.y * sy, 2.4, 0, TAU);
    mn.fill();
  }
  mn.fillStyle = '#4a5868';
  for (const d of s.dens) {
    mn.beginPath();
    mn.arc(d.x * sx, d.y * sy, 3.4, 0, TAU);
    mn.fill();
  }
  mn.fillStyle = '#ff5a6e';
  for (const e of s.enemies) if (e.raid) mn.fillRect(e.x * sx - 1.5, e.y * sy - 1.5, 3, 3);
  mn.fillStyle = '#ffa155';
  for (const b of s.pylons) if (b.built) mn.fillRect(b.x * sx - 2, b.y * sy - 2, 4, 4);
  mn.fillStyle = '#ff6b2c';
  mn.beginPath();
  mn.arc(HX * sx, HY * sy, 4.5, 0, TAU);
  mn.fill();
  if (s.colossus) {
    mn.fillStyle = '#fff';
    mn.strokeStyle = '#2a9fd6';
    mn.lineWidth = 2;
    mn.beginPath();
    mn.arc(s.colossus.x * sx, s.colossus.y * sy, 6, 0, TAU);
    mn.fill();
    mn.stroke();
  }
  mn.fillStyle = '#fff';
  mn.strokeStyle = '#0b1a28';
  mn.lineWidth = 1.5;
  mn.beginPath();
  mn.arc(s.player.x * sx, s.player.y * sy, 3.4, 0, TAU);
  mn.fill();
  mn.stroke();
  mn.strokeStyle = 'rgba(10,30,50,0.5)';
  mn.lineWidth = 1;
  mn.strokeRect(s.view.x * sx, s.view.y * sy, s.view.w * sx, s.view.h * sy);
}
