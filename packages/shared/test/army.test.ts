import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { ARMY, CITY, DEMO_PACING, GAME_DATA, PRODUCTION_PACING } from '@thawline/content';
import {
  addChiefXp,
  adoptPet,
  afkLoot,
  aggregate,
  applyArmyIntent,
  armyBonus,
  armyIntentBody,
  armyIntentPath,
  ArmyError,
  ARMY_INTENT_TYPES,
  ARMY_IDEMPOTENT,
  bannerEndsAt,
  bannerHero,
  batchMax,
  buySkin,
  buyHeroSkin,
  wearHeroSkin,
  heroPowerOf,
  heroSkinsOf,
  heroSkinDef,
  isHeroSkinId,
  HERO_SKIN_IDS,
  chiefDamageMul,
  colossusDamageCap,
  chiefPower,
  cityXp,
  counterBonus,
  counterOf,
  counterShare,
  expeditionPow,
  heroTroop,
  stageBeasts,
  teamPow,
  collectAfk,
  cutTroops,
  emptyTroops,
  fitTroops,
  energyCap,
  expeditionBattle,
  feedPet,
  skinBonus,
  skinRarity,
  SKIN_IDS,
  wardrobeBonus,
  fight,
  GACHA_ODDS,
  gearCost,
  gearQuality,
  gearStat,
  grantHero,
  healCost,
  heroLvCap,
  heroMul,
  heroPow,
  HERO_IDS,
  levelUpHero,
  makeArmy,
  marchCap,
  mulberry32,
  questLater,
  newArmy,
  recruit,
  regenEnergy,
  rollHero,
  setTeam,
  settleQueues,
  protoStagePow,
  stagePow,
  stageRamp,
  starUpHero,
  startHeal,
  startPromote,
  startTrain,
  promoteCost,
  promoteSeconds,
  TIER_COUNT,
  teamOf,
  tiersUnlocked,
  trainCost,
  trainSeconds,
  troopPow,
  upgradeGear,
  usePetSkill,
  wearSkin,
  winChance,
  woundCap,
  woundedShare,
  xpNeed,
  type ArmyCtx,
  type ArmyData,
  type Gear,
  type HeroId,
  type TroopType,
  type Troops,
  type Wallet,
} from '../src/index';
import { protoBlock, protoLine } from './support/prototype';

// ------------------------------------------------------------------ the prototype, in a VM

interface Proto {
  S: Record<string, unknown> & {
    pity: number;
    gear: Gear;
    pets: Record<string, { lv: number }>;
    chiefLv: number;
    chiefXp: number;
    gems: number;
    alloy: number;
    wounded: Troops;
    afkAt: number;
    stage: number;
    skin: string;
    warcry: number;
    hlv: Record<string, number>;
    hstar: Record<string, number>;
    laws: string[];
  };
  B: Record<string, { built: boolean; lvl: number }>;
  setNow(t: number): void;
  setRandom(r: () => number): void;
  heroPow(id: string): number;
  heroMul(id: string): number;
  rollHero(): string;
  bannerHero(): string;
  bannerEnds(): number;
  fight(
    a: Troops,
    d: Troops,
    ab: { atk: number; hp: number },
    db: { atk: number; hp: number },
  ): ReturnType<typeof fight>;
  agg(t: Troops): ReturnType<typeof aggregate>;
  cut(t: Troops, f: number): Troops;
  toWounded(l: Troops, f: number): Troops;
  makeArmy(pow: number, w: Record<string, number>, mt: number): Troops;
  stagePow(s: number): number;
  xpNeed(l: number): number;
  chiefXP(n: number): void;
  trainCost(t: number, n: number): { w: number; c: number; m: number };
  trainTime(t: number, n: number): number;
  healCost(): { c: { w: number; c: number; m: number }; n: number; time: number };
  gearCost(l: number): { a: number; c: number; g: number };
  gq(l: number): number;
  gearStat(s: string): number;
  armyBon(h: string | null): { atk: number; hp: number };
  afkLoot(): { o: Record<string, number>; h: number };
  tierMax(l: number): number;
  batchMax(): number;
  woundCap(): number;
  marchCap(): number;
}

/** Swap `from` for `to` in prototype source, failing loudly if the prototype no longer has it. */
const patch = (src: string, from: string, to: string): string => {
  if (!src.includes(from)) throw new Error(`prototype patch target missing: ${from}`);
  return src.replace(from, to);
};

/**
 * The prototype ships the first seven heroes and a two-hero banner. Our roster grew a second wave,
 * so graft it on in the same shape (appended, as in ARMY.heroes.order), rotate the banner over
 * ARMY's cycle and let an off-banner SSR pull pick among the other SSRs. The roll logic itself is
 * the prototype's, so its random stream still has to line up with ours draw for draw.
 */
function protoRoster(): string[] {
  const extra = Object.fromEntries(Object.entries(GAME_DATA.heroes));
  const heroes =
    protoBlock('const HEROES={', 'const scaleCost=') +
    `\nfor(const [k,v] of Object.entries(${JSON.stringify(extra)}))if(!HEROES[k])HEROES[k]=v;`;
  const roll = patch(
    protoLine('function rollHero'),
    "(bh==='kaia'?'sera':'kaia')",
    "(()=>{const o=Object.keys(HEROES).filter(h=>HEROES[h].rar==='SSR'&&h!==bh);return o.length===1?o[0]:o[irand(0,o.length-1)];})()",
  );
  const cycle = ARMY.gacha.bannerCycle;
  const banner = patch(
    heroes,
    "['kaia','sera'][Math.floor(now()/900000)%2]",
    `${JSON.stringify(cycle)}[Math.floor(now()/900000)%${cycle.length}]`,
  );
  return [banner, roll];
}

function loadProto(): Proto {
  const src = [
    protoLine('const TAU=Math.PI*2'),
    'let NOW=0;const now=()=>NOW;let RNG=Math.random;Math.random=()=>RNG();',
    'const S={pity:0,heroes:{},hlv:{},hstar:{},gear:{hood:0,coat:0,gloves:0,charm:0,boots:0,belt:0},pets:{fox:{lv:1,cd:0}},chiefLv:1,chiefXp:0,gems:0,alloy:0,wounded:{shield:[0,0,0,0],lance:[0,0,0,0],bow:[0,0,0,0]},troops:{shield:[0,0,0,0],lance:[0,0,0,0],bow:[0,0,0,0]},marches:[],afkAt:0,stage:1,skin:"frost",warcry:0,laws:[]};',
    'const B={};const law=id=>S.laws.includes(id);const setDone=()=>false;const atLv=()=>0;',
    'const grant=r=>{S.gems+=r.g||0;S.alloy+=r.a||0;};const mail=()=>{};const banner=()=>{};const Snd={sfx(){}};',
    ...protoRoster(),
    protoBlock('const TTYPES=', '/* bonuses */'),
    protoBlock('const GEAR=', '/* battle */'),
    protoBlock('function agg', '/* troop icons'),
    protoLine('const stagePow='),
    protoBlock('const xpNeed=', 'const XPK='),
    protoLine('function trainCost'),
    protoLine('const trainTime='),
    protoLine('function healCost'),
    protoLine('const gearCost='),
    protoLine('const AFK_MAX='),
    protoLine('const afkRate='),
    protoLine('function afkLoot'),
    `out.p={S,B,setNow:t=>{NOW=t},setRandom:r=>{RNG=r},heroPow,heroMul,rollHero,bannerHero,bannerEnds,fight,agg,cut,toWounded,makeArmy,
      stagePow,xpNeed,chiefXP,trainCost,trainTime,healCost,gearCost,gq,gearStat,armyBon,afkLoot,tierMax,batchMax,woundCap,marchCap};`,
  ].join('\n');
  const ctx = { out: {} as { p?: Proto } };
  vm.runInNewContext(src, ctx);
  return ctx.out.p!;
}

const P = loadProto();
const T0 = 1_780_000_000_000;

const ctxOf = (o: Partial<ArmyCtx> = {}): ArmyCtx => ({
  now: T0,
  pacing: DEMO_PACING,
  campLv: 1,
  infirmaryLv: 0,
  drills: false,
  vip: 0,
  ...o,
});
const wallet = (o: Partial<Wallet> = {}): Wallet => ({
  wood: 0,
  coal: 0,
  meat: 0,
  gems: 0,
  alloy: 0,
  petFood: 0,
  tomes: 0,
  ...o,
});
/** The prototype's four tiers of an army (ours has six), to compare with it. */
const four = (tr: Troops): Troops => ({
  shield: tr.shield.slice(0, 4),
  lance: tr.lance.slice(0, 4),
  bow: tr.bow.slice(0, 4),
});
/** A random army in the prototype's shape (four tiers). */
const randTroops = (rng: () => number, max: number): Troops => {
  const t = four(emptyTroops());
  for (const k of ['shield', 'lance', 'bow'] as const)
    for (let i = 0; i < 4; i++) t[k][i] = rng() < 0.3 ? 0 : Math.floor(rng() * max);
  return t;
};
const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    if (e instanceof ArmyError) return e.code;
    throw e;
  }
  return 'ok';
};

// ------------------------------------------------------------------ formulas vs the prototype

describe('hero formulas', () => {
  it('follow the prototype heroPow curve, with wider rarity gaps and a base per hero', () => {
    // the prototype weighs rarities 1.6 / 1.25 / 1; we use GAME_DATA's wider spread and each
    // hero's own base, on the same level and star curve
    const protoRarity = { SSR: 1.6, SR: 1.25, R: 1 } as const;
    for (const id of HERO_IDS) {
      const rar = GAME_DATA.heroes[id].rar;
      const k = (GAME_DATA.heroRules.rarityPowerMult[rar] * ARMY.heroes.powBias[id]) / protoRarity[rar];
      for (let s = 1; s <= 5; s++)
        for (let l = 1; l <= heroLvCap(s); l += 3) {
          P.S.hlv[id] = l;
          P.S.hstar[id] = s;
          expect(Math.abs(heroPow(id, l, s) - P.heroPow(id) * k)).toBeLessThanOrEqual(1.5);
          expect(heroMul(l, s)).toBeCloseTo(P.heroMul(id), 12);
        }
    }
    expect(GAME_DATA.heroRules.rarityPowerMult).toEqual({ SSR: 2, SR: 1.4, R: 1 });
    expect(ARMY.heroes.leaderBonus.rarity).toEqual(protoRarity);
    // each hero's own base stays inside their rarity: every SSR beats every SR, every SR every R
    const lv1 = (r: string) =>
      HERO_IDS.filter((id) => GAME_DATA.heroes[id].rar === r).map((id) => heroPow(id, 1, 1));
    expect(Math.min(...lv1('SSR'))).toBeGreaterThan(Math.max(...lv1('SR')));
    expect(Math.min(...lv1('SR'))).toBeGreaterThan(Math.max(...lv1('R')));
    expect(Object.fromEntries(HERO_IDS.map((id) => [id, heroPow(id, 1, 1)]))).toEqual({
      kenji: 212,
      sera: 205,
      kaia: 198,
      solenne: 190,
      torvin: 148,
      zara: 146,
      nika: 143,
      ivy: 139,
      bram: 134,
      lyra: 130,
      hal: 106,
      finn: 102,
      pip: 100,
      dax: 97,
      oren: 95,
    });
    expect([1, 2, 3, 4, 5].map(heroLvCap)).toEqual([20, 30, 40, 50, 60]);
    expect(HERO_IDS).toEqual(Object.keys(GAME_DATA.heroes));
  });

  it('rolls exactly like the prototype from the same random stream', () => {
    for (const rot of [900]) {
      const ours = mulberry32(99);
      P.setRandom(mulberry32(99));
      let pity = 0;
      P.S.pity = 0;
      for (let i = 0; i < 6000; i++) {
        const now = T0 + i * 7 * 60_000;
        P.setNow(now);
        expect(bannerHero(now, rot)).toBe(P.bannerHero());
        expect(bannerEndsAt(now, rot)).toBe(P.bannerEnds());
        const r = rollHero(ours, pity, bannerHero(now, rot));
        pity = r.pity;
        expect(r.id).toBe(P.rollHero());
        expect(pity).toBe(P.S.pity);
      }
    }
  });

  it('publishes the GAME_DATA odds, keeps them over many pulls and never passes pity', () => {
    expect(GACHA_ODDS).toMatchObject({ SSR: 0.05, SR: 0.35, R: 0.6, pity: 50, cost1: 100, cost10: 900 });
    const rng = mulberry32(7);
    const n = 200_000;
    const count = { SSR: 0, SR: 0, R: 0 } as Record<string, number>;
    let banner = 0;
    let pity = 0;
    let dry = 0;
    let maxDry = 0;
    for (let i = 0; i < n; i++) {
      const r = rollHero(rng, pity, 'kaia');
      pity = r.pity;
      const rar = GAME_DATA.heroes[r.id].rar;
      count[rar]!++;
      if (rar === 'SSR') {
        if (r.id === 'kaia') banner++;
        dry = 0;
      } else maxDry = Math.max(maxDry, ++dry);
    }
    expect(maxDry).toBeLessThan(50);
    // pity lifts the SSR rate a little above the base 5%
    expect(count.SSR! / n).toBeGreaterThan(0.05);
    expect(count.SSR! / n).toBeLessThan(0.065);
    expect(count.SR! / n).toBeCloseTo((0.35 * (1 - count.SSR! / n)) / 0.95, 1);
    expect(banner / count.SSR!).toBeGreaterThan(0.7);
  });
});

describe('troop formulas', () => {
  it('match the prototype costs, batch, capacities and tier unlocks', () => {
    for (let camp = 0; camp <= 15; camp++) {
      P.B.camp = { built: camp > 0, lvl: camp };
      P.B.infirmary = { built: camp > 0, lvl: camp };
      P.S.chiefLv = camp + 2;
      // the prototype's four tiers, then Warlords at camp Lv.12 and Legends at Lv.15
      expect(tiersUnlocked(camp)).toBe(P.tierMax(camp) + (camp >= 12 ? 1 : 0) + (camp >= 15 ? 1 : 0));
      // armies are bigger than the prototype's (40 + 20/camp, 300 + 150/infirmary, 120 + 60/camp + 10/chief)
      expect(batchMax(camp)).toBe(100 + 40 * Math.max(1, camp));
      expect(woundCap(camp)).toBe(500 + 250 * camp);
      expect(marchCap(camp, camp + 2)).toBe(300 + 100 * Math.max(1, camp) + 20 * (camp + 2));
      for (let t = 0; t < 4; t++)
        for (const n of [1, 7, 40, 300]) {
          expect(trainCost(t, n)).toEqual(P.trainCost(t, n));
          P.S.laws = [];
          expect(trainSeconds(t, n, camp, false, DEMO_PACING.troopTrainSecondsEach)).toBeCloseTo(
            P.trainTime(t, n),
            9,
          );
          P.S.laws = ['drills'];
          expect(trainSeconds(t, n, camp, true, DEMO_PACING.troopTrainSecondsEach)).toBeCloseTo(
            P.trainTime(t, n),
            9,
          );
        }
    }
    // production pacing only swaps the per-troop seconds
    expect(trainSeconds(3, 10, 1, false, PRODUCTION_PACING.troopTrainSecondsEach)).toBe(400);
  });

  it('heals for 40% of wood and meat at 0.25 s per troop, like the prototype', () => {
    const rng = mulberry32(3);
    for (let i = 0; i < 50; i++) {
      const w = randTroops(rng, 200);
      P.S.wounded = w;
      const p = P.healCost();
      const o = healCost(w);
      expect(o.cost).toEqual(p.c);
      expect(o.n).toBe(p.n);
      expect(o.seconds).toBeCloseTo(p.time, 9);
    }
  });
});

describe('battle model', () => {
  it('replicates the prototype fight() outcome for thousands of random battles', () => {
    const rng = mulberry32(2026);
    let wins = 0;
    for (let i = 0; i < 3000; i++) {
      const a = randTroops(rng, 400);
      const d = randTroops(rng, 400);
      const ab = { atk: 1 + rng() * 0.6, hp: 1 + rng() * 0.4 };
      const db = { atk: 1 + rng() * 0.6, hp: 1 + rng() * 0.4 };
      const ours = fight(a, d, ab, db);
      const proto = P.fight(a, d, ab, db);
      expect(ours.win).toBe(proto.win);
      for (const k of ['lossA', 'lossD', 'dA', 'dD', 'ratio'] as const)
        expect(ours[k]).toBeCloseTo(proto[k], 9);
      expect(aggregate(a)).toEqual(P.agg(a));
      if (ours.win) wins++;
    }
    expect(wins).toBeGreaterThan(900);
    expect(wins).toBeLessThan(2100);
  });

  it('follows the counter triangle: Shieldwall beats an equal force of Lancers', () => {
    const a = emptyTroops();
    const d = emptyTroops();
    a.shield[0] = 100;
    d.lance[0] = 100;
    const one = { atk: 1, hp: 1 };
    expect(fight(a, d, one, one).win).toBe(true);
    expect(fight(d, a, one, one).win).toBe(false);
    // the defender loses everything; a beaten attacker loses 75%
    expect(fight(a, d, one, one).lossD).toBe(1);
    expect(fight(d, a, one, one).lossA).toBe(0.75);
  });

  it('cuts losses, fills the infirmary best tiers first and builds NPC armies like the prototype', () => {
    const rng = mulberry32(11);
    for (let i = 0; i < 200; i++) {
      const tr = randTroops(rng, 300);
      const frac = rng();
      const ours = structuredClone(tr);
      const theirs = structuredClone(tr);
      const lostO = cutTroops(ours, frac);
      const lostP = P.cut(theirs, frac);
      expect(four(lostO)).toEqual(lostP);
      expect(four(ours)).toEqual(four(theirs));
      const inf = Math.floor(rng() * 4);
      P.B.infirmary = { built: inf > 0, lvl: inf };
      P.S.wounded = four(emptyTroops());
      // the prototype's infirmary room (ours is bigger), to compare the filling order
      expect(four(woundedShare(lostO, 0.5, P.woundCap()))).toEqual(P.toWounded(lostP, 0.5));
      const pow = Math.floor(rng() * 20000);
      const w = { shield: rng() * 3, lance: rng() * 3, bow: rng() * 3 + 0.1 };
      const mt = Math.floor(rng() * 4);
      expect(four(makeArmy(pow, w, mt))).toEqual(P.makeArmy(pow, w, mt));
      // NPC armies keep to the classic tiers even when asked for more
      expect(makeArmy(pow, w, mt + 3).shield.slice(4)).toEqual([0, 0]);
    }
  });

  it('computes troop bonuses (gear, hound, leader, skin, warcry) like the prototype armyBon', () => {
    const rng = mulberry32(5);
    for (let i = 0; i < 100; i++) {
      const A = newArmy(T0);
      for (const k of Object.keys(A.gear) as (keyof Gear)[]) A.gear[k] = Math.floor(rng() * 41);
      const hound = rng() < 0.5 ? Math.floor(rng() * 30) + 1 : 0;
      if (hound) A.pets.hound = { lv: hound, readyAt: 0 };
      A.skin = (['frost', 'pine', 'aurora', 'ember'] as const)[Math.floor(rng() * 4)]!;
      A.warcry = rng() < 0.5;
      const h = HERO_IDS[Math.floor(rng() * HERO_IDS.length)]!;
      A.heroes[h] = { lvl: 1 + Math.floor(rng() * 30), stars: 1 + Math.floor(rng() * 5), shards: 0 };
      P.S.gear = { ...A.gear };
      P.S.pets = hound ? { fox: { lv: 1 }, hound: { lv: hound } } : { fox: { lv: 1 } };
      P.S.skin = A.skin;
      P.S.warcry = A.warcry ? 1 : 0;
      P.S.hlv[h] = A.heroes[h]!.lvl;
      P.S.hstar[h] = A.heroes[h]!.stars;
      const o = armyBonus(A, h, T0);
      const p = P.armyBon(h);
      expect(o.atk).toBeCloseTo(p.atk, 12);
      expect(o.hp).toBeCloseTo(p.hp, 12);
      for (const st of ['hp', 'atk', 'spd', 'def'] as const)
        expect(gearStat(A.gear, st)).toBeCloseTo(P.gearStat(st), 12);
    }
  });
});

describe('expedition, AFK, Chief and gear tables', () => {
  it('match the prototype stage power, AFK loot, XP curve and gear costs', () => {
    for (let s = 1; s <= 80; s++) expect(protoStagePow(s)).toBe(P.stagePow(s));
    // the first stages are softer (a lone starting hero can win them), then the prototype curve
    // scaled up with the wider hero power spread
    expect([1, 2, 3, 4, 5].map(stagePow)).toEqual([99, 138, 189, 255, 341]);
    expect(stageRamp(1)).toBe(ARMY.expedition.earlyRamp.start);
    for (let s = 1; s < 80; s++) expect(stagePow(s + 1)).toBeGreaterThan(stagePow(s));
    const scale = ARMY.expedition.enemyPow.scale;
    for (let s = ARMY.expedition.earlyRamp.stages; s <= 80; s++)
      expect(Math.abs(stagePow(s) - P.stagePow(s) * scale)).toBeLessThanOrEqual(1);
    // the first hero (an SR at Lv.2) is the favourite on stage 1 and has a fair shot at stage 2
    const first = heroPow(CITY.pod.hero as HeroId, 2, 1);
    expect(winChance(first, stagePow(1))).toBeGreaterThan(0.9);
    expect(winChance(first, stagePow(2))).toBeGreaterThan(0.6);
    for (let L = 1; L <= 60; L++) expect(xpNeed(L)).toBe(P.xpNeed(L));
    expect(GAME_DATA.chief.xpPerLevel.length).toBe(30);
    for (let lv = 0; lv < 40; lv++) {
      expect(gearCost(lv)).toEqual(P.gearCost(lv));
      expect(gearQuality(lv)).toBe(P.gq(lv));
    }
    expect(gearCost(40)).toBeNull();
    for (const stage of [1, 4, 17])
      for (const h of [0, 0.3, 1, 5.5, 8, 30]) {
        P.S.stage = stage;
        P.S.afkAt = T0;
        P.setNow(T0 + h * 3_600_000);
        const p = P.afkLoot();
        const o = afkLoot(stage, T0, T0 + h * 3_600_000, DEMO_PACING.afkMaxHours);
        expect(o.hours).toBeCloseTo(p.h, 9);
        expect(o.loot).toEqual(p.o);
      }
  });

  it('levels the Chief like the prototype chiefXP, with gems and alloy each level', () => {
    const rng = mulberry32(8);
    const A = newArmy(T0);
    const W = wallet();
    Object.assign(P.S, { chiefLv: 1, chiefXp: 0, gems: 0, alloy: 0, pets: { fox: { lv: 1 } } });
    for (let i = 0; i < 400; i++) {
      const n = Math.floor(rng() * 3000);
      addChiefXp(A, W, n);
      P.chiefXP(n);
      expect([A.chiefLv, A.chiefXp, W.gems, W.alloy]).toEqual([
        P.S.chiefLv,
        P.S.chiefXp,
        P.S.gems,
        P.S.alloy,
      ]);
    }
  });

  it('equal or more power always wins; below it the chance falls with the gap', () => {
    expect(winChance(100, 100)).toBe(1);
    expect(winChance(325, 304)).toBe(1);
    // equal as shown on screen counts as equal
    expect(winChance(303.6, 304)).toBe(1);
    expect(winChance(5000, 100)).toBe(1);
    expect(winChance(95, 100)).toBeCloseTo(0.8, 12);
    expect(winChance(90, 100)).toBeCloseTo(0.6, 12);
    expect(winChance(80, 100)).toBeCloseTo(0.2, 12);
    expect(winChance(1, 1000)).toBe(0.04);
    // never more likely to win with less power
    for (let p = 1; p < 120; p++) expect(winChance(p + 1, 100)).toBeGreaterThanOrEqual(winChance(p, 100));
  });
});

// ------------------------------------------------------------------ actions

describe('hero actions', () => {
  it('gives an unowned SR/R hero on the first recruit, then rolls; duplicates become shards', () => {
    const A = newArmy(T0);
    const W = wallet({ gems: 2000 });
    const r = recruit(ctxOf(), A, W, 1, mulberry32(1));
    expect(W.gems).toBe(1900);
    expect(GAME_DATA.heroes[r.ids[0]!].rar).not.toBe('SSR');
    expect(r.news).toEqual([true]);
    expect(A.firstRecruit).toBe(true);
    expect(A.leader).toBe(r.ids[0]);
    expect(A.team).toEqual([r.ids[0]]);
    const ten = recruit(ctxOf(), A, W, 10, mulberry32(2));
    expect(W.gems).toBe(1000);
    expect(ten.ids.length).toBe(10);
    expect(A.counts.recruits).toBe(11);
    const dupes = ten.news.filter((x) => !x).length;
    const shards = HERO_IDS.reduce((s, id) => s + (A.heroes[id]?.shards ?? 0), 0);
    expect(shards).toBe(dupes * 10);
    expect(A.team.length).toBeLessThanOrEqual(3);
    expect(code(() => recruit(ctxOf(), A, wallet({ gems: 50 }), 1, mulberry32(3)))).toBe('not_enough_gems');
  });

  it('guarantees the banner hero by pity and rotates the banner on the pacing profile', () => {
    const A = newArmy(T0);
    A.firstRecruit = true;
    A.pity = 49;
    const W = wallet({ gems: 100 });
    const r = recruit(ctxOf({ pacing: PRODUCTION_PACING }), A, W, 1, () => 0.99);
    expect(r.ids).toEqual([bannerHero(T0, PRODUCTION_PACING.bannerRotationSec)]);
    expect(A.pity).toBe(0);
    const week = 7 * 24 * 3600 * 1000;
    expect(bannerHero(T0, PRODUCTION_PACING.bannerRotationSec)).not.toBe(
      bannerHero(T0 + week, PRODUCTION_PACING.bannerRotationSec),
    );
  });

  it('levels with 8×lvl tomes up to the star cap and stars up with 10/20/40/80 shards', () => {
    const A = newArmy(T0);
    grantHero(A, 'bram');
    const W = wallet({ tomes: 8 });
    levelUpHero(A, W, 'bram');
    expect(A.heroes.bram!.lvl).toBe(2);
    expect(W.tomes).toBe(0);
    expect(code(() => levelUpHero(A, W, 'bram'))).toBe('not_enough_tomes');
    A.heroes.bram!.lvl = 20;
    expect(code(() => levelUpHero(A, wallet({ tomes: 1e6 }), 'bram'))).toBe('hero_max_level');
    expect(code(() => starUpHero(A, 'bram'))).toBe('not_enough_shards');
    A.heroes.bram!.shards = 10 + 20 + 40 + 80;
    for (let s = 1; s < 5; s++) starUpHero(A, 'bram');
    expect(A.heroes.bram).toMatchObject({ stars: 5, shards: 0 });
    expect(code(() => starUpHero(A, 'bram'))).toBe('hero_max_stars');
    expect(code(() => levelUpHero(A, W, 'sera'))).toBe('hero_not_owned');
  });

  it('sets a valid team, else fights with the three strongest heroes', () => {
    const A = newArmy(T0);
    for (const id of ['bram', 'oren', 'dax', 'sera'] as HeroId[]) grantHero(A, id);
    A.team = [];
    expect(teamOf(A)[0]).toBe('sera');
    expect(code(() => setTeam(A, ['bram', 'bram']))).toBe('bad_team');
    expect(code(() => setTeam(A, ['bram', 'kaia']))).toBe('hero_not_owned');
    setTeam(A, ['oren', 'dax']);
    expect(teamOf(A)).toEqual(['oren', 'dax']);
  });

  it('saves the troops each hero leads; leading the troops that beat the beasts adds trip power', () => {
    const A = newArmy(T0);
    for (const id of ['bram', 'sera', 'nika'] as HeroId[]) grantHero(A, id);
    A.troops = emptyTroops();
    expect(heroTroop(A, 'sera')).toBe(ARMY.lineup.natural.sera);
    // troops only for heroes in the team, and only real troop types
    expect(code(() => setTeam(A, ['bram'], { sera: 'bow' }))).toBe('bad_team');
    expect(code(() => setTeam(A, ['bram'], { bram: 'pike' as TroopType }))).toBe('bad_team');
    setTeam(A, ['bram', 'sera'], { sera: 'shield' });
    expect(A.lineup).toEqual({ sera: 'shield' });
    expect(heroTroop(A, 'sera')).toBe('shield');
    expect(
      applyArmyIntent(ctxOf(), A, wallet(), { t: 'heroes.team', ids: ['sera'], troops: { sera: 'bow' } }),
    ).toEqual({
      team: ['sera'],
      lineup: { sera: 'bow' },
    });
    setTeam(A, ['bram', 'sera'], { sera: 'lance' });
    // early stages are wolves (beaten by Shieldwall); every 5th stage is a boss with a titan and a wraith
    expect(stageBeasts(2)).toEqual(['wolf', 'wolf', 'wolf']);
    expect(stageBeasts(5)).toEqual(['titan', 'wraith', 'wolf']);
    expect([counterOf('wolf'), counterOf('wraith'), counterOf('titan')]).toEqual(['shield', 'lance', 'bow']);
    // no soldiers of the type: no bonus
    expect(counterBonus(A, A.team, 2)).toBe(0);
    A.troops.shield[0] = 10;
    expect(counterBonus(A, A.team, 2)).toBeCloseTo(ARMY.lineup.counterBonus);
    expect(expeditionPow(A, A.team, 2)).toBe(Math.round(teamPow(A, A.team) * (1 + ARMY.lineup.counterBonus)));
    // the boss: Bram's Shieldwall covers the wolf, Sera's Lancers only once there are some
    expect(counterShare(A, A.team, 5)).toBeCloseTo(1 / 3);
    A.troops.lance[0] = 10;
    expect(counterShare(A, A.team, 5)).toBeCloseTo(2 / 3);
    // the trip fights with that power
    A.stage = 2;
    const r = expeditionBattle(ctxOf(), A, wallet(), () => 0.01);
    expect(r.teamPow).toBe(expeditionPow(A, A.team, 2));
    expect(r.teamPow).toBeGreaterThan(teamPow(A, A.team));
  });
});

describe('troop actions', () => {
  it('trains one batch at a time with tier unlocks and finishes on time with Chief XP', () => {
    const A = newArmy(T0);
    const W = wallet({ wood: 10_000, coal: 10_000, meat: 10_000 });
    expect(code(() => startTrain(ctxOf({ campLv: 0 }), A, W, 'shield', 0, 10))).toBe('camp_required');
    expect(code(() => startTrain(ctxOf({ campLv: 2 }), A, W, 'shield', 1, 10))).toBe('tier_locked');
    const q = startTrain(ctxOf({ campLv: 1 }), A, W, 'bow', 0, 500);
    expect(q.n).toBe(140); // clamped to the batch
    expect(W.wood).toBe(10_000 - 6 * 140);
    expect(q.endAt - q.startAt).toBe(Math.round(140 * 1.2 * 1000));
    expect(code(() => startTrain(ctxOf(), A, W, 'bow', 0, 1))).toBe('train_busy');
    expect(settleQueues(A, W, q.endAt - 1).trained).toBeNull();
    const s = settleQueues(A, W, q.endAt);
    expect(s.trained).toMatchObject({ k: 'bow', n: 140 });
    expect(A.troops.bow[0]).toBe(80 + 140);
    expect(A.chiefXp).toBe(28);
    expect(code(() => startTrain(ctxOf(), A, wallet(), 'bow', 0, 1))).toBe('not_enough_resources');
  });

  it('promotes troops a tier up for the difference in cost and time, in the training queue', () => {
    const A = newArmy(T0);
    const W = wallet({ wood: 100_000, coal: 100_000, meat: 100_000 });
    expect(TIER_COUNT).toBe(6);
    expect(A.troops.shield).toEqual([100, 0, 0, 0, 0, 0]);
    // the next tier must be unlocked: Veterans need camp Lv.3
    expect(code(() => startPromote(ctxOf({ campLv: 2 }), A, W, 'shield', 0, 10))).toBe('tier_locked');
    expect(code(() => startPromote(ctxOf({ campLv: 0 }), A, W, 'shield', 0, 10))).toBe('camp_required');
    expect(code(() => startPromote(ctxOf({ campLv: 15 }), A, W, 'shield', 5, 10))).toBe('bad_tier');
    expect(code(() => startPromote(ctxOf({ campLv: 6 }), A, W, 'shield', 1, 10))).toBe('nothing_to_promote');
    // at most the troops there are (and a batch)
    const q = startPromote(ctxOf({ campLv: 3 }), A, W, 'shield', 0, 500);
    expect(q).toMatchObject({ k: 'shield', t: 1, from: 0, n: 100 });
    expect(A.troops.shield[0]).toBe(0);
    expect(promoteCost(0, 100)).toEqual({ w: 400, c: 200, m: 300 });
    expect(W).toMatchObject({ wood: 100_000 - 400, coal: 100_000 - 200, meat: 100_000 - 300 });
    const secs = promoteSeconds(0, 100, 3, false, DEMO_PACING.troopTrainSecondsEach);
    expect(secs).toBeCloseTo((100 * (1.8 - 1.2)) / (1 + 0.08 * 2), 9);
    expect(q.endAt - q.startAt).toBe(Math.round(secs * 1000));
    expect(code(() => startPromote(ctxOf({ campLv: 3 }), A, W, 'lance', 0, 5))).toBe('train_busy');
    expect(code(() => startTrain(ctxOf({ campLv: 3 }), A, W, 'lance', 0, 5))).toBe('train_busy');
    const s = settleQueues(A, W, q.endAt);
    expect(s.trained).toMatchObject({ t: 1, from: 0, n: 100 });
    expect(A.troops.shield).toEqual([0, 100, 0, 0, 0, 0]);
    // power grows with the tier
    expect(troopPow(A.troops)).toBe(100 * 6 + 80 * 3 * 2);
    // Legends: camp Lv.15, the top tier
    A.troops.bow[4] = 7;
    const L = applyArmyIntent(ctxOf({ campLv: 15 }), A, W, { t: 'troops.promote', k: 'bow', tier: 4, n: 3 });
    expect(L).toMatchObject({ t: 5, n: 3 });
    expect(A.troops.bow[4]).toBe(4);
  });

  it('pads saves made with four tiers', () => {
    const old = { shield: [5, 4, 3, 2], lance: [1, null, 2], bow: [] } as never;
    expect(fitTroops(old)).toEqual({
      shield: [5, 4, 3, 2, 0, 0],
      lance: [1, 0, 2, 0, 0, 0],
      bow: [0, 0, 0, 0, 0, 0],
    });
    expect(fitTroops(null)).toEqual(emptyTroops());
  });

  it('heals every wounded troop for 40% of the cost', () => {
    const A = newArmy(T0);
    A.wounded.shield[1] = 100;
    const W = wallet({ wood: 10_000, meat: 10_000 });
    const q = startHeal(ctxOf(), A, W);
    expect(W.wood).toBe(10_000 - 400);
    expect(W.meat).toBe(10_000 - 320);
    expect(q.totalMs).toBe(25_000);
    expect(A.wounded.shield[1]).toBe(0);
    expect(code(() => startHeal(ctxOf(), A, W))).toBe('heal_busy');
    settleQueues(A, W, q.endAt);
    expect(A.troops.shield[1]).toBe(100);
    expect(code(() => startHeal(ctxOf(), A, W))).toBe('nothing_to_heal');
  });
});

describe('expedition & AFK actions', () => {
  it('spends energy, regenerates it on the pacing clock and pays tomes, gems and boss shards', () => {
    const A = newArmy(T0);
    grantHero(A, 'sera');
    A.heroes.sera!.lvl = 20;
    const W = wallet();
    const ctx = ctxOf();
    // at least as strong as the stage: a win even on the unluckiest roll
    const r = expeditionBattle(ctx, A, W, () => 0.999);
    expect(r).toMatchObject({
      stage: 1,
      win: true,
      chance: 1,
      teamPow: heroPow('sera', 20, 1),
      enemyPow: stagePow(1),
    });
    expect(r.reward).toMatchObject({ t: 12, g: 5, xp: 15 });
    expect(A.stage).toBe(2);
    expect(A.energy).toBe(9);
    expect(W).toMatchObject({ tomes: 12, gems: 5 });
    A.stage = 5;
    const boss = expeditionBattle(ctx, A, W, () => 0.01);
    expect(boss.boss).toBe(true);
    expect(Object.values(boss.reward!.sh!)).toEqual([5]);
    // a squad weaker than the stage can lose: the energy is spent and the stage stays
    A.stage = 40;
    const lose = expeditionBattle(ctx, A, W, () => 0.999);
    expect(lose.teamPow).toBeLessThan(lose.enemyPow);
    expect(lose.win).toBe(false);
    expect(A.stage).toBe(40);
    expect(A.energy).toBe(7);
    regenEnergy(ctxOf({ now: T0 + 90_000 * 2 + 5 }), A);
    expect(A.energy).toBe(9);
    regenEnergy(ctxOf({ now: T0 + 90_000 * 50 }), A);
    expect(A.energy).toBe(10);
    expect(energyCap(4)).toBe(15);
    A.energy = 0;
    A.energyAt = T0 + 90_000 * 50;
    expect(code(() => expeditionBattle(ctxOf({ now: T0 + 90_000 * 50 }), A, W, () => 0))).toBe('no_energy');
    expect(code(() => expeditionBattle(ctx, newArmy(T0), W, () => 0))).toBe('no_team');
  });

  it('collects AFK loot capped by the pacing profile', () => {
    const A = newArmy(T0);
    A.stage = 3;
    const W = wallet();
    expect(code(() => collectAfk(ctxOf(), A, W))).toBe('nothing_to_collect');
    const r = collectAfk(ctxOf({ now: T0 + 20 * 3_600_000, pacing: PRODUCTION_PACING }), A, W);
    expect(r.hours).toBe(12);
    expect(W).toMatchObject({
      wood: 300 * 3 * 12,
      coal: 160 * 3 * 12,
      meat: 200 * 3 * 12,
      tomes: 8 * 3 * 12,
      alloy: 3 * 3 * 12,
    });
    expect(A.afkAt).toBe(T0 + 20 * 3_600_000);
  });
});

describe('Chief, gear, pets and skins', () => {
  it('turns city progress into Chief XP after a baseline, and the owl joins at Lv.5', () => {
    const A = newArmy(T0);
    const W = wallet();
    const stats = { wood: 10, mined: 0, fed: 0, rescued: 0, kills: 0, research: 0, chests: 0 };
    expect(cityXp(A, { stats, quest: 0, buildingLevels: 1 })).toBe(0);
    const xp = cityXp(A, {
      stats: { ...stats, wood: 30, rescued: 2, research: 1 },
      quest: 2,
      buildingLevels: 3,
    });
    expect(xp).toBe(20 * 1 + 2 * 15 + 40 + 2 * 25 + 2 * 20);
    const ups = addChiefXp(A, W, 120 + 158 + 209 + 276);
    expect(ups.map((u) => u.lv)).toEqual([2, 3, 4, 5]);
    expect(ups[3]!.owl).toBe(true);
    expect(A.pets.owl).toEqual({ lv: 1, readyAt: 0 });
    expect(W.gems).toBe(10 * (2 + 3 + 4 + 5));
  });

  it('upgrades gear with alloy and coal, ascending with gems every 8 levels', () => {
    const A = newArmy(T0);
    const W = wallet({ alloy: 1e6, coal: 1e6, gems: 39 });
    for (let i = 0; i < 8; i++) upgradeGear(A, W, 'gloves');
    expect(A.gear.gloves).toBe(8);
    expect(code(() => upgradeGear(A, W, 'gloves'))).toBe('not_enough_gems');
    W.gems = 40;
    upgradeGear(A, W, 'gloves');
    expect(W.gems).toBe(0);
    A.gear.gloves = 40;
    expect(code(() => upgradeGear(A, W, 'gloves'))).toBe('gear_max');
    expect(code(() => upgradeGear(A, wallet(), 'hood'))).toBe('not_enough_alloy');
  });

  it('feeds, adopts and uses pets with cooldowns', () => {
    const A = newArmy(T0);
    const W = wallet({ petFood: 10, gems: 1000 });
    expect(feedPet(A, W, 'fox')).toBe(2);
    expect(W.petFood).toBe(0);
    expect(code(() => feedPet(A, W, 'fox'))).toBe('not_enough_pet_food');
    const s = usePetSkill(ctxOf(), A, W, 'fox');
    expect(s.reward).toEqual({ w: 500, c: 500 });
    expect(code(() => usePetSkill(ctxOf({ now: T0 + 599_000 }), A, W, 'fox'))).toBe('cooldown');
    expect(code(() => usePetSkill(ctxOf(), A, W, 'hound'))).toBe('pet_not_owned');
    adoptPet(A, W, 'hound');
    expect(W.gems).toBe(20);
    usePetSkill(ctxOf(), A, W, 'hound');
    expect(A.warcry).toBe(true);
    expect(code(() => adoptPet(A, W, 'hound'))).toBe('pet_owned');
    expect(code(() => adoptPet(A, W, 'fox'))).toBe('pet_owned');
  });

  it('buys and wears skins; the Ember Lord is a first top-up gift only', () => {
    const A = newArmy(T0);
    const W = wallet({ gems: 1000 });
    buySkin(A, W, 'pine');
    expect(A.skin).toBe('pine');
    expect(W.gems).toBe(520);
    expect(code(() => buySkin(A, W, 'aurora'))).toBe('not_enough_gems');
    expect(code(() => buySkin(A, W, 'ember'))).toBe('skin_gift_only');
    expect(code(() => buySkin(A, W, 'pine'))).toBe('skin_owned');
    wearSkin(A, 'frost');
    expect(A.skin).toBe('frost');
    expect(code(() => wearSkin(A, 'aurora'))).toBe('skin_not_owned');
  });

  it('M10 outfits: rarities, bonuses of the outfit worn, the wardrobe and bundle-only legendaries', () => {
    expect(SKIN_IDS).toHaveLength(Object.keys(GAME_DATA.skins).length);
    expect(SKIN_IDS.map(skinRarity).filter((r) => r === 'legendary')).toHaveLength(6);
    const A = newArmy(T0);
    const W = wallet({ gems: 5000 });
    const base = armyBonus(A, null, T0);
    expect(skinBonus(A.skin, A.skins)).toEqual({ atk: 0, hp: 0, chief: 0 });
    // Blizzard Warlord: +8% attack worn, +2% wardrobe (epic)
    buySkin(A, W, 'blizzard');
    expect(W.gems).toBe(5000 - 1880);
    expect(armyBonus(A, null, T0).atk - base.atk).toBeCloseTo(0.1, 12);
    expect(armyBonus(A, null, T0).hp - base.hp).toBeCloseTo(0.02, 12);
    // Wolfpelt Hunter worn: the Chief hits harder; the Warlord still counts in the wardrobe
    buySkin(A, W, 'hunter');
    expect(chiefDamageMul(A, T0)).toBeCloseTo(1.15, 12);
    expect(wardrobeBonus(A.skins)).toBeCloseTo(0.03, 12);
    expect(armyBonus(A, null, T0).atk - base.atk).toBeCloseTo(0.03, 12);
    wearSkin(A, 'blizzard');
    expect(chiefDamageMul(A, T0)).toBe(1);
    // legendaries come only with their top-up bundle
    expect(code(() => buySkin(A, W, 'phoenix'))).toBe('skin_bundle_only');
    for (const id of ['winterking', 'stormcaller', 'frostempress', 'sunforge', 'shadowfang'] as const)
      expect(code(() => buySkin(A, W, id))).toBe('skin_bundle_only');
    // a full wardrobe: 5 rare, 4 epic, 6 legendary
    expect(wardrobeBonus(SKIN_IDS)).toBeCloseTo(0.05 + 0.08 + 0.18, 12);
    const ph = skinBonus('phoenix', SKIN_IDS);
    expect(ph.atk).toBeCloseTo(0.12 + 0.31, 12);
    expect(ph.hp).toBeCloseTo(0.31, 12);
    expect(ph.chief).toBe(0.3);
    // the four new legendaries: Sunforge Titan is all-round, the others lean one way
    expect(skinBonus('sunforge', [])).toEqual({ atk: 0.07, hp: 0.07, chief: 0.2 });
    expect(skinBonus('frostempress', [])).toEqual({ atk: 0.04, hp: 0.14, chief: 0 });
    expect(skinBonus('shadowfang', [])).toEqual({ atk: 0.14, hp: 0, chief: 0 });
    expect(skinBonus('stormcaller', [])).toEqual({ atk: 0.12, hp: 0, chief: 0 });
    // an unknown id in an old save counts nothing
    expect(wardrobeBonus(['frost', 'nope' as never, 'pine', 'pine'])).toBeCloseTo(0.01, 12);
  });

  it('the Colossus cap grows with the Chief damage of the outfit', () => {
    const i = { torchLv: 3, arrowsLv: 2, towers: [], hero: null, heroMul: 1 };
    expect(colossusDamageCap({ ...i, chiefMul: 1.3 })).toBeGreaterThan(colossusDamageCap(i) * 1.29);
    expect(colossusDamageCap({ ...i, chiefMul: 1 })).toBe(colossusDamageCap(i));
  });

  it('adds up Chief power like the prototype power()', () => {
    const A: ArmyData = newArmy(T0);
    grantHero(A, 'sera');
    grantHero(A, 'oren');
    A.gear.hood = 3;
    A.chiefLv = 4;
    const p = chiefPower({ furnaceLvl: 3, buildingLevels: 7, survivors: 5, warmCells: 801 }, A);
    const expected =
      3 * 1200 +
      7 * 450 +
      5 * 150 +
      (heroPow('sera', 1, 1) + heroPow('oren', 1, 1)) * 4 +
      Math.floor(801 * 1.5) +
      troopPow(A.troops) +
      3 * 60 +
      1 * 90 +
      4 * 200;
    expect(p.total).toBe(expected);
    expect(p.troops).toBe(100 * 3 + 80 * 3 + 80 * 3);
  });
});

describe('intents', () => {
  it('map to the HANDOFF routes and dispatch to the actions', () => {
    expect(ARMY_INTENT_TYPES.map(armyIntentPath)).toContain('/heroes/levelup');
    expect(armyIntentPath('troops.train')).toBe('/troops/train');
    expect(armyIntentBody({ t: 'troops.train', k: 'bow', tier: 0, n: 5 })).toEqual({
      k: 'bow',
      tier: 0,
      n: 5,
    });
    const A = newArmy(T0);
    const W = wallet({ gems: 480 });
    applyArmyIntent(ctxOf(), A, W, { t: 'skins.buy', id: 'pine' });
    expect(A.skins).toContain('pine');
    expect(ARMY.skins.giftOnly).toEqual(['ember']);
  });
});

describe('hero outfits', () => {
  it('give every hero a rare, an epic and a legendary outfit with a price, a bonus and battle colours', () => {
    expect(HERO_SKIN_IDS).toHaveLength(HERO_IDS.length * 3);
    const pow = { rare: 0.05, epic: 0.08, legendary: 0.12 } as const;
    for (const hero of HERO_IDS) {
      const ids = heroSkinsOf(hero);
      expect(
        ids.map((id) => heroSkinDef(id).rarity),
        hero,
      ).toEqual(['rare', 'epic', 'legendary']);
      // a grander outfit costs more
      const gems = ids.map((id) => heroSkinDef(id).gems);
      expect(gems[0]!, hero).toBeLessThan(gems[1]!);
      expect(gems[1]!, hero).toBeLessThan(gems[2]!);
    }
    // the first seven heroes' original outfits are their epic ones
    for (const id of [
      'sera_frost',
      'kaia_crimson',
      'bram_lion',
      'nika_fox',
      'lyra_moon',
      'oren_neon',
      'dax_lava',
    ] as const)
      expect(heroSkinDef(id).rarity).toBe('epic');
    for (const id of HERO_SKIN_IDS) {
      const d = heroSkinDef(id);
      expect(id.startsWith(d.hero + '_')).toBe(true);
      expect(d.gems).toBeGreaterThan(0);
      expect(d.pow).toBe(pow[d.rarity]);
      for (const c of [d.kit.col, d.kit.col2, d.kit.hair, d.kit.proj]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(isHeroSkinId('sera_frost')).toBe(true);
    expect(isHeroSkinId('frost')).toBe(false);
  });

  it('are bought with gems by the owner of the hero, who puts the outfit on', () => {
    const A = newArmy(T0);
    const W = wallet({ gems: 5000 });
    const price = heroSkinDef('sera_frost').gems;
    expect(code(() => buyHeroSkin(A, W, 'sera_frost'))).toBe('hero_not_owned');
    grantHero(A, 'sera');
    expect(code(() => buyHeroSkin(A, wallet({ gems: price - 1 }), 'sera_frost'))).toBe('not_enough_gems');
    const before = heroPowerOf(A, 'sera');
    buyHeroSkin(A, W, 'sera_frost');
    expect(W.gems).toBe(5000 - price);
    expect(A.heroSkins).toEqual(['sera_frost']);
    expect(A.heroLook).toEqual({ sera: 'sera_frost' });
    expect(heroPowerOf(A, 'sera')).toBe(Math.round(before * (1 + heroSkinDef('sera_frost').pow)));
    expect(code(() => buyHeroSkin(A, W, 'sera_frost'))).toBe('skin_owned');
    expect(W.gems).toBe(5000 - price);
    expect(code(() => buyHeroSkin(A, W, 'nope' as never))).toBe('bad_request');
  });

  it('can be taken off and put back on; only the bought outfit of that hero', () => {
    const A = newArmy(T0);
    const W = wallet({ gems: 5000 });
    grantHero(A, 'sera');
    grantHero(A, 'bram');
    const base = heroPowerOf(A, 'sera');
    expect(code(() => wearHeroSkin(A, 'sera', 'sera_frost'))).toBe('skin_not_owned');
    buyHeroSkin(A, W, 'sera_frost');
    wearHeroSkin(A, 'sera', null);
    expect(A.heroLook).toEqual({});
    expect(heroPowerOf(A, 'sera')).toBe(base);
    wearHeroSkin(A, 'sera', 'sera_frost');
    expect(A.heroLook.sera).toBe('sera_frost');
    expect(code(() => wearHeroSkin(A, 'bram', 'sera_frost'))).toBe('bad_request');
    // a worn id the army no longer owns (an edited save) adds nothing
    A.heroSkins = [];
    expect(heroPowerOf(A, 'sera')).toBe(base);
  });

  it('go through the intents; a buy carries an Idempotency-Key', () => {
    expect(ARMY_IDEMPOTENT.has('heroskins.buy')).toBe(true);
    expect(ARMY_IDEMPOTENT.has('heroskins.wear')).toBe(false);
    expect(armyIntentPath('heroskins.buy')).toBe('/heroskins/buy');
    expect(armyIntentPath('heroskins.wear')).toBe('/heroskins/wear');
    expect(armyIntentBody({ t: 'heroskins.wear', hero: 'sera', id: null })).toEqual({
      hero: 'sera',
      id: null,
    });
    const A = newArmy(T0);
    const W = wallet({ gems: 5000 });
    grantHero(A, 'oren');
    applyArmyIntent(ctxOf(), A, W, { t: 'heroskins.buy', id: 'oren_neon' });
    expect(A.heroLook.oren).toBe('oren_neon');
    applyArmyIntent(ctxOf(), A, W, { t: 'heroskins.wear', hero: 'oren', id: null });
    expect(A.heroLook.oren).toBeUndefined();
  });
});

describe('quests unlocked by M3', () => {
  it('no longer lets hero, expedition, gear or training quests be skipped', () => {
    expect(questLater({ m: 'heroCount' })).toBe(false);
    expect(questLater({ m: 'maxStar' })).toBe(false);
    expect(questLater({ m: 'expeditionCleared' })).toBe(false);
    expect(questLater({ m: 'gearForged' })).toBe(false);
    expect(questLater({ m: 'stat2', key: 'trained' })).toBe(false);
    expect(questLater({ m: 'stat2', key: 'beasts' })).toBe(false);
    expect(questLater({ m: 'inAlliance' })).toBe(false);
    expect(questLater({ m: 'inAlliance' }, true)).toBe(true);
  });
});
