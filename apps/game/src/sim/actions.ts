/**
 * Player-initiated actions (prototype CONSTRUCTION, SKILLS, LAWS, SURVIVORS jobs). Each returns
 * whether it succeeded; failures explain themselves through the presenter, as in the prototype.
 * In M2 these become intents sent to the server (applied optimistically here).
 */
import { BUILDER_GEMS, CITY, GAME_DATA, dataText, t as tr, type ResearchId } from '@thawline/content';
import {
  C,
  GH,
  GW,
  HX,
  HY,
  buildersMax,
  buildingMaxLevel,
  canAfford,
  D2,
  freeFinishSec,
  formula,
  lawBlockedBy,
  lawDef,
  pylonCost,
  pylonLimit,
  researchSeconds,
  researchStep,
  upgradeSeconds,
  upgradeStep,
  type BuildingKind,
  type Cost,
} from '@thawline/shared';
import { chiefMul, leaderMul } from './army';
import type { City } from './city';
import { isColossus, targets } from './colossus';
import { applyResearch, hitEnemy, startFirst, updBuilds } from './systems';
import type { BuildTimer, Building, Item, ResearchQueue } from './types';

const DAX = 0.85;

export function busyBuilders(c: City): number {
  return Object.values(c.B).filter((b) => b.build && !b.build.first).length;
}
export function maxBuilders(c: City): number {
  return buildersMax(c.vipLv(), c.builder2, c.furnace.lvl);
}
export const bLvlMax = (c: City, b: Building): number =>
  buildingMaxLevel(b.kind as BuildingKind, c.furnace.lvl);

export function upCost(b: Building): Cost | null {
  return upgradeStep(b.kind as BuildingKind, b.lvl)?.cost ?? null;
}
/** Upgrade duration in seconds (pacing + Dax applied). */
export function upTime(c: City, b: Building): number {
  return upgradeSeconds(b.kind as BuildingKind, b.lvl, c.pacing, {
    dax: c.hero === 'dax',
    workshopLvl: c.kindLvl('workshop'),
  });
}

const have = (c: City): Cost => ({ w: c.wood, c: c.coal, m: c.meat });
function pay(c: City, k: Cost): void {
  c.wood -= k.w;
  c.coal -= k.c;
  c.meat -= k.m;
}

export function startUpgrade(c: City, b: Building): boolean {
  if (b.build) return false;
  if (b.lvl >= bLvlMax(c, b)) {
    c.fx.toast(
      b.kind === 'furnace' ? tr('sim.toast.furnaceMax') : tr('sim.toast.furnaceFirst', { lvl: b.lvl + 1 }),
      'bad',
    );
    return false;
  }
  const k = upCost(b);
  if (!k) return false;
  if (!canAfford(have(c), k)) {
    c.fx.toast(tr('sim.toast.noRes'), 'bad');
    c.fx.sfx('deny');
    return false;
  }
  if (busyBuilders(c) >= maxBuilders(c)) {
    c.fx.toast(tr('sim.toast.buildersBusy'), 'bad');
    c.onOffer?.('builders_busy');
    return false;
  }
  pay(c, k);
  const t = upTime(c, b) * 1000;
  const now = c.now();
  b.build = { toLvl: b.lvl + 1, startAt: now, endAt: now + t, total: t };
  c.fx.sfx('build');
  c.fx.toast(tr('sim.toast.upgradeStarted', { name: b.name, lvl: b.lvl + 1 }), 'ember');
  c.onBuildingChanged?.(b);
  c.onAction?.({ t: 'build', slot: b.id });
  return true;
}

/** What a new plot still costs: its price less what the Chief already carried there. */
export function plotNeed(b: Building): Cost {
  return { w: Math.max(0, (b.cost?.w ?? 0) - b.pw), c: Math.max(0, (b.cost?.c ?? 0) - b.pc), m: 0 };
}
/** Seconds a new building takes to put up (Dax builds faster). */
export function plotTime(c: City): number {
  return CITY.furnace.firstBuildSec * (c.hero === 'dax' ? DAX : 1);
}

/**
 * Build a new plot straight from the Build shop: pay what is still owed from the stockpile and
 * start the construction (a builder walks over to it). Same rules as carrying the resources there.
 */
export function buildPlot(c: City, b: Building): boolean {
  if (b.built || b.build || !b.cost) return false;
  if (!c.plotUnlocked(b)) {
    c.fx.toast(
      b.unlockF !== undefined && c.furnace.lvl < b.unlockF
        ? tr('sim.toast.furnaceFirst', { lvl: b.unlockF })
        : tr('sim.toast.plotLocked', { n: (b.unlockQ ?? 0) + 1 }),
      'bad',
    );
    return false;
  }
  if (!c.plotLand(b)) {
    c.fx.toast(tr('sim.toast.plotFrozen'), 'bad');
    c.fx.sfx('deny');
    return false;
  }
  const k = plotNeed(b);
  if (!canAfford(have(c), k)) {
    c.fx.toast(tr('sim.toast.noRes'), 'bad');
    c.fx.sfx('deny');
    return false;
  }
  pay(c, k);
  b.pw = b.cost.w;
  b.pc = b.cost.c;
  startFirst(c, b);
  c.fx.toast(tr('sim.toast.buildStarted', { name: b.name }), 'ember');
  c.onBuildingChanged?.(b);
  c.onAction?.({ t: 'build', slot: b.id });
  return true;
}

export function startResearch(c: City, id: ResearchId): boolean {
  const lab = c.B.lab!;
  const L = c.res[id] + 1;
  const def = GAME_DATA.research[id];
  if (!lab.built) {
    c.fx.toast(tr('city.toast.needLab'), 'bad');
    return false;
  }
  if (c.resQ) {
    c.fx.toast(tr('sim.toast.alreadyResearching'), 'bad');
    return false;
  }
  if (L > def.max) return false;
  if (L > lab.lvl) {
    c.fx.toast(tr('sim.toast.needLabLv', { lvl: L }), 'bad');
    return false;
  }
  const step = researchStep(id, c.res[id]);
  if (!step) return false;
  if (!canAfford(have(c), step.cost)) {
    c.fx.toast(tr('sim.toast.noRes'), 'bad');
    return false;
  }
  pay(c, step.cost);
  const t = researchSeconds(id, c.res[id], lab.lvl, { dax: c.hero === 'dax' }) * 1000;
  const now = c.now();
  c.resQ = { id, toLvl: L, startAt: now, endAt: now + t, total: t };
  c.fx.sfx('build');
  c.onAction?.({ t: 'research', id });
  return true;
}

export const remainMs = (c: City, bd: BuildTimer | ResearchQueue): number => Math.max(0, bd.endAt - c.now());
export const freeMs = (c: City): number => freeFinishSec(c.vipLv()) * 1000;
export const gemCostFor = (ms: number): number => formula.speedUpGems(ms / 1000);

export type SpeedKind = 'free' | 's5' | 's60' | 'gem';
/** A building's timer (`slot` = its id) or the research queue (`'research'`). */
export const speedTarget = (c: City, slot: string): BuildTimer | ResearchQueue | null =>
  slot === 'research' ? c.resQ : (c.B[slot]?.build ?? null);

/**
 * Speed up the timer of `slot` (a building id, or `'research'`). The timer is looked up now, not
 * held: an online city replaces its timer objects whenever it adopts the server state.
 */
export function speedUp(c: City, slot: string, kind: SpeedKind): boolean {
  const bd = speedTarget(c, slot);
  if (!bd) return false;
  const r = remainMs(c, bd);
  const S = CITY.speedups;
  if (kind === 'free' && r <= freeMs(c)) bd.endAt = c.now();
  else if (kind === 's5' && c.sp5 > 0) {
    c.sp5--;
    bd.endAt -= S.s5Sec * 1000;
  } else if (kind === 's60' && c.sp60 > 0) {
    c.sp60--;
    bd.endAt -= S.s60Sec * 1000;
  } else if (kind === 'gem') {
    const k = gemCostFor(r);
    if (c.gems < k) {
      c.fx.toast(tr('sim.toast.noGems'), 'bad');
      c.onOffer?.('not_enough_gems');
      return false;
    }
    c.gems -= k;
    bd.endAt = c.now();
  } else return false;
  c.fx.sfx('coin');
  c.onAction?.({ t: 'speedup', slot, kind });
  updBuilds(c);
  return true;
}

/** The Second Builder for gems (the store sells the same perk for money). */
export function buyBuilderGems(c: City): boolean {
  if (c.builder2) return false;
  if (c.gems < BUILDER_GEMS) {
    c.fx.toast(tr('sim.toast.noGems'), 'bad');
    c.onOffer?.('not_enough_gems');
    return false;
  }
  c.gems -= BUILDER_GEMS;
  c.builder2 = true;
  c.fx.sfx('win');
  c.onAction?.({ t: 'builder' });
  return true;
}

export function freePylCount(c: City): number {
  return c.pylons().filter((b) => b.id !== 'pylonA').length;
}
export function freePylLimit(c: City): number {
  return pylonLimit(c.furnace.lvl);
}
export function nextPylonCost(c: City): Cost {
  return pylonCost(freePylCount(c));
}

/** Why a Heat Pylon cannot stand at (x, y), as the toast to show, or null when it can. */
export function pylonSpotIssue(c: City, x: number, y: number): string | null {
  const PY = CITY.pylon;
  if (!c.isWarm(x, y)) return tr('sim.toast.pylonThawed');
  if (D2(x, y, HX, HY) < PY.minDistFurnace ** 2) return tr('sim.toast.pylonFurnace');
  for (const b of Object.values(c.B))
    if (
      (b.built || b.build) &&
      b.id !== 'furnace' &&
      D2(x, y, b.x, b.y) < (b.kind === 'pylon' ? PY.minDistPylon : PY.minDistBuilding) ** 2
    )
      return tr('sim.toast.tooClose', { name: b.name });
  for (const s of c.solids)
    if (s.t === 'c' && D2(x, y, s.x, s.y) < (s.r! + 30) ** 2) return tr('sim.toast.inTheWay');
  // the server's own rock rule (a small rock's solid is smaller than this)
  for (const r of c.rocks) if (D2(x, y, r.x, r.y) < 40 ** 2) return tr('sim.toast.inTheWay');
  return null;
}

/**
 * The best open spot for a Heat Pylon: on thawed ground, clear of the Furnace and the buildings,
 * where its heat reaches the most frozen ground (the edge of the warm zone), the nearer to
 * (`fromX`, `fromY`) the better. Null when the town has no room left.
 */
export function findPylonSpot(c: City, fromX: number, fromY: number): { x: number; y: number } | null {
  const R = CITY.pylon.radiusBase;
  const R2 = R * R;
  const r = Math.ceil(R);
  let best: { x: number; y: number } | null = null;
  let bestScore = -Infinity;
  // every other warm cell is plenty (a cell is far smaller than the spacing the rules ask for)
  for (let cy = 2; cy < GH - 2; cy += 2)
    for (let cx = 2; cx < GW - 2; cx += 2) {
      if (!c.isWarmCell(cy * GW + cx)) continue;
      const x = cx * C + C / 2;
      const y = cy * C + C / 2;
      if (pylonSpotIssue(c, x, y)) continue;
      let cold = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > R2) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx >= 0 && ny >= 0 && nx < GW && ny < GH && !c.isWarmCell(ny * GW + nx)) cold++;
        }
      const score = cold - (0.12 * Math.sqrt(D2(x, y, fromX, fromY))) / C;
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  return best;
}

/**
 * Put up a Heat Pylon: where the Chief stands when that spot is fine, else at the best open spot
 * nearby (`findPylonSpot`). Returns the new pylon, or null (the reason is toasted).
 */
export function placePylon(c: City): Building | null {
  const P = c.P;
  const n = freePylCount(c);
  if (n >= freePylLimit(c)) {
    c.fx.toast(tr('sim.toast.pylonLimit', { lvl: (n + 1) * 2 }), 'bad');
    return null;
  }
  const k = pylonCost(n);
  if (!canAfford(have(c), k)) {
    c.fx.toast(tr('sim.toast.noRes'), 'bad');
    return null;
  }
  const here = !pylonSpotIssue(c, P.x, P.y);
  const at = here ? { x: P.x, y: P.y } : findPylonSpot(c, P.x, P.y);
  if (!at) {
    c.fx.toast(tr('sim.toast.pylonNoRoom'), 'bad');
    return null;
  }
  pay(c, k);
  let i = 1;
  while (c.B['pyl' + i]) i++;
  const b = createPylon(c, 'pyl' + i, Math.round(at.x), Math.round(at.y));
  // the Chief steps aside from a pylon put up where they stood
  if (here) P.y += 40;
  startFirst(c, b);
  c.onAction?.({ t: 'pylon', slot: b.id, x: b.x, y: b.y });
  return b;
}

export function createPylon(c: City, id: string, x: number, y: number): Building {
  return c.addB(id, {
    kind: 'pylon',
    spr: 'pylon',
    x,
    y,
    fw: 40,
    fh: 22,
    name: dataText.building('pylon'),
    unlockQ: null,
  });
}

// ------------------------------------------------------------------ laws & jobs
export function lawCooldownMs(c: City): number {
  return Math.max(0, c.lawCD - c.now());
}
export function signLaw(c: City, id: string): boolean {
  const l = lawDef(id);
  if (!l || c.laws.has(id) || lawBlockedBy(id, c.laws) || c.lawCD > c.now()) return false;
  c.laws.add(id);
  // The first law is instant because lawCD starts at 0; every law then starts the cooldown.
  c.lawCD = c.now() + c.pacing.lawCooldownSec * 1000;
  c.hope = Math.max(
    0,
    Math.min(100, c.hope + (l.hope > 0 ? CITY.hope.lawSignBonusPos : CITY.hope.lawSignBonusNeg)),
  );
  const name = dataText.lawName(GAME_DATA.laws.findIndex((x) => x.id === id));
  c.fx.banner(name.toUpperCase(), tr('sim.banner.lawSub'), '');
  c.fx.sfx('build');
  c.invalidateHeat();
  c.onAction?.({ t: 'law', id });
  return true;
}

export function setRole(c: City, k: number, role: Item): void {
  const w = c.workers[k];
  if (!w) return;
  w.role = role;
  c.roles[k] = role;
  if (w.target) {
    w.target.claimBy = null;
    w.target = null;
  }
  if (w.state === 'go' || w.state === 'work') w.state = 'seek';
  c.fx.sfx('ui');
  c.onAction?.({ t: 'job', idx: w.sid ?? k, job: role });
}

// ------------------------------------------------------------------ skills
export type SkillId = 'flare' | 'over' | 'ult';
export function useSkill(c: City, k: SkillId): boolean {
  const P = c.P;
  if (P.down > 0) return false;
  if (k === 'ult' && !c.hero) {
    c.fx.toast(tr('sim.toast.needHero'), 'bad');
    return false;
  }
  if (c.cds[k] > 0) {
    c.fx.sfx('deny');
    return false;
  }
  const alive = targets(c).filter((e) => !e.dead);
  if (k === 'flare') {
    const F = CITY.skills.flare;
    c.cds.flare = c.cdMax.flare;
    c.fx.fx.ring({ x: P.x, y: P.y - 12, r0: 10, r1: F.radius, dur: 0.45, c: '255,170,90', w: 14 });
    c.fx.fx.embers(P.x, P.y - 30, 40, 300);
    for (const e of alive)
      if (D2(P.x, P.y, e.x, e.y) < (isColossus(e) ? F.radius + 80 : F.radius) ** 2) {
        hitEnemy(c, e, (F.dmg + c.res.torch) * chiefMul(c), P.x, P.y);
        e.stun = Math.max(e.stun, F.stun);
      }
    c.fx.sfx('flare');
    c.shake = Math.min(1, c.shake + 0.15);
  } else if (k === 'over') {
    if (c.fuel <= 0 && c.coal <= 0) {
      c.fx.toast(tr('sim.toast.noCoal'), 'bad');
      return false;
    }
    c.cds.over = c.cdMax.over;
    c.overdrive = CITY.skills.over.duration;
    c.flash = 0.5;
    const fr = GAME_DATA.meta.furnaceHeatRadiusTiles[c.furnace.lvl] ?? 9;
    c.fx.fx.ring({ x: HX, y: HY - 60, r0: 30, r1: fr * C * 1.3, dur: 0.9, c: '255,120,50', w: 22 });
    c.fx.fx.embers(HX, HY - 120, 60, 340);
    c.fx.sfx('over');
    c.shake = Math.min(1, c.shake + 0.35);
    c.fx.toast(tr('sim.toast.overdrive'), 'ember');
    c.invalidateHeat();
    c.onAction?.({ t: 'skill', id: 'over' });
  } else {
    c.cds.ult = c.cdMax.ult;
    const id = c.hero!;
    c.fx.sfx('ult');
    c.shake = Math.min(1, c.shake + 0.3);
    const m = leaderMul(c) * chiefMul(c);
    // ultimates with an economic effect are applied by the server too (it checks the cooldown)
    if (id === 'oren' || id === 'dax' || id === 'lyra') c.onAction?.({ t: 'skill', id: 'ult' });
    if (id === 'bram') {
      c.fx.fx.ring({ x: P.x, y: P.y, r0: 20, r1: 240, dur: 0.6, c: '170,210,255', w: 20 });
      for (const e of alive)
        if (D2(P.x, P.y, e.x, e.y) < 260 * 260) {
          e.stun = 3;
          hitEnemy(c, e, 3 * m, P.x, P.y);
        }
    } else if (id === 'sera') {
      c.fx.fx.ring({ x: P.x, y: P.y - 10, r0: 20, r1: 280, dur: 0.7, c: '255,140,60', w: 28 });
      c.fx.fx.embers(P.x, P.y - 20, 90, 380);
      for (const e of alive) if (D2(P.x, P.y, e.x, e.y) < 300 * 300) hitEnemy(c, e, 8 * m, P.x, P.y);
      c.seraAura = 20;
      c.flash = 0.4;
      c.invalidateHeat();
    } else if (id === 'kaia') {
      for (const e of alive)
        if (D2(P.x, P.y, e.x, e.y) < 600 * 600) {
          c.fx.fx.zap(e.x, e.y - (isColossus(e) ? 140 : 14));
          hitEnemy(c, e, 6 * m, e.x, e.y - 100);
        }
      c.flash = 0.3;
      c.fx.sfx('zap');
    } else if (id === 'nika') {
      const tg = [...alive].sort((a, b) => D2(a.x, a.y, P.x, P.y) - D2(b.x, b.y, P.x, P.y)).slice(0, 10);
      for (let i = 0; i < 10; i++) {
        const e = tg[i % Math.max(1, tg.length)];
        if (e)
          c.bolts.push({ x: P.x, y: P.y - 40, tgt: e, dmg: 3 * m, col: '218,255,240', spd: 700, l: 1.6 });
      }
      c.fx.fx.ring({ x: P.x, y: P.y, r0: 10, r1: 120, dur: 0.4, c: '200,255,235', w: 10 });
    } else if (id === 'lyra') {
      P.hp = P.maxhp;
      for (const w of c.workers)
        if (w.sick) {
          w.sick = 0;
          w.state = 'seek';
        }
      c.fx.fx.ring({ x: P.x, y: P.y, r0: 10, r1: 300, dur: 0.8, c: '255,230,160', w: 20 });
      c.fx.toast(tr('sim.toast.healed'), 'good');
    } else if (id === 'oren') {
      c.fuel = c.fuelMax();
      c.fx.fx.ring({ x: HX, y: HY - 60, r0: 30, r1: 260, dur: 0.8, c: '255,200,120', w: 20 });
      c.fx.fx.embers(HX, HY - 80, 60, 260);
      c.fx.toast(tr('sim.toast.stoked'), 'ember');
    } else if (id === 'kenji') {
      // Ash Cyclone: a spinning slash, very strong but short reach
      c.fx.fx.ring({ x: P.x, y: P.y - 10, r0: 16, r1: 200, dur: 0.45, c: '255,90,70', w: 26 });
      c.fx.fx.ring({ x: P.x, y: P.y - 10, r0: 10, r1: 150, dur: 0.6, c: '255,200,150', w: 12 });
      c.fx.fx.embers(P.x, P.y - 20, 70, 300);
      for (const e of alive) if (D2(P.x, P.y, e.x, e.y) < 220 * 220) hitEnemy(c, e, 10 * m, P.x, P.y);
      c.shake = Math.min(1, c.shake + 0.2);
    } else if (id === 'solenne') {
      // Solar Flare: burns and blinds everything around her
      c.fx.fx.ring({ x: P.x, y: P.y - 30, r0: 20, r1: 320, dur: 0.8, c: '255,214,110', w: 30 });
      c.fx.fx.sparkle(P.x, P.y - 60, 40, '#fff2a8');
      c.fx.fx.embers(P.x, P.y - 40, 60, 320);
      for (const e of alive)
        if (D2(P.x, P.y, e.x, e.y) < 320 * 320) {
          e.stun = Math.max(e.stun, 2.5);
          hitEnemy(c, e, 5 * m, P.x, P.y);
        }
      c.flash = 0.45;
    } else if (id === 'torvin') {
      // Wolf Pack: wolves jump the closest enemies
      const tg = [...alive].sort((a, b) => D2(a.x, a.y, P.x, P.y) - D2(b.x, b.y, P.x, P.y)).slice(0, 6);
      for (const e of tg) {
        c.fx.fx.ring({ x: e.x, y: e.y, r0: 6, r1: 60, dur: 0.4, c: '230,240,248', w: 10 });
        c.fx.fx.puff(e.x, e.y - 10, 6, '#eef6ff');
        e.stun = Math.max(e.stun, 2);
        hitEnemy(c, e, 4 * m, P.x, P.y);
      }
      c.fx.fx.ring({ x: P.x, y: P.y, r0: 10, r1: 110, dur: 0.4, c: '200,220,235', w: 10 });
    } else if (id === 'zara') {
      // Firebomb: the giant flask bursts where the enemies are thickest near her
      const near = alive.filter((e) => D2(P.x, P.y, e.x, e.y) < 520 * 520);
      let bx = P.x;
      let by = P.y;
      let best = -1;
      for (const e of near) {
        const n = near.reduce((k, o) => k + (D2(e.x, e.y, o.x, o.y) < 200 * 200 ? 1 : 0), 0);
        if (n > best) {
          best = n;
          bx = e.x;
          by = e.y;
        }
      }
      c.fx.fx.ring({ x: bx, y: by, r0: 20, r1: 220, dur: 0.7, c: '150,255,110', w: 26 });
      c.fx.fx.sparkle(bx, by - 20, 30, '#c8ff9a');
      c.fx.fx.embers(bx, by - 10, 50, 260);
      for (const e of alive) if (D2(bx, by, e.x, e.y) < 230 * 230) hitEnemy(c, e, 7 * m, bx, by);
    } else if (id === 'ivy') {
      // Thorn Roots: everything in a wide circle is held in place
      c.fx.fx.ring({ x: P.x, y: P.y, r0: 20, r1: 360, dur: 0.9, c: '130,220,90', w: 22 });
      for (const e of alive)
        if (D2(P.x, P.y, e.x, e.y) < 360 * 360) {
          e.stun = Math.max(e.stun, 4);
          c.fx.fx.sparkle(e.x, e.y - 6, 6, '#c8ff9a');
          hitEnemy(c, e, 2 * m, P.x, P.y);
        }
    } else if (id === 'pip') {
      // Hot Stew: the Chief eats up; the splash scalds whoever is close
      P.hp = Math.min(P.maxhp, P.hp + P.maxhp * 0.6);
      c.fx.fx.ring({ x: P.x, y: P.y, r0: 10, r1: 180, dur: 0.6, c: '255,180,110', w: 18 });
      c.fx.fx.puff(P.x, P.y - 30, 12, '#fff4e6');
      for (const e of alive)
        if (D2(P.x, P.y, e.x, e.y) < 180 * 180) {
          e.stun = Math.max(e.stun, 1.5);
          hitEnemy(c, e, 2 * m, P.x, P.y);
        }
      c.fx.toast(tr('sim.toast.stew'), 'good');
    } else if (id === 'hal') {
      // Timber: one huge axe swing all round
      c.fx.fx.ring({ x: P.x, y: P.y - 6, r0: 14, r1: 190, dur: 0.5, c: '255,200,150', w: 24 });
      for (let k = 0; k < 14; k++) {
        const a = -Math.PI * (0.1 + (k / 13) * 0.8);
        c.fx.fx.particle({
          k: 'chip',
          x: P.x,
          y: P.y - 20,
          vx: Math.cos(a) * 160,
          vy: Math.sin(a) * 160,
          l: 0.6,
          m: 0.6,
          s: 2.5,
          c: '#d8a868',
          g: 420,
        });
      }
      for (const e of alive) if (D2(P.x, P.y, e.x, e.y) < 200 * 200) hitEnemy(c, e, 7 * m, P.x, P.y);
      c.shake = Math.min(1, c.shake + 0.25);
    } else if (id === 'finn') {
      // Flare Shot: a blinding flare over the town stuns everyone in a wide radius
      c.fx.fx.ring({ x: P.x, y: P.y - 80, r0: 10, r1: 440, dur: 0.9, c: '255,244,176', w: 18 });
      c.fx.fx.sparkle(P.x, P.y - 90, 36, '#fff4b0');
      for (const e of alive)
        if (D2(P.x, P.y, e.x, e.y) < 450 * 450) {
          e.stun = Math.max(e.stun, 3);
          hitEnemy(c, e, 1 * m, P.x, P.y);
        }
      c.flash = 0.5;
    } else if (id === 'dax') {
      let n = 0;
      for (const b of Object.values(c.B))
        if (b.build) {
          b.build.endAt -= 60000;
          n++;
        }
      if (c.resQ) {
        c.resQ.endAt -= 60000;
        n++;
      }
      c.fx.toast(
        n ? tr(n > 1 ? 'sim.toast.rushMany' : 'sim.toast.rushOne', { n }) : tr('sim.toast.rushNone'),
        'good',
      );
      updBuilds(c);
    }
  }
  return true;
}

export { applyResearch, DAX };
