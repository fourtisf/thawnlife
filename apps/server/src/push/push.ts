/**
 * Push notifications (M7) through Firebase Cloud Messaging (HTTP v1; iOS devices get theirs
 * through FCM's APNs bridge). Each device keeps its own switches: categories off, quiet hours
 * (22:00–08:00 on the device's clock, except attacks on the city), at most `PUSH.dailyCap` a day
 * outside attacks, and one per category per `PUSH.collapseSec`. Without FCM credentials the
 * sender only logs, so development and tests need nothing.
 */
import { SignJWT, importPKCS8 } from 'jose';
import { PUSH, isI18nKey, isLocale, t, type I18nKey, type PushCategory } from '@thawline/content';
import type { Prisma } from '@prisma/client';
import type { Db } from '../db';

export interface PushMessage {
  title: string;
  body: string;
  category: PushCategory;
  data?: Record<string, string>;
}

export interface PushSender {
  /** `gone` = the token is no longer registered (delete it). */
  send(token: string, msg: PushMessage): Promise<'ok' | 'gone' | 'error'>;
}

export interface Push {
  notify(
    playerId: string,
    category: PushCategory,
    key: string,
    params?: Record<string, string | number>,
  ): Promise<number>;
}

export interface PushNote {
  cat: PushCategory;
  /** i18n key prefix: `<key>.title` and `<key>.body`. */
  key: string;
  params?: Record<string, string | number>;
}

export function createFcmSender(
  projectId: string,
  serviceAccount: string,
  doFetch: typeof fetch = fetch,
): PushSender {
  const sa = JSON.parse(serviceAccount) as { client_email: string; private_key: string };
  let token: { value: string; until: number } | null = null;
  const bearer = async (): Promise<string> => {
    if (token && token.until > Date.now()) return token.value;
    const key = await importPKCS8(sa.private_key, 'RS256');
    const iat = Math.floor(Date.now() / 1000);
    const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(sa.client_email)
      .setAudience('https://oauth2.googleapis.com/token')
      .setIssuedAt(iat)
      .setExpirationTime(iat + 3600)
      .sign(key);
    const res = await doFetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    if (!res.ok) throw new Error(`FCM token ${res.status}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
    return token.value;
  };
  return {
    async send(to, msg) {
      try {
        const res = await doFetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
          method: 'POST',
          headers: { authorization: `Bearer ${await bearer()}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: {
              token: to,
              notification: { title: msg.title, body: msg.body },
              data: { category: msg.category, ...(msg.data ?? {}) },
              android: { collapse_key: msg.category, priority: msg.category === 'raid' ? 'high' : 'normal' },
              apns: { headers: { 'apns-collapse-id': msg.category } },
            },
          }),
        });
        if (res.ok) return 'ok';
        if (res.status === 404 || res.status === 400) {
          const body = await res.text();
          if (/UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT/.test(body)) return 'gone';
        }
        return 'error';
      } catch {
        return 'error';
      }
    },
  };
}

/** Development and tests: remember what would have gone out. */
export function memorySender(): PushSender & { sent: { token: string; msg: PushMessage }[] } {
  const sent: { token: string; msg: PushMessage }[] = [];
  return {
    sent,
    async send(token, msg) {
      sent.push({ token, msg });
      return 'ok';
    },
  };
}

/** Local hour on the device (offset in minutes east of UTC). */
export const localHour = (now: number, tzOffsetMin: number): number =>
  Math.floor(((((now / 60_000 + tzOffsetMin) % 1440) + 1440) % 1440) / 60);

export const inQuietHours = (hour: number): boolean => {
  const [from, to] = PUSH.quiet;
  return from > to ? hour >= from || hour < to : hour >= from && hour < to;
};

export function createPush(db: Db, sender: PushSender, clock: () => number = Date.now): Push {
  return {
    async notify(playerId, category, key, params = {}) {
      const now = clock();
      const day = new Date(now).toISOString().slice(0, 10);
      const rows = await db.pushToken.findMany({ where: { playerId } });
      let n = 0;
      for (const r of rows) {
        if ((r.off as string[]).includes(category)) continue;
        if (category !== 'raid' && r.quiet && inQuietHours(localHour(now, r.tzOffsetMin))) continue;
        const sent = r.day === day ? r.sent : 0;
        if (category !== 'raid' && sent >= PUSH.dailyCap) continue;
        const last = (r.lastAt as Record<string, number>)[category] ?? 0;
        if (now - last < PUSH.collapseSec * 1000) continue;
        const locale = isLocale(r.locale) ? r.locale : 'en';
        // `@key` parameters are translated too (as in mails); an unknown key is shown as it is
        const tr = (v: string | number) => {
          const k = typeof v === 'string' && v.startsWith('@') ? v.slice(1) : '';
          return isI18nKey(k) ? t(k, undefined, locale) : v;
        };
        const vars = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, tr(v)]));
        const res = await sender.send(r.token, {
          category,
          title: t(`${key}.title` as I18nKey, vars, locale),
          body: t(`${key}.body` as I18nKey, vars, locale),
        });
        if (res === 'gone') {
          await db.pushToken.delete({ where: { token: r.token } }).catch(() => undefined);
          continue;
        }
        if (res !== 'ok') continue;
        n++;
        await db.pushToken.update({
          where: { token: r.token },
          data: {
            day,
            sent: sent + (category === 'raid' ? 0 : 1),
            lastAt: { ...(r.lastAt as Record<string, number>), [category]: now } as Prisma.InputJsonValue,
          },
        });
      }
      return n;
    },
  };
}
