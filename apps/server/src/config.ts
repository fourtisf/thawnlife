import { z } from 'zod';

const csv = z
  .string()
  .default('')
  .transform((s) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  );

/** Parses durations like `900`, `15m`, `2h`, `30s` into seconds. */
const duration = z
  .union([z.number(), z.string()])
  .default('15m')
  .transform((v) => {
    if (typeof v === 'number') return v;
    const m = /^(\d+)\s*([smhd]?)$/.exec(v.trim());
    if (!m) throw new Error(`bad duration ${v}`);
    const n = Number(m[1]);
    return n * ({ '': 1, s: 1, m: 60, h: 3600, d: 86400 } as const)[m[2] as '' | 's' | 'm' | 'h' | 'd'];
  });

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  HOST: z.string().default('0.0.0.0'),
  /** Proxy hops trusted for X-Forwarded-For: an address/CIDR list, or `loopback` (Nginx on the box). */
  TRUST_PROXY: z.string().default('loopback'),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().default('postgresql://thawline:thawline@localhost:5432/thawline?schema=public'),
  /** Empty = no Redis: realtime fan-out stays in-process and timer jobs are not queued. */
  REDIS_URL: z.string().default(''),
  JWT_SECRET: z.string().min(16).default('dev-only-access-secret-change-me'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-only-refresh-secret-change-me'),
  JWT_ACCESS_TTL: duration,
  JWT_REFRESH_TTL_DAYS: z.coerce.number().default(60),
  APPLE_CLIENT_IDS: csv,
  GOOGLE_CLIENT_IDS: csv,
  CORS_ORIGINS: csv,
  PACING_PROFILE: z.enum(['production', 'demo']).default('production'),
  /** Login/refresh attempts per IP per minute (sign-in routes). */
  AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(20),
  RATE_LIMIT_PER_MIN: z.coerce.number().default(240),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const c = Env.parse(env);
  if (
    c.NODE_ENV === 'production' &&
    (c.JWT_SECRET.startsWith('dev-only') || c.JWT_REFRESH_SECRET.startsWith('dev-only'))
  )
    throw new Error('JWT secrets must be set in production');
  return c;
}
