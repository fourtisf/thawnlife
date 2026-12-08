/**
 * Night / storm lighting (prototype drawLighting): a half-resolution darkness layer with radial
 * holes punched out (`destination-out` → Pixi `erase` into a RenderTexture), then additive coloured
 * glows over the scene. All in screen space (CSS px).
 */
import { Container, Graphics, RenderTexture, Sprite, Texture, type Renderer } from 'pixi.js';

export interface Light {
  /** Screen position (CSS px) and radius. */
  x: number;
  y: number;
  r: number;
  /** Hole strength 0..1. */
  i: number;
  /** Glow colour as 0xRRGGBB and strength (0 = no glow). */
  c: number;
  glow: number;
}

const TEX = 128;

function radialTexture(stops: [number, number][]): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = TEX;
  const g = c.getContext('2d')!;
  const h = TEX / 2;
  const gr = g.createRadialGradient(h, h, 0, h, h, h);
  for (const [o, a] of stops) gr.addColorStop(o, `rgba(255,255,255,${a})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, TEX, TEX);
  return Texture.from(c);
}

/** Reusable sprite pool inside a container. */
class SpritePool {
  private items: Sprite[] = [];
  private n = 0;
  constructor(
    readonly view: Container,
    private readonly tex: Texture,
    private readonly blend: 'erase' | 'add',
  ) {}
  begin(): void {
    this.n = 0;
  }
  next(): Sprite {
    let s = this.items[this.n];
    if (!s) {
      s = new Sprite(this.tex);
      s.anchor.set(0.5);
      s.blendMode = this.blend;
      this.items.push(s);
      this.view.addChild(s);
    }
    this.n++;
    s.visible = true;
    return s;
  }
  end(): void {
    for (let i = this.n; i < this.items.length; i++) this.items[i]!.visible = false;
  }
}

export class LightingLayer {
  /** Darkness (RenderTexture sprite) followed by the additive glows; add above the world. */
  readonly view = new Container();
  private readonly scene = new Container();
  private readonly dark = new Graphics();
  private readonly holes: SpritePool;
  private readonly glows: SpritePool;
  private readonly holeTex = radialTexture([
    [0, 1],
    [0.5, 0.55],
    [1, 0],
  ]);
  private readonly glowTex = radialTexture([
    [0, 1],
    [0.45, 0.35],
    [1, 0],
  ]);
  private rt: RenderTexture | null = null;
  private readonly out = new Sprite();
  private vw = 0;
  private vh = 0;
  private res = 0;

  constructor(private readonly renderer: Renderer) {
    this.view.eventMode = 'none';
    this.scene.addChild(this.dark);
    const holeLayer = new Container();
    this.scene.addChild(holeLayer);
    this.holes = new SpritePool(holeLayer, this.holeTex, 'erase');
    const glowLayer = new Container();
    this.glows = new SpritePool(glowLayer, this.glowTex, 'add');
    this.view.addChild(this.out, glowLayer);
  }

  private ensureTarget(vw: number, vh: number): void {
    // the renderer's resolution can drop at run time (a slow device, `Game` lowers it)
    const res = this.renderer.resolution;
    if (this.rt && vw === this.vw && vh === this.vh && res === this.res) return;
    this.vw = vw;
    this.vh = vh;
    this.res = res;
    this.rt?.destroy(true);
    // Half resolution like the prototype's lightC.
    this.rt = RenderTexture.create({
      width: Math.max(2, Math.ceil(vw / 2)),
      height: Math.max(2, Math.ceil(vh / 2)),
      resolution: res,
    });
    this.out.texture = this.rt;
    this.out.scale.set(2);
  }

  /**
   * Render the darkness texture and position the glows. `dark` = darkness alpha, `night` 0..1
   * (glow multiplier 0.35 + 0.65·night), `lights` in screen CSS px.
   */
  draw(vw: number, vh: number, dark: number, night: number, lights: readonly Light[]): void {
    this.ensureTarget(vw, vh);
    const hw = Math.ceil(vw / 2);
    const hh = Math.ceil(vh / 2);
    this.dark.clear().rect(0, 0, hw, hh).fill({ color: 0x0a162c, alpha: dark });
    this.holes.begin();
    this.glows.begin();
    const gm = 0.35 + 0.65 * night;
    for (const l of lights) {
      const r = l.r;
      if (r < 2 || l.x < -r || l.y < -r || l.x > vw + r || l.y > vh + r) continue;
      const h = this.holes.next();
      h.position.set(l.x / 2, l.y / 2);
      h.scale.set(r / TEX);
      h.alpha = l.i;
      if (l.glow > 0) {
        const gr = r * 0.8;
        if (gr >= 2) {
          const s = this.glows.next();
          s.position.set(l.x, l.y);
          s.scale.set((2 * gr) / TEX);
          s.tint = l.c;
          s.alpha = Math.min(1, l.glow * gm);
        }
      }
    }
    this.holes.end();
    this.glows.end();
    this.renderer.render({ container: this.scene, target: this.rt!, clear: true, clearColor: [0, 0, 0, 0] });
  }

  destroy(): void {
    this.rt?.destroy(true);
    this.scene.destroy({ children: true });
    this.view.destroy({ children: true });
    this.holeTex.destroy(true);
    this.glowTex.destroy(true);
  }
}
