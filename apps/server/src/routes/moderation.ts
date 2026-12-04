import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MODERATION } from '@thawline/content';
import type { AppContext } from '../context';
import { block, blockList, fileReport, unblock } from '../game/moderation';

const Uuid = z.string().uuid();

/** Player-side moderation (M8): report a chat line, a player or an alliance; block players. */
export async function moderationRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.post('/report', async (req) => {
    const b = z
      .object({
        kind: z.enum(['chat', 'player', 'alliance']),
        targetId: Uuid,
        ref: z.string().max(20).optional(),
        reason: z.enum(MODERATION.report.reasons),
        note: z.string().max(1000).optional(),
      })
      .parse(req.body ?? {});
    return fileReport(ctx.db, req.playerId, ctx.clock(), b);
  });

  app.get('/blocks', async (req) => ({ blocks: await blockList(ctx.db, req.playerId) }));

  app.post('/blocks', async (req) => {
    const { playerId } = z.object({ playerId: Uuid }).parse(req.body ?? {});
    await block(ctx.db, req.playerId, playerId, ctx.clock());
    return { blocks: await blockList(ctx.db, req.playerId) };
  });

  app.delete('/blocks/:id', async (req) => {
    const { id } = z.object({ id: Uuid }).parse(req.params);
    await unblock(ctx.db, req.playerId, id);
    return { blocks: await blockList(ctx.db, req.playerId) };
  });
}
