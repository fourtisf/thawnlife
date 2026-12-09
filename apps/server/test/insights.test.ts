/** Admin client-error summary and new-player funnel over seeded `AnalyticsEvent` rows. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ANALYTICS, TUTORIAL_QUESTS } from '@thawline/content';
import { hashPassword } from '../src/admin/auth';
import { makeApp, type Harness } from './support/harness';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const PASSWORD = 'correct horse battery staple';
// days no other test file reaches: the windows see only this file's events
const DAY0 = Date.UTC(2032, 2, 1);
/** "Now": noon of DAY0 + 10. */
const NOW = DAY0 + 10 * DAY + 12 * HOUR;
const at = (day: number, hour = 9) => new Date(DAY0 + day * DAY + hour * HOUR);
const iso = (day: number) => new Date(DAY0 + day * DAY).toISOString().slice(0, 10);

let h: Harness;
let admin: string;
const get = (url: string) => h.call('GET', url, admin);

type Row = { playerId: string | null; name: string; at: Date; props?: Record<string, unknown> };
const seed = (rows: Row[]) =>
  h.db.analyticsEvent.createMany({
    data: rows.map((r) => ({ ...r, props: (r.props ?? {}) as object })),
  });

beforeAll(async () => {
  h = await makeApp({
    env: {
      ADMIN_USERS: `ops:${hashPassword(PASSWORD)}`,
      ADMIN_JWT_SECRET: 'admin-test-secret-0123456789',
    },
  });
  h.clock.t = NOW;
  // the test database keeps earlier runs: clear this file's far-future days
  await h.db.analyticsEvent.deleteMany({ where: { at: { gte: new Date(DAY0 - 60 * DAY) } } });
});
beforeEach(async () => {
  h.clock.t = NOW;
  admin = (await h.call('POST', '/admin/login', undefined, { name: 'ops', password: PASSWORD })).body.token;
});
afterAll(async () => {
  await h.db.analyticsEvent.deleteMany({ where: { at: { gte: new Date(DAY0 - 60 * DAY) } } });
  await h.close();
});

describe('admin insights auth', () => {
  it('needs an admin token', async () => {
    for (const url of ['/admin/errors', '/admin/funnel']) {
      const none = await h.call('GET', url);
      expect([none.status, none.body.error]).toEqual([401, 'admin_token_invalid']);
      const g = await h.guest();
      expect((await h.call('GET', url, g.token)).status).toBe(401);
      expect((await get(url + '?days=0')).status).toBe(400);
      expect((await get(url + '?days=91')).status).toBe(400);
    }
    expect((await get('/admin/errors?sort=name')).status).toBe(400);
  });
});

describe('client errors', () => {
  it('keeps an error report longer message and stack, other strings stay short', async () => {
    const g = await h.guest();
    const ok = await g.post('/analytics/batch', {
      events: [
        {
          name: 'error',
          at: h.clock.t,
          props: { where: 'window', msg: 'm'.repeat(400), stack: 's'.repeat(1500), ua: 'u'.repeat(150) },
        },
        { name: 'screen_view', at: h.clock.t, props: { msg: 'm'.repeat(400) } },
      ],
    });
    expect(ok.body).toEqual({ accepted: 2, dropped: 0 });
    const rows = await h.db.analyticsEvent.findMany({
      where: { playerId: g.playerId, name: { in: ['error', 'screen_view'] } },
      orderBy: { id: 'asc' },
    });
    const [err, view] = rows.map((r) => r.props as Record<string, string>);
    expect(err!.msg).toHaveLength(ANALYTICS.errorProps.msg);
    expect(err!.stack).toHaveLength(ANALYTICS.errorProps.stack);
    expect(err!.ua).toHaveLength(ANALYTICS.propMax);
    expect(view!.msg).toHaveLength(ANALYTICS.propMax);
    const tooLong = await g.post('/analytics/batch', {
      events: [{ name: 'error', at: h.clock.t, props: { stack: 's'.repeat(1501) } }],
    });
    expect(tooLong.status).toBe(400);
    await h.db.analyticsEvent.deleteMany({ where: { playerId: g.playerId } });
  });

  it('groups by place + message with counts, players, builds, platforms and the latest stack', async () => {
    const [p1, p2, p3] = [randomUUID(), randomUUID(), randomUUID()];
    const msg = "TypeError: Cannot read properties of undefined (reading 'x')";
    const e = (playerId: string | null, day: number, hour: number, props: Record<string, unknown>) => ({
      playerId,
      name: 'error',
      at: at(day, hour),
      props,
    });
    await seed([
      e(p1, 8, 1, { where: 'window', msg, stack: 'OLD', build: '1.0.0', platform: 'web' }),
      e(p2, 9, 1, { where: 'window', msg, stack: 'NEW', build: '1.0.1', platform: 'android' }),
      // the latest report has no stack (an older build): the sample is the latest one that has
      e(p2, 9, 5, { where: 'window', msg, build: '1.0.1', platform: 'android' }),
      // the same message elsewhere is another group
      e(p3, 10, 11, { where: 'promise', msg, stack: 'P', build: '1.0.1', platform: 'web' }),
      // a deleted account's report counts, its player does not
      e(null, 9, 2, { where: 'promise', msg: 'boom', build: '1.0.1', platform: 'ios' }),
      // older than 7 days, and older than 30
      e(p1, 2, 9, { where: 'loop', msg: 'old', stack: 'L', build: '0.9.0', platform: 'web' }),
      e(p1, 2, 10, { where: 'loop', msg: 'old', build: '0.9.0', platform: 'web' }),
      e(p1, -25, 10, { where: 'loop', msg: 'ancient', build: '0.8.0', platform: 'web' }),
      // not an error
      { playerId: p1, name: 'screen_view', at: at(10, 1), props: { where: 'window', msg } },
    ]);

    const r = (await get('/admin/errors')).body;
    expect(r).toMatchObject({ days: 7, sort: 'count', total: 5, players: 3, distinct: 3 });
    expect(r.from).toBe(new Date(NOW - 7 * DAY).toISOString());
    // most reports first, then the latest
    expect(r.groups.map((g: { where: string; msg: string }) => [g.where, g.msg])).toEqual([
      ['window', msg],
      ['promise', msg],
      ['promise', 'boom'],
    ]);
    expect(r.groups[0]).toEqual({
      where: 'window',
      msg,
      count: 3,
      players: 2,
      firstSeen: at(8, 1).toISOString(),
      lastSeen: at(9, 5).toISOString(),
      stack: 'NEW',
      builds: [
        { value: '1.0.1', count: 2 },
        { value: '1.0.0', count: 1 },
      ],
      platforms: [
        { value: 'android', count: 2 },
        { value: 'web', count: 1 },
      ],
    });
    expect(r.groups[2]).toMatchObject({
      count: 1,
      players: 0,
      stack: '',
      platforms: [{ value: 'ios', count: 1 }],
    });

    // newest first
    const last = (await get('/admin/errors?sort=last')).body;
    expect(last.groups.map((g: { msg: string; where: string }) => g.where + ':' + g.msg)).toEqual([
      'promise:' + msg,
      'window:' + msg,
      'promise:boom',
    ]);
    // a wider window; a limit keeps the totals
    const month = (await get('/admin/errors?days=30')).body;
    expect(month).toMatchObject({ total: 7, distinct: 4 });
    expect(month.groups.find((g: { msg: string }) => g.msg === 'old')).toMatchObject({
      count: 2,
      players: 1,
      stack: 'L',
      builds: [{ value: '0.9.0', count: 2 }],
    });
    const one = (await get('/admin/errors?limit=1')).body;
    expect(one.groups).toHaveLength(1);
    expect(one.distinct).toBe(3);
  });
});

describe('new-player funnel', () => {
  it('counts first sessions, tutorial steps reached and D1 / D7 return', async () => {
    const ids = Array.from({ length: 7 }, () => randomUUID());
    const [old, s1, s2, s3, s4, s5, s6] = ids as [string, string, string, string, string, string, string];
    const start = (playerId: string | null, day: number, hour = 9): Row => ({
      playerId,
      name: 'session_start',
      at: at(day, hour),
    });
    const step = (playerId: string, day: number, quest: unknown): Row => ({
      playerId,
      name: 'tutorial_step',
      at: at(day, 12),
      props: { quest },
    });
    await seed([
      // played before the 7-day window: not new in it (new in the 30-day one)
      start(old, 1),
      start(old, 5),
      step(old, 5, 1),
      // three new players on day 4: s1 and s3 come back the next day
      start(s1, 4, 10),
      start(s1, 4, 11),
      step(s1, 4, 1),
      step(s1, 4, 2),
      step(s1, 4, 3),
      step(s1, 4, 2),
      start(s1, 5, 8),
      start(s2, 4, 15),
      step(s2, 4, 1),
      step(s2, 4, 2),
      start(s2, 6),
      start(s3, 4, 1),
      start(s3, 5, 23),
      // s4 finishes the tutorial; its step 4 was lost on the way, and a malformed quest is skipped
      start(s4, 9),
      ...Array.from({ length: TUTORIAL_QUESTS }, (_, i) => i + 1)
        .filter((q) => q !== 4)
        .map((q) => step(s4, 9, q)),
      step(s4, 9, 'abc'),
      step(s4, 9, TUTORIAL_QUESTS + 5),
      // s5 starts today
      start(s5, 10),
      step(s5, 10, 1),
      // s6, 10 days before day 0: back a week later, not the next day
      start(s6, -10),
      start(s6, -3),
      // a deleted account's session
      start(null, 6),
    ]);

    const f = (await get('/admin/funnel')).body;
    expect(f).toMatchObject({
      days: 7,
      from: iso(4),
      to: iso(10),
      tutorialQuests: TUTORIAL_QUESTS,
      starters: 5,
    });
    expect(f.steps).toHaveLength(TUTORIAL_QUESTS);
    expect(f.steps.map((s: { players: number }) => s.players)).toEqual([4, 3, 2, 1, 1, 1, 1, 1, 1, 1]);
    expect(f.steps[0]).toEqual({ step: 1, players: 4, ofStarters: 0.8, drop: 0.2 });
    expect(f.steps[1]).toMatchObject({ ofStarters: 0.6, drop: 0.25 });
    expect(f.steps[2].drop).toBeCloseTo(1 / 3);
    expect(f.steps[3]).toMatchObject({ players: 1, ofStarters: 0.2, drop: 0.5 });
    expect(f.steps[4].drop).toBe(0);

    expect(f.daily.map((d: { day: string }) => d.day)).toEqual([10, 9, 8, 7, 6, 5, 4].map(iso));
    const day = (n: number) => f.daily.find((d: { day: string }) => d.day === iso(n));
    // today's and yesterday's next day has not passed yet
    expect(day(10)).toEqual({ day: iso(10), newPlayers: 1, d1Players: 0, d7Players: 0, d1: null, d7: null });
    expect(day(9)).toMatchObject({ newPlayers: 1, d1: null });
    expect(day(8)).toMatchObject({ newPlayers: 0, d1: null, d7: null });
    expect(day(4)).toMatchObject({ newPlayers: 3, d1Players: 2, d7: null });
    expect(day(4).d1).toBeCloseTo(2 / 3);
    expect(f.retention.d1).toBeCloseTo(2 / 3);
    expect(f.retention.d7).toBeNull();

    // 30 days: `old` and s6 are new too; D7 is known for the days a week back
    const m = (await get('/admin/funnel?days=30')).body;
    expect(m).toMatchObject({ starters: 7, from: iso(-19), to: iso(10) });
    expect(m.daily).toHaveLength(30);
    expect(m.steps[0].players).toBe(5);
    const mday = (n: number) => m.daily.find((d: { day: string }) => d.day === iso(n));
    expect(mday(-10)).toEqual({ day: iso(-10), newPlayers: 1, d1Players: 0, d7Players: 1, d1: 0, d7: 1 });
    expect(mday(1)).toMatchObject({ newPlayers: 1, d1: 0, d7: 0 });
    expect(m.retention.d1).toBeCloseTo(2 / 5);
    expect(m.retention.d7).toBeCloseTo(1 / 2);

    // a window with nobody new
    h.clock.t = DAY0 + 200 * DAY;
    admin = (await h.call('POST', '/admin/login', undefined, { name: 'ops', password: PASSWORD })).body.token;
    const empty = (await get('/admin/funnel?days=1')).body;
    expect(empty).toMatchObject({ starters: 0, retention: { d1: null, d7: null } });
    expect(empty.steps[0]).toEqual({ step: 1, players: 0, ofStarters: null, drop: null });
  });
});
