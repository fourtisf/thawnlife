/** Mailbox. Titles/bodies are i18n keys (or literal text for admin broadcasts). */
import type { Prisma } from '@prisma/client';
import type { Tx } from '../db';

export const MAIL_TTL_DAYS = 30;

export interface MailInput {
  cat: 'system' | 'reward' | 'report' | 'alliance';
  title: string;
  body: string;
  attachments?: Record<string, unknown> | null;
  dedupeKey?: string;
  ttlDays?: number;
}

export async function sendMail(tx: Tx, playerId: string, now: number, m: MailInput): Promise<void> {
  const data = {
    playerId,
    cat: m.cat,
    title: m.title,
    body: m.body,
    attachments: (m.attachments ?? undefined) as Prisma.InputJsonValue | undefined,
    createdAt: new Date(now),
    expiresAt: new Date(now + (m.ttlDays ?? MAIL_TTL_DAYS) * 86400_000),
    dedupeKey: m.dedupeKey ?? null,
  };
  if (m.dedupeKey) {
    await tx.mail.upsert({
      where: { playerId_dedupeKey: { playerId, dedupeKey: m.dedupeKey } },
      create: data,
      update: {},
    });
  } else await tx.mail.create({ data });
}
