import { readFileSync } from 'node:fs';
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

const flag = (d: '0' | '1') =>
  z
    .enum(['0', '1', 'true', 'false'])
    .default(d)
    .transform((v) => v === '1' || v === 'true');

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
  /** Sign in with Apple key (token exchange and revocation on account deletion), see DEPLOY.md. */
  APPLE_TEAM_ID: z.string().default(''),
  APPLE_SIGNIN_KEY_ID: z.string().default(''),
  /** Path of the .p8 key, or the PEM itself (`\n` escapes allowed). */
  APPLE_SIGNIN_KEY: z.string().default(''),
  /** 32 random bytes, base64: seals the Apple refresh tokens kept for revocation. */
  TOKEN_ENC_KEY: z.string().default(''),
  CORS_ORIGINS: csv,
  PACING_PROFILE: z.enum(['production', 'demo']).default('production'),
  /** Login/refresh attempts per IP per minute (sign-in routes). */
  AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(20),
  RATE_LIMIT_PER_MIN: z.coerce.number().default(240),

  // ---- in-app purchases (M7)
  /** iOS bundle id the App Store transactions must carry. */
  APPLE_BUNDLE_ID: z.string().default(''),
  /** SHA-256 of Apple Root CA - G3 (see docs/DEPLOY.md to check it). */
  APPLE_ROOT_CA_SHA256: z
    .string()
    .default('63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179'),
  /** Accept store sandbox purchases (TestFlight, App Review, Play license testers); not counted as revenue. */
  IAP_ALLOW_SANDBOX: flag('1'),
  /** `test:<id>` receipts for local play and CI. Refused in production. */
  IAP_TEST_MODE: flag('0'),
  GOOGLE_PACKAGE_NAME: z.string().default(''),
  /** Path of a service-account key with the Play Developer API (or the JSON itself). */
  GOOGLE_SERVICE_ACCOUNT: z.string().default(''),
  /** Shared secret on the Play real-time developer notification push URL (`?token=`). */
  GOOGLE_RTDN_TOKEN: z.string().default(''),

  // ---- push (M7)
  FCM_PROJECT_ID: z.string().default(''),
  /** Path of a service-account key allowed to send with Firebase Cloud Messaging (or the JSON). */
  FCM_SERVICE_ACCOUNT: z.string().default(''),

  // ---- email (sign-up and password-reset codes)
  /** SMTP server of the support mailbox (e.g. smtp.hostinger.com); empty = no email codes. */
  SMTP_HOST: z.string().default(''),
  /** 465 = TLS from the start (SMTPS); 587 = STARTTLS. */
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  /** Sender shown to players, e.g. `THAWLINE <support@thawline.app>` (default: the SMTP user). */
  MAIL_FROM: z.string().default(''),

  // ---- admin (M7)
  /** Admin dashboard logins: `name:sha256(password)` pairs, comma-separated. */
  ADMIN_USERS: csv,
  ADMIN_JWT_SECRET: z.string().min(16).default('dev-only-admin-secret-change-me'),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const c = Env.parse(env);
  // the built-in dev defaults and the `.env.example` placeholders
  const placeholder = (s: string) => /^(dev-only|change-me)/.test(s);
  if (c.NODE_ENV === 'production' && (placeholder(c.JWT_SECRET) || placeholder(c.JWT_REFRESH_SECRET)))
    throw new Error('JWT secrets must be set in production');
  if (c.NODE_ENV === 'production' && c.IAP_TEST_MODE)
    throw new Error('IAP_TEST_MODE is not allowed in production');
  if (c.NODE_ENV === 'production' && c.ADMIN_USERS.length && placeholder(c.ADMIN_JWT_SECRET))
    throw new Error('ADMIN_JWT_SECRET must be set in production');
  if (c.APPLE_SIGNIN_KEY && (!c.TOKEN_ENC_KEY || !c.APPLE_TEAM_ID || !c.APPLE_SIGNIN_KEY_ID))
    throw new Error('APPLE_SIGNIN_KEY needs APPLE_TEAM_ID, APPLE_SIGNIN_KEY_ID and TOKEN_ENC_KEY');
  if (c.SMTP_HOST && (!c.SMTP_USER || !c.SMTP_PASS))
    throw new Error('SMTP_HOST needs SMTP_USER and SMTP_PASS');
  return c;
}

/** A secret given as a file path or as the JSON itself. */
export function readSecret(v: string): string {
  if (!v || v.trimStart().startsWith('{')) return v;
  return readFileSync(v, 'utf8');
}
