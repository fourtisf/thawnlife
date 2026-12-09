import { describe, expect, it } from 'vitest';
import { DEMO_PACING, PRODUCTION_PACING, PVP } from '@thawline/content';
import {
  ArmyError,
  arenaBattle,
  arenaPoints,
  arenaTargets,
  armyBonus,
  botOpp,
  cloneTroops,
  defenceBonus,
  defenceReplay,
  mulberry32,
  newArmy,
  newObj,
  newRivalMemory,
  newWorld,
  newbieUntil,
  npcRaid,
  npcRaidsOn,
  plunder,
  protectedUntil,
  protoMap,
  raidBattle,
  raidBonus,
  raidRival,
  raidingRivals,
  raiseShield,
  rankReward,
  recallMarch,
  regenTickets,
  rivalArmy,
  rivalPow,
  rivalRecover,
  rivalRes,
  rivalShield,
  scoutFresh,
  seasonEnd,
  seasonOf,
  seasonStart,
  sendRaidMarch,
  settleWorld,
  starterTroops,
  tailwind,
  troopCount,
  addWounded,
  emptyTroops,
  type ArmyData,
  type March,
  type RaidResult,
  type RaidView,
  type RivalDef,
  type Troops,
  type WorldCtx,
  type WorldData,
  type WorldObj,
  type WorldWallet,
} from '../src';
import { loadProto } from './support/proto-world';
import { four, protoStarter, protoStarter6 } from './support/troops';

const T0 = 1_790_000_000_000;
const POW = 18_000;

const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    if (e instanceof ArmyError) return e.code;
    throw e;
  }
  return 'ok';
};

const nz = (x: Record<string, number> | null | undefined) =>
  x ? Object.fromEntries(Object.entries(x).filter(([, v]) => v)) : null;

interface Rig {
  ctx: WorldCtx;
  A: ArmyData;
  W: WorldWallet;
  D: WorldData;
  objs: Map<string, WorldObj>;
  rivals: RivalDef[];
}

const rig = (): Rig => {
  const map = protoMap(4242);
  const A = newArmy(T0);
  A.troops = protoStarter6();
  return {
    ctx: {
      now: T0,
      pacing: DEMO_PACING,
      vip: 0,
      campLv: 1,
      infirmaryLv: 0,
      furnaceLvl: 1,
      hutLv: 1,
      home: map.home,
      roadsLv: 0,
      ironLv: 0,
    },
    A,
    W: { wood: 0, coal: 0, meat: 0, gems: 0, alloy: 0, petFood: 0, tomes: 0, tokens: 0, bait: 0 },
    D: newWorld(T0, map.sites),
    objs: new Map(map.objs.map((d) => [d.id, newObj(d)])),
    rivals: map.rivals,
  };
};

const send = (r: Rig, rv: { id: string; x: number; y: number }, id = 'm1', rid = 'R1'): March =>
  sendRaidMarch(
    r.ctx,
    r.A,
    r.D,
    {
      rid,
      tid: rv.id,
      x: rv.x,
      y: rv.y,
      who: { name: 'Mara', tag: 'ICE' },
      n: { shield: 60, lance: 40, bow: 40 },
    },
    id,
    7,
  );

const settleAt = (r: Rig, t: number) => {
  r.ctx.now = t;
  return settleWorld(r.ctx, r.A, r.W, r.D, r.objs);
};

// ------------------------------------------------------------------ prototype rivals

describe('prototype rivals (local play) match the prototype', () => {
  const P = loadProto();
  (P.S as unknown as { seed: number }).seed = 4242;
  P.WM.gen();
  P.setPow(POW);
  const protoRivals = P.WM.objs.filter((o) => o.k === 'rival');
  const map = protoMap(4242);

  it('generates the same rivals', () => {
    expect(map.rivals.length).toBe(protoRivals.length);
    for (let i = 0; i < map.rivals.length; i++) {
      const a = map.rivals[i]!;
      const b = protoRivals[i]!;
      expect([a.x, a.y, a.f, a.fl, a.sh, a.tag]).toEqual([b.x, b.y, b.f, b.fl, b.sh, b.tag]);
    }
  });

  it('power, army, loot and shield (prototype WM.rivalPow / rivalArmy / rivalRes / rivalShield)', () => {
    const WM = P.WM as unknown as {
      rivalPow(o: unknown): number;
      rivalArmy(o: unknown): Troops;
      rivalRes(o: unknown): Record<string, number>;
      rivalShield(o: unknown): boolean;
    };
    for (const t of [T0, T0 + 777_777, T0 + 1_800_000 * 3 + 5]) {
      P.setNow(t);
      for (let i = 0; i < map.rivals.length; i++) {
        const a = map.rivals[i]!;
        const b = protoRivals[i]!;
        const mem = newRivalMemory(t);
        expect(rivalPow(a, POW, t)).toBe(WM.rivalPow(b));
        expect(four(rivalArmy(a, POW, t, mem))).toEqual(WM.rivalArmy(b));
        expect(rivalRes(a, POW, t, mem)).toEqual(WM.rivalRes(b));
        expect(rivalShield(a, t)).toBe(WM.rivalShield(b));
      }
    }
    // a weak Chief still meets rivals of at least 6000 × factor
    expect(rivalPow(map.rivals[0]!, 10, T0)).toBe(rivalPow(map.rivals[0]!, PVP.rival.minPow, T0));
  });

  it('damage and loot recover over 10 minutes (prototype rivalState)', () => {
    const s = { dmg: 0.6, loot: 0.5, t: T0 };
    rivalRecover(s, T0 + 300_000);
    expect(s.dmg).toBeCloseTo(0.1, 12);
    expect(s).toMatchObject({ loot: 0, t: T0 + 300_000 });
  });

  it('a raid on a rival: travel, battle, wounded, plunder and the rival remembers it', () => {
    const i = map.rivals.findIndex((x) => !x.sh);
    const a = map.rivals[i]!;
    const b = protoRivals[i]!;
    P.setNow(T0);
    P.S.troops = protoStarter();
    P.S.marches.length = 0;
    (P.S as unknown as { wm: { rv: Record<string, unknown> } }).wm.rv = {};
    const n = { shield: 60, lance: 40, bow: 40 };
    const ptr = { shield: [60, 0, 0, 0], lance: [40, 0, 0, 0], bow: [40, 0, 0, 0] };
    expect(P.sendMarch('pvp', b, ptr, null)).toBe(true);
    const pm = P.S.marches[0]!;

    const r = rig();
    const m = sendRaidMarch(
      r.ctx,
      r.A,
      r.D,
      { rid: 'R1', tid: a.id, x: a.x, y: a.y, who: { name: a.name, tag: a.tag }, n },
      'm1',
      1,
    );
    expect(Math.abs(m.ta - pm.ta)).toBeLessThanOrEqual(1);

    P.setNow(pm.ta);
    P.updMarches();
    expect(pm.st).toBe('back');

    const mem = newRivalMemory(m.ta);
    let res: RaidResult | null = null;
    r.ctx.raid = (rid) => {
      res ??= raidRival(a, mem, POW, m.tr, raidBonus(r.ctx, r.A, r.D, m.hero), m.ta);
      return { id: rid, status: 'done', result: res };
    };
    const out = settleAt(r, m.ta);
    expect(m.st).toBe('back');
    expect(four(m.tr)).toEqual(pm.tr);
    expect(four(r.A.wounded)).toEqual(P.S.wounded);
    expect(nz(m.res as Record<string, number>)).toEqual(nz(pm.res));
    const rv = (P.S as unknown as { wm: { rv: Record<string, { dmg: number; loot: number }> } }).wm.rv[b.id]!;
    expect(mem.dmg).toBeCloseTo(rv.dmg, 10);
    expect(mem.loot).toBeCloseTo(rv.loot, 10);
    expect(out.reports[0]).toMatchObject({ kind: 'pvp', win: res!.win, target: { t: 'city', lv: a.fl } });
    expect(out.reports[0]!.city).toEqual({ name: a.name, tag: a.tag });
    if (res!.win) expect(out.stats.raids).toBe(1);
  });

  it('an NPC raid on the city: Watchtowers, losses, wounded and the 15 % loss (prototype resolveRaid)', () => {
    for (const [home, towers] of [
      [{ shield: [30, 0, 0, 0], lance: [20, 0, 0, 0], bow: [10, 0, 0, 0] }, 0],
      [{ shield: [300, 100, 0, 0], lance: [200, 40, 0, 0], bow: [150, 0, 0, 0] }, 3],
    ] as [Troops, number][]) {
      const rv = map.rivals.find((x) => x.f <= PVP.npcRaid.maxFactor)!;
      const prv = protoRivals[map.rivals.indexOf(rv)]!;
      const t = T0 + 42_000;
      P.setNow(t);
      P.S.troops = cloneTroops(home);
      P.S.wounded = emptyTroops();
      const S = P.S as unknown as Record<string, unknown>;
      S.wood = 5000;
      S.coal = 3000;
      S.meat = 2000;
      S.hero = null;
      S.raid = { rid: prv.id, at: t, total: 45_000 };
      const B = P.B as Record<string, unknown>;
      for (const k of Object.keys(B)) delete B[k];
      if (towers) B.tw = { kind: 'tower', built: true, lvl: towers };
      P.resolveRaid();

      const A = newArmy(T0);
      A.troops = cloneTroops(home);
      const r = npcRaid(
        rv,
        POW,
        t,
        A.troops,
        armyBonus(A, null, T0),
        towers,
        { w: 5000, c: 3000, m: 2000 },
        null,
      );
      for (const k of ['shield', 'lance', 'bow'] as const)
        for (let i = 0; i < 4; i++) A.troops[k][i]! -= r.lostDef[k][i]!;
      addWounded(A, 0, r.lostDef, PVP.raid.woundedDefend);
      expect(A.troops).toEqual(P.S.troops);
      expect(A.wounded).toEqual(P.S.wounded);
      const left = r.loss ?? { w: 0, c: 0, m: 0 };
      expect([5000 - left.w, 3000 - left.c, 2000 - left.m]).toEqual([S.wood, S.coal, S.meat]);
      expect(r.replay.k).toBe('def');
    }
  });

  it('raiders are unshielded rivals up to factor 1.4, once the War Camp stands or the Chief is level 4', () => {
    const t = T0;
    expect(raidingRivals(map.rivals, t).every((r) => r.f <= 1.4 && !rivalShield(r, t))).toBe(true);
    expect(npcRaidsOn(0, 3)).toBe(false);
    expect(npcRaidsOn(1, 1)).toBe(true);
    expect(npcRaidsOn(0, 4)).toBe(true);
  });
});

// ------------------------------------------------------------------ raids between players

describe('raids between players', () => {
  it('plunder: the same share of each, at most 35 % and what the survivors carry', () => {
    expect(plunder({ w: 10_000, c: 5000, m: 5000 }, 1e9)).toEqual({ w: 3500, c: 1750, m: 1750 });
    expect(plunder({ w: 10_000, c: 5000, m: 5000 }, 2000)).toEqual({ w: 1000, c: 500, m: 500 });
    expect(plunder({ w: 0, c: 0, m: 0 }, 2000)).toEqual({ w: 0, c: 0, m: 0 });
    expect(plunder({ w: 12.7, c: -3, m: 4 }, 1e9)).toEqual({ w: 4, c: 0, m: 1 });
  });

  it('the raid battle: every troop at home defends with the Watchtowers; an empty city falls', () => {
    const att = starterTroops();
    const ab = { atk: 1, hp: 1 };
    const stock = { w: 9000, c: 6000, m: 3000 };
    const empty = raidBattle(
      att,
      ab,
      { troops: emptyTroops(), bonus: ab, stock, towers: 0, hero: null, fl: 3 },
      T0,
    );
    expect(empty.win).toBe(true);
    expect(troopCount(empty.lostAtt)).toBe(0);
    expect(empty.reward).toMatchObject({ xp: 60, a: 12 });
    expect(empty.plunder.w + empty.plunder.c + empty.plunder.m).toBeGreaterThan(0);

    const home = { shield: [100, 0, 0, 0], lance: [100, 0, 0, 0], bow: [100, 0, 0, 0] };
    const bare = raidBattle(att, ab, { troops: home, bonus: ab, stock, towers: 0, hero: null, fl: 3 }, T0);
    const walls = raidBattle(
      att,
      ab,
      { troops: home, bonus: defenceBonus(ab, 6), stock, towers: 6, hero: null, fl: 3 },
      T0,
    );
    expect(walls.lossA).toBeGreaterThanOrEqual(bare.lossA);
    expect(defenceBonus(ab, 6)).toEqual({ atk: 1.3, hp: 1.3 });
    if (!walls.win) {
      expect(walls.reward).toBeNull();
      expect(walls.plunder).toEqual({ w: 0, c: 0, m: 0 });
    }
    expect(defenceReplay(walls)).toMatchObject({ k: 'def', win: !walls.win });
  });

  it('a raid march waits at the target for its result, then carries the plunder home', () => {
    const r = rig();
    const target = { id: 'city:7', x: r.ctx.home.x + 400, y: r.ctx.home.y };
    const m = send(r, target);
    expect(m).toMatchObject({ k: 'pvp', st: 'out', rid: 'R1', who: { name: 'Mara', tag: 'ICE' } });
    expect(code(() => send(r, target, 'm2', 'R2'))).toBe('already_there');
    // Tailwind does not rush a raid to its target (the defender has the warning)
    expect(tailwind(r.D, T0 + 1)).toBe(0);
    // no raid source (the client between syncs): the server decides
    expect(settleAt(r, m.ta + 10).changed.size).toBe(0);
    let view: RaidView = { id: 'R1', status: 'march', result: null };
    r.ctx.raid = () => view;
    expect(settleAt(r, m.ta + 10).reports).toHaveLength(0);
    expect(m.st).toBe('out');

    const res = raidBattle(
      m.tr,
      raidBonus(r.ctx, r.A, r.D, null),
      {
        troops: emptyTroops(),
        bonus: { atk: 1, hp: 1 },
        stock: { w: 9000, c: 6000, m: 3000 },
        towers: 2,
        hero: null,
        fl: 4,
      },
      m.ta,
    );
    view = { id: 'R1', status: 'done', result: res };
    const out = settleAt(r, m.ta + 10);
    expect(out.reports[0]).toMatchObject({ kind: 'pvp', win: true, at: m.ta, pvp: { towers: 2 } });
    expect(m.st).toBe('back');
    expect(m.tb).toBe(m.ta + (m.ta - m.t0));
    const home = settleAt(r, m.tb!);
    expect(home.returned).toHaveLength(1);
    expect(r.W.wood).toBe(res.plunder.w);
    expect(r.W.alloy).toBe(12);
  });

  it('a shield at arrival or a vanished raid turns the march back; recall works on the way', () => {
    for (const status of ['shielded', 'cancelled'] as const) {
      const r = rig();
      const m = send(r, { id: 'city:3', x: r.ctx.home.x + 300, y: r.ctx.home.y });
      r.ctx.raid = () => (status === 'cancelled' ? null : { id: 'R1', status, result: null });
      const out = settleAt(r, m.ta);
      expect(out.turned[0]).toMatchObject({
        id: 'm1',
        why: status === 'shielded' ? 'shielded' : 'raid_gone',
      });
      expect(m.st).toBe('back');
      expect(out.reports).toHaveLength(0);
    }
    const r = rig();
    const m = send(r, { id: 'city:3', x: r.ctx.home.x + 300, y: r.ctx.home.y });
    r.ctx.now = T0 + 1000;
    recallMarch(r.ctx, r.D, m.id, r.objs);
    expect(m).toMatchObject({ st: 'back', tb: T0 + 2000 });
  });
});

// ------------------------------------------------------------------ protection, arena, seasons

describe('protection, arena and seasons', () => {
  it('newbie protection lasts 3 days in production and ends when given up; shields stack', () => {
    expect(newbieUntil(T0, false, PRODUCTION_PACING)).toBe(T0 + 3 * 86400_000);
    expect(newbieUntil(T0, true, PRODUCTION_PACING)).toBe(0);
    expect(newbieUntil(T0, false, DEMO_PACING)).toBe(T0);
    expect(protectedUntil(T0 + 5, T0 + 9)).toBe(T0 + 9);
    expect(raiseShield(0, T0, 7200)).toBe(T0 + 7_200_000);
    expect(raiseShield(T0 + 1000, T0, 7200)).toBe(T0 + 7_201_000);
    expect(scoutFresh(T0, T0 + 599_999)).toBe(true);
    expect(scoutFresh(T0, T0 + 600_000)).toBe(false);
    expect(scoutFresh(undefined, T0)).toBe(false);
  });

  it('arena: the power chance, point ranges, the defender moves by half, never below 0', () => {
    const rng = mulberry32(9);
    let wins = 0;
    for (let i = 0; i < 400; i++) {
      // 10% weaker than the defender: 60%
      const b = arenaBattle(rng, 900, 1000, false);
      expect(b.chance).toBeCloseTo(0.6, 10);
      if (b.win) {
        wins++;
        expect(b.delta).toBeGreaterThanOrEqual(18);
        expect(b.delta).toBeLessThanOrEqual(32);
      } else {
        expect(-b.delta).toBeGreaterThanOrEqual(6);
        expect(-b.delta).toBeLessThanOrEqual(12);
      }
      expect(b.defDelta).toBe(-Math.trunc(b.delta / 2));
    }
    expect(wins).toBeGreaterThan(200);
    expect(wins).toBeLessThan(280);
    // equal or more power always wins
    expect(arenaBattle(() => 0.999, 1000, 1000, false)).toMatchObject({ chance: 1, win: true });
    expect(arenaBattle(mulberry32(1), 5000, 1000, true)).toMatchObject({ chance: 1, win: true, defDelta: 0 });
    expect(arenaBattle(mulberry32(1), 100, 1000, false).chance).toBe(0.04);
    expect(arenaPoints(5, -12)).toBe(0);
    expect(arenaTargets(100)).toEqual([120, 150, 183]);
    const bot = botOpp(mulberry32(3), 1000, 0);
    expect(bot.bot).toBe(true);
    expect(bot.pow).toBeGreaterThanOrEqual(920);
    expect(bot.pow).toBeLessThanOrEqual(1080);
    expect(bot.heroes).toHaveLength(3);
  });

  it('tickets regenerate one per step up to 5 (prototype: every 2 minutes)', () => {
    expect(regenTickets({ n: 2, at: T0 }, T0 + 250_000, DEMO_PACING)).toEqual({ n: 4, at: T0 + 240_000 });
    expect(regenTickets({ n: 4, at: T0 }, T0 + 10 * 120_000, DEMO_PACING)).toEqual({
      n: 5,
      at: T0 + 1_200_000,
    });
    expect(regenTickets({ n: 5, at: T0 }, T0 + 9, DEMO_PACING)).toEqual({ n: 5, at: T0 + 9 });
    expect(regenTickets({ n: 0, at: 0 }, T0, PRODUCTION_PACING)).toEqual({ n: 0, at: T0 });
  });

  it('seasons are weeks from Monday 00:00 UTC, rewards by rank band', () => {
    const s = seasonOf(Date.UTC(2026, 11, 3, 12));
    expect(new Date(seasonStart(s)).getUTCDay()).toBe(1);
    expect(seasonEnd(s) - seasonStart(s)).toBe(7 * 86400_000);
    expect(seasonOf(seasonEnd(s))).toBe(s + 1);
    expect(seasonOf(seasonEnd(s) - 1)).toBe(s);
    expect(rankReward('power', 1)).toBe(500);
    expect(rankReward('power', 10)).toBe(100);
    expect(rankReward('power', 11)).toBe(0);
    expect(rankReward('arena', 100)).toBe(30);
    expect(rankReward('alliance', 1)).toBe(0);
  });
});
