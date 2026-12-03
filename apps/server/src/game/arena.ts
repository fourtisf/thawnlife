/**
 * Cross-State Arena (M6), asynchronous: every player's row keeps a defence snapshot (the team and
 * its power, refreshed on the owner's arena requests). The offered list mixes the closest real
 * teams around three target powers (prototype `genOpps` multiples) with generated fillers. A
 * fight rolls on a server seed and moves the defender's points by half the attacker's change
 * (bots: none). Points reset lazily the first time a row is touched in a new season; the caller
 * closes the previous season's board before that (see `closeSeasons`).
 *
 * Locks: the player's City first (the route's transaction), then ArenaPlayer rows by player id.
 */
import { randomInt } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { PVP } from '@thawline/content';
import {
  arenaBattle,
  arenaPoints,
  arenaTargets,
  botOpp,
  mulberry32,
  regenTickets,
  seasonEnd,
  seasonOf,
  teamOf,
  teamPow,
  XP_SOURCES,
  type ArenaBattleResultBody,
  type ArenaBody,
  type ArenaHero,
  type ArenaOppWire,
  type HeroId,
  type Rng,
} from '@thawline/shared';
import type { Tx } from '../db';
import { GameError } from '../errors';
import { addStat2 } from './army';
import { pacing } from './model';
import { grant } from './rewards';
import type { CityAgg } from './types';
import { worldOf } from './worldplay';

const json = (v: unknown) => v as Prisma.InputJsonValue;

export interface ArenaRow {
  playerId: string;
  stateId: number;
  name: string;
  season: number;
  points: number;
  wins: number;
  losses: number;
  pow: number;
  defense: ArenaHero[];
  tickets: number;
  ticketsAt: Date;
  opps: ArenaOppWire[];
  refreshAt: Date;
}

/** Lock arena rows in player-id order (two players fighting each other never deadlock). */
async function lockRows(tx: Tx, ids: string[]): Promise<Map<string, ArenaRow>> {
  const rows = await tx.$queryRaw<ArenaRow[]>`
    SELECT "playerId"::text AS "playerId", "stateId", name, season, points, wins, losses, pow, defense,
           tickets, "ticketsAt", opps, "refreshAt"
    FROM "ArenaPlayer" WHERE "playerId" = ANY(${ids}::uuid[]) ORDER BY "playerId" FOR UPDATE`;
  return new Map(rows.map((r) => [r.playerId, r]));
}

/** A new season starts every row from 0 points the first time it is touched. */
function seasonReset(r: ArenaRow, season: number): void {
  if (r.season === season) return;
  r.season = season;
  r.points = 0;
  r.wins = 0;
  r.losses = 0;
}

/** The team that fights and defends (prototype `teamIds`) and its snapshot. */
function myTeam(a: CityAgg): { team: HeroId[]; pow: number; defense: ArenaHero[] } {
  const team = teamOf(a.army);
  return {
    team,
    pow: Math.round(teamPow(a.army, team)),
    defense: team.map((id) => ({
      id,
      lvl: a.army.heroes[id]?.lvl ?? 1,
      stars: a.army.heroes[id]?.stars ?? 1,
    })),
  };
}

/** Real teams near each target power (random among the closest few), generated ones otherwise. */
async function genOpps(tx: Tx, r: ArenaRow, pow: number, rng: Rng): Promise<ArenaOppWire[]> {
  const out: ArenaOppWire[] = [];
  const [lo, hi] = PVP.arena.band;
  for (const [i, target] of arenaTargets(pow).entries()) {
    const near = await tx.$queryRaw<ArenaRow[]>`
      SELECT "playerId"::text AS "playerId", "stateId", name, season, points, pow, defense
      FROM "ArenaPlayer"
      WHERE "playerId" <> ${r.playerId}::uuid AND pow >= ${Math.floor(target * lo)}
        AND pow <= ${Math.ceil(target * hi)} AND jsonb_array_length(defense) > 0
      ORDER BY abs(pow - ${Math.round(target)}), "playerId" LIMIT 4`;
    const free = near.filter((x) => !out.some((o) => o.id === x.playerId));
    const pick = free.length ? free[Math.floor(rng() * free.length)]! : null;
    if (pick)
      out.push({
        id: pick.playerId,
        name: pick.name,
        state: pick.stateId,
        pow: pick.pow,
        heroes: pick.defense,
        bot: false,
        pts: pick.season === r.season ? pick.points : 0,
      });
    else {
      const b = botOpp(rng, target, i);
      out.push({ ...b, pts: Math.max(0, Math.round(r.points * (0.8 + rng() * 0.4))) });
    }
  }
  return out;
}

const save = (tx: Tx, r: ArenaRow) =>
  tx.arenaPlayer.update({
    where: { playerId: r.playerId },
    data: {
      stateId: r.stateId,
      name: r.name,
      season: r.season,
      points: r.points,
      wins: r.wins,
      losses: r.losses,
      pow: r.pow,
      defense: json(r.defense),
      tickets: r.tickets,
      ticketsAt: r.ticketsAt,
      opps: json(r.opps),
      refreshAt: r.refreshAt,
    },
  });

/**
 * My arena row, created on first use, with this season, regenerated tickets, my current defence
 * snapshot and an offered list (left unsaved: the caller saves it).
 */
async function myRow(tx: Tx, a: CityAgg, now: number, rng: Rng, locked?: ArenaRow): Promise<ArenaRow> {
  const season = seasonOf(now);
  const t = myTeam(a);
  let r = locked ?? (await lockRows(tx, [a.playerId])).get(a.playerId);
  if (!r) {
    const fresh = {
      playerId: a.playerId,
      stateId: worldOf(a).state.id,
      name: a.player.name,
      season,
      pow: t.pow,
      defense: json(t.defense),
      tickets: PVP.arena.tickets,
      ticketsAt: new Date(now),
      opps: json([]),
      refreshAt: new Date(now),
    };
    await tx.arenaPlayer.create({ data: fresh });
    r = (await lockRows(tx, [a.playerId])).get(a.playerId)!;
  }
  seasonReset(r, season);
  const T = regenTickets({ n: r.tickets, at: r.ticketsAt.getTime() }, now, pacing(a));
  r.tickets = T.n;
  r.ticketsAt = new Date(T.at);
  r.stateId = worldOf(a).state.id;
  r.name = a.player.name;
  r.pow = t.pow;
  r.defense = t.defense;
  if (!r.opps.length) r.opps = await genOpps(tx, r, t.pow, rng);
  return r;
}

function body(a: CityAgg, r: ArenaRow, rank: number | null): ArenaBody {
  const t = myTeam(a);
  return {
    season: r.season,
    endsAt: seasonEnd(r.season),
    points: r.points,
    rank,
    wins: r.wins,
    losses: r.losses,
    tickets: r.tickets,
    ticketsAt: r.ticketsAt.getTime(),
    ticketMax: PVP.arena.tickets,
    regenSec: pacing(a).arenaTicketRegenSec,
    team: t.team,
    teamPow: t.pow,
    opps: r.opps,
    refreshAt: r.refreshAt.getTime(),
  };
}

/** `GET /arena` (rank filled in after the commit). */
export async function arenaState(tx: Tx, a: CityAgg, now: number): Promise<ArenaBody> {
  const r = await myRow(tx, a, now, mulberry32(randomInt(1, 2 ** 31 - 1)));
  await save(tx, r);
  return body(a, r, null);
}

/** `POST /arena/refresh`: a new list, at most once every few seconds. */
export async function arenaRefresh(tx: Tx, a: CityAgg, now: number): Promise<ArenaBody> {
  const rng = mulberry32(randomInt(1, 2 ** 31 - 1));
  const r = await myRow(tx, a, now, rng);
  if (now < r.refreshAt.getTime()) throw new GameError('refresh_cooldown');
  r.opps = await genOpps(tx, r, r.pow, rng);
  r.refreshAt = new Date(now + PVP.arena.refreshSec * 1000);
  await save(tx, r);
  return body(a, r, null);
}

/** `POST /arena/battle`: one ticket, one fight on a server seed, then a fresh list (prototype). */
export async function arenaFight(tx: Tx, a: CityAgg, now: number, i: number): Promise<ArenaBattleResultBody> {
  // my list changes only in my own requests (my City is locked), so it can be read before locking
  const seed = randomInt(1, 2 ** 31 - 1);
  const rng = mulberry32(seed);
  const pre = await tx.arenaPlayer.findUnique({ where: { playerId: a.playerId }, select: { opps: true } });
  const opp = ((pre?.opps ?? []) as unknown as ArenaOppWire[])[i];
  if (!opp) throw new GameError('bad_opponent');
  const ids = opp.bot ? [a.playerId] : [a.playerId, opp.id];
  const rows = await lockRows(tx, ids);
  const r = await myRow(tx, a, now, rng, rows.get(a.playerId));
  const def = opp.bot ? null : (rows.get(opp.id) ?? null);
  if (!opp.bot && !def) throw new GameError('bad_opponent');
  const t = myTeam(a);
  if (!t.team.length) throw new GameError('no_team');
  if (r.tickets < 1) throw new GameError('no_tickets');
  if (r.tickets >= PVP.arena.tickets) r.ticketsAt = new Date(now);
  r.tickets -= 1;
  // a real defender fights with its current snapshot
  const oppPow = def ? def.pow : opp.pow;
  const res = arenaBattle(rng, t.pow, oppPow, opp.bot);
  r.points = arenaPoints(r.points, res.delta);
  if (res.win) {
    r.wins++;
    addStat2(a, 'arenaWins', 1);
  } else r.losses++;
  if (def) {
    seasonReset(def, r.season);
    def.points = arenaPoints(def.points, res.defDelta);
    await tx.arenaPlayer.update({
      where: { playerId: def.playerId },
      data: { season: def.season, points: def.points, wins: def.wins, losses: def.losses },
    });
  }
  const reward = res.win ? { g: PVP.arena.winGems, xp: XP_SOURCES.arenaWins } : null;
  grant(a, reward, 'arena.win', String(seed));
  a.audits.push({
    reason: 'arena.battle',
    ref: String(seed),
    delta: {
      seed,
      opp: opp.id,
      teamPow: t.pow,
      oppPow,
      chance: res.chance,
      win: res.win,
      delta: res.delta,
      defDelta: res.defDelta,
      points: r.points,
    },
  });
  const fought: ArenaOppWire = { ...opp, pow: oppPow, pts: def ? def.points : opp.pts };
  r.opps = await genOpps(tx, r, t.pow, rng);
  await save(tx, r);
  return {
    win: res.win,
    chance: res.chance,
    delta: res.delta,
    points: r.points,
    reward,
    opp: fought,
    team: t.team,
    teamPow: t.pow,
    anim: res.anim,
    arena: body(a, r, null),
  };
}
