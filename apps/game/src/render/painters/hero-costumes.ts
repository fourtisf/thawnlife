/**
 * Hero outfits: one alternate costume per hero. Each recolours the hero's own painting (hair,
 * props, magic, backdrop), paints a new outfit over the old one before the head goes on, and adds
 * pieces of its own: an ice crown, a winged circlet, a lion mantle, a fox tail, a crescent moon, a
 * glowing reactor, an obsidian helm. Original designs for THAWLINE, in the busts' 100×100 space.
 */
import type { HeroSkinId } from '@thawline/content';
import { TAU } from '../ctx';
import {
  INK,
  bustTime,
  cyc,
  ellipse,
  fill,
  glowAt,
  ink,
  lin,
  metal,
  rad,
  rivet,
  shine,
  torso,
  torsoPath,
  twinkle,
  wave,
  type BustCostume,
  type G,
} from './hero-art';
import { outfitArt, type LegacyOutfitId } from './outfit-art';
import { outfitAura, outfitSparks } from './outfit-fx';
import { hueRemap, tone as shade } from './recolor';

// ------------------------------------------------------------------ shared pieces

/** A crystal shard: base centred on (x, y), `h` tall, `w` wide, leaning `lean`. */
function shard(g: G, x: number, y: number, w: number, h: number, lean = 0, col = '#9fe8ff'): void {
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.lineTo(x - w * 0.32 + lean * 0.5, y - h * 0.62);
  g.lineTo(x + lean, y - h);
  g.lineTo(x + w * 0.32 + lean * 0.5, y - h * 0.62);
  g.lineTo(x + w / 2, y);
  g.closePath();
  fill(
    g,
    lin(g, x - w / 2, y - h, x + w / 2, y, [
      [0, '#ffffff'],
      [0.45, col],
      [1, shade(col, -0.45)],
    ]),
    1.1,
  );
  g.beginPath();
  g.moveTo(x + lean, y - h);
  g.lineTo(x + lean * 0.2, y - 0.5);
  ink(g, 0.6, 'rgba(255,255,255,0.7)');
}

/** A six-armed snowflake of radius `r` at (x, y), turned `a`. */
function snowflake(g: G, x: number, y: number, r: number, a: number, col = '#e8fbff', w = 0.9): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    g.rotate(TAU / 6);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r);
    g.moveTo(0, -r * 0.55);
    g.lineTo(r * 0.25, -r * 0.78);
    g.moveTo(0, -r * 0.55);
    g.lineTo(-r * 0.25, -r * 0.78);
    g.stroke();
  }
  g.restore();
}

/** A round gem with a highlight and a soft glow. */
function gem(g: G, x: number, y: number, r: number, col: string, glow = true): void {
  if (glow) glowAt(g, x, y, r * 3, col, 0.55 + 0.25 * wave(2.6, x));
  ellipse(g, x, y, r, r);
  fill(
    g,
    rad(
      g,
      x,
      y,
      r,
      [
        [0, '#ffffff'],
        [0.35, shade(col, 0.2)],
        [1, shade(col, -0.45)],
      ],
      x - r * 0.35,
      y - r * 0.35,
      0,
    ),
    0.9,
  );
}

/** A soft, lumpy fur roll along a curve from (x0, y0) to (x1, y1) bulging up by `up`. */
function furRoll(
  g: G,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  up: number,
  th: number,
  col: string,
): void {
  const n = 9;
  g.beginPath();
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    const x = x0 + (x1 - x0) * u;
    const y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * up;
    if (k === 0) g.moveTo(x, y + th * 0.5);
    g.quadraticCurveTo(x - (x1 - x0) / n / 2, y - th * 0.9, x, y - th * 0.5);
  }
  for (let k = n; k >= 0; k--) {
    const u = k / n;
    const x = x0 + (x1 - x0) * u;
    const y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * up;
    g.quadraticCurveTo(x + (x1 - x0) / n / 2, y + th * 0.9, x, y + th * 0.5);
  }
  g.closePath();
  fill(
    g,
    lin(g, 0, y0 - up - th, 0, y0 + th, [
      [0, shade(col, 0.25)],
      [0.6, col],
      [1, shade(col, -0.3)],
    ]),
    1.3,
  );
}

/** A big shoulder plate on side `sd` (−1 left, 1 right) of the bust. */
function pauldron(g: G, sd: -1 | 1, col: string, trim: string): void {
  g.beginPath();
  g.moveTo(50 + sd * 17, 70);
  g.bezierCurveTo(50 + sd * 30, 59, 50 + sd * 48, 64, 50 + sd * 51, 84);
  g.bezierCurveTo(50 + sd * 41, 87, 50 + sd * 28, 85, 50 + sd * 17, 80);
  g.closePath();
  fill(g, metal(g, 50 + sd * 17, 60, 50 + sd * 51, 87, col), 1.6);
  g.beginPath();
  g.moveTo(50 + sd * 19, 79.5);
  g.bezierCurveTo(50 + sd * 29, 84, 50 + sd * 41, 86, 50 + sd * 50, 83.5);
  ink(g, 2, trim);
  g.beginPath();
  g.moveTo(50 + sd * 20, 72.5);
  g.bezierCurveTo(50 + sd * 31, 64.5, 50 + sd * 44, 68.5, 50 + sd * 48, 80);
  ink(g, 1, 'rgba(255,255,255,0.65)');
}

/** A V neckline in `col` with a `trim` edge (the outfit's front under the chin). */
function vNeck(g: G, col: string, trim: string, depth = 84): void {
  g.beginPath();
  g.moveTo(39, 67);
  g.lineTo(50, depth);
  g.lineTo(61, 67);
  g.closePath();
  fill(g, col, 1.2);
  g.beginPath();
  g.moveTo(39, 67);
  g.lineTo(50, depth);
  g.lineTo(61, 67);
  ink(g, 1.6, trim);
}

/** Leaves of `col` drifting down and turning (autumn), `n` of them. */
function leaves(g: G, n: number, cols: readonly string[]): void {
  const T = bustTime();
  for (let k = 0; k < n; k++) {
    const u = cyc(7 + (k % 3), k * 1.37);
    const x = ((k * 37) % 100) + 6 * Math.sin(T * 1.1 + k);
    const y = -6 + u * 112;
    g.save();
    g.translate(x, y);
    g.rotate(T * (0.8 + (k % 4) * 0.3) + k);
    g.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(T * 2 + k)));
    g.beginPath();
    g.moveTo(0, -3);
    g.quadraticCurveTo(2.6, -0.6, 0, 3);
    g.quadraticCurveTo(-2.6, -0.6, 0, -3);
    g.fillStyle = cols[k % cols.length]!;
    g.globalAlpha = 0.9;
    g.fill();
    g.restore();
  }
}

// ------------------------------------------------------------------ the costumes

/** The outfit's moving aura behind the bust (shared with the battle figures). */
function fxBehind(g: G, id: HeroSkinId): void {
  g.save();
  g.translate(50, 54);
  outfitAura(g, id, { t: bustTime(), R: 46, hi: true });
  g.restore();
}

/** The outfit's particles in front of the bust. */
function fxFront(g: G, id: HeroSkinId): void {
  g.save();
  g.translate(50, 52);
  outfitSparks(g, id, { t: bustTime(), R: 48, hi: true });
  g.restore();
}

/** Sera, Frostfire: blue fire, ice-white hair, a midnight gown, a crystal crown. */
const seraFrost: BustCostume = {
  recolor: hueRemap([
    { hue: [338, 372], to: 222, s: 0.85, l: 0.02 },
    { hue: [12, 31], to: 198, s: 0.6, l: 0.2 },
    { hue: [31, 64], to: 190, s: 0.85, l: 0.05 },
  ]),
  behind(g) {
    // a cold glow and ice crystals circling her
    fxBehind(g, 'sera_frost');
  },
  dress(g) {
    torso(g, '#1d3c86');
    // silver-white fur mantle over the shoulders
    for (const sd of [-1, 1] as const) furRoll(g, 50 + sd * 14, 69, 50 + sd * 47, 86, -3, 6, '#e6f2ff');
    // the crystal collar rising round the neck, and the neckline, under her chin (left of centre)
    g.save();
    g.translate(-4.5, 0);
    for (const [x, h, l] of [
      [38, 9, -1.6],
      [42, 12, -0.8],
      [58, 12, 0.8],
      [62, 9, 1.6],
    ] as const)
      shard(g, x, 72, 4.6, h, l, '#8fdcff');
    vNeck(g, '#122a5e', '#bfe8ff', 86);
    g.restore();
    // frost embroidery on the gown
    g.save();
    torsoPath(g, 0);
    g.clip();
    snowflake(g, 26, 94, 4, 0.3, 'rgba(200,236,255,0.75)', 0.7);
    snowflake(g, 76, 95, 3.4, 0.9, 'rgba(200,236,255,0.6)', 0.7);
    g.restore();
  },
  front(g) {
    // the crown of ice crystals on her hair, a cold gem glowing at its heart: set on her head,
    // which sits left of centre and tilts with her neck
    g.save();
    g.translate(45, 65.75);
    g.rotate(-0.08);
    g.translate(0, -26.25);
    g.scale(0.94, 1);
    g.translate(-50, -41.5);
    g.beginPath();
    g.moveTo(35.5, 27.5);
    g.bezierCurveTo(42, 22.5, 58, 22.5, 64.5, 27.5);
    ink(g, 3.6, INK);
    g.beginPath();
    g.moveTo(35.5, 27.5);
    g.bezierCurveTo(42, 22.5, 58, 22.5, 64.5, 27.5);
    ink(g, 2.2, '#cdeeff');
    for (const [x, y, w, h, l] of [
      [38.5, 25.6, 3.6, 6, -1.4],
      [44, 24, 4, 9, -0.6],
      [50, 23.4, 5, 14, 0],
      [56, 24, 4, 9, 0.6],
      [61.5, 25.6, 3.6, 6, 1.4],
    ] as const)
      shard(g, x, y, w, h, l, '#9fe8ff');
    gem(g, 50, 21.5, 1.8, '#5ad8ff');
    const tw = 0.5 + 0.5 * wave(1.7);
    if (tw > 0.6) twinkle(g, 51, 10.5, 3.2 * tw);
    g.restore();
    // snowflakes drifting down in front
    fxFront(g, 'sera_frost');
  },
};

/** Kaia, Crimson Tempest: red lightning, rose-silver hair, black-and-crimson armour, a winged circlet. */
const kaiaCrimson: BustCostume = {
  recolor: hueRemap([{ hue: [232, 305], to: 350, s: 1, l: -0.02 }]),
  behind(g) {
    // crimson lightning striking behind her
    fxBehind(g, 'kaia_crimson');
  },
  dress(g) {
    // fitted to her bust: the chest a little right of centre and lower, the bow shoulder on the left
    g.save();
    g.translate(5.5, 1.5);
    torso(g, '#3a0a18');
    // a black steel breastplate with a red rune
    g.beginPath();
    g.moveTo(34, 70);
    g.quadraticCurveTo(50, 76, 66, 70);
    g.lineTo(68, 101);
    g.lineTo(32, 101);
    g.closePath();
    fill(g, metal(g, 32, 70, 68, 101, '#3a3a48'), 1.5);
    g.beginPath();
    g.moveTo(50, 78);
    g.lineTo(50, 101);
    ink(g, 0.8, 'rgba(255,255,255,0.35)');
    g.beginPath();
    g.moveTo(50, 82);
    g.lineTo(46, 89);
    g.lineTo(51, 89);
    g.lineTo(47.5, 97);
    ink(g, 1.4, '#ff3a5a');
    glowAt(g, 49, 89, 8, 'rgba(255,60,90,0.8)', 0.45 + 0.35 * wave(3.1));
    // a crimson sash, and a spiked pauldron on her bow shoulder
    g.beginPath();
    g.moveTo(28, 76);
    g.lineTo(76, 101);
    g.lineTo(66, 101);
    g.lineTo(26, 81);
    g.closePath();
    fill(
      g,
      lin(g, 26, 76, 76, 101, [
        [0, '#ff4a6a'],
        [1, '#8a0e22'],
      ]),
      1.2,
    );
    pauldron(g, -1, '#4a4a5a', '#ff4a6a');
    for (const [x, y, a] of [
      [26, 66, 0.5],
      [16, 68, 0],
      [8, 74, -0.5],
    ] as const) {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.beginPath();
      g.moveTo(-2.2, 1);
      g.lineTo(0, -6);
      g.lineTo(2.2, 1);
      g.closePath();
      fill(g, metal(g, -2, -6, 2, 1, '#8a8a9a'), 1);
      g.restore();
    }
    g.restore();
  },
  front(g) {
    // the black-gold circlet on her brow, two swept wings and a ruby: set on her head, which sits
    // right of centre and tilts with her neck
    g.save();
    g.translate(56, 64.5);
    g.rotate(0.07);
    g.translate(0, -22.5);
    g.scale(1.04, 1.04);
    g.translate(-50, -41.5);
    // solid wing blades: crimson, two feather points each, a gold spine and a white shine
    g.beginPath();
    for (const sd of [-1, 1] as const) {
      g.moveTo(50 + sd * 9, 27.4);
      g.bezierCurveTo(50 + sd * 14, 22.4, 50 + sd * 20, 15, 50 + sd * 26, 8);
      g.bezierCurveTo(50 + sd * 26.4, 13.4, 50 + sd * 24.6, 17.4, 50 + sd * 21.4, 20.2);
      g.lineTo(50 + sd * 24, 21.4);
      g.bezierCurveTo(50 + sd * 21, 25.2, 50 + sd * 16.4, 27.8, 50 + sd * 10.4, 29);
      g.closePath();
    }
    fill(
      g,
      lin(g, 50, 8, 50, 29, [
        [0, '#ff7a8c'],
        [0.45, '#d81c3e'],
        [1, '#5e0616'],
      ]),
      1.4,
    );
    g.beginPath();
    for (const sd of [-1, 1] as const) {
      g.moveTo(50 + sd * 10, 26.6);
      g.bezierCurveTo(50 + sd * 14.6, 22.4, 50 + sd * 20, 15.8, 50 + sd * 25.2, 9.6);
    }
    ink(g, 1.3, '#ffcc55');
    g.beginPath();
    for (const sd of [-1, 1] as const) {
      g.moveTo(50 + sd * 13.6, 24.6);
      g.bezierCurveTo(50 + sd * 17.6, 21, 50 + sd * 21, 17, 50 + sd * 23.4, 13.4);
      g.bezierCurveTo(50 + sd * 21.4, 18.4, 50 + sd * 18.4, 21.8, 50 + sd * 13.6, 24.6);
    }
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fill();
    g.beginPath();
    g.moveTo(36, 28.5);
    g.bezierCurveTo(42, 23, 58, 23, 64, 28.5);
    ink(g, 3.4, INK);
    g.beginPath();
    g.moveTo(36, 28.5);
    g.bezierCurveTo(42, 23, 58, 23, 64, 28.5);
    ink(g, 2, '#2a2a34');
    gem(g, 50, 24.6, 2.4, '#ff2a4a');
    g.restore();
    // red sparks crackling about her
    fxFront(g, 'kaia_crimson');
  },
};

/** Bram, Golden Lion: gold armour with a lion-mane mantle, a crimson shield, a lion medallion. */
const bramLion: BustCostume = {
  recolor: hueRemap([
    { hue: [200, 240], sat: [0.35, 1], to: 354, s: 0.9 },
    { hue: [195, 245], sat: [0.04, 0.35], to: 44, sAdd: 0.5, l: -0.04 },
  ]),
  behind(g) {
    // a slow sunburst of gold rays
    fxBehind(g, 'bram_lion');
  },
  dress(g) {
    torso(g, '#8a1420', 4);
    // gold breastplate edges and a crimson tabard down the middle
    g.beginPath();
    g.moveTo(36, 72);
    g.lineTo(64, 72);
    g.lineTo(62, 101);
    g.lineTo(38, 101);
    g.closePath();
    fill(
      g,
      lin(g, 36, 72, 64, 101, [
        [0, '#c02030'],
        [1, '#5a0a14'],
      ]),
      1.3,
    );
    for (const sd of [-1, 1] as const) {
      g.beginPath();
      g.moveTo(50 + sd * 14, 72);
      g.lineTo(50 + sd * 12, 101);
      ink(g, 2.2, '#ffcf5a');
    }
    // gorget
    g.beginPath();
    g.moveTo(36, 66);
    g.quadraticCurveTo(50, 77, 64, 66);
    g.lineTo(66, 73);
    g.quadraticCurveTo(50, 84, 34, 73);
    g.closePath();
    fill(g, metal(g, 34, 66, 66, 84, '#e0b040'), 1.4);
    // golden pauldrons with a tawny mane bursting over them
    for (const sd of [-1, 1] as const) {
      pauldron(g, sd, '#e8b440', '#8a5a10');
      for (const t of [0.3, 0.6, 0.88]) rivet(g, 50 + sd * (22 + t * 24), 80 + t * 2.4, 1.1);
      for (let k = 0; k < 6; k++) {
        const x = 50 + sd * (19 + k * 4.4);
        const y = 68 - Math.sin((k / 5) * Math.PI) * 4.5;
        g.save();
        g.translate(x, y);
        g.rotate(sd * (0.2 + k * 0.12) + 0.06 * wave(2.1, k));
        g.beginPath();
        g.moveTo(-3, 2);
        g.bezierCurveTo(-3.5, -3, -1, -6, 0, -8);
        g.bezierCurveTo(1, -6, 3.5, -3, 3, 2);
        g.closePath();
        fill(
          g,
          lin(g, 0, -8, 0, 2, [
            [0, '#ffd27a'],
            [1, '#a8601a'],
          ]),
          1,
        );
        g.restore();
      }
    }
    // the lion medallion
    ellipse(g, 50, 90, 6.4, 6.4);
    fill(g, metal(g, 44, 84, 56, 96, '#ffcf5a'), 1.3);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU;
      g.beginPath();
      g.moveTo(50 + Math.cos(a) * 3.6, 90 + Math.sin(a) * 3.6);
      g.lineTo(50 + Math.cos(a) * 5.4, 90 + Math.sin(a) * 5.4);
      ink(g, 0.8, '#8a5a10');
    }
    ellipse(g, 50, 90.6, 2.6, 2.9);
    fill(g, '#c8841a', 0.8);
    g.fillStyle = INK;
    for (const sd of [-1, 1]) {
      ellipse(g, 50 + sd * 1.1, 89.8, 0.45, 0.45);
      g.fill();
    }
    glowAt(g, 50, 90, 10, 'rgba(255,210,110,0.6)', 0.4 + 0.3 * wave(2.2));
  },
  front(g) {
    // a gold circlet across his brow with a ruby: set on his head, a touch right of centre and
    // tilted with his neck
    g.save();
    g.translate(51, 62.75);
    g.rotate(-0.04);
    g.translate(-50, -62.75);
    g.beginPath();
    g.moveTo(33.5, 33);
    g.bezierCurveTo(41, 28, 59, 28, 66.5, 33);
    ink(g, 3.4, INK);
    g.beginPath();
    g.moveTo(33.5, 33);
    g.bezierCurveTo(41, 28, 59, 28, 66.5, 33);
    ink(g, 2.1, '#ffcf5a');
    gem(g, 50, 29.4, 2, '#ff3a3a');
    g.restore();
    const tw = Math.max(0, wave(1.3, 1));
    if (tw > 0.7) twinkle(g, 77, 72, 4 * tw);
    // gold motes rising
    fxFront(g, 'bram_lion');
  },
};

/** Nika, Ember Fox: fox-orange furs and hood, dark leathers, a fox tail and falling leaves. */
const nikaFox: BustCostume = {
  recolor: hueRemap([
    { hue: [140, 190], to: 24, s: 1.05, l: 0.02 },
    { hue: [180, 235], sat: [0, 0.32], to: 28, sAdd: 0.6, l: -0.08 },
  ]),
  back: ['#ff9a4a', '#2a0e04', 'dust', false],
  behind(g) {
    leaves(g, 6, ['rgba(255,150,60,0.55)', 'rgba(220,80,30,0.5)', 'rgba(255,200,90,0.5)']);
    // fox-fire wisps chasing round her
    fxBehind(g, 'nika_fox');
  },
  dress(g) {
    // fitted to her bust, whose chest sits a little left of centre and lower
    g.save();
    g.translate(-2.5, 1.5);
    torso(g, '#3a2418');
    // criss-cross leather straps and a leaf brooch
    for (const [x0, x1] of [
      [26, 70],
      [74, 30],
    ] as const) {
      g.beginPath();
      g.moveTo(x0, 74);
      g.lineTo(x1, 101);
      ink(g, 4.4, INK);
      g.beginPath();
      g.moveTo(x0, 74);
      g.lineTo(x1, 101);
      ink(g, 2.8, '#8a5a34');
    }
    // the fox-fur collar: orange with white tips
    furRoll(g, 16, 82, 84, 82, 14, 8, '#ff8a2a');
    furRoll(g, 26, 79, 74, 79, 9, 3.4, '#fff4e6');
    g.save();
    g.translate(50, 84);
    g.rotate(-0.5);
    g.beginPath();
    g.moveTo(0, -5);
    g.quadraticCurveTo(4, 0, 0, 5);
    g.quadraticCurveTo(-4, 0, 0, -5);
    fill(
      g,
      lin(g, 0, -5, 0, 5, [
        [0, '#ffd27a'],
        [1, '#c84a12'],
      ]),
      1,
    );
    g.beginPath();
    g.moveTo(0, -4);
    g.lineTo(0, 4);
    ink(g, 0.6, '#7a2a08');
    g.restore();
    g.restore();
  },
  front(g) {
    // fox ears pricked up on top of her hood (which tilts with her head about her neck), the
    // right one twitching now and then
    const T = bustTime();
    g.save();
    g.translate(46, 65);
    g.rotate(-0.05);
    g.translate(-46, -65);
    for (const [ax, ay, bx, by, cx, cy, ph] of [
      [28.5, 22.5, 41.5, 15.5, 26.5, 3, 0],
      [52, 14, 65, 19.5, 69.5, 1.5, 1],
    ] as const) {
      g.save();
      const tw = T && ph ? 0.14 * Math.sin(Math.min(1, cyc(4.6, 1.3) * 7) * Math.PI) : 0;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      g.translate(mx, my);
      g.rotate(tw);
      g.translate(-mx, -my);
      const L = (u: number, p: number, q: number): number => p + (q - p) * u;
      g.beginPath();
      g.moveTo(ax, ay);
      g.quadraticCurveTo(L(0.5, ax, cx) - 2.2, L(0.5, ay, cy), cx, cy);
      g.quadraticCurveTo(L(0.5, bx, cx) + 2.2, L(0.5, by, cy), bx, by);
      g.closePath();
      fill(
        g,
        lin(g, cx, cy, mx, my, [
          [0, '#ffb05a'],
          [0.6, '#ff7a1a'],
          [1, '#a8400a'],
        ]),
        1.4,
      );
      // the dark tip and the pale fluff inside
      g.beginPath();
      g.moveTo(L(0.66, ax, cx) - 0.8, L(0.66, ay, cy));
      g.lineTo(cx, cy);
      g.lineTo(L(0.66, bx, cx) + 0.8, L(0.66, by, cy));
      g.quadraticCurveTo(L(0.6, mx, cx), L(0.74, my, cy), L(0.66, ax, cx) - 0.8, L(0.66, ay, cy));
      g.fillStyle = '#3a1a0c';
      g.fill();
      g.beginPath();
      g.moveTo(L(0.22, ax, bx), L(0.22, ay, by) - 0.4);
      g.quadraticCurveTo(L(0.4, ax, cx), L(0.4, ay, cy), L(0.58, mx, cx), L(0.58, my, cy));
      g.quadraticCurveTo(L(0.4, bx, cx), L(0.4, by, cy), L(0.78, ax, bx), L(0.78, ay, by) - 0.4);
      g.closePath();
      g.fillStyle = lin(g, cx, cy, mx, my, [
        [0, '#ffd2a8'],
        [1, '#fff6ea'],
      ]);
      g.fill();
      g.strokeStyle = 'rgba(160,80,30,0.55)';
      g.lineWidth = 0.6;
      g.beginPath();
      for (const u of [0.35, 0.5, 0.65]) {
        g.moveTo(L(u, ax, bx), L(u, ay, by) - 0.6);
        g.lineTo(L(0.3, L(u, ax, bx), cx), L(0.3, L(u, ay, by), cy));
      }
      g.stroke();
      g.restore();
    }
    g.restore();
    // a big fox tail curling up over her left shoulder, swaying
    g.save();
    g.translate(14, 100);
    g.rotate(0.06 * wave(1.6));
    g.beginPath();
    g.moveTo(-8, 4);
    g.bezierCurveTo(-14, -14, -6, -34, 8, -40);
    g.bezierCurveTo(16, -43, 22, -38, 20, -32);
    g.bezierCurveTo(12, -30, 8, -20, 12, -6);
    g.bezierCurveTo(13, 0, 12, 4, 10, 6);
    g.closePath();
    fill(
      g,
      lin(g, -12, -40, 14, 6, [
        [0, '#ffb05a'],
        [0.5, '#ff7a1a'],
        [1, '#a8400a'],
      ]),
      1.5,
    );
    g.save();
    g.clip();
    g.beginPath();
    g.ellipse(13, -38, 9, 7, -0.4, 0, TAU);
    g.fillStyle = '#fff8ee';
    g.fill();
    g.restore();
    g.beginPath();
    g.moveTo(-8, 4);
    g.bezierCurveTo(-14, -14, -6, -34, 8, -40);
    g.bezierCurveTo(16, -43, 22, -38, 20, -32);
    g.bezierCurveTo(12, -30, 8, -20, 12, -6);
    g.bezierCurveTo(13, 0, 12, 4, 10, 6);
    g.closePath();
    ink(g, 1.5);
    g.strokeStyle = 'rgba(120,40,10,0.45)';
    g.lineWidth = 0.7;
    for (const k of [0, 1, 2]) {
      g.beginPath();
      g.moveTo(-6 + k * 4, -4 - k * 8);
      g.quadraticCurveTo(-2 + k * 4, -14 - k * 8, 4 + k * 3, -18 - k * 8);
      g.stroke();
    }
    g.restore();
    fxFront(g, 'nika_fox');
  },
};

/** Lyra, Moonlit: silver hair, a midnight robe sewn with stars, a crescent moon behind her. */
const lyraMoon: BustCostume = {
  recolor: hueRemap([
    { hue: [26, 64], to: 236, s: 0.42, l: 0.02 },
    { hue: [125, 175], to: 268, s: 1 },
  ]),
  behind(g) {
    // the crescent moon, glowing, and a few stars blinking round it
    glowAt(g, 50, 34, 40, 'rgba(170,180,255,0.6)', 0.7 + 0.2 * wave(1.2));
    g.save();
    g.beginPath();
    g.arc(50, 34, 30, 0, TAU);
    g.arc(60, 28, 27, 0, TAU, true);
    g.fillStyle = lin(g, 20, 4, 70, 64, [
      [0, '#ffffff'],
      [0.5, '#dfe2ff'],
      [1, '#9aa2e8'],
    ]);
    g.fill('evenodd');
    g.restore();
    for (const [x, y, ph] of [
      [16, 18, 0],
      [84, 14, 1.3],
      [12, 48, 2.2],
      [88, 44, 3.1],
      [26, 6, 4],
    ] as const) {
      const tw = 0.5 + 0.5 * wave(2.1, ph);
      twinkle(g, x, y, 1.6 + 2 * tw);
    }
    // a halo ring breathing out
    fxBehind(g, 'lyra_moon');
  },
  dress(g) {
    torso(g, '#22226a');
    // stars sewn into the robe
    g.save();
    torsoPath(g, 0);
    g.clip();
    g.fillStyle = 'rgba(220,226,255,0.8)';
    for (const [x, y, r] of [
      [18, 90, 1],
      [28, 96, 0.7],
      [72, 92, 1],
      [82, 97, 0.7],
      [24, 82, 0.6],
      [78, 84, 0.6],
    ] as const) {
      ellipse(g, x, y, r, r);
      g.fill();
    }
    g.restore();
    // silver collar and front panel, centred on her chest (a little right of the frame's centre);
    // the crescent clasp low on the panel, under her sun medallion
    g.save();
    g.translate(2, 1.5);
    g.beginPath();
    g.moveTo(37, 67);
    g.quadraticCurveTo(50, 76, 63, 67);
    g.lineTo(60, 101);
    g.lineTo(40, 101);
    g.closePath();
    fill(
      g,
      lin(g, 40, 67, 60, 101, [
        [0, '#3a3a8a'],
        [1, '#16164a'],
      ]),
      1.3,
    );
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(50 + sd * 12.5, 69);
      g.lineTo(50 + sd * 10, 101);
      ink(g, 1.8, '#d8dcff');
    }
    g.beginPath();
    g.arc(50, 94, 4.6, 0, TAU);
    g.arc(52, 92.6, 4, 0, TAU, true);
    g.fillStyle = '#eef0ff';
    g.fill('evenodd');
    glowAt(g, 49, 94, 8, 'rgba(200,210,255,0.8)', 0.5 + 0.3 * wave(2));
    g.restore();
  },
  front(g) {
    // a silver crescent over the circlet's gem, on her brow as her head tilts
    g.save();
    g.translate(55.6, 29.6);
    g.rotate(0.1);
    g.beginPath();
    g.arc(0, 0, 4.4, 0, TAU);
    g.arc(2.2, -1.3, 3.8, 0, TAU, true);
    g.fillStyle = '#f4f6ff';
    g.fill('evenodd');
    g.restore();
    glowAt(g, 54.6, 30.1, 7, 'rgba(210,215,255,0.9)', 0.6 + 0.3 * wave(2.7));
    // stars twinkling and a shooting star now and then
    fxFront(g, 'lyra_moon');
  },
};

/** Oren, Neon Tinker: a dark tech suit with glowing circuits and a pulsing reactor, magenta lenses. */
const orenNeon: BustCostume = {
  recolor: hueRemap([
    { hue: [180, 205], to: 312, s: 1 },
    { hue: [34, 62], to: 186, s: 0.9 },
  ]),
  back: ['#36c8ff', '#060e1e', 'sparks', false],
  behind(g) {
    // neon rings turning round him
    fxBehind(g, 'oren_neon');
  },
  dress(g) {
    torso(g, '#16243e', 2);
    // armoured shoulder plates edged in light
    for (const sd of [-1, 1] as const) {
      pauldron(g, sd, '#2e3e5a', '#36e0ff');
      glowAt(g, 50 + sd * 34, 84, 8, 'rgba(54,224,255,0.5)', 0.4 + 0.2 * wave(3, sd));
    }
    // circuit lines that light up in turn
    const T = bustTime();
    g.save();
    torsoPath(g, 2);
    g.clip();
    for (const [pts, ph] of [
      [
        [
          [30, 101],
          [30, 92],
          [38, 86],
          [42, 86],
        ],
        0,
      ],
      [
        [
          [70, 101],
          [70, 92],
          [62, 86],
          [58, 86],
        ],
        0.8,
      ],
      [
        [
          [20, 101],
          [22, 94],
          [26, 90],
        ],
        1.6,
      ],
      [
        [
          [80, 101],
          [78, 94],
          [74, 90],
        ],
        2.4,
      ],
    ] as const) {
      const on = 0.35 + 0.65 * Math.max(0, Math.sin(T * 2.4 - ph));
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = `rgba(80,236,255,${on})`;
      g.lineWidth = 1.1;
      g.stroke();
      const [ex, ey] = pts[pts.length - 1]!;
      ellipse(g, ex, ey, 1.1, 1.1);
      g.fillStyle = `rgba(200,250,255,${on})`;
      g.fill();
    }
    g.restore();
    // the reactor on his chest, pulsing
    const p = 0.75 + 0.25 * wave(3.4);
    glowAt(g, 50, 88, 14 * p, 'rgba(60,230,255,0.85)');
    ellipse(g, 50, 88, 6.4, 6.4);
    fill(g, metal(g, 44, 82, 56, 94, '#8a9ab0'), 1.3);
    ellipse(g, 50, 88, 4.2, 4.2);
    fill(
      g,
      rad(g, 50, 88, 4.2, [
        [0, '#ffffff'],
        [0.4, '#9ff6ff'],
        [1, '#1a8ab8'],
      ]),
      0.8,
    );
    g.save();
    g.translate(50, 88);
    g.rotate(T * 1.6);
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = 0.6;
    for (let k = 0; k < 3; k++) {
      g.rotate(TAU / 3);
      g.beginPath();
      g.arc(0, 0, 3, 0, 1.2);
      g.stroke();
    }
    g.restore();
  },
  front(g) {
    // data bits rising and fading
    fxFront(g, 'oren_neon');
  },
};

/** Dax, Lavaforge: obsidian armour split by glowing lava, a horned obsidian helm. */
const daxLava: BustCostume = {
  recolor: hueRemap([{ hue: [190, 230], sat: [0.04, 0.6], to: 12, s: 0.35, l: -0.22 }]),
  back: ['#ff6a2a', '#1a0804', 'embers', false],
  behind(g) {
    // a lava glow and molten rock turning round him
    fxBehind(g, 'dax_lava');
  },
  dress(g) {
    torso(g, '#2a1e1e', 3);
    for (const sd of [-1, 1] as const) pauldron(g, sd, '#3a2c2c', '#ff7a2a');
    // lava running in the cracks, glowing brighter and dimmer
    const glow = 0.6 + 0.4 * wave(2.3);
    g.save();
    torsoPath(g, 3);
    g.clip();
    for (const pts of [
      [
        [24, 101],
        [28, 92],
        [24, 86],
        [30, 80],
      ],
      [
        [76, 101],
        [70, 93],
        [76, 87],
        [71, 80],
      ],
      [
        [44, 101],
        [48, 94],
        [45, 88],
      ],
    ] as const) {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = `rgba(255,140,40,${glow})`;
      g.lineWidth = 2.2;
      g.stroke();
      g.strokeStyle = `rgba(255,236,160,${glow})`;
      g.lineWidth = 0.8;
      g.stroke();
    }
    g.restore();
    glowAt(g, 50, 92, 16, 'rgba(255,120,40,0.5)', glow);
  },
  front(g) {
    // the obsidian helm over his hard hat: horns, a lava-lit rim and a glowing crest stone; set on
    // his head, which tilts (and shakes as he laughs) about his neck
    g.save();
    g.translate(50, 70);
    g.rotate(-0.05 + (bustTime() ? 0.02 * wave(6.2, 0.3) : 0));
    g.translate(0, -35.97);
    g.scale(1.06, 1.06);
    g.translate(-50, -38.75);
    for (const sd of [-1, 1] as const) {
      g.beginPath();
      g.moveTo(50 + sd * 18, 30);
      g.bezierCurveTo(50 + sd * 28, 30, 50 + sd * 35, 25, 50 + sd * 34.5, 18);
      g.bezierCurveTo(50 + sd * 30, 22, 50 + sd * 24, 25, 50 + sd * 16, 25);
      g.closePath();
      fill(
        g,
        lin(g, 50 + sd * 16, 30, 50 + sd * 34.5, 18, [
          [0, '#5a4a40'],
          [1, '#f0e0c8'],
        ]),
        1.4,
      );
    }
    g.beginPath();
    g.moveTo(29, 39);
    g.bezierCurveTo(29, 22, 39, 16, 50, 16);
    g.bezierCurveTo(61, 16, 71, 22, 71, 39);
    g.closePath();
    fill(g, metal(g, 29, 16, 71, 39, '#3a2e2e'), 1.6);
    g.save();
    g.clip();
    shine(g, 50, 30, 18, 14, -0.3, 0.3);
    const glow = 0.6 + 0.4 * wave(2.3);
    g.strokeStyle = `rgba(255,150,50,${glow})`;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(36, 36);
    g.lineTo(40, 28);
    g.lineTo(37, 22);
    g.moveTo(64, 36);
    g.lineTo(60, 27);
    g.lineTo(63, 21);
    g.stroke();
    g.restore();
    // brim
    g.beginPath();
    g.moveTo(25, 38.5);
    g.quadraticCurveTo(50, 35, 75, 38.5);
    g.lineTo(75, 42.5);
    g.quadraticCurveTo(50, 39, 25, 42.5);
    g.closePath();
    fill(g, metal(g, 25, 35, 75, 43, '#4a3a36'), 1.4);
    g.beginPath();
    g.moveTo(26, 42);
    g.quadraticCurveTo(50, 38.6, 74, 42);
    g.strokeStyle = `rgba(255,170,70,${glow})`;
    g.lineWidth = 1;
    g.stroke();
    gem(g, 50, 22, 3.6, '#ff7a1a');
    g.restore();
    // embers rising off the helm
    fxFront(g, 'dax_lava');
  },
};

/** The first seven outfits' costumes; the later ones are in `outfit-art.ts`. */
export const HERO_COSTUMES: Readonly<Record<LegacyOutfitId, BustCostume>> = {
  sera_frost: seraFrost,
  kaia_crimson: kaiaCrimson,
  bram_lion: bramLion,
  nika_fox: nikaFox,
  lyra_moon: lyraMoon,
  oren_neon: orenNeon,
  dax_lava: daxLava,
};

/** The costume for an outfit id; null for none or an unknown id. */
export const heroCostume = (id: string | null | undefined): BustCostume | null =>
  id && Object.prototype.hasOwnProperty.call(HERO_COSTUMES, id)
    ? HERO_COSTUMES[id as LegacyOutfitId]
    : (outfitArt(id)?.bust ?? null);
