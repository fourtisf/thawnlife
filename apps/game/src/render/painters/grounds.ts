/**
 * World ground textures (prototype GROUNDS + drawDeepGround): a frozen snowfield and the thawed
 * earth revealed under the heat mask, both world-sized (W×H px, or a fraction on the low tier). buildGrounds() paints with
 * Math.random (cosmetic, as in the prototype). The deep-ice decals are then painted onto the frozen
 * ground with the *seeded* RNG continued from city generation, exactly like the prototype's boot
 * order (genNoise → initWorld → buildGrounds → drawDeepGround), so every client sees the same zones.
 */
import { H, W, type CityLayout, type DeepZone, type Rng } from '@thawline/shared';
import { TAU, makeCanvas } from '../ctx';

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const irand = (a: number, b: number): number => Math.floor(a + Math.random() * (b - a + 1));

export interface GroundCanvases {
  frozen: HTMLCanvasElement;
  thawed: HTMLCanvasElement;
}

function paintFrozen(g: CanvasRenderingContext2D): void {
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#e3eef6');
  bg.addColorStop(0.5, '#d3e2ee');
  bg.addColorStop(1, '#c3d5e4');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 360; i++) {
    const x = rand(0, W);
    const y = rand(0, H);
    const r = rand(50, 240);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, Math.random() < 0.55 ? 'rgba(255,255,255,0.5)' : 'rgba(120,160,200,0.18)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 140; i++) {
    const x = rand(0, W);
    const y = rand(0, H);
    const rx = rand(40, 140);
    const ry = rx * rand(0.25, 0.45);
    const gr = g.createLinearGradient(0, y - ry, 0, y + ry);
    gr.addColorStop(0, 'rgba(255,255,255,0.75)');
    gr.addColorStop(1, 'rgba(150,185,215,0.35)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(x, y, rx, ry, rand(-0.3, 0.3), 0, TAU);
    g.fill();
  }
  g.strokeStyle = 'rgba(140,180,215,0.45)';
  g.lineCap = 'round';
  for (let i = 0; i < 160; i++) {
    let x = rand(0, W);
    let y = rand(0, H);
    g.lineWidth = rand(0.8, 1.8);
    g.beginPath();
    g.moveTo(x, y);
    // The prototype re-rolls the bound every iteration (`k<irand(3,6)`); kept for fidelity.
    for (let k = 0; k < irand(3, 6); k++) {
      x += rand(-30, 30);
      y += rand(-20, 20);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const x = rand(100, W - 100);
    const y = rand(100, H - 100);
    const rx = rand(60, 150);
    const ry = rx * rand(0.45, 0.7);
    const gr = g.createRadialGradient(x, y, 0, x, y, rx);
    gr.addColorStop(0, 'rgba(170,215,240,0.55)');
    gr.addColorStop(0.8, 'rgba(150,200,235,0.4)');
    gr.addColorStop(1, 'rgba(150,200,235,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(x, y, rx, ry, rand(0, 3), 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.6)';
    g.lineWidth = 1.2;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.moveTo(x + rand(-rx * 0.6, rx * 0.6), y + rand(-ry * 0.5, ry * 0.5));
      g.lineTo(x + rand(-rx * 0.6, rx * 0.6), y + rand(-ry * 0.5, ry * 0.5));
      g.stroke();
    }
  }
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 1;
  for (let i = 0; i < 900; i++) {
    const x = rand(0, W);
    const y = rand(0, H);
    const l = rand(10, 40);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + l, y + l * 0.12);
    g.stroke();
  }
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = Math.random() < 0.7 ? 'rgba(255,255,255,0.9)' : 'rgba(170,210,240,0.7)';
    g.fillRect(rand(0, W), rand(0, H), rand(0.8, 1.8), rand(0.8, 1.8));
  }
  const eg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) / 2);
  eg.addColorStop(0, 'rgba(0,0,0,0)');
  eg.addColorStop(1, 'rgba(60,90,130,0.3)');
  g.fillStyle = eg;
  g.fillRect(0, 0, W, H);
}

function paintThawed(g: CanvasRenderingContext2D): void {
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#94805f');
  bg.addColorStop(0.5, '#857256');
  bg.addColorStop(1, '#77654c');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 420; i++) {
    const x = rand(0, W);
    const y = rand(0, H);
    const r = rand(40, 180);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const pick = Math.random();
    gr.addColorStop(
      0,
      pick < 0.45 ? 'rgba(130,155,85,0.42)' : pick < 0.7 ? 'rgba(60,45,30,0.25)' : 'rgba(180,150,105,0.25)',
    );
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 9000; i++) {
    const x = rand(0, W);
    const y = rand(0, H);
    g.strokeStyle = `rgba(${irand(120, 170)},${irand(130, 160)},${irand(70, 100)},${rand(0.35, 0.7)})`;
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + rand(-2, 2), y - 3, x + rand(-3, 3), y - rand(4, 9));
    g.stroke();
  }
  for (let i = 0; i < 220; i++) {
    const x = rand(0, W);
    const y = rand(0, H);
    const rx = rand(10, 34);
    const ry = rx * 0.45;
    const gr = g.createLinearGradient(0, y - ry, 0, y + ry);
    gr.addColorStop(0, 'rgba(120,170,200,0.55)');
    gr.addColorStop(1, 'rgba(60,90,110,0.55)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(x - rx * 0.3, y - ry * 0.3, rx * 0.35, ry * 0.25, 0, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = `rgba(${irand(110, 150)},${irand(100, 130)},${irand(90, 115)},0.75)`;
    g.beginPath();
    g.ellipse(rand(0, W), rand(0, H), rand(1.5, 4), rand(1, 2.6), 0, 0, TAU);
    g.fill();
  }
  const fc = ['#ffcf7a', '#ff9a6a', '#e8e0ff', '#ffffff'] as const;
  for (let i = 0; i < 600; i++) {
    const x = rand(0, W);
    const y = rand(0, H);
    g.fillStyle = fc[irand(0, fc.length - 1)]!;
    g.beginPath();
    g.arc(x, y, rand(1.2, 2), 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 300; i++) {
    const x = rand(0, W);
    const y = rand(0, H);
    g.fillStyle = 'rgba(240,248,255,0.55)';
    g.beginPath();
    g.ellipse(x, y, rand(4, 12), rand(2, 4), 0, 0, TAU);
    g.fill();
  }
}

/**
 * Paint the deep-ice zones onto the frozen ground (prototype `drawDeepGround`). `rng` must be the
 * seeded generator continued from city generation; it is consumed (320 draws per zone).
 */
export function drawDeepGround(frozen: HTMLCanvasElement, deeps: readonly DeepZone[], rng: Rng): void {
  const srand = (a: number, b: number): number => a + rng() * (b - a);
  const g = frozen.getContext('2d')!;
  for (const d of deeps) {
    const gr = g.createRadialGradient(d.x, d.y, 10, d.x, d.y, d.r * 1.15);
    gr.addColorStop(0, d.need >= 7 ? 'rgba(70,140,215,0.85)' : 'rgba(110,185,235,0.8)');
    gr.addColorStop(0.75, d.need >= 7 ? 'rgba(90,160,225,0.55)' : 'rgba(140,205,240,0.5)');
    gr.addColorStop(1, 'rgba(150,210,240,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(d.x, d.y, d.r * 1.15, 0, TAU);
    g.fill();
    for (let k = 0; k < 60; k++) {
      const a = srand(0, TAU);
      const r = srand(0, d.r * 0.95);
      const x = d.x + Math.cos(a) * r;
      const y = d.y + Math.sin(a) * r;
      const s = srand(4, 13);
      g.fillStyle = k % 3 ? 'rgba(220,245,255,0.75)' : 'rgba(60,130,200,0.6)';
      g.beginPath();
      g.moveTo(x, y - s);
      g.lineTo(x + s * 0.4, y);
      g.lineTo(x, y + s * 0.5);
      g.lineTo(x - s * 0.4, y);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = 1.4;
    for (let k = 0; k < 14; k++) {
      let x = d.x + srand(-d.r * 0.7, d.r * 0.7);
      let y = d.y + srand(-d.r * 0.6, d.r * 0.6);
      g.beginPath();
      g.moveTo(x, y);
      for (let j = 0; j < 4; j++) {
        x += srand(-22, 22);
        y += srand(-16, 16);
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }
}

/**
 * Paint both ground canvases and the deep-ice decals. Consumes `rng` (defaults to `layout.rng`, the
 * seeded generator continued from `generateCity`): call once per city layout. `scale` sizes the
 * canvases (1 = one pixel per world px; the low graphics tier paints at 0.5, a quarter of the
 * memory and upload, M8); the painters keep working in world px.
 */
export function buildGrounds(layout: CityLayout, rng: Rng = layout.rng, scale = 1): GroundCanvases {
  const s = scale > 0 ? scale : 1;
  const ctxAt = (c: HTMLCanvasElement) => {
    const g = c.getContext('2d')!;
    g.setTransform(s, 0, 0, s, 0, 0);
    return g;
  };
  const frozen = makeCanvas(Math.round(W * s), Math.round(H * s));
  paintFrozen(ctxAt(frozen));
  const thawed = makeCanvas(Math.round(W * s), Math.round(H * s));
  paintThawed(ctxAt(thawed));
  // the frozen canvas's context keeps the transform for the decals
  drawDeepGround(frozen, layout.deeps, rng);
  return { frozen, thawed };
}
