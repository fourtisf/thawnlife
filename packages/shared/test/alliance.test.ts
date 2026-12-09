import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { ALLIANCE, CITY, DEMO_PACING, PRODUCTION_PACING } from '@thawline/content';
import {
  AllianceError,
  ArmyError,
  armyBonus,
  cleanChat,
  cleanName,
  cleanTag,
  cloneTroops,
  colossusDamageCap,
  colossusPhase,
  colossusReward,
  colossusTier,
  cutTroops,
  donate,
  donateWood,
  finishColossus,
  helpCutMs,
  joinRallyMarch,
  leaveRallyMarch,
  makeArmy,
  newArmy,
  newColossus,
  newObj,
  newWorld,
  protoMap,
  rallyBattle,
  rallyReward,
  rallyTier,
  ralliesLeft,
  recallMarch,
  regenDonations,
  rollGifts,
  settleColossus,
  settleWorld,
  tailwind,
  techNeed,
  titanMaxHp,
  travelFromHome,
  troopCount,
  type ArmyData,
  type March,
  type RallyView,
  type WorldCtx,
  type WorldData,
  type WorldObj,
  type WorldWallet,
} from '../src';
import { protoBlock, protoLine } from './support/prototype';
import { loadProto } from './support/proto-world';
import { four, protoStarter, protoStarter6 } from './support/troops';

const T0 = 1_790_000_000_000;

const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    if (e instanceof AllianceError || e instanceof ArmyError) return e.code;
    throw e;
  }
  return 'ok';
};

const nz = (x: Record<string, number> | null | undefined) =>
  x ? Object.fromEntries(Object.entries(x).filter(([, v]) => v)) : null;

// ------------------------------------------------------------------ techs, donations, helps

describe('alliance techs, donations and helps match the prototype', () => {
  it('tech need and donation cost (prototype atNeed, wireAlly)', () => {
    const ctx = {
      S: { atech: {} as Record<string, { lv: number }> },
      out: {} as { f?: (id: string) => number },
    };
    vm.runInNewContext(`${protoLine('const atLv=')}\n${protoLine('const atNeed=')}\nout.f=atNeed;`, ctx);
    for (let lv = 0; lv <= 5; lv++) {
      ctx.S.atech.hearth = { lv };
      expect(techNeed(lv)).toBe(ctx.out.f!('hearth'));
      expect(donateWood(lv)).toBe(300 + lv * 150);
    }
  });

  it('donations: +12 progress and +15 coins each; level-up resets progress; stock regenerates', () => {
    const row = { lv: 0, prog: 0 };
    const stock = { don: 10, donAt: T0 };
    let wood = 100_000;
    const ups: number[] = [];
    for (let i = 0; i < 10; i++) {
      const r = donate(row, 'hearth', stock, wood, T0);
      expect(r.coins).toBe(15);
      wood -= r.wood;
      if (r.levelUp) ups.push(i);
    }
    // 9 × 12 = 108 ≥ 100 → level 1 on the 9th; the 10th starts level 1 at 450 wood
    expect(ups).toEqual([8]);
    expect(row).toEqual({ lv: 1, prog: 12 });
    expect(wood).toBe(100_000 - 9 * 300 - 450);
    expect(stock.don).toBe(0);
    expect(code(() => donate(row, 'hearth', stock, wood, T0))).toBe('no_donations');
    // one back every 6 minutes
    expect(code(() => donate(row, 'hearth', stock, wood, T0 + 359_000))).toBe('no_donations');
    expect(donate(row, 'hearth', stock, wood, T0 + 360_000).levelUp).toBeNull();
    regenDonations(stock, T0 + 100 * 60_000);
    expect(stock.don).toBe(10);
    expect(code(() => donate(row, 'hearth', stock, 10, T0 + 100 * 60_000))).toBe('not_enough_wood');
    expect(code(() => donate({ lv: 5, prog: 0 }, 'aid', stock, wood, T0))).toBe('tech_max');
  });

  it('a help cuts 5% (+2% per Mutual Aid level) of the total, at least 10 s (prototype updBuilds)', () => {
    expect(helpCutMs(600_000, 0)).toBe(30_000);
    expect(helpCutMs(600_000, 5)).toBeCloseTo(90_000, 6);
    expect(helpCutMs(60_000, 0)).toBe(10_000);
  });

  it('gifts: 10–30 gems each, one 5-min speed-up half the time, seeded', () => {
    expect(rollGifts(1, 0)).toEqual({ g: 0, s5: 0 });
    let s5 = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const r = rollGifts(seed, 3);
      expect(r.g).toBeGreaterThanOrEqual(30);
      expect(r.g).toBeLessThanOrEqual(90);
      s5 += r.s5;
    }
    expect(s5).toBeGreaterThan(150);
    expect(s5).toBeLessThan(250);
    expect(rollGifts(77, 5)).toEqual(rollGifts(77, 5));
  });

  it('names, tags and chat text', () => {
    expect(cleanTag(' frb ')).toBe('FRB');
    expect(cleanTag('FR')).toBeNull();
    expect(cleanTag('F-B')).toBeNull();
    expect(cleanName('  Ember   Legion ')).toBe('Ember Legion');
    expect(cleanName('ab')).toBeNull();
    expect(cleanName('<script>')).toBeNull();
    expect(cleanName('Fajar & Mei')).toBe('Fajar & Mei');
    expect(cleanChat('  hi\u0000 there‮ ')).toBe('hi there');
    expect(cleanChat('   ')).toBeNull();
    expect(cleanChat('x'.repeat(500))).toHaveLength(ALLIANCE.chat.maxLen);
    expect(cleanChat(42)).toBeNull();
  });
});

// ------------------------------------------------------------------ Titan rally

describe('Titan rally', () => {
  it('tiers and rewards (prototype arrive, kind rally)', () => {
    expect(rallyTier(30_000)).toBe(1);
    expect(rallyTier(30_001)).toBe(2);
    expect(rallyTier(80_001)).toBe(3);
    expect(rallyTier(200_001)).toBe(4);
    expect(rallyReward(1, false)).toEqual({ a: 25, g: 20, w: 600, c: 300, xp: 40, pf: 2, t: 10, acoin: 30 });
    expect(rallyReward(4, true)).toEqual({
      a: 170,
      g: 280,
      w: 2400,
      c: 1200,
      xp: 160,
      pf: 8,
      t: 40,
      acoin: 30,
    });
  });

  it('the rally battle matches the prototype (its simulated allies stand in for members)', () => {
    for (const [mul, hp] of [
      [1, 0],
      [8, 0],
      [30, 0],
      [30, 5000],
    ] as const) {
      const P = loadProto();
      const S = P.S as unknown as {
        seed: number;
        acoin: number;
        st2: Record<string, number>;
        wm: { titanHp: number; titanLv: number };
      };
      S.seed = 4242;
      P.WM.gen();
      P.setNow(T0);
      S.acoin = 0;
      S.st2.rallies = 0;
      S.wm.titanHp = hp || P.WM.titanMax();
      const titan = P.WM.objs.find((o) => o.k === 'titan')!;
      const tr = protoStarter();
      for (const k of ['shield', 'lance', 'bow'] as const) tr[k] = tr[k].map((n) => n * mul);
      P.S.troops = cloneTroops(tr);
      expect(P.sendMarch('rally', titan, cloneTroops(tr), null)).toBe(true);
      const pm = P.S.marches[0]!;
      P.setNow(pm.tr0!);
      P.updMarches();
      expect(pm.st).toBe('out');
      expect(pm.allies).toBe(6);
      const allyP = Math.round(P.powT(tr) * (0.6 + 0.25 * 6));
      const allies = makeArmy(allyP, { shield: 1, lance: 1, bow: 1 }, 2);
      expect(four(allies)).toEqual(P.makeArmy(allyP, { shield: 1, lance: 1, bow: 1 }, 2));
      P.setNow(pm.ta);
      P.updMarches();

      const A = newArmy(T0);
      const bonus = armyBonus(A, null, T0);
      expect(bonus).toEqual(P.armyBon(null));
      const b = rallyBattle([tr, allies], bonus, { lv: 1, hp: hp || titanMaxHp(1) }, pm.ta);
      const { acoin, ...rest } = b.result.reward;
      expect(acoin).toBe(30);
      expect(S.acoin).toBe(30);
      expect(nz(rest)).toEqual(nz(pm.res));
      expect(b.titan.lv).toBe(S.wm.titanLv);
      expect(b.titan.hp).toBe(S.wm.titanHp);
      expect(b.result.kill).toBe(S.wm.titanLv === 2);
      // the leader's own troops take the rally's share of losses
      const left = cloneTroops(tr);
      cutTroops(left, b.result.lossA);
      expect(four(left)).toEqual(pm.tr);
    }
  });

  interface Rig {
    ctx: WorldCtx;
    A: ArmyData;
    W: WorldWallet;
    D: WorldData;
    objs: Map<string, WorldObj>;
    titan: WorldObj;
  }
  const rig = (): Rig => {
    const map = protoMap(4242);
    const A = newArmy(T0);
    A.troops = protoStarter6();
    const objs = new Map(map.objs.map((d) => [d.id, newObj(d)]));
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
      W: {
        wood: 0,
        coal: 0,
        meat: 0,
        gems: 0,
        alloy: 0,
        petFood: 0,
        tomes: 0,
        tokens: 0,
        bait: 0,
        allianceCoins: 0,
      },
      D: newWorld(T0, map.sites),
      objs,
      titan: [...objs.values()].find((o) => o.k === 'titan')!,
    };
  };
  const join = (r: Rig, tg: number, ta: number, id = 'r1', rid = 'R1'): March =>
    joinRallyMarch(
      r.ctx,
      r.A,
      r.D,
      { rid, tid: r.titan.id, x: r.titan.x, y: r.titan.y, tg, ta, n: { shield: 60, lance: 40, bow: 40 } },
      id,
      7,
    );
  const settleAt = (r: Rig, t: number) => {
    r.ctx.now = t;
    return settleWorld(r.ctx, r.A, r.W, r.D, r.objs);
  };

  it('a rally march gathers, waits for the result, takes its losses and brings the reward home', () => {
    const P = loadProto();
    (P.S as unknown as { seed: number }).seed = 4242;
    P.WM.gen();
    P.setNow(T0);
    P.S.troops = protoStarter();
    const pt = P.WM.objs.find((o) => o.k === 'titan')!;
    P.sendMarch('rally', pt, protoStarter(), null);
    const pm = P.S.marches[0]!;

    const r = rig();
    const tg = T0 + DEMO_PACING.rallyGatherSec * 1000;
    const ta = tg + travelFromHome(r.ctx, r.A, r.D, r.titan.x, r.titan.y);
    expect(Math.abs(ta - pm.ta)).toBeLessThanOrEqual(1);
    const m = join(r, tg, ta);
    expect(m).toMatchObject({ k: 'rally', st: 'rally', rid: 'R1', tg, ta });
    expect(troopCount(r.A.troops)).toBe(0);
    expect(code(() => join(r, tg, ta, 'r2'))).toBe('already_in_rally');
    expect(code(() => recallMarch(r.ctx, r.D, 'r1', r.objs))).toBe('rally_use_leave');

    // the client has no rally source: it waits for the server
    expect(settleAt(r, tg).changed.size).toBe(0);
    expect(m.st).toBe('rally');

    let view: RallyView = { id: 'R1', status: 'gather', result: null };
    r.ctx.rally = () => view;
    settleAt(r, tg);
    expect(m.st).toBe('out');
    expect(code(() => leaveRallyMarch(r.A, r.D, 'r1'))).toBe('rally_marching');
    expect(code(() => recallMarch(r.ctx, r.D, 'r1', r.objs))).toBe('rally_marching');
    // Tailwind does not rush a rally to the titan
    expect(tailwind(r.D, tg + 1)).toBe(0);
    expect(m.ta).toBe(ta);

    // arrived, but the rally is not resolved yet: the march waits (no busy loop)
    const waiting = settleAt(r, ta + 50);
    expect(waiting.reports).toHaveLength(0);
    expect(m.st).toBe('out');

    const allies = makeArmy(Math.round(P.powT(protoStarter()) * 2.1), { shield: 1, lance: 1, bow: 1 }, 2);
    const b = rallyBattle(
      [protoStarter6(), allies],
      armyBonus(r.A, null, ta),
      { lv: 1, hp: titanMaxHp(1) },
      ta,
    );
    view = { id: 'R1', status: 'done', result: b.result };
    const out = settleAt(r, ta + 50);
    expect(out.reports).toHaveLength(1);
    const rep = out.reports[0]!;
    expect(rep).toMatchObject({ kind: 'rally', at: ta, target: { t: 'titan', lv: 1 } });
    expect(rep.rally).toMatchObject({ dmg: b.result.dmg, tier: b.result.tier, members: 2 });
    expect(out.stats.rallies).toBe(1);
    expect(m.st).toBe('back');
    expect(m.tb0).toBe(ta);
    expect(m.tb).toBe(ta + m.rt!);

    // same losses and wounded as the prototype's rally
    P.setNow(pm.tr0!);
    P.updMarches();
    P.setNow(pm.ta);
    P.updMarches();
    expect(four(m.tr)).toEqual(pm.tr);
    expect(four(r.A.wounded)).toEqual(P.S.wounded);

    const home = settleAt(r, m.tb!);
    expect(home.returned).toHaveLength(1);
    expect(r.D.marches).toHaveLength(0);
    expect(r.W.tomes).toBe(b.result.reward.t);
    expect(r.W.allianceCoins).toBe(30);
    expect(r.W.wood).toBe(b.result.reward.w);
  });

  it('a cancelled or left rally sends the troops straight home', () => {
    const r = rig();
    const tg = T0 + 15_000;
    const ta = tg + 60_000;
    join(r, tg, ta);
    r.ctx.rally = () => ({ id: 'R1', status: 'cancelled', result: null });
    // no need to wait for the gather to end
    const out = settleAt(r, T0 + 1000);
    expect(out.returned).toHaveLength(1);
    expect(r.D.marches).toHaveLength(0);
    expect(r.A.troops).toEqual(protoStarter6());

    join(r, tg + 100_000, ta + 100_000, 'r2', 'R2');
    leaveRallyMarch(r.A, r.D, 'r2');
    expect(r.A.troops).toEqual(protoStarter6());
    expect(code(() => join(r, T0, ta, 'r3', 'R3'))).toBe('rally_closed');
    // the rally row vanished after it set off: the march turns back
    r.ctx.now = T0;
    const m = join(r, tg, ta, 'r4', 'R4');
    r.ctx.rally = (id) => (id === 'R4' ? { id, status: 'march', result: null } : null);
    settleAt(r, tg);
    r.ctx.rally = () => null;
    const t = settleAt(r, ta);
    expect(t.turned).toEqual([{ id: 'r4', k: 'rally', why: 'rally_cancelled' }]);
    expect(m.st).toBe('back');
  });

  it('daily rally limit (production 3 per day, demo unlimited)', () => {
    const day = new Date(T0).toISOString().slice(0, 10);
    expect(ralliesLeft(DEMO_PACING, { day, n: 50 }, T0)).toBeNull();
    expect(ralliesLeft(PRODUCTION_PACING, { day, n: 1 }, T0)).toBe(2);
    expect(ralliesLeft(PRODUCTION_PACING, { day, n: 3 }, T0)).toBe(0);
    expect(ralliesLeft(PRODUCTION_PACING, { day, n: 3 }, T0 + 86_400_000)).toBe(3);
  });
});

// ------------------------------------------------------------------ Frost Colossus

describe('Frost Colossus', () => {
  it('tiers and rewards match the prototype endColossus', () => {
    for (const dmg of [0, 29_999, 30_000, 80_000, 150_000, 300_000, 600_000, 2e6]) {
      const ctx = {
        S: { col: { dmg, n: 0, state: 'live' }, st: { colBest: 0 } },
        out: {} as { r?: Record<string, unknown>; tier?: number },
      };
      vm.runInNewContext(
        [
          'const HX=0,HY=0;',
          protoLine('const COLPOS='),
          'let colossus=null;const shards=()=>{},puff=()=>{},passXP=()=>{},bannerHero=()=>"kaia";',
          'const setTimeout=f=>f();const showColResult=(r,t)=>{out.r=r;out.tier=t;};',
          protoBlock('function endColossus', '/* ================= SKILLS'),
          'endColossus();',
        ].join('\n'),
        ctx,
      );
      const tier = colossusTier(dmg);
      expect(tier).toBe(ctx.out.tier);
      const { sh, ...rest } = ctx.out.r as { sh: Record<string, number> | null };
      const ours = colossusReward(tier, 'kaia');
      expect({ g: ours.g, t: ours.t, s5: ours.s5 }).toEqual(rest);
      expect(ours.sh ?? null).toEqual(sh);
      expect(ctx.S.st.colBest).toBe(dmg);
    }
  });

  it('schedule: armed at quest 11 (first wait ≤ 240 s), 60 s fights, missed fights roll on', () => {
    const s = newColossus();
    expect(settleColossus(s, T0, 10, DEMO_PACING)).toBe(false);
    expect(colossusPhase(s, T0)).toBe('locked');
    expect(settleColossus(s, T0, 11, DEMO_PACING)).toBe(true);
    expect(s.at).toBe(T0 + CITY.colossus.firstDelaySec * 1000);
    expect(colossusPhase(s, s.at! - 1)).toBe('idle');
    expect(colossusPhase(s, s.at! + 1000)).toBe('live');
    expect(colossusPhase(s, s.at! + 60_000)).toBe('ended');
    // a finish is still welcome within the grace window
    expect(settleColossus(s, s.at! + 60_000 + 120_000, 11, DEMO_PACING)).toBe(false);
    // missed: the next fight follows the 420 s interval
    const at = s.at!;
    expect(settleColossus(s, at + 60_000 + 121_000, 11, DEMO_PACING)).toBe(true);
    expect(s).toMatchObject({ n: 1, at: at + 480_000 });
    // production keeps the first 240 s, then 4 h between fights
    const p = newColossus();
    settleColossus(p, T0, 20, PRODUCTION_PACING);
    expect(p.at).toBe(T0 + 240_000);
  });

  it('finish: window, fight number, cap and reward; the next fight is scheduled', () => {
    const s = newColossus();
    settleColossus(s, T0, 11, DEMO_PACING);
    const at = s.at!;
    const cap = 200_000;
    expect(code(() => finishColossus(s, 0, 1000, at + 30_000, cap, DEMO_PACING, 'kaia'))).toBe(
      'colossus_live',
    );
    expect(code(() => finishColossus(s, 3, 1000, at + 60_000, cap, DEMO_PACING, 'kaia'))).toBe(
      'colossus_gone',
    );
    expect(code(() => finishColossus(s, 0, -5, at + 60_000, cap, DEMO_PACING, 'kaia'))).toBe('bad_damage');
    const f = finishColossus(s, 0, 9_999_999, at + 58_000, cap, DEMO_PACING, 'kaia');
    expect(f).toMatchObject({ n: 0, dmg: cap, clamped: true, tier: 3, best: cap });
    expect(f.reward).toEqual({ g: 95, t: 110, s5: 3, sh: { kaia: 15 } });
    expect(s).toMatchObject({ n: 1, at: at + 60_000 + 420_000, best: cap });
    expect(code(() => finishColossus(s, 0, 1000, at + 60_000, cap, DEMO_PACING, 'kaia'))).toBe(
      'colossus_gone',
    );
    const late = newColossus();
    settleColossus(late, T0, 11, DEMO_PACING);
    expect(
      code(() => finishColossus(late, 0, 1, late.at! + 60_000 + 121_000, cap, DEMO_PACING, 'kaia')),
    ).toBe('colossus_gone');
  });

  it('the damage cap covers a full fight at the fastest fire rate and grows with every source', () => {
    const base = { torchLv: 0, arrowsLv: 0, towers: [] as number[], hero: null, heroMul: 1 };
    const c0 = colossusDamageCap(base);
    // the Chief alone: one 2-damage bolt every 0.9 s for 60 s at the best roll
    const chief = Math.ceil(60 / 0.9) * 2 * 820 * 1.1;
    expect(c0).toBeGreaterThan(chief);
    expect(c0).toBeLessThan(chief * 3);
    expect(colossusDamageCap({ ...base, torchLv: 3 })).toBeGreaterThan(c0);
    expect(colossusDamageCap({ ...base, towers: [1, 3] })).toBeGreaterThan(c0);
    const nika = colossusDamageCap({ ...base, hero: 'nika', heroMul: 2 });
    expect(nika).toBeGreaterThan(colossusDamageCap({ ...base, hero: 'nika', heroMul: 1 }));
    expect(nika).toBeGreaterThan(c0);
  });
});
