/**
 * Ice Wyrm, the weekly alliance boss: attacks per day, damage computed from the stored army (never
 * from the client), the damage cap at the HP left, the weekly ranking, idempotent attacks and phase
 * rewards mailed once per member, phase and week, and the weekly reset.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALLIANCE, pacingFor } from '@thawline/content';
import {
  armyBonus,
  bannerHero,
  bossPhaseHp,
  bossPhaseReward,
  bossPower,
  bossTotalHp,
  teamOf,
  weekEndAt,
  weekOf,
  type ArmyData,
} from '@thawline/shared';
import { makeApp, type Harness } from './support/harness';

let h: Harness;
beforeAll(async () => {
  h = await makeApp({
    timers: {
      async schedule() {},
      async close() {},
    },
  });
});
afterAll(async () => h.close());

type G = Awaited<ReturnType<Harness['guest']>>;
let keyN = 0;
const key = () => ({ 'idempotency-key': `boss-${Date.now()}-${++keyN}` });
const P = pacingFor('production');
const B = ALLIANCE.boss;
const DAY = 86_400_000;

const sync = async (g: G) => (await g.get('/me/sync')).body;
const audits = (g: G, reason: string) =>
  h.db.auditLog.findMany({ where: { playerId: g.playerId, reason }, orderBy: { id: 'asc' } });

let tagN = Math.floor(Math.random() * 36 ** 3);
const freshTag = () => {
  tagN = (tagN + 7919) % 36 ** 3;
  return tagN.toString(36).toUpperCase().padStart(3, 'Y');
};

async function create(g: G) {
  const tag = freshTag();
  const r = await g.post('/alliance/create', { tag, name: `Wyrm ${tag}` }, key());
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.result.alliance.id as string;
}
async function join(g: G, id: string) {
  const r = await g.post('/alliance/join', { id }, key());
  expect(r.status, JSON.stringify(r.body)).toBe(200);
}
async function giveHero(g: G, heroId: string, lvl: number, stars: number) {
  await h.db.hero.upsert({
    where: { playerId_heroId: { playerId: g.playerId, heroId } },
    create: { playerId: g.playerId, heroId, lvl, stars, shards: 0 },
    update: { lvl, stars },
  });
}
async function armUp(g: G, troops = 400) {
  await giveHero(g, 'bram', 10, 2);
  await giveHero(g, 'sera', 10, 2);
  await h.db.army.update({
    where: { playerId: g.playerId },
    data: { troops: { shield: [0, 0, troops], lance: [0, 0, troops], bow: [0, 0, troops] } },
  });
}
const attack = (g: G, k = key(), body: unknown = {}) => g.post('/alliance/boss/attack', body, k);
const setPool = (id: string, pool: Record<string, number>) =>
  h.db.alliance.update({ where: { id }, data: { boss: pool } });

/** The damage the shared rules give this player's stored army (before the ±5% roll). */
async function expectedBase(g: G, phase: number): Promise<number> {
  const s = await sync(g);
  const A = s.army as ArmyData;
  const team = teamOf(A);
  const bonus = armyBonus({ ...A, warcry: false }, team[0] ?? null, h.clock.t, { ironLv: 0 });
  return bossPower(A, team, bonus, phase).base;
}

describe('ice wyrm: access and attacks per day', () => {
  it('needs an alliance and an idempotency key; the sync shows the boss only to members', async () => {
    const a = await h.guest();
    expect((await sync(a)).alliance.boss).toBeNull();
    expect((await a.post('/alliance/boss/attack', {})).body.error).toBe('idempotency_required');
    expect((await attack(a)).body.error).toBe('not_in_alliance');
    const me = await a.get('/alliance/me');
    expect(me.body.boss).toBeNull();

    await create(a);
    const s = (await sync(a)).alliance.boss;
    expect(s).toMatchObject({
      lv: 1,
      dmg: 0,
      broken: 0,
      phase: 1,
      left: 3,
      max: B.attacksPerDay,
      mine: 0,
      hits: 0,
    });
    expect(s.total).toBe(bossTotalHp(1));
    expect(s.week).toBe(weekOf(h.clock.t));
    expect(s.endsAt).toBe(weekEndAt(weekOf(h.clock.t)));
  });

  it('three attacks a UTC day; the fourth is refused until the next day; each pays the attack reward', async () => {
    const a = await h.guest();
    await armUp(a);
    await create(a);
    const s0 = await sync(a);
    let last = s0;
    for (let i = 0; i < 3; i++) {
      const r = await attack(a);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.result.left).toBe(2 - i);
      expect(r.body.state.alliance.boss.left).toBe(2 - i);
      last = r.body.state;
    }
    expect(last.player.gems).toBe(s0.player.gems + 3 * B.attackReward.g);
    expect(last.inventory.tomes).toBe(s0.inventory.tomes + 3 * B.attackReward.t);
    expect(last.inventory.sp5).toBe(s0.inventory.sp5 + 3 * B.attackReward.s5);
    const r4 = await attack(a);
    expect(r4.body.error).toBe('boss_no_attacks');
    expect((await audits(a, 'boss.attack')).length).toBe(3);

    const t0 = h.clock.t;
    h.clock.t = Math.floor(t0 / DAY + 1) * DAY + 60_000;
    try {
      expect((await sync(a)).alliance.boss.left).toBe(3);
      expect((await attack(a)).body.result.left).toBe(2);
    } finally {
      h.clock.t = t0;
    }
  });
});

describe('ice wyrm: damage', () => {
  it('is computed on the server from the stored lineup; a damage number in the body is ignored', async () => {
    const a = await h.guest();
    await armUp(a);
    await create(a);
    const base = await expectedBase(a, 1);
    const r = await attack(a, key(), { dmg: 1e12 });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const dmg = r.body.result.dmg as number;
    expect(dmg).toBeGreaterThanOrEqual(Math.round(base * (1 - B.spread)));
    expect(dmg).toBeLessThanOrEqual(Math.round(base * (1 + B.spread)));
    expect(dmg).toBeLessThan(1e9);
    const [au] = await audits(a, 'boss.damage');
    expect(au!.delta).toMatchObject({ dmg, phase: 1, lv: 1 });

    // fewer troops, less damage
    const b = await h.guest();
    await armUp(b, 10);
    await join(b, r.body.state.alliance.id);
    const rb = await attack(b);
    expect(rb.body.result.dmg).toBeLessThan(dmg);
    expect(rb.body.result.before).toBe(dmg);
    expect(rb.body.result.after).toBe(dmg + rb.body.result.dmg);
  });

  it('is capped at the HP left; the killing blow ends the week; a dead boss refuses attacks', async () => {
    const a = await h.guest();
    await armUp(a);
    const id = await create(a);
    const week = weekOf(h.clock.t);
    await setPool(id, { week, lv: 1, dmg: bossTotalHp(1) - 5, hits: 10, paid: 4, prev: 0 });
    const r = await attack(a);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.result).toMatchObject({ dmg: 5, defeated: true, broke: [5], after: bossTotalHp(1) });
    expect(r.body.state.alliance.boss).toMatchObject({ broken: 5, dmg: bossTotalHp(1) });
    expect((await attack(a)).body.error).toBe('boss_defeated');
    // the refused attack was not spent
    expect((await sync(a)).alliance.boss.left).toBe(2);
  });
});

describe('ice wyrm: ranking, idempotency and phase rewards', () => {
  it('a retried attack replays the first result and spends nothing more', async () => {
    const a = await h.guest();
    await armUp(a);
    await create(a);
    const k = key();
    const r1 = await attack(a, k);
    const r2 = await attack(a, k);
    expect(r2.body.result).toEqual(r1.body.result);
    expect((await sync(a)).alliance.boss).toMatchObject({ left: 2, hits: 1, dmg: r1.body.result.dmg });
    expect((await audits(a, 'boss.attack')).length).toBe(1);
  });

  it('ranks this week’s members by damage on the ALLIANCE screen', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const c = await h.guest();
    await armUp(a, 50);
    await armUp(b, 600);
    const id = await create(a);
    await join(b, id);
    await join(c, id);
    const ra = await attack(a);
    const rb1 = await attack(b);
    const rb2 = await attack(b);
    const me = (await c.get('/alliance/me')).body.boss;
    expect(me.ranking.map((r: { id: string }) => r.id)).toEqual([b.playerId, a.playerId]);
    expect(me.ranking[0]).toMatchObject({
      dmg: rb1.body.result.dmg + rb2.body.result.dmg,
      hits: 2,
      best: Math.max(rb1.body.result.dmg, rb2.body.result.dmg),
    });
    expect(me.summary).toMatchObject({
      dmg: ra.body.result.dmg + rb1.body.result.dmg + rb2.body.result.dmg,
      mine: 0,
      left: 3,
    });
    const mb = (await b.get('/alliance/me')).body.boss.summary;
    expect(mb).toMatchObject({ mine: rb1.body.result.dmg + rb2.body.result.dmg, hits: 2, left: 1 });
  });

  it('breaking a phase mails its reward to every member once; claims are idempotent', async () => {
    const a = await h.guest();
    const b = await h.guest();
    await armUp(a);
    await armUp(b);
    const id = await create(a);
    await join(b, id);
    const week = weekOf(h.clock.t);
    const [p1] = bossPhaseHp(1) as [number];
    await setPool(id, { week, lv: 1, dmg: p1 - 1, hits: 0, paid: 0, prev: 0 });
    const r = await attack(a);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.result.broke).toEqual([1]);
    expect(r.body.state.mail.unread).toBeGreaterThan(0);
    // another attack in the same phase mails nothing more
    await attack(b);
    for (const g of [a, b]) {
      const mails = await h.db.mail.findMany({
        where: { playerId: g.playerId, dedupeKey: { startsWith: 'boss:' } },
      });
      expect(mails.map((m) => m.dedupeKey)).toEqual([`boss:${week}:1`]);
      expect(mails[0]).toMatchObject({ cat: 'alliance', title: 'mail.boss.title', body: 'mail.boss.body' });
      expect(mails[0]!.data).toMatchObject({ params: { phase: 1, lv: 1 } });
    }
    const want = bossPhaseReward(1, 1, bannerHero(h.clock.t, P.bannerRotationSec));
    const mail = await h.db.mail.findFirstOrThrow({
      where: { playerId: b.playerId, dedupeKey: `boss:${week}:1` },
    });
    expect(mail.attachments).toEqual(want);
    const chat = await h.db.chatMessage.findFirst({ where: { allianceId: id, key: 'ally.sys.bossPhase' } });
    expect(chat?.params).toMatchObject({ phase: 1 });

    const g0 = (await sync(b)).player.gems;
    const c1 = await b.post('/mail/claim', { id: mail.id }, key());
    expect(c1.status, JSON.stringify(c1.body)).toBe(200);
    expect(c1.body.state.player.gems).toBe(g0 + want.g!);
    expect((await b.post('/mail/claim', { id: mail.id }, key())).body.error).toBe('already_claimed');

    // the pool says phase 1 is paid; replaying the same damage cannot pay it again
    const pool = await h.db.alliance.findUniqueOrThrow({ where: { id } });
    expect(pool.boss).toMatchObject({ paid: 1, week });
    await setPool(id, { week, lv: 1, dmg: p1 - 1, hits: 0, paid: 0, prev: 0 });
    await attack(b);
    expect(await h.db.mail.count({ where: { playerId: b.playerId, dedupeKey: `boss:${week}:1` } })).toBe(1);
  });
});

describe('ice wyrm: weekly reset', () => {
  it('resets at the UTC week boundary: full HP, level up after a kill, ranking and damage start over', async () => {
    const a = await h.guest();
    await armUp(a);
    const id = await create(a);
    const t0 = h.clock.t;
    const week = weekOf(t0);
    await setPool(id, { week, lv: 1, dmg: bossTotalHp(1), hits: 30, paid: 5, prev: 0 });
    try {
      h.clock.t = weekEndAt(week) - 60_000;
      expect((await sync(a)).alliance.boss).toMatchObject({ week, broken: 5 });
      h.clock.t = weekEndAt(week) + 60_000;
      const s = (await sync(a)).alliance.boss;
      expect(s).toMatchObject({
        week: week + 1,
        lv: 2,
        dmg: 0,
        broken: 0,
        phase: 1,
        prev: 5,
        mine: 0,
        left: 3,
      });
      expect(s.total).toBe(bossTotalHp(2));
      const r = await attack(a);
      expect(r.body.result).toMatchObject({ week: week + 1, lv: 2, before: 0 });
      const pool = await h.db.alliance.findUniqueOrThrow({ where: { id } });
      expect(pool.boss).toMatchObject({ week: week + 1, lv: 2, hits: 1, paid: 0, prev: 5 });
      const board = (await a.get('/alliance/me')).body.boss;
      expect(board.ranking).toHaveLength(1);
      expect(board.ranking[0].dmg).toBe(r.body.result.dmg);
    } finally {
      h.clock.t = t0;
    }
  });

  it('switching alliances keeps today’s attacks spent and starts the damage over', async () => {
    const a = await h.guest();
    const b = await h.guest();
    await armUp(a);
    await create(a);
    const other = await create(b);
    await attack(a);
    await attack(a);
    expect((await a.post('/alliance/leave', {}, key())).status).toBe(200);
    await join(a, other);
    const s = (await sync(a)).alliance.boss;
    expect(s).toMatchObject({ left: 1, mine: 0, hits: 0 });
    expect((await attack(a)).body.result.left).toBe(0);
    expect((await attack(a)).body.error).toBe('boss_no_attacks');
  });
});
