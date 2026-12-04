/**
 * Minimum client version (M8). Builds send `X-Client: <ios|android|web>/<major.minor.patch>`. When
 * live config sets a minimum for that platform and the build is older, game requests answer 426
 * `update_required` and the client sends the player to the store. Raise the minimum after a release
 * that changes the protocol, once the new build is live in both stores.
 *
 * Requests without the header pass (tests, tools, builds from before M8). So do purchases (a paid
 * transaction must always be granted), account deletion, store notifications, health checks, the
 * admin API and the WebSocket (the client meets the gate on its next request anyway).
 */
import type { FastifyInstance } from 'fastify';
import { GameError } from '../errors';
import type { LiveConfigReader } from '../game/liveconfig';

export const CLIENT_PLATFORMS = ['ios', 'android', 'web'] as const;
export type ClientPlatform = (typeof CLIENT_PLATFORMS)[number];
export type Version = readonly [number, number, number];

const EXEMPT = ['/health', '/admin/', '/iap/', '/ws', '/account/delete'];

export function parseVersion(v: string): Version | null {
  const m = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** `X-Client: ios/1.2.3` → `{ platform, version }`, or null when absent or malformed. */
export function parseClient(h: unknown): { platform: ClientPlatform; version: Version } | null {
  if (typeof h !== 'string') return null;
  const [p, v] = h.trim().toLowerCase().split('/');
  const version = v ? parseVersion(v) : null;
  if (!version || !(CLIENT_PLATFORMS as readonly string[]).includes(p ?? '')) return null;
  return { platform: p as ClientPlatform, version };
}

export function isOlder(v: Version, min: Version): boolean {
  for (let i = 0; i < 3; i++) if (v[i] !== min[i]) return v[i]! < min[i]!;
  return false;
}

export function registerClientGate(app: FastifyInstance, live: LiveConfigReader): void {
  app.addHook('onRequest', async (req) => {
    const c = parseClient(req.headers['x-client']);
    if (!c) return;
    const path = req.url.split('?')[0] ?? '';
    if (EXEMPT.some((e) => (e.endsWith('/') ? path.startsWith(e) : path === e))) return;
    const min = parseVersion((await live.get()).client.minVersion[c.platform]);
    if (min && isOlder(c.version, min))
      throw new GameError(
        'update_required',
        `This version is no longer supported: update to ${min.join('.')}`,
        426,
      );
  });
}
