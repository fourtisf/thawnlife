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
