import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { issueTokens, revokeAll, rotateRefresh } from '../auth/tokens';
import type { AppContext } from '../context';
import { GameError, unauthorized } from '../errors';
import { createPlayer } from '../game/players';

const DeviceId = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);

export async function authRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const { db } = ctx;
  // Sign-in is limited per client IP: the Authorization header is not trusted here.
  const authLimit = {
    max: ctx.config.AUTH_RATE_LIMIT_PER_MIN,
    timeWindow: '1 minute',
    keyGenerator: (req: FastifyRequest) => 'auth:' + req.ip,
  };
  const login = async (playerId: string, isNew: boolean) => {
    const p = await db.player.findUnique({ where: { id: playerId } });
    if (!p || p.deletedAt) throw unauthorized('account_gone');
    if (p.banned) throw unauthorized('banned');
    return { playerId, isNew, ...(await issueTokens(db, ctx.tokens, playerId)) };
  };

  /** Guest account bound to a device id (kept in the device keychain / preferences). */
  app.post('/auth/guest', { config: { rateLimit: authLimit } }, async (req) => {
    const { deviceId } = z.object({ deviceId: DeviceId }).parse(req.body);
    const p = await db.player.findUnique({ where: { deviceId } });
    if (p) return login(p.id, false);
    const id = await createPlayer(db, { deviceId }, ctx.config.PACING_PROFILE, ctx.clock());
    return login(id, true);
  });

  /**
   * Keep the Apple refresh token so account deletion can revoke it (Apple's deletion guidance). The
   * native Sign in with Apple button returns an authorization code with the identity token. Best
   * effort: sign-in never fails because Apple did not answer the exchange.
   */
  const keepAppleToken = async (req: FastifyRequest, playerId: string, code?: string, clientId?: string) => {
    if (!code || !clientId || !ctx.apple.enabled) return;
    const refresh = await ctx.apple.exchange(code, clientId);
    if (!refresh) {
      req.log.warn({ playerId }, 'apple code exchange failed: the token cannot be revoked on deletion');
      return;
    }
    await db.player.update({
      where: { id: playerId },
      data: { appleRefresh: ctx.apple.seal(refresh), appleClientId: clientId },
    });
  };
  const AuthCode = z.string().min(10).max(2048).optional();

  /** Sign in with Apple / Google. A new identity on a device that already has a guest links to it. */
  for (const provider of ['apple', 'google'] as const) {
    app.post(`/auth/${provider}`, { config: { rateLimit: authLimit } }, async (req) => {
      const body = z
        .object({ idToken: z.string().min(10), deviceId: DeviceId.optional(), authorizationCode: AuthCode })
        .parse(req.body);
      const { sub, aud } = await ctx.verifier.verify(provider, body.idToken);
      const field = provider === 'apple' ? 'appleSub' : 'googleSub';
      const signIn = async (): Promise<[string, boolean]> => {
        const existing = await db.player.findUnique({ where: { [field]: sub } as { appleSub: string } });
        if (existing) return [existing.id, false];
        const guest = body.deviceId
          ? await db.player.findUnique({ where: { deviceId: body.deviceId } })
          : null;
        if (guest && !guest[field]) {
          await db.player.update({ where: { id: guest.id }, data: { [field]: sub } });
          return [guest.id, false];
        }
        // the device id stays with the account that already has it (one account per device id)
        const id = await createPlayer(
          db,
          { [field]: sub, deviceId: guest ? undefined : body.deviceId },
          ctx.config.PACING_PROFILE,
          ctx.clock(),
        );
        return [id, true];
      };
      const [id, isNew] = await signIn();
      const res = await login(id, isNew);
      if (provider === 'apple') await keepAppleToken(req, id, body.authorizationCode, aud);
      return res;
    });
  }

  /** Attach Apple / Google to the signed-in (guest) account so a reinstall can log back in. */
  app.post('/auth/link', { preHandler: app.authenticate }, async (req) => {
    const body = z
      .object({
        provider: z.enum(['apple', 'google']),
        idToken: z.string().min(10),
        authorizationCode: AuthCode,
      })
      .parse(req.body);
    const { sub, aud } = await ctx.verifier.verify(body.provider, body.idToken);
    const field = body.provider === 'apple' ? 'appleSub' : 'googleSub';
    const other = await db.player.findUnique({ where: { [field]: sub } as { appleSub: string } });
    if (other && other.id !== req.playerId) throw new GameError('identity_in_use');
    await db.player.update({ where: { id: req.playerId }, data: { [field]: sub } });
    if (body.provider === 'apple') await keepAppleToken(req, req.playerId, body.authorizationCode, aud);
    return { ok: true, provider: body.provider };
  });

  app.post(
    '/auth/refresh',
    { config: { rateLimit: { ...authLimit, max: Math.ceil(authLimit.max * 1.5) } } },
    async (req) => {
      const { refreshToken } = z.object({ refreshToken: z.string().min(20) }).parse(req.body);
      const r = await rotateRefresh(db, ctx.tokens, refreshToken);
      return { playerId: r.playerId, ...r.tokens };
    },
  );

  app.post('/auth/logout', { preHandler: app.authenticate }, async (req) => {
    await revokeAll(db, req.playerId);
    return { ok: true };
  });
}
