/**
 * Short-lived cache of world-map sector views (`wv:<state>:<sx>.<sy>`). Redis when configured, so
 * every API instance shares it; in-process otherwise (tests, single dev process). Writes to a
 * sector's objects or cities delete its entry after the transaction commits.
 */
import { Redis } from 'ioredis';

export interface ViewCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec: number): Promise<void>;
  del(keys: string[]): Promise<void>;
  close(): Promise<void>;
}

export const viewKey = (stateId: number, sector: string): string => `wv:${stateId}:${sector}`;

export function createViewCache(redisUrl: string, clock: () => number = Date.now): ViewCache {
  if (!redisUrl) {
    const m = new Map<string, { v: string; until: number }>();
    return {
      async get(k) {
        const e = m.get(k);
        if (!e) return null;
        if (e.until <= clock()) {
          m.delete(k);
          return null;
        }
        return e.v;
      },
      async set(k, v, ttl) {
        m.set(k, { v, until: clock() + ttl * 1000 });
        if (m.size > 4096) m.delete(m.keys().next().value!);
      },
      async del(keys) {
        for (const k of keys) m.delete(k);
      },
      async close() {},
    };
  }
  const r = new Redis(redisUrl, { maxRetriesPerRequest: 1, connectTimeout: 1000, enableOfflineQueue: false });
  r.on('error', () => {
    /* a cache outage only costs database reads */
  });
  return {
    async get(k) {
      try {
        return await r.get(k);
      } catch {
        return null;
      }
    },
    async set(k, v, ttl) {
      try {
        await r.set(k, v, 'EX', ttl);
      } catch {
        /* ignore */
      }
    },
    async del(keys) {
      if (!keys.length) return;
      try {
        await r.del(...keys);
      } catch {
        /* ignore: the entry expires on its own */
      }
    },
    async close() {
      await r.quit().catch(() => undefined);
    },
  };
}
