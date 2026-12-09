/**
 * Alliance operations (M5): membership, chat, help requests, gifts, tech donations and the shop.
 * The rules live in `@thawline/shared` (alliance); this file persists them.
 *
 * Lock order, everywhere: the player's City row (cityTx) → the Alliance row → help requests and
 * rallies (by id) → world objects. No transaction locks another player's city: helpers bump request
 * rows that the owner's next tick applies, and other players hear about changes through `a.fanout`
 * (WebSocket messages sent after commit) and `a.pokes` (timer jobs that tick their city).
 */
import { randomInt } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import {
  ALLIANCE,
  ALLIANCE_SHIELD_SEC,
  ALLIANCE_SHOP,
  ALLIANCE_TECH_IDS,
  type AllianceRank,
  type AllianceTechId,
} from '@thawline/content';
import {
  AllianceError,
  DEFAULT_WORDS,
  cleanChat,
  cleanName,
  isCleanText,
  maskText,
  type WordList,
  cleanTag,
  cleanText,
  donate as donateRule,
  helpCutMs,
  isTechId,
  leaveRallyMarch,
  noTech,
  rollGifts,
  techNeed,
  type AllianceMemberWire,
  type AllianceResultBody,
  type AllianceShopResultBody,
  type AllianceSummary,
  type AllianceTechWire,
  type AllianceWire,
  type ChatPageBody,
  type ChatWire,
  type DonateResultBody,
  type GiftClaimResultBody,
  type HelpAllResultBody,
  type HelpWire,
  type WireReward,
} from '@thawline/shared';
import type { Db, Tx } from '../db';
import type { RealtimeMessage } from '../realtime/hub';
import type { PushNote } from '../push/push';
import { addStat2 } from './army';
import { PLOT_DEFS } from './model';
import { grant, spendGems, type Reward } from './rewards';
import { blockersOf } from './moderation';
import { helpDay, loadAlly, type AllyAgg } from './social';
import { runningTimers } from './state';
import type { CityAgg } from './types';
import { worldOf } from './worldplay';

const fail = (code: string): never => {
  throw new AllianceError(code);
};
const json = (v: unknown) => v as Prisma.InputJsonValue;

/** The player's alliance, or `not_in_alliance`. */
export const needAlly = (a: CityAgg): AllyAgg => a.ally ?? fail('not_in_alliance');

/** Queue a WebSocket message for other players (sent after commit). */
export function tell(a: CityAgg, to: string[], msg: RealtimeMessage, push?: PushNote): void {
  if (to.length) a.fanout.push({ to, msg, ...(push ? { push } : {}) });
}

export async function memberIds(tx: Tx, allianceId: string): Promise<string[]> {
  const rows = await tx.allianceMember.findMany({ where: { allianceId }, select: { playerId: true } });
  return rows.map((r) => r.playerId);
}

/** Lock the alliance row (serialises membership, donations and rally starts). Null when gone. */
export async function lockAlliance(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Alliance" WHERE id = ${id}::uuid FOR UPDATE`;
  if (!rows.length) return null;
  return tx.alliance.findUniqueOrThrow({ where: { id } });
}

// ------------------------------------------------------------------ wires

type TechRowDb = { techId: string; lvl: number; prog: number };

export function techWires(rows: TechRowDb[]): AllianceTechWire[] {
  return ALLIANCE_TECH_IDS.map((id) => {
    const r = rows.find((x) => x.techId === id);
    const lv = r?.lvl ?? 0;
    return { id, lv, prog: r?.prog ?? 0, need: lv >= ALLIANCE.tech.max ? 0 : techNeed(lv) };
  });
}

interface SummaryRow {
  id: string;
  tag: string;
  name: string;
  desc: string;
  lang: string;
  members: number;
  lv: number;
  power: bigint;
}

const summaryOf = (r: SummaryRow): AllianceSummary => ({
  id: r.id,
  tag: r.tag,
  name: r.name,
  desc: r.desc,
  lang: r.lang,
  lvl: 1 + Number(r.lv),
  members: r.members,
  max: ALLIANCE.maxMembers,
  power: Number(r.power),
});

/** Alliances of a state, strongest first; `q` filters tag or name. */
export async function allianceList(db: Db, stateId: number, q: string): Promise<AllianceSummary[]> {
  const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  const rows = await db.$queryRaw<SummaryRow[]>`
    SELECT a.id, a.tag, a.name, a."desc", a.lang, a.members,
      (SELECT COALESCE(SUM(t.lvl), 0) FROM "AllianceTech" t WHERE t."allianceId" = a.id)::int AS lv,
      (SELECT COALESCE(SUM(c.power), 0) FROM "AllianceMember" m
         JOIN "City" c ON c."playerId" = m."playerId" WHERE m."allianceId" = a.id)::bigint AS power
    FROM "Alliance" a
    WHERE a."stateId" = ${stateId} AND (${q} = '' OR a.tag ILIKE ${like} OR a.name ILIKE ${like})
    ORDER BY power DESC, a."createdAt" ASC
    LIMIT 50`;
  return rows.map(summaryOf);
}

export async function allianceWire(tx: Tx, id: string): Promise<AllianceWire | null> {
  const al = await tx.alliance.findUnique({ where: { id }, include: { techs: true } });
  if (!al) return null;
  const p = await tx.$queryRaw<{ power: bigint }[]>`
    SELECT COALESCE(SUM(c.power), 0)::bigint AS power FROM "AllianceMember" m
    JOIN "City" c ON c."playerId" = m."playerId" WHERE m."allianceId" = ${id}::uuid`;
  return {
    ...summaryOf({ ...al, lv: al.techs.reduce((s, t) => s + t.lvl, 0), power: p[0]?.power ?? 0n }),
    leaderId: al.leaderId,
    techs: techWires(al.techs),
  };
}

const colBest = (social: unknown): number => {
  const s = social as { col?: { best?: number } } | null;
  return typeof s?.col?.best === 'number' ? s.col.best : 0;
};

export async function membersWire(tx: Tx, allianceId: string): Promise<AllianceMemberWire[]> {
  const rows = await tx.allianceMember.findMany({
    where: { allianceId },
    include: {
      player: {
        select: {
          name: true,
          lastSeenAt: true,
          city: { select: { power: true, furnaceLvl: true, social: true } },
        },
      },
    },
  });
  return rows
    .map((m) => ({
      id: m.playerId,
      name: m.player.name,
      rank: m.rank as AllianceRank,
      power: m.player.city?.power ?? 0,
      furnaceLvl: m.player.city?.furnaceLvl ?? 1,
      colBest: colBest(m.player.city?.social),
      joinedAt: m.joinedAt.getTime(),
      lastSeen: m.player.lastSeenAt.getTime(),
    }))
    .sort((x, y) => y.rank - x.rank || y.power - x.power || x.joinedAt - y.joinedAt);
}

/** A building request names the building kind (slot ids are per city). */
const helpRef = (kind: string, ref: string): string =>
  kind === 'b' ? (PLOT_DEFS.get(ref)?.kind ?? (ref.startsWith('pyl') ? 'pylon' : ref)) : ref;

/** Open help requests of the alliance: mine, and members' that can still take help. */
export async function helpsWire(tx: Tx, allianceId: string, me: string, now: number): Promise<HelpWire[]> {
  const rows = await tx.helpRequest.findMany({
    where: { allianceId, endsAt: { gt: new Date(now) } },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });
  const open = rows.filter((r) => r.playerId === me || r.helps < r.max);
  const names = new Map(
    (
      await tx.player.findMany({
        where: { id: { in: [...new Set(open.map((r) => r.playerId))] } },
        select: { id: true, name: true },
      })
    ).map((p) => [p.id, p.name]),
  );
  return open.map((r) => ({
    id: r.id,
    playerId: r.playerId,
    name: names.get(r.playerId) ?? '',
    kind: r.kind === 'r' ? 'r' : 'b',
    ref: helpRef(r.kind, r.ref),
    lvl: r.lvl,
    helps: r.helps,
    max: r.max,
    helped: r.helpers.includes(me),
  }));
}

// ------------------------------------------------------------------ chat

interface ChatRow {
  id: bigint;
  playerId: string | null;
  text: string | null;
  key: string | null;
  params: Prisma.JsonValue;
  createdAt: Date;
}

const chatWire = (r: ChatRow, from: ChatWire['from']): ChatWire => ({
  id: r.id.toString(),
  at: r.createdAt.getTime(),
  from,
  text: r.text,
  key: r.key,
  params: (r.params ?? null) as ChatWire['params'],
});

/** Keep the newest `ALLIANCE.chat.keep` lines (checked every 25th line overall). */
async function trimChat(tx: Tx, allianceId: string, id: bigint): Promise<void> {
  if (id % 25n !== 0n) return;
  await tx.$executeRaw`
    DELETE FROM "ChatMessage" WHERE "allianceId" = ${allianceId}::uuid AND id <= (
      SELECT id FROM "ChatMessage" WHERE "allianceId" = ${allianceId}::uuid
      ORDER BY id DESC OFFSET ${ALLIANCE.chat.keep} LIMIT 1)`;
}

/** A system line (i18n key + params), sent to every member after commit. */
export async function systemLine(
  tx: Tx,
  a: CityAgg,
  allianceId: string,
  key: string,
  params: Record<string, string | number>,
  now: number,
  to?: string[],
): Promise<void> {
  const row = await tx.chatMessage.create({
    data: { allianceId, key, params: json(params), createdAt: new Date(now) },
  });
  await trimChat(tx, allianceId, row.id);
  tell(a, to ?? (await memberIds(tx, allianceId)), { type: 'alliance.chat', message: chatWire(row, null) });
}

/** A page of chat, newest last (`before` = a message id for older pages). */
export async function chatPage(db: Db, playerId: string, before: string | undefined): Promise<ChatPageBody> {
  const m = await db.allianceMember.findUnique({ where: { playerId } });
  if (!m) return fail('not_in_alliance');
  const n = ALLIANCE.chat.page;
  const blocked = (
    await db.block.findMany({ where: { blockerId: playerId }, select: { blockedId: true } })
  ).map((b) => b.blockedId);
  const rows = await db.chatMessage.findMany({
    where: {
      allianceId: m.allianceId,
      ...(before ? { id: { lt: BigInt(before) } } : {}),
      // system lines have no player: keep them
      ...(blocked.length ? { OR: [{ playerId: null }, { playerId: { notIn: blocked } }] } : {}),
    },
    orderBy: { id: 'desc' },
    take: n + 1,
  });
  const page = rows.slice(0, n).reverse();
  const ids = [...new Set(page.map((r) => r.playerId).filter((x): x is string => !!x))];
  const players = await db.player.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, member: { select: { allianceId: true, rank: true } } },
  });
  const from = new Map(
    players.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        rank: (p.member?.allianceId === m.allianceId ? p.member.rank : 1) as AllianceRank,
      },
    ]),
  );
  return {
    messages: page.map((r) =>
      chatWire(r, r.playerId ? (from.get(r.playerId) ?? { id: r.playerId, name: '', rank: 1 }) : null),
    ),
    more: rows.length > n,
  };
}

/**
 * A member's chat line (REST or socket; no city lock). At most `burst` lines per `windowSec`.
 * Returns the line and who to send it to.
 */
export async function sendChat(
  db: Db,
  playerId: string,
  raw: unknown,
  now: number,
  words: WordList = DEFAULT_WORDS,
): Promise<{ message: ChatWire; to: string[] }> {
  const clean = cleanChat(raw);
  if (!clean) return fail('chat_empty');
  const text = maskText(clean, words);
  const m = await db.allianceMember.findUnique({
    where: { playerId },
    include: { player: { select: { name: true } } },
  });
  if (!m) return fail('not_in_alliance');
  const recent = await db.chatMessage.count({
    where: { playerId, createdAt: { gt: new Date(now - ALLIANCE.chat.windowSec * 1000) } },
  });
  if (recent >= ALLIANCE.chat.burst) return fail('chat_rate');
  const row = await db.chatMessage.create({
    data: { allianceId: m.allianceId, playerId, text, createdAt: new Date(now) },
  });
  await trimChat(db, m.allianceId, row.id);
  // members who blocked the sender do not get the line (nor see it in the history)
  const ids = await memberIds(db, m.allianceId);
  const skip = await blockersOf(db, playerId, ids);
  return {
    message: chatWire(row, { id: playerId, name: m.player.name, rank: m.rank as AllianceRank }),
    to: ids.filter((id) => !skip.has(id)),
  };
}

// ------------------------------------------------------------------ membership

/** First membership ever (founding or joining) gives `ALLIANCE.joinGems` once. */
function firstJoin(a: CityAgg, id: string): number | undefined {
  if (a.social.joinedOnce) return undefined;
  a.social.joinedOnce = true;
  grant(a, { g: ALLIANCE.joinGems }, 'alliance.firstJoin', id);
  return ALLIANCE.joinGems;
}

const isUnique = (e: unknown): e is { code: string; meta?: { target?: string[] | string } } =>
  (e as { code?: string })?.code === 'P2002';

export interface CreateInput {
  tag: string;
  name: string;
  desc?: string;
  lang?: string;
}

export async function createAlliance(
  tx: Tx,
  a: CityAgg,
  now: number,
  b: CreateInput,
  words: WordList = DEFAULT_WORDS,
): Promise<AllianceResultBody> {
  if (a.ally) fail('already_in_alliance');
  const tag = cleanTag(b.tag) ?? fail('bad_tag');
  const name = cleanName(b.name) ?? fail('bad_alliance_name');
  if (!isCleanText(tag, words) || !isCleanText(name, words)) fail('name_not_allowed');
  const desc = maskText(cleanText(b.desc ?? '', ALLIANCE.desc.max) ?? '', words);
  const lang = b.lang && /^[a-z]{2}$/.test(b.lang) ? b.lang : 'en';
  const stateId = worldOf(a).state.id;
  const nameKey = name.toLowerCase();
  const clash = await tx.alliance.findFirst({
    where: { stateId, OR: [{ tag }, { nameKey }] },
    select: { tag: true },
  });
  if (clash) fail(clash.tag === tag ? 'tag_taken' : 'name_taken');
  spendGems(a, ALLIANCE.createCostGems, 'alliance.create', tag);
  let id: string;
  try {
    const al = await tx.alliance.create({
      data: {
        stateId,
        tag,
        name,
        nameKey,
        desc,
        lang,
        leaderId: a.playerId,
        members: 1,
        createdAt: new Date(now),
      },
    });
    id = al.id;
  } catch (e) {
    // a concurrent founder took the tag or name between the check and the insert
    if (isUnique(e)) fail(String(e.meta?.target ?? '').includes('tag') ? 'tag_taken' : 'name_taken');
    throw e;
  }
  await tx.allianceTech.createMany({ data: ALLIANCE_TECH_IDS.map((techId) => ({ allianceId: id, techId })) });
  await tx.allianceMember.create({
    data: { playerId: a.playerId, allianceId: id, rank: 5, joinedAt: new Date(now) },
  });
  a.ally = { id, tag, name, stateId, rank: 5, tech: noTech(), boss: null };
  a.audits.push({ reason: 'alliance.create', ref: id, delta: { tag, name } });
  const gems = firstJoin(a, id);
  await systemLine(tx, a, id, 'ally.sys.created', { name: a.player.name }, now, []);
  return { alliance: await allianceWire(tx, id), ...(gems ? { gems } : {}) };
}

export async function joinAlliance(tx: Tx, a: CityAgg, now: number, id: string): Promise<AllianceResultBody> {
  if (a.ally) fail('already_in_alliance');
  const al = (await lockAlliance(tx, id)) ?? fail('alliance_gone');
  if (al.stateId !== worldOf(a).state.id) fail('wrong_state');
  if (al.members >= ALLIANCE.maxMembers) fail('alliance_full');
  const others = await memberIds(tx, id);
  await tx.allianceMember.create({
    data: { playerId: a.playerId, allianceId: id, rank: 1, joinedAt: new Date(now) },
  });
  await tx.alliance.update({ where: { id }, data: { members: { increment: 1 } } });
  a.ally = await loadAlly(tx, a.playerId);
  a.audits.push({ reason: 'alliance.join', ref: id, delta: {} });
  const gems = firstJoin(a, id);
  await systemLine(tx, a, id, 'ally.sys.joined', { name: a.player.name }, now, others);
  tell(a, others, { type: 'alliance.updated', reason: 'join' });
  return { alliance: await allianceWire(tx, id), ...(gems ? { gems } : {}) };
}

/** The strongest remaining member (ties: longest in the alliance). */
async function strongest(tx: Tx, allianceId: string): Promise<string | null> {
  const rows = await tx.$queryRaw<{ playerId: string }[]>`
    SELECT m."playerId" FROM "AllianceMember" m LEFT JOIN "City" c ON c."playerId" = m."playerId"
    WHERE m."allianceId" = ${allianceId}::uuid
    ORDER BY COALESCE(c.power, 0) DESC, m."joinedAt" ASC LIMIT 1`;
  return rows[0]?.playerId ?? null;
}

/**
 * A member leaves (or is removed): their help requests close, and rallies they are gathering for
 * drop them (a leader's gathering rally is cancelled). Marches already on the road finish.
 */
async function dropFromRallies(tx: Tx, a: CityAgg, allianceId: string, pid: string, now: number) {
  const rallies = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Rally" WHERE "allianceId" = ${allianceId}::uuid AND status = 'gather'
      AND "gatherEndsAt" > ${new Date(now)}
    ORDER BY id FOR UPDATE`;
  for (const { id } of rallies) {
    const r = await tx.rally.findUniqueOrThrow({ where: { id } });
    const members = r.members as { pid: string; marchId: string }[];
    if (!members.some((m) => m.pid === pid)) continue;
    if (r.leaderId === pid) {
      await tx.rally.update({ where: { id }, data: { status: 'cancelled' } });
      for (const m of members)
        if (m.pid !== a.playerId) a.pokes.push({ playerId: m.pid, ref: 'm:' + m.marchId, at: now });
    } else {
      await tx.rally.update({
        where: { id },
        data: { members: json(members.filter((m) => m.pid !== pid)) },
      });
      if (pid !== a.playerId) {
        const m = members.find((x) => x.pid === pid)!;
        a.pokes.push({ playerId: pid, ref: 'm:' + m.marchId, at: now });
      }
    }
  }
}

export async function leaveAlliance(tx: Tx, a: CityAgg, now: number): Promise<AllianceResultBody> {
  const ally = needAlly(a);
  const al = await lockAlliance(tx, ally.id);
  a.ally = null;
  if (!al) return { alliance: null };
  await dropFromRallies(tx, a, al.id, a.playerId, now);
  // my troops still waiting in a rally come straight home
  const w = worldOf(a);
  for (const m of w.data.marches.filter((x) => x.k === 'rally' && x.st === 'rally')) {
    leaveRallyMarch(a.army, w.data, m.id);
    a.events.push({ type: 'march.done', id: m.id, k: m.k, res: null, art: null });
  }
  await tx.helpRequest.deleteMany({ where: { playerId: a.playerId } });
  await tx.allianceMember.delete({ where: { playerId: a.playerId } });
  a.audits.push({ reason: 'alliance.leave', ref: al.id, delta: {} });
  if (al.members <= 1) {
    // the last member out disbands it (rallies stay as history for marches still on the road)
    await tx.chatMessage.deleteMany({ where: { allianceId: al.id } });
    await tx.helpRequest.deleteMany({ where: { allianceId: al.id } });
    await tx.alliance.delete({ where: { id: al.id } });
    return { alliance: null, disbanded: true };
  }
  let leaderId = al.leaderId;
  if (leaderId === a.playerId) leaderId = (await strongest(tx, al.id)) ?? leaderId;
  await tx.alliance.update({
    where: { id: al.id },
    data: { members: { decrement: 1 }, leaderId },
  });
  const to = await memberIds(tx, al.id);
  await systemLine(tx, a, al.id, 'ally.sys.left', { name: a.player.name }, now, to);
  if (leaderId !== al.leaderId) {
    await tx.allianceMember.update({ where: { playerId: leaderId }, data: { rank: 5 } });
    const p = await tx.player.findUnique({ where: { id: leaderId }, select: { name: true } });
    await systemLine(tx, a, al.id, 'ally.sys.rank', { name: p?.name ?? '', rank: 5 }, now, to);
  }
  tell(a, to, { type: 'alliance.updated', reason: 'leave' });
  return { alliance: null };
}

async function memberOf(tx: Tx, allianceId: string, playerId: string) {
  const m = await tx.allianceMember.findUnique({
    where: { playerId },
    include: { player: { select: { name: true } } },
  });
  return m && m.allianceId === allianceId ? m : fail('not_member');
}

/** R4+ removes a member of lower rank. */
export async function kickMember(tx: Tx, a: CityAgg, now: number, targetId: string): Promise<void> {
  const ally = needAlly(a);
  if (ally.rank < 4 || targetId === a.playerId) fail('not_allowed');
  const al = (await lockAlliance(tx, ally.id)) ?? fail('alliance_gone');
  const me = await memberOf(tx, al.id, a.playerId);
  const t = await memberOf(tx, al.id, targetId);
  if (t.rank >= me.rank) fail('not_allowed');
  await dropFromRallies(tx, a, al.id, targetId, now);
  await tx.helpRequest.deleteMany({ where: { playerId: targetId } });
  await tx.allianceMember.delete({ where: { playerId: targetId } });
  await tx.alliance.update({ where: { id: al.id }, data: { members: { decrement: 1 } } });
  a.audits.push({ reason: 'alliance.kick', ref: al.id, delta: { target: targetId } });
  const to = await memberIds(tx, al.id);
  await systemLine(tx, a, al.id, 'ally.sys.kicked', { name: t.player.name }, now, to);
  tell(a, [...to, targetId], { type: 'alliance.updated', reason: 'kick' });
}

/** The leader sets a rank; giving rank 5 hands over the leadership (the old leader becomes R4). */
export async function setRank(
  tx: Tx,
  a: CityAgg,
  now: number,
  targetId: string,
  rank: number,
): Promise<void> {
  const ally = needAlly(a);
  if (!Number.isInteger(rank) || rank < 1 || rank > 5) fail('bad_rank');
  if (ally.rank < 5 || targetId === a.playerId) fail('not_allowed');
  const al = (await lockAlliance(tx, ally.id)) ?? fail('alliance_gone');
  if (al.leaderId !== a.playerId) fail('not_allowed');
  const t = await memberOf(tx, al.id, targetId);
  await tx.allianceMember.update({ where: { playerId: targetId }, data: { rank } });
  if (rank === 5) {
    await tx.allianceMember.update({ where: { playerId: a.playerId }, data: { rank: 4 } });
    await tx.alliance.update({ where: { id: al.id }, data: { leaderId: targetId } });
    ally.rank = 4;
  }
  a.audits.push({ reason: 'alliance.rank', ref: al.id, delta: { target: targetId, rank } });
  const to = await memberIds(tx, al.id);
  await systemLine(tx, a, al.id, 'ally.sys.rank', { name: t.player.name, rank }, now, to);
  tell(
    a,
    to.filter((x) => x !== a.playerId),
    { type: 'alliance.updated', reason: 'rank' },
  );
}

// ------------------------------------------------------------------ techs and the shop

export async function donateTech(tx: Tx, a: CityAgg, now: number, id: string): Promise<DonateResultBody> {
  const ally = needAlly(a);
  if (!isTechId(id)) return fail('bad_tech');
  const al = (await lockAlliance(tx, ally.id)) ?? fail('alliance_gone');
  const key = { allianceId_techId: { allianceId: al.id, techId: id } };
  const row = await tx.allianceTech.findUnique({ where: key });
  const t = { lv: row?.lvl ?? 0, prog: row?.prog ?? 0 };
  const r = donateRule(t, id, a.social, a.city.wood, now);
  a.city.wood -= r.wood;
  a.city.allianceCoins += r.coins;
  addStat2(a, 'helps', 1);
  await tx.allianceTech.upsert({
    where: key,
    create: { allianceId: al.id, techId: id, lvl: t.lv, prog: t.prog },
    update: { lvl: t.lv, prog: t.prog },
  });
  a.audits.push({ reason: 'alliance.donate', ref: id, delta: { w: -r.wood, acoin: r.coins } });
  if (r.levelUp !== null) {
    ally.tech[id as AllianceTechId] = r.levelUp;
    const to = await memberIds(tx, al.id);
    await systemLine(tx, a, al.id, 'ally.sys.tech', { tech: id, lv: r.levelUp }, now, to);
    tell(
      a,
      to.filter((x) => x !== a.playerId),
      { type: 'alliance.updated', reason: 'tech' },
    );
  }
  const techs = techWires(await tx.allianceTech.findMany({ where: { allianceId: al.id } }));
  return { tech: id, wood: r.wood, coins: r.coins, levelUp: r.levelUp, techs };
}

/** Alliance shop (prototype `allyShopHtml`): alliance coins for items or a 2 h Peace Shield. */
export function shopBuy(a: CityAgg, now: number, id: string): AllianceShopResultBody {
  const it = ALLIANCE_SHOP.find((x) => x.id === id) ?? fail('bad_item');
  if (a.city.allianceCoins < it.c) fail('not_enough_coins');
  a.city.allianceCoins -= it.c;
  a.audits.push({ reason: 'alliance.shop', ref: it.id, delta: { acoin: -it.c } });
  let shieldUntil: number | null = null;
  if (it.shield) {
    // prototype: the shield runs 2 h from now; a longer shield already up is kept
    a.city.shieldUntil = Math.max(a.city.shieldUntil, now + ALLIANCE_SHIELD_SEC * 1000);
    shieldUntil = a.city.shieldUntil;
  }
  if (it.r) grant(a, it.r as Reward, 'alliance.shop.item', it.id);
  return { id: it.id, reward: (it.r ?? null) as WireReward | null, shieldUntil };
}

// ------------------------------------------------------------------ help requests

const splitKey = (k: string) => {
  const i = k.indexOf(':');
  const j = k.lastIndexOf(':');
  return { kind: k.slice(0, i), ref: k.slice(i + 1, j), lvl: Number(k.slice(j + 1)) };
};

/**
 * After an intent: a timer that started asks the alliance for help (+10 coins, capped per day), a
 * timer that finished or was cancelled closes its request, and a timer that moved (speed-ups)
 * updates the request's end so members stop helping finished work.
 */
export async function requestHelps(tx: Tx, a: CityAgg, now: number): Promise<void> {
  const before = a.timersAtLoad;
  const cur = runningTimers(a);
  const added = [...cur].filter(([k]) => !before.has(k));
  const gone = [...before.keys()].filter((k) => !cur.has(k));
  const moved = [...cur].filter(([k, at]) => before.has(k) && before.get(k) !== at);
  if (!added.length && !gone.length && !moved.length) return;
  for (const k of gone) {
    const { kind, ref, lvl } = splitKey(k);
    await tx.helpRequest.deleteMany({ where: { playerId: a.playerId, kind, ref, lvl } });
  }
  for (const [k, at] of moved) {
    const { kind, ref, lvl } = splitKey(k);
    await tx.helpRequest.updateMany({
      where: { playerId: a.playerId, kind, ref, lvl },
      data: { endsAt: new Date(at) },
    });
  }
  const ally = a.ally;
  if (!ally) return;
  for (const [k, at] of added) {
    if (at <= now) continue;
    const { kind, ref, lvl } = splitKey(k);
    const totalMs =
      kind === 'b' ? (a.buildings.get(ref)?.buildTotalMs ?? at - now) : (a.resQ?.totalMs ?? at - now);
    const made = await tx.helpRequest.createMany({
      data: [
        {
          playerId: a.playerId,
          allianceId: ally.id,
          kind,
          ref,
          lvl,
          totalMs: Math.round(totalMs),
          endsAt: new Date(at),
          max: ALLIANCE.help.max,
          createdAt: new Date(now),
        },
      ],
      skipDuplicates: true,
    });
    if (!made.count) continue;
    // prototype: asking for help counts as a help and pays 10 alliance coins
    addStat2(a, 'helps', 1);
    const s = helpDay(a.social, now);
    const c = Math.min(ALLIANCE.coins.helpRequest, ALLIANCE.help.dailyRequestCoinCap - s.reqCoins);
    if (c > 0) {
      s.reqCoins += c;
      grant(a, { acoin: c }, 'alliance.helpRequest', k);
    }
  }
  a.timersAtLoad = cur;
}

/**
 * Before the tick: apply helps members gave since the last transaction. Each help cuts 5% of the
 * timer's total (+2% per Mutual Aid level), at least 10 s (prototype `updBuilds`).
 */
export async function applyHelps(tx: Tx, a: CityAgg, now: number): Promise<void> {
  if (!a.ally) return;
  const rows = await tx.$queryRaw<
    { id: string; kind: string; ref: string; lvl: number; helps: number; applied: number; totalMs: number }[]
  >`
    SELECT id, kind, ref, lvl, helps, applied, "totalMs" FROM "HelpRequest"
    WHERE "playerId" = ${a.playerId}::uuid AND helps > applied
    ORDER BY id FOR UPDATE`;
  for (const r of rows) {
    const cut = helpCutMs(r.totalMs, a.ally.tech.aid) * (r.helps - r.applied);
    let ends: number | null = null;
    if (r.kind === 'b') {
      const b = a.buildings.get(r.ref);
      if (b && b.buildEndsAt !== null && b.buildToLvl === r.lvl && b.buildEndsAt > now) {
        b.buildEndsAt = Math.max(now, Math.round(b.buildEndsAt - cut));
        a.dirtyBuildings.add(b.slot);
        ends = b.buildEndsAt;
      }
    } else {
      const q = a.resQ;
      if (q && q.techId === r.ref && q.toLvl === r.lvl && q.endsAt > now) {
        q.endsAt = Math.max(now, Math.round(q.endsAt - cut));
        a.resQChanged = true;
        ends = q.endsAt;
      }
    }
    await tx.helpRequest.update({
      where: { id: r.id },
      data: { applied: r.helps, ...(ends !== null ? { endsAt: new Date(ends) } : {}) },
    });
    if (ends !== null) a.timersAtLoad.set(`${r.kind}:${r.ref}:${r.lvl}`, ends);
  }
}

/** HELP ALL: one help on every member request I have not helped yet (60 s cooldown). */
export async function helpAll(tx: Tx, a: CityAgg, now: number): Promise<HelpAllResultBody> {
  const ally = needAlly(a);
  const s = helpDay(a.social, now);
  if (s.helpAt && now - s.helpAt < ALLIANCE.help.cooldownSec * 1000) fail('help_cooldown');
  const rows = await tx.$queryRaw<{ id: string; playerId: string }[]>`
    SELECT id, "playerId" FROM "HelpRequest"
    WHERE "allianceId" = ${ally.id}::uuid AND "playerId" <> ${a.playerId}::uuid
      AND helps < max AND "endsAt" > ${new Date(now)} AND NOT (${a.playerId} = ANY(helpers))
    ORDER BY id LIMIT 200 FOR UPDATE`;
  if (!rows.length) fail('nothing_to_help');
  const ids = rows.map((r) => r.id);
  await tx.$executeRaw`
    UPDATE "HelpRequest" SET helps = helps + 1, helpers = array_append(helpers, ${a.playerId})
    WHERE id = ANY(${ids}::uuid[])`;
  const n = rows.length;
  // rewards stop after the daily cap (helping still works)
  const paid = Math.max(0, Math.min(n, ALLIANCE.help.dailyRewardCap - s.helpN));
  s.helpN += n;
  s.helpAt = now;
  const gems = paid * ALLIANCE.help.gemsPerHelp;
  const coins = paid > 0 ? ALLIANCE.coins.helpAll : 0;
  addStat2(a, 'helps', 1);
  if (gems || coins) grant(a, { g: gems, acoin: coins }, 'alliance.help', String(n));
  const per = new Map<string, number>();
  for (const r of rows) per.set(r.playerId, (per.get(r.playerId) ?? 0) + 1);
  for (const [pid, k] of per) {
    tell(a, [pid], { type: 'alliance.help', from: a.player.name, n: k });
    a.pokes.push({ playerId: pid, ref: 'help', at: now });
  }
  return { helped: n, gems, coins };
}

// ------------------------------------------------------------------ gifts

/** Send every listed player alliance gifts (titan kills; member purchases from M7). */
export async function grantGifts(
  tx: Tx,
  a: CityAgg,
  to: string[],
  fromName: string,
  source: string,
  now: number,
  n = 1,
): Promise<void> {
  if (!to.length || n < 1) return;
  const expiresAt = new Date(now + ALLIANCE.gifts.ttlSec * 1000);
  await tx.allianceGift.createMany({
    data: to.flatMap((playerId) =>
      Array.from({ length: n }, () => ({
        playerId,
        fromName,
        source,
        createdAt: new Date(now),
        expiresAt,
      })),
    ),
  });
  tell(a, to, { type: 'alliance.gift', n });
}

/** Open waiting gifts (prototype `claimGift`): 10–30 gems each and a 5-min speed-up at 50%. */
export async function claimGifts(tx: Tx, a: CityAgg, now: number): Promise<GiftClaimResultBody> {
  const rows = await tx.allianceGift.findMany({
    where: { playerId: a.playerId, claimedAt: null, expiresAt: { gt: new Date(now) } },
    orderBy: { createdAt: 'asc' },
    take: ALLIANCE.gifts.keep,
    select: { id: true },
  });
  if (!rows.length) return fail('no_gifts');
  await tx.allianceGift.updateMany({
    where: { id: { in: rows.map((r) => r.id) }, claimedAt: null },
    data: { claimedAt: new Date(now) },
  });
  const seed = randomInt(1, 2 ** 31 - 1);
  const roll = rollGifts(seed, rows.length);
  const reward: Reward = { g: roll.g, ...(roll.s5 ? { s5: roll.s5 } : {}) };
  grant(a, reward, 'alliance.gifts', `${rows.length}:${seed}`);
  return { n: rows.length, reward: reward as WireReward };
}
