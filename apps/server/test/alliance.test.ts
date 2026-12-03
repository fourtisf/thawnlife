/**
 * M5 API: alliances (create, join, ranks, kick, leave, disband), chat over REST and the socket,
 * help requests cutting a real build, HELP ALL, gifts, tech donations, the shop, Titan rallies with
 * two members (timeline, shared result, kill and level-up, cancel, leave) and the Frost Colossus.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALLIANCE, CITY, pacingFor } from '@thawline/content';
import { bannerHero, colossusReward, helpCutMs, titanMaxHp } from '@thawline/shared';
import type { TimerJob } from '../src/jobs/timers';
import { makeApp, type Harness } from './support/harness';

let h: Harness;
const jobs: TimerJob[] = [];
beforeAll(async () => {
  h = await makeApp({
    timers: {
      async schedule(j) {
        jobs.push(j);
      },
      async close() {},
    },
  });
});
afterAll(async () => h.close());

type G = Awaited<ReturnType<Harness['guest']>>;
let keyN = 0;
const key = () => ({ 'idempotency-key': `al-${Date.now()}-${++keyN}` });
const P = pacingFor('production');

const sync = async (g: G) => (await g.get('/me/sync')).body;
const audits = (g: G, reason: string) =>
  h.db.auditLog.findMany({ where: { playerId: g.playerId, reason }, orderBy: { id: 'asc' } });

/** A fresh three-letter tag (alliances persist across test runs on the test database). */
let tagN = Math.floor(Math.random() * 36 ** 3);
const freshTag = () => {
  tagN = (tagN + 7919) % 36 ** 3;
  return tagN.toString(36).toUpperCase().padStart(3, 'Z');
};

async function create(g: G, name?: string) {
  const tag = freshTag();
  const r = await g.post('/alliance/create', { tag, name: name ?? `Frost ${tag}` }, key());
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return { tag, id: r.body.result.alliance.id as string, r };
}

async function join(g: G, id: string) {
  const r = await g.post('/alliance/join', { id }, key());
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r;
}

async function strongArmy(g: G) {
  await h.db.army.update({
    where: { playerId: g.playerId },
    data: { troops: { shield: [300, 0, 0, 400], lance: [300, 0, 0, 400], bow: [300, 0, 0, 400] } },
  });
}

async function titanOf(g: G) {
  const w = (await sync(g)).world;
  const r = 1400;
  const v = await g.get(`/world/view?x=${w.home.x - r}&y=${w.home.y - r}&w=${2 * r}&h=${2 * r}`);
  const t = (v.body.objs as { id: string; k: string; x: number; y: number; hp: number; lv: number }[])
    .filter((o) => o.k === 'titan')
    .sort(
      (a, b) => Math.hypot(a.x - w.home.x, a.y - w.home.y) - Math.hypot(b.x - w.home.x, b.y - w.home.y),
    )[0];
  expect(t).toBeTruthy();
  return t!;
}

describe('membership', () => {
  it('creates an alliance (first membership pays gems once) and refuses bad or taken names', async () => {
    const a = await h.guest();
    const gems0 = (await sync(a)).player.gems;
    expect((await a.post('/alliance/create', { tag: 'ABC', name: 'No Key' })).body.error).toBe(
      'idempotency_required',
    );
    expect((await a.post('/alliance/create', { tag: 'a!', name: 'Bad Tag' }, key())).body.error).toBe(
      'bad_tag',
    );
    expect((await a.post('/alliance/create', { tag: 'ABD', name: 'x' }, key())).body.error).toBe(
      'bad_alliance_name',
    );
    const { tag, id, r } = await create(a);
    expect(r.body.result.gems).toBe(ALLIANCE.joinGems);
    expect(r.body.result.alliance).toMatchObject({
      id,
      tag,
      members: 1,
      max: 50,
      leaderId: a.playerId,
      lvl: 1,
    });
    expect(r.body.state.player.gems).toBe(gems0 + ALLIANCE.joinGems);
    expect(r.body.state.alliance).toMatchObject({ id, tag, rank: 5, joinedOnce: true });
    expect(r.body.state.alliance.tech).toEqual({ hearth: 0, iron: 0, roads: 0, aid: 0 });
    expect((await audits(a, 'alliance.firstJoin')).length).toBe(1);

    expect((await a.post('/alliance/create', { tag: freshTag(), name: 'Second' }, key())).body.error).toBe(
      'already_in_alliance',
    );
    const b = await h.guest();
    expect((await b.post('/alliance/create', { tag, name: 'Other Name' }, key())).body.error).toBe(
      'tag_taken',
    );
    expect(
      (await b.post('/alliance/create', { tag: freshTag(), name: `frost ${tag}`.toUpperCase() }, key())).body
        .error,
    ).toBe('name_taken');
  });

  it('lists alliances of the state, joins, sets ranks, kicks, hands over and disbands', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const c = await h.guest();
    const { tag, id } = await create(a);
    const list = (await b.get(`/alliance/list?q=${tag.toLowerCase()}`)).body.alliances;
    expect(list.map((x: { id: string }) => x.id)).toContain(id);

    const jb = await join(b, id);
    expect(jb.body.result.gems).toBe(ALLIANCE.joinGems);
    expect(jb.body.result.alliance.members).toBe(2);
    expect((await b.post('/alliance/join', { id }, key())).body.error).toBe('already_in_alliance');
    await join(c, id);

    // members can't kick; the leader promotes, an officer kicks lower ranks only
    expect((await b.post('/alliance/kick', { playerId: c.playerId })).body.error).toBe('not_allowed');
    expect((await b.post('/alliance/rank', { playerId: c.playerId, rank: 4 })).body.error).toBe(
      'not_allowed',
    );
    const pr = await a.post('/alliance/rank', { playerId: b.playerId, rank: 4 });
    expect(pr.status).toBe(200);
    expect(pr.body.result.members.find((m: { id: string }) => m.id === b.playerId).rank).toBe(4);
    expect((await b.post('/alliance/kick', { playerId: a.playerId })).body.error).toBe('not_allowed');
    const k = await b.post('/alliance/kick', { playerId: c.playerId });
    expect(k.status).toBe(200);
    expect(k.body.result.members.map((m: { id: string }) => m.id)).not.toContain(c.playerId);
    expect((await c.get('/alliance/me')).body.alliance).toBeNull();
    expect((await sync(c)).alliance.id).toBeNull();

    // rank 5 hands over the leadership
    const lead = await a.post('/alliance/rank', { playerId: b.playerId, rank: 5 });
    expect(lead.body.result.alliance.leaderId).toBe(b.playerId);
    expect(lead.body.state.alliance.rank).toBe(4);

    // the leader leaving hands R5 to the strongest member; the last one out disbands
    await h.db.city.update({ where: { playerId: a.playerId }, data: { power: 9999 } });
    const lb = await b.post('/alliance/leave');
    expect(lb.body.result).toEqual({ alliance: null });
    const me = (await a.get('/alliance/me')).body;
    expect(me.alliance).toMatchObject({ leaderId: a.playerId, members: 1 });
    expect(me.members[0]).toMatchObject({ id: a.playerId, rank: 5 });
    const la = await a.post('/alliance/leave');
    expect(la.body.result).toEqual({ alliance: null, disbanded: true });
    expect(await h.db.alliance.findUnique({ where: { id } })).toBeNull();
    expect((await a.post('/alliance/leave')).body.error).toBe('not_in_alliance');

    // joining again pays nothing
    const { id: id2 } = await create(c);
    expect((await join(b, id2)).body.result.gems).toBeUndefined();
  });

  it('refuses full alliances and alliances of another state', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const { id } = await create(a);
    await h.db.alliance.update({ where: { id }, data: { members: 50 } });
    expect((await b.post('/alliance/join', { id }, key())).body.error).toBe('alliance_full');
    await h.db.alliance.update({ where: { id }, data: { members: 1, stateId: 999 } });
    expect((await b.post('/alliance/join', { id }, key())).body.error).toBe('wrong_state');
    expect((await b.post('/alliance/join', { id: crypto.randomUUID() }, key())).body.error).toBe(
      'alliance_gone',
    );
  });
});

describe('chat', () => {
  it('pages system and member lines and rate-limits senders', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const { id } = await create(a);
    await join(b, id);
    expect((await b.post('/alliance/chat', { text: '   ' })).body.error).toBe('chat_empty');
    for (let i = 0; i < ALLIANCE.chat.burst; i++)
      expect((await b.post('/alliance/chat', { text: `hello ${i}\u200b` })).status).toBe(200);
    expect((await b.post('/alliance/chat', { text: 'one more' })).body.error).toBe('chat_rate');
    await h.advance(ALLIANCE.chat.windowSec * 1000 + 1000);
    const sent = await b.post('/alliance/chat', { text: 'x'.repeat(300) });
    expect(sent.body.message.text.length).toBe(ALLIANCE.chat.maxLen);
    const page = (await a.get('/alliance/chat')).body;
    const keys = page.messages.map((m: { key: string | null }) => m.key);
    expect(keys.slice(0, 2)).toEqual(['ally.sys.created', 'ally.sys.joined']);
    const mine = page.messages.filter((m: { from: { id: string } | null }) => m.from?.id === b.playerId);
    expect(mine.length).toBe(ALLIANCE.chat.burst + 1);
    expect(mine[0]).toMatchObject({ text: 'hello 0', from: { rank: 1 } });
    const older = (await a.get(`/alliance/chat?before=${page.messages[2].id}`)).body;
    expect(older.messages.length).toBe(2);
    expect((await (await h.guest()).get('/alliance/chat')).body.error).toBe('not_in_alliance');
  });

  it('takes lines over the socket and pushes them to every member', async () => {
    await h.app.listen({ port: 0, host: '127.0.0.1' });
    const port = (h.app.server.address() as { port: number }).port;
    const a = await h.guest();
    const b = await h.guest();
    const { id } = await create(a);
    await join(b, id);
    const open = async (g: G) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${g.token}`);
      const msgs: { type: string; message?: { text: string }; code?: string }[] = [];
      ws.addEventListener('message', (e) => msgs.push(JSON.parse(String(e.data))));
      await new Promise<void>((res) => ws.addEventListener('open', () => res()));
      await expect.poll(() => msgs.some((m) => m.type === 'hello')).toBe(true);
      return { ws, msgs };
    };
    const sa = await open(a);
    const sb = await open(b);
    sb.ws.send(JSON.stringify({ type: 'chat', text: 'rally at dawn' }));
    for (const s of [sa, sb])
      await expect
        .poll(() => s.msgs.find((m) => m.type === 'alliance.chat')?.message?.text)
        .toBe('rally at dawn');
    const loner = await open(await h.guest());
    loner.ws.send(JSON.stringify({ type: 'chat', text: 'anyone?' }));
    await expect.poll(() => loner.msgs.find((m) => m.type === 'error')?.code).toBe('not_in_alliance');
    for (const s of [sa, sb, loner]) s.ws.close();
  });
});

describe('helps and gifts', () => {
  it('asks for help when a build starts; HELP ALL cuts the timer on the owner’s next tick', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const { id } = await create(a);
    await join(b, id);
    await h.db.city.update({
      where: { playerId: a.playerId },
      data: { wood: 10_000_000, coal: 10_000_000, meat: 10_000_000, furnaceLvl: 8 },
    });
    await h.db.building.updateMany({ where: { cityId: a.playerId, slot: 'furnace' }, data: { lvl: 8 } });
    const coins0 = (await sync(a)).inventory.allianceCoins;
    const st = await a.post('/build/start', { slot: 'furnace' });
    expect(st.status).toBe(200);
    const endsAt = st.body.result.endsAt as number;
    const total = endsAt - h.clock.t;
    expect(st.body.state.alliance.myHelps).toBe(1);
    expect(st.body.state.inventory.allianceCoins).toBe(coins0 + ALLIANCE.coins.helpRequest);

    const sb = await sync(b);
    expect(sb.alliance.helpable).toBe(1);
    const helps = (await b.get('/alliance/me')).body.helps;
    expect(helps[0]).toMatchObject({ playerId: a.playerId, kind: 'b', ref: 'furnace', lvl: 9, helps: 0 });
    const gems0 = sb.player.gems;
    const r = await b.post('/alliance/help', {}, key());
    expect(r.body.result).toEqual({ helped: 1, gems: 1, coins: ALLIANCE.coins.helpAll });
    expect(r.body.state.player.gems).toBe(gems0 + 1);
    expect(r.body.state.alliance.helpable).toBe(0);
    expect((await b.post('/alliance/help', {}, key())).body.error).toBe('help_cooldown');
    await h.advance(ALLIANCE.help.cooldownSec * 1000);
    expect((await b.post('/alliance/help', {}, key())).body.error).toBe('nothing_to_help');
    expect(jobs.some((j) => j.playerId === a.playerId && j.ref === 'help')).toBe(true);

    const s = await sync(a);
    const f = s.buildings.find((x: { slot: string }) => x.slot === 'furnace');
    expect(f.buildEndsAt).toBe(endsAt - Math.round(helpCutMs(total, 0)));
    expect((await audits(b, 'alliance.help')).length).toBe(1);
  });

  it('opens gifts once with a server roll (idempotent replay)', async () => {
    const a = await h.guest();
    await h.db.allianceGift.createMany({
      data: [0, 1].map(() => ({
        playerId: a.playerId,
        fromName: 'Tester',
        source: 'titan',
        createdAt: new Date(h.clock.t),
        expiresAt: new Date(h.clock.t + 3600_000),
      })),
    });
    expect((await sync(a)).alliance.gifts).toBe(2);
    const k = key();
    const r = await a.post('/alliance/gifts/claim', {}, k);
    expect(r.body.result.n).toBe(2);
    const g = r.body.result.reward.g as number;
    expect(g).toBeGreaterThanOrEqual(2 * ALLIANCE.gifts.gems[0]);
    expect(g).toBeLessThanOrEqual(2 * ALLIANCE.gifts.gems[1]);
    expect(r.body.state.alliance.gifts).toBe(0);
    const again = await a.post('/alliance/gifts/claim', {}, k);
    expect(again.body.result).toEqual(r.body.result);
    expect(again.body.state.player.gems).toBe(r.body.state.player.gems);
    expect((await a.post('/alliance/gifts/claim', {}, key())).body.error).toBe('no_gifts');
    expect((await audits(a, 'alliance.gifts')).length).toBe(1);
  });
});

describe('tech and shop', () => {
  it('donates wood for progress and coins; a level-up reaches every member', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const { id } = await create(a);
    await join(b, id);
    await h.db.city.update({ where: { playerId: a.playerId }, data: { wood: 50_000 } });
    const r = await a.post('/alliance/donate', { tech: 'hearth' }, key());
    expect(r.status).toBe(200);
    expect(r.body.result).toMatchObject({ tech: 'hearth', wood: 300, coins: 15, levelUp: null });
    expect(r.body.result.techs.find((t: { id: string }) => t.id === 'hearth')).toMatchObject({
      lv: 0,
      prog: 12,
      need: 100,
    });
    expect(r.body.state.city.wood).toBe(50_000 - 300);
    expect(r.body.state.alliance.don).toBe(ALLIANCE.donate.max - 1);
    await h.db.allianceTech.update({
      where: { allianceId_techId: { allianceId: id, techId: 'hearth' } },
      data: { prog: 90 },
    });
    const up = await a.post('/alliance/donate', { tech: 'hearth' }, key());
    expect(up.body.result.levelUp).toBe(1);
    expect(up.body.state.alliance.tech.hearth).toBe(1);
    expect((await sync(b)).alliance.tech.hearth).toBe(1);
    const chat = (await b.get('/alliance/chat')).body.messages;
    expect(chat.at(-1)).toMatchObject({ key: 'ally.sys.tech', params: { tech: 'hearth', lv: 1 } });

    expect((await a.post('/alliance/donate', { tech: 'nope' }, key())).body.error).toBe('bad_tech');
    await h.db.allianceTech.update({
      where: { allianceId_techId: { allianceId: id, techId: 'iron' } },
      data: { lvl: 5 },
    });
    expect((await a.post('/alliance/donate', { tech: 'iron' }, key())).body.error).toBe('tech_max');
    await h.db.city.update({ where: { playerId: b.playerId }, data: { wood: 10 } });
    expect((await b.post('/alliance/donate', { tech: 'aid' }, key())).body.error).toBe('not_enough_wood');
    const c = await h.db.city.findUniqueOrThrow({ where: { playerId: a.playerId } });
    await h.db.city.update({
      where: { playerId: a.playerId },
      data: { social: { ...(c.social as object), don: 0, donAt: h.clock.t } },
    });
    expect((await a.post('/alliance/donate', { tech: 'aid' }, key())).body.error).toBe('no_donations');
    await h.advance(ALLIANCE.donate.regenSec * 1000);
    expect((await a.post('/alliance/donate', { tech: 'aid' }, key())).status).toBe(200);
  });

  it('sells shop items and the Peace Shield for alliance coins', async () => {
    const a = await h.guest();
    await h.db.city.update({
      where: { playerId: a.playerId },
      data: { allianceCoins: 400, shieldUntil: new Date(h.clock.t - 1000) },
    });
    const s0 = await sync(a);
    const r = await a.post('/alliance/shop', { id: 's5' }, key());
    expect(r.body.result).toMatchObject({ id: 's5', reward: { s5: 3 }, shieldUntil: null });
    expect(r.body.state.inventory.sp5).toBe(s0.inventory.sp5 + 3);
    expect(r.body.state.inventory.allianceCoins).toBe(340);
    const sh = await a.post('/alliance/shop', { id: 'sh' }, key());
    expect(sh.body.result.shieldUntil).toBe(h.clock.t + 2 * 3600_000);
    expect((await a.post('/alliance/shop', { id: 'sh' }, key())).body.error).toBe('not_enough_coins');
    expect((await a.post('/alliance/shop', { id: 'zz' }, key())).body.error).toBe('bad_item');
    expect((await audits(a, 'alliance.shop')).length).toBe(2);
  });
});

describe('titan rally', () => {
  it('two members rally the titan: shared timeline, one battle, losses, reports and rewards', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const { id } = await create(a);
    await join(b, id);
    await strongArmy(a);
    await strongArmy(b);
    const t = await titanOf(a);
    expect(t.lv).toBeGreaterThanOrEqual(1);

    const n = { shield: 50, lance: 50, bow: 50 };
    expect((await a.post('/rally/start', { tid: t.id, n })).body.error).toBe('idempotency_required');
    const st = await a.post('/rally/start', { tid: t.id, n }, key());
    expect(st.status, JSON.stringify(st.body)).toBe(200);
    const rally = st.body.result.rally;
    expect(rally).toMatchObject({ leaderId: a.playerId, tid: t.id, status: 'gather', titanLv: t.lv });
    expect(rally.gatherEndsAt - h.clock.t).toBe(P.rallyGatherSec * 1000);
    expect(st.body.result.march).toMatchObject({
      k: 'rally',
      st: 'rally',
      rid: rally.id,
      tg: rally.gatherEndsAt,
    });
    expect((await a.post('/rally/start', { tid: t.id, n }, key())).body.error).toBe('rally_exists');
    expect((await b.post('/rally/start', { tid: t.id, n }, key())).body.error).toBe('rally_exists');
    expect((await a.post('/rally/join', { id: rally.id, n }, key())).body.error).toBe('already_in_rally');

    const jb = await b.post('/rally/join', { id: rally.id, n }, key());
    expect(jb.status, JSON.stringify(jb.body)).toBe(200);
    expect(jb.body.result.rally.members.map((m: { id: string }) => m.id)).toEqual([a.playerId, b.playerId]);
    expect(jb.body.result.march.ta).toBe(rally.arriveAt);
    const me = (await b.get('/alliance/me')).body;
    expect(me.rallies[0]).toMatchObject({ id: rally.id, status: 'gather' });
    const chat = (await b.get('/alliance/chat')).body.messages;
    expect(chat.find((m: { key: string }) => m.key === 'ally.sys.rally').params).toMatchObject({
      id: rally.id,
    });

    // recall is refused once the gather is over
    h.clock.t = rally.gatherEndsAt + 1;
    const out = (await sync(a)).world.marches[0];
    expect(out.st).toBe('out');
    expect((await a.post('/march/recall', { id: out.id })).body.error).toBe('rally_marching');
    expect((await b.post('/rally/join', { id: rally.id, n }, key())).body.error).toBe('rally_closed');

    // arrival: the first member's tick resolves the battle; the other applies the same result
    h.clock.t = rally.arriveAt;
    const sa = await sync(a);
    const row = await h.db.rally.findUniqueOrThrow({ where: { id: rally.id } });
    expect(row.status).toBe('done');
    const res = row.result as { dmg: number; tier: number; lossA: number; kill: boolean; members: number };
    expect(res.members).toBe(2);
    expect(res.dmg).toBeGreaterThan(0);
    const ma = sa.world.marches[0];
    expect(ma.st).toBe('back');
    const sb = await sync(b);
    expect(sb.world.marches[0].st).toBe('back');
    const reps = await h.db.mail.findMany({
      where: { playerId: { in: [a.playerId, b.playerId] }, cat: 'report' },
    });
    expect(reps.length).toBe(2);
    expect(reps.every((m) => m.title === 'mail.report.rally.title')).toBe(true);
    const obj = await h.db.worldObject.findFirstOrThrow({ where: { id: t.id } });
    expect(obj.hp).toBe(Math.max(0, (t.hp ?? titanMaxHp(t.lv)) - res.dmg) || titanMaxHp(t.lv + 1));
    expect(jobs.some((j) => j.playerId === b.playerId && j.ref.startsWith('m:'))).toBe(true);

    // home with the tier reward (alliance coins included)
    const coins0 = sa.inventory.allianceCoins;
    h.clock.t = ma.tb + 1;
    const home = await sync(a);
    expect(home.world.marches.length).toBe(0);
    expect(home.inventory.allianceCoins).toBe(coins0 + ALLIANCE.coins.rally);
    expect(home.stats.st2.rallies).toBe(1);
    expect(home.alliance.rallies.today).toBe(1);
  });

  it('a kill levels the titan up and sends every member a gift', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const { id } = await create(a);
    await join(b, id);
    await strongArmy(a);
    const t = await titanOf(a);
    const st = await a.post('/rally/start', { tid: t.id, n: { shield: 50, lance: 50, bow: 50 } }, key());
    expect(st.status, JSON.stringify(st.body)).toBe(200);
    await h.db.worldObject.updateMany({ where: { id: t.id }, data: { hp: 1 } });
    h.clock.t = st.body.result.rally.arriveAt;
    await sync(a);
    const obj = await h.db.worldObject.findFirstOrThrow({ where: { id: t.id } });
    expect(obj.lv).toBe(t.lv + 1);
    expect(obj.hp).toBe(titanMaxHp(t.lv + 1));
    expect((await sync(b)).alliance.gifts).toBe(1);
    expect((await sync(a)).alliance.gifts).toBe(1);
    const chat = (await b.get('/alliance/chat')).body.messages.map((m: { key: string }) => m.key);
    expect(chat).toContain('ally.sys.titanDown');
  });

  it('members leave while gathering; the leader’s recall cancels for everyone; limits apply', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const { id } = await create(a);
    await join(b, id);
    await strongArmy(a);
    await strongArmy(b);
    const t = await titanOf(a);
    const n = { shield: 10, lance: 10, bow: 10 };
    const troops0 = (await sync(b)).army.troops;

    const r1 = (await a.post('/rally/start', { tid: t.id, n }, key())).body.result;
    const jb = (await b.post('/rally/join', { id: r1.rally.id, n }, key())).body.result;
    const lv = await b.post('/march/recall', { id: jb.march.id });
    expect(lv.status).toBe(200);
    expect(lv.body.state.world.marches.length).toBe(0);
    expect(lv.body.state.army.troops).toEqual(troops0);
    expect((await h.db.rally.findUniqueOrThrow({ where: { id: r1.rally.id } })).members).toHaveLength(1);

    const jb2 = (await b.post('/rally/join', { id: r1.rally.id, n }, key())).body.result;
    const cancel = await a.post('/march/recall', { id: r1.march.id });
    expect(cancel.body.state.world.marches.length).toBe(0);
    expect((await h.db.rally.findUniqueOrThrow({ where: { id: r1.rally.id } })).status).toBe('cancelled');
    const sb = await sync(b);
    expect(sb.world.marches.find((m: { id: string }) => m.id === jb2.march.id)).toBeUndefined();
    expect(sb.army.troops).toEqual(troops0);

    // a gather that is over refuses joins; the production limit is per player per day
    const r2 = (await a.post('/rally/start', { tid: t.id, n }, key())).body.result;
    h.clock.t = r2.rally.gatherEndsAt;
    expect((await b.post('/rally/join', { id: r2.rally.id, n }, key())).body.error).toBe('rally_closed');
    const c = await h.db.city.findUniqueOrThrow({ where: { playerId: b.playerId } });
    const day = new Date(h.clock.t).toISOString().slice(0, 10);
    await h.db.city.update({
      where: { playerId: b.playerId },
      data: { social: { ...(c.social as object), rallyDay: day, rallyN: P.titanRalliesPerDay! } },
    });
    expect((await b.post('/rally/start', { tid: t.id, n }, key())).body.error).toBe('rally_limit');
    expect((await (await h.guest()).post('/rally/start', { tid: t.id, n }, key())).body.error).toBe(
      'not_in_alliance',
    );
  });
});

describe('frost colossus', () => {
  it('arms at the quest, checks the window, caps the damage and pays the tier once', async () => {
    const a = await h.guest();
    expect((await sync(a)).alliance.colossus.at).toBeNull();
    await h.db.questProgress.update({
      where: { cityId: a.playerId },
      data: { idx: CITY.colossus.startQuest },
    });
    const s = await sync(a);
    const col = s.alliance.colossus;
    expect(col).toMatchObject({ n: 0, best: 0 });
    expect(col.at).toBe(h.clock.t + CITY.colossus.firstDelaySec * 1000);
    expect(col.cap).toBeGreaterThan(0);
    expect((await a.post('/colossus/finish', { n: 0, dmg: 1000 }, key())).body.error).toBe('colossus_live');

    h.clock.t = col.at + CITY.colossus.durationSec * 1000;
    const k = key();
    const r = await a.post('/colossus/finish', { n: 0, dmg: 1e11 }, k);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.result).toMatchObject({ n: 0, dmg: col.cap, clamped: true, best: col.cap });
    const rew = colossusReward(r.body.result.tier, bannerHero(h.clock.t, P.bannerRotationSec));
    expect(r.body.result.reward.g).toBe(rew.g);
    expect(r.body.state.alliance.colossus).toMatchObject({ n: 1, best: col.cap });
    expect(r.body.state.alliance.colossus.at).toBe(h.clock.t + P.colossusIntervalSec * 1000);
    expect(r.body.state.player.gems).toBe(s.player.gems + rew.g);
    // a replay answers the same; a second finish of the same fight is refused
    const again = await a.post('/colossus/finish', { n: 0, dmg: 5 }, k);
    expect(again.body.result).toEqual(r.body.result);
    expect((await a.post('/colossus/finish', { n: 0, dmg: 5 }, key())).body.error).toBe('colossus_gone');
    expect((await audits(a, 'colossus.finish')).length).toBe(1);

    // a missed fight rolls over
    h.clock.t = r.body.state.alliance.colossus.at + (CITY.colossus.durationSec + 600) * 1000;
    expect((await sync(a)).alliance.colossus.n).toBe(2);
  });
});

describe('account deletion', () => {
  it('leaves the alliance first so the leadership passes on', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const { id } = await create(a);
    await join(b, id);
    expect((await a.post('/account/delete', { confirm: 'DELETE' })).status).toBe(200);
    const al = await h.db.alliance.findUniqueOrThrow({ where: { id } });
    expect(al).toMatchObject({ leaderId: b.playerId, members: 1 });
  });
});
