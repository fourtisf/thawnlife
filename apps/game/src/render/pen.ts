/**
 * `Pen`: the prototype's Canvas2D drawing model on top of Pixi v8 `Graphics`.
 *
 * Every frame the world renderer calls `begin()`, replays the ported prototype painters into the
 * pen in the prototype's draw order, then `end()`. The pen keeps canvas semantics (post-multiplied
 * transforms, path persistence across fill/stroke, globalAlpha, dashes, gradients) and flattens
 * curves itself, so Pixi only receives polygons, strokes and texture quads.
 *
 * Additive blending (`globalCompositeOperation = 'lighter'`) is honoured without breaking draw
 * order by starting a new Graphics segment whenever the blend mode changes.
 */
import { Container, FillGradient, Graphics, ImageSource, Matrix, Texture } from 'pixi.js';
import type { GradientLike, SpriteDef, Surface } from './ctx';
import {
  arcSegments,
  arcSweep,
  dashPolyline,
  identity,
  matMul,
  matRotate,
  matScale,
  matScaleOf,
  matTranslate,
  parseColor,
  type Mat,
} from './geom';

type Blend = 'normal' | 'add';

/**
 * Animated glows build their colours every frame (`rgba(255,180,90,${a})`), so each one would ask
 * for a new gradient texture every frame. Stops are rounded to a fine grid (invisible on screen)
 * so they reuse a small set of textures.
 */
const ALPHA_STEPS = 64;
const COLOR_CACHE = new Map<string, string>();
export function quantizeStop(color: string): string {
  if (color.indexOf('.') < 0 || !color.startsWith('rgb')) return color;
  const hit = COLOR_CACHE.get(color);
  if (hit !== undefined) return hit;
  const [rgb, a] = parseColor(color);
  const q = `rgba(${rgb >> 16},${(rgb >> 8) & 255},${rgb & 255},${Math.round(a * ALPHA_STEPS) / ALPHA_STEPS})`;
  if (COLOR_CACHE.size > 4096) COLOR_CACHE.clear();
  COLOR_CACHE.set(color, q);
  return q;
}

/** A canvas gradient recorded in the coordinate space it was created in. */
export class PenGradient implements GradientLike {
  readonly stops: [number, string][] = [];
  constructor(
    readonly kind: 'linear' | 'radial',
    readonly p: readonly number[],
  ) {}
  addColorStop(offset: number, color: string): void {
    this.stops.push([Math.round(offset * 200) / 200, quantizeStop(color)]);
  }
}

class CachedFill extends FillGradient {
  constructor(tex: Texture, m: Matrix) {
    super({ type: 'linear', textureSpace: 'global' });
    this.texture = tex;
    this.transform = m;
  }
  override buildGradient(): void {
    /* texture and transform are supplied by the pen */
  }
}

const LIN_SIZE = 256;
const RAD_SIZE = 128;
/** The cache holds at most this many gradient textures; past it the least recently used go. */
const GRAD_MAX = 640;
const GRAD_KEEP = 448;
/**
 * A dropped texture is destroyed only this long after: the frame being drawn (and anything Pixi
 * still has queued) may hold it. Destroying a texture a Graphics in this frame uses breaks the
 * render (a null texture source, then broken GL draws: a torn, flickering town).
 */
const GRAD_GRACE_MS = 5000;
interface GradEntry {
  tex: Texture;
  used: number;
}
const gradTextures = new Map<string, GradEntry>();
const gradGraveyard: { tex: Texture; at: number }[] = [];
let gradUse = 0;
/** Cache counters (QA and tests). */
export const gradStats = { made: 0, dropped: 0, destroyed: 0 };
export const gradCacheSize = (): number => gradTextures.size;

function dropOldGradients(now: number): void {
  const old = [...gradTextures].sort((a, z) => a[1].used - z[1].used);
  for (let i = 0; i < old.length - GRAD_KEEP; i++) {
    const [key, e] = old[i]!;
    gradTextures.delete(key);
    gradGraveyard.push({ tex: e.tex, at: now });
    gradStats.dropped++;
  }
}

function buryGradients(now: number): void {
  while (gradGraveyard.length && now - gradGraveyard[0]!.at > GRAD_GRACE_MS) {
    gradGraveyard.shift()!.tex.destroy(true);
    gradStats.destroyed++;
  }
}

function gradientTexture(g: PenGradient, innerRatio: number): Texture {
  const key = `${g.kind}|${innerRatio.toFixed(3)}|${g.stops.map((s) => s[0] + ':' + s[1]).join(',')}`;
  const hit = gradTextures.get(key);
  if (hit) {
    hit.used = ++gradUse;
    return hit.tex;
  }
  const c = document.createElement('canvas');
  const x = c.getContext('2d')!;
  if (g.kind === 'linear') {
    c.width = LIN_SIZE;
    c.height = 1;
    const gr = x.createLinearGradient(0, 0, LIN_SIZE, 0);
    for (const [o, col] of g.stops) gr.addColorStop(Math.min(1, Math.max(0, o)), col);
    x.fillStyle = gr;
    x.fillRect(0, 0, LIN_SIZE, 1);
  } else {
    c.width = c.height = RAD_SIZE;
    const h = RAD_SIZE / 2;
    const gr = x.createRadialGradient(h, h, innerRatio * h, h, h, h);
    for (const [o, col] of g.stops) gr.addColorStop(Math.min(1, Math.max(0, o)), col);
    x.fillStyle = gr;
    x.fillRect(0, 0, RAD_SIZE, RAD_SIZE);
  }
  const tex = new Texture({ source: new ImageSource({ resource: c, addressMode: 'clamp-to-edge' }) });
  gradStats.made++;
  const now = performance.now();
  buryGradients(now);
  if (gradTextures.size >= GRAD_MAX) dropOldGradients(now);
  gradTextures.set(key, { tex, used: ++gradUse });
  return tex;
}

const spriteTextures = new WeakMap<HTMLCanvasElement, Texture>();
/** Pixi texture for a painted sprite canvas (cached). */
export function spriteTexture(s: SpriteDef): Texture {
  let t = spriteTextures.get(s.c);
  if (!t) {
    t = Texture.from(s.c);
    spriteTextures.set(s.c, t);
  }
  return t;
}

interface PenState {
  m: Mat;
  fillStyle: string | GradientLike | CanvasGradient | CanvasPattern;
  strokeStyle: string | GradientLike | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  gco: GlobalCompositeOperation;
  dash: number[];
  dashOffset: number;
}

interface SubPath {
  pts: number[];
  closed: boolean;
}

export class Pen implements Surface {
  /** Add this to the stage; the pen manages its Graphics children. */
  readonly view = new Container();
  private segs: Graphics[] = [];
  private segIdx = -1;
  private segBlend: Blend = 'normal';

  private st: PenState = Pen.freshState();
  private stack: PenState[] = [];
  private paths: SubPath[] = [];
  private cur: SubPath | null = null;
  /** Base transform applied before everything (e.g. world → screen). */
  private base: Mat = identity();

  private static freshState(): PenState {
    return {
      m: identity(),
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      gco: 'source-over',
      dash: [],
      dashOffset: 0,
    };
  }

  // ------------------------------------------------------------------ frame lifecycle
  begin(base?: Mat): void {
    for (let i = 0; i <= this.segIdx; i++) this.segs[i]!.clear();
    this.segIdx = -1;
    this.st = Pen.freshState();
    if (base) {
      this.base = [...base];
      this.st.m = [...base];
    } else this.base = identity();
    this.stack.length = 0;
    this.paths = [];
    this.cur = null;
  }
  end(): void {
    for (let i = 0; i < this.segs.length; i++) this.segs[i]!.visible = i <= this.segIdx;
  }

  private gfx(): Graphics {
    const want: Blend = this.st.gco === 'lighter' ? 'add' : 'normal';
    if (this.segIdx < 0 || want !== this.segBlend) {
      this.segIdx++;
      let g = this.segs[this.segIdx];
      if (!g) {
        g = new Graphics();
        this.segs.push(g);
        this.view.addChild(g);
      }
      g.blendMode = want;
      this.segBlend = want;
    }
    return this.segs[this.segIdx]!;
  }

  // ------------------------------------------------------------------ state
  get fillStyle() {
    return this.st.fillStyle;
  }
  set fillStyle(v) {
    this.st.fillStyle = v;
  }
  get strokeStyle() {
    return this.st.strokeStyle;
  }
  set strokeStyle(v) {
    this.st.strokeStyle = v;
  }
  get lineWidth() {
    return this.st.lineWidth;
  }
  set lineWidth(v) {
    if (v > 0 && Number.isFinite(v)) this.st.lineWidth = v;
  }
  get lineCap() {
    return this.st.lineCap;
  }
  set lineCap(v) {
    this.st.lineCap = v;
  }
  get lineJoin() {
    return this.st.lineJoin;
  }
  set lineJoin(v) {
    this.st.lineJoin = v;
  }
  get globalAlpha() {
    return this.st.globalAlpha;
  }
  set globalAlpha(v) {
    if (Number.isFinite(v)) this.st.globalAlpha = Math.max(0, Math.min(1, v));
  }
  get globalCompositeOperation() {
    return this.st.gco;
  }
  set globalCompositeOperation(v) {
    this.st.gco = v;
  }
  get lineDashOffset() {
    return this.st.dashOffset;
  }
  set lineDashOffset(v) {
    this.st.dashOffset = v;
  }
  setLineDash(segments: number[]): void {
    this.st.dash = segments.length % 2 ? [...segments, ...segments] : [...segments];
  }

  save(): void {
    this.stack.push({ ...this.st, m: [...this.st.m], dash: [...this.st.dash] });
  }
  restore(): void {
    const s = this.stack.pop();
    if (s) this.st = s;
  }
  translate(x: number, y: number): void {
    matTranslate(this.st.m, x, y);
  }
  rotate(a: number): void {
    matRotate(this.st.m, a);
  }
  scale(x: number, y: number): void {
    matScale(this.st.m, x, y);
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    matMul(this.st.m, a, b, c, d, e, f);
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.st.m = [...this.base];
    matMul(this.st.m, a, b, c, d, e, f);
  }

  // ------------------------------------------------------------------ path building
  private tx(x: number, y: number): [number, number] {
    const m = this.st.m;
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }
  private push(x: number, y: number): void {
    const [X, Y] = this.tx(x, y);
    if (!this.cur) {
      this.cur = { pts: [X, Y], closed: false };
      this.paths.push(this.cur);
    } else this.cur.pts.push(X, Y);
  }
  private lastLocal(): [number, number] | null {
    if (!this.cur || this.cur.pts.length < 2) return null;
    // Invert the current matrix to recover the local last point (needed for curves).
    const m = this.st.m;
    const X = this.cur.pts[this.cur.pts.length - 2]!;
    const Y = this.cur.pts[this.cur.pts.length - 1]!;
    const det = m[0] * m[3] - m[1] * m[2];
    if (!det) return [0, 0];
    const dx = X - m[4];
    const dy = Y - m[5];
    return [(m[3] * dx - m[2] * dy) / det, (-m[1] * dx + m[0] * dy) / det];
  }

  beginPath(): void {
    this.paths = [];
    this.cur = null;
  }
  closePath(): void {
    if (this.cur) {
      this.cur.closed = true;
      const x = this.cur.pts[0]!;
      const y = this.cur.pts[1]!;
      this.cur = { pts: [x, y], closed: false };
      this.paths.push(this.cur);
    }
  }
  moveTo(x: number, y: number): void {
    const [X, Y] = this.tx(x, y);
    this.cur = { pts: [X, Y], closed: false };
    this.paths.push(this.cur);
  }
  lineTo(x: number, y: number): void {
    this.push(x, y);
  }
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
    const p0 = this.lastLocal() ?? [cpx, cpy];
    if (!this.cur) this.push(p0[0], p0[1]);
    const len = (Math.hypot(cpx - p0[0], cpy - p0[1]) + Math.hypot(x - cpx, y - cpy)) * matScaleOf(this.st.m);
    const n = Math.max(2, Math.min(32, Math.ceil(len / 6)));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      this.push(u * u * p0[0] + 2 * u * t * cpx + t * t * x, u * u * p0[1] + 2 * u * t * cpy + t * t * y);
    }
  }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    const p0 = this.lastLocal() ?? [c1x, c1y];
    if (!this.cur) this.push(p0[0], p0[1]);
    const len =
      (Math.hypot(c1x - p0[0], c1y - p0[1]) +
        Math.hypot(c2x - c1x, c2y - c1y) +
        Math.hypot(x - c2x, y - c2y)) *
      matScaleOf(this.st.m);
    const n = Math.max(3, Math.min(40, Math.ceil(len / 6)));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      this.push(a * p0[0] + b * c1x + c * c2x + d * x, a * p0[1] + b * c1y + c * c2y + d * y);
    }
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false): void {
    this.ellipse(x, y, r, r, 0, a0, a1, ccw);
  }
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    a0: number,
    a1: number,
    ccw = false,
  ): void {
    if (rx < 0 || ry < 0) return;
    const [start, sweep] = arcSweep(a0, a1, ccw);
    const n = arcSegments(sweep, Math.max(rx, ry) * matScaleOf(this.st.m));
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    for (let i = 0; i <= n; i++) {
      const a = start + (sweep * i) / n;
      const ex = Math.cos(a) * rx;
      const ey = Math.sin(a) * ry;
      this.push(x + ex * cr - ey * sr, y + ex * sr + ey * cr);
    }
  }
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void {
    const p0 = this.lastLocal();
    if (!p0) {
      this.moveTo(x1, y1);
      return;
    }
    const [x0, y0] = p0;
    const v1x = x0 - x1;
    const v1y = y0 - y1;
    const v2x = x2 - x1;
    const v2y = y2 - y1;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    const cross = v1x * v2y - v1y * v2x;
    if (r <= 0 || l1 < 1e-6 || l2 < 1e-6 || Math.abs(cross) < 1e-9) {
      this.lineTo(x1, y1);
      return;
    }
    const cos = (v1x * v2x + v1y * v2y) / (l1 * l2);
    const ang = Math.acos(Math.max(-1, Math.min(1, cos)));
    const d = r / Math.tan(ang / 2);
    const t1x = x1 + (v1x / l1) * d;
    const t1y = y1 + (v1y / l1) * d;
    const t2x = x1 + (v2x / l2) * d;
    const t2y = y1 + (v2y / l2) * d;
    // Centre lies along the bisector at distance r / sin(ang/2).
    const bx = v1x / l1 + v2x / l2;
    const by = v1y / l1 + v2y / l2;
    const bl = Math.hypot(bx, by) || 1;
    const dc = r / Math.sin(ang / 2);
    const cx = x1 + (bx / bl) * dc;
    const cy = y1 + (by / bl) * dc;
    const s = Math.atan2(t1y - cy, t1x - cx);
    const e = Math.atan2(t2y - cy, t2x - cx);
    this.lineTo(t1x, t1y);
    this.arc(cx, cy, r, s, e, cross > 0);
  }
  rect(x: number, y: number, w: number, h: number): void {
    this.moveTo(x, y);
    this.push(x + w, y);
    this.push(x + w, y + h);
    this.push(x, y + h);
    this.closePath();
  }

  // ------------------------------------------------------------------ painting
  private style(
    s: PenState['fillStyle'],
    forStroke: boolean,
  ): { color?: number; alpha: number; fill?: CachedFill } {
    const ga = this.st.globalAlpha;
    if (typeof s === 'string') {
      const [color, alpha] = parseColor(s);
      return { color, alpha: alpha * ga };
    }
    if (s instanceof PenGradient && s.stops.length) {
      const m = this.st.m;
      const mat = new Matrix();
      let tex: Texture;
      if (s.kind === 'linear') {
        const [x0, y0, x1, y1] = s.p as [number, number, number, number];
        const [X0, Y0] = this.tx(x0, y0);
        const [X1, Y1] = this.tx(x1, y1);
        const dist = Math.hypot(X1 - X0, Y1 - Y0) || 0.0001;
        tex = gradientTexture(s, 0);
        mat.scale(dist / LIN_SIZE, 1);
        mat.rotate(Math.atan2(Y1 - Y0, X1 - X0));
        mat.translate(X0, Y0);
      } else {
        const [, , r0, x1, y1, r1] = s.p as [number, number, number, number, number, number];
        const [CX, CY] = this.tx(x1, y1);
        const R = Math.max(0.0001, r1 * matScaleOf(m));
        tex = gradientTexture(s, r1 > 0 ? Math.min(1, Math.max(0, r0 / r1)) : 0);
        mat.scale((2 * R) / RAD_SIZE, (2 * R) / RAD_SIZE);
        mat.translate(CX - R, CY - R);
      }
      void forStroke;
      return { alpha: ga, fill: new CachedFill(tex, mat) };
    }
    return { color: 0, alpha: ga };
  }

  private emitPaths(g: Graphics, minPts: number, close: boolean | null): boolean {
    g.beginPath();
    let any = false;
    for (const p of this.paths) {
      if (p.pts.length < minPts * 2) continue;
      g.poly(p.pts.slice(), close ?? p.closed);
      any = true;
    }
    return any;
  }

  fill(): void {
    const s = this.style(this.st.fillStyle, false);
    if (s.alpha <= 0.002) return;
    const g = this.gfx();
    if (!this.emitPaths(g, 3, true)) return;
    if (s.fill) g.fill({ fill: s.fill, alpha: s.alpha });
    else g.fill({ color: s.color ?? 0, alpha: s.alpha });
  }

  stroke(): void {
    const s = this.style(this.st.strokeStyle, true);
    if (s.alpha <= 0.002) return;
    const g = this.gfx();
    const width = this.st.lineWidth * matScaleOf(this.st.m);
    if (width <= 0.01) return;
    const opts = {
      width,
      cap: this.st.lineCap,
      join: this.st.lineJoin,
      alpha: s.alpha,
      ...(s.fill ? { fill: s.fill } : { color: s.color ?? 0 }),
    };
    if (this.st.dash.length) {
      const sc = matScaleOf(this.st.m);
      const dash = this.st.dash.map((d) => d * sc);
      g.beginPath();
      let any = false;
      for (const p of this.paths) {
        if (p.pts.length < 4) continue;
        for (const seg of dashPolyline(p.pts, p.closed, dash, this.st.dashOffset * sc)) {
          if (seg.length < 4) continue;
          g.poly(seg, false);
          any = true;
        }
      }
      if (any) g.stroke(opts);
      return;
    }
    if (!this.emitPaths(g, 2, null)) return;
    g.stroke(opts);
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    const saved = this.paths;
    const savedCur = this.cur;
    this.paths = [];
    this.cur = null;
    this.rect(x, y, w, h);
    this.fill();
    this.paths = saved;
    this.cur = savedCur;
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): GradientLike {
    return new PenGradient('linear', [x0, y0, x1, y1]);
  }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): GradientLike {
    return new PenGradient('radial', [x0, y0, r0, x1, y1, r1]);
  }

  sprite(
    s: SpriteDef,
    x: number,
    y: number,
    sc = 1,
    flip = false,
    alpha: number | null = null,
    skew = 0,
  ): void {
    if (!s.c.width || !s.c.height) return;
    const a = this.st.globalAlpha * (alpha != null && alpha < 1 ? alpha : 1);
    if (a <= 0.002) return;
    const m: Mat = [...this.st.m];
    matTranslate(m, x, y);
    if (skew) matMul(m, 1, 0, skew, 1, 0, 0);
    matScale(m, flip ? -sc : sc, sc);
    const g = this.gfx();
    g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    g.context.fillStyle = { color: 0xffffff, alpha: a };
    g.texture(spriteTexture(s), 0xffffff, -s.ax, -s.ay, s.w, s.h);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}
