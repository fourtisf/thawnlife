/**
 * The drawing surface shared by every ported prototype painter.
 *
 * Static sprites are painted once into real canvases (then uploaded as Pixi textures); animated
 * actors are painted every frame into a `Pen`, which implements the same interface on top of a
 * Pixi `Graphics`. Painters therefore only use this subset of `CanvasRenderingContext2D`.
 */
export interface GradientLike {
  addColorStop(offset: number, color: string): void;
}

export interface Ctx2D {
  fillStyle: string | GradientLike | CanvasGradient | CanvasPattern;
  strokeStyle: string | GradientLike | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  globalCompositeOperation: GlobalCompositeOperation;
  lineDashOffset: number;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(a: number): void;
  scale(x: number, y: number): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    a0: number,
    a1: number,
    ccw?: boolean,
  ): void;
  rect(x: number, y: number, w: number, h: number): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  setLineDash(segments: number[]): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): GradientLike;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): GradientLike;
}

export const TAU = Math.PI * 2;

/** Rounded rectangle path (prototype `rr`). */
export function rr(g: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Soft ground shadow (prototype `shadowE`). */
export function shadowE(g: Ctx2D, x: number, y: number, rx: number, ry: number, a = 0.28): void {
  g.fillStyle = `rgba(20,35,55,${a})`;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fill();
}

/**
 * A pre-painted sprite: canvas at a supersampled resolution (`SS`×, or more for buildings; see
 * `withSupersampling`), logical size `w×h`, anchor `ax,ay`. Its density is `c.width / w`.
 */
export interface SpriteDef {
  c: HTMLCanvasElement;
  w: number;
  h: number;
  ax: number;
  ay: number;
}

/** Supersampling factor for painted sprites (prototype `SS`). */
export const SS = 2;

let paintSS = SS;
/** Paint every sprite made inside `fn` at `ss`× (buildings: sharper when drawn large on HiDPI). */
export function withSupersampling<T>(ss: number, fn: () => T): T {
  const prev = paintSS;
  paintSS = ss;
  try {
    return fn();
  } finally {
    paintSS = prev;
  }
}
/** Device pixels per logical pixel of a painted sprite. */
export const densityOf = (sp: SpriteDef): number => sp.c.width / Math.max(1, sp.w);

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/** Paint a sprite once (prototype `makeSprite`). */
export function makeSprite(
  w: number,
  h: number,
  ax: number,
  ay: number,
  fn: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  ss = paintSS,
): SpriteDef {
  const c = makeCanvas(w * ss, h * ss);
  const g = c.getContext('2d')!;
  g.scale(ss, ss);
  fn(g, w, h);
  return { c, w, h, ax, ay };
}

/** "#rrggbb" → "r,g,b" (prototype `hexRgb`). */
export const hexRgb = (h: string): string => {
  const n = parseInt(h.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

/**
 * Per-frame drawing surface for animated actors: the Canvas2D subset plus sprite blits.
 * Implemented by `Pen` (Pixi Graphics) in the game and by `CanvasSurface` in tests/tools.
 * `globalCompositeOperation = 'lighter'` switches to additive blending (order is preserved).
 * There is no clip() and no text: labels are drawn by the label layer.
 */
export interface Surface extends Ctx2D {
  /** Prototype `drawSprite(s,x,y,sc,flip,alpha,skew)`. */
  sprite(
    s: SpriteDef,
    x: number,
    y: number,
    sc?: number,
    flip?: boolean,
    alpha?: number | null,
    skew?: number,
  ): void;
}

/** Wraps a real 2D context as a `Surface` (used for thumbnails and visual tests). */
export class CanvasSurface {
  static wrap(g: CanvasRenderingContext2D): Surface {
    const s = g as unknown as Surface;
    s.sprite = (sp, x, y, sc = 1, flip = false, alpha = null, skew = 0) => {
      g.save();
      g.translate(x, y);
      if (skew) g.transform(1, 0, skew, 1, 0, 0);
      g.scale(flip ? -sc : sc, sc);
      if (alpha != null && alpha < 1) g.globalAlpha *= alpha;
      if (sp.c.width && sp.c.height) g.drawImage(sp.c, -sp.ax, -sp.ay, sp.w, sp.h);
      g.restore();
    };
    return s;
  }
}
