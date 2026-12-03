/**
 * World text for the label layer (prototype `ctx.fillText` / `strokeText` calls).
 *
 * Text objects are pooled by (string, font, colour, stroke): a label that keeps the same text from
 * frame to frame reuses its Text and texture, so only changing strings (timers) re-rasterise.
 * Positions follow canvas semantics: `x` is aligned by `align`, `y` is the alphabetic baseline.
 */
import { CanvasTextMetrics, Container, Text, TextStyle } from 'pixi.js';

export interface FontSpec {
  /** CSS weight (prototype labels use 800 / 900). */
  w: 800 | 900;
  /** px */
  s: number;
}

export interface TextStroke {
  color: string;
  width: number;
}

interface StyleEntry {
  style: TextStyle;
  ascent: number;
  strokeW: number;
}

interface Slot {
  items: Text[];
  used: number;
  last: number;
}

const FAMILY = ['Inter', 'sans-serif'];
/** Frames a pooled string may stay unused before its Text is destroyed. */
const EVICT_FRAMES = 90;

let measureCtx: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();

/** Canvas `measureText(...).width` for the prototype font string (cached). */
export function measureWidth(str: string, f: FontSpec): number {
  const key = `${f.w}|${f.s}|${str}`;
  let w = widthCache.get(key);
  if (w !== undefined) return w;
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.font = `${f.w} ${f.s}px Inter, sans-serif`;
  w = measureCtx.measureText(str).width;
  if (widthCache.size > 4000) widthCache.clear();
  widthCache.set(key, w);
  return w;
}

export class TextPool {
  readonly view = new Container();
  private styles = new Map<string, StyleEntry>();
  private slots = new Map<string, Slot>();
  private frame = 0;
  private res = 1;

  constructor() {
    this.view.eventMode = 'none';
    this.view.interactiveChildren = false;
  }

  /** Raster resolution for new and existing texts (call on resize / zoom bucket change). */
  setResolution(r: number): void {
    if (Math.abs(r - this.res) < 0.01) return;
    this.res = r;
    for (const s of this.slots.values()) for (const t of s.items) t.resolution = r;
  }

  /** Drop every cached text (e.g. once web fonts finished loading). */
  reset(): void {
    for (const s of this.slots.values()) for (const t of s.items) t.destroy();
    this.slots.clear();
    this.styles.clear();
    widthCache.clear();
  }

  begin(): void {
    this.frame++;
    for (const s of this.slots.values()) s.used = 0;
  }

  end(): void {
    for (const [k, s] of this.slots) {
      if (s.used === 0 && this.frame - s.last > EVICT_FRAMES) {
        for (const t of s.items) t.destroy();
        this.slots.delete(k);
        continue;
      }
      for (let i = s.used; i < s.items.length; i++) s.items[i]!.visible = false;
    }
  }

  private styleFor(f: FontSpec, fill: string, stroke: TextStroke | null): StyleEntry {
    const key = `${f.w}|${f.s}|${fill}|${stroke ? stroke.color + '/' + stroke.width : ''}`;
    let e = this.styles.get(key);
    if (!e) {
      const style = new TextStyle({
        fontFamily: FAMILY,
        fontWeight: String(f.w) as '800' | '900',
        fontSize: f.s,
        fill,
        ...(stroke ? { stroke: { color: stroke.color, width: stroke.width, join: 'miter' as const } } : {}),
      });
      const ascent = CanvasTextMetrics.measureFont(style._fontString).ascent;
      e = { style, ascent, strokeW: stroke ? stroke.width : 0 };
      this.styles.set(key, e);
    }
    return e;
  }

  /**
   * Draw `str` with its baseline at `y`. `scale` scales around the baseline anchor point
   * (used by pop-in floats); `alpha` multiplies the text opacity.
   */
  draw(
    str: string,
    x: number,
    y: number,
    f: FontSpec,
    fill: string,
    align: 'left' | 'center' | 'right' = 'center',
    alpha = 1,
    stroke: TextStroke | null = null,
    scale = 1,
  ): void {
    if (!str || alpha <= 0.002) return;
    const se = this.styleFor(f, fill, stroke);
    const key = `${str}\u0000${f.w}|${f.s}|${fill}|${stroke ? stroke.color + '/' + stroke.width : ''}`;
    let slot = this.slots.get(key);
    if (!slot) {
      slot = { items: [], used: 0, last: this.frame };
      this.slots.set(key, slot);
    }
    let t = slot.items[slot.used];
    if (!t) {
      t = new Text({ text: str, style: se.style, resolution: this.res });
      slot.items.push(t);
      this.view.addChild(t);
    }
    slot.used++;
    slot.last = this.frame;
    t.visible = true;
    t.alpha = alpha;
    const ax = align === 'left' ? 0 : align === 'right' ? 1 : 0.5;
    // Baseline sits at stroke/2 + ascent from the top of the Pixi text box.
    const top = se.strokeW / 2 + se.ascent;
    const h = t.height / (t.scale.y || 1);
    t.anchor.set(ax, h > 0 ? top / h : 0);
    t.scale.set(scale);
    t.position.set(x, y);
  }
}
