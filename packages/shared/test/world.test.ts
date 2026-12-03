import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { DEMO_PACING, GAME_DATA, WORLD, type ArtifactId } from '@thawline/content';
import {
  ArmyError,
  baitMax,
  beastArmy,
  beastReward,
  buyBait,
  castLine,
  chapterState,
  chooseStory,
  clearOfTerrain,
  digLoot,
  emptyTroops,
  fishOdds,
  frontierSites,
  gatherLoad,
  giveArtifact,
  loadOf,
  marchPos,
  marchSpeed,
  minReelMs,
  mulberry32,
  newArmy,
  newObj,
  newWorld,
  nodeLeft,
  objDef,
  protoMap,
  questLater,
  quickSelect,
  recallMarch,
  resolveCast,
  rngFor,
  rollFish,
  sectorDefs,
  sendMarch,
  settleBait,
  settleWorld,
  slotAt,
  slotFillOrder,
  speedOf,
  starterTroops,
  storyPerks,
  tailwind,
  threat,
  titanArmy,
  titanMaxHp,
  troopCount,
  troopPow,
  typeCount,
  type ArmyData,
  type March,
  type SendReq,
  type Troops,
  type WorldCtx,
  type WorldData,
  type WorldObj,
  type WorldWallet,
} from '../src';
import { protoBlock, protoLine } from './support/prototype';

// ------------------------------------------------------------------ prototype VM

interface ProtoObj {
  id: string;
  k: string;
  t?: string;
  lv?: number;
  x: number;
  y: number;
  ch?: number;
  name?: string;
  tag?: string;
  f?: number;
  fl?: number;
  w?: Record<string, number>;
  sh?: boolean;
}
interface ProtoMarch {
  id: number;
  k: string;
  tid: string;
  tr: Troops;
  t0: number;
  ta: number;
  tw?: number;
  tb0?: number;
  tb?: number;
  st: string;
  want?: number;
  res: Record<string, number> | null;
  art?: string | null;
}
interface Proto {
  S: Record<string, unknown> & {
    marches: ProtoMarch[];
    troops: Troops;
    wounded: Troops;
    got: Record<string, number>;
  };
  B: Record<string, unknown>;
  WM: {
    objs: ProtoObj[];
    gen(): void;
    buildTerrain(): void;
    get(id: string): ProtoObj;
    beastArmy(o: ProtoObj): Troops;
  };
  setNow(t: number): void;
  setRandom(r: () => number): void;
  sendMarch(k: string, o: ProtoObj, tr: Troops, hero: string | null): boolean;
  recall(id: number): void;
  updMarches(): void;
  beastRew(o: { lv: number }): Record<string, number>;
  marchSpd(): number;
  loadOf(tr: Troops): number;
  rollFish(): number;
  digLoot(o: { id: string }): Record<string, number>;
  scouts(n: number): Troops | null;
  getArt(): string | null;
  setArt(v: string | null): void;
}

function loadProto(): Proto {
  const src = [
    protoLine('const TAU=Math.PI*2'),
    protoLine('function mulberry32'),
    'let NOW=0;const now=()=>NOW;let RNG=Math.random;Math.random=()=>RNG();',
    `const S={seed:1,pity:0,heroes:{},hlv:{},hstar:{},gear:{hood:0,coat:0,gloves:0,charm:0,boots:0,belt:0},pets:{fox:{lv:1,cd:0}},chiefLv:1,chiefXp:0,gems:0,alloy:0,
      wounded:{shield:[0,0,0,0],lance:[0,0,0,0],bow:[0,0,0,0]},troops:{shield:[0,0,0,0],lance:[0,0,0,0],bow:[0,0,0,0]},marches:[],mseq:1,
      st2:{marches:0,gathered:0,beasts:0,dig:0,explore:0},st:{kills:0},wm:{nd:{},bk:{},rv:{},scout:{},dug:{},titanLv:1,titanHp:0},
      skin:'frost',warcry:0,laws:[],arts:{},tok:0,story:{done:[],choice:[],pending:[]},got:{}};`,
    'const B={};const law=id=>S.laws.includes(id);const atLv=()=>0;const vipLv=()=>0;',
    'const grant=r=>{for(const k in r)S.got[k]=(S.got[k]||0)+r[k];};',
    'const mail=()=>{};const banner=()=>{};const toast=()=>{};const Snd={sfx(){}};const rwHtml=()=>"";const trRows=()=>"";',
    'const fmtN=String;const fmtT=String;const playReplay=()=>{};const $=()=>({classList:{contains:()=>true,remove(){},add(){}}});',
    'const setTimeout=f=>f();const icI=()=>"";const ic=()=>"";',
    protoBlock('const HEROES={', 'const scaleCost='),
    protoBlock('const TTYPES=', '/* bonuses */'),
    protoBlock('const GEAR=', '/* battle */'),
    protoBlock('function agg', '/* troop icons'),
    protoBlock('const MW=2600', 'function threat('),
    protoLine('function beastRew'),
    protoBlock('const marchProg=', '/* ---------- rival raids'),
    protoBlock('const ARTS=', 'const CH='),
    protoBlock('const CH=', 'const chOk='),
    protoLine('const chOk='),
    protoLine('const chState='),
    protoLine('const storySpd='),
    protoBlock('function storyArrive', 'function siteCard'),
    protoLine('const digUp='),
    protoLine('function digLoot'),
    protoLine('let m_art'),
    protoLine('function scouts'),
    protoBlock('const FISH=', 'function openFishing'),
    protoLine('const byType='),
    protoLine('function mkRep'),
    `out.p={S,B,WM,setNow:t=>{NOW=t},setRandom:r=>{RNG=r},sendMarch,recall,updMarches,beastRew,marchSpd,loadOf,rollFish,digLoot,scouts,getArt:()=>m_art,setArt:v=>{m_art=v}};`,
  ].join('\n');
  const ctx = { out: {} as { p?: Proto } };
  vm.runInNewContext(src, ctx);
  const p = ctx.out.p!;
  p.WM.buildTerrain = () => {};
  return p;
}

const T0 = 1_790_000_000_000;

const wallet = (o: Partial<WorldWallet> = {}): WorldWallet => ({
  wood: 0,
  coal: 0,
  meat: 0,
  gems: 0,
  alloy: 0,
  petFood: 0,
  tomes: 0,
  tokens: 0,
  bait: 0,
  ...o,
});

interface Rig {
  ctx: WorldCtx;
  A: ArmyData;
  W: WorldWallet;
  D: WorldData;
  objs: Map<string, WorldObj>;
}

function rig(seed = 4242, o: Partial<WorldCtx> = {}): Rig {
  const map = protoMap(seed);
  const A = newArmy(T0);
  A.troops = starterTroops();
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
      ...o,
    },
    A,
    W: wallet(),
    D: newWorld(T0, map.sites),
    objs: new Map(map.objs.map((d) => [d.id, newObj(d)])),
  };
}

const settleAt = (r: Rig, t: number) => {
  r.ctx.now = t;
  return settleWorld(r.ctx, r.A, r.W, r.D, r.objs);
};

const send = (r: Rig, req: SendReq, id = 'm1', seed = 99): March => {
  const tgt = req.tid.startsWith('site:')
    ? { kind: 'site' as const, s: r.D.sites.find((s) => `site:${s.ch}` === req.tid)! }
    : { kind: 'obj' as const, o: r.objs.get(req.tid)! };
  return sendMarch(r.ctx, r.A, r.D, tgt, req, id, seed);
};

const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    if (e instanceof ArmyError) return e.code;
    throw e;
  }
  return 'ok';
};

const firstOf = (r: Rig, k: string, pred: (o: WorldObj) => boolean = () => true): WorldObj =>
  [...r.objs.values()].find((o) => o.k === k && pred(o))!;

// ------------------------------------------------------------------ generation

describe('world generation', () => {
  it('protoMap reproduces the prototype WM.gen for several seeds', () => {
    const P = loadProto();
    for (const seed of [1, 777, 123456, 0x5eed]) {
      (P.S as unknown as { seed: number }).seed = seed;
      P.WM.gen();
      const ours = protoMap(seed);
      const proto = P.WM.objs;
      const pick = (
        o: ProtoObj | { id: string; k: string; t: string | null; lv: number; x: number; y: number },
      ) => ({
        id: o.id,
        k: o.k,
        t: (o as { t?: string | null }).t ?? null,
        lv: o.k === 'titan' || o.k === 'dig' ? 1 : (o as { lv: number }).lv,
        x: o.x,
        y: o.y,
      });
      const shared = proto.filter((o) => ['node', 'beast', 'titan', 'dig'].includes(o.k));
      expect(ours.objs.map(pick)).toEqual(shared.map(pick));
      const rivals = proto.filter((o) => o.k === 'rival');
      expect(ours.rivals.map((r) => ({ ...r }))).toEqual(
        rivals.map((r) => ({
          id: r.id,
          name: r.name,
          tag: r.tag,
          col: (r as { col?: string }).col,
          f: r.f,
          fl: r.fl,
          w: r.w,
          sh: r.sh,
          x: r.x,
          y: r.y,
        })),
      );
      expect(ours.sites).toEqual(
        proto.filter((o) => o.k === 'site').map((s) => ({ ch: s.ch, x: s.x, y: s.y })),
      );
    }
  });

  it('sectors are deterministic, in bounds, clear of the centre, with 16 city slots', () => {
    const seed = 99173;
    const { w, h } = WORLD.sector;
    for (const [sx, sy] of [
      [0, 0],
      [5, 6],
      [11, 11],
    ] as const) {
      const a = sectorDefs(seed, sx, sy);
      const b = sectorDefs(seed + 0, sx, sy);
      expect(b).toBe(a);
      expect(a.objs.length).toBeGreaterThan(40);
      expect(a.objs.filter((o) => o.k === 'titan')).toHaveLength(1);
      for (const o of a.objs) {
        expect(o.id.startsWith(`${sx}.${sy}.`)).toBe(true);
        expect(o.x).toBeGreaterThan(sx * w + 89);
        expect(o.x).toBeLessThan((sx + 1) * w - 89);
        expect(o.y).toBeGreaterThan(sy * h + 109);
        expect(o.y).toBeLessThan((sy + 1) * h - 89);
        if (o.k !== 'titan')
          expect(Math.hypot(o.x - a.center.x, o.y - a.center.y)).toBeGreaterThanOrEqual(
            WORLD.online.clear - 1,
          );
        expect(objDef(seed, o.id)).toEqual(o);
      }
      expect(a.slots.length).toBeGreaterThanOrEqual(12);
      expect(a.slots.length).toBeLessThanOrEqual(WORLD.state.citiesPerSector);
      for (const p of a.slots) {
        expect(clearOfTerrain(a.features, p.x, p.y)).toBe(true);
        expect(Math.hypot(p.x - a.center.x, p.y - a.center.y)).toBeLessThan(WORLD.online.clear - 60);
        for (const q of a.slots) if (q !== p) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(120);
      }
    }
    // Levels still rise with distance, as in the prototype.
    const s = sectorDefs(seed, 3, 3);
    const nodes = s.objs.filter((o) => o.k === 'node');
    expect(new Set(nodes.map((o) => o.lv)).size).toBeGreaterThan(2);
  });

  it('fills a state from the centre outwards and places personal frontier sites', () => {
    const shape = { seed: 31337, sectorsX: 4, sectorsY: 4 };
    const order = slotFillOrder(shape);
    expect(new Set(order).size).toBe(order.length);
    const first = slotAt(shape, order[0]!)!;
    expect([1, 2]).toContain(first.sx);
    expect([1, 2]).toContain(first.sy);
    const last = slotAt(shape, order[order.length - 1]!)!;
    expect([0, 3]).toContain(last.sx === 0 || last.sx === 3 ? last.sx : last.sy);
    const sites = frontierSites(shape, order[0]!);
    expect(sites.map((s) => s.ch)).toEqual([0, 1, 2, 3, 4]);
    expect(frontierSites(shape, order[0]!)).toEqual(sites);
    const near = sectorDefs(shape.seed, first.sx, first.sy).objs;
    for (const s of sites) {
      const d = Math.hypot(s.x - first.pos.x, s.y - first.pos.y);
      expect(d).toBeGreaterThan(300);
      for (const o of near) expect(Math.hypot(o.x - s.x, o.y - s.y)).toBeGreaterThan(100);
    }
  });
});

// ------------------------------------------------------------------ formulas

describe('world formulas match the prototype', () => {
  const P = loadProto();
  it('beast armies, rewards, loads and the titan', () => {
    for (let lv = 1; lv <= 10; lv++) {
      for (const t of ['wolf', 'bear', 'raider'] as const)
        expect(beastArmy(t, lv)).toEqual(P.WM.beastArmy({ id: 'x', k: 'beast', t, lv, x: 0, y: 0 }));
      const proto = Object.fromEntries(Object.entries(P.beastRew({ lv })).filter(([, v]) => v));
      expect(beastReward(lv)).toEqual(proto);
    }
    const tr = starterTroops();
    expect(loadOf(tr)).toBe(P.loadOf(tr));
    expect(gatherLoad('alloy', tr)).toBe(Math.floor(P.loadOf(tr) / 20));
    expect(titanMaxHp(1)).toBe(400000);
    expect(titanMaxHp(3)).toBe(Math.round(4e5 * 1.8 ** 2));
    expect(troopPow(titanArmy(2))).toBeGreaterThan(troopPow(titanArmy(1)));
  });

  it('march speed with boots, owl, Aurora, Star Charts and the charts story', () => {
    const S = P.S as unknown as Record<string, unknown> & {
      gear: Record<string, number>;
      pets: Record<string, { lv: number }>;
    };
    S.gear.boots = 12;
    S.pets.owl = { lv: 7 };
    S.skin = 'aurora';
    S.arts = { lens: 1, map: 1, cog: 1 };
    S.story = { done: [], choice: [null, null, 0], pending: [] };
    const A = newArmy(T0);
    A.gear.boots = 12;
    A.pets.owl = { lv: 7, readyAt: 0 };
    A.skin = 'aurora';
    const D = newWorld(T0, []);
    D.arts = ['lens', 'map', 'cog'];
    D.story.choice[2] = 0;
    expect(speedOf({ roadsLv: 0 }, A, D)).toBeCloseTo(P.marchSpd(), 9);
    expect(
      marchSpeed({
        gear: newArmy(0).gear,
        owlLv: 0,
        skin: 'frost',
        starSet: false,
        chartsStory: false,
        roadsLv: 0,
      }),
    ).toBe(55);
    S.gear.boots = 0;
    S.pets = { fox: { lv: 1 } };
    S.skin = 'frost';
    S.arts = {};
    S.story = { done: [], choice: [], pending: [] };
  });

  it('dig loot and fish rolls follow the prototype random stream', () => {
    for (let k = 1; k < 200; k++) {
      const r1 = mulberry32(k);
      const r2 = mulberry32(k);
      P.setRandom(r1);
      P.setArt(null);
      const proto = P.digLoot({ id: 'd' + k });
      const art = P.getArt();
      const ours = digLoot(r2);
      expect(ours.reward).toEqual(proto);
      expect(ours.art).toBe(art);
      P.setRandom(mulberry32(k * 7));
      expect(rollFish(mulberry32(k * 7), 1)).toBe(P.rollFish());
    }
    const odds = fishOdds(1);
    expect(odds.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(fishOdds(5)[4]!).toBeGreaterThan(odds[4]!);
    expect(baitMax(1)).toBe(10);
    expect(baitMax(4)).toBe(16);
  });

  it('threat colours and quick select', () => {
    expect(threat(170, 100)).toBe('easy');
    expect(threat(110, 100)).toBe('even');
    expect(threat(90, 100)).toBe('risky');
    const home = starterTroops(); // 60 shield, 40 lance, 40 bow
    const q = quickSelect(home, 120, { k: 'beast', t: 'wolf' });
    // weights 120 : 40 : 40 → 72 / 24 / 24, capped by what is home
    expect(q).toEqual({ shield: 60, lance: 24, bow: 24 });
    const g = quickSelect(home, 120, { k: 'gather', t: 'wood', left: 700 });
    expect(g.shield + g.lance + g.bow).toBeLessThanOrEqual(Math.ceil(700 / 14) + 1);
  });

  it('every world quest is live now', () => {
    expect(questLater({ m: 'stat2', key: 'beasts' })).toBe(false);
    expect(questLater({ m: 'stat2', key: 'fish' })).toBe(false);
    expect(questLater({ m: 'storyExplored' })).toBe(false);
    expect(questLater({ m: 'inAlliance' })).toBe(true);
  });
});

// ------------------------------------------------------------------ march timelines vs prototype

describe('marches match the prototype timeline', () => {
  it('gathering: travel, work, loot and node depletion', () => {
    const seed = 4242;
    const P = loadProto();
    (P.S as unknown as { seed: number }).seed = seed;
    P.WM.gen();
    P.setNow(T0);
    const r = rig(seed);
    const node = firstOf(r, 'node', (o) => o.t === 'wood');
    const tr = emptyTroops();
    tr.shield[0] = 30;
    P.S.troops = starterTroops();
    expect(P.sendMarch('gather', P.WM.get(node.id), tr, null)).toBe(true);
    const pm = P.S.marches[0]!;
    const m = send(r, { k: 'gather', tid: node.id, n: { shield: 30, lance: 0, bow: 0 } });
    expect(Math.abs(m.ta - pm.ta)).toBeLessThanOrEqual(1);
    expect(r.A.troops).toEqual(P.S.troops);

    P.setNow(pm.ta);
    P.updMarches();
    settleAt(r, m.ta);
    expect(m.st).toBe('work');
    expect(pm.st).toBe('work');
    expect(m.want).toBe(pm.want);
    expect(Math.abs(m.tw! - pm.tw!)).toBeLessThanOrEqual(2);
    expect(nodeLeft(node, m.ta)).toBe(GAME_DATA.world.nodes.wood.amt[node.lv - 1]! - m.want);

    P.setNow(pm.tw!);
    P.updMarches();
    settleAt(r, m.tw!);
    expect(m.st).toBe('back');
    expect(m.res).toEqual(pm.res);

    P.setNow(pm.tb!);
    P.updMarches();
    const out = settleAt(r, m.tb!);
    expect(P.S.marches).toHaveLength(0);
    expect(r.D.marches).toHaveLength(0);
    expect(out.returned[0]!.res).toEqual(P.S.got);
    expect(r.W.wood).toBe(P.S.got.w);
    expect(r.A.troops).toEqual(starterTroops());
    expect(out.stats.gathered).toBe(m.want);
  });

  it('beast hunt: same battle, losses, wounded and loot', () => {
    const seed = 777;
    const P = loadProto();
    (P.S as unknown as { seed: number }).seed = seed;
    P.WM.gen();
    P.setNow(T0);
    const r = rig(seed);
    const camp = firstOf(r, 'beast', (o) => o.lv <= 2);
    const tr = starterTroops();
    P.S.troops = starterTroops();
    P.sendMarch('beast', P.WM.get(camp.id), tr, null);
    const pm = P.S.marches[0]!;
    const m = send(r, { k: 'beast', tid: camp.id, n: { shield: 60, lance: 40, bow: 40 } }, 'b1', 5);
    P.setRandom(rngFor(5, 'arrive'));
    P.setNow(pm.ta);
    P.updMarches();
    const out = settleAt(r, m.ta);
    expect(out.reports).toHaveLength(1);
    const rep = out.reports[0]!;
    expect(m.tr).toEqual(pm.tr);
    expect(r.A.wounded).toEqual(P.S.wounded);
    const nz = (x: Record<string, number> | null | undefined) =>
      x ? Object.fromEntries(Object.entries(x).filter(([, v]) => v)) : null;
    expect(nz(m.res)).toEqual(nz(pm.res));
    expect(rep.win).toBe(!!pm.res);
    expect(rep.enemy).toEqual(beastArmy(camp.t as 'wolf', camp.lv));
    expect(camp.readyAt).toBe(rep.win ? m.ta + WORLD.beasts.respawnSec * 1000 : null);
    expect(out.stats.beasts ?? 0).toBe(rep.win ? 1 : 0);
  });

  it('digging: 8 s at the mound, prototype loot, artifact on return', () => {
    const seed = 123;
    const P = loadProto();
    (P.S as unknown as { seed: number }).seed = seed;
    P.WM.gen();
    P.setNow(T0);
    const r = rig(seed);
    const mound = firstOf(r, 'dig');
    P.S.troops = starterTroops();
    const ptr = P.scouts(10)!;
    P.sendMarch('dig', P.WM.get(mound.id), ptr, null);
    const pm = P.S.marches[0]!;
    const m = send(r, { k: 'dig', tid: mound.id }, 'd1', 31);
    expect(m.tr).toEqual(ptr);
    P.setNow(pm.ta);
    P.updMarches();
    settleAt(r, m.ta);
    expect(m.tw! - m.ta).toBe(8000);
    P.setRandom(rngFor(31, 'work'));
    P.setNow(pm.tw!);
    P.updMarches();
    settleAt(r, m.tw!);
    expect(m.res).toEqual(pm.res);
    expect(m.art ?? null).toEqual(pm.art ?? null);
    expect(mound.readyAt).toBe(m.tw! + WORLD.digs.respawnSec * 1000);
  });
});

// ------------------------------------------------------------------ rules of play

describe('marches', () => {
  it('refuses full slots, busy targets, big marches, missing troops and busy heroes', () => {
    const r = rig();
    const nodes = [...r.objs.values()].filter((o) => o.k === 'node');
    send(r, { k: 'gather', tid: nodes[0]!.id, n: { shield: 10, lance: 0, bow: 0 } }, 'a');
    expect(
      code(() => send(r, { k: 'gather', tid: nodes[0]!.id, n: { shield: 10, lance: 0, bow: 0 } }, 'b')),
    ).toBe('already_there');
    expect(
      code(() => send(r, { k: 'gather', tid: nodes[1]!.id, n: { shield: 0, lance: 0, bow: 0 } }, 'b')),
    ).toBe('no_troops');
    expect(
      code(() => send(r, { k: 'gather', tid: nodes[1]!.id, n: { shield: 999, lance: 0, bow: 0 } }, 'b')),
    ).toBe('not_enough_troops');
    r.A.troops.shield[0] = 500;
    expect(
      code(() => send(r, { k: 'gather', tid: nodes[1]!.id, n: { shield: 400, lance: 0, bow: 0 } }, 'b')),
    ).toBe('march_cap');
    r.A.heroes.sera = { lvl: 1, stars: 1, shards: 0 };
    send(
      r,
      { k: 'beast', tid: firstOf(r, 'beast').id, n: { shield: 20, lance: 0, bow: 0 }, hero: 'sera' },
      'c',
    );
    expect(
      code(() => send(r, { k: 'gather', tid: nodes[1]!.id, n: { shield: 10, lance: 0, bow: 0 } }, 'd')),
    ).toBe('march_slots_full');
    r.ctx.vip = 3;
    expect(
      code(() =>
        send(r, { k: 'gather', tid: nodes[1]!.id, n: { shield: 10, lance: 0, bow: 0 }, hero: 'sera' }, 'd'),
      ),
    ).toBe('hero_busy');
    expect(
      code(() =>
        send(r, { k: 'beast', tid: firstOf(r, 'titan').id, n: { shield: 10, lance: 0, bow: 0 } }, 'd'),
      ),
    ).toBe('needs_alliance');
    const other = [...r.objs.values()].filter((o) => o.k === 'beast')[1]!;
    expect(
      code(() => send(r, { k: 'gather', tid: other.id, n: { shield: 10, lance: 0, bow: 0 } }, 'd')),
    ).toBe('bad_target');
  });

  it('recall keeps the gathered share and gives the rest back to the node', () => {
    const r = rig();
    const node = firstOf(r, 'node', (o) => o.t === 'coal');
    const m = send(r, { k: 'gather', tid: node.id, n: { shield: 40, lance: 0, bow: 0 } });
    settleAt(r, m.ta);
    const full = GAME_DATA.world.nodes.coal.amt[node.lv - 1]!;
    expect(node.left).toBe(full - m.want);
    const half = m.ta + Math.round((m.tw! - m.ta) / 2);
    r.ctx.now = half;
    recallMarch(r.ctx, r.D, m.id, r.objs);
    expect(m.st).toBe('back');
    const got = m.res!.c!;
    expect(got).toBeGreaterThan(0);
    expect(got).toBeLessThan(m.want);
    expect(node.left).toBe(full - got);
    expect(node.occ).toBeNull();
    expect(m.tb! - half).toBe(m.ta - m.t0);
    expect(code(() => recallMarch(r.ctx, r.D, m.id, r.objs))).toBe('already_returning');
    settleAt(r, m.tb!);
    expect(r.W.coal).toBe(got);
  });

  it('recall on the way out returns after the time already marched', () => {
    const r = rig();
    const m = send(r, { k: 'beast', tid: firstOf(r, 'beast').id, n: { shield: 10, lance: 0, bow: 0 } });
    r.ctx.now = T0 + 3000;
    recallMarch(r.ctx, r.D, m.id, r.objs);
    expect(m.tb).toBe(T0 + 6000);
    expect(marchPos(m, T0 + 4500)).toBeCloseTo(0.5, 5);
    const out = settleAt(r, T0 + 6000);
    expect(out.returned).toHaveLength(1);
    expect(out.reports).toHaveLength(0);
    expect(r.A.troops).toEqual(starterTroops());
  });

  it('a node someone else is gathering turns the next march back; it regrows after depletion', () => {
    const a = rig();
    const node = firstOf(a, 'node', (o) => o.t === 'alloy');
    const m1 = send(a, { k: 'gather', tid: node.id, n: { shield: 60, lance: 40, bow: 40 } }, 'p1');
    settleAt(a, m1.ta);
    // A second player (sharing the same object) arrives while p1 works.
    const b = rig();
    b.objs = a.objs;
    const m2 = send(b, { k: 'gather', tid: node.id, n: { shield: 10, lance: 0, bow: 0 } }, 'p2');
    m2.ta = m1.ta + 10;
    const out = settleAt(b, m2.ta);
    expect(out.turned).toEqual([{ id: 'p2', k: 'gather', why: 'node_taken' }]);
    // p1 empties the alloy vein (load ÷ 20 ≥ its amount for small levels? cap at what is left).
    settleAt(a, m1.tw!);
    if ((node.left ?? 0) <= 0) {
      expect(node.readyAt).toBe(m1.tw! + WORLD.gather.regrowSec * 1000);
      expect(nodeLeft(node, node.readyAt! + 1)).toBe(GAME_DATA.world.nodes.alloy.amt[node.lv - 1]);
    }
  });

  it('beasts already cleared turn the march back without a fight', () => {
    const r = rig();
    const camp = firstOf(r, 'beast');
    camp.readyAt = T0 + 10 * 60_000;
    expect(
      code(() => send(r, { k: 'beast', tid: camp.id, n: { shield: 10, lance: 0, bow: 0 } }, 'x', 1)),
    ).toBe('beast_gone');
    camp.readyAt = null;
    const m = send(r, { k: 'beast', tid: camp.id, n: { shield: 10, lance: 0, bow: 0 } }, 'x', 1);
    camp.readyAt = m.ta + 1;
    const out = settleAt(r, m.ta);
    expect(out.turned).toEqual([{ id: 'x', k: 'beast', why: 'beast_gone' }]);
    expect(out.reports).toHaveLength(0);
    expect(m.tb).toBe(m.ta + (m.ta - m.t0));
  });

  it('Frost Owl Tailwind lands every march on the road at once', () => {
    const r = rig();
    r.ctx.vip = 3;
    const m1 = send(r, { k: 'beast', tid: firstOf(r, 'beast').id, n: { shield: 10, lance: 0, bow: 0 } }, 'a');
    const m2 = send(r, { k: 'gather', tid: firstOf(r, 'node').id, n: { shield: 10, lance: 0, bow: 0 } }, 'b');
    r.ctx.now = T0 + 1000;
    recallMarch(r.ctx, r.D, m2.id, r.objs);
    expect(tailwind(r.D, T0 + 1000)).toBe(2);
    const out = settleAt(r, T0 + 1000);
    expect(out.reports).toHaveLength(1);
    expect(out.returned.map((x) => x.march.id)).toContain('b');
    expect(m1.st).toBe('back');
  });
});

describe('frontier story and artifacts', () => {
  it('explore → ready → choose: rewards, artifact, perks and the next lead', () => {
    const r = rig();
    expect(chapterState(r.D, 0, 1)).toBe('open');
    expect(chapterState(r.D, 1, 5)).toBe('locked');
    expect(code(() => send(r, { k: 'explore', tid: 'site:1' }))).toBe('site_locked');
    const m = send(r, { k: 'explore', tid: 'site:0' });
    expect(troopCount(m.tr)).toBe(WORLD.march.scouts);
    const arr = settleAt(r, m.ta);
    expect(arr.storyFound).toEqual([0]);
    expect(chapterState(r.D, 0, 1)).toBe('ready');
    settleAt(r, m.tb!);
    expect(r.W.tokens).toBe(WORLD.story.scoutReward.tok);
    expect(code(() => chooseStory(r.ctx, r.A, r.W, r.D, 1, 0))).toBe('story_not_ready');
    const res = chooseStory(r.ctx, r.A, r.W, r.D, 0, 0);
    expect(res.reward).toEqual({ c: 600, xp: 120, tok: 30 });
    expect(res.effect.fullFuel).toBe(true);
    expect(res.art).toEqual({ id: 'lamp', dup: false, set: 'light', setDone: false });
    expect(res.next).toEqual({ ch: 1, heat: 2 });
    expect(r.W.coal).toBe(600);
    expect(r.W.tokens).toBe(40);
    expect(r.A.chiefXp + r.A.chiefLv).toBeGreaterThan(1);
    expect(code(() => chooseStory(r.ctx, r.A, r.W, r.D, 0, 1))).toBe('story_done');
    expect(chapterState(r.D, 1, 1)).toBe('heat');
    expect(code(() => send(r, { k: 'explore', tid: 'site:1' }, 'm2'))).toBe('needs_furnace');
  });

  it('perks: pump, charts and vent come from the right choices', () => {
    const D = newWorld(T0, []);
    D.story.choice = [0, 1, 0, 1, 0];
    expect(storyPerks(D)).toEqual({ pump: true, charts: true, vent: true });
    D.story.choice = [1, 0, 1, 0, 1];
    expect(storyPerks(D)).toEqual({ pump: false, charts: false, vent: false });
  });

  it('duplicates become 20 tokens; the third piece completes the set', () => {
    const D = newWorld(T0, []);
    const W = wallet();
    const ids: ArtifactId[] = ['fang', 'claw'];
    for (const id of ids) giveArtifact(D, W, id);
    expect(giveArtifact(D, W, 'fang')).toMatchObject({ dup: true });
    expect(W.tokens).toBe(20);
    expect(giveArtifact(D, W, 'tshard')).toEqual({ id: 'tshard', dup: false, set: 'fauna', setDone: true });
  });
});

describe('ice fishing', () => {
  it('casts roll the fish on the server; a too-fast catch is refused; slow ones land', () => {
    const r = rig();
    r.W.bait = 2;
    const c = castLine(r.ctx, r.W, r.D, 'c1', 777);
    expect(r.W.bait).toBe(1);
    const rr = rngFor(777, 'cast');
    rr();
    expect(c.fish).toBe(rollFish(rr, 1));
    expect(c.biteAt - c.at).toBeGreaterThanOrEqual(1400);
    expect(c.biteAt - c.at).toBeLessThanOrEqual(3800);
    r.ctx.now = c.biteAt + 200;
    expect(code(() => resolveCast(r.ctx, r.A, r.W, r.D, 'c1', true))).toBe('too_fast');
    // the cast stays open after an impossible reel; a lost fish closes it at any time
    expect(r.D.cast).toEqual(c);
    expect(resolveCast(r.ctx, r.A, r.W, r.D, 'c1', false)).toMatchObject({ ok: false, reward: null });
    expect(r.D.cast).toBeNull();
    const c2 = castLine(r.ctx, r.W, r.D, 'c2', 778);
    r.ctx.now = c2.biteAt + minReelMs() + 50;
    expect(code(() => resolveCast(r.ctx, r.A, r.W, r.D, 'nope', true))).toBe('no_cast');
    r.D.cast = c2;
    const res = resolveCast(r.ctx, r.A, r.W, r.D, 'c2', true);
    expect(res.ok).toBe(true);
    expect(res.reward).toEqual(GAME_DATA.fishing.fish[c2.fish]!.rw);
    expect(r.D.fish[c2.fish]).toBe(1);
    expect(code(() => castLine(r.ctx, r.W, r.D, 'c3', 1))).toBe('no_bait');
  });

  it('a lost fish gives nothing; old casts expire; bait regenerates and can be bought', () => {
    const r = rig();
    r.W.bait = 3;
    castLine(r.ctx, r.W, r.D, 'a', 1);
    expect(resolveCast(r.ctx, r.A, r.W, r.D, 'a', false)).toMatchObject({ ok: false, reward: null });
    castLine(r.ctx, r.W, r.D, 'b', 2);
    r.ctx.now += WORLD.fishing.castTtlSec * 1000 + 1;
    expect(code(() => resolveCast(r.ctx, r.A, r.W, r.D, 'b', true))).toBe('cast_expired');
    r.W.bait = 0;
    r.D.baitAt = r.ctx.now;
    r.ctx.now += DEMO_PACING.baitRegenSec * 1000 * 3 + 5;
    settleBait(r.ctx, r.W, r.D);
    expect(r.W.bait).toBe(3);
    r.W.gems = 40;
    buyBait(r.W);
    expect(r.W).toMatchObject({ gems: 10, bait: 8 });
    expect(code(() => buyBait(r.W))).toBe('not_enough_gems');
  });
});

describe('marching troops stay out of the home count', () => {
  it('sends the chosen counts, highest tiers first', () => {
    const r = rig();
    r.A.troops.lance[2] = 5;
    const m = send(r, { k: 'beast', tid: firstOf(r, 'beast').id, n: { shield: 0, lance: 8, bow: 0 } });
    expect(m.tr.lance).toEqual([3, 0, 5, 0]);
    expect(typeCount(r.A.troops, 'lance')).toBe(40 + 5 - 8);
  });
});
