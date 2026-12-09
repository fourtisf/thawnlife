/**
 * M4 API: placement on a state, the world view, marches resolved on server time (gather, beast,
 * dig, explore), contested objects, recall, Tailwind, the frontier story and ice fishing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GAME_DATA, WORLD, type NodeKind } from '@thawline/content';
import { FISH, marchCap, minReelMs, nodeAmount, objDef } from '@thawline/shared';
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
type Obj = {
  id: string;
  k: string;
  t: string | null;
  lv: number;
  x: number;
  y: number;
  left: number | null;
  readyAt: number | null;
  busy: boolean;
};
let keyN = 0;
const key = () => ({ 'idempotency-key': `w-${Date.now()}-${++keyN}` });

const sync = async (g: G) => (await g.get('/me/sync')).body;
const world = async (g: G) => (await sync(g)).world;
const audits = (g: G, reason: string) =>
  h.db.auditLog.findMany({ where: { playerId: g.playerId, reason }, orderBy: { id: 'asc' } });

async function view(g: G, home: { x: number; y: number }, r = 1400) {
  const q = `x=${home.x - r}&y=${home.y - r}&w=${2 * r}&h=${2 * r}`;
  const res = await g.get(`/world/view?${q}`);
  expect(res.status).toBe(200);
  return res.body as {
    serverNow: number;
    stateId: number;
    objs: Obj[];
    cities: { slot: number; me: boolean; name: string; x: number; y: number }[];
  };
}

/** Nearest object matching `f` to the player's home. */
async function nearest(g: G, f: (o: Obj) => boolean) {
  const w = await world(g);
  const v = await view(g, w.home);
  const list = v.objs
    .filter(f)
    .sort((a, b) => Math.hypot(a.x - w.home.x, a.y - w.home.y) - Math.hypot(b.x - w.home.x, b.y - w.home.y));
  expect(list.length).toBeGreaterThan(0);
  return list[0]!;
}

async function strongArmy(g: G) {
  await h.db.army.update({
    where: { playerId: g.playerId },
    data: { troops: { shield: [100, 0, 0, 400], lance: [100, 0, 0, 400], bow: [100, 0, 0, 400] } },
  });
}

const march = async (g: G, id: string) => (await world(g)).marches.find((m: { id: string }) => m.id === id);

describe('placement and view', () => {
  it('places every new city in a free slot of the open state with five personal frontier sites', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const wa = await world(a);
    const wb = await world(b);
    expect(wa.stateId).toBeGreaterThan(0);
    expect(wa.slot).toBeGreaterThanOrEqual(0);
    expect(wa.seed).toBeGreaterThan(0);
    expect([wa.sectorsX, wa.sectorsY]).toEqual([WORLD.state.sectorsX, WORLD.state.sectorsY]);
    expect(wa.sites).toHaveLength(5);
    expect(wa.marches).toEqual([]);
    expect(wa.slots).toBe(2);
    expect(wa.speed).toBe(WORLD.march.speed);
    if (wa.stateId === wb.stateId) expect(wa.slot).not.toBe(wb.slot);
    const s = await sync(a);
    expect(s.mail.unread).toBeGreaterThanOrEqual(1); // the welcome mail
  });

  it('answers a bounding box with the objects of every sector it touches and the cities in them', async () => {
    const g = await h.guest();
    const w = await world(g);
    const v = await view(g, w.home);
    expect(v.stateId).toBe(w.stateId);
    expect(v.objs.length).toBeGreaterThan(20);
    for (const o of v.objs.slice(0, 10))
      expect(objDef(w.seed, o.id)).toMatchObject({ x: o.x, y: o.y, k: o.k });
    const me = v.cities.filter((c) => c.me);
    expect(me).toHaveLength(1);
    expect(me[0]).toMatchObject({ slot: w.slot, x: w.home.x, y: w.home.y });
    const big = await g.get(`/world/view?x=0&y=0&w=20000&h=100`);
    expect(big.status).toBe(409);
    expect(big.body.error).toBe('view_too_big');
  });

  it('leaves abandoned starter cities off the map until they grow or come back', async () => {
    const a = await h.guest();
    const g = await h.guest();
    const wa = await world(a);
    const wg = await world(g);
    if (wa.stateId !== wg.stateId) return; // the state just filled up
    const shown = async () => {
      h.clock.t += (WORLD.view.cacheSec + 1) * 1000; // past the cached sector view
      const v = await view(g, wa.home, 300);
      return v.cities.some((c) => c.x === wa.home.x && c.y === wa.home.y);
    };
    expect(await shown()).toBe(true);
    await h.db.player.update({
      where: { id: a.playerId },
      data: { lastSeenAt: new Date(h.clock.t - 4 * 86_400_000) },
    });
    expect(await shown()).toBe(false);
    await h.db.city.update({ where: { playerId: a.playerId }, data: { furnaceLvl: 5 } });
    expect(await shown()).toBe(true);
  });

  it('places a city from before M4 on its first request', async () => {
    const g = await h.guest();
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: { stateId: null, slot: null, world: undefined },
    });
    await h.db.$executeRaw`UPDATE "City" SET "world" = NULL WHERE "playerId" = ${g.playerId}::uuid`;
    const peek = (await g.get('/me/peek')).body;
    expect(peek.world.slot).toBe(-1);
    const v = await g.get('/world/view?x=0&y=0&w=100&h=100');
    expect(v.status).toBe(200);
    const w = await world(g);
    expect(w.slot).toBeGreaterThanOrEqual(0);
    expect(w.sites).toHaveLength(5);
  });
});

describe('marches', () => {
  it('gathers from a node on server time: out → work → back → loot, with timer jobs and audits', async () => {
    const g = await h.guest();
    const node = await nearest(g, (o) => o.k === 'node' && o.t === 'wood');
    const noKey = await g.post('/march/send', {
      k: 'gather',
      tid: node.id,
      n: { shield: 50, lance: 0, bow: 0 },
    });
    expect(noKey.status).toBe(400);
    expect(noKey.body.error).toBe('idempotency_required');

    const k = key();
    const r = await g.post(
      '/march/send',
      { k: 'gather', tid: node.id, n: { shield: 50, lance: 0, bow: 0 } },
      k,
    );
    expect(r.status).toBe(200);
    const m = r.body.result.march;
    expect(m).toMatchObject({ k: 'gather', tid: node.id, st: 'out', x: node.x, y: node.y });
    expect(m.seed).toBeUndefined();
    expect(r.body.state.world.marches).toHaveLength(1);
    expect(r.body.state.army.troops.shield[0]).toBe(GAME_DATA.troops.rules.starterTroops.shield - 50);
    expect(jobs.some((j) => j.playerId === g.playerId && j.ref === `m:${m.id}` && j.at === m.ta)).toBe(true);

    // a retry with the same key replays the march instead of sending another one
    const again = await g.post(
      '/march/send',
      { k: 'gather', tid: node.id, n: { shield: 50, lance: 0, bow: 0 } },
      k,
    );
    expect(again.body.result.march.id).toBe(m.id);
    expect(again.body.state.world.marches).toHaveLength(1);
    expect(again.body.state.army.troops.shield[0]).toBe(GAME_DATA.troops.rules.starterTroops.shield - 50);

    h.clock.t = m.ta + 1;
    const atWork = await march(g, m.id);
    expect(atWork.st).toBe('work');
    expect(atWork.want).toBeGreaterThan(0);
    const v = await view(g, (await world(g)).home);
    const busy = v.objs.find((o) => o.id === node.id)!;
    expect(busy.busy).toBe(true);
    expect(busy.left).toBe(nodeAmount(node.t as NodeKind, node.lv) - atWork.want);

    h.clock.t = atWork.tw + 1;
    const back = await march(g, m.id);
    expect(back.st).toBe('back');
    expect(back.res).toEqual({ w: atWork.want });

    h.clock.t = back.tb + 1;
    const s = await sync(g);
    expect(s.world.marches).toHaveLength(0);
    expect(s.army.troops.shield[0]).toBe(GAME_DATA.troops.rules.starterTroops.shield);
    expect(s.events).toContainEqual(
      expect.objectContaining({ type: 'march.done', id: m.id, res: { w: atWork.want } }),
    );
    expect(s.stats.st2).toMatchObject({ marches: 1, gathered: atWork.want });
    const sent = await audits(g, 'march.send');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.delta).toMatchObject({ k: 'gather', tid: node.id });
    expect((sent[0]!.delta as { seed: number }).seed).toBeGreaterThan(0);
    const loot = await audits(g, 'world.march');
    expect(loot.at(-1)!.delta).toMatchObject({ w: atWork.want });
  });

  it('turns back a march that finds the node taken, and refuses a node someone fully reserved', async () => {
    const a = await h.guest();
    const b = await h.guest();
    const wa = await world(a);
    const wb = await world(b);
    if (wa.stateId !== wb.stateId) return; // the test state just filled up: nothing shared to contest
    const node = await nearest(a, (o) => o.k === 'node' && !o.busy && o.left === null);
    // A takes a few units and keeps gathering (stretched in the stored march so B surely arrives first)
    const ra = await a.post(
      '/march/send',
      { k: 'gather', tid: node.id, n: { shield: 5, lance: 0, bow: 0 } },
      key(),
    );
    expect(ra.status).toBe(200);
    const ma = ra.body.result.march;
    h.clock.t = ma.ta + 1;
    expect((await march(a, ma.id)).st).toBe('work');
    await h.db
      .$executeRaw`UPDATE "City" SET "world" = jsonb_set("world", '{marches,0,tw}', to_jsonb(${h.clock.t + 3_600_000}::bigint)) WHERE "playerId" = ${a.playerId}::uuid`;

    const rb = await b.post(
      '/march/send',
      { k: 'gather', tid: node.id, n: { shield: 5, lance: 0, bow: 0 } },
      key(),
    );
    expect(rb.status).toBe(200);
    const mb = rb.body.result.march;
    h.clock.t = mb.ta + 1;
    const s = await sync(b);
    expect(s.events).toContainEqual(
      expect.objectContaining({ type: 'march.updated', id: mb.id, st: 'back', why: 'node_taken' }),
    );
    const back = s.world.marches.find((m: { id: string }) => m.id === mb.id);
    expect(back.res).toBeNull();

    // a node whose every unit is reserved refuses new marches
    await strongArmy(b);
    const node2 = await nearest(
      b,
      (o) => o.k === 'node' && !o.busy && o.left === null && o.t !== 'alloy' && o.id !== node.id,
    );
    await h.db.army.update({
      where: { playerId: a.playerId },
      data: { troops: { shield: [0, 0, 0, 400], lance: [0, 0, 0, 0], bow: [0, 0, 0, 0] } },
    });
    const big = await a.post(
      '/march/send',
      { k: 'gather', tid: node2.id, n: { shield: 190, lance: 0, bow: 0 } },
      key(),
    );
    if (big.status === 409) expect(big.body.error).toBe('march_slots_full');
    else {
      const m2 = big.body.result.march;
      h.clock.t = m2.ta + 1;
      const w2 = await march(a, m2.id);
      if (w2.want === nodeAmount(node2.t as NodeKind, node2.lv)) {
        const refused = await b.post(
          '/march/send',
          { k: 'gather', tid: node2.id, n: { shield: 5, lance: 0, bow: 0 } },
          key(),
        );
        expect(refused.status).toBe(409);
        expect(refused.body.error).toBe('node_depleted');
      }
    }
  });

  it('fights a beast camp on arrival, mails the report and keeps the camp down until it respawns', async () => {
    const g = await h.guest();
    await strongArmy(g);
    const beast = await nearest(g, (o) => o.k === 'beast' && o.lv === 1 && o.readyAt === null);
    const cap = marchCap(0, 1);
    const r = await g.post(
      '/march/send',
      { k: 'beast', tid: beast.id, n: { shield: cap / 2, lance: cap / 2, bow: 0 } },
      key(),
    );
    expect(r.status).toBe(200);
    const m = r.body.result.march;
    expect(m.tr.shield[3]).toBe(cap / 2); // highest tier first
    h.clock.t = m.ta + 1;
    const s = await sync(g);
    const rep = s.events.find((e: { type: string }) => e.type === 'report.new');
    expect(rep).toMatchObject({ id: `${m.id}:r`, win: true });
    expect(s.events).toContainEqual(
      expect.objectContaining({ type: 'mail.new', id: rep.mailId, cat: 'report' }),
    );
    expect(s.mail.unread).toBeGreaterThanOrEqual(2);
    const mails = (await g.get('/mail/list')).body.mails;
    const mail = mails.find((x: { id: string }) => x.id === rep.mailId);
    expect(mail).toMatchObject({
      cat: 'report',
      title: 'mail.report.win.title',
      params: { target: `@world.beast.${beast.t}`, lv: 1 },
      scene: null,
    });
    expect(mail.report).toMatchObject({ win: true, target: { t: beast.t, lv: 1 }, kind: 'beast' });
    expect(mail.report.replay).toMatchObject({ k: 'beast', win: true });
    const v = await view(g, s.world.home);
    expect(v.objs.find((o) => o.id === beast.id)!.readyAt).toBe(m.ta + WORLD.beasts.respawnSec * 1000);
    const back = s.world.marches.find((x: { id: string }) => x.id === m.id);
    h.clock.t = back.tb + 1;
    const home = await sync(g);
    expect(home.stats.st2.beasts).toBe(1);
    expect(home.events).toContainEqual(expect.objectContaining({ type: 'march.done', id: m.id }));
    // the camp is still down (respawn 120 s after the fight): a new march is refused
    if (h.clock.t < m.ta + WORLD.beasts.respawnSec * 1000) {
      const again = await g.post(
        '/march/send',
        { k: 'beast', tid: beast.id, n: { shield: 10, lance: 0, bow: 0 } },
        key(),
      );
      expect(again.body.error).toBe('beast_gone');
    }
    // titans need an alliance rally (M5)
    const titan = await nearest(g, (o) => o.k === 'titan');
    const t = await g.post(
      '/march/send',
      { k: 'beast', tid: titan.id, n: { shield: 10, lance: 0, bow: 0 } },
      key(),
    );
    expect(t.body.error).toBe('needs_alliance');
  });

  it('digs a mound with scouts and recalls a march on the road', async () => {
    const g = await h.guest();
    const mound = await nearest(g, (o) => o.k === 'dig' && !o.busy && o.readyAt === null);
    const r = await g.post('/march/send', { k: 'dig', tid: mound.id }, key());
    expect(r.status).toBe(200);
    const m = r.body.result.march;
    expect(m.tr.shield[0] + m.tr.lance[0] + m.tr.bow[0]).toBe(WORLD.march.scouts);
    h.clock.t = m.ta + 1;
    const w = await march(g, m.id);
    expect(w.st).toBe('work');
    expect(w.tw).toBe(m.ta + WORLD.march.digSec * 1000);
    h.clock.t = w.tw + 1;
    const b = await march(g, m.id);
    expect(b.res.tok).toBe(WORLD.digs.loot.tok);
    h.clock.t = b.tb + 1;
    const s = await sync(g);
    expect(s.stats.st2.dig).toBe(1);
    expect((await audits(g, 'world.march')).at(-1)!.delta).toMatchObject({ tok: WORLD.digs.loot.tok });

    // recall a gathering march before it arrives: it turns around at once
    const node = await nearest(g, (o) => o.k === 'node' && !o.busy);
    const g2 = await g.post(
      '/march/send',
      { k: 'gather', tid: node.id, n: { shield: 0, lance: 20, bow: 0 } },
      key(),
    );
    const m2 = g2.body.result.march;
    h.clock.t += 2000;
    const rc = await g.post('/march/recall', { id: m2.id });
    expect(rc.status).toBe(200);
    expect(rc.body.result.march).toMatchObject({ st: 'back', tb: h.clock.t + 2000 });
    const twice = await g.post('/march/recall', { id: m2.id });
    expect(twice.body.error).toBe('already_returning');
    h.clock.t += 2001;
    const home = await sync(g);
    expect(home.world.marches).toHaveLength(0);
    expect(home.army.troops.lance[0]).toBe(GAME_DATA.troops.rules.starterTroops.lance);
  });

  it('Frost Owl Tailwind brings every march on the road in at once', async () => {
    const g = await h.guest();
    await h.db.army.update({
      where: { playerId: g.playerId },
      data: { pets: { fox: { lv: 1, readyAt: 0 }, owl: { lv: 1, readyAt: 0 } } },
    });
    const node = await nearest(g, (o) => o.k === 'node' && !o.busy);
    const r = await g.post(
      '/march/send',
      { k: 'gather', tid: node.id, n: { shield: 10, lance: 0, bow: 0 } },
      key(),
    );
    const m = r.body.result.march;
    const t = await g.post('/pets/skill', { id: 'owl' });
    expect(t.status).toBe(200);
    expect(t.body.result.tailwind).toBe(1);
    const now = t.body.state.world.marches.find((x: { id: string }) => x.id === m.id);
    expect(now).toMatchObject({ st: 'work', ta: h.clock.t });
  });
});

describe('frontier story', () => {
  it('explores a site, mails the chapter, and applies the choice to the city', async () => {
    const g = await h.guest();
    const notYet = await g.post('/story/choose', { ch: 0, choice: 1 });
    expect(notYet.body.error).toBe('story_not_ready');
    const locked = await g.post('/march/send', { k: 'explore', tid: 'site:1' }, key());
    expect(locked.body.error).toBe('site_locked');
    const r = await g.post('/march/send', { k: 'explore', tid: 'site:0' }, key());
    expect(r.status).toBe(200);
    const m = r.body.result.march;
    h.clock.t = m.ta + 1;
    const s = await sync(g);
    expect(s.world.story.pending).toEqual([0]);
    expect(s.events).toContainEqual({ type: 'story.found', ch: 0 });
    const found = (await g.get('/mail/list')).body.mails.find(
      (x: { title: string }) => x.title === 'mail.story.found.title',
    );
    expect(found).toMatchObject({ scene: 0, params: { n: 1, ch: '@story.c0.title' } });

    const before = s;
    const c = await g.post('/story/choose', { ch: 0, choice: 1 });
    expect(c.status).toBe(200);
    expect(c.body.result).toMatchObject({
      ch: 0,
      choice: 1,
      effect: { survivors: 2, hope: 8 },
      next: { ch: 1 },
    });
    expect(c.body.result.art.id).toBe('lamp');
    const st = c.body.state;
    expect(st.survivors.length).toBe(before.survivors.length + 2);
    expect(st.world.story).toMatchObject({ done: [0], pending: [], choice: [1, null, null, null, null] });
    expect(st.world.arts).toEqual(['lamp']);
    expect(st.inventory.tokens).toBeGreaterThanOrEqual(
      before.inventory.tokens + WORLD.story.chooseReward.tok,
    );
    const lead = (await g.get('/mail/list')).body.mails.find(
      (x: { title: string }) => x.title === 'mail.story.lead.title',
    );
    expect(lead).toMatchObject({
      params: { ch: '@story.c1.title', lvl: 2 },
      body: 'mail.story.leadHeat.body',
    });
    const again = await g.post('/story/choose', { ch: 0, choice: 0 });
    expect(again.body.error).toBe('story_done');
    const audit = await audits(g, 'story.choose');
    expect(audit[0]!.delta).toMatchObject({ art: 'lamp', tok: WORLD.story.chooseReward.tok });
    // chapter 1 needs Furnace Lv.2
    const heat = await g.post('/march/send', { k: 'explore', tid: 'site:1' }, key());
    expect(heat.body.error).toBe('needs_furnace');
  });
});

describe('ice fishing', () => {
  it('casts with a server-rolled fish, refuses an impossible reel, and lands the catch', async () => {
    const g = await h.guest();
    // the hut stands from the start (prototype); without it there is no fishing
    await h.db.building.updateMany({
      where: { cityId: g.playerId, slot: 'fishhut' },
      data: { built: false, lvl: 0 },
    });
    const noHut = await g.post('/fishing/cast', {}, key());
    expect(noHut.body.error).toBe('hut_required');
    await h.db.building.updateMany({
      where: { cityId: g.playerId, slot: 'fishhut' },
      data: { built: true, lvl: 1 },
    });
    const s0 = await sync(g);
    const bait0 = s0.inventory.bait;
    expect(await g.post('/fishing/cast', {})).toMatchObject({ status: 400 });
    const k = key();
    const c = await g.post('/fishing/cast', {}, k);
    expect(c.status).toBe(200);
    const cast = c.body.result;
    expect(cast.seed).toBeUndefined();
    expect(cast.fish).toBeGreaterThanOrEqual(0);
    expect(cast.biteAt).toBeGreaterThan(h.clock.t);
    expect(c.body.state.inventory.bait).toBe(bait0 - 1);
    expect(c.body.state.world.cast).toEqual(cast);
    const replay = await g.post('/fishing/cast', {}, k);
    expect(replay.body.result).toEqual(cast);
    expect(replay.body.state.inventory.bait).toBe(bait0 - 1);

    const fast = await g.post('/fishing/resolve', { id: cast.id, ok: true }, key());
    expect(fast.body.error).toBe('too_fast');
    h.clock.t = cast.biteAt + minReelMs();
    const ok = await g.post('/fishing/resolve', { id: cast.id, ok: true }, key());
    expect(ok.status).toBe(200);
    expect(ok.body.result).toMatchObject({
      id: cast.id,
      fish: cast.fish,
      ok: true,
      reward: FISH[cast.fish]!.rw,
    });
    expect(ok.body.state.world.fish[cast.fish]).toBe(1);
    expect(ok.body.state.world.cast).toBeNull();
    expect(ok.body.state.stats.st2.fish).toBe(1);
    const gone = await g.post('/fishing/resolve', { id: cast.id, ok: true }, key());
    expect(gone.body.error).toBe('no_cast');
    expect((await audits(g, 'fishing.cast'))[0]!.delta).toMatchObject({ fish: cast.fish, bait: -1 });

    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 0 } });
    const poor = await g.post('/fishing/bait', {}, key());
    expect(poor.body.error).toBe('not_enough_gems');
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 100 } });
    const buy = await g.post('/fishing/bait', {}, key());
    expect(buy.status).toBe(200);
    expect(buy.body.state.inventory.bait).toBe(ok.body.state.inventory.bait + WORLD.fishing.bait.buy.n);
    expect(buy.body.state.player.gems).toBe(100 - WORLD.fishing.bait.buy.gems);
    expect((await audits(g, 'fishing.bait'))[0]!.delta).toMatchObject({
      g: -WORLD.fishing.bait.buy.gems,
      bait: WORLD.fishing.bait.buy.n,
    });
  });
});
