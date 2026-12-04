/**
 * Alliance rules (M5): techs, donations, helps, gifts, Titan rally damage and rewards, and the
 * Frost Colossus (schedule, tiers, rewards and a damage cap). Pure functions over plain JSON; the
 * server and local play run the same code. Constants come from `@thawline/content` (ALLIANCE,
 * CITY.colossus, pacing).
 */
import {
  ALLIANCE,
  ALLIANCE_TECH_IDS,
  CITY,
  GAME_DATA,
  type AllianceTechId,
  type HeroId,
  type Pacing,
} from '@thawline/content';
import type { FightResult } from '../army/rules';
import { randInt, rngFor, type Rng } from '../rng';

export class AllianceError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}
const fail = (code: string): never => {
  throw new AllianceError(code);
};

// ------------------------------------------------------------------ techs and donations

export type TechLevels = Record<AllianceTechId, number>;
export const noTech = (): TechLevels => ({ hearth: 0, iron: 0, roads: 0, aid: 0 });

export interface TechRow {
  lv: number;
  prog: number;
}

/** Progress for the next level (prototype `atNeed`). */
export const techNeed = (lv: number): number => ALLIANCE.tech.need.base + ALLIANCE.tech.need.perLvl * lv;
/** Wood per donation at this tech level. */
export const donateWood = (lv: number): number =>
  ALLIANCE.donate.wood.base + ALLIANCE.donate.wood.perLvl * lv;
export const techBonus = (id: AllianceTechId, lv: number): number => ALLIANCE.tech.perLvl[id] * lv;
export const isTechId = (id: string): id is AllianceTechId => (ALLIANCE_TECH_IDS as string[]).includes(id);

/** A player's donation stock (prototype `adon`, `adonAt`). */
export interface DonationStock {
  don: number;
  donAt: number;
}

/** Refill donations: one every `regenSec`, at most `max` (prototype `updAlly`). */
export function regenDonations(s: DonationStock, now: number): void {
  const per = ALLIANCE.donate.regenSec * 1000;
  if (s.don >= ALLIANCE.donate.max) {
    s.don = ALLIANCE.donate.max;
    s.donAt = now;
    return;
  }
  const n = Math.floor((now - s.donAt) / per);
  if (n > 0) {
    s.don = Math.min(ALLIANCE.donate.max, s.don + n);
    s.donAt = s.don >= ALLIANCE.donate.max ? now : s.donAt + n * per;
  }
}

export interface DonateResult {
  tech: AllianceTechId;
  wood: number;
  coins: number;
  /** New level when this donation completed one. */
  levelUp: number | null;
  row: TechRow;
}

/**
 * Donate to a tech (prototype `wireAlly` donate): wood `300 + 150·lv`, +12 progress, +15 coins.
 * Progress resets to 0 on a level-up. The caller pays the wood and adds the coins.
 */
export function donate(
  row: TechRow,
  id: AllianceTechId,
  stock: DonationStock,
  wood: number,
  now: number,
): DonateResult {
  regenDonations(stock, now);
  if (row.lv >= ALLIANCE.tech.max) fail('tech_max');
  if (stock.don < 1) fail('no_donations');
  const cost = donateWood(row.lv);
  if (wood < cost) fail('not_enough_wood');
  if (stock.don >= ALLIANCE.donate.max) stock.donAt = now;
  stock.don -= 1;
  row.prog += ALLIANCE.donate.progress;
  let levelUp: number | null = null;
  if (row.prog >= techNeed(row.lv)) {
    row.prog = 0;
    row.lv += 1;
    levelUp = row.lv;
  }
  return { tech: id, wood: cost, coins: ALLIANCE.donate.coins, levelUp, row };
}

// ------------------------------------------------------------------ helps and gifts

/** Time one help takes off a timer (prototype `updBuilds`): 5% (+2% per Mutual Aid), ≥ 10 s. */
export const helpCutMs = (totalMs: number, aidLv: number): number =>
  Math.max(totalMs * (ALLIANCE.help.cutBase + ALLIANCE.tech.perLvl.aid * aidLv), ALLIANCE.help.minSec * 1000);

export interface GiftRoll {
  g: number;
  s5: number;
}

/** Open `n` gifts (prototype `claimGift`): 10–30 gems each, one 5-min speed-up at 50%. */
export function rollGifts(seed: number, n: number): GiftRoll {
  const r: Rng = rngFor(seed, 'gifts');
  let g = 0;
  for (let i = 0; i < n; i++) g += randInt(r, ALLIANCE.gifts.gems[0], ALLIANCE.gifts.gems[1]);
  const s5 = n > 0 && r() < ALLIANCE.gifts.s5Chance ? 1 : 0;
  return { g, s5 };
}

// ------------------------------------------------------------------ names and chat

/** Control and format characters (zero-width, bidi overrides, BOM). */
const CTRL = /[\p{Cc}\p{Cf}]/gu;

/** Alliance tag: 3 letters or digits, upper-cased. Null when invalid. */
export function cleanTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.trim().toUpperCase();
  return new RegExp(`^[A-Z0-9]{${ALLIANCE.tag.len}}$`).test(t) ? t : null;
}

/** Alliance name: 3–20 characters of letters, digits, spaces and simple punctuation. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const n = raw.replace(CTRL, '').replace(/\s+/g, ' ').trim();
  if (n.length < ALLIANCE.name.min || n.length > ALLIANCE.name.max) return null;
  return /^[\p{L}\p{N} '\-_.!&]+$/u.test(n) ? n : null;
}

/** Free text (chat, description): control characters removed, whitespace collapsed, trimmed. */
export function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(CTRL, '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return [...s].slice(0, max).join('');
}

export const cleanChat = (raw: unknown): string | null => cleanText(raw, ALLIANCE.chat.maxLen);

// ------------------------------------------------------------------ Titan rally

export type RallyReward = Partial<Record<'a' | 'g' | 'w' | 'c' | 'xp' | 'pf' | 't' | 'acoin', number>>;

/** Rally damage (prototype): `round(dA × (win ? 1.6 : 1) × 40)`. */
export const rallyDamage = (r: Pick<FightResult, 'dA' | 'win'>): number =>
  Math.round(r.dA * (r.win ? ALLIANCE.rally.winMul : 1) * ALLIANCE.rally.dmgMul);

/** Damage tier 1–4: one more for each threshold the damage is above. */
export const rallyTier = (dmg: number): number => 1 + ALLIANCE.rally.tiers.filter((t) => dmg > t).length;

/** Rally reward for a tier (prototype), with the kill bonus, plus the rally's alliance coins. */
export function rallyReward(tier: number, kill: boolean): RallyReward {
  const out: RallyReward = {};
  for (const [k, f] of Object.entries(ALLIANCE.rally.reward) as [
    keyof RallyReward,
    { base: number; per: number },
  ][])
    out[k] = f.base + f.per * tier;
  if (kill)
    for (const [k, n] of Object.entries(ALLIANCE.rally.killBonus) as [keyof RallyReward, number][])
      out[k] = (out[k] ?? 0) + n;
  out.acoin = ALLIANCE.coins.rally;
  return out;
}

/** UTC day key for daily counters. */
export const dayKey = (now: number): string => new Date(now).toISOString().slice(0, 10);

/** Rallies a player may still start or join today (`null` = unlimited, demo pacing). */
export function ralliesLeft(pacing: Pacing, day: { day: string; n: number }, now: number): number | null {
  if (pacing.titanRalliesPerDay === null) return null;
  const used = day.day === dayKey(now) ? day.n : 0;
  return Math.max(0, pacing.titanRalliesPerDay - used);
}

// ------------------------------------------------------------------ Frost Colossus

const COL = CITY.colossus;

export interface ColossusReward {
  g: number;
  t: number;
  s5: number;
  sh?: Partial<Record<HeroId, number>>;
}

/** Tier 0–5: thresholds reached (prototype `COLTIERS.filter(t => dmg >= t).length`). */
export const colossusTier = (dmg: number): number => COL.tiers.filter((t) => dmg >= t).length;

/** Reward for a tier (prototype `endColossus`); tier ≥ 3 adds banner-hero shards. */
export function colossusReward(tier: number, bannerHero: HeroId): ColossusReward {
  const R = COL.reward;
  const r: ColossusReward = { g: R.gBase + R.gPer * tier, t: R.tBase + R.tPer * tier, s5: R.s5Per * tier };
  if (tier >= R.shardsFrom) r.sh = { [bannerHero]: R.shardsPer * tier };
  return r;
}

/**
 * Per-city Colossus schedule. `at` is when the next (or current) fight starts; null until it is
 * armed (quest ≥ 11). `n` counts fights, so a finish names the fight it belongs to.
 */
export interface ColossusState {
  n: number;
  at: number | null;
  best: number;
}

export const newColossus = (): ColossusState => ({ n: 0, at: null, best: 0 });

/** How long after a fight's end a finish is still accepted (network, backgrounding). */
export const COLOSSUS_GRACE_SEC = 120;
/** A finish may arrive this much before the 60 s are up (clock skew). */
export const COLOSSUS_EARLY_SEC = 5;

export type ColossusPhase = 'locked' | 'idle' | 'live' | 'ended';

export function colossusPhase(s: ColossusState, now: number): ColossusPhase {
  if (s.at === null) return 'locked';
  if (now < s.at) return 'idle';
  if (now < s.at + COL.durationSec * 1000) return 'live';
  return 'ended';
}

/**
 * Arm the schedule once the quest chain reaches the Colossus (first wait ≤ 240 s), and roll past
 * fights that were missed (no finish within the grace window). True when it changed.
 */
export function settleColossus(s: ColossusState, now: number, questIdx: number, pacing: Pacing): boolean {
  const interval = pacing.colossusIntervalSec * 1000;
  if (s.at === null) {
    if (questIdx < COL.startQuest) return false;
    s.at = now + Math.min(interval, COL.firstDelaySec * 1000);
    return true;
  }
  const cycle = COL.durationSec * 1000 + interval;
  const late = now - (s.at + COL.durationSec * 1000 + COLOSSUS_GRACE_SEC * 1000);
  if (late <= 0) return false;
  const k = Math.ceil(late / cycle);
  s.at += k * cycle;
  s.n += k;
  return true;
}

/** Leader hero, research and towers: everything that hits the Colossus. */
export interface ColossusCapInput {
  torchLv: number;
  arrowsLv: number;
  /** Levels of the built watchtowers. */
  towers: number[];
  hero: HeroId | null;
  /** Leader hero multiplier (`heroMul(lvl, stars)`), 1 without a hero. */
  heroMul: number;
  /** The Chief's own hits (torch, Flare, hero skill): `chiefDamageMul` (M10); 1 by default. */
  chiefMul?: number;
}

/** Ultimate damage units that land on a lone Colossus (prototype `useSkill('ult')`). */
const ULT_UNITS: Partial<Record<HeroId, number>> = { bram: 3, sera: 8, kaia: 6, nika: 30 };

/**
 * The most damage a fight can score: every source (torch bolts, watchtowers, Flare, the leader's
 * ultimate) firing at its fastest for the whole fight, skills ready at the start, the best hit
 * roll on every hit, and 25% headroom for frame timing. The client's own numbers stay well under.
 */
export function colossusDamageCap(i: ColossusCapInput): number {
  const T = CITY.torch;
  const TW = CITY.towers;
  const S = CITY.skills;
  const dur = COL.durationSec + 1;
  const h = i.hero ? (GAME_DATA.heroes[i.hero] as { dmg: number; rate: number }) : null;
  const torchCd = h ? Math.min(T.maxCd, h.rate + 0.1) : T.noHeroCd;
  const torch = T.baseDmg + i.torchLv + (h ? h.dmg * i.heroMul * T.heroDmgFrac : 0);
  const cm = i.chiefMul ?? 1;
  let units = (torch / torchCd) * dur * cm;
  for (const lv of i.towers)
    units += ((TW.dmgBase + lv + i.arrowsLv) / Math.max(TW.cdMin, TW.cdBase - TW.cdPerLvl * lv)) * dur;
  units += (S.flare.dmg + i.torchLv) * (1 + Math.floor(dur / S.flare.cd)) * cm;
  const ult = i.hero ? (ULT_UNITS[i.hero] ?? 0) * i.heroMul : 0;
  units += ult * (1 + Math.floor(dur / S.ult.cd)) * cm;
  return Math.ceil(units * COL.damagePerHit * (1 + COL.hitJitter) * 1.25);
}

export interface ColossusFinish {
  n: number;
  /** Damage accepted (after the cap). */
  dmg: number;
  clamped: boolean;
  tier: number;
  reward: ColossusReward;
  best: number;
}

/**
 * Close a fight with the client's damage: the fight must be `n`, past its 60 s (5 s early slack)
 * and within the grace window. Damage is capped; the next fight is scheduled. The caller grants
 * the reward and the pass XP.
 */
export function finishColossus(
  s: ColossusState,
  n: number,
  dmg: number,
  now: number,
  cap: number,
  pacing: Pacing,
  bannerHero: HeroId,
): ColossusFinish {
  if (s.at === null) return fail('colossus_locked');
  if (n !== s.n) return fail('colossus_gone');
  const end = s.at + COL.durationSec * 1000;
  if (now < end - COLOSSUS_EARLY_SEC * 1000) return fail('colossus_live');
  if (now > end + COLOSSUS_GRACE_SEC * 1000) return fail('colossus_gone');
  if (!Number.isFinite(dmg) || dmg < 0) return fail('bad_damage');
  const got = Math.min(Math.floor(dmg), cap);
  const tier = colossusTier(got);
  s.best = Math.max(s.best, got);
  s.n += 1;
  s.at = Math.max(end + pacing.colossusIntervalSec * 1000, now + 1000);
  return {
    n,
    dmg: got,
    clamped: got < Math.floor(dmg),
    tier,
    reward: colossusReward(tier, bannerHero),
    best: s.best,
  };
}
