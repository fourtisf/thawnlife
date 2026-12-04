/**
 * BullMQ worker process. Ticks a city at each timer's exact end: finishes builds, research,
 * training and healing (`timer.done`), resolves march stages on server time (arrival, battle,
 * work, return; raids on this city), then queues the next jobs. A second queue closes finished
 * PvP seasons every few minutes (leaderboard snapshots and reward mails, once per board).
 */
import { Queue, Worker } from 'bullmq';
import { loadConfig } from './config';
import { createDb } from './db';
import { connectionFrom, createTimerScheduler, TIMER_QUEUE, type TimerJob } from './jobs/timers';
import { createHub } from './realtime/hub';
import { withCity } from './game/service';
import { createViewCache } from './game/viewcache';
import { createRankStore } from './game/ranks';
import { closeSeasons } from './game/boards';
import { afterCommit } from './routes/helpers';
import { GAME_DATA } from '@thawline/content';
import { fuelMaxOf, pacing } from './game/model';
import { eveningNudge, finishPurchases, pruneAnalytics } from './jobs/live';
import { iapFromConfig, pushFromConfig } from './services';

const config = loadConfig();
if (!config.REDIS_URL) {
  console.error('[thawline-worker] REDIS_URL is required');
  process.exit(1);
}
const db = createDb(config.DATABASE_URL);
const hub = createHub(config.REDIS_URL);
const timers = createTimerScheduler(config.REDIS_URL);
const cache = createViewCache(config.REDIS_URL);
const ranks = createRankStore(config.REDIS_URL);
const push = pushFromConfig(config, db, Date.now);
const iap = iapFromConfig(config);

/** Tick the city at the job's time: finishes timers and settles marches, then chains the next jobs. */
export async function runTimerJob(job: TimerJob): Promise<void> {
  // the request before this job (the transaction marks the city seen now)
  const r = await withCity(
    db,
    job.playerId,
    () => Date.now(),
    (a) => a.player.lastSeenAt,
  );
  await afterCommit({ hub, timers, cache, ranks, push }, r.agg, r.now, r.events);
  hub.publish(job.playerId, { type: 'city.updated', serverNow: r.now });
  // pushes (M7) only reach players who are not in the game right now
  if (r.now - r.out < 60_000) return;
  const a = r.agg;
  for (const e of r.events) {
    if (e.type !== 'timer.done') continue;
    if (e.kind === 'build') {
      const kind = a.buildings.get(e.ref)?.kind;
      const others = GAME_DATA.buildings.others as Record<string, { name: string }>;
      const name =
        kind === 'furnace' ? GAME_DATA.buildings.furnace.name : kind ? others[kind]?.name : undefined;
      await push.notify(a.playerId, 'timers', 'push.timers.build', { what: name ?? e.ref, lvl: e.lvl });
    } else if (e.kind === 'research') {
      const name = (GAME_DATA.research as Record<string, { name: string }>)[e.ref]?.name;
      await push.notify(a.playerId, 'timers', 'push.timers.research', { what: name ?? e.ref, lvl: e.lvl });
    }
  }
  const warn = pacing(a).blizzardWarnSec * 1000 + 60_000;
  if (
    job.ref === 's:storm' &&
    !a.bliz.active &&
    a.bliz.nextAt - r.now <= warn &&
    a.city.fuel < fuelMaxOf(a) * 0.25
  )
    await push.notify(a.playerId, 'storm', 'push.storm');
}

const worker = new Worker<TimerJob>(TIMER_QUEUE, async (j) => runTimerJob(j.data), {
  connection: connectionFrom(config.REDIS_URL),
  concurrency: 8,
});
worker.on('failed', (j, err) => console.error('[thawline-worker] job failed', j?.id, err.message));

/** Season close (M6): idempotent, so every worker process may run it. */
const SEASON_QUEUE = 'thaw-seasons';
const seasonQueue = new Queue(SEASON_QUEUE, { connection: connectionFrom(config.REDIS_URL) });
void seasonQueue
  .upsertJobScheduler(
    'close-seasons',
    { every: 10 * 60_000 },
    { name: 'close', opts: { removeOnComplete: 50 } },
  )
  .catch((e: Error) => console.error('[thawline-worker] season schedule', e.message));
const seasons = new Worker(
  SEASON_QUEUE,
  async () => {
    const n = await closeSeasons({ db, ranks }, Date.now());
    if (n) console.log('[thawline-worker] closed', n, 'season boards');
  },
  { connection: connectionFrom(config.REDIS_URL), concurrency: 1 },
);
seasons.on('failed', (j, err) => console.error('[thawline-worker] season job failed', j?.id, err.message));

/** Hourly live-ops chores (M7). */
const LIVE_QUEUE = 'thaw-live';
const liveQueue = new Queue(LIVE_QUEUE, { connection: connectionFrom(config.REDIS_URL) });
void liveQueue
  .upsertJobScheduler('live-hourly', { every: 3_600_000 }, { name: 'hourly', opts: { removeOnComplete: 50 } })
  .catch((e: Error) => console.error('[thawline-worker] live schedule', e.message));
const live = new Worker(
  LIVE_QUEUE,
  async () => {
    const now = Date.now();
    const finished = await finishPurchases({ db, iap, push }, now);
    const pruned = await pruneAnalytics({ db }, now);
    const nudged = await eveningNudge({ db, iap, push }, now);
    console.log('[thawline-worker] live hourly', { finished, pruned: pruned.count, nudged });
  },
  { connection: connectionFrom(config.REDIS_URL), concurrency: 1 },
);
live.on('failed', (j, err) => console.error('[thawline-worker] live job failed', j?.id, err.message));
console.log('[thawline-worker] started');

const stop = async () => {
  await Promise.allSettled([
    worker.close(),
    seasons.close(),
    seasonQueue.close(),
    live.close(),
    liveQueue.close(),
  ]);
  await Promise.allSettled([hub.close(), timers.close(), cache.close(), ranks.close()]);
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
