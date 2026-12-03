import Fastify, { type FastifyInstance } from 'fastify';
import { GAME_DATA } from '@thawline/content';
import type { Config } from './config';

export async function buildApp(config: Config): Promise<FastifyInstance> {
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: config.LOG_LEVEL },
    trustProxy: true,
  });

  app.get('/health', async () => ({ ok: true, game: GAME_DATA.meta.name, time: Date.now() }));

  return app;
}
