import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context';
import { GameError } from '../errors';
import { leaveAlliance } from '../game/alliance';
import { forfeitRaids } from '../game/pvp';
import { arenaKey, powerKey } from '../game/ranks';
import { seasonOf } from '@thawline/shared';
import { withCity } from '../game/service';
import { cityIntent, sendOut } from './helpers';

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
    // leave the alliance first (leadership hand-over, member count, rallies), then drop the rows
    // that are keyed by player id without a foreign key
    let stateId: number | null = null;
    try {
      const r = await withCity(ctx.db, req.playerId, ctx.clock, async (a, now, tx) => {
        stateId = a.world?.state.id ?? null;
        await forfeitRaids(tx, a, now);
        return a.ally ? leaveAlliance(tx, a, now) : null;
      });
      await sendOut(ctx, r.agg);
    } catch (e) {
      // a player without a city has no alliance to leave
      if (!(e instanceof GameError && e.status === 404)) throw e;
    }
    await ctx.db.$transaction([
      ctx.db.chatMessage.deleteMany({ where: { playerId: req.playerId } }),
      ctx.db.helpRequest.deleteMany({ where: { playerId: req.playerId } }),
      ctx.db.allianceGift.deleteMany({ where: { playerId: req.playerId } }),
      ctx.db.player.delete({ where: { id: req.playerId } }),
    ]);
    if (stateId !== null) await ctx.ranks.remove(powerKey(stateId), req.playerId);
    await ctx.ranks.remove(arenaKey(seasonOf(ctx.clock())), req.playerId);
    return { ok: true };
  });
}
