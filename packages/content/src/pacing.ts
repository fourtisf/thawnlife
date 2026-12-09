/**
 * Pacing profiles. HANDOFF §7: the prototype ran on accelerated demo timers; production
 * uses slower live-ops-tunable values. Every timer the game uses must be read from the
 * active profile, never hard-coded.
 */
export interface Pacing {
  /** Hero banner rotation, seconds. */
  bannerRotationSec: number;
  /** Cooldown between signing laws, seconds. The first law is instant. */
  lawCooldownSec: number;
  /** Whether the first law can be signed immediately. */
  firstLawInstant: boolean;
  /** NPC raid interval range, seconds. `null` disables NPC raids. */
  npcRaidIntervalSec: [number, number] | null;
  /** New-player raid protection, seconds. */
  newbieProtectionSec: number;
  /** Delay before the first blizzard of a new city, seconds. */
  blizzardFirstSec: number;
  /** Blizzard cycle range (calm time between storms), seconds. */
  blizzardIntervalSec: [number, number];
  /** Blizzard duration: base + perLevel × storm level, seconds. */
  blizzardDurationSec: { base: number; perLevel: number };
  /** Storm warning lead time, seconds. */
  blizzardWarnSec: number;
  /** Building time multiplier per level (index = target level). 1 = prototype formula. */
  buildTimeMultByLevel: number[];
  /** Troop training seconds per troop, by tier index (overrides the prototype's demo values). */
  troopTrainSecondsEach: [number, number, number, number, number, number];
  /** Titan rallies allowed per day; `null` = unlimited (prototype instant re-level). */
  titanRalliesPerDay: number | null;
  /** Titan rally gather window, seconds (prototype 15 s; real members need time to join). */
  rallyGatherSec: number;
  /** Frost Colossus: idle time between fights, seconds (prototype 420 s). */
  colossusIntervalSec: number;
  /** Bait regeneration, seconds per bait. */
  baitRegenSec: number;
  /** AFK camp cap, hours (VIP may extend). */
  afkMaxHours: number;
  /** Expedition energy regeneration, seconds per point. */
  energyRegenSec: number;
  /** Tree regrow time on the city map, seconds. */
  treeRegrowSec: number;
  /** Arena ticket regeneration, seconds per ticket (prototype 120 s). */
  arenaTicketRegenSec: number;
  /** How long a triggered offer stays up, seconds (prototype 90 s). */
  offerShowSec: number;
  /** Before the same offer can show again, seconds from when it was shown (prototype 240 s). */
  offerCooldownSec: number;
}

/** Prototype v0.7 demo speeds, kept for side-by-side parity checks and local playtests. */
export const DEMO_PACING: Pacing = {
  bannerRotationSec: 15 * 60,
  lawCooldownSec: 3 * 60,
  firstLawInstant: true,
  npcRaidIntervalSec: [7 * 60, 12 * 60],
  newbieProtectionSec: 0,
  blizzardFirstSec: 210,
  blizzardIntervalSec: [200, 200],
  blizzardDurationSec: { base: 42, perLevel: 5 },
  blizzardWarnSec: 20,
  buildTimeMultByLevel: Array.from({ length: 16 }, () => 1),
  troopTrainSecondsEach: [1.2, 1.8, 2.7, 4, 6, 9],
  titanRalliesPerDay: null,
  rallyGatherSec: 15,
  colossusIntervalSec: 420,
  baitRegenSec: 120,
  afkMaxHours: 8,
  energyRegenSec: 90,
  treeRegrowSec: 28,
  arenaTicketRegenSec: 120,
  offerShowSec: 90,
  offerCooldownSec: 240,
};

/**
 * Production starting point (HANDOFF §7). Building times: keep the prototype curve for
 * L1–5, then ramp ×3 → ×10 by L15 so late levels reach hours/days, and on to ×15 by L20.
 */
export const PRODUCTION_PACING: Pacing = {
  bannerRotationSec: 7 * 24 * 3600,
  lawCooldownSec: 12 * 3600,
  firstLawInstant: true,
  npcRaidIntervalSec: null,
  newbieProtectionSec: 3 * 24 * 3600,
  blizzardFirstSec: 10 * 60,
  blizzardIntervalSec: [20 * 60, 40 * 60],
  blizzardDurationSec: { base: 42, perLevel: 5 },
  blizzardWarnSec: 60,
  // Lv.16–20 (the endgame) keep ramping: ×11 → ×15
  buildTimeMultByLevel: [1, 1, 1, 1, 1, 1, 3, 3.5, 4, 5, 6, 7, 8, 9, 9.5, 10, 11, 12, 13, 14, 15],
  troopTrainSecondsEach: [6, 12, 24, 40, 60, 90],
  titanRalliesPerDay: 3,
  rallyGatherSec: 60,
  colossusIntervalSec: 4 * 3600,
  baitRegenSec: 10 * 60,
  afkMaxHours: 12,
  energyRegenSec: 90,
  treeRegrowSec: 28,
  arenaTicketRegenSec: 2 * 3600,
  offerShowSec: 30 * 60,
  offerCooldownSec: 24 * 3600,
};

export type PacingProfile = 'demo' | 'production';

export function pacingFor(profile: PacingProfile): Pacing {
  return profile === 'demo' ? DEMO_PACING : PRODUCTION_PACING;
}
