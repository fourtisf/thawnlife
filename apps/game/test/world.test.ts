import { describe, expect, it } from 'vitest';
import { WORLD } from '@thawline/content';
import {
  FISH,
  minReelMs,
  mulberry32,
  siteId,
  type GameEvent,
  type MailWire,
  type WorldObj,
} from '@thawline/shared';
import { freshReel, reelStep } from '../src/hud/screens/fishing';
import { REPLAY_SEC, replaySeed, replayUnits } from '../src/hud/screens/replay';
import {
  cardView,
  capCounts,
  codexSets,
  filterMail,
  mailTabOf,
  mailTitle,
  mapObjects,
  marchDialog,
  marchRows,
  oddsText,
  pickObj,
  reportView,
  resolveParams,
  siteLabel,
  storyRows,
  addBookmark,
  coordText,
  findTarget,
  suggestTargets,
  unnamedChief,
  BOOKMARK_CAP,
} from '../src/hud/world-model';
import { EventDedup, LocalWorldPort, sumAttachments, worldEventKey } from '../src/net/world-port';
import { applyServerState } from '../src/net/reconcile';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { restore, snapshot } from '../src/sim/save';
import { ensureLocalWorld, settleLocalWorld } from '../src/sim/world';
import { payloadOf } from './support/payload';

const T0 = 1_780_000_000_000;

function setup(seed = 4242) {
  const toasts: string[] = [];
  const fx: Presenter = { ...nullPresenter(), toast: (h) => void toasts.push(h) };
  const c = new City(seed, fx, 'production');
  const clock = { now: T0 };
  c.now = () => clock.now;
  c.army.afkAt = T0;
  c.army.energyAt = T0;
  c.world.baitAt = T0;
  let saves = 0;
  const port = new LocalWorldPort(c, () => saves++, mulberry32(11));
  return { c, toasts, clock, port, saves: () => saves };
}

type Setup = ReturnType<typeof setup>;

/** Nearest object of a kind to the home city. */
function nearest(s: Setup, pred: (o: WorldObj) => boolean): WorldObj {
  const h = s.c.worldInfo.home;
  return [...s.port.objects().values()]
    .filter(pred)
    .sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0]!;
}

/** Run the local settle until no march is left (or `until` holds), jumping the clock between steps. */
function runMarches(s: Setup, until?: (ev: GameEvent[]) => boolean): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < 12 && s.c.world.marches.length; i++) {
    const next = s.c.world.marches
      .flatMap((m) => [m.ta, m.tw, m.tb])
      .filter((x): x is number => x != null && x > s.clock.now)
      .sort((a, b) => a - b)[0];
    if (next != null) s.clock.now = next + 1;
    all.push(...settleLocalWorld(s.c));
    if (until?.(all)) break;
  }
  return all;
}

const troops = (c: City, n: number) => {
  for (const k of ['shield', 'lance', 'bow'] as const) c.army.troops[k][0] = n;
};

// ------------------------------------------------------------------ local port

describe('LocalWorldPort', () => {
  it('opens with the prototype map, sites and a welcome mail', async () => {
    const s = setup();
    expect(s.port.objects().size).toBeGreaterThan(40);
    expect(s.c.world.sites.length).toBe(5);
    const box = await s.port.mail();
    expect(box!.mails.map((m) => m.title)).toEqual(['mail.welcome.title']);
    expect(box!.unread).toBe(1);
    // idempotent: re-opening keeps the mailbox
    ensureLocalWorld(s.c);
    expect((await s.port.mail())!.mails.length).toBe(1);
  });

  it('a gather march travels, works and brings loot home', async () => {
    const s = setup();
    const node = nearest(s, (o) => o.k === 'node' && o.t === 'wood');
    const wood = s.c.wood;
    const m = await s.port.send({
      k: 'gather',
      tid: node.id,
      n: { shield: 20, lance: 0, bow: 0 },
      hero: null,
    });
    expect(m).not.toBeNull();
    expect(m!.st).toBe('out');
    expect(s.c.st2.marches).toBe(1);
    expect(s.saves()).toBe(1);
    const ev = runMarches(s);
    expect(ev.map((e) => e.type)).toContain('march.done');
    const done = ev.find((e) => e.type === 'march.done') as Extract<GameEvent, { type: 'march.done' }>;
    expect(done.res?.w).toBeGreaterThan(0);
    expect(s.c.wood).toBe(wood + done.res!.w!);
    expect(s.c.world.marches).toEqual([]);
  });

  it('refuses a full slot list and a titan with the reason as a toast', async () => {
    const s = setup();
    const titan = nearest(s, (o) => o.k === 'titan');
    expect(
      await s.port.send({ k: 'beast', tid: titan.id, n: { shield: 5, lance: 0, bow: 0 }, hero: null }),
    ).toBeNull();
    expect(s.toasts.at(-1)).toMatch(/alliance/i);
    const nodes = [...s.port.objects().values()].filter((o) => o.k === 'node').slice(0, 3);
    for (const o of nodes.slice(0, 2))
      expect(
        await s.port.send({ k: 'gather', tid: o.id, n: { shield: 5, lance: 0, bow: 0 }, hero: null }),
      ).not.toBeNull();
    expect(
      await s.port.send({ k: 'gather', tid: nodes[2]!.id, n: { shield: 5, lance: 0, bow: 0 }, hero: null }),
    ).toBeNull();
    expect(s.c.world.marches.length).toBe(2);
  });

  it('recall turns a march back', async () => {
    const s = setup();
    const node = nearest(s, (o) => o.k === 'node');
    const m = await s.port.send({
      k: 'gather',
      tid: node.id,
      n: { shield: 5, lance: 0, bow: 0 },
      hero: null,
    });
    s.clock.now += 1000;
    expect(await s.port.recall(m!.id)).toBe(true);
    expect(s.c.world.marches[0]!.st).toBe('back');
  });

  it('a beast hunt writes a report mail and announces it', async () => {
    const s = setup();
    troops(s.c, 2000);
    const beast = nearest(s, (o) => o.k === 'beast');
    const m = await s.port.send({
      k: 'beast',
      tid: beast.id,
      n: { shield: 60, lance: 60, bow: 60 },
      hero: null,
    });
    expect(m).not.toBeNull();
    const ev = runMarches(s);
    const rep = ev.find((e) => e.type === 'report.new') as Extract<GameEvent, { type: 'report.new' }>;
    expect(rep).toBeTruthy();
    expect(ev).toContainEqual({ type: 'mail.new', id: rep.mailId, cat: 'report' });
    const box = (await s.port.mail())!;
    const mail = box.mails.find((x) => x.id === rep.mailId)!;
    expect(mail.cat).toBe('report');
    expect(mail.report?.id).toBe(rep.id);
    expect(mailTitle(mail)).toMatch(new RegExp(`^(Victory|Defeat) · .+ Lv\\.${beast.lv}$`));
    expect(mailTitle(mail)).not.toContain('@');
    expect(s.c.mailUnread).toBe(2);
    // the structured report: one row per troop type sent, spoils only on a win
    const v = reportView(mail.report!);
    expect(v.win).toBe(rep.win);
    expect(v.mine.rows.map((r) => [r.k, r.total])).toEqual([
      ['shield', 60],
      ['lance', 60],
      ['bow', 60],
    ]);
    expect(v.spoils != null).toBe(rep.win);
  });

  it('explore → chapter found → choice applies its city effect and mails the next lead', async () => {
    const s = setup();
    const m = await s.port.send({ k: 'explore', tid: siteId(0) });
    expect(m).not.toBeNull();
    const found = runMarches(s, (ev) => ev.some((e) => e.type === 'story.found'));
    expect(found).toContainEqual({ type: 'story.found', ch: 0 });
    expect(s.c.world.story.pending).toContain(0);
    const workers = s.c.workers.length;
    const hope = s.c.hope;
    const r = await s.port.choose(0, 1);
    expect(r).not.toBeNull();
    expect(r!.art?.set).toBe('light');
    expect(s.c.workers.length).toBe(workers + (r!.effect.survivors ?? 0));
    expect(s.c.hope).toBe(Math.min(100, hope + (r!.effect.hope ?? 0)));
    expect(s.c.world.story.choice[0]).toBe(1);
    // choosing twice is refused
    expect(await s.port.choose(0, 0)).toBeNull();
    const back = runMarches(s);
    expect(back.map((e) => e.type)).toContain('march.done');
    const titles = (await s.port.mail())!.mails.map((x) => x.title);
    expect(titles).toContain('mail.story.lead.title');
    expect(titles).toContain('mail.story.found.title');
    const story = (await s.port.mail())!.mails.find((x) => x.title === 'mail.story.found.title')!;
    expect(story.scene).toBe(0);
    expect(mailTitle(story)).toBe('Chapter 1: The Silent Lighthouse');
  });

  it('fishing: cast spends bait, an early reel is refused, a timed one lands the fish', async () => {
    const s = setup();
    const bait = s.c.bait;
    const cast = (await s.port.cast())!;
    expect(cast.id).toMatch(/^f\d+$/);
    expect(cast.fish).toBeGreaterThanOrEqual(0);
    expect(cast.fish).toBeLessThan(FISH.length);
    expect(s.c.bait).toBe(bait - 1);
    expect(s.c.world.cast?.id).toBe(cast.id);
    // reeling in faster than the reel allows is refused; the cast stays open
    s.clock.now = cast.biteAt + 100;
    expect(await s.port.resolve(cast.id, true)).toBeNull();
    expect(s.toasts.length).toBeGreaterThan(0);
    expect(s.c.world.cast?.id).toBe(cast.id);
    s.clock.now = cast.biteAt + minReelMs() + 10;
    const r = (await s.port.resolve(cast.id, true))!;
    expect(r.ok).toBe(true);
    expect(r.fish).toBe(cast.fish);
    expect(s.c.world.fish[cast.fish]).toBe(1);
    expect(s.c.st2.fish).toBe(1);
    expect(s.c.world.cast).toBeNull();
  });

  it('fishing: a lost fish resolves without a catch; bait can be bought with gems', async () => {
    const s = setup();
    const cast = (await s.port.cast())!;
    const r = (await s.port.resolve(cast.id, false))!;
    expect(r.ok).toBe(false);
    expect(s.c.st2.fish ?? 0).toBe(0);
    s.c.gems = 40;
    const before = s.c.bait;
    expect(await s.port.buyBait()).toBe(true);
    expect(s.c.bait).toBe(before + WORLD.fishing.bait.buy.n);
    expect(s.c.gems).toBe(40 - WORLD.fishing.bait.buy.gems);
    expect(await s.port.buyBait()).toBe(false);
  });

  it('mail: read, claim once, claim all', async () => {
    const s = setup();
    const welcome = (await s.port.mail())!.mails[0]!;
    const gems = s.c.gems;
    const got = (await s.port.claimMail(welcome.id))!;
    expect(got).toEqual(welcome.attachments);
    expect(s.c.gems).toBe(gems + (got.g ?? 0));
    expect(s.c.mailUnread).toBe(0);
    expect(await s.port.claimMail(welcome.id)).toBeNull();
    expect((await s.port.claimAllMail())!.ids).toEqual([]);
  });
});

// ------------------------------------------------------------------ events

describe('world events', () => {
  it('the same event from an answer and the socket is announced once', () => {
    const d = new EventDedup(3);
    const a: GameEvent = { type: 'march.done', id: 'k1', k: 'gather', res: { w: 5 }, art: null };
    const b: GameEvent = { type: 'march.updated', id: 'k1', k: 'gather', st: 'work' };
    const o: GameEvent = { type: 'army.healed', n: 3 };
    expect(d.fresh([a, b, o])).toEqual([a, b, o]);
    expect(d.fresh([a, o])).toEqual([o]);
    expect(d.fresh([{ type: 'march.updated', id: 'k1', k: 'gather', st: 'back' }]).length).toBe(1);
    expect(worldEventKey({ type: 'story.found', ch: 2 })).toBe('sf:2');
    expect(worldEventKey({ type: 'mail.new', id: 'm4', cat: 'system' })).toBe('mn:m4');
    // bounded: the oldest key is forgotten
    d.fresh([
      { type: 'story.found', ch: 0 },
      { type: 'story.found', ch: 1 },
    ]);
    expect(d.fresh([a]).length).toBe(1);
  });
});

// ------------------------------------------------------------------ view models

describe('world view models', () => {
  it('map objects put home last; a tap picks the nearest object in reach', () => {
    const s = setup();
    const list = mapObjects(s.c.worldInfo, s.c.world, s.port);
    expect(list.at(-1)!.k).toBe('home');
    expect(list.filter((o) => o.k === 'site').length).toBe(5);
    const home = list.at(-1)!;
    expect(pickObj(list, home.x + 4, home.y - 4, 1)?.id).toBe('home');
    expect(pickObj(list, -9999, -9999, 1)).toBeNull();
  });

  it('march rows show the stage, progress and RECALL only while marching out or working', async () => {
    const s = setup();
    const node = nearest(s, (o) => o.k === 'node');
    await s.port.send({ k: 'gather', tid: node.id, n: { shield: 10, lance: 0, bow: 0 }, hero: null });
    s.clock.now += 1000;
    const [row] = marchRows(s.c.worldInfo, s.c.world, s.port.objects(), s.clock.now);
    expect(row!.label).toMatch(/^Marching to /);
    expect(row!.pct).toBeGreaterThan(0);
    expect(row!.recall).toBe(true);
    await s.port.recall(row!.id);
    expect(marchRows(s.c.worldInfo, s.c.world, s.port.objects(), s.clock.now)[0]!.recall).toBe(false);
  });

  it('cards: a beast offers ATTACK with its threat, a site EXPLORE, home PEACE SHIELD and ENTER CITY', () => {
    const s = setup();
    const list = mapObjects(s.c.worldInfo, s.c.world, s.port);
    const ctx = { c: s.c, info: s.c.worldInfo, D: s.c.world, now: s.clock.now };
    const beast = list.find((o) => o.k === 'beast')!;
    expect(cardView(ctx, beast).actions.map((a) => a.a)).toContain('attack');
    const site = list.find((o) => o.k === 'site' && o.ch === 0)!;
    expect(cardView(ctx, site).actions.map((a) => a.a)).toContain('explore');
    const home = list.find((o) => o.k === 'home')!;
    // M6: the Peace Shield sits on my city's card
    expect(cardView(ctx, home).actions.map((a) => a.a)).toEqual(['troops', 'shield', 'town']);
  });

  it('the march dialog scales troops down to the cap and reports power and threat', () => {
    expect(capCounts({ shield: 300, lance: 100, bow: 0 }, 200)).toEqual({ shield: 150, lance: 50, bow: 0 });
    expect(capCounts({ shield: 10, lance: 10, bow: 10 }, 200)).toEqual({ shield: 10, lance: 10, bow: 10 });
    const s = setup();
    troops(s.c, 1000);
    const beast = nearest(s, (o) => o.k === 'beast');
    const v = marchDialog({
      c: s.c,
      info: s.c.worldInfo,
      k: 'beast',
      o: beast,
      n: { shield: 1000, lance: 1000, bow: 1000 },
      hero: null,
      now: s.clock.now,
    });
    const total = v.rows.reduce((a, r) => a + r.n, 0);
    expect(total).toBeLessThanOrEqual(v.cap);
    expect(v.power).toBeGreaterThan(0);
    expect(v.threat).not.toBeNull();
    expect(v.sideLabel).toBe('Enemy Power');
    // attack and health of the army as picked: each type's share adds up to the total
    expect(v.atk).toBeGreaterThan(0);
    expect(v.hp).toBeGreaterThan(v.atk);
    expect(v.rows.reduce((a, r) => a + r.atk, 0)).toBe(v.atk);
    expect(v.rows.reduce((a, r) => a + r.hp, 0)).toBe(v.hp);
    // a lead hero raises both, and each hero shows its bonus
    s.c.army.heroes.bram = { lvl: 10, stars: 2, shards: 0 };
    const led = marchDialog({
      c: s.c,
      info: s.c.worldInfo,
      k: 'beast',
      o: beast,
      n: { shield: 1000, lance: 1000, bow: 1000 },
      hero: 'bram',
      now: s.clock.now,
    });
    expect(led.atk).toBeGreaterThan(v.atk);
    expect(led.hp).toBeGreaterThan(v.hp);
    const bram = led.heroes.find((x) => x.id === 'bram')!;
    expect(bram.atk).toBeGreaterThan(0);
    expect(bram.hp).toBeGreaterThan(0);
    expect(bram.hp).toBeLessThan(bram.atk);
  });

  it('mail params: an @ value is itself a key; reward mail shows under SYSTEM', () => {
    expect(resolveParams({ target: '@world.beast.wolf', lv: 3 })).toEqual({
      target: 'Frost Wolf Pack',
      lv: 3,
    });
    expect(mailTitle({ title: 'mail.story.lead.title', params: { ch: '@story.c1.title' } })).toContain(
      'The Iron Orchard',
    );
    expect(mailTabOf('reward')).toBe('system');
    const mk = (id: string, cat: string): MailWire =>
      ({ id, cat, title: 'mail.welcome.title', body: '', params: null }) as unknown as MailWire;
    const mails = [mk('a', 'report'), mk('b', 'reward'), mk('c', 'system'), mk('d', 'alliance')];
    expect(filterMail(mails, 'system').map((m) => m.id)).toEqual(['b', 'c']);
    expect(filterMail(mails, 'all').length).toBe(4);
    expect(
      sumAttachments([{ attachments: { g: 5, w: 10 } }, { attachments: { g: 3 } }] as MailWire[]),
    ).toEqual({
      g: 8,
      w: 10,
    });
  });

  it('story rows and the codex follow progress; odds are shown before casting', () => {
    const s = setup();
    const rows = storyRows(s.c.world, 1);
    expect(rows.length).toBe(5);
    expect(rows[0]!.btn?.act).toBe('map');
    expect(rows[1]!.status).toBe('Locked');
    s.c.world.story.done.push(0);
    expect(storyRows(s.c.world, 1)[1]!.status).toMatch(/Furnace Lv\.2/);
    s.c.world.arts.push('lamp' as never);
    const sets = codexSets(s.c.world.arts);
    expect(sets.length).toBe(4);
    expect(oddsText(1)).toMatch(/^Odds: Frost Minnow \d+% · /);
    expect(oddsText(1)).toContain('Golden Koi');
  });

  it('a locked story site says which chapter opens it', () => {
    const s = setup();
    expect(siteLabel(s.c.world, { ch: 2, x: 0, y: 0 }, 30)).toEqual({
      st: 'locked',
      sub: 'Complete Chapter 2 first',
    });
  });

  it('stars a beatable camp and a resource near home; none for a camp the troops cannot beat', () => {
    const s = setup();
    const list = mapObjects(s.c.worldInfo, s.c.world, s.port);
    const home = s.c.worldInfo.home;
    expect(suggestTargets(list, home, 0, s.clock.now).map((id) => list.find((o) => o.id === id)!.k)).toEqual([
      'node',
    ]);
    const goals = suggestTargets(list, home, 1e9, s.clock.now);
    expect(goals.map((id) => list.find((o) => o.id === id)!.k)).toEqual(['beast', 'node']);
    // the closest beast camp of all, since every camp is easy
    const beasts = list.filter((o) => o.k === 'beast');
    const d = (o: { x: number; y: number }) => Math.hypot(o.x - home.x, o.y - home.y);
    expect(d(list.find((o) => o.id === goals[0])!)).toBe(Math.min(...beasts.map(d)));
  });

  it('search finds the nearest object of a kind at the level asked, or the closest level', () => {
    const s = setup();
    const list = mapObjects(s.c.worldInfo, s.c.world, s.port);
    const home = s.c.worldInfo.home;
    const b = findTarget(list, home, 'beast', 1, s.clock.now)!;
    expect(b.k).toBe('beast');
    const lvs = list.flatMap((o) => (o.k === 'beast' ? [o.o.lv] : []));
    if (lvs.includes(1)) expect(b.k === 'beast' && b.o.lv).toBe(1);
    const top = Math.max(...lvs);
    const hi = findTarget(list, home, 'beast', 999, s.clock.now)!;
    expect(hi.k === 'beast' && hi.o.lv).toBe(top);
    const wood = findTarget(list, home, 'wood', 1, s.clock.now)!;
    expect(wood.k === 'node' && wood.o.t).toBe('wood');
    expect(findTarget([], home, 'coal', 1, s.clock.now)).toBeNull();
  });

  it('saved places: newest first, the same spot moves up, at most the cap', () => {
    let list = addBookmark([], { name: 'A', x: 0, y: 0 });
    list = addBookmark(list, { name: 'B', x: 500, y: 0 });
    list = addBookmark(list, { name: 'A again', x: 10, y: 5 });
    expect(list.map((m) => m.name)).toEqual(['A again', 'B']);
    for (let i = 0; i < 40; i++) list = addBookmark(list, { name: `P${i}`, x: 1000 + i * 100, y: 0 });
    expect(list).toHaveLength(BOOKMARK_CAP);
    expect(list[0]!.name).toBe('P39');
    expect(coordText(1234, 456)).toBe('X 123 · Y 46');
  });

  it('a chief without a name gets the same stand-in name every time', () => {
    const a = unnamedChief('3f1c-aa');
    expect(a).toMatch(/^Chief \d{4}$/);
    expect(unnamedChief('3f1c-aa')).toBe(a);
    expect(unnamedChief('77-bb')).not.toBe(a);
  });
});

// ------------------------------------------------------------------ replay and reel

describe('replay and reel', () => {
  it('replay units are seeded by the report and match its counts', () => {
    expect(REPLAY_SEC).toBe(5.2);
    const rep = { seed: 7, win: true, mine: { shield: 30, lance: 0, bow: 0 } } as never;
    expect(replaySeed(rep)).toBe(replaySeed(rep));
    const cnt = { shield: 30, lance: 10, bow: 0 };
    const lost = { shield: 15, lance: 0, bow: 0 };
    const a = replayUnits(-1, cnt, lost, mulberry32(1));
    expect(replayUnits(-1, cnt, lost, mulberry32(1))).toEqual(a);
    expect(a.filter((u) => u.k === 'bow')).toEqual([]);
    expect(a.some((u) => u.dieAt < 99)).toBe(true);
    expect(a.some((u) => u.dieAt === 99)).toBe(true);
  });

  it('holding the line raises the zone; progress grows only while the fish is inside', () => {
    const s = freshReel();
    const z0 = s.zone;
    for (let i = 0; i < 10; i++) reelStep(s, 0.05, true, 1, () => 0.5);
    expect(s.zone).toBeGreaterThan(z0);
    const t = freshReel();
    t.fx = t.zone + WORLD.fishing.reel.zone / 2;
    const p0 = t.prog;
    reelStep(t, 0.05, false, 0, () => 0.5);
    expect(t.prog).toBeGreaterThan(p0);
  });
});

// ------------------------------------------------------------------ save and sync

describe('world persistence and reconcile', () => {
  it('the local save keeps marches, mail, story, bait and tokens', async () => {
    const s = setup();
    await s.port.send({ k: 'explore', tid: siteId(0) });
    s.c.tokens = 12;
    s.c.bait = 4;
    s.c.st2.fish = 3;
    const save = JSON.parse(JSON.stringify(snapshot(s.c))) as ReturnType<typeof snapshot>;
    const r = restore(save, nullPresenter()).city;
    expect(r.world.marches.map((m) => m.tid)).toEqual(['site:0']);
    expect(r.lw?.mail.length).toBe(1);
    expect(r.tokens).toBe(12);
    expect(r.bait).toBe(4);
    expect(r.st2.fish).toBe(3);
  });

  it('an M3 save without world data starts a fresh world with the welcome mail', () => {
    const s = setup();
    const save = snapshot(s.c);
    delete save.world;
    delete save.lw;
    delete save.tokens;
    delete save.bait;
    delete save.st2;
    const r = restore(save, nullPresenter()).city;
    expect(r.world.marches).toEqual([]);
    expect(r.bait).toBe(8);
    ensureLocalWorld(r);
    expect(r.lw!.mail.map((m) => m.title)).toEqual(['mail.welcome.title']);
  });

  it('reconcile takes marches, story, bait, tokens and the unread count from the server', () => {
    const s = setup();
    const c = new City(4242, nullPresenter(), 'production');
    c.now = () => T0;
    c.serverAuth = true;
    s.c.world.story.pending.push(1);
    s.c.tokens = 40;
    s.c.bait = 2;
    s.c.mailUnread = 5;
    s.c.st2.marches = 9;
    const p = payloadOf(s.c, T0);
    applyServerState(c, p, { full: true });
    expect(c.world.story.pending).toEqual([1]);
    expect(c.tokens).toBe(40);
    expect(c.bait).toBe(2);
    expect(c.mailUnread).toBe(5);
    expect(c.st2.marches).toBe(9);
    expect(c.worldInfo.slots).toBe(s.c.worldInfo.slots);
  });
});
