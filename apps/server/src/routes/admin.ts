/**
 * Admin API for the live-ops dashboard (M7). Separate sign-in (`ADMIN_USERS`, scrypt) and token
 * (`ADMIN_JWT_SECRET`, its own audience); every change writes an `AdminAudit` row. The dashboard
 * calls it from its own server, never from the browser.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { checkPassword, parseAdmins, signAdmin, verifyAdmin } from '../admin/auth';
import type { AppContext } from '../context';
import { notFound, unauthorized } from '../errors';
import { LIVE_CONFIG, type LiveConfigKey } from '../game/liveconfig';
import { sendMail } from '../game/mail';

const json = (v: unknown) => v as Prisma.InputJsonValue;
const DAY = 86_400_000;

/** Items an admin may attach to a mail (bounded: a typo must not mint a fortune). */
const Attach = z
  .object({
    w: z.number().int().min(0).max(1e7),
    c: z.number().int().min(0).max(1e7),
    m: z.number().int().min(0).max(1e7),
    g: z.number().int().min(0).max(100_000),
    a: z.number().int().min(0).max(100_000),
    t: z.number().int().min(0).max(100_000),
    s5: z.number().int().min(0).max(1000),
    s60: z.number().int().min(0).max(1000),
    pf: z.number().int().min(0).max(100_000),
    tok: z.number().int().min(0).max(100_000),
    bait: z.number().int().min(0).max(1000),
  })
  .partial()
  .strict();
const Text = z.string().trim().min(1).max(2000);

declare module 'fastify' {
  interface FastifyRequest {
    admin: string;
  }
}

export interface KpiDay {
  day: string;
  dau: number;
  installs: number;
  revenueIdr: number;
  payers: number;
  purchases: number;
  /** Share of that day's installs back the next day / a week / a month later (null: not yet). */
  d1: number | null;
  d7: number | null;
  d30: number | null;
}

export async function adminRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const admins = parseAdmins(ctx.config.ADMIN_USERS);
  const secret = ctx.config.ADMIN_JWT_SECRET;
  const audit = (admin: string, action: string, target: string | null, params: unknown) =>
    ctx.db.adminAudit.create({ data: { admin, action, target, params: json(params) } });

  app.post(
    '/admin/login',
    {
      config: {
        rateLimit: {
          max: ctx.config.AUTH_RATE_LIMIT_PER_MIN,
          timeWindow: '1 minute',
          keyGenerator: (req: FastifyRequest) => 'admin:' + req.ip,
        },
      },
    },
    async (req) => {
      const b = z.object({ name: z.string().max(64), password: z.string().max(256) }).parse(req.body ?? {});
      const name = admins.length ? checkPassword(admins, b.name, b.password) : null;
      if (!name) throw unauthorized('admin_login_failed');
      await audit(name, 'login', null, { ip: req.ip });
      return { token: await signAdmin(secret, name, ctx.clock()), name };
    },
  );

  await app.register(async (a) => {
    a.addHook('preHandler', async (req) => {
      const h = req.headers.authorization;
      const name = h?.startsWith('Bearer ') ? await verifyAdmin(secret, h.slice(7), ctx.clock()) : null;
      if (!name || !admins.some((x) => x.name === name)) throw unauthorized('admin_token_invalid');
      req.admin = name;
    });

    // ------------------------------------------------------------------ KPIs

    a.get('/admin/kpi', async (req) => {
      const q = z
        .object({
          days: z.coerce.number().int().min(1).max(90).default(14),
          sandbox: z.coerce.boolean().default(false),
        })
        .parse(req.query ?? {});
      const now = ctx.clock();
      const to = Math.floor(now / DAY) * DAY;
      const from = to - (q.days - 1) * DAY;
      const envs = q.sandbox ? ['production', 'sandbox', 'test'] : ['production'];
      const rows = await ctx.db.$queryRaw<
        {
          day: Date;
          dau: bigint;
          installs: bigint;
          revenue: bigint;
          payers: bigint;
          purchases: bigint;
          c: bigint;
          r1: bigint;
          r7: bigint;
          r30: bigint;
        }[]
      >(Prisma.sql`
        WITH days AS (
          SELECT generate_series(${new Date(from)}::timestamp, ${new Date(to)}::timestamp, interval '1 day') AS d
        )
        SELECT d AS day,
          (SELECT count(DISTINCT e."playerId") FROM "AnalyticsEvent" e
            WHERE e.name = 'day_active' AND e.at >= d AND e.at < d + interval '1 day') AS dau,
          (SELECT count(*) FROM "Player" p WHERE p."createdAt" >= d AND p."createdAt" < d + interval '1 day') AS installs,
          (SELECT coalesce(sum(x.idr), 0) FROM "Purchase" x WHERE x.status = 'granted' AND x.env = ANY(${envs})
            AND x."createdAt" >= d AND x."createdAt" < d + interval '1 day') AS revenue,
          (SELECT count(DISTINCT x."playerId") FROM "Purchase" x WHERE x.status = 'granted' AND x.env = ANY(${envs})
            AND x."createdAt" >= d AND x."createdAt" < d + interval '1 day') AS payers,
          (SELECT count(*) FROM "Purchase" x WHERE x.status = 'granted' AND x.env = ANY(${envs})
            AND x."createdAt" >= d AND x."createdAt" < d + interval '1 day') AS purchases,
          (SELECT count(*) FROM "Player" p WHERE p."createdAt" >= d AND p."createdAt" < d + interval '1 day') AS c,
          ${retention(1)} AS r1, ${retention(7)} AS r7, ${retention(30)} AS r30
        FROM days ORDER BY d DESC`);
      const share = (n: bigint, c: bigint, lag: number, day: number) =>
        day + (lag + 1) * DAY > now || c === 0n ? null : Number(n) / Number(c);
      const days: KpiDay[] = rows.map((r) => {
        const d = r.day.getTime();
        return {
          day: new Date(d).toISOString().slice(0, 10),
          dau: Number(r.dau),
          installs: Number(r.installs),
          revenueIdr: Number(r.revenue),
          payers: Number(r.payers),
          purchases: Number(r.purchases),
          d1: share(r.r1, r.c, 1, d),
          d7: share(r.r7, r.c, 7, d),
          d30: share(r.r30, r.c, 30, d),
        };
      });
      const top = await ctx.db.$queryRaw<{ id: string; name: string; idr: bigint; n: bigint }[]>(Prisma.sql`
        SELECT p.id::text AS id, p.name, sum(x.idr) AS idr, count(*) AS n
        FROM "Purchase" x JOIN "Player" p ON p.id = x."playerId"
        WHERE x.status = 'granted' AND x.env = ANY(${envs})
        GROUP BY p.id, p.name ORDER BY idr DESC LIMIT 10`);
      const quests = await ctx.db.$queryRaw<{ idx: number; n: bigint }[]>(Prisma.sql`
        SELECT idx, count(*) AS n FROM "QuestProgress" GROUP BY idx ORDER BY idx`);
      return {
        days,
        topSpenders: top.map((t) => ({ id: t.id, name: t.name, idr: Number(t.idr), purchases: Number(t.n) })),
        questFunnel: quests.map((x) => ({ idx: x.idx, players: Number(x.n) })),
      };
    });

    // ------------------------------------------------------------------ players

    a.get('/admin/players', async (req) => {
      const { q } = z.object({ q: z.string().trim().min(1).max(100) }).parse(req.query ?? {});
      const isId = z.string().uuid().safeParse(q).success;
      const rows = await ctx.db.player.findMany({
        where: isId ? { id: q } : { OR: [{ name: { contains: q, mode: 'insensitive' } }, { deviceId: q }] },
        orderBy: { lastSeenAt: 'desc' },
        take: 25,
        select: {
          id: true,
          name: true,
          stateId: true,
          vipPts: true,
          gems: true,
          createdAt: true,
          lastSeenAt: true,
          banned: true,
          deletedAt: true,
        },
      });
      return { players: rows };
    });

    a.get('/admin/players/:id', async (req) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
      const p = await ctx.db.player.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          stateId: true,
          vipPts: true,
          gems: true,
          createdAt: true,
          lastSeenAt: true,
          banned: true,
          deletedAt: true,
          deviceId: true,
          appleSub: true,
          googleSub: true,
          city: {
            select: { furnaceLvl: true, power: true, wood: true, coal: true, meat: true, tokens: true },
          },
          meta: {
            select: {
              chiefLv: true,
              starter: true,
              builder2: true,
              monthlyUntil: true,
              passPrem: true,
              firstTopUp: true,
            },
          },
          member: { select: { rank: true, alliance: { select: { tag: true, name: true } } } },
        },
      });
      if (!p) throw notFound('player_not_found');
      const [purchases, audits, admin] = await Promise.all([
        ctx.db.purchase.findMany({ where: { playerId: id }, orderBy: { createdAt: 'desc' }, take: 50 }),
        ctx.db.auditLog.findMany({ where: { playerId: id }, orderBy: { id: 'desc' }, take: 100 }),
        ctx.db.adminAudit.findMany({ where: { target: id }, orderBy: { id: 'desc' }, take: 50 }),
      ]);
      return {
        player: { ...p, appleSub: !!p.appleSub, googleSub: !!p.googleSub },
        purchases: purchases.map(({ token: _t, ...x }) => x),
        audits: audits.map((x) => ({ ...x, id: String(x.id) })),
        adminActions: admin.map((x) => ({ ...x, id: String(x.id) })),
      };
    });

    a.post('/admin/players/:id/ban', async (req) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
      const b = z.object({ banned: z.boolean(), reason: Text }).parse(req.body ?? {});
      const p = await ctx.db.player.findUnique({ where: { id }, select: { id: true } });
      if (!p) throw notFound('player_not_found');
      await ctx.db.$transaction([
        ctx.db.player.update({ where: { id }, data: { banned: b.banned } }),
        // a ban signs every device out (the access token runs out within its TTL)
        ...(b.banned ? [ctx.db.refreshToken.deleteMany({ where: { playerId: id } })] : []),
      ]);
      await audit(req.admin, b.banned ? 'ban' : 'unban', id, { reason: b.reason });
      return { ok: true };
    });

    /** A mail with attachments to one player (compensation, support). */
    a.post('/admin/players/:id/mail', async (req) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
      const b = z
        .object({ title: z.string().trim().min(1).max(120), body: Text, reward: Attach.nullable() })
        .parse(req.body ?? {});
      const p = await ctx.db.player.findUnique({ where: { id }, select: { id: true } });
      if (!p) throw notFound('player_not_found');
      const mailId = await ctx.db.$transaction((tx) =>
        sendMail(tx, id, ctx.clock(), {
          cat: b.reward ? 'reward' : 'system',
          title: b.title,
          body: b.body,
          attachments: b.reward,
          dedupeKey: 'admin:' + randomUUID(),
        }),
      );
      await audit(req.admin, 'mail', id, b);
      ctx.hub.publish(id, { type: 'mail.new', id: mailId, cat: b.reward ? 'reward' : 'system' });
      return { mailId };
    });

    /** A mail to every player (or one state), in batches. */
    a.post('/admin/broadcast', async (req) => {
      const b = z
        .object({
          title: z.string().trim().min(1).max(120),
          body: Text,
          reward: Attach.nullable(),
          stateId: z.number().int().min(1).nullable(),
          ttlDays: z.number().int().min(1).max(60).default(14),
        })
        .parse(req.body ?? {});
      const now = ctx.clock();
      const key = 'broadcast:' + randomUUID();
      let sent = 0;
      let after: string | undefined;
      for (;;) {
        const ids = await ctx.db.player.findMany({
          where: {
            deletedAt: null,
            ...(b.stateId ? { stateId: b.stateId } : {}),
            ...(after ? { id: { gt: after } } : {}),
          },
          orderBy: { id: 'asc' },
          select: { id: true },
          take: 1000,
        });
        if (!ids.length) break;
        const r = await ctx.db.mail.createMany({
          data: ids.map(({ id }) => ({
            playerId: id,
            cat: b.reward ? 'reward' : 'system',
            title: b.title,
            body: b.body,
            attachments: (b.reward ?? undefined) as Prisma.InputJsonValue | undefined,
            createdAt: new Date(now),
            expiresAt: new Date(now + b.ttlDays * DAY),
            dedupeKey: key,
          })),
          skipDuplicates: true,
        });
        sent += r.count;
        after = ids[ids.length - 1]!.id;
      }
      await audit(req.admin, 'broadcast', b.stateId ? `state:${b.stateId}` : 'all', { ...b, key, sent });
      return { sent, key };
    });

    // ------------------------------------------------------------------ purchases

    a.get('/admin/purchases', async (req) => {
      const q = z
        .object({ limit: z.coerce.number().int().min(1).max(200).default(50) })
        .parse(req.query ?? {});
      const rows = await ctx.db.purchase.findMany({
        orderBy: { createdAt: 'desc' },
        take: q.limit,
        select: {
          id: true,
          playerId: true,
          platform: true,
          storeTxId: true,
          productId: true,
          env: true,
          idr: true,
          vipPts: true,
          status: true,
          createdAt: true,
          finishedAt: true,
          refundedAt: true,
          player: { select: { name: true } },
        },
      });
      return { purchases: rows };
    });

    // ------------------------------------------------------------------ live config

    a.get('/admin/config', async () => {
      ctx.live.reset();
      return { values: await ctx.live.get() };
    });

    a.put('/admin/config/:key', async (req) => {
      const { key } = z
        .object({ key: z.enum(Object.keys(LIVE_CONFIG) as [LiveConfigKey, ...LiveConfigKey[]]) })
        .parse(req.params);
      const value = LIVE_CONFIG[key].parse((req.body as { value?: unknown } | null)?.value);
      await ctx.db.liveConfig.upsert({
        where: { key },
        create: { key, value: json(value), updatedBy: req.admin },
        update: { value: json(value), updatedBy: req.admin },
      });
      ctx.live.reset();
      await audit(req.admin, 'config', key, value);
      return { values: await ctx.live.get() };
    });

    a.get('/admin/audit', async (req) => {
      const q = z
        .object({ limit: z.coerce.number().int().min(1).max(200).default(100) })
        .parse(req.query ?? {});
      const rows = await ctx.db.adminAudit.findMany({ orderBy: { id: 'desc' }, take: q.limit });
      return { actions: rows.map((x) => ({ ...x, id: String(x.id) })) };
    });
  });
}

/** Players of the cohort day `d` active `lag` days later (server-side `day_active` events). */
const retention = (lag: number) => Prisma.sql`(
  SELECT count(*) FROM "Player" p
  WHERE p."createdAt" >= d AND p."createdAt" < d + interval '1 day'
    AND EXISTS (SELECT 1 FROM "AnalyticsEvent" e WHERE e.name = 'day_active' AND e."playerId" = p.id
      AND e.at >= d + ${lag} * interval '1 day' AND e.at < d + ${lag + 1} * interval '1 day'))`;
