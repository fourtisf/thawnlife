/**
 * BullMQ worker process. M2: finishes timers at their exact end and pushes `timer.done`.
 * Later milestones add march resolution, raids, resets and mobile push here.
 */
import { Worker } from 'bullmq';
import { loadConfig } from './config';
import { createDb } from './db';
import { connectionFrom, TIMER_QUEUE, type TimerJob } from './jobs/timers';
import { createHub } from './realtime/hub';
import { withCity } from './game/service';

const config = loadConfig();
if (!config.REDIS_URL) {
  console.error('[thawline-worker] REDIS_URL is required');
  process.exit(1);
}
const db = createDb(config.DATABASE_URL);
const hub = createHub(config.REDIS_URL);

export async function runTimerJob(job: TimerJob): Promise<void> {
  const r = await withCity(
    db,
    job.playerId,
    () => Date.now(),
    () => null,
  );
  for (const e of r.events) hub.publish(job.playerId, { ...e });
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
  await hub.close();
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
