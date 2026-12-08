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
 * On top of that, every level from 2 repaints the building's main colour (its roof or walls) in
 * the level's own colour (`levelPaints`), so each level up is a visible change.
 *
 * `tierSprite` paints a level's version of a building sprite once (on first use) and caches it;
 * the world layer (`drawBuilding`) adds the level's decorations (flag, lantern, banners,
 * braziers, sparkles, floating crystals) and the level-up light show. Each level also grows the
 * building (`buildingScale`).
 */
import { TAU, densityOf, makeCanvas, makeSprite, type SpriteDef } from '../ctx';
import { levelPaints, lookLv, type Tier } from '../../sim/tier';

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

/** Painted looks per base sprite, by `tier * 16 + level` (a few per sprite, oldest dropped first). */
const cache = new WeakMap<SpriteDef, Map<number, SpriteDef>>();
const KEEP_LOOKS = 8;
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
 * The building sprite as it looks at `tier` and `lvl` (painted once, then cached). `metal`: the
 * building is iron with metal bands (the furnace): the bands take the level's colour and the iron
 * an enamel glaze of it.
 */
export function tierSprite(base: SpriteDef, tier: Tier, metal = false, lvl = 1): SpriteDef {
  const look = lookLv(lvl);
  if (tier === 0 && look === 1) return base;
  let m = cache.get(base);
  if (!m) cache.set(base, (m = new Map()));
  const key = tier * 16 + look;
  let sp = m.get(key);
  if (!sp) {
    const painted = look > 1 ? levelSprite(base, look, metal) : base;
    sp = tier ? paintTier(painted, tier) : painted;
    m.set(key, sp);
    if (m.size > KEEP_LOOKS) m.delete(m.keys().next().value!);
  }
  return sp;
}

/** The colour level `lvl` paints `base` (gold at level 1, which keeps the painted colours). */
export function paintOf(base: SpriteDef, lvl: number): string {
  const look = lookLv(lvl);
  return look === 1 ? '#ffd27a' : paintsOf(base)[look]!;
}

/** `paintOf` as "r,g,b", for gradients. */
export function paintRgb(base: SpriteDef, lvl: number): string {
  const c = paintOf(base, lvl);
  return `${parseInt(c.slice(1, 3), 16)},${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)}`;
}

const paints = new WeakMap<SpriteDef, string[]>();
/** The colour of every level for this sprite (worked out once). */
function paintsOf(base: SpriteDef): string[] {
  let p = paints.get(base);
  if (!p) paints.set(base, (p = levelPaints(mainHue(base)?.hue ?? null)));
  return p;
}

// ------------------------------------------------------------------ level colours

/** RGB (0–255) → [hue 0–360, saturation 0–1, lightness 0–1]. */
function hsl(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b) / 255;
  const mn = Math.min(r, g, b) / 255;
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (d < 1e-4) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const h = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

function rgbOf(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/** Below this share of repainted pixels, a building's pale body is tinted too. */
const PALE_BODY = 0.13;

const hueGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** A sprite's main colour: its hue and how saturated a pixel must be to count as that paint. */
interface MainHue {
  hue: number;
  minSat: number;
}
const hues = new WeakMap<SpriteDef, MainHue | null>();

/**
 * The hue most of a sprite's coloured pixels share (its roof or walls). Bold paint counts first;
 * a building with little of it (bare wood, a purple barn in soft paint) falls back to its softer
 * colours, and one with hardly any colour at all (a coal shed, white tents) has none.
 */
function mainHue(base: SpriteDef): MainHue | null {
  if (hues.has(base)) return hues.get(base)!;
  const { width: w, height: h } = base.c;
  const d = base.c.getContext('2d')!.getImageData(0, 0, w, h).data;
  let found: MainHue | null = null;
  for (const minSat of [0.42, 0.26]) {
    const bins = new Float64Array(24);
    const sums = new Float64Array(24);
    let all = 0;
    for (let y = 0; y < h; y += 2)
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        if (d[i + 3]! < 200) continue;
        all++;
        const [hu, sa, li] = hsl(d[i]!, d[i + 1]!, d[i + 2]!);
        if (sa < minSat || li < 0.22 || li > 0.72) continue;
        const k = Math.floor(hu / 15) % 24;
        bins[k]!++;
        sums[k]! += hu;
      }
    let best = 0;
    let bk = 0;
    for (let k = 0; k < 24; k++) {
      const n = bins[(k + 23) % 24]! * 0.5 + bins[k]! + bins[(k + 1) % 24]! * 0.5;
      if (n > best) [best, bk] = [n, k];
    }
    const share = all ? best / all : 0;
    if (share >= 0.08 || (minSat < 0.3 && share >= 0.03)) {
      found = { hue: sums[bk]! / Math.max(1, bins[bk]!), minSat: minSat - 0.12 };
      break;
    }
  }
  hues.set(base, found);
  return found;
}

/**
 * `base` with its main colour repainted in level `look`'s colour, keeping light and shade. A
 * building with little colour of its own (white tents, a felt yurt, a sand ring) also has its pale
 * body tinted; the furnace (`metal`) gets its bands repainted and its iron glazed.
 */
function levelSprite(base: SpriteDef, look: number, metal: boolean): SpriteDef {
  const main = mainHue(base);
  const target = paintsOf(base)[look]!;
  const tr = parseInt(target.slice(1, 3), 16);
  const tg = parseInt(target.slice(3, 5), 16);
  const tb = parseInt(target.slice(5, 7), 16);
  const [th, ts, tl] = hsl(tr, tg, tb);
  const c = makeCanvas(base.c.width, base.c.height);
  const g = c.getContext('2d')!;
  g.drawImage(base.c, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const done = new Uint8Array(d.length / 4);
  const mix = (i: number, [r, gg, b]: [number, number, number], k: number): void => {
    d[i] = d[i]! + (r - d[i]!) * k;
    d[i + 1] = d[i + 1]! + (gg - d[i + 1]!) * k;
    d[i + 2] = d[i + 2]! + (b - d[i + 2]!) * k;
  };
  const lift = (tl - 0.5) * 0.35;
  let opaque = 0;
  let changed = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 8) continue;
    opaque++;
    if (!main) continue;
    const [hu, sa, li] = hsl(d[i]!, d[i + 1]!, d[i + 2]!);
    if (sa < main.minSat || li < 0.08 || li > 0.88) continue;
    if (li > 0.6 && hu > 32 && hu < 62) continue; // lit windows and lamps keep their warm glow
    if (metal && (sa > 0.82 || li > 0.62)) continue; // the furnace's fire keeps burning orange
    const gap = hueGap(hu, main.hue);
    if (gap > 20) continue;
    const k = gap < 14 ? 1 : (20 - gap) / 6; // soft edge of the hue window
    mix(i, rgbOf(th, Math.min(0.95, Math.max(sa, ts * 0.85)), Math.min(0.9, Math.max(0.06, li + lift))), k);
    done[i / 4] = 1;
    changed++;
  }
  if (metal) {
    // an enamel glaze of the level's colour on the iron, above the stone platform
    const rows = Math.floor(c.height * 0.72);
    for (let i = 0; i < rows * c.width * 4; i += 4) {
      if (d[i + 3]! < 8 || done[i / 4]) continue;
      const [, sa, li] = hsl(d[i]!, d[i + 1]!, d[i + 2]!);
      if (li < 0.14 || li > 0.6 || sa > 0.3) continue;
      mix(i, rgbOf(th, 0.55, li * 1.08), 0.34);
    }
  } else if (opaque && changed / opaque < PALE_BODY) {
    // little colour of its own: tint the pale body (canvas, felt, sand), not the snow on it
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3]! < 8 || done[i / 4]) continue;
      const [hu, sa, li] = hsl(d[i]!, d[i + 1]!, d[i + 2]!);
      if (li < 0.42 || li > 0.9 || sa > 0.45) continue;
      if (hu > 185 && hu < 235 && sa > 0.12) continue; // blue snow shade
      const fade = li > 0.86 ? (0.9 - li) / 0.04 : 1;
      mix(i, rgbOf(th, Math.min(0.75, ts * 0.62), Math.min(0.86, li * 0.97)), 0.72 * fade);
    }
  }
  g.putImageData(img, 0, 0);
  return { c, w: base.w, h: base.h, ax: base.ax, ay: base.ay };
}

function paintTier(base: SpriteDef, tier: Tier): SpriteDef {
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
