/**
 * Per-frame systems, ported from the prototype's update() in the same order. Each function takes
 * the City and dt (seconds of game time after hit-stop scaling).
 */
import { CITY, GAME_DATA, dataText, t as tr } from '@thawline/content';
import {
  DRILL_COAL_INDEX,
  H,
  HX,
  HY,
  N,
  TAU,
  W,
  carryCap,
  cellAt,
  clamp,
  D2,
  addShards,
  bannerHero,
  deepMelted,
  grantHero as armyGrantHero,
  formula,
  gatherMul,
  hopeStep,
  hopeTarget,
  lerp,
  meatPerSec,
  prodMul,
  productionRates,
  secondsPerFuel,
  stormDurationSec,
  stormReward,
  thawStep,
  type HeroId,
  neverFreezes,
  FURNACE_BUILDER_LVLS,
  buildersMax,
} from '@thawline/shared';
import { chiefMul, leaderMul, updArmy } from './army';
import { isColossus, scoreColossus, targets, updColossus } from './colossus';
import { updRaids } from './pvp';
import { updWorld, worldPerks } from './world';
import { questAvailable, type City } from './city';
import { buildingTier, lookStep, pieceKeyAt } from './tier';
import type { Chest, Coal, Den, EnemyKind, Item, Target, Tree, Worker } from './types';

const rand = (c: City, a: number, b: number) => a + c.rand() * (b - a);
const irand = (c: City, a: number, b: number) => Math.floor(a + c.rand() * (b - a + 1));

// ====================================================================== top-level
export function updateCity(c: City, dt: number): void {
  c.time += dt;
  c.day = (c.day + dt / CITY.dayLengthSec) % 1;
  c.shake = Math.max(0, c.shake - dt * 2.2);
  c.flash = Math.max(0, c.flash - dt * 2);
  c.fullT -= dt;
  c.hintT -= dt;
  for (const k of ['flare', 'over', 'ult'] as const) if (c.cds[k] > 0) c.cds[k] = Math.max(0, c.cds[k] - dt);
  updPlayer(c, dt);
  updGather(c, dt);
  updFire(c, dt);
  updEconomy(c, dt);
  updHeat(c, dt);
  updThaw(c, dt);
  updReveal(c, dt);
  updIces(c, dt);
  updTrees(c, dt);
  updWorkers(c, dt);
  updHeroPower(c, dt);
  updTowers(c, dt);
  updBolts(c, dt);
  updEnemies(c, dt);
  updStorm(c, dt);
  updColossus(c, dt, true, hurtPlayer);
  updQuests(c, dt);
  updBuilds(c);
  updArmy(c, dt);
  updWorld(c, dt);
  updRaids(c, dt);
  updHope(c, dt);
  for (const id in c.B) {
    const b = c.B[id]!;
    if (b.anim > 0) b.anim = Math.max(0, b.anim - dt * 2);
  }
}

/** While a modal is open the prototype keeps the heat/thaw and timers running at half speed. */
export function updatePaused(c: City, dt: number): void {
  c.time += dt * 0.5;
  updHeat(c, dt);
  updThaw(c, dt);
  updBuilds(c);
  updArmy(c, dt);
  updWorld(c, dt);
  updColossus(c, dt, false, hurtPlayer);
}

// ====================================================================== player
function updPlayer(c: City, dt: number): void {
  const P = c.P;
  const PC = CITY.player;
  P.hit = Math.max(0, P.hit - dt * 3);
  if (P.down > 0) {
    P.down -= dt;
    if (P.down <= 0) {
      P.x = HX + rand(c, -30, 30);
      P.y = HY + 140;
      P.hp = P.maxhp * PC.respawnHpFrac;
      c.carry.length = 0;
      c.fx.fx.puff(P.x, P.y - 20, 14);
    }
    return;
  }
  let ix = c.input.ix;
  let iy = c.input.iy;
  const l = Math.hypot(ix, iy);
  if (l > 1) {
    ix /= l;
    iy /= l;
  }
  const w = c.isWarm(P.x, P.y);
  const spd =
    PC.speed *
    (c.starter ? PC.starterSpeedMul : 1) *
    (c.hero === 'nika' ? PC.nikaSpeedMul : 1) *
    (w ? 1 : PC.coldSpeedMul);
  P.vx = lerp(P.vx, ix * spd, Math.min(1, dt * 12));
  P.vy = lerp(P.vy, iy * spd, Math.min(1, dt * 12));
  P.x += P.vx * dt;
  P.y += P.vy * dt;
  c.resolveCircle(P, PC.radius);
  const sp = Math.hypot(P.vx, P.vy);
  P.moving = sp > 24;
  if (P.moving) {
    P.walk += dt * sp * 0.055;
    if (Math.abs(P.vx) > 10) P.flip = P.vx < 0;
    P.up = P.vy < -40 && Math.abs(P.vy) > Math.abs(P.vx) * 0.8;
    P.stepT -= dt;
    if (P.stepT <= 0) {
      P.stepT = 0.13;
      c.fx.fx.particle({
        k: w ? 'dust' : 'snowkick',
        x: P.x + rand(c, -5, 5),
        y: P.y,
        vx: rand(c, -15, 15),
        vy: rand(c, -16, -4),
        l: 0.6,
        m: 0.6,
        s: rand(c, 2.5, 4.5),
      });
      P.foot = !P.foot;
      const nx = -P.vy / sp;
      const ny = P.vx / sp;
      c.fx.fx.footprint(
        P.x + nx * (P.foot ? 4 : -4),
        P.y + ny * (P.foot ? 4 : -4),
        Math.atan2(P.vy, P.vx),
        !w,
      );
    }
  }
  P.lagX = lerp(P.lagX, clamp(-P.vx * 0.03, -8, 8), Math.min(1, dt * 6));
  if (w && P.hp < P.maxhp) P.hp = Math.min(P.maxhp, P.hp + PC.warmRegenPerSec * dt);
  if (!w && c.bliz.state === 'storm') {
    P.hp -= PC.stormColdDps * dt;
    if (P.hp <= 0) hurtPlayer(c, 0);
  }
}

export function hurtPlayer(c: City, d: number): void {
  const P = c.P;
  if (P.down > 0) return;
  P.hp -= d;
  if (d > 0) {
    P.hit = 1;
    c.shake = Math.min(1, c.shake + 0.22);
    c.fx.float(P.x, P.y - 70, '-' + d, '#ff8fa0');
    c.fx.sfx('hurt');
  }
  if (P.hp <= 0) {
    P.hp = 0;
    P.down = CITY.player.downSec;
    c.fx.banner(tr('sim.banner.collapsed'), tr('sim.banner.collapsedSub'), 'ice');
    c.fx.fx.puff(P.x, P.y - 20, 20);
  }
}

function nearestTree(c: City, x: number, y: number, r: number): Tree | null {
  let best: Tree | null = null;
  let bd = r * r;
  for (const t of c.trees) {
    if (!c.treeReady(t)) continue;
    const d = D2(x, y, t.x, t.y);
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  return best;
}
function nearestCoal(c: City, x: number, y: number, r: number): Coal | null {
  let best: Coal | null = null;
  let bd = r * r;
  for (const o of c.coals) {
    if (!c.coalReady(o)) continue;
    const d = D2(x, y, o.x, o.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

function updGather(c: City, dt: number): void {
  const P = c.P;
  const G = CITY.gather;
  if (P.down > 0) {
    P.act = null;
    return;
  }
  const mul = gatherMul(c.res.axes, c.hero === 'bram', c.army.skin === 'pine');
  const inp = Math.abs(P.vx) + Math.abs(P.vy) > G.inputCancelSpeed;
  const a = P.act;
  if (a) {
    const o = a.tgt;
    const valid = a.type === 'tree' ? c.treeReady(o as Tree) : c.coalReady(o as Coal);
    if ((!a.hit && (inp || !valid)) || D2(P.x, P.y, o.x, o.y) > G.breakReach * G.breakReach) P.act = null;
    else {
      const p0 = a.t / a.dur;
      a.t += dt;
      const p = a.t / a.dur;
      P.flip = o.x < P.x;
      if (p0 < G.whooshAt && p >= G.whooshAt) c.fx.sfx('whoosh');
      if (!a.hit && p >= G.impactAt) {
        a.hit = true;
        impactGather(c, a.type, o, null);
      }
      if (a.t >= a.dur) P.act = null;
    }
  }
  if (!P.act && !inp) {
    const room = c.carry.length + c.pendingIn < c.cap;
    const t = nearestTree(c, P.x, P.y, G.treeReach);
    const k = t ? null : nearestCoal(c, P.x, P.y, G.coalReach);
    if ((t || k) && room)
      P.act = {
        type: t ? 'tree' : 'coal',
        tgt: (t ?? k)!,
        t: 0,
        dur: (t ? G.treeDurSec : G.coalDurSec) / mul,
        hit: false,
      };
    else if ((t || k) && !room && c.fullT <= 0) {
      c.fullT = 2.2;
      c.fx.float(P.x, P.y - 96, tr('sim.float.packFull'), '#ffcf9f');
      c.fx.packFull();
    }
  }
  for (const ch of c.chests)
    if (ch.found && !ch.opened && D2(ch.x, ch.y, P.x, P.y) < CITY.chests.openReach ** 2) openChest(c, ch);
  const z = c.feedZone();
  if (Math.abs(P.x - z.x) < z.w / 2 && Math.abs(P.y - z.y) < z.h / 2) {
    P.feedT -= dt;
    if (P.feedT <= 0 && c.carry.length) {
      P.feedT = CITY.feedZone.intervalSec;
      const it = c.carry.pop()!;
      const bp = c.backPos();
      c.fx.fx.fly(it, bp.x, bp.y, HX + rand(c, -12, 12), HY - 58, {
        h: 70,
        dur: 0.38,
        done: () => deliver(c, it, true),
      });
    }
  }
  let plot = null;
  for (const b of c.plots) {
    if (b.built || b.build || !c.plotUnlocked(b) || !c.plotLand(b)) continue;
    const r = c.plotRect(b);
    if (Math.abs(P.x - r.x) < r.w / 2 && Math.abs(P.y - r.y) < r.h / 2) {
      plot = b;
      break;
    }
  }
  if (plot && plot.cost) {
    P.payT -= dt;
    if (P.payT <= 0) {
      P.payT = 0.06;
      const nw = plot.cost.w - plot.pw;
      const nc = plot.cost.c - plot.pc;
      if (nw > 0 && c.wood >= 1) {
        const st = Math.min(nw, Math.floor(c.wood), Math.max(2, Math.ceil(plot.cost.w / 16)));
        c.wood -= st;
        plot.pw += st;
        c.fx.fx.fly('wood', P.x, P.y - 60, plot.x + rand(c, -14, 14), plot.y - 30, { h: 50, dur: 0.35 });
        c.fx.sfx('coin');
      } else if (nc > 0 && c.coal >= 1) {
        const st = Math.min(nc, Math.floor(c.coal), Math.max(2, Math.ceil(plot.cost.c / 16)));
        c.coal -= st;
        plot.pc += st;
        c.fx.fx.fly('coal', P.x, P.y - 60, plot.x + rand(c, -14, 14), plot.y - 30, { h: 50, dur: 0.35 });
        c.fx.sfx('coin');
      } else if (nw <= 0 && nc <= 0) {
        startFirst(c, plot);
        c.onAction?.({ t: 'build', slot: plot.id });
      } else if (c.hintT <= 0) {
        c.hintT = 2;
        c.fx.float(
          P.x,
          P.y - 96,
          tr('sim.float.need', { w: Math.max(0, nw), c: Math.max(0, nc) }),
          '#ffcf9f',
        );
      }
    }
  }
}

/**
 * Gameplay half of a chop/mine strike (prototype `impactGather`). Visual particles are emitted by
 * the renderer from the `onImpact` hook so the sim stays presentation-free.
 */
export function impactGather(c: City, type: 'tree' | 'coal', o: Tree | Coal, who: Worker | null): void {
  const ax = who ? who.x : c.P.x;
  const dir = o.x >= ax ? 1 : -1;
  const isT = type === 'tree';
  const ix = o.x - dir * 6;
  const iy = o.y - (isT ? 15 : 16);
  const me = !who;
  const nr = c.near(o.x, o.y);
  c.onImpact?.(type, o, me, dir, nr, who ? who.y : c.P.y, ax);
  if (me) {
    c.hitStop = Math.max(c.hitStop, CITY.gather.hitStopSec);
    c.shake = Math.min(1, c.shake + 0.06);
  }
  c.log?.gathered(type, o.i, me);
  // Count the Chief's chop/mine at the strike, when it is reported to the server (the prototype
  // counted when the log landed in the pack; a sync landing mid-flight then counted it twice).
  if (me) {
    if (isT) c.st.wood++;
    else c.st.mined++;
  }
  if (isT) {
    const t = o as Tree;
    t.logs--;
    t.sv += dir * (me ? 0.75 : 0.5);
    t.notch = CITY.gather.logsPerTree - t.logs;
    t.notchDir = -dir;
    if (nr) c.fx.sfx('chop');
    if (t.logs <= 0) {
      t.stumpT = c.pacing.treeRegrowSec;
      t.fallT = CITY.gather.treeFallSec;
      t.fallDir = dir;
      t.landed = false;
      if (nr) c.fx.sfx('creak');
      c.rebuildSolids();
    }
  } else {
    const k = o as Coal;
    k.coal--;
    k.shake = 1;
    if (nr) c.fx.sfx('mine');
    if (k.coal <= 0) k.regen = k.rich ? CITY.gather.richCoalRegenSec : CITY.gather.coalRegenSec;
  }
  if (me) {
    c.pendingIn++;
    const it: Item = isT ? 'wood' : 'coal';
    c.fx.fx.fly(it, ix, iy - 8, 0, 0, {
      toP: true,
      h: 52,
      dur: 0.42,
      done: () => {
        c.pendingIn--;
        c.carry.push(it);
      },
    });
  } else who!.carry.push(isT ? 'wood' : 'coal');
}

function deliver(c: City, it: Item, byPlayer: boolean): void {
  c.log?.delivered(it);
  if (byPlayer || c.rand() < 0.35) c.fx.flyIcon(it, HX, HY - 70);
  if (it === 'coal') {
    c.coal += CITY.gather.coalPerLump;
    c.st.fed++;
    c.fx.fx.embers(HX, HY - 60, 3, 90);
  } else c.wood++;
  if (byPlayer) c.fx.sfx(it === 'coal' ? 'feed' : 'wood');
}

function openChest(c: City, ch: Chest): void {
  ch.opened = true;
  c.st.chests++;
  if (c.serverAuth) {
    // loot is rolled by the server; the net layer shows it when the harvest report is answered
    c.log?.chestOpened(ch.i);
    c.fx.fx.sparkle(ch.x, ch.y - 20, 22, '#bfefff');
    c.fx.sfx('chest');
    c.rebuildSolids();
    return;
  }
  const CH = CITY.chests;
  let txt: string;
  if (ch.big) {
    const g = irand(c, CH.big.gems[0], CH.big.gems[1]);
    c.grant({ g, t: CH.big.tomes, s5: CH.big.s5 });
    addShards(c.army, bannerHero(c.now(), c.pacing.bannerRotationSec), CH.big.bannerShards);
    txt = tr('sim.float.chestBig', { g, t: CH.big.tomes });
  } else {
    const g = irand(c, CH.small.gems[0], CH.small.gems[1]);
    const w = irand(c, CH.small.wood[0], CH.small.wood[1]);
    const t = irand(c, CH.small.tomes[0], CH.small.tomes[1]);
    c.grant({ g, w, t });
    if (c.rand() < CH.small.s5Chance) c.sp5++;
    txt = tr('sim.float.chestSmall', { g, w, t });
  }
  c.fx.fx.sparkle(ch.x, ch.y - 20, 22, '#bfefff');
  c.fx.float(ch.x, ch.y - 60, txt, '#bfefff', true);
  c.fx.sfx('chest');
  for (let k = 0; k < 6; k++) c.fx.flyIcon('gem', ch.x, ch.y - 30, k * 60);
  for (let k = 0; k < 3; k++) c.fx.flyIcon('wood', ch.x, ch.y - 30, 200 + k * 60);
  c.rebuildSolids();
}

// ====================================================================== combat
function updFire(c: City, dt: number): void {
  const P = c.P;
  P.fireCD -= dt;
  if (P.down > 0 || P.fireCD > 0) return;
  let best: Target | null = null;
  let bd = Infinity;
  for (const e of targets(c)) {
    if (e.dead) continue;
    const r = isColossus(e) ? 220 : 160;
    const d = D2(P.x, P.y, e.x, e.y);
    if (d < r * r && d < bd) {
      bd = d;
      best = e;
    }
  }
  if (best) {
    P.fireCD = 0.5;
    c.bolts.push({
      x: P.x + (P.flip ? -12 : 12),
      y: P.y - 46,
      tgt: best,
      dmg: 1 + c.res.torch,
      col: '255,170,80',
      spd: 540,
      l: 1.4,
    });
    c.fx.sfx('fire');
  }
}

function updHeroPower(c: City, dt: number): void {
  const P = c.P;
  P.cast = Math.max(0, P.cast - dt * 3.5);
  if (c.seraAura > 0) {
    c.seraAura -= dt;
    if (c.rand() < dt * 20) c.fx.fx.embers(P.x + rand(c, -40, 40), P.y - rand(c, 0, 30), 1, 40);
  }
  if (P.down > 0) return;
  P.fireCD -= dt;
  if (P.fireCD > 0) return;
  const hd = c.hero ? GAME_DATA.heroes[c.hero as keyof typeof GAME_DATA.heroes] : null;
  const T = CITY.torch;
  let best: Target | null = null;
  let bd = Infinity;
  for (const e of targets(c)) {
    if (e.dead) continue;
    const r = T.range + (isColossus(e) ? T.colossusBonusRange : 0);
    const dd = D2(P.x, P.y, e.x, e.y);
    if (dd < r * r && dd < bd) {
      bd = dd;
      best = e;
    }
  }
  if (!best) {
    P.fireCD = 0.15;
    return;
  }
  const h = hd as { rate?: number; dmg?: number; proj?: string } | null;
  P.fireCD = h?.rate != null ? Math.min(T.maxCd, h.rate + 0.1) : T.noHeroCd;
  P.cast = 1;
  if (!P.act && !P.moving) P.flip = best.x < P.x;
  const dir = P.flip ? -1 : 1;
  c.bolts.push({
    x: P.x + dir * 13,
    y: P.y - 50,
    tgt: best,
    dmg: (T.baseDmg + c.res.torch + (h?.dmg ? h.dmg * leaderMul(c) * T.heroDmgFrac : 0)) * chiefMul(c),
    col: h?.proj ? hexToRgb(h.proj) : '255,170,90',
    spd: T.boltSpeed,
    l: 1.4,
  });
  c.fx.fx.embers(P.x + dir * 13, P.y - 50, 4, 90);
}

const hexToRgb = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

function updTowers(c: City, dt: number): void {
  const TW = CITY.towers;
  for (const b of c.towers()) {
    if (!b.built) continue;
    b.cd -= dt;
    if (b.cd > 0) continue;
    const rng = TW.rangeBase + TW.rangePerLvl * b.lvl;
    let best: Target | null = null;
    let bd = rng * rng;
    for (const e of targets(c)) {
      if (e.dead) continue;
      const d = D2(b.x, b.y, e.x, e.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (best) {
      b.cd = Math.max(TW.cdMin, TW.cdBase - TW.cdPerLvl * b.lvl);
      c.bolts.push({
        x: b.x,
        y: b.y - TW.topY,
        tgt: best,
        dmg: TW.dmgBase + b.lvl + c.res.arrows,
        col: '255,140,60',
        spd: 600,
        l: 1.6,
      });
    } else b.cd = 0.2;
  }
}

function updBolts(c: City, dt: number): void {
  for (let i = c.bolts.length - 1; i >= 0; i--) {
    const o = c.bolts[i]!;
    o.l -= dt;
    const t = o.tgt;
    if (!t || t.dead || o.l <= 0) {
      c.bolts.splice(i, 1);
      continue;
    }
    const col = isColossus(t);
    const ty = t.y - (col ? 120 : 14);
    const dx = t.x - o.x;
    const dy = ty - o.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < (col ? 40 : 14)) {
      hitEnemy(c, t, o.dmg, o.x, o.y, o.who);
      c.bolts.splice(i, 1);
      continue;
    }
    o.x += (dx / d) * o.spd * dt;
    o.y += (dy / d) * o.spd * dt;
    if (c.rand() < 0.7)
      c.fx.fx.particle({
        k: 'glow',
        x: o.x,
        y: o.y,
        vx: rand(c, -10, 10),
        vy: rand(c, -10, 10),
        l: 0.25,
        m: 0.25,
        s: 2.6,
        c: o.col,
      });
  }
}

export function hitEnemy(c: City, e: Target, d: number, sx: number, sy: number, who?: 'ally'): void {
  if (e.dead) return;
  if (isColossus(e)) {
    scoreColossus(c, d, who);
    return;
  }
  e.hp -= d;
  e.hit = 1;
  const dx = e.x - sx;
  const dy = e.y - sy;
  const l = Math.hypot(dx, dy) || 1;
  const kb = e.kind === 'wraith' ? 50 : 150;
  e.kbx += (dx / l) * kb;
  e.kby += (dy / l) * kb;
  c.fx.fx.sparkle(e.x, e.y - 14, 4, '#ffd6a8');
  if (c.near(e.x, e.y)) c.fx.sfx('hit');
  if (e.hp <= 0) {
    e.dead = true;
    c.fx.fx.corpse(e);
    c.hitStop = 0.05;
    c.fx.fx.puff(e.x, e.y - 10, e.kind === 'wraith' ? 18 : 10, e.kind === 'wraith' ? '#cfeeff' : '#eef6ff');
    c.fx.fx.shards(e.x, e.y - 10, e.kind === 'wraith' ? 10 : 4);
    c.st.kills++;
    c.log?.killed(e.kind);
    if (e.raid) c.bliz.kills++;
    const K = CITY.kills;
    if (e.kind === 'wolf') {
      c.addRes(0, 0, 0, K.wolfMeat);
      c.fx.float(e.x, e.y - 40, tr('sim.float.meat', { n: K.wolfMeat }), '#ffb39a');
      c.fx.flyIcon('meat', e.x, e.y - 20);
    }
    if (!c.serverAuth && c.rand() < (e.kind === 'wraith' ? K.wraithGemChance : K.gemChance)) {
      const g = e.kind === 'wraith' ? K.wraithGems : K.gems;
      c.addRes(0, 0, g, 0);
      c.fx.float(e.x, e.y - 58, tr('sim.float.gems', { n: g }), '#bfefff');
    }
  }
}

export function spawnWolf(c: City, d: Den): void {
  const a = rand(c, 0, TAU);
  const D = CITY.dens;
  c.enemies.push({
    born: 0.6,
    x: d.x + Math.cos(a) * 70,
    y: d.y + 40 + Math.sin(a) * 40,
    kind: 'wolf',
    raid: false,
    hp: D.wolfHp,
    maxhp: D.wolfHp,
    spd: D.wolfSpeed,
    den: d,
    wx: d.x,
    wy: d.y,
    t: rand(c, 0, 2),
    hit: 0,
    kbx: 0,
    kby: 0,
    ph: rand(c, 0, 9),
    stun: 0,
    dead: false,
    flip: false,
    atk: 0,
    lunge: 0,
    moving: false,
  });
}

function spawnRaid(c: City, kind: EnemyKind): void {
  const B = CITY.blizzard;
  const a = rand(c, 0, TAU);
  const L = c.bliz.level;
  const x = clamp(HX + Math.cos(a) * rand(c, B.spawnRadiusX[0], B.spawnRadiusX[1]), 30, W - 30);
  const y = clamp(HY + Math.sin(a) * rand(c, B.spawnRadiusY[0], B.spawnRadiusY[1]), 30, H - 30);
  const wr = kind === 'wraith';
  const def = wr ? B.raidWraith : B.raidWolf;
  const hp = def.hpBase + def.hpPerLvl * L;
  c.enemies.push({
    born: 0.6,
    x,
    y,
    kind,
    raid: true,
    hp,
    maxhp: hp,
    spd: def.speed,
    den: null,
    wx: 0,
    wy: 0,
    t: 0,
    hit: 0,
    kbx: 0,
    kby: 0,
    ph: rand(c, 0, 9),
    stun: 0,
    dead: false,
    flip: false,
    atk: 0,
    lunge: 0,
    moving: false,
  });
}

function updEnemies(c: City, dt: number): void {
  const fs = c.solids.find((s) => s.id === 'furnace');
  const storm = c.bliz.state === 'storm';
  const P = c.P;
  const D = CITY.dens;
  const BZ = CITY.blizzard;
  for (const d of c.dens) {
    d.spawnT -= dt;
    if (d.spawnT <= 0) {
      d.spawnT = rand(c, D.spawnEverySec[0], D.spawnEverySec[1]);
      const mine = c.enemies.filter((e) => e.den === d && !e.dead).length;
      if (mine < D.maxPerDen && !c.isWarm(d.x, d.y)) spawnWolf(c, d);
    }
  }
  const pCold = !c.isWarm(P.x, P.y) && P.down <= 0;
  for (const e of c.enemies) {
    if (e.dead) continue;
    e.ph += dt;
    e.hit = Math.max(0, e.hit - dt * 4);
    if (e.born > 0) e.born = Math.max(0, e.born - dt);
    e.lunge = Math.max(0, e.lunge - dt * 4);
    if (e.kind === 'wraith' && c.rand() < dt * 14)
      c.fx.fx.particle({
        k: 'mist',
        x: e.x + rand(c, -12, 12),
        y: e.y - rand(c, 4, 30),
        vx: rand(c, -8, 8),
        vy: rand(c, -10, 4),
        l: 0.8,
        m: 0.8,
        s: rand(c, 4, 8),
      });
    if (e.kbx || e.kby) {
      e.x += e.kbx * dt;
      e.y += e.kby * dt;
      e.kbx *= Math.pow(0.02, dt);
      e.kby *= Math.pow(0.02, dt);
      if (Math.abs(e.kbx) + Math.abs(e.kby) < 2) e.kbx = e.kby = 0;
    }
    if (e.stun > 0) {
      e.stun -= dt;
      continue;
    }
    const dP = Math.hypot(P.x - e.x, P.y - e.y);
    let tx: number;
    let ty: number;
    let spd = e.spd;
    if (e.raid) {
      if (P.down <= 0 && dP < 130) {
        tx = P.x;
        ty = P.y;
      } else {
        tx = HX;
        ty = HY;
      }
    } else if (pCold && dP < D.aggroRange) {
      tx = P.x;
      ty = P.y;
      spd *= D.aggroMul;
    } else {
      e.t -= dt;
      if (e.t <= 0 && e.den) {
        e.t = rand(c, 1.6, 3.6);
        e.wx = e.den.x + rand(c, -240, 240);
        e.wy = e.den.y + rand(c, -180, 180);
      }
      tx = e.wx;
      ty = e.wy;
    }
    const dx = tx - e.x;
    const dy = ty - e.y;
    const dd = Math.hypot(dx, dy) || 1;
    e.flip = dx < 0;
    const w = c.isWarm(e.x, e.y);
    const nearF =
      e.raid &&
      fs &&
      Math.hypot(
        e.x - clamp(e.x, fs.x - fs.w! / 2, fs.x + fs.w! / 2),
        e.y - clamp(e.y, fs.y - fs.h! / 2, fs.y + fs.h! / 2),
      ) < (e.kind === 'wraith' ? 34 : 24);
    const reach = e.kind === 'wraith' ? 30 : 24;
    const def = e.kind === 'wraith' ? BZ.raidWraith : BZ.raidWolf;
    if (P.down <= 0 && dP < reach) {
      e.atk -= dt;
      if (e.atk <= 0) {
        e.atk = 1;
        e.lunge = 1;
        hurtPlayer(c, def.dmgPlayer);
      }
      e.moving = false;
    } else if (nearF) {
      e.atk -= dt;
      if (e.atk <= 0) {
        e.atk = 1;
        e.lunge = 1;
        c.furnace.hp = (c.furnace.hp ?? 0) - def.dmgFurnace;
        c.fx.fx.sparkle(e.x, e.y - 20, 6, '#cfeeff');
        if ((c.furnace.hp ?? 0) <= 0) furnaceDown(c);
      }
      e.moving = false;
    } else {
      const sp = spd * (w && e.raid ? 0.75 : 1);
      const nx = e.x + (dx / dd) * sp * dt;
      const ny = e.y + (dy / dd) * sp * dt;
      if (!e.raid && !storm && c.isWarm(nx, ny) && e.den) {
        e.wx = e.den.x + rand(c, -200, 200);
        e.wy = e.den.y + rand(c, -160, 160);
        e.t = 2;
        e.moving = false;
      } else {
        e.x = nx;
        e.y = ny;
        e.moving = true;
        if (e.kind !== 'wraith') c.resolveCircle(e, 10);
      }
    }
  }
  for (let i = c.enemies.length - 1; i >= 0; i--) if (c.enemies[i]!.dead) c.enemies.splice(i, 1);
}

function furnaceDown(c: City): void {
  const BZ = CITY.blizzard;
  c.furnace.hp = Math.round((c.furnace.maxhp ?? 400) * BZ.furnaceDownHpFrac);
  c.fuel = Math.floor(c.fuel * BZ.furnaceDownFuelKeep);
  c.fx.banner(tr('sim.banner.falters'), tr('sim.banner.faltersSub'), 'ice');
  c.shake = 1;
  c.fx.fx.shards(HX, HY - 60, 30);
}

// ====================================================================== blizzard
export function startStorm(c: City): void {
  const z = c.bliz;
  const L = z.level;
  const BZ = CITY.blizzard;
  z.state = 'storm';
  z.dur = stormDurationSec(L, c.pacing);
  z.t = z.dur;
  z.queue = [];
  for (let i = 0; i < BZ.wolvesBase + BZ.wolvesPerLvl * L; i++) z.queue.push('wolf');
  for (let i = 0; i < L; i++) z.queue.splice(irand(c, 2, z.queue.length), 0, 'wraith');
  z.gap = (z.dur * BZ.spawnSpread) / z.queue.length;
  z.spawnT = 2;
  z.kills = 0;
  c.fx.banner(tr('sim.banner.blizzard'), tr('sim.banner.blizzardSub'), 'ice');
  c.fx.sfx('storm');
  c.invalidateHeat();
  c.onOffer?.('storm_start');
}

function endStorm(c: City): void {
  const z = c.bliz;
  const L = z.level;
  z.state = 'calm';
  const [a, b] = c.pacing.blizzardIntervalSec;
  z.t = a + c.rand() * (b - a);
  z.warned = false;
  c.st.storms++;
  z.level++;
  for (const e of c.enemies)
    if (e.raid && !e.dead) {
      e.dead = true;
      c.fx.fx.puff(e.x, e.y, 8);
    }
  const r = stormReward(L, c.passPrem);
  c.onStormEnd?.(r, z.kills);
  c.invalidateHeat();
}

function updStorm(c: City, dt: number): void {
  const z = c.bliz;
  if (z.state === 'calm') {
    z.t -= dt;
    z.intensity = Math.max(0, z.intensity - dt * 0.25);
    if (z.t <= c.pacing.blizzardWarnSec && !z.warned) {
      z.warned = true;
      c.fx.banner(tr('sim.banner.incoming'), tr('sim.banner.incomingSub'), 'ice');
    }
    if (z.t <= 0) startStorm(c);
  } else {
    z.t -= dt;
    z.intensity = Math.min(1, z.intensity + dt * 0.3);
    z.spawnT -= dt;
    if (z.spawnT <= 0 && z.queue.length) {
      spawnRaid(c, z.queue.shift()!);
      z.spawnT = z.gap;
    }
    if (z.t <= 0 && !z.queue.length && !c.enemies.some((e) => e.raid && !e.dead)) endStorm(c);
    else if (z.t <= -CITY.blizzard.graceAfterSec) endStorm(c);
  }
}

// ====================================================================== economy
function updEconomy(c: City, dt: number): void {
  const fm = c.fuelMax();
  if (c.fuel > fm) c.fuel = fm;
  c.burnT +=
    (dt * CITY.furnace.burnIntervalSec) /
    secondsPerFuel({
      overdrive: c.overdrive > 0,
      oren: c.hero === 'oren',
      alloyLvl: c.res.alloy,
      hearthLaw: c.law('hearth'),
    });
  if (c.burnT >= CITY.furnace.burnIntervalSec) {
    c.burnT -= CITY.furnace.burnIntervalSec;
    if (c.fuel > 0) {
      c.fuel--;
      if (c.fuel === 0) {
        c.fx.toast(tr('sim.toast.fireOut'), 'bad');
        c.fx.banner(tr('sim.banner.fireOut'), tr('sim.banner.fireOutSub'), 'ice');
        c.onOffer?.('fire_out');
      }
    }
  }
  c.feedT -= dt;
  if (c.feedT <= 0 && c.fuel < fm - 0.5 && c.coal > 0) {
    c.feedT = CITY.furnace.autoFeedSec;
    c.coal--;
    c.fuel++;
    // the lump hops from the coal pile beside the furnace into the fire (no random draw: the
    // simulation's numbers stay the same with or without the picture)
    const k = c.fuel % 3;
    c.fx.fx.fly('coal', HX + 80 + k * 8, HY + 18 - k * 4, HX - 8 + k * 8, HY - 58, {
      h: 54,
      dur: 0.45,
      done: () => c.fx.fx.embers(HX - 8 + k * 8, HY - 60, 4, 110),
    });
  }
  if (c.overdrive > 0) {
    c.overdrive -= dt;
    if (c.rand() < dt * 12) c.fx.fx.embers(HX + rand(c, -30, 30), HY - 80, 2, 200);
  }
  const PY = CITY.pylon;
  for (const b of c.pylons()) {
    if (!b.built) continue;
    b.cd += dt;
    if (b.cd >= PY.burnEverySec) {
      b.cd -= PY.burnEverySec;
      if (b.buf > 0) b.buf--;
    }
    if (b.buf < PY.bufferMax && c.coal > 0) {
      b.pull += dt;
      if (b.pull > PY.pullEverySec) {
        b.pull = 0;
        c.coal--;
        b.buf++;
      }
    }
  }
  const m = prodMul({
    monthlyCard: c.monthly,
    vipLvl: c.vipLv(),
    sawsLvl: c.res.saws,
    laws: c.laws,
    hope: c.hope,
    lighthouseSet: worldPerks(c).lighthouseSet,
    pumpStory: worldPerks(c).pumpStory,
    allianceHearthLvl: c.allyTech().hearth,
  });
  const B = c.B;
  const r = productionRates(
    {
      // every working copy adds its level (Sawmill II, Coal Drill II, Hunting Hut II)
      sawmill: { lvl: c.kindLvl('sawmill'), active: true },
      drill: { lvl: c.kindLvl('drill'), active: true },
      hunter: { lvl: c.kindLvl('hunter'), active: true },
    },
    m,
  );
  c.rates = r;
  c.accW += r.w * dt;
  c.accC += r.c * dt;
  c.accM += r.m * dt;
  if (c.accW >= 1) {
    const n = Math.floor(c.accW);
    c.accW -= n;
    c.wood += n;
    const s = B.sawmill!;
    if (c.near(s.x, s.y) && c.rand() < 0.5) {
      c.fx.float(s.x, s.y - 90, '+' + n, '#e7bd84');
      c.fx.flyIcon('wood', s.x, s.y - 60);
    }
  }
  if (c.accC >= 1) {
    const n = Math.floor(c.accC);
    c.accC -= n;
    c.coal += n;
    const s = B.drill!;
    if (c.near(s.x, s.y) && c.rand() < 0.5) c.fx.float(s.x, s.y - 120, '+' + n, '#cfd6df');
  }
  if (c.accM >= 1) {
    const n = Math.floor(c.accM);
    c.accM -= n;
    c.meat += n;
    const s = B.hunter!;
    if (c.near(s.x, s.y) && c.rand() < 0.5) c.fx.float(s.x, s.y - 90, '+' + n, '#ffb39a');
  }
  const frugal = c.workers.filter((w) => w.trait === 'Frugal').length;
  c.eatAcc += meatPerSec(c.workers.length, frugal, c.law('soup'), c.kindLvl('cookhouse')) * dt;
  while (c.eatAcc >= 1) {
    c.eatAcc -= 1;
    if (c.meat > 0) c.meat--;
    else if (!c.hungerWarn) {
      c.hungerWarn = true;
      c.fx.toast(tr('sim.toast.hungry'), 'bad');
    }
  }
  if (c.meat > 5) c.hungerWarn = false;
  const f = c.furnace;
  if ((f.hp ?? 0) < (f.maxhp ?? 0) && c.bliz.state === 'calm')
    f.hp = Math.min(f.maxhp!, (f.hp ?? 0) + CITY.furnace.hpRegenPerSec * dt);
  if (c.fuel > 0 && c.rand() < dt * (c.overdrive > 0 ? 16 : 6))
    c.fx.fx.particle({
      k: 'smoke',
      x: HX + 36 + rand(c, -4, 4),
      y: HY - 236,
      vx: rand(c, 10, 30) + c.bliz.intensity * 90,
      vy: rand(c, -40, -24),
      l: rand(c, 2.2, 3.4),
      m: 3.4,
      s: rand(c, 8, 14),
    });
}

// ====================================================================== heat & thaw
function updHeat(c: City, dt: number): void {
  c.heatT -= dt;
  if (c.heatT > 0) return;
  c.heatT = CITY.heat.heatRecomputeSec;
  c.updateHeatField();
}

function updThaw(c: City, dt: number): void {
  c.thawT -= dt;
  if (c.thawT > 0) return;
  c.thawT = CITY.heat.thawStepSec;
  const storm = c.bliz.state === 'storm';
  const res = thawStep(c.warm, c.heat, c.layout.hard, c.srcs, storm, c.rand);
  c.warmN += res.thawed.length - res.frozen.length;
  for (const i of res.thawed) c.dirtyCells.push(i);
  for (const i of res.frozen) c.dirtyCells.push(i);
  c.onThaw?.(res.thawed, res.frozen);
}

function updReveal(c: City, dt: number): void {
  c.revealT -= dt;
  if (c.revealT > 0) return;
  c.revealT = 0.25;
  let re = false;
  for (const k of c.coals)
    if (!k.found && c.isWarm(k.x, k.y)) {
      k.found = true;
      re = true;
      c.fx.fx.sparkle(k.x, k.y - 20, 14);
      if (c.near(k.x, k.y)) {
        c.fx.float(k.x, k.y - 60, tr(k.rich ? 'sim.float.richCoal' : 'sim.float.coal'), '#ffcf9f', true);
        c.fx.sfx('found');
      }
    }
  for (const o of c.ices)
    if (!o.found && c.isWarm(o.x, o.y)) {
      o.found = true;
      o.crack = CITY.ice.crackSec;
    }
  for (const o of c.chests)
    if (!o.found && c.isWarm(o.x, o.y)) {
      o.found = true;
      re = true;
      c.fx.fx.shards(o.x, o.y - 30, 10);
      if (c.near(o.x, o.y)) {
        c.fx.float(o.x, o.y - 64, tr(o.big ? 'sim.float.treasure' : 'sim.float.chest'), '#bfefff', true);
        c.fx.sfx('crack');
      }
    }
  for (const d of c.deeps)
    if (!d.done && deepMelted(c.warm, d)) {
      d.done = true;
      c.st.deep++;
      c.fx.banner(tr('sim.banner.deep'), tr('sim.banner.deepSub'), '');
      c.fx.sfx('win');
    }
  const pod = c.pod;
  if (!pod.found && c.isWarm(pod.x, pod.y)) {
    pod.found = true;
    pod.t = CITY.pod.crackSec;
    c.fx.sfx('crack');
    c.fx.fx.shards(pod.x, pod.y - 60, 16);
  }
  for (const id in c.B) {
    const b = c.B[id]!;
    if (b.built && !neverFreezes(b.kind)) {
      const f = !c.isWarm(b.x, b.y - 6);
      if (f && !b.frozen && c.near(b.x, b.y)) c.fx.fx.puff(b.x, b.y - 30, 8);
      b.frozen = f;
    }
  }
  if (re) c.rebuildSolids();
}

function updIces(c: City, dt: number): void {
  for (const o of c.ices) {
    if (o.found && !o.done) {
      o.crack -= dt;
      if (o.crack <= 0) {
        o.done = true;
        c.st.rescued++;
        c.fx.fx.shards(o.x, o.y - 30, 18);
        c.fx.fx.puff(o.x, o.y - 20, 10);
        spawnWorker(c, o.x, o.y + 4);
        c.rebuildSolids();
        if (c.near(o.x, o.y)) {
          c.fx.float(o.x, o.y - 70, tr('sim.float.rescued'), '#ffe2c4', true);
          c.fx.sfx('rescue');
        }
        if (c.workers.length > c.survCap()) c.fx.toast(tr('sim.toast.needBed'), 'bad');
      }
    }
  }
  const pod = c.pod;
  if (pod.found && !pod.opened) {
    pod.t -= dt;
    if (pod.t <= 0) {
      pod.opened = true;
      c.fx.fx.shards(pod.x, pod.y - 60, 24);
      c.fx.fx.embers(pod.x, pod.y - 60, 30, 200);
      if (!c.heroes.has(CITY.pod.hero)) grantHero(c, CITY.pod.hero, true);
      else c.grant({ g: CITY.pod.duplicateGems });
    }
  }
}

export function grantHero(c: City, id: string, announce: boolean): boolean {
  const hadLeader = !!c.hero;
  const isNew = armyGrantHero(c.army, id as HeroId);
  if (isNew && !hadLeader) equipHero(c, id);
  if (announce) {
    const name = GAME_DATA.heroes[id as keyof typeof GAME_DATA.heroes]?.name ?? id;
    c.fx.banner(
      tr(isNew ? 'sim.banner.heroJoins' : 'sim.banner.heroShards', { name: name.toUpperCase() }),
      tr(isNew ? 'sim.banner.heroJoinsSub' : 'sim.banner.heroShardsSub'),
      '',
    );
    c.fx.sfx('win');
  }
  return isNew;
}
export function equipHero(c: City, id: string): void {
  c.hero = id;
  c.invalidateHeat();
}

function updTrees(c: City, dt: number): void {
  for (const t of c.trees) {
    if (t.shake > 0) t.shake = Math.max(0, t.shake - dt * 3);
    if (t.sv || t.sa) {
      t.sv += (-120 * t.sa - 6.5 * t.sv) * dt;
      t.sa += t.sv * dt;
      if (Math.abs(t.sa) < 0.0006 && Math.abs(t.sv) < 0.003) {
        t.sa = 0;
        t.sv = 0;
      }
    }
    if (t.fallT > 0) {
      t.fallT -= dt;
      if (!t.landed && t.fallT <= 0.16) {
        t.landed = true;
        if (c.near(t.x, t.y)) {
          c.onTreeLanded?.(t);
          c.shake = Math.min(1, c.shake + 0.12);
          c.hitStop = Math.max(c.hitStop, 0.04);
          c.fx.sfx('timber');
        }
      }
    }
    if (t.pop < 1) t.pop = Math.min(1, t.pop + dt * 2);
    if (t.stumpT > 0) {
      t.stumpT -= dt;
      if (t.stumpT <= 0) {
        t.logs = CITY.gather.logsPerTree;
        t.pop = 0;
        t.notch = 0;
        c.rebuildSolids();
      }
    }
  }
  for (const k of c.coals) {
    if (k.shake > 0) k.shake = Math.max(0, k.shake - dt * 3);
    if (k.regen > 0) {
      k.regen -= dt;
      if (k.regen <= 0) k.coal = k.rich ? CITY.gather.coalPerRichRock : CITY.gather.coalPerRock;
    }
  }
}

// ====================================================================== workers
const SNAMES = GAME_DATA.survivors.names;
const TRAITS = Object.keys(GAME_DATA.survivors.traits);
const WCOL = ['#ff7a3a', '#3fb8ea', '#ffd25a', '#c58bff', '#7ef0c8', '#ff8fb8', '#e8e0ff', '#9fe870'];

export function spawnWorker(c: City, x: number, y: number, seek = false): Worker {
  const k = c.workers.length;
  const w: Worker = {
    x,
    y,
    off: rand(c, -40, 40),
    state: seek ? 'seek' : 'walkIn',
    role: c.roles[k] ?? (k % 2 ? 'coal' : 'wood'),
    target: null,
    carry: [],
    t: 0,
    hit: false,
    ph: rand(c, 0, 9),
    flip: false,
    shiver: seek ? 0 : 2.5,
    mv: false,
    col: WCOL[k % WCOL.length]!,
    sick: 0,
    sickT: 0,
    name: SNAMES[k % SNAMES.length]! + (k >= SNAMES.length ? ' II' : ''),
    trait: TRAITS[(k * 7 + (c.seed >>> 3)) % TRAITS.length]!,
    needs: false,
  };
  c.workers.push(w);
  return w;
}

function moveW(w: Worker, tx: number, ty: number, spd: number, dt: number): boolean {
  if (w.trait === 'Swift') spd *= CITY.survivors.swiftMul;
  const dx = tx - w.x;
  const dy = ty - w.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) {
    w.mv = false;
    return true;
  }
  const s = Math.min(d, spd * dt);
  w.x += (dx / d) * s;
  w.y += (dy / d) * s;
  w.mv = true;
  if (Math.abs(dx) > 2) w.flip = dx < 0;
  return d < 6;
}

function makeSick(c: City, w: Worker): void {
  if (w.target && w.target.claimBy === w) w.target.claimBy = null;
  w.target = null;
  w.carry = [];
  w.sick = 1;
  const inf = c.B.infirmary!;
  w.sickT = formula.healTime(inf.built && !inf.frozen ? inf.lvl : 0);
  w.state = 'sick';
  if (c.near(w.x, w.y)) c.fx.float(w.x, w.y - 50, tr('sim.float.chill'), '#9fdcff');
}

function updWorkers(c: City, dt: number): void {
  const SV = CITY.survivors;
  const cap = c.survCap();
  const cold = c.fuel <= 0;
  const hungry = c.meat <= 0 && c.workers.length > 0;
  const spd = (cold ? SV.coldWalkSpeed : SV.walkSpeed) * (hungry ? SV.hungryWalkMul : 1);
  const z = c.feedZone();
  c.sickT -= dt;
  if (c.sickT <= 0) {
    c.sickT = SV.sicknessCheckSec;
    for (const w of c.workers) {
      if (w.sick) continue;
      const cl = c.fuel <= 0 || !c.isWarm(w.x, w.y);
      if (
        cl &&
        c.rand() <
          SV.sicknessChance *
            (1 - SV.medicPerLvl * c.res.medic) *
            (w.trait === 'Hardy' ? SV.hardySickMul : 1) *
            (c.law('soup') ? SV.soupSickMul : 1)
      )
        makeSick(c, w);
    }
  }
  c.workers.forEach((w, k) => {
    w.ph += dt;
    w.shiver = Math.max(0, w.shiver - dt);
    if (w.sick) {
      const infB = c.B.infirmary!;
      const inf = infB.built && !infB.frozen;
      const tx = inf ? infB.x + ((k % 3) - 1) * 24 : HX - 60 + (k % 4) * 30;
      const ty = inf ? infB.y + 14 : HY + 40;
      if (moveW(w, tx, ty, 55, dt)) {
        w.sickT -= dt * (c.hero === 'lyra' ? SV.lyraHealMul : 1) * (c.law('triage') ? SV.triageHealMul : 1);
        if (w.sickT <= 0) {
          w.sick = 0;
          w.state = 'seek';
          if (c.near(w.x, w.y)) c.fx.float(w.x, w.y - 50, tr('sim.float.recovered'), '#b8ffe0');
        }
      }
      return;
    }
    if (k >= cap) {
      w.state = 'idle';
      const a = k * 1.7 + c.time * 0.2;
      moveW(w, HX + Math.cos(a) * 120, HY + 60 + Math.sin(a) * 40, 40, dt);
      w.needs = true;
      return;
    }
    w.needs = false;
    if (w.state === 'idle') w.state = 'seek';
    if (w.state === 'walkIn') {
      if (moveW(w, z.x + w.off, z.y + 8, spd, dt)) w.state = 'seek';
      return;
    }
    if (w.state === 'seek') {
      const found: { o: Tree | Coal | null; d: number } = { o: null, d: 1e12 };
      const pick = (role: Item) => {
        const list: (Tree | Coal)[] = role === 'wood' ? c.trees : c.coals;
        for (const o of list) {
          const ok = role === 'wood' ? c.treeReady(o as Tree) : c.coalReady(o as Coal);
          if (!ok || (o.claimBy && o.claimBy !== w)) continue;
          const d = D2(w.x, w.y, o.x, o.y);
          if (d < found.d && d < SV.seekRange * SV.seekRange) {
            found.d = d;
            found.o = o;
          }
        }
      };
      pick(w.role);
      if (!found.o) pick(w.role === 'wood' ? 'coal' : 'wood');
      if (found.o) {
        w.target = found.o;
        found.o.claimBy = w;
        w.state = 'go';
      } else {
        const a = k + c.time * 0.3;
        moveW(w, HX + Math.cos(a) * 90, HY + 70 + Math.sin(a) * 30, 40, dt);
      }
      return;
    }
    if (w.state === 'go') {
      const o = w.target;
      const isT = !!o && 'logs' in o;
      const ok = !!o && (isT ? c.treeReady(o as Tree) : c.coalReady(o as Coal));
      if (!ok) {
        if (o && o.claimBy === w) o.claimBy = null;
        w.state = w.carry.length ? 'back' : 'seek';
        return;
      }
      if (moveW(w, o!.x + (w.x < o!.x ? -26 : 26), o!.y + 6, spd, dt)) {
        w.state = 'work';
        w.t = SV.workSec;
        w.hit = false;
      }
      return;
    }
    if (w.state === 'work') {
      const o = w.target;
      const isT = !!o && 'logs' in o;
      const ok = !!o && (isT ? c.treeReady(o as Tree) : c.coalReady(o as Coal));
      if (!ok) {
        if (o) o.claimBy = null;
        w.state = w.carry.length ? 'back' : 'seek';
        return;
      }
      w.flip = o!.x < w.x;
      w.t -= dt * (cold ? SV.coldWorkMul : 1) * (hungry ? SV.hungryWorkMul : 1);
      if (!w.hit && 1 - w.t / SV.workSec >= CITY.gather.impactAt) {
        w.hit = true;
        impactGather(c, isT ? 'tree' : 'coal', o!, w);
      }
      if (w.t <= 0) {
        w.t = SV.workSec;
        w.hit = false;
        if (
          w.carry.length >= (w.trait === 'Strong' ? SV.strongCarry : SV.carry) ||
          (isT ? (o as Tree).logs <= 0 : (o as Coal).coal <= 0)
        ) {
          o!.claimBy = null;
          w.state = 'back';
        }
      }
      return;
    }
    if (w.state === 'back') {
      if (moveW(w, z.x + w.off, z.y + 8, spd, dt)) {
        while (w.carry.length) {
          const it = w.carry.pop()!;
          c.fx.fx.fly(it, w.x, w.y - 30, HX + rand(c, -12, 12), HY - 58, {
            h: 50,
            dur: 0.4,
            done: () => deliver(c, it, false),
          });
        }
        w.state = 'seek';
      }
    }
  });
}

// ====================================================================== hope
function updHope(c: City, dt: number): void {
  c.hopeT -= dt;
  if (c.hopeT > 0) return;
  c.hopeT = 1;
  c.hope = hopeStep(c.hope, hopeTarget(hopeInputs(c)));
  if (c.hope < 25 && !c.hopeWarn) {
    c.hopeWarn = true;
    c.fx.toast(tr('sim.toast.hopeLow'), 'bad');
  }
  if (c.hope > 35) c.hopeWarn = false;
}
export function hopeInputs(c: City) {
  return {
    laws: c.laws,
    survivors: c.workers.length,
    cheerful: c.workers.filter((w) => w.trait === 'Cheerful').length,
    sick: c.workers.filter((w) => w.sick).length,
    beds: c.survCap(),
    fuel: c.fuel,
    meat: c.meat,
    storm: c.bliz.state === 'storm',
    overdrive: c.overdrive > 0,
    storyHope: worldPerks(c).storyHope,
    hallLvl: c.kindLvl('hall'),
  };
}

// ====================================================================== quests
function updQuests(c: City, dt: number): void {
  const q = GAME_DATA.quests[c.quest];
  if (!q) return;
  if (!c.qDone && questAvailable(c.quest, !c.serverAuth) && c.questValue() >= q.target) {
    c.qDone = true;
    c.qDoneT = 1;
    c.grant(q.reward);
    c.onAction?.({ t: 'quest', idx: c.quest });
    c.fx.sfx('quest');
    c.onQuestComplete?.(c.quest, q.reward);
  }
  if (c.qDone) {
    c.qDoneT -= dt;
    if (c.qDoneT <= 0) advanceQuest(c);
  }
}

export function advanceQuest(c: City): void {
  c.qDone = false;
  c.quest++;
  c.qBase = 0;
  const nb = GAME_DATA.quests[c.quest];
  if (nb) {
    // Relative quests count from the moment they start.
    c.qBase = 0;
    const raw = c.questValue();
    c.qBase = raw;
  }
  onQuestStart(c, c.quest);
}

function onQuestStart(c: City, i: number): void {
  for (const b of c.plots)
    if (b.unlockQ === i && b.unlockF === undefined)
      c.fx.toast(tr('sim.toast.newPlot', { name: b.name, desc: b.desc }), 'good');
  if (i === 2) c.fx.toast(tr('sim.toast.tipUpgrade'), 'good');
  if (i === 9 && c.bliz.state === 'calm' && c.bliz.t > 45) {
    c.bliz.t = 45;
    c.fx.toast(tr('sim.toast.skyWhite'), 'bad');
  }
  if (i === 18) c.fx.toast(tr('sim.toast.tipPylon'), 'good');
  c.onQuestStart?.(i);
}

// ====================================================================== timers
/** The ring a level-up sends out, per tier ("r,g,b"). */
const TIER_RING: readonly string[] = [
  '255,180,110',
  '255,196,130',
  '200,222,245',
  '255,160,80',
  '225,238,255',
  '255,214,120',
  '214,160,255',
  '160,225,255',
];

export function updBuilds(c: City): void {
  const t = c.now();
  for (const id in c.B) {
    const b = c.B[id]!;
    if (b.build && t >= b.build.endAt) finishBuild(c, b);
  }
  if (c.resQ && t >= c.resQ.endAt) finishResearch(c);
}

export function finishBuild(c: City, b: (typeof c.B)[string]): void {
  const first = !!b.build!.first;
  const was = buildingTier(b.lvl);
  b.lvl = b.build!.toLvl;
  b.build = null;
  b.anim = 1;
  if (first) {
    b.built = true;
    if (b.kind === 'pylon') b.buf = CITY.pylon.initialBuffer;
    c.fx.fx.ring({ x: b.x, y: b.y - 10, r0: 10, r1: 150, dur: 0.7, c: '255,170,100', w: 10 });
    c.fx.fx.embers(b.x, b.y - 40, 30, 200);
    c.fx.toast(tr('sim.toast.built', { name: b.name }), 'ember');
    if (b.kind === 'pylon') c.fx.banner(tr('sim.banner.pylon'), tr('sim.banner.pylonSub'), '');
  } else {
    c.fx.toast(tr('sim.toast.upgraded', { name: b.name, lvl: b.lvl }), 'ember');
    // every level changes the look: a new decoration, or (a bigger moment) a new material
    const tier = buildingTier(b.lvl);
    const step = lookStep(b.lvl);
    c.fx.fx.ring({ x: b.x, y: b.y - 10, r0: 16, r1: 120, dur: 0.6, c: '255,214,140', w: 6 });
    c.fx.fx.sparkle(b.x, b.y - 50, 14, '#ffe6a8');
    if (step?.ascend) {
      // past Legendary: a bigger moment still, in the endgame's gold
      c.fx.fx.ring({ x: b.x, y: b.y - 10, r0: 30, r1: 240, dur: 1.2, c: '255,200,90', w: 14 });
      c.fx.fx.ring({ x: b.x, y: b.y - 10, r0: 10, r1: 160, dur: 0.9, c: '200,170,255', w: 8 });
      c.fx.fx.sparkle(b.x, b.y - 80, 34, '#fff1c4');
      c.fx.fx.embers(b.x, b.y - 40, 30, 260);
      c.fx.float(
        b.x,
        b.y - 120,
        tr('sim.float.newAscend', { name: tr(`city.ascend.${step.ascend}`) }),
        '#ffd98a',
        true,
      );
    } else if (step?.deco) {
      c.fx.fx.ring({
        x: b.x,
        y: b.y - 10,
        r0: 20,
        r1: 150,
        dur: 0.8,
        c: TIER_RING[tier] ?? '255,214,120',
        w: 8,
      });
      c.fx.fx.sparkle(b.x, b.y - 70, 18, '#ffe6a8');
      c.fx.float(b.x, b.y - 120, tr('sim.float.newDeco', { name: tr(`city.deco.${step.deco}`) }), '#ffe6a8');
    } else if (tier > was) {
      c.fx.fx.ring({
        x: b.x,
        y: b.y - 10,
        r0: 30,
        r1: 200,
        dur: 1,
        c: TIER_RING[tier] ?? '255,214,120',
        w: 12,
      });
      c.fx.fx.sparkle(b.x, b.y - 70, 26, tier >= 7 ? '#dcf6ff' : tier >= 6 ? '#f3d9ff' : '#ffe08a');
      c.fx.fx.embers(b.x, b.y - 40, 24, 220);
      c.fx.float(b.x, b.y - 120, tr('sim.float.newLook', { name: tr(`city.tier.${tier}`) }), '#ffe08a', true);
    }
    // the structure this level builds round it
    const piece = pieceKeyAt(b.lvl, b.spr);
    if (piece) c.fx.float(b.x, b.y - 158, tr('sim.float.newPiece', { name: tr(piece) }), '#bfe8ff');
  }
  if (b.kind === 'furnace') {
    const F = CITY.furnace;
    c.furnace.maxhp = F.hpBase + F.hpPerLvl * b.lvl;
    c.furnace.hp = c.furnace.maxhp;
    c.fuel = Math.min(c.fuelMax(), c.fuel + 10);
    c.flash = 0.8;
    c.shake = Math.min(1, c.shake + 0.5);
    c.zk = 0.07;
    c.fx.banner(tr('sim.banner.furnaceLv', { lvl: b.lvl }), tr('sim.banner.furnaceLvSub'), '');
    // the later buildings this level opens
    for (const p of c.plots)
      if (p.unlockF === b.lvl && c.plotUnlocked(p))
        c.fx.toast(tr('sim.toast.newPlotF', { name: p.name, desc: p.desc }), 'good');
    if ((FURNACE_BUILDER_LVLS as readonly number[]).includes(b.lvl))
      c.fx.toast(tr('sim.toast.newBuilder', { n: buildersMax(c.vipLv(), c.builder2, b.lvl) }), 'good');
    c.fx.fx.ring({
      x: HX,
      y: HY - 40,
      r0: 40,
      r1: (GAME_DATA.meta.furnaceHeatRadiusTiles[b.lvl] ?? 9) * 24,
      dur: 1.1,
      c: '255,160,80',
      w: 26,
    });
    c.fx.fx.embers(HX, HY - 100, 70, 320);
    c.fx.sfx('upgrade');
  } else c.fx.sfx(first ? 'build' : 'done');
  c.rebuildSolids();
  c.invalidateHeat();
  c.onBuildingChanged?.(b);
}

export function finishResearch(c: City): void {
  const q = c.resQ!;
  c.resQ = null;
  c.res[q.id as keyof typeof c.res] = q.toLvl;
  c.st.research++;
  applyResearch(c);
  const name = dataText.researchName(q.id) || q.id;
  c.fx.toast(tr('sim.toast.researchDone', { name, lvl: q.toLvl }), 'ember');
  c.fx.sfx('done');
  c.invalidateHeat();
}

export function applyResearch(c: City): void {
  c.cap = carryCap(c.res.pack, c.starter);
  c.P.maxhp = CITY.player.baseHp + CITY.player.hpPerHardy * c.res.hardy;
}

export function startFirst(c: City, b: (typeof c.B)[string]): void {
  const t = CITY.furnace.firstBuildSec * 1000 * (c.hero === 'dax' ? 0.85 : 1);
  b.build = { first: true, toLvl: 1, startAt: c.now(), endAt: c.now() + t, total: t };
  c.rebuildSolids();
  c.fx.fx.embers(b.x, b.y - 30, 20, 160);
  c.fx.fx.puff(b.x, b.y - 10, 10);
  c.fx.sfx('build');
}

/** Heat sources for the debugger/tests. */
export const GRID_CELLS = N;
export const isDrillCoal = (c: City, k: Coal) => c.coals[DRILL_COAL_INDEX] === k;
export const cellOf = cellAt;
