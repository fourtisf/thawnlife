/**
 * Outfits of Solenne, Bram and Nika (see `outfit-art.ts`), in the busts' 100×100 space:
 *  - Dawnguard Solenne (rare): rose-pink dawn plate, rose-gold trims, a rose on her crown, petals.
 *  - Eclipse Solenne (epic): black-violet plate with silver trims and a high collar; her sun turns
 *    into a black eclipse with a burning violet corona; violet flame motes.
 *  - Seraph Solenne (legendary): six golden light wings, white-and-gold plate, a winged crown under a
 *    halo of light, heavenly beams and drifting feathers.
 *  - Oakheart Bram (rare): green-bronze armour, an oak wreath, a wooden shield rim, a few leaves.
 *  - Glacier Titan Bram (legendary): ice plate with crystal pauldrons, frost-white hair, an ice-crown
 *    helm, frost runes glowing on his shield, glacier spires and an aurora behind him.
 *  - Snowdrift Nika (rare): white-silver furs, snowflake beads in her braid, a fur-trimmed cloak.
 *  - Aurora Huntress Nika (legendary): aurora ribbons, a spectral starlight wolf, a crystal bow, a
 *    circlet of ice stars and a starry night.
 *
 * Recolours are `hueRemap` rules plus a few exact colours of the hero's own painting overridden
 * (`remap`) where one hue family has to split (Solenne's ivory plate, sun disc, hair and gold share
 * their hues; Nika's cloak and her teal magic do too). An override that stops matching (the painter
 * changed a colour) only falls back to the rules. The top level only declares (module-cycle rule).
 */
import type { Ctx2D, GradientLike } from '../ctx';
import { gem, mix, tint, type Metal } from './anime-kit';
import { bustTime, type G } from './hero-art';
import type { OutfitArt, OutfitFx, OutfitPack } from './outfit-art';
import { hueRemap, type HueRule } from './recolor';

type C = Ctx2D;
type Stops = readonly (readonly [number, string])[];

const TAU = Math.PI * 2;
const INK = '#1c1322';

// ------------------------------------------------------------------ shared pieces

/** A repeatable 0 … 1 from a number. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** 0 … 1 through a cycle of `p` seconds, `t` seconds in, offset `off` cycles. */
const saw = (t: number, p: number, off = 0): number => (((t / p + off) % 1) + 1) % 1;

function lg(g: C, x0: number, y0: number, x1: number, y1: number, stops: Stops): GradientLike {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

function rg(g: C, x: number, y: number, r: number, stops: Stops, x0 = x, y0 = y, r0 = 0): GradientLike {
  const gr = g.createRadialGradient(x0, y0, r0, x, y, r);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

/** An added soft glow of radius `r` (one radial gradient), at strength `a`. */
function bloom(g: C, x: number, y: number, r: number, col: string, a: number): void {
  if (a <= 0 || r <= 0) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= Math.min(1, a);
  g.fillStyle = rg(g, x, y, r, [
    [0, col],
    [1, 'rgba(0,0,0,0)'],
  ]);
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.restore();
}

/** Stroke the current path. */
function line(g: C, w: number, col: string | GradientLike): void {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

/** Fill the current path and ink its outline. */
function inked(g: C, style: string | GradientLike, w = 1, col = INK): void {
  g.fillStyle = style;
  g.fill();
  line(g, w, col);
}

/**
 * Ink under, fill over: the outline stroked `w` wide first, then the fill on top, so overlapping
 * shapes in one path read as a single silhouette (no lines crossing inside it).
 */
function silhouette(g: C, style: string | GradientLike, w: number, col = INK): void {
  line(g, w * 2, col);
  g.fillStyle = style;
  g.fill();
}

/** Appends a four-pointed star of reach `r` (waist `k`). */
function star4(g: C, x: number, y: number, r: number, k = 0.16): void {
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x + r * k, y - r * k, x + r, y);
  g.quadraticCurveTo(x + r * k, y + r * k, x, y + r);
  g.quadraticCurveTo(x - r * k, y + r * k, x - r, y);
  g.quadraticCurveTo(x - r * k, y - r * k, x, y - r);
  g.closePath();
}

/** Appends an `n`-pointed star: points at `r`, valleys at `r * k`, the first point toward `a`. */
function starN(g: C, x: number, y: number, r: number, k: number, n: number, a = -Math.PI / 2): void {
  for (let i = 0; i < n * 2; i++) {
    const an = a + (i * Math.PI) / n;
    const rr = i % 2 ? r * k : r;
    if (i) g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr);
    else g.moveTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr);
  }
  g.closePath();
}

/** Appends a crystal shard: its base centred on (x, y), `h` long toward angle `a` (0 = up), `w` wide. */
function shard(g: C, x: number, y: number, w: number, h: number, a: number): void {
  const ux = Math.sin(a);
  const uy = -Math.cos(a);
  const nx = -uy;
  const ny = ux;
  g.moveTo(x - nx * w * 0.5, y - ny * w * 0.5);
  g.lineTo(x - nx * w * 0.36 + ux * h * 0.64, y - ny * w * 0.36 + uy * h * 0.64);
  g.lineTo(x + ux * h, y + uy * h);
  g.lineTo(x + nx * w * 0.36 + ux * h * 0.64, y + ny * w * 0.36 + uy * h * 0.64);
  g.lineTo(x + nx * w * 0.5, y + ny * w * 0.5);
  g.closePath();
}

/** Appends a shard's ridge (see `shard`), from its base to near its tip. */
function ridge(g: C, x: number, y: number, h: number, a: number): void {
  g.moveTo(x, y);
  g.lineTo(x + Math.sin(a) * h * 0.92, y - Math.cos(a) * h * 0.92);
}

/** Appends a six-armed snowflake of radius `r`, turned `a`, with a pair of barbs on each arm. */
function flakePath(g: C, x: number, y: number, r: number, a: number): void {
  for (let k = 0; k < 6; k++) {
    const an = a + (k * TAU) / 6;
    const c = Math.cos(an);
    const s = Math.sin(an);
    g.moveTo(x, y);
    g.lineTo(x + c * r, y + s * r);
    const bx = x + c * r * 0.55;
    const by = y + s * r * 0.55;
    for (const sd of [-1, 1]) {
      const b = an + sd * 0.8;
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(b) * r * 0.32, by + Math.sin(b) * r * 0.32);
    }
  }
}

/** Appends a pointed leaf from its stem at (x, y) toward angle `a`, `len` long, `w` across. */
function leafPath(g: C, x: number, y: number, a: number, len: number, w: number): void {
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const mx = x + ux * len * 0.5;
  const my = y + uy * len * 0.5;
  g.moveTo(x, y);
  g.quadraticCurveTo(mx - uy * w, my + ux * w, x + ux * len, y + uy * len);
  g.quadraticCurveTo(mx + uy * w, my - ux * w, x, y);
  g.closePath();
}

/** Appends a lobed oak leaf from its stem at (x, y) toward angle `a`, `len` long, `w` half-width. */
function oakLeaf(g: C, x: number, y: number, a: number, len: number, w: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const px = (u: number, v: number): number => x + c * u * len - s * v * w;
  const py = (u: number, v: number): number => y + s * u * len + c * v * w;
  // up one edge to the tip (control point, then the sinus after each lobe) and back down the other
  const edge = [
    [0.12, 0.75, 0.3, 0.32],
    [0.42, 0.95, 0.56, 0.34],
    [0.7, 0.8, 0.82, 0.22],
    [0.96, 0.36, 1, 0],
    [0.96, -0.36, 0.82, -0.22],
    [0.7, -0.8, 0.56, -0.34],
    [0.42, -0.95, 0.3, -0.32],
    [0.12, -0.75, 0, -0.12],
  ] as const;
  g.moveTo(px(0, 0.12), py(0, 0.12));
  for (const [cu, cv, eu, ev] of edge) g.quadraticCurveTo(px(cu, cv), py(cu, cv), px(eu, ev), py(eu, ev));
  g.closePath();
}

/** Appends a feather from its quill's root (x, y) toward angle `a`, `len` long, `w` across. */
function feather(g: C, x: number, y: number, a: number, len: number, w: number): void {
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const nx = -uy;
  const ny = ux;
  g.moveTo(x + nx * w * 0.22, y + ny * w * 0.22);
  g.quadraticCurveTo(x + ux * len * 0.5 + nx * w, y + uy * len * 0.5 + ny * w, x + ux * len, y + uy * len);
  g.quadraticCurveTo(
    x + ux * len * 0.56 - nx * w * 0.8,
    y + uy * len * 0.56 - ny * w * 0.8,
    x - nx * w * 0.22,
    y - ny * w * 0.22,
  );
  g.closePath();
}

/**
 * Appends a light wing's feathers: rooted at (ox, oy), pointing `rot` from +x (mirrored when
 * sd < 0), `L` long; row 0 the `n` long primaries fanning from the arm, row 1 the coverts over
 * their roots, row 2 the quills of the primaries (as lines).
 */
function wingPath(
  g: C,
  ox: number,
  oy: number,
  sd: number,
  rot: number,
  L: number,
  n: number,
  row: number,
): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const at = (x: number, y: number): [number, number] => [ox + sd * (x * c - y * s), oy + x * s + y * c];
  const dir = (a: number): number => (sd > 0 ? rot + a : Math.PI - rot - a);
  const arm = (u: number): number => -0.15 * L * Math.sin((Math.PI * Math.min(u, 0.8)) / 0.8);
  for (let i = n - 1; i >= 0; i--) {
    const u = n > 1 ? i / (n - 1) : 0;
    if (row === 1) {
      const sp = 0.56 - 0.5 * u;
      const [bx, by] = at(sp * L, arm(sp) + 0.012 * L);
      feather(g, bx, by, dir(-0.08 + 1.2 * u), L * (0.22 - 0.05 * u), L * 0.09);
      continue;
    }
    const sp = 0.64 - 0.6 * u;
    const [bx, by] = at(sp * L, arm(sp));
    const a = dir(-0.22 + 1.3 * u);
    const len = L * (0.44 - 0.14 * u);
    if (row === 2) {
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(a) * len * 0.8, by + Math.sin(a) * len * 0.8);
    } else feather(g, bx, by, a, len, L * 0.085);
  }
}

/** The arm (leading edge) of a light wing (see `wingPath`), as a path to stroke. */
function wingArm(g: C, ox: number, oy: number, sd: number, rot: number, L: number): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  g.moveTo(ox, oy);
  for (let i = 1; i <= 8; i++) {
    const u = (i / 8) * 0.7;
    const x = u * L;
    const y = -0.15 * L * Math.sin((Math.PI * Math.min(u, 0.8)) / 0.8) - 0.02 * L;
    g.lineTo(ox + sd * (x * c - y * s), oy + x * s + y * c);
  }
}

/** Fill colours of the light wings: gold at the root, white through the vanes, gold at the tips. */
const WING_STOPS: Stops = [
  [0, '#ffe08a'],
  [0.28, '#fff6dc'],
  [0.6, '#ffffff'],
  [0.84, '#fff2c8'],
  [1, '#f2b23a'],
];

/**
 * A golden light wing (see `wingPath`): ink under, the vanes, the coverts and quills and a gold arm
 * when `rich` (portraits); `lw` the outline's weight.
 */
function lightWing(
  g: C,
  ox: number,
  oy: number,
  sd: number,
  rot: number,
  L: number,
  n: number,
  lw: number,
  rich: boolean,
): void {
  g.beginPath();
  wingPath(g, ox, oy, sd, rot, L, n, 0);
  silhouette(g, rg(g, ox, oy, L * 1.08, WING_STOPS), lw, '#6e3c06');
  if (!rich) return;
  g.beginPath();
  wingPath(g, ox, oy, sd, rot, L, n, 2);
  line(g, 0.4, 'rgba(214,150,40,0.85)');
  g.beginPath();
  wingPath(g, ox, oy, sd, rot, L, 5, 1);
  silhouette(
    g,
    rg(g, ox, oy, L * 0.62, [
      [0, '#ffe7a0'],
      [0.6, '#fffbef'],
      [1, '#ffffff'],
    ]),
    lw * 0.8,
    '#8a5410',
  );
  g.beginPath();
  wingArm(g, ox, oy, sd, rot, L);
  line(g, 2.6, '#7a4608');
  line(g, 1.6, '#f6c650');
  line(g, 0.5, '#fff8d8');
}

/** Rose gold, for Dawnguard Solenne. */
const ROSE_GOLD: Metal = { hi: '#fff0ea', base: '#f2b2a0', mid: '#d0837a', low: '#8a4448', line: '#4a1e22' };
/** Bronze, for Oakheart Bram. */
const BRONZE: Metal = { hi: '#ffe2b4', base: '#d4924c', mid: '#a86a2a', low: '#5a3410', line: '#2a1606' };
/** Dark violet silver, for Eclipse Solenne. */
const NIGHT_SILVER: Metal = {
  hi: '#ffffff',
  base: '#cfc8e4',
  mid: '#8e86ae',
  low: '#3e3658',
  line: '#120c22',
};
/** Frost silver, for the ice. */
const FROST: Metal = { hi: '#ffffff', base: '#d8f4ff', mid: '#8fd4f0', low: '#3a7aa8', line: '#0c2a48' };
/** Gold for the light wings and crowns. */
const HALO_GOLD: Metal = { hi: '#fffbe0', base: '#ffd45a', mid: '#e0a030', low: '#9a5e10', line: '#5a3006' };

/** Metal fill along (x0, y0) → (x1, y1). */
const metalFill = (g: C, x0: number, y0: number, x1: number, y1: number, m: Metal): GradientLike =>
  lg(g, x0, y0, x1, y1, [
    [0, m.hi],
    [0.45, m.base],
    [1, m.low],
  ]);

// ------------------------------------------------------------------ recolours

type Over = Map<string, string>;

/**
 * A recolour: the exact colours `over` fills in (on first use) take their new colour, the rest go
 * through `hueRemap(rules)` (which keeps skin, ink and white as they are).
 */
function remap(rules: readonly HueRule[], over?: (m: Over) => void): (css: string) => string {
  const base = hueRemap(rules);
  let m: Over | null = null;
  return (css) => {
    if (!m) {
      m = new Map();
      over?.(m);
    }
    return m.get(css) ?? base(css);
  };
}

/** Each colour of `from` → the colour at the same place in `to`. */
function zip(m: Over, from: readonly string[], to: readonly string[]): void {
  from.forEach((c, i) => {
    const d = to[i];
    if (d) m.set(c, d);
  });
}

/** A painted colour and its tints at `ks` (as the painters shade it) → the new colour and its tints. */
function family(m: Over, from: string, to: string, ks: readonly number[]): void {
  m.set(from, to);
  for (const k of ks) m.set(tint(from, k), tint(to, k));
}

/** The tints an anime eye derives from its iris colour. */
const EYE_TINTS = [-0.66, -0.18, 0.5, 0.35, 0.6, -0.7, -0.8] as const;
/** The tints `clothFill` and the outlines derive from a cloth colour. */
const CLOTH_TINTS = [0.22, -0.42, -0.5, -0.6, -0.35, 0.1, 0.3, -0.1] as const;

/** Into the head space of a rig: tilted `tilt` about its neck (1.5 radii under the skull's centre). */
function headSpace(g: C, x: number, y: number, r: number, tilt: number): void {
  const py = y + r * 1.5;
  g.translate(x, py);
  g.rotate(tilt);
  g.translate(-x, -py);
}

/** An outfit's aura (or particles) drawn big round a portrait, centred on (x, y). */
function fxAt(g: C, fx: OutfitFx, x: number, y: number, R: number): void {
  g.save();
  g.translate(x, y);
  fx(g, { t: bustTime(), R, hi: true, ph: 0 });
  g.restore();
}

// ------------------------------------------------------------------ Solenne

/** Solenne's head (as her painter rigs it): skull centre, radius, tilt and the face's stretch. */
const SOL = { x: 52.5, y: 37.5, r: 16.2, tilt: 0.1, sx: 0.95, sy: 1.05 } as const;
/** Her crown's band in head space: its centre and radius. */
const SOL_BAND = { x: 52.5, y: 46.41, R: 23 } as const;
/** The sun disc behind her head. */
const SOL_SUN = { x: 54, y: 33, r: 24 } as const;

/** Into Solenne's head space, the face stretched as her painter draws it (her crown is there). */
function solHead(g: C): void {
  headSpace(g, SOL.x, SOL.y, SOL.r, SOL.tilt);
  g.translate(SOL.x, SOL.y);
  g.scale(SOL.sx, SOL.sy);
  g.translate(-SOL.x, -SOL.y);
}

/** A point on her crown's band (head space): angle `an` about its centre, `dr` off its radius. */
const bandPt = (an: number, dr = 0): [number, number] => [
  SOL_BAND.x + Math.cos(an) * (SOL_BAND.R + dr),
  SOL_BAND.y + Math.sin(an) * (SOL_BAND.R + dr),
];

/** Her ivory plate (breastplate, pauldrons, vambraces, the spear's shaft) and its line art. */
const SOL_IVORY = [
  '#fffaee',
  '#f3e3c6',
  '#d8b688',
  '#a07a4a',
  '#f1dfc0',
  '#dcbb8c',
  '#a8814e',
  '#e6d8be',
  '#9a8668',
  '#4a2a14',
  'rgba(176,104,40,0.32)',
] as const;
/** Her sun: the disc, its rays and rings, the light round it. */
const SOL_SUN_COLS = [
  '#f07a1a',
  '#fa9a2c',
  '#ffc04a',
  '#ffe8a0',
  '#ffcc5a',
  '#a85a0a',
  'rgba(255,250,222,1)',
  'rgba(255,206,96,0.95)',
  'rgba(255,150,40,0.7)',
  'rgba(176,90,14,0.7)',
  'rgba(190,100,16,0.75)',
  'rgba(255,246,200,0.95)',
  'rgba(255,206,100,0.9)',
] as const;
/** Her hair: cream over a honey underside, the angel ring's band, the brows. */
const SOL_HAIR = [
  '#fcebc0',
  '#fffaf0',
  '#cc7e2c',
  '#5a2a08',
  '#eab86c',
  '#f8d898',
  '#a05a1a',
  '#4a2206',
  '#e8a24c',
  '#fff2d0',
  '#6a3410',
] as const;
/** Her magic: the light at the spear and the hand, the little sun, the sparks and the motes. */
const SOL_FX = [
  'rgba(255,224,130,0.95)',
  'rgba(255,220,120,0.95)',
  '#fff4c0',
  '#ffc63a',
  '#ff8418',
  'rgba(150,66,8,0.85)',
  '#fff0a8',
  'rgba(255,250,210,1)',
  'rgba(255,196,80,0.9)',
] as const;
/** The folds of her cape. */
const SOL_FOLDS = ['rgba(60,4,12,0.55)', 'rgba(255,170,160,0.5)'] as const;

/** Her sun crown on the battle figure (as `headwear` paints it), in metal `m`, spikes `spike` tall. */
function solCrownHat(g: C, m: Metal, spike = 1): void {
  const cx = 1.5;
  const cy = -57.6;
  const R = 8.55;
  g.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (1.2 + k * 0.1);
    const h = (k === 3 ? 0.78 : k % 2 ? 0.5 : 0.36) * 9.5 * spike;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const bx = cx + ux * (R - 0.5);
    const by = cy + uy * (R - 0.5);
    g.moveTo(bx + uy * 1.6, by - ux * 1.6);
    g.lineTo(bx + ux * h, by + uy * h);
    g.lineTo(bx - uy * 1.6, by + ux * 1.6);
    g.closePath();
  }
  inked(g, metalFill(g, 0, -75, 0, -63, m), 0.9);
  g.beginPath();
  g.arc(cx, cy, R, Math.PI * 1.15, Math.PI * 1.85);
  line(g, 3.4, INK);
  line(g, 1.9, m.base);
}

// ---- Dawnguard Solenne (rare)

/** A rose of radius `r`: five petals, a cupped heart, a swirl, a dewdrop. */
function rose(g: C, x: number, y: number, r: number, rot: number): void {
  g.beginPath();
  for (let k = 0; k < 5; k++) {
    const a = rot + (k * TAU) / 5;
    const px = x + Math.cos(a) * r * 0.5;
    const py = y + Math.sin(a) * r * 0.5;
    g.moveTo(px + r * 0.56, py);
    g.arc(px, py, r * 0.56, 0, TAU);
  }
  inked(
    g,
    rg(g, x, y, r * 1.06, [
      [0, '#fff4f6'],
      [0.42, '#ffb6c8'],
      [1, '#e04c7c'],
    ]),
    0.5,
    '#6a1032',
  );
  g.beginPath();
  for (let k = 0; k < 3; k++) {
    const a = rot + 0.6 + (k * TAU) / 3;
    const px = x + Math.cos(a) * r * 0.22;
    const py = y + Math.sin(a) * r * 0.22;
    g.moveTo(px + r * 0.36, py);
    g.arc(px, py, r * 0.36, 0, TAU);
  }
  inked(
    g,
    rg(g, x - r * 0.1, y - r * 0.15, r * 0.62, [
      [0, '#ffe6ee'],
      [1, '#ff6e9a'],
    ]),
    0.42,
    '#6a1032',
  );
  g.beginPath();
  g.arc(x + r * 0.04, y + r * 0.02, r * 0.2, rot, rot + 4.4);
  line(g, 0.42, '#8a1a44');
  g.beginPath();
  g.arc(x - r * 0.42, y - r * 0.46, r * 0.11, 0, TAU);
  g.fillStyle = '#ffffff';
  g.fill();
}

/** Rose-gold leaves round a point, then the rose. */
function roseSpray(g: C, x: number, y: number, r: number, out: number): void {
  const leaves = [
    [out - 0.95, r * 1.25],
    [out + 0.45, r * 1.05],
    [out - 2.3, r * 0.95],
  ] as const;
  g.beginPath();
  for (const [a, l] of leaves) leafPath(g, x, y, a, l, r * 0.44);
  inked(g, metalFill(g, x - r, y - r, x + r, y + r, ROSE_GOLD), 0.5, ROSE_GOLD.line);
  g.beginPath();
  for (const [a, l] of leaves) {
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l * 0.8, y + Math.sin(a) * l * 0.8);
  }
  line(g, 0.35, 'rgba(110,40,44,0.75)');
  rose(g, x, y, r, out + 0.3);
}

/** Rose petals drifting down across the card and turning. */
function petals(g: C, T: number, n: number, seed: number): void {
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const u = saw(T, 8 + (k % 3) * 1.7, hash(seed + k));
    const x = 6 + hash(seed + k * 7) * 88 + 4 * Math.sin(T * 0.9 + k * 1.3);
    const y = -4 + u * 108;
    const a = T * (0.8 + 0.25 * (k % 3)) + k * 1.9;
    const fl = 0.35 + 0.65 * Math.abs(Math.cos(T * 1.7 + k));
    g.moveTo(x + Math.cos(a) * 1.9, y + Math.sin(a) * 1.9);
    g.ellipse(x, y, 1.9, 1.1 * fl, a, 0, TAU);
  }
  g.fillStyle = 'rgba(255,186,204,0.92)';
  g.fill();
  g.strokeStyle = 'rgba(170,40,90,0.7)';
  g.lineWidth = 0.35;
  g.stroke();
}

const solenneDawn: OutfitArt = {
  bust: {
    recolor: remap(
      [
        { hue: [335, 372], sat: [0.25, 1], to: 338, s: 0.85, l: 0.1 },
        { hue: [5, 26.5], sat: [0.9, 1], to: 346, s: 0.95, l: 0.02 },
        { hue: [26.5, 64], to: 10, s: 0.72, l: 0.03 },
      ],
      (m) => {
        zip(m, SOL_IVORY, [
          '#fff8f8',
          '#fbe4ea',
          '#e6aebe',
          '#a85a78',
          '#f9e0e6',
          '#e4adbc',
          '#a85e7a',
          '#f0d8de',
          '#9a6a7a',
          '#4a1630',
          'rgba(176,60,100,0.3)',
        ]);
        zip(m, SOL_SUN_COLS, [
          '#f2607a',
          '#fb8a8e',
          '#ffb4a4',
          '#fff0e4',
          '#ffc4b0',
          '#a83a58',
          'rgba(255,246,240,1)',
          'rgba(255,186,190,0.95)',
          'rgba(255,110,150,0.7)',
          'rgba(176,60,100,0.7)',
          'rgba(190,70,110,0.75)',
          'rgba(255,220,226,0.95)',
          'rgba(255,160,170,0.9)',
        ]);
        zip(m, SOL_HAIR, [
          '#ffe4dc',
          '#fff6f2',
          '#d47a70',
          '#5a1e22',
          '#f0aca0',
          '#f8d0c4',
          '#a04a48',
          '#4a1618',
          '#ec9a8c',
          '#fff0ec',
          '#6a2428',
        ]);
      },
    ),
    back: ['#ffa6b4', '#3a0c26', 'light', true],
    front(g) {
      // a rose with rose-gold leaves on the left of her crown, petals drifting past
      g.save();
      solHead(g);
      const an = -Math.PI / 2 - 0.6;
      const [x, y] = bandPt(an, 0.6);
      roseSpray(g, x, y, 5.2, an);
      g.restore();
      petals(g, bustTime(), 6, 11);
    },
  },
  hat(g) {
    solCrownHat(g, ROSE_GOLD);
    g.save();
    g.translate(-6.4, -63.6);
    g.scale(0.55, 0.55);
    roseSpray(g, 0, 0, 5.2, -2.2);
    g.restore();
  },
  bare: true,
};

// ---- Eclipse Solenne (epic)

/** A black sun: a dark disc ringed in violet fire, a bright bead of light on its rim. */
function eclipseDisc(g: C, x: number, y: number, r: number, T: number, a = 1): void {
  bloom(g, x, y, r * 3, 'rgba(150,80,255,0.9)', (0.5 + 0.2 * Math.sin(T * 2.2)) * a);
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = rg(g, x, y, r, [
    [0, '#000000'],
    [0.78, '#0c0518'],
    [1, '#3c1a70'],
  ]);
  g.fill();
  line(g, r * 0.24, '#d2b0ff');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  const ba = -0.8 + (T ? 0.3 * Math.sin(T * 0.7) : 0);
  star4(g, x + Math.cos(ba) * r, y + Math.sin(ba) * r, r * 0.9, 0.12);
  g.fillStyle = '#f4ecff';
  g.fill();
  g.restore();
}

/** Violet flame tongues licking out round a disc of radius `r` (under it), `n` of them. */
function corona(g: C, x: number, y: number, r: number, T: number, n: number, a = 1): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= a;
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const an = (k / n) * TAU + T * 0.15 + hash(k) * 0.35;
    const fl = T ? 0.78 + 0.22 * Math.sin(T * (5 + hash(k + 3) * 3) + k * 2.1) : 0.86;
    const len = r * (0.34 + 0.34 * hash(k + 11)) * fl;
    const w = r * (0.15 + 0.07 * hash(k + 5));
    const bend = 0.22 * Math.sin(T * 2 + k);
    const c = Math.cos(an);
    const s = Math.sin(an);
    const bx = x + c * r * 0.86;
    const by = y + s * r * 0.86;
    const tx = x + Math.cos(an + bend) * (r + len);
    const ty = y + Math.sin(an + bend) * (r + len);
    const mx = x + Math.cos(an + bend * 0.4) * (r + len * 0.42);
    const my = y + Math.sin(an + bend * 0.4) * (r + len * 0.42);
    g.moveTo(bx - s * w, by + c * w);
    g.quadraticCurveTo(mx - s * w * 0.9, my + c * w * 0.9, tx, ty);
    g.quadraticCurveTo(mx + s * w * 0.9, my - c * w * 0.9, bx + s * w, by - c * w);
    g.closePath();
  }
  g.fillStyle = rg(g, x, y, r * 1.75, [
    [0.45, 'rgba(250,236,255,1)'],
    [0.58, 'rgba(200,140,255,0.95)'],
    [0.8, 'rgba(120,50,240,0.8)'],
    [1, 'rgba(70,10,180,0)'],
  ]);
  g.fill();
  g.restore();
}

/** Violet flame motes rising (filled teardrops round a soft halo), `n` of them in a box. */
function violetMotes(
  g: C,
  t: number,
  n: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  s: number,
): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  const pts: number[] = [];
  for (let k = 0; k < n; k++) {
    const u = saw(t, 2.4 + (k % 3) * 0.7, hash(k + 21));
    const x = x0 + hash(k + 31) * (x1 - x0) + Math.sin(t * 1.7 + k) * s * 1.2;
    const y = y1 - u * (y1 - y0);
    const h = s * (1 - u * 0.55) * (t ? 0.8 + 0.2 * Math.sin(t * 12 + k) : 0.9);
    pts.push(x, y, h);
  }
  for (const [col, k, al] of [
    ['rgba(130,60,255,0.9)', 1.5, 0.3],
    ['rgba(180,120,255,0.95)', 1, 0.85],
    ['rgba(246,236,255,1)', 0.45, 1],
  ] as const) {
    g.beginPath();
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i]!;
      const y = pts[i + 1]!;
      const h = pts[i + 2]! * k;
      g.moveTo(x, y - h * 1.6);
      g.quadraticCurveTo(x + h * 0.75, y - h * 0.2, x, y + h * 0.45);
      g.quadraticCurveTo(x - h * 0.75, y - h * 0.2, x, y - h * 1.6);
    }
    g.globalAlpha = al;
    g.fillStyle = col;
    g.fill();
  }
  g.restore();
}

const eclipseAura: OutfitFx = (g, { t, R, hi, ph }) => {
  bloom(g, 0, -R * 0.2, R * 1.1, 'rgba(120,60,255,0.85)', 0.38 + 0.14 * Math.sin(t * 2.1 + ph));
  if (hi) return;
  // the black sun behind the figure's head, its corona burning
  const k = R / 35;
  corona(g, 2.5 * k, -20.5 * k, 15 * k, t + ph, 11);
  eclipseDisc(g, 2.5 * k, -20.5 * k, 15 * k, t + ph, 0.6);
};

const eclipseSparks: OutfitFx = (g, { t, R, hi, ph }) =>
  violetMotes(g, t + ph, hi ? 9 : 5, -R * 0.95, R * 0.95, -R * 1.05, R * 0.9, R * (hi ? 0.035 : 0.05));

const solenneEclipse: OutfitArt = {
  bust: {
    recolor: remap(
      [
        { hue: [335, 372], sat: [0.25, 1], to: 270, s: 0.5, l: -0.22 },
        { hue: [5, 26.5], sat: [0.9, 1], to: 278, s: 0.95, l: -0.04 },
        { hue: [26.5, 64], to: 258, s: 0.2, l: 0.04 },
      ],
      (m) => {
        zip(m, SOL_IVORY, [
          '#9a88c0',
          '#5c4a88',
          '#2c2050',
          '#120a26',
          '#5c4a88',
          '#2c2050',
          '#120a26',
          '#d0c8e8',
          '#5a5078',
          '#05020c',
          'rgba(10,0,30,0.4)',
        ]);
        zip(m, SOL_SUN_COLS, [
          '#05020a',
          '#0b0616',
          '#1c0b36',
          '#f0e0ff',
          '#9a5cff',
          '#d6b8ff',
          'rgba(236,222,255,1)',
          'rgba(150,84,255,0.95)',
          'rgba(70,20,170,0.7)',
          'rgba(30,8,70,0.7)',
          'rgba(170,120,255,0.75)',
          'rgba(200,160,255,0.95)',
          'rgba(120,56,255,0.9)',
        ]);
        zip(m, SOL_FX, [
          'rgba(150,80,255,0.95)',
          'rgba(150,80,255,0.95)',
          '#efe2ff',
          '#9a60ff',
          '#3a1290',
          'rgba(24,6,60,0.85)',
          '#e0c8ff',
          'rgba(240,228,255,1)',
          'rgba(140,64,255,0.9)',
        ]);
        zip(m, SOL_FOLDS, ['rgba(10,2,24,0.6)', 'rgba(190,150,255,0.5)']);
        family(m, '#ffbc24', '#b47cff', EYE_TINTS);
        m.set('rgba(255,210,90,0.85)', 'rgba(170,110,255,0.85)');
      },
    ),
    back: ['#7a48c8', '#07030f', 'light', true],
    behind(g) {
      // the corona burning round the black sun (her own disc, recoloured, covers its heart)
      const T = bustTime();
      fxAt(g, eclipseAura, 50, 54, 46);
      corona(g, SOL_SUN.x, SOL_SUN.y, SOL_SUN.r, T, 18);
    },
    dress(g) {
      const T = bustTime();
      // a high black-violet collar flaring behind her neck, lined in violet, rimmed in silver
      for (const sd of [-1, 1] as const) {
        const x = (v: number): number => 53 + sd * v;
        const collar = (): void => {
          g.beginPath();
          g.moveTo(x(9), 74);
          g.bezierCurveTo(x(15), 68, x(22), 60, x(25), 49);
          g.quadraticCurveTo(x(19), 54, x(13), 55);
          g.quadraticCurveTo(x(9), 62, x(6), 70);
          g.closePath();
        };
        collar();
        inked(
          g,
          lg(g, x(6), 74, x(25), 49, [
            [0, '#1a0c34'],
            [0.6, '#3a1c6e'],
            [1, '#8a5aee'],
          ]),
          0.7,
          '#06020e',
        );
        g.beginPath();
        g.moveTo(x(9.5), 73.5);
        g.bezierCurveTo(x(15.5), 67.5, x(22.4), 59.6, x(25), 49);
        line(g, 1.5, NIGHT_SILVER.line);
        line(g, 0.9, NIGHT_SILVER.base);
      }
      // a violet seam of light round the plate, breathing
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.45 + 0.25 * (T ? Math.sin(T * 1.8) : 0);
      g.beginPath();
      g.moveTo(33.4, 100);
      g.bezierCurveTo(33.8, 91, 36, 83, 41.5, 78.4);
      g.moveTo(72.6, 100);
      g.bezierCurveTo(72.2, 91, 70, 83, 64.5, 78.4);
      line(g, 0.9, 'rgba(190,130,255,0.95)');
      g.restore();
      // the eclipse on her breastplate: a black disc over the sunstone, its rays now silver
      eclipseDisc(g, 53, 93, 4.5, T);
    },
    front(g) {
      const T = bustTime();
      // a black sun set in her crown's medallion
      g.save();
      solHead(g);
      eclipseDisc(g, SOL_BAND.x, SOL_BAND.y - SOL_BAND.R, 2.6, T, 0.7);
      g.restore();
      fxAt(g, eclipseSparks, 50, 52, 48);
    },
  },
  aura: eclipseAura,
  sparks: eclipseSparks,
  hat(g, t) {
    solCrownHat(g, NIGHT_SILVER, 1.12);
    eclipseDisc(g, 1.5, -71.5, 2.4, t, 0.8);
  },
  bare: true,
};

// ---- Seraph Solenne (legendary)

/** Her six wings: [row, root offset from her middle, root y, angle, span]. */
const SERAPH_WINGS = [
  [0, 9, 60, -1.18, 52],
  [1, 11, 64, -0.6, 50],
  [2, 12, 69, -0.06, 44],
] as const;

/** Beams of light falling from above, swaying a little and breathing. */
function heavenBeams(g: C, T: number): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = Math.PI / 2 + (k - 3) * 0.24 + (T ? 0.04 * Math.sin(T * 0.5 + k) : 0);
    const w = 0.035 + 0.025 * hash(k + 40);
    g.moveTo(50, -40);
    g.lineTo(50 + Math.cos(a - w) * 170, -40 + Math.sin(a - w) * 170);
    g.lineTo(50 + Math.cos(a + w) * 170, -40 + Math.sin(a + w) * 170);
    g.closePath();
  }
  g.globalAlpha = 0.3 + (T ? 0.1 * Math.sin(T * 1.1) : 0);
  g.fillStyle = lg(g, 0, -6, 0, 96, [
    [0, 'rgba(255,255,244,1)'],
    [1, 'rgba(255,226,150,0)'],
  ]);
  g.fill();
  g.restore();
}

/** Rings of light round her halo (the sun disc), a ring of ticks turning between them. */
function haloRings(g: C, T: number): void {
  const { x, y, r } = SOL_SUN;
  const p = T ? 0.5 + 0.5 * Math.sin(T * 1.6) : 0.5;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  g.arc(x, y, r + 3.4 + p, 0, TAU);
  g.moveTo(x + r + 8.4 + p * 1.5, y);
  g.arc(x, y, r + 8.4 + p * 1.5, 0, TAU);
  line(g, 0.9, 'rgba(255,240,190,0.9)');
  g.beginPath();
  for (let i = 0; i < 36; i++) {
    const an = (i / 36) * TAU + T * 0.1;
    const r0 = r + 5.2 + p;
    const r1 = r0 + (i % 3 ? 1.2 : 2.4);
    g.moveTo(x + Math.cos(an) * r0, y + Math.sin(an) * r0);
    g.lineTo(x + Math.cos(an) * r1, y + Math.sin(an) * r1);
  }
  line(g, 0.5, 'rgba(255,226,150,0.85)');
  g.restore();
}

/**
 * Feathers drifting down and turning, `n` of them in a box (and a few motes of light); with a `gap`,
 * they keep that far either side of the box's middle (clear of a portrait's face).
 */
function featherFall(
  g: C,
  t: number,
  n: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  s: number,
  gap = 0,
): void {
  const mid = (x0 + x1) / 2;
  const half = (x1 - x0) / 2;
  const across = (h: number, k: number): number => mid + (k % 2 ? 1 : -1) * (gap + h * (half - gap));
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const u = saw(t, 5.5 + (k % 3) * 1.3, hash(k + 50));
    const sway = Math.sin(t * 1.3 + k * 1.7);
    const x = across(hash(k + 60), k) + sway * s * 1.6;
    const y = y0 + u * (y1 - y0);
    feather(g, x, y, 1.1 + sway * 0.6 + k, s * 3.2, s * 0.9);
  }
  silhouette(g, '#fffaf0', s * 0.16, 'rgba(170,110,30,0.9)');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const tw = t ? 0.5 + 0.5 * Math.sin(t * (2 + (k % 3)) + k * 2.3) : 0.6;
    const x = across(hash(k + 70), k + 1);
    const y = y1 - saw(t, 6 + k, hash(k + 80)) * (y1 - y0);
    star4(g, x, y, s * (0.8 + 1.4 * tw), 0.14);
  }
  g.fillStyle = 'rgba(255,248,214,0.95)';
  g.fill();
  g.restore();
}

/** A gem between two little light wings (the seraph's emblem). */
function wingedGem(g: G, x: number, y: number, s: number): void {
  for (const sd of [-1, 1]) lightWing(g, x + sd * 2.6 * s, y, sd, -0.42, 15 * s, 5, 0.32, false);
  gem(g, x, y + 0.4 * s, 3.2 * s, '#5ab8ff', { glow: 0.7 });
}

const seraphAura: OutfitFx = (g, { t, R, hi, ph }) => {
  const p = Math.sin(t * 2 + ph);
  bloom(g, 0, -R * 0.15, R * (hi ? 0.8 : 1.15), 'rgba(255,226,140,0.85)', (hi ? 0.3 : 0.42) + 0.15 * p);
  if (hi) return;
  // six light wings behind the shoulders, beating slowly
  const k = R / 35;
  for (const [i, , , a, L] of SERAPH_WINGS) {
    const flap = (0.07 - i * 0.015) * Math.sin(t * 2.2 + ph - i * 0.5);
    for (const sd of [-1, 1])
      lightWing(g, sd * 3 * k, -6 * k, sd, a + 0.08 + flap, L * 0.56 * k, 5, 0.45, false);
  }
};

const seraphSparks: OutfitFx = (g, { t, R, hi, ph }) =>
  featherFall(g, t + ph, hi ? 7 : 4, -R, R, -R * 1.05, R * 1.05, R * (hi ? 0.042 : 0.06), hi ? R * 0.34 : 0);

const solenneSeraph: OutfitArt = {
  bust: {
    recolor: remap(
      [
        { hue: [335, 372], sat: [0.25, 1], to: 214, s: 0.78, l: 0.04 },
        { hue: [5, 26.5], sat: [0.9, 1], to: 204, s: 1, l: 0.06 },
        { hue: [26.5, 64], to: 45, s: 1, l: 0.04 },
      ],
      (m) => {
        zip(m, SOL_IVORY, [
          '#ffffff',
          '#f3f5fc',
          '#c6cee6',
          '#737ca2',
          '#f1f3fb',
          '#c2cae4',
          '#7880a6',
          '#e8ebf5',
          '#8088aa',
          '#2e2a4a',
          'rgba(90,110,170,0.3)',
        ]);
        zip(m, SOL_SUN_COLS, [
          '#f6b03a',
          '#fcc24a',
          '#ffde78',
          '#fffcee',
          '#ffd860',
          '#b8861a',
          'rgba(255,252,236,1)',
          'rgba(255,232,160,0.95)',
          'rgba(255,196,80,0.7)',
          'rgba(184,128,30,0.7)',
          'rgba(190,130,30,0.75)',
          'rgba(255,250,220,0.95)',
          'rgba(255,220,130,0.9)',
        ]);
        zip(m, SOL_FOLDS, ['rgba(8,20,60,0.5)', 'rgba(190,220,255,0.5)']);
      },
    ),
    back: ['#eab24c', '#1c2c74', 'light', true],
    behind(g) {
      const T = bustTime();
      heavenBeams(g, T);
      fxAt(g, seraphAura, 50, 54, 46);
      haloRings(g, T);
      // six golden light wings behind her shoulders, beating slowly
      for (const sd of [-1, 1] as const) {
        bloom(g, 53 + sd * 24, 46, 26, 'rgba(255,230,150,0.9)', 0.22);
        for (const [i, dx, y, a, L] of SERAPH_WINGS) {
          const flap = T ? (0.05 - i * 0.012) * Math.sin(T * 1.6 - i * 0.5) : 0;
          lightWing(g, 53 + sd * dx, y, sd, a + flap, L, 6, 0.5, i < 2);
        }
      }
    },
    dress(g) {
      // the seraph's emblem over the sun on her breastplate
      wingedGem(g, 53, 92.5, 1);
    },
    front(g) {
      const T = bustTime();
      // light wings on her crown, at both ends of the band
      g.save();
      solHead(g);
      for (const sd of [-1, 1] as const) {
        const [x, y] = bandPt(-Math.PI / 2 + sd * 0.74, 0.4);
        const flap = T ? 0.06 * Math.sin(T * 1.6 + 0.4) : 0;
        lightWing(g, x, y, sd, -0.95 + flap, 13, 5, 0.32, false);
      }
      g.restore();
      fxAt(g, seraphSparks, 50, 52, 48);
    },
  },
  aura: seraphAura,
  sparks: seraphSparks,
  hat(g, t) {
    // a halo of light floating over a winged gold circlet
    const fl = Math.sin(t * 2) * 0.8;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    g.ellipse(1.5, -73 + fl, 7.6, 2.3, -0.06, 0, TAU);
    line(g, 3.2, 'rgba(255,220,120,0.45)');
    line(g, 1.2, 'rgba(255,250,220,1)');
    g.restore();
    for (const sd of [-1, 1])
      lightWing(g, 1.5 + sd * 7.2, -63, sd, -0.9 + 0.06 * Math.sin(t * 2.4), 7.5, 4, 0.4, false);
    solCrownHat(g, HALO_GOLD, 0.7);
    g.beginPath();
    g.arc(1.5, -66.3, 1.3, 0, TAU);
    inked(g, '#5ab8ff', 0.6);
  },
  bare: true,
};

// ------------------------------------------------------------------ Bram

/** Bram's head rig (as his painter has it) and his shield. */
const BRAM = { x: 51, y: 36.5, r: 17.5, tilt: -0.04 } as const;
const BRAM_SHIELD = { x: 75.5, y: 86, rx: 19, ry: 20.5, rot: 0.12 } as const;

/** A point on Bram's shield: angle `a` round it, `k` of its radius out. */
function shieldPt(a: number, k: number): [number, number] {
  const { x, y, rx, ry, rot } = BRAM_SHIELD;
  const px = Math.cos(a) * rx * k;
  const py = Math.sin(a) * ry * k;
  return [x + px * Math.cos(rot) - py * Math.sin(rot), y + px * Math.sin(rot) + py * Math.cos(rot)];
}

// ---- Oakheart Bram (rare)

/**
 * An oak wreath round a head: lobed leaves along the ellipse (cx, cy, rx, ry) from each temple up
 * to the brow, pointing to the front, with two acorns there. `n` leaves a side, `len` long.
 */
function wreath(
  g: C,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  n: number,
  len: number,
  lw: number,
): void {
  const leaves: [number, number, number][] = [];
  for (const sd of [-1, 1])
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const th = Math.PI * (1.5 + sd * (0.46 - 0.4 * u));
      const x = cx + Math.cos(th) * rx;
      const y = cy + Math.sin(th) * ry;
      const a = Math.atan2(-sd * ry * Math.cos(th), sd * rx * Math.sin(th));
      leaves.push([x, y, a + sd * (i % 2 ? 0.5 : -0.4)]);
    }
  g.beginPath();
  for (const [x, y, a] of leaves) oakLeaf(g, x, y, a, len, len * 0.3);
  silhouette(
    g,
    lg(g, cx, cy - ry - len, cx, cy + len * 0.4, [
      [0, '#b8e070'],
      [0.5, '#5aa83a'],
      [1, '#2a6420'],
    ]),
    lw,
    '#10280a',
  );
  g.beginPath();
  for (const [x, y, a] of leaves) {
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len * 0.85, y + Math.sin(a) * len * 0.85);
  }
  line(g, lw * 0.55, 'rgba(30,70,18,0.8)');
  // two acorns at the front
  const fy = cy - ry + len * 0.12;
  g.beginPath();
  for (const sd of [-1, 1])
    g.ellipse(cx + sd * len * 0.24, fy + len * 0.2, len * 0.17, len * 0.23, sd * 0.4, 0, TAU);
  inked(
    g,
    lg(g, 0, fy, 0, fy + len * 0.5, [
      [0, '#e8a050'],
      [1, '#8a4a18'],
    ]),
    lw * 0.8,
    '#3a1a06',
  );
  g.beginPath();
  for (const sd of [-1, 1])
    g.ellipse(cx + sd * len * 0.2, fy + len * 0.06, len * 0.2, len * 0.11, sd * 0.4, 0, TAU);
  inked(g, '#6a4a22', lw * 0.8, '#2a1606');
}

/** A few oak leaves drifting down behind him, turning as they fall. */
function fallingLeaves(g: C, T: number, n: number): void {
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const u = saw(T, 9 + k * 1.3, hash(k + 90));
    const x = 6 + hash(k + 91) * 88 + 5 * Math.sin(T * 1.1 + k);
    const y = -6 + u * 112;
    oakLeaf(g, x, y, T * (0.7 + 0.2 * k) + k * 2, 5.4, 1.7);
  }
  g.globalAlpha = 0.85;
  inked(g, '#8ac850', 0.45, 'rgba(20,50,10,0.8)');
  g.globalAlpha = 1;
}

/** Bram's shield rim in banded oak: grain, plank seams, bronze rivets and a bronze inner edge. */
function woodRim(g: G): void {
  const { x, y, rx, ry, rot } = BRAM_SHIELD;
  const ring = (k0: number, k1: number): void => {
    g.beginPath();
    g.ellipse(x, y, rx * k1, ry * k1, rot, 0, TAU);
    const [sx, sy] = shieldPt(0, k0);
    g.moveTo(sx, sy);
    g.ellipse(x, y, rx * k0, ry * k0, rot, 0, TAU, true);
  };
  ring(0.79, 1);
  g.fillStyle = lg(g, x - rx, y - ry, x + rx, y + ry, [
    [0, '#d8a060'],
    [0.45, '#9a6030'],
    [1, '#5a3014'],
  ]);
  g.fill();
  g.beginPath();
  for (const k of [0.85, 0.92, 0.97]) {
    const [sx, sy] = shieldPt(0.4, k);
    g.moveTo(sx, sy);
    g.ellipse(x, y, rx * k, ry * k, rot, 0.4, 0.4 + TAU * 0.86);
  }
  line(g, 0.4, 'rgba(70,34,10,0.6)');
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.5;
    g.moveTo(...shieldPt(a, 0.8));
    g.lineTo(...shieldPt(a, 0.99));
  }
  line(g, 0.55, 'rgba(50,24,6,0.85)');
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const [px, py] = shieldPt((i / 9) * TAU + 0.5 + TAU / 18, 0.895);
    g.moveTo(px + 1, py);
    g.arc(px, py, 1, 0, TAU);
  }
  inked(g, BRONZE.base, 0.4, BRONZE.line);
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
  line(g, 0.9, INK);
  g.beginPath();
  g.ellipse(x, y, rx * 0.79, ry * 0.79, rot, 0, TAU);
  line(g, 1.6, BRONZE.line);
  line(g, 1, BRONZE.mid);
  // a sheen across the top of the rim
  g.beginPath();
  g.ellipse(x, y, rx * 0.9, ry * 0.9, rot, 3.6, 4.6);
  line(g, 0.7, 'rgba(255,230,190,0.6)');
}

const bramOak: OutfitArt = {
  bust: {
    recolor: remap([
      { hue: [190, 250], sat: [0.35, 1], to: 112, s: 0.7, l: -0.02 },
      { hue: [190, 250], sat: [0.04, 0.35], to: 62, sAdd: 0.18, l: -0.08 },
      { hue: [30, 62], to: 30, s: 0.9, l: -0.08 },
    ]),
    back: ['#a6d86a', '#0c2410', 'light', false],
    behind(g) {
      fallingLeaves(g, bustTime(), 4);
    },
    front(g) {
      woodRim(g);
      // the oak wreath round his brow
      g.save();
      headSpace(g, BRAM.x, BRAM.y, BRAM.r, BRAM.tilt);
      wreath(g, 51, 41.5, 20.5, 14.5, 6, 7.4, 0.55);
      g.restore();
    },
  },
  hat(g) {
    wreath(g, 1, -57, 10.6, 7, 4, 4.4, 0.5);
  },
};

// ---- Glacier Titan Bram (legendary)

/** Ice crystals: a fill from a white tip into deep blue at the base. */
const iceFill = (g: C, y0: number, y1: number): GradientLike =>
  lg(g, 0, y0, 0, y1, [
    [0, '#ffffff'],
    [0.3, '#c8f4ff'],
    [0.7, '#5ab4e6'],
    [1, '#1e5a96'],
  ]);

/** The glacier spires behind him: [x, base y, width, height, lean]. */
const SPIRES = [
  [4, 84, 13, 66, -0.1],
  [15, 78, 10, 50, 0.08],
  [25, 74, 8, 34, -0.14],
  [96, 84, 13, 64, 0.12],
  [86, 78, 11, 52, -0.06],
  [76, 72, 8, 36, 0.16],
  [38, 66, 8, 40, -0.2],
  [64, 66, 8, 42, 0.18],
] as const;

/** An aurora curtain across the top of the sky, its folds rippling. */
function auroraCurtain(g: C, T: number, x0: number, x1: number, y: number, h: number, a: number): void {
  const n = 12;
  const top: number[] = [];
  const bot: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = x0 + (x1 - x0) * u;
    const yy = y + Math.sin(u * 5.2 + T * 0.7) * h * 0.35 + Math.sin(u * 11 - T * 1.1) * h * 0.12;
    const hh = h * (0.7 + 0.3 * Math.sin(u * 7 + T * 0.9));
    top.push(x, yy - hh);
    bot.push(x, yy);
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= a;
  g.beginPath();
  g.moveTo(bot[0]!, bot[1]!);
  for (let i = 1; i <= n; i++) g.lineTo(bot[i * 2]!, bot[i * 2 + 1]!);
  for (let i = n; i >= 0; i--) g.lineTo(top[i * 2]!, top[i * 2 + 1]!);
  g.closePath();
  g.fillStyle = lg(g, x0, 0, x1, 0, [
    [0, 'rgba(90,255,190,0)'],
    [0.2, 'rgba(90,255,190,0.75)'],
    [0.55, 'rgba(80,220,255,0.7)'],
    [0.85, 'rgba(170,120,255,0.7)'],
    [1, 'rgba(170,120,255,0)'],
  ]);
  g.fill();
  g.beginPath();
  g.moveTo(bot[0]!, bot[1]!);
  for (let i = 1; i <= n; i++) g.lineTo(bot[i * 2]!, bot[i * 2 + 1]!);
  line(g, 0.8, 'rgba(200,255,240,0.8)');
  g.restore();
}

/** Ice shards circling a figure: the far half (behind) or the near half, big and jagged. */
function iceOrbit(g: C, t: number, R: number, hi: boolean, front: boolean): void {
  const n = hi ? 7 : 4;
  g.beginPath();
  const pts: number[] = [];
  for (let k = 0; k < n; k++) {
    const an = t * 0.7 + (k * TAU) / n;
    if (Math.sin(an) >= 0 !== front) continue;
    const x = Math.cos(an) * R * 0.98;
    const y = Math.sin(an) * R * 0.3 + R * 0.15;
    const s = R * (hi ? 0.11 : 0.16) * (0.75 + 0.25 * Math.sin(an)) * (0.8 + 0.4 * hash(k));
    shard(g, x, y + s * 0.5, s * 0.55, s * 1.4, -0.6 + Math.sin(t * 1.2 + k) * 0.4);
    pts.push(x, y);
  }
  if (!pts.length) return;
  silhouette(g, iceFill(g, -R * 0.2, R * 0.5), hi ? 0.4 : 0.55, '#0c2a48');
  for (let i = 0; i < pts.length; i += 2)
    bloom(g, pts[i]!, pts[i + 1]!, R * 0.14, 'rgba(160,236,255,0.9)', 0.4);
}

/** Snowflakes falling, `n` of them, `s` their size. */
function snowfall(g: C, t: number, n: number, R: number, s: number): void {
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const u = saw(t, 3.4 + (k % 3) * 0.8, hash(k + 120));
    const x = (hash(k + 121) - 0.5) * R * 1.9 + Math.sin(t * 1.2 + k) * R * 0.07;
    const y = -R * 1.05 + u * R * 2.1;
    flakePath(g, x, y, s * (0.7 + 0.5 * hash(k + 122)), t * 0.8 + k);
  }
  line(g, s * 0.32, 'rgba(240,252,255,0.95)');
}

const titanAura: OutfitFx = (g, { t, R, hi, ph }) => {
  bloom(g, 0, 0, R * 1.15, 'rgba(120,210,255,0.85)', 0.42 + 0.18 * Math.sin(t * 1.9 + ph));
  // a ring of frost mist turning round him, then the far shards
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.setLineDash([R * 0.3, R * 0.16]);
  g.lineDashOffset = -t * R * 0.4;
  g.beginPath();
  g.ellipse(0, R * 0.15, R * 0.98, R * 0.3, 0, Math.PI, TAU);
  line(g, R * (hi ? 0.035 : 0.05), 'rgba(200,245,255,0.6)');
  g.setLineDash([]);
  g.restore();
  iceOrbit(g, t + ph, R, hi, false);
};

const titanSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  iceOrbit(g, t + ph, R, hi, true);
  snowfall(g, t + ph, hi ? 8 : 5, R, R * (hi ? 0.04 : 0.06));
};

/** Bram's hair and brows, and their frost-white replacements. */
const BRAM_HAIR = ['#8a5a3a', '#b8844f', '#40261a', '#26140c', '#f2c48e', '#3a2216'] as const;
const FROST_HAIR = ['#d4e4ee', '#f6fbff', '#7f96b0', '#22324a', '#ffffff', '#a8bccc'] as const;

/** The ice-crown helm on his head (head space): a crystal band, a crown of spires, two ice horns. */
function iceHelm(g: G, T: number): void {
  // the horns, sweeping up from his temples
  g.beginPath();
  for (const sd of [-1, 1]) {
    const x = (v: number): number => 51 + sd * v;
    g.moveTo(x(15), 35.5);
    g.bezierCurveTo(x(21), 31, x(25), 24, x(25.5), 12);
    g.bezierCurveTo(x(22.6), 20, x(19), 26, x(13), 29.5);
    g.closePath();
  }
  inked(g, iceFill(g, 12, 36), 0.6, '#0c2a48');
  // spires rising from the band
  const spikes = [
    [-12.5, 30.6, 3.6, 7, -0.42],
    [-8, 28.8, 4.2, 11, -0.24],
    [-3.6, 27.9, 4, 9, -0.1],
    [0, 27.6, 5.4, 17, 0],
    [3.6, 27.9, 4, 9, 0.1],
    [8, 28.8, 4.2, 11, 0.24],
    [12.5, 30.6, 3.6, 7, 0.42],
  ] as const;
  g.beginPath();
  for (const [dx, y, w, h, a] of spikes) shard(g, 51 + dx, y + 1, w, h, a);
  inked(g, iceFill(g, 10, 31), 0.6, '#0c2a48');
  g.beginPath();
  for (const [dx, y, , h, a] of spikes) ridge(g, 51 + dx, y + 1, h, a);
  line(g, 0.45, 'rgba(255,255,255,0.85)');
  // the band across his brow
  g.beginPath();
  g.moveTo(32.5, 33);
  g.bezierCurveTo(40.5, 26.6, 61.5, 26.6, 69.5, 33);
  g.lineTo(69.8, 36.4);
  g.bezierCurveTo(61.5, 30.2, 40.5, 30.2, 32.2, 36.4);
  g.closePath();
  inked(g, metalFill(g, 0, 27, 0, 36, FROST), 0.6, '#0c2a48');
  g.beginPath();
  g.moveTo(34, 33.2);
  g.bezierCurveTo(41, 28, 61, 28, 68, 33.2);
  line(g, 0.5, 'rgba(255,255,255,0.9)');
  gem(g, 51, 30.4, 2.2, '#5ae0ff', { setting: null, glow: 0.6 + 0.3 * (T ? Math.sin(T * 2.4) : 0) });
}

/** Glyph strokes for the shield's frost runes: polylines in a rune's box (x across, y outward). */
const RUNES = [
  [
    [-1, -1.4, -1, 1.4],
    [-1, -0.2, 1, -1.2],
    [-1, 0.8, 1, -0.2],
  ],
  [
    [0, -1.4, 0, 1.4],
    [-1, 0.4, 0, 1.4],
    [1, 0.4, 0, 1.4],
  ],
  [
    [-1, -1.4, 1, 1.4],
    [1, -1.4, -1, 1.4],
    [-1, 0, 1, 0],
  ],
  [
    [-1, 1.4, 0, -1.4],
    [0, -1.4, 1, 1.4],
    [-0.5, 0.2, 0.5, 0.2],
  ],
] as const;

/** Frost runes glowing round the shield's face, pulsing in turn. */
function shieldRunes(g: G, T: number): void {
  const pulse = T ? 0.5 + 0.5 * Math.sin(T * 2.2) : 0.6;
  const glyphs = (): void => {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      const [cx, cy] = shieldPt(a, 0.6);
      const ux = cx - BRAM_SHIELD.x;
      const uy = cy - BRAM_SHIELD.y;
      const l = Math.hypot(ux, uy) || 1;
      const ox = ux / l;
      const oy = uy / l;
      for (const [x0, y0, x1, y1] of RUNES[i % 4]!) {
        g.moveTo(cx - oy * x0 * 1.1 + ox * y0 * 1.1, cy + ox * x0 * 1.1 + oy * y0 * 1.1);
        g.lineTo(cx - oy * x1 * 1.1 + ox * y1 * 1.1, cy + ox * x1 * 1.1 + oy * y1 * 1.1);
      }
    }
  };
  const { x, y, rx, ry, rot } = BRAM_SHIELD;
  g.beginPath();
  g.ellipse(x, y, rx * 0.44, ry * 0.44, rot, 0, TAU);
  g.moveTo(...shieldPt(0, 0.76));
  g.ellipse(x, y, rx * 0.76, ry * 0.76, rot, 0, TAU);
  line(g, 1.3, 'rgba(10,40,80,0.7)');
  glyphs();
  line(g, 1.5, 'rgba(10,40,80,0.75)');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.45 + 0.45 * pulse;
  line(g, 2.4, 'rgba(90,220,255,0.6)');
  line(g, 0.7, 'rgba(230,255,255,1)');
  g.beginPath();
  g.ellipse(x, y, rx * 0.44, ry * 0.44, rot, 0, TAU);
  g.moveTo(...shieldPt(0, 0.76));
  g.ellipse(x, y, rx * 0.76, ry * 0.76, rot, 0, TAU);
  line(g, 0.55, 'rgba(200,250,255,0.95)');
  g.restore();
  bloom(g, x, y, rx * 1.1, 'rgba(110,220,255,0.8)', 0.25 + 0.25 * pulse);
}

const bramTitan: OutfitArt = {
  bust: {
    recolor: remap(
      [
        { hue: [190, 250], sat: [0.35, 1], to: 198, s: 1, l: 0.02 },
        { hue: [190, 250], sat: [0.04, 0.35], to: 196, sAdd: 0.32, l: 0.1 },
        { hue: [30, 62], to: 192, s: 0.28, l: 0.1 },
      ],
      (m) => {
        zip(m, BRAM_HAIR, FROST_HAIR);
        for (const k of [0.72, 0.45])
          m.set(mix(BRAM_HAIR[0], BRAM_HAIR[2], k), mix(FROST_HAIR[0], FROST_HAIR[2], k));
      },
    ),
    back: ['#8ee4ff', '#03112a', 'snow', true],
    behind(g) {
      const T = bustTime();
      auroraCurtain(g, T, -6, 106, 22, 18, 0.7);
      // glacier spires rising behind him
      bloom(g, 50, 46, 60, 'rgba(140,220,255,0.85)', 0.35);
      g.beginPath();
      for (const [x, y, w, h, a] of SPIRES) shard(g, x, y, w, h, a);
      silhouette(g, iceFill(g, 10, 84), 0.45, '#0a2440');
      g.beginPath();
      for (const [x, y, , h, a] of SPIRES) ridge(g, x, y, h, a);
      line(g, 0.5, 'rgba(255,255,255,0.7)');
      fxAt(g, titanAura, 50, 54, 46);
    },
    dress(g) {
      const T = bustTime();
      // crystal pauldrons: clusters of ice shards bursting from both shoulders
      const shards = [
        [73, 70, 4.5, 11, -0.15],
        [78, 68, 5.5, 18, 0.12],
        [84.5, 69, 5.5, 15, 0.42],
        [90, 72.5, 5, 12, 0.75],
        [93.5, 78, 4, 8, 1.05],
        [28, 70, 4.5, 12, 0.15],
        [22.5, 67.5, 6, 20, -0.12],
        [16, 68.5, 6, 17, -0.42],
        [10.5, 72, 5, 13, -0.75],
        [6.5, 77.5, 4, 9, -1.05],
      ] as const;
      g.beginPath();
      for (const [x, y, w, h, a] of shards) shard(g, x, y, w, h, a);
      silhouette(g, iceFill(g, 48, 78), 0.5, '#0c2a48');
      g.beginPath();
      for (const [x, y, , h, a] of shards) ridge(g, x, y, h, a);
      line(g, 0.5, 'rgba(255,255,255,0.85)');
      // the frost crest on his chest: a six-pointed ice star round a glowing heart
      const p = T ? 0.5 + 0.5 * Math.sin(T * 2.2) : 0.5;
      bloom(g, 50.5, 90, 16, 'rgba(120,230,255,0.9)', 0.35 + 0.3 * p);
      g.beginPath();
      starN(g, 50.5, 90, 8.6, 0.42, 6);
      inked(g, metalFill(g, 44, 82, 57, 98, FROST), 0.6, '#0c2a48');
      g.beginPath();
      starN(g, 50.5, 90, 5.4, 0.5, 6, -Math.PI / 2 + Math.PI / 6);
      line(g, 0.45, 'rgba(40,110,170,0.8)');
      gem(g, 50.5, 90, 2.8, '#5ae0ff', { setting: null, glow: 0.5 + 0.4 * p });
    },
    front(g) {
      const T = bustTime();
      shieldRunes(g, T);
      g.save();
      headSpace(g, BRAM.x, BRAM.y, BRAM.r, BRAM.tilt);
      iceHelm(g, T);
      g.restore();
      fxAt(g, titanSparks, 50, 52, 48);
    },
  },
  aura: titanAura,
  sparks: titanSparks,
  hat(g, t) {
    // the ice helm: horns, a crown of crystal spires and a frost band
    g.beginPath();
    for (const sd of [-1, 1]) {
      const x = (v: number): number => 1 + sd * v;
      g.moveTo(x(7.6), -60.6);
      g.quadraticCurveTo(x(12.6), -64, x(13.4), -72);
      g.quadraticCurveTo(x(10.4), -66.6, x(6.4), -63.4);
      g.closePath();
    }
    inked(g, iceFill(g, -72, -60), 0.8, '#0c2a48');
    g.beginPath();
    for (const [dx, h, a] of [
      [-5.6, 5, -0.4],
      [-2.8, 7.4, -0.18],
      [0, 10.5, 0],
      [2.8, 7.4, 0.18],
      [5.6, 5, 0.4],
    ] as const)
      shard(g, 1 + dx, -63.6 + Math.abs(dx) * 0.16, 3.2, h, a);
    inked(g, iceFill(g, -75, -63), 0.8, '#0c2a48');
    g.beginPath();
    g.arc(1, -56.4, 9.6, Math.PI * 1.13, Math.PI * 1.87);
    line(g, 3.8, '#0c2a48');
    line(g, 2.3, '#c8f2ff');
    const tw = 0.5 + 0.5 * Math.sin(t * 2.4);
    g.beginPath();
    g.arc(1, -65.6, 1.1 + 0.4 * tw, 0, TAU);
    g.fillStyle = '#ffffff';
    g.fill();
  },
};

// ------------------------------------------------------------------ Nika

/** Nika's head rig (as her painter has it) and her face's stretch. */
const NIKA = { x: 46, y: 41, r: 16, tilt: -0.05, sy: 1.05 } as const;
/** Her bow: grip, half length, bend and cant. */
const NIKA_BOW = { x: 85, y: 64, half: 43, bend: 10, cant: 0.1 } as const;

/** Into Nika's head space (her hood, braid and fur are there); `face` adds her face's stretch. */
function nikaHead(g: C, face = false): void {
  headSpace(g, NIKA.x, NIKA.y, NIKA.r, NIKA.tilt);
  if (!face) return;
  g.translate(NIKA.x, NIKA.y);
  g.scale(1, NIKA.sy);
  g.translate(-NIKA.x, -NIKA.y);
}

/** A point on her bow's limb (as her painter bends it), u −1 (top tip) … 1 (bottom tip). */
function bowPt(u: number): [number, number] {
  const { x, y, half, bend, cant } = NIKA_BOW;
  const a = Math.abs(u);
  const rc = a > 0.76 ? (a - 0.76) / 0.24 : 0;
  const lx = -bend * u * u + rc * rc * 4.6;
  const ly = half * u - Math.sign(u) * rc * 1.2;
  return [x + lx * Math.cos(cant) - ly * Math.sin(cant), y + lx * Math.sin(cant) + ly * Math.cos(cant)];
}

/** Her cloak's front edge on side `sd` (as her painter draws it), at s 0 (the clasp) … 1 (the hem). */
function cloakEdge(sd: number, s: number): [number, number] {
  const u = 1 - s;
  const b = (p0: number, p1: number, p2: number, p3: number): number =>
    u * u * u * p0 + 3 * u * u * s * p1 + 3 * u * s * s * p2 + s * s * s * p3;
  return [b(47.5 + sd * 2.6, 47.5 + sd * 6.6, 47.5 + sd * 9.4, 47.5 + sd * 10.4), b(82, 88.5, 96, 104)];
}

/** Her cloak, tunic and teal magic: their colours, for a recolour to replace with their tints. */
const NIKA_CLOAK = '#16806a';
const NIKA_TUNIC = '#0f3d33';
const NIKA_IRIS = '#2ee0b8';
const NIKA_FOLDS = ['rgba(6,40,32,0.45)', 'rgba(6,40,32,0.5)', 'rgba(200,255,236,0.5)'] as const;

// ---- Snowdrift Nika (rare)

/** A silver snowflake charm of radius `r` (dark under, silver over), an ice bead at its heart. */
function snowCharm(g: C, x: number, y: number, r: number, a: number): void {
  g.beginPath();
  flakePath(g, x, y, r, a);
  line(g, r * 0.5, '#2a3a52');
  line(g, r * 0.24, '#f2f8ff');
  g.beginPath();
  g.arc(x, y, r * 0.3, 0, TAU);
  inked(g, '#9ad8ff', r * 0.12, '#2a3a52');
}

/** Puffs of pale fur along the cloak's front edges. */
function cloakFur(g: C): void {
  const puffs: number[] = [];
  for (const sd of [-1, 1])
    for (let i = 0; i <= 9; i++) {
      const s = i / 9;
      const [x, y] = cloakEdge(sd, s);
      puffs.push(x + sd * 0.6, y, 2.3 + 0.9 * hash(i * 3 + sd));
    }
  const balls = (k: number, dx: number, dy: number, grow: number): void => {
    g.beginPath();
    for (let i = 0; i < puffs.length; i += 3) {
      const r = puffs[i + 2]! * k + grow;
      const x = puffs[i]! + dx * puffs[i + 2]!;
      const y = puffs[i + 1]! + dy * puffs[i + 2]!;
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, TAU);
    }
  };
  balls(1, 0, 0, 0.55);
  g.fillStyle = '#44526a';
  g.fill();
  balls(1, 0, 0, 0);
  g.fillStyle = lg(g, 0, 80, 0, 104, [
    [0, '#dce6f2'],
    [1, '#9aaac4'],
  ]);
  g.fill();
  balls(0.72, -0.2, -0.24, 0);
  g.fillStyle = '#ffffff';
  g.fill();
}

const nikaSnow: OutfitArt = {
  bust: {
    recolor: remap([{ hue: [140, 195], to: 212, s: 0.35, l: 0.3 }], (m) => {
      family(m, NIKA_CLOAK, '#b4c8de', CLOTH_TINTS);
      family(m, NIKA_IRIS, '#58a8ec', EYE_TINTS);
      zip(m, NIKA_FOLDS, ['rgba(40,56,90,0.4)', 'rgba(40,56,90,0.45)', 'rgba(255,255,255,0.6)']);
      m.set('rgba(52,222,178,0.85)', 'rgba(90,170,240,0.85)');
    }),
    back: ['#b4dcff', '#0e1c34', 'snow', false],
    dress(g) {
      cloakFur(g);
    },
    front(g) {
      // snowflake beads down her braid, a bigger charm at its end (swaying with it)
      const T = bustTime();
      const sw = T ? Math.sin(T * 1.6 + 0.5) : 0;
      const bx = NIKA.x - NIKA.r * 0.9;
      const by = NIKA.y + NIKA.r * 0.62;
      g.save();
      nikaHead(g);
      for (const i of [1, 3]) snowCharm(g, bx + sw * i * 0.25 - i * 0.5 + 1.2, by + i * 4.6 + 2.6, 1.7, i);
      snowCharm(g, bx - 2.4 + sw, by + 24.4, 3, 0.3);
      g.restore();
      // a glint on the charms now and then
      if (T) {
        const u = saw(T, 3.1, 0.2);
        if (u < 0.12) {
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.beginPath();
          star4(g, bx - 3 + sw, by + 23, 3.6 * Math.sin((u / 0.12) * Math.PI), 0.12);
          g.fillStyle = '#ffffff';
          g.fill();
          g.restore();
        }
      }
    },
  },
  hat(g) {
    // a silver snowflake pinned to the side of the hood
    snowCharm(g, -6.4, -66, 3.2, 0.2);
  },
};

// ---- Aurora Huntress Nika (legendary)

/** The aurora's colours along a ribbon: teal into green, sky blue and violet. */
const AURORA: Stops = [
  [0, 'rgba(90,255,200,0)'],
  [0.15, 'rgba(90,255,200,0.85)'],
  [0.45, 'rgba(90,210,255,0.8)'],
  [0.75, 'rgba(170,110,255,0.8)'],
  [1, 'rgba(255,120,230,0)'],
];

/**
 * Aurora ribbons sweeping across: each a band whose centre line and width ripple with time,
 * along x0 … x1 (rising `rise` over that run), `h` thick; drawn added, each with a bright hem.
 */
function auroraRibbons(
  g: C,
  t: number,
  x0: number,
  x1: number,
  ys: readonly number[],
  rise: number,
  h: number,
  a: number,
): void {
  const n = 12;
  g.save();
  g.globalCompositeOperation = 'lighter';
  ys.forEach((y0, k) => {
    const lo: number[] = [];
    const hi: number[] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const x = x0 + (x1 - x0) * u;
      const y = y0 - rise * u + Math.sin(u * 6 + t * (0.8 + k * 0.2) + k * 1.7) * h * 0.6;
      const th = h * (0.55 + 0.45 * Math.sin(u * 4.4 - t * 0.9 + k * 2.3));
      lo.push(x, y + th * 0.3);
      hi.push(x, y - th);
    }
    g.beginPath();
    g.moveTo(lo[0]!, lo[1]!);
    for (let i = 1; i <= n; i++) g.lineTo(lo[i * 2]!, lo[i * 2 + 1]!);
    for (let i = n; i >= 0; i--) g.lineTo(hi[i * 2]!, hi[i * 2 + 1]!);
    g.closePath();
    g.globalAlpha = a * (0.75 - k * 0.12);
    g.fillStyle = lg(g, x0, 0, x1, 0, AURORA);
    g.fill();
    g.beginPath();
    g.moveTo(lo[0]!, lo[1]!);
    for (let i = 1; i <= n; i++) g.lineTo(lo[i * 2]!, lo[i * 2 + 1]!);
    g.globalAlpha = a * 0.8;
    line(g, h * 0.08, 'rgba(210,255,245,0.9)');
  });
  g.restore();
}

/** A field of stars twinkling (three brightness bands, a fill each). */
function starfield(g: C, T: number, n: number, seed: number): void {
  const bands: number[][] = [[], [], []];
  for (let k = 0; k < n; k++) {
    const x = hash(seed + k) * 100;
    const y = hash(seed + k * 3 + 1) * 70;
    const tw = T ? 0.5 + 0.5 * Math.sin(T * (1.5 + hash(k + seed) * 2) + k * 2.7) : 0.6;
    bands[tw > 0.75 ? 2 : tw > 0.4 ? 1 : 0]!.push(x, y, 0.5 + hash(k + 7) * 0.9);
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(230,240,255,1)';
  bands.forEach((b, k) => {
    if (!b.length) return;
    g.beginPath();
    for (let i = 0; i < b.length; i += 3) {
      if (k === 2) star4(g, b[i]!, b[i + 1]!, b[i + 2]! * 2.6, 0.12);
      else {
        g.moveTo(b[i]! + b[i + 2]! * 0.5, b[i + 1]!);
        g.arc(b[i]!, b[i + 1]!, b[i + 2]! * 0.5, 0, TAU);
      }
    }
    g.globalAlpha = [0.35, 0.6, 0.95][k]!;
    g.fill();
  });
  g.restore();
}

/** The starlight wolf's outline (a howling head and neck, nose up and to the right), in its own units. */
const WOLF = [
  [14, 42],
  [15, 26],
  [20, 14],
  [30, 2],
  [24, 3],
  [36, -10],
  [34, -13],
  [24, -9],
  [17, -8],
  [12, -11],
  [10, -12],
  [6, -26],
  [1, -10],
  [-3, -6],
  [-1, -2],
  [-7, 2],
  [-4, 6],
  [-10, 11],
  [-7, 15],
  [-13, 22],
  [-10, 26],
  [-15, 34],
  [-14, 42],
] as const;
/** Its constellation: the stars (eye, nose, ear tip, jaw, nape, shoulder) and the lines between them. */
const WOLF_STARS = [
  [17.5, -3.5],
  [35, -11.5],
  [6, -26],
  [29, 2],
  [-4, 2],
  [-11, 30],
  [14, 34],
] as const;

/**
 * The spectral starlight wolf, howling: a glassy silhouette with a soft shadow behind it to lift it
 * off the sky, fur strokes, a lit rim and its constellation. `s` < 0 mirrors it (nose up-left).
 */
function starWolf(g: C, x: number, y: number, s: number, T: number, shade: boolean): void {
  const br = T ? 1 + 0.015 * Math.sin(T * 1.3) : 1;
  const k = Math.abs(s);
  g.save();
  g.translate(x, y);
  g.scale(s * br, k * br);
  const outline = (): void => {
    g.beginPath();
    WOLF.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.closePath();
  };
  if (shade) {
    // a dusk shadow behind the head, so the glass reads against the aurora
    g.fillStyle = rg(g, 12, 6, 30, [
      [0, 'rgba(8,4,34,0.7)'],
      [1, 'rgba(8,4,34,0)'],
    ]);
    g.beginPath();
    g.arc(12, 6, 30, 0, TAU);
    g.fill();
  }
  outline();
  g.fillStyle = lg(g, 34, -12, -6, 44, [
    [0, 'rgba(214,248,255,0.92)'],
    [0.35, 'rgba(140,200,255,0.82)'],
    [0.7, 'rgba(118,96,240,0.55)'],
    [1, 'rgba(110,70,220,0)'],
  ]);
  g.fill();
  // fur: brow, inner ear, the cheek ruff, the open jaw
  g.beginPath();
  g.moveTo(12.6, -6.6);
  g.quadraticCurveTo(17, -7.4, 21.4, -5.6);
  g.moveTo(5.2, -21);
  g.lineTo(6.4, -12.4);
  g.moveTo(8.6, 3.6);
  g.lineTo(13, 7.6);
  g.lineTo(9, 11);
  g.lineTo(14, 16);
  g.lineTo(10, 20);
  g.moveTo(24, 3);
  g.lineTo(18, 2);
  line(g, 0.7 / k, 'rgba(70,60,190,0.75)');
  outline();
  line(g, 1.1 / k, 'rgba(226,250,255,0.95)');
  bloom(g, 14, 0, 30, 'rgba(120,200,255,0.8)', 0.32);
  g.save();
  g.globalCompositeOperation = 'lighter';
  // the constellation threading its stars
  g.beginPath();
  for (const [a, b] of [
    [1, 0],
    [0, 2],
    [2, 4],
    [4, 5],
    [0, 3],
    [3, 6],
  ] as const) {
    const [ax, ay] = WOLF_STARS[a]!;
    const [bx, by] = WOLF_STARS[b]!;
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
  }
  g.globalAlpha = 0.45;
  line(g, 0.45 / k, 'rgba(200,230,255,0.9)');
  g.globalAlpha = 1;
  g.beginPath();
  WOLF_STARS.forEach(([px, py], i) => {
    const tw = T ? 0.65 + 0.35 * Math.sin(T * 2.6 + i * 1.9) : 0.8;
    star4(g, px, py, (i ? 1.7 : 2.4) * tw, 0.14);
  });
  g.fillStyle = '#ffffff';
  g.fill();
  g.restore();
  // the eye, a slit of cold light
  g.beginPath();
  g.ellipse(17.5, -3.5, 2.3, 0.85, -0.6, 0, TAU);
  g.fillStyle = '#1a1260';
  g.fill();
  g.beginPath();
  g.ellipse(17.8, -3.8, 1.3, 0.45, -0.6, 0, TAU);
  g.fillStyle = '#e8fcff';
  g.fill();
  g.restore();
}

/** A circlet of ice stars over the brow (in her face's space): a silver band, five stars. */
function starCirclet(g: G, T: number): void {
  g.beginPath();
  g.moveTo(31.5, 34.6);
  g.quadraticCurveTo(46.4, 21.6, 61.4, 34.6);
  line(g, 1.8, '#1a2450');
  line(g, 0.95, '#e4f2ff');
  const stars = [
    [46.4, 27.6, 3.9],
    [39.2, 29.4, 2.4],
    [53.6, 29.4, 2.4],
    [34, 32.4, 1.6],
    [58.8, 32.4, 1.6],
  ] as const;
  const p = T ? 0.5 + 0.5 * Math.sin(T * 2.2) : 0.5;
  bloom(g, 46.4, 27.6, 10, 'rgba(160,230,255,0.9)', 0.4 + 0.3 * p);
  g.beginPath();
  for (const [x, y, r] of stars) starN(g, x, y, r, 0.45, 5);
  inked(
    g,
    lg(g, 0, 23, 0, 33, [
      [0, '#ffffff'],
      [0.5, '#c6ecff'],
      [1, '#8a7ae8'],
    ]),
    0.5,
    '#1a2450',
  );
  gem(g, 46.4, 27.9, 1.3, '#7af0ff', { setting: null, glow: 0.5 + 0.4 * p });
  if (T) {
    const u = saw(T, 2.7, 0.4);
    if (u < 0.14) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.beginPath();
      star4(g, 47.4, 25.2, 4.5 * Math.sin((u / 0.14) * Math.PI), 0.1);
      g.fillStyle = '#ffffff';
      g.fill();
      g.restore();
    }
  }
}

const auroraAura: OutfitFx = (g, { t, R, hi, ph }) => {
  bloom(g, 0, -R * 0.1, R * 1.1, 'rgba(110,220,255,0.75)', 0.35 + 0.15 * Math.sin(t * 1.7 + ph));
  if (hi) return;
  auroraRibbons(g, t + ph, -R * 1.1, R * 1.1, [-R * 0.25, R * 0.15], R * 0.5, R * 0.22, 0.85);
};

const auroraSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  const n = hi ? 9 : 5;
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const [col, k] of [
    ['rgba(150,120,255,0.55)', 1.8],
    ['rgba(255,255,255,1)', 1],
  ] as const) {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const tw = Math.max(0, Math.sin((t + ph) * (1.4 + (i % 3) * 0.5) + i * 2.1));
      if (tw < 0.08) continue;
      const u = saw(t + ph, 6 + (i % 4), hash(i + 140));
      const x = (i % 2 ? 1 : -1) * (0.38 + 0.6 * hash(i + 141)) * R;
      const y = R * 0.9 - u * R * 1.9;
      star4(g, x, y, R * (hi ? 0.05 : 0.075) * tw * k, k > 1 ? 0.3 : 0.12);
    }
    g.fillStyle = col;
    g.fill();
  }
  g.restore();
};

const nikaAurora: OutfitArt = {
  bust: {
    recolor: remap(
      [
        { hue: [140, 195], to: 160, s: 1.05, l: 0.02 },
        { hue: [25, 50], sat: [0.08, 0.6], to: 250, s: 0.6 },
      ],
      (m) => {
        family(m, NIKA_CLOAK, '#2e2884', CLOTH_TINTS);
        family(m, NIKA_TUNIC, '#17124c', CLOTH_TINTS);
        zip(m, NIKA_FOLDS, ['rgba(8,4,30,0.5)', 'rgba(8,4,30,0.55)', 'rgba(200,180,255,0.55)']);
        // the birch bow turns to starlit crystal
        zip(
          m,
          ['#eee8d6', '#9a8664', '#4e3a26', '#2c2218', '#0a1614'],
          ['#e2f6ff', '#8a6ae0', '#4a2aa0', '#1c1250', '#0a0a26'],
        );
      },
    ),
    back: ['#5a3ab8', '#03041a', 'snow', true],
    behind(g) {
      const T = bustTime();
      starfield(g, T, 26, 300);
      auroraRibbons(g, T, -8, 108, [30, 42, 18], 24, 9, 0.8);
      fxAt(g, auroraAura, 50, 54, 46);
    },
    dress(g) {
      const T = bustTime();
      // stars sewn into the cloak, and aurora light running down its front edges
      g.beginPath();
      for (const [x, y, r] of [
        [24, 91, 1.4],
        [30, 99, 1],
        [19, 99, 0.9],
        [69, 90, 1.3],
        [73, 99, 1],
        [64, 101, 0.8],
      ] as const)
        star4(g, x, y, r, 0.2);
      g.fillStyle = '#e8f0ff';
      g.fill();
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.65 + 0.3 * (T ? Math.sin(T * 1.7) : 0);
      g.beginPath();
      for (const sd of [-1, 1]) {
        for (let i = 0; i <= 8; i++) {
          const [x, y] = cloakEdge(sd, i / 8);
          if (i) g.lineTo(x + sd * 0.8, y);
          else g.moveTo(x + sd * 0.8, y);
        }
      }
      const edge = lg(g, 0, 82, 0, 104, [
        [0, 'rgba(110,255,210,1)'],
        [0.5, 'rgba(110,200,255,1)'],
        [1, 'rgba(180,120,255,1)'],
      ]);
      line(g, 2.6, edge);
      g.restore();
    },
    front(g) {
      const T = bustTime();
      g.save();
      nikaHead(g, true);
      starCirclet(g, T);
      g.restore();
      // starlight along the crystal bow, a star at each tip
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.beginPath();
      for (const [a, b] of [
        [-0.95, -0.14],
        [0.14, 0.95],
      ] as const)
        for (let i = 0; i <= 8; i++) {
          const [x, y] = bowPt(a + ((b - a) * i) / 8);
          if (i) g.lineTo(x - 0.4, y);
          else g.moveTo(x - 0.4, y);
        }
      g.globalAlpha = 0.6 + 0.3 * (T ? Math.sin(T * 2.6) : 0);
      line(g, 0.7, 'rgba(200,250,255,0.95)');
      g.globalAlpha = 1;
      const [tx, ty] = bowPt(-1);
      const [ux, uy] = bowPt(1);
      g.beginPath();
      const tw = T ? 0.8 + 0.2 * Math.sin(T * 3) : 0.9;
      star4(g, tx, ty - 2, 4.6 * tw, 0.12);
      star4(g, ux, uy + 1, 3.6 * tw, 0.12);
      g.fillStyle = '#f0fcff';
      g.fill();
      g.restore();
      // the spectral starlight wolf at her side, howling
      starWolf(g, 4, 86, 0.92, T, false);
      fxAt(g, auroraSparks, 50, 52, 48);
    },
  },
  aura: auroraAura,
  sparks: auroraSparks,
  hat(g, t) {
    // a circlet of ice stars on the hood's brow
    g.beginPath();
    g.arc(1, -55.4, 9.6, Math.PI * 1.17, Math.PI * 1.83);
    line(g, 2.6, '#1a2450');
    line(g, 1.3, '#e4f2ff');
    const p = 0.5 + 0.5 * Math.sin(t * 2.2);
    bloom(g, 1, -66, 6, 'rgba(160,230,255,0.9)', 0.4 + 0.3 * p);
    g.beginPath();
    starN(g, 1, -66, 3.4, 0.45, 5);
    starN(g, -5, -63.4, 2.1, 0.45, 5);
    starN(g, 7, -63.4, 2.1, 0.45, 5);
    inked(
      g,
      lg(g, 0, -70, 0, -61, [
        [0, '#ffffff'],
        [1, '#9ad8ff'],
      ]),
      0.7,
      '#1a2450',
    );
  },
};

export const O2 = {
  bram_oak: bramOak,
  bram_titan: bramTitan,
  nika_snow: nikaSnow,
  nika_aurora: nikaAurora,
  solenne_dawn: solenneDawn,
  solenne_eclipse: solenneEclipse,
  solenne_seraph: solenneSeraph,
} satisfies OutfitPack;
