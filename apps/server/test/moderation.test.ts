/**
 * M8 moderation: the chat filter (with the admin's extra words), refused names, reports (copied
 * text, duplicates, the daily cap), blocks (history and live lines), and the admin side (the
 * report queue, resolving, deleting a line, renaming a player).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MODERATION } from '@thawline/content';
import { hashPassword } from '../src/admin/auth';
import type { RealtimeMessage } from '../src/realtime/hub';
import { makeApp, type Harness } from './support/harness';

const PASSWORD = 'moderation test password';
let h: Harness;
let admin: string;
type G = Awaited<ReturnType<Harness['guest']>>;

beforeAll(async () => {
  h = await makeApp({
    env: { ADMIN_USERS: `ops:${hashPassword(PASSWORD)}`, ADMIN_JWT_SECRET: 'admin-test-secret-0123456789' },
  });
  // the test database keeps rows between runs: start from an empty queue
  await h.db.report.updateMany({ where: { status: 'open' }, data: { status: 'dismissed' } });
});
beforeEach(async () => {
  admin = (await h.call('POST', '/admin/login', undefined, { name: 'ops', password: PASSWORD })).body.token;
});
afterAll(async () => {
  await h.db.liveConfig.deleteMany({ where: { key: 'words' } });
  await h.close();
});

let keyN = 0;
const key = () => ({ 'idempotency-key': `mod-${Date.now()}-${++keyN}` });
let tagN = Math.floor(Math.random() * 36 ** 3);
const freshTag = () => {
  tagN = (tagN + 7919) % 36 ** 3;
  return tagN.toString(36).toUpperCase().padStart(3, 'Q');
};
const ops = {
  get: (url: string) => h.call('GET', url, admin),
  post: (url: string, body: unknown = {}) => h.call('POST', url, admin, body),
  put: (url: string, body: unknown = {}) => h.call('PUT', url, admin, body),
};
const del = (g: G, url: string) => h.call('DELETE', url, g.token);

/** Two players in one fresh alliance. */
async function pair() {
  const a = await h.guest();
  const b = await h.guest();
  const tag = freshTag();
  const c = await a.post('/alliance/create', { tag, name: `Watch ${tag}` }, key());
  expect(c.status, JSON.stringify(c.body)).toBe(200);
  const id = c.body.result.alliance.id as string;
  expect((await b.post('/alliance/join', { id }, key())).status).toBe(200);
  return { a, b, allianceId: id };
}

function listen(g: G): RealtimeMessage[] {
  const got: RealtimeMessage[] = [];
  h.hub.subscribe(g.playerId, (m) => got.push(m));
  return got;
}
const chatLines = (got: RealtimeMessage[]) =>
  got.filter((m) => m.type === 'alliance.chat').map((m) => (m.message as { text: string }).text);

describe('filter', () => {
  it('masks chat lines before they are stored or sent', async () => {
    const { a, b } = await pair();
    const got = listen(b);
    const r = await a.post('/alliance/chat', { text: 'gg you f.u.c.k, nice raid' });
    expect(r.body.message.text).toBe('gg you *******, nice raid');
    const row = await h.db.chatMessage.findFirst({
      where: { playerId: a.playerId },
      orderBy: { id: 'desc' },
    });
    expect(row?.text).toBe('gg you *******, nice raid');
    expect(chatLines(got)).toEqual(['gg you *******, nice raid']);
  });

  it('refuses listed words in player names and alliance names and tags', async () => {
    const g = await h.guest();
    expect((await g.post('/account/name', { name: 'Kontol Raja' })).body.error).toBe('name_not_allowed');
    expect((await g.post('/account/name', { name: 'Frost Raja' })).status).toBe(200);
    const bad = await g.post('/alliance/create', { tag: freshTag(), name: 'Shit Storm' }, key());
    expect(bad.body.error).toBe('name_not_allowed');
    // names are unique per state and the test database keeps rows: a fresh one each run
    const tag = freshTag();
    const desc = await g.post(
      '/alliance/create',
      { tag, name: `Clean ${tag}`, desc: 'no bitches allowed' },
      key(),
    );
    expect(desc.body.result.alliance.desc).toBe('no ******* allowed');
  });

  it('takes extra words from the admin, whole or as a stem', async () => {
    const { a } = await pair();
    const put = await ops.put('/admin/config/words', { value: { extra: ['Noob', 'scam*'] } });
    expect(put.body.values.words.extra).toEqual(['noob', 'scam*']);
    const r = await a.post('/alliance/chat', { text: 'noob scammers, noobs' });
    expect(r.body.message.text).toBe('**** ********, noobs');
    expect((await a.post('/account/name', { name: 'Scammy' })).body.error).toBe('name_not_allowed');
    // too many or too long entries are refused
    const long = await ops.put('/admin/config/words', {
      value: { extra: ['x'.repeat(MODERATION.extraLen + 1)] },
    });
    expect(long.status).toBe(400);
    await ops.put('/admin/config/words', { value: { extra: [] } });
    expect((await a.post('/alliance/chat', { text: 'noob' })).body.message.text).toBe('noob');
  });
});

describe('reports', () => {
  it('files a chat report with the line copied; a repeat is a no-op', async () => {
    const { a, b } = await pair();
    const line = (await a.post('/alliance/chat', { text: 'you are all trash' })).body.message;
    const body = { kind: 'chat', targetId: a.playerId, ref: line.id, reason: 'abuse', note: 'every day' };
    const r = await b.post('/report', body);
    expect(r.body).toMatchObject({ duplicate: false });
    expect((await b.post('/report', body)).body).toEqual({ id: r.body.id, duplicate: true });
    const row = await h.db.report.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(row).toMatchObject({ kind: 'chat', text: 'you are all trash', note: 'every day', status: 'open' });
  });

  it('refuses lines the reporter could not see, self-reports and unknown reasons', async () => {
    const { a, b } = await pair();
    const other = await pair();
    const line = (await other.a.post('/alliance/chat', { text: 'elsewhere' })).body.message;
    expect(
      (await b.post('/report', { kind: 'chat', targetId: other.a.playerId, ref: line.id, reason: 'spam' }))
        .status,
    ).toBe(404);
    // the line exists but another player wrote it
    const mine = (await a.post('/alliance/chat', { text: 'hello' })).body.message;
    expect(
      (await b.post('/report', { kind: 'chat', targetId: b.playerId, ref: mine.id, reason: 'spam' })).body
        .error,
    ).toBe('cannot_report_self');
    expect((await b.post('/report', { kind: 'player', targetId: a.playerId, reason: 'rude' })).status).toBe(
      400,
    );
    expect(
      (await b.post('/report', { kind: 'chat', targetId: a.playerId, ref: 'x1', reason: 'spam' })).status,
    ).toBe(400);
  });

  it('reports players by name and alliances by name and notice, at most 20 a day', async () => {
    const { a, b, allianceId } = await pair();
    await a.post('/account/name', { name: 'Grim Chief' });
    const p = await b.post('/report', { kind: 'player', targetId: a.playerId, reason: 'name' });
    expect((await h.db.report.findUniqueOrThrow({ where: { id: p.body.id } })).text).toBe('Grim Chief');
    const al = await b.post('/report', { kind: 'alliance', targetId: allianceId, reason: 'hate' });
    expect((await h.db.report.findUniqueOrThrow({ where: { id: al.body.id } })).text).toMatch(
      /^\[\w+\] Watch /,
    );

    const spammer = await h.guest();
    for (let i = 0; i < MODERATION.report.perDay; i++) {
      const t = await h.guest();
      expect(
        (await spammer.post('/report', { kind: 'player', targetId: t.playerId, reason: 'spam' })).status,
      ).toBe(200);
    }
    const over = await spammer.post('/report', { kind: 'player', targetId: a.playerId, reason: 'spam' });
    expect([over.status, over.body.error]).toEqual([429, 'report_limit']);
  });
});

describe('blocks', () => {
  it("hides a blocked player's lines live and in the history, and unblocks", async () => {
    const { a, b } = await pair();
    await a.post('/alliance/chat', { text: 'before the block' });
    const r = await b.post('/blocks', { playerId: a.playerId });
    expect(r.body.blocks).toEqual([{ id: a.playerId, name: expect.any(String), at: expect.any(Number) }]);
    expect((await b.post('/blocks', { playerId: a.playerId })).body.blocks).toHaveLength(1);
    expect((await b.post('/blocks', { playerId: b.playerId })).body.error).toBe('cannot_block_self');

    const got = listen(b);
    await a.post('/alliance/chat', { text: 'after the block' });
    await b.post('/alliance/chat', { text: 'mine still shows' });
    expect(chatLines(got)).toEqual(['mine still shows']);
    const page = (await b.get('/alliance/chat')).body.messages as { text: string | null; from: unknown }[];
    expect(page.map((m) => m.text)).not.toContain('after the block');
    expect(page.map((m) => m.text)).not.toContain('before the block');
    expect(page.some((m) => m.from === null)).toBe(true); // system lines stay
    // the blocked player still sees everything
    const theirs = (await a.get('/alliance/chat')).body.messages.map((m: { text: string }) => m.text);
    expect(theirs).toContain('mine still shows');

    const un = await del(b, `/blocks/${a.playerId}`);
    expect(un.body.blocks).toEqual([]);
    const again = (await b.get('/alliance/chat')).body.messages.map((m: { text: string }) => m.text);
    expect(again).toContain('after the block');
  });
});

describe('admin', () => {
  it('lists open reports with names, resolves every report of the same thing at once', async () => {
    const { a, b } = await pair();
    const c = await h.guest();
    const line = (await a.post('/alliance/chat', { text: 'pay me or else' })).body.message;
    const r1 = await b.post('/report', { kind: 'chat', targetId: a.playerId, ref: line.id, reason: 'abuse' });
    // a third player in another alliance cannot see the line: join the same one first
    const al = await h.db.allianceMember.findUniqueOrThrow({ where: { playerId: a.playerId } });
    expect((await c.post('/alliance/join', { id: al.allianceId }, key())).status).toBe(200);
    await c.post('/report', { kind: 'chat', targetId: a.playerId, ref: line.id, reason: 'spam' });

    const open = (await ops.get('/admin/reports?status=open&limit=200')).body.reports as {
      id: string;
      ref: string;
      targetName: string;
      reporterName: string;
      targetReports: number;
    }[];
    const mine = open.filter((x) => x.ref === line.id);
    expect(mine).toHaveLength(2);
    expect(mine[0]!.targetReports).toBeGreaterThanOrEqual(2);
    const res = await ops.post(`/admin/reports/${r1.body.id}/resolve`, {
      status: 'actioned',
      resolution: 'warned',
    });
    expect(res.body).toEqual({ resolved: 2 });
    const after = (await ops.get('/admin/reports?status=open&limit=200')).body.reports as { ref: string }[];
    expect(after.filter((x) => x.ref === line.id)).toHaveLength(0);
    const done = await h.db.report.findUniqueOrThrow({ where: { id: r1.body.id } });
    expect(done).toMatchObject({ status: 'actioned', resolution: 'warned', resolvedBy: 'ops' });
    expect(
      (await ops.post(`/admin/reports/${r1.body.id}/resolve`, { status: 'nope', resolution: 'x' })).status,
    ).toBe(400);
  });

  it('deletes a chat line for everyone and tells the members', async () => {
    const { a, b } = await pair();
    const line = (await a.post('/alliance/chat', { text: 'delete me' })).body.message;
    const got = listen(b);
    const r = await ops.post(`/admin/chat/${line.id}/delete`, { reason: 'abuse report' });
    expect(r.body).toEqual({ ok: true });
    expect(got).toContainEqual({ type: 'alliance.chat.deleted', id: line.id });
    const texts = (await b.get('/alliance/chat')).body.messages.map((m: { text: string }) => m.text);
    expect(texts).not.toContain('delete me');
    expect((await ops.post(`/admin/chat/${line.id}/delete`, { reason: 'again' })).status).toBe(404);
  });

  it('renames a player through their city and audits the old name', async () => {
    const g = await h.guest();
    await g.post('/account/name', { name: 'Old Name' });
    const r = await ops.post(`/admin/players/${g.playerId}/rename`, {
      name: 'Chief 1234',
      reason: 'offensive',
    });
    expect(r.body).toEqual({ ok: true });
    expect((await g.get('/me/sync')).body.player.name).toBe('Chief 1234');
    const act = await h.db.adminAudit.findFirstOrThrow({ where: { target: g.playerId, action: 'rename' } });
    expect(act.params).toEqual({ from: 'Old Name', to: 'Chief 1234', reason: 'offensive' });
    expect((await ops.post(`/admin/players/${g.playerId}/rename`, { name: '<b>', reason: 'x' })).status).toBe(
      400,
    );
  });

  it('deleting an account removes its reports and blocks, both ways', async () => {
    const { a, b } = await pair();
    await b.post('/report', { kind: 'player', targetId: a.playerId, reason: 'spam' });
    await a.post('/report', { kind: 'player', targetId: b.playerId, reason: 'spam' });
    await b.post('/blocks', { playerId: a.playerId });
    await a.post('/blocks', { playerId: b.playerId });
    expect((await a.post('/account/delete', { confirm: 'DELETE' })).status).toBe(200);
    expect(
      await h.db.report.count({ where: { OR: [{ reporterId: a.playerId }, { targetId: a.playerId }] } }),
    ).toBe(0);
    expect(
      await h.db.block.count({ where: { OR: [{ blockerId: a.playerId }, { blockedId: a.playerId }] } }),
    ).toBe(0);
    expect((await b.get('/blocks')).body.blocks).toEqual([]);
  });
});
