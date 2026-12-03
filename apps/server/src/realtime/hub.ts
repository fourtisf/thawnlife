/**
 * Realtime fan-out. Each API instance keeps its own WebSocket connections; messages for a player
 * are published on Redis (`thaw:p:<playerId>`) so whichever instance holds the socket delivers it.
 * Without Redis (tests, single dev process) delivery is in-process.
 */
import { Redis } from 'ioredis';

export interface RealtimeMessage {
  type: string;
  [k: string]: unknown;
}

export interface Hub {
  publish(playerId: string, msg: RealtimeMessage): void;
  subscribe(playerId: string, send: (msg: RealtimeMessage) => void): () => void;
  close(): Promise<void>;
}

const CH = 'thaw:p:';

export function createHub(redisUrl: string): Hub {
  const local = new Map<string, Set<(m: RealtimeMessage) => void>>();
  const deliver = (id: string, msg: RealtimeMessage) => {
    for (const f of local.get(id) ?? []) {
      try {
        f(msg);
      } catch {
        /* a broken socket must not stop the others */
      }
    }
  };
  if (!redisUrl) {
    return {
      publish: deliver,
      subscribe(id, send) {
        let s = local.get(id);
        if (!s) local.set(id, (s = new Set()));
        s.add(send);
        return () => {
          s.delete(send);
          if (!s.size) local.delete(id);
        };
      },
      async close() {},
    };
  }
  const pub = new Redis(redisUrl, { maxRetriesPerRequest: 2, lazyConnect: false });
  const sub = new Redis(redisUrl, { maxRetriesPerRequest: 2, lazyConnect: false });
  void sub.psubscribe(CH + '*');
  sub.on('pmessage', (_p, channel, raw) => {
    try {
      deliver(channel.slice(CH.length), JSON.parse(raw) as RealtimeMessage);
    } catch {
      /* ignore malformed */
    }
  });
  return {
    publish(id, msg) {
      void pub.publish(CH + id, JSON.stringify(msg));
    },
    subscribe(id, send) {
      let s = local.get(id);
      if (!s) local.set(id, (s = new Set()));
      s.add(send);
      return () => {
        s.delete(send);
        if (!s.size) local.delete(id);
      };
    },
    async close() {
      await Promise.allSettled([pub.quit(), sub.quit()]);
    },
  };
}
