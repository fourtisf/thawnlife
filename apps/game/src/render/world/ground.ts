/**
 * The valley floor: frozen snowfield + thawed earth revealed through a soft heat mask (prototype
 * frozenC / thawC / maskC / softC composition).
 *
 * The mask is a per-cell alpha canvas (2 px per cell), blurred like the prototype's softC and
 * uploaded as a texture. The prototype blurred into a 4 px-per-cell canvas; this one stays at 2 px
 * per cell with the same blur in cells (the texture's linear filtering smooths it on screen), a
 * quarter of the bytes on every upload, which a blizzard repeats several times a second (M8).
 * On WebGL the three textures are composited by one quad with a tiny shader (one pass, no
 * filter); other renderers fall back to a masked sprite.
 */
import { Container, Mesh, MeshGeometry, RendererType, Shader, Sprite, Texture, type Renderer } from 'pixi.js';
import { GH, GW, H, W, cellCX, cellCY } from '@thawline/shared';
import { makeCanvas } from '../ctx';

/** How far the whiteout reaches past the town's edge (world px; covers the farthest zoom). */
const FOG = 1150;
const FOG_RGB = '206,221,234';

/** Fog alpha at `t` (0 at the town's edge, 1 at `FOG` away): clear near the edge, then thick. */
const fogAlpha = (t: number): number => {
  const k = Math.min(1, Math.max(0, (t - 0.03) / 0.7));
  return 0.93 * k * k * (3 - 2 * k);
};

/**
 * The frozen ground mirrored on every side of the town (so its edge runs on seamlessly), under
 * a whiteout that thickens away from the edge: the town reads as a clearing in endless snow.
 */
function outerWilds(frozen: Texture): Container {
  const c = new Container();
  c.eventMode = 'none';
  const sx = W / frozen.width;
  const sy = H / frozen.height;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      const sp = new Sprite(frozen);
      sp.anchor.set(0.5);
      sp.position.set(W * (i + 0.5), H * (j + 0.5));
      sp.scale.set(i ? -sx : sx, j ? -sy : sy);
      c.addChild(sp);
    }
  // the edge bands: one gradient strip, turned to face out from each side
  const band = makeCanvas(256, 1);
  const bx = band.getContext('2d')!;
  for (let x = 0; x < 256; x++) {
    bx.fillStyle = `rgba(${FOG_RGB},${fogAlpha(x / 255).toFixed(3)})`;
    bx.fillRect(x, 0, 1, 1);
  }
  const bandTex = Texture.from(band);
  const strip = (x: number, y: number, len: number, rot: number) => {
    const sp = new Sprite(bandTex);
    sp.rotation = rot;
    sp.position.set(x, y);
    sp.scale.set(FOG / 256, len);
    c.addChild(sp);
  };
  strip(W, 0, H, 0); // right: out along +x
  strip(0, H, H, Math.PI); // left
  strip(W, H, W, Math.PI / 2); // bottom: out along +y
  strip(0, 0, W, -Math.PI / 2); // top
  // the corners: the same fade by distance from the town's corner
  const n = 128;
  const corner = makeCanvas(n, n);
  const cx = corner.getContext('2d')!;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      cx.fillStyle = `rgba(${FOG_RGB},${fogAlpha(Math.hypot(x + 0.5, y + 0.5) / n).toFixed(3)})`;
      cx.fillRect(x, y, 1, 1);
    }
  const cornerTex = Texture.from(corner);
  for (const [x, y, fx, fy] of [
    [W, H, 1, 1],
    [0, H, -1, 1],
    [W, 0, 1, -1],
    [0, 0, -1, -1],
  ] as const) {
    const sp = new Sprite(cornerTex);
    sp.position.set(x, y);
    sp.scale.set((fx * FOG) / n, (fy * FOG) / n);
    c.addChild(sp);
  }
  return c;
}

const vertex = /* glsl */ `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;

const fragment = /* glsl */ `
in vec2 vUV;
uniform sampler2D uFrozen;
uniform sampler2D uThawed;
uniform sampler2D uMask;
out vec4 finalColor;
void main() {
  vec4 f = texture(uFrozen, vUV);
  vec4 t = texture(uThawed, vUV);
  float ma = texture(uMask, vUV).a;
  // source-in (mask x thawed) drawn source-over the frozen ground; textures are premultiplied
  finalColor = t * ma + f * (1.0 - ma * t.a);
}`;

export class GroundLayer {
  /** Add under the world; transform it with the camera (world px). */
  readonly view = new Container();
  /** Per-cell warm mask, 2×2 px per cell (prototype maskC; also used by the minimap). */
  readonly maskC: HTMLCanvasElement;
  private readonly mctx: CanvasRenderingContext2D;
  private readonly softC: HTMLCanvasElement;
  private readonly sctx: CanvasRenderingContext2D;
  private readonly tinyC: HTMLCanvasElement;
  private readonly tctx: CanvasRenderingContext2D;
  private readonly filterOk: boolean;
  private readonly maskTex: Texture;
  private readonly frozenTex: Texture;
  private readonly thawTex: Texture;
  private shader: Shader | null = null;
  private dirty = true;
  private softT = -1;
  /** Bumped whenever the mask changes (the minimap repaints its copy only then). */
  version = 0;

  /** `every`: seconds of game time between uploads while the warm area changes. */
  constructor(
    renderer: Renderer,
    frozen: HTMLCanvasElement,
    thawed: HTMLCanvasElement,
    warm: Uint8Array,
    private readonly every = 0.08,
  ) {
    this.view.eventMode = 'none';
    this.maskC = makeCanvas(GW * 2, GH * 2);
    this.mctx = this.maskC.getContext('2d')!;
    this.softC = makeCanvas(GW * 2, GH * 2);
    this.sctx = this.softC.getContext('2d')!;
    this.tinyC = makeCanvas(GW, GH);
    this.tctx = this.tinyC.getContext('2d')!;
    this.filterOk = typeof this.sctx.filter === 'string';
    this.repaintAll(warm);
    this.refreshSoft();

    this.frozenTex = Texture.from(frozen);
    this.thawTex = Texture.from(thawed);
    this.maskTex = Texture.from(this.softC);
    this.maskTex.source.scaleMode = 'linear';

    // zoomed far out the view reaches past the town: frozen wilds, then a whiteout
    this.view.addChild(outerWilds(this.frozenTex));

    if (renderer.type === RendererType.WEBGL) {
      const geometry = new MeshGeometry({
        positions: new Float32Array([0, 0, W, 0, W, H, 0, H]),
        uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      });
      const shader = (this.shader = Shader.from({
        gl: { vertex, fragment },
        resources: {
          uFrozen: this.frozenTex.source,
          uThawed: this.thawTex.source,
          uMask: this.maskTex.source,
        },
      }));
      this.view.addChild(new Mesh({ geometry, shader }));
    } else {
      const fz = new Sprite(this.frozenTex);
      const th = new Sprite(this.thawTex);
      const mk = new Sprite(this.maskTex);
      mk.width = W;
      mk.height = H;
      th.mask = mk;
      this.view.addChild(fz, th, mk);
    }
  }

  /** Rebuild the whole mask from the warm grid (boot / save restore). */
  repaintAll(warm: Uint8Array): void {
    this.mctx.clearRect(0, 0, this.maskC.width, this.maskC.height);
    this.mctx.fillStyle = '#fff';
    for (let i = 0; i < warm.length; i++) if (warm[i]) this.mctx.fillRect(cellCX(i) * 2, cellCY(i) * 2, 2, 2);
    this.dirty = true;
    this.version++;
  }

  /** Prototype paintMask for one cell. */
  paint(i: number, on: boolean): void {
    const x = cellCX(i) * 2;
    const y = cellCY(i) * 2;
    if (on) {
      this.mctx.fillStyle = '#fff';
      this.mctx.fillRect(x, y, 2, 2);
    } else this.mctx.clearRect(x, y, 2, 2);
    this.dirty = true;
    this.version++;
  }

  /** Re-blur and upload the mask at most every `every` seconds of game time (prototype: 50 ms). */
  update(time: number): void {
    if (!this.dirty || time - this.softT <= this.every) return;
    this.softT = time;
    this.refreshSoft();
    this.maskTex.source.update();
  }

  private refreshSoft(): void {
    this.dirty = false;
    const s = this.sctx;
    s.clearRect(0, 0, this.softC.width, this.softC.height);
    s.imageSmoothingEnabled = true;
    if (this.filterOk) {
      // the prototype's 2.5 px at 4 px a cell
      s.filter = 'blur(1.25px)';
      s.drawImage(this.maskC, 0, 0, this.softC.width, this.softC.height);
      s.filter = 'none';
    } else {
      this.tctx.clearRect(0, 0, GW, GH);
      this.tctx.imageSmoothingEnabled = true;
      this.tctx.drawImage(this.maskC, 0, 0, GW, GH);
      s.drawImage(this.tinyC, 0, 0, this.softC.width, this.softC.height);
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
    this.shader?.destroy();
    this.shader = null;
    this.frozenTex.destroy(true);
    this.thawTex.destroy(true);
    this.maskTex.destroy(true);
  }
}
