/**
 * Leaderboards (M6) on Redis sorted sets: chief power per state (`lb:power:<state>`, written after
 * every commit), alliance power per state (`lb:alliance:<state>`, rebuilt from SQL at most once a
 * minute), arena points across states (`lb:arena:<season>`) and the day's Hall of Chiefs points per
 * state (`lb:hall:<state>:<day>`, M7: written after commits, not rebuilt). The database stays the source of
 * truth: an empty set is rebuilt from it, so losing Redis only costs one query per board.
 * Without Redis (tests, a single dev process) the same sorted sets live in memory.
 */
import { Redis } from 'ioredis';

export interface RankEntry {
  id: string;
  score: number;
}

export interface RankStore {
  /** Set one member's score (the set expires `ttlSec` after this write when given). */
  set(key: string, id: string, score: number, ttlSec?: number): Promise<void>;
  remove(key: string, id: string): Promise<void>;
  /** Replace a whole board, expiring after `ttlSec` when given. */
  replace(key: string, rows: RankEntry[], ttlSec?: number): Promise<void>;
  /** Highest scores first. */
  top(key: string, n: number): Promise<RankEntry[]>;
  /** 1-based rank (highest first) and score; null when absent. */
  rankOf(key: string, id: string): Promise<{ rank: number; score: number } | null>;
  size(key: string): Promise<number>;
  /** A plain flag with a time to live (board freshness). */
  fresh(key: string): Promise<boolean>;
  mark(key: string, ttlSec: number): Promise<void>;
  close(): Promise<void>;
}

export const powerKey = (stateId: number): string => `lb:power:${stateId}`;
export const allianceKey = (stateId: number): string => `lb:alliance:${stateId}`;
export const arenaKey = (season: number): string => `lb:arena:${season}`;
/** Today's Hall of Chiefs points per state (M7), kept two days. */
export const hallKey = (stateId: number, day: string): string => `lb:hall:${stateId}:${day}`;
export const HALL_TTL_SEC = 2 * 86_400;

/** Order like ZREVRANGE: score descending, then member descending. */
const cmp = (a: RankEntry, b: RankEntry): number =>
  b.score - a.score || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

export function createRankStore(redisUrl: string, clock: () => number = Date.now): RankStore {
  if (!redisUrl) return memoryRanks(clock);
  const r = new Redis(redisUrl, { maxRetriesPerRequest: 1, connectTimeout: 1000, enableOfflineQueue: false });
  r.on('error', () => {
    /* rankings fall back to an empty board until Redis is back; the next write rebuilds it */
  });
  const safe = async <T>(f: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await f();
    } catch {
      return fallback;
    }
  };
  return {
    set: (k, id, score, ttl) =>
      safe(async () => {
        if (!ttl) return void (await r.zadd(k, score, id));
        await r.multi().zadd(k, score, id).expire(k, ttl).exec();
      }, undefined),
    remove: (k, id) => safe(async () => void (await r.zrem(k, id)), undefined),
    replace: (k, rows, ttl) =>
      safe(async () => {
        const tmp = `${k}:tmp:${Math.floor(Math.random() * 1e9)}`;
        const m = r.multi();
        if (rows.length) m.zadd(tmp, ...rows.flatMap((x) => [x.score, x.id]));
        if (rows.length) m.rename(tmp, k);
        else m.del(k);
        if (ttl && rows.length) m.expire(k, ttl);
        await m.exec();
      }, undefined),
    top: (k, n) =>
      safe(async () => {
        const flat = await r.zrevrange(k, 0, n - 1, 'WITHSCORES');
        const out: RankEntry[] = [];
        for (let i = 0; i < flat.length; i += 2) out.push({ id: flat[i]!, score: Number(flat[i + 1]) });
        return out;
      }, [] as RankEntry[]),
    rankOf: (k, id) =>
      safe(async () => {
        const [rank, score] = await Promise.all([r.zrevrank(k, id), r.zscore(k, id)]);
        return rank === null || score === null ? null : { rank: rank + 1, score: Number(score) };
      }, null),
    size: (k) => safe(() => r.zcard(k), 0),
    fresh: (k) => safe(async () => (await r.exists(k)) === 1, false),
    mark: (k, ttl) => safe(async () => void (await r.set(k, '1', 'EX', ttl)), undefined),
    close: async () => {
      await r.quit().catch(() => undefined);
    },
  };
}

function memoryRanks(clock: () => number): RankStore {
  const sets = new Map<string, Map<string, number>>();
  const until = new Map<string, number>();
  const live = (k: string): Map<string, number> | null => {
    const u = until.get(k);
    if (u !== undefined && u <= clock()) {
      sets.delete(k);
      until.delete(k);
    }
    return sets.get(k) ?? null;
  };
  const sorted = (k: string): RankEntry[] =>
    [...(live(k) ?? new Map()).entries()].map(([id, score]) => ({ id, score })).sort(cmp);
  const flags = new Map<string, number>();
  return {
    async set(k, id, score, ttl) {
      let s = live(k);
      if (!s) sets.set(k, (s = new Map()));
      s.set(id, score);
      if (ttl) until.set(k, clock() + ttl * 1000);
    },
    async remove(k, id) {
      live(k)?.delete(id);
    },
    async replace(k, rows, ttl) {
      sets.set(k, new Map(rows.map((x) => [x.id, x.score])));
      if (ttl) until.set(k, clock() + ttl * 1000);
      else until.delete(k);
    },
    async top(k, n) {
      return sorted(k).slice(0, n);
    },
    async rankOf(k, id) {
      const s = live(k);
      if (!s?.has(id)) return null;
      const all = sorted(k);
      return { rank: all.findIndex((x) => x.id === id) + 1, score: s.get(id)! };
    },
    async size(k) {
      return live(k)?.size ?? 0;
    },
    async fresh(k) {
      const u = flags.get(k);
      return u !== undefined && u > clock();
    },
    async mark(k, ttl) {
      flags.set(k, clock() + ttl * 1000);
    },
    async close() {},
  };
}
