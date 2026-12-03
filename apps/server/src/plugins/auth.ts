import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { verifyAccess, type TokenConfig } from '../auth/tokens';
import { unauthorized } from '../errors';

declare module 'fastify' {
  interface FastifyRequest {
    playerId: string;
  }
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export const authPlugin = fp<{ tokens: TokenConfig }>(async (app, opts) => {
  app.decorateRequest('playerId', '');
  app.decorate('authenticate', async (req: FastifyRequest) => {
    const h = req.headers.authorization;
    if (!h || !h.startsWith('Bearer ')) throw unauthorized('token_missing');
    req.playerId = await verifyAccess(opts.tokens, h.slice(7));
  });
});
