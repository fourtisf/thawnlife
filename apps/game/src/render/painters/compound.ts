/**
 * The compound round a building: the real structures each level adds (`compoundOf` in
 * `sim/tier.ts` has the table). Supply crates in front; behind the building, side sheds that grow
 * into annexes and two-storey wings (tents for the tent buildings), a timber fence that becomes a
 * stone wall with corner turrets, watchtowers that grow tall with banners, and golden spires on
 * top at the last level. The wings and towers take the level's colour on their roofs and the
 * material of its tier on their walls, so the whole compound matches the building.
 *
 * Every piece is painted once (on first use) and cached; the world layer draws the back pieces
 * before the building and the crates after it (`drawCompound`), and the building sheet's "next
 * look" cards draw the whole compound (`compoundSprite`).
 */
import { CanvasSurface, densityOf, makeSprite, type SpriteDef, type Surface } from '../ctx';
import {
  TENT_COMPOUND,
  buildingTier,
  compoundOf,
  hasCompound,
  lookLv,
  type Tier,
  type WingStage,
} from '../../sim/tier';
import {
  TAU,
  back,
  barrel,
  beam,
  chimney,
  crate,
  deck,
  doorAt,
  fillPath,
  finial,
  gableHouse,
  groundShadow,
  lantern,
  longHouse,
  post,
  pyramidRoof,
  ridgeTent,
  rope,
  shade,
  snowLip,
  stones,
  trim,
  windowAt,
  type HouseOpts,
  type Pt,
  type Quad,
  type RoofKind,
} from './kit';
import { TIER_STYLE, paintOf, plinthOf } from './tiers';

type G = CanvasRenderingContext2D;

// ------------------------------------------------------------------ cache

const cache = new Map<string, SpriteDef>();
/** Painted pieces kept (the oldest is dropped first): a few per building on screen. */
const KEEP = 160;
function cached(key: string, paint: () => SpriteDef): SpriteDef {
  let sp = cache.get(key);
  if (!sp) {
    sp = paint();
    cache.set(key, sp);
    if (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  }
  return sp;
}

// ------------------------------------------------------------------ materials

interface Mat {
  wall: HouseOpts['wall'];
  wallCol: string;
  roof: RoofKind;
  found: number;
  trimCol?: string;
}
/** The walls and roof covering a tier builds with: logs, boards on stone, stone, white plaster. */
const matOf = (tier: Tier): Mat =>
  tier >= 6
    ? { wall: 'plaster', wallCol: '#f3ece0', roof: 'metal', found: 7, trimCol: '#ffffff' }
    : tier >= 4
      ? { wall: 'stone', wallCol: '#b9c1ca', roof: 'slate', found: 0 }
      : tier >= 2
        ? { wall: 'boards', wallCol: '#9a6a40', roof: 'shingle', found: 6 }
        : { wall: 'logs', wallCol: '#a8763f', roof: 'shingle', found: 0 };

/** A tall gilded spire (the last level's crown on wings, towers and turrets). */
function goldSpire(g: G, x: number, y: number, s = 1): void {
  const gr = g.createLinearGradient(x - 3 * s, 0, x + 3 * s, 0);
  gr.addColorStop(0, '#fff3b8');
  gr.addColorStop(0.45, '#f2c24a');
  gr.addColorStop(1, '#9a6a1a');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(x - 3 * s, y);
  g.lineTo(x, y - 22 * s);
  g.lineTo(x + 3 * s, y);
  g.closePath();
  g.fill();
  const ball = g.createRadialGradient(x - 1 * s, y - 2 * s, 0.3, x, y - 1 * s, 4 * s);
  ball.addColorStop(0, '#fffbe0');
  ball.addColorStop(0.5, '#f2c24a');
  ball.addColorStop(1, '#8a5a10');
  g.fillStyle = ball;
  g.beginPath();
  g.arc(x, y - 1 * s, 3.4 * s, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,250,220,0.9)';
  g.beginPath();
  g.arc(x, y - 23 * s, 1.6 * s, 0, TAU);
  g.fill();
}

/** A crystal finial (the Crystal and Legendary tiers). */
function crystalTip(g: G, x: number, y: number, s: number, legend: boolean): void {
  const [a, b] = legend ? ['#e9fbff', '#5fc8ff'] : ['#f6e8ff', '#a35de8'];
  const gr = g.createLinearGradient(x - 4 * s, y - 14 * s, x + 4 * s, y);
  gr.addColorStop(0, a);
  gr.addColorStop(1, b);
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(x, y - 15 * s);
  g.lineTo(x + 4 * s, y - 6 * s);
  g.lineTo(x, y);
  g.lineTo(x - 4 * s, y - 6 * s);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.beginPath();
  g.moveTo(x, y - 15 * s);
  g.lineTo(x - 4 * s, y - 6 * s);
  g.lineTo(x - 1 * s, y - 6 * s);
  g.closePath();
  g.fill();
}

/** A pennant on a short pole (tents and tall towers). */
function pennant(g: G, x: number, y: number, h: number, cloth: string): void {
  g.fillStyle = '#4a3322';
  g.fillRect(x - 0.9, y - h, 1.8, h);
  const gr = g.createLinearGradient(x, 0, x + 16, 0);
  gr.addColorStop(0, shade(cloth, 0.15));
  gr.addColorStop(1, shade(cloth, -0.2));
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(x + 1, y - h);
  g.quadraticCurveTo(x + 9, y - h + 1, x + 17, y - h + 4);
  g.quadraticCurveTo(x + 9, y - h + 6, x + 1, y - h + 9);
  g.closePath();
  g.fill();
  g.fillStyle = '#f2c24a';
  g.beginPath();
  g.arc(x, y - h - 1.5, 1.8, 0, TAU);
  g.fill();
}

// ------------------------------------------------------------------ wings

const TENT_COL: Readonly<Record<string, string>> = { camp: '#e6d8bf', outpost: '#e8dcc6' };

/**
 * A wing behind the building, anchored at the middle of its front wall's foot: a shed (1), an
 * annex with a chimney (2) or a two-storey wing (3); for tent buildings a tent, a walled tent and
 * a pavilion with a pennant.
 */
function wingSprite(
  stage: WingStage,
  tent: string | null,
  col: string,
  tier: Tier,
  spires: boolean,
  ss: number,
): SpriteDef {
  const key = `w${stage}|${tent ?? ''}|${col}|${tier}|${spires ? 1 : 0}|${ss}`;
  return cached(key, () =>
    tent ? tentWing(stage, tent, col, tier, spires, ss) : houseWing(stage, col, tier, spires, ss),
  );
}

function houseWing(stage: WingStage, col: string, tier: Tier, spires: boolean, ss: number): SpriteDef {
  const m = matOf(tier);
  const lit = { lit: true, frame: '#3a2416' };
  if (stage === 1) {
    const w = 52;
    const W = 100;
    const H = 94;
    const ax = 34;
    const ay = H - 6;
    return makeSprite(
      W,
      H,
      ax,
      ay,
      (g) => {
        groundShadow(g, ax + 10, ay, 36, 8, 0.28);
        gableHouse(g, {
          x: ax - w / 2,
          b: ay,
          w,
          h: 30,
          d: 24,
          rise: 20,
          over: 5,
          wall: m.wall,
          wallCol: m.wallCol,
          roof: m.roof,
          roofCol: col,
          found: m.found,
          trimCol: m.trimCol,
          seed: 201,
          snow: 0.4,
          front: (g2) => {
            doorAt(g2, ax - 13, ay, 13, 20, { col: shade(col, -0.35) });
            windowAt(g2, ax + 5, ay - 22, 9, 9, lit);
          },
          side: (g2, q) => windowAt(g2, q[0][0] + 5, q[0][1] - 20, 7, 8, lit),
        });
      },
      ss,
    );
  }
  if (stage === 2) {
    const w = 68;
    const W = 120;
    const H = 118;
    const ax = 44;
    const ay = H - 6;
    return makeSprite(
      W,
      H,
      ax,
      ay,
      (g) => {
        groundShadow(g, ax + 12, ay, 48, 9, 0.28);
        const x = ax - w / 2;
        const sh = longHouse(g, {
          x,
          b: ay,
          w,
          h: 34,
          d: 28,
          rise: 22,
          wall: m.wall,
          wallCol: m.wallCol,
          roof: m.roof,
          roofCol: col,
          found: m.found,
          trimCol: m.trimCol,
          seed: 211,
          finial: !spires,
          front: (g2) => {
            windowAt(g2, x + 8, ay - 25, 11, 11, lit);
            doorAt(g2, x + 28, ay, 13, 22, { col: shade(col, -0.35) });
            windowAt(g2, x + 49, ay - 25, 11, 11, lit);
          },
        });
        chimney(g, sh.ridgeBack[0] - 14, sh.ridgeBack[1] - 6, 8, 14);
        if (spires) goldSpire(g, sh.apex[0] + 6, sh.apex[1] - 1, 0.8);
      },
      ss,
    );
  }
  const w = 56;
  const W = 112;
  const H = 150;
  const ax = 40;
  const ay = H - 6;
  return makeSprite(
    W,
    H,
    ax,
    ay,
    (g) => {
      groundShadow(g, ax + 12, ay, 46, 9, 0.3);
      const x = ax - w / 2;
      const sh = gableHouse(g, {
        x,
        b: ay,
        w,
        h: 58,
        d: 30,
        rise: 26,
        wall: m.wall,
        wallCol: m.wallCol,
        roof: m.roof,
        roofCol: col,
        found: m.found,
        trimCol: m.trimCol,
        seed: 221,
        finial: !spires,
        front: (g2) => {
          // two floors: windows over a balcony rail, a door and windows below
          windowAt(g2, x + 8, ay - 50, 10, 12, { ...lit, arch: tier >= 4 });
          windowAt(g2, x + w - 18, ay - 50, 10, 12, { ...lit, arch: tier >= 4 });
          trim(g2, [x - 2, ay - 31], [x + w + 2, ay - 31], 3.2, shade(col, -0.25));
          g2.fillStyle = shade(col, -0.45);
          for (let k = 0; k <= 6; k++) g2.fillRect(x + 1 + k * ((w - 4) / 6), ay - 36, 1.6, 5);
          windowAt(g2, x + 7, ay - 22, 9, 10, lit);
          doorAt(g2, x + w / 2 - 7, ay, 14, 22, { col: shade(col, -0.35), arch: tier >= 4 });
          windowAt(g2, x + w - 16, ay - 22, 9, 10, lit);
        },
        side: (g2, q) => {
          windowAt(g2, q[0][0] + 6, q[0][1] - 48, 7, 10, lit);
          windowAt(g2, q[0][0] + 6, q[0][1] - 22, 7, 9, lit);
        },
      });
      if (spires) goldSpire(g, sh.apex[0], sh.apex[1] - 1, 1);
    },
    ss,
  );
}

function tentWing(
  stage: WingStage,
  spr: string,
  col: string,
  tier: Tier,
  spires: boolean,
  ss: number,
): SpriteDef {
  const canvas = TENT_COL[spr] ?? '#f2f5f8';
  const dims =
    stage === 1
      ? { w: 44, h: 36, d: 22, wall: 0 }
      : stage === 2
        ? { w: 58, h: 48, d: 28, wall: 8 }
        : { w: 66, h: 62, d: 32, wall: 14 };
  const W = dims.w + dims.d * 0.62 + 34;
  const H = dims.h + dims.d * 0.5 + (stage === 3 ? 40 : 18);
  const ax = 14 + dims.w / 2;
  const ay = H - 6;
  return makeSprite(
    W,
    H,
    ax,
    ay,
    (g) => {
      groundShadow(g, ax + 10, ay, dims.w * 0.62, 8, 0.26);
      const x = ax - dims.w / 2;
      const apex = ridgeTent(g, { x, b: ay, ...dims, col: canvas, trim: col });
      // the open flap and the lamp light inside
      const fw = dims.w * 0.32;
      const inner = g.createLinearGradient(0, ay - dims.h * 0.6, 0, ay);
      inner.addColorStop(0, '#6a4a2a');
      inner.addColorStop(1, '#2e1c10');
      g.fillStyle = inner;
      g.beginPath();
      g.moveTo(ax - fw / 2, ay);
      g.lineTo(ax, ay - dims.h * 0.62);
      g.lineTo(ax + fw / 2, ay);
      g.closePath();
      g.fill();
      const lamp = g.createRadialGradient(ax, ay - 8, 0, ax, ay - 8, 9);
      lamp.addColorStop(0, '#ffe6a8');
      lamp.addColorStop(1, 'rgba(255,170,80,0)');
      g.fillStyle = lamp;
      g.fillRect(ax - 9, ay - 17, 18, 18);
      rope(g, [x + 2, ay - Math.max(6, dims.wall)], [x - 10, ay - 1]);
      if (stage >= 2) {
        // a coloured band round the walled tents
        g.fillStyle = col;
        g.fillRect(x, ay - Math.max(4, dims.wall) - 2, dims.w, 3);
      }
      if (stage === 3) {
        if (spires) goldSpire(g, apex[0], apex[1] - 1, 0.9);
        else pennant(g, apex[0], apex[1], 22, col);
      } else if (tier >= 6) crystalTip(g, apex[0], apex[1], 0.6, tier >= 7);
    },
    ss,
  );
}

// ------------------------------------------------------------------ watchtowers

/** A watchtower, anchored at its foot: timber on legs, or (tall) a stone tower with a banner. */
function towerSprite(tall: boolean, col: string, tier: Tier, spires: boolean, ss: number): SpriteDef {
  const key = `t${tall ? 1 : 0}|${col}|${tier}|${spires ? 1 : 0}|${ss}`;
  return cached(key, () => (tall ? tallTower(col, tier, spires, ss) : timberTower(col, tier, ss)));
}

function timberTower(col: string, tier: Tier, ss: number): SpriteDef {
  const W = 70;
  const H = 132;
  const ax = 28;
  const ay = H - 6;
  return makeSprite(
    W,
    H,
    ax,
    ay,
    (g) => {
      groundShadow(g, ax + 6, ay, 22, 6, 0.3);
      const top = ay - 62;
      // four legs and their cross braces
      const legs: Pt[] = [
        [ax - 14, ay],
        [ax + 12, ay],
      ];
      for (const [lx, lb] of legs.map((p) => back(p, 12))) post(g, lx, lb, top - 6, 3.6, '#6e4a2c');
      beam(g, back([ax - 14, ay - 8], 12), back([ax + 12, top + 4], 12), 2, '#5e3e24');
      for (const [lx, lb] of legs) post(g, lx, lb, top, 4.2, '#7a5232');
      beam(g, [ax - 14, ay - 6], [ax + 12, top + 6], 2.4, '#6a4628');
      beam(g, [ax + 12, ay - 6], [ax - 14, top + 6], 2.4, '#6a4628');
      if (tier >= 2)
        stones(
          g,
          [
            [ax - 18, ay],
            [ax + 16, ay],
            [ax + 16, ay - 7],
            [ax - 18, ay - 7],
          ],
          1,
          '#9aa3ac',
          231,
        );
      // the lookout: a deck, low walls and a roof in the level's colour
      deck(g, ax - 18, top, 36, 14, 4, '#8a603c');
      const wf: Quad = [
        [ax - 15, top - 1],
        [ax + 15, top - 1],
        [ax + 15, top - 15],
        [ax - 15, top - 15],
      ];
      fillPath(g, wf, '#9a6a40');
      g.strokeStyle = 'rgba(40,22,10,0.5)';
      g.lineWidth = 0.8;
      for (let k = 1; k < 4; k++) {
        g.beginPath();
        g.moveTo(ax - 15, top - 1 - k * 3.5);
        g.lineTo(ax + 15, top - 1 - k * 3.5);
        g.stroke();
      }
      const sf: Quad = [wf[1], back(wf[1], 12), back(wf[2], 12), wf[2]];
      fillPath(g, sf, '#6e4a2c');
      // posts up to the roof, and the lookout's dark window
      g.fillStyle = '#2a1a10';
      g.fillRect(ax - 11, top - 26, 22, 11);
      for (const px of [ax - 15, ax + 13]) {
        g.fillStyle = '#6a4628';
        g.fillRect(px, top - 28, 2.4, 14);
      }
      pyramidRoof(g, ax - 19, ax + 19, top - 26, top - 50, 12, col);
      lantern(g, ax + 19, top - 12, 0.8);
    },
    ss,
  );
}

function tallTower(col: string, tier: Tier, spires: boolean, ss: number): SpriteDef {
  const W = 78;
  const H = 168;
  const ax = 30;
  const ay = H - 6;
  const S = TIER_STYLE[tier]!;
  return makeSprite(
    W,
    H,
    ax,
    ay,
    (g) => {
      groundShadow(g, ax + 6, ay, 24, 7, 0.32);
      const w = 30;
      const d = 16;
      const x = ax - w / 2;
      const top = ay - 76;
      const front: Quad = [
        [x, ay],
        [x + w, ay],
        [x + w, top],
        [x, top],
      ];
      const side: Quad = [[x + w, ay], back([x + w, ay], d), back([x + w, top], d), [x + w, top]];
      stones(g, side, 14, shade(S.stone[0], -0.1), 241);
      fillPath(g, side, 'rgba(16,24,44,0.3)');
      stones(g, front, 14, S.stone[0], 243);
      // a lit arrow slit on each floor
      for (const y of [ay - 28, ay - 58])
        windowAt(g, x + w / 2 - 3, y, 6, 12, { lit: true, frame: '#3a3f46', arch: true });
      // the crenellated top
      const cap: Quad = [
        [x - 3, top + 2],
        [x + w + 3, top + 2],
        back([x + w + 3, top + 2], d + 2),
        back([x - 3, top + 2], d + 2),
      ];
      fillPath(g, cap, shade(S.stone[0], 0.15));
      trim(g, [x - 3, top + 4], [x + w + 3, top + 4], 4, shade(S.stone[1], 0));
      for (let k = 0; k < 4; k++) {
        const mx = x - 3 + k * ((w + 6 - 6) / 3);
        stones(
          g,
          [
            [mx, top + 2],
            [mx + 6, top + 2],
            [mx + 6, top - 6],
            [mx, top - 6],
          ],
          1,
          S.stone[0],
          245 + k,
        );
        snowLip(g, [mx, top - 6], [mx + 6, top - 6], 1.8);
      }
      // the roof in the level's colour, and the tier's banner down the front
      pyramidRoof(g, x - 4, x + w + 4, top - 6, top - 40, d, col);
      const by = top + 8;
      const bg = g.createLinearGradient(x + 6, 0, x + w - 6, 0);
      bg.addColorStop(0, shade(col, 0.12));
      bg.addColorStop(1, shade(col, -0.22));
      g.fillStyle = bg;
      g.beginPath();
      g.moveTo(x + 7, by);
      g.lineTo(x + w - 7, by);
      g.lineTo(x + w - 7, by + 30);
      g.lineTo(x + w / 2, by + 24);
      g.lineTo(x + 7, by + 30);
      g.closePath();
      g.fill();
      g.strokeStyle = S.bannerTrim;
      g.lineWidth = 1.4;
      g.stroke();
      g.fillStyle = S.bannerTrim;
      g.beginPath();
      g.arc(x + w / 2, by + 11, 3.4, 0, TAU);
      g.fill();
      const tipX = x + w / 2 + (d * 0.62) / 2;
      if (spires) goldSpire(g, tipX, top - 39, 1);
      else if (tier >= 6) crystalTip(g, tipX, top - 39, 0.8, tier >= 7);
      else finial(g, [tipX, top - 39], 1);
    },
    ss,
  );
}

// ------------------------------------------------------------------ fence and wall

/** The fence ring round a building of width `w`: its centre (below the foot) and radii. */
const ringOf = (base: SpriteDef): { rx: number; ry: number; cy: number } => {
  const P = plinthOf(base);
  return { rx: base.w * 0.48, ry: base.w * 0.2, cy: P.cy - base.w * 0.035 };
};
/** The ring runs round the back from the left front corner to the right one. */
const RING_A0 = Math.PI - 0.42;
const RING_A1 = TAU + 0.42;

/**
 * A timber fence (1), a stone wall (2) or a stone wall with round corner turrets (3) round the
 * back of the building, anchored at the ring's centre.
 */
function ringSprite(
  base: SpriteDef,
  stage: 1 | 2 | 3,
  col: string,
  tier: Tier,
  spires: boolean,
  ss: number,
): SpriteDef {
  const R = ringOf(base);
  const rx = Math.round(R.rx);
  const ry = Math.round(R.ry);
  const key = `r${stage}|${rx}|${ry}|${stage === 3 ? col : ''}|${stage >= 2 ? tier : 0}|${spires ? 1 : 0}|${ss}`;
  return cached(key, () => {
    const m = 30;
    const W = rx * 2 + m * 2;
    const ay = ry + (stage === 3 ? 100 : 40);
    const H = ay + ry * 0.45 + 14;
    const ax = rx + m;
    return makeSprite(
      W,
      H,
      ax,
      ay,
      (g) => {
        const n = Math.max(16, Math.round((rx + ry) / 4.5));
        const pts: Pt[] = [];
        for (let k = 0; k <= n; k++) {
          const a = RING_A0 + ((RING_A1 - RING_A0) * k) / n;
          pts.push([ax + Math.cos(a) * rx, ay + Math.sin(a) * ry]);
        }
        if (stage === 1) timberFence(g, pts);
        else stoneWall(g, pts, tier);
        if (stage === 3)
          for (const p of [pts[0]!, pts[pts.length - 1]!]) turret(g, p[0], p[1] + 2, col, tier, spires);
      },
      ss,
    );
  });
}

function timberFence(g: G, pts: readonly Pt[]): void {
  // a snow bank along the foot, then the rails, then the stakes from the back forwards
  g.strokeStyle = 'rgba(236,244,252,0.9)';
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  pts.forEach(([x, y], k) => (k ? g.lineTo(x, y + 1) : g.moveTo(x, y + 1)));
  g.stroke();
  for (const h of [6, 13]) {
    g.strokeStyle = '#5e3e24';
    g.lineWidth = 2.4;
    g.beginPath();
    pts.forEach(([x, y], k) => (k ? g.lineTo(x, y - h) : g.moveTo(x, y - h)));
    g.stroke();
  }
  const stakes: Pt[] = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const [x0, y0] = pts[k]!;
    const [x1, y1] = pts[k + 1]!;
    stakes.push([x0, y0], [(x0 + x1) / 2, (y0 + y1) / 2]);
  }
  stakes.push(pts[pts.length - 1]!);
  stakes.sort((a, b) => a[1] - b[1]);
  for (const [x, y] of stakes) {
    const h = 17 + ((x * 7) % 3);
    const gr = g.createLinearGradient(x - 2.4, 0, x + 2.4, 0);
    gr.addColorStop(0, '#b07c4a');
    gr.addColorStop(1, '#6a4428');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x - 2.4, y);
    g.lineTo(x - 2.4, y - h);
    g.lineTo(x, y - h - 4);
    g.lineTo(x + 2.4, y - h);
    g.lineTo(x + 2.4, y);
    g.closePath();
    g.fill();
    g.fillStyle = '#f4f9ff';
    g.beginPath();
    g.moveTo(x - 2.4, y - h + 0.5);
    g.lineTo(x, y - h - 4);
    g.lineTo(x + 2.4, y - h + 0.5);
    g.closePath();
    g.fill();
  }
}

function stoneWall(g: G, pts: readonly Pt[], tier: Tier): void {
  const S = TIER_STYLE[tier]!;
  const H = 22;
  // the segments from the back forwards; each shows its inner face, lit by its slope
  const segs = pts.slice(0, -1).map((p, k) => [p, pts[k + 1]!] as const);
  segs.sort((a, b) => a[0][1] + a[1][1] - (b[0][1] + b[1][1]));
  for (const [[x0, y0], [x1, y1]] of segs) {
    const face: Quad = [
      [x0, y0],
      [x1, y1],
      [x1, y1 - H],
      [x0, y0 - H],
    ];
    const tilt = (y1 - y0) / Math.max(1, Math.hypot(x1 - x0, y1 - y0));
    stones(g, face, 3, S.stone[0], 251 + Math.round(x0));
    fillPath(g, face, `rgba(16,24,44,${(0.1 + Math.max(0, tilt) * 0.28).toFixed(3)})`);
    // the walkway on top, its snow, and a merlon on every other stone
    const capT = 4;
    fillPath(
      g,
      [
        [x0, y0 - H],
        [x1, y1 - H],
        [x1, y1 - H - capT],
        [x0, y0 - H - capT],
      ],
      shade(S.stone[0], 0.18),
    );
    snowLip(g, [x0, y0 - H - capT], [x1, y1 - H - capT], 2.2);
  }
  pts.forEach(([x, y], k) => {
    if (k % 2) return;
    stones(
      g,
      [
        [x - 3.5, y - H - 4],
        [x + 3.5, y - H - 4],
        [x + 3.5, y - H - 12],
        [x - 3.5, y - H - 12],
      ],
      1,
      shade(S.stone[0], 0.05),
      261 + k,
    );
    snowLip(g, [x - 3.5, y - H - 12], [x + 3.5, y - H - 12], 1.6);
  });
  // a trim band in the tier's colour along the foot
  g.strokeStyle = S.trim;
  g.lineWidth = 2;
  g.beginPath();
  pts.forEach(([x, y], k) => (k ? g.lineTo(x, y - 2) : g.moveTo(x, y - 2)));
  g.stroke();
}

/** A round stone turret with a cone roof in the level's colour. */
function turret(g: G, x: number, y: number, col: string, tier: Tier, spires: boolean): void {
  const S = TIER_STYLE[tier]!;
  const r = 13;
  const h = 46;
  groundShadow(g, x + 3, y, r * 1.3, 5, 0.3);
  const body = g.createLinearGradient(x - r, 0, x + r, 0);
  body.addColorStop(0, shade(S.stone[0], 0.18));
  body.addColorStop(0.45, S.stone[0]);
  body.addColorStop(1, shade(S.stone[1], -0.1));
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(x - r, y - h);
  g.lineTo(x - r, y);
  g.ellipse(x, y, r, r * 0.35, 0, Math.PI, 0, true);
  g.lineTo(x + r, y - h);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(30,36,48,0.35)';
  g.lineWidth = 0.8;
  for (let k = 1; k < 6; k++) {
    g.beginPath();
    g.ellipse(x, y - k * 8, r, r * 0.35, 0, 0, Math.PI);
    g.stroke();
  }
  windowAt(g, x - 3, y - 32, 6, 11, { lit: true, frame: '#3a3f46', arch: true });
  // the crenellated ring and the cone roof
  g.fillStyle = shade(S.stone[0], 0.12);
  g.beginPath();
  g.ellipse(x, y - h, r + 3, (r + 3) * 0.35, 0, 0, TAU);
  g.fill();
  for (let k = 0; k < 5; k++) {
    const mx = x - r - 1 + k * ((r * 2 + 2 - 5) / 4);
    g.fillStyle = shade(S.stone[0], 0.05);
    g.fillRect(mx, y - h - 6, 5, 6);
    g.fillStyle = '#f4f9ff';
    g.fillRect(mx, y - h - 7, 5, 1.6);
  }
  const roof = g.createLinearGradient(x - r, 0, x + r, 0);
  roof.addColorStop(0, shade(col, 0.18));
  roof.addColorStop(0.5, col);
  roof.addColorStop(1, shade(col, -0.38));
  g.fillStyle = roof;
  g.beginPath();
  g.moveTo(x - r - 4, y - h - 6);
  g.lineTo(x, y - h - 34);
  g.lineTo(x + r + 4, y - h - 6);
  g.quadraticCurveTo(x, y - h - 1, x - r - 4, y - h - 6);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(244,249,255,0.92)';
  g.beginPath();
  g.moveTo(x - 5, y - h - 26);
  g.lineTo(x, y - h - 34);
  g.lineTo(x + 3, y - h - 28);
  g.quadraticCurveTo(x - 1, y - h - 24, x - 5, y - h - 26);
  g.fill();
  if (spires) goldSpire(g, x, y - h - 33, 0.8);
  else crystalTip(g, x, y - h - 33, 0.8, tier >= 7);
}

// ------------------------------------------------------------------ crates

/** Supply crates, a barrel and a sack, anchored at their middle foot. */
function cratesSprite(ss: number): SpriteDef {
  return cached(`c|${ss}`, () =>
    makeSprite(
      58,
      44,
      26,
      38,
      (g) => {
        groundShadow(g, 28, 38, 26, 5, 0.3);
        crate(g, 6, 38, 15, '#a0703f');
        crate(g, 9, 23, 11, '#8a5a30');
        barrel(g, 32, 39, 11, 15, '#7a4e2a');
        // a grain sack
        const sg = g.createRadialGradient(42, 32, 1, 44, 34, 9);
        sg.addColorStop(0, '#e8d3a8');
        sg.addColorStop(1, '#a88a5a');
        g.fillStyle = sg;
        g.beginPath();
        g.ellipse(45, 34, 7, 6, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#7a5a34';
        g.fillRect(43.5, 26.5, 3, 2.4);
        g.fillStyle = '#f4f9ff';
        g.beginPath();
        g.ellipse(45, 29.5, 4.6, 1.6, 0, 0, TAU);
        g.fill();
      },
      ss,
    ),
  );
}

// ------------------------------------------------------------------ placing it

/** Piece sizes follow the building: a reference building is 180 wide. */
const unitOf = (base: SpriteDef): number => Math.max(0.72, Math.min(1.12, base.w / 180));

interface Placed {
  sp: SpriteDef;
  /** Foot position in the building's own units (its foot at 0,0) and the piece's own scale. */
  x: number;
  y: number;
  k: number;
}

export interface Pieces {
  back: readonly Placed[];
  front: readonly Placed[];
}
const NONE: Pieces = { back: [], front: [] };
/** Worked-out pieces per building sprite, by sprite name and look level (drawn every frame). */
const placed = new WeakMap<SpriteDef, Map<string, Pieces>>();

/** The pieces of a building's compound at `lvl`, back (before the building) and front (after it). */
export function compoundPieces(base: SpriteDef, spr: string, lvl: number): Pieces {
  if (!hasCompound(spr)) return NONE;
  const look = lookLv(lvl);
  if (look < 2) return NONE;
  let m = placed.get(base);
  if (!m) placed.set(base, (m = new Map()));
  const key = `${spr}|${look}`;
  let out = m.get(key);
  if (!out) m.set(key, (out = placePieces(base, spr, look)));
  return out;
}

function placePieces(base: SpriteDef, spr: string, look: number): Pieces {
  const out = { back: [] as Placed[], front: [] as Placed[] };
  const C = compoundOf(look);
  const tier = buildingTier(look);
  const col = paintOf(base, look);
  const ss = densityOf(base);
  const u = unitOf(base);
  const W = base.w;
  const P = plinthOf(base);
  const R = ringOf(base);
  const tent = TENT_COMPOUND.has(spr) ? spr : null;
  // watchtowers stand just outside the ring, behind its back corners
  if (C.towers) {
    const t = towerSprite(C.tall, col, tier, C.spires, ss);
    const at = [-1, 1].slice(0, C.towers).map((s) => ({
      x: s * R.rx * 0.86,
      y: R.cy - R.ry * (s < 0 ? 0.6 : 0.68),
    }));
    for (const p of at) out.back.push({ sp: t, x: p.x, y: p.y, k: u });
  }
  if (C.fence)
    out.back.push({
      sp: ringSprite(base, C.fence as 1 | 2 | 3, col, tier, C.spires, ss),
      x: 0,
      y: R.cy,
      k: 1,
    });
  // the wings tuck in behind the building's shoulders (the right one further back: depth runs that way)
  if (C.left)
    out.back.push({
      sp: wingSprite(C.left, tent, col, tier, C.spires, ss),
      x: -W * 0.35,
      y: P.cy - P.ry * 1.55,
      k: u,
    });
  if (C.right)
    out.back.push({
      sp: wingSprite(C.right, tent, col, tier, C.spires, ss),
      x: W * 0.3,
      y: P.cy - P.ry * 1.95,
      k: u,
    });
  // back to front, so a nearer piece covers a farther one
  out.back.sort((a, b) => a.y - b.y);
  out.front.push({ sp: cratesSprite(ss), x: -W * 0.31, y: P.cy + P.ry * 0.62, k: u * 0.92 });
  return out;
}

/** Draw a building's compound pieces (`layer`) round its foot at (x, y), drawn at scale `sc`. */
export function drawCompound(
  g: Surface,
  pieces: readonly Placed[],
  x: number,
  y: number,
  sc: number,
  alpha: number,
): void {
  for (const p of pieces) g.sprite(p.sp, x + p.x * sc, y + p.y * sc, p.k * sc, false, alpha);
}

/**
 * The building and its whole compound as one sprite (the building sheet's look cards): `sp` is the
 * building's own look at that level. Painted small (thumbnails only) and cached.
 */
export function compoundSprite(base: SpriteDef, sp: SpriteDef, spr: string, lvl: number): SpriteDef {
  const look = lookLv(lvl);
  if (!hasCompound(spr) || look < 2) return sp;
  return cached(`full|${spr}|${look}|${base.w}`, () => {
    const { back: bk, front: fr } = compoundPieces(base, spr, look);
    let l = -sp.ax;
    let r = sp.w - sp.ax;
    let t = -sp.ay;
    let b = sp.h - sp.ay;
    for (const p of [...bk, ...fr]) {
      l = Math.min(l, p.x - p.sp.ax * p.k);
      r = Math.max(r, p.x + (p.sp.w - p.sp.ax) * p.k);
      t = Math.min(t, p.y - p.sp.ay * p.k);
      b = Math.max(b, p.y + (p.sp.h - p.sp.ay) * p.k);
    }
    const W = r - l;
    const H = b - t;
    return makeSprite(
      W,
      H,
      -l,
      -t,
      (g) => {
        const s = CanvasSurface.wrap(g);
        drawCompound(s, bk, -l, -t, 1, 1);
        s.sprite(sp, -l, -t, 1);
        drawCompound(s, fr, -l, -t, 1, 1);
      },
      1.5,
    );
  });
}
