/**
 * The Training Ground's live scene, drawn over its sprite (painters/town.ts `yard`): a spearman
 * drilling on a straw dummy that rocks back (and sheds straw) under each thrust, crossbowmen loosing bolts that
 * stick in the target, and fire in the two braziers. Everything runs off the frame clock, so the
 * scene needs no state except the "already shed" marks for the one-shot straw bursts.
 *
 * Coordinates are the sprite's own units around the building's foot (b.x, b.y): the caller has
 * already scaled the context round that point, as for the other building extras.
 */
import { TAU, type Surface } from '../ctx';
import { drawTroop, troopKit, type Kit, type Pose } from '../painters/fighters';
import type { BuildingView, FrameInfo } from './views';

/** Where the props stand in the sprite (dx, dy from the foot). Keep in step with the painter. */
export const YARD = {
  spear: { x: -12, y: -14 },
  dummy: { x: 14, y: -14 },
  archers: [
    { x: -52, y: -26, ph: 0 },
    { x: -30, y: -34, ph: 1.3 },
  ],
  target: { x: 60, y: -62, r: 11 },
  braziers: [
    { x: -74, y: -33 },
    { x: 74, y: -33 },
  ],
  /** The figures' scale in sprite units. */
  k: 0.47,
} as const;

/** One spear drill: a thrust over the first second, then a breath. */
export const SPEAR_T = 1.5;
const SPEAR_ATTACK = 1;
/** The thrust lands halfway through the attack (fighters.ts drawInfantry). */
const SPEAR_HIT = SPEAR_ATTACK * 0.5;
/** One crossbow cycle: aim, loose, reload, rest. */
export const BOW_T = 2.6;
const BOW_ATTACK = 1.6;
/** drawCrossbow looses at p = 0.3. */
const BOW_FIRE = BOW_ATTACK * 0.3;
const BOW_FLIGHT = 0.32;
const BOW_LAND = BOW_FIRE + BOW_FLIGHT;
/** The crossbow's aim while loosing, and its muzzle in figure units (fighters.ts). */
const AIM = -0.36;
const MUZZLE = { x: 5 + 20 * Math.cos(AIM), y: -31 + 20 * Math.sin(AIM) };

/** The dummy's lean (radians, + = away from the spearman) `dt` seconds after a thrust. */
export function dummyLean(dt: number): number {
  return dt < 0 ? 0 : 0.34 * Math.exp(-3.4 * dt) * Math.sin(15 * dt);
}

/** Where bolt `n` of archer `a` sticks, as an offset from the target's centre. */
export function boltSpot(n: number, a: number): { x: number; y: number } {
  const h = Math.sin(n * 12.9898 + a * 78.233) * 43758.5453;
  const u = h - Math.floor(h);
  const h2 = Math.sin(n * 39.3468 + a * 11.135) * 24634.6345;
  const v = h2 - Math.floor(h2);
  const r = YARD.target.r * Math.sqrt(u) * 0.9;
  const ang = v * TAU;
  return { x: Math.cos(ang) * r * 0.92, y: Math.sin(ang) * r };
}

/** The armour the Training Ground's soldiers wear by its level: one more tier at 5, 9, 11, 13 and 15. */
export const yardTier = (lvl: number): number =>
  lvl >= 15 ? 5 : lvl >= 13 ? 4 : lvl >= 11 ? 3 : lvl >= 9 ? 2 : lvl >= 5 ? 1 : 0;

const kits = new Map<string, Kit>();
const kitOf = (k: string): Kit => {
  let K = kits.get(k);
  if (!K) {
    K = troopKit(k);
    kits.set(k, K);
  }
  return K;
};
const pose: Pose = { t: 0, p: -1, walk: false, cheer: false, ph: 0 };
/** The last thrust / bolt that already threw straw, per yard. */
const shed = new WeakMap<BuildingView, { hit: number; bolt: number[] }>();

function shadow(g: Surface, x: number, y: number, rx: number): void {
  g.fillStyle = 'rgba(40,30,20,0.28)';
  g.beginPath();
  g.ellipse(x, y + 1, rx, rx * 0.32, 0, 0, TAU);
  g.fill();
}

/**
 * A drilling soldier of troop type `k` at (x, y), `YARD.k` big: `p` is the attack progress (-1 =
 * idle), `dir` -1 faces left, `walk` marches, `cheer` jumps. The War Camp (camp.ts) uses it too.
 */
export function troopFigure(
  g: Surface,
  k: string,
  tier: number,
  x: number,
  y: number,
  t: number,
  p: number,
  ph: number,
  dir = 1,
  walk = false,
  cheer = false,
): void {
  shadow(g, x, y, 8 * (YARD.k / 0.58) * 1.3);
  g.save();
  g.translate(x, y);
  g.scale(YARD.k * dir, YARD.k);
  pose.t = t;
  pose.p = p;
  pose.ph = ph;
  pose.walk = walk;
  pose.cheer = cheer;
  drawTroop(g, k, kitOf(k), tier, pose);
  g.restore();
}

/** The straw dummy on its post: `lean` rocks it round its foot. */
function dummy(g: Surface, x: number, y: number, lean: number, frozen: boolean): void {
  shadow(g, x, y, 8);
  // the cross-foot stays put
  g.strokeStyle = '#4e3422';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 7, y + 0.5);
  g.lineTo(x + 7, y - 0.5);
  g.moveTo(x - 3, y - 2);
  g.lineTo(x + 3, y + 2);
  g.stroke();
  g.save();
  g.translate(x, y - 1);
  g.rotate(lean);
  // the post
  g.fillStyle = '#6e4a2c';
  g.fillRect(-1.3, -35, 2.6, 35);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.fillRect(-1.3, -35, 0.9, 35);
  // arms: a bar with straw tufts
  g.strokeStyle = '#5a3c26';
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(-10, -25);
  g.lineTo(10, -25.6);
  g.stroke();
  g.fillStyle = '#e2c26e';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 10, -27.5);
    g.lineTo(s * 14.5, -26.5);
    g.lineTo(s * 13.5, -24);
    g.lineTo(s * 14.8, -22.8);
    g.lineTo(s * 10, -23.2);
    g.closePath();
    g.fill();
  }
  // the straw body, bound with rope
  const sg = g.createLinearGradient(-7, 0, 7, 0);
  sg.addColorStop(0, '#f4dc94');
  sg.addColorStop(1, '#b38a3c');
  g.fillStyle = sg;
  g.beginPath();
  g.ellipse(0, -18, 6.6, 9.6, 0, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(150,104,40,0.55)';
  g.lineWidth = 0.6;
  for (const dx of [-3.4, -1, 1.6, 3.8]) {
    g.beginPath();
    g.moveTo(dx, -26);
    g.lineTo(dx * 1.1, -10);
    g.stroke();
  }
  g.strokeStyle = '#7a4a26';
  g.lineWidth = 1.2;
  for (const yy of [-22.5, -12.5]) {
    g.beginPath();
    g.ellipse(0, yy, 6, 1.4, 0, 0, Math.PI);
    g.stroke();
  }
  // a painted bullseye on the chest
  g.fillStyle = '#f6f1e4';
  g.beginPath();
  g.arc(1.2, -17.5, 3.2, 0, TAU);
  g.fill();
  g.fillStyle = '#d8382c';
  g.beginPath();
  g.arc(1.2, -17.5, 2, 0, TAU);
  g.fill();
  // the sack head under a dented pot helmet
  g.fillStyle = '#dcc48e';
  g.beginPath();
  g.arc(0, -32, 4.8, 0, TAU);
  g.fill();
  g.fillStyle = '#7a4a26';
  g.fillRect(-4.2, -29.2, 8.4, 1);
  g.fillStyle = '#2a2d36';
  g.fillRect(0.6, -33.2, 1.4, 1.4);
  g.fillRect(2.8, -33.2, 1.4, 1.4);
  const hg = g.createLinearGradient(-6, -40, 6, -34);
  hg.addColorStop(0, '#c4ccd6');
  hg.addColorStop(1, '#5e6670');
  g.fillStyle = hg;
  g.beginPath();
  g.ellipse(0, -34.6, 5.8, 4.4, 0, Math.PI, 0);
  g.fill();
  g.fillRect(-6.6, -35, 13.2, 1.2);
  if (frozen) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(0, -38.6, 4.6, 1.6, 0, 0, TAU);
    g.ellipse(9, -27.6, 3, 1, 0, 0, TAU);
    g.ellipse(-9, -27.2, 3, 1, 0, 0, TAU);
    g.fill();
  }
  g.restore();
}

/** A crossbow bolt, nose at (x, y), pointing along `a`; `len` lets a stuck one sink in. */
function bolt(g: Surface, x: number, y: number, a: number, len: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const tx = x - c * len;
  const ty = y - s * len;
  g.strokeStyle = '#5a3c26';
  g.lineWidth = 1.1;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(tx, ty);
  g.stroke();
  // fletching: two little red vanes at the tail
  g.fillStyle = '#e2483a';
  g.beginPath();
  g.moveTo(tx + c * 2.6, ty + s * 2.6);
  g.lineTo(tx - c * 0.6 - s * 1.9, ty - s * 0.6 + c * 1.9);
  g.lineTo(tx, ty);
  g.lineTo(tx - c * 0.6 + s * 1.9, ty - s * 0.6 - c * 1.9);
  g.closePath();
  g.fill();
}

/** Brazier fire: a soft glow, three licking tongues and a white-hot core. */
function brazierFire(g: Surface, x: number, y: number, t: number): void {
  const fl = 1 + 0.12 * Math.sin(t * 17 + x) + 0.08 * Math.sin(t * 29 + y);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const gr = g.createRadialGradient(x, y - 4, 0, x, y - 4, 15 * fl);
  gr.addColorStop(0, 'rgba(255,220,150,0.75)');
  gr.addColorStop(0.5, 'rgba(255,130,50,0.32)');
  gr.addColorStop(1, 'rgba(255,90,30,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y - 4, 15 * fl, 0, TAU);
  g.fill();
  for (let k = 0; k < 3; k++) {
    const ph = t * (6 + k * 1.7) + k * 2.1 + x;
    const ox = (k - 1) * 3.2;
    const h = (9 + 3.5 * Math.sin(ph)) * (k === 1 ? 1.35 : 1);
    g.fillStyle = k === 1 ? 'rgba(255,200,90,0.8)' : 'rgba(255,120,40,0.7)';
    g.beginPath();
    g.moveTo(x + ox - 3.4, y);
    g.quadraticCurveTo(x + ox + Math.sin(ph * 1.4) * 2.2, y - h * 1.6, x + ox + 3.4, y);
    g.closePath();
    g.fill();
  }
  g.fillStyle = 'rgba(255,248,220,0.95)';
  g.beginPath();
  g.moveTo(x - 2, y);
  g.quadraticCurveTo(x, y - 8 * fl, x + 2, y);
  g.closePath();
  g.fill();
  g.restore();
}

export function drawYardExtras(g: Surface, b: BuildingView, f: FrameInfo, sc: number): void {
  const X = b.x;
  const Y = b.y;
  const T = YARD.target;
  const archers = b.lvl >= 5 ? 2 : 1;
  const tier = yardTier(b.lvl);
  g.save();
  g.globalAlpha *= b.fade;
  if (b.frozen) {
    // a cold yard: the dummy stands still under snow, two old bolts in the target
    for (let n = 0; n < 2; n++) {
      const s = boltSpot(n, 0);
      bolt(g, X + T.x + s.x, Y + T.y + s.y, -0.12, 7);
    }
    dummy(g, X + YARD.dummy.x, Y + YARD.dummy.y, 0, true);
    g.restore();
    return;
  }
  const t = f.time;
  let mark = shed.get(b);
  if (!mark) {
    mark = { hit: -1, bolt: [-1, -1] };
    shed.set(b, mark);
  }

  // bolts already in the target: the last three each archer loosed
  for (let a = 0; a < archers; a++) {
    const A = YARD.archers[a]!;
    const c = Math.floor((t + A.ph) / BOW_T);
    const u = t + A.ph - c * BOW_T;
    const last = u >= BOW_LAND ? c : c - 1;
    for (let n = last; n > last - 3; n--) {
      const s = boltSpot(n, a);
      bolt(g, X + T.x + s.x, Y + T.y + s.y, -0.12 + s.y * 0.01, 7);
    }
    if (u >= BOW_LAND && mark.bolt[a] !== c) {
      mark.bolt[a] = c;
      const s = boltSpot(c, a);
      f.fx?.chips(X + (T.x + s.x) * sc, Y + (T.y + s.y) * sc, '#e8c860', 3);
    }
  }

  // the crossbowmen, back row first
  for (let a = archers - 1; a >= 0; a--) {
    const A = YARD.archers[a]!;
    const u = (((t + A.ph) % BOW_T) + BOW_T) % BOW_T;
    troopFigure(g, 'bow', tier, X + A.x, Y + A.y, t, u < BOW_ATTACK ? u / BOW_ATTACK : -1, A.ph);
  }

  // the spearman and the dummy he drills on
  const su = ((t % SPEAR_T) + SPEAR_T) % SPEAR_T;
  const sc0 = Math.floor(t / SPEAR_T);
  const since = su >= SPEAR_HIT ? su - SPEAR_HIT : su + SPEAR_T - SPEAR_HIT;
  troopFigure(
    g,
    'shield',
    tier,
    X + YARD.spear.x,
    Y + YARD.spear.y,
    t,
    su < SPEAR_ATTACK ? su / SPEAR_ATTACK : -1,
    0.7,
  );
  dummy(g, X + YARD.dummy.x, Y + YARD.dummy.y, dummyLean(since), false);
  if (su >= SPEAR_HIT && mark.hit !== sc0) {
    mark.hit = sc0;
    f.fx?.chips(X + (YARD.dummy.x - 4) * sc, Y + (YARD.dummy.y - 16) * sc, '#e8c860', 5);
  }

  // bolts in flight, over everyone
  for (let a = 0; a < archers; a++) {
    const A = YARD.archers[a]!;
    const c = Math.floor((t + A.ph) / BOW_T);
    const u = t + A.ph - c * BOW_T;
    if (u < BOW_FIRE || u >= BOW_LAND) continue;
    const q = (u - BOW_FIRE) / BOW_FLIGHT;
    const mx = X + A.x + MUZZLE.x * YARD.k;
    const my = Y + A.y + MUZZLE.y * YARD.k;
    const s = boltSpot(c, a);
    const hx = X + T.x + s.x;
    const hy = Y + T.y + s.y;
    const lift = 9;
    const x = mx + (hx - mx) * q;
    const y = my + (hy - my) * q - Math.sin(q * Math.PI) * lift;
    const ang = Math.atan2(hy - my - Math.cos(q * Math.PI) * Math.PI * lift, hx - mx);
    bolt(g, x, y, ang, 9);
  }

  // fire in the braziers, and now and then a spark
  for (const B of YARD.braziers) {
    brazierFire(g, X + B.x, Y + B.y, t);
    if (f.fx && f.rand() < 0.02) f.fx.embers(X + B.x * sc, Y + (B.y - 4) * sc, 1, 50);
  }
  g.restore();
}

/** The braziers' world positions, for the night lights. */
export function yardLights(
  b: { x: number; y: number },
  sc: number,
  push: (x: number, y: number) => void,
): void {
  for (const B of YARD.braziers) push(b.x + B.x * sc, b.y + B.y * sc);
}
