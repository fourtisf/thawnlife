/**
 * Short-lived JWT access tokens (HS256) plus opaque rotating refresh tokens. Refresh tokens are
 * stored hashed; reusing a rotated token revokes its whole family (theft detection).
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { Db } from '../db';
import { unauthorized } from '../errors';

export interface TokenConfig {
  accessSecret: string;
  accessTtlSec: number;
  refreshTtlDays: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

const enc = (s: string) => new TextEncoder().encode(s);
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export async function signAccess(cfg: TokenConfig, playerId: string): Promise<string> {
  return new SignJWT({ typ: 'access' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(playerId)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + cfg.accessTtlSec)
    .sign(enc(cfg.accessSecret));
}

export async function verifyAccess(cfg: TokenConfig, token: string): Promise<string> {
  try {
    const { payload } = await jwtVerify(token, enc(cfg.accessSecret), { algorithms: ['HS256'] });
    if (payload.typ !== 'access' || typeof payload.sub !== 'string') throw new Error('bad token');
    return payload.sub;
  } catch {
    throw unauthorized('token_invalid');
  }
}

export async function issueTokens(
  db: Db,
  cfg: TokenConfig,
  playerId: string,
  family: string = randomUUID(),
): Promise<TokenPair> {
  const refreshToken = randomBytes(32).toString('base64url');
  await db.refreshToken.create({
    data: {
      playerId,
      tokenHash: sha256(refreshToken),
      family,
      expiresAt: new Date(Date.now() + cfg.refreshTtlDays * 86400_000),
    },
  });
  return { accessToken: await signAccess(cfg, playerId), refreshToken, expiresIn: cfg.accessTtlSec };
}

/** Rotate a refresh token. Reuse of an already-rotated token revokes the family. */
export async function rotateRefresh(
  db: Db,
  cfg: TokenConfig,
  refreshToken: string,
): Promise<{ playerId: string; tokens: TokenPair }> {
  const row = await db.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
  if (!row) throw unauthorized('refresh_invalid');
  if (row.revokedAt) {
    await db.refreshToken.updateMany({
      where: { family: row.family, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw unauthorized('refresh_reused');
  }
  if (row.expiresAt.getTime() < Date.now()) throw unauthorized('refresh_expired');
  const revoked = await db.refreshToken.updateMany({
    where: { id: row.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (revoked.count !== 1) throw unauthorized('refresh_reused');
  const player = await db.player.findUnique({ where: { id: row.playerId } });
  if (!player || player.deletedAt) throw unauthorized('account_gone');
  if (player.banned) throw unauthorized('banned');
  return { playerId: row.playerId, tokens: await issueTokens(db, cfg, row.playerId, row.family) };
}

export async function revokeAll(db: Db, playerId: string): Promise<void> {
  await db.refreshToken.updateMany({ where: { playerId, revokedAt: null }, data: { revokedAt: new Date() } });
}
