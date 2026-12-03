import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context';
import { cityIntent } from './helpers';

export async function accountRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.post('/account/name', async (req) => {
    const { name } = z
      .object({
        name: z
          .string()
          .trim()
          .min(2)
          .max(16)
          .regex(/^[\p{L}\p{N} _.-]+$/u),
      })
      .parse(req.body);
    return cityIntent(ctx, req, (a) => {
      a.player.name = name;
      return { name };
    });
  });

  /**
   * In-app account deletion (App Store 5.1.1(v)): removes the player and everything owned by it
   * (cascading FKs). Purchases are kept by the stores; nothing else is retained.
   */
  app.post('/account/delete', async (req) => {
    z.object({ confirm: z.literal('DELETE') }).parse(req.body);
    await ctx.db.player.delete({ where: { id: req.playerId } });
    return { ok: true };
  });
}
