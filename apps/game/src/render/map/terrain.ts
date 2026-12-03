/**
 * World map terrain (prototype `WM.buildTerrain`), painted once into half-resolution canvases.
 *
 * - Local play: the prototype's single 2600 × 1900 map, bit for bit (same random stream and draw
 *   order), region names included.
 * - Online: one canvas per sector of the state. The background gradient spans the whole state and
 *   rivers run the full height of each sector column, so neighbouring sectors meet without seams;
 *   mountains and woods that reach over a sector edge are painted by both sectors. The dashed state
 *   border is drawn on the state's outer edges only.
 */
import { t } from '@thawline/content';
import {
  hashString,
  mulberry32,
  protoTerrainSeed,
  sectorDefs,
  sectorSeed,
  stateSize,
  type Features,
  type Rng,
  type StateShape,
} from '@thawline/shared';

const TAU = Math.PI * 2;
/** Terrain canvases are painted at half the map's resolution. */
export const TERRAIN_SCALE = 0.5;

type R2 = (a: number, b: number) => number;
const rangeOf =
  (r: Rng): R2 =>
  (a, b) =>
    a + r() * (b - a);

function background(
  g: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  w: number,
  h: number,
  W: number,
  H: number,
) {
  const gr = g.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, '#d7e6f1');
  gr.addColorStop(0.5, '#c4d8e7');
  gr.addColorStop(1, '#b2c9dc');
  g.fillStyle = gr;
  g.fillRect(x0, y0, w, h);
}

function blobs(
  g: CanvasRenderingContext2D,
  R: R2,
  r: Rng,
  x0: number,
  y0: number,
  w: number,
  h: number,
  n: number,
) {
  for (let i = 0; i < n; i++) {
    const x = x0 + R(0, w);
    const y = y0 + R(0, h);
    const rad = R(60, 280);
    const q = g.createRadialGradient(x, y, 0, x, y, rad);
    const lt = r() < 0.55;
    q.addColorStop(0, lt ? 'rgba(255,255,255,.22)' : 'rgba(120,150,180,.13)');
    q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

function streaks(
  g: CanvasRenderingContext2D,
  R: R2,
  x0: number,
  y0: number,
  w: number,
  h: number,
  n: number,
) {
  g.strokeStyle = 'rgba(255,255,255,.35)';
  g.lineWidth = 2;
  for (let i = 0; i < n; i++) {
    const x = x0 + R(0, w);
    const y = y0 + R(0, h);
    const l = R(14, 40);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + l * 0.5, y - 3, x + l, y);
    g.stroke();
  }
}

/** A river: quadratic segments from (x, y), heading down (dir 1) or up (dir −1). */
interface River {
  x: number;
  y: number;
  lw: number;
  segs: [number, number, number, number][];
}

function riverPath(R: R2, lw: number, x: number, y: number, dir: number, n: number, untilY?: number): River {
  const segs: River['segs'] = [];
  const sx = x;
  const sy = y;
  for (let k = 0; untilY === undefined ? k < n : dir > 0 ? y < untilY : y > untilY; k++) {
    const nx = x + R(-380, 380);
    const ny = y + dir * R(250, 420);
    segs.push([(x + nx) / 2 + R(-160, 160), (y + ny) / 2, nx, ny]);
    x = nx;
    y = ny;
    if (k > 200) break;
  }
  return { x: sx, y: sy, lw, segs };
}

function paintRiver(g: CanvasRenderingContext2D, rv: River) {
  g.strokeStyle = 'rgba(150,200,235,.55)';
  g.lineWidth = rv.lw;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(rv.x, rv.y);
  for (const s of rv.segs) g.quadraticCurveTo(s[0], s[1], s[2], s[3]);
  g.stroke();
  g.strokeStyle = 'rgba(235,248,255,.6)';
  g.lineWidth = 3;
  g.stroke();
}

function lakes(g: CanvasRenderingContext2D, F: Features, rFor: (i: number) => R2) {
  F.lakes.forEach((l, i) => {
    const R = rFor(i);
    g.save();
    g.translate(l.x, l.y);
    g.rotate(l.a);
    g.fillStyle = 'rgba(255,255,255,.7)';
    g.beginPath();
    g.ellipse(0, 4, l.rx + 10, l.ry + 10, 0, 0, TAU);
    g.fill();
    const lg = g.createLinearGradient(0, -l.ry, 0, l.ry);
    lg.addColorStop(0, '#9fd2ee');
    lg.addColorStop(1, '#5f9fcc');
    g.fillStyle = lg;
    g.beginPath();
    g.ellipse(0, 0, l.rx, l.ry, 0, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.lineWidth = 2;
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      let px = R(-l.rx * 0.6, l.rx * 0.6);
      let py = R(-l.ry * 0.6, l.ry * 0.6);
      g.moveTo(px, py);
      for (let j = 0; j < 3; j++) {
        px += R(-30, 30);
        py += R(-20, 20);
        g.lineTo(px, py);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.beginPath();
    g.ellipse(-l.rx * 0.3, -l.ry * 0.35, l.rx * 0.35, l.ry * 0.18, -0.2, 0, TAU);
    g.fill();
    g.restore();
  });
}

function mountains(g: CanvasRenderingContext2D, F: Features) {
  for (const m of F.mts)
    for (const p of m.pk) {
      const s = p.s;
      g.fillStyle = 'rgba(60,80,100,.18)';
      g.beginPath();
      g.ellipse(p.x + s * 0.3, p.y + 4, s * 0.9, s * 0.22, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#8ea4b8';
      g.beginPath();
      g.moveTo(p.x - s, p.y);
      g.lineTo(p.x, p.y - s * 1.25);
      g.lineTo(p.x + s, p.y);
      g.closePath();
      g.fill();
      g.fillStyle = '#6d8499';
      g.beginPath();
      g.moveTo(p.x, p.y - s * 1.25);
      g.lineTo(p.x + s, p.y);
      g.lineTo(p.x + s * 0.15, p.y);
      g.closePath();
      g.fill();
      g.fillStyle = '#f4f9fd';
      g.beginPath();
      g.moveTo(p.x - s * 0.42, p.y - s * 0.72);
      g.lineTo(p.x, p.y - s * 1.25);
      g.lineTo(p.x + s * 0.42, p.y - s * 0.72);
      g.lineTo(p.x + s * 0.2, p.y - s * 0.8);
      g.lineTo(p.x, p.y - s * 0.66);
      g.lineTo(p.x - s * 0.2, p.y - s * 0.8);
      g.closePath();
      g.fill();
    }
}

function woods(g: CanvasRenderingContext2D, F: Features) {
  for (const w of F.woods)
    for (const tr of w.tr) {
      const s = tr.s;
      g.fillStyle = 'rgba(40,60,70,.2)';
      g.beginPath();
      g.ellipse(tr.x + 2, tr.y + 1, s * 0.6, s * 0.2, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#3e6b5c';
      g.beginPath();
      g.moveTo(tr.x - s * 0.55, tr.y);
      g.lineTo(tr.x, tr.y - s * 1.5);
      g.lineTo(tr.x + s * 0.55, tr.y);
      g.closePath();
      g.fill();
      g.fillStyle = '#2f5649';
      g.beginPath();
      g.moveTo(tr.x, tr.y - s * 1.5);
      g.lineTo(tr.x + s * 0.55, tr.y);
      g.lineTo(tr.x + s * 0.1, tr.y);
      g.closePath();
      g.fill();
      g.fillStyle = '#f2f8fc';
      g.beginPath();
      g.moveTo(tr.x - s * 0.25, tr.y - s * 0.95);
      g.lineTo(tr.x, tr.y - s * 1.5);
      g.lineTo(tr.x + s * 0.25, tr.y - s * 0.95);
      g.closePath();
      g.fill();
    }
}

function canvasFor(w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * TERRAIN_SCALE);
  c.height = Math.ceil(h * TERRAIN_SCALE);
  const g = c.getContext('2d')!;
  g.scale(TERRAIN_SCALE, TERRAIN_SCALE);
  return { c, g };
}

/** The prototype's terrain for local play (2600 × 1900 map units). */
export function paintProtoTerrain(seed: number, F: Features, MW: number, MH: number): HTMLCanvasElement {
  const { c, g } = canvasFor(MW, MH);
  const r = mulberry32(protoTerrainSeed(seed));
  const R = rangeOf(r);
  background(g, 0, 0, MW, MH, MW, MH);
  blobs(g, R, r, 0, 0, MW, MH, 170);
  streaks(g, R, 0, 0, MW, MH, 260);
  for (let i = 0; i < 4; i++) {
    // prototype: rivers start at the top or bottom edge and wander five segments
    const lw = R(10, 18);
    const x = R(0, MW);
    paintRiver(g, riverPath(R, lw, x, i % 2 ? 0 : MH, i % 2 ? 1 : -1, 5));
  }
  lakes(g, F, () => R);
  mountains(g, F);
  woods(g, F);
  g.strokeStyle = 'rgba(70,110,150,.35)';
  g.lineWidth = 4;
  g.setLineDash([22, 14]);
  g.strokeRect(40, 40, MW - 80, MH - 80);
  g.setLineDash([]);
  g.font = '900 64px Cinzel, serif';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(60,95,130,.16)';
  const names: [number, number][] = [
    [0.22, 0.18],
    [0.8, 0.2],
    [0.2, 0.84],
    [0.78, 0.85],
  ];
  names.forEach(([fx, fy], i) => g.fillText(t(`world.region.${i}` as 'world.region.0'), MW * fx, MH * fy));
  return c;
}

/** Rivers of one sector column: two per column, running the state's full height. */
function columnRivers(s: StateShape, sx: number, x0: number, w: number, H: number): River[] {
  const r = mulberry32((s.seed ^ hashString(`river:${sx}`)) >>> 0);
  const R = rangeOf(r);
  const out: River[] = [];
  for (let i = 0; i < 2; i++) {
    const down = (i + sx) % 2 === 1;
    const lw = R(10, 18);
    out.push(riverPath(R, lw, x0 + R(0, w), down ? 0 : H, down ? 1 : -1, 0, down ? H + 400 : -400));
  }
  return out;
}

/** One online sector's terrain (`WORLD.sector` size), in state coordinates. */
export function paintSectorTerrain(
  s: StateShape,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
): HTMLCanvasElement {
  const { w: W, h: H } = stateSize(s);
  const { c, g } = canvasFor(sw, sh);
  const x0 = sx * sw;
  const y0 = sy * sh;
  g.translate(-x0, -y0);
  const r = mulberry32((sectorSeed(s.seed, sx, sy) ^ 0x27d4eb2d) >>> 0);
  const R = rangeOf(r);
  background(g, x0, y0, sw, sh, W, H);
  blobs(g, R, r, x0, y0, sw, sh, 170);
  streaks(g, R, x0, y0, sw, sh, 260);
  for (let dx = -1; dx <= 1; dx++) {
    const cx = sx + dx;
    if (cx < 0 || cx >= s.sectorsX) continue;
    for (const rv of columnRivers(s, cx, cx * sw, sw, H)) paintRiver(g, rv);
  }
  const near: Features[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const nx = sx + dx;
      const ny = sy + dy;
      if (nx < 0 || ny < 0 || nx >= s.sectorsX || ny >= s.sectorsY) continue;
      near.push(sectorDefs(s.seed, nx, ny).features);
    }
  for (const F of near)
    lakes(g, F, (i) =>
      rangeOf(mulberry32((hashString(`lake:${F.lakes[i]!.x | 0}:${F.lakes[i]!.y | 0}`) ^ s.seed) >>> 0)),
    );
  for (const F of near) mountains(g, F);
  for (const F of near) woods(g, F);
  // the state's outer border
  g.strokeStyle = 'rgba(70,110,150,.35)';
  g.lineWidth = 4;
  g.setLineDash([22, 14]);
  g.beginPath();
  const m = 40;
  if (sy === 0) {
    g.moveTo(x0, m);
    g.lineTo(x0 + sw, m);
  }
  if (sy === s.sectorsY - 1) {
    g.moveTo(x0, H - m);
    g.lineTo(x0 + sw, H - m);
  }
  if (sx === 0) {
    g.moveTo(m, y0);
    g.lineTo(m, y0 + sh);
  }
  if (sx === s.sectorsX - 1) {
    g.moveTo(W - m, y0);
    g.lineTo(W - m, y0 + sh);
  }
  g.stroke();
  g.setLineDash([]);
  return c;
}
