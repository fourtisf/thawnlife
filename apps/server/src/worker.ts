/**
 * BullMQ worker process. Ticks a city at each timer's exact end: finishes builds, research,
 * training and healing (`timer.done`), resolves march stages on server time (arrival, battle,
 * work, return), then queues the next jobs. Later milestones add raids, resets and mobile push.
 */
import { Worker } from 'bullmq';
import { loadConfig } from './config';
import { createDb } from './db';
import { connectionFrom, createTimerScheduler, TIMER_QUEUE, type TimerJob } from './jobs/timers';
import { createHub } from './realtime/hub';
import { withCity } from './game/service';
import { createViewCache } from './game/viewcache';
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

/** Tick the city at the job's time: finishes timers and settles marches, then chains the next jobs. */
export async function runTimerJob(job: TimerJob): Promise<void> {
  const r = await withCity(
    db,
    job.playerId,
    () => Date.now(),
    () => null,
  );
  await afterCommit({ hub, timers, cache }, r.agg, r.now, r.events);
  hub.publish(job.playerId, { type: 'city.updated', serverNow: r.now });
}

const worker = new Worker<TimerJob>(TIMER_QUEUE, async (j) => runTimerJob(j.data), {
  connection: connectionFrom(config.REDIS_URL),
  concurrency: 8,
});
worker.on('failed', (j, err) => console.error('[thawline-worker] job failed', j?.id, err.message));
console.log('[thawline-worker] started');

const stop = async () => {
  await worker.close();
  await Promise.allSettled([hub.close(), timers.close(), cache.close()]);
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
