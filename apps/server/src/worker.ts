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

/** Tick the city at the job's time: finishes timers and settles marches, then chains the next jobs. */
export async function runTimerJob(job: TimerJob): Promise<void> {
  const r = await withCity(
    db,
    job.playerId,
    () => Date.now(),
    () => null,
  );
  await afterCommit({ hub, timers, cache, ranks }, r.agg, r.now, r.events);
  hub.publish(job.playerId, { type: 'city.updated', serverNow: r.now });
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
console.log('[thawline-worker] started');

const stop = async () => {
  await Promise.allSettled([worker.close(), seasons.close(), seasonQueue.close()]);
  await Promise.allSettled([hub.close(), timers.close(), cache.close(), ranks.close()]);
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
