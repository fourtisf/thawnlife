/**
 * One-time email codes (6 digits, 10 minutes, 5 tries): `link` proves an address before it goes on
 * an account, `reset` sets a new password. Only an HMAC of the code is stored, a new code replaces
 * the older ones, and an address gets one code a minute and five an hour.
 */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { AppContext } from '../context';
import { codeEmail } from '../email/sender';
import { GameError, badRequest } from '../errors';

export type CodePurpose = 'link' | 'reset';

export const CODE_MINUTES = 10;
export const RESEND_MS = 60_000;
const MAX_ATTEMPTS = 5;
const MAX_PER_HOUR = 5;

const hashOf = (secret: string, email: string, purpose: CodePurpose, code: string) =>
  createHmac('sha256', secret).update(`${purpose}:${email}:${code}`).digest('hex');

type Ctx = Pick<AppContext, 'db' | 'clock' | 'email' | 'config'>;

/** Too soon after the last code, or too many this hour (nothing is sent). */
export async function codeBlocked(ctx: Ctx, email: string, purpose: CodePurpose): Promise<GameError | null> {
  const now = ctx.clock();
  const recent = await ctx.db.emailCode.findMany({
    where: { email, purpose, createdAt: { gte: new Date(now - 3_600_000) } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  if (recent[0] && now - recent[0].createdAt.getTime() < RESEND_MS)
    return new GameError('code_cooldown', undefined, 429);
  if (recent.length >= MAX_PER_HOUR) return new GameError('code_limit', undefined, 429);
  return null;
}

/**
 * Store a new code (older unused ones stop working) and email it. Throws `mail_failed` (the code is
 * dropped) when the mail server refuses it.
 */
export async function sendCode(
  ctx: Ctx,
  o: { email: string; purpose: CodePurpose; lang: 'en' | 'id'; playerId?: string; passwordHash?: string },
): Promise<void> {
  const now = ctx.clock();
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await ctx.db.emailCode.updateMany({
    where: { email: o.email, purpose: o.purpose, usedAt: null },
    data: { usedAt: new Date(now) },
  });
  const row = await ctx.db.emailCode.create({
    data: {
      email: o.email,
      purpose: o.purpose,
      codeHash: hashOf(ctx.config.JWT_REFRESH_SECRET, o.email, o.purpose, code),
      playerId: o.playerId ?? null,
      passwordHash: o.passwordHash ?? null,
      createdAt: new Date(now),
      expiresAt: new Date(now + CODE_MINUTES * 60_000),
    },
  });
  try {
    await ctx.email.send(codeEmail(o.email, code, o.purpose, o.lang, CODE_MINUTES));
  } catch (e) {
    await ctx.db.emailCode.delete({ where: { id: row.id } });
    throw Object.assign(new GameError('mail_failed', undefined, 502), { cause: e });
  }
}

/**
 * Use a code: the latest one for the address (and, for `link`, the account), unexpired, with tries
 * left. A wrong code uses a try (`code_wrong`); none left or too old is `code_expired`.
 */
export async function useCode(
  ctx: Ctx,
  o: { email: string; purpose: CodePurpose; code: string; playerId?: string },
): Promise<{ passwordHash: string | null }> {
  const now = ctx.clock();
  const row = await ctx.db.emailCode.findFirst({
    where: {
      email: o.email,
      purpose: o.purpose,
      usedAt: null,
      ...(o.playerId ? { playerId: o.playerId } : {}),
    },
    orderBy: { createdAt: 'desc' },
  });
  if (!row || row.expiresAt.getTime() <= now || row.attempts >= MAX_ATTEMPTS)
    throw badRequest('code_expired');
  const want = Buffer.from(row.codeHash, 'hex');
  const got = Buffer.from(hashOf(ctx.config.JWT_REFRESH_SECRET, o.email, o.purpose, o.code), 'hex');
  if (want.length !== got.length || !timingSafeEqual(want, got)) {
    const n = await ctx.db.emailCode.update({
      where: { id: row.id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    throw badRequest(n.attempts >= MAX_ATTEMPTS ? 'code_expired' : 'code_wrong');
  }
  // one use only, even when two requests race
  const done = await ctx.db.emailCode.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date(now) },
  });
  if (done.count !== 1) throw badRequest('code_expired');
  return { passwordHash: row.passwordHash };
}
