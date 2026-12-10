/**
 * Outfits of Lyra, Oren and Dax (see `outfit-art.ts`), in the busts' 100×100 space:
 *  - Sakura Lyra: cherry-blossom pinks, blossoms in her circlet, petals drifting by.
 *  - Archangel Lyra: great white-gold wings, a double halo, white-gold armour, a winged sunburst
 *    on her staff, holy light and floating feathers.
 *  - Desert Rig Oren: sand and khaki, a desert scarf, dusty amber goggles, sand on the wind.
 *  - Mech Pilot Oren: a red-and-steel pilot suit, a holo visor, a robot arm behind him, holo panels.
 *  - Mountain Dax: moss green and stone grey, a climbing rope, a pine sprig on his hat.
 *  - Thunder Smith Dax: a rune hammer crackling with lightning, a winged helm, a storm, runes.
 * Top level: functions, types and plain constants only (hueRemap is safe to call).
 */
import { TAU, type Ctx2D } from '../ctx';
import { GOLD, gem, glow, goldEdge, halo, sparkle } from './anime-kit';
import { bustTime, lin, rad, type BustCostume, type G } from './hero-art';
import type { OutfitFx, OutfitPack } from './outfit-art';
import { hueRemap } from './recolor';

type C = Ctx2D;

// ------------------------------------------------------------------ shared pieces

/** A repeatable pseudo-random 0 … 1 from a number. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** 0 … 1 sawtooth over `p` seconds. */
const saw = (t: number, p: number, off = 0): number => (((t / p + off) % 1) + 1) % 1;
/** The portrait's clock, and a wave on it that rests at 0 when the clock does. */
const T0 = (): number => bustTime();
const wv = (speed: number, ph = 0): number => (bustTime() ? Math.sin(bustTime() * speed + ph) : 0);

/** An additive soft glow: one radial gradient (`col` at alpha ≥ 0.6, faded by `a`). */
function soft(g: C, x: number, y: number, r: number, col: string, a: number): void {
  if (a <= 0 || r <= 0) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= Math.min(1, a);
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, col);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.restore();
}

/** Adds a four-pointed star to the current path. */
function starPath(g: C, x: number, y: number, r: number): void {
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r * 0.75, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r * 0.75, y);
  g.quadraticCurveTo(x, y, x, y - r);
}

/** Runs `paint` in a head's space: tilted `tilt` about its neck (as anime-kit's `withHead`). */
function onHead(g: C, x: number, y: number, r: number, tilt: number, paint: () => void): void {
  const py = y + r * 1.5;
  g.save();
  g.translate(x, py);
  g.rotate(tilt);
  g.translate(-x, -py);
  paint();
  g.restore();
}

/** Strokes the current path as an outline then a fill colour (a cartoon line). */
function inked(g: C, col: string, w: number, line = '#1c1322', lw = 0.6): void {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = line;
  g.lineWidth = w + lw * 2;
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}

/** Fills the current path, then outlines it. */
function solid(
  g: C,
  fillCol: string | ReturnType<C['createLinearGradient']>,
  line = '#1c1322',
  w = 0.6,
): void {
  g.fillStyle = fillCol;
  g.fill();
  if (w > 0) {
    g.strokeStyle = line;
    g.lineWidth = w;
    g.lineJoin = 'round';
    g.stroke();
  }
}

/** A jagged bolt from (x0, y0) to (x1, y1) with `n` kinks (seeded): a wide glow then a white core. */
function bolt(
  g: C,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  n: number,
  seed: number,
  w: number,
  col: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  g.beginPath();
  g.moveTo(x0, y0);
  for (let k = 1; k < n; k++) {
    const f = k / n;
    const off = (hash(seed * 13 + k) - 0.5) * len * 0.34;
    g.lineTo(x0 + dx * f + (-dy / len) * off, y0 + dy * f + (dx / len) * off);
  }
  g.lineTo(x1, y1);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = col;
  g.lineWidth = w * 3.2;
  g.stroke();
  g.strokeStyle = '#f4fbff';
  g.lineWidth = w;
  g.stroke();
  g.restore();
}

/** `c` with each of its layers kept in its own save/restore, so no line or fill state leaks into the hero. */
function sealed(c: BustCostume): BustCostume {
  const wrap = (f?: (g: G) => void): ((g: G) => void) | undefined =>
    f &&
    ((g: G): void => {
      g.save();
      f(g);
      g.restore();
    });
  return { ...c, behind: wrap(c.behind), dress: wrap(c.dress), front: wrap(c.front) };
}

// ------------------------------------------------------------------ petals and blossoms

/** Adds one cherry petal (base at the origin, notched tip up, `r` long) turned `a` at (x, y). */
function petalPath(g: C, x: number, y: number, r: number, a: number, sx = 1): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const P = (u: number, v: number): [number, number] => [x + (c * u - s * v) * sx, y + s * u + c * v];
  g.moveTo(...P(0, 0));
  g.bezierCurveTo(...P(r * 0.62, -r * 0.2), ...P(r * 0.66, -r * 0.86), ...P(r * 0.24, -r));
  g.lineTo(...P(0, -r * 0.8));
  g.lineTo(...P(-r * 0.24, -r));
  g.bezierCurveTo(...P(-r * 0.66, -r * 0.86), ...P(-r * 0.62, -r * 0.2), ...P(0, 0));
  g.closePath();
}

/** A five-petalled cherry blossom of radius `r` at (x, y), turned `rot`: petals, a deep heart, stamens. */
function blossom(g: C, x: number, y: number, r: number, rot: number, line = '#a83a68'): void {
  g.beginPath();
  for (let k = 0; k < 5; k++) petalPath(g, x, y, r, rot + (k * TAU) / 5);
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, '#ff6f9e');
  gr.addColorStop(0.42, '#ffb8d0');
  gr.addColorStop(1, '#fff2f7');
  g.fillStyle = gr;
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = Math.max(0.35, r * 0.1);
  g.lineJoin = 'round';
  g.stroke();
  // the stamens: fine lines out from the heart, gold tips
  g.beginPath();
  for (let k = 0; k < 5; k++) {
    const a = rot + ((k + 0.5) * TAU) / 5 - Math.PI / 2;
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.42);
  }
  g.strokeStyle = '#d0306a';
  g.lineWidth = Math.max(0.3, r * 0.07);
  g.stroke();
  g.beginPath();
  for (let k = 0; k < 5; k++) {
    const a = rot + ((k + 0.5) * TAU) / 5 - Math.PI / 2;
    const px = x + Math.cos(a) * r * 0.44;
    const py = y + Math.sin(a) * r * 0.44;
    g.moveTo(px + r * 0.09, py);
    g.arc(px, py, r * 0.09, 0, TAU);
  }
  g.moveTo(x + r * 0.13, y);
  g.arc(x, y, r * 0.13, 0, TAU);
  g.fillStyle = '#ffd66a';
  g.fill();
}

/** A small leaf (a pointed oval) from (x, y) along angle `a`, `l` long, in `col`. */
function leafPath(g: C, x: number, y: number, l: number, a: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const w = l * 0.36;
  g.moveTo(x, y);
  g.quadraticCurveTo(x + c * l * 0.5 - s * w, y + s * l * 0.5 + c * w, x + c * l, y + s * l);
  g.quadraticCurveTo(x + c * l * 0.5 + s * w, y + s * l * 0.5 - c * w, x, y);
  g.closePath();
}

/** Petals in flight: `n` of them, falling and tumbling through a box of half size `R` round (0, 0). */
function fallingPetals(g: C, t: number, R: number, n: number, ph: number, size: number, seed: number): void {
  const cols = ['#ffc4da', '#ff9cc0', '#fff0f6'];
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 4.4 + (k % 3) * 0.9, hash(k + seed));
    const x = (hash(k + seed * 3) - 0.5) * R * 2 + Math.sin(t * 1.3 + k * 1.7) * R * 0.12 - u * R * 0.3;
    const y = -R * 1.05 + u * R * 2.1;
    const flip = Math.sin(t * 2.4 + k * 1.3);
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 6);
    g.beginPath();
    petalPath(
      g,
      x,
      y,
      R * size * (0.8 + 0.4 * hash(k + 5)),
      t * (1.1 + (k % 3) * 0.5) + k,
      0.35 + 0.65 * flip,
    );
    g.fillStyle = cols[k % 3]!;
    g.fill();
    g.restore();
  }
}

// ------------------------------------------------------------------ feathers

/** Adds a feather blade from (x, y) along angle `a`: `l` long, `w` wide, a soft point. */
function featherPath(g: C, x: number, y: number, a: number, l: number, w: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const P = (u: number, v: number): [number, number] => [x + c * u - s * v, y + s * u + c * v];
  g.moveTo(...P(0, -w * 0.3));
  g.bezierCurveTo(...P(l * 0.3, -w * 0.56), ...P(l * 0.82, -w * 0.5), ...P(l, 0));
  g.bezierCurveTo(...P(l * 0.8, w * 0.56), ...P(l * 0.3, w * 0.58), ...P(0, w * 0.3));
  g.closePath();
}

/** A loose feather drifting down, turned `a`, `l` long: white vane, gold quill. */
function looseFeather(g: C, x: number, y: number, l: number, a: number, flip: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(1, 0.45 + 0.55 * Math.abs(flip));
  g.beginPath();
  featherPath(g, -l / 2, 0, 0, l, l * 0.34);
  g.fillStyle = '#fffaf0';
  g.fill();
  // the outline and the quill in one stroke
  g.moveTo(-l * 0.62, 0);
  g.lineTo(l * 0.36, 0);
  g.strokeStyle = '#c89a48';
  g.lineWidth = Math.max(0.3, l * 0.05);
  g.stroke();
  g.restore();
}

/** Small gems set in gold at `pts`, all at once: three fills however many there are. */
function studs(g: C, pts: readonly (readonly [number, number])[], r: number, col: string): void {
  const dots = (rr: number, dx = 0, dy = 0): void => {
    g.beginPath();
    for (const [x, y] of pts) {
      g.moveTo(x + dx + rr, y + dy);
      g.arc(x + dx, y + dy, rr, 0, TAU);
    }
  };
  dots(r + 0.75);
  g.fillStyle = GOLD.line;
  g.fill();
  dots(r);
  g.fillStyle = col;
  g.fill();
  dots(r * 0.38, -r * 0.3, -r * 0.32);
  g.fillStyle = '#ffffff';
  g.fill();
}

// ------------------------------------------------------------------ Lyra

/** Lyra's head: skull centre, radius and tilt (see hero-anime-2.ts), and her face's 1.06 stretch. */
const LY = { x: 52, y: 40, r: 17, tilt: 0.1, sy: 1.06 } as const;

/** Runs `paint` on Lyra's head (tilted about her neck, her face stretched as her painter does). */
function onLyra(g: C, paint: () => void): void {
  onHead(g, LY.x, LY.y, LY.r, LY.tilt, () => {
    g.save();
    g.translate(LY.x, LY.y);
    g.scale(1, LY.sy);
    g.translate(-LY.x, -LY.y);
    paint();
    g.restore();
  });
}

/** Sakura Lyra's aura: a pink glow and petals wheeling round her (the far side of their orbit). */
const blossomAura: OutfitFx = (g, { t, R, hi, ph }) => {
  soft(g, 0, -R * 0.1, R * 1.05, 'rgba(255,160,205,0.75)', 0.28 + 0.1 * Math.sin(t * 1.6 + ph));
  blossomOrbit(g, t, R, hi, ph, false);
};

/** Sakura Lyra's petals: the near side of the orbit and petals falling past. */
const blossomSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  blossomOrbit(g, t, R, hi, ph, true);
  fallingPetals(g, t, R, hi ? 7 : 4, ph, hi ? 0.075 : 0.1, 3);
};

/** Petals riding a slow, tilted orbit round the figure; the near or far half. */
function blossomOrbit(g: C, t: number, R: number, hi: boolean, ph: number, front: boolean): void {
  const n = hi ? 6 : 4;
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const a = t * 0.7 + ph + (k * TAU) / n;
    if (Math.sin(a) >= 0 !== front) continue;
    const x = Math.cos(a) * R * 0.95;
    const y = Math.sin(a) * R * 0.3 - R * 0.1 + Math.sin(t * 1.7 + k) * R * 0.05;
    petalPath(g, x, y, R * (hi ? 0.07 : 0.1), t * 1.6 + k * 2, 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + k)));
  }
  g.fillStyle = front ? '#ffd2e4' : '#ff9cc2';
  g.fill();
}

const lyraBlossom: BustCostume = {
  recolor: hueRemap([
    // her gold (hair, stole, trims, light) blushes to cherry pink
    { hue: [26, 64], to: 343, s: 0.62, l: 0.07 },
    // the lilac shadows of her white robe turn rosy
    { hue: [222, 285], to: 336, s: 0.8 },
    // her sky-blue stones turn leaf green
    { hue: [188, 215], sat: [0.5, 1], to: 152, s: 0.75, l: -0.06 },
  ]),
  back: ['#ffb2d0', '#4a1230', 'light', false],
  behind(g) {
    g.save();
    g.translate(50, 54);
    blossomAura(g, { t: T0(), R: 46, hi: true, ph: 0 });
    g.restore();
  },
  front(g) {
    // a spray of blossoms in her circlet, over her left temple, with buds and two young leaves
    onLyra(g, () => {
      g.beginPath();
      leafPath(g, 66.5, 29, 6.2, -0.75);
      leafPath(g, 69.5, 33.5, 5.4, 0.15);
      leafPath(g, 59, 27.6, 4.6, -2.3);
      solid(
        g,
        lin(g, 58, 24, 72, 34, [
          [0, '#c8f08a'],
          [1, '#4aa04a'],
        ]),
        '#2a5a2a',
        0.45,
      );
      const sw = 0.05 * wv(1.8, 0.6);
      blossom(g, 60.4, 27.6, 3.8, -0.3 + sw);
      blossom(g, 69.6, 36.2, 3.3, 0.5 - sw);
      blossom(g, 65.6, 31.2, 5.2, 0.15 + sw);
      // two buds
      g.beginPath();
      for (const [bx, by] of [
        [71.6, 30.4],
        [57.6, 31],
      ] as const) {
        g.moveTo(bx + 1.1, by);
        g.ellipse(bx, by, 1.1, 1.4, 0.5, 0, TAU);
      }
      solid(g, '#ff8ab4', '#a83a68', 0.4);
      // a little blossom on the circlet's heart
      blossom(g, 52, 25.2, 2, 0.2);
    });
    g.save();
    g.translate(50, 52);
    blossomSparks(g, { t: T0(), R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** The head-of-radius-9.5 battle frame: a cherry blossom pin at the back of her hair. */
function blossomHat(g: C, t: number): void {
  const sw = 0.08 * Math.sin(t * 2.2);
  g.beginPath();
  leafPath(g, -6, -63, 4.4, -2.4);
  leafPath(g, -4.6, -61, 4, 2.6);
  g.fillStyle = '#6ac25a';
  g.fill();
  g.strokeStyle = '#1c1322';
  g.lineWidth = 0.5;
  g.stroke();
  blossom(g, -4.4, -63.6, 3.6, sw, '#1c1322');
  blossom(g, -0.4, -66.2, 2.5, 0.6 - sw, '#1c1322');
}

// ------------------------------------------------------------------ Archangel Lyra

/** The archangel's warm light: white-gold, at alpha ≥ 0.6 (faded through globalAlpha). */
const HOLY = 'rgba(255,236,176,0.95)';

/**
 * One pair of her great wings (both sides, mirrored about her spine at x = 52): three rows of
 * feathers hung from a raised arm, each row one path; the long flight feathers at the back, the
 * coverts over them, the small scallops along the arm, then quills and a bright leading edge.
 */
function archWings(g: G, flap: number): void {
  const root: [number, number] = [15, 72];
  const ctl: [number, number] = [33, 42];
  const wrist: [number, number] = [39, 7];
  const Q = (u: number): [number, number] => {
    const a = (1 - u) * (1 - u);
    const b = 2 * u * (1 - u);
    const c = u * u;
    return [a * root[0] + b * ctl[0] + c * wrist[0], a * root[1] + b * ctl[1] + c * wrist[1]];
  };
  /** Each row: count, first point along the arm, angles and lengths from root to wrist, width. */
  const rows: readonly (readonly [number, number, number, number, number, number, number])[] = [
    [10, 0.2, 1.38, 0.9, 24, 30, 0.3],
    [8, 0.16, 1.24, 0.72, 14, 16, 0.42],
    [7, 0.1, 1.05, 0.5, 7.5, 8.8, 0.6],
  ];
  /** The primaries: fanning up and out from the wrist [angle, length]. */
  const prims: readonly (readonly [number, number])[] = [
    [0.3, 20],
    [-0.1, 18],
    [-0.5, 16],
    [-0.9, 13],
  ];
  const feathers = (ri: number, quill: boolean): void => {
    const [n, u0, a0, a1, l0, l1, w] = rows[ri]!;
    for (let i = 0; i < n; i++) {
      const u = u0 + ((1 - u0) * i) / (n - 1);
      const [bx, by] = Q(u);
      const a = a0 + (a1 - a0) * Math.pow(u, 1.3);
      const l = l0 + (l1 - l0) * u;
      if (quill) {
        if (i < 2) continue;
        g.moveTo(bx + Math.cos(a) * l * 0.45, by + Math.sin(a) * l * 0.45);
        g.lineTo(bx + Math.cos(a) * l * 0.88, by + Math.sin(a) * l * 0.88);
      } else featherPath(g, bx, by, a, l, l * w);
    }
    if (ri) return;
    prims.forEach(([a, l], i) => {
      const bx = wrist[0] - 1.5 + i * 0.4;
      const by = wrist[1] + 3 - i * 1.2;
      if (quill) {
        g.moveTo(bx + Math.cos(a) * l * 0.3, by + Math.sin(a) * l * 0.3);
        g.lineTo(bx + Math.cos(a) * l * 0.88, by + Math.sin(a) * l * 0.88);
      } else featherPath(g, bx, by, a, l, l * 0.27);
    });
  };
  const sides = (paint: () => void): void => {
    for (const sd of [-1, 1] as const) {
      g.save();
      g.translate(52, 0);
      g.scale(sd, 1);
      g.translate(root[0], root[1]);
      g.rotate(flap);
      g.translate(-root[0], -root[1]);
      paint();
      g.restore();
    }
  };
  const fills: [number, string][][] = [
    [
      [0, '#f0c870'],
      [0.3, '#fff0d0'],
      [0.62, '#ffffff'],
      [1, '#dce6ff'],
    ],
    [
      [0, '#eebc50'],
      [0.38, '#ffe9b8'],
      [0.8, '#ffffff'],
    ],
    [
      [0, '#e2a438'],
      [0.5, '#ffd880'],
      [1, '#fff6dc'],
    ],
  ];
  for (let ri = 0; ri < 3; ri++) {
    g.beginPath();
    sides(() => feathers(ri, false));
    g.fillStyle = rad(g, 52, 66, 64, fills[ri]!, 52, 66, 8);
    g.fill();
    g.strokeStyle = '#9a6a24';
    g.lineWidth = 0.5;
    g.lineJoin = 'round';
    g.stroke();
    if (!ri) {
      // the quills of the flight feathers
      g.beginPath();
      sides(() => feathers(0, true));
      g.strokeStyle = 'rgba(214,160,64,0.8)';
      g.lineWidth = 0.4;
      g.stroke();
    }
  }
  // the bright leading edge of the arm
  g.beginPath();
  sides(() => {
    g.moveTo(root[0], root[1] - 6);
    g.quadraticCurveTo(ctl[0] - 0.6, ctl[1] - 1, wrist[0] + 0.5, wrist[1] - 1.5);
  });
  g.strokeStyle = '#8a5a1a';
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.stroke();
  g.strokeStyle = '#fff2c4';
  g.lineWidth = 1.4;
  g.stroke();
}

/** The great halo behind her head: a gold ring crowned with rays and pearls, turning slowly. */
function archHalo(g: G, breath: number): void {
  const T = T0();
  const hx = 53;
  const hy = 35;
  const R = 31 + breath * 0.6;
  glow(g, hx, hy, 42, HOLY, 0.16 + 0.08 * breath);
  g.save();
  g.translate(hx, hy);
  g.rotate(T * 0.12);
  // the rays of the crown, long and short
  g.beginPath();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU;
    const r1 = R + (i % 2 ? 3 : 5.6);
    g.moveTo(Math.cos(a - 0.04) * (R + 0.8), Math.sin(a - 0.04) * (R + 0.8));
    g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    g.lineTo(Math.cos(a + 0.04) * (R + 0.8), Math.sin(a + 0.04) * (R + 0.8));
    g.closePath();
  }
  g.fillStyle = lin(g, -R, -R, R, R, [
    [0, GOLD.hi],
    [0.5, GOLD.base],
    [1, GOLD.mid],
  ]);
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.4;
  g.stroke();
  // the ring
  g.beginPath();
  g.arc(0, 0, R, 0, TAU);
  g.strokeStyle = GOLD.line;
  g.lineWidth = 2.8;
  g.stroke();
  g.strokeStyle = GOLD.base;
  g.lineWidth = 1.8;
  g.stroke();
  g.strokeStyle = GOLD.hi;
  g.lineWidth = 0.6;
  g.stroke();
  // pearls set round it
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + TAU / 48;
    g.moveTo(Math.cos(a) * R + 1.1, Math.sin(a) * R);
    g.arc(Math.cos(a) * R, Math.sin(a) * R, 1.1, 0, TAU);
  }
  g.fillStyle = '#fffaf0';
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.35;
  g.stroke();
  g.restore();
  // an inner ring of fine light turning the other way
  g.save();
  g.translate(hx, hy);
  g.rotate(-T * 0.2);
  g.globalCompositeOperation = 'lighter';
  g.setLineDash([2.2, 1.6]);
  g.beginPath();
  g.arc(0, 0, R - 4.2, 0, TAU);
  g.strokeStyle = HOLY;
  g.globalAlpha = 0.7;
  g.lineWidth = 0.7;
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

/** Long beams of holy light slanting down from above, swaying and breathing (one gradient, one fill). */
function holyRays(g: C, t: number, R: number, n: number, a: number): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= a * (0.8 + 0.2 * Math.sin(t * 0.9));
  const gr = g.createLinearGradient(0, -R * 1.2, 0, R * 1.1);
  gr.addColorStop(0, 'rgba(255,248,214,0.9)');
  gr.addColorStop(1, 'rgba(255,248,214,0)');
  g.fillStyle = gr;
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const x = (k / (n - 1) - 0.5) * R * 1.9 + Math.sin(t * 0.4 + k * 1.9) * R * 0.06;
    const w = R * (0.06 + 0.05 * hash(k + 4)) * (0.75 + 0.25 * Math.sin(t * 0.9 + k * 2.3));
    const sl = R * 0.32;
    g.moveTo(x - w * 0.5 - sl, -R * 1.2);
    g.lineTo(x + w * 0.5 - sl, -R * 1.2);
    g.lineTo(x + w * 1.4, R * 1.1);
    g.lineTo(x - w * 1.4, R * 1.1);
    g.closePath();
  }
  g.fill();
  g.restore();
}

/** Small wings behind a battle figure: one scalloped shape per side, white over a gold under-row. */
function smallWings(g: C, t: number, R: number, ph: number): void {
  const flap = 0.12 * Math.sin(t * 3 + ph);
  for (const layer of [0, 1]) {
    g.beginPath();
    for (const sd of [-1, 1]) {
      g.save();
      g.scale(sd, 1);
      g.translate(R * 0.08, -R * 0.12);
      g.rotate(-flap);
      const s = R * (layer ? 0.9 : 1);
      g.moveTo(0, 0);
      g.quadraticCurveTo(s * 0.2, -s * 0.72, s * 0.86, -s * 0.78);
      for (let i = 0; i < 5; i++) {
        const u0 = i / 5;
        const u1 = (i + 1) / 5;
        const x0 = s * (0.86 - u0 * 0.62);
        const x1 = s * (0.86 - u1 * 0.62);
        const y0 = -s * 0.78 + u0 * s * (0.95 + 0.2 * (1 - u0));
        const y1 = -s * 0.78 + u1 * s * (0.95 + 0.2 * (1 - u1));
        g.quadraticCurveTo(x0 + s * 0.12, (y0 + y1) / 2 + s * 0.12, x1, y1);
      }
      g.lineTo(0, 0);
      g.closePath();
      g.restore();
    }
    g.fillStyle = layer ? '#fffaf0' : '#f2c868';
    g.fill();
    g.strokeStyle = layer ? '#c89a48' : '#8a5a1a';
    g.lineWidth = R * 0.016;
    g.stroke();
  }
}

/** The archangel's aura: holy rays and a gold glow round a portrait; small beating wings in battle. */
const archAura: OutfitFx = (g, { t, R, hi, ph }) => {
  const p = 0.5 + 0.5 * Math.sin(t * 1.5 + ph);
  if (hi) {
    holyRays(g, t, R, 6, 0.4);
    return;
  }
  soft(g, 0, -R * 0.15, R * 1.15, HOLY, 0.4 + 0.12 * p);
  smallWings(g, t, R, ph);
};

/** Feathers drifting down past her, and motes of light winking. */
const archSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  const n = hi ? 5 : 4;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 5.2 + (k % 3) * 1.1, hash(k + 40));
    // round a portrait they keep to the sides, clear of her face
    const x = hi
      ? (k % 2 ? 1 : -1) * R * (0.42 + 0.5 * hash(k + 44)) + Math.sin(t * 1.1 + k * 2) * R * 0.08
      : (hash(k + 44) - 0.5) * R * 1.9 + Math.sin(t * 1.1 + k * 2) * R * 0.14;
    const y = -R * 1.05 + u * R * 2.1;
    g.save();
    g.globalAlpha *= Math.min(1, (1 - u) * 3, u * 6);
    looseFeather(
      g,
      x,
      y,
      R * (hi ? 0.13 : 0.2),
      0.5 + Math.sin(t * 1.4 + k) * 0.7,
      Math.sin(t * 1.9 + k * 1.3),
    );
    g.restore();
  }
  if (!t) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.beginPath();
  const m = hi ? 7 : 4;
  for (let k = 0; k < m; k++) {
    const tw = Math.max(0, Math.sin(t * (1.7 + (k % 3) * 0.4) + k * 2.3 + ph));
    if (tw < 0.1) continue;
    starPath(g, (hash(k + 61) - 0.5) * R * 2, (hash(k + 71) - 0.5) * R * 1.9, R * (hi ? 0.045 : 0.07) * tw);
  }
  g.fillStyle = '#fff6d0';
  g.fill();
  g.restore();
};

const lyraArchangel: BustCostume = {
  recolor: ((): ((css: string) => string) => {
    const f = hueRemap([
      // her gold hair (and the robe's gold) pales toward platinum
      { hue: [26, 64], to: 41, s: 0.8, l: 0.08 },
      // the lilac shadows of her robe turn a heavenly blue
      { hue: [222, 285], to: 222, s: 1.25 },
    ]);
    // her own dusky vignette is lifted so the wings shine out to the edges
    return (css: string): string => (css === 'rgba(62,48,0,0.58)' ? 'rgba(62,48,0,0)' : f(css));
  })(),
  back: ['#8ea2ec', '#0c1040', 'light', true],
  behind(g) {
    const T = T0();
    const breath = T ? 0.5 + 0.5 * Math.sin(T * 1.5) : 0.5;
    g.save();
    g.translate(50, 50);
    archAura(g, { t: T, R: 50, hi: true, ph: 0 });
    g.restore();
    archWings(g, 0.045 * wv(1.4));
    archHalo(g, breath);
    // the sunburst behind the head of her staff
    g.save();
    g.translate(20, 24);
    g.rotate(T * 0.25);
    g.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const r1 = i % 2 ? 15 : 21;
      g.moveTo(Math.cos(a - 0.11) * 8, Math.sin(a - 0.11) * 8);
      g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      g.lineTo(Math.cos(a + 0.11) * 8, Math.sin(a + 0.11) * 8);
      g.closePath();
    }
    g.fillStyle = rad(g, 0, 0, 21, [
      [0, '#fff8d8'],
      [0.6, '#ffd870'],
      [1, '#e0a030'],
    ]);
    g.fill();
    g.strokeStyle = GOLD.line;
    g.lineWidth = 0.4;
    g.stroke();
    g.restore();
  },
  dress(g) {
    archArmour(g);
  },
  front(g) {
    const T = T0();
    // the wings of the sunburst on her staff's orb
    archStaffWings(g);
    // the winged circlet, and the floating ring of light over her head
    onLyra(g, () => {
      for (const sd of [-1, 1] as const) {
        g.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 - sd * (0.55 + i * 0.32);
          const l = 9 - i * 1.6;
          g.save();
          g.translate(52 + sd * 13.2, 31.2);
          g.scale(1, 1);
          featherPath(g, 0, 0, a, l, l * 0.34);
          g.restore();
        }
        g.fillStyle = lin(g, 52 + sd * 13, 32, 52 + sd * 20, 22, [
          [0, GOLD.base],
          [1, '#fffbe8'],
        ]);
        g.fill();
        g.strokeStyle = GOLD.line;
        g.lineWidth = 0.45;
        g.stroke();
      }
      studs(
        g,
        [
          [52 + 13.2, 31.6],
          [52 - 13.2, 31.6],
        ],
        1.1,
        '#5ab4ff',
      );
      const by = 13.6 + 0.6 * wv(1.7, 0.4);
      halo(g, 52, by, 9, HOLY, 0.5);
      g.beginPath();
      g.ellipse(52, by, 11.5, 2.9, 0, 0, TAU);
      g.strokeStyle = 'rgba(160,110,30,0.9)';
      g.lineWidth = 2.4;
      g.stroke();
      g.strokeStyle = '#ffe9a0';
      g.lineWidth = 1.5;
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.5;
      g.stroke();
    });
    g.save();
    g.translate(50, 50);
    archSparks(g, { t: T, R: 50, hi: true, ph: 0 });
    g.restore();
    if (T) {
      const u = saw(T, 3.8, 0.2);
      const b = u < 0.18 ? Math.sin((u / 0.18) * Math.PI) : 0;
      if (b > 0) sparkle(g, 66, 76, 6 * b, '#ffffff', b, u * 2);
    }
  },
};

/** Her armour, over the robe: a white-enamel breastplate in gold filigree and feathered gold pauldrons. */
function archArmour(g: G): void {
  const cx = 52;
  const plate = (): void => {
    g.beginPath();
    g.moveTo(cx - 13.5, 104);
    g.bezierCurveTo(cx - 14.5, 92, cx - 15.5, 82, cx - 12.5, 75.5);
    g.quadraticCurveTo(cx - 6, 79.5, cx, 77.5);
    g.quadraticCurveTo(cx + 6, 79.5, cx + 12.5, 75.5);
    g.bezierCurveTo(cx + 15.5, 82, cx + 14.5, 92, cx + 13.5, 104);
    g.closePath();
  };
  plate();
  g.fillStyle = lin(g, cx - 14, 76, cx + 14, 104, [
    [0, '#ffffff'],
    [0.5, '#f4f0ff'],
    [1, '#b8c0e8'],
  ]);
  g.fill();
  g.strokeStyle = '#4a3a62';
  g.lineWidth = 0.7;
  g.stroke();
  goldEdge(g, plate, 1.2);
  // the filigree: gold scrolls curling up from the waist, and a ridge down the middle
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    g.moveTo(cx + sd * 1.2, 103);
    g.bezierCurveTo(cx + sd * 9, 99, cx + sd * 11, 92, cx + sd * 7, 89.5);
    g.bezierCurveTo(cx + sd * 4.6, 88, cx + sd * 3.4, 91, cx + sd * 5.4, 92);
    g.moveTo(cx + sd * 11.5, 80);
    g.quadraticCurveTo(cx + sd * 8, 86, cx + sd * 10.5, 92);
  }
  g.moveTo(cx, 88);
  g.lineTo(cx, 103);
  g.strokeStyle = GOLD.mid;
  g.lineWidth = 0.8;
  g.lineCap = 'round';
  g.stroke();
  g.strokeStyle = GOLD.hi;
  g.lineWidth = 0.3;
  g.stroke();
  gem(g, cx, 95.5, 1.9, '#4a8cff', { glow: 0.5 });
  // feathered gold pauldrons: three lames each, stacked down the shoulder
  for (const sd of [-1, 1] as const) {
    g.beginPath();
    for (let i = 2; i >= 0; i--) {
      const x0 = cx + sd * (13 + i * 2.4);
      const y0 = 73.5 + i * 3.6;
      const l = 15 - i * 1.4;
      featherPath(g, x0, y0, sd > 0 ? 0.32 + i * 0.16 : Math.PI - 0.32 - i * 0.16, l, 7.6 - i * 0.8);
    }
    g.fillStyle = lin(g, cx + sd * 13, 72, cx + sd * 30, 88, [
      [0, GOLD.hi],
      [0.45, GOLD.base],
      [1, GOLD.low],
    ]);
    g.fill();
    g.strokeStyle = GOLD.line;
    g.lineWidth = 0.55;
    g.stroke();
  }
  studs(
    g,
    [
      [cx - 14.4, 75.6],
      [cx + 14.4, 75.6],
    ],
    1.3,
    '#4a8cff',
  );
}

/** Two small gold wings flaring from the cradle of her staff's orb (it sits at (20, 24)). */
function archStaffWings(g: G): void {
  const fl = 0.06 * wv(2.1, 1);
  for (const sd of [-1, 1] as const) {
    g.save();
    g.translate(20 + sd * 6, 27);
    g.rotate(sd * fl);
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = sd > 0 ? -0.35 - i * 0.28 : Math.PI + 0.35 + i * 0.28;
      const l = 11 - i * 1.8;
      featherPath(g, 0, 0, a, l, l * 0.32);
    }
    g.fillStyle = lin(g, 0, 0, sd * 10, -8, [
      [0, GOLD.base],
      [1, '#fffbe8'],
    ]);
    g.fill();
    g.strokeStyle = GOLD.line;
    g.lineWidth = 0.45;
    g.stroke();
    g.restore();
  }
}

/** Battle headwear: a double halo floating over her head and small gold wings at her temples. */
function archHat(g: C, t: number): void {
  const by = -71.5 + Math.sin(t * 2) * 0.8;
  soft(g, 1, by, 9, HOLY, 0.45);
  g.lineCap = 'round';
  for (const [rx, ry, dy] of [
    [8.2, 2.3, 0],
    [5.6, 1.5, -2.4],
  ] as const) {
    g.beginPath();
    g.ellipse(1, by + dy, rx, ry, -0.06, 0, TAU);
    inked(g, dy ? '#fff6c8' : '#ffd860', dy ? 1 : 1.4, '#8a5a1a', 0.45);
  }
  for (const sd of [-1, 1]) {
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 - sd * (0.7 + i * 0.35);
      featherPath(g, 1 + sd * 8.6, -60.5, a, 6.2 - i * 1.1, 2.2 - i * 0.3);
    }
    g.fillStyle = '#ffe7a0';
    g.fill();
    g.strokeStyle = '#1c1322';
    g.lineWidth = 0.5;
    g.stroke();
  }
}

// ------------------------------------------------------------------ Oren

/** Oren's head: skull centre, radius and tilt (see hero-anime-3.ts). */
const OR = { x: 46, y: 41, r: 16.5, tilt: 0.1 } as const;
/** His goggle lenses (in his head's space): centres and radii. */
const OR_LENS: readonly (readonly [number, number, number, number])[] = [
  [39.24, 30.3, 3.56, 3.3],
  [52.44, 30.3, 3.63, 3.3],
];

/** Desert Rig Oren's aura: a warm, dusty haze and streaks of sand blowing past. */
const desertAura: OutfitFx = (g, { t, R, hi, ph }) => {
  soft(g, 0, R * 0.1, R * 1.05, 'rgba(255,196,120,0.7)', 0.26 + 0.08 * Math.sin(t * 1.3 + ph));
  sandStreaks(g, t, R, hi ? 5 : 3, ph, 0.5);
};

/** Sand grains and streaks on the wind, in front. */
const desertSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  sandStreaks(g, t, R, hi ? 3 : 2, ph + 3, 0.75);
  g.beginPath();
  const n = hi ? 16 : 8;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 1.6 + (k % 4) * 0.35, hash(k + 81));
    const x = -R * 1.1 + u * R * 2.2;
    const y = (hash(k + 83) - 0.5) * R * 1.8 + Math.sin(t * 3 + k) * R * 0.04 + u * R * 0.12;
    const r = R * (hi ? 0.012 : 0.02) * (0.7 + 0.6 * hash(k + 85));
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fillStyle = '#ffe2a8';
  g.fill();
};

/** Curved streaks of blown sand crossing from left to right. */
function sandStreaks(g: C, t: number, R: number, n: number, ph: number, a: number): void {
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,226,170,0.85)';
  g.lineWidth = R * 0.018;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 2.4 + (k % 3) * 0.5, hash(k + 91));
    const x = -R * 1.3 + u * R * 2.6;
    const y = (hash(k + 93) - 0.5) * R * 1.6;
    const l = R * (0.3 + 0.2 * hash(k + 95));
    g.globalAlpha = a * Math.min(1, u * 4, (1 - u) * 4);
    g.beginPath();
    g.moveTo(x - l, y + l * 0.12);
    g.quadraticCurveTo(x - l * 0.4, y - l * 0.14, x, y);
    g.stroke();
  }
  g.restore();
}

/** His desert scarf, a cowl draped round his neck under his chin, one end hanging and stirring. */
function desertScarf(g: G): void {
  const sway = wv(2.3);
  const base = '#c2aa6a';
  const line = '#3a2810';
  // the hanging end over his chest, its fringe swinging
  const tx = 34.6 + sway * 1.4;
  const ty = 93;
  g.beginPath();
  g.moveTo(34.4, 75);
  g.bezierCurveTo(32.4, 82, tx - 4, ty - 8, tx - 3.6, ty);
  g.lineTo(tx + 3.8, ty + 0.6);
  g.bezierCurveTo(tx + 3, ty - 8, 40.4, 82, 40.4, 76);
  g.closePath();
  solid(
    g,
    lin(g, 32, 72, tx + 4, ty, [
      [0, '#e8d6a8'],
      [0.5, base],
      [1, '#8a6c40'],
    ]),
    line,
    0.6,
  );
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const x = tx - 3.2 + i * 1.4;
    g.moveTo(x, ty + 0.1 + i * 0.1);
    g.lineTo(x + sway * 0.5 - 0.2, ty + 2.6 + i * 0.1);
  }
  g.strokeStyle = '#7a5a30';
  g.lineWidth = 0.6;
  g.lineCap = 'round';
  g.stroke();
  g.beginPath();
  g.moveTo(tx - 3.6, ty - 2.6);
  g.lineTo(tx + 3.7, ty - 2);
  g.moveTo(tx - 3.7, ty - 4.2);
  g.lineTo(tx + 3.5, ty - 3.6);
  g.strokeStyle = '#6a4a24';
  g.lineWidth = 0.7;
  g.stroke();
  // the cowl: wound from shoulder to shoulder, sagging in soft drapes, knotted on his right
  const cowl = (): void => {
    g.beginPath();
    g.moveTo(28.8, 73);
    g.bezierCurveTo(30.6, 67.4, 36.4, 64.4, 46, 64.8);
    g.bezierCurveTo(55, 64.2, 61, 66.4, 64, 71.4);
    g.bezierCurveTo(63, 75.6, 60.6, 77.8, 57.4, 78.2);
    g.quadraticCurveTo(55, 81, 50.6, 80.6);
    g.quadraticCurveTo(46, 83.6, 40.6, 81);
    g.quadraticCurveTo(35, 80.6, 32.6, 77.6);
    g.quadraticCurveTo(29.4, 76.4, 28.8, 73);
    g.closePath();
  };
  cowl();
  solid(
    g,
    lin(g, 32, 64, 58, 84, [
      [0, '#efe0b6'],
      [0.42, base],
      [1, '#86683c'],
    ]),
    line,
    0.75,
  );
  // creases running from the knot across the wrap
  g.beginPath();
  g.moveTo(39.4, 72.6);
  g.bezierCurveTo(44, 69.6, 52, 68.4, 59.4, 68.6);
  g.moveTo(40.4, 75);
  g.bezierCurveTo(46, 74.2, 54, 74.6, 61.4, 73.4);
  g.moveTo(40.6, 77.2);
  g.bezierCurveTo(44, 79, 49, 79.4, 53.4, 78.4);
  g.moveTo(33.4, 70.6);
  g.quadraticCurveTo(36.4, 68.6, 41, 67.6);
  g.strokeStyle = 'rgba(96,66,30,0.8)';
  g.lineWidth = 0.6;
  g.lineCap = 'round';
  g.stroke();
  // the woven pattern: a stripe along a fold and a dotted line beside it
  g.beginPath();
  g.moveTo(41, 73.8);
  g.bezierCurveTo(46, 71.8, 53, 71.4, 60.6, 70.8);
  g.strokeStyle = '#6e4e26';
  g.lineWidth = 0.95;
  g.stroke();
  g.setLineDash([0.7, 1.1]);
  g.beginPath();
  g.moveTo(41.4, 76.2);
  g.bezierCurveTo(47, 76.6, 54, 76.8, 59.4, 75.6);
  g.moveTo(34, 73.4);
  g.quadraticCurveTo(36, 70.4, 40.6, 69.6);
  g.strokeStyle = '#5a3e1c';
  g.lineWidth = 0.65;
  g.stroke();
  g.setLineDash([]);
  // the knot
  g.beginPath();
  g.moveTo(34, 73.6);
  g.bezierCurveTo(33.6, 70.2, 39.6, 69.6, 41, 72.6);
  g.bezierCurveTo(42, 75.6, 39.6, 78, 37, 77.6);
  g.bezierCurveTo(35, 77.4, 34, 75.6, 34, 73.6);
  g.closePath();
  solid(
    g,
    lin(g, 34, 70, 41, 78, [
      [0, '#ead8a8'],
      [1, '#9a7c48'],
    ]),
    line,
    0.6,
  );
  g.beginPath();
  g.moveTo(35.4, 72.4);
  g.quadraticCurveTo(37.6, 74, 38.4, 77);
  g.strokeStyle = 'rgba(96,66,30,0.8)';
  g.lineWidth = 0.5;
  g.stroke();
  // sun along its upper edge
  g.beginPath();
  g.moveTo(31.6, 70.4);
  g.bezierCurveTo(34, 66.8, 39, 65.4, 47, 65.6);
  g.strokeStyle = 'rgba(255,248,220,0.85)';
  g.lineWidth = 0.7;
  g.stroke();
}

const orenDesert: BustCostume = {
  recolor: hueRemap([
    // the red bandana and the tool handles fade to a dusty terracotta
    { hue: [345, 375], sat: [0.4, 1], to: 24, s: 0.55, l: 0.04 },
    // the goggles' cyan lenses turn to sun-amber
    { hue: [180, 215], sat: [0.35, 1], to: 36, s: 1, l: -0.05 },
    // brass dulled by the sand
    { hue: [33, 64], sat: [0.3, 1], to: 36, s: 0.6, l: -0.03 },
  ]),
  back: ['#ffd8a0', '#5a2a10', 'light', false],
  behind(g) {
    const T = T0();
    // the desert sun, and the dunes rolling away behind him
    glow(g, 75, 19, 26, 'rgba(255,236,190,0.95)', 0.55 + 0.08 * wv(1.1));
    g.beginPath();
    g.arc(75, 19, 8.5, 0, TAU);
    g.fillStyle = rad(g, 75, 19, 8.5, [
      [0, '#fffaf0'],
      [0.7, '#fff0c8'],
      [1, '#ffd890'],
    ]);
    g.fill();
    g.beginPath();
    g.moveTo(0, 62);
    g.bezierCurveTo(18, 54, 34, 58, 50, 64);
    g.bezierCurveTo(66, 58, 84, 52, 100, 58);
    g.lineTo(100, 104);
    g.lineTo(0, 104);
    g.closePath();
    g.fillStyle = lin(g, 0, 52, 0, 90, [
      [0, '#e8a868'],
      [1, '#a85a2a'],
    ]);
    g.fill();
    g.beginPath();
    g.moveTo(0, 74);
    g.bezierCurveTo(14, 66, 30, 68, 44, 76);
    g.bezierCurveTo(60, 70, 80, 66, 100, 72);
    g.lineTo(100, 104);
    g.lineTo(0, 104);
    g.closePath();
    g.fillStyle = lin(g, 0, 66, 0, 100, [
      [0, '#d08a4c'],
      [1, '#7a3a18'],
    ]);
    g.fill();
    // the dunes' sunlit crests
    g.beginPath();
    g.moveTo(2, 61.2);
    g.bezierCurveTo(18, 53.6, 34, 57.6, 49, 63.4);
    g.moveTo(52, 63);
    g.bezierCurveTo(66, 57.6, 84, 51.6, 99, 57.4);
    g.strokeStyle = 'rgba(255,228,180,0.8)';
    g.lineWidth = 0.7;
    g.stroke();
    g.save();
    g.translate(50, 54);
    desertAura(g, { t: T, R: 46, hi: true, ph: 0 });
    g.restore();
  },
  front(g) {
    desertScarf(g);
    // a film of sand on his goggle lenses, a few grains on the brass
    onHead(g, OR.x, OR.y, OR.r, OR.tilt, () => {
      g.beginPath();
      for (const [lx, ly, rx, ry] of OR_LENS) {
        g.moveTo(lx + rx, ly + ry * 0.1);
        g.ellipse(lx, ly + ry * 0.1, rx, ry * 0.9, 0, 0.15, Math.PI - 0.15);
        g.closePath();
      }
      g.fillStyle = 'rgba(232,206,160,0.5)';
      g.fill();
      g.beginPath();
      for (let i = 0; i < 9; i++) {
        const [lx, ly, rx] = OR_LENS[i % 2]!;
        const a = hash(i + 7) * TAU;
        const d = rx * (1.05 + 0.3 * hash(i + 9));
        const px = lx + Math.cos(a) * d;
        const py = ly + Math.sin(a) * d * 0.9;
        g.moveTo(px + 0.3, py);
        g.arc(px, py, 0.3, 0, TAU);
      }
      g.fillStyle = '#f0dcb0';
      g.fill();
    });
    g.save();
    g.translate(50, 52);
    desertSparks(g, { t: T0(), R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle headwear: a khaki wrap over his hair, its ends blowing back, dusty amber goggles on it. */
function desertHat(g: C, t: number): void {
  const fl = Math.sin(t * 5);
  // the ends streaming back
  g.beginPath();
  g.moveTo(-6.5, -63);
  g.quadraticCurveTo(-12, -63 + fl, -16, -60 + fl * 1.6);
  g.lineTo(-14.2, -58.6 + fl * 1.2);
  g.quadraticCurveTo(-10.5, -60, -7, -59.6);
  g.closePath();
  solid(g, '#a8905a', '#1c1322', 0.7);
  // the wrap over the crown of his head
  g.beginPath();
  g.moveTo(-9.4, -59.6);
  g.bezierCurveTo(-10.2, -66, -5, -69.4, 1.4, -69.2);
  g.bezierCurveTo(7.6, -69, 11.6, -65.4, 11, -59.4);
  g.quadraticCurveTo(1, -62.8, -9.4, -59.6);
  g.closePath();
  solid(g, '#d0b47a', '#1c1322', 0.9);
  g.beginPath();
  g.moveTo(-8.6, -62);
  g.quadraticCurveTo(1, -65, 10.6, -61.8);
  g.strokeStyle = '#7a5a30';
  g.lineWidth = 0.8;
  g.stroke();
  // the goggles
  g.beginPath();
  g.moveTo(-9.6, -61.4);
  g.quadraticCurveTo(1, -64.4, 11.2, -61.2);
  g.strokeStyle = '#4a3420';
  g.lineWidth = 1.3;
  g.stroke();
  for (const [lx, lr] of [
    [2.9, 2.7],
    [8.3, 2.2],
  ] as const) {
    g.beginPath();
    g.ellipse(lx, -62.4, lr, 2.4, 0, 0, TAU);
    solid(g, '#a07a40', '#1c1322', 0.7);
    g.beginPath();
    g.ellipse(lx, -62.4, lr * 0.66, 1.6, 0, 0, TAU);
    g.fillStyle = '#ffb84a';
    g.fill();
    g.beginPath();
    g.ellipse(lx, -61.8, lr * 0.62, 0.9, 0, 0, Math.PI);
    g.fillStyle = 'rgba(236,212,170,0.75)';
    g.fill();
  }
}

// ------------------------------------------------------------------ Mech Pilot Oren

/** His suit's colours: the red, the steel, the warning yellow and the holo cyan. */
const MR = { red: '#e8402c', redD: '#7a140e', steel: '#b8c2d0', steelD: '#4a5466', glow: '#ffd03a' } as const;
const HOLO = 'rgba(90,230,255,0.9)';

/** A steel joint: a ring round a glowing hub, at (x, y), radius `r`. */
function joint(g: G, x: number, y: number, r: number, on: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  solid(
    g,
    lin(g, x - r, y - r, x + r, y + r, [
      [0, '#eef2f8'],
      [0.5, MR.steel],
      [1, MR.steelD],
    ]),
    '#14161e',
    0.6,
  );
  halo(g, x, y, r * 1.4, 'rgba(255,208,58,0.9)', 0.6 * on);
  g.beginPath();
  g.arc(x, y, r * 0.45, 0, TAU);
  g.fillStyle = '#fff2b0';
  g.fill();
}

/** An armoured arm segment from (x0, y0) to (x1, y1), `w` wide at the root, `w1` at the end: red plate on steel. */
function limb(g: G, x0: number, y0: number, x1: number, y1: number, w: number, w1: number): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  // the steel core
  g.beginPath();
  g.moveTo(x0 + nx * w * 0.5, y0 + ny * w * 0.5);
  g.lineTo(x1 + nx * w1 * 0.5, y1 + ny * w1 * 0.5);
  g.lineTo(x1 - nx * w1 * 0.5, y1 - ny * w1 * 0.5);
  g.lineTo(x0 - nx * w * 0.5, y0 - ny * w * 0.5);
  g.closePath();
  solid(
    g,
    lin(g, x0 + nx * w, y0 + ny * w, x0 - nx * w, y0 - ny * w, [
      [0, '#dfe6ee'],
      [0.5, '#8a96a8'],
      [1, '#3a4252'],
    ]),
    '#14161e',
    0.6,
  );
  // the red armour shell over its middle, with a light line along it
  const a = 0.16;
  const b = 0.84;
  g.beginPath();
  g.moveTo(x0 + dx * a + nx * w * 0.62, y0 + dy * a + ny * w * 0.62);
  g.lineTo(x0 + dx * b + nx * w1 * 0.62, y0 + dy * b + ny * w1 * 0.62);
  g.lineTo(x0 + dx * (b + 0.04) - nx * w1 * 0.3, y0 + dy * (b + 0.04) - ny * w1 * 0.3);
  g.lineTo(x0 + dx * b - nx * w1 * 0.58, y0 + dy * b - ny * w1 * 0.58);
  g.lineTo(x0 + dx * a - nx * w * 0.58, y0 + dy * a - ny * w * 0.58);
  g.closePath();
  solid(
    g,
    lin(g, x0 + nx * w, y0 + ny * w, x0 - nx * w, y0 - ny * w, [
      [0, '#ff8a6a'],
      [0.45, MR.red],
      [1, MR.redD],
    ]),
    '#14161e',
    0.6,
  );
  g.beginPath();
  g.moveTo(x0 + dx * (a + 0.06) + nx * w * 0.3, y0 + dy * (a + 0.06) + ny * w * 0.3);
  g.lineTo(x0 + dx * (b - 0.06) + nx * w1 * 0.3, y0 + dy * (b - 0.06) + ny * w1 * 0.3);
  g.strokeStyle = 'rgba(255,214,190,0.85)';
  g.lineWidth = 0.6;
  g.stroke();
  g.beginPath();
  g.moveTo(x0 + dx * 0.5 - nx * w * 0.35, y0 + dy * 0.5 - ny * w * 0.35);
  g.lineTo(x0 + dx * 0.62 - nx * w * 0.35, y0 + dy * 0.62 - ny * w * 0.35);
  g.strokeStyle = MR.glow;
  g.lineWidth = 0.9;
  g.stroke();
}

/** The robot arm rising behind his left shoulder: two red-armoured segments and an open claw over his gadget. */
function mechArm(g: G): void {
  const T = T0();
  const sw = 0.03 * wv(0.9, 0.4);
  const grip = T ? 0.14 + 0.12 * Math.sin(T * 1.7) : 0.14;
  g.save();
  g.translate(72, 76);
  g.rotate(sw);
  g.translate(-72, -76);
  const [ex, ey] = [95, 55];
  const [wx, wy] = [77, 29];
  // the hydraulic ram alongside the upper arm
  g.beginPath();
  g.moveTo(70, 64);
  g.lineTo(86, 45);
  g.strokeStyle = '#14161e';
  g.lineWidth = 2.8;
  g.lineCap = 'round';
  g.stroke();
  g.strokeStyle = '#e8eef6';
  g.lineWidth = 1.5;
  g.stroke();
  limb(g, 72, 76, ex, ey, 11, 9);
  limb(g, ex, ey, wx, wy, 9, 7);
  joint(g, ex, ey, 5.4, 0.7 + 0.3 * wv(3.2));
  // the claw: three steel talons opening round a glowing palm
  g.save();
  g.translate(wx, wy);
  g.rotate(Math.atan2(wy - ey, wx - ex) + Math.PI / 2);
  glow(g, 0, -5, 13, 'rgba(255,208,58,0.9)', 0.45 + 0.2 * wv(4.1));
  g.beginPath();
  for (const [sd, l] of [
    [-1, 1],
    [1, 1],
    [0, 0.82],
  ] as const) {
    g.save();
    g.rotate(sd * (0.5 + grip));
    g.moveTo(-2, -2.4);
    g.quadraticCurveTo(-3.2, -9 * l, sd * 2 - 0.3, -13.4 * l);
    g.quadraticCurveTo(0.8, -9 * l, 2, -2.4);
    g.closePath();
    g.restore();
  }
  solid(
    g,
    lin(g, -5, -13, 5, 0, [
      [0, '#ffffff'],
      [0.5, MR.steel],
      [1, MR.steelD],
    ]),
    '#14161e',
    0.65,
  );
  g.beginPath();
  g.moveTo(-5, 0.4);
  g.lineTo(-4.2, -4.4);
  g.lineTo(4.2, -4.4);
  g.lineTo(5, 0.4);
  g.closePath();
  solid(
    g,
    lin(g, 0, -5, 0, 0, [
      [0, '#ff8a6a'],
      [1, MR.redD],
    ]),
    '#14161e',
    0.65,
  );
  g.beginPath();
  g.arc(0, -5.6, 1.7, 0, TAU);
  g.fillStyle = '#fff2b0';
  g.fill();
  g.restore();
  joint(g, wx, wy, 3.8, 0.8);
  g.restore();
}

/** A holo panel at (x, y), `w` × `h`, turned `rot`: a cyan frame, bars and a graph, faded by `a`. */
function holoPanel(
  g: C,
  x: number,
  y: number,
  w: number,
  h: number,
  rot: number,
  a: number,
  t: number,
): void {
  if (a <= 0.02) return;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= a;
  g.fillStyle = 'rgba(60,200,255,0.6)';
  g.globalAlpha *= 0.4;
  g.fillRect(-w / 2, -h / 2, w, h);
  g.globalAlpha /= 0.4;
  g.strokeStyle = HOLO;
  g.lineWidth = Math.max(0.35, w * 0.03);
  g.beginPath();
  g.rect(-w / 2, -h / 2, w, h);
  // bars and a jagged readout inside
  for (let i = 0; i < 3; i++) {
    const bl = w * (0.3 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.7)));
    g.moveTo(-w * 0.4, -h * 0.28 + i * h * 0.16);
    g.lineTo(-w * 0.4 + bl, -h * 0.28 + i * h * 0.16);
  }
  g.moveTo(-w * 0.4, h * 0.32);
  for (let i = 1; i <= 6; i++)
    g.lineTo(-w * 0.4 + (i / 6) * w * 0.8, h * 0.32 - h * 0.18 * (0.5 + 0.5 * Math.sin(t * 3 + i * 1.3)));
  g.stroke();
  g.restore();
}

/** Mech Pilot Oren's aura: on a portrait a turning targeting ring; in battle jetpack flames and a ring of light. */
const mechAura: OutfitFx = (g, { t, R, hi, ph }) => {
  soft(g, 0, 0, R * 1.05, 'rgba(255,110,60,0.7)', 0.3 + 0.12 * Math.sin(t * 4 + ph));
  if (hi) {
    // a targeting ring turning round him, its arcs and ticks
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.rotate(t * 0.3 + ph);
    g.strokeStyle = HOLO;
    g.globalAlpha = 0.55;
    g.lineWidth = R * 0.012;
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const a0 = (i * TAU) / 3;
      g.moveTo(Math.cos(a0) * R * 0.86, Math.sin(a0) * R * 0.86);
      g.arc(0, 0, R * 0.86, a0, a0 + 1.5);
    }
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU;
      const l = i % 3 ? 0.03 : 0.07;
      g.moveTo(Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92);
      g.lineTo(Math.cos(a) * R * (0.92 + l), Math.sin(a) * R * (0.92 + l));
    }
    g.stroke();
    g.rotate(-t * 0.75);
    g.setLineDash([R * 0.05, R * 0.04]);
    g.strokeStyle = 'rgba(255,190,80,0.9)';
    g.lineWidth = R * 0.02;
    g.beginPath();
    g.arc(0, 0, R * 0.74, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    g.restore();
    return;
  }
  // battle: the jetpack on his back, its two thrusters burning, flickering
  for (const k of [0, 1]) {
    const f = 0.85 + 0.15 * Math.sin(t * 23 + k * 2 + ph);
    const x = -R * (0.44 - k * 0.14);
    const y = -R * (0.02 + k * 0.04);
    const h = R * 0.6 * f;
    const w = R * 0.085;
    g.save();
    g.translate(x, y);
    g.rotate(0.28);
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,250,210,0.95)');
    gr.addColorStop(0.35, 'rgba(255,190,60,0.9)');
    gr.addColorStop(1, 'rgba(255,70,30,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(-w, 0);
    g.quadraticCurveTo(-w * 0.6, h * 0.6, 0, h);
    g.quadraticCurveTo(w * 0.6, h * 0.6, w, 0);
    g.closePath();
    g.fill();
    g.restore();
    g.beginPath();
    g.rect(-w * 1.1, -R * 0.22, w * 2.2, R * 0.22);
    solid(g, k ? '#8a96a8' : MR.red, '#14161e', R * 0.016);
    g.restore();
  }
};

/** Where the holo panels flicker up, in radii: round a portrait, and round a battle figure. */
const MECH_PANELS_HI: readonly (readonly [number, number])[] = [
  [-0.7, -0.5],
  [-0.3, -0.86],
  [0.18, -0.9],
];
const MECH_PANELS: readonly (readonly [number, number])[] = [
  [-0.8, -0.5],
  [0.85, -0.2],
];

/** Sparks spitting off him and holo panels flickering up beside him. */
const mechSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,224,140,1)';
  g.lineWidth = R * (hi ? 0.014 : 0.02);
  g.beginPath();
  const n = hi ? 10 : 6;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 0.8 + (k % 4) * 0.22, hash(k + 101));
    const a = -Math.PI / 2 + (hash(k + 103) - 0.5) * 2.6;
    const ox = (hash(k + 105) - 0.5) * R * 1.4;
    const oy = R * (0.1 + 0.4 * hash(k + 107));
    const d = R * (0.1 + u * 0.55);
    const x = ox + Math.cos(a) * d;
    const y = oy + Math.sin(a) * d + u * u * R * 0.3;
    const l = R * 0.07 * (1 - u);
    g.moveTo(x, y);
    g.lineTo(x - Math.cos(a) * l, y - Math.sin(a) * l - u * R * 0.02);
  }
  g.stroke();
  g.restore();
  const slots = hi ? MECH_PANELS_HI : MECH_PANELS;
  slots.forEach(([px, py], k) => {
    const u = saw(t + ph, 3.6 + k * 0.7, k * 0.37);
    const a = Math.min(1, u * 5, (1 - u) * 3) * (0.75 + 0.25 * Math.sin(t * 17 + k));
    holoPanel(
      g,
      px * R,
      py * R - u * R * 0.16,
      R * (hi ? 0.3 : 0.36),
      R * (hi ? 0.2 : 0.25),
      px * 0.15,
      a,
      t,
    );
  });
};

/** His pilot suit, over the work clothes: red, with a steel chest plate, shoulder armour and a glowing core. */
function mechSuit(g: G): void {
  const b = { x: 46.6, neckY: 68.6, shoulderY: 75.5, w: 30, turn: -0.2, neck: 6.4 };
  const body = (): void => {
    g.beginPath();
    g.moveTo(14, 104);
    g.bezierCurveTo(13.6, 89, 14.4, 79, 22.6, 75.2);
    g.bezierCurveTo(29, 72.6, 34, 69.4, 40.2, 68.6);
    g.lineTo(53, 68.6);
    g.bezierCurveTo(59.4, 69.4, 65, 72.8, 71.8, 75.8);
    g.bezierCurveTo(79.6, 79, 80.6, 89, 80.2, 104);
    g.closePath();
  };
  void b;
  body();
  solid(
    g,
    lin(g, 16, 70, 78, 104, [
      [0, '#ff7a5a'],
      [0.45, MR.red],
      [1, MR.redD],
    ]),
    '#1c1322',
    0.8,
  );
  // charcoal flex panels down the sides
  g.beginPath();
  for (const sd of [-1, 1] as const) {
    const x = 46.6 + sd * 23;
    g.moveTo(x, 84);
    g.quadraticCurveTo(x + sd * 4, 92, x + sd * 4.6, 104);
    g.lineTo(x - sd * 2.4, 104);
    g.quadraticCurveTo(x - sd * 2, 92, x, 84);
    g.closePath();
  }
  solid(g, '#2a2e3a', '#14161e', 0.5);
  // the steel chest plate, a raised keel down its middle
  const plate = (): void => {
    g.beginPath();
    g.moveTo(31, 77.6);
    g.quadraticCurveTo(46.6, 73.6, 62.4, 77.6);
    g.lineTo(60.4, 92);
    g.lineTo(54, 104);
    g.lineTo(39.4, 104);
    g.lineTo(33, 92);
    g.closePath();
  };
  plate();
  solid(
    g,
    lin(g, 31, 74, 62, 104, [
      [0, '#f4f7fb'],
      [0.35, MR.steel],
      [0.7, '#7a8698'],
      [1, MR.steelD],
    ]),
    '#14161e',
    0.7,
  );
  g.beginPath();
  g.moveTo(33.4, 91);
  g.lineTo(42, 92.6);
  g.moveTo(60, 91);
  g.lineTo(51.4, 92.6);
  g.moveTo(46.6, 97);
  g.lineTo(46.6, 104);
  g.strokeStyle = 'rgba(30,36,48,0.8)';
  g.lineWidth = 0.55;
  g.stroke();
  // warning stripes across the top of the plate
  g.beginPath();
  g.moveTo(33.4, 79.4);
  g.quadraticCurveTo(46.6, 75.8, 60, 79.4);
  g.strokeStyle = '#14161e';
  g.lineWidth = 2.4;
  g.stroke();
  g.setLineDash([1.2, 1.2]);
  g.strokeStyle = MR.glow;
  g.lineWidth = 1.6;
  g.stroke();
  g.setLineDash([]);
  // the core: a hexagon of light, pulsing
  const p = 0.75 + 0.25 * wv(3.6);
  glow(g, 46.6, 86, 13 * p, 'rgba(255,200,60,0.9)', 0.6);
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + Math.PI / 6;
    g.lineTo(46.6 + Math.cos(a) * 4.6, 86 + Math.sin(a) * 4.6);
  }
  g.closePath();
  solid(g, '#3a4252', '#14161e', 0.6);
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + Math.PI / 6;
    g.lineTo(46.6 + Math.cos(a) * 3.2, 86 + Math.sin(a) * 3.2);
  }
  g.closePath();
  g.fillStyle = rad(g, 46.6, 86, 3.4, [
    [0, '#ffffff'],
    [0.45, '#ffe680'],
    [1, '#ff9a1a'],
  ]);
  g.fill();
  // shoulder armour: steel caps, a red stripe and a light
  for (const sd of [-1, 1] as const) {
    const x = 46.6 + sd * 24.5;
    const cap = (): void => {
      g.beginPath();
      g.moveTo(x - sd * 9.6, 74.6);
      g.bezierCurveTo(x - sd * 4, 70.4, x + sd * 6, 71.4, x + sd * 9.4, 78.6);
      g.bezierCurveTo(x + sd * 10.6, 82, x + sd * 9.8, 86, x + sd * 9, 88.6);
      g.bezierCurveTo(x + sd * 3, 86.4, x - sd * 4, 84, x - sd * 9.6, 80.4);
      g.closePath();
    };
    cap();
    solid(
      g,
      lin(g, x - 8, 71, x + 8, 88, [
        [0, '#f4f7fb'],
        [0.4, MR.steel],
        [1, MR.steelD],
      ]),
      '#14161e',
      0.7,
    );
    g.beginPath();
    g.moveTo(x - sd * 8.4, 78);
    g.bezierCurveTo(x - sd * 2, 80.8, x + sd * 4, 82.6, x + sd * 9.6, 85);
    g.strokeStyle = '#14161e';
    g.lineWidth = 2.4;
    g.stroke();
    g.strokeStyle = MR.red;
    g.lineWidth = 1.5;
    g.stroke();
    halo(g, x + sd * 1.5, 76, 2.6, 'rgba(255,208,58,0.9)', 0.6 + 0.3 * wv(2.6, sd));
    g.beginPath();
    g.arc(x + sd * 1.5, 76, 0.8, 0, TAU);
    g.fillStyle = '#fff2b0';
    g.fill();
  }
}

/** The high collar of his suit, over his shirt collar, and steel cuffs over his rolled sleeves. */
function mechCollar(g: G): void {
  const collar = (): void => {
    g.beginPath();
    g.moveTo(35.4, 66.2);
    g.quadraticCurveTo(46.4, 69.4, 57.4, 65.6);
    g.lineTo(60.6, 74.6);
    g.quadraticCurveTo(46.6, 82.6, 32.4, 75.2);
    g.closePath();
  };
  collar();
  solid(
    g,
    lin(g, 34, 65, 60, 80, [
      [0, '#f4f7fb'],
      [0.45, MR.steel],
      [1, MR.steelD],
    ]),
    '#14161e',
    0.75,
  );
  g.beginPath();
  g.moveTo(33.6, 72.8);
  g.quadraticCurveTo(46.6, 80, 59.6, 72.2);
  g.strokeStyle = '#14161e';
  g.lineWidth = 2;
  g.stroke();
  g.strokeStyle = MR.red;
  g.lineWidth = 1.2;
  g.stroke();
  g.beginPath();
  g.moveTo(36.6, 67.6);
  g.quadraticCurveTo(46.4, 70.6, 56.4, 67.2);
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 0.6;
  g.stroke();
  // the comms light on the collar
  halo(g, 55.4, 70.4, 2.4, 'rgba(90,230,255,0.9)', 0.7 + 0.3 * wv(5, 1));
  g.beginPath();
  g.arc(55.4, 70.4, 0.75, 0, TAU);
  g.fillStyle = '#e6ffff';
  g.fill();
  // steel cuffs over the rolled sleeves
  for (const [x, y, rot] of [
    [17, 101, 0.12],
    [87.4, 100.5, -0.2],
  ] as const) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.beginPath();
    g.moveTo(-7.6, -2.6);
    g.lineTo(7.6, -2.6);
    g.lineTo(7, 3.4);
    g.lineTo(-7, 3.4);
    g.closePath();
    solid(
      g,
      lin(g, 0, -3, 0, 3.4, [
        [0, '#f4f7fb'],
        [0.5, MR.steel],
        [1, MR.steelD],
      ]),
      '#14161e',
      0.7,
    );
    g.beginPath();
    g.moveTo(-7.3, 0.4);
    g.lineTo(7.3, 0.4);
    g.strokeStyle = MR.red;
    g.lineWidth = 1.4;
    g.stroke();
    g.restore();
  }
}

/** The pilot's headset (in his head's space): ear modules, an antenna and the holo visor over his eyes. */
function mechHeadset(g: G): void {
  const T = T0();
  // the visor: a band of light from ear to ear, his eyes showing through
  const visor = (): void => {
    g.beginPath();
    g.moveTo(30.4, 41.6);
    g.quadraticCurveTo(38, 38.8, 45.6, 40.6);
    g.quadraticCurveTo(53.6, 38.8, 61.4, 41);
    g.lineTo(60.8, 47.6);
    g.quadraticCurveTo(54, 51.6, 47.2, 50.4);
    g.lineTo(45.6, 48.6);
    g.lineTo(44, 50.4);
    g.quadraticCurveTo(37, 51.6, 31, 47.8);
    g.closePath();
  };
  g.save();
  g.globalCompositeOperation = 'lighter';
  visor();
  g.fillStyle = lin(g, 30, 40, 61, 50, [
    [0, 'rgba(90,230,255,0.9)'],
    [0.5, 'rgba(120,180,255,0.9)'],
    [1, 'rgba(90,230,255,0.9)'],
  ]);
  g.globalAlpha = 0.3;
  g.fill();
  g.globalAlpha = 0.95;
  g.strokeStyle = 'rgba(160,245,255,0.95)';
  g.lineWidth = 0.6;
  g.stroke();
  // the readout: a reticle on his right eye, ticks and a scan line sweeping across
  g.beginPath();
  g.arc(54.4, 46, 3.4, -0.4, 1.2);
  g.moveTo(54.4 - 3.4, 46);
  g.arc(54.4, 46, 3.4, Math.PI, Math.PI + 1.4);
  for (let i = 0; i < 4; i++) {
    g.moveTo(33 + i * 1.8, 48.8);
    g.lineTo(33 + i * 1.8, 47.6 - (i % 2) * 0.8);
  }
  g.moveTo(32.6, 42.8);
  g.lineTo(38.6, 42);
  g.globalAlpha = 0.85;
  g.lineWidth = 0.45;
  g.stroke();
  const su = T ? saw(T, 2.6) : 0.3;
  const sx = 31 + su * 30;
  g.beginPath();
  g.moveTo(sx, 40.4);
  g.lineTo(sx - 0.8, 50);
  g.globalAlpha = 0.6 * Math.sin(su * Math.PI);
  g.lineWidth = 0.8;
  g.stroke();
  g.restore();
  // the ear modules and the antenna
  for (const [x, y, s] of [
    [29.6, 44, 1],
    [62, 43.4, 0.92],
  ] as const) {
    g.beginPath();
    g.ellipse(x, y, 3.6 * s, 4.8 * s, 0.1, 0, TAU);
    solid(
      g,
      lin(g, x - 3, y - 4, x + 3, y + 4, [
        [0, '#f4f7fb'],
        [0.45, MR.steel],
        [1, MR.steelD],
      ]),
      '#14161e',
      0.7,
    );
    g.beginPath();
    g.ellipse(x, y, 2.2 * s, 3 * s, 0.1, 0, TAU);
    solid(g, MR.red, '#14161e', 0.5);
    halo(g, x, y, 2.2, 'rgba(255,208,58,0.9)', 0.6 + 0.3 * wv(3, x));
  }
  g.beginPath();
  g.moveTo(27.6, 40);
  g.lineTo(22.6, 26.6);
  g.strokeStyle = '#14161e';
  g.lineWidth = 1.4;
  g.lineCap = 'round';
  g.stroke();
  g.strokeStyle = MR.steel;
  g.lineWidth = 0.7;
  g.stroke();
  const blink = T ? 0.4 + 0.6 * Math.max(0, Math.sin(T * 4)) : 0.8;
  halo(g, 22.6, 26.6, 3, 'rgba(255,90,60,0.9)', blink);
  g.beginPath();
  g.arc(22.6, 26.6, 1, 0, TAU);
  g.fillStyle = '#ff6a4a';
  g.fill();
}

const orenMech: BustCostume = {
  recolor: hueRemap([
    // brass turns to brushed steel
    { hue: [33, 64], sat: [0.3, 1], to: 214, s: 0.14, l: 0.04 },
    // the red bandana and handles stay a hot red
    { hue: [345, 375], sat: [0.4, 1], to: 6, s: 1, l: 0.02 },
  ]),
  back: ['#f2603a', '#0a0a22', 'sparks', true],
  behind(g) {
    const T = T0();
    // a hex grid of light on the hangar wall
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.16 + 0.05 * wv(1.3);
    g.strokeStyle = HOLO;
    g.lineWidth = 0.5;
    g.beginPath();
    const hr = 7;
    for (let row = 0; row < 7; row++)
      for (let col = 0; col < 9; col++) {
        const cx = col * hr * 1.5;
        const cy = row * hr * 1.73 + (col % 2 ? hr * 0.87 : 0);
        if (cy > 70) continue;
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * TAU;
          const px = cx + Math.cos(a) * hr;
          const py = cy + Math.sin(a) * hr;
          if (i) g.lineTo(px, py);
          else g.moveTo(px, py);
        }
      }
    g.stroke();
    g.restore();
    g.save();
    g.translate(47, 44);
    mechAura(g, { t: T, R: 40, hi: true, ph: 0 });
    g.restore();
    mechArm(g);
  },
  dress(g) {
    mechSuit(g);
  },
  front(g) {
    mechCollar(g);
    onHead(g, OR.x, OR.y, OR.r, OR.tilt, () => mechHeadset(g));
    g.save();
    g.translate(50, 50);
    mechSparks(g, { t: T0(), R: 46, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle headwear: a red pilot's helmet with a steel crest, a cyan visor over the eyes and an antenna. */
function mechHat(g: C, t: number): void {
  g.beginPath();
  g.moveTo(-9.6, -55);
  g.bezierCurveTo(-11, -64, -6, -68.8, 1, -68.8);
  g.bezierCurveTo(8, -68.8, 12, -64, 11, -55);
  g.lineTo(9, -54);
  g.lineTo(-8, -54);
  g.closePath();
  const gr = g.createLinearGradient(-8, -69, 10, -54);
  gr.addColorStop(0, '#ff8a6a');
  gr.addColorStop(0.5, MR.red);
  gr.addColorStop(1, MR.redD);
  solid(g, gr, '#1c1322', 0.9);
  g.beginPath();
  g.moveTo(-1.6, -68.6);
  g.quadraticCurveTo(-2, -63, -1, -58.4);
  g.lineTo(2.4, -58.4);
  g.quadraticCurveTo(2.6, -63, 1.8, -68.6);
  g.closePath();
  solid(g, MR.steel, '#1c1322', 0.5);
  // the visor
  const a = 0.75 + 0.25 * Math.sin(t * 3);
  g.beginPath();
  g.moveTo(-3, -59.6);
  g.quadraticCurveTo(5, -61.4, 11.2, -59.6);
  g.lineTo(11, -54.8);
  g.quadraticCurveTo(5, -53.4, -2.4, -55);
  g.closePath();
  g.fillStyle = `rgba(90,230,255,${(0.75 * a).toFixed(3)})`;
  g.fill();
  g.strokeStyle = '#1c1322';
  g.lineWidth = 0.7;
  g.stroke();
  g.beginPath();
  g.moveTo(-1.6, -58.6);
  g.lineTo(9.6, -59.4);
  g.strokeStyle = '#e6ffff';
  g.lineWidth = 0.6;
  g.stroke();
  // the antenna
  g.beginPath();
  g.moveTo(-6, -64);
  g.lineTo(-9.4, -72);
  g.strokeStyle = '#1c1322';
  g.lineWidth = 1.2;
  g.stroke();
  g.beginPath();
  g.arc(-9.4, -72, 1.1, 0, TAU);
  g.fillStyle = Math.sin(t * 4) > 0 ? '#ffd03a' : '#ff6a4a';
  g.fill();
}

// ------------------------------------------------------------------ Dax

/** Dax's head: skull centre, radius, its resting tilt, and the base of his hard hat (see hero-anime-3.ts). */
const DX = { x: 50, y: 43, r: 18, tilt: -0.05, hatY: 38.68 } as const;

/** Runs `paint` on Dax's head, which shakes a little as he laughs. */
function onDax(g: C, paint: () => void): void {
  onHead(g, DX.x, DX.y, DX.r, DX.tilt + 0.02 * wv(6.2, 0.3), paint);
}

/** Runs `paint` along his hammer: the fist at the origin, the head at +30 … +43 on x. */
function onHammer(g: C, paint: () => void): void {
  g.save();
  g.translate(37, 88);
  g.rotate(-Math.PI / 2 - 0.5 + 0.025 * wv(6.2, 0.3));
  paint();
  g.restore();
}

/** A sprig of pine at (x, y) along angle `a`, `l` long: a twig, tufts of needles, a little cone. */
function pineSprig(g: C, x: number, y: number, a: number, l: number, cone: boolean): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + c * l, y + s * l);
  g.strokeStyle = '#5a3a1e';
  g.lineWidth = Math.max(0.5, l * 0.07);
  g.lineCap = 'round';
  g.stroke();
  g.beginPath();
  for (let i = 1; i <= 7; i++) {
    const u = i / 7.4;
    const bx = x + c * l * u;
    const by = y + s * l * u;
    const nl = l * (0.34 - 0.18 * u);
    for (const sd of [-1, 1]) {
      const na = a + sd * 0.9 - 0.25 * sd * u;
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(na) * nl, by + Math.sin(na) * nl);
    }
  }
  g.moveTo(x + c * l, y + s * l);
  g.lineTo(x + c * l * 1.14, y + s * l * 1.14);
  g.strokeStyle = '#1e3a22';
  g.lineWidth = Math.max(0.9, l * 0.12);
  g.stroke();
  g.strokeStyle = '#4e9a50';
  g.lineWidth = Math.max(0.45, l * 0.055);
  g.stroke();
  if (!cone) return;
  const cx = x + c * l * 0.3 - s * l * 0.16;
  const cy = y + s * l * 0.3 + c * l * 0.16;
  g.beginPath();
  g.ellipse(cx, cy, l * 0.1, l * 0.15, a + Math.PI / 2, 0, TAU);
  g.fillStyle = '#8a5a2a';
  g.fill();
  g.strokeStyle = '#3a2008';
  g.lineWidth = 0.4;
  g.stroke();
}

/** Mountain Dax's aura: crisp mountain air, a few pine needles and snow motes wheeling behind. */
const mountainAura: OutfitFx = (g, { t, R, hi, ph }) => {
  soft(g, 0, 0, R, 'rgba(170,230,190,0.7)', 0.22 + 0.08 * Math.sin(t * 1.4 + ph));
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = '#4e9a50';
  g.lineWidth = R * 0.016;
  g.beginPath();
  const n = hi ? 5 : 3;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 3.4 + (k % 3) * 0.6, hash(k + 121));
    const x = -R * 1.1 + u * R * 2.2;
    const y = (hash(k + 123) - 0.5) * R * 1.4 + Math.sin(t * 2 + k) * R * 0.1;
    const a = t * 3 + k;
    const l = R * 0.07;
    g.moveTo(x - Math.cos(a) * l, y - Math.sin(a) * l);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
  g.stroke();
  g.restore();
};

/** Snow motes drifting down in front. */
const mountainSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  g.beginPath();
  const n = hi ? 10 : 5;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 4 + (k % 3) * 0.8, hash(k + 131));
    const x = (hash(k + 133) - 0.5) * R * 2 + Math.sin(t * 1.2 + k * 1.3) * R * 0.08;
    const y = -R + u * R * 2;
    const r = R * (hi ? 0.014 : 0.022) * (0.7 + 0.6 * hash(k + 135));
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fillStyle = 'rgba(240,250,255,0.85)';
  g.fill();
};

/** His climbing rope, coiled over his right shoulder, a strand running down under his beard. */
function mountainRope(g: G): void {
  const rope = '#e2c890';
  const ropeD = '#5a3e18';
  // the strand across his chest
  g.beginPath();
  g.moveTo(27, 76);
  g.quadraticCurveTo(37, 83, 45, 99);
  inked(g, rope, 2.6, ropeD, 0.55);
  // the coil slung over the shoulder: four loops, then the wraps that bind them at the top
  const loops: readonly (readonly [number, number, number, number])[] = [
    [20.2, 83.6, 7.8, 13],
    [21.6, 84.4, 7.4, 12.4],
    [23, 85, 7, 11.8],
    [24.2, 85.4, 6.6, 11.2],
  ];
  loops.forEach(([x, y, rx, ry], i) => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0.12, 0, TAU);
    inked(g, i % 2 ? '#d2b478' : rope, 2.6, ropeD, 0.5);
  });
  // the twist: short slanted ticks round the outer loop
  g.beginPath();
  const [x0, y0, rx0, ry0] = loops[0]!;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    const px = x0 + Math.cos(a) * rx0 * Math.cos(0.12) - Math.sin(a) * ry0 * Math.sin(0.12);
    const py = y0 + Math.cos(a) * rx0 * Math.sin(0.12) + Math.sin(a) * ry0 * Math.cos(0.12);
    g.moveTo(px - 0.7, py - 0.9);
    g.lineTo(px + 0.7, py + 0.9);
  }
  g.strokeStyle = 'rgba(120,86,40,0.8)';
  g.lineWidth = 0.45;
  g.stroke();
  g.beginPath();
  g.moveTo(17.6, 70.6);
  g.lineTo(27.6, 71.8);
  g.lineTo(27, 76.6);
  g.lineTo(17, 75.6);
  g.closePath();
  solid(
    g,
    lin(g, 0, 70, 0, 77, [
      [0, '#f2deb0'],
      [1, '#a8844a'],
    ]),
    ropeD,
    0.55,
  );
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    g.moveTo(19 + i * 2.4, 71);
    g.lineTo(18.6 + i * 2.4, 76);
  }
  g.strokeStyle = ropeD;
  g.lineWidth = 0.45;
  g.stroke();
  // a steel carabiner clipped to his strap
  g.beginPath();
  g.ellipse(66.4, 80.6, 1.9, 3, 0.2, 0, TAU);
  g.strokeStyle = '#1c1322';
  g.lineWidth = 1.6;
  g.stroke();
  g.strokeStyle = '#d8e0ea';
  g.lineWidth = 0.8;
  g.stroke();
}

const daxMountain: BustCostume = {
  recolor: hueRemap([
    // his shirt and overalls take on the mountain's moss green
    { hue: [195, 232], sat: [0.18, 0.45], to: 108, s: 1.15, l: -0.16 },
    // the blueprint becomes a trail map on worn paper
    { hue: [195, 235], sat: [0.45, 1], to: 36, s: 0.55, l: 0.06 },
    // the amber hard hat (and the brass fittings) turn stone grey
    { hue: [35, 46], sat: [0.45, 1], to: 205, s: 0.1, l: -0.03 },
  ]),
  back: ['#b4d0c4', '#16261e', 'snow', false],
  behind(g) {
    const T = T0();
    // the far range, snow on its peaks, and a near ridge of pines
    g.beginPath();
    g.moveTo(-2, 62);
    g.lineTo(14, 38);
    g.lineTo(22, 46);
    g.lineTo(34, 30);
    g.lineTo(48, 50);
    g.lineTo(64, 26);
    g.lineTo(78, 44);
    g.lineTo(88, 34);
    g.lineTo(102, 52);
    g.lineTo(102, 104);
    g.lineTo(-2, 104);
    g.closePath();
    g.fillStyle = lin(g, 0, 26, 0, 80, [
      [0, '#a8bccc'],
      [1, '#56687a'],
    ]);
    g.fill();
    g.beginPath();
    for (const [px, py, l, r] of [
      [14, 38, 5, 4.6],
      [34, 30, 6, 6],
      [64, 26, 7, 7],
      [88, 34, 5, 5.4],
    ] as const) {
      g.moveTo(px, py);
      g.lineTo(px + r * 0.62, py + l * 0.9);
      g.lineTo(px + r * 0.2, py + l * 0.7);
      g.lineTo(px - r * 0.1, py + l);
      g.lineTo(px - r * 0.4, py + l * 0.72);
      g.lineTo(px - r * 0.62, py + l * 0.88);
      g.closePath();
    }
    g.fillStyle = '#f4f8ff';
    g.fill();
    g.beginPath();
    g.moveTo(-2, 70);
    g.bezierCurveTo(20, 60, 40, 66, 52, 70);
    g.bezierCurveTo(66, 64, 84, 60, 102, 66);
    g.lineTo(102, 104);
    g.lineTo(-2, 104);
    g.closePath();
    // pines along the ridge
    for (const [px, py, h] of [
      [6, 66, 12],
      [13, 64, 9],
      [86, 62, 13],
      [94, 64, 10],
      [78, 64, 8],
    ] as const) {
      g.moveTo(px, py - h);
      g.lineTo(px + h * 0.32, py);
      g.lineTo(px - h * 0.32, py);
      g.closePath();
    }
    g.fillStyle = lin(g, 0, 50, 0, 90, [
      [0, '#3e6a48'],
      [1, '#1a3020'],
    ]);
    g.fill();
    g.save();
    g.translate(50, 54);
    mountainAura(g, { t: T, R: 46, hi: true, ph: 0 });
    g.restore();
  },
  dress(g) {
    mountainRope(g);
  },
  front(g) {
    // a leather band round his hat, a pine sprig tucked in it
    onDax(g, () => {
      const y = DX.hatY;
      g.beginPath();
      g.moveTo(30.4, y - 7.6);
      g.quadraticCurveTo(50, y - 11.2, 69.6, y - 7.6);
      inked(g, '#4a6a3a', 1.7, '#1c1322', 0.5);
      const sw = 0.05 * wv(1.7, 0.8);
      pineSprig(g, 63.4, y - 9.4, -0.95 + sw, 13, true);
      pineSprig(g, 62.4, y - 9, -1.6 + sw, 9, false);
      pineSprig(g, 64.4, y - 9, -0.3 + sw, 8.4, false);
    });
    g.save();
    g.translate(50, 52);
    mountainSparks(g, { t: T0(), R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle headwear: a stone-grey hard hat with a moss-green band and a pine sprig. */
function mountainHat(g: C, t: number): void {
  g.beginPath();
  g.moveTo(-9.3, -60);
  g.bezierCurveTo(-9.5, -71.4, 11.9, -71.4, 11.6, -60);
  g.closePath();
  solid(g, '#a8b0b4', '#1c1322', 1.1);
  g.beginPath();
  g.ellipse(5.3, -65.6, 2.1, 1.1, -0.5, 0, TAU);
  g.fillStyle = '#e4eaec';
  g.fill();
  g.beginPath();
  g.moveTo(-9, -61.6);
  g.quadraticCurveTo(1, -63.6, 11.4, -61.6);
  g.strokeStyle = '#4a7a4a';
  g.lineWidth = 1.4;
  g.stroke();
  g.beginPath();
  g.moveTo(-10.4, -61.4);
  g.lineTo(14.5, -61.4);
  g.lineTo(14.5, -58.9);
  g.lineTo(-10.4, -58.9);
  g.closePath();
  solid(g, '#8a9498', '#1c1322', 1);
  pineSprig(g, -6.4, -62.6, -2.3 + 0.08 * Math.sin(t * 2.4), 8, true);
}

// ------------------------------------------------------------------ Thunder Smith Dax

const STORM = 'rgba(110,190,255,0.9)';

/** A rune: a few straight strokes inside a box `s` high, from the seed (Norse-like, made up). */
function runePath(g: C, x: number, y: number, s: number, seed: number): void {
  const h = s / 2;
  const w = s * 0.32;
  g.moveTo(x, y - h);
  g.lineTo(x, y + h);
  const k = Math.floor(hash(seed) * 4);
  if (k === 0) {
    g.moveTo(x, y - h * 0.6);
    g.lineTo(x + w, y - h);
    g.moveTo(x, y);
    g.lineTo(x + w, y - h * 0.4);
  } else if (k === 1) {
    g.moveTo(x - w, y - h * 0.4);
    g.lineTo(x, y);
    g.lineTo(x + w, y - h * 0.4);
  } else if (k === 2) {
    g.moveTo(x, y - h);
    g.lineTo(x + w, y - h * 0.3);
    g.lineTo(x, y + h * 0.3);
  } else {
    g.moveTo(x - w, y + h * 0.3);
    g.lineTo(x + w, y - h * 0.3);
    g.moveTo(x - w, y - h * 0.3);
    g.lineTo(x + w, y + h * 0.3);
  }
}

/** Strokes the current path as glowing runes: a wide soft line, then a bright core. */
function runeGlow(g: C, w: number, a: number): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.globalAlpha *= a;
  g.strokeStyle = STORM;
  g.lineWidth = w * 3;
  g.globalAlpha *= 0.45;
  g.stroke();
  g.globalAlpha /= 0.45;
  g.strokeStyle = '#e6f6ff';
  g.lineWidth = w;
  g.stroke();
  g.restore();
}

/** Thunder Smith Dax's aura: a storm glow, lightning striking on the beat; a turning rune ring round a portrait. */
const thunderAura: OutfitFx = (g, { t, R, hi, ph }) => {
  soft(g, 0, 0, R * 1.08, 'rgba(80,160,255,0.75)', 0.36 + 0.14 * Math.sin(t * 5 + ph));
  if (hi) {
    g.save();
    g.rotate(t * 0.15 + ph);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.4;
    g.strokeStyle = STORM;
    g.lineWidth = R * 0.012;
    g.beginPath();
    g.arc(0, 0, R * 0.95, 0, TAU);
    g.moveTo(R * 0.8, 0);
    g.arc(0, 0, R * 0.8, 0, TAU);
    g.stroke();
    g.restore();
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      g.save();
      g.translate(Math.cos(a) * R * 0.875, Math.sin(a) * R * 0.875);
      g.rotate(a + Math.PI / 2);
      runePath(g, 0, 0, R * 0.08, i + 3);
      g.restore();
    }
    runeGlow(g, R * 0.009, 0.5 + 0.3 * Math.sin(t * 2 + ph));
    g.restore();
  }
  const beat = 1.7;
  const u = saw(t + ph, beat);
  const n = Math.floor((t + ph) / beat);
  if (t > 0 && u < 0.3) {
    const f = 1 - u / 0.3;
    g.save();
    g.globalAlpha *= f;
    for (let k = 0; k < (hi ? 3 : 2); k++) {
      const sx = (hash(n * 3 + k) - 0.5) * R * 1.9;
      const ex = sx * 0.4 + (hash(n * 5 + k) - 0.5) * R * 0.6;
      bolt(
        g,
        sx,
        -R * 1.15,
        ex,
        R * (0.05 + 0.4 * hash(n + k)),
        hi ? 7 : 5,
        n * 7 + k,
        R * 0.03,
        'rgba(90,170,255,0.6)',
      );
    }
    g.restore();
    soft(g, 0, -R * 0.4, R * 1.3, 'rgba(150,200,255,0.8)', 0.45 * f);
  }
};

/** Sparks flying up as from an anvil, and blue crackles round him. */
const thunderSparks: OutfitFx = (g, { t, R, hi, ph }) => {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.beginPath();
  const n = hi ? 12 : 6;
  for (let k = 0; k < n; k++) {
    const u = saw(t + ph, 1.1 + (k % 4) * 0.25, hash(k + 141));
    const a = -Math.PI / 2 + (hash(k + 143) - 0.5) * 1.6;
    const v = R * (1.2 + 0.8 * hash(k + 145));
    const x0 = (hash(k + 147) - 0.5) * R * 0.9;
    const y0 = R * 0.9;
    const x = x0 + Math.cos(a) * v * u;
    const y = y0 + Math.sin(a) * v * u + u * u * R * 0.9;
    const l = R * 0.06 * (1 - u);
    g.moveTo(x, y);
    g.lineTo(x - Math.cos(a) * l, y - Math.sin(a) * l + u * R * 0.04);
  }
  g.strokeStyle = 'rgba(255,214,140,1)';
  g.lineWidth = R * (hi ? 0.014 : 0.02);
  g.stroke();
  g.restore();
  const m = hi ? 3 : 2;
  for (let k = 0; k < m && t > 0; k++) {
    const u = saw(t + ph, 0.9 + k * 0.3, k * 0.41);
    if (u > 0.35) continue;
    const s = Math.floor((t + ph) / (0.9 + k * 0.3));
    const a = hash(s * 7 + k) * TAU;
    const d = R * (0.55 + 0.35 * hash(s * 3 + k));
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d * 0.8;
    g.save();
    g.globalAlpha *= 1 - u / 0.35;
    bolt(g, x, y, x + R * 0.16 * Math.cos(a + 1), y + R * 0.16 * Math.sin(a + 1), 4, s + k, R * 0.012, STORM);
    g.restore();
  }
};

/** His storm armour: a grey fur mantle, dark steel pauldrons rimmed in gold, runes glowing on them. */
function thunderArmour(g: G): void {
  const T = T0();
  const on = 0.65 + 0.35 * (T ? Math.sin(T * 2.4) : 0.4);
  // the fur mantle over his shoulders
  g.beginPath();
  const n = 13;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = 14 + u * 72;
    const y = 76 - Math.sin(u * Math.PI) * 6;
    if (!i) g.moveTo(x, y + 5);
    g.quadraticCurveTo(x - 2.8, y - 6, x, y - 3.4);
  }
  for (let i = n; i >= 0; i--) {
    const u = i / n;
    const x = 14 + u * 72;
    const y = 76 - Math.sin(u * Math.PI) * 6;
    g.quadraticCurveTo(x + 2.8, y + 7, x, y + 5);
  }
  g.closePath();
  solid(
    g,
    lin(g, 0, 64, 0, 84, [
      [0, '#e8eef4'],
      [0.5, '#a8b4c0'],
      [1, '#5a6470'],
    ]),
    '#1c1322',
    0.8,
  );
  // the pauldrons
  for (const sd of [-1, 1] as const) {
    const cx = 50 + sd * 31;
    const pd = (): void => {
      g.beginPath();
      g.moveTo(cx - sd * 12, 79);
      g.bezierCurveTo(cx - sd * 8, 70, cx + sd * 8, 69, cx + sd * 13, 79);
      g.bezierCurveTo(cx + sd * 14.4, 84, cx + sd * 13, 90, cx + sd * 12, 93);
      g.bezierCurveTo(cx + sd * 4, 90, cx - sd * 4, 88, cx - sd * 12, 85);
      g.closePath();
    };
    pd();
    solid(
      g,
      lin(g, cx - 10, 70, cx + 10, 93, [
        [0, '#9ab0d8'],
        [0.4, '#4a5a80'],
        [1, '#1a2240'],
      ]),
      '#0c1020',
      0.8,
    );
    goldEdge(
      g,
      () => {
        g.beginPath();
        g.moveTo(cx - sd * 11.4, 84.6);
        g.bezierCurveTo(cx - sd * 4, 87.6, cx + sd * 4, 89.6, cx + sd * 11.6, 92.4);
      },
      1.3,
    );
    g.beginPath();
    for (let i = 0; i < 3; i++)
      runePath(g, cx - sd * 5 + sd * i * 5, 79.4 + i * 0.8, 5.4, i + (sd > 0 ? 7 : 1));
    runeGlow(g, 0.55, on);
  }
  // a rune glowing on the breastplate, beside his beard
  g.beginPath();
  runePath(g, 33.4, 92, 6, 11);
  runePath(g, 67, 91.6, 6, 12);
  runeGlow(g, 0.6, on);
}

/** The winged helm over his hard hat (in his head's space): blue steel, a gold brow band, a rune stone, two wings. */
function thunderHelm(g: G): void {
  const T = T0();
  const y = DX.hatY;
  // the wings, behind the dome
  for (const sd of [-1, 1] as const) {
    const fl = 0.05 * wv(2.2, sd);
    g.save();
    g.translate(50 + sd * 20, y - 13);
    g.rotate(sd * fl);
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = sd > 0 ? -1.3 + i * 0.26 : Math.PI + 1.3 - i * 0.26;
      const l = 25 - i * 3;
      featherPath(g, 0, 0, a, l, l * 0.3);
    }
    g.fillStyle = lin(g, 0, 0, sd * 18, -20, [
      [0, '#9ab4d8'],
      [0.5, '#e8f2ff'],
      [1, '#ffffff'],
    ]);
    g.fill();
    g.strokeStyle = '#2a3a5a';
    g.lineWidth = 0.55;
    g.lineJoin = 'round';
    g.stroke();
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = sd > 0 ? -1.3 + i * 0.26 : Math.PI + 1.3 - i * 0.26;
      const l = 25 - i * 3;
      g.moveTo(Math.cos(a) * l * 0.2, Math.sin(a) * l * 0.2);
      g.lineTo(Math.cos(a) * l * 0.85, Math.sin(a) * l * 0.85);
    }
    g.strokeStyle = 'rgba(214,170,70,0.9)';
    g.lineWidth = 0.45;
    g.stroke();
    g.restore();
  }
  // the dome
  const dome = (): void => {
    g.beginPath();
    g.moveTo(28, y - 3);
    g.bezierCurveTo(27, y - 21, 38, y - 28.4, 50, y - 28.4);
    g.bezierCurveTo(62, y - 28.4, 73, y - 21, 72, y - 3);
    g.closePath();
  };
  dome();
  solid(
    g,
    lin(g, 30, y - 28, 70, y, [
      [0, '#dce6f6'],
      [0.3, '#8a9cc0'],
      [0.62, '#3e4c70'],
      [1, '#202a48'],
    ]),
    '#0c1020',
    0.9,
  );
  g.beginPath();
  g.moveTo(35, y - 9);
  g.bezierCurveTo(35, y - 20, 41, y - 25.6, 48, y - 26.4);
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = 1.2;
  g.lineCap = 'round';
  g.stroke();
  // the crest down its middle, and the brow band
  goldEdge(
    g,
    () => {
      g.beginPath();
      g.moveTo(50, y - 28);
      g.lineTo(50, y - 5);
    },
    2.2,
  );
  const band = (): void => {
    g.beginPath();
    g.moveTo(24.6, y - 8.4);
    g.quadraticCurveTo(50, y - 13, 75.4, y - 8.4);
    g.lineTo(75, y - 2.8);
    g.quadraticCurveTo(50, y + 0.4, 25, y - 2.8);
    g.closePath();
  };
  band();
  solid(
    g,
    lin(g, 0, y - 12, 0, y, [
      [0, GOLD.hi],
      [0.45, GOLD.base],
      [1, GOLD.low],
    ]),
    GOLD.line,
    0.8,
  );
  g.beginPath();
  for (const x of [30, 38, 62, 70]) {
    const yy = y - 5.6 - (1 - Math.abs(x - 50) / 25) * 1.9;
    g.moveTo(x + 0.9, yy);
    g.arc(x, yy, 0.9, 0, TAU);
  }
  g.fillStyle = GOLD.hi;
  g.fill();
  g.strokeStyle = GOLD.line;
  g.lineWidth = 0.4;
  g.stroke();
  // the rune stone at its heart
  const on = 0.7 + 0.3 * (T ? Math.sin(T * 3.1) : 0.3);
  glow(g, 50, y - 7.4, 10, 'rgba(110,190,255,0.9)', 0.5 * on);
  g.beginPath();
  g.moveTo(50, y - 12.6);
  g.lineTo(54, y - 7.4);
  g.lineTo(50, y - 2.4);
  g.lineTo(46, y - 7.4);
  g.closePath();
  solid(
    g,
    lin(g, 46, y - 12, 54, y - 2, [
      [0, '#c8ecff'],
      [0.5, '#3a8aff'],
      [1, '#0a2a7a'],
    ]),
    GOLD.line,
    0.6,
  );
  g.beginPath();
  runePath(g, 50, y - 7.4, 5.4, 2);
  runeGlow(g, 0.45, on);
}

/** The rune hammer: runes glowing on its head and lightning crackling round it (in the hammer's space). */
function thunderHammer(g: G): void {
  const T = T0();
  const on = 0.7 + 0.3 * (T ? Math.sin(T * 3.4) : 0.3);
  glow(g, 36.7, 0, 20, 'rgba(110,190,255,0.9)', 0.45 * on);
  g.beginPath();
  runePath(g, 36.7, -7.6, 3.6, 4);
  runePath(g, 36.7, 0, 4.4, 5);
  runePath(g, 36.7, 7.6, 3.6, 6);
  runeGlow(g, 0.5, on);
  // two arcs always crackling off the head, re-forking every few frames
  const s = Math.floor(T * 9);
  for (let k = 0; k < 2; k++) {
    const sd = k ? 1 : -1;
    const x0 = 37 + (hash(s * 3 + k) - 0.5) * 8;
    const y0 = sd * 11;
    const x1 = x0 + (hash(s * 5 + k) - 0.5) * 16 + 4;
    const y1 = sd * (17 + 7 * hash(s * 7 + k));
    bolt(g, x0, y0, x1, y1, 5, s * 11 + k, 0.55, 'rgba(90,170,255,0.65)');
  }
  // and now and then a strike up from the head
  if (T) {
    const u = saw(T, 1.7, 0.5);
    if (u < 0.25) {
      g.save();
      g.globalAlpha = 1 - u / 0.25;
      const n = Math.floor(T / 1.7);
      bolt(g, 43, (hash(n) - 0.5) * 10, 62, (hash(n + 1) - 0.5) * 30, 6, n * 5, 0.8, 'rgba(90,170,255,0.65)');
      g.restore();
    }
  }
}

const daxThunder: BustCostume = {
  recolor: hueRemap([
    // his shirt and overalls darken to storm blue
    { hue: [195, 232], sat: [0.18, 0.45], to: 224, s: 1.4, l: -0.2 },
    // his steel takes a blue sheen
    { hue: [195, 232], sat: [0.05, 0.18], to: 216, s: 2.2, l: -0.06 },
    // ginger turns to storm-gold: hair, beard and brows
    { hue: [15, 36], sat: [0.45, 1], to: 38, s: 0.95, l: 0.05 },
    // brass turns to bright gold
    { hue: [36, 64], sat: [0.3, 1], to: 44, s: 1.05, l: 0.03 },
  ]),
  back: ['#3a7cff', '#040820', 'storm', true],
  behind(g) {
    g.save();
    g.translate(50, 52);
    thunderAura(g, { t: T0(), R: 48, hi: true, ph: 0 });
    g.restore();
  },
  dress(g) {
    thunderArmour(g);
  },
  front(g) {
    onHammer(g, () => thunderHammer(g));
    onDax(g, () => thunderHelm(g));
    g.save();
    g.translate(50, 52);
    thunderSparks(g, { t: T0(), R: 48, hi: true, ph: 0 });
    g.restore();
  },
};

/** Battle headwear: a blue-steel winged helm with a gold band and a glowing rune stone. */
function thunderHat(g: C, t: number): void {
  for (const sd of [-1, 1]) {
    g.save();
    g.translate(1 + sd * 8.6, -64);
    g.rotate(sd * 0.06 * Math.sin(t * 3));
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = sd > 0 ? -1.2 + i * 0.36 : Math.PI + 1.2 - i * 0.36;
      featherPath(g, 0, 0, a, 9 - i * 1.6, 3 - i * 0.4);
    }
    solid(g, '#eef4ff', '#1c1322', 0.6);
    g.restore();
  }
  g.beginPath();
  g.moveTo(-9.4, -59.4);
  g.bezierCurveTo(-10, -70, -4, -71.6, 1, -71.6);
  g.bezierCurveTo(6, -71.6, 12, -70, 11.4, -59.4);
  g.closePath();
  const gr = g.createLinearGradient(-6, -72, 8, -59);
  gr.addColorStop(0, '#c8d6f0');
  gr.addColorStop(0.5, '#5a6c94');
  gr.addColorStop(1, '#22304e');
  solid(g, gr, '#1c1322', 1);
  g.beginPath();
  g.moveTo(-10.2, -62);
  g.quadraticCurveTo(1, -64.4, 12.2, -62);
  g.lineTo(12, -59);
  g.quadraticCurveTo(1, -61, -10, -59);
  g.closePath();
  solid(g, '#ffcf5a', '#1c1322', 0.8);
  const on = 0.6 + 0.4 * Math.sin(t * 3.1);
  soft(g, 1, -61, 4.4, STORM, 0.7 * on);
  g.beginPath();
  g.moveTo(1, -63.6);
  g.lineTo(2.6, -61.2);
  g.lineTo(1, -58.8);
  g.lineTo(-0.6, -61.2);
  g.closePath();
  solid(g, '#5ab0ff', '#1c1322', 0.5);
}

// ------------------------------------------------------------------ the pack

export const O3 = {
  // rare: Sakura Lyra
  lyra_blossom: { bust: sealed(lyraBlossom), aura: blossomAura, sparks: blossomSparks, hat: blossomHat },
  // legendary: Archangel Lyra
  lyra_archangel: {
    bust: sealed(lyraArchangel),
    aura: archAura,
    sparks: archSparks,
    hat: archHat,
    bare: true,
  },
  // rare: Desert Rig Oren
  oren_desert: {
    bust: sealed(orenDesert),
    aura: desertAura,
    sparks: desertSparks,
    hat: desertHat,
    bare: true,
  },
  // legendary: Mech Pilot Oren
  oren_mech: { bust: sealed(orenMech), aura: mechAura, sparks: mechSparks, hat: mechHat, bare: true },
  // rare: Mountain Dax
  dax_mountain: {
    bust: sealed(daxMountain),
    aura: mountainAura,
    sparks: mountainSparks,
    hat: mountainHat,
    bare: true,
  },
  // legendary: Thunder Smith Dax
  dax_thunder: {
    bust: sealed(daxThunder),
    aura: thunderAura,
    sparks: thunderSparks,
    hat: thunderHat,
    bare: true,
  },
} satisfies OutfitPack;
