/**
 * Static sprite painters, ported from the prototype's buildSprites / buildSprites2 / buildSprites3 /
 * buildSprites4. Each painter runs once at boot into an offscreen canvas (`makeSprite`, 2× supersampled);
 * the renderer uploads them as textures. Shapes, colours, sizes and anchors match the prototype exactly.
 * A few painters use Math.random for cosmetic variation (icicle lengths), as the prototype does.
 */
import { SS, TAU, makeSprite, rr, shadowE, withSupersampling, type SpriteDef } from '../ctx';
import { finishBuilding } from './premium';
import { paintIndustry } from './industry';
import { paintTown } from './town';

type G = CanvasRenderingContext2D;

export type IconId =
  | 'wood'
  | 'coal'
  | 'gem'
  | 'person'
  | 'flame'
  | 'meat'
  | 'tome'
  | 'speed'
  | 'shard'
  | 'pass'
  | 'alloy'
  | 'food'
  | 'xp'
  | 'shield'
  | 'lance'
  | 'bow'
  | 'tok'
  | 'bait'
  | 'acoin';

export const ICON_IDS: readonly IconId[] = [
  'wood',
  'coal',
  'gem',
  'person',
  'flame',
  'meat',
  'tome',
  'speed',
  'shard',
  'pass',
  'alloy',
  'food',
  'xp',
  'shield',
  'lance',
  'bow',
  'tok',
  'bait',
  'acoin',
];

export type IconAtlas = Record<IconId, SpriteDef>;

/** Single-sprite SPR keys. `pine` / `pineF` are 2-variant arrays (frozen = `pineF`). */
export type SprId =
  | 'stump'
  | 'coal'
  | 'coalEmpty'
  | 'rock'
  | 'iceSurv'
  | 'iceChest'
  | 'chest'
  | 'chestOpen'
  | 'pod'
  | 'podOpen'
  | 'den'
  | 'tent'
  | 'furnace'
  | 'sawmill'
  | 'blade'
  | 'shelter'
  | 'pylon'
  | 'tower'
  | 'drill'
  | 'hunter'
  | 'lab'
  | 'infirmary'
  | 'bigChest'
  | 'camp'
  | 'fishhut'
  | 'workshop'
  | 'storehouse'
  | 'cookhouse'
  | 'yard'
  | 'coalshed'
  | 'wagon'
  | 'hall'
  | 'barracks'
  | 'herohall'
  | 'palisade'
  | 'medtent'
  | 'petlodge'
  | 'outpost';

export type SpriteAtlasSPR = Record<SprId, SpriteDef> & {
  pine: [SpriteDef, SpriteDef];
  pineF: [SpriteDef, SpriteDef];
};

export interface SpriteAtlas {
  ICON: IconAtlas;
  SPR: SpriteAtlasSPR;
}

// ------------------------------------------------------------------------------------------- shared shapes

export function pineSprite(fz: boolean, v: number): SpriteDef {
  return makeSprite(100, 158, 50, 148, (g) => {
    const cx = 50;
    const b = 148;
    shadowE(g, cx + 6, b, 26, 7);
    const tg = g.createLinearGradient(cx - 6, 0, cx + 6, 0);
    tg.addColorStop(0, fz ? '#5f6f7e' : '#4a3020');
    tg.addColorStop(1, fz ? '#8796a6' : '#7a5236');
    g.fillStyle = tg;
    g.fillRect(cx - 5, b - 30, 10, 30);
    for (let k = 0; k < 4; k++) {
      const y = b - 26 - k * 25;
      const w = (42 - k * 8) * (v ? 1.08 : 1);
      const gr = g.createLinearGradient(cx - w, y - 34, cx + w, y);
      if (fz) {
        gr.addColorStop(0, '#eef7fc');
        gr.addColorStop(0.6, '#bcd5e6');
        gr.addColorStop(1, '#88a9c3');
      } else {
        gr.addColorStop(0, '#55966c');
        gr.addColorStop(0.6, '#2f6449');
        gr.addColorStop(1, '#1b3e30');
      }
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(cx - w, y);
      g.quadraticCurveTo(cx, y + 7, cx + w, y);
      g.lineTo(cx + 2, y - 40);
      g.closePath();
      g.fill();
      g.fillStyle = fz ? 'rgba(255,255,255,0.96)' : 'rgba(240,248,255,0.5)';
      const sw = fz ? 0.78 : 0.42;
      g.beginPath();
      g.moveTo(cx - w * sw, y - 12);
      g.quadraticCurveTo(cx - w * 0.1, y - 5, cx + w * sw * 0.8, y - 14);
      g.lineTo(cx + 2, y - 39);
      g.closePath();
      g.fill();
      if (fz) {
        g.fillStyle = 'rgba(205,238,255,0.92)';
        for (let j = 0; j < 4; j++) {
          const ix = cx - w * 0.8 + j * w * 0.5;
          g.beginPath();
          g.moveTo(ix - 2, y + 1);
          g.lineTo(ix + 2, y + 1);
          g.lineTo(ix, y + 6 + Math.random() * 6);
          g.closePath();
          g.fill();
        }
      }
    }
  });
}

export function chestShape(g: G, cx: number, b: number, sc: number): void {
  g.save();
  g.translate(cx, b);
  g.scale(sc, sc);
  const gr = g.createLinearGradient(0, -26, 0, 0);
  gr.addColorStop(0, '#9a6a40');
  gr.addColorStop(1, '#5e3d24');
  g.fillStyle = gr;
  rr(g, -18, -20, 36, 20, 3);
  g.fill();
  g.fillStyle = '#7d5232';
  rr(g, -19, -30, 38, 12, 5);
  g.fill();
  g.fillStyle = '#3f8fb0';
  g.fillRect(-12, -30, 4, 30);
  g.fillRect(8, -30, 4, 30);
  g.fillStyle = '#bfe9ff';
  rr(g, -4, -22, 8, 8, 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.3)';
  g.fillRect(-17, -28, 30, 2);
  g.restore();
}

export function iceBlock(inner: (g: G, cx: number, b: number) => void): SpriteDef {
  return makeSprite(66, 78, 33, 68, (g) => {
    const cx = 33;
    const b = 68;
    shadowE(g, cx + 3, b, 28, 7, 0.25);
    inner(g, cx, b);
    const fr = g.createLinearGradient(0, b - 52, 0, b);
    fr.addColorStop(0, 'rgba(205,240,255,0.55)');
    fr.addColorStop(1, 'rgba(120,180,225,0.72)');
    g.fillStyle = fr;
    rr(g, cx - 25, b - 52, 50, 52, 5);
    g.fill();
    g.fillStyle = 'rgba(238,250,255,0.78)';
    g.beginPath();
    g.moveTo(cx - 25, b - 52);
    g.lineTo(cx - 17, b - 62);
    g.lineTo(cx + 29, b - 62);
    g.lineTo(cx + 25, b - 52);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(150,200,235,0.62)';
    g.beginPath();
    g.moveTo(cx + 25, b - 52);
    g.lineTo(cx + 29, b - 62);
    g.lineTo(cx + 29, b - 10);
    g.lineTo(cx + 25, b);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(cx - 18, b - 46);
    g.lineTo(cx - 8, b - 31);
    g.lineTo(cx - 11, b - 22);
    g.moveTo(cx + 9, b - 48);
    g.lineTo(cx + 15, b - 38);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    rr(g, cx - 21, b - 48, 8, 32, 3);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.ellipse(cx + 2, b - 60, 14, 2.4, 0, 0, TAU);
    g.fill();
  });
}

function rockCluster(g: G, cx: number, b: number): void {
  for (const p of [
    [-16, -6, 16, 12],
    [6, -10, 18, 14],
    [18, -3, 10, 8],
  ] as const) {
    const gr = g.createLinearGradient(0, b + p[1] - p[3], 0, b + p[1] + p[3]);
    gr.addColorStop(0, '#8d97a3');
    gr.addColorStop(1, '#48505c');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(cx + p[0], b + p[1], p[2], p[3], 0, 0, TAU);
    g.fill();
  }
}

// ------------------------------------------------------------------------------------------- icons

/** A closed polygon from flat x,y pairs; filled unless `fill` is false (path only, e.g. to clip). */
function poly(g: G, pts: readonly number[], fill = true): void {
  g.beginPath();
  g.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
  g.closePath();
  if (fill) g.fill();
}

function paintIcons(): IconAtlas {
  const wood = makeSprite(26, 24, 13, 12, (g) => {
    const gr = g.createLinearGradient(0, 6, 0, 18);
    gr.addColorStop(0, '#a8703f');
    gr.addColorStop(1, '#6a4224');
    g.fillStyle = gr;
    rr(g, 2, 7, 19, 11, 5.5);
    g.fill();
    g.fillStyle = '#e7bd84';
    g.beginPath();
    g.ellipse(20, 12.5, 4.4, 5.5, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#a8703f';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(20, 12.5, 2.2, 2.8, 0, 0, TAU);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.3)';
    g.fillRect(4, 8.5, 12, 1.6);
  });
  const coal = makeSprite(24, 24, 12, 12, (g) => {
    // a small chunk behind the lump
    g.fillStyle = '#1a1d23';
    poly(g, [2, 18, 4, 13, 9, 12, 11, 17, 7, 21.5]);
    g.fillStyle = '#3a414d';
    poly(g, [4, 13, 9, 12, 7, 15]);
    // the lump: faceted, lit from the top left
    const lump = [5, 13, 8, 5, 15, 2.5, 21, 7, 22, 15, 16, 21.5, 8, 20];
    const body = g.createLinearGradient(6, 3, 18, 22);
    body.addColorStop(0, '#4a5260');
    body.addColorStop(0.45, '#262a32');
    body.addColorStop(1, '#0e1014');
    g.fillStyle = body;
    poly(g, lump);
    const top = g.createLinearGradient(8, 3, 15, 10);
    top.addColorStop(0, '#8a95a7');
    top.addColorStop(1, '#4d5563');
    g.fillStyle = top;
    poly(g, [8, 5, 15, 2.5, 16, 9, 10, 11]);
    g.fillStyle = '#333844';
    poly(g, [15, 2.5, 21, 7, 17.5, 11, 16, 9]);
    g.fillStyle = '#2a2f38';
    poly(g, [5, 13, 8, 5, 10, 11]);
    g.strokeStyle = 'rgba(200,218,240,.6)';
    g.lineWidth = 0.8;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(5, 13);
    g.lineTo(8, 5);
    g.lineTo(15, 2.5);
    g.lineTo(21, 7);
    g.moveTo(10, 11);
    g.lineTo(16, 9);
    g.lineTo(15, 2.5);
    g.stroke();
    // the ember seam: a warm glow inside the lump and a hot crack
    g.save();
    poly(g, lump, false);
    g.clip();
    const glow = g.createRadialGradient(16, 16, 0, 16, 16, 7.5);
    glow.addColorStop(0, 'rgba(255,140,50,.85)');
    glow.addColorStop(1, 'rgba(255,70,20,0)');
    g.fillStyle = glow;
    g.fillRect(8, 8, 16, 16);
    g.restore();
    g.lineCap = 'round';
    for (const [col, w] of [
      ['#ff7a2e', 1.8],
      ['#ffc46a', 1.1],
      ['#fff3d0', 0.5],
    ] as const) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(11, 18);
      g.lineTo(14, 15.2);
      g.lineTo(16.6, 16.6);
      g.lineTo(19.8, 12.8);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.fillRect(10, 5.4, 1.7, 1.7);
  });
  const gem = makeSprite(24, 24, 12, 12, (g) => {
    const gr = g.createLinearGradient(0, 3, 0, 21);
    gr.addColorStop(0, '#f2fcff');
    gr.addColorStop(1, '#3aa8e0');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(12, 2);
    g.lineTo(20, 9);
    g.lineTo(12, 22);
    g.lineTo(4, 9);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.65)';
    g.beginPath();
    g.moveTo(12, 2);
    g.lineTo(12, 22);
    g.lineTo(4, 9);
    g.closePath();
    g.fill();
  });
  const person = makeSprite(24, 24, 12, 12, (g) => {
    g.fillStyle = '#ffcf9f';
    g.beginPath();
    g.arc(12, 7, 4.2, 0, TAU);
    g.fill();
    g.fillStyle = '#8fd6ff';
    rr(g, 5, 12, 14, 10, 5);
    g.fill();
    g.fillStyle = '#e8f6ff';
    g.fillRect(5, 12, 14, 2.5);
  });
  const flame = makeSprite(24, 24, 12, 12, (g) => {
    const gr = g.createLinearGradient(0, 2, 0, 22);
    gr.addColorStop(0, '#fff1c4');
    gr.addColorStop(0.5, '#ffa155');
    gr.addColorStop(1, '#ff4a1a');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(12, 2);
    g.bezierCurveTo(19, 9, 20, 14, 18, 18);
    g.quadraticCurveTo(12, 24, 6, 18);
    g.bezierCurveTo(4, 14, 6, 10, 9, 8);
    g.quadraticCurveTo(10, 12, 12, 12);
    g.quadraticCurveTo(13, 7, 12, 2);
    g.fill();
  });
  const meat = makeSprite(26, 24, 13, 12, (g) => {
    g.fillStyle = '#f3ecdf';
    g.beginPath();
    g.ellipse(5, 17, 3, 3, 0, 0, TAU);
    g.ellipse(4, 13, 2.6, 2.6, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#e8dcc6';
    g.fillRect(4, 13, 9, 4);
    const gr = g.createRadialGradient(15, 10, 1, 16, 11, 9);
    gr.addColorStop(0, '#ff9a7a');
    gr.addColorStop(1, '#b8442a');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(16, 11, 9, 7.5, -0.4, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.4)';
    g.beginPath();
    g.ellipse(13, 8, 3, 1.6, -0.4, 0, TAU);
    g.fill();
  });
  const tome = makeSprite(24, 24, 12, 12, (g) => {
    g.fillStyle = '#3a6fb0';
    rr(g, 4, 3, 16, 19, 2);
    g.fill();
    g.fillStyle = '#e8eef6';
    g.fillRect(17, 5, 3, 15);
    g.fillStyle = '#ffcf6a';
    g.beginPath();
    g.moveTo(12, 8);
    g.lineTo(14, 12);
    g.lineTo(12, 16);
    g.lineTo(10, 12);
    g.closePath();
    g.fill();
  });
  const speed = makeSprite(24, 24, 12, 12, (g) => {
    g.fillStyle = '#ffcf6a';
    g.beginPath();
    g.arc(12, 13, 9, 0, TAU);
    g.fill();
    g.fillStyle = '#3a2a10';
    g.beginPath();
    g.arc(12, 13, 7, 0, TAU);
    g.fill();
    g.strokeStyle = '#ffcf6a';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(12, 13);
    g.lineTo(12, 8);
    g.moveTo(12, 13);
    g.lineTo(15.5, 15);
    g.stroke();
    g.fillStyle = '#ffcf6a';
    g.fillRect(10, 2, 4, 3);
  });
  const shard = makeSprite(24, 24, 12, 12, (g) => {
    const gr = g.createLinearGradient(0, 2, 0, 22);
    gr.addColorStop(0, '#ffe2c4');
    gr.addColorStop(1, '#ff7a3a');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(12, 2);
    g.lineTo(18, 10);
    g.lineTo(14, 22);
    g.lineTo(8, 20);
    g.lineTo(6, 9);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.beginPath();
    g.moveTo(12, 2);
    g.lineTo(12, 20);
    g.lineTo(6, 9);
    g.closePath();
    g.fill();
  });
  const pass = makeSprite(24, 24, 12, 12, (g) => {
    g.fillStyle = '#ff8a3d';
    rr(g, 3, 6, 18, 12, 3);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '900 8px Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif';
    g.textAlign = 'center';
    g.fillText('XP', 12, 15);
  });
  const alloy = makeSprite(24, 24, 12, 12, (g) => {
    const gr = g.createLinearGradient(0, 4, 0, 20);
    gr.addColorStop(0, '#eef6fc');
    gr.addColorStop(1, '#7f93a8');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(4, 10);
    g.lineTo(9, 6);
    g.lineTo(20, 6);
    g.lineTo(20, 14);
    g.lineTo(15, 18);
    g.lineTo(4, 18);
    g.closePath();
    g.fill();
    g.fillStyle = '#5f7388';
    g.beginPath();
    g.moveTo(15, 10);
    g.lineTo(20, 6);
    g.lineTo(20, 14);
    g.lineTo(15, 18);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.75)';
    g.beginPath();
    g.moveTo(4, 10);
    g.lineTo(9, 6);
    g.lineTo(20, 6);
    g.lineTo(15, 10);
    g.closePath();
    g.fill();
    g.fillStyle = '#8fe3ff';
    g.fillRect(7, 12, 5, 1.5);
  });
  const food = makeSprite(24, 24, 12, 12, (g) => {
    g.fillStyle = '#7fc8e8';
    g.beginPath();
    g.ellipse(11, 12, 7.5, 4.6, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(17, 12);
    g.lineTo(22, 7.5);
    g.lineTo(22, 16.5);
    g.closePath();
    g.fill();
    g.fillStyle = '#d8f2ff';
    g.beginPath();
    g.ellipse(10, 10.6, 5, 1.6, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#16344c';
    g.beginPath();
    g.arc(7, 11, 1.2, 0, TAU);
    g.fill();
  });
  const xp = makeSprite(24, 24, 12, 12, (g) => {
    g.fillStyle = '#ffd27a';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 4.2 : 9.5;
      g.lineTo(12 + Math.cos(a) * r, 12.5 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.6)';
    g.beginPath();
    g.arc(10, 10, 2, 0, TAU);
    g.fill();
  });
  const shield = makeSprite(24, 24, 12, 12, (g) => {
    const gr = g.createLinearGradient(0, 3, 0, 22);
    gr.addColorStop(0, '#bfe0ff');
    gr.addColorStop(1, '#2f6fb8');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(12, 2.5);
    g.lineTo(20, 5.5);
    g.quadraticCurveTo(20, 16, 12, 21.5);
    g.quadraticCurveTo(4, 16, 4, 5.5);
    g.closePath();
    g.fill();
    g.strokeStyle = '#eaf5ff';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(12, 5);
    g.lineTo(12, 19);
    g.moveTo(6.5, 9.5);
    g.lineTo(17.5, 9.5);
    g.stroke();
  });
  const lance = makeSprite(24, 24, 12, 12, (g) => {
    g.strokeStyle = '#8a5a34';
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(4, 21);
    g.lineTo(17, 8);
    g.stroke();
    g.fillStyle = '#ffd9a8';
    g.beginPath();
    g.moveTo(21.5, 2.5);
    g.lineTo(15, 6.5);
    g.lineTo(17.5, 9);
    g.closePath();
    g.fill();
    g.fillStyle = '#ff8a3d';
    g.beginPath();
    g.moveTo(15, 9.5);
    g.lineTo(10, 8.5);
    g.lineTo(12.5, 12.5);
    g.closePath();
    g.fill();
  });
  const bow = makeSprite(24, 24, 12, 12, (g) => {
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(6, 18);
    g.lineTo(18, 6);
    g.stroke();
    g.strokeStyle = '#8ee6a8';
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(12, 12, 8, -2.4, 0.85);
    g.stroke();
    g.strokeStyle = '#e8f6ff';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(5.6, 6.8);
    g.lineTo(17.4, 18.2);
    g.stroke();
    g.fillStyle = '#e8f6ff';
    g.beginPath();
    g.moveTo(19.5, 4.5);
    g.lineTo(15.5, 5.5);
    g.lineTo(18.5, 8.5);
    g.closePath();
    g.fill();
  });
  const tok = makeSprite(24, 24, 12, 12, (g) => {
    const gr = g.createRadialGradient(10, 9, 2, 12, 12, 11);
    gr.addColorStop(0, '#f4ecff');
    gr.addColorStop(1, '#8a6ad8');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(12, 12, 10, 0, TAU);
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      g.beginPath();
      g.moveTo(12 + Math.cos(a) * 6, 12 + Math.sin(a) * 6);
      g.lineTo(12 - Math.cos(a) * 6, 12 - Math.sin(a) * 6);
      g.stroke();
    }
  });
  const bait = makeSprite(24, 24, 12, 12, (g) => {
    g.strokeStyle = '#d8dfe6';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(12, 2);
    g.lineTo(12, 8);
    g.stroke();
    g.fillStyle = '#ff6a4a';
    g.beginPath();
    g.ellipse(12, 13, 5, 6.5, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(12, 16, 5, 3.5, 0, 0, Math.PI);
    g.fill();
    g.strokeStyle = '#c3ccd6';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(12, 20, 2.6, 0, Math.PI);
    g.stroke();
  });
  const acoin = makeSprite(24, 24, 12, 12, (g) => {
    const gr = g.createLinearGradient(0, 2, 0, 22);
    gr.addColorStop(0, '#c8f5df');
    gr.addColorStop(1, '#3fae7a');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(12, 12, 10, 0, TAU);
    g.fill();
    g.fillStyle = '#0f3d2a';
    g.beginPath();
    g.moveTo(12, 6);
    g.lineTo(17, 8);
    g.quadraticCurveTo(17, 15, 12, 18);
    g.quadraticCurveTo(7, 15, 7, 8);
    g.closePath();
    g.fill();
    g.fillStyle = '#c8f5df';
    g.fillRect(11, 9, 2, 6);
  });
  return {
    wood,
    coal,
    gem,
    person,
    flame,
    meat,
    tome,
    speed,
    shard,
    pass,
    alloy,
    food,
    xp,
    shield,
    lance,
    bow,
    tok,
    bait,
    acoin,
  };
}

// ------------------------------------------------------------------------------------------- world objects

function paintWorldObjects() {
  const stump = makeSprite(40, 30, 20, 22, (g) => {
    shadowE(g, 21, 22, 14, 4);
    g.fillStyle = '#6b4a30';
    g.fillRect(10, 9, 20, 13);
    g.fillStyle = '#c8996a';
    g.beginPath();
    g.ellipse(20, 9, 10, 4, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#8a6440';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(20, 9, 6, 2.4, 0, 0, TAU);
    g.stroke();
  });
  const coal = makeSprite(80, 62, 40, 50, (g) => {
    shadowE(g, 42, 50, 34, 8);
    rockCluster(g, 40, 48);
    for (const p of [
      [-14, -14, 9],
      [4, -20, 11],
      [18, -10, 7],
      [-2, -8, 6],
    ] as const) {
      const x = 40 + p[0];
      const y = 48 + p[1];
      const r = p[2];
      const body = g.createLinearGradient(x - r, y - r, x + r, y + r);
      body.addColorStop(0, '#2e333c');
      body.addColorStop(1, '#0c0d11');
      g.fillStyle = body;
      poly(g, [x - r, y, x - r * 0.4, y - r, x + r * 0.6, y - r * 0.8, x + r, y + r * 0.3, x, y + r * 0.6]);
      const top = g.createLinearGradient(x - r * 0.4, y - r, x, y - r * 0.2);
      top.addColorStop(0, '#7f8a9b');
      top.addColorStop(1, '#454c58');
      g.fillStyle = top;
      poly(g, [x - r * 0.4, y - r, x + r * 0.6, y - r * 0.8, x, y - r * 0.2]);
      g.strokeStyle = 'rgba(200,218,240,.5)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x - r, y);
      g.lineTo(x - r * 0.4, y - r);
      g.lineTo(x + r * 0.6, y - r * 0.8);
      g.stroke();
    }
    // a few lumps still glow from the heat below
    for (const [x, y, r] of [
      [33, 40, 4.5],
      [50, 33, 3.5],
    ] as const) {
      const glow = g.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, 'rgba(255,190,100,.95)');
      glow.addColorStop(0.5, 'rgba(255,110,40,.6)');
      glow.addColorStop(1, 'rgba(255,70,20,0)');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#fff';
    for (const s of [
      [30, 30],
      [47, 25],
      [57, 37],
    ] as const) {
      g.globalAlpha = 0.85;
      g.fillRect(s[0], s[1], 2, 2);
    }
    g.globalAlpha = 1;
  });
  const coalEmpty = makeSprite(80, 62, 40, 50, (g) => {
    shadowE(g, 42, 50, 34, 8);
    rockCluster(g, 40, 48);
  });
  const rock = makeSprite(64, 44, 32, 36, (g) => {
    shadowE(g, 34, 36, 26, 6);
    rockCluster(g, 32, 34);
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.beginPath();
    g.ellipse(30, 22, 14, 4, 0, 0, TAU);
    g.ellipse(39, 19, 10, 3, 0, 0, TAU);
    g.fill();
  });
  const iceSurv = iceBlock((g, cx, b) => {
    g.fillStyle = 'rgba(34,54,84,0.72)';
    g.beginPath();
    g.arc(cx, b - 38, 6.5, 0, TAU);
    g.fill();
    rr(g, cx - 9, b - 31, 18, 24, 7);
    g.fill();
    g.fillRect(cx - 8, b - 9, 6, 7);
    g.fillRect(cx + 2, b - 9, 6, 7);
    g.strokeStyle = 'rgba(34,54,84,.72)';
    g.lineWidth = 3.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 9, b - 27);
    g.lineTo(cx - 15, b - 18);
    g.moveTo(cx + 9, b - 27);
    g.lineTo(cx + 14, b - 37);
    g.stroke();
  });
  const iceChest = iceBlock((g, cx, b) => {
    g.globalAlpha = 0.85;
    chestShape(g, cx, b - 6, 0.85);
    g.globalAlpha = 1;
  });
  const chest = makeSprite(50, 40, 25, 32, (g) => {
    shadowE(g, 26, 32, 20, 5);
    chestShape(g, 25, 32, 1);
  });
  const chestOpen = makeSprite(50, 44, 25, 36, (g) => {
    shadowE(g, 26, 36, 20, 5);
    g.save();
    g.translate(25, 36);
    const gr = g.createLinearGradient(0, -26, 0, 0);
    gr.addColorStop(0, '#9a6a40');
    gr.addColorStop(1, '#5e3d24');
    g.fillStyle = gr;
    rr(g, -18, -20, 36, 20, 3);
    g.fill();
    g.fillStyle = '#2a1a10';
    rr(g, -16, -22, 32, 6, 2);
    g.fill();
    g.fillStyle = '#7d5232';
    g.save();
    g.translate(0, -22);
    g.rotate(-0.25);
    rr(g, -19, -16, 38, 12, 5);
    g.fill();
    g.restore();
    g.fillStyle = '#3f8fb0';
    g.fillRect(-12, -20, 4, 20);
    g.fillRect(8, -20, 4, 20);
    g.restore();
  });
  const bigChest = makeSprite(70, 56, 35, 46, (g) => {
    shadowE(g, 36, 46, 28, 7);
    chestShape(g, 35, 46, 1.4);
    g.fillStyle = '#ffcf6a';
    g.beginPath();
    g.arc(35, 24, 3, 0, TAU);
    g.fill();
  });
  const podBase = (g: G, cx: number, b: number) => {
    shadowE(g, cx + 4, b, 40, 9);
    g.fillStyle = '#4b5866';
    rr(g, cx - 38, b - 14, 76, 14, 5);
    g.fill();
    const fg = g.createLinearGradient(cx - 30, 0, cx + 30, 0);
    fg.addColorStop(0, '#3a4654');
    fg.addColorStop(0.5, '#7d8b99');
    fg.addColorStop(1, '#33404d');
    g.fillStyle = fg;
    rr(g, cx - 28, b - 118, 56, 108, 26);
    g.fill();
  };
  const pod = makeSprite(96, 136, 48, 126, (g) => {
    const cx = 48;
    const b = 126;
    podBase(g, cx, b);
    const gl = g.createLinearGradient(0, b - 108, 0, b - 22);
    gl.addColorStop(0, 'rgba(220,245,255,0.9)');
    gl.addColorStop(1, 'rgba(140,200,240,0.85)');
    g.fillStyle = gl;
    rr(g, cx - 20, b - 108, 40, 86, 20);
    g.fill();
    g.fillStyle = 'rgba(30,50,80,0.7)';
    g.beginPath();
    g.arc(cx, b - 84, 7, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(cx - 12, b - 74);
    g.lineTo(cx + 12, b - 74);
    g.lineTo(cx + 15, b - 32);
    g.lineTo(cx - 15, b - 32);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    rr(g, cx - 15, b - 102, 6, 60, 3);
    g.fill();
    g.fillStyle = '#8fe3ff';
    g.beginPath();
    g.arc(cx, b - 114, 4, 0, TAU);
    g.fill();
    g.strokeStyle = '#2a333d';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx - 28, b - 40);
    g.quadraticCurveTo(cx - 44, b - 30, cx - 40, b - 6);
    g.moveTo(cx + 28, b - 60);
    g.quadraticCurveTo(cx + 46, b - 40, cx + 40, b - 6);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.ellipse(cx - 6, b - 118, 18, 4, 0, 0, TAU);
    g.fill();
  });
  const podOpen = makeSprite(110, 136, 48, 126, (g) => {
    const cx = 48;
    const b = 126;
    podBase(g, cx, b);
    g.fillStyle = '#16222e';
    rr(g, cx - 20, b - 108, 40, 86, 20);
    g.fill();
    g.fillStyle = 'rgba(143,227,255,0.35)';
    rr(g, cx - 16, b - 100, 32, 70, 16);
    g.fill();
    g.fillStyle = 'rgba(200,240,255,0.55)';
    g.save();
    g.translate(cx + 22, b - 64);
    g.rotate(0.5);
    rr(g, 0, -43, 22, 86, 11);
    g.fill();
    g.restore();
  });
  const den = makeSprite(160, 104, 80, 90, (g) => {
    const cx = 80;
    const b = 90;
    shadowE(g, cx + 4, b, 70, 12);
    const gr = g.createLinearGradient(0, b - 80, 0, b);
    gr.addColorStop(0, '#f6fbff');
    gr.addColorStop(1, '#a9c4da');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(cx - 72, b);
    g.quadraticCurveTo(cx - 60, b - 70, cx - 10, b - 78);
    g.quadraticCurveTo(cx + 50, b - 82, cx + 72, b);
    g.closePath();
    g.fill();
    g.fillStyle = '#152434';
    g.beginPath();
    g.ellipse(cx, b - 16, 30, 24, 0, Math.PI, 0);
    g.lineTo(cx + 30, b);
    g.lineTo(cx - 30, b);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(200,235,255,.95)';
    for (let k = 0; k < 6; k++) {
      const x = cx - 24 + k * 10;
      g.beginPath();
      g.moveTo(x - 3, b - 36 + Math.abs(k - 2.5) * 2);
      g.lineTo(x + 3, b - 36 + Math.abs(k - 2.5) * 2);
      g.lineTo(x, b - 24 + Math.random() * 6);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#8fe3ff';
    g.globalAlpha = 0.8;
    g.beginPath();
    g.arc(cx - 8, b - 12, 2, 0, TAU);
    g.arc(cx + 4, b - 12, 2, 0, TAU);
    g.fill();
  });
  const tent = makeSprite(90, 70, 45, 60, (g) => {
    const cx = 45;
    const b = 60;
    shadowE(g, cx + 4, b, 38, 7);
    const gr = g.createLinearGradient(cx - 36, 0, cx + 36, 0);
    gr.addColorStop(0, '#c9b48e');
    gr.addColorStop(0.5, '#e8d8b6');
    gr.addColorStop(1, '#b09a74');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(cx - 36, b);
    g.lineTo(cx, b - 48);
    g.lineTo(cx + 36, b);
    g.closePath();
    g.fill();
    g.fillStyle = '#3a2a1c';
    g.beginPath();
    g.moveTo(cx - 9, b);
    g.lineTo(cx, b - 26);
    g.lineTo(cx + 9, b);
    g.closePath();
    g.fill();
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(cx - 4, b - 54);
    g.lineTo(cx + 2, b - 44);
    g.moveTo(cx + 4, b - 54);
    g.lineTo(cx - 2, b - 44);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.moveTo(cx - 20, b - 24);
    g.quadraticCurveTo(cx - 8, b - 40, cx, b - 48);
    g.lineTo(cx + 6, b - 40);
    g.quadraticCurveTo(cx - 6, b - 34, cx - 20, b - 24);
    g.fill();
  });
  return {
    stump,
    coal,
    coalEmpty,
    rock,
    iceSurv,
    iceChest,
    chest,
    chestOpen,
    bigChest,
    pod,
    podOpen,
    den,
    tent,
  };
}

// ------------------------------------------------------------------------------------------- buildings

function paintBuildings() {
  const furnace = makeSprite(230, 256, 115, 236, (g) => {
    const cx = 115;
    const b = 236;
    shadowE(g, cx + 6, b - 4, 104, 26, 0.3);
    const bs = g.createLinearGradient(0, b - 44, 0, b);
    bs.addColorStop(0, '#8e9aa7');
    bs.addColorStop(1, '#535e6a');
    g.fillStyle = bs;
    g.beginPath();
    g.ellipse(cx, b - 16, 96, 25, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#a3afbb';
    g.beginPath();
    g.ellipse(cx, b - 26, 88, 21, 0, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(40,50,62,.35)';
    g.lineWidth = 1.4;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 56, b - 26 + Math.sin(a) * 13);
      g.lineTo(cx + Math.cos(a) * 88, b - 26 + Math.sin(a) * 21);
      g.stroke();
    }
    g.beginPath();
    g.ellipse(cx, b - 26, 56, 13, 0, 0, TAU);
    g.stroke();
    const ch = g.createLinearGradient(cx + 22, 0, cx + 48, 0);
    ch.addColorStop(0, '#2b323b');
    ch.addColorStop(1, '#59636f');
    g.fillStyle = ch;
    g.fillRect(cx + 24, b - 232, 24, 124);
    g.fillStyle = '#c27a42';
    g.fillRect(cx + 20, b - 236, 32, 9);
    g.fillRect(cx + 22, b - 186, 28, 5);
    const bd = g.createLinearGradient(cx - 62, 0, cx + 62, 0);
    bd.addColorStop(0, '#232a33');
    bd.addColorStop(0.45, '#5d6875');
    bd.addColorStop(1, '#272e37');
    g.fillStyle = bd;
    g.beginPath();
    g.moveTo(cx - 60, b - 32);
    g.lineTo(cx - 60, b - 122);
    g.quadraticCurveTo(cx - 60, b - 172, cx, b - 174);
    g.quadraticCurveTo(cx + 60, b - 172, cx + 60, b - 122);
    g.lineTo(cx + 60, b - 32);
    g.closePath();
    g.fill();
    for (const y of [b - 48, b - 98, b - 140]) {
      g.fillStyle = '#c27a42';
      g.fillRect(cx - 60, y, 120, 7);
      g.fillStyle = 'rgba(255,220,180,.35)';
      g.fillRect(cx - 60, y, 120, 2);
    }
    g.fillStyle = '#8b949e';
    for (let k = 0; k < 10; k++) {
      g.beginPath();
      g.arc(cx - 54 + k * 12, b - 36, 1.6, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#120a08';
    g.beginPath();
    g.moveTo(cx - 32, b - 32);
    g.lineTo(cx - 32, b - 76);
    g.quadraticCurveTo(cx, b - 108, cx + 32, b - 76);
    g.lineTo(cx + 32, b - 32);
    g.closePath();
    g.fill();
    g.fillStyle = '#3a434e';
    g.beginPath();
    g.ellipse(cx, b - 170, 36, 10, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#c27a42';
    g.beginPath();
    g.ellipse(cx, b - 175, 20, 6, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#4a535e';
    g.lineWidth = 8;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 60, b - 112);
    g.quadraticCurveTo(cx - 90, b - 100, cx - 88, b - 40);
    g.moveTo(cx + 60, b - 84);
    g.quadraticCurveTo(cx + 86, b - 76, cx + 84, b - 38);
    g.stroke();
    // premium detail: stone blocks on the base, riveted plates, a lit dome, an iron door arch
    const rivet = (x: number, y: number, r = 1.3): void => {
      g.fillStyle = 'rgba(12,16,24,0.55)';
      g.beginPath();
      g.arc(x + 0.35, y + 0.45, r, 0, TAU);
      g.fill();
      g.fillStyle = '#c3ccd6';
      g.beginPath();
      g.arc(x - 0.25, y - 0.25, r * 0.62, 0, TAU);
      g.fill();
    };
    const seam = (x0: number, y0: number, x1: number, y1: number, qx = (x0 + x1) / 2, qy = (y0 + y1) / 2) => {
      g.strokeStyle = 'rgba(10,14,22,0.55)';
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(qx, qy, x1, y1);
      g.stroke();
      g.strokeStyle = 'rgba(200,214,228,0.28)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(x0 + 1.2, y0);
      g.quadraticCurveTo(qx + 1.2, qy, x1 + 1.2, y1);
      g.stroke();
    };
    // the base's side band: dressed stone blocks
    for (let k = 1; k < 12; k++) {
      const a = (k / 12) * Math.PI;
      const x0 = cx + Math.cos(a) * 88;
      const y0 = b - 26 + Math.sin(a) * 21;
      const x1 = cx + Math.cos(a) * 95;
      const y1 = b - 16 + Math.sin(a) * 24.4;
      g.strokeStyle = 'rgba(28,36,48,0.45)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(cx, b - 26, 88, 21, 0, 0.15, Math.PI - 0.15);
    g.stroke();
    // the body: plate seams with rivets, clipped to its shape
    g.save();
    g.beginPath();
    g.moveTo(cx - 60, b - 32);
    g.lineTo(cx - 60, b - 122);
    g.quadraticCurveTo(cx - 60, b - 172, cx, b - 174);
    g.quadraticCurveTo(cx + 60, b - 172, cx + 60, b - 122);
    g.lineTo(cx + 60, b - 32);
    g.closePath();
    g.clip();
    for (const x of [cx - 38, cx - 13, cx + 13, cx + 38]) {
      seam(x, b - 133, x, b - 98);
      for (let y = b - 129; y < b - 100; y += 8) rivet(x - 3.5, y, 1);
    }
    for (const x of [cx - 47, cx + 47]) {
      seam(x, b - 91, x, b - 48);
      for (let y = b - 86; y < b - 50; y += 8) rivet(x - 3.5, y, 1);
    }
    // dome meridians, converging on the cap
    for (const k of [-2, -1, 0, 1, 2]) seam(cx + k * 24, b - 140, cx + k * 9, b - 166, cx + k * 20, b - 158);
    // the body's light: a soft specular on the upper left, a vertical sheen, shade on the right
    const sp = g.createRadialGradient(cx - 28, b - 152, 2, cx - 28, b - 152, 34);
    sp.addColorStop(0, 'rgba(235,244,255,0.42)');
    sp.addColorStop(1, 'rgba(235,244,255,0)');
    g.fillStyle = sp;
    g.fillRect(cx - 62, b - 190, 70, 70);
    const sh = g.createLinearGradient(cx - 60, 0, cx + 60, 0);
    sh.addColorStop(0, 'rgba(255,255,255,0)');
    sh.addColorStop(0.18, 'rgba(230,240,255,0.16)');
    sh.addColorStop(0.3, 'rgba(255,255,255,0)');
    sh.addColorStop(0.8, 'rgba(8,12,24,0)');
    sh.addColorStop(1, 'rgba(8,12,24,0.3)');
    g.fillStyle = sh;
    g.fillRect(cx - 60, b - 176, 120, 146);
    g.restore();
    // rivets along every copper band
    for (const y of [b - 48, b - 98, b - 140])
      for (let x = cx - 55; x <= cx + 55; x += 10)
        if (y !== b - 48 || Math.abs(x - cx) > 36) rivet(x, y + 3.6);
    // the iron door arch: a thick riveted frame and a copper keystone
    const arch = (): void => {
      g.beginPath();
      g.moveTo(cx - 32, b - 32);
      g.lineTo(cx - 32, b - 76);
      g.quadraticCurveTo(cx, b - 108, cx + 32, b - 76);
      g.lineTo(cx + 32, b - 32);
    };
    g.lineJoin = 'round';
    g.strokeStyle = '#1f252d';
    g.lineWidth = 9;
    arch();
    g.stroke();
    g.strokeStyle = '#59636f';
    g.lineWidth = 5;
    arch();
    g.stroke();
    for (const y of [b - 40, b - 56, b - 70]) {
      rivet(cx - 32, y, 1.1);
      rivet(cx + 32, y, 1.1);
    }
    for (const t of [0.22, 0.78]) {
      const x = (1 - t) * (1 - t) * (cx - 32) + 2 * t * (1 - t) * cx + t * t * (cx + 32);
      const y = (1 - t) * (1 - t) * (b - 76) + 2 * t * (1 - t) * (b - 108) + t * t * (b - 76);
      rivet(x, y, 1.1);
    }
    g.fillStyle = '#c27a42';
    g.beginPath();
    g.moveTo(cx - 6, b - 98);
    g.lineTo(cx + 6, b - 98);
    g.lineTo(cx + 4, b - 88);
    g.lineTo(cx - 4, b - 88);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,225,190,0.55)';
    g.fillRect(cx - 5, b - 98, 10, 1.6);
    // the chimney: a seam, rivets on its bands, soot at the top
    seam(cx + 36, b - 226, cx + 36, b - 168);
    for (let x = cx + 25; x <= cx + 47; x += 5.5) rivet(x, b - 183.5, 1);
    const soot = g.createLinearGradient(0, b - 228, 0, b - 200);
    soot.addColorStop(0, 'rgba(10,10,14,0.55)');
    soot.addColorStop(1, 'rgba(10,10,14,0)');
    g.fillStyle = soot;
    g.fillRect(cx + 24, b - 227, 24, 27);
    // the steam pipes: a lit edge and copper flanges
    g.strokeStyle = '#8d98a4';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - 60, b - 115);
    g.quadraticCurveTo(cx - 93, b - 103, cx - 91, b - 42);
    g.moveTo(cx + 60, b - 87);
    g.quadraticCurveTo(cx + 83, b - 80, cx + 81, b - 40);
    g.stroke();
    for (const [x, y, r] of [
      [cx - 62, b - 112, 6],
      [cx - 88, b - 42, 6.5],
      [cx + 62, b - 84, 6],
      [cx + 84, b - 40, 6.5],
    ] as const) {
      g.fillStyle = '#c27a42';
      g.beginPath();
      g.ellipse(x, y, r, r * 0.42, 0, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,225,190,0.5)';
      g.beginPath();
      g.ellipse(x - 0.5, y - 0.6, r * 0.8, r * 0.22, 0, Math.PI, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.beginPath();
    g.ellipse(cx - 12, b - 170, 30, 6, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(cx + 36, b - 234, 14, 3.5, 0, 0, TAU);
    g.fill();
  });
  const blade = makeSprite(40, 40, 20, 20, (g) => {
    g.fillStyle = '#b8c4d0';
    g.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU;
      const r = k % 2 ? 14 : 18;
      g.lineTo(20 + Math.cos(a) * r, 20 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    g.fillStyle = '#55606c';
    g.beginPath();
    g.arc(20, 20, 4, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.beginPath();
    g.arc(16, 16, 5, 0, TAU);
    g.fill();
  });
  return {
    furnace,
    blade,
  };
}

/** Every building gets the premium finish; the saw blade spins, so its light is not baked in. */
function finishAll<T extends Record<string, SpriteDef>>(set: T): T {
  for (const [k, sp] of Object.entries(set))
    if (k !== 'blade') finishBuilding(sp, { outline: k === 'pylon' ? 0.7 : 1 });
  return set;
}

/**
 * Paint every ICON and SPR sprite (prototype buildSprites 1–4). Call once at boot. `buildingSS` is
 * the buildings' supersampling: more than `SS` where they are drawn at more device pixels than that.
 */
export function buildSpriteAtlas(opts: { buildingSS?: number } = {}): SpriteAtlas {
  const ICON = paintIcons();
  const SPR: SpriteAtlasSPR = {
    pineF: [pineSprite(true, 0), pineSprite(true, 1)],
    pine: [pineSprite(false, 0), pineSprite(false, 1)],
    ...paintWorldObjects(),
    ...withSupersampling(opts.buildingSS ?? SS, () =>
      finishAll({ ...paintBuildings(), ...paintTown(), ...paintIndustry() }),
    ),
  };
  return { ICON, SPR };
}
