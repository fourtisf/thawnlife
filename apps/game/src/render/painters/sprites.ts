/**
 * Static sprite painters, ported from the prototype's buildSprites / buildSprites2 / buildSprites3 /
 * buildSprites4. Each painter runs once at boot into an offscreen canvas (`makeSprite`, 2× supersampled);
 * the renderer uploads them as textures. Shapes, colours, sizes and anchors match the prototype exactly.
 * A few painters use Math.random for cosmetic variation (icicle lengths), as the prototype does.
 */
import { TAU, makeSprite, rr, shadowE, type SpriteDef } from '../ctx';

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
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.beginPath();
    g.ellipse(cx - 12, b - 170, 30, 6, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(cx + 36, b - 234, 14, 3.5, 0, 0, TAU);
    g.fill();
  });
  const sawmill = makeSprite(160, 136, 80, 122, (g) => {
    const cx = 80;
    const b = 122;
    shadowE(g, cx + 6, b, 70, 13);
    for (let r = 0; r < 3; r++)
      for (let k = 0; k < 4 - r; k++) {
        const x = cx - 66 + k * 13 + r * 6.5;
        const y = b - 8 - r * 11;
        g.fillStyle = '#7a4e2c';
        g.beginPath();
        g.arc(x, y, 6.5, 0, TAU);
        g.fill();
        g.fillStyle = '#e0b47c';
        g.beginPath();
        g.arc(x, y, 4.6, 0, TAU);
        g.fill();
      }
    const wg = g.createLinearGradient(0, b - 66, 0, b);
    wg.addColorStop(0, '#8a603c');
    wg.addColorStop(1, '#5f3f26');
    g.fillStyle = wg;
    g.fillRect(cx - 36, b - 64, 72, 60);
    g.strokeStyle = 'rgba(40,25,12,.45)';
    g.lineWidth = 1;
    for (let y = b - 58; y < b; y += 8) {
      g.beginPath();
      g.moveTo(cx - 36, y);
      g.lineTo(cx + 36, y);
      g.stroke();
    }
    g.fillStyle = '#2a1a10';
    rr(g, cx - 10, b - 34, 20, 30, 3);
    g.fill();
    g.fillStyle = '#4a2f1c';
    g.beginPath();
    g.moveTo(cx - 46, b - 60);
    g.lineTo(cx, b - 98);
    g.lineTo(cx + 46, b - 60);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.moveTo(cx - 44, b - 62);
    g.lineTo(cx, b - 98);
    g.lineTo(cx + 44, b - 62);
    g.lineTo(cx + 34, b - 62);
    g.lineTo(cx, b - 88);
    g.lineTo(cx - 34, b - 62);
    g.closePath();
    g.fill();
    g.fillStyle = '#6d7884';
    g.fillRect(cx + 40, b - 34, 30, 6);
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
  const shelter = makeSprite(170, 130, 85, 116, (g) => {
    const cx = 85;
    const b = 116;
    shadowE(g, cx + 6, b, 74, 14);
    const gr = g.createLinearGradient(cx - 70, 0, cx + 70, 0);
    gr.addColorStop(0, '#a8916c');
    gr.addColorStop(0.5, '#dcc9a4');
    gr.addColorStop(1, '#9a845f');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(cx - 70, b - 4);
    g.quadraticCurveTo(cx - 66, b - 86, cx, b - 90);
    g.quadraticCurveTo(cx + 66, b - 86, cx + 70, b - 4);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(90,60,30,.5)';
    g.lineWidth = 1.4;
    for (let k = -3; k <= 3; k++) {
      g.beginPath();
      g.moveTo(cx + k * 18, b - 4);
      g.quadraticCurveTo(cx + k * 12, b - 60, cx, b - 88);
      g.stroke();
    }
    g.fillStyle = '#3a2a1c';
    rr(g, cx - 14, b - 40, 28, 36, 12);
    g.fill();
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx - 8, b - 98);
    g.lineTo(cx + 2, b - 84);
    g.moveTo(cx + 8, b - 98);
    g.lineTo(cx - 2, b - 84);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.moveTo(cx - 56, b - 50);
    g.quadraticCurveTo(cx - 40, b - 82, cx, b - 88);
    g.quadraticCurveTo(cx + 38, b - 84, cx + 50, b - 58);
    g.quadraticCurveTo(cx + 10, b - 74, cx - 56, b - 50);
    g.fill();
  });
  const pylon = makeSprite(84, 176, 42, 166, (g) => {
    const cx = 42;
    const b = 166;
    shadowE(g, cx + 4, b, 30, 8);
    g.fillStyle = '#7a8592';
    rr(g, cx - 24, b - 18, 48, 18, 6);
    g.fill();
    g.fillStyle = '#95a1ad';
    rr(g, cx - 18, b - 26, 36, 10, 4);
    g.fill();
    const pg = g.createLinearGradient(cx - 7, 0, cx + 7, 0);
    pg.addColorStop(0, '#2a313a');
    pg.addColorStop(0.5, '#66717d');
    pg.addColorStop(1, '#2a313a');
    g.fillStyle = pg;
    g.fillRect(cx - 6, b - 132, 12, 108);
    g.fillStyle = '#c27a42';
    for (const y of [b - 46, b - 86, b - 124]) g.fillRect(cx - 8, y, 16, 5);
    g.strokeStyle = '#c27a42';
    g.lineWidth = 2.4;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.ellipse(cx, b - 140 - k * 5, 13 - k * 1.5, 4, 0, 0, TAU);
      g.stroke();
    }
    g.fillStyle = '#3a434e';
    g.beginPath();
    g.moveTo(cx - 16, b - 132);
    g.lineTo(cx + 16, b - 132);
    g.lineTo(cx + 10, b - 126);
    g.lineTo(cx - 10, b - 126);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.beginPath();
    g.ellipse(cx, b - 26, 16, 3, 0, 0, TAU);
    g.fill();
  });
  const tower = makeSprite(110, 176, 55, 164, (g) => {
    const cx = 55;
    const b = 164;
    shadowE(g, cx + 4, b, 40, 9);
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 30, b - 2);
    g.lineTo(cx - 20, b - 96);
    g.moveTo(cx + 30, b - 2);
    g.lineTo(cx + 20, b - 96);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx - 28, b - 20);
    g.lineTo(cx + 24, b - 70);
    g.moveTo(cx + 28, b - 20);
    g.lineTo(cx - 24, b - 70);
    g.stroke();
    g.fillStyle = '#7a5434';
    rr(g, cx - 34, b - 104, 68, 12, 3);
    g.fill();
    g.fillStyle = '#5f3f26';
    g.fillRect(cx - 30, b - 124, 4, 22);
    g.fillRect(cx + 26, b - 124, 4, 22);
    g.fillRect(cx - 30, b - 124, 60, 4);
    g.fillStyle = '#3a434e';
    g.beginPath();
    g.moveTo(cx - 14, b - 112);
    g.lineTo(cx + 14, b - 112);
    g.lineTo(cx + 9, b - 102);
    g.lineTo(cx - 9, b - 102);
    g.closePath();
    g.fill();
    g.fillStyle = '#4a2f1c';
    g.beginPath();
    g.moveTo(cx - 40, b - 124);
    g.lineTo(cx, b - 150);
    g.lineTo(cx + 40, b - 124);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.moveTo(cx - 38, b - 126);
    g.lineTo(cx, b - 150);
    g.lineTo(cx + 38, b - 126);
    g.lineTo(cx + 26, b - 126);
    g.lineTo(cx, b - 142);
    g.lineTo(cx - 26, b - 126);
    g.closePath();
    g.fill();
  });
  const drill = makeSprite(150, 180, 75, 166, (g) => {
    const cx = 75;
    const b = 166;
    shadowE(g, cx + 4, b, 60, 12);
    g.strokeStyle = '#4c5664';
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 46, b - 4);
    g.lineTo(cx, b - 150);
    g.lineTo(cx + 46, b - 4);
    g.moveTo(cx, b - 150);
    g.lineTo(cx + 8, b - 6);
    g.stroke();
    g.strokeStyle = '#c27a42';
    g.lineWidth = 3;
    for (const y of [b - 40, b - 80, b - 115]) {
      const w = ((b - y) / 150) * 46;
      g.beginPath();
      g.moveTo(cx - 46 + w, y);
      g.lineTo(cx + 46 - w, y);
      g.stroke();
    }
    g.fillStyle = '#2a313a';
    rr(g, cx - 14, b - 64, 28, 30, 4);
    g.fill();
    g.fillStyle = '#ffa155';
    g.fillRect(cx - 8, b - 56, 16, 4);
    g.fillStyle = '#5d4632';
    rr(g, cx + 28, b - 30, 40, 22, 4);
    g.fill();
    g.fillStyle = '#16181d';
    g.beginPath();
    g.ellipse(cx + 48, b - 30, 18, 7, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#2a2d33';
    g.beginPath();
    g.arc(cx + 36, b - 6, 6, 0, TAU);
    g.arc(cx + 60, b - 6, 6, 0, TAU);
    g.fill();
  });
  const hunter = makeSprite(170, 136, 85, 122, (g) => {
    const cx = 85;
    const b = 122;
    shadowE(g, cx + 6, b, 74, 13);
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx + 44, b);
    g.lineTo(cx + 44, b - 46);
    g.moveTo(cx + 74, b);
    g.lineTo(cx + 74, b - 46);
    g.moveTo(cx + 40, b - 44);
    g.lineTo(cx + 78, b - 44);
    g.stroke();
    for (let k = 0; k < 3; k++) {
      g.fillStyle = '#b8442a';
      g.beginPath();
      g.ellipse(cx + 50 + k * 11, b - 34, 4, 7, 0, 0, TAU);
      g.fill();
    }
    const wg = g.createLinearGradient(0, b - 64, 0, b);
    wg.addColorStop(0, '#7a5434');
    wg.addColorStop(1, '#553821');
    g.fillStyle = wg;
    g.fillRect(cx - 46, b - 62, 80, 58);
    g.strokeStyle = 'rgba(40,25,12,.45)';
    g.lineWidth = 1;
    for (let y = b - 56; y < b; y += 9) {
      g.beginPath();
      g.moveTo(cx - 46, y);
      g.lineTo(cx + 34, y);
      g.stroke();
    }
    g.fillStyle = '#2a1a10';
    rr(g, cx - 16, b - 34, 22, 30, 3);
    g.fill();
    g.fillStyle = '#d9c9a8';
    rr(g, cx + 12, b - 44, 16, 14, 2);
    g.fill();
    g.strokeStyle = '#e8dcc6';
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 5, b - 66);
    g.lineTo(cx - 14, b - 80);
    g.moveTo(cx - 10, b - 72);
    g.lineTo(cx - 18, b - 74);
    g.moveTo(cx - 5, b - 66);
    g.lineTo(cx + 4, b - 80);
    g.moveTo(cx, b - 72);
    g.lineTo(cx + 8, b - 74);
    g.stroke();
    g.fillStyle = '#4a2f1c';
    g.beginPath();
    g.moveTo(cx - 56, b - 58);
    g.lineTo(cx - 6, b - 96);
    g.lineTo(cx + 44, b - 58);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.moveTo(cx - 54, b - 60);
    g.lineTo(cx - 6, b - 96);
    g.lineTo(cx + 42, b - 60);
    g.lineTo(cx + 30, b - 60);
    g.lineTo(cx - 6, b - 86);
    g.lineTo(cx - 42, b - 60);
    g.closePath();
    g.fill();
    g.fillStyle = '#c9a77a';
    g.beginPath();
    g.ellipse(cx - 62, b - 14, 14, 8, 0.3, 0, TAU);
    g.fill();
  });
  const lab = makeSprite(180, 160, 90, 146, (g) => {
    const cx = 90;
    const b = 146;
    shadowE(g, cx + 6, b, 78, 14);
    const wg = g.createLinearGradient(0, b - 80, 0, b);
    wg.addColorStop(0, '#8a96a3');
    wg.addColorStop(1, '#56616d');
    g.fillStyle = wg;
    g.fillRect(cx - 60, b - 78, 120, 74);
    g.strokeStyle = 'rgba(40,50,62,.35)';
    g.lineWidth = 1;
    for (let y = b - 70; y < b; y += 12) {
      g.beginPath();
      g.moveTo(cx - 60, y);
      g.lineTo(cx + 60, y);
      g.stroke();
    }
    g.fillStyle = '#1c2a3a';
    rr(g, cx - 14, b - 44, 28, 40, 12);
    g.fill();
    for (const s of [-1, 1]) {
      g.fillStyle = '#8fe3ff';
      rr(g, cx + s * 38 - 9, b - 60, 18, 20, 4);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.5)';
      g.fillRect(cx + s * 38 - 7, b - 58, 5, 16);
    }
    const dg = g.createRadialGradient(cx - 10, b - 110, 4, cx, b - 96, 40);
    dg.addColorStop(0, 'rgba(230,250,255,.95)');
    dg.addColorStop(1, 'rgba(110,190,235,.75)');
    g.fillStyle = dg;
    g.beginPath();
    g.arc(cx, b - 78, 38, Math.PI, 0);
    g.closePath();
    g.fill();
    g.strokeStyle = '#c27a42';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, b - 78, 38, Math.PI, 0);
    g.stroke();
    g.beginPath();
    g.moveTo(cx, b - 116);
    g.lineTo(cx, b - 78);
    g.moveTo(cx - 27, b - 105);
    g.lineTo(cx - 10, b - 80);
    g.moveTo(cx + 27, b - 105);
    g.lineTo(cx + 10, b - 80);
    g.stroke();
    g.fillStyle = '#4a535e';
    g.fillRect(cx + 44, b - 120, 14, 44);
    g.fillStyle = '#c27a42';
    g.fillRect(cx + 42, b - 124, 18, 6);
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.ellipse(cx - 40, b - 80, 22, 4, 0, 0, TAU);
    g.fill();
  });
  const infirmary = makeSprite(170, 132, 85, 118, (g) => {
    const cx = 85;
    const b = 118;
    shadowE(g, cx + 6, b, 72, 13);
    const gr = g.createLinearGradient(cx - 66, 0, cx + 66, 0);
    gr.addColorStop(0, '#cfd8de');
    gr.addColorStop(0.5, '#f2f5f7');
    gr.addColorStop(1, '#b8c3cb');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(cx - 66, b - 4);
    g.lineTo(cx - 50, b - 70);
    g.lineTo(cx + 50, b - 70);
    g.lineTo(cx + 66, b - 4);
    g.closePath();
    g.fill();
    g.fillStyle = '#e1e7eb';
    g.beginPath();
    g.moveTo(cx - 50, b - 70);
    g.lineTo(cx, b - 94);
    g.lineTo(cx + 50, b - 70);
    g.closePath();
    g.fill();
    g.fillStyle = '#2a3a46';
    rr(g, cx - 14, b - 40, 28, 36, 10);
    g.fill();
    g.fillStyle = '#ff7a3a';
    g.beginPath();
    g.moveTo(cx, b - 50);
    g.bezierCurveTo(cx - 14, b - 60, cx - 12, b - 74, cx, b - 66);
    g.bezierCurveTo(cx + 12, b - 74, cx + 14, b - 60, cx, b - 50);
    g.fill();
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx, b - 94);
    g.lineTo(cx, b - 106);
    g.stroke();
    g.fillStyle = '#3fb8ea';
    g.beginPath();
    g.moveTo(cx, b - 106);
    g.lineTo(cx + 16, b - 101);
    g.lineTo(cx, b - 96);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.moveTo(cx - 48, b - 72);
    g.lineTo(cx, b - 94);
    g.lineTo(cx + 20, b - 84);
    g.quadraticCurveTo(cx - 10, b - 80, cx - 48, b - 72);
    g.fill();
  });
  const camp = makeSprite(180, 150, 90, 132, (g) => {
    const cx = 90;
    const b = 132;
    shadowE(g, cx + 6, b, 76, 14);
    g.strokeStyle = '#5a3c26';
    g.lineWidth = 5;
    g.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      const x = cx - 74 + i * 14.8;
      const h = 30 + (i % 2) * 6;
      g.beginPath();
      g.moveTo(x, b - 44);
      g.lineTo(x, b - 44 - h);
      g.stroke();
      g.fillStyle = '#f4f9fd';
      g.beginPath();
      g.arc(x, b - 46 - h, 2.6, 0, TAU);
      g.fill();
    }
    g.strokeStyle = '#7a5434';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx - 76, b - 58);
    g.lineTo(cx + 76, b - 58);
    g.stroke();
    const tent = (x: number, w: number, c1: string, c2: string) => {
      const gr = g.createLinearGradient(x - w, 0, x + w, 0);
      gr.addColorStop(0, c1);
      gr.addColorStop(1, c2);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(x - w, b - 6);
      g.lineTo(x, b - 6 - w * 1.15);
      g.lineTo(x + w, b - 6);
      g.closePath();
      g.fill();
      g.fillStyle = '#2a3a46';
      g.beginPath();
      g.moveTo(x - w * 0.28, b - 6);
      g.lineTo(x, b - 6 - w * 0.7);
      g.lineTo(x + w * 0.28, b - 6);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.92)';
      g.beginPath();
      g.moveTo(x - w * 0.32, b - 6 - w * 0.8);
      g.lineTo(x, b - 6 - w * 1.15);
      g.lineTo(x + w * 0.2, b - 6 - w * 0.92);
      g.quadraticCurveTo(x, b - 6 - w * 0.86, x - w * 0.32, b - 6 - w * 0.8);
      g.fill();
    };
    tent(cx - 42, 30, '#d8c4a2', '#a8916c');
    tent(cx + 44, 28, '#d8c4a2', '#a8916c');
    g.strokeStyle = '#4a3220';
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(cx, b - 4);
    g.lineTo(cx, b - 112);
    g.stroke();
    g.fillStyle = '#2f6fb8';
    g.beginPath();
    g.moveTo(cx, b - 112);
    g.quadraticCurveTo(cx + 18, b - 106, cx + 34, b - 110);
    g.lineTo(cx + 34, b - 88);
    g.quadraticCurveTo(cx + 18, b - 86, cx, b - 90);
    g.closePath();
    g.fill();
    g.fillStyle = '#ff8a3d';
    g.beginPath();
    g.moveTo(cx + 10, b - 106);
    g.lineTo(cx + 20, b - 100);
    g.lineTo(cx + 10, b - 94);
    g.closePath();
    g.fill();
    g.strokeStyle = '#7a5434';
    g.lineWidth = 2.6;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(cx - 18 + i * 7, b - 4);
      g.lineTo(cx - 24 + i * 7, b - 50);
      g.stroke();
    }
    g.fillStyle = '#d7dde3';
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(cx - 24 + i * 7, b - 50);
      g.lineTo(cx - 26.5 + i * 7, b - 58);
      g.lineTo(cx - 21.5 + i * 7, b - 50);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#8a5a34';
    g.fillRect(cx + 12, b - 30, 5, 26);
    g.fillStyle = '#c9a26e';
    g.beginPath();
    g.arc(cx + 14.5, b - 36, 6, 0, TAU);
    g.fill();
    g.strokeStyle = '#8a5a34';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx + 6, b - 24);
    g.lineTo(cx + 23, b - 24);
    g.stroke();
    g.fillStyle = '#ff5a3a';
    g.beginPath();
    g.arc(cx + 14.5, b - 36, 2, 0, TAU);
    g.fill();
    g.fillStyle = '#ff9a4a';
    g.beginPath();
    g.ellipse(cx - 6, b - 4, 7, 3, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,210,140,.9)';
    g.beginPath();
    g.moveTo(cx - 10, b - 5);
    g.quadraticCurveTo(cx - 6, b - 20, cx - 2, b - 5);
    g.fill();
  });
  const fishhut = makeSprite(130, 110, 65, 96, (g) => {
    const cx = 65;
    const b = 96;
    shadowE(g, cx + 4, b, 52, 10);
    g.fillStyle = '#e8f2f8';
    g.beginPath();
    g.ellipse(cx + 30, b - 6, 26, 9, 0, 0, TAU);
    g.fill();
    const wg = g.createRadialGradient(cx + 30, b - 6, 2, cx + 30, b - 6, 20);
    wg.addColorStop(0, '#2a5a7c');
    wg.addColorStop(1, '#0e2a40');
    g.fillStyle = wg;
    g.beginPath();
    g.ellipse(cx + 30, b - 6, 18, 6, 0, 0, TAU);
    g.fill();
    const gr = g.createLinearGradient(cx - 40, 0, cx + 10, 0);
    gr.addColorStop(0, '#7a5434');
    gr.addColorStop(1, '#a8784a');
    g.fillStyle = gr;
    g.fillRect(cx - 42, b - 46, 50, 42);
    g.fillStyle = '#5a3c26';
    for (let i = 0; i < 5; i++) g.fillRect(cx - 42, b - 46 + i * 9, 50, 1.5);
    g.fillStyle = '#2a1d16';
    rr(g, cx - 26, b - 30, 16, 26, 3);
    g.fill();
    g.fillStyle = '#8a4a3a';
    g.beginPath();
    g.moveTo(cx - 50, b - 44);
    g.lineTo(cx - 17, b - 70);
    g.lineTo(cx + 16, b - 44);
    g.closePath();
    g.fill();
    g.fillStyle = '#f4f9fd';
    g.beginPath();
    g.moveTo(cx - 50, b - 44);
    g.lineTo(cx - 17, b - 70);
    g.lineTo(cx + 16, b - 44);
    g.lineTo(cx + 10, b - 42);
    g.lineTo(cx - 17, b - 62);
    g.lineTo(cx - 44, b - 42);
    g.closePath();
    g.fill();
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx + 6, b - 10);
    g.quadraticCurveTo(cx + 22, b - 60, cx + 50, b - 58);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.85)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cx + 50, b - 58);
    g.lineTo(cx + 32, b - 8);
    g.stroke();
    g.fillStyle = '#ffd27a';
    g.beginPath();
    g.arc(cx + 12, b - 40, 4, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,210,122,.35)';
    g.beginPath();
    g.arc(cx + 12, b - 40, 10, 0, TAU);
    g.fill();
  });
  // Later buildings (opened by the Furnace level): the same timber-and-snow look as the town.
  const snowRoof = (g: G, l: number, r: number, ax: number, top: number, eave: number): void => {
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.moveTo(l + 2, eave - 2);
    g.lineTo(ax, top);
    g.lineTo(r - 2, eave - 2);
    g.lineTo(r - 12, eave - 2);
    g.lineTo(ax, top + 10);
    g.lineTo(l + 12, eave - 2);
    g.closePath();
    g.fill();
  };
  const planks = (
    g: G,
    x: number,
    y: number,
    w: number,
    h: number,
    top: string,
    bot: string,
    gap: number,
  ) => {
    const wg = g.createLinearGradient(0, y, 0, y + h);
    wg.addColorStop(0, top);
    wg.addColorStop(1, bot);
    g.fillStyle = wg;
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(40,25,12,.45)';
    g.lineWidth = 1;
    for (let yy = y + gap; yy < y + h; yy += gap) {
      g.beginPath();
      g.moveTo(x, yy);
      g.lineTo(x + w, yy);
      g.stroke();
    }
  };
  const workshop = makeSprite(176, 144, 88, 128, (g) => {
    const cx = 88;
    const b = 128;
    shadowE(g, cx + 6, b, 78, 13);
    // stone forge on the right, its mouth glowing
    const st = g.createLinearGradient(0, b - 44, 0, b);
    st.addColorStop(0, '#8d97a3');
    st.addColorStop(1, '#5a636e');
    g.fillStyle = st;
    rr(g, cx + 30, b - 42, 40, 40, 6);
    g.fill();
    const fg = g.createRadialGradient(cx + 50, b - 16, 2, cx + 50, b - 16, 16);
    fg.addColorStop(0, '#fff1c2');
    fg.addColorStop(0.45, '#ff9a3a');
    fg.addColorStop(1, '#7a2e10');
    g.fillStyle = fg;
    rr(g, cx + 40, b - 28, 20, 18, 7);
    g.fill();
    // chimney
    g.fillStyle = '#6d7782';
    g.fillRect(cx + 44, b - 108, 16, 70);
    g.fillStyle = '#4c545e';
    g.fillRect(cx + 41, b - 112, 22, 7);
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.ellipse(cx + 52, b - 113, 12, 3.5, 0, 0, TAU);
    g.fill();
    // timber hall with a wide open front
    planks(g, cx - 58, b - 62, 90, 58, '#8a603c', '#5f3f26', 8);
    const inner = g.createLinearGradient(0, b - 44, 0, b);
    inner.addColorStop(0, '#2a1a10');
    inner.addColorStop(1, '#5a2e14');
    g.fillStyle = inner;
    rr(g, cx - 40, b - 44, 44, 40, 4);
    g.fill();
    // tools on the back wall
    g.strokeStyle = '#c9ced4';
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 30, b - 38);
    g.lineTo(cx - 30, b - 22);
    g.moveTo(cx - 16, b - 38);
    g.lineTo(cx - 16, b - 24);
    g.stroke();
    g.fillStyle = '#c9ced4';
    g.fillRect(cx - 35, b - 40, 10, 5);
    g.beginPath();
    g.arc(cx - 16, b - 40, 4, 0, TAU);
    g.fill();
    // roof and its snow
    g.fillStyle = '#4a2f1c';
    poly(g, [cx - 68, b - 58, cx - 13, b - 100, cx + 42, b - 58]);
    snowRoof(g, cx - 68, cx + 42, cx - 13, b - 100, b - 58);
    // a copper cog sign on the gable
    const cog = (x: number, y: number, r: number) => {
      g.fillStyle = '#d98a3a';
      g.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * TAU;
        const rad = k % 2 ? r : r + 4;
        g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
      }
      g.closePath();
      g.fill();
      g.fillStyle = '#4a2f1c';
      g.beginPath();
      g.arc(x, y, r * 0.38, 0, TAU);
      g.fill();
    };
    cog(cx - 13, b - 72, 7);
    // an anvil out front
    g.fillStyle = '#3c434c';
    poly(g, [
      cx - 82,
      b - 22,
      cx - 52,
      b - 22,
      cx - 56,
      b - 16,
      cx - 62,
      b - 16,
      cx - 60,
      b - 6,
      cx - 74,
      b - 6,
      cx - 72,
      b - 16,
      cx - 78,
      b - 16,
    ]);
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.fillRect(cx - 80, b - 22, 26, 2);
  });
  const storehouse = makeSprite(196, 140, 98, 126, (g) => {
    const cx = 98;
    const b = 126;
    shadowE(g, cx + 4, b, 90, 14);
    // long log store
    planks(g, cx - 74, b - 58, 124, 54, '#7a5434', '#553821', 9);
    for (let k = 0; k < 6; k++) {
      const y = b - 53 + k * 9;
      g.fillStyle = '#6b4526';
      g.beginPath();
      g.arc(cx - 74, y, 4.5, 0, TAU);
      g.fill();
      g.fillStyle = '#d9b07a';
      g.beginPath();
      g.arc(cx - 74, y, 3, 0, TAU);
      g.fill();
    }
    // big double doors with braces
    g.fillStyle = '#3a2716';
    rr(g, cx - 30, b - 46, 44, 42, 3);
    g.fill();
    g.strokeStyle = '#a77a4c';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx - 8, b - 46);
    g.lineTo(cx - 8, b - 4);
    g.moveTo(cx - 28, b - 44);
    g.lineTo(cx - 10, b - 6);
    g.moveTo(cx - 10, b - 44);
    g.lineTo(cx - 28, b - 6);
    g.moveTo(cx - 6, b - 44);
    g.lineTo(cx + 12, b - 6);
    g.moveTo(cx + 12, b - 44);
    g.lineTo(cx - 6, b - 6);
    g.stroke();
    g.fillStyle = '#ffd25a';
    g.beginPath();
    g.arc(cx - 8, b - 25, 3, 0, TAU);
    g.fill();
    // wide, low roof
    g.fillStyle = '#4a2f1c';
    poly(g, [cx - 84, b - 54, cx - 12, b - 94, cx + 60, b - 54]);
    snowRoof(g, cx - 84, cx + 60, cx - 12, b - 94, b - 54);
    // crates and a barrel by the wall
    const crate = (x: number, y: number, s: number) => {
      g.fillStyle = '#b8874f';
      g.fillRect(x, y - s, s, s);
      g.strokeStyle = '#7a5434';
      g.lineWidth = 2;
      g.strokeRect(x + 1, y - s + 1, s - 2, s - 2);
      g.beginPath();
      g.moveTo(x + 2, y - 2);
      g.lineTo(x + s - 2, y - s + 2);
      g.stroke();
    };
    crate(cx + 54, b - 4, 22);
    crate(cx + 76, b - 4, 18);
    crate(cx + 58, b - 26, 16);
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.fillRect(cx + 58, b - 43, 16, 3);
    const br = g.createLinearGradient(cx + 30, 0, cx + 48, 0);
    br.addColorStop(0, '#6b4526');
    br.addColorStop(0.5, '#a0703f');
    br.addColorStop(1, '#5a3a20');
    g.fillStyle = br;
    rr(g, cx + 32, b - 26, 18, 22, 5);
    g.fill();
    g.fillStyle = '#4c545e';
    g.fillRect(cx + 32, b - 21, 18, 2);
    g.fillRect(cx + 32, b - 11, 18, 2);
    // a lamp by the doors
    g.fillStyle = 'rgba(255,210,122,.4)';
    g.beginPath();
    g.arc(cx + 22, b - 40, 8, 0, TAU);
    g.fill();
    g.fillStyle = '#ffd27a';
    g.beginPath();
    g.arc(cx + 22, b - 40, 3.5, 0, TAU);
    g.fill();
  });
  const cookhouse = makeSprite(176, 150, 88, 134, (g) => {
    const cx = 88;
    const b = 134;
    shadowE(g, cx + 6, b, 78, 13);
    // big stone chimney
    const ch = g.createLinearGradient(cx - 46, 0, cx - 24, 0);
    ch.addColorStop(0, '#6d7782');
    ch.addColorStop(1, '#9aa4ae');
    g.fillStyle = ch;
    g.fillRect(cx - 44, b - 124, 20, 100);
    g.fillStyle = '#4c545e';
    g.fillRect(cx - 47, b - 128, 26, 7);
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.ellipse(cx - 34, b - 129, 14, 3.5, 0, 0, TAU);
    g.fill();
    // stone footing, log walls
    const sb = g.createLinearGradient(0, b - 24, 0, b);
    sb.addColorStop(0, '#9aa4ae');
    sb.addColorStop(1, '#5f6873');
    g.fillStyle = sb;
    g.fillRect(cx - 52, b - 24, 100, 20);
    g.strokeStyle = 'rgba(30,36,44,.35)';
    g.lineWidth = 1;
    for (let k = 0; k < 6; k++) g.strokeRect(cx - 52 + k * 17, b - 24 + (k % 2) * 10, 17, 10);
    planks(g, cx - 52, b - 64, 100, 40, '#8a603c', '#6a4628', 8);
    // a warm window and the door
    const wg = g.createLinearGradient(0, b - 56, 0, b - 38);
    wg.addColorStop(0, '#fff1b8');
    wg.addColorStop(1, '#ffae4a');
    g.fillStyle = wg;
    rr(g, cx + 14, b - 56, 22, 18, 3);
    g.fill();
    g.strokeStyle = '#4a2f1c';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx + 25, b - 56);
    g.lineTo(cx + 25, b - 38);
    g.stroke();
    g.fillStyle = '#2a1a10';
    rr(g, cx - 14, b - 40, 22, 36, 3);
    g.fill();
    // red-brown roof and snow
    g.fillStyle = '#6a2f22';
    poly(g, [cx - 62, b - 60, cx - 4, b - 102, cx + 54, b - 60]);
    snowRoof(g, cx - 62, cx + 54, cx - 4, b - 102, b - 60);
    // a ladle sign
    g.strokeStyle = '#e8dcc6';
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 4, b - 88);
    g.lineTo(cx - 4, b - 72);
    g.stroke();
    g.fillStyle = '#e8dcc6';
    g.beginPath();
    g.ellipse(cx - 4, b - 70, 5, 3.5, 0, 0, TAU);
    g.fill();
    // the stew pot on its fire
    g.fillStyle = '#ff8a3a';
    poly(g, [cx + 52, b - 4, cx + 58, b - 16, cx + 62, b - 8, cx + 66, b - 18, cx + 72, b - 4]);
    g.fillStyle = '#24282e';
    g.beginPath();
    g.ellipse(cx + 62, b - 18, 15, 11, 0, 0, Math.PI);
    g.fill();
    g.fillStyle = '#3a4048';
    g.beginPath();
    g.ellipse(cx + 62, b - 18, 15, 4, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#c98a4a';
    g.beginPath();
    g.ellipse(cx + 62, b - 18, 12, 2.6, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#5a3c26';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(cx + 46, b - 4);
    g.lineTo(cx + 50, b - 30);
    g.lineTo(cx + 74, b - 30);
    g.lineTo(cx + 78, b - 4);
    g.stroke();
  });
  // the second wave: Training Ground, Coal Shed, Wagon Yard, Lantern Hall
  const yard = makeSprite(172, 140, 86, 128, (g) => {
    const cx = 86;
    const b = 128;
    shadowE(g, cx, b - 2, 78, 15);
    // trampled snow of the drill square
    const pad = g.createRadialGradient(cx, b - 16, 6, cx, b - 16, 76);
    pad.addColorStop(0, '#d9cdb8');
    pad.addColorStop(1, 'rgba(217,205,184,0.15)');
    g.fillStyle = pad;
    g.beginPath();
    g.ellipse(cx, b - 16, 74, 20, 0, 0, TAU);
    g.fill();
    // back fence: posts and two rails
    g.fillStyle = '#6a4628';
    for (let k = 0; k < 6; k++) g.fillRect(cx - 74 + k * 29, b - 52, 6, 34);
    g.fillStyle = '#8a603c';
    g.fillRect(cx - 76, b - 46, 152, 5);
    g.fillRect(cx - 76, b - 32, 152, 5);
    g.fillStyle = 'rgba(255,255,255,.9)';
    for (let k = 0; k < 6; k++) g.fillRect(cx - 75 + k * 29, b - 54, 8, 3);
    // banner pole with a pennant (the flag waves on top of it)
    g.fillStyle = '#5a3c26';
    g.fillRect(cx - 62, b - 120, 4, 100);
    g.fillStyle = '#d9a441';
    g.beginPath();
    g.arc(cx - 60, b - 121, 3.5, 0, TAU);
    g.fill();
    // weapon rack: an A-frame with spears
    g.strokeStyle = '#5a3c26';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 50, b - 8);
    g.lineTo(cx - 40, b - 40);
    g.lineTo(cx - 30, b - 8);
    g.moveTo(cx - 47, b - 22);
    g.lineTo(cx - 33, b - 22);
    g.stroke();
    for (let k = 0; k < 3; k++) {
      const x = cx - 46 + k * 6;
      g.strokeStyle = '#8a603c';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, b - 6);
      g.lineTo(x + 2, b - 62);
      g.stroke();
      g.fillStyle = '#d6dde4';
      poly(g, [x - 1, b - 62, x + 2, b - 74, x + 5, b - 62]);
    }
    // the straw dummy
    const dx = cx - 4;
    g.fillStyle = '#5a3c26';
    g.fillRect(dx - 2, b - 70, 5, 66);
    g.strokeStyle = '#6a4628';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(dx - 18, b - 58);
    g.lineTo(dx + 20, b - 58);
    g.stroke();
    const sack = g.createLinearGradient(dx - 14, 0, dx + 14, 0);
    sack.addColorStop(0, '#c9a46a');
    sack.addColorStop(1, '#a8834e');
    g.fillStyle = sack;
    g.beginPath();
    g.ellipse(dx + 0.5, b - 44, 13, 20, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.arc(dx + 0.5, b - 72, 9, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(90,60,30,.5)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(dx - 10, b - 52);
    g.lineTo(dx + 11, b - 52);
    g.moveTo(dx - 11, b - 36);
    g.lineTo(dx + 12, b - 36);
    g.stroke();
    g.fillStyle = '#c4452e';
    g.beginPath();
    g.arc(dx + 0.5, b - 45, 5, 0, TAU);
    g.fill();
    g.fillStyle = '#f2e6d0';
    g.beginPath();
    g.arc(dx + 0.5, b - 45, 2, 0, TAU);
    g.fill();
    // the archery target on its stand
    const tx = cx + 44;
    g.strokeStyle = '#5a3c26';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(tx - 9, b - 6);
    g.lineTo(tx - 1, b - 46);
    g.moveTo(tx + 9, b - 6);
    g.lineTo(tx + 1, b - 46);
    g.stroke();
    const rings = ['#e8dcc6', '#c4452e', '#e8dcc6', '#c4452e', '#ffd25a'];
    rings.forEach((col, k) => {
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(tx, b - 44, 16 - k * 3.2, 17 - k * 3.4, 0, 0, TAU);
      g.fill();
    });
    g.strokeStyle = '#4a2f1c';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(tx + 2, b - 46);
    g.lineTo(tx + 17, b - 55);
    g.stroke();
    g.fillStyle = '#e8e0ff';
    poly(g, [tx + 15, b - 57, tx + 22, b - 59, tx + 18, b - 52]);
    // low front rails at both corners
    g.fillStyle = '#7a5434';
    g.fillRect(cx - 78, b - 16, 4, 14);
    g.fillRect(cx + 74, b - 16, 4, 14);
    g.fillRect(cx - 78, b - 12, 26, 4);
    g.fillRect(cx + 52, b - 12, 26, 4);
  });
  const coalshed = makeSprite(176, 146, 88, 132, (g) => {
    const cx = 88;
    const b = 132;
    shadowE(g, cx + 4, b, 82, 13);
    // back wall of dark planks
    planks(g, cx - 64, b - 74, 112, 70, '#5f4630', '#3f2d1d', 9);
    // the heaped coal inside
    g.fillStyle = '#1d2026';
    poly(g, [
      cx - 60,
      b - 4,
      cx - 44,
      b - 34,
      cx - 22,
      b - 46,
      cx + 2,
      b - 40,
      cx + 24,
      b - 50,
      cx + 42,
      b - 30,
      cx + 46,
      b - 4,
    ]);
    g.fillStyle = '#353a43';
    for (const [x, y, r] of [
      [-36, -24, 6],
      [-16, -36, 7],
      [8, -28, 6],
      [26, -38, 5],
      [-2, -14, 7],
      [30, -16, 6],
      [-46, -10, 5],
    ] as const) {
      g.beginPath();
      g.arc(cx + x, b + y, r, 0, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(160,190,230,.45)';
    for (const [x, y] of [
      [-18, -40],
      [6, -32],
      [24, -42],
      [-38, -27],
      [0, -18],
    ] as const)
      g.fillRect(cx + x, b + y, 3, 2);
    // posts and the lean-to roof, high at the back
    g.fillStyle = '#6a4628';
    g.fillRect(cx - 70, b - 82, 8, 80);
    g.fillRect(cx + 50, b - 70, 8, 68);
    const rf = g.createLinearGradient(0, b - 104, 0, b - 66);
    rf.addColorStop(0, '#59616c');
    rf.addColorStop(1, '#3d434c');
    g.fillStyle = rf;
    poly(g, [cx - 80, b - 80, cx - 66, b - 104, cx + 72, b - 84, cx + 66, b - 66]);
    g.strokeStyle = 'rgba(20,24,30,.35)';
    g.lineWidth = 1;
    for (let k = 1; k < 8; k++) {
      const u = k / 8;
      g.beginPath();
      g.moveTo(cx - 80 + 146 * u, b - 80 + 14 * u);
      g.lineTo(cx - 66 + 138 * u, b - 104 + 20 * u);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.95)';
    poly(g, [
      cx - 70,
      b - 100,
      cx - 66,
      b - 106,
      cx + 74,
      b - 86,
      cx + 70,
      b - 80,
      cx + 60,
      b - 82,
      cx - 60,
      b - 98,
    ]);
    // a full cart out front
    g.fillStyle = '#2b2f36';
    g.beginPath();
    g.arc(cx + 30, b - 6, 7, 0, TAU);
    g.arc(cx + 62, b - 6, 7, 0, TAU);
    g.fill();
    g.fillStyle = '#9aa4ae';
    g.beginPath();
    g.arc(cx + 30, b - 6, 2.5, 0, TAU);
    g.arc(cx + 62, b - 6, 2.5, 0, TAU);
    g.fill();
    const cart = g.createLinearGradient(0, b - 34, 0, b - 10);
    cart.addColorStop(0, '#7d8792');
    cart.addColorStop(1, '#4c545e');
    g.fillStyle = cart;
    poly(g, [cx + 18, b - 32, cx + 74, b - 32, cx + 68, b - 10, cx + 24, b - 10]);
    g.fillStyle = '#1d2026';
    poly(g, [cx + 20, b - 32, cx + 30, b - 42, cx + 46, b - 46, cx + 62, b - 40, cx + 72, b - 32]);
    g.fillStyle = '#c9ced4';
    for (const x of [24, 46, 68]) g.fillRect(cx + x - 1, b - 28, 2, 2);
    // a shovel against the wall
    g.strokeStyle = '#8a603c';
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 74, b - 4);
    g.lineTo(cx - 88 + 4, b - 54);
    g.stroke();
    g.fillStyle = '#9aa4ae';
    poly(g, [cx - 80, b - 10, cx - 70, b - 12, cx - 70, b + 2, cx - 78, b + 2]);
  });
  const wagon = makeSprite(200, 150, 100, 136, (g) => {
    const cx = 100;
    const b = 136;
    shadowE(g, cx + 2, b, 92, 14);
    // the barn: plank walls, a tall gable and a wide door
    planks(g, cx - 86, b - 70, 108, 66, '#8a5a36', '#603c22', 9);
    const door = g.createLinearGradient(0, b - 56, 0, b);
    door.addColorStop(0, '#2a1a10');
    door.addColorStop(1, '#4a2a16');
    g.fillStyle = door;
    rr(g, cx - 58, b - 56, 52, 52, 4);
    g.fill();
    g.strokeStyle = '#c9a77a';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(cx - 58, b - 56);
    g.lineTo(cx - 6, b - 4);
    g.moveTo(cx - 6, b - 56);
    g.lineTo(cx - 58, b - 4);
    g.stroke();
    // hay in the loft window
    g.fillStyle = '#3a2414';
    rr(g, cx - 44, b - 92, 24, 16, 3);
    g.fill();
    g.fillStyle = '#e6c46a';
    poly(g, [
      cx - 44,
      b - 76,
      cx - 40,
      b - 86,
      cx - 34,
      b - 80,
      cx - 28,
      b - 88,
      cx - 22,
      b - 78,
      cx - 20,
      b - 76,
    ]);
    g.fillStyle = '#5a2e1e';
    poly(g, [cx - 96, b - 66, cx - 32, b - 118, cx + 32, b - 66]);
    snowRoof(g, cx - 96, cx + 32, cx - 32, b - 118, b - 66);
    // the sled wagon in front of it: runners, bed and a canvas hood
    g.strokeStyle = '#3c434c';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx + 6, b - 4);
    g.lineTo(cx + 84, b - 4);
    g.quadraticCurveTo(cx + 94, b - 4, cx + 94, b - 14);
    g.stroke();
    g.fillStyle = '#5a3c26';
    for (const x of [16, 40, 64, 80]) g.fillRect(cx + x, b - 14, 4, 10);
    planks(g, cx + 8, b - 30, 82, 16, '#9a6a40', '#6a4628', 8);
    const hood = g.createLinearGradient(0, b - 76, 0, b - 30);
    hood.addColorStop(0, '#f4ead6');
    hood.addColorStop(1, '#cdbf9f');
    g.fillStyle = hood;
    g.beginPath();
    g.moveTo(cx + 12, b - 30);
    g.bezierCurveTo(cx + 12, b - 82, cx + 86, b - 82, cx + 86, b - 30);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(120,100,70,.55)';
    g.lineWidth = 1.6;
    for (const x of [30, 49, 68]) {
      g.beginPath();
      g.moveTo(cx + x, b - 30);
      g.quadraticCurveTo(cx + x + (x - 49) * 0.12, b - 76, cx + x, b - 30);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.beginPath();
    g.ellipse(cx + 49, b - 69, 26, 5, 0, Math.PI, TAU);
    g.fill();
    // crates and a sack by the door
    g.fillStyle = '#a8784a';
    g.fillRect(cx - 82, b - 22, 20, 18);
    g.fillRect(cx - 78, b - 38, 16, 16);
    g.strokeStyle = '#6a4628';
    g.lineWidth = 1.6;
    g.strokeRect(cx - 82, b - 22, 20, 18);
    g.strokeRect(cx - 78, b - 38, 16, 16);
    g.fillStyle = '#cdb88e';
    g.beginPath();
    g.ellipse(cx - 2, b - 12, 9, 10, 0, 0, TAU);
    g.fill();
  });
  const hall = makeSprite(184, 186, 92, 172, (g) => {
    const cx = 92;
    const b = 172;
    shadowE(g, cx + 4, b, 86, 14);
    // stone footing and tall log walls
    const sb = g.createLinearGradient(0, b - 22, 0, b);
    sb.addColorStop(0, '#9aa4ae');
    sb.addColorStop(1, '#5f6873');
    g.fillStyle = sb;
    g.fillRect(cx - 70, b - 22, 140, 18);
    g.strokeStyle = 'rgba(30,36,44,.35)';
    g.lineWidth = 1;
    for (let k = 0; k < 7; k++) g.strokeRect(cx - 70 + k * 20, b - 22 + (k % 2) * 9, 20, 9);
    planks(g, cx - 66, b - 80, 132, 58, '#8a603c', '#6a4628', 9);
    // warm double door and tall windows
    const warm = (x: number, y: number, w: number, h: number) => {
      const wg = g.createLinearGradient(0, y, 0, y + h);
      wg.addColorStop(0, '#fff1b8');
      wg.addColorStop(1, '#ffae4a');
      g.fillStyle = wg;
      rr(g, x, y, w, h, 4);
      g.fill();
    };
    warm(cx - 16, b - 54, 32, 50);
    g.strokeStyle = '#4a2f1c';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(cx, b - 54);
    g.lineTo(cx, b - 4);
    g.stroke();
    for (const x of [-52, 32]) {
      warm(cx + x, b - 66, 20, 26);
      g.beginPath();
      g.moveTo(cx + x + 10, b - 66);
      g.lineTo(cx + x + 10, b - 40);
      g.moveTo(cx + x, b - 53);
      g.lineTo(cx + x + 20, b - 53);
      g.stroke();
    }
    // the steep roof and its snow
    g.fillStyle = '#3f4a5a';
    poly(g, [cx - 80, b - 76, cx, b - 132, cx + 80, b - 76]);
    snowRoof(g, cx - 80, cx + 80, cx, b - 132, b - 76);
    // the lantern tower on the ridge
    g.fillStyle = '#6a4628';
    g.fillRect(cx - 14, b - 150, 28, 26);
    const lg = g.createRadialGradient(cx, b - 138, 1, cx, b - 138, 12);
    lg.addColorStop(0, '#fffbe0');
    lg.addColorStop(0.5, '#ffd25a');
    lg.addColorStop(1, '#ff8a3a');
    g.fillStyle = lg;
    rr(g, cx - 9, b - 147, 18, 20, 5);
    g.fill();
    g.fillStyle = '#3f4a5a';
    poly(g, [cx - 20, b - 148, cx, b - 172, cx + 20, b - 148]);
    g.fillStyle = 'rgba(255,255,255,.95)';
    poly(g, [cx - 16, b - 150, cx, b - 170, cx + 16, b - 150, cx + 8, b - 150, cx, b - 162, cx - 8, b - 150]);
    // a string of lanterns across the front
    g.strokeStyle = '#3a2a1c';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(cx - 66, b - 80);
    g.quadraticCurveTo(cx, b - 58, cx + 66, b - 80);
    g.stroke();
    for (let k = 1; k < 8; k++) {
      const u = k / 8;
      const x = cx - 66 + 132 * u;
      const y = b - 80 + 44 * u * (1 - u) + 4;
      g.fillStyle = k % 2 ? '#ffb347' : '#ff7a3a';
      rr(g, x - 3, y - 2, 6, 8, 2);
      g.fill();
    }
  });
  // the third wave: Barracks, Hero Hall, Palisade, Medic Tent, Pet Lodge, Scout Outpost
  const warmWin = (g: G, x: number, y: number, w: number, h: number) => {
    const wg = g.createLinearGradient(0, y, 0, y + h);
    wg.addColorStop(0, '#fff1b8');
    wg.addColorStop(1, '#ffae4a');
    g.fillStyle = wg;
    rr(g, x, y, w, h, 3);
    g.fill();
  };
  const barracks = makeSprite(196, 146, 98, 132, (g) => {
    const cx = 98;
    const b = 132;
    shadowE(g, cx, b, 90, 14);
    // stone footing, a long log hall
    const sb = g.createLinearGradient(0, b - 18, 0, b);
    sb.addColorStop(0, '#9aa4ae');
    sb.addColorStop(1, '#5f6873');
    g.fillStyle = sb;
    g.fillRect(cx - 80, b - 18, 160, 14);
    planks(g, cx - 78, b - 66, 156, 48, '#7a5434', '#553821', 8);
    // the door and two windows
    g.fillStyle = '#2a1a10';
    rr(g, cx - 12, b - 48, 24, 44, 3);
    g.fill();
    warmWin(g, cx - 60, b - 56, 18, 16);
    warmWin(g, cx + 42, b - 56, 18, 16);
    // a row of round shields on the wall
    const shield = (x: number, col: string) => {
      g.fillStyle = '#4a2f1c';
      g.beginPath();
      g.arc(x, b - 34, 8, 0, TAU);
      g.fill();
      g.fillStyle = col;
      g.beginPath();
      g.arc(x, b - 34, 6.4, 0, TAU);
      g.fill();
      g.fillStyle = '#d9a441';
      g.beginPath();
      g.arc(x, b - 34, 2, 0, TAU);
      g.fill();
    };
    shield(cx - 34, '#3f6fa8');
    shield(cx + 28, '#a8443f');
    // long roof of dark red tiles and its snow
    g.fillStyle = '#6a2f22';
    poly(g, [cx - 92, b - 62, cx - 70, b - 98, cx + 70, b - 98, cx + 92, b - 62]);
    g.strokeStyle = 'rgba(30,10,6,.35)';
    g.lineWidth = 1;
    for (let k = 1; k < 4; k++) {
      const y = b - 62 - k * 9;
      const inset = (k * 22) / 4;
      g.beginPath();
      g.moveTo(cx - 92 + inset, y);
      g.lineTo(cx + 92 - inset, y);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.95)';
    poly(g, [
      cx - 74,
      b - 94,
      cx - 70,
      b - 100,
      cx + 70,
      b - 100,
      cx + 74,
      b - 94,
      cx + 60,
      b - 92,
      cx - 60,
      b - 92,
    ]);
    // the banner pole on the ridge (the flag waves on top of it)
    g.fillStyle = '#5a3c26';
    g.fillRect(cx - 2, b - 132, 4, 34);
    // a spear rack by the door
    g.strokeStyle = '#8a603c';
    g.lineWidth = 2;
    g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const x = cx + 66 + k * 6;
      g.beginPath();
      g.moveTo(x, b - 4);
      g.lineTo(x + 1, b - 50);
      g.stroke();
      g.fillStyle = '#d6dde4';
      poly(g, [x - 2, b - 50, x + 1, b - 60, x + 4, b - 50]);
    }
    g.fillStyle = '#5a3c26';
    g.fillRect(cx + 62, b - 22, 22, 3);
  });
  const herohall = makeSprite(196, 176, 98, 162, (g) => {
    const cx = 98;
    const b = 162;
    shadowE(g, cx, b, 90, 14);
    // stone steps
    for (let k = 0; k < 3; k++) {
      g.fillStyle = k % 2 ? '#8d97a3' : '#a3adb8';
      g.fillRect(cx - 74 + k * 6, b - 6 - k * 6, 148 - k * 12, 6);
    }
    // pale stone hall with columns
    const wall = g.createLinearGradient(0, b - 96, 0, b - 18);
    wall.addColorStop(0, '#c9d1da');
    wall.addColorStop(1, '#9aa4ae');
    g.fillStyle = wall;
    g.fillRect(cx - 64, b - 92, 128, 74);
    g.fillStyle = '#2a1a10';
    rr(g, cx - 14, b - 62, 28, 44, 12);
    g.fill();
    g.fillStyle = 'rgba(255,190,90,.55)';
    rr(g, cx - 10, b - 56, 20, 38, 9);
    g.fill();
    for (const x of [-56, -32, 24, 48]) {
      const col = g.createLinearGradient(cx + x, 0, cx + x + 10, 0);
      col.addColorStop(0, '#eef2f6');
      col.addColorStop(1, '#a9b3be');
      g.fillStyle = col;
      g.fillRect(cx + x, b - 88, 10, 70);
      g.fillStyle = '#8d97a3';
      g.fillRect(cx + x - 2, b - 92, 14, 5);
      g.fillRect(cx + x - 2, b - 22, 14, 4);
    }
    // two hanging banners, gold on blue
    for (const x of [-44, 36]) {
      g.fillStyle = '#2f5d9a';
      poly(g, [
        cx + x - 6,
        b - 86,
        cx + x + 6,
        b - 86,
        cx + x + 6,
        b - 50,
        cx + x,
        b - 56,
        cx + x - 6,
        b - 50,
      ]);
      g.fillStyle = '#ffd25a';
      g.beginPath();
      g.arc(cx + x, b - 72, 3, 0, TAU);
      g.fill();
    }
    // the pediment, a star crest and snow
    g.fillStyle = '#7d8792';
    poly(g, [cx - 76, b - 90, cx, b - 136, cx + 76, b - 90]);
    g.fillStyle = '#b8c1cb';
    poly(g, [cx - 62, b - 94, cx, b - 128, cx + 62, b - 94]);
    snowRoof(g, cx - 76, cx + 76, cx, b - 136, b - 90);
    const star = (x: number, y: number, r: number) => {
      g.fillStyle = '#ffd25a';
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        const rad = k % 2 ? r * 0.45 : r;
        g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
      }
      g.closePath();
      g.fill();
    };
    star(cx, b - 106, 10);
    // a little statue on the roof top
    g.fillStyle = '#d6dde4';
    g.fillRect(cx - 4, b - 152, 8, 16);
    g.beginPath();
    g.arc(cx, b - 156, 5, 0, TAU);
    g.fill();
  });
  const palisade = makeSprite(204, 146, 102, 132, (g) => {
    const cx = 102;
    const b = 132;
    shadowE(g, cx, b, 94, 13);
    // a run of sharpened logs on either side of the gate
    const logs = (x0: number, n: number) => {
      for (let k = 0; k < n; k++) {
        const x = x0 + k * 11;
        const h = 58 + ((k * 7) % 3) * 4;
        const lg = g.createLinearGradient(x, 0, x + 10, 0);
        lg.addColorStop(0, '#9a6a40');
        lg.addColorStop(1, '#6a4628');
        g.fillStyle = lg;
        poly(g, [x, b - 4, x, b - h, x + 5, b - h - 10, x + 10, b - h, x + 10, b - 4]);
        g.fillStyle = 'rgba(255,255,255,.9)';
        poly(g, [x + 1, b - h - 1, x + 5, b - h - 9, x + 9, b - h - 1]);
      }
      g.fillStyle = '#4a2f1c';
      g.fillRect(x0 - 2, b - 40, n * 11 + 2, 4);
      g.fillRect(x0 - 2, b - 20, n * 11 + 2, 4);
    };
    logs(cx - 96, 6);
    logs(cx + 32, 6);
    // the gate towers
    for (const x of [-34, 22]) {
      planks(g, cx + x, b - 96, 14, 92, '#7a5434', '#553821', 10);
      g.fillStyle = '#4a2f1c';
      g.fillRect(cx + x - 3, b - 100, 20, 6);
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.fillRect(cx + x - 3, b - 102, 20, 3);
    }
    // the gate: two plank doors under a beam
    g.fillStyle = '#5a3c26';
    g.fillRect(cx - 22, b - 84, 44, 8);
    planks(g, cx - 20, b - 76, 40, 72, '#8a603c', '#5f3f26', 10);
    g.strokeStyle = '#3a2414';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx, b - 76);
    g.lineTo(cx, b - 4);
    g.stroke();
    g.strokeStyle = '#9aa4ae';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx - 18, b - 56);
    g.lineTo(cx + 18, b - 56);
    g.moveTo(cx - 18, b - 26);
    g.lineTo(cx + 18, b - 26);
    g.stroke();
    // torches on the towers
    for (const x of [-27, 29]) {
      g.fillStyle = '#3a2414';
      g.fillRect(cx + x - 1.5, b - 116, 3, 14);
      const fl = g.createRadialGradient(cx + x, b - 120, 1, cx + x, b - 120, 7);
      fl.addColorStop(0, '#fff1c2');
      fl.addColorStop(0.5, '#ff9a3a');
      fl.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = fl;
      g.beginPath();
      g.arc(cx + x, b - 120, 7, 0, TAU);
      g.fill();
    }
  });
  const medtent = makeSprite(184, 136, 92, 124, (g) => {
    const cx = 92;
    const b = 124;
    shadowE(g, cx, b, 84, 13);
    // the big canvas tent
    const cv = g.createLinearGradient(0, b - 92, 0, b);
    cv.addColorStop(0, '#f6f8fa');
    cv.addColorStop(1, '#c9d3dc');
    g.fillStyle = cv;
    poly(g, [cx - 78, b - 4, cx - 58, b - 62, cx, b - 92, cx + 58, b - 62, cx + 78, b - 4]);
    g.strokeStyle = 'rgba(80,100,120,.35)';
    g.lineWidth = 1.4;
    for (const x of [-40, 40]) {
      g.beginPath();
      g.moveTo(cx, b - 92);
      g.lineTo(cx + x * 1.5, b - 4);
      g.stroke();
    }
    // teal trim along the eaves
    g.strokeStyle = '#2f9a8f';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx - 58, b - 62);
    g.lineTo(cx, b - 92);
    g.lineTo(cx + 58, b - 62);
    g.stroke();
    // the open flap and a warm lamp inside
    const inner = g.createLinearGradient(0, b - 52, 0, b);
    inner.addColorStop(0, '#6a4a2a');
    inner.addColorStop(1, '#3a2414');
    g.fillStyle = inner;
    poly(g, [cx - 18, b - 4, cx, b - 54, cx + 18, b - 4]);
    g.fillStyle = 'rgba(255,200,110,.6)';
    g.beginPath();
    g.arc(cx, b - 22, 6, 0, TAU);
    g.fill();
    // a green heart-and-leaf sign over the door
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx, b - 70, 11, 0, TAU);
    g.fill();
    g.fillStyle = '#2f9a8f';
    g.beginPath();
    g.moveTo(cx, b - 63);
    g.bezierCurveTo(cx - 10, b - 70, cx - 7, b - 79, cx, b - 74);
    g.bezierCurveTo(cx + 7, b - 79, cx + 10, b - 70, cx, b - 63);
    g.fill();
    // ropes and pegs
    g.strokeStyle = '#8a7a62';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(cx - 58, b - 62);
    g.lineTo(cx - 86, b - 2);
    g.moveTo(cx + 58, b - 62);
    g.lineTo(cx + 86, b - 2);
    g.stroke();
    // a cot with a blanket and a herb pot outside
    g.fillStyle = '#7a5434';
    g.fillRect(cx + 34, b - 14, 32, 4);
    g.fillRect(cx + 36, b - 10, 3, 8);
    g.fillRect(cx + 61, b - 10, 3, 8);
    g.fillStyle = '#5a8fc0';
    rr(g, cx + 36, b - 20, 26, 7, 3);
    g.fill();
    g.fillStyle = '#8a5a36';
    poly(g, [cx - 66, b - 4, cx - 70, b - 18, cx - 50, b - 18, cx - 54, b - 4]);
    g.fillStyle = '#5fbf6a';
    for (const [x, y] of [
      [-64, -24],
      [-58, -28],
      [-54, -22],
    ] as const) {
      g.beginPath();
      g.ellipse(cx + x, b + y, 4, 7, (x + 60) / 10, 0, TAU);
      g.fill();
    }
  });
  const petlodge = makeSprite(188, 140, 94, 128, (g) => {
    const cx = 94;
    const b = 128;
    shadowE(g, cx, b, 86, 13);
    // the lodge: logs with a round doorway
    planks(g, cx - 70, b - 60, 104, 56, '#8a603c', '#6a4628', 8);
    g.fillStyle = '#2a1a10';
    g.beginPath();
    g.moveTo(cx - 40, b - 4);
    g.lineTo(cx - 40, b - 28);
    g.arc(cx - 26, b - 28, 14, Math.PI, 0);
    g.lineTo(cx - 12, b - 4);
    g.closePath();
    g.fill();
    warmWin(g, cx + 4, b - 48, 18, 16);
    // a round roof of thatch with snow
    g.fillStyle = '#b08a4a';
    g.beginPath();
    g.moveTo(cx - 80, b - 56);
    g.quadraticCurveTo(cx - 18, b - 128, cx + 44, b - 56);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(90,60,20,.35)';
    g.lineWidth = 1.2;
    for (let k = 1; k < 5; k++) {
      g.beginPath();
      g.moveTo(cx - 80 + k * 6, b - 56 - k * 3);
      g.quadraticCurveTo(cx - 18, b - 128 + k * 9, cx + 44 - k * 6, b - 56 - k * 3);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.moveTo(cx - 64, b - 74);
    g.quadraticCurveTo(cx - 18, b - 130, cx + 28, b - 74);
    g.quadraticCurveTo(cx - 18, b - 112, cx - 64, b - 74);
    g.fill();
    // a paw sign on a post
    g.fillStyle = '#5a3c26';
    g.fillRect(cx + 46, b - 70, 4, 66);
    g.fillStyle = '#e8dcc6';
    rr(g, cx + 34, b - 84, 28, 22, 4);
    g.fill();
    g.fillStyle = '#6a4628';
    g.beginPath();
    g.ellipse(cx + 48, b - 70, 5, 4, 0, 0, TAU);
    g.fill();
    for (const [x, y] of [
      [-6, -78],
      [-2, -81],
      [2, -81],
      [6, -78],
    ] as const) {
      g.beginPath();
      g.arc(cx + 48 + x, b + y, 1.8, 0, TAU);
      g.fill();
    }
    // a small kennel, a food bowl and hay
    g.fillStyle = '#9a6a40';
    g.fillRect(cx + 56, b - 26, 26, 22);
    g.fillStyle = '#5a2e1e';
    poly(g, [cx + 52, b - 24, cx + 69, b - 40, cx + 86, b - 24]);
    g.fillStyle = 'rgba(255,255,255,.9)';
    poly(g, [cx + 56, b - 26, cx + 69, b - 39, cx + 82, b - 26, cx + 69, b - 32]);
    g.fillStyle = '#2a1a10';
    g.beginPath();
    g.arc(cx + 69, b - 12, 6, Math.PI, 0);
    g.fillRect(cx + 63, b - 12, 12, 8);
    g.fill();
    g.fillStyle = '#3f6fa8';
    g.beginPath();
    g.ellipse(cx + 30, b - 6, 8, 3.5, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#c4452e';
    g.beginPath();
    g.ellipse(cx + 30, b - 8, 5, 2, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#e6c46a';
    poly(g, [cx - 84, b - 4, cx - 80, b - 18, cx - 72, b - 12, cx - 66, b - 20, cx - 60, b - 4]);
  });
  const outpost = makeSprite(176, 186, 88, 172, (g) => {
    const cx = 88;
    const b = 172;
    shadowE(g, cx, b, 80, 13);
    // the lookout: four legs, cross braces and a platform
    g.strokeStyle = '#6a4628';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 34, b - 4);
    g.lineTo(cx - 20, b - 112);
    g.moveTo(cx + 34, b - 4);
    g.lineTo(cx + 20, b - 112);
    g.stroke();
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(cx - 32, b - 20);
    g.lineTo(cx + 28, b - 70);
    g.moveTo(cx + 32, b - 20);
    g.lineTo(cx - 28, b - 70);
    g.moveTo(cx - 27, b - 70);
    g.lineTo(cx + 23, b - 108);
    g.moveTo(cx + 27, b - 70);
    g.lineTo(cx - 23, b - 108);
    g.stroke();
    planks(g, cx - 32, b - 120, 64, 10, '#8a603c', '#5f3f26', 16);
    // the lookout hut with a pointed roof
    planks(g, cx - 22, b - 146, 44, 26, '#7a5434', '#553821', 8);
    g.fillStyle = '#2a1a10';
    g.fillRect(cx - 14, b - 142, 28, 12);
    g.fillStyle = '#3f4a5a';
    poly(g, [cx - 30, b - 144, cx, b - 168, cx + 30, b - 144]);
    g.fillStyle = 'rgba(255,255,255,.95)';
    poly(g, [
      cx - 24,
      b - 146,
      cx,
      b - 166,
      cx + 24,
      b - 146,
      cx + 14,
      b - 146,
      cx,
      b - 158,
      cx - 14,
      b - 146,
    ]);
    // a brass spyglass out of the window
    g.strokeStyle = '#c9a24a';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx + 6, b - 136);
    g.lineTo(cx + 34, b - 144);
    g.stroke();
    g.fillStyle = '#e8c86a';
    g.beginPath();
    g.arc(cx + 35, b - 144, 3, 0, TAU);
    g.fill();
    // a map table and a small tent at its foot
    g.fillStyle = '#e8dcc6';
    poly(g, [cx - 76, b - 4, cx - 64, b - 30, cx - 44, b - 4]);
    g.fillStyle = '#c4452e';
    g.fillRect(cx - 66, b - 36, 2, 8);
    g.fillStyle = '#7a5434';
    g.fillRect(cx + 42, b - 18, 30, 4);
    g.fillRect(cx + 44, b - 14, 3, 10);
    g.fillRect(cx + 67, b - 14, 3, 10);
    g.fillStyle = '#e8dcc6';
    g.save();
    g.translate(cx + 57, b - 22);
    g.rotate(-0.08);
    g.fillRect(-12, -4, 24, 6);
    g.restore();
    g.strokeStyle = '#c4452e';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cx + 48, b - 24);
    g.lineTo(cx + 54, b - 21);
    g.lineTo(cx + 62, b - 25);
    g.stroke();
  });
  return {
    furnace,
    sawmill,
    blade,
    shelter,
    pylon,
    tower,
    drill,
    hunter,
    lab,
    infirmary,
    camp,
    fishhut,
    workshop,
    storehouse,
    cookhouse,
    yard,
    coalshed,
    wagon,
    hall,
    barracks,
    herohall,
    palisade,
    medtent,
    petlodge,
    outpost,
  };
}

/** Paint every ICON and SPR sprite (prototype buildSprites 1–4). Call once at boot. */
export function buildSpriteAtlas(): SpriteAtlas {
  const ICON = paintIcons();
  const SPR: SpriteAtlasSPR = {
    pineF: [pineSprite(true, 0), pineSprite(true, 1)],
    pine: [pineSprite(false, 0), pineSprite(false, 1)],
    ...paintWorldObjects(),
    ...paintBuildings(),
  };
  return { ICON, SPR };
}
