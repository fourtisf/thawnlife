/**
 * Recolouring: a canvas context wrapper that passes every colour painted through it (fill, stroke,
 * gradient stops) through a function, and hue rules to build that function. Hero costumes use it to
 * turn a hero's own painting into the costume's colours (hair, outfit, magic) while the skin, the
 * eyes' whites and the ink keep theirs.
 */

type G = CanvasRenderingContext2D;
type RGBA = [number, number, number, number];

/** `#rgb`, `#rrggbb`, `rgb(…)` or `rgba(…)` → channels (0–255, alpha 0–1); anything else → null. */
export function parseCss(c: string): RGBA | null {
  const s = c.trim();
  if (s[0] === '#') {
    if (s.length === 4) {
      const r = parseInt(s[1]! + s[1]!, 16);
      const g = parseInt(s[2]! + s[2]!, 16);
      const b = parseInt(s[3]! + s[3]!, 16);
      return Number.isNaN(r + g + b) ? null : [r, g, b, 1];
    }
    if (s.length === 7) {
      const n = parseInt(s.slice(1), 16);
      return Number.isNaN(n) ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
    }
    return null;
  }
  const m = /^rgba?\(([^)]*)\)$/i.exec(s);
  if (!m) return null;
  const p = m[1]!.split(',').map((v) => parseFloat(v));
  if (p.length < 3 || p.some((v) => Number.isNaN(v))) return null;
  return [p[0]!, p[1]!, p[2]!, p.length > 3 ? p[3]! : 1];
}

/** Channels → hue (0–360), saturation and lightness (0–1). */
export function toHsl(r: number, g: number, b: number): [number, number, number] {
  const R = r / 255;
  const Gc = g / 255;
  const B = b / 255;
  const max = Math.max(R, Gc, B);
  const min = Math.min(R, Gc, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-6) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === R) h = ((Gc - B) / d) % 6;
  else if (max === Gc) h = (B - R) / d + 2;
  else h = (R - Gc) / d + 4;
  h *= 60;
  return [h < 0 ? h + 360 : h, Math.min(1, s), l];
}

/** Hue, saturation, lightness → channels (0–255). */
export function fromHsl(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] =
    hp < 1
      ? [c, x, 0]
      : hp < 2
        ? [x, c, 0]
        : hp < 3
          ? [0, c, x]
          : hp < 4
            ? [0, x, c]
            : hp < 5
              ? [x, 0, c]
              : [c, 0, x];
  const m = l - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

const hex2 = (v: number): string =>
  Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .padStart(2, '0');

export function toCss([r, g, b, a]: RGBA): string {
  return a >= 1
    ? `#${hex2(r)}${hex2(g)}${hex2(b)}`
    : `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
}

/**
 * One recolour rule: colours whose hue lies in `hue` (degrees, may wrap past 360, e.g. [340, 380])
 * and whose saturation is in `sat` take hue `to` (or keep theirs when `to` is undefined), their
 * saturation times `s` plus `sAdd`, and lightness plus `l`.
 */
export interface HueRule {
  hue: readonly [number, number];
  sat?: readonly [number, number];
  to?: number;
  s?: number;
  sAdd?: number;
  l?: number;
}

/** Colours never recoloured: the ink, mouth, pupils and pure white. */
const KEEP = new Set(['#1c1322', '#5a2430', '#5a1822', '#e46a74', '#120c18', '#ffffff', '#fff']);

const inHue = (h: number, [a, b]: readonly [number, number]): boolean =>
  (h >= a && h <= b) || (h + 360 >= a && h + 360 <= b);

/**
 * Skin, blush and the soft warm shadows on faces: warm hues, muted, or bright but light; or faint
 * warm washes. These keep their colour so a costume never tints the face.
 */
function isSkin(h: number, s: number, l: number, a: number): boolean {
  if (a < 0.6) return inHue(h, [335, 400]);
  return h >= 17 && h <= 32 && s <= 0.84 && l <= 0.93 && (s <= 0.5 ? l >= 0.2 : l >= 0.55);
}

/** A colour function from rules (first match wins); unknown formats and kept colours pass through. */
export function hueRemap(rules: readonly HueRule[]): (css: string) => string {
  const memo = new Map<string, string>();
  return (css: string): string => {
    const hit = memo.get(css);
    if (hit !== undefined) return hit;
    let out = css;
    const c = KEEP.has(css.toLowerCase()) ? null : parseCss(css);
    if (c) {
      const [h, s, l] = toHsl(c[0], c[1], c[2]);
      if (!isSkin(h, s, l, c[3])) {
        const r = rules.find((q) => inHue(h, q.hue) && s >= (q.sat?.[0] ?? 0.08) && s <= (q.sat?.[1] ?? 1));
        if (r) {
          const s2 = Math.max(0, Math.min(1, s * (r.s ?? 1) + (r.sAdd ?? 0)));
          const l2 = Math.max(0, Math.min(1, l + (r.l ?? 0)));
          const [R, Gc, B] = fromHsl(r.to ?? h, s2, l2);
          out = toCss([R, Gc, B, c[3]]);
        }
      }
    }
    memo.set(css, out);
    return out;
  };
}

/**
 * `g` seen through `fn`: every fill, stroke and shadow colour and every gradient stop set through
 * the returned context is passed through `fn`. Transforms, paths and state are `g`'s own.
 */
export function recolorCtx(g: G, fn: (css: string) => string): G {
  const bound = new Map<PropertyKey, unknown>();
  const wrapGradient = (gr: CanvasGradient): CanvasGradient => {
    const add = gr.addColorStop.bind(gr);
    gr.addColorStop = (o: number, col: string): void => add(o, fn(col));
    return gr;
  };
  return new Proxy(g, {
    get(tg, k) {
      const have = bound.get(k);
      if (have) return have;
      let v: unknown;
      if (k === 'createLinearGradient')
        v = (x0: number, y0: number, x1: number, y1: number) =>
          wrapGradient(tg.createLinearGradient(x0, y0, x1, y1));
      else if (k === 'createRadialGradient')
        v = (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) =>
          wrapGradient(tg.createRadialGradient(x0, y0, r0, x1, y1, r1));
      else {
        const raw: unknown = Reflect.get(tg, k, tg);
        if (typeof raw !== 'function') return raw;
        v = (raw as (...a: unknown[]) => unknown).bind(tg);
      }
      bound.set(k, v);
      return v;
    },
    set(tg, k, v: unknown) {
      const col = (k === 'fillStyle' || k === 'strokeStyle' || k === 'shadowColor') && typeof v === 'string';
      return Reflect.set(tg, k, col ? fn(v) : v, tg);
    },
  });
}

/**
 * `css` toward black (k < 0) or white (k > 0), as `#rrggbb` — like `shade` in fighters.ts, but it
 * takes any colour `parseCss` reads (so tones can be toned again).
 */
export function tone(css: string, k: number): string {
  const c = parseCss(css) ?? [0, 0, 0, 1];
  const f = (v: number): number => (k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return toCss([f(c[0]), f(c[1]), f(c[2]), 1]);
}
