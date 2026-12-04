import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context';
import { isCleanText, type AccountInfo } from '@thawline/shared';
import { badRequest, unauthorized } from '../errors';
import { deletePlayer } from '../game/account';
import { wordsNow } from '../game/moderation';
import { cityIntent } from './helpers';

export async function accountRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  /** The Account screen (M8): the player id to quote to support, and which sign-ins are linked. */
  app.get('/account', async (req): Promise<AccountInfo> => {
    const p = await ctx.db.player.findUnique({
      where: { id: req.playerId },
      select: {
        id: true,
        name: true,
        appleSub: true,
        googleSub: true,
        email: true,
        createdAt: true,
        deletedAt: true,
      },
    });
    // an access token outlives a deleted account by up to its lifetime
    if (!p || p.deletedAt) throw unauthorized('account_gone');
    return {
      id: p.id,
      name: p.name,
      linked: { apple: !!p.appleSub, google: !!p.googleSub },
      email: p.email,
      createdAt: p.createdAt.getTime(),
    };
  });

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
    if (!isCleanText(name, await wordsNow(ctx.live))) throw badRequest('name_not_allowed');
    return cityIntent(ctx, req, (a) => {
      a.player.name = name;
      return { name };
    });
  });

  /** In-app account deletion (App Store 5.1.1(v)): see `deletePlayer`. */
  app.post('/account/delete', async (req) => {
    z.object({ confirm: z.literal('DELETE') }).parse(req.body);
    const { appleRevoked } = await deletePlayer(ctx, req.playerId);
    if (appleRevoked === false) req.log.warn('apple token revocation failed on account deletion');
    return { ok: true };
  });
}
