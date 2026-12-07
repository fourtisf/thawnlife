/**
 * Lazy simulation. Every request advances the city from `lastTickAt` to `now` (server clock):
 *
 * - **Online** (the previous request was < 60 s ago, matching the prototype's offline threshold):
 *   integrate the same economy the client runs each frame — production, fuel burn and auto-feed,
 *   pylon buffers, meat eaten, Hope drift, furnace HP regen — in small steps, finishing timers and
 *   starting/ending blizzards at their exact timestamps.
 * - **Offline** (away ≥ 60 s): the prototype's `applySave` rule — building production for the time
 *   away at the offline efficiency (60 %, VIP 5: 100 %), capped (8 h, VIP 5: 12 h); fuel, meat and
 *   Hope are untouched and the blizzard countdown is frozen. Finished timers complete.
 *
 * The client clock is never trusted: all timestamps here come from the server.
 */
import { CITY } from '@thawline/content';
import {
  hopeStep,
  hopeTarget,
  meatPerSec,
  offlineWindow,
  rngFor,
  secondsPerFuel,
  stormDurationSec,
  stormReward,
  storyHope,
  upgradeStep,
  type BuildingKind,
  type HopeInputs,
} from '@thawline/shared';
import {
  activeBuilding,
  beds,
  fuelMaxOf,
  kindLvl,
  overActive,
  pacing,
  pylonState,
  pylons,
  rates,
  refreshWarm,
  vipLv,
} from './model';
import { grant } from './rewards';
import { regenArmyEnergy, settleArmy } from './army';
import type { CityAgg } from './types';
import { revealSpots } from './spots';

export const ONLINE_GAP_MS = CITY.offline.minSec * 1000;
const STEP = 0.25;

export function tickCity(a: CityAgg, now: number): void {
  const last = a.city.lastTickAt;
  if (now <= last) return;
  const offline = now - a.player.lastSeenAt >= ONLINE_GAP_MS;
  if (offline) offlineCatchUp(a, last, now);
  else integrate(a, last, now);
  a.city.lastTickAt = now;
  refreshWarm(a, now);
  revealSpots(a, now);
  regenArmyEnergy(a, now);
}

// ------------------------------------------------------------------ offline

function offlineCatchUp(a: CityAgg, last: number, now: number): void {
  // a storm that was running when the player left ends with its reward
  if (a.bliz.active) endStorm(a, Math.min(now, a.bliz.active.endAt));
  const r = rates(a, last);
  const ow = offlineWindow(vipLv(a));
  const secs = Math.min(ow.capSec, (now - last) / 1000);
  const builds = finishedTimerNames(a, now);
  const w = r.w * secs * ow.efficiency;
  const c = r.c * secs * ow.efficiency;
  const m = r.m * secs * ow.efficiency;
  a.acc.w += w;
  a.acc.c += c;
  a.acc.m += m;
  flushAcc(a);
  a.events.push({ type: 'offline', secs, eff: ow.efficiency, w, c, m, builds });
  // the calm countdown does not run while away (prototype keeps S.bliz.t); at least 60 s on return
  const remaining = Math.max(0, a.bliz.nextAt - last);
  a.bliz.nextAt = now + Math.max(60_000, remaining);
  finishTimers(a, now);
}

function finishedTimerNames(a: CityAgg, now: number): string[] {
  const out: string[] = [];
  for (const b of a.buildings.values())
    if (b.buildEndsAt !== null && b.buildEndsAt <= now)
      out.push(b.slot + (b.buildFirst ? '' : ` Lv.${b.buildToLvl}`));
  return out;
}

// ------------------------------------------------------------------ online integration

function nextBoundary(a: CityAgg, t: number, end: number): number {
  let n = end;
  for (const b of a.buildings.values())
    if (b.buildEndsAt !== null && b.buildEndsAt > t && b.buildEndsAt < n) n = b.buildEndsAt;
  if (a.resQ && a.resQ.endsAt > t && a.resQ.endsAt < n) n = a.resQ.endsAt;
  for (const q of [a.army.trainQ, a.army.healQ]) if (q && q.endAt > t && q.endAt < n) n = q.endAt;
  if (!a.bliz.active && a.bliz.nextAt > t && a.bliz.nextAt < n) n = a.bliz.nextAt;
  if (a.bliz.active && a.bliz.active.endAt > t && a.bliz.active.endAt < n) n = a.bliz.active.endAt;
  const od = a.acc.over ?? 0;
  if (od > t && od < n) n = od;
  return n;
}

function integrate(a: CityAgg, from: number, to: number): void {
  let t = from;
  finishTimers(a, t);
  stormEdges(a, t);
  while (t < to) {
    const seg = nextBoundary(a, t, to);
    while (t < seg) {
      const dtMs = Math.min(STEP * 1000, seg - t);
      economyStep(a, dtMs / 1000, t);
      t += dtMs;
    }
    finishTimers(a, t);
    stormEdges(a, t);
    // overdrive ending shrinks the heat radius
    if ((a.acc.over ?? 0) === t) refreshWarm(a, t);
  }
}

function economyStep(a: CityAgg, dt: number, now: number): void {
  const C = a.city;
  const fm = fuelMaxOf(a);
  if (C.fuel > fm) C.fuel = fm;
  const F = CITY.furnace;
  const fuelBefore = C.fuel;
  a.acc.burn +=
    (dt * F.burnIntervalSec) /
    secondsPerFuel({
      overdrive: overActive(a, now),
      oren: a.army.leader === 'oren',
      alloyLvl: a.research.alloy ?? 0,
      hearthLaw: a.laws.has('hearth'),
    });
  if (a.acc.burn >= F.burnIntervalSec) {
    a.acc.burn -= F.burnIntervalSec;
    if (C.fuel > 0) {
      C.fuel--;
      if (C.fuel === 0) a.events.push({ type: 'furnace.out' });
    }
  }
  a.acc.feed -= dt;
  if (a.acc.feed <= 0 && C.fuel < fm - 0.5 && C.coal > 0) {
    a.acc.feed = F.autoFeedSec;
    C.coal--;
    C.fuel++;
  }
  // pylon coal buffers
  const PY = CITY.pylon;
  let pylonFlip = false;
  for (const b of pylons(a)) {
    if (!b.built) continue;
    const s = pylonState(a, b.slot);
    const was = s.buf > 0;
    s.cd += dt;
    if (s.cd >= PY.burnEverySec) {
      s.cd -= PY.burnEverySec;
      if (s.buf > 0) s.buf--;
    }
    if (s.buf < PY.bufferMax && C.coal > 0) {
      s.pull += dt;
      if (s.pull > PY.pullEverySec) {
        s.pull = 0;
        C.coal--;
        s.buf++;
      }
    }
    if (was !== s.buf > 0) pylonFlip = true;
  }
  // production
  const r = rates(a, now);
  a.acc.w += r.w * dt;
  a.acc.c += r.c * dt;
  a.acc.m += r.m * dt;
  flushAcc(a);
  // food
  const frugal = a.survivors.filter((s) => s.trait === 'Frugal').length;
  a.acc.eat += meatPerSec(a.survivors.length, frugal, a.laws.has('soup'), kindLvl(a, 'cookhouse')) * dt;
  while (a.acc.eat >= 1) {
    a.acc.eat -= 1;
    if (C.meat > 0) C.meat--;
  }
  // furnace HP regen while calm
  const maxHp = furnaceMaxHp(C.furnaceLvl);
  if (C.furnaceHp < maxHp && !a.bliz.active)
    C.furnaceHp = Math.min(maxHp, C.furnaceHp + F.hpRegenPerSec * dt);
  // hope, one step per whole second
  a.acc.hope += dt;
  while (a.acc.hope >= 1) {
    a.acc.hope -= 1;
    C.hope = hopeStep(C.hope, hopeTarget(hopeInputsOf(a, now)));
  }
  if (fuelBefore > 0 !== C.fuel > 0 || pylonFlip) refreshWarm(a, now);
}

/** What the town's Hope moves toward depends on (the client's `hopeInputs`). */
export function hopeInputsOf(a: CityAgg, now: number): HopeInputs {
  const C = a.city;
  return {
    laws: a.laws,
    survivors: a.survivors.length,
    cheerful: a.survivors.filter((s) => s.trait === 'Cheerful').length,
    sick: a.survivors.filter((s) => s.sickUntil !== null && s.sickUntil > now).length,
    beds: beds(a),
    fuel: C.fuel,
    meat: C.meat,
    storm: !!a.bliz.active,
    overdrive: overActive(a, now),
    storyHope: a.world ? storyHope(a.world.data) : 0,
    hallLvl: kindLvl(a, 'hall'),
  };
}

function flushAcc(a: CityAgg): void {
  const C = a.city;
  for (const k of ['w', 'c', 'm'] as const) {
    if (a.acc[k] >= 1) {
      const n = Math.floor(a.acc[k]);
      a.acc[k] -= n;
      if (k === 'w') C.wood += n;
      else if (k === 'c') C.coal += n;
      else C.meat += n;
    }
  }
}

export const furnaceMaxHp = (lvl: number): number =>
  lvl === 1 ? CITY.start.furnaceHp : CITY.furnace.hpBase + CITY.furnace.hpPerLvl * lvl;

// ------------------------------------------------------------------ timers

export function finishTimers(a: CityAgg, now: number): void {
  for (const b of a.buildings.values()) {
    if (b.buildEndsAt === null || b.buildEndsAt > now) continue;
    const first = b.buildFirst;
    b.lvl = b.buildToLvl ?? b.lvl + 1;
    b.built = true;
    b.buildEndsAt = null;
    b.buildToLvl = null;
    b.buildTotalMs = null;
    b.buildFirst = false;
    a.dirtyBuildings.add(b.slot);
    if (b.slot === 'furnace') {
      a.city.furnaceLvl = b.lvl;
      a.city.furnaceHp = furnaceMaxHp(b.lvl);
      a.city.fuel = Math.min(fuelMaxOf(a), a.city.fuel + 10);
    }
    if (first && b.kind === 'pylon') pylonState(a, b.slot).buf = CITY.pylon.initialBuffer;
    a.stats.st2 ??= {};
    a.stats.st2.builds = (a.stats.st2.builds ?? 0) + 1;
    a.events.push({ type: 'timer.done', kind: 'build', ref: b.slot, lvl: b.lvl });
    refreshWarm(a, now);
  }
  if (a.resQ && a.resQ.endsAt <= now) {
    const q = a.resQ;
    a.research[q.techId] = q.toLvl;
    a.dirtyResearch.add(q.techId);
    a.resQ = null;
    a.resQChanged = true;
    a.stats.research++;
    a.events.push({ type: 'timer.done', kind: 'research', ref: q.techId, lvl: q.toLvl });
    refreshWarm(a, now);
  }
  settleArmy(a, now);
}

/** Next level's max for a building kind (helper for actions). */
export const hasNextLevel = (kind: string, lvl: number): boolean => !!upgradeStep(kind as BuildingKind, lvl);

// ------------------------------------------------------------------ blizzards

function stormEdges(a: CityAgg, t: number): void {
  if (!a.bliz.active && t >= a.bliz.nextAt) {
    const level = a.bliz.level;
    const startAt = a.bliz.nextAt;
    const endAt = startAt + stormDurationSec(level, pacing(a)) * 1000;
    a.bliz.active = { startAt, endAt, level, kills: 0 };
    a.events.push({ type: 'storm.start', level, endAt });
    refreshWarm(a, t);
  }
  if (a.bliz.active && t >= a.bliz.active.endAt) endStorm(a, a.bliz.active.endAt);
}

/** Storm rewards do not depend on kills (prototype `endStorm`); the furnace must merely survive. */
export function endStorm(a: CityAgg, at: number): void {
  const s = a.bliz.active;
  if (!s) return;
  const reward = stormReward(s.level, a.meta.passPrem);
  grant(a, reward, 'storm', `L${s.level}`);
  a.stats.storms++;
  a.bliz.active = null;
  a.bliz.level = s.level + 1;
  const [lo, hi] = pacing(a).blizzardIntervalSec;
  const rng = rngFor(a.seed, `bliz:${s.level}`);
  a.bliz.nextAt = at + (lo + rng() * (hi - lo)) * 1000;
  a.events.push({ type: 'storm.end', level: s.level, reward });
  refreshWarm(a, at);
}

export { activeBuilding };
