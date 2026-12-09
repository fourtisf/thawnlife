/**
 * Admin dashboard reads over client analytics: uncaught client errors grouped by place + message,
 * and the new-player funnel (tutorial steps, D1 / D7 return). Both read `AnalyticsEvent` through
 * its `(name, at)` and `(playerId, name, at)` indexes, in one parameterized statement each.
 */
import { Prisma } from '@prisma/client';
import { TUTORIAL_QUESTS } from '@thawline/content';
import type { Db } from '../db';

const DAY = 86_400_000;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

// ------------------------------------------------------------------ errors

export interface ErrorCount {
  value: string;
  count: number;
}

export interface ErrorGroup {
  where: string;
  msg: string;
  count: number;
  /** Distinct players who hit it (deleted accounts' events have none). */
  players: number;
  firstSeen: string;
  lastSeen: string;
  /** The latest report's stack ('' when none had one). */
  stack: string;
  /** The three most frequent builds and platforms among its reports. */
  builds: ErrorCount[];
  platforms: ErrorCount[];
}

export interface ErrorSummary {
  days: number;
  sort: 'count' | 'last';
  /** Start of the window (the last `days` × 24 hours). */
  from: string;
  /** Error events, players who reported any, and distinct place + message pairs in the window. */
  total: number;
  players: number;
  distinct: number;
  groups: ErrorGroup[];
}

export async function errorSummary(
  db: Db,
  now: number,
  q: { days: number; sort: 'count' | 'last'; limit: number },
): Promise<ErrorSummary> {
  const from = new Date(now - q.days * DAY);
  // no upper bound: a device clock up to a week ahead is kept as sent
  const order =
    q.sort === 'last' ? Prisma.sql`last_at DESC, n DESC, w, m` : Prisma.sql`n DESC, last_at DESC, w, m`;
  const [totals, rows] = await Promise.all([
    db.$queryRaw<{ total: bigint; players: bigint; groups: bigint }[]>(Prisma.sql`
      SELECT count(*) AS total, count(DISTINCT "playerId") AS players,
        count(DISTINCT (coalesce(props->>'where', ''), coalesce(props->>'msg', ''))) AS groups
      FROM "AnalyticsEvent"
      WHERE name = 'error' AND at >= ${from}::timestamp`),
    db.$queryRaw<
      {
        w: string;
        m: string;
        n: bigint;
        players: bigint;
        first_at: Date;
        last_at: Date;
        stack: string;
        builds: ErrorCount[] | null;
        platforms: ErrorCount[] | null;
      }[]
    >(Prisma.sql`
      WITH base AS MATERIALIZED (
        SELECT "playerId" AS pid, at,
          coalesce(props->>'where', '') AS w,
          coalesce(props->>'msg', '') AS m,
          coalesce(props->>'stack', '') AS stack,
          coalesce(props->>'build', '') AS build,
          coalesce(props->>'platform', '') AS platform
        FROM "AnalyticsEvent"
        WHERE name = 'error' AND at >= ${from}::timestamp
      ),
      groups AS (
        SELECT w, m, count(*) AS n, count(DISTINCT pid) AS players, min(at) AS first_at, max(at) AS last_at
        FROM base GROUP BY w, m
        ORDER BY ${order} LIMIT ${q.limit}
      ),
      latest AS (
        SELECT DISTINCT ON (b.w, b.m) b.w, b.m, b.stack
        FROM base b JOIN groups USING (w, m)
        ORDER BY b.w, b.m, (b.stack <> '') DESC, b.at DESC
      ),
      counts AS (
        SELECT b.w, b.m, 'build' AS kind, b.build AS v, count(*) AS c
        FROM base b JOIN groups USING (w, m) GROUP BY b.w, b.m, b.build
        UNION ALL
        SELECT b.w, b.m, 'platform', b.platform, count(*)
        FROM base b JOIN groups USING (w, m) GROUP BY b.w, b.m, b.platform
      ),
      tops AS (
        SELECT w, m, kind, json_agg(json_build_object('value', v, 'count', c) ORDER BY c DESC, v) AS top
        FROM (
          SELECT *, row_number() OVER (PARTITION BY w, m, kind ORDER BY c DESC, v) AS r FROM counts
        ) x
        WHERE r <= 3
        GROUP BY w, m, kind
      )
      SELECT g.w, g.m, g.n, g.players, g.first_at, g.last_at, l.stack,
        (SELECT top FROM tops t WHERE t.w = g.w AND t.m = g.m AND t.kind = 'build') AS builds,
        (SELECT top FROM tops t WHERE t.w = g.w AND t.m = g.m AND t.kind = 'platform') AS platforms
      FROM groups g JOIN latest l USING (w, m)
      ORDER BY ${order}`),
  ]);
  const t = totals[0];
  return {
    days: q.days,
    sort: q.sort,
    from: from.toISOString(),
    total: Number(t?.total ?? 0),
    players: Number(t?.players ?? 0),
    distinct: Number(t?.groups ?? 0),
    groups: rows.map((r) => ({
      where: r.w,
      msg: r.m,
      count: Number(r.n),
      players: Number(r.players),
      firstSeen: r.first_at.toISOString(),
      lastSeen: r.last_at.toISOString(),
      stack: r.stack,
      builds: (r.builds ?? []).map((x) => ({ value: x.value, count: Number(x.count) })),
      platforms: (r.platforms ?? []).map((x) => ({ value: x.value, count: Number(x.count) })),
    })),
  };
}

// ------------------------------------------------------------------ funnel

export interface FunnelStep {
  /** Tutorial quest 1..`TUTORIAL_QUESTS` completed (`tutorial_step` `quest`). */
  step: number;
  players: number;
  /** Share of the window's new players (null: none). */
  ofStarters: number | null;
  /** Share lost since the step before (step 1: since starting; null: nobody was left). */
  drop: number | null;
}

export interface FunnelDay {
  /** UTC day of the players' first session. */
  day: string;
  newPlayers: number;
  /** Of them, back with a session the next day / 7 days later. */
  d1Players: number;
  d7Players: number;
  /** Those as shares of the day's new players (null: that day has not passed yet, or none). */
  d1: number | null;
  d7: number | null;
}

export interface Funnel {
  days: number;
  /** First and last UTC day of the window (the last is today). */
  from: string;
  to: string;
  tutorialQuests: number;
  /** Players whose first `session_start` falls in the window. */
  starters: number;
  steps: FunnelStep[];
  /** Newest first, one row per day of the window. */
  daily: FunnelDay[];
  /** Weighted by new players, over the days whose D1 / D7 day has passed. */
  retention: { d1: number | null; d7: number | null };
}

/**
 * New players: those whose first `session_start` (in the kept analytics) falls in the last `days`
 * UTC days. A player counts at every tutorial step up to the furthest one they reported, so a
 * batch lost on the way does not open a hole in the funnel.
 */
export async function funnel(db: Db, now: number, days: number): Promise<Funnel> {
  const N = TUTORIAL_QUESTS;
  const to = Math.floor(now / DAY) * DAY + DAY;
  const from = to - days * DAY;
  const [row] = await db.$queryRaw<
    {
      steps: { step: number; n: number }[] | null;
      daily: { day: string; n: number; d1: number; d7: number }[] | null;
    }[]
  >(Prisma.sql`
    WITH cand AS (
      SELECT "playerId" AS pid, min(at) AS first_at
      FROM "AnalyticsEvent"
      WHERE name = 'session_start' AND "playerId" IS NOT NULL
        AND at >= ${new Date(from)}::timestamp AND at < ${new Date(to)}::timestamp
      GROUP BY "playerId"
    ),
    starters AS MATERIALIZED (
      SELECT c.pid, date_trunc('day', c.first_at) AS d0
      FROM cand c
      WHERE NOT EXISTS (
        SELECT 1 FROM "AnalyticsEvent" e
        WHERE e."playerId" = c.pid AND e.name = 'session_start' AND e.at < ${new Date(from)}::timestamp
      )
    ),
    reach AS (
      SELECT s.pid,
        max(CASE WHEN e.props->>'quest' ~ '^[0-9]{1,4}$' THEN (e.props->>'quest')::int END) AS q
      FROM starters s
      JOIN "AnalyticsEvent" e ON e."playerId" = s.pid AND e.name = 'tutorial_step'
        AND e.at >= ${new Date(from)}::timestamp
      GROUP BY s.pid
    ),
    steps AS (
      SELECT k.step, count(r.pid) AS n
      FROM generate_series(1, ${N}::int) AS k(step)
      LEFT JOIN reach r ON r.q >= k.step
      GROUP BY k.step
    ),
    back AS (
      SELECT s.d0,
        EXISTS (SELECT 1 FROM "AnalyticsEvent" e WHERE e."playerId" = s.pid AND e.name = 'session_start'
          AND e.at >= s.d0 + interval '1 day' AND e.at < s.d0 + interval '2 days') AS d1,
        EXISTS (SELECT 1 FROM "AnalyticsEvent" e WHERE e."playerId" = s.pid AND e.name = 'session_start'
          AND e.at >= s.d0 + interval '7 days' AND e.at < s.d0 + interval '8 days') AS d7
      FROM starters s
    ),
    daily AS (
      SELECT to_char(d0, 'YYYY-MM-DD') AS day, count(*) AS n,
        count(*) FILTER (WHERE d1) AS d1, count(*) FILTER (WHERE d7) AS d7
      FROM back GROUP BY d0
    )
    SELECT
      (SELECT json_agg(json_build_object('step', step, 'n', n) ORDER BY step) FROM steps) AS steps,
      (SELECT json_agg(json_build_object('day', day, 'n', n, 'd1', d1, 'd7', d7)) FROM daily) AS daily`);

  const byDay = new Map((row?.daily ?? []).map((d) => [d.day, d]));
  // a share is known once its whole day has passed
  const share = (n: number, of: number, lag: number, day: number) =>
    of === 0 || day + (lag + 1) * DAY > now ? null : n / of;
  const daily: FunnelDay[] = [];
  const sums = { n1: 0, b1: 0, n7: 0, b7: 0 };
  for (let d = to - DAY; d >= from; d -= DAY) {
    const r = byDay.get(isoDay(d));
    const n = Number(r?.n ?? 0);
    const b1 = Number(r?.d1 ?? 0);
    const b7 = Number(r?.d7 ?? 0);
    const d1 = share(b1, n, 1, d);
    const d7 = share(b7, n, 7, d);
    if (d1 !== null) {
      sums.n1 += n;
      sums.b1 += b1;
    }
    if (d7 !== null) {
      sums.n7 += n;
      sums.b7 += b7;
    }
    daily.push({ day: isoDay(d), newPlayers: n, d1Players: b1, d7Players: b7, d1, d7 });
  }
  const starters = daily.reduce((s, d) => s + d.newPlayers, 0);
  const reached = new Map((row?.steps ?? []).map((x) => [Number(x.step), Number(x.n)]));
  const steps: FunnelStep[] = [];
  let prev = starters;
  for (let step = 1; step <= N; step++) {
    const players = reached.get(step) ?? 0;
    steps.push({
      step,
      players,
      ofStarters: starters ? players / starters : null,
      drop: prev ? (prev - players) / prev : null,
    });
    prev = players;
  }
  return {
    days,
    from: isoDay(from),
    to: isoDay(to - DAY),
    tutorialQuests: N,
    starters,
    steps,
    daily,
    retention: {
      d1: sums.n1 ? sums.b1 / sums.n1 : null,
      d7: sums.n7 ? sums.b7 / sums.n7 : null,
    },
  };
}
