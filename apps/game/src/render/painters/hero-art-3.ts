/**
 * Hero busts, third set: Ivy the druid, Pip the camp cook, Hal the woodcutter and Finn the scout.
 * Painted with the same kit and in the same 100×100 space as the heroes in `hero-art.ts`.
 *
 * Note: `hero-art.ts` imports this file, so nothing from it is called or read at module level here.
 */
import { shade } from './fighters';
import {
  INK,
  ink,
  fill,
  lin,
  rad,
  ellipse,
  torso,
  torsoPath,
  neck,
  head,
  eye,
  brow,
  nose,
  mouth,
  hairShadow,
  shine,
  hand,
  metal,
  rivet,
  twinkle,
  glowAt,
  SKIN,
  wave,
  cyc,
  bump,
  rimLight,
  bustTime,
  type G,
  type EyeOpts,
} from './hero-art';

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ little helpers

/** A thick outlined stroke: the ink first, then the colour on top. */
function rod(g: G, path: () => void, w: number, col: string): void {
  path();
  ink(g, w + 1.8, INK);
  path();
  ink(g, w, col);
}

/** Stitching: `n` short dashes along the cubic curve (x0, y0) … (x3, y3). */
function stitch(
  g: G,
  pts: readonly [number, number, number, number, number, number, number, number],
  n: number,
  col: string,
): void {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = pts;
  const at = (u: number): [number, number] => {
    const v = 1 - u;
    return [
      v * v * v * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3,
      v * v * v * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3,
    ];
  };
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const [ax, ay] = at((k + 0.2) / n);
    const [bx, by] = at((k + 0.7) / n);
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
  }
  ink(g, 0.5, col);
}

/** A pointed leaf from its stem at (x, y), `len` long and about `w` wide, pointing along `ang`. */
function leafPath(g: G, x: number, y: number, len: number, w: number, ang: number): void {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const mx = x + c * len * 0.45;
  const my = y + s * len * 0.45;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(mx - s * w, my + c * w, x + c * len, y + s * len);
  g.quadraticCurveTo(mx + s * w, my - c * w, x, y);
  g.closePath();
}

function leaf(g: G, x: number, y: number, len: number, w: number, ang: number, col: string, lw = 1): void {
  const tx = x + Math.cos(ang) * len;
  const ty = y + Math.sin(ang) * len;
  leafPath(g, x, y, len, w, ang);
  fill(
    g,
    lin(g, x, y, tx, ty, [
      [0, shade(col, -0.3)],
      [0.55, col],
      [1, shade(col, 0.3)],
    ]),
    lw,
  );
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + (tx - x) * 0.78, y + (ty - y) * 0.78);
  ink(g, 0.55, shade(col, -0.45));
}

/** A five-petal blossom. */
function blossom(g: G, x: number, y: number, r: number, petal: string, rot = 0): void {
  for (let k = 0; k < 5; k++) {
    const a = rot + (k / 5) * TAU;
    ellipse(g, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.6, r * 0.44, a);
    fill(
      g,
      lin(g, x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, [
        [0, shade(petal, -0.2)],
        [1, shade(petal, 0.4)],
      ]),
      0.7,
    );
  }
  ellipse(g, x, y, r * 0.32, r * 0.32);
  fill(g, '#ffd84a', 0.5);
}

/** Curls of steam rising from (x, y) and fading. */
function steam(
  g: G,
  x: number,
  y: number,
  n: number,
  period: number,
  rise: number,
  phase: number,
  spread = 4,
): void {
  g.save();
  g.lineCap = 'round';
  for (let k = 0; k < n; k++) {
    const u = cyc(period, phase + (k * period) / n);
    const a = Math.sin(u * Math.PI);
    const yy = y - u * rise;
    const xx = x + (k - (n - 1) / 2) * spread + 2.4 * Math.sin(u * 5 + k * 2);
    const w = 2.5 + u * 4;
    const curl = (): void => {
      g.beginPath();
      g.moveTo(xx, yy + 5);
      g.bezierCurveTo(xx - w, yy + 2, xx + w, yy - 2, xx, yy - 5.5);
    };
    g.globalAlpha = 0.3 * a;
    curl();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 4.6 - u * 1.4;
    g.stroke();
    g.globalAlpha = 0.85 * a;
    curl();
    g.lineWidth = 1.9 - u * 0.7;
    g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------------ Ivy Thornwood, the druid

/** A leaf tumbling down through the frame. */
function fallingLeaf(g: G, x0: number, period: number, ph: number, len: number, col: string): void {
  const u = cyc(period, ph * period);
  const y = -8 + u * 118;
  const x = x0 + 6 * Math.sin(u * TAU * 1.3 + x0);
  const rot = 0.6 + 1.1 * Math.sin(u * TAU * 2 + x0);
  leaf(g, x, y, len, len * 0.75, rot, col, 0.9);
}

function butterfly(g: G, x: number, y: number, flap: number, rot: number, s: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(s, s);
  for (const sd of [-1, 1]) {
    g.save();
    g.scale(sd * flap, 1);
    g.beginPath();
    g.moveTo(0.3, -0.6);
    g.bezierCurveTo(1.5, -5.5, 7, -7, 7.6, -3.6);
    g.bezierCurveTo(8.2, -0.8, 4, 0.4, 0.3, 0.3);
    g.closePath();
    fill(
      g,
      rad(g, 2, -2, 7, [
        [0, '#ffe0f2'],
        [0.45, '#ff8ccf'],
        [1, '#c03a8e'],
      ]),
      0.9,
    );
    g.beginPath();
    g.moveTo(0.3, 0.3);
    g.bezierCurveTo(4, 0.6, 6.4, 3, 5, 5.4);
    g.bezierCurveTo(3.6, 6.8, 1, 4.4, 0.3, 1.2);
    g.closePath();
    fill(
      g,
      rad(g, 2, 2, 6, [
        [0, '#ffd0ea'],
        [1, '#b0347e'],
      ]),
      0.9,
    );
    g.fillStyle = 'rgba(255,255,255,0.85)';
    ellipse(g, 5.6, -3.6, 0.9, 0.9);
    g.fill();
    g.restore();
  }
  ellipse(g, 0, 0.4, 0.8, 3.2);
  fill(g, '#3a2030', 0.5);
  g.beginPath();
  g.moveTo(-0.3, -2.6);
  g.quadraticCurveTo(-1.2, -5, -2.4, -5.6);
  g.moveTo(0.3, -2.6);
  g.quadraticCurveTo(1.2, -5, 2.4, -5.6);
  ink(g, 0.5, '#3a2030');
  g.restore();
}

export function ivy(g: G): void {
  const sk = SKIN.fair;
  const T = bustTime();
  const hair = '#c8642a';
  // a soft green glow of life behind her, breathing slowly
  glowAt(g, 50, 40, 44, 'rgba(170,255,130,0.42)', 0.8 + 0.15 * wave(1.3));
  // leaves drifting down behind her
  fallingLeaf(g, 30, 7.2, 0.15, 7, '#5aa83e');
  fallingLeaf(g, 72, 6.4, 0.62, 6, '#8ad65a');
  // the back of her hair: long auburn waves
  g.beginPath();
  g.moveTo(50, 15);
  g.bezierCurveTo(36, 15, 26, 22, 25, 36);
  g.bezierCurveTo(24, 46, 19, 52, 21, 61);
  g.bezierCurveTo(23, 69, 17, 75, 19, 86);
  g.lineTo(81, 86);
  g.bezierCurveTo(83, 75, 77, 69, 79, 61);
  g.bezierCurveTo(81, 52, 76, 46, 75, 36);
  g.bezierCurveTo(74, 22, 64, 15, 50, 15);
  g.closePath();
  fill(
    g,
    lin(g, 0, 15, 0, 86, [
      [0, '#a84a1e'],
      [1, '#6a2a10'],
    ]),
    1.6,
  );
  // the leaf mantle: overlapping leaves, row on row, the upper rows over the lower
  torso(g, '#3e7a2e', 2);
  g.save();
  torsoPath(g, 2);
  g.clip();
  const tones = ['#78c850', '#5aa83e', '#8ad65a'] as const;
  for (let row = 3; row >= 0; row--) {
    const y = 71 + row * 8;
    for (let k = 0; k < 14; k++) {
      const x = (row % 2 ? 4 : 0) + k * 8 - 2;
      leaf(g, x, y, 13, 10, Math.PI / 2 - (x - 50) * 0.012, tones[(k + row) % 3] ?? '#78c850', 0.9);
    }
  }
  g.restore();
  rimLight(g, () => torsoPath(g, 2), 0.45);
  // a cream undershirt in the opening, with vine trims down both edges
  g.beginPath();
  g.moveTo(39.5, 68.5);
  g.lineTo(50, 87);
  g.lineTo(60.5, 68.5);
  g.closePath();
  fill(
    g,
    lin(g, 40, 68, 60, 88, [
      [0, '#f6ead0'],
      [1, '#c8ae80'],
    ]),
    1.3,
  );
  for (const sd of [-1, 1]) {
    const vine = (): void => {
      g.beginPath();
      g.moveTo(50 + sd * 28, 76);
      g.quadraticCurveTo(50 + sd * 16, 68, 50 + sd * 10.5, 69);
      g.lineTo(50 + sd * 0.8, 86);
    };
    rod(g, vine, 1.6, '#2e6a22');
    for (const [x, y, a] of [
      [50 + sd * 20, 70.6, -Math.PI / 2 - sd * 0.6],
      [50 + sd * 8, 73.5, sd > 0 ? 0.2 : Math.PI - 0.2],
      [50 + sd * 4.2, 80, sd > 0 ? 0.5 : Math.PI - 0.5],
    ] as const)
      leaf(g, x, y, 5, 3.6, a, '#5aa83e', 0.7);
    g.beginPath();
    g.arc(50 + sd * 14, 66.5, 1.4, 0, Math.PI * 1.5);
    ink(g, 0.7, '#2e6a22');
  }
  // the clasp: a green seed-gem set in a wooden ring
  ellipse(g, 50, 86.5, 3.6, 3.6);
  fill(g, '#7a4e2a', 1.2);
  ellipse(g, 50, 86.5, 2.2, 2.4);
  fill(
    g,
    rad(g, 50, 86.5, 2.4, [
      [0, '#f0ffc8'],
      [0.5, '#8ae05a'],
      [1, '#2a7a2a'],
    ]),
    0.8,
  );
  glowAt(g, 50, 86.5, 6, 'rgba(180,255,140,0.6)', 0.6 + 0.3 * wave(2.1));
  neck(g, sk, 6);
  head(g, { skin: sk, rx: 15.5, ry: 18.5, jaw: 0.05, ears: false });
  // rosy cheeks
  g.fillStyle = 'rgba(255,110,120,0.22)';
  for (const sd of [-1, 1]) {
    ellipse(g, 50 + sd * 9, 52, 3.4, 2.2);
    g.fill();
  }
  brow(g, 43, 38.6, -1, { col: '#9a3e1a', tilt: -0.6, len: 7.5, th: 1.5, arch: 1.5 });
  brow(g, 57, 38.6, 1, { col: '#9a3e1a', tilt: -0.6, len: 7.5, th: 1.5, arch: 1.5 });
  const eo: EyeOpts = { iris: '#3fbf6a', lid: 0.16, slant: -0.3, lash: true };
  eye(g, 43, 46.2, -1, eo, sk);
  eye(g, 57, 46.2, 1, eo, sk);
  nose(g, 50, 52.8, sk);
  mouth(g, 50, 57.8, 'smile', 7);
  // front hair: a soft wavy fringe parted to one side, and long waves over the shoulders
  const fringe = (): void => {
    g.beginPath();
    g.moveTo(33, 50);
    g.bezierCurveTo(29, 31, 37, 21, 50, 21);
    g.bezierCurveTo(63, 21, 71, 31, 67, 50);
    g.bezierCurveTo(66, 43, 64.5, 38, 61, 35);
    g.bezierCurveTo(60, 38, 56.5, 38, 55, 33.5);
    g.bezierCurveTo(51, 38.5, 45, 39, 41, 36);
    g.bezierCurveTo(39.5, 39, 37, 40, 36.2, 39);
    g.bezierCurveTo(34.5, 42, 33.5, 46, 33, 50);
    g.closePath();
  };
  hairShadow(g, { rx: 15.5, ry: 18.5, jaw: 0.05 }, fringe);
  fringe();
  fill(
    g,
    lin(g, 30, 20, 68, 50, [
      [0, '#f09048'],
      [0.4, hair],
      [1, '#8a3412'],
    ]),
    1.6,
  );
  g.save();
  g.clip();
  shine(g, 50, 34, 15, 11, -0.2, 0.5);
  g.strokeStyle = 'rgba(120,30,10,0.45)';
  g.lineWidth = 0.8;
  for (const [x0, x1] of [
    [47, 42],
    [53, 50],
    [58, 61],
  ] as const) {
    g.beginPath();
    g.moveTo(x0, 22.5);
    g.quadraticCurveTo((x0 + x1) / 2 - 1.5, 30, x1, 36);
    g.stroke();
  }
  g.restore();
  for (const sd of [-1, 1]) {
    const sw = 0.9 * wave(1.4, sd + 1);
    const lock = (): void => {
      g.beginPath();
      g.moveTo(50 + sd * 14, 36);
      g.bezierCurveTo(50 + sd * 20, 42, 50 + sd * 21, 50, 50 + sd * 18, 57);
      g.bezierCurveTo(50 + sd * 15, 64, 50 + sd * 23 + sw, 70, 50 + sd * 21.5 + sw, 78);
      g.bezierCurveTo(50 + sd * 20.5 + sw, 85, 50 + sd * 16 + sw, 89, 50 + sd * 12 + sw, 88);
      g.bezierCurveTo(50 + sd * 15 + sw, 85, 50 + sd * 16 + sw, 80, 50 + sd * 14.5 + sw, 75);
      g.bezierCurveTo(50 + sd * 12, 69, 50 + sd * 13, 62, 50 + sd * 14.5, 56);
      g.bezierCurveTo(50 + sd * 16, 50, 50 + sd * 15.5, 44, 50 + sd * 13.5, 40);
      g.closePath();
    };
    lock();
    fill(
      g,
      lin(g, 50 + sd * 14, 36, 50 + sd * 18, 88, [
        [0, '#e07a38'],
        [0.5, hair],
        [1, '#8a3412'],
      ]),
      1.5,
    );
    g.save();
    lock();
    g.clip();
    shine(g, 50 + sd * 22, 48, 8, 10, sd * 0.4, 0.4);
    g.strokeStyle = 'rgba(120,30,10,0.4)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(50 + sd * 16, 44);
    g.bezierCurveTo(50 + sd * 18.5, 52, 50 + sd * 15, 62, 50 + sd * 18 + sw, 74);
    g.stroke();
    g.restore();
  }
  // leaves and little flowers woven into her hair
  leaf(g, 34.5, 60, 6, 4.4, Math.PI * 0.85, '#6ab84a', 0.8);
  leaf(g, 67, 66, 6, 4.4, 0.4, '#6ab84a', 0.8);
  leaf(g, 69, 54, 5, 3.6, -0.3, '#8ad65a', 0.8);
  blossom(g, 32.5, 70, 2.4, '#fff4f8', 0.3);
  blossom(g, 66.5, 60.5, 2.2, '#ffc0dc', 0.1);
  // the circlet of twigs, branching up like little antlers
  const twig = '#7a4e2a';
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(33.5, 37);
      g.bezierCurveTo(38, 27.5, 62, 27.5, 66.5, 37);
    },
    2,
    twig,
  );
  for (const sd of [-1, 1]) {
    rod(
      g,
      () => {
        g.beginPath();
        g.moveTo(50 + sd * 11, 30.5);
        g.quadraticCurveTo(50 + sd * 15, 23, 50 + sd * 22, 14.5);
        g.moveTo(50 + sd * 14.6, 23.6);
        g.quadraticCurveTo(50 + sd * 13, 19, 50 + sd * 13.5, 14.5);
        g.moveTo(50 + sd * 18.4, 18.8);
        g.quadraticCurveTo(50 + sd * 22, 19, 50 + sd * 25.5, 20);
      },
      1.5,
      twig,
    );
    leaf(g, 50 + sd * 22, 14.5, 6, 4.4, -Math.PI / 2 + sd * 0.7, '#78c850', 0.8);
    leaf(g, 50 + sd * 13.5, 14.5, 5, 3.8, -Math.PI / 2 - sd * 0.3, '#8ad65a', 0.8);
    leaf(g, 50 + sd * 25.5, 20, 5, 3.6, sd > 0 ? 0.1 : Math.PI - 0.1, '#5aa83e', 0.8);
  }
  leaf(g, 58, 28.6, 5, 3.6, -0.9, '#78c850', 0.8);
  leaf(g, 45, 28.4, 5, 3.6, -2.4, '#5aa83e', 0.8);
  blossom(g, 39.5, 30.5, 3.2, '#ff9ccc', 0.4);
  // the staff: gnarled wood, its top claws curled round a glowing seed bound in vines
  const ox = 16.5;
  const oy = 35.5;
  const pulse = 1 + 0.08 * wave(2.3);
  glowAt(g, ox, oy, 26 * pulse, 'rgba(170,255,120,0.9)');
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(9, 102);
      g.bezierCurveTo(11, 90, 11, 82, 13, 72);
      g.bezierCurveTo(15, 62, 13, 54, 16, 46);
    },
    3.2,
    '#8a5a32',
  );
  g.beginPath();
  g.moveTo(10.6, 100);
  g.bezierCurveTo(12.4, 88, 12.2, 80, 14, 71);
  ink(g, 0.8, 'rgba(255,220,170,0.45)');
  for (const [x, y] of [
    [12.3, 80],
    [14.6, 60],
  ] as const) {
    ellipse(g, x, y, 2.4, 1.8, -0.4);
    fill(g, '#7a4a28', 0.9);
  }
  // the back claw, behind the seed
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(16, 46);
      g.bezierCurveTo(19, 42, 22, 35, 18.5, 27);
    },
    1.3,
    '#6a4222',
  );
  const sr = 6.2 * pulse;
  ellipse(g, ox, oy, sr * 0.88, sr);
  fill(
    g,
    rad(
      g,
      ox,
      oy,
      sr * 1.05,
      [
        [0, '#fbffe4'],
        [0.35, '#d4ff96'],
        [0.75, '#6ad84a'],
        [1, '#2a8a2a'],
      ],
      ox - 1.4,
      oy - 1.8,
      0,
    ),
    1.4,
  );
  // a sprout curled up inside the seed
  g.beginPath();
  g.moveTo(ox, oy + 3.5);
  g.quadraticCurveTo(ox - 1, oy, ox + 1, oy - 1.5);
  g.quadraticCurveTo(ox + 2.6, oy - 2.6, ox + 1.4, oy - 3.4);
  ink(g, 0.8, 'rgba(60,150,50,0.75)');
  g.fillStyle = 'rgba(255,255,255,0.9)';
  ellipse(g, ox - 2, oy - 2.8, 1.5, 1, -0.5);
  g.fill();
  // the front claws curl round it, bound with a vine
  for (const sd of [-1, 1]) {
    rod(
      g,
      () => {
        g.beginPath();
        g.moveTo(16, 46.5);
        g.bezierCurveTo(16 + sd * 8.5, 44, 16 + sd * 9.5, 34, 16 + sd * 4.2, 27.4);
        g.quadraticCurveTo(16 + sd * 2.4, 26, 16 + sd * 2, 28.6);
      },
      1.5,
      '#8a5a32',
    );
  }
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(ox - 7, oy + 6);
      g.bezierCurveTo(ox - 3, oy + 7.5, ox + 4, oy + 5, ox + 7.4, oy + 1);
    },
    0.9,
    '#3a8a2a',
  );
  leaf(g, ox + 7.2, oy + 1, 4.6, 3.4, -0.9, '#78c850', 0.7);
  leaf(g, ox - 7, oy + 6, 4.2, 3, Math.PI - 0.1, '#5aa83e', 0.7);
  leaf(g, ox - 6, oy - 5, 4.2, 3, -2.2, '#8ad65a', 0.7);
  // spores rising off the seed, glowing and fading
  for (let k = 0; k < 5; k++) {
    const u = cyc(3.2, k * 0.64);
    const sx = ox + (k - 2) * 2 + 3 * Math.sin(u * 6 + k * 1.7);
    const sy = oy - 6 - u * 26;
    glowAt(g, sx, sy, 2.6 * (1 - u) + 0.8, 'rgba(220,255,160,0.95)', Math.sin(u * Math.PI));
  }
  hand(g, 13.5, 76, sk, 0.95);
  // her sleeve: leaf green, with a vine cuff
  g.beginPath();
  g.moveTo(7.5, 81);
  g.quadraticCurveTo(14, 79, 20, 80.5);
  g.lineTo(24, 102);
  g.lineTo(2, 102);
  g.closePath();
  fill(
    g,
    lin(g, 6, 80, 22, 100, [
      [0, '#6ab84a'],
      [1, '#2e6a22'],
    ]),
    1.4,
  );
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(7.8, 82);
      g.quadraticCurveTo(14, 80, 19.8, 81.5);
    },
    1.3,
    '#2e6a22',
  );
  leaf(g, 13, 81, 5, 3.6, 2.6, '#8ad65a', 0.7);
  // a butterfly fluttering about her shoulder on a lazy loop
  const bx = 82.5 + 6 * Math.sin(T * 0.8) + 1.8 * Math.sin(T * 2.1);
  const by = 38 + 7 * Math.sin(T * 1.3 + 0.6);
  const flap = 0.3 + 0.7 * Math.abs(Math.cos(T * 11));
  butterfly(g, bx, by, flap, 0.25 * Math.cos(T * 0.8) - 0.15, 1);
  // and leaves tumbling past in front, out at the edges
  fallingLeaf(g, 92, 5.8, 0.35, 7, '#78c850');
  fallingLeaf(g, 6, 6.9, 0.85, 6, '#9ad86a');
}

// ------------------------------------------------------------------ Pip Kettleby, the camp cook

export function pip(g: G): void {
  const sk = SKIN.warm;
  // the warm glow of the cook fire from below
  glowAt(g, 22, 100, 44, 'rgba(255,170,80,0.5)', 0.8 + 0.12 * wave(3.1) + 0.05 * wave(7.7));
  // a rust-red work shirt
  torso(g, '#e8743a', 4);
  // collar points
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50 + sd * 9, 67);
    g.lineTo(50 + sd * 3, 76);
    g.lineTo(50 + sd * 13, 73);
    g.closePath();
    fill(
      g,
      lin(g, 50, 66, 50 + sd * 12, 76, [
        [0, '#f8945a'],
        [1, '#b84a1e'],
      ]),
      1.2,
    );
  }
  // the apron, its strap round his neck
  for (const sd of [-1, 1]) {
    rod(
      g,
      () => {
        g.beginPath();
        g.moveTo(50 + sd * 12.5, 77);
        g.lineTo(50 + sd * 8, 66);
      },
      1.6,
      '#e8e2d6',
    );
  }
  const apron = (): void => {
    g.beginPath();
    g.moveTo(32, 102);
    g.lineTo(36.5, 77);
    g.quadraticCurveTo(50, 79, 63.5, 77);
    g.lineTo(68, 102);
    g.closePath();
  };
  apron();
  fill(
    g,
    lin(g, 36, 77, 68, 102, [
      [0, '#ffffff'],
      [0.55, '#f2ede2'],
      [1, '#c8beae'],
    ]),
    1.5,
  );
  g.save();
  apron();
  g.clip();
  // a stew stain
  g.fillStyle = 'rgba(170,80,30,0.45)';
  g.beginPath();
  g.moveTo(57, 90);
  g.bezierCurveTo(60, 88, 63, 90, 62, 93);
  g.bezierCurveTo(61.5, 95, 60, 94, 59.5, 96.5);
  g.bezierCurveTo(58.5, 94, 55, 94, 55.5, 92);
  g.bezierCurveTo(55.8, 90.8, 56.4, 90.4, 57, 90);
  g.fill();
  ellipse(g, 63.5, 96, 0.9, 0.9);
  g.fill();
  g.strokeStyle = 'rgba(120,100,80,0.3)';
  g.lineWidth = 0.7;
  g.beginPath();
  g.moveTo(37, 80.5);
  g.quadraticCurveTo(50, 82.5, 63, 80.5);
  g.stroke();
  g.restore();
  // a carrot poking out of the apron pocket
  g.save();
  g.translate(44, 88);
  g.rotate(-0.35);
  for (const a of [-0.5, 0, 0.5]) leaf(g, 0, -9.5, 5, 2.6, -Math.PI / 2 + a, '#5aa83e', 0.7);
  g.beginPath();
  g.moveTo(-2.4, -9.5);
  g.quadraticCurveTo(0, -10.5, 2.4, -9.5);
  g.lineTo(0.4, 2);
  g.closePath();
  fill(
    g,
    lin(g, -2, 0, 2, 0, [
      [0, '#ffa040'],
      [1, '#d85a10'],
    ]),
    1,
  );
  g.restore();
  const pocket = (): void => {
    g.beginPath();
    g.moveTo(38, 86);
    g.lineTo(50, 86);
    g.lineTo(49.6, 94);
    g.quadraticCurveTo(49.4, 96.5, 47, 96.5);
    g.lineTo(40.6, 96.5);
    g.quadraticCurveTo(38.2, 96.5, 38.2, 94);
    g.closePath();
  };
  pocket();
  fill(
    g,
    lin(g, 38, 86, 50, 97, [
      [0, '#fbf8f2'],
      [1, '#d2c9b9'],
    ]),
    1.2,
  );
  g.beginPath();
  g.moveTo(38.2, 88.2);
  g.lineTo(49.9, 88.2);
  ink(g, 0.8, 'rgba(120,100,80,0.55)');
  const seam = 'rgba(120,100,80,0.6)';
  stitch(g, [39.4, 89.4, 39.4, 92, 39.4, 95.4, 42, 95.4], 3, seam);
  stitch(g, [42, 95.4, 44, 95.4, 46, 95.4, 48.2, 95.2], 3, seam);
  stitch(g, [48.2, 95.2, 48.5, 93, 48.6, 91.5, 48.7, 89.4], 3, seam);
  // a striped towel thrown over his shoulder
  const towel = (): void => {
    g.beginPath();
    g.moveTo(61, 69.5);
    g.quadraticCurveTo(70, 68, 77, 72.5);
    g.lineTo(76, 102);
    g.lineTo(65, 102);
    g.quadraticCurveTo(63.5, 86, 61, 69.5);
    g.closePath();
  };
  towel();
  fill(
    g,
    lin(g, 61, 70, 77, 100, [
      [0, '#fffaf0'],
      [1, '#d8cdb8'],
    ]),
    1.4,
  );
  g.save();
  towel();
  g.clip();
  g.fillStyle = '#3a7ac8';
  g.fillRect(60, 86, 20, 2);
  g.fillRect(60, 90, 20, 2);
  g.fillStyle = '#d84a3a';
  g.fillRect(60, 88, 20, 2);
  g.strokeStyle = 'rgba(120,100,80,0.35)';
  g.lineWidth = 0.7;
  g.beginPath();
  g.moveTo(70, 72);
  g.quadraticCurveTo(70.5, 86, 70, 101);
  g.stroke();
  g.restore();
  neck(g, sk, 8.5);
  // a round, jolly face
  const ho = { rx: 17.5, ry: 17.5, jaw: 0.1, cy: 49 };
  head(g, { ...ho, skin: sk });
  // grey hair at his temples
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50 + sd * 14, 34);
    g.bezierCurveTo(50 + sd * 19, 35, 50 + sd * 19.5, 40, 50 + sd * 18.5, 45);
    g.lineTo(50 + sd * 17.2, 42.5);
    g.lineTo(50 + sd * 16.8, 46);
    g.bezierCurveTo(50 + sd * 15.5, 42, 50 + sd * 15, 38, 50 + sd * 14, 34);
    g.closePath();
    fill(
      g,
      lin(g, 0, 34, 0, 46, [
        [0, '#e0dad2'],
        [1, '#9a928a'],
      ]),
      1.2,
    );
  }
  // big rosy cheeks
  g.fillStyle = 'rgba(255,90,90,0.28)';
  for (const sd of [-1, 1]) {
    ellipse(g, 50 + sd * 10, 55, 4.4, 3);
    g.fill();
  }
  brow(g, 42.5, 41, -1, { col: '#d0c8c0', tilt: -0.9, len: 8.5, th: 2.6, arch: 1.8 });
  brow(g, 57.5, 41, 1, { col: '#d0c8c0', tilt: -0.9, len: 8.5, th: 2.6, arch: 1.8 });
  const eo: EyeOpts = { iris: '#7a5a2a', lid: 0.22, size: 0.72 };
  eye(g, 42.5, 47.5, -1, eo, sk);
  eye(g, 57.5, 47.5, 1, eo, sk);
  // his cheeks push up into his eyes when he laughs
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50 + sd * 4.5, 52);
    g.quadraticCurveTo(50 + sd * 7.5, 49, 50 + sd * 11, 49.6);
    ink(g, 0.9, 'rgba(150,70,50,0.6)');
    g.beginPath();
    g.moveTo(50 + sd * 13, 46);
    g.lineTo(50 + sd * 15, 45.2);
    g.moveTo(50 + sd * 13, 48);
    g.lineTo(50 + sd * 15.2, 48.2);
    ink(g, 0.7, 'rgba(150,70,50,0.5)');
  }
  mouth(g, 50, 61, 'laugh', 8);
  // the grand salt-and-pepper handlebar moustache
  const mo = '#b8b0a8';
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(50, 56.5);
    g.bezierCurveTo(50 + sd * 5, 54, 50 + sd * 11, 54.6, 50 + sd * 15, 57.6);
    g.bezierCurveTo(50 + sd * 17.5, 59.2, 50 + sd * 19.6, 57.8, 50 + sd * 19.4, 55.2);
    g.bezierCurveTo(50 + sd * 21.6, 57.6, 50 + sd * 19.6, 62, 50 + sd * 15.4, 61.4);
    g.bezierCurveTo(50 + sd * 11, 61, 50 + sd * 5, 60.6, 50, 59.4);
    g.closePath();
    fill(
      g,
      lin(g, 50, 54, 50 + sd * 18, 62, [
        [0, '#e6e0d8'],
        [0.5, mo],
        [1, '#6a645e'],
      ]),
      1.3,
    );
    g.beginPath();
    g.moveTo(50 + sd * 3, 57);
    g.quadraticCurveTo(50 + sd * 9, 56, 50 + sd * 14, 58.6);
    ink(g, 0.6, 'rgba(255,255,255,0.6)');
    g.beginPath();
    g.moveTo(50 + sd * 6, 59.6);
    g.quadraticCurveTo(50 + sd * 10, 59.4, 50 + sd * 13, 60.2);
    ink(g, 0.6, 'rgba(60,50,45,0.5)');
  }
  nose(g, 50, 53.2, sk, 1.3);
  g.fillStyle = 'rgba(255,80,70,0.22)';
  ellipse(g, 50, 54, 3.8, 2.8);
  g.fill();
  // the tall puffy toque, with a sooty thumbprint
  const puff = (): void => {
    g.beginPath();
    g.moveTo(33, 29.5);
    g.bezierCurveTo(23.5, 29, 22.5, 16.5, 32, 15.5);
    g.bezierCurveTo(33, 9, 45, 7, 50, 10.5);
    g.bezierCurveTo(55, 7, 67, 9, 68, 15.5);
    g.bezierCurveTo(77.5, 16.5, 76.5, 29, 67, 29.5);
    g.closePath();
  };
  puff();
  fill(
    g,
    lin(g, 26, 4, 74, 30, [
      [0, '#ffffff'],
      [0.6, '#f0ece6'],
      [1, '#bdb6ae'],
    ]),
    1.6,
  );
  g.save();
  puff();
  g.clip();
  shine(g, 44, 20, 14, 9, -0.2, 0.55);
  g.strokeStyle = 'rgba(120,110,105,0.45)';
  g.lineWidth = 0.9;
  for (const [x0, y0, x1, y1] of [
    [37, 17, 41, 27],
    [50, 12, 50, 26],
    [63, 17, 59, 27],
  ] as const) {
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2 + (x0 < 50 ? -1.5 : x0 > 50 ? 1.5 : 0), (y0 + y1) / 2, x1, y1);
    g.stroke();
  }
  g.fillStyle = 'rgba(50,40,40,0.38)';
  ellipse(g, 63.5, 22, 3.2, 2.2, -0.4);
  g.fill();
  g.fillStyle = 'rgba(50,40,40,0.25)';
  ellipse(g, 67, 24.5, 1.6, 1.1, -0.3);
  g.fill();
  g.restore();
  const band = (): void => {
    g.beginPath();
    g.moveTo(32, 27);
    g.quadraticCurveTo(50, 23.5, 68, 27);
    g.lineTo(68.5, 36.5);
    g.quadraticCurveTo(50, 33, 31.5, 36.5);
    g.closePath();
  };
  hairShadow(g, ho, band);
  band();
  fill(
    g,
    lin(g, 32, 24, 68, 36, [
      [0, '#ffffff'],
      [0.6, '#ece6de'],
      [1, '#c0b8ae'],
    ]),
    1.5,
  );
  g.save();
  band();
  g.clip();
  g.strokeStyle = 'rgba(120,110,105,0.4)';
  g.lineWidth = 0.8;
  for (let x = 36; x < 66; x += 4) {
    g.beginPath();
    g.moveTo(x, 25);
    g.lineTo(x + (x - 50) * 0.05, 36);
    g.stroke();
  }
  g.restore();
  // the steaming stew pot in the corner
  const px = 14;
  const py = 87;
  glowAt(g, px, py - 4, 16, 'rgba(255,200,120,0.5)', 0.6 + 0.2 * wave(2.7));
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.ellipse(px + sd * 15.5, py + 4, 3, 3.6, 0, 0, TAU);
    ink(g, 3.2, INK);
    g.beginPath();
    g.ellipse(px + sd * 15.5, py + 4, 3, 3.6, 0, 0, TAU);
    ink(g, 1.6, '#6a6a78');
  }
  g.beginPath();
  g.moveTo(px - 15.5, py);
  g.bezierCurveTo(px - 15.5, py + 12, px - 10, py + 17, px, py + 17);
  g.bezierCurveTo(px + 10, py + 17, px + 15.5, py + 12, px + 15.5, py);
  g.closePath();
  fill(g, metal(g, px - 15, py, px + 15, py + 16, '#4e5260'), 1.6);
  g.save();
  g.clip();
  shine(g, px - 3, py + 10, 12, 8, 0.2, 0.3);
  g.restore();
  ellipse(g, px, py, 16, 4);
  fill(g, metal(g, px - 16, py - 4, px + 16, py + 4, '#7a7e8c'), 1.4);
  ellipse(g, px, py, 13.4, 2.8);
  fill(
    g,
    rad(g, px, py, 13, [
      [0, '#e0883a'],
      [0.7, '#b85a22'],
      [1, '#7a3612'],
    ]),
    1,
  );
  // chunks bobbing in the stew
  for (const [x, y, c, r] of [
    [-6, -0.4, '#ff9a3a', 1.4],
    [2, 0.6, '#ffd890', 1.3],
    [7, -0.6, '#ff9a3a', 1.2],
    [-1, -1, '#7ab84a', 0.9],
  ] as const) {
    ellipse(g, px + x, py + y + 0.3 * wave(2.4, x), r * 1.2, r * 0.6);
    fill(g, c, 0.5);
  }
  // a bubble swelling and popping now and then
  const bu = cyc(1.8, 0.4);
  if (bu < 0.6) {
    const r = 0.4 + bu * 2;
    ellipse(g, px + 4, py - 0.2, r, r * 0.6);
    ink(g, 0.6, 'rgba(255,220,170,0.9)');
  }
  steam(g, px, py - 4, 3, 2.6, 30, 0.3, 5);
  // his bare forearm, sleeve rolled to the elbow, and the big ladle held high
  g.beginPath();
  g.moveTo(77.5, 80);
  g.quadraticCurveTo(83, 78, 88.5, 80);
  g.lineTo(93, 102);
  g.lineTo(75, 102);
  g.closePath();
  fill(
    g,
    lin(g, 76, 0, 92, 0, [
      [0, shade(sk, 0.08)],
      [1, shade(sk, -0.25)],
    ]),
    1.4,
  );
  g.beginPath();
  g.moveTo(79, 88);
  g.lineTo(80, 92);
  g.moveTo(83, 86);
  g.lineTo(83.5, 90);
  ink(g, 0.6, 'rgba(110,90,80,0.5)');
  g.beginPath();
  g.moveTo(75.2, 94);
  g.quadraticCurveTo(84, 91, 92.4, 93);
  g.lineTo(93.4, 100);
  g.quadraticCurveTo(84, 98, 74.5, 101);
  g.closePath();
  fill(
    g,
    lin(g, 75, 92, 93, 100, [
      [0, '#f8945a'],
      [1, '#b84a1e'],
    ]),
    1.3,
  );
  const lx = 82.5;
  const ly = 75;
  g.save();
  g.translate(lx, ly);
  g.rotate(0.05 + 0.07 * wave(2.2));
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(0, 10);
      g.lineTo(0, -28);
      g.quadraticCurveTo(0, -32, -3, -33.5);
    },
    2.4,
    '#c8ced8',
  );
  g.beginPath();
  g.moveTo(-0.5, 8);
  g.lineTo(-0.5, -27);
  ink(g, 0.7, 'rgba(255,255,255,0.8)');
  // the bowl, brimming with stew
  g.beginPath();
  g.moveTo(-11, -36);
  g.bezierCurveTo(-11, -28, -6, -25.5, -2, -25.5);
  g.bezierCurveTo(2, -25.5, 7, -28, 7, -36);
  g.closePath();
  fill(g, metal(g, -11, -36, 7, -25, '#b8c0cc'), 1.4);
  ellipse(g, -2, -36, 9, 2.8);
  fill(g, metal(g, -11, -39, 7, -33, '#d8dee6'), 1.2);
  ellipse(g, -2, -36, 7.4, 2);
  fill(
    g,
    rad(g, -2, -36, 7, [
      [0, '#e8903e'],
      [1, '#a04a18'],
    ]),
    0.8,
  );
  ellipse(g, -4, -36.2, 1.3, 0.7);
  fill(g, '#ff9a3a', 0.4);
  ellipse(g, 1, -35.8, 1.1, 0.6);
  fill(g, '#ffd890', 0.4);
  // a drip running over the rim
  g.beginPath();
  g.moveTo(5.4, -35);
  g.quadraticCurveTo(6.6, -31, 5.8, -29.6);
  g.quadraticCurveTo(4.6, -30.4, 5.4, -35);
  fill(g, '#c86a2a', 0.6);
  g.restore();
  steam(g, lx - 1, ly - 42, 2, 2.2, 18, 1.1, 4);
  hand(g, lx, ly, sk, 1.05);
}

// ------------------------------------------------------------------ Hal Timberfall, the woodcutter

/** Wood chips and sawdust drifting down and turning. */
function chips(g: G, front: boolean): void {
  const list = front
    ? ([
        [8, 5.6, 0.1, 1.5],
        [94, 6.4, 0.55, 1.3],
        [20, 7.1, 0.8, 1],
      ] as const)
    : ([
        [18, 6.8, 0.3, 1.2],
        [40, 7.6, 0.05, 0.9],
        [62, 6.2, 0.7, 1.1],
        [82, 7.4, 0.45, 1.3],
        [72, 5.9, 0.9, 0.8],
      ] as const);
  for (const [x0, period, ph, s] of list) {
    const u = cyc(period, ph * period);
    const x = x0 + 5 * Math.sin(u * TAU + x0) + u * 6;
    const y = -6 + u * 112;
    g.save();
    g.translate(x, y);
    g.rotate(u * TAU * 2 + x0);
    g.scale(s, s * (0.55 + 0.45 * Math.abs(Math.cos(u * TAU * 3 + x0))));
    g.beginPath();
    g.moveTo(-2.4, -1);
    g.lineTo(1.6, -1.6);
    g.lineTo(2.6, 0.8);
    g.lineTo(-1.6, 1.4);
    g.closePath();
    fill(g, '#f0d29a', 0.8);
    g.beginPath();
    g.moveTo(-1.6, -0.2);
    g.lineTo(1.6, -0.6);
    ink(g, 0.4, 'rgba(150,100,50,0.7)');
    g.restore();
  }
}

export function hal(g: G): void {
  const sk = SKIN.tan;
  chips(g, false);
  // a big frame in a red-and-black buffalo-check flannel shirt
  const wide = 6;
  torso(g, '#c8483a', wide);
  g.save();
  torsoPath(g, wide);
  g.clip();
  g.fillStyle = 'rgba(28,10,12,0.55)';
  const sq = 5.5;
  for (let x = -1; x < 104; x += sq * 2) g.fillRect(x, 60, sq, 45);
  for (let y = 66.5; y < 104; y += sq * 2) g.fillRect(0, y, 100, sq);
  g.strokeStyle = 'rgba(255,200,180,0.12)';
  g.lineWidth = 0.5;
  for (let x = -1 + sq / 2; x < 104; x += sq * 2) {
    g.beginPath();
    g.moveTo(x, 60);
    g.lineTo(x, 104);
    g.stroke();
  }
  g.fillStyle = lin(g, 0, 66, 100, 100, [
    [0, 'rgba(255,255,255,0.1)'],
    [0.5, 'rgba(0,0,0,0)'],
    [1, 'rgba(0,0,0,0.3)'],
  ]);
  g.fillRect(0, 60, 100, 45);
  g.restore();
  rimLight(g, () => torsoPath(g, wide), 0.45);
  // a grey thermal undershirt in the open collar
  g.beginPath();
  g.moveTo(40, 68);
  g.lineTo(50, 82);
  g.lineTo(60, 68);
  g.closePath();
  fill(
    g,
    lin(g, 40, 68, 60, 82, [
      [0, '#d8d0c4'],
      [1, '#948a7c'],
    ]),
    1.3,
  );
  // collar flaps
  for (const sd of [-1, 1]) {
    const flap = (): void => {
      g.beginPath();
      g.moveTo(50 + sd * 9.5, 66.5);
      g.lineTo(50 + sd * 2, 81);
      g.lineTo(50 + sd * 15, 75);
      g.closePath();
    };
    flap();
    fill(g, '#b83e32', 1.3);
    g.save();
    flap();
    g.clip();
    g.fillStyle = 'rgba(28,10,12,0.55)';
    g.fillRect(50 + sd * 6 - 2, 60, 4, 30);
    g.fillRect(30, 72, 40, 3.5);
    g.restore();
  }
  // brown suspenders with brass buckles
  for (const sd of [-1, 1]) {
    const strap = (): void => {
      g.beginPath();
      g.moveTo(50 + sd * 17, 71);
      g.lineTo(50 + sd * 15, 102);
    };
    rod(g, strap, 4, '#7a4a28');
    g.beginPath();
    g.moveTo(50 + sd * 18.2, 72);
    g.lineTo(50 + sd * 16.4, 102);
    ink(g, 0.5, 'rgba(255,220,170,0.5)');
    g.beginPath();
    g.rect(50 + sd * 16 - 3, 86, 6, 4.4);
    fill(g, metal(g, 50 + sd * 16 - 3, 86, 50 + sd * 16 + 3, 90.4, '#e0b04a'), 1);
    g.beginPath();
    g.moveTo(50 + sd * 16, 86.6);
    g.lineTo(50 + sd * 16, 89.8);
    ink(g, 0.7, '#6a4a14');
  }
  neck(g, sk, 8.5);
  const ho = { rx: 17.5, ry: 18.5, jaw: 0.9, cy: 46 };
  head(g, { ...ho, skin: sk });
  g.fillStyle = 'rgba(255,90,80,0.2)';
  for (const sd of [-1, 1]) {
    ellipse(g, 50 + sd * 10, 52, 3.6, 2.4);
    g.fill();
  }
  // thick black brows over kind eyes
  brow(g, 42, 40, -1, { col: '#2a1c16', tilt: -0.7, len: 9.5, th: 3, arch: 1.4 });
  brow(g, 58, 40, 1, { col: '#2a1c16', tilt: -0.7, len: 9.5, th: 3, arch: 1.4 });
  const eo: EyeOpts = { iris: '#7a5230', lid: 0.2, slant: -0.3, size: 0.9 };
  eye(g, 42.5, 47.2, -1, eo, sk);
  eye(g, 57.5, 47.2, 1, eo, sk);
  // the great bushy black beard
  const beard = (): void => {
    g.beginPath();
    g.moveTo(32.6, 38);
    g.bezierCurveTo(31.5, 46, 31.5, 52, 30.5, 58);
    g.quadraticCurveTo(28.5, 63, 31.5, 66);
    g.quadraticCurveTo(31, 71, 36, 72.5);
    g.quadraticCurveTo(38, 77.5, 43.5, 77);
    g.quadraticCurveTo(47, 81, 50.5, 79.5);
    g.quadraticCurveTo(55, 81.5, 57.5, 77);
    g.quadraticCurveTo(63, 77.5, 64.5, 72.5);
    g.quadraticCurveTo(69.5, 70.5, 68.6, 66);
    g.quadraticCurveTo(71.5, 62, 69.5, 58);
    g.bezierCurveTo(68.5, 52, 68.5, 46, 67.4, 38);
    g.lineTo(65.6, 38);
    g.bezierCurveTo(65.5, 46, 64, 52, 60, 54);
    g.quadraticCurveTo(55, 55.5, 50, 54.8);
    g.quadraticCurveTo(45, 55.5, 40, 54);
    g.bezierCurveTo(36, 52, 34.5, 46, 34.4, 38);
    g.closePath();
  };
  beard();
  fill(
    g,
    lin(g, 0, 38, 0, 80, [
      [0, '#4a3428'],
      [0.45, '#2a1c16'],
      [1, '#120a08'],
    ]),
    1.6,
  );
  g.save();
  beard();
  g.clip();
  g.strokeStyle = 'rgba(190,150,120,0.32)';
  g.lineWidth = 0.8;
  for (const [x0, y0, x1, y1] of [
    [34, 48, 33, 58],
    [36, 58, 35.5, 68],
    [40, 62, 40, 73],
    [45, 66, 46, 76],
    [50, 67, 50.5, 77],
    [55, 66, 54, 76],
    [60, 62, 60, 73],
    [64, 58, 64.5, 68],
    [66, 48, 67, 58],
  ] as const) {
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2 + (x0 < 50 ? -1 : 1), (y0 + y1) / 2, x1, y1);
    g.stroke();
  }
  shine(g, 50, 62, 15, 12, -0.1, 0.18);
  g.restore();
  mouth(g, 50, 61, 'grin', 8.5);
  // the moustache, bushy over his grin
  g.beginPath();
  g.moveTo(38.5, 60.5);
  g.bezierCurveTo(39, 55.5, 45, 54.5, 50, 56.6);
  g.bezierCurveTo(55, 54.5, 61, 55.5, 61.5, 60.5);
  g.quadraticCurveTo(59, 58.4, 56, 59.4);
  g.quadraticCurveTo(53, 58, 50, 59.4);
  g.quadraticCurveTo(47, 58, 44, 59.4);
  g.quadraticCurveTo(41, 58.4, 38.5, 60.5);
  g.closePath();
  fill(
    g,
    lin(g, 0, 54, 0, 60, [
      [0, '#5a4234'],
      [1, '#1a100c'],
    ]),
    1.2,
  );
  nose(g, 50, 52.6, sk, 0.9);
  // the mustard knit beanie: ribbed, cuff folded, a pompom on top
  const beanie = '#e0a83a';
  const dome = (): void => {
    g.beginPath();
    g.moveTo(31, 36);
    g.bezierCurveTo(29.5, 20.5, 40, 15.5, 51, 15.5);
    g.bezierCurveTo(62, 15.5, 71, 21, 69.5, 36);
    g.closePath();
  };
  hairShadow(g, ho, dome);
  dome();
  fill(
    g,
    lin(g, 30, 13, 70, 36, [
      [0, '#f8d070'],
      [0.5, beanie],
      [1, '#9a6a1a'],
    ]),
    1.6,
  );
  g.save();
  dome();
  g.clip();
  shine(g, 48, 26, 15, 11, -0.2, 0.45);
  g.strokeStyle = 'rgba(110,60,10,0.3)';
  g.lineWidth = 1;
  for (let x = 33; x <= 68; x += 3.5) {
    g.beginPath();
    g.moveTo(x, 37);
    g.quadraticCurveTo(51 + (x - 51) * 0.7, 23, 51 + (x - 51) * 0.25, 15);
    g.stroke();
  }
  g.restore();
  const cuff = (): void => {
    g.beginPath();
    g.moveTo(29.5, 30.5);
    g.quadraticCurveTo(50, 25, 70.5, 30.5);
    g.lineTo(70.5, 39);
    g.quadraticCurveTo(50, 33.5, 29.5, 39);
    g.closePath();
  };
  cuff();
  fill(
    g,
    lin(g, 30, 26, 70, 40, [
      [0, '#f4c458'],
      [0.6, '#d89a2e'],
      [1, '#a06e1c'],
    ]),
    1.5,
  );
  g.save();
  cuff();
  g.clip();
  g.strokeStyle = 'rgba(110,60,10,0.4)';
  g.lineWidth = 1.1;
  for (let x = 31; x <= 70; x += 2.6) {
    g.beginPath();
    g.moveTo(x, 25);
    g.lineTo(x, 40);
    g.stroke();
  }
  g.restore();
  const bob = 0.7 * wave(3, 0.5);
  ellipse(g, 52 + bob * 0.5, 14 - Math.abs(bob) * 0.3, 5.4, 5);
  fill(
    g,
    rad(
      g,
      52,
      14,
      6,
      [
        [0, '#fbe4a0'],
        [0.6, '#e8b448'],
        [1, '#a8741e'],
      ],
      50.5,
      12.5,
      0,
    ),
    1.4,
  );
  g.strokeStyle = 'rgba(120,70,15,0.45)';
  g.lineWidth = 0.6;
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU;
    g.beginPath();
    g.moveTo(52 + bob * 0.5 + Math.cos(a) * 2, 14 + Math.sin(a) * 1.8);
    g.lineTo(52 + bob * 0.5 + Math.cos(a) * 4.4, 14 + Math.sin(a) * 4);
    g.stroke();
  }
  // the felling axe resting on his shoulder
  g.save();
  g.translate(66, 100);
  g.rotate(0.2);
  const haft = (): void => {
    g.beginPath();
    g.moveTo(-2.6, 6);
    g.bezierCurveTo(-3.2, -20, -1.2, -44, -2.4, -72);
    g.lineTo(2.4, -72);
    g.bezierCurveTo(3.4, -44, 1.6, -20, 2.6, 6);
    g.closePath();
  };
  haft();
  fill(
    g,
    lin(g, -2.6, 0, 2.6, 0, [
      [0, '#e0a868'],
      [0.5, '#b87a40'],
      [1, '#6a4020'],
    ]),
    1.4,
  );
  g.save();
  haft();
  g.clip();
  g.strokeStyle = 'rgba(90,50,20,0.45)';
  g.lineWidth = 0.5;
  g.beginPath();
  g.moveTo(-0.6, 4);
  g.bezierCurveTo(-1.2, -20, 0.4, -44, -0.8, -70);
  g.moveTo(1.2, -10);
  g.quadraticCurveTo(0.6, -30, 1.4, -48);
  g.stroke();
  g.restore();
  // the steel head: poll behind, a broad curved bit out front
  const axe = (): void => {
    g.beginPath();
    g.moveTo(-6, -76);
    g.lineTo(3, -77);
    g.bezierCurveTo(6.5, -79, 9.5, -82.5, 12, -86);
    g.quadraticCurveTo(16.5, -70, 12, -54);
    g.bezierCurveTo(9.5, -57.5, 6.5, -61.5, 3, -63);
    g.lineTo(-6, -64.5);
    g.closePath();
  };
  axe();
  fill(g, metal(g, -6, -86, 15, -54, '#8a96a4'), 1.6);
  g.save();
  axe();
  g.clip();
  // the honed edge
  g.beginPath();
  g.moveTo(10.8, -88);
  g.quadraticCurveTo(15, -70, 10.8, -52);
  ink(g, 3.4, 'rgba(240,248,255,0.85)');
  g.beginPath();
  g.moveTo(-6.5, -74);
  g.lineTo(2.6, -75);
  ink(g, 0.8, 'rgba(255,255,255,0.7)');
  // a gleam sweeping across the steel now and then
  const u = cyc(3.8, 1.4);
  if (u < 0.24) {
    const gx = -10 + (u / 0.24) * 30;
    g.translate(gx, -72);
    g.rotate(0.5);
    g.fillStyle = lin(g, -3.5, 0, 3.5, 0, [
      [0, 'rgba(255,255,255,0)'],
      [0.5, 'rgba(255,255,255,0.85)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.fillRect(-3.5, -22, 7, 44);
  }
  g.restore();
  g.beginPath();
  g.moveTo(3, -77);
  g.lineTo(3, -63);
  ink(g, 0.9, 'rgba(30,20,30,0.5)');
  rivet(g, -2.6, -70.5, 1);
  const tw = bump(cyc(3.8, 2.3), 0, 0.18);
  if (tw > 0) twinkle(g, 12, -85.5, 4.5 * tw);
  g.restore();
  hand(g, 68, 90, sk, 1.1);
  chips(g, true);
}

// ------------------------------------------------------------------ Finn Frostwhistle, the scout

/** The snowy owl on his shoulder: it blinks, and now and then turns its head. */
function owl(g: G, x: number, y: number, s: number): void {
  const T = bustTime();
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.translate(-x, -y);
  const tu = cyc(6.6, 2.2);
  const turn = T ? Math.min(1, 1.6 * bump(tu, 0.5, 0.86)) * (Math.floor((T + 2.2) / 6.6) % 2 ? 1 : -1) : 0;
  const bu = cyc(3.1, 0.7);
  const shutO = T ? Math.max(bump(bu, 0.84, 0.94), bump(cyc(9.3, 4.4), 0.9, 0.96)) : 0;
  // body
  const body = (): void => {
    g.beginPath();
    g.moveTo(x, y - 9);
    g.bezierCurveTo(x + 7, y - 9, x + 9, y - 3, x + 8.4, y + 3);
    g.bezierCurveTo(x + 8, y + 8, x + 4, y + 10, x, y + 10);
    g.bezierCurveTo(x - 4, y + 10, x - 8, y + 8, x - 8.4, y + 3);
    g.bezierCurveTo(x - 9, y - 3, x - 7, y - 9, x, y - 9);
    g.closePath();
  };
  body();
  fill(
    g,
    rad(
      g,
      x,
      y,
      12,
      [
        [0, '#ffffff'],
        [0.6, '#eef4f8'],
        [1, '#a8bac8'],
      ],
      x - 2,
      y - 3,
      0,
    ),
    1.4,
  );
  g.save();
  body();
  g.clip();
  g.fillStyle = 'rgba(60,70,90,0.6)';
  for (const [dx, dy] of [
    [-3, 2],
    [2, 3.5],
    [-1, 6],
    [4, 6.5],
    [-5, 5],
    [0.5, 0],
  ] as const) {
    g.beginPath();
    g.moveTo(x + dx - 1, y + dy);
    g.quadraticCurveTo(x + dx, y + dy + 0.9, x + dx + 1, y + dy);
    g.lineTo(x + dx, y + dy + 0.4);
    g.closePath();
    g.fill();
  }
  g.restore();
  // folded wings
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(x + sd * 6, y - 5);
    g.bezierCurveTo(x + sd * 10, y - 1, x + sd * 9.5, y + 6, x + sd * 5, y + 10.5);
    g.bezierCurveTo(x + sd * 5, y + 4, x + sd * 4.5, y - 1, x + sd * 6, y - 5);
    g.closePath();
    fill(
      g,
      lin(g, x, y - 5, x + sd * 9, y + 10, [
        [0, '#f4f8fa'],
        [1, '#9aaebe'],
      ]),
      1.1,
    );
    g.fillStyle = 'rgba(60,70,90,0.6)';
    for (const k of [0, 1, 2]) {
      ellipse(g, x + sd * (7.4 - k * 0.6), y + 1 + k * 3, 0.9, 0.5, sd * 0.6);
      g.fill();
    }
  }
  // feet gripping his shoulder
  for (const sd of [-1, 1]) {
    for (const k of [-1, 0, 1]) {
      g.beginPath();
      g.moveTo(x + sd * 3 + k * 1.1, y + 9);
      g.quadraticCurveTo(x + sd * 3 + k * 1.6, y + 11.5, x + sd * 3 + k * 1.9, y + 12);
      ink(g, 1.2, '#3a3036');
    }
  }
  // head
  const hx = x + turn * 1.2;
  const hy = y - 10;
  g.save();
  g.translate(hx, hy);
  g.rotate(turn * 0.12);
  ellipse(g, 0, 0, 7.6, 6.6);
  fill(
    g,
    rad(
      g,
      0,
      0,
      9,
      [
        [0, '#ffffff'],
        [0.7, '#eef4f8'],
        [1, '#b0c0cc'],
      ],
      -2,
      -2.5,
      0,
    ),
    1.4,
  );
  g.save();
  ellipse(g, 0, 0, 7.6, 6.6);
  g.clip();
  g.fillStyle = 'rgba(60,70,90,0.5)';
  for (const [dx, dy] of [
    [-3, -4.6],
    [0.5, -5.4],
    [3.5, -4.4],
  ] as const) {
    ellipse(g, dx + turn * 2, dy, 0.8, 0.45);
    g.fill();
  }
  g.restore();
  // the face slides round as the head turns
  const fx = turn * 2.6;
  for (const sd of [-1, 1]) {
    const ex = fx + sd * 2.9 * (1 - 0.25 * Math.abs(turn) * (sd === Math.sign(turn) ? 1 : 0));
    const ew = 2.3 * (sd === Math.sign(turn) ? 1 - 0.35 * Math.abs(turn) : 1);
    ellipse(g, ex, 0.2, ew + 0.8, 2.9);
    g.fillStyle = 'rgba(190,205,215,0.55)';
    g.fill();
    ellipse(g, ex, 0.2, ew, 2.3);
    fill(
      g,
      rad(
        g,
        ex,
        0.2,
        2.4,
        [
          [0, '#fff4a0'],
          [0.6, '#ffd02a'],
          [1, '#d89a10'],
        ],
        ex - 0.6,
        -0.6,
        0,
      ),
      0.9,
    );
    ellipse(g, ex + turn * 0.4, 0.5, ew * 0.48, 1.15);
    g.fillStyle = '#120c18';
    g.fill();
    g.fillStyle = '#ffffff';
    ellipse(g, ex - 0.5, -0.5, 0.45, 0.45);
    g.fill();
    if (shutO > 0) {
      g.save();
      ellipse(g, ex, 0.2, ew + 0.2, 2.5);
      g.clip();
      g.fillStyle = '#e8eef2';
      g.fillRect(ex - 3, -2.6, 6, 5 * shutO);
      g.beginPath();
      g.moveTo(ex - 3, -2.6 + 5 * shutO);
      g.lineTo(ex + 3, -2.6 + 5 * shutO);
      ink(g, 0.8);
      g.restore();
    }
  }
  g.beginPath();
  g.moveTo(fx - 1.2, 2.1);
  g.lineTo(fx + 1.2, 2.1);
  g.lineTo(fx, 4.4);
  g.closePath();
  fill(g, '#4a4048', 0.7);
  g.restore();
  g.restore();
}

export function finn(g: G): void {
  const sk = SKIN.fair;
  const T = bustTime();
  const scarf = '#4ab8e8';
  // the long end of his scarf streaming out behind him in the wind
  const n = 16;
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const x = 58 + s * 44;
    const y = 67 - s * 18 + (1 + 3.4 * s) * Math.sin(T * 5.2 - s * 6.5) * (s < 0.15 ? s / 0.15 : 1);
    pts.push([x, y, 7.6 - s * 1.6]);
  }
  const ribbon = (): void => {
    g.beginPath();
    for (const [x, y, w] of pts) g.lineTo(x, y - w / 2);
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      if (p) g.lineTo(p[0], p[1] + p[2] / 2);
    }
    g.closePath();
  };
  ribbon();
  fill(
    g,
    lin(g, 58, 50, 100, 70, [
      [0, '#2a86c0'],
      [1, scarf],
    ]),
    1.5,
  );
  g.save();
  ribbon();
  g.clip();
  g.lineCap = 'butt';
  for (const s of [0.55, 0.64, 0.86]) {
    const p = pts[Math.round(s * n)];
    if (!p) continue;
    g.beginPath();
    g.moveTo(p[0] - 1, p[1] - 6);
    g.lineTo(p[0] + 1, p[1] + 6);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.8;
    g.stroke();
  }
  g.restore();
  const hair = '#e8c860';
  // a padded navy coat, quilted
  const coat = '#2a5a88';
  torso(g, coat, 2);
  g.save();
  torsoPath(g, 2);
  g.clip();
  g.strokeStyle = 'rgba(10,25,45,0.45)';
  g.lineWidth = 0.9;
  for (const y of [82, 92]) {
    g.beginPath();
    g.moveTo(0, y + 6);
    g.quadraticCurveTo(50, y - 3, 100, y + 6);
    g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,0.15)';
  for (const y of [83.2, 93.2]) {
    g.beginPath();
    g.moveTo(0, y + 6);
    g.quadraticCurveTo(50, y - 3, 100, y + 6);
    g.stroke();
  }
  g.restore();
  g.beginPath();
  g.moveTo(50, 74);
  g.lineTo(50, 102);
  ink(g, 1.2, 'rgba(10,20,40,0.5)');
  for (const y of [86, 96]) {
    g.beginPath();
    g.rect(52, y - 1, 5, 2);
    fill(g, '#c89a5a', 0.8);
  }
  // a satchel strap across his chest
  const strapP = (): void => {
    g.beginPath();
    g.moveTo(63, 70);
    g.lineTo(71, 73);
    g.lineTo(37, 102);
    g.lineTo(27, 102);
    g.closePath();
  };
  strapP();
  fill(
    g,
    lin(g, 30, 70, 70, 102, [
      [0, '#a8703a'],
      [1, '#5a3418'],
    ]),
    1.3,
  );
  stitch(g, [68.4, 73.4, 56.6, 82.9, 44.8, 92.5, 33, 102], 20, 'rgba(255,225,180,0.6)');
  g.beginPath();
  g.rect(55.6, 80.2, 4.6, 4.2);
  ink(g, 2.4, INK);
  g.beginPath();
  g.rect(55.6, 80.2, 4.6, 4.2);
  ink(g, 1.1, '#f0c45a');
  neck(g, sk, 6.5);
  // the scarf wound round his neck, its short end hanging down his chest
  const sw = 0.6 * wave(2.4);
  const tail = (): void => {
    g.beginPath();
    g.moveTo(37, 72);
    g.lineTo(46, 73);
    g.lineTo(46.5 + sw, 97);
    g.lineTo(37.5 + sw, 98);
    g.closePath();
  };
  tail();
  fill(
    g,
    lin(g, 37, 72, 47, 98, [
      [0, '#6ac8f0'],
      [1, '#2a86c0'],
    ]),
    1.4,
  );
  g.save();
  tail();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(36, 87, 12, 1.8);
  g.fillRect(36, 90.4, 12, 1.8);
  g.restore();
  g.beginPath();
  for (let k = 0; k < 5; k++) {
    g.moveTo(38.3 + sw + k * 1.9, 97.8 - k * 0.15);
    g.lineTo(38.1 + sw + k * 1.9, 100.6 - k * 0.15);
  }
  ink(g, 1, '#2a86c0');
  const wrap = (): void => {
    g.beginPath();
    g.moveTo(33, 65);
    g.bezierCurveTo(40, 71, 60, 71, 67, 65);
    g.quadraticCurveTo(70, 70, 68, 76);
    g.bezierCurveTo(60, 81, 40, 81, 32, 76);
    g.quadraticCurveTo(30, 70, 33, 65);
    g.closePath();
  };
  wrap();
  fill(
    g,
    lin(g, 32, 64, 68, 80, [
      [0, '#7ad0f4'],
      [0.5, scarf],
      [1, '#2278b0'],
    ]),
    1.5,
  );
  g.save();
  wrap();
  g.clip();
  g.beginPath();
  g.moveTo(31, 70.5);
  g.bezierCurveTo(40, 76, 60, 76, 69, 70.5);
  ink(g, 1, 'rgba(10,50,90,0.45)');
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (const x of [41, 59]) {
    g.save();
    g.translate(x, 72);
    g.rotate(x < 50 ? 0.35 : -0.35);
    g.fillRect(-0.9, -8, 1.8, 16);
    g.restore();
  }
  g.restore();
  const ho = { rx: 15.5, ry: 18, jaw: 0.15, cy: 45 };
  head(g, { ...ho, skin: sk, ears: false });
  // freckles over his nose and cheeks
  g.fillStyle = 'rgba(190,105,60,0.6)';
  for (const [x, y] of [
    [44, 52.5],
    [46, 51.4],
    [42, 51.6],
    [47.5, 50.6],
    [52.5, 50.6],
    [54, 51.4],
    [56, 52.5],
    [58, 51.6],
  ] as const) {
    ellipse(g, x, y, 0.55, 0.55);
    g.fill();
  }
  brow(g, 43, 38.8, -1, { col: '#c89a3a', tilt: -0.7, len: 7.5, th: 1.8, arch: 1.7 });
  brow(g, 57, 38.2, 1, { col: '#c89a3a', tilt: -0.5, len: 7.5, th: 1.8, arch: 2 });
  const eo: EyeOpts = { iris: '#3a9cf0', lid: 0.06, size: 1 };
  eye(g, 43, 46.4, -1, eo, sk);
  eye(g, 57, 46.4, 1, eo, sk);
  nose(g, 50, 52.6, sk);
  // a big grin with a gap in his front teeth
  mouth(g, 50, 57.4, 'grin', 10);
  g.fillStyle = '#5a1822';
  g.fillRect(49.3, 57.1, 1.4, 1.9);
  // messy fringe sticking out from under the cap
  const fringe = (): void => {
    g.beginPath();
    g.moveTo(33.5, 38);
    g.quadraticCurveTo(50, 28, 66.5, 38);
    g.quadraticCurveTo(66, 42, 67.8, 45.5);
    g.quadraticCurveTo(63.6, 43.4, 62.6, 39.6);
    g.quadraticCurveTo(62, 43, 59.4, 44.8);
    g.quadraticCurveTo(59.2, 41, 57, 39.4);
    g.quadraticCurveTo(55.6, 42.8, 52.2, 43.4);
    g.quadraticCurveTo(52.6, 40, 50.4, 38.4);
    g.quadraticCurveTo(48.4, 42.2, 44.6, 42.8);
    g.quadraticCurveTo(46, 39.6, 44.4, 37.8);
    g.quadraticCurveTo(42, 41.2, 38.6, 41.8);
    g.quadraticCurveTo(39.8, 39.2, 38.8, 37.4);
    g.quadraticCurveTo(35.8, 40.4, 32.6, 44.6);
    g.quadraticCurveTo(34, 41, 33.5, 38);
    g.closePath();
  };
  hairShadow(g, ho, fringe);
  fringe();
  fill(
    g,
    lin(g, 34, 32, 66, 44, [
      [0, '#fff0a8'],
      [0.5, hair],
      [1, '#b8902a'],
    ]),
    1.4,
  );
  // the leather aviator cap: fur-lined ear flaps hanging loose, a feather tucked in
  const leather = '#8a5a32';
  for (const sd of [-1, 1]) {
    g.save();
    g.translate(50 + sd * 16, 33);
    g.rotate(sd * (0.12 + 0.05 * wave(2.6, sd)));
    g.translate(-(50 + sd * 16), -33);
    // the loose chin strap and its buckle, swinging under the flap
    const sx = 50 + sd * 17.5;
    const sway = 0.08 * wave(2.6, sd + 0.8);
    g.save();
    g.translate(sx, 60);
    g.rotate(sway);
    rod(
      g,
      () => {
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, 7.5);
      },
      1.8,
      '#6a4022',
    );
    g.beginPath();
    g.rect(-1.9, 5.2, 3.8, 3);
    ink(g, 2.2, INK);
    g.beginPath();
    g.rect(-1.9, 5.2, 3.8, 3);
    ink(g, 1, '#f0c45a');
    g.restore();
    const flap = (): void => {
      g.beginPath();
      g.moveTo(50 + sd * 13.4, 33);
      g.bezierCurveTo(50 + sd * 20, 33, 50 + sd * 22.4, 47, 50 + sd * 21.4, 57);
      g.quadraticCurveTo(50 + sd * 18, 62.5, 50 + sd * 13.6, 59);
      g.bezierCurveTo(50 + sd * 13.6, 51, 50 + sd * 13.6, 42, 50 + sd * 13.4, 33);
      g.closePath();
    };
    flap();
    fill(
      g,
      lin(g, 50 + sd * 14, 32, 50 + sd * 21, 60, [
        [0, '#b07a48'],
        [1, '#5a3418'],
      ]),
      1.4,
    );
    stitch(
      g,
      [50 + sd * 16.4, 35, 50 + sd * 19.4, 40, 50 + sd * 20, 48, 50 + sd * 19, 55],
      10,
      'rgba(255,225,180,0.6)',
    );
    // the fleece lining, fluffed out round the bottom edge
    const fleece = (): void => {
      g.beginPath();
      g.moveTo(50 + sd * 21.2, 56);
      g.quadraticCurveTo(50 + sd * 18.4, 61.2, 50 + sd * 14.6, 59);
    };
    fleece();
    ink(g, 4, INK);
    fleece();
    ink(g, 2.3, '#f2e4c8');
    g.beginPath();
    for (const k of [0.2, 0.5, 0.8]) {
      const fx = 50 + sd * (21.2 - k * 6.6);
      const fy = 56 + Math.sin(k * Math.PI) * 4.2 + k * 3;
      g.moveTo(fx, fy - 0.6);
      g.lineTo(fx + sd * 0.3, fy + 0.8);
    }
    ink(g, 0.5, 'rgba(150,120,90,0.6)');
    g.restore();
  }
  const cap = (): void => {
    g.beginPath();
    g.moveTo(32.5, 37);
    g.bezierCurveTo(31, 20, 41, 14, 50, 14);
    g.bezierCurveTo(59, 14, 69, 20, 67.5, 37);
    g.quadraticCurveTo(50, 29.5, 32.5, 37);
    g.closePath();
  };
  hairShadow(g, ho, cap);
  cap();
  fill(
    g,
    lin(g, 32, 14, 68, 37, [
      [0, '#c8925a'],
      [0.5, leather],
      [1, '#4a2a14'],
    ]),
    1.6,
  );
  g.save();
  cap();
  g.clip();
  shine(g, 48, 27, 14, 11, -0.2, 0.5);
  g.beginPath();
  g.moveTo(50, 14);
  g.quadraticCurveTo(51, 24, 50, 32);
  g.moveTo(40, 17.5);
  g.quadraticCurveTo(38, 26, 38.5, 34);
  g.moveTo(60, 17.5);
  g.quadraticCurveTo(62, 26, 61.5, 34);
  ink(g, 0.9, 'rgba(50,25,10,0.55)');
  stitch(g, [51.2, 15, 51.9, 21, 51.9, 26, 51.2, 31.5], 8, 'rgba(255,225,180,0.6)');
  g.restore();
  // the leather band along the front edge
  g.beginPath();
  g.moveTo(32.5, 37);
  g.quadraticCurveTo(50, 29.5, 67.5, 37);
  g.lineTo(67.3, 34);
  g.quadraticCurveTo(50, 26.5, 32.7, 34);
  g.closePath();
  fill(g, '#6a4022', 1.2);
  // a feather tucked into the side of the cap, stirring in the wind
  g.save();
  g.translate(35, 29);
  g.rotate(-0.55 + 0.07 * wave(3.3) + 0.03 * wave(7.1));
  const plume = (): void => {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-3.6, -5, -4, -13, -1, -19);
    g.bezierCurveTo(2.8, -13, 3, -5, 0, 0);
    g.closePath();
  };
  plume();
  fill(
    g,
    lin(g, 0, 0, 0, -19, [
      [0, '#a83a1a'],
      [0.6, '#e0602a'],
      [1, '#fff0d8'],
    ]),
    1.1,
  );
  g.save();
  plume();
  g.clip();
  g.strokeStyle = 'rgba(60,20,10,0.55)';
  g.lineWidth = 0.9;
  for (const y of [-5, -9, -13]) {
    g.beginPath();
    g.moveTo(-4, y + 1.6);
    g.lineTo(4, y - 1.6);
    g.stroke();
  }
  g.restore();
  g.beginPath();
  g.moveTo(0, 1);
  g.quadraticCurveTo(0.2, -9, -1, -18);
  ink(g, 0.6, 'rgba(255,240,220,0.8)');
  g.restore();
  // the slingshot in his raised hand, a snowball in its pouch
  const hx = 82;
  const hy = 78;
  g.save();
  g.translate(hx, hy);
  g.rotate(0.08 + 0.04 * wave(1.7));
  const wood = '#a8703a';
  rod(
    g,
    () => {
      g.beginPath();
      g.moveTo(0, 6);
      g.lineTo(0, -12);
      g.moveTo(0, -11);
      g.quadraticCurveTo(-6, -15, -7, -25);
      g.moveTo(0, -11);
      g.quadraticCurveTo(6, -15, 7, -25);
    },
    3.2,
    wood,
  );
  g.beginPath();
  g.moveTo(-0.8, -12);
  g.quadraticCurveTo(-5.6, -15.5, -6.4, -24);
  ink(g, 0.7, 'rgba(255,230,190,0.6)');
  // the band, hanging slack, and the pouch
  g.beginPath();
  g.moveTo(-7, -24);
  g.quadraticCurveTo(-4, -18, 0, -17.6);
  g.quadraticCurveTo(4, -18, 7, -24);
  ink(g, 1.1, '#c83a2a');
  ellipse(g, 0, -17.6, 3.2, 1.8);
  fill(g, '#6a4022', 1);
  ellipse(g, 0, -19.6, 2.6, 2.6);
  fill(
    g,
    rad(
      g,
      0,
      -19.6,
      2.8,
      [
        [0, '#ffffff'],
        [1, '#b8d8ec'],
      ],
      -0.8,
      -20.4,
      0,
    ),
    1,
  );
  g.restore();
  hand(g, hx, hy, sk, 1);
  // his padded sleeve
  g.beginPath();
  g.moveTo(hx - 7.5, hy + 5);
  g.quadraticCurveTo(hx, hy + 3, hx + 7.5, hy + 4.5);
  g.lineTo(hx + 11, hy + 26);
  g.lineTo(hx - 11, hy + 26);
  g.closePath();
  fill(
    g,
    lin(g, hx - 8, 0, hx + 8, 0, [
      [0, '#3a72a8'],
      [1, '#163658'],
    ]),
    1.4,
  );
  g.beginPath();
  g.moveTo(hx - 7.6, hy + 5.5);
  g.quadraticCurveTo(hx, hy + 3.5, hx + 7.6, hy + 5);
  ink(g, 2.4, '#f4e8d0');
  owl(g, 22, 65.5, 1.12);
}
