import { seasonOf } from '@thawline/shared';
import type { AppContext } from '../context';
import { GameError } from '../errors';
import { sendOut } from '../routes/helpers';
import { leaveAlliance } from './alliance';
import { forfeitRaids } from './pvp';
import { arenaKey, powerKey } from './ranks';
import { withCity } from './service';

/**
 * Delete a player and everything it owns (App Store 5.1.1(v), Play account deletion), from the app
 * or from an admin handling a request made on the web page.
 *
 * - Leaves the alliance first (leadership hand-over, member count, rallies) and calls off raids on
 *   the way.
 * - Rows keyed by player id without a foreign key are deleted (chat, helps, gifts, reports about
 *   the player); the rest cascade from `Player` (reports filed and blocks, both ways, included).
 * - Analytics events lose their player id (aggregate KPIs stay; nothing links back).
 * - The Sign in with Apple token is revoked first (Apple's account-deletion guidance).
 * - Kept: other players' mail (battle reports name the attacker as they were then), finished
 *   raid rows other players' reports read, and admin audit rows (the id only).
 */
export async function deletePlayer(
  ctx: Pick<AppContext, 'db' | 'clock' | 'hub' | 'timers' | 'push' | 'ranks' | 'apple'>,
  playerId: string,
): Promise<{ appleRevoked: boolean | null }> {
  const appleRevoked = await revokeApple(ctx, playerId);
  let stateId: number | null = null;
  try {
    const r = await withCity(ctx.db, playerId, ctx.clock, async (a, now, tx) => {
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
    ctx.db.chatMessage.deleteMany({ where: { playerId } }),
    ctx.db.helpRequest.deleteMany({ where: { playerId } }),
    ctx.db.allianceGift.deleteMany({ where: { playerId } }),
    ctx.db.analyticsEvent.updateMany({ where: { playerId }, data: { playerId: null } }),
    // reports about the player (their own reports and blocks cascade)
    ctx.db.report.deleteMany({ where: { targetId: playerId } }),
    ctx.db.player.delete({ where: { id: playerId } }),
  ]);
  if (stateId !== null) await ctx.ranks.remove(powerKey(stateId), playerId);
  await ctx.ranks.remove(arenaKey(seasonOf(ctx.clock())), playerId);
  return { appleRevoked };
}

/**
 * Revoke the player's Sign in with Apple token before the row (and the token) goes. Null when there
 * is nothing to revoke; false when Apple did not accept it (the deletion still goes ahead: the user
 * can also remove THAWLINE under Apple ID → Sign in with Apple).
 */
async function revokeApple(ctx: Pick<AppContext, 'db' | 'apple'>, playerId: string): Promise<boolean | null> {
  const p = await ctx.db.player.findUnique({
    where: { id: playerId },
    select: { appleRefresh: true, appleClientId: true },
  });
  if (!p?.appleRefresh || !p.appleClientId) return null;
  const token = ctx.apple.open(p.appleRefresh);
  if (!token) return false;
  return ctx.apple.revoke(token, p.appleClientId);
}
