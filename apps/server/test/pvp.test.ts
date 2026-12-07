/**
 * M6 API: protection (newbie, Peace Shield), scouting, raids between two real cities resolved by
 * each side's own transaction, leaderboards, season close and the Cross-State Arena.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PVP, pacingFor } from '@thawline/content';
import { seasonOf } from '@thawline/shared';
import type { TimerJob } from '../src/jobs/timers';
import { closeBoard, closeSeasons } from '../src/game/boards';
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
const key = () => ({ 'idempotency-key': `pvp-${Date.now()}-${++keyN}` });
const P = pacingFor('production');
const DAY = 86400_000;

const sync = async (g: G) => (await g.get('/me/sync')).body;
const audits = (g: G, reason: string) =>
  h.db.auditLog.findMany({ where: { playerId: g.playerId, reason }, orderBy: { id: 'asc' } });
const mails = async (g: G) =>
  (await g.get('/mail/list')).body.mails as { title: string; [k: string]: unknown }[];

/** A player past newbie protection (accounts are created on real time; the test clock is T0). */
async function veteran(g: G) {
  await h.db.player.update({ where: { id: g.playerId }, data: { createdAt: new Date(h.clock.t - 4 * DAY) } });
}

async function troops(g: G, n: number[], m = n, b = n) {
  await h.db.army.update({
    where: { playerId: g.playerId },
    data: { troops: { shield: n, lance: m, bow: b } },
  });
}

async function stock(g: G, w: number, c: number, m: number) {
  await h.db.city.update({ where: { playerId: g.playerId }, data: { wood: w, coal: c, meat: m } });
}

/** Two cities of the same state, both past newbie protection. */
async function pair() {
  const a = await h.guest();
  const b = await h.guest();
  await sync(a);
  await sync(b);
  const sa = await h.db.city.findUnique({ where: { playerId: a.playerId } });
  const sb = await h.db.city.findUnique({ where: { playerId: b.playerId } });
  expect(sa!.stateId).toBe(sb!.stateId);
  await veteran(a);
  await veteran(b);
  return { a, b };
}

const raidOf = (id: string) => h.db.raid.findUniqueOrThrow({ where: { id } });

describe('protection', () => {
  it('new chiefs are protected for 3 days; attacking gives it up', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const s = await sync(b);
    expect(s.pvp.newbieUntil).toBeGreaterThan(h.clock.t);
    expect(s.pvp.shieldUntil).toBe(0);
    await stock(a, 1000, 1000, 1000);
    const r = await a.post('/scout', { playerId: b.playerId }, key());
    expect(r.status).toBe(409);
    expect(r.body.error).toBe('target_protected');
    // a target past it can be scouted
    await veteran(b);
    expect((await a.post('/scout', { playerId: b.playerId }, key())).status).toBe(200);
    // the map tile carries the protection
    const w = (await sync(a)).world;
    const v = await a.get(`/world/view?x=${w.home.x - 900}&y=${w.home.y - 900}&w=1800&h=1800`);
    const mine = v.body.cities.find((c: { me: boolean }) => c.me);
    expect(mine.id).toBe(a.playerId);
    expect(mine.protectedUntil).toBeGreaterThan(h.clock.t);
  });

  it('the Peace Shield costs 120 gems, lasts 2 hours, stacks, and a retry never pays twice', async () => {
    const { a, b } = await pair();
    await h.db.player.update({ where: { id: b.playerId }, data: { gems: 300 } });
    const k = key();
    const r1 = await b.post('/shield/activate', {}, k);
    expect(r1.status, JSON.stringify(r1.body)).toBe(200);
    expect(r1.body.result.shieldUntil).toBe(h.clock.t + PVP.shield.sec * 1000);
    expect(r1.body.state.player.gems).toBe(180);
    const again = await b.post('/shield/activate', {}, k);
    expect(again.body.result).toEqual(r1.body.result);
    expect((await sync(b)).player.gems).toBe(180);
    const r2 = await b.post('/shield/activate', {}, key());
    expect(r2.body.result.shieldUntil).toBe(h.clock.t + 2 * PVP.shield.sec * 1000);
    expect(r2.body.state.pvp.shieldUntil).toBe(r2.body.result.shieldUntil);
    expect((await b.post('/shield/activate', {}, key())).body.error).toBe('not_enough_gems');
    expect((await audits(b, 'pvp.shield')).length).toBe(2);
    // scouts and raids are refused while it holds
    await stock(a, 1000, 1000, 1000);
    expect((await a.post('/scout', { playerId: b.playerId }, key())).body.error).toBe('target_protected');
    const n = { shield: 5, lance: 0, bow: 0 };
    await troops(a, [50, 0, 0, 0]);
    expect((await a.post('/raid/send', { playerId: b.playerId, n }, key())).body.error).toBe(
      'target_protected',
    );
  });
});

describe('scouting', () => {
  it('the Storehouse keeps its share out of the scouts’ (and raiders’) reach', async () => {
    const { a, b } = await pair();
    await stock(a, 100, 100, 100);
    // a warm town with a Lv.5 Storehouse: 20 % is safe
    const row = await h.db.city.findUniqueOrThrow({ where: { playerId: b.playerId } });
    await h.db.city.update({
      where: { playerId: b.playerId },
      data: { warmBits: Buffer.alloc(row.warmBits.length, 0xff), warmSig: 'x', furnaceLvl: 6 },
    });
    await h.db.building.updateMany({
      where: { cityId: b.playerId, slot: 'storehouse' },
      data: { built: true, lvl: 5 },
    });
    await stock(b, 10000, 5000, 3000);
    const r = await a.post('/scout', { playerId: b.playerId }, key());
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const rep = r.body.result.report;
    expect(rep.stock.w).toBeGreaterThanOrEqual(8000);
    expect(rep.stock.w).toBeLessThan(8100);
    expect(rep.stock.c).toBeGreaterThanOrEqual(4000);
    expect(rep.stock.c).toBeLessThan(4100);
    expect(rep.stock.m).toBeLessThanOrEqual(2400);
  });

  it('reports the army at home and the stock for 30 meat, and warns the target', async () => {
    const { a, b } = await pair();
    await troops(b, [20, 3, 0, 0], [0, 0, 0, 0], [7, 0, 0, 0]);
    await stock(b, 5000, 4000, 3000);
    await stock(a, 100, 100, 100);
    expect((await a.post('/scout', { playerId: b.playerId })).body.error).toBe('idempotency_required');
    expect((await a.post('/scout', { playerId: a.playerId }, key())).body.error).toBe('cannot_attack_self');
    const k = key();
    const r = await a.post('/scout', { playerId: b.playerId }, k);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const rep = r.body.result.report;
    expect(rep.id).toBe(b.playerId);
    expect(rep.troops.shield.slice(0, 2)).toEqual([20, 3]);
    expect(rep.troops.bow[0]).toBe(7);
    expect(rep.stock.w).toBeGreaterThanOrEqual(5000);
    expect(rep.towers).toBe(0);
    expect(r.body.state.city.meat).toBeLessThanOrEqual(100 - PVP.scout.meat + 1);
    expect(r.body.state.pvp.scouts[b.playerId]).toBe(h.clock.t);
    // the retry replays the same report without paying again
    const again = await a.post('/scout', { playerId: b.playerId }, k);
    expect(again.body.result).toEqual(r.body.result);
    expect((await audits(a, 'pvp.scout')).length).toBe(1);
    const mine = (await mails(a)).find((m) => m.id === r.body.result.mailId)!;
    expect(mine.title).toBe('mail.scout.title');
    expect((mine.scout as { id: string }).id).toBe(b.playerId);
    expect((await mails(b)).some((m) => m.title === 'mail.scouted.title')).toBe(true);
    // not enough meat
    await stock(a, 0, 0, 10);
    expect((await a.post('/scout', { playerId: b.playerId }, key())).body.error).toBe('not_enough_resources');
  });

  it('refuses a member of my own alliance', async () => {
    const { a, b } = await pair();
    await h.db.player.update({ where: { id: a.playerId }, data: { gems: 1000 } });
    let n = Math.floor(Math.random() * 36 ** 3);
    const tag = (n = (n + 7919) % 36 ** 3).toString(36).toUpperCase().padStart(3, 'Q');
    const c = await a.post('/alliance/create', { tag, name: `Raid ${tag}` }, key());
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect((await b.post('/alliance/join', { id: c.body.result.alliance.id }, key())).status).toBe(200);
    await stock(a, 1000, 1000, 1000);
    expect((await a.post('/scout', { playerId: b.playerId }, key())).body.error).toBe('same_alliance');
  });
});

describe('raids', () => {
  it('the defender’s transaction fights the troops at home; the attacker brings the plunder back', async () => {
    const { a, b } = await pair();
    await troops(a, [200, 0, 0, 0], [200, 0, 0, 0], [200, 0, 0, 0]);
    await troops(b, [10, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]);
    await stock(b, 20000, 10000, 8000);
    // the defender's phone is told even in quiet hours (M7 push)
    const tok = 'push-' + b.playerId;
    await b.post('/push/register', {
      platform: 'android',
      token: tok,
      tzOffsetMin: 13 * 60,
      locale: 'en',
      off: [],
      quiet: true,
    });
    const k = key();
    const r = await a.post('/raid/send', { playerId: b.playerId, n: { shield: 20, lance: 20, bow: 10 } }, k);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const pushed = h.pushes.sent.filter((x) => x.token === tok);
    expect(pushed.map((x) => x.msg.category)).toEqual(['raid']);
    expect(pushed[0]!.msg.body).toContain('is attacking your city');
    const m = r.body.result.march;
    const id = r.body.result.raidId as string;
    expect(m.k).toBe('pvp');
    expect(m.rid).toBe(id);
    // sending ended the attacker's newbie protection
    expect(r.body.state.pvp.newbieUntil).toBe(0);
    // the retry does not send a second march
    expect(
      (await a.post('/raid/send', { playerId: b.playerId, n: { shield: 1, lance: 0, bow: 0 } }, k)).body
        .result.raidId,
    ).toBe(id);
    expect((await sync(a)).world.marches.filter((x: { k: string }) => x.k === 'pvp').length).toBe(1);
    // the defender sees it coming and gets a timer job at the arrival
    const sb = await sync(b);
    expect(sb.pvp.incoming.map((x: { id: string }) => x.id)).toEqual([id]);
    expect(sb.pvp.incoming[0].from.id).toBe(a.playerId);
    expect(jobs.some((j) => j.playerId === b.playerId && j.ref === 'raid:' + id && j.at === m.ta)).toBe(true);
    // a second raid on the same city while one is out is refused
    expect(
      (await a.post('/raid/send', { playerId: b.playerId, n: { shield: 5, lance: 0, bow: 0 } }, key())).body
        .error,
    ).toBe('already_there');
    // arrival: the attacker's march waits until the defender's city has fought
    h.clock.t = m.ta + 1000;
    const wait = (await sync(a)).world.marches.find((x: { id: string }) => x.id === m.id);
    expect(wait.st).toBe('out');
    expect((await raidOf(id)).status).toBe('march');
    // the defender's tick resolves it
    const d = await b.get('/me/sync');
    const ev = d.body.events.find((e: { type: string }) => e.type === 'raid.defended');
    expect(ev).toMatchObject({ id, raided: true });
    const row = await raidOf(id);
    expect(row.status).toBe('done');
    const res = row.result as { win: boolean; plunder: { w: number; c: number; m: number } };
    expect(res.win).toBe(true);
    expect(res.plunder.w).toBeGreaterThan(0);
    expect(d.body.city.wood).toBeLessThan(20000);
    expect((await mails(b)).some((x) => x.title === 'mail.report.def.raided.title')).toBe(true);
    expect((await audits(b, 'raid.defend')).length).toBe(1);
    expect(jobs.some((j) => j.playerId === a.playerId && j.ref === 'raid:' + id)).toBe(true);
    // the attacker's march reads the result and turns home with the plunder
    const back = (await sync(a)).world.marches.find((x: { id: string }) => x.id === m.id);
    expect(back.st).toBe('back');
    const am = await mails(a);
    const rep = am.find((x) => x.title === 'mail.report.pvp.win.title')!;
    expect(rep).toBeTruthy();
    expect((rep.report as { kind: string }).kind).toBe('pvp');
    const before = (await sync(a)).city.wood;
    h.clock.t = back.tb + 1000;
    const home = await sync(a);
    expect(home.world.marches.some((x: { id: string }) => x.id === m.id)).toBe(false);
    expect(home.city.wood).toBeGreaterThan(before);
    // the defender's sync no longer lists it
    expect((await sync(b)).pvp.incoming).toEqual([]);
  });

  it('a shield raised before the arrival sends the raid home without a fight', async () => {
    const { a, b } = await pair();
    await troops(a, [100, 0, 0, 0]);
    await troops(b, [10, 0, 0, 0]);
    const r = await a.post(
      '/raid/send',
      { playerId: b.playerId, n: { shield: 50, lance: 0, bow: 0 } },
      key(),
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const m = r.body.result.march;
    await h.db.player.update({ where: { id: b.playerId }, data: { gems: 200 } });
    expect((await b.post('/shield/activate', {}, key())).status).toBe(200);
    h.clock.t = m.ta + 500;
    await sync(b);
    expect((await raidOf(r.body.result.raidId)).status).toBe('shielded');
    const back = (await sync(a)).world.marches.find((x: { id: string }) => x.id === m.id);
    expect(back.st).toBe('back');
    expect(back.note).toBe('shielded');
    // nothing was lost at home
    const army = await h.db.army.findUniqueOrThrow({ where: { playerId: b.playerId } });
    expect((army.troops as { shield: number[] }).shield[0]).toBe(10);
  });

  it('a recall before the arrival cancels the warning; after it, the troops are committed', async () => {
    const { a, b } = await pair();
    await troops(a, [100, 0, 0, 0]);
    const r = await a.post(
      '/raid/send',
      { playerId: b.playerId, n: { shield: 40, lance: 0, bow: 0 } },
      key(),
    );
    const m = r.body.result.march;
    h.clock.t += 1000;
    const rc = await a.post('/march/recall', { id: m.id });
    expect(rc.status, JSON.stringify(rc.body)).toBe(200);
    expect((await raidOf(r.body.result.raidId)).status).toBe('recalled');
    expect((await sync(b)).pvp.incoming).toEqual([]);
    // a second raid, recalled too late
    h.clock.t += 120_000;
    await sync(a);
    const r2 = await a.post(
      '/raid/send',
      { playerId: b.playerId, n: { shield: 40, lance: 0, bow: 0 } },
      key(),
    );
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);
    h.clock.t = r2.body.result.march.ta + 10;
    const late = await a.post('/march/recall', { id: r2.body.result.march.id });
    expect(late.body.error).toBe('raid_arrived');
  });

  it('an account deleted under an incoming raid sends the attacker home', async () => {
    const { a, b } = await pair();
    await troops(a, [100, 0, 0, 0]);
    const r = await a.post(
      '/raid/send',
      { playerId: b.playerId, n: { shield: 40, lance: 0, bow: 0 } },
      key(),
    );
    expect((await b.post('/account/delete', { confirm: 'DELETE' })).status).toBe(200);
    expect((await raidOf(r.body.result.raidId)).status).toBe('gone');
    h.clock.t = r.body.result.march.ta + 10;
    const back = (await sync(a)).world.marches.find((x: { id: string }) => x.id === r.body.result.march.id);
    expect(back.st).toBe('back');
  });
});

describe('rankings', () => {
  it('ranks chiefs by power within the state and keeps the board current after every save', async () => {
    const { a } = await pair();
    const r1 = await a.get('/rank/power');
    expect(r1.status).toBe(200);
    expect(r1.body.board).toBe('power');
    expect(r1.body.season).toBe(seasonOf(h.clock.t));
    const vals = r1.body.rows.map((x: { value: number }) => x.value);
    expect(vals).toEqual([...vals].sort((x: number, y: number) => y - x));
    const me1 = r1.body.me;
    expect(me1.id).toBe(a.playerId);
    expect(me1.me).toBe(true);
    // more troops: more power, a better rank
    await troops(a, [5000, 0, 0, 0], [5000, 0, 0, 0], [5000, 0, 0, 0]);
    const s = await sync(a);
    const r2 = await a.get('/rank/power');
    expect(r2.body.me.value).toBe(s.army.power.total);
    expect(r2.body.me.value).toBeGreaterThan(me1.value);
    expect(r2.body.me.rank).toBeLessThanOrEqual(me1.rank);
    expect(r2.body.rewards[0]).toEqual({ from: 1, to: 1, g: 500 });
    // no alliance, no alliance row; unknown boards are refused
    expect((await a.get('/rank/alliance')).body.me).toBeNull();
    expect((await a.get('/rank/nope')).status).toBe(400);
  });

  it('closes a season once: one snapshot per board and the reward mails', async () => {
    const { a, b } = await pair();
    const season = 100_000 + Math.floor(Math.random() * 1e6);
    for (const [g, points] of [
      [a, 900],
      [b, 700],
    ] as const)
      await h.db.arenaPlayer.create({
        data: {
          playerId: g.playerId,
          stateId: 1,
          name: 'x',
          season,
          points,
          wins: 3,
          losses: 1,
          pow: 100,
          defense: [],
          tickets: 5,
          ticketsAt: new Date(h.clock.t),
          opps: [],
        },
      });
    expect(await closeBoard(h.db, 'arena', 0, season, h.clock.t)).toBe(1);
    expect(await closeBoard(h.db, 'arena', 0, season, h.clock.t)).toBe(0);
    const snap = await h.db.leaderboardSnapshot.findUniqueOrThrow({
      where: { stateId_board_period: { stateId: 0, board: 'arena', period: season } },
    });
    expect((snap.data as { id: string }[]).map((x) => x.id)).toEqual([a.playerId, b.playerId]);
    const ma = (await mails(a)).filter((m) => m.title === 'mail.season.title');
    expect(ma.length).toBe(1);
    expect(ma[0]!.attachments).toEqual({ g: 300 });
    expect(
      ((await mails(b)).find((m) => m.title === 'mail.season.title')!.attachments as { g: number }).g,
    ).toBe(200);
    // the scheduled close covers every board of the season before now, once per process
    const ctx = { db: h.db, ranks: h.app.ctx.ranks };
    await closeSeasons(ctx, h.clock.t);
    expect(await closeSeasons(ctx, h.clock.t)).toBe(0);
    const prev = seasonOf(h.clock.t) - 1;
    expect(
      await h.db.leaderboardSnapshot.count({ where: { board: 'arena', period: prev, stateId: 0 } }),
    ).toBe(1);
  });
});

describe('arena', () => {
  async function heroes(g: G, ids: string[], lvl = 10) {
    for (const heroId of ids)
      await h.db.hero.upsert({
        where: { playerId_heroId: { playerId: g.playerId, heroId } },
        create: { playerId: g.playerId, heroId, lvl, stars: 2 },
        update: { lvl, stars: 2 },
      });
  }

  it('offers three opponents, spends a ticket per fight on a server seed and pays wins', async () => {
    const a = await h.guest();
    await heroes(a, ['nika', 'bram', 'sera']);
    const g = await a.get('/arena');
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    expect(g.body.tickets).toBe(PVP.arena.tickets);
    expect(g.body.opps.length).toBe(3);
    expect(g.body.team.length).toBe(3);
    expect(g.body.teamPow).toBeGreaterThan(0);
    expect(g.body.regenSec).toBe(P.arenaTicketRegenSec);
    expect(g.body.season).toBe(seasonOf(h.clock.t));
    expect((await a.post('/arena/battle', { i: 0 })).body.error).toBe('idempotency_required');
    const gems0 = (await sync(a)).player.gems;
    const k = key();
    const f = await a.post('/arena/battle', { i: 1 }, k);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    const res = f.body.result;
    expect(res.arena.tickets).toBe(PVP.arena.tickets - 1);
    expect(res.points).toBe(Math.max(0, res.delta));
    expect(res.win ? res.delta >= 18 : res.delta <= -6).toBe(true);
    expect(f.body.state.player.gems).toBe(gems0 + (res.win ? PVP.arena.winGems : 0));
    expect(res.arena.rank).toBeGreaterThan(0);
    // the list is new after a fight (prototype), and a retry replays the same fight
    const again = await a.post('/arena/battle', { i: 1 }, k);
    expect(again.body.result.anim).toBe(res.anim);
    expect((await a.get('/arena')).body.tickets).toBe(PVP.arena.tickets - 1);
    expect((await audits(a, 'arena.battle')).length).toBe(1);
    // the arena board lists me
    const rb = await a.get('/rank/arena');
    expect(rb.body.me.id).toBe(a.playerId);
    expect(rb.body.me.value).toBe(res.points);
    expect(rb.body.stateId).toBeNull();
  });

  it('tickets run out and refill; refresh has a cooldown; a team is needed', async () => {
    const a = await h.guest();
    const none = await a.get('/arena');
    expect(none.body.team).toEqual([]);
    expect((await a.post('/arena/battle', { i: 0 }, key())).body.error).toBe('no_team');
    await heroes(a, ['nika']);
    await h.db.arenaPlayer.update({
      where: { playerId: a.playerId },
      data: { tickets: 0, ticketsAt: new Date(h.clock.t) },
    });
    expect((await a.post('/arena/battle', { i: 0 }, key())).body.error).toBe('no_tickets');
    h.clock.t += P.arenaTicketRegenSec * 1000;
    expect((await a.get('/arena')).body.tickets).toBe(1);
    const r1 = await a.post('/arena/refresh', {});
    expect(r1.status, JSON.stringify(r1.body)).toBe(200);
    expect((await a.post('/arena/refresh', {})).body.error).toBe('refresh_cooldown');
    h.clock.t += PVP.arena.refreshSec * 1000;
    expect((await a.post('/arena/refresh', {})).status).toBe(200);
  });

  it('a real defender gains or loses half the attacker’s change; a new season starts from 0', async () => {
    const a = await h.guest();
    const b = await h.guest();
    await heroes(a, ['nika', 'bram', 'sera']);
    await heroes(b, ['nika', 'bram', 'sera'], 5);
    await b.get('/arena');
    await h.db.arenaPlayer.update({ where: { playerId: b.playerId }, data: { points: 100 } });
    await a.get('/arena');
    const bRow = await h.db.arenaPlayer.findUniqueOrThrow({ where: { playerId: b.playerId } });
    await h.db.arenaPlayer.update({
      where: { playerId: a.playerId },
      data: {
        opps: [
          {
            id: b.playerId,
            name: bRow.name,
            state: bRow.stateId,
            pow: bRow.pow,
            heroes: bRow.defense,
            bot: false,
            pts: 100,
          },
        ],
      },
    });
    const f = await a.post('/arena/battle', { i: 0 }, key());
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    const res = f.body.result;
    expect(res.opp.id).toBe(b.playerId);
    const after = await h.db.arenaPlayer.findUniqueOrThrow({ where: { playerId: b.playerId } });
    expect(after.points).toBe(100 - Math.trunc(res.delta * PVP.arena.defenderShare));
    // next season: points start over the first time the row is touched
    await h.db.arenaPlayer.update({
      where: { playerId: a.playerId },
      data: { season: seasonOf(h.clock.t) - 1, points: 500, wins: 9 },
    });
    const g = await a.get('/arena');
    expect(g.body.points).toBe(0);
    expect(g.body.wins).toBe(0);
  });
});
