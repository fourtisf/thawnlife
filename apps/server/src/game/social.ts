/**
 * The alliance side of a city (M5): its `City.social` JSON (donations, HELP ALL cooldown, daily
 * help/rally counters, first-join flag, the Frost Colossus schedule), its membership and the
 * alliance's tech levels, loaded with the city. Messages for other players are queued on the
 * aggregate and sent after the transaction commits.
 */
import { ALLIANCE, ALLIANCE_TECH_IDS, type AllianceRank, type AllianceTechId } from '@thawline/content';
import {
  bossMeOf,
  chiefDamageMul,
  colossusDamageCap,
  dayKey,
  heroMul,
  newColossus,
  noTech,
  ralliesLeft,
  regenDonations,
  type AllianceSync,
  type BossMe,
  type ColossusState,
  type TechLevels,
} from '@thawline/shared';
import type { Tx } from '../db';
import { bossSync } from './boss';
import { pacing } from './model';
import type { CityAgg } from './types';

export interface SocialData {
  don: number;
  donAt: number;
  /** Last HELP ALL (ms). */
  helpAt: number;
  /** Help rewards and help-request coins earned today. */
  helpDay: string;
  helpN: number;
  reqCoins: number;
  /** Rallies started or joined today. */
  rallyDay: string;
  rallyN: number;
  joinedOnce: boolean;
  col: ColossusState;
  /** Ice Wyrm: attacks used today and damage dealt this week (shared `BossMe`). */
  boss: BossMe;
}

export const newSocial = (now: number): SocialData => ({
  don: ALLIANCE.donate.max,
  donAt: now,
  helpAt: 0,
  helpDay: '',
  helpN: 0,
  reqCoins: 0,
  rallyDay: '',
  rallyN: 0,
  joinedOnce: false,
  col: newColossus(),
  boss: bossMeOf(null),
});

/** Social data from its JSON column, filling fields added later. */
export function socialData(raw: unknown, now: number): SocialData {
  const d = newSocial(now);
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<SocialData>;
  return { ...d, ...r, col: { ...d.col, ...(r.col ?? {}) }, boss: bossMeOf(r.boss) };
}

/** Today's help counters (reset at UTC midnight). */
export function helpDay(s: SocialData, now: number): SocialData {
  const k = dayKey(now);
  if (s.helpDay !== k) {
    s.helpDay = k;
    s.helpN = 0;
    s.reqCoins = 0;
  }
  return s;
}

export function rallyDay(s: SocialData, now: number): { day: string; n: number } {
  const k = dayKey(now);
  if (s.rallyDay !== k) {
    s.rallyDay = k;
    s.rallyN = 0;
  }
  return { day: s.rallyDay, n: s.rallyN };
}

/** The player's alliance as loaded with the city. */
export interface AllyAgg {
  id: string;
  tag: string;
  name: string;
  stateId: number;
  rank: AllianceRank;
  tech: TechLevels;
  /** The Alliance row's boss JSON as loaded (read with `bossAllyOf`). */
  boss: unknown;
}

export async function loadAlly(tx: Tx, playerId: string): Promise<AllyAgg | null> {
  const m = await tx.allianceMember.findUnique({
    where: { playerId },
    include: { alliance: { include: { techs: true } } },
  });
  if (!m) return null;
  const tech = noTech();
  for (const t of m.alliance.techs)
    if ((ALLIANCE_TECH_IDS as string[]).includes(t.techId)) tech[t.techId as AllianceTechId] = t.lvl;
  return {
    id: m.allianceId,
    tag: m.alliance.tag,
    name: m.alliance.name,
    stateId: m.alliance.stateId,
    rank: m.rank as AllianceRank,
    tech,
    boss: m.alliance.boss,
  };
}

export const techOf = (a: CityAgg): TechLevels => a.ally?.tech ?? noTech();

/** Counts the sync payload shows (gifts waiting, requests to help, my open requests). */
export interface AllyCounts {
  gifts: number;
  helpable: number;
  myHelps: number;
}

export async function allyCounts(tx: Tx, a: CityAgg, now: number): Promise<AllyCounts> {
  const gifts = await tx.allianceGift.count({
    where: { playerId: a.playerId, claimedAt: null, expiresAt: { gt: new Date(now) } },
  });
  if (!a.ally) return { gifts, helpable: 0, myHelps: 0 };
  const [helpable, myHelps] = await Promise.all([
    tx.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*)::bigint AS n FROM "HelpRequest"
      WHERE "allianceId" = ${a.ally.id}::uuid AND "playerId" <> ${a.playerId}::uuid
        AND "helps" < "max" AND "endsAt" > ${new Date(now)}
        AND NOT (${a.playerId} = ANY("helpers"))`,
    tx.helpRequest.count({
      where: { playerId: a.playerId, endsAt: { gt: new Date(now) } },
    }),
  ]);
  return { gifts, helpable: Number(helpable[0]?.n ?? 0), myHelps };
}

/**
 * The Colossus damage cap for this city: leader hero, torch and arrow research, watchtowers, and the
 * Chief damage of the outfit and of Chief's Fury, running at the fight's start or now (M10).
 */
export function colossusCap(a: CityAgg, now: number): number {
  const hero = a.army.leader;
  const h = hero ? a.army.heroes[hero] : undefined;
  const towers = [...a.buildings.values()].filter((b) => b.kind === 'tower' && b.built).map((b) => b.lvl);
  return colossusDamageCap({
    torchLv: a.research.torch ?? 0,
    arrowsLv: a.research.arrows ?? 0,
    towers,
    hero: h && h.stars > 0 ? hero : null,
    heroMul: h && h.stars > 0 ? heroMul(h.lvl, h.stars) : 1,
    chiefMul: Math.max(chiefDamageMul(a.army, now), chiefDamageMul(a.army, a.social.col.at ?? now)),
  });
}

export function allianceSync(a: CityAgg, now: number): AllianceSync {
  const s = a.social;
  regenDonations(s, now);
  const day = rallyDay(s, now);
  const left = ralliesLeft(pacing(a), day, now);
  const c = a.allyCounts ?? { gifts: 0, helpable: 0, myHelps: 0 };
  return {
    id: a.ally?.id ?? null,
    tag: a.ally?.tag ?? null,
    name: a.ally?.name ?? null,
    rank: a.ally?.rank ?? null,
    tech: techOf(a),
    don: s.don,
    donAt: s.donAt,
    donMax: ALLIANCE.donate.max,
    donRegenSec: ALLIANCE.donate.regenSec,
    gifts: c.gifts,
    helpable: c.helpable,
    helpReadyAt: s.helpAt ? s.helpAt + ALLIANCE.help.cooldownSec * 1000 : 0,
    myHelps: c.myHelps,
    rallies: { today: day.n, limit: left === null ? null : pacing(a).titanRalliesPerDay },
    joinedOnce: s.joinedOnce,
    colossus: { n: s.col.n, at: s.col.at, best: s.col.best, cap: colossusCap(a, now) },
    boss: bossSync(a, now),
  };
}
