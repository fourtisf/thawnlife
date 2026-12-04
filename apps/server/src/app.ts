import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import { GAME_DATA } from '@thawline/content';
import { AllianceError, ArmyError, LiveError } from '@thawline/shared';
import { Redis } from 'ioredis';
import { ZodError } from 'zod';
import { appleTokensFromConfig } from './auth/apple-tokens';
import { createIdentityVerifier } from './auth/providers';
import type { Config } from './config';
import type { AppContext } from './context';
import { createDb } from './db';
import { GameError } from './errors';
import { registerClientGate } from './plugins/client-gate';
import { createTimerScheduler } from './jobs/timers';
import { createViewCache } from './game/viewcache';
import { createRankStore } from './game/ranks';
import { authPlugin } from './plugins/auth';
import { createHub } from './realtime/hub';
import { accountRoutes } from './routes/account';
import { moderationRoutes } from './routes/moderation';
import { allianceRoutes } from './routes/alliance';
import { armyRoutes } from './routes/army';
import { authRoutes } from './routes/auth';
import { cityRoutes } from './routes/city';
import { mailRoutes } from './routes/mail';
import { progressRoutes } from './routes/progress';
import { pvpRoutes } from './routes/pvp';
import { liveRoutes } from './routes/live';
import { shopRoutes } from './routes/shop';
import { iapFromConfig, pushFromConfig } from './services';
import { emailFromConfig } from './email/sender';
import { createLiveConfig } from './game/liveconfig';
import { adminRoutes } from './routes/admin';
import { wsRoutes } from './routes/ws';
import { worldRoutes } from './routes/world';

export type AppOverrides = Partial<Omit<AppContext, 'config' | 'tokens'>>;

export async function buildApp(
  config: Config,
  overrides: AppOverrides = {},
): Promise<FastifyInstance & { ctx: AppContext }> {
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: config.LOG_LEVEL },
    // only the local reverse proxy (Nginx) may set X-Forwarded-For; a client cannot spoof its IP
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 256 * 1024,
  });
  const ctx: AppContext = {
    config,
    db: overrides.db ?? createDb(config.DATABASE_URL),
    clock: overrides.clock ?? (() => Date.now()),
    tokens: {
      accessSecret: config.JWT_SECRET,
      accessTtlSec: config.JWT_ACCESS_TTL,
      refreshTtlDays: config.JWT_REFRESH_TTL_DAYS,
    },
    verifier:
      overrides.verifier ??
      createIdentityVerifier({
        appleClientIds: config.APPLE_CLIENT_IDS,
        googleClientIds: config.GOOGLE_CLIENT_IDS,
      }),
    apple: overrides.apple ?? appleTokensFromConfig(config),
    hub: overrides.hub ?? createHub(config.REDIS_URL),
    timers: overrides.timers ?? createTimerScheduler(config.REDIS_URL),
    cache: overrides.cache ?? createViewCache(config.REDIS_URL, overrides.clock ?? Date.now),
    ranks: overrides.ranks ?? createRankStore(config.REDIS_URL, overrides.clock ?? Date.now),
    iap: overrides.iap ?? iapFromConfig(config, overrides.clock),
    push: null as unknown as AppContext['push'],
    live: null as unknown as AppContext['live'],
    email: overrides.email ?? emailFromConfig(config),
  };
  ctx.push = overrides.push ?? pushFromConfig(config, ctx.db, ctx.clock);
  ctx.live = overrides.live ?? createLiveConfig(ctx.db, ctx.clock);

  await app.register(cors, {
    origin: config.CORS_ORIGINS.length ? config.CORS_ORIGINS : true,
    credentials: false,
    // the plugin's default is GET, HEAD and POST; unblocking is `DELETE /blocks/:id`
    methods: ['GET', 'HEAD', 'POST', 'DELETE'],
  });
  // Shared counters across PM2 instances when Redis is configured.
  const limiterRedis = config.REDIS_URL
    ? new Redis(config.REDIS_URL, {
        connectTimeout: 1000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      })
    : null;
  await app.register(rateLimit, {
    max: config.RATE_LIMIT_PER_MIN,
    timeWindow: '1 minute',
    ...(limiterRedis ? { redis: limiterRedis, skipOnError: true } : {}),
    // Per player on game routes (players behind one carrier NAT share an IP). A made-up token only
    // reaches routes that answer 401; sign-in routes override this with the client IP.
    keyGenerator: (req) => req.headers.authorization?.slice(-24) ?? req.ip,
  });
  await app.register(websocket);
  await app.register(authPlugin, { tokens: ctx.tokens });
  registerClientGate(app, ctx.live);

  app.setErrorHandler(
    (err: FastifyError | GameError | ArmyError | AllianceError | LiveError | ZodError, _req, reply) => {
      if (err instanceof GameError)
        return reply.status(err.status).send({ error: err.code, message: err.message });
      // shared army rules reject with the same stable codes
      if (err instanceof ArmyError)
        return reply
          .status(err.code === 'bad_request' ? 400 : 409)
          .send({ error: err.code, message: err.code });
      if (err instanceof AllianceError) return reply.status(409).send({ error: err.code, message: err.code });
      if (err instanceof LiveError)
        return reply
          .status(err.code === 'bad_request' ? 400 : 409)
          .send({ error: err.code, message: err.code });
      if (err instanceof ZodError)
        return reply.status(400).send({ error: 'bad_request', issues: err.issues.slice(0, 5) });
      const status = (err as FastifyError).statusCode ?? 500;
      if (status >= 500) app.log.error(err);
      return reply.status(status).send({
        error: status === 429 ? 'rate_limited' : status >= 500 ? 'internal' : 'bad_request',
        message: err.message,
      });
    },
  );

  app.get('/health', async () => ({ ok: true, game: GAME_DATA.meta.name, time: ctx.clock() }));
  await app.register(async (i) => authRoutes(i, ctx));
  await app.register(async (i) => cityRoutes(i, ctx));
  await app.register(async (i) => armyRoutes(i, ctx));
  await app.register(async (i) => progressRoutes(i, ctx));
  await app.register(async (i) => mailRoutes(i, ctx));
  await app.register(async (i) => worldRoutes(i, ctx));
  await app.register(async (i) => allianceRoutes(i, ctx));
  await app.register(async (i) => pvpRoutes(i, ctx));
  await app.register(async (i) => shopRoutes(i, ctx));
  await app.register(async (i) => liveRoutes(i, ctx));
  await app.register(async (i) => adminRoutes(i, ctx));
  await app.register(async (i) => accountRoutes(i, ctx));
  await app.register(async (i) => moderationRoutes(i, ctx));
  await app.register(async (i) => wsRoutes(i, ctx));

  app.addHook('onClose', async () => {
    await Promise.allSettled([
      ctx.hub.close(),
      ctx.timers.close(),
      ctx.cache.close(),
      ctx.ranks.close(),
      limiterRedis?.quit(),
    ]);
    if (!overrides.db) await ctx.db.$disconnect();
  });
  const out = app as unknown as FastifyInstance & { ctx: AppContext };
  out.ctx = ctx;
  return out;
}
