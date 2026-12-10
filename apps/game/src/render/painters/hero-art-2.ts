/**
 * Hero busts, second wave: Kenji (the ash samurai), Solenne (the sun paladin), Torvin (the wolf
 * warden) and Zara (the alchemist). Painted with the kit in `hero-art.ts`, in the same 100×100
 * space and chunky cartoon style. hero-art imports this file back, so the top level here only
 * declares functions and plain constants (the kit is only touched inside the painters).
 */
import { shade } from './fighters';
import {
  SKIN,
  brow,
  bump,
  bustTime,
  cyc,
  ellipse,
  eye,
  fill,
  glowAt,
  hairShadow,
  hand,
  head,
  headPath,
  ink,
  lin,
  metal,
  mouth,
  neck,
  nose,
  rad,
  rimLight,
  rivet,
  rnd,
  shine,
  torso,
  torsoPath,
  twinkle,
  wave,
  type EyeOpts,
  type G,
} from './hero-art';

const TAU = Math.PI * 2;

type Pt = readonly [number, number, number?];

// ------------------------------------------------------------------ shared bits

/** `v` wrapped into −m … 100 + m (a particle leaving one edge comes back at the other). */
function wrap(v: number, m: number): number {
  const s = 100 + 2 * m;
  return ((((v + m) % s) + s) % s) - m;
}

/** A thick line with an ink edge: `path` is traced twice, the ink first. */
function tube(g: G, path: () => void, w: number, col: string | CanvasGradient, edge = 1.1): void {
  path();
  ink(g, w + edge * 2);
  path();
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}

/**
 * A closed outline through `pts` with a pointed tuft of fur on every side, bulging `b` (or the
 * point's own third value) to the left of the direction of travel: list the points clockwise on
 * screen and the tufts stick outward.
 */
function tufts(g: G, pts: readonly Pt[], b: number): void {
  g.beginPath();
  const n = pts.length;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % n] ?? p;
    const [x0, y0] = p;
    const [x1, y1] = q;
    if (i === 0) g.moveTo(x0, y0);
    const bb = p[2] ?? b;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    const nx = (dy / l) * bb;
    const ny = (-dx / l) * bb;
    g.quadraticCurveTo(
      x0 + dx * 0.2 + nx * 0.9,
      y0 + dy * 0.2 + ny * 0.9,
      x0 + dx * 0.62 + nx,
      y0 + dy * 0.62 + ny,
    );
    g.quadraticCurveTo(x0 + dx * 0.8 + nx * 0.15, y0 + dy * 0.8 + ny * 0.15, x1, y1);
  });
  g.closePath();
}

/** A smooth path through `pts` (quadratic curves through the midpoints), not closed. */
function smooth(g: G, pts: readonly (readonly [number, number])[], move = true): void {
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return;
  if (move) g.moveTo(first[0], first[1]);
  else g.lineTo(first[0], first[1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    if (!p || !q) continue;
    g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  g.lineTo(last[0], last[1]);
}

/** A cloth tail streaming from (x, y) along `ang`: it ripples and twists, more toward its forked tip. */
function ribbon(
  g: G,
  x: number,
  y: number,
  ang: number,
  len: number,
  w: number,
  ph: number,
  curl: number,
  col: string,
): void {
  const T = bustTime();
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const n = 12;
  const L: [number, number][] = [];
  const R: [number, number][] = [];
  const C: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const off = curl * s * s + 3.2 * s * Math.sin(T * 7.5 + ph - s * 4.6);
    const px = x + ca * len * s - sa * off;
    const py = y + sa * len * s + ca * off;
    const hw = (w / 2) * (0.55 + 0.45 * Math.abs(Math.cos(s * 2.3 - T * 5.2 + ph)));
    C.push([px, py]);
    L.push([px - sa * hw, py + ca * hw]);
    R.push([px + sa * hw, py - ca * hw]);
  }
  const tip = C[n] ?? [x, y];
  const pre = C[n - 1] ?? [x, y];
  const dl = Math.hypot(tip[0] - pre[0], tip[1] - pre[1]) || 1;
  const notch: [number, number] = [
    tip[0] - ((tip[0] - pre[0]) / dl) * w * 0.8,
    tip[1] - ((tip[1] - pre[1]) / dl) * w * 0.8,
  ];
  g.beginPath();
  smooth(g, L);
  g.lineTo(notch[0], notch[1]);
  smooth(g, R.slice().reverse(), false);
  g.closePath();
  fill(
    g,
    lin(g, x, y, tip[0], tip[1], [
      [0, shade(col, -0.35)],
      [0.45, col],
      [1, shade(col, 0.12)],
    ]),
    1.3,
  );
  // a fold line down the middle
  g.beginPath();
  smooth(g, C.slice(1, n - 1));
  ink(g, 0.7, 'rgba(90,10,20,0.45)');
}

/** A three-tongued flame centred on (x, y), `s` its scale (Kenji's crest). */
function flamePath(g: G, x: number, y: number, s: number): void {
  const b = (a: number, c: number, d: number, e: number, f: number, h: number): void =>
    g.bezierCurveTo(x + a * s, y + c * s, x + d * s, y + e * s, x + f * s, y + h * s);
  g.beginPath();
  g.moveTo(x, y + 5);
  b(-4.6, 5, -5.6, 0.5, -3.8, -3.4);
  b(-3.2, -1.4, -2.4, -0.6, -1.7, -0.9);
  b(-2.4, -3.6, -1, -5.2, 0, -7);
  b(1, -5.2, 2.4, -3.6, 1.8, -0.9);
  b(2.6, -0.6, 3.4, -1.4, 4, -3.4);
  b(5.8, 0.5, 4.6, 5, 0, 5);
  g.closePath();
}

// ------------------------------------------------------------------ Kenji Ashblade

export function kenji(g: G): void {
  const sk = SKIN.tan;
  const T = bustTime();
  const red = '#c8303a';
  const gold = '#f0c050';
  const hair = '#2a2230';
  // heat shimmering up behind him
  glowAt(g, 50, 44, 44, 'rgba(255,90,40,0.5)', 0.8 + 0.2 * wave(2.1));
  // the headband's two long tails streaming out from the knot behind his head
  ribbon(g, 63, 36, 0.22, 27, 4.2, 1.9, -3, '#b8283a');
  ribbon(g, 63, 33.5, -0.22, 31, 4.8, 0, 4, '#e0404a');
  // black robe, the white collar crossing at the throat
  torso(g, '#2c1e28', 3);
  g.beginPath();
  g.moveTo(40.5, 67);
  g.lineTo(59.5, 67);
  g.lineTo(50, 82);
  g.closePath();
  fill(
    g,
    lin(g, 0, 66, 0, 82, [
      [0, shade(sk, -0.35)],
      [1, shade(sk, -0.08)],
    ]),
    1.2,
  );
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 15.5, 69.5);
    g.lineTo(50 + sd * 9, 66.5);
    g.lineTo(50 - sd * 2, 83);
    g.lineTo(50 - sd * 1, 95);
    g.lineTo(50 + sd * 4, 95);
    g.closePath();
    fill(
      g,
      lin(g, 50 + sd * 15, 66, 50, 92, [
        [0, '#ffffff'],
        [1, '#c4bccc'],
      ]),
      1.3,
    );
  }
  // the lacquered breastplate: black, laced in crimson, a gold trim and the flame crest
  const doPath = (): void => {
    g.beginPath();
    g.moveTo(23, 101);
    g.bezierCurveTo(23.5, 93, 27, 88, 35, 86.5);
    g.quadraticCurveTo(50, 83.5, 65, 86.5);
    g.bezierCurveTo(73, 88, 76.5, 93, 77, 101);
    g.closePath();
  };
  doPath();
  fill(
    g,
    lin(g, 30, 84, 70, 101, [
      [0, '#4a3442'],
      [0.45, '#1e1218'],
      [1, '#0c0608'],
    ]),
    1.5,
  );
  g.save();
  doPath();
  g.clip();
  g.strokeStyle = 'rgba(210,50,60,0.75)';
  g.lineWidth = 1;
  for (const y of [92.5, 98]) {
    g.beginPath();
    g.moveTo(20, y + 1.5);
    g.quadraticCurveTo(50, y - 3, 80, y + 1.5);
    g.stroke();
  }
  shine(g, 50, 100, 25, 13, 0, 0.3);
  g.restore();
  tube(
    g,
    () => {
      g.beginPath();
      g.moveTo(24.5, 92);
      g.bezierCurveTo(27.5, 88.5, 30.5, 87.2, 35, 86.5);
      g.quadraticCurveTo(50, 83.5, 65, 86.5);
      g.bezierCurveTo(69.5, 87.2, 72.5, 88.5, 75.5, 92);
    },
    1.3,
    gold,
    0.6,
  );
  glowAt(g, 50, 93, 9, 'rgba(255,170,60,0.6)', 0.5 + 0.3 * wave(2.4));
  flamePath(g, 50, 93.5, 0.95);
  fill(g, metal(g, 45, 87, 55, 99, '#f0b840'), 1.1);
  flamePath(g, 50, 94.6, 0.42);
  g.fillStyle = '#c8303a';
  g.fill();
  // the layered shoulder guards: crimson lacquer plates laced with gold
  for (const sd of [-1, 1] as const) {
    g.save();
    g.translate(50 + sd * 35, 69);
    g.rotate(sd * 0.22);
    g.scale(sd, 1);
    for (let k = 2; k >= 0; k--) {
      const y0 = k * 7;
      const x0 = -12 + k * 0.8;
      const x1 = 15 + k * 0.6;
      const lame = (): void => {
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo((x0 + x1) / 2, y0 - 2.2, x1, y0);
        g.lineTo(x1 + 0.4, y0 + 8.6);
        g.quadraticCurveTo((x0 + x1) / 2, y0 + 10.8, x0 + 0.3, y0 + 8.6);
        g.closePath();
      };
      lame();
      fill(
        g,
        lin(g, 0, y0 - 2, 0, y0 + 10, [
          [0, '#ff7a6a'],
          [0.35, red],
          [1, '#5a0a14'],
        ]),
        1.4,
      );
      g.beginPath();
      g.moveTo(x0 + 2, y0 + 1.2);
      g.quadraticCurveTo((x0 + x1) / 2, y0 - 0.8, x1 - 2, y0 + 1.2);
      ink(g, 0.9, 'rgba(255,225,205,0.55)');
      // the lacing: a row of gold knots along each lame
      for (const fr of [0.1, 0.27, 0.44, 0.61, 0.78, 0.95]) {
        const x = x0 + (x1 - x0) * fr;
        const yt = y0 - 2.2 * Math.sin(fr * Math.PI) * 0.9;
        ellipse(g, x, yt + 3.4, 0.95, 1.2);
        fill(g, gold, 0.6);
      }
      if (k === 2) {
        g.beginPath();
        g.moveTo(x1 + 0.3, y0 + 7.6);
        g.quadraticCurveTo((x0 + x1) / 2, y0 + 9.8, x0 + 0.4, y0 + 7.6);
        ink(g, 1.1, gold);
      }
    }
    g.restore();
  }
  neck(g, sk, 7.5);
  const ho = { rx: 16, ry: 18.5, jaw: 0.75, cy: 45.5 };
  head(g, { skin: sk, ...ho });
  // a thin old scar across his cheek
  g.beginPath();
  g.moveTo(59.6, 50.8);
  g.lineTo(63.6, 57);
  ink(g, 1.1, '#9a4a3c');
  g.beginPath();
  g.moveTo(60.3, 50.6);
  g.lineTo(64.2, 56.6);
  ink(g, 0.6, 'rgba(255,215,180,0.7)');
  // a shadow of stubble along the jaw
  g.save();
  headPath(g, 50, 45.5, 16, 18.5, 0.75);
  g.clip();
  g.fillStyle = 'rgba(60,30,30,0.13)';
  g.beginPath();
  g.moveTo(35, 52);
  g.quadraticCurveTo(38, 63.5, 50, 64.6);
  g.quadraticCurveTo(62, 63.5, 65, 52);
  g.quadraticCurveTo(61, 61.4, 50, 61.6);
  g.quadraticCurveTo(39, 61.4, 35, 52);
  g.fill();
  g.restore();
  brow(g, 42.5, 38.8, -1, { col: '#1a1218', tilt: 1.8, len: 9.5, th: 2.8, arch: 0.7 });
  brow(g, 57.5, 38.8, 1, { col: '#1a1218', tilt: 1.8, len: 9.5, th: 2.8, arch: 0.7 });
  const eo: EyeOpts = { iris: '#e8a03a', lid: 0.42, slant: 1.3, size: 0.9, glow: 'rgba(255,170,60,0.45)' };
  eye(g, 42.5, 46.5, -1, eo, sk);
  eye(g, 57.5, 46.5, 1, eo, sk);
  nose(g, 50, 53, sk);
  mouth(g, 51.5, 58.5, 'smirk', 7.5);
  // black hair swept back to the topknot
  const cap = (): void => {
    g.beginPath();
    g.moveTo(34.6, 44);
    g.bezierCurveTo(32, 32, 36, 21.5, 50, 21);
    g.bezierCurveTo(64, 21.5, 68, 32, 65.4, 44);
    g.lineTo(63.6, 44.5);
    g.bezierCurveTo(63.6, 40, 63, 37, 61.5, 34.5);
    g.quadraticCurveTo(50, 31.5, 38.5, 34.5);
    g.bezierCurveTo(37, 37, 36.4, 40, 36.4, 44.5);
    g.closePath();
  };
  hairShadow(g, ho, cap);
  cap();
  fill(
    g,
    lin(g, 32, 20, 68, 44, [
      [0, '#5a4a62'],
      [0.4, hair],
      [1, '#0e0a10'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  shine(g, 48, 32, 15, 10, -0.2, 0.4);
  g.strokeStyle = 'rgba(150,130,170,0.4)';
  g.lineWidth = 0.7;
  for (const x of [38, 43, 48, 53, 58, 62]) {
    g.beginPath();
    g.moveTo(x, 34);
    g.quadraticCurveTo((x + 50) / 2 + (x - 50) * 0.3, 27, 50, 22);
    g.stroke();
  }
  g.restore();
  // the topknot: gathered at the crown, tied with crimson cord, a tuft splaying up out of it
  g.save();
  g.translate(50, 22.5);
  g.rotate(0.05 * wave(1.6, 0.4));
  const tuft = (): void => {
    g.beginPath();
    g.moveTo(-2.4, -5.4);
    g.quadraticCurveTo(-6.5, -6.4, -10.5, -10.4);
    g.quadraticCurveTo(-7.4, -9.6, -5.4, -9.8);
    g.quadraticCurveTo(-5.6, -12.4, -3.6, -14.6);
    g.quadraticCurveTo(-2, -12, -0.4, -10.8);
    g.quadraticCurveTo(0.4, -13.2, 2.6, -15);
    g.quadraticCurveTo(3.2, -12.4, 3.6, -10.6);
    g.quadraticCurveTo(6, -11.8, 9.2, -12.4);
    g.quadraticCurveTo(7.6, -10, 6.4, -8.6);
    g.quadraticCurveTo(8.8, -8.4, 11, -7.6);
    g.quadraticCurveTo(6, -5.6, 2.4, -5.4);
    g.closePath();
  };
  tuft();
  fill(
    g,
    lin(g, -10, -15, 10, -5, [
      [0, '#6a5a74'],
      [0.5, hair],
      [1, '#0e0a10'],
    ]),
    1.4,
  );
  g.save();
  tuft();
  g.clip();
  g.strokeStyle = 'rgba(160,140,180,0.5)';
  g.lineWidth = 0.6;
  for (const [x, y] of [
    [-8, -9.8],
    [-3.2, -13],
    [2.2, -13.4],
    [7.4, -11],
  ] as const) {
    g.beginPath();
    g.moveTo(0, -5.8);
    g.quadraticCurveTo(x * 0.3, y * 0.75, x, y);
    g.stroke();
  }
  g.restore();
  g.beginPath();
  g.moveTo(-4.8, 1.5);
  g.quadraticCurveTo(-3.8, -2.6, -2.4, -5.4);
  g.lineTo(2.4, -5.4);
  g.quadraticCurveTo(3.8, -2.6, 4.8, 1.5);
  g.closePath();
  fill(
    g,
    lin(g, -4, 0, 4, 0, [
      [0, '#4a3c52'],
      [1, '#140e16'],
    ]),
    1.3,
  );
  g.beginPath();
  g.rect(-3.3, -4.8, 6.6, 2.5);
  fill(
    g,
    lin(g, 0, -4.8, 0, -2.3, [
      [0, '#ff6a6a'],
      [1, '#8a1420'],
    ]),
    1,
  );
  g.restore();
  // a few loose strands falling over the brow
  for (const [x0, x1, y1, w] of [
    [48.5, 45.5, 42.5, 2.2],
    [52, 55.5, 40, 1.8],
  ] as const) {
    g.beginPath();
    g.moveTo(x0 - w, 31);
    g.bezierCurveTo(x0 - w, 35, x1 - 0.5, 38, x1, y1);
    g.bezierCurveTo(x1 + (x0 > x1 ? 1.8 : -1.8), 37, x0 + w, 35, x0 + w, 31);
    g.closePath();
    fill(
      g,
      lin(g, 0, 31, 0, y1, [
        [0, '#4a3c52'],
        [1, '#120c14'],
      ]),
      1.1,
    );
  }
  // the crimson headband and its knot
  const band = (): void => {
    g.beginPath();
    g.moveTo(33.4, 32.6);
    g.quadraticCurveTo(50, 25.5, 66.6, 32.6);
    g.lineTo(66.9, 37.4);
    g.quadraticCurveTo(50, 30.5, 33.1, 37.4);
    g.closePath();
  };
  band();
  fill(
    g,
    lin(g, 0, 28, 0, 37, [
      [0, '#ff6a6a'],
      [0.5, red],
      [1, '#7a1020'],
    ]),
    1.3,
  );
  g.beginPath();
  g.moveTo(35, 33.8);
  g.quadraticCurveTo(50, 27.4, 65, 33.8);
  ink(g, 0.8, 'rgba(255,220,200,0.55)');
  ellipse(g, 66.5, 35, 2.6, 3.2, 0.3);
  fill(
    g,
    lin(g, 64, 32, 69, 38, [
      [0, '#ff6a6a'],
      [1, '#8a1420'],
    ]),
    1.2,
  );
  // the katana held across him: the edge glows like a coal and a light runs along it now and then
  const ox = 28;
  const oy = 86;
  const ang = -0.46;
  const L = 70;
  const u0 = 7.6;
  const f = (u: number): number => (u - u0) / (L - u0);
  const sori = (u: number): number => -2.4 * f(u) ** 2;
  const bw = (u: number): number => 2.6 - 0.6 * f(u);
  const back: [number, number][] = [];
  const edge: [number, number][] = [];
  for (let u = u0; u <= L - 7.5; u += 3.4) {
    back.push([u, sori(u) - bw(u)]);
    edge.push([u, sori(u) + bw(u)]);
  }
  const blade = (): void => {
    g.beginPath();
    smooth(g, back);
    g.lineTo(L, sori(L) - 1.2);
    g.quadraticCurveTo(L - 1.4, sori(L - 2) + bw(L) * 0.9, L - 7.5, sori(L - 7.5) + bw(L - 7.5));
    smooth(g, edge.slice().reverse(), false);
    g.closePath();
  };
  const toWorld = (u: number, v: number): [number, number] => [
    ox + Math.cos(ang) * u - Math.sin(ang) * v,
    oy + Math.sin(ang) * u + Math.cos(ang) * v,
  ];
  g.save();
  g.translate(ox, oy);
  g.rotate(ang);
  // the ember glow around the edge
  const heat = 0.8 + 0.2 * wave(3.3);
  for (let i = 0; i < 7; i++) {
    const u = u0 + (L - u0) * ((i + 0.5) / 7);
    glowAt(g, u, sori(u) + bw(u), 8.5, 'rgba(255,120,40,0.85)', heat);
  }
  // hilt: black wrap crossed with crimson cord, a gold cap
  g.beginPath();
  g.rect(-18, -2.5, 22, 5);
  fill(g, '#1e1216', 1.3);
  g.save();
  g.clip();
  g.strokeStyle = '#d23a44';
  g.lineWidth = 1.3;
  for (let u = -18; u < 4; u += 3.6) {
    g.beginPath();
    g.moveTo(u, -2.5);
    g.lineTo(u + 3.6, 2.5);
    g.moveTo(u, 2.5);
    g.lineTo(u + 3.6, -2.5);
    g.stroke();
  }
  g.restore();
  g.beginPath();
  g.rect(-20.5, -2.9, 3, 5.8);
  fill(g, metal(g, -20, -3, -17, 3, '#f0b840'), 1.1);
  // the guard and collar
  ellipse(g, 5.4, 0, 1.9, 6.6);
  fill(g, metal(g, 3, -6, 8, 6, '#f0b840'), 1.3);
  g.beginPath();
  g.rect(7, -2.9, 2.2, 5.8);
  fill(g, metal(g, 7, -3, 9, 3, '#ffd870'), 1);
  // the blade: bright steel, the edge band glowing ember-orange
  blade();
  fill(
    g,
    lin(g, 0, -2.6, 0, 2.6, [
      [0, '#ffffff'],
      [0.3, '#d4dae6'],
      [0.6, '#8a94a6'],
    ]),
    1.3,
  );
  g.save();
  blade();
  g.clip();
  g.beginPath();
  g.moveTo(u0, sori(u0) + 0.6);
  for (let u = u0; u <= L + 1; u += 1.2) g.lineTo(u, sori(u) - 0.1 + 0.55 * Math.sin(u * 0.9));
  g.lineTo(L + 2, 6);
  g.lineTo(u0, 6);
  g.closePath();
  g.globalAlpha = heat;
  g.fillStyle = lin(g, 0, -0.6, 0, 2.6, [
    [0, '#fff0b8'],
    [0.35, '#ffb050'],
    [0.75, '#ff5a1a'],
    [1, '#e8300a'],
  ]);
  g.fill();
  g.globalAlpha = 1;
  g.beginPath();
  g.moveTo(u0, sori(u0) - 0.9);
  for (let u = u0; u <= L - 6; u += 3) g.lineTo(u, sori(u) - 0.9);
  ink(g, 0.6, 'rgba(110,120,140,0.6)');
  // the light running along the blade every few seconds
  const gu = cyc(3.5, 2);
  if (gu < 0.3) {
    const p = u0 + (L - u0 + 6) * (gu / 0.3);
    g.fillStyle = lin(g, p - 6, 0, p + 6, 0, [
      [0, 'rgba(255,255,255,0)'],
      [0.5, 'rgba(255,255,255,0.95)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.fillRect(p - 6, -6, 12, 12);
  }
  g.restore();
  // a hot rim along the edge
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  smooth(g, edge);
  g.strokeStyle = `rgba(255,150,70,${(0.55 * heat).toFixed(3)})`;
  g.lineWidth = 2.4;
  g.stroke();
  g.restore();
  if (gu < 0.3) {
    const p = u0 + (L - u0 + 6) * (gu / 0.3);
    glowAt(g, p, sori(p), 10, 'rgba(255,240,200,1)', Math.sin((gu / 0.3) * Math.PI));
  }
  blade();
  ink(g, 1.3);
  g.restore();
  const tw = bump(gu, 0.27, 0.45);
  if (tw > 0) {
    const [tx, ty] = toWorld(L + 0.5, sori(L) - 1.2);
    twinkle(g, tx, ty, 7.5 * tw);
  }
  // the hand on the hilt and a lacquered bracer
  const [hx, hy] = toWorld(-6.5, 0);
  g.beginPath();
  g.moveTo(hx - 8.5, 101);
  g.lineTo(hx - 6.5, hy + 4);
  g.lineTo(hx + 6.5, hy + 3);
  g.lineTo(hx + 10, 101);
  g.closePath();
  fill(
    g,
    lin(g, hx - 8, 0, hx + 10, 0, [
      [0, '#e04450'],
      [1, '#5a0a14'],
    ]),
    1.4,
  );
  g.beginPath();
  g.moveTo(hx - 6.7, hy + 5.2);
  g.lineTo(hx + 6.8, hy + 4.2);
  ink(g, 1.6, gold);
  hand(g, hx, hy, sk, 1);
  // embers lifting off the edge, ash flakes drifting up past him
  for (let k = 0; k < 5; k++) {
    const u = cyc(1.9, k * 0.38 + 0.2);
    const s = u0 + (L - u0) * (0.12 + 0.18 * k);
    const [ex, ey] = toWorld(s, sori(s) + bw(s));
    const x = ex + 3 * Math.sin(u * 6 + k);
    const y = ey - u * 18;
    glowAt(g, x, y, 2.8 * (1 - u) + 0.6, 'rgba(255,200,110,0.95)', 1 - u);
  }
  const r = rnd(4111);
  for (let k = 0; k < 7; k++) {
    const x = 6 + r() * 88 + 3 * wave(0.9 + (k % 3) * 0.3, k * 1.3);
    const y = wrap(r() * 100 - T * (4 + (k % 3) * 2.5), 4);
    const s = 0.7 + r() * 0.7;
    if (x > 34 && x < 66 && y > 16 && y < 66) continue;
    g.save();
    g.translate(x, y);
    g.rotate(T * (k % 2 ? 1.6 : -1.2) + k);
    g.beginPath();
    g.moveTo(-s, -s * 0.5);
    g.lineTo(s * 0.4, -s * 0.9);
    g.lineTo(s, s * 0.4);
    g.lineTo(-s * 0.3, s * 0.8);
    g.closePath();
    g.fillStyle = k % 3 === 0 ? 'rgba(255,190,110,0.9)' : 'rgba(205,190,196,0.75)';
    g.fill();
    g.restore();
  }
}

// ------------------------------------------------------------------ Solenne Sunforge

export function solenne(g: G): void {
  const sk = SKIN.deep;
  const T = bustTime();
  const hair = '#fff0c8';
  // the sun disc behind her head: a soft pulse of light, its rays turning slowly
  glowAt(g, 50, 34, 48, 'rgba(255,214,120,0.6)', 0.7 + 0.3 * wave(1.4));
  if (T) {
    const pu = cyc(3.2, 0.4);
    g.beginPath();
    g.arc(50, 34, 22 + pu * 28, 0, TAU);
    ink(g, 2.6 * (1 - pu) + 0.3, `rgba(255,244,200,${(0.6 * (1 - pu)).toFixed(3)})`);
  }
  g.save();
  g.translate(50, 34);
  g.rotate(T * 0.18);
  for (let k = 0; k < 16; k++) {
    const long = k % 2 === 0;
    const r1 = long ? 37 : 29.5;
    const hw = long ? 3.8 : 2.8;
    g.beginPath();
    g.moveTo(-hw, -19.5);
    g.lineTo(0, -r1);
    g.lineTo(hw, -19.5);
    g.closePath();
    fill(
      g,
      lin(g, 0, -19, 0, -r1, [
        [0, 'rgba(255,246,200,0.95)'],
        [1, long ? 'rgba(255,170,60,0.55)' : 'rgba(255,200,90,0.55)'],
      ]),
      0,
    );
    ink(g, 0.9, 'rgba(150,70,10,0.45)');
    g.rotate(TAU / 16);
  }
  g.restore();
  ellipse(g, 50, 34, 21, 21);
  fill(
    g,
    rad(
      g,
      50,
      34,
      21,
      [
        [0, '#fff6d0'],
        [0.55, '#ffc84a'],
        [1, '#f08a1a'],
      ],
      46,
      29,
      0,
    ),
    1.3,
  );
  g.beginPath();
  g.arc(50, 34, 18, Math.PI * 1.05, Math.PI * 1.6);
  ink(g, 1.2, 'rgba(255,255,255,0.6)');
  // her hair behind the head (the rest is in the braid)
  const back = (): void => {
    g.beginPath();
    g.moveTo(34, 60);
    g.lineTo(31.5, 56);
    g.bezierCurveTo(27.5, 42, 32, 21.5, 50, 20.5);
    g.bezierCurveTo(68, 21.5, 72.5, 42, 68.5, 56);
    g.lineTo(66, 60);
    g.closePath();
  };
  back();
  fill(
    g,
    lin(g, 0, 20, 0, 60, [
      [0, '#fff4d8'],
      [1, '#c8a464'],
    ]),
    1.6,
  );
  g.save();
  back();
  g.clip();
  g.strokeStyle = 'rgba(150,110,50,0.5)';
  g.lineWidth = 0.7;
  for (const sd of [-1, 1] as const) {
    for (const dx of [17, 19.5]) {
      g.beginPath();
      g.moveTo(50 + sd * (dx - 3), 30);
      g.quadraticCurveTo(50 + sd * (dx + 2), 44, 50 + sd * (dx - 1), 58);
      g.stroke();
    }
  }
  g.restore();
  // the crimson cape, standing up behind her shoulders and falling over them
  g.beginPath();
  g.moveTo(1, 101);
  g.bezierCurveTo(0, 84, 3, 70, 10, 63);
  g.quadraticCurveTo(21, 56, 34, 63);
  g.lineTo(66, 63);
  g.quadraticCurveTo(79, 56, 90, 63);
  g.bezierCurveTo(97, 70, 100, 84, 99, 101);
  g.closePath();
  fill(
    g,
    lin(g, 0, 56, 0, 101, [
      [0, '#e8503e'],
      [0.45, '#a8201e'],
      [1, '#5a0a0c'],
    ]),
    1.6,
  );
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 40.5, 63);
    g.quadraticCurveTo(50 + sd * 29.5, 57, 50 + sd * 17, 63);
    ink(g, 1.2, '#f0b84a');
  }
  torso(g, '#c8302a', 4);
  g.strokeStyle = 'rgba(80,6,10,0.5)';
  g.lineWidth = 1.3;
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 30, 80);
    g.quadraticCurveTo(50 + sd * 34, 90, 50 + sd * 31, 101);
    g.moveTo(50 + sd * 41, 82);
    g.quadraticCurveTo(50 + sd * 45, 92, 50 + sd * 43, 101);
    g.stroke();
  }
  const plate = (): void => {
    g.beginPath();
    g.moveTo(28, 101);
    g.bezierCurveTo(28, 88, 31, 78, 37.5, 71);
    g.quadraticCurveTo(50, 76, 62.5, 71);
    g.bezierCurveTo(69, 78, 72, 88, 72, 101);
    g.closePath();
  };
  plate();
  fill(g, metal(g, 28, 70, 72, 101, '#f4e6c0'), 1.6);
  g.save();
  plate();
  g.clip();
  shine(g, 44, 92, 18, 16, -0.2, 0.55);
  g.beginPath();
  g.moveTo(50, 76);
  g.lineTo(50, 101);
  ink(g, 0.8, 'rgba(140,100,40,0.35)');
  g.restore();
  tube(
    g,
    () => {
      g.beginPath();
      g.moveTo(29, 96);
      g.bezierCurveTo(29.5, 86, 32, 77.5, 37.5, 71);
      g.quadraticCurveTo(50, 76, 62.5, 71);
      g.bezierCurveTo(68, 77.5, 70.5, 86, 71, 96);
    },
    1.5,
    '#e0a43a',
    0.6,
  );
  // the sun emblem on the breastplate
  const ex = 50;
  const ey = 89;
  glowAt(g, ex, ey, 13, 'rgba(255,210,110,0.7)', 0.55 + 0.35 * wave(1.4, 0.6));
  g.save();
  g.translate(ex, ey);
  for (let k = 0; k < 8; k++) {
    g.beginPath();
    g.moveTo(-1.6, -5);
    g.lineTo(0, -9.2);
    g.lineTo(1.6, -5);
    g.closePath();
    fill(g, '#f0b840', 0.9);
    g.rotate(TAU / 8);
  }
  g.restore();
  ellipse(g, ex, ey, 5.4, 5.4);
  fill(
    g,
    rad(
      g,
      ex,
      ey,
      5.4,
      [
        [0, '#ffffff'],
        [0.45, '#ffe07a'],
        [1, '#e8801a'],
      ],
      ex - 1.4,
      ey - 1.4,
      0,
    ),
    1.2,
  );
  // big rounded pauldrons, each with a lower lame and a gold rim
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 18, 77.5);
    g.bezierCurveTo(50 + sd * 28, 71, 50 + sd * 44, 74, 50 + sd * 49, 88);
    g.bezierCurveTo(50 + sd * 41, 90, 50 + sd * 29, 89, 50 + sd * 18, 85);
    g.closePath();
    fill(g, metal(g, 50 + sd * 18, 72, 50 + sd * 49, 90, '#e8d8b0'), 1.5);
    const shell = (): void => {
      g.beginPath();
      g.moveTo(50 + sd * 15.5, 72);
      g.bezierCurveTo(50 + sd * 25, 57, 50 + sd * 45, 59, 50 + sd * 50, 79);
      g.bezierCurveTo(50 + sd * 41, 83, 50 + sd * 28, 81.5, 50 + sd * 15.5, 78.5);
      g.closePath();
    };
    shell();
    fill(g, metal(g, 50 + sd * 16, 58, 50 + sd * 50, 82, '#f4e6c0'), 1.6);
    g.save();
    shell();
    g.clip();
    shine(g, 50 + sd * 33, 76, 16, 14, sd * 0.2, 0.55);
    g.restore();
    tube(
      g,
      () => {
        g.beginPath();
        g.moveTo(50 + sd * 49.2, 78.6);
        g.bezierCurveTo(50 + sd * 41, 82, 50 + sd * 28, 80.6, 50 + sd * 16.5, 77.8);
      },
      1.6,
      '#e0a43a',
      0.6,
    );
    for (const t of [0.3, 0.6, 0.88]) rivet(g, 50 + sd * (18 + t * 28), 76.5 + t * 2.2 - t * t * 1.5, 0.9);
    // the sun clasp that holds the cape
    ellipse(g, 50 + sd * 18.5, 72.5, 2.6, 2.6);
    fill(g, metal(g, 50 + sd * 16, 70, 50 + sd * 21, 75, '#ffc84a'), 1);
  }
  neck(g, sk, 6.5);
  // a white-gold gorget
  g.beginPath();
  g.moveTo(39, 65.5);
  g.quadraticCurveTo(50, 70.5, 61, 65.5);
  g.lineTo(62.5, 71.5);
  g.quadraticCurveTo(50, 78, 37.5, 71.5);
  g.closePath();
  fill(g, metal(g, 38, 65, 62, 78, '#f4e6c0'), 1.4);
  g.beginPath();
  g.moveTo(38.2, 69);
  g.quadraticCurveTo(50, 75, 61.8, 69);
  ink(g, 1.2, '#e0a43a');
  const ho = { rx: 15.5, ry: 18.5, jaw: 0.15, cy: 45, ears: false };
  head(g, { skin: sk, ...ho });
  brow(g, 43, 38.8, -1, { col: '#f4e2b0', tilt: 0.35, len: 7.8, th: 1.7, arch: 1.2 });
  brow(g, 57, 38.8, 1, { col: '#f4e2b0', tilt: 0.35, len: 7.8, th: 1.7, arch: 1.2 });
  const eo: EyeOpts = { iris: '#ffb43a', lid: 0.22, slant: 0.15, lash: true, glow: 'rgba(255,200,90,0.5)' };
  eye(g, 43, 46, -1, eo, sk);
  eye(g, 57, 46, 1, eo, sk);
  nose(g, 50, 52.5, sk);
  mouth(g, 50.3, 58, 'smile', 6.5);
  // platinum hair: a side parting, a lock sweeping across the brow and down past the right cheek
  const sweep = (): void => {
    g.beginPath();
    g.moveTo(33, 50);
    g.bezierCurveTo(30, 34, 36, 22.5, 48, 22);
    g.bezierCurveTo(60, 21.5, 69, 28, 67.5, 42);
    g.bezierCurveTo(67, 48, 66.5, 53, 65.5, 58);
    g.bezierCurveTo(64.5, 50, 63, 44, 60.5, 39);
    g.lineTo(59, 42.2);
    g.bezierCurveTo(57.6, 39, 55.6, 37.4, 53, 37);
    g.lineTo(50.6, 40.4);
    g.bezierCurveTo(48.8, 37.8, 45.6, 37, 43, 37.2);
    g.lineTo(41, 39.6);
    g.bezierCurveTo(40.4, 37, 39, 35, 37.6, 34);
    g.bezierCurveTo(36, 38, 34, 44, 33, 50);
    g.closePath();
  };
  hairShadow(g, ho, sweep);
  sweep();
  fill(
    g,
    lin(g, 30, 20, 68, 56, [
      [0, '#ffffff'],
      [0.45, hair],
      [1, '#d8b878'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  shine(g, 51, 35, 15, 11, -0.2, 0.6);
  g.strokeStyle = 'rgba(190,150,80,0.5)';
  g.lineWidth = 0.7;
  g.strokeStyle = 'rgba(170,125,55,0.6)';
  for (const [x0, y0, x1, y1] of [
    [40, 24, 44, 38],
    [46, 23, 52, 38],
    [53, 23, 60, 40],
    [58, 25, 65, 48],
    [36, 30, 35, 46],
  ] as const) {
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2 + 3, (y0 + y1) / 2, x1, y1);
    g.stroke();
  }
  g.restore();
  // a lock falling down past her left cheek
  g.beginPath();
  g.moveTo(37, 36);
  g.bezierCurveTo(32.5, 43, 31, 52, 33.5, 61);
  g.bezierCurveTo(34.6, 56, 36, 50, 38.2, 45);
  g.bezierCurveTo(38.6, 42, 38.4, 39, 37, 36);
  g.closePath();
  fill(
    g,
    lin(g, 32, 36, 38, 61, [
      [0, '#ffffff'],
      [0.5, hair],
      [1, '#c8a464'],
    ]),
    1.3,
  );
  // the thick braid over her right shoulder, swinging a little toward its tip
  const sway = 0.5 * wave(1.5, 0.7);
  const braidAt = (k: number): [number, number] => [64.6 + k * 0.62 + sway * k * 0.3, 54 + k * 3.2];
  for (let k = 0; k < 14; k++) {
    const [bx, by] = braidAt(k);
    const sd = k % 2 ? 1 : -1;
    ellipse(g, bx + sd * 1.25, by, 2.5, 4.1, -sd * 0.72);
    fill(
      g,
      lin(g, bx - 3, by - 4, bx + 3, by + 4, [
        [0, '#ffffff'],
        [0.45, hair],
        [1, '#c8a464'],
      ]),
      1.15,
    );
  }
  const [tx, ty] = braidAt(14);
  g.beginPath();
  g.rect(tx - 2.6, ty - 1.6, 5.2, 2.6);
  fill(g, '#c8302a', 1);
  g.beginPath();
  g.moveTo(tx - 2, ty + 1);
  g.quadraticCurveTo(tx, ty + 6, tx + 2, ty + 1);
  g.closePath();
  fill(g, hair, 1);
  // the sun crown: sharp golden rays fanning up from the band, a glowing sun gem
  for (const [a, l] of [
    [-1.05, 6],
    [-0.7, 8.5],
    [-0.35, 11.5],
    [0, 15],
    [0.35, 11.5],
    [0.7, 8.5],
    [1.05, 6],
  ] as const) {
    const x = 50 + Math.sin(a) * 15.5;
    const y = 30.2 + (1 - Math.cos(a)) * 6.2;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.beginPath();
    g.moveTo(-2.3, 1);
    g.lineTo(0, -l);
    g.lineTo(2.3, 1);
    g.closePath();
    fill(g, metal(g, -2.3, -l, 2.3, 1, '#ffc848'), 1.1);
    g.restore();
  }
  const band = (): void => {
    g.beginPath();
    g.moveTo(34.4, 33);
    g.quadraticCurveTo(50, 25.5, 65.6, 33);
    g.lineTo(65.8, 36.6);
    g.quadraticCurveTo(50, 29.5, 34.2, 36.6);
    g.closePath();
  };
  band();
  fill(g, metal(g, 34, 27, 66, 37, '#ffc848'), 1.3);
  glowAt(g, 50, 30.8, 9, 'rgba(255,240,180,0.9)', 0.7 + 0.3 * wave(2.6));
  ellipse(g, 50, 30.8, 3.4, 3.4);
  fill(
    g,
    rad(
      g,
      50,
      30.8,
      3.4,
      [
        [0, '#ffffff'],
        [0.45, '#ffe46a'],
        [1, '#e86a1a'],
      ],
      49,
      29.8,
      0,
    ),
    1.1,
  );
  const tw = bump(cyc(3.8, 1.2), 0, 0.16);
  if (tw > 0) twinkle(g, 51.5, 29.5, 5 * tw);
  // the sun spear, held upright: a golden haft and a blade of living flame
  tube(
    g,
    () => {
      g.beginPath();
      g.moveTo(12, 101);
      g.lineTo(17, 38);
    },
    3.2,
    lin(g, 11, 0, 19, 0, [
      [0, '#fff0a8'],
      [0.45, '#e8a838'],
      [1, '#8a5814'],
    ]),
  );
  for (const y of [49, 52]) {
    const x = 12 + ((101 - y) / 63) * 5;
    g.beginPath();
    g.rect(x - 2.6, y - 1, 5.2, 2);
    fill(g, '#c8302a', 0.8);
  }
  // the spearhead: a long blade of light between two sunray wings
  const lean = Math.atan2(5, 63);
  const fl = 0.85 + 0.15 * wave(5.1) + 0.05 * wave(11.3);
  glowAt(g, 18.6, 24, 17, 'rgba(255,220,120,0.85)', fl);
  g.save();
  g.translate(17, 38);
  g.rotate(lean);
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(sd * 1.6, -0.8);
    g.quadraticCurveTo(sd * 6.4, -1.2, sd * 8.6, -6.6);
    g.quadraticCurveTo(sd * 6.6, -5.6, sd * 5.8, -6);
    g.quadraticCurveTo(sd * 6.6, -8.8, sd * 5.6, -11.6);
    g.quadraticCurveTo(sd * 3.8, -7.8, sd * 1.8, -6.6);
    g.closePath();
    fill(g, metal(g, sd * 1, -12, sd * 9, 0, '#ffc848'), 1.1);
  }
  const blade = (): void => {
    g.beginPath();
    g.moveTo(0, -27);
    g.bezierCurveTo(2.4, -21, 4.4, -14.5, 3.3, -6.5);
    g.bezierCurveTo(2.8, -3.8, 1.6, -2.4, 0, -1.6);
    g.bezierCurveTo(-1.6, -2.4, -2.8, -3.8, -3.3, -6.5);
    g.bezierCurveTo(-4.4, -14.5, -2.4, -21, 0, -27);
    g.closePath();
  };
  blade();
  fill(
    g,
    lin(g, -3, -27, 3, -2, [
      [0, '#ffffff'],
      [0.45, '#fff2a8'],
      [1, '#ffb43a'],
    ]),
    1.2,
  );
  g.save();
  blade();
  g.clip();
  g.fillStyle = 'rgba(255,190,70,0.45)';
  g.fillRect(0, -28, 5, 28);
  // a light running up the blade every few seconds
  const ru = cyc(3.1, 2);
  if (ru < 0.35) {
    const y = -2 - (ru / 0.35) * 27;
    g.fillStyle = lin(g, 0, y - 4, 0, y + 4, [
      [0, 'rgba(255,255,255,0)'],
      [0.5, 'rgba(255,255,255,0.95)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.fillRect(-5, y - 4, 10, 8);
  }
  g.restore();
  g.beginPath();
  g.moveTo(0, -3);
  g.lineTo(0, -24);
  ink(g, 0.9, 'rgba(255,255,255,0.95)');
  // the socket: a gold collar set with a fire-red gem
  g.beginPath();
  g.moveTo(-2.6, -1.6);
  g.lineTo(2.6, -1.6);
  g.lineTo(2.1, 3.4);
  g.lineTo(-2.1, 3.4);
  g.closePath();
  fill(g, metal(g, -2.6, -2, 2.6, 3.4, '#ffc848'), 1.1);
  ellipse(g, 0, 0.9, 1.3, 1.3);
  fill(g, '#e8402a', 0.7);
  g.restore();
  const tt = bump(cyc(3.1, 2), 0.32, 0.48);
  if (tt > 0) twinkle(g, 17 + Math.sin(lean) * 27, 38 - Math.cos(lean) * 27, 6 * tt);
  // her gauntleted hand on the haft
  g.beginPath();
  g.moveTo(8, 82);
  g.lineTo(21, 82);
  g.lineTo(23, 101);
  g.lineTo(6, 101);
  g.closePath();
  fill(g, metal(g, 6, 82, 23, 101, '#f4e6c0'), 1.4);
  g.beginPath();
  g.moveTo(7.8, 84.5);
  g.lineTo(21.2, 84.5);
  ink(g, 2, '#e0a43a');
  hand(g, 14.5, 77, sk, 1);
  // golden motes drifting up through the light
  const r = rnd(9157);
  for (let k = 0; k < 8; k++) {
    const x = 8 + r() * 84 + 2 * wave(0.8, k * 1.7);
    const y = wrap(r() * 100 - T * (3.5 + (k % 3) * 2), 6);
    const s = 0.7 + r() * 1.1;
    glowAt(g, x, y, s * 3.4, 'rgba(255,225,140,0.95)', 0.6 + 0.4 * wave(2.5, k));
    ellipse(g, x, y, s * 0.6, s * 0.6);
    g.fillStyle = '#fffbe6';
    g.fill();
  }
}

// ------------------------------------------------------------------ Torvin Wolfheart

/** Torvin's snow wolf, poking its head into the frame (its own blink and ear twitches). */
function snowWolf(g: G, x: number, y: number): void {
  const T = bustTime();
  const fur = (y0: number, y1: number): CanvasGradient =>
    lin(g, 0, y0, 0, y1, [
      [0, '#ffffff'],
      [0.6, '#e6eef4'],
      [1, '#a8bccb'],
    ]);
  g.save();
  g.translate(x, y);
  // ears, each flicking now and then
  for (const [bx, by, tx, ty, ph, dir] of [
    [-8, -7, -12.5, -20, 0.4, 1],
    [3.5, -8.5, 6.5, -21, 2.9, -1],
  ] as const) {
    const u = cyc(5.6, ph);
    const tw = T ? bump(u, 0, 0.05) + 0.7 * bump(u, 0.06, 0.1) : 0;
    g.save();
    g.translate(bx, by);
    g.rotate(-0.4 * tw * dir);
    g.beginPath();
    g.moveTo(-4.4, 1.5);
    g.quadraticCurveTo(tx - bx - 1, (ty - by) * 0.5, tx - bx, ty - by);
    g.quadraticCurveTo(4, (ty - by) * 0.45, 4.6, 1.5);
    g.closePath();
    fill(g, fur(ty - by, 2), 1.3);
    g.beginPath();
    g.moveTo(-2, 0);
    g.quadraticCurveTo((tx - bx) * 0.6 - 0.4, (ty - by) * 0.45, (tx - bx) * 0.8, (ty - by) * 0.8);
    g.quadraticCurveTo(2, (ty - by) * 0.4, 2.2, 0);
    g.closePath();
    g.fillStyle = '#d8b4bc';
    g.fill();
    g.restore();
  }
  // chest ruff, then the head
  tufts(
    g,
    [
      [-17, 17],
      [-16.5, 6],
      [-11, 6],
      [11, 7],
      [16, 9],
      [17, 17],
    ],
    2.6,
  );
  fill(g, fur(4, 17), 1.4);
  tufts(
    g,
    [
      [-14.5, 3, 2.2],
      [-12.5, -6, 1.4],
      [-6, -11, 1],
      [3, -11.5, 1],
      [9, -7, 1.6],
      [11.5, -1, 1],
      [11, 6, 2.2],
      [6, 11.5, 2.2],
      [-2, 13, 2.2],
      [-10, 11, 2.2],
    ],
    2,
  );
  fill(
    g,
    rad(
      g,
      -1,
      0,
      15,
      [
        [0, '#ffffff'],
        [0.6, '#eef4f8'],
        [1, '#b4c6d4'],
      ],
      -3,
      -4,
      0,
    ),
    1.4,
  );
  // soft grey marks over the eyes and down the brow
  g.fillStyle = 'rgba(150,175,195,0.45)';
  ellipse(g, -4.5, -5.5, 3.2, 1.6, -0.3);
  g.fill();
  ellipse(g, 4.5, -6, 3.2, 1.6, 0.3);
  g.fill();
  // the muzzle, turned a little toward him
  g.beginPath();
  g.moveTo(1.5, -1.5);
  g.bezierCurveTo(7, -2.5, 13, -0.5, 14.5, 2.5);
  g.bezierCurveTo(15, 6, 11, 8.5, 6, 8.5);
  g.bezierCurveTo(2, 8.5, 0, 5, 1.5, -1.5);
  g.closePath();
  fill(g, fur(-2, 9), 1.3);
  g.beginPath();
  g.moveTo(13.5, 5);
  g.quadraticCurveTo(10, 7, 6.5, 6.2);
  ink(g, 0.9, '#4a5a6a');
  ellipse(g, 9.5, 7.6, 1.8, 1.2, 0.2);
  fill(g, '#ff8a9a', 0.7);
  ellipse(g, 13.8, 2.2, 2.3, 1.7, 0.2);
  fill(g, '#1c1a24', 0.8);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  ellipse(g, 13.2, 1.6, 0.8, 0.5);
  g.fill();
  // ice-blue eyes that blink now and then
  const bu = cyc(4.9, 1.7);
  const shut = T ? Math.max(bump(bu, 0.86, 0.92), bump(bu, 0.93, 0.99)) : 0;
  for (const [ex, ey, rot] of [
    [-4.2, -2.6, -0.15],
    [4.4, -3.2, 0.12],
  ] as const) {
    g.save();
    g.translate(ex, ey);
    g.rotate(rot);
    if (shut > 0.6) {
      g.beginPath();
      g.moveTo(-2.4, 0);
      g.quadraticCurveTo(0, 1.2, 2.4, 0);
      ink(g, 1.1);
    } else {
      g.scale(1, 1 - shut);
      g.beginPath();
      g.moveTo(-2.5, 0.2);
      g.quadraticCurveTo(-0.4, -2.4, 2.5, -0.4);
      g.quadraticCurveTo(0.4, 2.2, -2.5, 0.2);
      g.closePath();
      fill(
        g,
        rad(g, 0, 0, 2.6, [
          [0, '#e6fbff'],
          [0.6, '#7ac8f0'],
          [1, '#2a6a9a'],
        ]),
        1,
      );
      ellipse(g, 0.2, 0, 1, 1.2);
      g.fillStyle = '#121822';
      g.fill();
      ellipse(g, -0.5, -0.6, 0.55, 0.55);
      g.fillStyle = '#ffffff';
      g.fill();
    }
    g.restore();
  }
  g.restore();
}

export function torvin(g: G): void {
  const sk = SKIN.fair;
  const T = bustTime();
  const beardCol = '#d8dee4';
  const pelt = (y0: number, y1: number): CanvasGradient =>
    lin(g, 20, y0, 80, y1, [
      [0, '#c4ccd4'],
      [0.5, '#8a96a2'],
      [1, '#56626e'],
    ]);
  // the wolf pelt hanging behind his head
  tufts(
    g,
    [
      [24, 86],
      [17, 66],
      [18, 44],
      [26, 28],
      [50, 18],
      [74, 28],
      [82, 44],
      [83, 66],
      [76, 86],
    ],
    3,
  );
  fill(g, pelt(18, 86), 1.6);
  g.save();
  g.clip();
  const pr = rnd(3301);
  g.lineWidth = 0.8;
  for (let k = 0; k < 44; k++) {
    const x = 16 + pr() * 68;
    const y = 20 + pr() * 64;
    g.strokeStyle = k % 2 ? 'rgba(255,255,255,0.32)' : 'rgba(30,40,52,0.3)';
    const lean = (x - 50) * 0.05;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + lean + 1, y + 2.2, x + lean * 1.6, y + 4.6);
    g.stroke();
  }
  ellipse(g, 50, 52, 22, 28);
  g.fillStyle = 'rgba(20,30,44,0.45)';
  g.fill();
  g.restore();
  // leather jerkin, then the fur mantle over his shoulders
  torso(g, '#6a4a32', 5);
  g.strokeStyle = 'rgba(40,24,14,0.5)';
  g.lineWidth = 0.8;
  for (const x of [41, 59]) {
    g.beginPath();
    g.moveTo(x, 72);
    g.lineTo(x + (x < 50 ? -2 : 2), 101);
    g.stroke();
  }
  const mantle: Pt[] = [
    [1, 101, 0],
    [2, 88],
    [8, 77],
    [19, 69.5],
    [32, 65.5],
    [44, 66.5],
    [50, 68],
    [56, 66.5],
    [68, 65.5],
    [81, 69.5],
    [92, 77],
    [98, 88],
    [99, 101, 0],
    [68, 101],
    [67, 88],
    [64, 77],
    [56, 72],
    [50, 73, 1],
    [44, 72],
    [36, 77],
    [33, 88],
    [32, 101, 0],
  ];
  tufts(g, mantle, 2.4);
  fill(g, pelt(64, 101), 1.6);
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 0.7;
  const fr = rnd(2203);
  for (let k = 0; k < 26; k++) {
    const x = 4 + fr() * 92;
    const y = 70 + fr() * 28;
    if (x > 35 && x < 65 && y > 72) continue;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 1.2, y + 2, x + 0.4, y + 4);
    g.stroke();
  }
  g.restore();
  rimLight(g, () => tufts(g, mantle, 2.4), 0.45);
  // a necklace of fangs (half hidden by the beard)
  g.beginPath();
  g.moveTo(37, 73);
  g.quadraticCurveTo(50, 100, 63, 73);
  ink(g, 1, '#3a2418');
  for (const t of [0.16, 0.28, 0.4, 0.6, 0.72, 0.84]) {
    const x = (1 - t) * (1 - t) * 37 + 2 * (1 - t) * t * 50 + t * t * 63;
    const y = (1 - t) * (1 - t) * 73 + 2 * (1 - t) * t * 100 + t * t * 73;
    const lean = (t - 0.5) * 0.9;
    g.save();
    g.translate(x, y);
    g.rotate(-lean);
    g.beginPath();
    g.moveTo(-1.3, 0);
    g.quadraticCurveTo(-1.2, 3.5, 0.6, 5.5);
    g.quadraticCurveTo(1.4, 3, 1.3, 0);
    g.closePath();
    fill(
      g,
      lin(g, 0, 0, 0, 5.5, [
        [0, '#fff8e6'],
        [1, '#c8b890'],
      ]),
      0.8,
    );
    g.restore();
  }
  neck(g, sk, 7);
  const ho = { rx: 16.5, ry: 18.5, jaw: 0.8, cy: 47, ears: false };
  head(g, { skin: sk, ...ho });
  // blue war paint: a broad band across the eyes, temple to temple
  const paint = '#4a8ed4';
  const band = (): void => {
    g.beginPath();
    g.moveTo(32.5, 44.5);
    g.quadraticCurveTo(41, 41.6, 50, 42.6);
    g.quadraticCurveTo(59, 41.6, 67.5, 44.5);
    g.lineTo(66.8, 49.6);
    g.quadraticCurveTo(62, 53.6, 57, 52.6);
    g.quadraticCurveTo(53, 52, 50, 50.6);
    g.quadraticCurveTo(47, 52, 43, 52.6);
    g.quadraticCurveTo(38, 53.6, 33.2, 49.6);
    g.closePath();
  };
  g.save();
  headPath(g, 50, 47, 16.5, 18.5, 0.8);
  g.clip();
  band();
  g.fillStyle = paint;
  g.fill();
  g.strokeStyle = 'rgba(30,70,140,0.45)';
  g.lineWidth = 0.8;
  for (const [x0, y0, x1, y1] of [
    [34, 46, 41, 45],
    [59, 45, 66, 46],
    [36, 50.5, 41, 51.5],
    [59, 51.5, 64, 50.5],
  ] as const) {
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  }
  g.restore();
  // weathered lines under the eyes and down the cheeks
  g.strokeStyle = shade(sk, -0.38);
  g.lineWidth = 0.7;
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 4.5, 55);
    g.quadraticCurveTo(50 + sd * 7.5, 56.4, 50 + sd * 11, 55.2);
    g.stroke();
  }
  const eo: EyeOpts = { iris: '#7ac8f0', lid: 0.32, slant: 0.8, size: 0.88, glow: 'rgba(160,230,255,0.5)' };
  eye(g, 43, 47.5, -1, eo, paint);
  eye(g, 57, 47.5, 1, eo, paint);
  // bushy white brows with tufts at their ends
  for (const sd of [-1, 1] as const) {
    brow(g, 50 + sd * 7.3, 41.2, sd, { col: '#eef2f6', tilt: 1.5, len: 10.5, th: 3.4, arch: 0.7 });
    g.beginPath();
    g.moveTo(50 + sd * 11, 40.2);
    g.lineTo(50 + sd * 14.8, 38.4);
    g.lineTo(50 + sd * 12.8, 41.6);
    g.closePath();
    fill(g, '#eef2f6', 0.8);
  }
  nose(g, 50, 54.6, '#f2c4a4', 0.9);
  g.fillStyle = 'rgba(230,100,90,0.22)';
  ellipse(g, 50, 55, 3.6, 2.6);
  g.fill();
  mouth(g, 50, 62.4, 'set', 5);
  // the long white beard, gathered into a braid with two metal beads
  const beard = (): void => {
    tufts(
      g,
      [
        [33.5, 48.5, 0],
        [33, 59, 1.6],
        [36, 69, 1.6],
        [42, 77, 1.6],
        [50, 81, 1.6],
        [58, 77, 1.6],
        [64, 69, 1.6],
        [67, 59, 0],
        [66.5, 48.5, 0],
        [62, 57, 0],
        [56, 60.5, 0],
        [50, 60, 0],
        [44, 60.5, 0],
        [38, 57, 0],
      ],
      1.6,
    );
  };
  const sway = 0.5 * wave(1.3, 0.5);
  for (let k = 0; k < 5; k++) {
    const bx = 50 + sway * (k + 1) * 0.7;
    const by = 80 + k * 4.4;
    for (const sd of [-1, 1] as const) {
      ellipse(g, bx + sd * 1.3, by, 2.8, 3.4, sd * 0.5);
      fill(
        g,
        lin(g, bx - 3, by - 3, bx + 3, by + 3, [
          [0, '#ffffff'],
          [1, '#9aa6b2'],
        ]),
        1.1,
      );
    }
    if (k === 1 || k === 3) {
      g.beginPath();
      g.rect(bx - 2.7, by + 1.2, 5.4, 2.8);
      fill(g, metal(g, bx - 2.7, by + 1, bx + 2.7, by + 4, '#d8b060'), 1);
    }
  }
  beard();
  fill(
    g,
    lin(g, 0, 50, 0, 84, [
      [0, '#ffffff'],
      [0.5, beardCol],
      [1, '#9aa6b2'],
    ]),
    1.6,
  );
  g.save();
  beard();
  g.clip();
  g.strokeStyle = 'rgba(110,125,140,0.5)';
  g.lineWidth = 0.7;
  for (let k = 0; k < 9; k++) {
    const x = 37 + k * 3.3;
    g.beginPath();
    g.moveTo(x, 62 + Math.abs(k - 4) * 0.6);
    g.quadraticCurveTo(x + (k - 4) * 0.2, 69, 50 + (x - 50) * 0.6, 77 - Math.abs(k - 4) * 0.8);
    g.stroke();
  }
  g.restore();
  // a big drooping moustache
  g.beginPath();
  g.moveTo(50, 58.6);
  g.bezierCurveTo(46, 56, 40, 57, 38, 60.5);
  g.bezierCurveTo(37, 63, 37.5, 66, 39, 68.5);
  g.bezierCurveTo(40, 65, 42, 62.5, 46, 62);
  g.quadraticCurveTo(48.5, 61.6, 50, 60.8);
  g.quadraticCurveTo(51.5, 61.6, 54, 62);
  g.bezierCurveTo(58, 62.5, 60, 65, 61, 68.5);
  g.bezierCurveTo(62.5, 66, 63, 63, 62, 60.5);
  g.bezierCurveTo(60, 57, 54, 56, 50, 58.6);
  g.closePath();
  fill(
    g,
    lin(g, 0, 56, 0, 69, [
      [0, '#ffffff'],
      [1, '#aab4be'],
    ]),
    1.3,
  );
  // the wolf's head worn as a hood: ears up, its snout jutting over his brow
  const wolf = (): void => {
    g.beginPath();
    g.moveTo(31.6, 41.5);
    g.bezierCurveTo(29.5, 29.5, 35.5, 18.5, 50, 17.5);
    g.bezierCurveTo(64.5, 18.5, 70.5, 29.5, 68.4, 41.5);
    g.bezierCurveTo(66, 37.6, 61.6, 34.6, 57, 35.2);
    g.quadraticCurveTo(54, 37, 50, 37.4);
    g.quadraticCurveTo(46, 37, 43, 35.2);
    g.bezierCurveTo(38.4, 34.6, 34, 37.6, 31.6, 41.5);
    g.closePath();
  };
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 8.5, 21.5);
    g.lineTo(50 + sd * 18.5, 9.5);
    g.lineTo(50 + sd * 19.5, 27);
    g.closePath();
    fill(g, pelt(9, 28), 1.4);
    g.beginPath();
    g.moveTo(50 + sd * 11.5, 22.5);
    g.lineTo(50 + sd * 17.6, 14);
    g.lineTo(50 + sd * 17.6, 25);
    g.closePath();
    g.fillStyle = '#6a5a62';
    g.fill();
  }
  hairShadow(g, ho, wolf);
  wolf();
  fill(
    g,
    lin(g, 0, 17, 0, 42, [
      [0, '#6e7a86'],
      [0.5, '#9aa6b2'],
      [1, '#c4ccd4'],
    ]),
    1.6,
  );
  g.save();
  wolf();
  g.clip();
  // a dark saddle down the crown, the pale muzzle with its nose at the front
  g.beginPath();
  g.moveTo(41, 17);
  g.quadraticCurveTo(50, 28, 59, 17);
  g.closePath();
  g.fillStyle = 'rgba(40,50,62,0.4)';
  g.fill();
  shine(g, 50, 32, 16, 11, -0.2, 0.35);
  g.beginPath();
  g.moveTo(44.5, 21.5);
  g.quadraticCurveTo(50, 19.6, 55.5, 21.5);
  g.lineTo(55.2, 34);
  g.quadraticCurveTo(50, 38.5, 44.8, 34);
  g.closePath();
  g.fillStyle = 'rgba(232,238,243,0.85)';
  g.fill();
  g.strokeStyle = 'rgba(80,95,110,0.5)';
  g.lineWidth = 0.7;
  for (let k = 0; k < 8; k++) {
    const x = 34 + k * 4.6;
    if (x > 43 && x < 57) continue;
    g.beginPath();
    g.moveTo(x, 24 + Math.abs(x - 50) * 0.25);
    g.quadraticCurveTo(x + (x - 50) * 0.08, 29, x + (x - 50) * 0.12, 34 + Math.abs(x - 50) * 0.1);
    g.stroke();
  }
  g.restore();
  g.beginPath();
  g.moveTo(44.5, 21.5);
  g.quadraticCurveTo(44, 28, 44.8, 34);
  g.moveTo(55.5, 21.5);
  g.quadraticCurveTo(56, 28, 55.2, 34);
  ink(g, 0.8, 'rgba(60,70,84,0.6)');
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 4.6, 36);
    g.quadraticCurveTo(50 + sd * 5, 38.6, 50 + sd * 4, 40.4);
    g.quadraticCurveTo(50 + sd * 3.7, 38.4, 50 + sd * 2.9, 36.8);
    g.closePath();
    fill(g, '#fff8e6', 0.8);
    // the wolf's glassy eyes, slanting down toward its snout
    g.beginPath();
    g.moveTo(50 + sd * 7.6, 28.6);
    g.quadraticCurveTo(50 + sd * 10.6, 25, 50 + sd * 13.6, 26.2);
    g.quadraticCurveTo(50 + sd * 11, 29.6, 50 + sd * 7.6, 28.6);
    g.closePath();
    fill(g, '#1c1a24', 0.9);
    g.fillStyle = 'rgba(150,215,255,0.8)';
    ellipse(g, 50 + sd * 11, 27, 0.7, 0.5);
    g.fill();
  }
  ellipse(g, 50, 33.4, 3.6, 2.5);
  fill(g, '#1c1a24', 1);
  g.fillStyle = 'rgba(255,255,255,0.6)';
  ellipse(g, 48.9, 32.6, 1.2, 0.6);
  g.fill();
  // the bone-tipped spear, feathers hanging under the head
  tube(
    g,
    () => {
      g.beginPath();
      g.moveTo(82, 101);
      g.lineTo(89, 26);
    },
    3,
    lin(g, 82, 0, 91, 0, [
      [0, '#b07a48'],
      [1, '#5a3a1e'],
    ]),
  );
  g.beginPath();
  g.moveTo(86.6, 27);
  g.bezierCurveTo(85.6, 20, 88, 13.5, 90.5, 8.5);
  g.bezierCurveTo(93.4, 13.5, 93.6, 20.5, 91.6, 27);
  g.closePath();
  fill(
    g,
    lin(g, 86, 8, 93, 27, [
      [0, '#ffffff'],
      [0.5, '#efe6cc'],
      [1, '#bfae88'],
    ]),
    1.3,
  );
  g.beginPath();
  g.moveTo(90.4, 12);
  g.lineTo(89.6, 16);
  g.lineTo(90.6, 19);
  ink(g, 0.6, 'rgba(120,100,70,0.7)');
  g.beginPath();
  g.rect(86.4, 26, 5.6, 3.6);
  fill(g, '#4a2e1a', 1);
  g.beginPath();
  g.moveTo(86.4, 27.8);
  g.lineTo(92, 26.8);
  g.moveTo(86.4, 29.4);
  g.lineTo(92, 28.4);
  ink(g, 0.6, 'rgba(255,230,190,0.5)');
  for (const [dx, base, ph] of [
    [-0.6, 0.25, 0],
    [0.8, -0.15, 1.4],
  ] as const) {
    g.save();
    g.translate(88.6 + dx, 30);
    g.rotate(base + 0.12 * wave(2.1, ph) + 0.05 * wave(5.3, ph));
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, 2);
    ink(g, 0.8, '#4a2e1a');
    g.beginPath();
    g.moveTo(0, 1.5);
    g.bezierCurveTo(-2.6, 4, -2.8, 9, -0.4, 13.5);
    g.bezierCurveTo(2.2, 9, 2.2, 4, 0, 1.5);
    g.closePath();
    fill(
      g,
      lin(g, 0, 1.5, 0, 13.5, [
        [0, '#ffffff'],
        [0.6, '#dfe6ec'],
        [0.75, '#2a3a5a'],
        [1, '#2a3a5a'],
      ]),
      0.9,
    );
    g.beginPath();
    g.moveTo(0, 2);
    g.lineTo(-0.3, 12.5);
    ink(g, 0.5, 'rgba(60,70,90,0.6)');
    g.restore();
  }
  // his hand on the haft, a fur-cuffed sleeve
  g.beginPath();
  g.moveTo(76, 101);
  g.lineTo(78, 86);
  g.lineTo(90, 86);
  g.lineTo(94, 101);
  g.closePath();
  fill(
    g,
    lin(g, 76, 0, 94, 0, [
      [0, '#8a6040'],
      [1, '#4a2e1a'],
    ]),
    1.4,
  );
  tufts(
    g,
    [
      [77, 86],
      [91, 85],
      [91.5, 90],
      [77, 91],
    ],
    1.6,
  );
  fill(g, pelt(84, 92), 1.2);
  hand(g, 84, 80, sk, 1);
  // the snow wolf at his side
  snowWolf(g, 17, 86);
  // a few big flakes drifting past in front
  const r = rnd(5813);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (let k = 0; k < 5; k++) {
    const x = r() * 100 + 3 * wave(0.7, k * 2.1);
    const y = wrap(r() * 100 + T * (4 + k), 3);
    const s = 0.7 + r() * 0.8;
    ellipse(g, x, y, s, s);
    g.fill();
  }
}

// ------------------------------------------------------------------ Zara Quickfuse

export function zara(g: G): void {
  const sk = SKIN.warm;
  const hair = '#8a4ac8';
  const shirt = '#d8a24a';
  const hairFill = (x0: number, y0: number, x1: number, y1: number): CanvasGradient =>
    lin(g, x0, y0, x1, y1, [
      [0, '#c08af0'],
      [0.45, hair],
      [1, '#4a1e7a'],
    ]);
  // loose wisps at the nape, behind her
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 13, 50);
    g.bezierCurveTo(50 + sd * 17, 56, 50 + sd * 14, 62, 50 + sd * 17, 67);
    g.bezierCurveTo(50 + sd * 12, 62, 50 + sd * 13, 57, 50 + sd * 10, 52);
    g.closePath();
    fill(g, shade(hair, -0.3), 1.2);
  }
  // a mustard work shirt
  torso(g, shirt, 2);
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    g.moveTo(50 + sd * 7, 67);
    g.lineTo(50 + sd * 15, 70);
    g.lineTo(50 + sd * 11, 78);
    g.closePath();
    fill(g, shade(shirt, 0.25), 1.2);
  }
  // the bandolier: dark leather across her chest, four little vials glowing in its loops
  const sx0 = 16;
  const sy0 = 67;
  const sx1 = 72;
  const sy1 = 101;
  const sl = Math.hypot(sx1 - sx0, sy1 - sy0);
  const nx = (-(sy1 - sy0) / sl) * 3.8;
  const ny = ((sx1 - sx0) / sl) * 3.8;
  g.save();
  torsoPath(g, 2);
  g.clip();
  g.beginPath();
  g.moveTo(sx0 + nx, sy0 + ny);
  g.lineTo(sx1 + nx, sy1 + ny);
  g.lineTo(sx1 - nx, sy1 - ny);
  g.lineTo(sx0 - nx, sy0 - ny);
  g.closePath();
  fill(
    g,
    lin(g, sx0, sy0 - 4, sx0 + 4, sy0 + 4, [
      [0, '#6a4434'],
      [1, '#3a2218'],
    ]),
    1.4,
  );
  g.beginPath();
  g.moveTo(sx0 + nx * 0.7, sy0 + ny * 0.7);
  g.lineTo(sx1 + nx * 0.7, sy1 + ny * 0.7);
  g.moveTo(sx0 - nx * 0.7, sy0 - ny * 0.7);
  g.lineTo(sx1 - nx * 0.7, sy1 - ny * 0.7);
  ink(g, 0.5, 'rgba(255,220,170,0.4)');
  g.restore();
  torsoPath(g, 2);
  ink(g, 1.6);
  const vials: [number, string, string][] = [
    [0.38, '#7aff6a', 'rgba(140,255,110,0.8)'],
    [0.53, '#ff6ac8', 'rgba(255,120,210,0.8)'],
    [0.68, '#5ac8ff', 'rgba(110,210,255,0.8)'],
    [0.83, '#d8ff5a', 'rgba(220,255,110,0.8)'],
  ];
  vials.forEach(([t, col, glow], k) => {
    const x = sx0 + (sx1 - sx0) * t;
    const y = sy0 + (sy1 - sy0) * t;
    glowAt(g, x, y, 7, glow, 0.45 + 0.3 * wave(2.2, k * 1.7));
    g.beginPath();
    g.moveTo(x - 1.7, y - 4);
    g.lineTo(x - 1.7, y + 3.4);
    g.quadraticCurveTo(x, y + 5.6, x + 1.7, y + 3.4);
    g.lineTo(x + 1.7, y - 4);
    g.closePath();
    fill(g, 'rgba(220,245,255,0.55)', 1.1);
    g.beginPath();
    g.moveTo(x - 1.7, y - 0.8);
    g.lineTo(x - 1.7, y + 3.4);
    g.quadraticCurveTo(x, y + 5.6, x + 1.7, y + 3.4);
    g.lineTo(x + 1.7, y - 0.8);
    g.closePath();
    g.fillStyle = col;
    g.fill();
    g.beginPath();
    g.rect(x - 1.5, y - 6, 3, 2.2);
    fill(g, '#b07a48', 0.8);
    g.beginPath();
    g.rect(x - 2.8, y + 0.2, 5.6, 1.8);
    fill(g, '#4a2e22', 0.8);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(x - 1.1, y - 3.4, 0.6, 3);
  });
  neck(g, sk, 6.5);
  // a green bandana knotted round her neck
  g.beginPath();
  g.moveTo(39, 66);
  g.quadraticCurveTo(50, 71, 61, 66);
  g.lineTo(62, 70);
  g.quadraticCurveTo(58, 74, 51, 84);
  g.quadraticCurveTo(44, 74, 38, 70);
  g.closePath();
  fill(
    g,
    lin(g, 38, 66, 62, 84, [
      [0, '#6ae07a'],
      [0.5, '#2ea848'],
      [1, '#146a2a'],
    ]),
    1.4,
  );
  g.fillStyle = 'rgba(255,255,255,0.75)';
  for (const [x, y] of [
    [44, 72],
    [50, 74],
    [56, 72],
    [47.5, 78],
    [53, 78.5],
    [50.5, 82],
  ] as const) {
    ellipse(g, x, y, 0.8, 0.8);
    g.fill();
  }
  g.beginPath();
  g.moveTo(36, 69);
  g.lineTo(31, 72);
  g.lineTo(33, 74.5);
  g.closePath();
  fill(g, '#2ea848', 1.1);
  ellipse(g, 38, 68.5, 2.4, 2);
  fill(g, '#2ea848', 1.1);
  const ho = { rx: 15.5, ry: 18, jaw: 0.15, cy: 46 };
  head(g, { skin: sk, ...ho });
  // freckles over the nose and cheeks
  g.fillStyle = 'rgba(180,90,50,0.55)';
  for (const [x, y] of [
    [40, 52],
    [42.5, 53.5],
    [39, 54.5],
    [44.5, 51.5],
    [60, 52],
    [57.5, 53.5],
    [61, 54.5],
    [55.5, 51.5],
    [48.5, 50.5],
    [51.5, 50.5],
  ] as const) {
    ellipse(g, x, y, 0.55, 0.55);
    g.fill();
  }
  brow(g, 43, 37.6, -1, { col: '#5a2a8a', tilt: -0.9, len: 7.5, th: 1.7, arch: 2 });
  brow(g, 57, 38.8, 1, { col: '#5a2a8a', tilt: 0.6, len: 7.5, th: 1.7, arch: 1 });
  const eo: EyeOpts = { iris: '#3fbf6a', lid: 0.16, slant: 0.15, lash: true, look: 0.35, size: 0.92 };
  eye(g, 43, 46, -1, eo, sk);
  eye(g, 57, 46, 1, eo, sk);
  nose(g, 50, 52.5, sk);
  mouth(g, 51.5, 57.6, 'grin', 8.5);
  g.beginPath();
  g.moveTo(56.2, 56.2);
  g.quadraticCurveTo(57.4, 56.8, 57.2, 58.2);
  ink(g, 0.9, shade(sk, -0.38));
  // round brass spectacles, the lenses catching the light
  for (const sd of [-1, 1] as const) {
    const x = 50 + sd * 7;
    ellipse(g, x, 46, 6.2, 6.2);
    g.fillStyle = 'rgba(220,250,255,0.16)';
    g.fill();
    g.save();
    ellipse(g, x, 46, 6.2, 6.2);
    g.clip();
    g.translate(x, 46);
    g.rotate(0.6);
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.fillRect(-4.6, -6, 1.8, 12);
    g.fillRect(-2, -6, 0.8, 12);
    g.restore();
  }
  const su = cyc(4.2, 1.1);
  if (su < 0.22) {
    const p = (su / 0.22) * 24 - 12;
    for (const sd of [-1, 1] as const) {
      g.save();
      ellipse(g, 50 + sd * 7, 46, 6.2, 6.2);
      g.clip();
      g.translate(50 + sd * 7 + p, 46);
      g.rotate(0.6);
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.fillRect(-1.4, -8, 2.8, 16);
      g.restore();
    }
  }
  const rims = (): void => {
    g.beginPath();
    g.ellipse(43, 46, 6.2, 6.2, 0, 0, TAU);
    g.moveTo(63.2, 46);
    g.ellipse(57, 46, 6.2, 6.2, 0, 0, TAU);
    g.moveTo(49, 44.6);
    g.quadraticCurveTo(50, 43.4, 51, 44.6);
    g.moveTo(36.8, 45.2);
    g.lineTo(34.6, 44.6);
    g.moveTo(63.2, 45.2);
    g.lineTo(65.4, 44.6);
  };
  rims();
  ink(g, 3);
  rims();
  g.strokeStyle = lin(g, 36, 40, 64, 52, [
    [0, '#ffe08a'],
    [0.5, '#d89a3a'],
    [1, '#8a5a1a'],
  ]);
  g.lineWidth = 1.5;
  g.stroke();
  // purple hair pulled up, a messy bang over one brow
  const cap = (): void => {
    g.beginPath();
    g.moveTo(34, 45);
    g.bezierCurveTo(31, 31, 37, 22.5, 50, 22.5);
    g.bezierCurveTo(63, 22.5, 69, 31, 66, 45);
    g.bezierCurveTo(65, 39.5, 63.5, 35, 60, 32);
    g.quadraticCurveTo(55, 30.5, 51.5, 32);
    g.lineTo(48.5, 40);
    g.lineTo(46.8, 33.6);
    g.lineTo(41.8, 38.8);
    g.lineTo(41.4, 34);
    g.bezierCurveTo(38.5, 36.5, 36, 40.5, 34, 45);
    g.closePath();
  };
  hairShadow(g, ho, cap);
  cap();
  fill(g, hairFill(32, 22, 66, 44), 1.6);
  g.save();
  g.clip();
  shine(g, 52, 34, 15, 10, -0.2, 0.5);
  g.strokeStyle = 'rgba(60,20,100,0.45)';
  g.lineWidth = 0.7;
  for (const x of [38, 43, 57, 62]) {
    g.beginPath();
    g.moveTo(x, 36);
    g.quadraticCurveTo((x + 51) / 2, 27, 51, 22);
    g.stroke();
  }
  g.restore();
  // stray strands at her temples, stirring
  for (const sd of [-1, 1] as const) {
    g.save();
    g.translate(50 + sd * 15, 37);
    g.rotate(sd * 0.05 * wave(1.8, sd));
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(sd * 3, 7, sd * -1.5, 13, sd * 2.2, 22);
    g.bezierCurveTo(sd * -1.2, 15, sd * 1.8, 8, sd * -2, 2);
    g.closePath();
    fill(g, hairFill(-3, 0, 3, 22), 1.1);
    g.restore();
  }
  // two glass stirring rods stuck in the bun like hair-sticks, their tips stained with brew
  for (const [x0, y0, x1, y1, dip] of [
    [52, 24, 64.5, 9.4, '#7aff6a'],
    [50, 24, 38.5, 9, '#ff6ac8'],
  ] as const) {
    tube(
      g,
      () => {
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
      },
      2.3,
      'rgba(220,246,255,0.95)',
      0.9,
    );
    const k = 4.5 / Math.hypot(x1 - x0, y1 - y0);
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x1 + (x0 - x1) * k, y1 + (y0 - y1) * k);
    g.strokeStyle = dip;
    g.lineWidth = 2.3;
    g.stroke();
    g.beginPath();
    g.moveTo(x1 + (x0 - x1) * 0.1 - 0.5, y1 + (y0 - y1) * 0.1);
    g.lineTo(x0 - 0.5, y0);
    ink(g, 0.6, 'rgba(255,255,255,0.9)');
  }
  const bun: Pt[] = [
    [42.6, 26, 0.6],
    [41.4, 20, 2],
    [44.4, 14.5, 2.6],
    [50.5, 12.5, 1.6],
    [56.4, 13.9, 2.8],
    [60.4, 19.1, 1.6],
    [59.6, 25.5, 0.6],
    [51, 28, 0.4],
  ];
  tufts(g, bun, 1.6);
  fill(g, hairFill(42, 12, 60, 28), 1.5);
  g.save();
  tufts(g, bun, 1.6);
  g.clip();
  shine(g, 50, 21, 8, 7, -0.3, 0.5);
  // the twist of the bun
  g.strokeStyle = 'rgba(55,15,95,0.6)';
  g.lineWidth = 0.9;
  g.beginPath();
  g.arc(51, 20.5, 5.4, 0.3, 4.4);
  g.stroke();
  g.beginPath();
  g.arc(51.6, 20.1, 2.6, 2.4, 6.6);
  g.stroke();
  g.restore();
  g.beginPath();
  g.moveTo(43.5, 26);
  g.quadraticCurveTo(51, 29.2, 58.5, 26);
  ink(g, 2.6);
  g.beginPath();
  g.moveTo(43.5, 26);
  g.quadraticCurveTo(51, 29.2, 58.5, 26);
  ink(g, 1.4, '#2ea848');
  // flyaway hairs
  const fly = 0.6 * wave(2.3);
  g.beginPath();
  g.moveTo(46.5, 14.4);
  g.quadraticCurveTo(43.5 + fly, 11.4, 41 + fly, 13);
  ink(g, 1.3, shade(hair, -0.2));
  // the flask held up, bubbling with neon-green brew
  const fx = 81;
  const fy = 46;
  const fr = 10;
  glowAt(g, fx, fy + 1, 24, 'rgba(140,255,100,0.6)', 0.75 + 0.25 * wave(3.1));
  // her forearm, sleeve rolled to the elbow
  g.beginPath();
  g.moveTo(75.5, 63);
  g.quadraticCurveTo(81, 61, 86.5, 63);
  g.lineTo(89, 84);
  g.lineTo(74, 84);
  g.closePath();
  fill(
    g,
    lin(g, 75, 0, 89, 0, [
      [0, shade(sk, 0.06)],
      [1, shade(sk, -0.25)],
    ]),
    1.4,
  );
  g.beginPath();
  g.moveTo(71.5, 101);
  g.lineTo(73, 87);
  g.lineTo(90.5, 87);
  g.lineTo(93.5, 101);
  g.closePath();
  fill(
    g,
    lin(g, 72, 0, 93, 0, [
      [0, shade(shirt, 0.1)],
      [1, shade(shirt, -0.35)],
    ]),
    1.4,
  );
  g.beginPath();
  g.moveTo(72, 82.5);
  g.quadraticCurveTo(81.5, 80, 91.5, 82.5);
  g.lineTo(92, 89.5);
  g.quadraticCurveTo(81.5, 87, 71.5, 89.5);
  g.closePath();
  fill(
    g,
    lin(g, 0, 80, 0, 90, [
      [0, shade(shirt, 0.3)],
      [1, shade(shirt, -0.2)],
    ]),
    1.4,
  );
  g.beginPath();
  g.moveTo(73, 86);
  g.quadraticCurveTo(81.5, 83.6, 90.6, 86);
  ink(g, 0.8, 'rgba(90,50,10,0.5)');
  // glass: the neck, then the bulb with the brew sloshing inside
  g.beginPath();
  g.rect(fx - 2.8, fy - 21, 5.6, 13);
  fill(g, 'rgba(215,250,240,0.4)', 1.3);
  ellipse(g, fx, fy - 21, 4, 1.5);
  fill(g, 'rgba(235,255,250,0.8)', 1.2);
  const bulb = (): void => ellipse(g, fx, fy, fr, fr);
  bulb();
  g.fillStyle = 'rgba(215,250,240,0.3)';
  g.fill();
  g.save();
  bulb();
  g.clip();
  const lvl = fy - 1.5;
  const tilt = 1.1 * wave(2.3);
  g.beginPath();
  g.moveTo(fx - fr - 1, lvl + tilt);
  g.quadraticCurveTo(fx, lvl + 0.8 * wave(4.1), fx + fr + 1, lvl - tilt);
  g.lineTo(fx + fr + 1, fy + fr + 1);
  g.lineTo(fx - fr - 1, fy + fr + 1);
  g.closePath();
  g.fillStyle = rad(
    g,
    fx,
    fy + 3,
    fr * 1.2,
    [
      [0, '#f2ffc0'],
      [0.4, '#a8ff5a'],
      [0.85, '#3acf3a'],
      [1, '#1a8a2a'],
    ],
    fx - 1,
    fy + 2,
    0,
  );
  g.fill();
  g.beginPath();
  g.moveTo(fx - fr - 1, lvl + tilt);
  g.quadraticCurveTo(fx, lvl + 0.8 * wave(4.1), fx + fr + 1, lvl - tilt);
  ink(g, 0.9, 'rgba(240,255,200,0.9)');
  // bubbles rising through the brew and popping at the surface
  for (let k = 0; k < 6; k++) {
    const per = 1.3 + (k % 3) * 0.35;
    const u = cyc(per, k * 0.53);
    const bx = fx - 6 + k * 2.4 + 0.8 * Math.sin(u * 9 + k);
    const top = lvl + (bx - fx) * (-tilt / fr) + 0.6;
    const by = fy + 8 - u * (fy + 8 - top);
    const br = 0.6 + (k % 3) * 0.35 + u * 0.3;
    if (u < 0.92) {
      ellipse(g, bx, by, br, br);
      g.fillStyle = 'rgba(240,255,210,0.55)';
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 0.4;
      g.stroke();
    } else {
      const v = (u - 0.92) / 0.08;
      g.beginPath();
      g.arc(bx, top - 0.3, br + v * 1.6, Math.PI, TAU);
      g.strokeStyle = `rgba(255,255,255,${(0.9 * (1 - v)).toFixed(3)})`;
      g.lineWidth = 0.6;
      g.stroke();
    }
  }
  g.restore();
  g.save();
  bulb();
  g.clip();
  shine(g, fx + 1, fy + 1, fr - 1, fr - 1, -0.3, 0.7);
  g.restore();
  bulb();
  ink(g, 1.5);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  ellipse(g, fx - 4.6, fy - 4.8, 1.3, 0.8, -0.7);
  g.fill();
  hand(g, fx, fy + 14, sk, 0.95);
  // green smoke curling up from the neck
  for (let k = 0; k < 4; k++) {
    const u = cyc(3, k * 0.75);
    const x = fx + 4.5 * Math.sin(u * 5.2 + k * 1.3) * u + u * 2;
    const y = fy - 23 - u * 20;
    const s = 2 + u * 4.6;
    const a = 0.75 * (1 - u) * Math.min(1, u * 6);
    g.fillStyle = rad(g, x, y, s, [
      [0, `rgba(170,255,140,${a.toFixed(3)})`],
      [0.7, `rgba(120,230,110,${(a * 0.6).toFixed(3)})`],
      [1, 'rgba(120,230,110,0)'],
    ]);
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  // a bubble escaping the neck, and now and then a little puff of sparks
  const eu = cyc(2.2, 0.9);
  if (eu < 0.7) {
    const v = eu / 0.7;
    const bx = fx + 1.2 * Math.sin(v * 7);
    const by = fy - 21 - v * 7;
    ellipse(g, bx, by, 1.3, 1.3);
    g.fillStyle = 'rgba(200,255,160,0.5)';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 0.5;
    g.stroke();
  } else if (eu < 0.82) {
    const v = (eu - 0.7) / 0.12;
    g.beginPath();
    g.arc(fx + 1.2 * Math.sin(7), fy - 28, 1.3 + v * 2.2, 0, TAU);
    g.strokeStyle = `rgba(255,255,255,${(0.9 * (1 - v)).toFixed(3)})`;
    g.lineWidth = 0.6;
    g.stroke();
  }
  const pu = cyc(4.6, 3.2);
  if (pu < 0.2) {
    const v = pu / 0.2;
    glowAt(g, fx, fy - 23, 9 * (1 - v) + 2, 'rgba(230,255,160,0.95)', 1 - v);
    g.fillStyle = `rgba(250,255,200,${(1 - v).toFixed(3)})`;
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI / 2 + (k - 3) * 0.42;
      const d = 2 + v * 9;
      const x = fx + Math.cos(a) * d;
      const y = fy - 23 + Math.sin(a) * d;
      const s = 1.4 * (1 - v) + 0.3;
      g.beginPath();
      g.moveTo(x, y - s * 1.6);
      g.lineTo(x + s * 0.5, y);
      g.lineTo(x, y + s * 1.6);
      g.lineTo(x - s * 0.5, y);
      g.closePath();
      g.fill();
    }
  }
}
