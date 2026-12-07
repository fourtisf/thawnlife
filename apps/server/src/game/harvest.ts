/**
 * Batched hand-gathering reports. Chopping, mining and carrying run on the client for feel; every
 * ~10 s (or on deposit) the client reports what was taken from which spot and what was delivered.
 * The server validates against plausibility caps and clamps instead of trusting the numbers:
 *
 * - actions per second from the swing durations (Chief) and survivor work time, with slack + burst;
 * - each spot must exist, stand on warm ground and still hold logs/coal (server-tracked regrowth);
 * - deliveries can never exceed what was gathered and not yet delivered (`pack*`);
 * - chests must be discovered and unopened; loot is rolled here with a logged server seed;
 * - beast kills are rate-capped; the gem drop chance is rolled here.
 */
import { randomInt } from 'node:crypto';
import { CITY } from '@thawline/content';
import { bannerHero, carryCap, clamp, gatherMul, mulberry32, randInt } from '@thawline/shared';
import { z } from 'zod';
import { grant, type Reward } from './rewards';
import { pacing } from './model';
import { coalHarvestable, takeCoal, takeLogs, treeHarvestable } from './spots';
import type { CityAgg } from './types';
import { layoutFor } from './world';

const idx = z.number().int().min(0).max(10_000);
export const HarvestReport = z.object({
  /** Monotonic per player; a repeated or older seq is acknowledged without being applied. */
  seq: z.number().int().min(1),
  /** [treeIndex, logs] */
  chops: z
    .array(z.tuple([idx, z.number().int().min(1).max(CITY.gather.logsPerTree)]))
    .max(400)
    .default([]),
  /** [coalIndex, units] */
  mines: z
    .array(z.tuple([idx, z.number().int().min(1).max(CITY.gather.coalPerRichRock)]))
    .max(400)
    .default([]),
  /** How many of the chops/mines the Chief made himself (quest and achievement stats count these). */
  chiefChops: z.number().int().min(0).default(0),
  chiefMines: z.number().int().min(0).default(0),
  /** Items dropped at the furnace / stockpile (a coal lump is worth `coalPerLump` coal). */
  delivered: z.object({ w: z.number().int().min(0), c: z.number().int().min(0) }).default({ w: 0, c: 0 }),
  /** Chests the Chief walked up to. */
  chests: z.array(idx).max(50).default([]),
  kills: z
    .object({ wolf: z.number().int().min(0), wraith: z.number().int().min(0) })
    .default({ wolf: 0, wraith: 0 }),
});
export type HarvestReport = z.infer<typeof HarvestReport>;

export interface HarvestResult {
  duplicate: boolean;
  /** True when anything in the report was reduced. */
  clamped: boolean;
  accepted: { wood: number; coal: number; deliveredW: number; deliveredC: number; kills: number };
  chests: { idx: number; reward: Reward }[];
  rngSeed: number;
}

export const HARVEST_MAX_WINDOW_SEC = 120;
const SLACK = 1.35;
const BURST_ACTIONS = 8;

export function maxActions(a: CityAgg, windowSec: number, now: number): number {
  const G = CITY.gather;
  const mul = gatherMul(a.research.axes ?? 0, a.army.leader === 'bram', a.army.skin === 'pine');
  const chiefRate = mul / Math.min(G.treeDurSec, G.coalDurSec);
  const working = a.survivors.filter((s) => !(s.sickUntil !== null && s.sickUntil > now)).length;
  const workerRate = working / CITY.survivors.workSec;
  return Math.ceil((chiefRate + workerRate) * windowSec * SLACK) + BURST_ACTIONS;
}

/** Most items that can be in transit at once (the Chief's pack plus every survivor's load). */
export function packLimit(a: CityAgg): number {
  return carryCap(a.research.pack ?? 0, a.meta.starter) + a.survivors.length * CITY.survivors.strongCarry + 4;
}

export function applyHarvest(a: CityAgg, r: HarvestReport, now: number): HarvestResult {
  const C = a.city;
  const rngSeed = randomInt(2 ** 31);
  const out: HarvestResult = {
    duplicate: false,
    clamped: false,
    accepted: { wood: 0, coal: 0, deliveredW: 0, deliveredC: 0, kills: 0 },
    chests: [],
    rngSeed,
  };
  if (r.seq <= C.harvestSeq) {
    out.duplicate = true;
    return out;
  }
  const windowSec = clamp((now - C.lastHarvestAt) / 1000, 0, HARVEST_MAX_WINDOW_SEC);
  let budget = maxActions(a, windowSec, now);
  const want = r.chops.reduce((s, x) => s + x[1], 0) + r.mines.reduce((s, x) => s + x[1], 0);
  for (const [i, n] of r.chops) {
    if (budget <= 0) break;
    if (!treeHarvestable(a, i)) continue;
    const got = takeLogs(a, i, Math.min(n, budget), now);
    budget -= got;
    out.accepted.wood += got;
  }
  for (const [i, n] of r.mines) {
    if (budget <= 0) break;
    if (!coalHarvestable(a, i)) continue;
    const got = takeCoal(a, i, Math.min(n, budget), now);
    budget -= got;
    out.accepted.coal += got;
  }
  if (out.accepted.wood + out.accepted.coal < want) out.clamped = true;

  // items in transit, bounded so a client cannot bank a hoard to "deliver" later
  const lim = packLimit(a);
  C.packWood = Math.min(lim, C.packWood + out.accepted.wood);
  C.packCoal = Math.min(lim, C.packCoal + out.accepted.coal);
  const dw = Math.min(r.delivered.w, C.packWood);
  const dc = Math.min(r.delivered.c, C.packCoal);
  if (dw < r.delivered.w || dc < r.delivered.c) out.clamped = true;
  C.packWood -= dw;
  C.packCoal -= dc;
  C.wood += dw;
  C.coal += dc * CITY.gather.coalPerLump;
  out.accepted.deliveredW = dw;
  out.accepted.deliveredC = dc;

  a.stats.wood += Math.min(r.chiefChops, out.accepted.wood);
  a.stats.mined += Math.min(r.chiefMines, out.accepted.coal);
  a.stats.fed += dc;

  const rng = mulberry32(rngSeed);
  // chests: discovered, not yet opened
  const CH = CITY.chests;
  const L = layoutChests(a);
  for (const i of new Set(r.chests)) {
    if (a.spots.ch[i] !== 1) {
      out.clamped = true;
      continue;
    }
    a.spots.ch[i] = 3;
    a.stats.chests++;
    const big = !!L[i]?.big;
    let reward: Reward;
    if (big)
      reward = {
        g: randInt(rng, CH.big.gems[0], CH.big.gems[1]),
        t: CH.big.tomes,
        s5: CH.big.s5,
        sh: { [bannerHero(now, pacing(a).bannerRotationSec)]: CH.big.bannerShards },
      };
    else {
      reward = {
        g: randInt(rng, CH.small.gems[0], CH.small.gems[1]),
        w: randInt(rng, CH.small.wood[0], CH.small.wood[1]),
        t: randInt(rng, CH.small.tomes[0], CH.small.tomes[1]),
      };
      if (rng() < CH.small.s5Chance) reward.s5 = 1;
    }
    grant(a, reward, 'chest', `${i}:rng${rngSeed}`);
    out.chests.push({ idx: i, reward });
  }

  // kills: at most one every 1.2 s of the window (+2), wraiths only during a storm
  const K = CITY.kills;
  const killCap = Math.floor(windowSec / 1.2) + 2;
  const wolves = Math.min(r.kills.wolf, killCap);
  const wraiths = a.bliz.active
    ? Math.min(r.kills.wraith, Math.max(0, killCap - wolves), a.bliz.active.level)
    : 0;
  if (wolves < r.kills.wolf || wraiths < r.kills.wraith) out.clamped = true;
  const kr: Reward = { m: wolves * K.wolfMeat };
  let gems = 0;
  for (let k = 0; k < wolves; k++) if (rng() < K.gemChance) gems += K.gems;
  for (let k = 0; k < wraiths; k++) if (rng() < K.wraithGemChance) gems += K.wraithGems;
  if (gems) kr.g = gems;
  if (wolves + wraiths > 0) grant(a, kr, 'kills', `rng${rngSeed}`);
  a.stats.kills += wolves + wraiths;
  if (a.bliz.active) a.bliz.active.kills += wolves + wraiths;
  out.accepted.kills = wolves + wraiths;

  C.harvestSeq = r.seq;
  C.lastHarvestAt = now;
  return out;
}

const layoutChests = (a: CityAgg) => layoutFor(a.seed).chests;
