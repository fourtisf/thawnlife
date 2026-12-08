/**
 * Screen-space weather and post overlays drawn after the world (prototype render tail): colour
 * grade, aurora, storm whiteout, falling snow, vignette, cold / hurt edges, flash.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { TAU } from '../ctx';
import { Pen } from '../pen';

interface Flake {
  x: number;
  y: number;
  z: number;
  r: number;
  p: number;
}

const SNOW_N = 260;
const DISC = 32;

function discTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = DISC;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(DISC / 2, DISC / 2, DISC / 2 - 1, 0, TAU);
  g.fill();
  return Texture.from(c);
}

function verticalTexture(a0: number, a1: number): Texture {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, `rgba(255,255,255,${a0})`);
  gr.addColorStop(1, `rgba(255,255,255,${a1})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 1, 128);
  return Texture.from(c);
}

/** Circular edge gradient matching the prototype (radius = half diagonal), painted at 1/4 res. */
function edgeTexture(vw: number, vh: number, inner: number, rgb: string, a1: number): Texture {
  const k = 0.25;
  const w = Math.max(2, Math.round(vw * k));
  const h = Math.max(2, Math.round(vh * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.hypot(cx, cy);
  const gr = g.createRadialGradient(cx, cy, r * inner, cx, cy, r);
  gr.addColorStop(0, `rgba(${rgb},0)`);
  gr.addColorStop(1, `rgba(${rgb},${a1})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  return Texture.from(c);
}

export interface ScreenFxFrame {
  vw: number;
  vh: number;
  time: number;
  night: number;
  storm: number;
  /** Cold edge alpha (prototype coldA, before the storm pulse). */
  coldA: number;
  /** Hurt edge alpha (0 = none). */
  hurtA: number;
  flash: number;
}

export class ScreenFx {
  readonly view = new Container();
  private readonly warm = new Sprite(verticalTexture(1, 0));
  private readonly cool = new Sprite(verticalTexture(0, 1));
  private readonly aurora = new Pen();
  private readonly white = new Sprite(Texture.WHITE);
  private readonly snowLayer = new Container();
  private readonly flakes: Flake[] = [];
  private readonly flakeSprites: Sprite[] = [];
  private readonly disc = discTexture();
  private readonly vignette = new Sprite();
  private readonly cold = new Sprite();
  private readonly hurt = new Sprite();
  private readonly flash = new Sprite(Texture.WHITE);
  private vw = 0;
  private vh = 0;
  private streaks = false;

  /** `snow`: share of the flakes drawn (the low graphics tier draws fewer, M8; `setSnow` later). */
  constructor(
    initW: number,
    initH: number,
    private snow = 1,
  ) {
    this.view.eventMode = 'none';
    this.warm.tint = 0xffbe8c;
    this.cool.tint = 0x4678be;
    this.white.tint = 0xe1ecf8;
    this.flash.tint = 0xffbe82;
    this.cold.tint = 0xc8ebff;
    this.hurt.tint = 0xc8143c;
    this.view.addChild(
      this.warm,
      this.cool,
      this.aurora.view,
      this.white,
      this.snowLayer,
      this.vignette,
      this.cold,
      this.hurt,
      this.flash,
    );
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    for (let i = 0; i < SNOW_N; i++) {
      this.flakes.push({
        x: rand(0, initW),
        y: rand(0, initH),
        z: rand(0.4, 1.25),
        r: rand(0.8, 2.4),
        p: rand(0, TAU),
      });
      const s = new Sprite(this.disc);
      s.anchor.set(0.5);
      this.flakeSprites.push(s);
      this.snowLayer.addChild(s);
    }
  }

  private resize(vw: number, vh: number): void {
    if (vw === this.vw && vh === this.vh) return;
    this.vw = vw;
    this.vh = vh;
    for (const s of [this.vignette, this.cold, this.hurt]) {
      if (s.texture && s.texture !== Texture.EMPTY) s.texture.destroy(true);
    }
    this.vignette.texture = edgeTexture(vw, vh, 0.35, '6,14,24', 0.55);
    const edge = edgeTexture(vw, vh, 0.45, '255,255,255', 1);
    this.cold.texture = edge;
    // share the same alpha profile for the hurt edge (separate texture so destroy stays simple)
    this.hurt.texture = edgeTexture(vw, vh, 0.45, '255,255,255', 1);
    for (const s of [this.warm, this.cool, this.white, this.vignette, this.cold, this.hurt, this.flash]) {
      s.width = vw;
      s.height = vh;
    }
  }

  /** Prototype updSnow: wind drift plus parallax against the camera motion (screen px). */
  updateSnow(
    dt: number,
    time: number,
    storm: number,
    camDx: number,
    camDy: number,
    vw: number,
    vh: number,
  ): void {
    const vx = 18 + storm * 420;
    const vy = 46 + storm * 160;
    for (const d of this.flakes) {
      d.x += (vx * d.z + Math.sin(time * 0.8 + d.p) * 14) * dt - camDx * d.z * 0.6;
      d.y += vy * d.z * dt - camDy * d.z * 0.6;
      if (d.x > vw + 20) d.x -= vw + 40;
      if (d.x < -20) d.x += vw + 40;
      if (d.y > vh + 20) d.y -= vh + 40;
      if (d.y < -20) d.y += vh + 40;
    }
  }

  /** Draw a smaller share of the flakes from now on (the game lightens itself on a slow device). */
  setSnow(share: number): void {
    this.snow = Math.min(this.snow, Math.max(0, share));
  }

  draw(f: ScreenFxFrame): void {
    this.resize(f.vw, f.vh);
    const { night, storm: ti, time } = f;
    // Colour grade. The prototype uses a soft-light gradient (warm top, cool bottom); soft-light
    // needs a backbuffer copy on WebGL, so it is approximated by low-alpha normal tints.
    this.warm.alpha = 0.16 * (1 - night * 0.6) * (1 - ti) * 0.35;
    this.cool.alpha = 0.24 * 0.25;

    this.aurora.begin();
    if (night > 0.35 && ti < 0.6) this.drawAurora(((night - 0.35) / 0.65) * (1 - ti / 0.6), f.vw, f.vh, time);
    this.aurora.end();

    this.white.visible = ti > 0.02;
    this.white.alpha = 0.3 * ti;

    this.drawSnow(ti);

    const coldA = f.coldA;
    this.cold.visible = coldA > 0.01;
    this.cold.alpha = Math.max(0, Math.min(1, coldA + 0.08 * Math.sin(time * 3) * ti));
    this.hurt.visible = f.hurtA > 0;
    this.hurt.alpha = Math.min(1, f.hurtA);
    this.flash.visible = f.flash > 0;
    this.flash.alpha = f.flash * 0.28;
  }

  private drawAurora(a: number, vw: number, vh: number, t: number): void {
    const g = this.aurora;
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const base = vh * (0.1 + k * 0.07);
      const col = k === 1 ? '170,120,255' : '90,255,190';
      for (const lw of [70, 36, 14]) {
        g.strokeStyle = `rgba(${col},${a * (lw === 14 ? 0.07 : 0.045)})`;
        g.lineWidth = lw;
        g.beginPath();
        for (let x = -20; x <= vw + 20; x += 20) {
          const y =
            base + Math.sin(x * 0.004 + t * 0.25 + k * 1.7) * 38 + Math.sin(x * 0.011 + t * 0.6 + k) * 12;
          if (x === -20) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
    }
    g.globalCompositeOperation = 'source-over';
  }

  private drawSnow(ti: number): void {
    const n = Math.floor(SNOW_N * this.snow * (0.45 + 0.55 * Math.max(ti, 0.3)));
    const streaks = ti > 0.3;
    if (streaks !== this.streaks) {
      this.streaks = streaks;
      for (const s of this.flakeSprites) {
        s.texture = streaks ? Texture.WHITE : this.disc;
        s.anchor.set(streaks ? 0 : 0.5, 0.5);
        s.rotation = 0;
      }
    }
    const tw = Texture.WHITE.width || 1;
    const th = Texture.WHITE.height || 1;
    for (let i = 0; i < SNOW_N; i++) {
      const s = this.flakeSprites[i]!;
      if (i >= n) {
        s.visible = false;
        continue;
      }
      const d = this.flakes[i]!;
      s.visible = true;
      s.position.set(d.x, d.y);
      const a = 0.55 + 0.45 * d.z;
      if (streaks) {
        const dx = -(18 + ti * 30) * d.z;
        const dy = -8 * d.z * ti;
        s.rotation = Math.atan2(dy, dx);
        s.scale.set(Math.hypot(dx, dy) / tw, (d.r * d.z) / th);
        s.alpha = a * 0.8;
      } else {
        s.scale.set((2 * d.r * d.z) / DISC);
        s.alpha = a;
      }
    }
  }

  destroy(): void {
    this.aurora.view.destroy({ children: true });
    for (const s of [this.vignette, this.cold, this.hurt]) s.texture?.destroy(true);
    this.warm.texture.destroy(true);
    this.cool.texture.destroy(true);
    this.disc.destroy(true);
    this.view.destroy({ children: true });
  }
}
