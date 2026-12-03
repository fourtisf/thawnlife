/** Mailbox. Titles/bodies are i18n keys (or literal text for admin broadcasts). */
import type { BattleReport, ScoutReport } from '@thawline/shared';
import type { Prisma } from '@prisma/client';
import type { Tx } from '../db';

export const MAIL_TTL_DAYS = 30;

/**
 * Extra mail data (M4). A `params` string starting with `@` is itself an i18n key the client
 * translates before interpolating; `scene` links a frontier story chapter.
 */
export interface MailData {
  params?: Record<string, string | number>;
  scene?: number;
  report?: BattleReport;
  scout?: ScoutReport;
}

export interface MailInput {
  cat: 'system' | 'reward' | 'report' | 'alliance';
  title: string;
  body: string;
  attachments?: Record<string, unknown> | null;
  data?: MailData;
  dedupeKey?: string;
  ttlDays?: number;
}

/** Write a mail; returns its id (the existing one for a duplicate `dedupeKey`). */
export async function sendMail(tx: Tx, playerId: string, now: number, m: MailInput): Promise<string> {
  const data = {
    playerId,
    cat: m.cat,
    title: m.title,
    body: m.body,
    attachments: (m.attachments ?? undefined) as Prisma.InputJsonValue | undefined,
    data: (m.data ?? undefined) as Prisma.InputJsonValue | undefined,
    createdAt: new Date(now),
    expiresAt: new Date(now + (m.ttlDays ?? MAIL_TTL_DAYS) * 86400_000),
    dedupeKey: m.dedupeKey ?? null,
  };
  if (m.dedupeKey) {
    const r = await tx.mail.upsert({
      where: { playerId_dedupeKey: { playerId, dedupeKey: m.dedupeKey } },
      create: data,
      update: {},
      select: { id: true },
    });
    return r.id;
  }
  return (await tx.mail.create({ data, select: { id: true } })).id;
}

export const unreadMails = (tx: Tx, playerId: string, now: number): Promise<number> =>
  tx.mail.count({ where: { playerId, readAt: null, expiresAt: { gt: new Date(now) } } });
