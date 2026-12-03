/**
 * Leaderboards and seasons (M6). Boards live in Redis sorted sets (see `ranks.ts`) and are rebuilt
 * from the database whenever their marker is gone: Chief power per state (kept current after every
 * saved city), alliance power per state (rebuilt at most once a minute) and the cross-state arena
 * (updated by every fight). A season closes once: one transaction per board writes its
 * `LeaderboardSnapshot` (unique per state, board and season) and the reward mails together.
 */
import type { Prisma } from '@prisma/client';
import { PVP, type RankBoard } from '@thawline/content';
import { rankReward, seasonEnd, seasonOf, type RankBody, type RankRow } from '@thawline/shared';
import type { Db, Tx } from '../db';
import { sendMail } from './mail';
import { allianceKey, arenaKey, powerKey, type RankEntry, type RankStore } from './ranks';

/** How long a rebuilt power or arena board is trusted before the next rebuild (drops strays). */
const BUILT_TTL_SEC = 6 * 3600;
/** An arena board outlives its season by a week (the closed season's view). */
const ARENA_TTL_SEC = PVP.season.lengthSec * 2;

interface Ctx {
  db: Db;
  ranks: RankStore;
}

// ------------------------------------------------------------------ board rows from SQL

/** Every live city of a state by Chief power (accounts being deleted are left out). */
const powerRows = (db: Db | Tx, stateId: number, limit = 1e6): Promise<RankEntry[]> =>
  db.$queryRaw<RankEntry[]>`
    SELECT c."playerId"::text AS id, c.power AS score FROM "City" c
    JOIN "Player" p ON p.id = c."playerId"
    WHERE c."stateId" = ${stateId} AND p."deletedAt" IS NULL
    ORDER BY c.power DESC, c."playerId" DESC LIMIT ${limit}`;

/** Alliances of a state by the summed Chief power of their members. */
const allianceRows = (db: Db | Tx, stateId: number, limit = 1e6): Promise<RankEntry[]> =>
  db.$queryRaw<{ id: string; score: bigint | number }[]>`
      SELECT a.id::text AS id, COALESCE(SUM(c.power), 0) AS score FROM "Alliance" a
      JOIN "AllianceMember" m ON m."allianceId" = a.id
      JOIN "City" c ON c."playerId" = m."playerId"
      WHERE a."stateId" = ${stateId}
      GROUP BY a.id ORDER BY score DESC, a.id DESC LIMIT ${limit}`.then((r) =>
    r.map((x) => ({ id: x.id, score: Number(x.score) })),
  );

/** Arena players who fought this season, by points (wins break ties). */
const arenaRows = (db: Db | Tx, season: number, limit = 1e6): Promise<RankEntry[]> =>
  db.$queryRaw<RankEntry[]>`
    SELECT "playerId"::text AS id, points AS score FROM "ArenaPlayer"
    WHERE season = ${season} AND wins + losses > 0
    ORDER BY points DESC, wins DESC, "playerId" DESC LIMIT ${limit}`;

// ------------------------------------------------------------------ live boards

const keyOf = (board: RankBoard, stateId: number, season: number): string =>
  board === 'power' ? powerKey(stateId) : board === 'alliance' ? allianceKey(stateId) : arenaKey(season);

/** Rebuild a board from the database when its marker has expired (or Redis lost it). */
export async function ensureBoard(
  c: Ctx,
  board: RankBoard,
  stateId: number,
  season: number,
): Promise<string> {
  const key = keyOf(board, stateId, season);
  const mark = key + ':built';
  if (await c.ranks.fresh(mark)) return key;
  if (board === 'power') {
    await c.ranks.replace(key, await powerRows(c.db, stateId));
    await c.ranks.mark(mark, BUILT_TTL_SEC);
  } else if (board === 'alliance') {
    await c.ranks.replace(key, await allianceRows(c.db, stateId));
    await c.ranks.mark(mark, PVP.rank.allianceRefreshSec);
  } else {
    await c.ranks.replace(key, await arenaRows(c.db, season), ARENA_TTL_SEC);
    await c.ranks.mark(mark, BUILT_TTL_SEC);
  }
  return key;
}

interface Who {
  id: string;
  name: string;
  tag: string | null;
  lv: number;
  state: number | null;
}

/** Names, tags and levels for board members (players, or alliances on the alliance board). */
async function whoOf(db: Db, board: RankBoard, ids: string[]): Promise<Map<string, Who>> {
  const out = new Map<string, Who>();
  if (!ids.length) return out;
  if (board === 'alliance') {
    const rows = await db.alliance.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, tag: true, members: true },
    });
    for (const r of rows) out.set(r.id, { id: r.id, name: r.name, tag: r.tag, lv: r.members, state: null });
    return out;
  }
  const rows = await db.player.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      meta: { select: { chiefLv: true } },
      member: { select: { alliance: { select: { tag: true } } } },
      arena: { select: { wins: true, stateId: true } },
    },
  });
  for (const r of rows)
    out.set(r.id, {
      id: r.id,
      name: r.name,
      tag: r.member?.alliance.tag ?? null,
      lv: board === 'arena' ? (r.arena?.wins ?? 0) : (r.meta?.chiefLv ?? 1),
      state: board === 'arena' ? (r.arena?.stateId ?? null) : null,
    });
  return out;
}

const rowOf = (who: Who | undefined, e: RankEntry, rank: number, me: string | null): RankRow => ({
  rank,
  id: e.id,
  name: who?.name ?? '',
  tag: who?.tag ?? null,
  value: e.score,
  lv: who?.lv ?? 0,
  state: who?.state ?? null,
  me: e.id === me,
});

/**
 * `GET /rank/:board`: the top of a board and my row. `me` is my player id, or my alliance's id on
 * the alliance board (null outside one).
 */
export async function rankBody(
  c: Ctx,
  board: RankBoard,
  stateId: number,
  me: string | null,
  now: number,
): Promise<RankBody> {
  const season = seasonOf(now);
  const key = await ensureBoard(c, board, stateId, season);
  const top = await c.ranks.top(key, PVP.season.show);
  const mine = me ? await c.ranks.rankOf(key, me) : null;
  const ids = top.map((e) => e.id);
  if (me && mine && !ids.includes(me)) ids.push(me);
  const who = await whoOf(c.db, board, ids);
  return {
    board,
    season,
    endsAt: seasonEnd(season),
    stateId: board === 'arena' ? null : stateId,
    rows: top.map((e, i) => rowOf(who.get(e.id), e, i + 1, me)),
    me: me && mine ? rowOf(who.get(me), { id: me, score: mine.score }, mine.rank, me) : null,
    rewards: PVP.season.rewards[board].map((r) => ({ ...r })),
  };
}

// ------------------------------------------------------------------ seasons

/** The last season this process has seen closed, per rank store (each app instance). */
const closedThrough = new WeakMap<RankStore, number>();

/**
 * Close the season before the current one on every board, once. Runs from the worker every few
 * minutes and lazily before arena requests: the arena's lazy point reset must never run on a
 * season whose board is still open.
 */
export async function closeSeasons(c: Ctx, now: number): Promise<number> {
  const prev = seasonOf(now) - 1;
  if (prev < 0 || (closedThrough.get(c.ranks) ?? -1) >= prev) return 0;
  const states = await c.db.$queryRaw<{ stateId: number }[]>`
    SELECT DISTINCT "stateId" FROM "City" WHERE "stateId" IS NOT NULL ORDER BY "stateId"`;
  let n = 0;
  for (const { stateId } of states) {
    n += await closeBoard(c.db, 'power', stateId, prev, now);
    n += await closeBoard(c.db, 'alliance', stateId, prev, now);
  }
  n += await closeBoard(c.db, 'arena', 0, prev, now);
  closedThrough.set(c.ranks, prev);
  return n;
}

/** Snapshot one board of a finished season and mail its rewards (1 when this call closed it). */
export async function closeBoard(
  db: Db,
  board: RankBoard,
  stateId: number,
  season: number,
  now: number,
): Promise<number> {
  return db.$transaction(async (tx) => {
    // two processes closing the same board wait for each other here
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(${7106}::int, ${season}::int)`;
    const done = await tx.leaderboardSnapshot.findUnique({
      where: { stateId_board_period: { stateId, board, period: season } },
      select: { id: true },
    });
    if (done) return 0;
    const n = PVP.season.snapshot;
    const rows =
      board === 'power'
        ? await powerRows(tx, stateId, n)
        : board === 'alliance'
          ? await allianceRows(tx, stateId, n)
          : await arenaRows(tx, season, n);
    await tx.leaderboardSnapshot.create({
      data: {
        stateId,
        board,
        period: season,
        data: rows.map((r, i) => ({ rank: i + 1, id: r.id, score: r.score })) as Prisma.InputJsonValue,
        createdAt: new Date(now),
      },
    });
    for (const [i, r] of rows.entries()) {
      const rank = i + 1;
      const g = rankReward(board, rank);
      if (g <= 0 || board === 'alliance') continue;
      await sendMail(tx, r.id, now, {
        cat: 'reward',
        title: 'mail.season.title',
        body: 'mail.season.body',
        data: { params: { n: season, board: '@rank.board.' + board, rank } },
        attachments: { g },
        dedupeKey: `season:${board}:${season}`,
      });
    }
    return 1;
  });
}
