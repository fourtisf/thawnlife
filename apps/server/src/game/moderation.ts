/**
 * Moderation (M8; App Store 1.2, Play user-generated content): the word filter with the admin's
 * extra words, reports and blocks.
 */
import { MODERATION, type ReportKind, type ReportReason } from '@thawline/content';
import { DEFAULT_WORDS, cleanText, withExtra, type WordList } from '@thawline/shared';
import type { Db } from '../db';
import { GameError, badRequest, notFound } from '../errors';
import type { LiveConfigReader } from './liveconfig';

const DAY = 86_400_000;

let memo: { key: string; list: WordList } | null = null;

/** The word list in force: content plus the admin's extra words (recompiled when they change). */
export async function wordsNow(live: LiveConfigReader): Promise<WordList> {
  const extra = (await live.get()).words.extra;
  const key = extra.join('\n');
  if (memo?.key !== key) memo = { key, list: withExtra(DEFAULT_WORDS, extra) };
  return memo.list;
}

export interface ReportInput {
  kind: ReportKind;
  targetId: string;
  ref?: string;
  reason: ReportReason;
  note?: string;
}

/**
 * File a report. The reported text is copied now (chat is trimmed, names change). Reporting the
 * same thing twice is a no-op; at most `perDay` reports per player per UTC day.
 */
export async function fileReport(
  db: Db,
  reporterId: string,
  now: number,
  b: ReportInput,
): Promise<{ id: string; duplicate: boolean }> {
  const ref = b.kind === 'chat' ? (b.ref ?? '') : '';
  if (b.kind === 'chat' && !/^\d{1,19}$/.test(ref)) throw badRequest('bad_request');
  if (b.kind !== 'alliance' && b.targetId === reporterId) throw new GameError('cannot_report_self');
  const prior = await db.report.findUnique({
    where: { reporterId_kind_targetId_ref: { reporterId, kind: b.kind, targetId: b.targetId, ref } },
    select: { id: true },
  });
  if (prior) return { id: prior.id, duplicate: true };
  const dayStart = new Date(Math.floor(now / DAY) * DAY);
  const today = await db.report.count({ where: { reporterId, createdAt: { gte: dayStart } } });
  if (today >= MODERATION.report.perDay) throw new GameError('report_limit', undefined, 429);

  let text: string;
  if (b.kind === 'chat') {
    const m = await db.chatMessage.findUnique({ where: { id: BigInt(ref) } });
    // only a line the reporter could see: their own alliance's, written by the reported player
    const mine = await db.allianceMember.findUnique({
      where: { playerId: reporterId },
      select: { allianceId: true },
    });
    if (!m || m.playerId !== b.targetId || m.allianceId !== mine?.allianceId)
      throw notFound('message_not_found');
    text = m.text ?? '';
  } else if (b.kind === 'player') {
    const p = await db.player.findUnique({ where: { id: b.targetId }, select: { name: true } });
    if (!p) throw notFound('player_not_found');
    text = p.name;
  } else {
    const a = await db.alliance.findUnique({
      where: { id: b.targetId },
      select: { tag: true, name: true, desc: true },
    });
    if (!a) throw notFound('alliance_not_found');
    text = `[${a.tag}] ${a.name}\n${a.desc}`;
  }
  const row = await db.report.create({
    data: {
      reporterId,
      kind: b.kind,
      targetId: b.targetId,
      ref,
      reason: b.reason,
      note: cleanText(b.note ?? '', MODERATION.report.noteMax) ?? '',
      text,
      createdAt: new Date(now),
    },
    select: { id: true },
  });
  return { id: row.id, duplicate: false };
}

/** Players `playerId` has blocked, newest first, with their names. */
export async function blockList(
  db: Db,
  playerId: string,
): Promise<{ id: string; name: string; at: number }[]> {
  const rows = await db.block.findMany({
    where: { blockerId: playerId },
    orderBy: { createdAt: 'desc' },
    include: { blocked: { select: { name: true } } },
  });
  return rows.map((r) => ({ id: r.blockedId, name: r.blocked.name, at: r.createdAt.getTime() }));
}

export async function block(db: Db, playerId: string, target: string, now: number): Promise<void> {
  if (target === playerId) throw new GameError('cannot_block_self');
  const exists = await db.player.findUnique({ where: { id: target }, select: { id: true } });
  if (!exists) throw notFound('player_not_found');
  const n = await db.block.count({ where: { blockerId: playerId } });
  const had = await db.block.findUnique({
    where: { blockerId_blockedId: { blockerId: playerId, blockedId: target } },
  });
  if (had) return;
  if (n >= MODERATION.blockMax) throw new GameError('block_limit');
  await db.block.create({ data: { blockerId: playerId, blockedId: target, createdAt: new Date(now) } });
}

export async function unblock(db: Db, playerId: string, target: string): Promise<void> {
  await db.block.deleteMany({ where: { blockerId: playerId, blockedId: target } });
}

/** Of `ids`, those who blocked `sender` (they do not get the sender's chat lines). */
export async function blockersOf(db: Db, sender: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await db.block.findMany({
    where: { blockedId: sender, blockerId: { in: ids } },
    select: { blockerId: true },
  });
  return new Set(rows.map((r) => r.blockerId));
}
