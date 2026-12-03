import type { FastifyInstance } from 'fastify';
import type { MailCat, MailListBody, MailWire, WireReward } from '@thawline/shared';
import { z } from 'zod';
import type { AppContext } from '../context';
import { GameError, notFound } from '../errors';
import type { MailData } from '../game/mail';
import { grant, type Reward } from '../game/rewards';
import { cityIntent } from './helpers';

const Id = z.string().uuid();

export async function mailRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get('/mail/list', async (req): Promise<MailListBody> => {
    const now = new Date(ctx.clock());
    const rows = await ctx.db.mail.findMany({
      where: { playerId: req.playerId, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return {
      mails: rows.map((m): MailWire => {
        const d = (m.data ?? {}) as MailData;
        return {
          id: m.id,
          // older reward mails (welcome) show under SYSTEM
          cat: (m.cat === 'reward' ? 'system' : m.cat) as MailCat,
          title: m.title,
          body: m.body,
          params: d.params ?? null,
          scene: d.scene ?? null,
          attachments: (m.attachments ?? null) as WireReward | null,
          createdAt: m.createdAt.getTime(),
          expiresAt: m.expiresAt.getTime(),
          read: !!m.readAt,
          claimed: !!m.claimedAt,
          report: d.report ?? null,
          scout: d.scout ?? null,
        };
      }),
      unread: rows.filter((m) => !m.readAt).length,
    };
  });

  app.post('/mail/read', async (req) => {
    const { id } = z.object({ id: Id }).parse(req.body);
    const r = await ctx.db.mail.updateMany({
      where: { id, playerId: req.playerId, readAt: null },
      data: { readAt: new Date(ctx.clock()) },
    });
    return { ok: true, changed: r.count };
  });

  /** Claim attachments. Naturally idempotent: a second claim of the same mail is rejected. */
  app.post('/mail/claim', async (req) => {
    const { id } = z.object({ id: Id }).parse(req.body);
    return cityIntent(ctx, req, async (a, now, tx) => {
      const m = await tx.mail.findFirst({ where: { id, playerId: a.playerId } });
      if (!m) throw notFound('mail_not_found');
      if (m.expiresAt.getTime() <= now) throw new GameError('mail_expired');
      if (!m.attachments) throw new GameError('nothing_to_claim');
      const done = await tx.mail.updateMany({
        where: { id, claimedAt: null },
        data: { claimedAt: new Date(now), readAt: m.readAt ?? new Date(now) },
      });
      if (done.count !== 1) throw new GameError('already_claimed');
      grant(a, m.attachments as Reward, 'mail', id);
      return { id, reward: m.attachments };
    });
  });

  app.post('/mail/claimAll', async (req) =>
    cityIntent(ctx, req, async (a, now, tx) => {
      const rows = await tx.mail.findMany({
        where: {
          playerId: a.playerId,
          claimedAt: null,
          expiresAt: { gt: new Date(now) },
          NOT: { attachments: { equals: null as never } },
        },
      });
      const claimed: string[] = [];
      const reward: Record<string, number> = {};
      for (const m of rows) {
        if (!m.attachments) continue;
        const done = await tx.mail.updateMany({
          where: { id: m.id, claimedAt: null },
          data: { claimedAt: new Date(now), readAt: m.readAt ?? new Date(now) },
        });
        if (done.count === 1) {
          grant(a, m.attachments as Reward, 'mail', m.id);
          claimed.push(m.id);
          for (const [k, v] of Object.entries(m.attachments as Record<string, unknown>))
            if (typeof v === 'number') reward[k] = (reward[k] ?? 0) + v;
        }
      }
      return { claimed, reward };
    }),
  );
}
