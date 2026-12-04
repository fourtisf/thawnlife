import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { codeBlocked, RESEND_MS, sendCode, useCode } from '../auth/email-codes';
import { hashPassword, verifyPassword } from '../auth/password';
import { issueTokens, revokeAll, rotateRefresh } from '../auth/tokens';
import type { AppContext } from '../context';
import { GameError, badRequest, unauthorized } from '../errors';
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

  /** Email + password: the address is kept lowercased; passwords are 8–128 characters. */
  const Email = z.string().trim().toLowerCase().max(254).email();
  const Password = z.string().min(8).max(128);
  const Code = z
    .string()
    .trim()
    .regex(/^\d{6}$/);
  const Lang = z.enum(['en', 'id']).default('en');
  const taken = (e: unknown) => (e as { code?: string })?.code === 'P2002';
  const mailOn = () => {
    if (!ctx.email.enabled) throw new GameError('mail_unavailable', undefined, 503);
  };
  /** The address is free and this account has none yet. */
  const canLink = async (playerId: string, email: string) => {
    const me = await db.player.findUnique({
      where: { id: playerId },
      select: { email: true, deletedAt: true },
    });
    if (!me || me.deletedAt) throw unauthorized('account_gone');
    if (me.email) throw new GameError('email_already_set');
    const other = await db.player.findUnique({ where: { email }, select: { id: true } });
    if (other) throw new GameError('email_in_use');
  };
  const mailFailed = (req: FastifyRequest, e: unknown) => {
    if (e instanceof GameError && e.code === 'mail_failed')
      req.log.error({ err: e.cause }, 'sending the code failed');
  };

  /**
   * Create an account, step 1: the address and the password for the city being played (the device's
   * guest); a 6-digit code goes to the address. One address per account, an address on one account.
   */
  app.post(
    '/auth/email/start',
    { preHandler: app.authenticate, config: { rateLimit: authLimit } },
    async (req) => {
      const body = z.object({ email: Email, password: Password, lang: Lang }).parse(req.body);
      mailOn();
      await canLink(req.playerId, body.email);
      const blocked = await codeBlocked(ctx, body.email, 'link');
      if (blocked) throw blocked;
      const passwordHash = await hashPassword(body.password);
      try {
        await sendCode(ctx, {
          email: body.email,
          purpose: 'link',
          lang: body.lang,
          playerId: req.playerId,
          passwordHash,
        });
      } catch (e) {
        mailFailed(req, e);
        throw e;
      }
      return { ok: true, email: body.email, resendInSec: RESEND_MS / 1000 };
    },
  );

  /** Create an account, step 2: the emailed code puts the address and the password on the account. */
  app.post(
    '/auth/email/verify',
    { preHandler: app.authenticate, config: { rateLimit: authLimit } },
    async (req) => {
      const body = z.object({ email: Email, code: Code }).parse(req.body);
      await canLink(req.playerId, body.email);
      const { passwordHash } = await useCode(ctx, { ...body, purpose: 'link', playerId: req.playerId });
      try {
        await db.player.update({ where: { id: req.playerId }, data: { email: body.email, passwordHash } });
      } catch (e) {
        if (taken(e)) throw new GameError('email_in_use');
        throw e;
      }
      return { ok: true, email: body.email };
    },
  );

  /**
   * Forgot the password: a code goes to the address when an account has it. The answer is the same
   * either way (and does not wait for the mail server), so it does not tell who plays.
   */
  app.post('/auth/email/forgot', { config: { rateLimit: authLimit } }, async (req) => {
    const body = z.object({ email: Email, lang: Lang }).parse(req.body);
    mailOn();
    const p = await db.player.findUnique({ where: { email: body.email }, select: { id: true } });
    if (p && !(await codeBlocked(ctx, body.email, 'reset')))
      void sendCode(ctx, { email: body.email, purpose: 'reset', lang: body.lang }).catch((e: unknown) =>
        mailFailed(req, e),
      );
    return { ok: true, resendInSec: RESEND_MS / 1000 };
  });

  /** New password with the emailed code: other devices are signed out, this one is logged in. */
  app.post('/auth/email/reset', { config: { rateLimit: authLimit } }, async (req) => {
    const body = z.object({ email: Email, code: Code, password: Password }).parse(req.body);
    const p = await db.player.findUnique({ where: { email: body.email }, select: { id: true } });
    if (!p) throw badRequest('code_expired');
    await useCode(ctx, { email: body.email, code: body.code, purpose: 'reset' });
    await db.player.update({
      where: { id: p.id },
      data: { passwordHash: await hashPassword(body.password) },
    });
    await revokeAll(db, p.id);
    return login(p.id, false);
  });

  /** Log in with email + password, on any device: the account that has the address. */
  app.post('/auth/email/login', { config: { rateLimit: authLimit } }, async (req) => {
    const body = z.object({ email: Email, password: z.string().min(1).max(128) }).parse(req.body);
    const p = await db.player.findUnique({
      where: { email: body.email },
      select: { id: true, passwordHash: true },
    });
    // the same answer (and about the same time) for an unknown address and a wrong password
    const ok = await verifyPassword(body.password, p?.passwordHash);
    if (!p || !ok) throw unauthorized('bad_login');
    return login(p.id, false);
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
