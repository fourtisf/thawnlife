/**
 * Hourly live-ops chores (M7), run by the worker: finish Google purchases the API could not
 * (Play refunds unfinished ones after three days), drop old analytics, and nudge players whose
 * local time is 18:00 and who have not played for 12 hours (the day's Hall theme, the free spin).
 */
import { Prisma } from '@prisma/client';
import { ANALYTICS, productOfStoreId } from '@thawline/content';
import { hallTheme } from '@thawline/shared';
import type { Db } from '../db';
import { consumable } from '../game/iap';
import type { IapVerifier } from '../iap/verify';
import type { Push } from '../push/push';

export interface LiveJobCtx {
  db: Db;
  iap: IapVerifier;
  push: Push;
}

export async function finishPurchases(c: LiveJobCtx, now: number): Promise<number> {
  const rows = await c.db.purchase.findMany({
    where: {
      finishedAt: null,
      token: { not: null },
      status: 'granted',
      createdAt: { lt: new Date(now - 60_000) },
    },
    take: 100,
  });
  let n = 0;
  for (const r of rows) {
    const p = productOfStoreId(r.sku);
    try {
      await c.iap.finish({ platform: 'google', sku: r.sku, token: r.token, consumable: !p || consumable(p) });
      await c.db.purchase.update({ where: { id: r.id }, data: { finishedAt: new Date(now) } });
      n++;
    } catch {
      /* next hour */
    }
  }
  return n;
}

export const pruneAnalytics = (c: Pick<LiveJobCtx, 'db'>, now: number) =>
  c.db.analyticsEvent.deleteMany({
    where: { at: { lt: new Date(now - ANALYTICS.retainDays * 86_400_000) } },
  });

/** Players whose device clock reads 18:xx and who have been away 12 hours. */
export async function eveningNudge(c: LiveJobCtx, now: number): Promise<number> {
  const nowMin = Math.floor(now / 60_000);
  const rows = await c.db.$queryRaw<{ playerId: string }[]>(Prisma.sql`
    SELECT DISTINCT t."playerId"::text AS "playerId"
    FROM "PushToken" t JOIN "Player" p ON p.id = t."playerId"
    WHERE ((((${nowMin}::bigint + t."tzOffsetMin") % 1440) + 1440) % 1440) / 60 = 18
      AND p."deletedAt" IS NULL AND p.banned = false
      AND p."lastSeenAt" < ${new Date(now - 12 * 3_600_000)}
    LIMIT 5000`);
  const theme = hallTheme(now).id;
  let n = 0;
  for (const r of rows)
    n += await c.push.notify(r.playerId, 'events', 'push.events', { theme: `@hall.theme.${theme}` });
  return n;
}
