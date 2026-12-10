/**
 * Anime kit: helpers for "anime gacha premium" hero busts. Big layered eyes, expressive faces,
 * gradient hair built from tapered locks with a sheen, soft cel shading, rim light, additive magic
 * glows and particles, and premium trims (gold edges, gems, embroidery). Built on the primitives of
 * `hero-art.ts`, in the same 100×100 bust space. The figure is zoomed about (50, 108) by ~1.07, so
 * roughly x 3…97 and y 7…100 are on the card.
 *
 * Painting a hero (see Sera and Kenji in `hero-anime-1.ts`):
 *  1. Rigs: a `HeadRig` (skull centre, radius, tilt, turn, face shape, skin) and a `BodyRig`.
 *  2. Behind the figure: auras, magic circles, slash arcs (`glow`, `magicCircle`, `slashArc`).
 *  3. Back hair: `backHair` / `sideLocks` locks through `paintLocks`, inside `withHead`.
 *  4. Body and clothing: `bodyPath` + `clothFill`, `folds`, `goldEdge`, `gem`, `embroidery`.
 *     Then call `bustDress(g)` from hero-art (an outfit paints over the torso here).
 *  5. `paintNeck` (it casts the jaw's shadow on the neck).
 *  6. Inside `withHead(g, rig, …)`: `paintHead` (ears, face, cel shade, blush, eyes, nose, mouth),
 *     then the cap (`hairCap` + `angelRing`), `fringeShadow`, the fringe and side locks
 *     (`fringeLocks`, `sideLocks`, `spikyLocks`, `topknot`, `bun`, `beardLocks`,
 *     `moustacheLocks`), accessories, and last `paintBrows` (brows show through the fringe).
 *  7. Arms, hands (`handOpen`, `handGrip`) and props in front, then the effects (`flame`,
 *     `embers`, `sparkle`, `glint`) and `rimLight` (from hero-art) on the big shapes.
 *
 * Time comes from hero-art's idle loop (`bustTime`, `bustBlink`, `bustGlance`); at t = 0
 * everything here rests (no sway, no glints, no twinkles). No `Math.random`: scatter uses `rnd`.
 *
 * Recolour-safe colours (an outfit passes every colour the painter sets through `recolorCtx`):
 *  - skin: the `SKINS` bases, and washes on skin as rgba with alpha < 0.6 in red/orange hues
 *    (blush, cel shade) are kept, so faces never take an outfit's colours;
 *  - '#5a2430' (skin lines), '#5a1822' (mouth), '#e46a74' (tongue), '#120c18', '#1c1322' (ink)
 *    and '#ffffff' are never recoloured;
 *  - effects (fire, magic, glows) use alpha ≥ 0.6 colours and fade through `globalAlpha`, so an
 *    outfit can turn them (a warm rgba below 0.6 would read as a skin wash and stay put).
 *
 * Cost: a draw call (fill, stroke, clip) costs ~10 µs at 72 px whatever its size, so the budget is
 * the number of draws (Sera is ~200, Kenji ~230; the shared backdrop alone is ~30). Put shapes
 * that share a style in one path (all of a hero's locks in one `paintLocks` call, catchlights,
 * sparks), keep `gem` glows for the stones that matter (`glow: 0` for the small ones), and keep
 * shapes inside their parent rather than clipping. No shadowBlur, no filters.
 *
 * Module-cycle rule: hero-art.ts imports the painters that import this file, so the top level here
 * only declares functions, types and plain constants.
 */
import { TAU } from '../ctx';
import {
  bump,
  bustBlink,
  bustGlance,
  bustRim,
  bustTime,
  cyc,
  ellipse,
  glowAt,
  lin,
  rad,
  rimLight,
  rnd,
  wave,
  type G,
} from './hero-art';
import { parseCss, tone } from './recolor';

export { rimLight };

/** A point in the bust's 100×100 space. */
export type Pt = readonly [number, number];

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ colour

const TONES = new Map<string, string>();

/** `css` toward black (k < 0) or white (k > 0), as `#rrggbb` (memoised; any CSS colour `parseCss` reads). */
export function tint(css: string, k: number): string {
  const key = `${css}|${k}`;
  let v = TONES.get(key);
  if (v === undefined) {
    if (TONES.size > 4000) TONES.clear();
    v = tone(css, k);
    TONES.set(key, v);
  }
  return v;
}

/** `a` mixed toward `b` by `k` (0 … 1), as `#rrggbb`. */
export function mix(a: string, b: string, k: number): string {
  const key = `${a}>${b}|${k}`;
  let v = TONES.get(key);
  if (v === undefined) {
    const p = parseCss(a) ?? [0, 0, 0, 1];
    const q = parseCss(b) ?? [0, 0, 0, 1];
    const h = (i: 0 | 1 | 2): string =>
      Math.round(clamp(p[i] + (q[i] - p[i]) * k, 0, 255))
        .toString(16)
        .padStart(2, '0');
    v = `#${h(0)}${h(1)}${h(2)}`;
    TONES.set(key, v);
  }
  return v;
}

/** `css` at opacity `a`, as `rgba(…)`. Keep effect colours at a ≥ 0.6 (see the recolour notes above). */
export function alpha(css: string, a: number): string {
  const c = parseCss(css) ?? [0, 0, 0, 1];
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${+a.toFixed(3)})`;
}

/** Line weights: silhouettes, inner detail lines and the finest hair strands. */
export const LW = { sil: 0.9, inner: 0.55, fine: 0.38 } as const;

/** The gold of trims, crowns and settings: highlight, base, mid, shadow and its line. */
export interface Metal {
  hi: string;
  base: string;
  mid: string;
  low: string;
  line: string;
}

export const GOLD: Metal = {
  hi: '#fff6c8',
  base: '#f2c453',
  mid: '#d39a2e',
  low: '#8c5716',
  line: '#5a3008',
};
export const SILVER: Metal = {
  hi: '#ffffff',
  base: '#d8e0ec',
  mid: '#a6b2c4',
  low: '#5e6a7e',
  line: '#2c3240',
};

// ------------------------------------------------------------------ skin

/**
 * A skin tone: the flat `base` and its darker `low` (both read as skin by the recolour), the cel
 * `shade` and `deep` shadow washes, `blush`, and the `line` colour of the face's line art.
 */
export interface SkinTone {
  base: string;
  low: string;
  shade: string;
  deep: string;
  blush: string;
  line: string;
}

const LIGHT_WASH = {
  shade: 'rgba(222,112,104,0.34)',
  deep: 'rgba(176,68,72,0.42)',
  blush: 'rgba(255,104,118,0.5)',
  line: '#5a2430',
};
const DARK_WASH = {
  shade: 'rgba(112,40,34,0.38)',
  deep: 'rgba(64,20,20,0.45)',
  blush: 'rgba(232,80,92,0.42)',
  line: '#1c1322',
};

/** Skin tones from pale to deep. */
export const SKINS = {
  porcelain: { base: '#fadfcb', low: '#f0c4a6', ...LIGHT_WASH },
  fair: { base: '#f6cfae', low: '#e8b48e', ...LIGHT_WASH },
  warm: { base: '#efbf96', low: '#dca07a', ...LIGHT_WASH },
  tan: { base: '#d9a074', low: '#c08560', ...LIGHT_WASH },
  deep: { base: '#a86f4c', low: '#8e5a3c', ...DARK_WASH },
  ebony: { base: '#7a4a32', low: '#643a26', ...DARK_WASH },
} as const satisfies Record<string, SkinTone>;

// ------------------------------------------------------------------ the head rig

/** Face shapes: soft (pointed anime chin), square jaw, old (square, sagging) and round child-like. */
export type FaceShape = 'soft' | 'square' | 'old' | 'child';

/**
 * Where the head is and how it is held. `x`, `y` is the centre of the skull and `r` its radius
 * (16–17 for an adult bust; every feature scales with `r / 17`). `tilt` leans the head about the
 * neck (radians, + toward the viewer's right); `turn` (−1 … 1, keep within ±0.35) turns the face,
 * + toward the viewer's right: the features and chin shift that way and the far eye narrows.
 */
export interface HeadRig {
  x: number;
  y: number;
  r: number;
  tilt?: number;
  turn?: number;
  shape?: FaceShape;
  skin: SkinTone;
}

/** Landmarks of a face shape, in units of the skull radius from its centre. */
interface FaceGeo {
  eyeY: number;
  eyeDX: number;
  noseY: number;
  mouthY: number;
  mouthW: number;
  cheekW: number;
  cheekY: number;
  jawX: number;
  jawY: number;
  chinY: number;
  chinW: number;
}

const GEO: Record<FaceShape, FaceGeo> = {
  soft: {
    eyeY: 0.3,
    eyeDX: 0.52,
    noseY: 0.72,
    mouthY: 0.95,
    mouthW: 0.3,
    cheekW: 0.97,
    cheekY: 0.36,
    jawX: 0.56,
    jawY: 0.98,
    chinY: 1.25,
    chinW: 0.05,
  },
  square: {
    eyeY: 0.3,
    eyeDX: 0.53,
    noseY: 0.75,
    mouthY: 1.0,
    mouthW: 0.34,
    cheekW: 1,
    cheekY: 0.42,
    jawX: 0.84,
    jawY: 1.02,
    chinY: 1.27,
    chinW: 0.27,
  },
  old: {
    eyeY: 0.3,
    eyeDX: 0.52,
    noseY: 0.77,
    mouthY: 1.02,
    mouthW: 0.34,
    cheekW: 0.97,
    cheekY: 0.38,
    jawX: 0.72,
    jawY: 1.0,
    chinY: 1.27,
    chinW: 0.18,
  },
  child: {
    eyeY: 0.38,
    eyeDX: 0.5,
    noseY: 0.74,
    mouthY: 0.92,
    mouthW: 0.26,
    cheekW: 1.03,
    cheekY: 0.44,
    jawX: 0.7,
    jawY: 0.9,
    chinY: 1.13,
    chinW: 0.13,
  },
};

/** Where a face's features land for a rig (in the head's own, untilted space). */
export interface FaceMarks {
  /** `r / 17`: multiply design sizes by it. */
  k: number;
  /** Eye centres (viewer's left, right) and their width factors (the far eye narrows). */
  eyeL: Pt;
  eyeR: Pt;
  sxL: number;
  sxR: number;
  nose: Pt;
  mouth: Pt;
  mouthW: number;
  chin: Pt;
}

/** The landmarks of `rig`'s face. */
export function faceMarks(rig: HeadRig): FaceMarks {
  const q = GEO[rig.shape ?? 'soft'];
  const t = rig.turn ?? 0;
  const r = rig.r;
  const fx = rig.x + t * 0.15 * r;
  const ey = rig.y + q.eyeY * r;
  return {
    k: r / 17,
    eyeL: [fx - q.eyeDX * r * (1 + 0.1 * t), ey],
    eyeR: [fx + q.eyeDX * r * (1 - 0.1 * t), ey],
    sxL: 1 + 0.04 * Math.max(0, t) - 0.12 * Math.max(0, -t),
    sxR: 1 - 0.12 * Math.max(0, t) + 0.04 * Math.max(0, -t),
    nose: [fx + t * 0.05 * r, rig.y + q.noseY * r],
    mouth: [fx + t * 0.04 * r, rig.y + q.mouthY * r],
    mouthW: q.mouthW * r,
    chin: [rig.x + t * 0.17 * r, rig.y + q.chinY * r],
  };
}

/** The face outline (skull, cheeks, jaw and chin) as a closed path. */
export function facePath(g: G, rig: HeadRig): void {
  const { x, y, r } = rig;
  const q = GEO[rig.shape ?? 'soft'];
  const t = rig.turn ?? 0;
  const cx = x + t * 0.17 * r;
  const cy = y + q.chinY * r;
  const jy = y + q.jawY * r;
  const hy = y + q.cheekY * r;
  g.beginPath();
  g.moveTo(x, y - r);
  for (const sd of [1, -1] as const) {
    // the near side bulges a touch, the far side's cheek is the silhouette
    const w = r * (1 + 0.05 * t * -sd);
    const jx = cx + sd * q.jawX * r * (1 - 0.12 * t * sd);
    const chx = cx + sd * q.chinW * r;
    if (sd === 1) {
      g.bezierCurveTo(x + w * 0.56, y - r, x + w, y - r * 0.56, x + w, y);
      g.bezierCurveTo(x + w, y + r * 0.14, x + w * q.cheekW, hy - r * 0.1, x + w * q.cheekW, hy);
      g.bezierCurveTo(x + w * q.cheekW, hy + r * 0.26, jx + r * 0.14, jy - r * 0.18, jx, jy);
      g.bezierCurveTo(jx - r * 0.13, jy + r * 0.12, chx + r * 0.12, cy - r * 0.03, chx, cy);
      g.quadraticCurveTo(cx, cy + r * 0.035, cx - q.chinW * r, cy);
    } else {
      g.bezierCurveTo(chx - r * 0.12, cy - r * 0.03, jx + r * 0.13, jy + r * 0.12, jx, jy);
      g.bezierCurveTo(jx - r * 0.14, jy - r * 0.18, x - w * q.cheekW, hy + r * 0.26, x - w * q.cheekW, hy);
      g.bezierCurveTo(x - w * q.cheekW, hy - r * 0.1, x - w, y + r * 0.14, x - w, y);
      g.bezierCurveTo(x - w, y - r * 0.56, x - w * 0.56, y - r, x, y - r);
    }
  }
  g.closePath();
}

/** Run `paint` in the head's space: tilted `rig.tilt` about the neck (everything on the head goes here). */
export function withHead(g: G, rig: HeadRig, paint: () => void): void {
  const t = rig.tilt ?? 0;
  if (!t) {
    paint();
    return;
  }
  const px = rig.x;
  const py = rig.y + rig.r * 1.5;
  g.save();
  g.translate(px, py);
  g.rotate(t);
  g.translate(-px, -py);
  paint();
  g.restore();
}

// ------------------------------------------------------------------ eyes

/** Eye presets: female (big, winged lashes), male, young (huge, round), old, narrow (fierce), tired. */
export type EyeShape = 'female' | 'male' | 'young' | 'old' | 'narrow' | 'tired';

/**
 * An eye's design, in units for `r = 17`. `w`, `h` half width and height; `iris`, `irisH` the iris
 * size against them; `lid` how far the upper lid rests closed (0 … 1); `slant` lifts the outer corner
 * (< 0 droops); `lash` the upper lash line's weight, `wing` its flick past the corner (< 0 hooks
 * down), `flicks` separate lashes; `lower` the lower lash line (0 … 1); `crease` a double-lid line;
 * `bags` a line under the eye; `wrinkles` crow's feet (0 … 1); `catch` the catchlights' size.
 */
export interface EyeStyle {
  w: number;
  h: number;
  iris: number;
  irisH: number;
  lid: number;
  slant: number;
  lash: number;
  wing: number;
  flicks: number;
  lower: number;
  crease: boolean;
  bags: boolean;
  wrinkles: number;
  catch: number;
}

export const EYES: Record<EyeShape, EyeStyle> = {
  female: {
    w: 5.3,
    h: 6.2,
    iris: 0.74,
    irisH: 0.95,
    lid: 0.04,
    slant: 0.12,
    lash: 1.45,
    wing: 1,
    flicks: 2,
    lower: 0.85,
    crease: true,
    bags: false,
    wrinkles: 0,
    catch: 1,
  },
  male: {
    w: 5.1,
    h: 4.6,
    iris: 0.66,
    irisH: 1,
    lid: 0.16,
    slant: 0.22,
    lash: 1.35,
    wing: 0.35,
    flicks: 0,
    lower: 0.55,
    crease: true,
    bags: false,
    wrinkles: 0,
    catch: 0.85,
  },
  young: {
    w: 5.4,
    h: 6.6,
    iris: 0.76,
    irisH: 0.9,
    lid: 0,
    slant: 0,
    lash: 1.2,
    wing: 0.55,
    flicks: 1,
    lower: 0.7,
    crease: false,
    bags: false,
    wrinkles: 0,
    catch: 1.25,
  },
  old: {
    w: 4.5,
    h: 3.9,
    iris: 0.64,
    irisH: 0.98,
    lid: 0.3,
    slant: -0.28,
    lash: 1.05,
    wing: 0,
    flicks: 0,
    lower: 0.4,
    crease: true,
    bags: true,
    wrinkles: 1,
    catch: 0.75,
  },
  narrow: {
    w: 5.2,
    h: 3.8,
    iris: 0.6,
    irisH: 1.05,
    lid: 0.3,
    slant: 0.45,
    lash: 1.35,
    wing: 0.55,
    flicks: 0,
    lower: 0.45,
    crease: false,
    bags: false,
    wrinkles: 0,
    catch: 0.65,
  },
  tired: {
    w: 4.9,
    h: 4.9,
    iris: 0.68,
    irisH: 0.92,
    lid: 0.42,
    slant: -0.15,
    lash: 1.15,
    wing: 0.2,
    flicks: 0,
    lower: 0.5,
    crease: true,
    bags: true,
    wrinkles: 0.3,
    catch: 0.7,
  },
};

/** How one eye is drawn this frame (`animeEye`). */
export interface EyeDraw {
  /** `r / 17`. */
  k: number;
  iris: string;
  lash: string;
  skin: SkinTone;
  /** Sideways look −1 … 1 (the idle glance is added by the caller). */
  look: number;
  /** Total upper-lid closure this frame, 0 … 1 (rest + expression + blink). */
  lid: number;
  /** Lower lid pushed up by a smile, 0 … 1. */
  squint: number;
  /** Width factor (the far eye of a turned face < 1). */
  sx: number;
  /** An additive glow round the iris (magic eyes); alpha ≥ 0.6. */
  glow?: string;
  /** Happy closed eyes (^ ^) instead of open ones. */
  happy?: boolean;
  /** 0 … 1: a star twinkling on the catchlight. */
  twinkle?: number;
}

type V2 = [number, number];

const bez = (a: number, b: number, c: number, d: number, t: number): number => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};
const bezD = (a: number, b: number, c: number, d: number, t: number): number => {
  const u = 1 - t;
  return 3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (d - c);
};

/** A point and the unit normal on the side of `up` (a sign for y) of the cubic p0…p3 at `t`. */
function bezAt(p0: V2, p1: V2, p2: V2, p3: V2, t: number, up: 1 | -1): [number, number, number, number] {
  const x = bez(p0[0], p1[0], p2[0], p3[0], t);
  const y = bez(p0[1], p1[1], p2[1], p3[1], t);
  const dx = bezD(p0[0], p1[0], p2[0], p3[0], t);
  const dy = bezD(p0[1], p1[1], p2[1], p3[1], t);
  const l = Math.hypot(dx, dy) || 1;
  let nx = -dy / l;
  let ny = dx / l;
  if (ny * up > 0) {
    nx = -nx;
    ny = -ny;
  }
  return [x, y, nx, ny];
}

/**
 * One anime eye at (ex, ey), `side` −1 for the viewer's left eye and 1 for the right: a shaded
 * white, a layered iris (dark top to bright bottom, ring, streaks, a glowing lower crescent), a
 * pupil, the lash shadow, 3 catchlights, a thick upper lash line with a wing and flicks, the lower
 * lash line, the double-lid crease, and for old or tired eyes bags and crow's feet. It blinks and
 * closes with `o.lid`.
 */
export function animeEye(g: G, ex: number, ey: number, side: -1 | 1, st: EyeStyle, o: EyeDraw): void {
  const k = o.k;
  const sx = o.sx;
  const a = st.w * k;
  const b = st.h * k;
  const sl = st.slant;
  const L = clamp(o.lid, 0, 1);
  const P = (lx: number, ly: number): V2 => [ex + side * lx * sx, ey + ly];
  const I = P(-a, 0.14 * b);
  const O = P(a, (-0.26 - sl) * b);
  const mixY = (open: number, shut: number): number => open + (shut - open) * L;
  const U1 = P(-0.52 * a, mixY(-1.14 * b, 0.62 * b));
  const U2 = P(0.46 * a, mixY((-1.2 - sl * 0.3) * b, (0.52 - sl * 0.4) * b));
  const sq = clamp(o.squint, 0, 1);
  const D1 = P(1.04 * a, (0.46 - sl * 0.5 - sq * 0.55) * b);
  const D2 = P(-0.18 * a, (1.12 - sq * 0.75) * b);
  const lashW = st.lash * k;
  if (o.happy || L > 0.8) {
    closedEye(g, side, a, b, k, sx, st, o, I, O, P);
    return;
  }
  const white = (): void => {
    g.beginPath();
    g.moveTo(I[0], I[1]);
    g.bezierCurveTo(U1[0], U1[1], U2[0], U2[1], O[0], O[1]);
    g.bezierCurveTo(D1[0], D1[1], D2[0], D2[1], I[0], I[1]);
    g.closePath();
  };
  const look = clamp(o.look, -1, 1);
  const icx = ex + (look * 0.36 * a + side * 0.04 * a) * sx;
  const icy = ey + (0.06 + 0.12 * L) * b;
  const ia = st.iris * a * sx;
  const ib = st.irisH * b;
  g.save();
  white();
  g.fillStyle = lin(g, 0, ey - b, 0, ey + b * 0.6, [
    [0, '#d9d2ea'],
    [0.55, '#ffffff'],
  ]);
  g.fill();
  g.clip();
  // the iris: dark under the lid, bright at the bottom
  ellipse(g, icx, icy, ia, ib);
  g.fillStyle = lin(g, 0, icy - ib, 0, icy + ib, [
    [0, tint(o.iris, -0.66)],
    [0.38, tint(o.iris, -0.18)],
    [0.72, o.iris],
    [1, tint(o.iris, 0.5)],
  ]);
  g.fill();
  // streaks radiating from the pupil (seen on big cards)
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const an = (i / 9) * TAU + 0.3;
    g.moveTo(icx + Math.cos(an) * ia * 0.5, icy + Math.sin(an) * ib * 0.5);
    g.lineTo(icx + Math.cos(an) * ia * 0.9, icy + Math.sin(an) * ib * 0.9);
  }
  g.strokeStyle = tint(o.iris, 0.35);
  g.globalAlpha = 0.35;
  g.lineWidth = 0.35 * k;
  g.stroke();
  // the glowing lower crescent
  g.globalAlpha = 0.55;
  ellipse(g, icx, icy + ib * 0.52, ia * 0.72, ib * 0.36);
  g.fillStyle = tint(o.iris, 0.6);
  g.fill();
  g.globalAlpha = 1;
  // ring and pupil
  ellipse(g, icx, icy, ia, ib);
  g.strokeStyle = tint(o.iris, -0.7);
  g.lineWidth = 0.55 * k;
  g.stroke();
  ellipse(g, icx, icy + ib * 0.04, ia * 0.44, ib * 0.5);
  g.fillStyle = tint(o.iris, -0.8);
  g.fill();
  // the lashes' shadow across the top of the eye
  const d = b * (0.5 - 0.25 * L);
  g.beginPath();
  g.moveTo(I[0], I[1] - 1);
  g.bezierCurveTo(U1[0], U1[1] - 1, U2[0], U2[1] - 1, O[0], O[1] - 1);
  g.lineTo(O[0], O[1] + d * 0.6);
  g.bezierCurveTo(U2[0], U2[1] + d, U1[0], U1[1] + d, I[0], I[1] + d * 0.5);
  g.closePath();
  g.fillStyle = 'rgba(52,30,84,0.32)';
  g.fill();
  // catchlights: a big one up-left, a small one down-right, a dot
  const c = st.catch;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(icx - ia * 0.34, icy - ib * 0.36, ia * 0.36 * c, ib * 0.24 * c, -0.5, 0, TAU);
  g.moveTo(icx + ia * 0.56, icy + ib * 0.4);
  g.arc(icx + ia * 0.4, icy + ib * 0.4, ia * 0.16 * c, 0, TAU);
  g.moveTo(icx + ia * 0.51, icy - ib * 0.45);
  g.arc(icx + ia * 0.42, icy - ib * 0.45, ia * 0.09 * c, 0, TAU);
  g.fill();
  g.restore();
  if (o.glow) halo(g, icx, icy + ib * 0.15, ia * 1.9, o.glow, 0.3);
  // the upper lash line: thin at the inner corner, thick at the outer, with a wing
  const n = 10;
  const up: number[] = [];
  const lo: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [x, y, nx, ny] = bezAt(I, U1, U2, O, t, -1);
    const th = lashW * (0.28 + 0.72 * Math.pow(t, 0.75)) * (1 - 0.3 * L);
    up.push(x + nx * th, y + ny * th);
    lo.push(x - nx * 0.3 * k, y - ny * 0.3 * k);
  }
  const wing = st.wing;
  g.beginPath();
  g.moveTo(lo[0]!, lo[1]!);
  for (let i = 0; i <= n; i++) g.lineTo(up[i * 2]!, up[i * 2 + 1]!);
  const W = P(a * (1 + 0.42 * Math.abs(wing)), (-0.26 - sl) * b - wing * 0.36 * b);
  g.lineTo(W[0], W[1]);
  const Wb = P(a * 0.98, (-0.26 - sl) * b + 0.55 * k);
  g.lineTo(Wb[0], Wb[1]);
  for (let i = n; i >= 0; i--) g.lineTo(lo[i * 2]!, lo[i * 2 + 1]!);
  g.closePath();
  g.fillStyle = o.lash;
  g.fill();
  // separate lash flicks off the outer end
  if (st.flicks > 0) {
    g.beginPath();
    for (let f = 0; f < st.flicks; f++) {
      const t = 0.66 + f * 0.16;
      const i = Math.round(t * n);
      const x = up[i * 2]!;
      const y = up[i * 2 + 1]!;
      const x0 = up[(i - 1) * 2]!;
      const y0 = up[(i - 1) * 2 + 1]!;
      const len = (1.5 + f * 0.5) * k;
      g.moveTo(x0, y0 + 0.2 * k);
      g.quadraticCurveTo(x + side * 0.4 * k * sx, y - len * 0.6, x + side * len * 0.75 * sx, y - len);
      g.lineTo(x, y + 0.3 * k);
      g.closePath();
    }
    g.fill();
  }
  // the lower lash line toward the outer corner, with a hint of lashes
  if (st.lower > 0) {
    g.beginPath();
    const m = 6;
    const pts: number[] = [];
    for (let i = 0; i <= m; i++) {
      const t = 0.06 + (i / m) * 0.48;
      const [x, y, nx, ny] = bezAt(O, D1, D2, I, t, 1);
      const th = st.lower * 0.62 * k * Math.sin(((i + 0.3) / (m + 0.3)) * Math.PI);
      pts.push(x, y, nx * th, ny * th);
    }
    g.moveTo(pts[0]!, pts[1]!);
    for (let i = 0; i <= m; i++) g.lineTo(pts[i * 4]! + pts[i * 4 + 2]!, pts[i * 4 + 1]! + pts[i * 4 + 3]!);
    for (let i = m; i >= 0; i--) g.lineTo(pts[i * 4]!, pts[i * 4 + 1]!);
    g.closePath();
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 1;
  }
  // the inner corner (and one lower lash, with the same stroke)
  g.beginPath();
  if (st.lower > 0) {
    const [tx, ty, nx, ny] = bezAt(O, D1, D2, I, 0.16, 1);
    g.moveTo(tx + nx * 0.3 * k, ty + ny * 0.3 * k);
    g.lineTo(tx + nx * 1.3 * k + side * 0.5 * k * sx, ty + ny * 1.3 * k);
  }
  g.moveTo(I[0] + side * 0.6 * k * sx, I[1] - 0.2 * k);
  g.lineTo(I[0] - side * 0.5 * k * sx, I[1] + 0.5 * k);
  g.strokeStyle = o.lash;
  g.lineWidth = 0.45 * k;
  g.stroke();
  eyeCreases(g, st, o, I, U1, U2, O, D1, D2, P, a, b, lashW, L);
  if (o.twinkle && o.twinkle > 0)
    sparkle(g, icx - ia * 0.34, icy - ib * 0.36, 2.6 * k * o.twinkle, '#ffffff', o.twinkle);
}

/** The double-lid crease, the bags under the eye and crow's feet. */
function eyeCreases(
  g: G,
  st: EyeStyle,
  o: EyeDraw,
  I: V2,
  U1: V2,
  U2: V2,
  O: V2,
  D1: V2,
  D2: V2,
  P: (lx: number, ly: number) => V2,
  a: number,
  b: number,
  lashW: number,
  L: number,
): void {
  const k = o.k;
  g.strokeStyle = 'rgba(150,60,70,0.55)';
  g.lineWidth = 0.45 * k;
  if (st.crease) {
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const t = 0.3 + (i / 6) * 0.62;
      const [x, y, nx, ny] = bezAt(I, U1, U2, O, t, -1);
      const off = lashW + (0.3 + 0.12 * (1 - L)) * b;
      if (i === 0) g.moveTo(x + nx * off, y + ny * off);
      else g.lineTo(x + nx * off, y + ny * off);
    }
    g.stroke();
  }
  if (st.bags) {
    g.beginPath();
    for (let i = 0; i <= 5; i++) {
      const t = 0.15 + (i / 5) * 0.6;
      const [x, y, nx, ny] = bezAt(O, D1, D2, I, t, 1);
      if (i === 0) g.moveTo(x + nx * 1.4 * k, y + ny * 1.4 * k);
      else g.lineTo(x + nx * 1.4 * k, y + ny * 1.4 * k);
    }
    g.stroke();
  }
  if (st.wrinkles > 0) {
    g.globalAlpha = st.wrinkles;
    g.beginPath();
    for (const [dy, ln] of [
      [-0.3, 2.2],
      [0.25, 2.6],
      [0.8, 1.9],
    ] as const) {
      const p0 = P(a * 1.25, dy * b);
      const p1 = P(a * 1.25 + ln * k, dy * b + (dy - 0.25) * 1.4 * k);
      g.moveTo(p0[0], p0[1]);
      g.lineTo(p1[0], p1[1]);
    }
    g.stroke();
    g.globalAlpha = 1;
  }
}

/** A closed eye: a relaxed downward arc with lashes, or the happy ^ shape. */
function closedEye(
  g: G,
  side: -1 | 1,
  a: number,
  b: number,
  k: number,
  sx: number,
  st: EyeStyle,
  o: EyeDraw,
  I: V2,
  O: V2,
  P: (lx: number, ly: number) => V2,
): void {
  const happy = !!o.happy;
  const c1 = happy ? P(-0.5 * a, -0.95 * b) : P(-0.5 * a, 0.62 * b);
  const c2 = happy ? P(0.5 * a, -0.95 * b) : P(0.5 * a, 0.5 * b);
  const i0: V2 = happy ? [I[0], I[1] + 0.25 * b] : I;
  const o0: V2 = happy ? [O[0], O[1] + 0.45 * b] : O;
  const n = 8;
  const th = st.lash * k * 0.85;
  g.beginPath();
  const pts: number[] = [];
  for (let i = 0; i <= n; i++) {
    const [x, y, nx, ny] = bezAt(i0, c1, c2, o0, i / n, -1);
    const w = th * Math.sin((0.15 + (i / n) * 0.85) * Math.PI * 0.62 + 0.25);
    pts.push(x + nx * w * 0.6, y + ny * w * 0.6, x - nx * w * 0.4, y - ny * w * 0.4);
  }
  g.moveTo(pts[0]!, pts[1]!);
  for (let i = 1; i <= n; i++) g.lineTo(pts[i * 4]!, pts[i * 4 + 1]!);
  const tip = happy ? P(a * 1.25, -0.05 * b) : P(a * 1.22, 0.25 * b);
  g.lineTo(tip[0], tip[1]);
  for (let i = n; i >= 0; i--) g.lineTo(pts[i * 4 + 2]!, pts[i * 4 + 3]!);
  g.closePath();
  g.fillStyle = o.lash;
  g.fill();
  if (!happy) {
    // lashes hanging from the closed lid
    g.beginPath();
    for (const t of [0.55, 0.75, 0.92]) {
      const [x, y] = [bez(I[0], c1[0], c2[0], O[0], t), bez(I[1], c1[1], c2[1], O[1], t)];
      g.moveTo(x, y);
      g.lineTo(x + side * 0.6 * k * sx, y + 1.3 * k);
    }
    g.strokeStyle = o.lash;
    g.lineWidth = 0.45 * k;
    g.stroke();
  }
}

// ------------------------------------------------------------------ expressions and the face

export type MouthKind = 'smile' | 'smirk' | 'determined' | 'laugh' | 'calm' | 'grin';
export type ExpressionKind = 'smile' | 'smirk' | 'determined' | 'laughing' | 'calm';

/**
 * An expression: the mouth, the brows (`tilt` > 0 the inner ends dip, fierce; `arch`; `raise`, and
 * `raiseR` for the viewer's right brow alone), extra upper-lid closure, the smile pushing the lower
 * lids up (`squint`), blush strength and happy closed eyes.
 */
export interface Expression {
  mouth: MouthKind;
  tilt: number;
  arch: number;
  raise: number;
  raiseR?: number;
  lid: number;
  squint: number;
  blush: number;
  happy?: boolean;
}

export const EXPRESSIONS: Record<ExpressionKind, Expression> = {
  smile: { mouth: 'smile', tilt: -0.4, arch: 1.3, raise: 0.6, lid: 0, squint: 0.3, blush: 1 },
  smirk: {
    mouth: 'smirk',
    tilt: 0.5,
    arch: 1.1,
    raise: 0,
    raiseR: 1.3,
    lid: 0.12,
    squint: 0.15,
    blush: 0.75,
  },
  determined: { mouth: 'determined', tilt: 1.7, arch: 0.5, raise: -0.5, lid: 0.16, squint: 0.08, blush: 0.4 },
  laughing: {
    mouth: 'laugh',
    tilt: -0.9,
    arch: 1.6,
    raise: 1.3,
    lid: 0,
    squint: 0.4,
    blush: 1.25,
    happy: true,
  },
  calm: { mouth: 'calm', tilt: -0.1, arch: 0.9, raise: 0.2, lid: 0.18, squint: 0, blush: 0.6 },
};

/**
 * A hero's face: eye preset (or a custom style), iris colour, lash and brow colours, expression,
 * blush strength, resting sideways look, an iris glow for magic users, ears, freckles, blush
 * hatching (the anime /// on the cheeks), brow weight and a phase so heroes twinkle out of step.
 */
export interface FaceSpec {
  eye: EyeShape | EyeStyle;
  iris: string;
  lash?: string;
  brow: string;
  expr: ExpressionKind | Expression;
  blush?: number;
  look?: number;
  irisGlow?: string;
  ears?: boolean;
  freckles?: boolean;
  hatch?: boolean;
  browW?: number;
  phase?: number;
}

const eyeStyleOf = (s: FaceSpec): EyeStyle => (typeof s.eye === 'string' ? EYES[s.eye] : s.eye);
const exprOf = (s: FaceSpec): Expression => (typeof s.expr === 'string' ? EXPRESSIONS[s.expr] : s.expr);

/**
 * The whole face, in the head's space (call inside `withHead`): ears, the face with a soft
 * gradient, the cel shadow down the far cheek, blush (and hatching), rim light, both eyes (blinking,
 * glancing, now and then a twinkle), the tiny nose and the mouth. Brows come later (`paintBrows`).
 */
export function paintHead(g: G, rig: HeadRig, spec: FaceSpec): void {
  const sk = rig.skin;
  const m = faceMarks(rig);
  const k = m.k;
  const { x, y, r } = rig;
  const t = rig.turn ?? 0;
  if (spec.ears !== false) for (const sd of [-1, 1] as const) ear(g, rig, sd);
  facePath(g, rig);
  g.fillStyle = lin(g, x - r * 0.6, y - r * 0.4, x + r * 0.7, y + r * 1.2, [
    [0, sk.base],
    [0.6, sk.base],
    [1, sk.low],
  ]);
  g.fill();
  g.save();
  facePath(g, rig);
  g.clip();
  // cel shadow: down the cheek away from the light, and under the cheekbone
  const sx = x + r * (0.62 - 0.2 * t);
  g.beginPath();
  g.moveTo(sx + r * 0.1, y - r * 0.9);
  g.bezierCurveTo(sx + r * 0.02, y - r * 0.2, sx + r * 0.16, y + r * 0.3, sx - r * 0.02, y + r * 0.62);
  g.bezierCurveTo(
    sx - r * 0.12,
    y + r * 0.85,
    m.chin[0] + r * 0.2,
    m.chin[1] - r * 0.12,
    m.chin[0],
    m.chin[1] + r,
  );
  g.lineTo(x + r * 2, y + r * 2);
  g.lineTo(x + r * 2, y - r * 1.2);
  g.closePath();
  g.fillStyle = sk.shade;
  g.fill();
  // blush
  const ex = exprOf(spec);
  const bl = (spec.blush ?? 1) * ex.blush;
  if (bl > 0) {
    g.globalAlpha = clamp(bl, 0, 1);
    g.fillStyle = rad(g, 0, 0, 4.6 * k, [
      [0, sk.blush],
      [1, 'rgba(255,104,118,0)'],
    ]);
    for (const [p, sd] of [
      [m.eyeL, -1],
      [m.eyeR, 1],
    ] as const) {
      const bx = p[0] + sd * 1.2 * k;
      const by = p[1] + 6.6 * k;
      g.translate(bx, by);
      g.fillRect(-4.6 * k, -4.6 * k, 9.2 * k, 9.2 * k);
      g.translate(-bx, -by);
    }
    g.globalAlpha = 1;
    if (spec.hatch) {
      g.beginPath();
      for (const p of [m.eyeL, m.eyeR])
        for (let i = -1; i <= 1; i++) {
          const hx = p[0] + i * 1.3 * k;
          const hy = p[1] + 6.4 * k;
          g.moveTo(hx + 0.5 * k, hy - 0.9 * k);
          g.lineTo(hx - 0.5 * k, hy + 0.9 * k);
        }
      g.strokeStyle = 'rgba(220,70,90,0.55)';
      g.lineWidth = 0.4 * k;
      g.stroke();
    }
  }
  if (spec.freckles) {
    g.fillStyle = 'rgba(176,84,60,0.5)';
    const fr = rnd(31);
    for (const p of [m.eyeL, m.eyeR])
      for (let i = 0; i < 4; i++) {
        ellipse(g, p[0] + (fr() - 0.5) * 5 * k, p[1] + (5.4 + fr() * 2) * k, 0.38 * k, 0.38 * k);
        g.fill();
      }
  }
  g.restore();
  rimLight(g, () => facePath(g, rig), 0.7);
  facePath(g, rig);
  g.strokeStyle = sk.line;
  g.lineWidth = LW.sil;
  g.lineJoin = 'round';
  g.stroke();
  paintEyes(g, rig, spec);
  animeNose(g, rig);
  animeMouth(g, m.mouth[0], m.mouth[1], ex.mouth, m.mouthW, k);
}

/** One ear (`sd` −1 the viewer's left), drawn under the face's edge. */
export function ear(g: G, rig: HeadRig, sd: -1 | 1): void {
  const { x, y, r } = rig;
  const k = r / 17;
  const t = rig.turn ?? 0;
  const ex = x + sd * r * (0.93 + 0.05 * t * -sd);
  const ear0 = (): void => {
    g.beginPath();
    g.moveTo(ex - sd * 0.5 * k, y + 0.1 * r);
    g.bezierCurveTo(
      ex + sd * 3.6 * k,
      y - 0.06 * r,
      ex + sd * 4 * k,
      y + 0.42 * r,
      ex + sd * 1.8 * k,
      y + 0.6 * r,
    );
    g.quadraticCurveTo(ex + sd * 0.4 * k, y + 0.7 * r, ex - sd * 0.6 * k, y + 0.62 * r);
    g.closePath();
  };
  ear0();
  g.fillStyle = rig.skin.base;
  g.fill();
  g.fillStyle = rig.skin.shade;
  g.fill();
  g.strokeStyle = rig.skin.line;
  g.lineWidth = LW.inner;
  g.stroke();
  g.beginPath();
  g.moveTo(ex + sd * 0.4 * k, y + 0.18 * r);
  g.quadraticCurveTo(ex + sd * 2.6 * k, y + 0.2 * r, ex + sd * 1.4 * k, y + 0.48 * r);
  g.strokeStyle = 'rgba(150,60,70,0.55)';
  g.stroke();
}

/** Both eyes of `spec` for this frame: resting lid + expression + blink, the glance, a twinkle. */
export function paintEyes(g: G, rig: HeadRig, spec: FaceSpec): void {
  const m = faceMarks(rig);
  const st = eyeStyleOf(spec);
  const ex = exprOf(spec);
  const T = bustTime();
  const blink = bustBlink();
  const restLid = clamp(st.lid + ex.lid, 0, 0.75);
  const lid = restLid + (1 - restLid) * blink;
  const tw = T ? bump(cyc(6.3, spec.phase ?? 0), 0.55, 0.66) : 0;
  const base: EyeDraw = {
    k: m.k,
    iris: spec.iris,
    lash: spec.lash ?? '#2a161c',
    skin: rig.skin,
    look: (spec.look ?? 0) + bustGlance(),
    lid,
    squint: ex.squint,
    sx: 1,
    happy: !!ex.happy,
    twinkle: tw,
    ...(spec.irisGlow ? { glow: spec.irisGlow } : {}),
  };
  animeEye(g, m.eyeL[0], m.eyeL[1], -1, st, { ...base, sx: m.sxL, twinkle: 0 });
  animeEye(g, m.eyeR[0], m.eyeR[1], 1, st, { ...base, sx: m.sxR });
}

/**
 * The brows (call after the fringe: anime brows show through the hair). `a` their opacity over the
 * hair. Shaped by the expression: tilt, arch, raise.
 */
export function paintBrows(g: G, rig: HeadRig, spec: FaceSpec, a = 0.9): void {
  const m = faceMarks(rig);
  const st = eyeStyleOf(spec);
  const ex = exprOf(spec);
  const k = m.k;
  const th = (spec.browW ?? 1.15) * k;
  g.save();
  g.globalAlpha = a;
  g.fillStyle = spec.brow;
  g.beginPath();
  for (const [p, side, sx] of [
    [m.eyeL, -1, m.sxL],
    [m.eyeR, 1, m.sxR],
  ] as const) {
    const w = st.w * k * sx;
    const raise = (side === 1 ? (ex.raiseR ?? ex.raise) : ex.raise) * k;
    const yb = p[1] - st.h * k * 1.05 - 2.6 * k - raise;
    const xi = p[0] - side * w * 0.78;
    const yi = yb + ex.tilt * k;
    const xo = p[0] + side * w * 1.18;
    const yo = yb - ex.tilt * 0.3 * k + 0.9 * k;
    const cx = p[0] + side * w * 0.15;
    const cy = yb - ex.arch * k;
    g.moveTo(xi, yi - th * 0.5);
    g.quadraticCurveTo(cx, cy - th * 0.55, xo, yo);
    g.quadraticCurveTo(cx, cy + th * 0.45, xi, yi + th * 0.5);
    g.closePath();
  }
  g.fill();
  g.restore();
}

/** The tiny anime nose: a soft shadow on the far side, a nostril tick and a highlight. */
export function animeNose(g: G, rig: HeadRig, long = 0): void {
  const m = faceMarks(rig);
  const k = m.k;
  const [x, y] = m.nose;
  const sd = (rig.turn ?? 0) < -0.05 ? -1 : 1;
  g.beginPath();
  g.moveTo(x + sd * 0.2 * k, y - (3.2 + long * 2) * k);
  g.quadraticCurveTo(x + sd * 1.6 * k, y - 0.6 * k, x + sd * 1.1 * k, y + 0.6 * k);
  g.lineTo(x - sd * 0.2 * k, y + 0.7 * k);
  g.quadraticCurveTo(x + sd * 0.6 * k, y - 1 * k, x + sd * 0.2 * k, y - (3.2 + long * 2) * k);
  g.fillStyle = rig.skin.shade;
  g.fill();
  g.beginPath();
  g.moveTo(x - sd * 0.9 * k, y + 0.7 * k);
  g.quadraticCurveTo(x, y + 1.2 * k, x + sd * 0.8 * k, y + 0.6 * k);
  g.strokeStyle = 'rgba(150,60,70,0.6)';
  g.lineWidth = 0.5 * k;
  g.stroke();
  if (long > 0) {
    g.beginPath();
    g.moveTo(x + sd * 0.5 * k, y - (2.4 + long * 2) * k);
    g.quadraticCurveTo(x + sd * 1.4 * k, y - 1.2 * k, x + sd * 1.1 * k, y + 0.2 * k);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.75)';
  ellipse(g, x - sd * 0.5 * k, y - 0.9 * k, 0.55 * k, 0.75 * k);
  g.fill();
}

/**
 * An anime mouth at (x, y), `w` wide: smile, smirk, determined (open, set teeth), laugh (wide open,
 * tongue), calm (a small line) or grin (open smile). Kept colours (never recoloured by outfits).
 */
export function animeMouth(g: G, x: number, y: number, kind: MouthKind, w: number, k = 1): void {
  const h = w / 2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (kind === 'smile' || kind === 'smirk' || kind === 'calm') {
    g.beginPath();
    if (kind === 'smile') {
      g.moveTo(x - h, y - 0.5 * k);
      g.quadraticCurveTo(x, y + 1.9 * k, x + h, y - 0.5 * k);
    } else if (kind === 'smirk') {
      g.moveTo(x - h * 0.8, y + 0.2 * k);
      g.quadraticCurveTo(x + h * 0.15, y + 1.5 * k, x + h, y - 1.1 * k);
    } else {
      g.moveTo(x - h * 0.6, y + 0.2 * k);
      g.quadraticCurveTo(x, y + 0.7 * k, x + h * 0.6, y + 0.1 * k);
    }
    g.strokeStyle = '#5a2430';
    g.lineWidth = 0.75 * k;
    g.stroke();
    // corners, and the lower lip's soft shadow
    g.beginPath();
    if (kind === 'smile') {
      g.moveTo(x - h - 0.5 * k, y - 0.9 * k);
      g.lineTo(x - h + 0.2 * k, y - 0.3 * k);
      g.moveTo(x + h + 0.5 * k, y - 0.9 * k);
      g.lineTo(x + h - 0.2 * k, y - 0.3 * k);
    } else if (kind === 'smirk') {
      g.moveTo(x + h + 0.3 * k, y - 1.9 * k);
      g.quadraticCurveTo(x + h + 0.6 * k, y - 0.9 * k, x + h - 0.1 * k, y - 0.6 * k);
    }
    g.lineWidth = 0.5 * k;
    g.stroke();
    g.beginPath();
    g.moveTo(x - h * 0.35, y + 2.4 * k);
    g.quadraticCurveTo(x, y + 2.9 * k, x + h * 0.35, y + 2.4 * k);
    g.strokeStyle = 'rgba(150,60,70,0.4)';
    g.lineWidth = 0.55 * k;
    g.stroke();
    return;
  }
  const ww = kind === 'laugh' ? h * 1.25 : kind === 'grin' ? h * 1.05 : h * 0.85;
  const dep = (kind === 'laugh' ? 4.6 : kind === 'grin' ? 3.2 : 1.7) * k;
  const top = kind === 'determined' ? 0.1 * k : -0.6 * k;
  const path = (): void => {
    g.beginPath();
    g.moveTo(x - ww, y + top);
    g.quadraticCurveTo(x, y + top + (kind === 'determined' ? 0.4 : 0.9) * k, x + ww, y + top);
    if (kind === 'determined') {
      g.lineTo(x + ww * 0.75, y + dep);
      g.quadraticCurveTo(x, y + dep + 0.5 * k, x - ww * 0.75, y + dep);
    } else g.bezierCurveTo(x + ww * 0.85, y + dep * 0.9, x - ww * 0.85, y + dep * 0.9, x - ww, y + top);
    g.closePath();
  };
  path();
  g.fillStyle = '#5a1822';
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#ffffff';
  g.fillRect(x - ww, y + top - 1 * k, ww * 2, (kind === 'determined' ? 1.5 : 1.75) * k);
  if (kind !== 'determined') {
    ellipse(g, x + ww * 0.1, y + dep * 0.95, ww * 0.62, dep * 0.42);
    g.fillStyle = '#e46a74';
    g.fill();
  } else {
    g.fillStyle = '#ffffff';
    g.fillRect(x - ww, y + dep - 0.7 * k, ww * 2, 1.2 * k);
  }
  g.restore();
  path();
  g.strokeStyle = '#5a2430';
  g.lineWidth = 0.7 * k;
  g.stroke();
}

/**
 * The neck, from under the jaw down to `to` (the collar), `w` its half width (design units): it
 * takes the jaw's cel shadow (projected from the tilted head) and a shade down its far side.
 */
export function paintNeck(g: G, rig: HeadRig, o: { w?: number; to?: number } = {}): void {
  const k = rig.r / 17;
  const w = (o.w ?? 5) * k;
  const x = rig.x + (rig.turn ?? 0) * 0.12 * rig.r;
  const top = rig.y + 0.55 * rig.r;
  const bot = o.to ?? rig.y + 1.8 * rig.r;
  const sk = rig.skin;
  const path = (): void => {
    g.beginPath();
    g.moveTo(x - w, top);
    g.lineTo(x - w * 1.04, bot - 3 * k);
    g.quadraticCurveTo(x - w * 1.12, bot, x - w * 2, bot + 1.6 * k);
    g.lineTo(x + w * 2, bot + 1.6 * k);
    g.quadraticCurveTo(x + w * 1.12, bot, x + w * 1.04, bot - 3 * k);
    g.lineTo(x + w, top);
    g.closePath();
  };
  path();
  g.fillStyle = sk.base;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = sk.shade;
  g.fillRect(x + w * 0.35, top, w * 2, bot - top + 3 * k);
  withHead(g, rig, () => {
    g.save();
    g.translate(0, 3.6 * k);
    facePath(g, rig);
    g.fillStyle = sk.deep;
    g.fill();
    g.restore();
  });
  g.restore();
  g.beginPath();
  g.moveTo(x - w, top);
  g.lineTo(x - w * 1.04, bot - 3 * k);
  g.quadraticCurveTo(x - w * 1.12, bot, x - w * 2, bot + 1.6 * k);
  g.moveTo(x + w, top);
  g.lineTo(x + w * 1.04, bot - 3 * k);
  g.quadraticCurveTo(x + w * 1.12, bot, x + w * 2, bot + 1.6 * k);
  g.strokeStyle = sk.line;
  g.lineWidth = LW.inner;
  g.stroke();
}

// ------------------------------------------------------------------ hair

/**
 * A hair colour scheme: `base`, its `light` and `dark` (the gradient), the `line` art, the `sheen`
 * of the angel ring and highlight streaks, and an optional `tip` colour the locks fade into
 * (gradient hair, e.g. fire red into gold).
 */
export interface HairTone {
  base: string;
  light: string;
  dark: string;
  line: string;
  sheen: string;
  tip?: string;
}

/** A hair tone from its base colour (override any part: e.g. a blue sheen for black hair). */
export function hairTone(base: string, o: Partial<Omit<HairTone, 'base'>> = {}): HairTone {
  return {
    base,
    light: o.light ?? tint(base, 0.3),
    dark: o.dark ?? tint(base, -0.45),
    line: o.line ?? tint(base, -0.7),
    sheen: o.sheen ?? tint(base, 0.62),
    ...(o.tip ? { tip: o.tip } : {}),
  };
}

/**
 * One tapered lock of hair: rooted at (x, y), leaving at angle `ang` (radians; π/2 straight down),
 * `len` long and `w` wide at the root. `curve` turns it along its length (+ clockwise on screen),
 * `flick` turns the tip, `sway` is its idle sway at the tip (radians) with phase `ph`; `taper` > 1
 * thins it sooner; `sheen` the span (0 … 1 along it) of its highlight streak, or null for none.
 */
export interface Lock {
  x: number;
  y: number;
  ang: number;
  len: number;
  w: number;
  curve?: number;
  flick?: number;
  sway?: number;
  ph?: number;
  taper?: number;
  sheen?: readonly [number, number] | null;
}

const LN = 6;

/** Centre line, normals and half widths of a lock this frame (sway included). */
interface LockGeo {
  c: number[];
  n: number[];
  h: number[];
  l: Lock;
}

function lockGeo(l: Lock, T: number): LockGeo {
  const c: number[] = [];
  const n: number[] = [];
  const h: number[] = [];
  const sw = T && l.sway ? l.sway * Math.sin(T * (1.5 + 0.11 * (l.ph ?? 0)) + (l.ph ?? 0)) : 0;
  let x = l.x;
  let y = l.y;
  const step = l.len / LN;
  const tp = l.taper ?? 1;
  for (let i = 0; i <= LN; i++) {
    const s = i / LN;
    const a = l.ang + (l.curve ?? 0) * s + (l.flick ?? 0) * s * s * s + sw * s * s;
    c.push(x, y);
    n.push(-Math.sin(a), Math.cos(a));
    h.push(0.5 * l.w * Math.pow(Math.max(0, 1 - s * s), tp) * (1 + 0.22 * Math.sin(Math.PI * s)));
    const a2 = a + ((l.curve ?? 0) + 3 * (l.flick ?? 0) * s * s + 2 * sw * s) / (2 * LN);
    x += Math.cos(a2) * step;
    y += Math.sin(a2) * step;
  }
  return { c, n, h, l };
}

/** Appends the lock outline of `q` scaled to `wk` of its width and nudged `off` (× half width) along its normal. */
function lockOutline(g: G, q: LockGeo, wk = 1, off = 0, s0 = 0, s1 = 1): void {
  const { c, n, h } = q;
  const i0 = Math.round(s0 * LN);
  const i1 = Math.round(s1 * LN);
  const px = (i: number, sd: number): number => c[i * 2]! + n[i * 2]! * h[i]! * (off + sd * wk);
  const py = (i: number, sd: number): number => c[i * 2 + 1]! + n[i * 2 + 1]! * h[i]! * (off + sd * wk);
  g.moveTo(px(i0, -1), py(i0, -1));
  g.lineTo(px(i0, 1), py(i0, 1));
  for (let i = i0 + 1; i < i1; i++)
    g.quadraticCurveTo(px(i, 1), py(i, 1), (px(i, 1) + px(i + 1, 1)) / 2, (py(i, 1) + py(i + 1, 1)) / 2);
  g.lineTo(px(i1, 1), py(i1, 1));
  g.lineTo(px(i1, -1), py(i1, -1));
  for (let i = i1 - 1; i > i0; i--)
    g.quadraticCurveTo(
      px(i, -1),
      py(i, -1),
      (px(i, -1) + px(i - 1, -1)) / 2,
      (py(i, -1) + py(i - 1, -1)) / 2,
    );
  g.lineTo(px(i0, -1), py(i0, -1));
  g.closePath();
}

/** A lock's centre, unit normal and half width at `s` (0 root … 1 tip), between its samples. */
function lockAt(q: LockGeo, s: number): [number, number, number, number, number] {
  const f = clamp(s, 0, 1) * LN;
  const i = Math.min(LN - 1, Math.floor(f));
  const u = f - i;
  const L = (a: number[], j: number, st: number, o: number): number =>
    a[j * st + o]! * (1 - u) + a[(j + 1) * st + o]! * u;
  return [L(q.c, i, 2, 0), L(q.c, i, 2, 1), L(q.n, i, 2, 0), L(q.n, i, 2, 1), L(q.h, i, 1, 0)];
}

/** Appends a streak inside lock `q` from `s0` to `s1`: pointed at both ends, `wk` of the half width, nudged `off`. */
function streakPath(g: G, q: LockGeo, s0: number, s1: number, off: number, wk: number): void {
  const m = 4;
  const pts: number[] = [];
  for (let i = 0; i <= m; i++) {
    const [x, y, nx, ny, h] = lockAt(q, s0 + ((s1 - s0) * i) / m);
    const w = h * wk * Math.sin((i / m) * Math.PI);
    pts.push(x + nx * h * off, y + ny * h * off, nx * w, ny * w);
  }
  g.moveTo(pts[0]!, pts[1]!);
  for (let i = 1; i <= m; i++) g.lineTo(pts[i * 4]! + pts[i * 4 + 2]!, pts[i * 4 + 1]! + pts[i * 4 + 3]!);
  for (let i = m - 1; i > 0; i--) g.lineTo(pts[i * 4]! - pts[i * 4 + 2]!, pts[i * 4 + 1]! - pts[i * 4 + 3]!);
  g.closePath();
}

/** Appends lock `q`'s outline grown by `m` on both sides and past the tip (not at the root). */
function fatOutline(g: G, q: LockGeo, m: number): void {
  const { c, n, h } = q;
  const off = (i: number): number => h[i]! + m * clamp((i / LN - 0.04) / 0.18, 0, 1);
  const px = (i: number, sd: number): number => c[i * 2]! + n[i * 2]! * off(i) * sd;
  const py = (i: number, sd: number): number => c[i * 2 + 1]! + n[i * 2 + 1]! * off(i) * sd;
  g.moveTo(px(0, -1), py(0, -1));
  g.lineTo(px(0, 1), py(0, 1));
  for (let i = 1; i < LN; i++)
    g.quadraticCurveTo(px(i, 1), py(i, 1), (px(i, 1) + px(i + 1, 1)) / 2, (py(i, 1) + py(i + 1, 1)) / 2);
  // past the tip along its direction (the normal turned back a quarter)
  g.lineTo(c[LN * 2]! + n[LN * 2 + 1]! * m * 1.3, c[LN * 2 + 1]! - n[LN * 2]! * m * 1.3);
  for (let i = LN - 1; i > 0; i--)
    g.quadraticCurveTo(
      px(i, -1),
      py(i, -1),
      (px(i, -1) + px(i - 1, -1)) / 2,
      (py(i, -1) + py(i - 1, -1)) / 2,
    );
  g.lineTo(px(0, -1), py(0, -1));
  g.closePath();
}

/** Appends the outlines of `locks` (this frame's sway) to the current path: for clips and shadows. */
export function locksPath(g: G, locks: readonly Lock[]): void {
  const T = bustTime();
  for (const l of locks) lockOutline(g, lockGeo(l, T));
}

/** How `paintLocks` paints a mass of locks. */
export interface HairPaint {
  tone: HairTone;
  /** The fill gradient's vertical span; defaults to the locks' own extent. */
  y0?: number;
  y1?: number;
  /** Silhouette weight (default `LW.sil`). */
  line?: number;
  /** Per-lock core shadow strength along the shadow edge (0 … 1, default 0.4). */
  shadow?: number;
  /** Sheen streak strength (0 … 1, default 0.8); each lock's span comes from `Lock.sheen`. */
  sheen?: number;
  /** Fine strand lines inside the locks (default true). */
  strands?: boolean;
  /** Clump separation lines down one edge of each lock, 0 … 1 (default 0.42). */
  sep?: number;
  /** Rim light (in the backdrop's colour) on the mass, 0 … 1 (default 0). */
  rim?: number;
  /** Paint the angel ring across the mass, round this head (a fringe, a cap of locks). */
  ring?: HeadRig;
  /** The ring's strength (default 1) and radius in skull radii (default 0.74). */
  ringA?: number;
  ringR?: number;
}

/**
 * A mass of locks, painted as one: a clean silhouette line, one gradient fill (light → base → dark,
 * or base → `tip`), a core shadow down each lock, sheen streaks, fine strand lines and an optional
 * rim light. A few draw calls whatever the lock count; paint separate masses for clear layers
 * (back hair, fringe, side locks). All locks wind the same way, so they merge cleanly.
 */
export function paintLocks(g: G, locks: readonly Lock[], o: HairPaint): void {
  if (!locks.length) return;
  const T = bustTime();
  const geo = locks.map((l) => lockGeo(l, T));
  let top = Infinity;
  let bot = -Infinity;
  for (const q of geo)
    for (let i = 0; i <= LN; i++) {
      const y = q.c[i * 2 + 1]!;
      if (y < top) top = y;
      if (y > bot) bot = y;
    }
  const y0 = o.y0 ?? top;
  const y1 = o.y1 ?? bot;
  const tn = o.tone;
  // the silhouette: every lock fattened by the line weight (none at the root ends, which hide
  // under other hair) in the line colour, then the locks themselves on top: no stroking
  const lw = o.line ?? LW.sil;
  g.beginPath();
  for (const q of geo) fatOutline(g, q, lw);
  g.fillStyle = tn.line;
  g.fill();
  g.beginPath();
  for (const q of geo) lockOutline(g, q);
  g.fillStyle = lin(
    g,
    0,
    y0,
    0,
    y1,
    tn.tip
      ? [
          [0, tn.base],
          [0.2, tn.light],
          [0.46, tn.base],
          [0.74, mix(tn.base, tn.dark, 0.45)],
          [1, tn.tip],
        ]
      : [
          [0, tn.base],
          [0.2, tn.light],
          [0.5, tn.base],
          [1, tn.dark],
        ],
  );
  g.fill();
  // core shadows down the shadow edge of each lock
  const sh = o.shadow ?? 0.4;
  if (sh > 0) {
    g.beginPath();
    for (const q of geo) lockOutline(g, q, 0.34, -0.62, 0.12, 1);
    g.globalAlpha = sh;
    g.fillStyle = tn.dark;
    g.fill();
    g.globalAlpha = 1;
  }
  // sheen streaks: tapered at both ends, lined up into a band across the mass
  const sn = o.sheen ?? 0.8;
  if (sn > 0) {
    g.beginPath();
    for (const q of geo) {
      const sp = q.l.sheen === undefined ? ([0.12, 0.42] as const) : q.l.sheen;
      if (sp) streakPath(g, q, sp[0], sp[1], 0.2, 0.34);
    }
    g.globalAlpha = sn;
    g.fillStyle = tn.sheen;
    g.fill();
    g.globalAlpha = 1;
  }
  if (o.strands !== false) {
    g.beginPath();
    for (const q of geo) {
      for (let i = 0; i <= 5; i++) {
        const [x, y, nx, ny, h] = lockAt(q, 0.4 + i * 0.1);
        if (i === 0) g.moveTo(x + nx * h * 0.3, y + ny * h * 0.3);
        else g.lineTo(x + nx * h * 0.3, y + ny * h * 0.3);
      }
    }
    g.strokeStyle = tn.line;
    g.globalAlpha = 0.22;
    g.lineWidth = LW.fine;
    g.stroke();
    g.globalAlpha = 1;
  }
  // clump separation: a line down one edge of each lock, fading out before the root
  const sep = o.sep ?? 0.42;
  if (sep > 0) {
    g.beginPath();
    for (const q of geo) {
      for (let i = 0; i <= 6; i++) {
        const [x, y, nx, ny, h] = lockAt(q, 0.42 + i * 0.09);
        if (i === 0) g.moveTo(x + nx * h * 0.92, y + ny * h * 0.92);
        else g.lineTo(x + nx * h * 0.92, y + ny * h * 0.92);
      }
    }
    g.strokeStyle = tn.line;
    g.globalAlpha = sep;
    g.lineWidth = LW.fine * 1.15;
    g.stroke();
    g.globalAlpha = 1;
  }
  // the angel ring: on each lock, a band of sheen where it crosses a circle round the crown
  if (o.ring) {
    const rg = o.ring;
    const cx = rg.x - rg.r * 0.06;
    const cy = rg.y + rg.r * 0.02;
    const R0 = rg.r * (o.ringR ?? 0.74);
    g.beginPath();
    geo.forEach((q, k) => {
      let prev = Math.hypot(q.c[0]! - cx, q.c[1]! - cy) - R0;
      for (let i = 1; i <= LN; i++) {
        const d = Math.hypot(q.c[i * 2]! - cx, q.c[i * 2 + 1]! - cy) - R0;
        if (prev < 0 !== d < 0) {
          const sAt = (i - 1 + prev / (prev - d)) / LN;
          streakPath(g, q, Math.max(0, sAt - 0.1), Math.min(1, sAt + (k % 2 ? 0.05 : 0.1)), 0.05, 0.92);
          break;
        }
        prev = d;
      }
    });
    g.globalAlpha = 0.8 * (o.ringA ?? 1);
    g.fillStyle = tn.sheen;
    g.fill();
    g.globalAlpha = 1;
  }
  // rim light: a sliver of the backdrop's light down the lit edge of each lock
  if (o.rim) {
    g.beginPath();
    for (const q of geo) streakPath(g, q, 0.12, 0.97, -0.74, 0.24);
    g.globalAlpha = o.rim;
    g.fillStyle = bustRim();
    g.fill();
    g.globalAlpha = 1;
  }
}

/** Layout of a fringe (bangs): see `fringeLocks`. Sizes are in units of the skull radius. */
export interface FringeOpts {
  /** Number of locks (default 7). */
  n?: number;
  /** Where the parting sits, −1 … 1 across the forehead (default 0). */
  part?: number;
  /** Sweep the tips toward the viewer's right (+) or left (−), radians (default 0). */
  sweep?: number;
  /** How far down the tips reach, below the skull centre (default −0.2: the brows, over big eyes). */
  reach?: number;
  /** Extra reach at the sides (default 0.55). */
  sideReach?: number;
  /** Lock width (default 0.42). */
  w?: number;
  /** Half span across the forehead (default 0.95). */
  spread?: number;
  /** Length variation and its seed. */
  jag?: number;
  seed?: number;
  /** Idle sway (default 0.05). */
  sway?: number;
  /** Thin, longer strands between the clumps (default 2). */
  strands?: number;
}

/**
 * Fringe locks: rooted along the top of the skull and falling over the forehead, fanning out from
 * the parting, a little longer at the sides, every other lock a touch shorter (jagged anime bangs).
 */
export function fringeLocks(rig: HeadRig, o: FringeOpts = {}): Lock[] {
  const { x, y, r } = rig;
  const n = o.n ?? 7;
  const part = o.part ?? 0;
  const sweep = o.sweep ?? 0;
  const spread = o.spread ?? 0.95;
  const reach = o.reach ?? -0.2;
  const side = o.sideReach ?? 0.55;
  const w = (o.w ?? 0.42) * r;
  const jag = o.jag ?? 0.12;
  const rr = rnd(o.seed ?? 7);
  const out: Lock[] = [];
  const make = (u: number, ww: number, extra: number, ph: number): Lock => {
    const rel = u - part;
    // roots near the crown, spread less than the tips
    const rx = x + part * r * 0.3 + rel * r * 0.42;
    const ry = y - r * (0.97 - 0.14 * rel * rel);
    const tipX = x + u * spread * r + sweep * r * 0.35;
    const tipY = y + r * (reach + side * u * u + extra);
    const dx = tipX - rx;
    const dy = tipY - ry;
    // the tips curl in toward the face (and with the sweep)
    const curve = 0.4 * u + sweep * 0.6;
    return {
      x: rx,
      y: ry,
      ang: Math.atan2(dy, dx) - curve * 0.5,
      len: Math.hypot(dx, dy) * 1.03,
      w: ww * (1 - 0.15 * Math.abs(u)),
      curve,
      flick: 0.2 * u + sweep * 0.3,
      sway: o.sway ?? 0.05,
      ph,
      taper: 1.15,
      sheen: null,
    };
  };
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
    out.push(
      make(u, w * (0.85 + rr() * 0.35), (i % 2 ? -jag : jag * 0.4) + (rr() - 0.5) * jag * 0.6, i * 1.3),
    );
  }
  // thin strands between the clumps, a little longer
  for (let i = 0; i < (o.strands ?? 2); i++) {
    const u = ((i + 0.5) / (o.strands ?? 2)) * 1.6 - 0.8 + (rr() - 0.5) * 0.2;
    out.push(make(u, w * 0.38, jag * 1.4 + rr() * jag, 7 + i));
  }
  return out;
}

/**
 * Side locks framing the face from the temples, `len` long (skull radii, default 1.5), `n` per side
 * (default 2), `w` wide (default 0.36), curving in under the jaw and out over the chest by `curl`.
 */
export function sideLocks(
  rig: HeadRig,
  o: { len?: number; n?: number; w?: number; curl?: number; sway?: number; sides?: readonly (-1 | 1)[] } = {},
): Lock[] {
  const { x, y, r } = rig;
  const out: Lock[] = [];
  const n = o.n ?? 2;
  for (const sd of o.sides ?? ([-1, 1] as const)) {
    for (let i = 0; i < n; i++) {
      const curl = (o.curl ?? 0.35) * (1 - i * 0.25);
      out.push({
        x: x + sd * r * (0.94 + i * 0.08),
        y: y - r * (0.5 - i * 0.12),
        ang: Math.PI / 2 - sd * (0.18 + i * 0.1),
        len: r * (o.len ?? 1.5) * (1 - i * 0.12),
        w: r * (o.w ?? 0.36) * (1 - i * 0.15),
        curve: sd * curl,
        flick: -sd * curl * 1.4,
        sway: o.sway ?? 0.09,
        ph: (sd + 2) * 1.7 + i,
        taper: 0.9,
        sheen: [0.06, 0.24],
      });
    }
  }
  return out;
}

/**
 * Long flowing hair behind the head and shoulders: `n` locks (default 9) leaving the skull outward
 * and falling straight down behind the shoulders, `len` long (skull radii, default 2.6), `flare` how
 * far they bell out (default 0.4), `lift` extra spread (hair lifted by heat or wind).
 */
export function backHair(
  rig: HeadRig,
  o: { n?: number; len?: number; w?: number; flare?: number; sway?: number; lift?: number } = {},
): Lock[] {
  const { x, y, r } = rig;
  const n = o.n ?? 9;
  const out: Lock[] = [];
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    const th = -Math.PI / 2 + u * 1.25;
    const out0 = 0.75 + (o.flare ?? 0.4) * 0.5 + (o.lift ?? 0);
    out.push({
      x: x + Math.cos(th) * r * 0.82,
      y: y + Math.sin(th) * r * 0.82 + r * 0.1,
      ang: Math.PI / 2 - u * out0,
      len: r * (o.len ?? 2.6) * (0.86 + 0.14 * (1 - Math.abs(u))),
      w: r * (o.w ?? 0.85),
      curve: u * (out0 + 0.1),
      flick: -u * 0.3,
      sway: o.sway ?? 0.06,
      ph: i * 0.9,
      taper: 0.8,
      sheen: [0.04, 0.18],
    });
  }
  return out;
}

/**
 * Short spiky hair: `n` spikes (default 9) radiating from the skull over the top, `len` long beyond
 * the skull (radii, default 0.65), `w` wide (default 0.5), lifted by `up` (0 … 1).
 */
export function spikyLocks(
  rig: HeadRig,
  o: { n?: number; len?: number; w?: number; up?: number; spread?: number; seed?: number } = {},
): Lock[] {
  const { x, y, r } = rig;
  const n = o.n ?? 9;
  const spread = o.spread ?? 1.35;
  const rr = rnd(o.seed ?? 11);
  const out: Lock[] = [];
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    const th = -Math.PI / 2 + u * spread;
    const lift = (o.up ?? 0.4) * (1 - Math.abs(u));
    out.push({
      x: x + Math.cos(th) * r * 0.35,
      y: y + Math.sin(th) * r * 0.35,
      ang: th - u * 0.25 * (1 - lift),
      len: r * (0.65 + (o.len ?? 0.65) * (0.8 + rr() * 0.4)),
      w: r * (o.w ?? 0.5),
      curve: u * 0.35,
      flick: u * 0.25,
      sway: 0.03,
      ph: i,
      taper: 1.3,
      sheen: [0.3, 0.6],
    });
  }
  return out;
}

/**
 * The cap of hair over the skull (the volume the fringe hangs from): a dome a little larger than
 * the skull, `vol` its extra size (default 0.1), down to `low` below the centre at the sides.
 */
export function capPath(g: G, rig: HeadRig, vol = 0.1, low = 0.2): void {
  const { x, y, r } = rig;
  const R = r * (1 + vol);
  g.beginPath();
  g.moveTo(x - R * 1.0, y + r * low);
  g.bezierCurveTo(x - R * 1.08, y - R * 0.55, x - R * 0.6, y - R * 1.05, x, y - R * 1.04);
  g.bezierCurveTo(x + R * 0.6, y - R * 1.05, x + R * 1.08, y - R * 0.55, x + R * 1.0, y + r * low);
  g.lineTo(x + r * 0.7, y - r * 0.2);
  g.quadraticCurveTo(x, y - r * 0.5, x - r * 0.7, y - r * 0.2);
  g.closePath();
}

/**
 * The cap filled with the hair gradient, its line, and the angel ring (see `angelRing`). `focus`
 * draws strands combed from the hairline toward that point (hair pulled back into a topknot, a bun
 * or a ponytail).
 */
export function hairCap(
  g: G,
  rig: HeadRig,
  tn: HairTone,
  o: { vol?: number; low?: number; ring?: number; focus?: Pt } = {},
): void {
  const { x, y, r } = rig;
  capPath(g, rig, o.vol, o.low);
  g.fillStyle = lin(g, 0, y - r * 1.1, 0, y + r * 0.3, [
    [0, tn.light],
    [0.5, tn.base],
    [1, tn.dark],
  ]);
  g.fill();
  g.strokeStyle = tn.line;
  g.lineWidth = LW.sil;
  g.lineJoin = 'round';
  g.stroke();
  if (o.focus) {
    const [fx, fy] = o.focus;
    g.save();
    capPath(g, rig, o.vol, o.low);
    g.clip();
    g.beginPath();
    for (let i = 0; i <= 12; i++) {
      const u = (i / 12) * 2 - 1;
      const sx = x + u * r * 1.05;
      const sy = y - r * (0.25 + 0.3 * (1 - u * u));
      g.moveTo(sx, sy);
      g.quadraticCurveTo(
        sx * 0.55 + fx * 0.45 + u * r * 0.15,
        sy * 0.4 + fy * 0.6,
        fx + u * r * 0.08,
        fy + r * 0.06,
      );
    }
    g.strokeStyle = tn.line;
    g.globalAlpha = 0.45;
    g.lineWidth = LW.fine;
    g.stroke();
    g.restore();
  }
  if ((o.ring ?? 1) > 0) angelRing(g, rig, tn, () => capPath(g, rig, o.vol, o.low), o.ring ?? 1);
}

/**
 * The anime "angel ring": a band of sheen arcing over the crown with a jagged lower edge, clipped to
 * `clip` (a path builder: the cap, or a lock mass via `locksPath`). `a` its strength, `rr` its
 * radius in skull radii round the skull centre (default 0.74).
 */
export function angelRing(g: G, rig: HeadRig, tn: HairTone, clip: () => void, a = 1, rr = 0.74): void {
  const { x, y, r } = rig;
  g.save();
  clip();
  g.clip();
  const cx = x - r * 0.06;
  const cy = y + r * 0.02;
  const R0 = r * rr;
  const n = 18;
  const A0 = Math.PI * 1.08;
  const A1 = Math.PI * 1.9;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const an = A0 + ((A1 - A0) * i) / n;
    const px = cx + Math.cos(an) * (R0 + r * 0.05);
    const py = cy + Math.sin(an) * (R0 + r * 0.05);
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  for (let i = n; i >= 0; i--) {
    const an = A0 + ((A1 - A0) * i) / n;
    const fade = Math.sin((i / n) * Math.PI);
    const rr2 = R0 - r * (i % 2 ? 0.2 : 0.07) * (0.4 + 0.6 * fade);
    g.lineTo(cx + Math.cos(an) * rr2, cy + Math.sin(an) * rr2);
  }
  g.closePath();
  g.globalAlpha = 0.8 * a;
  g.fillStyle = tn.sheen;
  g.fill();
  g.restore();
}

/**
 * A topknot at (x, y) on the crown: a gathered bundle, a `tie` cord (or band) round it, and a tuft
 * of tapered locks splaying out of it, `size` its scale (default 1), leaning `ang` (default 0).
 */
export function topknot(
  g: G,
  x: number,
  y: number,
  tn: HairTone,
  o: { size?: number; tie?: string; ang?: number; sway?: number } = {},
): void {
  const s = o.size ?? 1;
  const T = bustTime();
  g.save();
  g.translate(x, y);
  g.rotate((o.ang ?? 0) + (T ? 0.04 * wave(1.6, 0.4) : 0));
  const tuft: Lock[] = [];
  for (let i = 0; i < 5; i++) {
    const u = i / 4 - 0.5;
    tuft.push({
      x: u * 2.2 * s,
      y: -6 * s,
      ang: -Math.PI / 2 + u * 2.4,
      len: (7.5 - Math.abs(u) * 3) * s,
      w: 3.4 * s,
      curve: u * 0.6,
      flick: u * 0.5,
      sway: o.sway ?? 0.1,
      ph: i * 1.1,
      taper: 1.2,
      sheen: [0.15, 0.45],
    });
  }
  paintLocks(g, tuft, { tone: tn, line: LW.inner + 0.2 });
  // the gathered bundle
  g.beginPath();
  g.moveTo(-4.6 * s, 1.5 * s);
  g.quadraticCurveTo(-4 * s, -3 * s, -2.6 * s, -6.2 * s);
  g.lineTo(2.6 * s, -6.2 * s);
  g.quadraticCurveTo(4 * s, -3 * s, 4.6 * s, 1.5 * s);
  g.closePath();
  g.fillStyle = lin(g, -4 * s, 0, 4 * s, 0, [
    [0, tn.light],
    [0.45, tn.base],
    [1, tn.dark],
  ]);
  g.fill();
  g.strokeStyle = tn.line;
  g.lineWidth = LW.inner + 0.2;
  g.stroke();
  g.beginPath();
  g.moveTo(-1.6 * s, 0);
  g.quadraticCurveTo(-1.2 * s, -3 * s, -0.8 * s, -5.6 * s);
  g.strokeStyle = tn.sheen;
  g.globalAlpha = 0.6;
  g.lineWidth = 0.9 * s;
  g.stroke();
  g.globalAlpha = 1;
  if (o.tie) {
    g.beginPath();
    g.rect(-3.4 * s, -5.6 * s, 6.8 * s, 2.6 * s);
    g.fillStyle = lin(g, 0, -5.6 * s, 0, -3 * s, [
      [0, tint(o.tie, 0.35)],
      [0.5, o.tie],
      [1, tint(o.tie, -0.45)],
    ]);
    g.fill();
    g.strokeStyle = tint(o.tie, -0.7);
    g.lineWidth = LW.inner;
    g.stroke();
  }
  g.restore();
}

/**
 * A bun of radius `r` at (x, y): a ball of hair with swirling strands, sheen and an optional `band`
 * wrapped round its base and a `pin` through it.
 */
export function bun(
  g: G,
  x: number,
  y: number,
  r: number,
  tn: HairTone,
  o: { band?: string; pin?: string } = {},
): void {
  ellipse(g, x, y, r, r * 0.92);
  g.fillStyle = rad(
    g,
    x,
    y,
    r * 1.2,
    [
      [0, tn.light],
      [0.5, tn.base],
      [1, tn.dark],
    ],
    x - r * 0.4,
    y - r * 0.45,
    0,
  );
  g.fill();
  g.strokeStyle = tn.line;
  g.lineWidth = LW.sil;
  g.stroke();
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const rr = r * (0.3 + i * 0.18);
    g.moveTo(x + Math.cos(i * 1.4) * rr, y + Math.sin(i * 1.4) * rr * 0.92);
    g.arc(x, y, rr, i * 1.4, i * 1.4 + 2.4);
  }
  g.strokeStyle = tn.line;
  g.globalAlpha = 0.45;
  g.lineWidth = LW.fine;
  g.stroke();
  g.globalAlpha = 0.7;
  g.beginPath();
  g.arc(x, y, r * 0.68, Math.PI * 1.1, Math.PI * 1.55);
  g.strokeStyle = tn.sheen;
  g.lineWidth = r * 0.22;
  g.lineCap = 'round';
  g.stroke();
  g.globalAlpha = 1;
  if (o.pin) {
    g.beginPath();
    g.moveTo(x - r * 1.5, y + r * 0.6);
    g.lineTo(x + r * 1.4, y - r * 0.7);
    g.strokeStyle = tint(o.pin, -0.6);
    g.lineWidth = 1.8;
    g.stroke();
    g.strokeStyle = o.pin;
    g.lineWidth = 1;
    g.stroke();
    gem(g, x + r * 1.45, y - r * 0.72, 1.3, o.pin, { setting: null, glow: 0 });
  }
  if (o.band) {
    g.beginPath();
    g.ellipse(x, y + r * 0.62, r * 0.82, r * 0.3, 0, 0.1, Math.PI - 0.1);
    g.strokeStyle = tint(o.band, -0.6);
    g.lineWidth = 2.6;
    g.stroke();
    g.strokeStyle = o.band;
    g.lineWidth = 1.6;
    g.stroke();
  }
}

/**
 * Beard locks from ear to ear along the jaw, hanging down: `len` how far below the chin (radii,
 * default 0.6), `point` how much longer the middle is (default 0.5), `w` lock width (default 0.42),
 * `n` locks (default 9). Paint them over the face (after `paintHead`), then the moustache.
 */
export function beardLocks(
  rig: HeadRig,
  o: { len?: number; point?: number; w?: number; n?: number; sway?: number } = {},
): Lock[] {
  const { x, y, r } = rig;
  const m = faceMarks(rig);
  const n = o.n ?? 9;
  const out: Lock[] = [];
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    const au = Math.abs(u);
    const rx = m.chin[0] + u * r * 0.92;
    const ry = y + r * (0.3 + 0.62 * (1 - au * au)) + (au > 0.85 ? -r * 0.15 : 0);
    out.push({
      x: rx,
      y: ry,
      ang: Math.PI / 2 - u * 0.5,
      len: r * ((o.len ?? 0.6) + (o.point ?? 0.5) * (1 - au) + 0.35 * (1 - au * 0.5)),
      w: r * (o.w ?? 0.42),
      curve: u * 0.5,
      flick: -u * 0.35,
      sway: o.sway ?? 0.03,
      ph: i * 0.7,
      taper: 0.9,
      sheen: [0.1, 0.3],
    });
  }
  // the middle lock last, over the others
  return out.sort((a, b) => Math.abs(b.x - x) - Math.abs(a.x - x));
}

/**
 * A moustache under the nose: `style` handlebar (tips curl up), walrus (droops over the mouth) or
 * thin; `w` thickness (radii, default 0.32), `len` (default 0.62).
 */
export function moustacheLocks(
  rig: HeadRig,
  o: { style?: 'handlebar' | 'walrus' | 'thin'; w?: number; len?: number; sway?: number } = {},
): Lock[] {
  const m = faceMarks(rig);
  const r = rig.r;
  const style = o.style ?? 'handlebar';
  const [nx, ny] = m.nose;
  const my = (ny + m.mouth[1]) / 2 - 0.05 * r;
  const w = r * (o.w ?? (style === 'thin' ? 0.16 : 0.32));
  const len = r * (o.len ?? 0.62);
  const out: Lock[] = [];
  for (const sd of [-1, 1] as const) {
    const base = sd > 0 ? 0 : Math.PI;
    const turn = style === 'handlebar' ? -1.9 : style === 'walrus' ? 1.1 : 0.4;
    out.push({
      x: nx - sd * 0.12 * r,
      y: my,
      ang: base + sd * (style === 'walrus' ? 0.5 : 0.25),
      len: len * (style === 'handlebar' ? 1.25 : 1),
      w,
      curve: sd * (style === 'walrus' ? 0.4 : 0.15),
      flick: sd * turn,
      sway: o.sway ?? 0.05,
      ph: sd + 3,
      taper: 0.8,
      sheen: [0.1, 0.4],
    });
  }
  return out;
}

/**
 * A cloth tail (headband tails, sashes, scarf ends) streaming from (x, y) along `ang`, `len` long and
 * `w` wide, curling by `curl` and fluttering with `flutter` (phase `ph`; still at t = 0), with a
 * forked tip, a fold line and an optional gold `edge`. Shaded from its root (dark) to its tip.
 */
export function ribbon(
  g: G,
  x: number,
  y: number,
  ang: number,
  len: number,
  w: number,
  col: string,
  o: { ph?: number; curl?: number; flutter?: number; edge?: Metal | null } = {},
): void {
  const T = bustTime();
  const ph = o.ph ?? 0;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const n = 12;
  const L: number[] = [];
  const R: number[] = [];
  const C: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const off = (o.curl ?? 0) * s * s + (T ? (o.flutter ?? 3) * s * Math.sin(T * 7 + ph - s * 4.6) : 0);
    const px = x + ca * len * s - sa * off;
    const py = y + sa * len * s + ca * off;
    const hw = (w / 2) * (0.6 + 0.4 * Math.abs(Math.cos(s * 2.3 - T * 5 + ph)));
    C.push(px, py);
    L.push(px - sa * hw, py + ca * hw);
    R.push(px + sa * hw, py - ca * hw);
  }
  const tx = C[n * 2]!;
  const ty = C[n * 2 + 1]!;
  const dx = tx - C[(n - 1) * 2]!;
  const dy = ty - C[(n - 1) * 2 + 1]!;
  const dl = Math.hypot(dx, dy) || 1;
  const path = (): void => {
    g.beginPath();
    g.moveTo(L[0]!, L[1]!);
    for (let i = 1; i <= n; i++) g.lineTo(L[i * 2]!, L[i * 2 + 1]!);
    g.lineTo(tx - (dx / dl) * w * 0.8, ty - (dy / dl) * w * 0.8);
    for (let i = n; i >= 0; i--) g.lineTo(R[i * 2]!, R[i * 2 + 1]!);
    g.closePath();
  };
  path();
  g.fillStyle = lin(g, x, y, tx, ty, [
    [0, tint(col, -0.45)],
    [0.4, col],
    [1, tint(col, 0.18)],
  ]);
  g.fill();
  g.strokeStyle = tint(col, -0.72);
  g.lineWidth = LW.inner;
  g.lineJoin = 'round';
  g.stroke();
  g.beginPath();
  for (let i = 1; i < n - 1; i++) {
    if (i === 1) g.moveTo(C[i * 2]!, C[i * 2 + 1]!);
    else g.lineTo(C[i * 2]!, C[i * 2 + 1]!);
  }
  g.strokeStyle = tint(col, -0.5);
  g.globalAlpha = 0.55;
  g.lineWidth = LW.fine;
  g.stroke();
  g.globalAlpha = 1;
  if (o.edge) {
    const m = o.edge;
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      if (i === 0) g.moveTo(L[0]!, L[1]!);
      else g.lineTo(L[i * 2]!, L[i * 2 + 1]!);
    }
    g.strokeStyle = m.base;
    g.lineWidth = 0.7;
    g.stroke();
  }
}

// ------------------------------------------------------------------ shading

/** Fill `shape` clipped to `clip` with `col`: a cel shadow (or a light shape) on a form. */
export function celShade(g: G, clip: () => void, shape: () => void, col: string): void {
  g.save();
  clip();
  g.clip();
  shape();
  g.fillStyle = col;
  g.fill();
  g.restore();
}

/**
 * The shadow `locks` cast on the face: their silhouette nudged down `dy` (and right `dx`), clipped
 * to the face. Call inside `withHead`, before painting the locks.
 */
export function fringeShadow(g: G, rig: HeadRig, locks: readonly Lock[], dy = 2.4, dx = 0.8): void {
  g.save();
  facePath(g, rig);
  g.clip();
  g.translate(dx, dy * (rig.r / 17));
  g.beginPath();
  locksPath(g, locks);
  g.fillStyle = rig.skin.deep;
  g.fill();
  g.restore();
}

/** A fold in cloth from (x0, y0) to (x1, y1), bowing by `bend`, `w` wide at its middle. */
export interface Fold {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bend?: number;
  w?: number;
}

/**
 * Cloth folds: tapered creases in `dark` (one fill for all) and, if given, a thin `light` edge on the
 * lit side of each. Clip to the garment first if the folds may stray past its edge.
 */
export function folds(g: G, list: readonly Fold[], dark: string, light?: string): void {
  g.beginPath();
  for (const f of list) {
    const mx = (f.x0 + f.x1) / 2;
    const my = (f.y0 + f.y1) / 2;
    const dx = f.x1 - f.x0;
    const dy = f.y1 - f.y0;
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    const b = f.bend ?? 0;
    const w = f.w ?? 1.4;
    g.moveTo(f.x0, f.y0);
    g.quadraticCurveTo(mx + nx * (b + w), my + ny * (b + w), f.x1, f.y1);
    g.quadraticCurveTo(mx + nx * (b - w * 0.2), my + ny * (b - w * 0.2), f.x0, f.y0);
    g.closePath();
  }
  g.fillStyle = dark;
  g.fill();
  if (light) {
    g.beginPath();
    for (const f of list) {
      const mx = (f.x0 + f.x1) / 2;
      const my = (f.y0 + f.y1) / 2;
      const dx = f.x1 - f.x0;
      const dy = f.y1 - f.y0;
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l;
      const ny = dx / l;
      const b = (f.bend ?? 0) - (f.w ?? 1.4) * 0.8;
      g.moveTo(f.x0 + dx * 0.15, f.y0 + dy * 0.15);
      g.quadraticCurveTo(mx + nx * b, my + ny * b, f.x1 - dx * 0.2, f.y1 - dy * 0.2);
    }
    g.strokeStyle = light;
    g.lineWidth = 0.5;
    g.stroke();
  }
}

/** A cloth fill: lit `col` at the upper left (x0, y0) into its shadow at the lower right (x1, y1). */
export const clothFill = (
  g: G,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  col: string,
): CanvasGradient =>
  lin(g, x0, y0, x1, y1, [
    [0, tint(col, 0.22)],
    [0.45, col],
    [1, tint(col, -0.42)],
  ]);

// ------------------------------------------------------------------ body and hands

/**
 * The torso under a bust: `x` the centre, `neckY` the base of the neck, `shoulderY` the top of the
 * shoulders, `w` half the shoulder width, `turn` (−1 … 1) turns the chest (+ toward the viewer's
 * right: the left shoulder comes forward, larger and lower), `neck` half the neck's base.
 */
export interface BodyRig {
  x: number;
  neckY: number;
  shoulderY: number;
  w: number;
  turn?: number;
  neck?: number;
}

/** The torso's outline, from the bottom edge up over both shoulders (a closed path). */
export function bodyPath(g: G, b: BodyRig): void {
  const t = b.turn ?? 0;
  const wl = b.w * (1 + 0.12 * t);
  const wr = b.w * (1 - 0.12 * t);
  const nk = b.neck ?? 8;
  const yl = b.shoulderY + 1.5 * t;
  const yr = b.shoulderY - 1.5 * t;
  const x = b.x + t * 2;
  g.beginPath();
  g.moveTo(x - wl * 1.08, 104);
  g.bezierCurveTo(x - wl * 1.1, yl + 14, x - wl * 1.05, yl + 3, x - wl * 0.82, yl);
  g.bezierCurveTo(x - wl * 0.6, yl - 2.5, x - nk * 1.6, b.neckY + 1, x - nk, b.neckY);
  g.lineTo(x + nk, b.neckY);
  g.bezierCurveTo(x + nk * 1.6, b.neckY + 1, x + wr * 0.6, yr - 2.5, x + wr * 0.82, yr);
  g.bezierCurveTo(x + wr * 1.05, yr + 3, x + wr * 1.1, yr + 14, x + wr * 1.08, 104);
  g.closePath();
}

/** A finger (or thumb): a round-capped capsule along a curve, inked, from (x0, y0) bending through (cx, cy) to (x1, y1). */
function digit(
  g: G,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  w: number,
  skin: SkinTone,
  line: number,
): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo(cx, cy, x1, y1);
  g.lineCap = 'round';
  g.strokeStyle = skin.line;
  g.lineWidth = w + line * 2;
  g.stroke();
  g.strokeStyle = skin.base;
  g.lineWidth = w;
  g.stroke();
}

/**
 * An open hand, palm toward the viewer, fingers spread (casting, catching a flame, halting): the
 * palm's centre at (x, y), fingers toward angle `ang` (−π/2 straight up), scale `s`, `spread` how
 * far the fingers fan (0 … 1), `thumb` the side the thumb is on (−1 the viewer's left).
 */
export function handOpen(
  g: G,
  x: number,
  y: number,
  s: number,
  ang: number,
  skin: SkinTone,
  o: { spread?: number; thumb?: -1 | 1; curl?: number } = {},
): void {
  const sp = o.spread ?? 0.6;
  const th = o.thumb ?? -1;
  const curl = o.curl ?? 0.2;
  const ln = LW.inner / s;
  g.save();
  g.translate(x, y);
  g.rotate(ang + Math.PI / 2);
  g.scale(s, s);
  // the four fingers as round-capped strokes: all the ink, then all the skin, then the creases
  const tips: number[] = [];
  for (let i = 0; i < 4; i++) {
    const u = i - 1.5;
    const bx = u * 1.75;
    const a = -Math.PI / 2 + u * 0.2 * (0.4 + sp);
    const len = [4.6, 5.8, 5.9, 5][i]!;
    tips.push(bx, Math.cos(a) * len, Math.sin(a) * len, u);
  }
  const fingers = (): void => {
    g.beginPath();
    for (let i = 0; i < 16; i += 4) {
      const [bx, dx, dy, u] = [tips[i]!, tips[i + 1]!, tips[i + 2]!, tips[i + 3]!];
      g.moveTo(bx, -1.5);
      g.quadraticCurveTo(bx + dx * 0.55 + u * curl * 0.6, -2.6 + dy * 0.55, bx + dx, -2.6 + dy);
    }
  };
  fingers();
  g.lineCap = 'round';
  g.strokeStyle = skin.line;
  g.lineWidth = 1.9 + ln * 2;
  g.stroke();
  g.strokeStyle = skin.base;
  g.lineWidth = 1.9;
  g.stroke();
  g.beginPath();
  for (let i = 0; i < 16; i += 4) {
    const [bx, dx, dy] = [tips[i]!, tips[i + 1]!, tips[i + 2]!];
    g.moveTo(bx + dx * 0.62 - 0.5, -2.6 + dy * 0.62);
    g.lineTo(bx + dx * 0.62 + 0.5, -2.6 + dy * 0.62);
  }
  g.strokeStyle = 'rgba(150,60,70,0.5)';
  g.lineWidth = 0.35;
  g.stroke();
  // the palm over the fingers' roots
  const palm = (): void => {
    g.beginPath();
    g.moveTo(-3.6, -2.4);
    g.quadraticCurveTo(0, -3.4, 3.6, -2.4);
    g.quadraticCurveTo(4.2, 1.5, 2.6, 4.4);
    g.lineTo(-2.4, 4.6);
    g.quadraticCurveTo(-4.2, 1.5, -3.6, -2.4);
    g.closePath();
  };
  palm();
  g.fillStyle = lin(g, 0, -3, 0, 5, [
    [0, skin.base],
    [1, skin.low],
  ]);
  g.fill();
  g.beginPath();
  g.moveTo(3.6, -2.2);
  g.quadraticCurveTo(4.2, 1.5, 2.6, 4.4);
  g.moveTo(-3.6, -2.2);
  g.quadraticCurveTo(-4.2, 1.5, -2.4, 4.6);
  g.strokeStyle = skin.line;
  g.lineWidth = ln;
  g.stroke();
  g.beginPath();
  g.moveTo(-2.6, -0.8);
  g.quadraticCurveTo(0, 0.4, 2.8, -1.2);
  g.moveTo(-2.4, 1.8);
  g.quadraticCurveTo(-0.6, 0.6, 0.4, -0.4);
  g.strokeStyle = 'rgba(150,60,70,0.45)';
  g.lineWidth = 0.35;
  g.stroke();
  // the thumb, out to the side
  digit(g, th * 3, 2.2, th * 5.2, 0.6, th * 5.8, -2.6, 2.2, skin, ln);
  g.restore();
}

/**
 * A fist gripping a hilt that runs along angle `ang` through (x, y): four curled fingers across the
 * grip and the thumb over them, scale `s`.
 */
export function handGrip(g: G, x: number, y: number, s: number, ang: number, skin: SkinTone): void {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  g.scale(s, s);
  // the back of the hand behind the fingers
  g.beginPath();
  g.moveTo(-4.6, -3.2);
  g.quadraticCurveTo(-5.4, 2.6, -3.4, 5.4);
  g.lineTo(3.8, 5.6);
  g.quadraticCurveTo(5.4, 2.6, 4.4, -3.4);
  g.closePath();
  g.fillStyle = lin(g, 0, -3, 0, 6, [
    [0, skin.base],
    [1, skin.low],
  ]);
  g.fill();
  g.strokeStyle = skin.line;
  g.lineWidth = LW.inner / s;
  g.stroke();
  // fingers wrapped over the grip
  for (let i = 0; i < 4; i++) {
    const fx = -3.9 + i * 2.5;
    g.beginPath();
    g.moveTo(fx - 1.1, -2.6);
    g.quadraticCurveTo(fx - 1.4, 1.6, fx - 0.6, 3.6);
    g.quadraticCurveTo(fx + 0.3, 4.4, fx + 1.2, 3.5);
    g.quadraticCurveTo(fx + 1.5, 0.6, fx + 1.2, -2.6);
    g.closePath();
    g.fillStyle = lin(g, fx - 1.2, 0, fx + 1.2, 0, [
      [0, skin.base],
      [1, skin.low],
    ]);
    g.fill();
    g.stroke();
  }
  g.beginPath();
  g.moveTo(-4.5, 1.6);
  g.lineTo(5.2, 1.4);
  g.strokeStyle = 'rgba(150,60,70,0.45)';
  g.lineWidth = 0.4 / s;
  g.stroke();
  // thumb over the top
  g.beginPath();
  g.moveTo(-3.8, -3.6);
  g.quadraticCurveTo(0, -5.8, 4.6, -4.2);
  g.quadraticCurveTo(5.8, -3.4, 4.6, -2.4);
  g.quadraticCurveTo(0.6, -2.8, -3.2, -1.6);
  g.closePath();
  g.fillStyle = skin.base;
  g.fill();
  g.strokeStyle = skin.line;
  g.lineWidth = LW.inner / s;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  ellipse(g, 0.6, -4.2, 2, 0.5, -0.1);
  g.fill();
  g.restore();
}

// ------------------------------------------------------------------ light and effects

/** An additive soft glow of radius `r` (one radial gradient). `col` at alpha ≥ 0.6, fade with `a`. */
export const glow = (g: G, x: number, y: number, r: number, col: string, a = 1): void =>
  glowAt(g, x, y, r, col, a);

/**
 * A cheap additive glow of radius `r`: two stacked discs, no gradient (small glows on gems,
 * eyes, sparks; use `glow` for big soft ones). `col` at alpha ≥ 0.6, strength `a`.
 */
export function halo(g: G, x: number, y: number, r: number, col: string, a = 1): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = col;
  for (const [k, al] of [
    [1, 0.2],
    [0.5, 0.36],
  ] as const) {
    g.globalAlpha = al * a;
    ellipse(g, x, y, r * k, r * k);
    g.fill();
  }
  g.restore();
}

/**
 * Rim light: a line `w` wide just inside the edge of the shape `path` builds, on the side away
 * from (dx, dy) (default: the right, where the backdrop's light comes from), in `col` (default the
 * backdrop's rim colour), at strength `a`. A narrower `rimLight` for detailed shapes.
 */
export function rimEdge(g: G, path: () => void, a = 0.7, w = 1.3, col?: string, dx = -0.9, dy = -0.25): void {
  g.save();
  path();
  g.clip();
  g.translate(dx, dy);
  path();
  g.globalAlpha = a;
  g.strokeStyle = col ?? bustRim();
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.stroke();
  g.restore();
}

/** A four-pointed star of light (additive), `r` its reach, turned `rot`, with a small halo. */
export function sparkle(g: G, x: number, y: number, r: number, col = '#ffffff', a = 1, rot = 0): void {
  if (r <= 0 || a <= 0) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = col;
  if (r > 2.2) {
    // a soft core, on sparkles big enough to show it
    g.globalAlpha = a * 0.35;
    ellipse(g, x, y, r * 0.42, r * 0.42);
    g.fill();
  }
  g.globalAlpha = a;
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.moveTo(0, -r);
  g.quadraticCurveTo(r * 0.09, -r * 0.09, r * 0.72, 0);
  g.quadraticCurveTo(r * 0.09, r * 0.09, 0, r);
  g.quadraticCurveTo(-r * 0.09, r * 0.09, -r * 0.72, 0);
  g.quadraticCurveTo(-r * 0.09, -r * 0.09, 0, -r);
  g.fill();
  g.restore();
}

/** Now and then (every `period` s, at `phase`) a glint flares at (x, y), up to `r`; never at t = 0. */
export function glint(
  g: G,
  x: number,
  y: number,
  r: number,
  period: number,
  phase = 0,
  col = '#ffffff',
): void {
  if (!bustTime()) return;
  const u = cyc(period, phase);
  const b = bump(u, 0, 0.16);
  if (b > 0) sparkle(g, x, y, r * b, col, b, u * 2);
}

/** Rising embers (see `embers`): an area, how many, speed and size. */
export interface EmberOpts {
  seed: number;
  n: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Rise speed (units per second, default 9; < 0 falls). */
  speed?: number;
  /** Size (default 1). */
  size?: number;
  /** Core and halo colours (alpha ≥ 0.6; recolourable). */
  core?: string;
  halo?: string;
  /** Side-to-side drift (default 2). */
  drift?: number;
}

/**
 * Embers (or motes, sparks, ash) rising through a box, flickering, wrapping round when they leave
 * it; additive. Two discs each (core and halo), no gradients, so dozens are cheap. Still at t = 0.
 */
export function embers(g: G, o: EmberOpts): void {
  const T = bustTime();
  const r = rnd(o.seed);
  const h = o.y1 - o.y0;
  // gathered into three brightness bands: two fills per band whatever the count
  const bands: number[][] = [[], [], []];
  for (let i = 0; i < o.n; i++) {
    const x0 = o.x0 + r() * (o.x1 - o.x0);
    const yr = r();
    const sz = (0.5 + r() * 0.9) * (o.size ?? 1);
    const sp = (o.speed ?? 9) * (0.6 + r() * 0.8);
    const ph = r() * TAU;
    const y = o.y0 + ((((yr * h - T * sp) % h) + h) % h);
    const x = x0 + (o.drift ?? 2) * Math.sin(T * 1.3 + ph);
    const fl = 0.65 + 0.35 * Math.sin(T * 9 + ph * 3);
    // fade in at the bottom and out at the top of the box
    const e = Math.min(1, (y - o.y0) / (h * 0.25), (o.y1 - y) / (h * 0.15)) * fl;
    if (e <= 0.08) continue;
    bands[e > 0.75 ? 2 : e > 0.45 ? 1 : 0]!.push(x, y, sz);
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  bands.forEach((b, k) => {
    if (!b.length) return;
    const a = [0.35, 0.65, 0.95][k]!;
    for (const [fs, al, rr] of [
      [o.halo ?? 'rgba(255,120,40,0.9)', 0.3 * a, 2.2],
      [o.core ?? 'rgba(255,230,160,1)', a, 0.7],
    ] as const) {
      g.beginPath();
      for (let i = 0; i < b.length; i += 3) {
        g.moveTo(b[i]! + b[i + 2]! * rr, b[i + 1]!);
        g.arc(b[i]!, b[i + 1]!, b[i + 2]! * rr, 0, TAU);
      }
      g.globalAlpha = al;
      g.fillStyle = fs;
      g.fill();
    }
  });
  g.restore();
}

/**
 * One flickering tongue of flame, base at (x, y), `s` tall-ish, leaning `lean`, phase `ph`, in
 * `cols` [tip, middle, base] (alpha ≥ 0.6). Its own gradient; still at t = 0. Additive unless
 * `add: false` (a solid tongue that keeps its colour on a bright ground or under an outfit's recolour).
 */
export function flame(
  g: G,
  x: number,
  y: number,
  s: number,
  ph: number,
  o: { lean?: number; cols?: readonly [string, string, string]; w?: number; a?: number; add?: boolean } = {},
): void {
  const T = bustTime();
  const f1 = T ? Math.sin(T * 9.3 + ph) : 0;
  const f2 = T ? Math.sin(T * 14.1 + ph * 1.7) : 0;
  const h = s * (1 + 0.12 * f1 + 0.06 * f2);
  const w = s * (o.w ?? 0.42) * (1 + 0.05 * f2);
  const lean = (o.lean ?? 0) + (T ? 0.1 * Math.sin(T * 5.1 + ph) : 0);
  const tx = x + Math.sin(lean) * h;
  const ty = y - Math.cos(lean) * h;
  const cols = o.cols ?? (['#fff6c0', '#ffae2e', '#ff4a14'] as const);
  g.save();
  if (o.add !== false) g.globalCompositeOperation = 'lighter';
  g.globalAlpha = o.a ?? 0.9;
  g.beginPath();
  g.moveTo(x - w, y);
  g.bezierCurveTo(x - w * 1.1, y - h * 0.45, tx - w * 0.5, ty + h * 0.35, tx, ty);
  g.bezierCurveTo(tx + w * 0.2, ty + h * 0.4, x + w * 1.2, y - h * 0.4, x + w, y);
  g.quadraticCurveTo(x, y + w * 0.7, x - w, y);
  g.closePath();
  g.fillStyle = lin(g, x, y, tx, ty, [
    [0, cols[2]],
    [0.45, cols[1]],
    [1, cols[0]],
  ]);
  g.fill();
  g.restore();
}

/**
 * A magic circle of radius `r` at (x, y): two rings, rune ticks and a star, turned `rot`,
 * squashed to `squash` (perspective, 1 = face on), additive, in `col` (alpha ≥ 0.6) at strength `a`.
 */
export function magicCircle(
  g: G,
  x: number,
  y: number,
  r: number,
  col: string,
  a: number,
  rot: number,
  squash = 1,
): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = a;
  g.translate(x, y);
  g.scale(1, squash);
  g.rotate(rot);
  g.strokeStyle = col;
  g.lineWidth = 0.7;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.moveTo(r * 0.8, 0);
  g.arc(0, 0, r * 0.8, 0, TAU);
  g.stroke();
  g.beginPath();
  for (let i = 0; i < 24; i++) {
    const an = (i / 24) * TAU;
    const l = i % 3 === 0 ? 0.08 : 0.04;
    g.moveTo(Math.cos(an) * r * (0.8 + 0.02), Math.sin(an) * r * (0.82 - 0.0));
    g.lineTo(Math.cos(an) * r * (0.82 + l * 1.6), Math.sin(an) * r * (0.82 + l * 1.6));
  }
  // a six-pointed star inside
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * TAU;
    const a1 = ((i + 2) / 6) * TAU;
    g.moveTo(Math.cos(a0) * r * 0.78, Math.sin(a0) * r * 0.78);
    g.lineTo(Math.cos(a1) * r * 0.78, Math.sin(a1) * r * 0.78);
  }
  g.lineWidth = 0.5;
  g.stroke();
  g.restore();
}

/**
 * A crescent slash of light round (cx, cy): radius `r`, from angle `a0` to `a1`, `w` thick at its
 * middle, additive in `col` (alpha ≥ 0.6) at strength `a`. Blade trails, wind, cyclones.
 */
export function slashArc(
  g: G,
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  w: number,
  col: string,
  a: number,
): void {
  const n = 14;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = a;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const an = a0 + (a1 - a0) * t;
    const rr = r + w * 0.5 * Math.sin(t * Math.PI);
    if (i === 0) g.moveTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr);
    else g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr);
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const an = a0 + (a1 - a0) * t;
    const rr = r - w * 0.5 * Math.sin(t * Math.PI) * 0.6;
    g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr);
  }
  g.closePath();
  g.fillStyle = col;
  g.fill();
  g.restore();
}

// ------------------------------------------------------------------ premium trims

/**
 * A gold (or other `metal`) edge along a path: a dark line, the metal and a bright highlight line,
 * `w` wide. `path` builds an open or closed path (it is traced three times).
 */
export function goldEdge(g: G, path: () => void, w = 1.4, metal: Metal = GOLD): void {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  path();
  g.strokeStyle = metal.line;
  g.lineWidth = w + 1;
  g.stroke();
  g.strokeStyle = metal.mid;
  g.lineWidth = w;
  g.stroke();
  g.save();
  g.translate(-0.15, -0.35);
  path();
  g.strokeStyle = metal.hi;
  g.lineWidth = w * 0.35;
  g.stroke();
  g.restore();
}

/**
 * A cut gem of radius `r` at (x, y) in `col`: dark under its crown and bright at the bottom, a
 * table facet (r ≥ 1.5), a highlight and a soft glow; at most five fills, no strokes. `ry` makes it oval; `setting` a gold (or given colour) bezel, null for none; `glow`
 * the glow's strength (default 0.6, 0 none; a cheap `halo`).
 */
export function gem(
  g: G,
  x: number,
  y: number,
  r: number,
  col: string,
  o: { ry?: number; setting?: Metal | null; glow?: number } = {},
): void {
  const ry = o.ry ?? r;
  const gl = o.glow ?? 0.6;
  if (gl > 0) halo(g, x, y, r * 2.6, col, gl);
  const setting = o.setting === undefined ? GOLD : o.setting;
  if (setting) {
    ellipse(g, x, y, r + 0.95, ry + 0.95);
    g.fillStyle = setting.line;
    g.fill();
    ellipse(g, x, y, r + 0.55, ry + 0.55);
    g.fillStyle =
      r >= 1.8
        ? lin(g, x - r, y - ry, x + r, y + ry, [
            [0, setting.hi],
            [0.5, setting.base],
            [1, setting.low],
          ])
        : setting.base;
    g.fill();
  }
  // the stone: dark under its crown, light pouring out of the bottom
  ellipse(g, x, y, r, ry);
  g.fillStyle = lin(g, 0, y - ry, 0, y + ry, [
    [0, tint(col, -0.65)],
    [0.45, col],
    [1, tint(col, 0.55)],
  ]);
  g.fill();
  // the table facet (on stones big enough to show it) and a highlight
  if (r >= 1.5) {
    g.beginPath();
    g.moveTo(x - r * 0.5, y - ry * 0.45);
    g.lineTo(x + r * 0.5, y - ry * 0.45);
    g.lineTo(x + r * 0.72, y + ry * 0.05);
    g.lineTo(x, y + ry * 0.62);
    g.lineTo(x - r * 0.72, y + ry * 0.05);
    g.closePath();
    g.fillStyle = tint(col, 0.2);
    g.globalAlpha = 0.7;
    g.fill();
    g.globalAlpha = 1;
  }
  g.fillStyle = '#ffffff';
  ellipse(g, x - r * 0.36, y - ry * 0.36, r * 0.3, ry * 0.18, -0.5);
  g.fill();
}

/** Embroidery along the polyline `pts`: dots, diamonds, a vine of leaves or scallops, every `step`. */
export function embroidery(
  g: G,
  pts: readonly Pt[],
  col: string,
  o: { kind?: 'dots' | 'diamonds' | 'vine' | 'scallop'; step?: number; size?: number } = {},
): void {
  const kind = o.kind ?? 'diamonds';
  const step = o.step ?? 3.2;
  const s = o.size ?? 1;
  g.beginPath();
  let carry = step * 0.5;
  let idx = 0;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1]!;
    const q = pts[i]!;
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) continue;
    const ux = dx / l;
    const uy = dy / l;
    let d = carry;
    while (d <= l) {
      const x = p[0] + ux * d;
      const y = p[1] + uy * d;
      if (kind === 'dots') {
        g.moveTo(x + 0.45 * s, y);
        g.arc(x, y, 0.45 * s, 0, TAU);
      } else if (kind === 'diamonds') {
        g.moveTo(x + ux * 0.9 * s, y + uy * 0.9 * s);
        g.lineTo(x - uy * 0.55 * s, y + ux * 0.55 * s);
        g.lineTo(x - ux * 0.9 * s, y - uy * 0.9 * s);
        g.lineTo(x + uy * 0.55 * s, y - ux * 0.55 * s);
        g.closePath();
      } else if (kind === 'vine') {
        const sd = idx % 2 ? 1 : -1;
        g.moveTo(x, y);
        g.quadraticCurveTo(
          x + (ux * 0.4 - uy * sd * 1.1) * s,
          y + (uy * 0.4 + ux * sd * 1.1) * s,
          x + (ux * 1.4 - uy * sd * 0.9) * s,
          y + (uy * 1.4 + ux * sd * 0.9) * s,
        );
        g.quadraticCurveTo(x + (ux * 1.1 - uy * sd * 0.2) * s, y + (uy * 1.1 + ux * sd * 0.2) * s, x, y);
        g.closePath();
      } else {
        g.moveTo(x - ux * step * 0.5, y - uy * step * 0.5);
        g.quadraticCurveTo(
          x + uy * step * 0.6,
          y - ux * step * 0.6,
          x + ux * step * 0.5,
          y + uy * step * 0.5,
        );
      }
      d += step;
      idx++;
    }
    carry = d - l;
  }
  if (kind === 'scallop') {
    g.strokeStyle = col;
    g.lineWidth = 0.5 * s;
    g.stroke();
  } else {
    g.fillStyle = col;
    g.fill();
  }
}
