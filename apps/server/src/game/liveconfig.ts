/**
 * Live-ops switches the admin dashboard edits (M7), cached per process for 30 s. Unknown keys and
 * bad values are ignored: the defaults (everything on) apply.
 */
import { z } from 'zod';
import { MODERATION } from '@thawline/content';
import type { Db } from '../db';

const Version = z.string().regex(/^(\d{1,4}\.\d{1,4}\.\d{1,4})?$/);

export const LIVE_CONFIG = {
  offers: z.object({ enabled: z.boolean() }),
  wheel: z.object({ enabled: z.boolean() }),
  festival: z.object({ enabled: z.boolean() }),
  hall: z.object({ enabled: z.boolean() }),
  motd: z.object({ text: z.string().max(300), until: z.number().int().nullable() }),
  /** Extra filtered words (M8): `word` whole, `word*` anywhere in a word. */
  words: z.object({
    extra: z.array(z.string().trim().toLowerCase().min(2).max(MODERATION.extraLen)).max(MODERATION.extraMax),
  }),
  /** Oldest supported build per platform (M8), `major.minor.patch`; empty: no minimum. */
  client: z.object({
    minVersion: z.object({ ios: Version, android: Version, web: Version }),
  }),
} as const;
export type LiveConfigKey = keyof typeof LIVE_CONFIG;
export type LiveConfigValues = { [K in LiveConfigKey]: z.infer<(typeof LIVE_CONFIG)[K]> };

export const LIVE_DEFAULTS: LiveConfigValues = {
  offers: { enabled: true },
  wheel: { enabled: true },
  festival: { enabled: true },
  hall: { enabled: true },
  motd: { text: '', until: null },
  words: { extra: [] },
  client: { minVersion: { ios: '', android: '', web: '' } },
};

export interface LiveConfigReader {
  get(): Promise<LiveConfigValues>;
  /** Drop the cache (after an admin change in this process). */
  reset(): void;
}

export function createLiveConfig(db: Db, clock: () => number = Date.now, ttlMs = 30_000): LiveConfigReader {
  let cached: { at: number; v: LiveConfigValues } | null = null;
  return {
    async get() {
      if (cached && clock() - cached.at < ttlMs) return cached.v;
      const rows = await db.liveConfig.findMany();
      const v: LiveConfigValues = { ...LIVE_DEFAULTS };
      for (const r of rows) {
        const schema = LIVE_CONFIG[r.key as LiveConfigKey];
        const parsed = schema?.safeParse(r.value);
        if (parsed?.success) (v as Record<string, unknown>)[r.key] = parsed.data;
      }
      cached = { at: clock(), v };
      return v;
    },
    reset() {
      cached = null;
    },
  };
}
