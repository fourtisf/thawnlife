/**
 * Admin dashboard sign-in (M7). Admins are configured in `ADMIN_USERS` as
 * `name:scrypt:<salt hex>:<hash hex>` (make one with `pnpm --filter @thawline/server admin:hash`).
 * A sign-in returns a 12-hour HS256 token with its own secret and audience, so a player token
 * can never act as an admin one.
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

const AUD = 'thawline-admin';
const KEYLEN = 32;

export interface AdminUser {
  name: string;
  salt: Buffer;
  hash: Buffer;
}

export function parseAdmins(entries: string[]): AdminUser[] {
  const out: AdminUser[] = [];
  for (const e of entries) {
    const [name, kind, salt, hash] = e.split(':');
    if (!name || kind !== 'scrypt' || !salt || !hash) continue;
    out.push({ name, salt: Buffer.from(salt, 'hex'), hash: Buffer.from(hash, 'hex') });
  }
  return out;
}

export function hashPassword(password: string, salt = randomBytes(16)): string {
  return `scrypt:${salt.toString('hex')}:${scryptSync(password, salt, KEYLEN).toString('hex')}`;
}

/** The admin's name when the password matches (constant time per configured admin). */
export function checkPassword(admins: AdminUser[], name: string, password: string): string | null {
  let ok: string | null = null;
  for (const a of admins) {
    const h = scryptSync(password, a.salt, KEYLEN);
    if (h.length === a.hash.length && timingSafeEqual(h, a.hash) && a.name === name) ok = a.name;
  }
  return ok;
}

export const signAdmin = (secret: string, name: string, now: number): Promise<string> =>
  new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(name)
    .setAudience(AUD)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor(now / 1000) + 12 * 3600)
    .sign(new TextEncoder().encode(secret));

export async function verifyAdmin(secret: string, token: string, now: number): Promise<string | null> {
  try {
    const r = await jwtVerify(token, new TextEncoder().encode(secret), {
      audience: AUD,
      algorithms: ['HS256'],
      currentDate: new Date(now),
    });
    return r.payload.sub ?? null;
  } catch {
    return null;
  }
}
