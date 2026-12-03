/**
 * PvP and rankings tuning (M6), ported from the prototype (v0.7) code: rival scouting and raids
 * (`WM.act`, `arrive` pvp branch), incoming raids (`updRaids` / `resolveRaid`), the Peace Shield,
 * rankings (`openRank`) and the arena (`openBattle`, `genOpps`). The prototype hard-coded these;
 * `@thawline/shared/pvp` reads every value below. Timers live in the pacing profiles.
 */

export type RankBoard = 'power' | 'alliance' | 'arena';
export const RANK_BOARDS: readonly RankBoard[] = ['power', 'alliance', 'arena'];

/** A rank band and its reward (ranks `from`…`to`, inclusive). */
export interface RankReward {
  from: number;
  to: number;
  g: number;
}

export const PVP = {
  scout: {
    /** Meat per scout (prototype `SCOUT · 30`). */
    meat: 30,
    /** A scout report stays fresh this long (prototype 600 000 ms). */
    freshSec: 600,
  },
  raid: {
    /** Plunder: at most this share of the target's wood, coal and meat (prototype 0.35). */
    plunderMax: 0.35,
    /** A won raid's extra reward (prototype `xp:60, a:12`). */
    winReward: { xp: 60, a: 12 },
    /** Share of lost troops that become wounded (prototype `toWounded`: raids 0.5, defence 0.8). */
    woundedAttack: 0.5,
    woundedDefend: 0.8,
    /** Defence bonus per Watchtower level, attack and HP (prototype `0.05 * towers`). */
    towerPerLvl: 0.05,
  },
  /** Prototype rivals (local play): power, army, loot and recovery (`WM.rival*`). */
  rival: {
    /** Rival power = factor × max(minPow, my power) × (1 + wobble × sin(now / wobbleMs + factor × 9)). */
    minPow: 6000,
    wobble: 0.02,
    wobbleMs: 600_000,
    /** Army = power × army × (1 − damage); loot = power × (1 − looted) × each share. */
    army: 0.18,
    loot: { w: 0.22, c: 0.12, m: 0.15 },
    /** Damage and loot recover fully in this long (prototype 600 000 ms per 1.0). */
    recoverMs: 600_000,
    /** Damage dealt per share of their army lost, and the caps. */
    dmgPerLoss: 0.6,
    maxDmg: 0.9,
    maxLoot: 0.9,
    /** Defence bonus per rival Furnace level (prototype `1 + 0.03 × fl`). */
    flBonus: 0.03,
    /** Rivals with a shield raise it every other 30 minutes (prototype `rivalShield`). */
    shieldPeriodMs: 1_800_000,
    /** Tier cap of rival armies: floor(factor × 1.6), at most 3. */
    tierPerFactor: 1.6,
  },
  /** Prototype NPC raids on the player's city (local play; production pacing disables them). */
  npcRaid: {
    /** Raids start once the War Camp is built or the Chief reaches this level. */
    chiefLv: 4,
    /** Only rivals up to this factor raid (prototype `o.f <= 1.4`). */
    maxFactor: 1.4,
    /** Warning before the raid lands (prototype 45 s). */
    warnSec: 45,
    /** Raider army = rival power × this (prototype 0.12). */
    army: 0.12,
    /** A lost defence costs this share of wood, coal and meat (prototype 0.15). */
    loss: 0.15,
  },
  shield: {
    /** Peace Shield from the world map (prototype 120 gems, 2 h). */
    gems: 120,
    sec: 2 * 3600,
  },
  arena: {
    /** Ticket cap (prototype 5); regeneration is in the pacing profile. */
    tickets: 5,
    /** Points for a win and a loss (prototype `irand(18,32)` / `-irand(6,12)`), never below 0. */
    winPts: [18, 32] as [number, number],
    lossPts: [6, 12] as [number, number],
    /** The defender moves by this share of the attacker's points (the prototype had no defender). */
    defenderShare: 0.5,
    /** Gems per win (prototype `grant({g:10})`). */
    winGems: 10,
    /** Opponents at these multiples of my team power, each ±jitter (prototype `genOpps`). */
    oppMults: [0.8, 1, 1.22] as [number, number, number],
    oppJitter: [0.92, 1.08] as [number, number],
    /** Team power floor for matchmaking (prototype `Math.max(150, teamPow)`). */
    minPow: 150,
    /** Real opponents within this power band of each target; bots fill the rest. */
    band: [0.7, 1.45] as [number, number],
    /** Refreshing the list: at most once per this many seconds. */
    refreshSec: 5,
    /** Bot names (prototype `OPPN`). */
    botNames: [
      'FrostWolf',
      'Valkyr',
      'IceQueen',
      'NorthKing',
      'Embrr',
      'Kazuki',
      'LadyWinter',
      'Ragnar',
      'Snowfall',
      'Bimasakti',
      'ColdBrew',
      'Polaris',
    ],
  },
  season: {
    /** Seasons are this long and start on a Monday 00:00 UTC (prototype "season ends in …", 7 days). */
    lengthSec: 7 * 86400,
    /** Monday 2026-01-05 00:00 UTC: season 0. */
    epochMs: Date.UTC(2026, 0, 5),
    /** Rows shown per board and kept in a snapshot. */
    show: 50,
    snapshot: 100,
    /** Season rewards (gems, by mail). Chief power: the prototype's "top 10 chiefs get gems". */
    rewards: {
      power: [
        { from: 1, to: 1, g: 500 },
        { from: 2, to: 2, g: 300 },
        { from: 3, to: 3, g: 200 },
        { from: 4, to: 10, g: 100 },
      ] as RankReward[],
      alliance: [] as RankReward[],
      arena: [
        { from: 1, to: 1, g: 300 },
        { from: 2, to: 3, g: 200 },
        { from: 4, to: 10, g: 100 },
        { from: 11, to: 100, g: 30 },
      ] as RankReward[],
    } as Record<RankBoard, RankReward[]>,
  },
  rank: {
    /** The alliance board is rebuilt from the database at most this often. */
    allianceRefreshSec: 60,
  },
} as const;
