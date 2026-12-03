/**
 * Server timers. When a build or research starts, a delayed BullMQ job is queued for its end; the
 * worker ticks that city at `endsAt` and pushes `timer.done` (WebSocket now, mobile push in M7).
 * The lazy tick finishes timers on any request anyway, so a lost job never loses progress.
 */
import { Queue } from 'bullmq';

export const TIMER_QUEUE = 'thaw-timers';

export interface TimerJob {
  playerId: string;
  ref: string;
  at: number;
}

export interface TimerScheduler {
  schedule(job: TimerJob): Promise<void>;
  close(): Promise<void>;
}

export function connectionFrom(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    password: u.password || undefined,
    username: u.username || undefined,
    db: u.pathname && u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0,
    maxRetriesPerRequest: null,
  };
}

export function createTimerScheduler(redisUrl: string): TimerScheduler {
  if (!redisUrl) return { async schedule() {}, async close() {} };
  const q = new Queue<TimerJob>(TIMER_QUEUE, { connection: connectionFrom(redisUrl) });
  return {
    async schedule(job) {
      await q.add('done', job, {
        delay: Math.max(0, job.at - Date.now()),
        jobId: `${job.playerId}-${job.ref}-${job.at}`,
        removeOnComplete: 1000,
        removeOnFail: 1000,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      });
    },
    async close() {
      await q.close();
    },
  };
}
