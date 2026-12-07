/**
 * Buildings grow grander with their level (`sim/tier.ts` has the level table). Eight materials
 * ("tiers"), one every two levels:
 *
 * | tier | levels | look                                                          |
 * | ---- | ------ | ------------------------------------------------------------- |
 * | 0    | 1–2    | Timber: the plain sprite                                      |
 * | 1    | 3–4    | Stone: stone plinth, warmer colours                           |
 * | 2    | 5–6    | Iron: slate plinth, cool steel sheen and trim                 |
 * | 3    | 7–8    | Bronze: copper sheen and rim, studded plinth                  |
 * | 4    | 9–10   | Silver: bright silver sheen, white rim, a glint on the walls  |
 * | 5    | 11–12  | Gold: gold sheen and glowing rim, gem emblem                  |
 * | 6    | 13–14  | Crystal: amethyst sheen and rim, crystal clusters             |
 * | 7    | 15     | Legendary: frost-gold sheen, ice-blue aura, ice crystals      |
 *
 * `tierSprite` paints a tier's version of a building sprite once (on first use) and caches it;
 * the world layer (`drawBuilding`) adds the level's decorations (flag, lantern, banners,
 * braziers, sparkles, floating crystals). Each level also grows the building a little
 * (`buildingScale`).
 */
import { TAU, densityOf, makeCanvas, makeSprite, type SpriteDef } from '../ctx';
import type { Tier } from '../../sim/tier';

export { TIER_LV, buildingScale, buildingTier, type Tier } from '../../sim/tier';

/** Tier indexes by name, for the thresholds below. */
export const T = { stone: 1, iron: 2, bronze: 3, silver: 4, gold: 5, crystal: 6, legend: 7 } as const;

export interface TierStyle {
  /** CSS filter for the building's own colours (skipped where canvas filters are not supported). */
  filter: string;
  /** Overlay colour grade, top → bottom. */
  sheen: [string, string];
  /** Glowing rim around the silhouette (null: none). */
  rim: string | null;
  rimBlur: number;
  /** Plinth: top, side, edge trim. */
  stone: [string, string];
  trim: string;
  /** Banner cloth, trim and the light the tier gives off ("r,g,b"). */
  banner: string;
  bannerTrim: string;
  light: string;
}

export const TIER_STYLE: readonly TierStyle[] = [
  // Timber
  {
    filter: 'none',
    sheen: ['rgba(0,0,0,0)', 'rgba(0,0,0,0)'],
    rim: null,
    rimBlur: 0,
    stone: ['#9aa6b2', '#5b6672'],
    trim: '#7d8893',
    banner: '#ff7a3a',
    bannerTrim: '#ffd2a8',
    light: '255,180,110',
  },
  // Stone
  {
    filter: 'saturate(1.15) brightness(1.04)',
    sheen: ['rgba(255,196,130,0.34)', 'rgba(120,70,40,0.12)'],
    rim: null,
    rimBlur: 0,
    stone: ['#a9b4be', '#626e7a'],
    trim: '#c9d2da',
    banner: '#ff6b2c',
    bannerTrim: '#ffe0bf',
    light: '255,180,110',
  },
  // Iron
  {
    filter: 'saturate(1.08) contrast(1.08) brightness(1.03)',
    sheen: ['rgba(175,205,235,0.36)', 'rgba(30,45,70,0.2)'],
    rim: 'rgba(190,215,240,0.35)',
    rimBlur: 2,
    stone: ['#8e9aa8', '#465261'],
    trim: '#b7c3cf',
    banner: '#15803d',
    bannerTrim: '#e2e8f0',
    light: '200,222,245',
  },
  // Bronze
  {
    filter: 'saturate(1.25) contrast(1.05) brightness(1.05)',
    sheen: ['rgba(255,160,90,0.42)', 'rgba(140,60,30,0.18)'],
    rim: 'rgba(255,170,100,0.5)',
    rimBlur: 3,
    stone: ['#b7aa9c', '#6e5f52'],
    trim: '#d08a4e',
    banner: '#c2410c',
    bannerTrim: '#f2b26b',
    light: '255,160,80',
  },
  // Silver
  {
    filter: 'saturate(1.12) contrast(1.06) brightness(1.1)',
    sheen: ['rgba(235,245,255,0.46)', 'rgba(110,125,150,0.2)'],
    rim: 'rgba(235,245,255,0.6)',
    rimBlur: 4,
    stone: ['#dde4eb', '#8391a0'],
    trim: '#f1f5f9',
    banner: '#0e7490',
    bannerTrim: '#f1f5f9',
    light: '225,238,255',
  },
  // Gold
  {
    filter: 'saturate(1.32) contrast(1.08) brightness(1.07)',
    sheen: ['rgba(255,220,110,0.5)', 'rgba(180,110,30,0.2)'],
    rim: 'rgba(255,214,110,0.7)',
    rimBlur: 5,
    stone: ['#d6cbb8', '#7d6e58'],
    trim: '#ffcf5a',
    banner: '#8a1c1c',
    bannerTrim: '#ffd35e',
    light: '255,214,120',
  },
  // Crystal
  {
    filter: 'saturate(1.3) contrast(1.08) brightness(1.08)',
    sheen: ['rgba(225,175,255,0.44)', 'rgba(110,55,170,0.22)'],
    rim: 'rgba(210,150,255,0.72)',
    rimBlur: 5,
    stone: ['#dccff0', '#6e5a8e'],
    trim: '#d8b4fe',
    banner: '#6b21a8',
    bannerTrim: '#f5d0fe',
    light: '214,160,255',
  },
  // Legendary
  {
    filter: 'saturate(1.35) contrast(1.1) brightness(1.1)',
    sheen: ['rgba(170,230,255,0.34)', 'rgba(255,205,110,0.3)'],
    rim: 'rgba(150,225,255,0.75)',
    rimBlur: 6,
    stone: ['#e2eef7', '#7f93a6'],
    trim: '#9fe6ff',
    banner: '#1d4ed8',
    bannerTrim: '#ffe08a',
    light: '160,225,255',
  },
];

/** The plinth under a tiered building, in the building's own coordinates (anchor at 0,0). */
export const plinthOf = (sp: SpriteDef): { rx: number; ry: number; cy: number; h: number } => {
  const rx = Math.max(34, sp.w * 0.44);
  const ry = rx * 0.27;
  return { rx, ry, cy: -ry * 0.45, h: 5 + rx * 0.05 };
};

const cache = new WeakMap<SpriteDef, (SpriteDef | undefined)[]>();
let filterOk: boolean | null = null;
function canFilter(g: CanvasRenderingContext2D): boolean {
  if (filterOk === null) {
    g.filter = 'saturate(1.1)';
    filterOk = g.filter === 'saturate(1.1)';
    g.filter = 'none';
  }
  return filterOk;
}

/**
 * Metal accents by tier for buildings whose orange trim is metal (the furnace's copper bands):
 * copper, copper, steel, bronze, silver, gold, amethyst, then frost silver. Null keeps the
 * painted colour.
 */
const ACCENT: readonly ([number, number, number] | null)[] = [
  null,
  null,
  [150, 166, 184],
  [214, 112, 44],
  [226, 234, 242],
  [240, 192, 72],
  [196, 146, 255],
  [206, 236, 255],
];

/** The building sprite as it looks at `tier` (painted once, then cached). `metal`: recolour its trim. */
export function tierSprite(base: SpriteDef, tier: Tier, metal = false): SpriteDef {
  if (tier === 0) return base;
  let list = cache.get(base);
  if (!list) cache.set(base, (list = []));
  return (list[tier] ??= paintTier(base, tier, metal));
}

/** Repaint copper-orange pixels in `rgb`, keeping their light and shade. */
function recolourTrim(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  rgb: [number, number, number],
): void {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const [tr, tg, tb] = rgb;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 8) continue;
    const r = d[i]!;
    const gg = d[i + 1]!;
    const b = d[i + 2]!;
    const mx = Math.max(r, gg, b);
    const mn = Math.min(r, gg, b);
    const l = (mx + mn) / 510;
    if (mx !== r || mx - mn < 60 || l < 0.3) continue; // red-dominant, saturated, not dark
    const hue = ((gg - b) / (mx - mn)) * 60; // 0..60 for reds→yellows
    if (hue < 14 || hue > 42) continue;
    const k = l / 0.51; // the painted copper (#c27a42) becomes exactly `rgb`
    d[i] = Math.min(255, tr * k);
    d[i + 1] = Math.min(255, tg * k);
    d[i + 2] = Math.min(255, tb * k);
  }
  g.putImageData(img, 0, 0);
}

function paintTier(base: SpriteDef, tier: Tier, metal: boolean): SpriteDef {
  const S = TIER_STYLE[tier]!;
  const P = plinthOf(base);
  const padX = Math.max(14, P.rx - base.ax + 8, P.rx - (base.w - base.ax) + 8) + S.rimBlur;
  const padTop = 6 + S.rimBlur;
  const padBottom = Math.max(4, P.cy + P.ry + P.h + 4 - (base.h - base.ay));
  const w = base.w + padX * 2;
  const h = base.h + padTop + padBottom;
  const ax = base.ax + padX;
  const ay = base.ay + padTop;

  // the building's own pixels, colour graded and masked back to its silhouette
  const bc = makeCanvas(base.c.width, base.c.height);
  const bg = bc.getContext('2d')!;
  if (S.filter !== 'none' && canFilter(bg)) bg.filter = S.filter;
  bg.drawImage(base.c, 0, 0);
  bg.filter = 'none';
  const acc = metal ? ACCENT[tier] : null;
  if (acc) recolourTrim(bg, bc.width, bc.height, acc);
  bg.globalCompositeOperation = 'overlay';
  const sh = bg.createLinearGradient(0, 0, 0, bc.height);
  sh.addColorStop(0, S.sheen[0]);
  sh.addColorStop(0.55, 'rgba(0,0,0,0)');
  sh.addColorStop(1, S.sheen[1]);
  bg.fillStyle = sh;
  bg.fillRect(0, 0, bc.width, bc.height);
  if (tier >= T.silver) {
    // a slanted glint across the walls
    const gl = bg.createLinearGradient(0, 0, bc.width, bc.height * 0.6);
    gl.addColorStop(0.3, 'rgba(255,255,255,0)');
    gl.addColorStop(0.42, 'rgba(255,250,220,0.32)');
    gl.addColorStop(0.5, 'rgba(255,255,255,0)');
    bg.fillStyle = gl;
    bg.fillRect(0, 0, bc.width, bc.height);
  }
  bg.globalCompositeOperation = 'destination-in';
  bg.drawImage(base.c, 0, 0);

  const ss = densityOf(base); // the tier keeps the building's own sharpness
  return makeSprite(
    w,
    h,
    ax,
    ay,
    (g) => {
      paintPlinth(g, ax, ay, P, S, tier);
      g.save();
      if (S.rim) {
        g.shadowColor = S.rim;
        g.shadowBlur = S.rimBlur * ss; // shadow blur is in canvas pixels, not logical ones
      }
      g.drawImage(bc, padX, padTop, base.w, base.h);
      g.restore();
    },
    ss,
  );
}

/** The emblem's gem by tier (gold: ruby, crystal: amethyst, legendary: ice). */
const GEM: Readonly<Partial<Record<number, string>>> = { 5: '#ff5a4a', 6: '#c084fc', 7: '#bff0ff' };

function paintPlinth(
  g: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  P: ReturnType<typeof plinthOf>,
  S: TierStyle,
  tier: Tier,
): void {
  const cx = ax;
  const cy = ay + P.cy;
  const { rx, ry, h } = P;
  // shadow
  g.fillStyle = 'rgba(10,20,32,0.32)';
  g.beginPath();
  g.ellipse(cx + 4, cy + h + 3, rx + 6, ry + 4, 0, 0, TAU);
  g.fill();
  // side band
  const sd = g.createLinearGradient(0, cy, 0, cy + ry + h);
  sd.addColorStop(0, S.stone[1]);
  sd.addColorStop(1, '#2c3540');
  g.fillStyle = sd;
  g.beginPath();
  g.ellipse(cx, cy + h, rx, ry, 0, 0, Math.PI);
  g.lineTo(cx - rx, cy);
  g.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
  g.closePath();
  g.fill();
  // blocks on the side band
  g.strokeStyle = 'rgba(20,28,38,0.35)';
  g.lineWidth = 1;
  for (let k = 1; k < 10; k++) {
    const a = (k / 10) * Math.PI;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y + h);
    g.stroke();
  }
  // a dark seam under the top, then the top lit from the upper left
  g.fillStyle = 'rgba(14,20,30,0.45)';
  g.beginPath();
  g.ellipse(cx, cy + 1.2, rx, ry, 0, 0, TAU);
  g.fill();
  const tp = g.createRadialGradient(cx - rx * 0.35, cy - ry * 0.6, rx * 0.1, cx, cy, rx * 1.05);
  tp.addColorStop(0, S.stone[0]);
  tp.addColorStop(1, S.stone[1]);
  g.fillStyle = tp;
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  g.fill();
  // cobbles: rings of small rounded stones, each lit on its upper edge
  g.save();
  g.beginPath();
  g.ellipse(cx, cy, rx - 1, ry - 1, 0, 0, TAU);
  g.clip();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let ring = 0; ring < 4; ring++) {
    const f = 0.32 + ring * 0.22;
    const n = Math.round(10 + ring * 7);
    for (let k = 0; k < n; k++) {
      const a = ((k + (ring % 2) * 0.5) / n) * TAU;
      const x = cx + Math.cos(a) * rx * f;
      const y = cy + Math.sin(a) * ry * f;
      const sw = (rx * 0.5) / n + 2.2 + rnd() * 1.2;
      g.fillStyle = `rgba(20,28,40,${0.16 + rnd() * 0.08})`;
      g.beginPath();
      g.ellipse(x, y + 0.6, sw, sw * 0.36, 0, 0, TAU);
      g.fill();
      g.fillStyle = `rgba(255,255,255,${0.08 + rnd() * 0.08})`;
      g.beginPath();
      g.ellipse(x - 0.3, y - 0.3, sw * 0.8, sw * 0.26, 0, Math.PI, TAU);
      g.fill();
    }
  }
  // contact shade where the building stands
  const ao = g.createRadialGradient(cx, cy - ry * 0.25, 0, cx, cy - ry * 0.25, rx * 0.62);
  ao.addColorStop(0, 'rgba(12,18,30,0.34)');
  ao.addColorStop(1, 'rgba(12,18,30,0)');
  g.fillStyle = ao;
  g.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
  // snow lying at the back edge and the sides
  for (const [a0, a1] of [
    [Math.PI * 1.08, Math.PI * 1.42],
    [Math.PI * 1.62, Math.PI * 1.9],
    [Math.PI * 0.06, Math.PI * 0.22],
  ] as const) {
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, a0, a1);
    g.ellipse(cx, cy, rx * 0.88, ry * 0.8, 0, a1 - 0.04, a0 + 0.04, true);
    g.closePath();
    g.fill();
  }
  g.restore();
  // the side band's lower edge in deeper shade
  g.strokeStyle = 'rgba(10,16,26,0.5)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.ellipse(cx, cy + h, rx - 0.6, ry - 0.4, 0, 0.08, Math.PI - 0.08);
  g.stroke();
  // trim on the edge
  g.strokeStyle = S.trim;
  g.lineWidth = tier >= T.silver ? 2.6 : tier >= T.iron ? 2.2 : 1.8;
  g.beginPath();
  g.ellipse(cx, cy, rx - 1, ry - 1, 0, 0, TAU);
  g.stroke();
  if (tier >= T.iron) {
    // rivets (iron) / studs (bronze+) along the front edge
    g.fillStyle = S.trim;
    for (let k = 1; k < 8; k++) {
      const a = (k / 8) * Math.PI;
      g.beginPath();
      g.arc(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry + h * 0.5, tier >= T.bronze ? 2.2 : 1.4, 0, TAU);
      g.fill();
    }
  }
  if (tier >= T.gold) {
    // an emblem on the front: a gem in a gold setting
    const ex = cx;
    const ey = cy + ry + h * 0.5;
    g.fillStyle = S.trim;
    g.beginPath();
    g.moveTo(ex, ey - 7);
    g.lineTo(ex + 7, ey);
    g.lineTo(ex, ey + 7);
    g.lineTo(ex - 7, ey);
    g.closePath();
    g.fill();
    g.fillStyle = GEM[tier] ?? '#ff5a4a';
    g.beginPath();
    g.moveTo(ex, ey - 4);
    g.lineTo(ex + 4, ey);
    g.lineTo(ex, ey + 4);
    g.lineTo(ex - 4, ey);
    g.closePath();
    g.fill();
  }
  if (tier >= T.crystal) {
    // crystal clusters at the sides: amethyst, then ice
    const [hi, lo] = tier >= T.legend ? ['#f2fbff', '#5fc4f0'] : ['#f8ecff', '#9b5de5'];
    for (const sx of [-1, 1]) {
      const x = cx + sx * rx * 0.86;
      const y = cy + ry * 0.35;
      const cr = g.createLinearGradient(x, y - 22, x, y);
      cr.addColorStop(0, hi);
      cr.addColorStop(1, lo);
      g.fillStyle = cr;
      for (const [dx, hh, ww] of [
        [0, 22, 5],
        [-6 * sx, 14, 4],
        [6 * sx, 12, 3.5],
      ] as const) {
        g.beginPath();
        g.moveTo(x + dx - ww, y);
        g.lineTo(x + dx, y - hh);
        g.lineTo(x + dx + ww, y);
        g.closePath();
        g.fill();
      }
    }
  }
}
