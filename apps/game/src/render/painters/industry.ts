/**
 * The coal drill and the heat pylon in three-quarter view, painted with the kit. Both keep their
 * sprite size, anchor and the spots the world layer animates: the drill's glowing bit bobs in the
 * housing slot at y−56…−48, the pylon's heat pulses climb its centre line from y−26 to y−130 and
 * its coil glows at y−145.
 */
import { makeSprite } from '../ctx';
import {
  TAU,
  back,
  beam,
  crate,
  drift,
  fillPath,
  groundShadow,
  icicles,
  lantern,
  pyramidRoof,
  rope,
  shade,
  shadeFace,
  snowLip,
  stones,
  trim,
  type Pt,
  type Quad,
} from './kit';

type G = CanvasRenderingContext2D;

/** A block of dressed stone in three-quarter view, snow on top. */
function stoneBox(
  g: G,
  x: number,
  b: number,
  w: number,
  h: number,
  d: number,
  col: string,
  seed: number,
): void {
  const fl: Pt = [x, b];
  const fr: Pt = [x + w, b];
  const tr: Pt = [x + w, b - h];
  const tl: Pt = [x, b - h];
  const side: Quad = [fr, back(fr, d), back(tr, d), tr];
  stones(g, [fl, fr, tr, tl], Math.max(1, Math.round(h / 7)), col, seed);
  stones(g, side, Math.max(1, Math.round(h / 7)), shade(col, -0.1), seed + 1);
  shadeFace(g, side, 0.3);
  const top: Quad = [tl, tr, back(tr, d), back(tl, d)];
  fillPath(g, top, shade(col, 0.22));
  // snow lying on the top, thinning towards the front edge
  const sn = g.createLinearGradient(0, b - h - d * 0.4, 0, b - h);
  sn.addColorStop(0, '#ffffff');
  sn.addColorStop(1, '#e4eef8');
  fillPath(
    g,
    [
      [x + 1.5, b - h - 0.6],
      [x + w - 1, b - h - 0.6],
      back([x + w - 1, b - h], d - 1),
      back([x + 1, b - h], d - 1),
    ],
    sn,
  );
  snowLip(g, tl, tr, 2);
}

/** Rivets along a line. */
function rivets(g: G, a: Pt, b: Pt, n: number): void {
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    g.fillStyle = 'rgba(14,18,26,0.55)';
    g.beginPath();
    g.arc(x + 0.3, y + 0.4, 1.1, 0, TAU);
    g.fill();
    g.fillStyle = '#c9d2dc';
    g.beginPath();
    g.arc(x - 0.2, y - 0.2, 0.75, 0, TAU);
    g.fill();
  }
}

/** A round iron column, lit from the left. */
function ironColumn(g: G, cx: number, top: number, bottom: number, w: number): void {
  const gr = g.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  gr.addColorStop(0, '#5b6673');
  gr.addColorStop(0.28, '#9aa6b2');
  gr.addColorStop(0.5, '#5f6a77');
  gr.addColorStop(1, '#262d36');
  g.fillStyle = gr;
  g.fillRect(cx - w / 2, top, w, bottom - top);
}

/** A copper band round a column, with rivets. */
function band(g: G, cx: number, y: number, w: number, h: number): void {
  const gr = g.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  gr.addColorStop(0, '#d9925a');
  gr.addColorStop(0.3, '#f2b47c');
  gr.addColorStop(0.55, '#c27a42');
  gr.addColorStop(1, '#6e3e1e');
  g.fillStyle = gr;
  g.fillRect(cx - w / 2, y, w, h);
  g.fillStyle = 'rgba(30,14,4,0.35)';
  g.fillRect(cx - w / 2, y + h - 1, w, 1);
  rivets(g, [cx - w / 2 + 1, y + h / 2], [cx + w / 2 - 1, y + h / 2], 4);
}

export function paintIndustry() {
  const pylon = makeSprite(84, 176, 42, 166, (g) => {
    const cx = 42;
    const b = 166;
    groundShadow(g, cx + 4, b, 34, 9);
    // a stepped stone footing; the heat pipe from the furnace enters it at y−8
    stoneBox(g, cx - 22, b - 2, 34, 16, 18, '#8d97a3', 31);
    stoneBox(g, cx - 15, b - 18, 22, 9, 12, '#9aa4b0', 33);
    // a pipe flange on the footing's face
    g.fillStyle = '#3d4651';
    g.beginPath();
    g.ellipse(cx - 6, b - 9, 6, 4.2, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#6f7a86';
    g.beginPath();
    g.ellipse(cx - 6.6, b - 9.6, 4.2, 2.8, 0, 0, TAU);
    g.fill();
    // the column, with a glass heat channel up its middle where the pulses climb
    ironColumn(g, cx, b - 132, b - 26, 14);
    g.fillStyle = '#1b1410';
    g.fillRect(cx - 2.2, b - 128, 4.4, 100);
    const ch = g.createLinearGradient(0, b - 128, 0, b - 28);
    ch.addColorStop(0, 'rgba(255,170,90,0.55)');
    ch.addColorStop(1, 'rgba(255,120,40,0.25)');
    g.fillStyle = ch;
    g.fillRect(cx - 1.4, b - 128, 2.8, 100);
    // brackets that hold the glass, and copper bands
    for (const y of [b - 108, b - 66]) {
      g.fillStyle = '#2f3741';
      g.fillRect(cx - 7, y, 14, 2);
    }
    band(g, cx, b - 48, 18, 6);
    band(g, cx, b - 88, 18, 6);
    band(g, cx, b - 126, 18, 6);
    // the flared cup, then the copper coil
    const cup = g.createLinearGradient(cx - 18, 0, cx + 18, 0);
    cup.addColorStop(0, '#6b7683');
    cup.addColorStop(0.35, '#a7b2bd');
    cup.addColorStop(1, '#2a313a');
    g.fillStyle = cup;
    g.beginPath();
    g.moveTo(cx - 18, b - 136);
    g.lineTo(cx + 18, b - 136);
    g.lineTo(cx + 9, b - 128);
    g.lineTo(cx - 9, b - 128);
    g.closePath();
    g.fill();
    g.fillStyle = '#3a434e';
    g.beginPath();
    g.ellipse(cx, b - 136, 18, 4, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.ellipse(cx - 2, b - 137, 13, 2.6, 0, Math.PI, TAU);
    g.fill();
    // a dark rod inside, then the copper coil wound round it
    g.fillStyle = '#2a313a';
    g.fillRect(cx - 3, b - 160, 6, 24);
    for (let k = 0; k < 4; k++) {
      const y = b - 142 - k * 5.4;
      const rx = 11.5 - k * 0.9;
      g.strokeStyle = '#6e3e1e';
      g.lineWidth = 2.6;
      g.beginPath();
      g.ellipse(cx, y + 0.9, rx, 3, 0, 0, TAU);
      g.stroke();
      g.strokeStyle = '#c27a42';
      g.lineWidth = 1.9;
      g.beginPath();
      g.ellipse(cx, y, rx, 3, 0, 0, TAU);
      g.stroke();
      g.strokeStyle = 'rgba(255,220,180,0.95)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.ellipse(cx, y, rx, 3, 0, Math.PI * 0.62, Math.PI * 0.95);
      g.stroke();
    }
    // a small finial
    g.fillStyle = '#3a434e';
    g.fillRect(cx - 1.2, b - 166, 2.4, 6);
    g.fillStyle = '#c27a42';
    g.beginPath();
    g.arc(cx, b - 167, 2.2, 0, TAU);
    g.fill();
    drift(g, cx - 28, cx + 22, b, 4, 41);
  });

  const drill = makeSprite(150, 180, 75, 166, (g) => {
    const cx = 75;
    const b = 166;
    const wood = '#7a5232';
    groundShadow(g, cx + 6, b, 66, 14);
    // the derrick: four tapered timber legs round the drill
    const d = 26;
    const FL: Pt = [cx - 44, b - 4];
    const FR: Pt = [cx + 30, b - 4];
    const BL = back(FL, d);
    const BR = back(FR, d);
    const TFL: Pt = [cx - 14, b - 138];
    const TFR: Pt = [cx + 2, b - 138];
    const TBL = back(TFL, 10);
    const TBR = back(TFR, 10);
    const at = (a: Pt, t: Pt, u: number): Pt => [a[0] + (t[0] - a[0]) * u, a[1] + (t[1] - a[1]) * u];
    const dark = shade(wood, -0.35);
    // back legs and back bracing, in shade
    beam(g, BL, TBL, 5, dark);
    beam(g, BR, TBR, 5, dark);
    for (const u of [0.12, 0.42, 0.7]) beam(g, at(BL, TBL, u), at(BR, TBR, u), 3, dark);
    beam(g, at(BL, TBL, 0.42), at(BR, TBR, 0.7), 2.4, dark);
    beam(g, at(BR, TBR, 0.42), at(BL, TBL, 0.7), 2.4, dark);
    // left side bracing (between the left legs), mostly hidden
    for (const u of [0.42, 0.7]) beam(g, at(FL, TFL, u), at(BL, TBL, u), 2.6, shade(wood, -0.2));
    // the wellhead: a stone collar the drill pipe goes into
    stoneBox(g, cx - 12, b - 2, 20, 7, 12, '#8a939e', 51);
    // the drill pipe and the cable down from the crown block
    ironColumn(g, cx, b - 36, b - 8, 5);
    g.strokeStyle = '#2a2d33';
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(cx - 3, b - 142);
    g.lineTo(cx - 3, b - 66);
    g.moveTo(cx + 3, b - 142);
    g.lineTo(cx + 3, b - 66);
    g.stroke();
    // the drill housing: riveted iron with a slot where the hot bit shows
    const hx = cx - 14;
    const hy = b - 66;
    const hw = 28;
    const hh = 30;
    const hd = 10;
    const hf: Quad = [
      [hx, hy + hh],
      [hx + hw, hy + hh],
      [hx + hw, hy],
      [hx, hy],
    ];
    const hs: Quad = [
      [hx + hw, hy + hh],
      back([hx + hw, hy + hh], hd),
      back([hx + hw, hy], hd),
      [hx + hw, hy],
    ];
    const ht: Quad = [[hx, hy], [hx + hw, hy], back([hx + hw, hy], hd), back([hx, hy], hd)];
    const hg = g.createLinearGradient(hx, hy, hx + hw, hy + hh);
    hg.addColorStop(0, '#59636f');
    hg.addColorStop(1, '#2c333c');
    fillPath(g, hf, hg);
    fillPath(g, hs, '#232a32');
    fillPath(g, ht, '#7d8894');
    fillPath(
      g,
      [
        [hx + 1, hy - 0.5],
        [hx + hw - 1, hy - 0.5],
        back([hx + hw - 1, hy], hd - 2),
        back([hx + 1, hy], hd - 2),
      ],
      '#f4f8fc',
    );
    rivets(g, [hx + 2, hy + 3], [hx + hw - 2, hy + 3], 5);
    rivets(g, [hx + 2, hy + hh - 3], [hx + hw - 2, hy + hh - 3], 5);
    // the slot: dark, with the bit's warm light inside
    g.fillStyle = '#120d0a';
    g.fillRect(cx - 10, b - 59, 20, 14);
    const sl = g.createRadialGradient(cx, b - 52, 1, cx, b - 52, 12);
    sl.addColorStop(0, 'rgba(255,170,90,0.9)');
    sl.addColorStop(1, 'rgba(255,110,40,0)');
    g.fillStyle = sl;
    g.fillRect(cx - 10, b - 59, 20, 14);
    g.fillStyle = '#ffa155';
    g.fillRect(cx - 8, b - 56, 16, 4);
    g.strokeStyle = '#8b97a5';
    g.lineWidth = 1;
    g.strokeRect(cx - 10.5, b - 59.5, 21, 15);
    // the crown: a little roof over the pulley at the top
    g.fillStyle = shade(wood, -0.1);
    g.fillRect(TFL[0] - 4, TFL[1] - 3, TFR[0] - TFL[0] + 12, 4);
    g.fillStyle = '#3a434e';
    g.beginPath();
    g.arc(cx - 3, b - 142, 6, 0, TAU);
    g.fill();
    g.strokeStyle = '#8b97a5';
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(cx - 3, b - 142, 4.2, 0, TAU);
    g.stroke();
    pyramidRoof(g, TFL[0] - 8, TFR[0] + 8, b - 146, b - 162, 12, '#5a6470');
    // front legs, front and right-side bracing (none in front of the housing)
    beam(g, FR, TFR, 6, wood);
    for (const u of [0.42, 0.7]) beam(g, at(FR, TFR, u), at(BR, TBR, u), 3, shade(wood, -0.15));
    beam(g, at(FR, TFR, 0.42), at(BR, TBR, 0.7), 2.4, shade(wood, -0.15));
    beam(g, FL, TFL, 6, wood);
    beam(g, at(FL, TFL, 0.12), at(FR, TFR, 0.12), 3.4, wood);
    for (const u of [0.58, 0.82]) beam(g, at(FL, TFL, u), at(FR, TFR, u), 3.4, wood);
    beam(g, at(FL, TFL, 0.58), at(FR, TFR, 0.82), 2.6, wood);
    beam(g, at(FR, TFR, 0.58), at(FL, TFL, 0.82), 2.6, wood);
    // snow on the crossbeams, icicles under the lowest
    for (const u of [0.12, 0.58, 0.82]) {
      const a = at(FL, TFL, u);
      const c = at(FR, TFR, u);
      snowLip(g, [a[0] + 2, a[1] - 1.6], [c[0] - 2, c[1] - 1.6], 1.8);
    }
    icicles(g, at(FL, TFL, 0.58), at(FR, TFR, 0.58), 4, 5, 57);
    // stone feet under the front legs
    for (const p of [FL, FR]) {
      g.fillStyle = '#6f7a86';
      g.beginPath();
      g.ellipse(p[0], p[1] + 1, 6, 2.6, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#9aa4b0';
      g.beginPath();
      g.ellipse(p[0] - 0.6, p[1], 4.6, 1.8, 0, Math.PI, TAU);
      g.fill();
    }
    // a guy rope and a lantern on the left leg
    rope(g, at(FL, TFL, 0.7), [cx - 62, b - 2]);
    lantern(g, at(FL, TFL, 0.36)[0] - 6, at(FL, TFL, 0.36)[1], 1);
    // the coal cart on rails, front right
    g.strokeStyle = '#4a4f57';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(cx + 22, b - 1);
    g.lineTo(cx + 74, b - 9);
    g.moveTo(cx + 26, b + 3);
    g.lineTo(cx + 74, b - 4);
    g.stroke();
    g.strokeStyle = '#6a4628';
    g.lineWidth = 2;
    for (let k = 0; k < 5; k++) {
      const x = cx + 28 + k * 10;
      const y = b + 1 - k * 1.5;
      g.beginPath();
      g.moveTo(x - 2, y + 2.5);
      g.lineTo(x + 1, y - 4);
      g.stroke();
    }
    const kx = cx + 30;
    const kb = b - 6;
    const kf: Quad = [
      [kx, kb],
      [kx + 30, kb - 2],
      [kx + 33, kb - 20],
      [kx - 3, kb - 18],
    ];
    const ks: Quad = [
      [kx + 30, kb - 2],
      back([kx + 30, kb - 2], 12),
      back([kx + 33, kb - 20], 12),
      [kx + 33, kb - 20],
    ];
    fillPath(g, ks, '#3e2c1c');
    const kg = g.createLinearGradient(kx, kb - 20, kx, kb);
    kg.addColorStop(0, '#8a6440');
    kg.addColorStop(1, '#5a3e26');
    fillPath(g, kf, kg);
    trim(g, kf[3], kf[2], 2, '#3a434e');
    trim(g, kf[0], kf[1], 2, '#3a434e');
    rivets(g, [kx + 1, kb - 16], [kx + 31, kb - 18], 5);
    // its coal heap
    const top = back([kx + 15, kb - 20], 6);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI;
      const x = top[0] - Math.cos(a) * 15 + Math.sin(k * 7.3) * 2;
      const y = top[1] + 3 - Math.sin(a) * 7 + Math.cos(k * 3.1) * 1.4;
      g.fillStyle = k % 3 ? '#1d2026' : '#2c3038';
      g.beginPath();
      g.arc(x, y, 3.4 + (k % 2), 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(190,205,225,0.45)';
      g.beginPath();
      g.arc(x - 1, y - 1.2, 1, 0, TAU);
      g.fill();
    }
    for (const x of [kx + 6, kx + 25]) {
      g.fillStyle = '#22252b';
      g.beginPath();
      g.arc(x, kb + 1, 4.4, 0, TAU);
      g.fill();
      g.fillStyle = '#8b97a5';
      g.beginPath();
      g.arc(x, kb + 1, 1.5, 0, TAU);
      g.fill();
    }
    crate(g, cx - 66, b - 2, 11);
    drift(g, cx - 40, cx + 4, b, 5, 59);
  });

  return { pylon, drill };
}
