/**
 * Army painters (prototype petPortrait, skinPortrait, gIcon). Shapes and colours match the prototype.
 */
import { GAME_DATA, type GearSlotId, type SkinId } from '@thawline/content';
import { TAU, rr } from '../ctx';

const PET_BG: Record<string, [string, string]> = {
  fox: ['#7fc8e8', '#16344c'],
  owl: ['#a8b8d8', '#1c2440'],
  hound: ['#ff9a5a', '#3a1410'],
};

/** A pet's card portrait (fox · owl · hound). */
export function petPortrait(cv: HTMLCanvasElement, id: string): void {
  const g = cv.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, cv.width, cv.height);
  g.save();
  g.scale(cv.width / 100, cv.height / 100);

  const bgc = PET_BG[id] ?? PET_BG.fox!;
  const bg = g.createRadialGradient(50, 38, 6, 50, 55, 72);
  bg.addColorStop(0, bgc[0]);
  bg.addColorStop(1, bgc[1]);
  g.fillStyle = bg;
  g.fillRect(0, 0, 100, 100);
  g.fillStyle = 'rgba(255,255,255,.25)';
  for (let k = 0; k < 10; k++) {
    g.beginPath();
    g.arc((k * 37) % 100, (k * 61) % 100, 1.4, 0, TAU);
    g.fill();
  }
  if (id === 'fox') {
    g.fillStyle = '#f4f9fc';
    g.beginPath();
    g.moveTo(20, 26);
    g.lineTo(34, 46);
    g.lineTo(28, 50);
    g.closePath();
    g.moveTo(80, 26);
    g.lineTo(66, 46);
    g.lineTo(72, 50);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(22, 50);
    g.quadraticCurveTo(50, 30, 78, 50);
    g.quadraticCurveTo(70, 72, 50, 86);
    g.quadraticCurveTo(30, 72, 22, 50);
    g.fill();
    g.fillStyle = '#ffc8d4';
    g.beginPath();
    g.moveTo(24, 30);
    g.lineTo(31, 44);
    g.lineTo(28, 45);
    g.closePath();
    g.moveTo(76, 30);
    g.lineTo(69, 44);
    g.lineTo(72, 45);
    g.closePath();
    g.fill();
    g.fillStyle = '#dfe9f0';
    g.beginPath();
    g.moveTo(36, 66);
    g.quadraticCurveTo(50, 60, 64, 66);
    g.lineTo(50, 86);
    g.closePath();
    g.fill();
    g.fillStyle = '#1d2a36';
    g.beginPath();
    g.ellipse(39, 56, 3.6, 4.4, 0, 0, TAU);
    g.ellipse(61, 56, 3.6, 4.4, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(50, 80, 4, 3, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(40, 55, 1.3, 0, TAU);
    g.arc(62, 55, 1.3, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,140,170,.45)';
    g.beginPath();
    g.arc(32, 66, 4, 0, TAU);
    g.arc(68, 66, 4, 0, TAU);
    g.fill();
  } else if (id === 'owl') {
    g.fillStyle = '#dfe6ef';
    g.beginPath();
    g.ellipse(50, 58, 32, 32, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#c3cede';
    g.beginPath();
    g.moveTo(22, 34);
    g.lineTo(32, 40);
    g.lineTo(26, 48);
    g.closePath();
    g.moveTo(78, 34);
    g.lineTo(68, 40);
    g.lineTo(74, 48);
    g.closePath();
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(38, 54, 12, 0, TAU);
    g.arc(62, 54, 12, 0, TAU);
    g.fill();
    g.fillStyle = '#ffb84a';
    g.beginPath();
    g.arc(38, 54, 8, 0, TAU);
    g.arc(62, 54, 8, 0, TAU);
    g.fill();
    g.fillStyle = '#1d2a36';
    g.beginPath();
    g.arc(38, 54, 4.4, 0, TAU);
    g.arc(62, 54, 4.4, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(39.6, 52.4, 1.5, 0, TAU);
    g.arc(63.6, 52.4, 1.5, 0, TAU);
    g.fill();
    g.fillStyle = '#e8a33c';
    g.beginPath();
    g.moveTo(46, 64);
    g.lineTo(54, 64);
    g.lineTo(50, 72);
    g.closePath();
    g.fill();
    g.strokeStyle = '#aab6c8';
    g.lineWidth = 1.6;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.arc(50, 82, 16 - k * 3, 0.3 * Math.PI, 0.7 * Math.PI);
      g.stroke();
    }
  } else {
    g.fillStyle = '#2a2f38';
    g.beginPath();
    g.moveTo(24, 30);
    g.lineTo(36, 44);
    g.lineTo(26, 52);
    g.closePath();
    g.moveTo(76, 30);
    g.lineTo(64, 44);
    g.lineTo(74, 52);
    g.closePath();
    g.fill();
    g.beginPath();
    g.ellipse(50, 58, 28, 26, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#3a404a';
    g.beginPath();
    g.ellipse(50, 72, 15, 12, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#ff7a3a';
    g.beginPath();
    g.moveTo(30, 36);
    g.quadraticCurveTo(38, 20, 44, 34);
    g.quadraticCurveTo(50, 16, 56, 34);
    g.quadraticCurveTo(62, 20, 70, 36);
    g.quadraticCurveTo(50, 30, 30, 36);
    g.fill();
    g.fillStyle = '#ffd27a';
    g.beginPath();
    g.moveTo(40, 32);
    g.quadraticCurveTo(50, 22, 60, 32);
    g.quadraticCurveTo(50, 29, 40, 32);
    g.fill();
    g.fillStyle = '#ffb84a';
    g.beginPath();
    g.ellipse(40, 56, 4.5, 3.4, -0.2, 0, TAU);
    g.ellipse(60, 56, 4.5, 3.4, 0.2, 0, TAU);
    g.fill();
    g.fillStyle = '#fff3c4';
    g.beginPath();
    g.arc(40, 56, 1.6, 0, TAU);
    g.arc(60, 56, 1.6, 0, TAU);
    g.fill();
    g.fillStyle = '#111';
    g.beginPath();
    g.ellipse(50, 68, 5, 3.4, 0, 0, TAU);
    g.fill();
  }

  g.restore();
}

const isSkin = (id: string): id is SkinId => Object.prototype.hasOwnProperty.call(GAME_DATA.skins, id);

/** Full outfit preview for the SKINS tab. */
export function skinPortrait(cv: HTMLCanvasElement, id: string): void {
  const k = GAME_DATA.skins[isSkin(id) ? id : 'frost'];
  const g = cv.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, cv.width, cv.height);
  g.save();
  g.scale(cv.width / 100, cv.height / 100);
  const bg = g.createRadialGradient(50, 40, 5, 50, 52, 70);
  bg.addColorStop(0, k.coat[2]);
  bg.addColorStop(1, '#0e1a28');
  g.fillStyle = bg;
  g.fillRect(0, 0, 100, 100);
  if (k.aura) {
    // legendary outfits glow (M10)
    const ag = g.createRadialGradient(50, 58, 6, 50, 58, 50);
    ag.addColorStop(0, k.aura);
    ag.addColorStop(0.45, `${k.aura}66`);
    ag.addColorStop(1, `${k.aura}00`);
    g.fillStyle = ag;
    g.fillRect(0, 0, 100, 100);
    g.fillStyle = '#fff6d8';
    for (const [x, y, r] of [
      [18, 26, 1.6],
      [82, 20, 1.3],
      [86, 62, 1.8],
      [14, 70, 1.2],
      [70, 10, 1],
    ] as const) {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  }
  const cg = g.createLinearGradient(26, 0, 74, 0);
  cg.addColorStop(0, k.coat[0]);
  cg.addColorStop(0.55, k.coat[1]);
  cg.addColorStop(1, k.coat[2]);
  g.fillStyle = cg;
  g.beginPath();
  g.moveTo(34, 58);
  g.quadraticCurveTo(22, 80, 24, 98);
  g.lineTo(76, 98);
  g.quadraticCurveTo(78, 80, 66, 58);
  g.closePath();
  g.fill();
  g.fillStyle = '#efe6d6';
  rr(g, 22, 90, 56, 8, 4);
  g.fill();
  g.fillStyle = k.scarf;
  rr(g, 32, 54, 36, 8, 4);
  g.fill();
  g.fillStyle = k.hood;
  g.beginPath();
  g.arc(50, 40, 20, 0, TAU);
  g.fill();
  g.fillStyle = '#f3ecdf';
  g.beginPath();
  g.arc(52, 42, 15.5, 0, TAU);
  g.fill();
  g.fillStyle = '#f1c9a5';
  g.beginPath();
  g.arc(52, 43, 11.5, 0, TAU);
  g.fill();
  g.fillStyle = '#2a1d1a';
  g.fillRect(46, 41, 3, 4);
  g.fillRect(55, 41, 3, 4);
  g.fillStyle = 'rgba(255,120,150,.45)';
  g.beginPath();
  g.arc(44, 48, 2.5, 0, TAU);
  g.arc(60, 48, 2.5, 0, TAU);
  g.fill();
  g.restore();
}

const GSVG: Record<GearSlotId, string> = {
  hood: '<path d="M6 20c0-8 2.5-15 6-15s6 7 6 15"/><path d="M9 20c0-4 1.3-7 3-7s3 3 3 7"/>',
  coat: '<path d="M8 4l4 3 4-3 4 4-2.5 3V20H6.5v-9L4 8z"/><path d="M12 7v13"/>',
  gloves:
    '<path d="M7 21v-7l-2-4 2-1 2 3V5a1.3 1.3 0 0 1 2.6 0v5-6a1.3 1.3 0 0 1 2.6 0v6-5a1.3 1.3 0 0 1 2.6 0v9c0 3-1 5-2.8 6z"/>',
  charm:
    '<circle cx="12" cy="14" r="5"/><path d="M12 9V3M9 4l3-1 3 1"/><path d="M12 11.5c1 1.2 1.6 2.3.2 3.6-1.5-1.1-1-2.3-.2-3.6z" fill="currentColor"/>',
  boots: '<path d="M8 3h6v9l5 3v4H6v-4l2-2z"/><path d="M6 16h13"/>',
  belt: '<rect x="3" y="9" width="18" height="6" rx="2"/><rect x="9.5" y="8" width="5" height="8" rx="1.2"/><path d="M12 10.5v3"/>',
};

/** Gear slot icon as inline SVG markup (prototype `gIcon`). `col` must be a trusted colour string. */
export function gearIcon(slot: GearSlotId, col: string, size = 30): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color:${col}">${GSVG[slot]}</svg>`;
}
