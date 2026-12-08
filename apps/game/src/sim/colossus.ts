/**
 * The Frost Colossus city fight (M5, prototype `updColossus` / `startColossus` / `endColossus`).
 *
 * The schedule is a shared `ColossusState`: online it comes from the server sync (`alliance.colossus`),
 * in local play it lives in the save and runs the shared `settleColossus`. A fight lasts 60 s; every
 * hit scores `round(d × 820 × (0.9…1.1))`, the Colossus slams every 4.5 s after a 1.2 s warning, and
 * alliance members' bolts rain in (cosmetic: they never count toward the tier). The end hands the
 * damage to `c.onColossusEnd`, which finishes it with the server or locally.
 */
import { CITY, t as tr } from '@thawline/content';
import {
  D2,
  HX,
  HY,
  colossusDamageCap,
  colossusPhase,
  colossusTier,
  settleColossus,
  type HeroId,
} from '@thawline/shared';
import { fmtN } from '../hud/format';
import type { City } from './city';
import type { ColossusActor, Target } from './types';

const COL = CITY.colossus;

/** Where the Colossus stands (prototype `COLPOS`). */
export const COLPOS = { x: HX + COL.dx, y: HY + COL.dy } as const;

/** Seconds of warning before a fight (toast). */
export const COL_WARN_SEC = 30;

export interface ColossusFight {
  /** Fight number (schedule `n`) of the current or last fight. */
  n: number;
  actor: ColossusActor | null;
  /** End of the current fight (ms, `c.now()` clock). */
  endAt: number;
  /** My damage and the alliance members' (cosmetic) damage. */
  dmg: number;
  ally: number;
  slamT: number;
  warnT: number;
  allyT: number;
  /** Fight numbers already warned about / fought (or missed) on this device. */
  warned: number;
  fought: number;
}

export const newFight = (): ColossusFight => ({
  n: -1,
  actor: null,
  endAt: 0,
  dmg: 0,
  ally: 0,
  slamT: 0,
  warnT: 0,
  allyT: 0,
  warned: -1,
  fought: -1,
});

/** What a finished fight reports (my damage only counts toward the tier). */
export interface ColossusEnd {
  n: number;
  dmg: number;
  ally: number;
  tier: number;
}

const rand = (c: City, a: number, b: number) => a + c.rand() * (b - a);

/** Everything torch bolts, towers and skills may target (the Colossus joins while it is live). */
export function targets(c: City): Target[] {
  const a = c.col.actor;
  return a && !a.dead ? [...c.enemies, a] : c.enemies;
}

export const isColossus = (e: Target): e is ColossusActor => e.kind === 'colossus';

/** Seconds until the next fight (null while locked or switched off), or 0 while it is live. */
export function colossusIn(c: City): number | null {
  const s = c.colossus;
  if (c.col.actor) return 0;
  if (!COL.enabled || s.at === null) return null;
  return Math.max(0, (s.at - c.now()) / 1000);
}

/** Seconds left in the current fight (0 when none). */
export const colossusLeft = (c: City): number =>
  c.col.actor ? Math.max(0, (c.col.endAt - c.now()) / 1000) : 0;

/**
 * Local play: the most damage a fight can score with this city's torch, towers and leader (shared
 * `colossusDamageCap`, as the server computes it). Online the server sends its cap.
 */
export function localColossusCap(c: City, heroMul: number, chiefMul = 1): number {
  return colossusDamageCap({
    torchLv: c.res.torch,
    arrowsLv: c.res.arrows,
    towers: c
      .towers()
      .filter((b) => b.built)
      .map((b) => b.lvl),
    hero: (c.hero as HeroId | null) ?? null,
    heroMul: c.hero ? heroMul : 1,
    chiefMul,
  });
}

/**
 * Score a hit on the Colossus (prototype `hitEnemy` colossus branch). Members' bolts (`who: 'ally'`)
 * go to the alliance total and never to mine. Returns the points scored.
 */
export function scoreColossus(c: City, d: number, who?: 'ally'): number {
  const F = c.col;
  const e = F.actor;
  if (!e || e.dead) return 0;
  const pts = Math.round(d * COL.damagePerHit * (1 - COL.hitJitter + c.rand() * 2 * COL.hitJitter));
  if (who === 'ally') F.ally += pts;
  else {
    F.dmg += pts;
    c.fx.float(e.x + rand(c, -50, 50), e.y - rand(c, 120, 200), fmtN(pts), '#ffd6a8', pts > 3000);
  }
  e.hit = 1;
  c.fx.fx.sparkle(e.x + rand(c, -30, 30), e.y - rand(c, 60, 160), 3, '#cfeeff');
  return pts;
}

/**
 * Per-frame schedule and fight. `combat` is false while a modal is open (the schedule still runs,
 * a fight in progress keeps its clock and ends on time). `hurt` is `hurtPlayer` (passed in so this
 * module does not import the systems).
 */
export function updColossus(c: City, dt: number, combat: boolean, hurt: (c: City, d: number) => void): void {
  const F = c.col;
  const s = c.colossus;
  const now = c.now();
  if (F.actor) {
    if (now >= F.endAt) endColossus(c);
    else if (combat) fight(c, dt, hurt);
    return;
  }
  // switched off (CITY.colossus.enabled): it never wakes; a fight already on still runs out
  if (!COL.enabled) return;
  if (!c.serverAuth) settleColossus(s, now, c.quest, c.pacing);
  if (s.at === null || c.quest < COL.startQuest) return;
  const ph = colossusPhase(s, now);
  if (ph === 'idle') {
    if (s.at - now <= COL_WARN_SEC * 1000 && F.warned !== s.n) {
      F.warned = s.n;
      c.fx.toast(tr('col.warn'), 'bad');
    }
  } else if (ph === 'live' && F.fought !== s.n && combat) startColossus(c);
}

/** Start the fight of the current schedule (prototype `startColossus`). */
export function startColossus(c: City): void {
  const s = c.colossus;
  const F = c.col;
  if (s.at === null) return;
  F.n = s.n;
  F.fought = s.n;
  F.warned = s.n;
  F.endAt = Math.max(c.now() + 1000, s.at + COL.durationSec * 1000);
  F.dmg = 0;
  F.ally = 0;
  F.slamT = 4;
  F.warnT = 0;
  F.allyT = 1;
  F.actor = { kind: 'colossus', x: COLPOS.x, y: COLPOS.y, dead: false, hit: 0, ph: 0, stun: 0 };
  const ally = !!c.ally?.id;
  c.fx.banner(tr('col.banner'), tr(ally ? 'col.bannerSubAlly' : 'col.bannerSub'), 'ice');
  c.fx.sfx('storm');
  c.fx.fx.shards(COLPOS.x, COLPOS.y - 100, 40);
}

function fight(c: City, dt: number, hurt: (c: City, d: number) => void): void {
  const F = c.col;
  const e = F.actor!;
  e.ph += dt;
  e.hit = Math.max(0, e.hit - dt * 4);
  if (F.warnT > 0) {
    F.warnT -= dt;
    if (F.warnT <= 0) slam(c, e, hurt);
  } else {
    F.slamT -= dt;
    if (F.slamT <= 0) F.warnT = COL.slamWarnSec;
  }
  if (c.ally?.id) {
    F.allyT -= dt;
    if (F.allyT <= 0) {
      F.allyT = rand(c, 0.45, 1.0);
      c.bolts.push({
        x: e.x + rand(c, -700, 700),
        y: e.y - rand(c, 420, 620),
        tgt: e,
        dmg: rand(c, 20, 48) * (1 + 0.15 * Math.max(0, F.n)),
        col: '150,210,255',
        spd: 900,
        l: 2,
        who: 'ally',
      });
      const names = c.allyNames;
      if (names.length && c.rand() < 0.25) {
        const who = names[Math.floor(c.rand() * names.length)] ?? names[0]!;
        c.fx.float(
          e.x + rand(c, -90, 90),
          e.y - rand(c, 220, 260),
          tr('col.allyHit', { name: who }),
          '#9fdcff',
        );
      }
    }
  }
}

function slam(c: City, e: ColossusActor, hurt: (c: City, d: number) => void): void {
  c.fx.fx.ring({ x: e.x, y: e.y, r0: 20, r1: COL.slamRadius + 10, dur: 0.5, c: '190,235,255', w: 22 });
  c.fx.fx.shards(e.x, e.y, 24);
  c.shake = Math.min(1, c.shake + 0.4);
  if (c.near(e.x, e.y)) c.fx.sfx('slam');
  const P = c.P;
  if (D2(P.x, P.y, e.x, e.y) < COL.slamRadius * COL.slamRadius) hurt(c, COL.slamDmg);
  c.col.slamT = COL.slamEverySec;
  c.zk = Math.max(c.zk, 0.035);
  c.hitStop = 0.08;
}

/** End the fight (prototype `endColossus`): the Colossus shatters and the damage is reported. */
export function endColossus(c: City): ColossusEnd | null {
  const F = c.col;
  const e = F.actor;
  if (!e) return null;
  e.dead = true;
  F.actor = null;
  c.fx.fx.shards(e.x, e.y - 100, 50);
  c.fx.fx.puff(e.x, e.y - 60, 30);
  for (let i = c.bolts.length - 1; i >= 0; i--) if (c.bolts[i]!.tgt === e) c.bolts.splice(i, 1);
  const end: ColossusEnd = { n: F.n, dmg: F.dmg, ally: F.ally, tier: colossusTier(F.dmg) };
  c.onColossusEnd?.(end);
  return end;
}

/**
 * Debug / e2e: make the next fight start now (local play moves the schedule; online only the
 * device's view of it, and the server refuses a finish for a fight it did not schedule).
 */
export function forceColossus(c: City): void {
  const s = c.colossus;
  if (c.col.actor) return;
  s.at = c.now() - 50;
  c.col.fought = s.n - 1;
}
