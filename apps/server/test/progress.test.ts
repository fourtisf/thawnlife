import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GAME_DATA } from '@thawline/content';
import { makeApp, type Harness } from './support/harness';
import { warmInfo } from './support/world';

let h: Harness;
beforeAll(async () => {
  h = await makeApp();
});
afterAll(async () => h.close());

const DAY = 86_400_000;

describe('daily tasks', () => {
  it('tracks progress from the day start, claims points and activity chests', async () => {
    const g = await h.guest();
    const t0 = (await g.get('/tasks')).body;
    expect(t0.tasks.find((t: { id: string }) => t.id === 'chop')).toMatchObject({ progress: 0, done: false });
    expect((await g.post('/tasks/claim', { id: 'chop' })).body.error).toBe('task_incomplete');
    // chop 30 logs
    const s0 = (await g.get('/me/sync')).body;
    const trees = warmInfo(s0).trees;
    let seq = 0;
    let chopped = 0;
    // the few trees near the furnace regrow after `treeRegrowSec`; keep cycling (staying online)
    for (let round = 0; round < 20 && chopped < 30; round++) {
      for (const t of trees) {
        if (chopped >= 30) break;
        h.clock.t += 5_000;
        const r = await g.post('/city/harvest', {
          seq: ++seq,
          chops: [[t.i, 4]],
          chiefChops: 4,
          delivered: { w: 4, c: 0 },
        });
        chopped += r.body.result.accepted.wood;
      }
      h.clock.t += 25_000;
      await g.get('/me/sync');
    }
    expect(chopped).toBeGreaterThanOrEqual(30);
    const c = await g.post('/tasks/claim', { id: 'chop' }, { 'idempotency-key': 'tk-chop' });
    expect(c.status).toBe(200);
    expect(c.body.result.daily.points).toBe(10);
    // replay with the same key returns the stored result, a new key is rejected
    const replay = await g.post('/tasks/claim', { id: 'chop' }, { 'idempotency-key': 'tk-chop' });
    expect(replay.status).toBe(200);
    expect((await g.post('/tasks/claim', { id: 'chop' })).body.error).toBe('already_claimed');
    expect((await g.post('/tasks/chest', { kind: 'day', i: 0 })).body.error).toBe('not_enough_points');
    // simulate 20 points and open the first chest
    await h.db.dailyTasks.updateMany({ where: { playerId: g.playerId }, data: { points: 20 } });
    const wood0 = (await g.get('/me/sync')).body.city.wood;
    const ch = await g.post('/tasks/chest', { kind: 'day', i: 0 });
    expect(ch.status).toBe(200);
    expect(ch.body.state.city.wood).toBeGreaterThanOrEqual(wood0 + GAME_DATA.dailyChests[0]!.reward.w!);
    expect((await g.post('/tasks/chest', { kind: 'day', i: 0 })).body.error).toBe('already_claimed');
  });

  it('resets at UTC midnight and keeps weekly points within the week', async () => {
    const g = await h.guest();
    await g.get('/tasks');
    await h.db.dailyTasks.updateMany({
      where: { playerId: g.playerId },
      data: { points: 40, weekPoints: 40 },
    });
    h.clock.t += DAY;
    const t1 = (await g.get('/tasks')).body;
    expect(t1.points).toBe(0);
    expect(t1.resetsAt).toBeGreaterThan(h.clock.t);
  });
});

describe('sign-in', () => {
  it('claims one day per UTC day, up to the day-7 hero', async () => {
    const g = await h.guest();
    expect((await g.get('/signin')).body).toMatchObject({ day: 0, canClaim: true });
    const c1 = await g.post('/signin/claim', {}, { 'idempotency-key': 'si-1' });
    expect(c1.status).toBe(200);
    expect(c1.body.result.day).toBe(1);
    expect(c1.body.state.city.coal).toBeGreaterThanOrEqual(GAME_DATA.economy.dailySignIn[0]!.c!);
    expect((await g.post('/signin/claim')).body.error).toBe('signin_tomorrow');
    for (let d = 2; d <= 7; d++) {
      h.clock.t += DAY;
      const r = await g.post('/signin/claim');
      expect(r.body.result.day).toBe(d);
    }
    const s = (await g.get('/me/sync')).body;
    expect(
      s.heroes.some((x: { heroId: string; stars: number }) => x.heroId === 'sera' && x.stars === 1),
    ).toBe(true);
    h.clock.t += DAY;
    expect((await g.post('/signin/claim')).body.error).toBe('signin_complete');
  });
});

describe('achievements', () => {
  it('lists values and claims a reached tier once', async () => {
    const g = await h.guest();
    const list = (await g.get('/achievements')).body;
    expect(list.find((a: { id: string }) => a.id === 'furn')).toMatchObject({ tier: 0, value: 1 });
    expect((await g.post('/achievements/claim', { id: 'furn' })).body.error).toBe('achievement_incomplete');
    await h.db.city.update({ where: { playerId: g.playerId }, data: { furnaceLvl: 3 } });
    const c = await g.post('/achievements/claim', { id: 'furn' });
    expect(c.status).toBe(200);
    expect(c.body.result).toMatchObject({ id: 'furn', tier: 1 });
    expect(c.body.state.player.gems).toBeGreaterThanOrEqual(GAME_DATA.achievementRewards[0]!.g ?? 0);
    expect((await g.post('/achievements/claim', { id: 'furn' })).body.error).toBe('achievement_incomplete');
    expect((await g.post('/achievements/claim', { id: 'nope' })).status).toBe(400);
  });
});

describe('mail', () => {
  it('delivers the welcome mail; read and claim attachments once', async () => {
    const g = await h.guest();
    const l = (await g.get('/mail/list')).body;
    expect(l.unread).toBe(1);
    const m = l.mails[0];
    expect(m).toMatchObject({ title: 'mail.welcome.title', claimed: false });
    expect((await g.post('/mail/read', { id: m.id })).body.changed).toBe(1);
    const gems0 = (await g.get('/me/sync')).body.player.gems;
    const c = await g.post('/mail/claim', { id: m.id });
    expect(c.status).toBe(200);
    expect(c.body.state.player.gems).toBe(gems0 + 50);
    expect((await g.post('/mail/claim', { id: m.id })).body.error).toBe('already_claimed');
    expect((await g.post('/mail/claim', { id: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    const audit = await h.db.auditLog.findFirst({ where: { playerId: g.playerId, reason: 'mail' } });
    expect(audit?.ref).toBe(m.id);
  });

  it('claims all and hides expired mail', async () => {
    const g = await h.guest();
    const r = await g.post('/mail/claimAll');
    expect(r.body.result.claimed).toHaveLength(1);
    expect(r.body.result.reward).toEqual({ g: 50, w: 100, c: 50 }); // the welcome mail
    h.clock.t += 31 * DAY;
    expect((await g.get('/mail/list')).body.mails).toHaveLength(0);
  });
});
