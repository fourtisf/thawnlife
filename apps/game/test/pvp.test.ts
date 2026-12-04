/**
 * M6 PvP on the client: the world map cards (my city, other chiefs, prototype rivals), the raid
 * dialog's enemy power, local scouting and raids on rivals, NPC raids on my city, the save, and the
 * Rankings and arena view-models.
 */
import { describe, expect, it } from 'vitest';
import { PVP, t } from '@thawline/content';
import {
  armyPower,
  mulberry32,
  troopCount,
  type ArenaBody,
  type CityTile,
  type GameEvent,
  type IncomingRaid,
  type PvpEvent,
  type RankBody,
  type RankRow,
  type RivalDef,
  type ScoutReport,
} from '@thawline/shared';
import {
  arenaTickets,
  arenaView,
  cityCard,
  homePvp,
  raidEnemyPower,
  rankView,
  rivalCard,
  scoutView,
} from '../src/hud/pvp-model';
import { fmtN, fmtT } from '../src/hud/format';
import {
  cardView,
  dialogCap,
  mailTitle,
  mapObjects,
  marchDialog,
  raidTarget,
  reportView,
} from '../src/hud/world-model';
import { LocalPvpPort } from '../src/net/pvp-port';
import { LocalWorldPort } from '../src/net/world-port';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { ensureLocalPvp, noPvp, raiseLocalShield, rivalNow, updRaids } from '../src/sim/pvp';
import { restore, snapshot } from '../src/sim/save';
import { ensureLocalWorld, protoMapOf, settleLocalWorld } from '../src/sim/world';

const T0 = 1_780_000_000_000;
const MIN = 60_000;

function setup(profile: 'production' | 'demo' = 'production', seed = 4242) {
  const toasts: string[] = [];
  const fx: Presenter = { ...nullPresenter(), toast: (h) => void toasts.push(h) };
  const c = new City(seed, fx, profile);
  const clock = { now: T0 };
  c.now = () => clock.now;
  c.army.afkAt = T0;
  c.army.energyAt = T0;
  c.world.baitAt = T0;
  ensureLocalWorld(c);
  const pvpEvents: PvpEvent[] = [];
  const worldEvents: GameEvent[] = [];
  c.onPvpEvent = (e) => void pvpEvents.push(e);
  c.onWorldEvents = (e) => void worldEvents.push(...e);
  let saves = 0;
  const port = new LocalPvpPort(c, () => saves++, mulberry32(7));
  const world = new LocalWorldPort(c, () => undefined, mulberry32(11));
  return { c, toasts, clock, port, world, pvpEvents, worldEvents, saves: () => saves };
}

type Setup = ReturnType<typeof setup>;

const troops = (c: City, n: number) => {
  for (const k of ['shield', 'lance', 'bow'] as const) c.army.troops[k][0] = n;
};

/** A rival that never raises a shield (prototype `sh: false`). */
const openRival = (s: Setup): RivalDef => protoMapOf(s.c.seed).rivals.find((r) => !r.sh)!;
/** A rival behind its shield right now. */
const shieldedRival = (s: Setup): RivalDef | undefined =>
  protoMapOf(s.c.seed).rivals.find(
    (r) => r.sh && Math.floor(s.clock.now / PVP.rival.shieldPeriodMs) % 2 === 0,
  );

/** Run the local settle until every march is home, jumping the clock between steps. */
function runMarches(s: Setup): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < 12 && s.c.world.marches.length; i++) {
    const next = s.c.world.marches
      .flatMap((m) => [m.ta, m.tw, m.tb])
      .filter((x): x is number => x != null && x > s.clock.now)
      .sort((a, b) => a - b)[0];
    if (next != null) s.clock.now = next + 1;
    all.push(...settleLocalWorld(s.c));
  }
  return all;
}

const tile = (o: Partial<CityTile> = {}): CityTile => ({
  slot: 7,
  x: 900,
  y: 900,
  name: 'Brenna',
  power: 12_345,
  furnaceLvl: 6,
  chiefLv: 5,
  me: false,
  id: 'p2',
  tag: 'WLF',
  protectedUntil: 0,
  ...o,
});

const report = (o: Partial<ScoutReport> = {}): ScoutReport => ({
  id: 'p2',
  name: 'Brenna',
  tag: 'WLF',
  at: T0,
  fl: 6,
  power: 12_345,
  troops: { shield: [40, 0, 0, 0], lance: [10, 0, 0, 0], bow: [0, 0, 0, 0] },
  armyPow: 777,
  stock: { w: 1200, c: 300, m: 450 },
  towers: 2,
  ...o,
});

// ------------------------------------------------------------------ cards

describe('PvP cards', () => {
  it('my city: newbie protection, Peace Shield, none; a raid on its way shows its countdown', () => {
    const p = noPvp();
    expect(homePvp(p, T0)).toMatchObject({ protectedNow: false, tip: null, status: { cls: 'bad' } });
    p.newbieUntil = T0 + 3600_000;
    const nb = homePvp(p, T0);
    expect(nb.protectedNow).toBe(true);
    expect(nb.status.text).toBe(t('pvp.home.newbie', { t: fmtT(3600) }));
    // attacking ends protection: the card says so
    expect(nb.tip).toBe(t('pvp.home.tip'));
    p.newbieUntil = 0;
    p.shieldUntil = T0 + 90_000;
    expect(homePvp(p, T0).status.text).toBe(t('pvp.home.shield', { t: fmtT(90) }));
    const raid: IncomingRaid = {
      id: 'r1',
      from: { id: 'p9', name: 'Vex', tag: 'ASH' },
      x: 1,
      y: 1,
      t0: T0,
      ta: T0 + 45_000,
      n: 30,
    };
    p.incoming = [raid];
    // the shield outlasts the raid: it will turn back
    expect(homePvp(p, T0).tip).toBe(t('pvp.home.incomingShielded', { who: '[ASH] Vex' }));
    p.shieldUntil = 0;
    expect(homePvp(p, T0).tip).toBe(t('pvp.home.incoming', { who: '[ASH] Vex', t: fmtT(45) }));
  });

  it('my city card offers the Peace Shield for 120 gems', () => {
    const s = setup();
    const ctx = { c: s.c, info: s.c.worldInfo, D: s.c.world, now: T0 };
    const home = mapObjects(s.c.worldInfo, s.c.world, s.world).find((o) => o.k === 'home')!;
    const v = cardView(ctx, home);
    const sh = v.actions.find((a) => a.a === 'shield')!;
    expect(sh.cost).toEqual({ ic: 'gem', n: PVP.shield.gems });
    expect(v.status?.cls).toBe('bad');
  });

  it('another city: SCOUT and RAID unless protected or allied; army only from a fresh scout', () => {
    const base = {
      now: T0,
      myArmyPow: 500,
      away: '1:00 away',
      myTag: 'ICE',
      scoutAt: undefined,
      report: null,
    };
    const open = cityCard({ ...base, tile: tile() });
    expect(open.title).toBe('[WLF] Brenna');
    expect(open.target).toBe('p2');
    expect(open.actions.map((a) => a.a)).toEqual(['scout', 'raid']);
    expect(open.actions[0]!.cost).toEqual({ ic: 'meat', n: PVP.scout.meat });
    expect(open.tip).toBe(t('pvp.card.scoutFirst'));
    expect(open.loot).toBeNull();

    const prot = cityCard({ ...base, tile: tile({ protectedUntil: T0 + 60_000 }) });
    expect(prot.actions).toEqual([]);
    expect(prot.tip).toBe(t('pvp.card.protected', { t: fmtT(60) }));

    const ally = cityCard({ ...base, tile: tile({ tag: 'ICE' }) });
    expect(ally.actions).toEqual([]);
    expect(ally.tip).toBe(t('pvp.card.ally'));

    const rep = report({ at: T0 - 2 * MIN });
    const seen = cityCard({ ...base, tile: tile(), scoutAt: rep.at, report: rep });
    expect(seen.loot).toEqual({ w: 1200, c: 300, m: 450 });
    expect(seen.tip).toContain('50');
    // ten minutes on, the report is stale
    const stale = cityCard({ ...base, now: T0 + 9 * MIN, tile: tile(), scoutAt: rep.at, report: rep });
    expect(stale.loot).toBeNull();
    expect(stale.tip).toBe(t('pvp.card.scoutFirst'));
    // scouted on another device: the card knows, the report is in Mail
    const mailOnly = cityCard({ ...base, tile: tile(), scoutAt: T0 - MIN, report: null });
    expect(mailOnly.tip).toBe(t('pvp.card.scoutedMail'));
  });

  it('enemy power in the raid dialog needs a fresh scout', () => {
    const s = setup();
    const r = openRival(s);
    expect(raidEnemyPower(s.c, { kind: 'rival', r }, T0)).toBeNull();
    s.c.pvp.scouts[r.id] = T0;
    expect(raidEnemyPower(s.c, { kind: 'rival', r }, T0 + MIN)).toBe(
      armyPower(rivalNow(s.c, r, T0 + MIN).army),
    );
    expect(raidEnemyPower(s.c, { kind: 'rival', r }, T0 + PVP.scout.freshSec * 1000)).toBeNull();
    const rep = report();
    expect(raidEnemyPower(s.c, { kind: 'city', tile: tile(), report: rep }, T0 + MIN)).toBe(777);
    expect(raidEnemyPower(s.c, { kind: 'city', tile: tile(), report: rep }, T0 + 11 * MIN)).toBeNull();
    expect(raidEnemyPower(s.c, { kind: 'city', tile: tile(), report: null }, T0)).toBeNull();

    troops(s.c, 50);
    const dlg = (ep: number | null) =>
      marchDialog({
        c: s.c,
        info: s.c.worldInfo,
        k: 'pvp',
        o: raidTarget({ id: 'p2', x: 900, y: 900, title: '[WLF] Brenna', ep }),
        raid: { id: 'p2', x: 900, y: 900, title: '[WLF] Brenna', ep },
        n: { shield: 10, lance: 10, bow: 10 },
        hero: null,
        now: T0,
      });
    expect(dlg(null)).toMatchObject({ side: t('pvp.march.unknown'), threat: null, title: '[WLF] Brenna' });
    expect(dlg(4321).side).toBe(fmtN(4321));
    // my own protection ends when I attack: the dialog says so
    s.c.pvp.newbieUntil = T0 + 1000;
    expect(dlg(null).tip?.startsWith(t('pvp.march.ends'))).toBe(true);
  });

  it('a rival behind its shield offers nothing; an open one SCOUT and RAID', () => {
    const s = setup();
    const x = { now: T0, myArmyPow: 100, away: '', scoutAt: undefined };
    const r = openRival(s);
    expect(rivalCard(s.c, r, x).actions.map((a) => a.a)).toEqual(['scout', 'raid']);
    const sh = shieldedRival(s);
    if (sh) expect(rivalCard(s.c, sh, x)).toMatchObject({ actions: [], tip: t('pvp.card.shielded') });
  });
});

// ------------------------------------------------------------------ local rivals

describe('local PvP: rivals', () => {
  it('scouting costs 30 meat, leaves a report mail and shows the army on the card', async () => {
    const s = setup();
    const r = openRival(s);
    s.c.meat = 100;
    const res = await s.port.scout(r.id);
    expect(res?.report).toMatchObject({ id: r.id, name: r.name, at: T0 });
    expect(s.c.meat).toBe(70);
    expect(s.c.pvp.scouts[r.id]).toBe(T0);
    const mail = s.c.lw!.mail.find((m) => m.id === res!.mailId)!;
    expect(mail).toMatchObject({ cat: 'report', title: 'mail.scout.title' });
    expect(mail.scout?.troops).toEqual(rivalNow(s.c, r, T0).army);
    expect(s.saves()).toBe(1);
    const card = rivalCard(s.c, r, { now: T0, myArmyPow: 100, away: '', scoutAt: s.c.pvp.scouts[r.id] });
    expect(card.tip).toContain(String(troopCount(rivalNow(s.c, r, T0).army)));
    expect(scoutView(mail.scout!, T0 + 11 * MIN).fresh).toBe(t('scout.stale', { t: fmtT(600) }));

    s.c.meat = 10;
    expect(await s.port.scout(r.id)).toBeNull();
    expect(s.toasts.at(-1)).toBe(t('net.error.not_enough_resources'));
  });

  it('a rival behind its shield cannot be scouted or raided', async () => {
    const s = setup();
    const sh = shieldedRival(s);
    if (!sh) return;
    s.c.meat = 100;
    expect(await s.port.scout(sh.id)).toBeNull();
    expect(s.toasts.at(-1)).toBe(t('net.error.target_protected'));
    expect(s.c.meat).toBe(100);
  });

  it('a raid marches, fights with the shared rules on arrival, reports and comes home', async () => {
    const s = setup();
    const r = openRival(s);
    troops(s.c, 400);
    s.c.pvp.shieldUntil = T0 + 3600_000;
    const k = Math.floor(dialogCap(s.c) / 3);
    const sent = await s.port.raid({ id: r.id, n: { shield: k, lance: k, bow: k }, hero: null });
    expect(sent?.march).toMatchObject({ k: 'pvp', tid: r.id, who: { name: r.name, tag: r.tag } });
    // attacking ends my own shield
    expect(sent?.ended).toBe(true);
    expect(s.c.pvp.shieldUntil).toBeLessThanOrEqual(T0);
    expect(Object.keys(s.c.lpvp!.raids)).toHaveLength(1);
    const ev = runMarches(s);
    const rep = ev.find((e) => e.type === 'report.new');
    expect(rep).toBeTruthy();
    const mail = s.c.lw!.mail.find((m) => m.report?.kind === 'pvp')!;
    expect(mail.title).toMatch(/^mail\.report\.pvp\.(win|lose)\.title$/);
    expect(mail.params).toMatchObject({ name: r.name, tag: r.tag });
    const v = reportView(mail.report!);
    expect(v.enemyLabel).toBe(t('report.pvp.enemy'));
    // the rival remembers the raid; the raid is forgotten once the march is home
    expect(s.c.lpvp!.rivals[r.id]).toBeTruthy();
    expect(s.c.world.marches).toHaveLength(0);
    expect(s.c.lpvp!.raids).toEqual({});
  });

  it('a raid refused by the rules sends nothing', async () => {
    const s = setup();
    troops(s.c, 0);
    const r = openRival(s);
    expect(await s.port.raid({ id: r.id, n: { shield: 10, lance: 0, bow: 0 }, hero: null })).toBeNull();
    expect(s.c.world.marches).toHaveLength(0);
    expect(s.toasts.length).toBe(1);
  });
});

// ------------------------------------------------------------------ NPC raids

describe('local PvP: NPC raids', () => {
  const armed = () => {
    const s = setup('demo');
    s.c.army.chiefLv = PVP.npcRaid.chiefLv;
    return s;
  };

  it('need the War Camp or Chief Lv.4, and none with production pacing', () => {
    const s = setup('production');
    s.c.army.chiefLv = 10;
    updRaids(s.c, 1e6);
    expect(s.c.pvp.incoming).toEqual([]);
    const d = setup('demo');
    updRaids(d.c, 1e6);
    expect(d.c.pvp.incoming).toEqual([]);
  });

  it('set off after the interval with a 45 s warning, then land: a report and a banner event', () => {
    const s = armed();
    const iv = s.c.pacing.npcRaidIntervalSec!;
    updRaids(s.c, iv[0] - 1);
    expect(s.c.pvp.incoming).toEqual([]);
    updRaids(s.c, 2);
    const raid = s.c.pvp.incoming[0]!;
    expect(raid.ta - raid.t0).toBe(PVP.npcRaid.warnSec * 1000);
    expect(raid.id).toMatch(/^npc:/);
    expect(s.pvpEvents).toEqual([{ type: 'raid.incoming', raid }]);
    // the next one is 7–12 minutes of play away
    expect(ensureLocalPvp(s.c).raidT).toBeGreaterThanOrEqual(iv[0]);
    expect(ensureLocalPvp(s.c).raidT).toBeLessThanOrEqual(iv[1]);

    troops(s.c, 0);
    s.c.wood = 5000;
    s.c.coal = 2000;
    s.c.meat = 3000;
    s.clock.now = raid.ta;
    updRaids(s.c, 0.1);
    expect(s.c.pvp.incoming).toEqual([]);
    expect(s.worldEvents.map((e) => e.type)).toEqual(['raid.defended', 'report.new', 'mail.new']);
    const d = s.worldEvents[0] as Extract<GameEvent, { type: 'raid.defended' }>;
    // nobody home: the raiders take a share of the stock
    expect(d.raided).toBe(true);
    expect(s.c.wood).toBe(5000 - d.lost.w);
    expect(d.lost.w).toBeGreaterThan(0);
    const mail = s.c.lw!.mail[0]!;
    expect(mail.title).toBe('mail.report.def.raided.title');
    expect(mail.report).toMatchObject({ id: `${raid.id}:d`, kind: 'def', win: false });
    const v = reportView(mail.report!);
    expect(v.head).toBe(t('report.def.raided'));
    expect(v.lost).toEqual(d.lost);
  });

  it('a strong garrison holds and loses nothing', () => {
    const s = armed();
    troops(s.c, 3000);
    updRaids(s.c, 1e4);
    const raid = s.c.pvp.incoming[0]!;
    s.c.wood = 5000;
    s.clock.now = raid.ta + 1;
    updRaids(s.c, 0.1);
    const d = s.worldEvents[0] as Extract<GameEvent, { type: 'raid.defended' }>;
    expect(d.raided).toBe(false);
    expect(s.c.wood).toBe(5000);
    expect(s.c.lw!.mail[0]!.title).toBe('mail.report.def.held.title');
  });

  it('the Peace Shield costs gems, turns a raid back and keeps new ones away', async () => {
    const s = armed();
    updRaids(s.c, 1e4);
    expect(s.c.pvp.incoming).toHaveLength(1);
    s.c.gems = 50;
    expect(await s.port.shield()).toBeNull();
    expect(s.toasts.at(-1)).toBe(t('net.error.not_enough_gems'));
    s.c.gems = 300;
    const until = await s.port.shield();
    expect(until).toBe(T0 + PVP.shield.sec * 1000);
    expect(s.c.gems).toBe(300 - PVP.shield.gems);
    expect(s.c.pvp.incoming).toEqual([]);
    expect(s.pvpEvents.at(-1)?.type).toBe('raid.cancelled');
    // it stacks
    expect(raiseLocalShield(s.c)).toBe(T0 + 2 * PVP.shield.sec * 1000);
    updRaids(s.c, 1e4);
    expect(s.c.pvp.incoming).toEqual([]);
  });

  it('NPC raids roll on the city RNG, never Math.random (same seed, same raid)', () => {
    const a = armed();
    const b = armed();
    a.c.rand = mulberry32(5);
    b.c.rand = mulberry32(5);
    updRaids(a.c, 1e4);
    updRaids(b.c, 1e4);
    expect(a.c.pvp.incoming).toEqual(b.c.pvp.incoming);
  });
});

// ------------------------------------------------------------------ save

describe('PvP save', () => {
  it('keeps the shield, scouts, the raid warning and what rivals remember', async () => {
    const s = setup('demo');
    const r = openRival(s);
    s.c.meat = 100;
    await s.port.scout(r.id);
    s.c.pvp.shieldUntil = T0 + 1000;
    ensureLocalPvp(s.c).rivals[r.id] = { dmg: 0.2, loot: 0.1, t: T0 };
    ensureLocalPvp(s.c).raidT = 123;
    s.c.pvp.incoming = [
      {
        id: 'npc:9',
        from: { id: r.id, name: r.name, tag: r.tag },
        x: 1,
        y: 2,
        t0: T0,
        ta: T0 + 45_000,
        n: 9,
      },
    ];
    const save = JSON.parse(JSON.stringify(snapshot(s.c))) as ReturnType<typeof snapshot>;
    const c = restore(save, nullPresenter()).city;
    expect(c.pvp).toEqual(s.c.pvp);
    expect(c.lpvp).toEqual(s.c.lpvp);
  });

  it('an M5 save without PvP data starts unprotected with nothing remembered', () => {
    const s = setup('demo');
    const save = snapshot(s.c);
    delete save.pvp;
    delete save.lpvp;
    const c = restore(save, nullPresenter()).city;
    expect(c.pvp).toEqual(noPvp());
    expect(c.lpvp).toBeNull();
    // the first NPC raid waits the full interval
    expect(ensureLocalPvp(c).raidT).toBe(c.pacing.npcRaidIntervalSec![0]);
  });
});

// ------------------------------------------------------------------ mail

describe('PvP mails', () => {
  it('season reward, raid and scout mails resolve their @ params as i18n keys', () => {
    expect(
      mailTitle({ title: 'mail.season.title', params: { n: 3, board: '@rank.board.arena', rank: 7 } }),
    ).toBe('Season 3 · Cross-Server Arena #7');
    expect(
      mailTitle({ title: 'mail.report.pvp.win.title', params: { name: 'Brenna', tag: '@pvp.noTag' } }),
    ).toBe(t('mail.report.pvp.win.title', { name: 'Brenna', tag: t('pvp.noTag') }));
    expect(mailTitle({ title: 'mail.scout.title', params: { name: 'Brenna', tag: 'WLF' } })).toBe(
      'Scout report · [WLF] Brenna',
    );
  });
});

// ------------------------------------------------------------------ rankings and arena

const rrow = (rank: number, o: Partial<RankRow> = {}): RankRow => ({
  rank,
  id: 'p' + rank,
  name: 'Chief ' + rank,
  tag: rank % 2 ? 'ICE' : null,
  value: 100_000 - rank,
  lv: 10,
  state: null,
  me: false,
  ...o,
});

const rankBody = (o: Partial<RankBody> = {}): RankBody => ({
  board: 'power',
  season: 3,
  endsAt: T0 + 2 * 86_400_000,
  stateId: 219,
  rows: Array.from({ length: 50 }, (_, i) => rrow(i + 1)),
  me: null,
  rewards: [
    { from: 1, to: 1, g: 1000 },
    { from: 2, to: 10, g: 300 },
  ],
  ...o,
});

describe('Rankings view', () => {
  it('top 50 with my row pinned below when I am further down', () => {
    const me = rrow(121, { id: 'me', name: 'Ada', me: true });
    const v = rankView(rankBody({ me }), T0, 'Ada');
    expect(v.rows).toHaveLength(50);
    expect(v.rows[0]!.cls).toBe('top0');
    expect(v.pinned).toMatchObject({ rank: 121, me: true, name: 'Ada' });
    expect(v.me).toBe(
      t('rank.me', { rank: 121, name: '[ICE] Ada', v: t('rank.power', { v: fmtN(99_879) }) }),
    );
    expect(v.kicker).toBe(t('rank.kicker', { n: 219, t: fmtT(48 * 3600) }));
    expect(v.rewards).toEqual([
      { rank: t('rank.reward.one', { from: 1 }), g: 1000 },
      { rank: t('rank.reward.band', { from: 2, to: 10 }), g: 300 },
    ]);
  });

  it('my row inside the top 50 is highlighted, not pinned; unranked says so', () => {
    const rows = Array.from({ length: 50 }, (_, i) => rrow(i + 1, i === 4 ? { me: true } : {}));
    const v = rankView(rankBody({ rows, me: rows[4]! }), T0, 'x');
    expect(v.pinned).toBeNull();
    expect(v.rows.filter((r) => r.me).map((r) => r.rank)).toEqual([5]);
    expect(rankView(rankBody(), T0, 'Ada').me).toBe(t('rank.meNone', { name: 'Ada' }));
  });

  it('alliance and cross-state arena boards', () => {
    const al = rankView(rankBody({ board: 'alliance', rows: [rrow(1, { lv: 12 })] }), T0, '');
    expect(al.rows[0]!.sub).toBe(t('rank.members', { n: 12 }));
    const ar = rankView(
      rankBody({ board: 'arena', stateId: null, rows: [rrow(1, { state: 412, value: 1500 })] }),
      T0,
      '',
    );
    expect(ar.kicker).toBe(t('rank.kickerX', { t: fmtT(48 * 3600) }));
    expect(ar.rows[0]!.sub).toBe(t('rank.state', { n: 412 }));
    expect(ar.rows[0]!.value).toBe(t('rank.pts', { v: fmtN(1500) }));
  });
});

const arenaBody = (o: Partial<ArenaBody> = {}): ArenaBody => ({
  season: 3,
  endsAt: T0 + 86_400_000,
  points: 1000,
  rank: null,
  wins: 0,
  losses: 0,
  tickets: 2,
  ticketsAt: T0,
  ticketMax: 5,
  regenSec: 7200,
  team: ['lyra'],
  teamPow: 900,
  opps: [
    {
      id: 'bot:0:1',
      name: 'Grim',
      state: 412,
      pow: 800,
      heroes: [{ id: 'lyra', lvl: 1, stars: 1 }],
      bot: true,
      pts: 990,
    },
    { id: 'p7', name: 'Sela', state: 219, pow: 1400, heroes: [], bot: false, pts: 1100 },
  ],
  refreshAt: T0 + 5000,
  ...o,
});

describe('Arena view', () => {
  it('tickets refill on the server clock; FIGHT needs a team and a ticket', () => {
    const a = arenaBody();
    expect(arenaTickets(a, T0)).toEqual({ n: 2, next: T0 + 7200_000 });
    expect(arenaTickets(a, T0 + 7200_000 + 1)).toEqual({ n: 3, next: T0 + 2 * 7200_000 });
    expect(arenaTickets(a, T0 + 99 * 7200_000)).toEqual({ n: 5, next: null });
    const v = arenaView(a, T0);
    expect(v).toMatchObject({ rank: t('arena.unranked'), canFight: true, noTeam: false, refreshIn: 5 });
    expect(v.opps.map((o) => o.cls)).toEqual(['ember', 'ghost']);
    expect(v.opps[0]!.name).toBe(t('arena.opp', { state: 412, name: 'Grim' }));
    expect(arenaView(arenaBody({ team: [] }), T0)).toMatchObject({ canFight: false, noTeam: true });
    expect(arenaView(arenaBody({ tickets: 0 }), T0).canFight).toBe(false);
    expect(arenaView(arenaBody({ rank: 1234 }), T0).rank).toBe('#1,234');
  });
});
