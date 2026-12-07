import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import {
  DEMO_PACING,
  GAME_DATA,
  PRODUCTION_PACING,
  type BuildingKindOther,
  type ResearchId,
} from '@thawline/content';
import {
  buildersMax,
  carryCap,
  coalShedMul,
  cookhouseEatMul,
  formula,
  fuelMax,
  hallHope,
  hopeMul,
  hopeStep,
  hopeTarget,
  lawBlockedBy,
  meatPerSec,
  prodMul,
  productionRates,
  plotOpen,
  pylonCost,
  pylonLimit,
  raidableStock,
  researchSeconds,
  secondsPerFuel,
  stormReward,
  survivorBeds,
  upgradeSeconds,
  upgradeStep,
  vipLevel,
  workshopTimeMul,
} from '../src/city/economy';
import { trainSeconds, yardTrainMul } from '../src/army/rules';
import { gatherRate, wagonGatherMul } from '../src/world/rules';
import { protoBlock, protoLine } from './support/prototype';

/** Prototype curves evaluated by the prototype's own source. */
const proto = (() => {
  const ctx: Record<string, unknown> = { Math, OUT: null };
  vm.runInNewContext(
    [
      protoLine('const TAU=Math.PI*2'),
      'const C=24;const FRT=[0,9,12.5,15,17.5,20,22,24,26,28,30,31.5,33,34.5,36,37.5];const FRv=L=>FRT[clamp(L,1,15)];',
      'const S={res:{pipes:0}};const B={lab:{lvl:0}};',
      protoLine('const scaleCost='),
      protoLine('const upT='),
      protoLine('const healT='),
      protoLine('const fuelMaxL='),
      protoBlock('const BDEF={', 'const RES={'),
      protoLine('const resCost='),
      protoLine('const resTime='),
      protoLine('const gemCost='),
      'OUT={scaleCost,upT,healT,fuelMaxL,BDEF,resCost,resTime,gemCost,B};',
    ].join('\n'),
    ctx,
  );
  return ctx.OUT as {
    scaleCost: (b: { w: number; c: number }, L: number) => { w: number; c: number; m: number };
    upT: (L: number) => number;
    healT: (L: number) => number;
    fuelMaxL: (L: number) => number;
    BDEF: Record<
      string,
      { base: { w: number; c: number }; cost?: (L: number) => unknown; time?: (L: number) => number }
    >;
    resCost: (id: string, L: number) => unknown;
    resTime: (id: string, L: number) => number;
    gemCost: (ms: number) => number;
    B: { lab: { lvl: number } };
  };
})();

const OTHER_KINDS = Object.keys(GAME_DATA.buildings.others) as BuildingKindOther[];
const LATER_KINDS: readonly BuildingKindOther[] = [
  'workshop',
  'storehouse',
  'cookhouse',
  'yard',
  'coalshed',
  'wagon',
  'hall',
];
const RESEARCH_IDS = Object.keys(GAME_DATA.research) as ResearchId[];

describe('building formulas', () => {
  it('furnace table = prototype BDEF.furnace curves = formula', () => {
    for (const row of GAME_DATA.buildings.furnace.levels) {
      const L = row.toLvl - 1;
      expect(formula.furnaceCost(L)).toEqual(row.cost);
      expect(proto.BDEF.furnace!.cost!(L)).toEqual(row.cost);
      expect(formula.furnaceTime(row.toLvl)).toBe(row.seconds);
      expect(proto.BDEF.furnace!.time!(row.toLvl)).toBe(row.seconds);
    }
  });

  it.each(OTHER_KINDS)('%s table = scaleCost/upT', (kind) => {
    const def = GAME_DATA.buildings.others[kind];
    // the later buildings are not in the prototype; they follow its curves all the same
    if (LATER_KINDS.includes(kind)) expect(proto.BDEF[kind]).toBeUndefined();
    else expect(def.base).toEqual(proto.BDEF[kind]!.base);
    for (const row of def.upgrades) {
      const L = row.toLvl - 1;
      expect(formula.scaleCost(def.base, L)).toEqual(row.cost);
      expect(proto.scaleCost(def.base, L)).toEqual(row.cost);
      expect(formula.upT(L)).toBe(row.seconds);
      expect(proto.upT(L)).toBe(row.seconds);
      expect(upgradeStep(kind, L)).toEqual({ toLvl: row.toLvl, cost: row.cost, baseSeconds: row.seconds });
    }
    expect(upgradeStep(kind, 15)).toBeNull();
  });

  it('demo pacing keeps prototype times; production ramps late levels', () => {
    expect(upgradeSeconds('sawmill', 4, DEMO_PACING)).toBe(formula.upT(4));
    expect(upgradeSeconds('sawmill', 4, PRODUCTION_PACING)).toBe(formula.upT(4));
    expect(upgradeSeconds('sawmill', 14, PRODUCTION_PACING)).toBe(Math.round(formula.upT(14) * 10));
    expect(upgradeSeconds('furnace', 5, PRODUCTION_PACING)).toBe(Math.round(formula.furnaceTime(6) * 3));
    expect(upgradeSeconds('furnace', 1, DEMO_PACING, { dax: true })).toBe(
      Math.round(formula.furnaceTime(2) * 0.85),
    );
    expect(upgradeSeconds('furnace', 15, DEMO_PACING)).toBe(0);
  });

  it('the later buildings: Workshop time, Storehouse share, Cookhouse meals, plot unlocks', () => {
    // Workshop: −2 % per level on building and Furnace upgrades, with Dax on top
    expect(workshopTimeMul(0)).toBe(1);
    expect(workshopTimeMul(10)).toBeCloseTo(0.8);
    expect(workshopTimeMul(99)).toBeCloseTo(0.7);
    expect(upgradeSeconds('sawmill', 4, DEMO_PACING, { workshopLvl: 5 })).toBe(
      Math.round(formula.upT(4) * 0.9),
    );
    expect(upgradeSeconds('furnace', 1, DEMO_PACING, { dax: true, workshopLvl: 10 })).toBe(
      Math.round(formula.furnaceTime(2) * 0.85 * 0.8),
    );
    // Storehouse: 4 % per level is out of reach
    expect(raidableStock({ w: 1000, c: 500, m: 99 }, 0)).toEqual({ w: 1000, c: 500, m: 99 });
    expect(raidableStock({ w: 1000, c: 500, m: 99 }, 5)).toEqual({ w: 800, c: 400, m: 79 });
    expect(raidableStock({ w: 1000, c: 0, m: 0 }, 15)).toEqual({ w: 400, c: 0, m: 0 });
    // Cookhouse: 3 % less meat per level
    expect(cookhouseEatMul(10)).toBeCloseTo(0.7);
    expect(meatPerSec(9, 0, false, 10)).toBeCloseTo(meatPerSec(9, 0, false) * 0.7);
    expect(meatPerSec(9, 0, false, 0)).toBe(meatPerSec(9, 0, false));
    // plots: the quest, and for the later ones the Furnace too
    expect(plotOpen({ unlockQ: 4 }, 3, 15)).toBe(false);
    expect(plotOpen({ unlockQ: 4 }, 4, 1)).toBe(true);
    expect(plotOpen({ unlockQ: null }, 99, 15)).toBe(false);
    expect(plotOpen({ unlockQ: 0, unlockF: 6 }, 40, 5)).toBe(false);
    expect(plotOpen({ unlockQ: 0, unlockF: 6 }, 0, 6)).toBe(true);
  });

  it('the second wave: Training Ground, Coal Shed, Wagon Yard, Lantern Hall', () => {
    // Training Ground: troops train 3 % faster per level, never under the minimum
    expect(yardTrainMul(0)).toBe(1);
    expect(yardTrainMul(10)).toBeCloseTo(0.7);
    expect(yardTrainMul(99)).toBeCloseTo(0.55);
    const each = PRODUCTION_PACING.troopTrainSecondsEach;
    expect(trainSeconds(1, 40, 5, false, each, 10)).toBeCloseTo(trainSeconds(1, 40, 5, false, each) * 0.7);
    expect(trainSeconds(1, 40, 5, false, each)).toBe(trainSeconds(1, 40, 5, false, each, 0));
    expect(trainSeconds(0, 1, 15, true, DEMO_PACING.troopTrainSecondsEach, 15)).toBe(
      trainSeconds(0, 1, 15, true, DEMO_PACING.troopTrainSecondsEach),
    );
    // Coal Shed: the Furnace holds 5 % more coal per level (whole units)
    expect(coalShedMul(10)).toBeCloseTo(1.5);
    expect(fuelMax(6, 0)).toBe(fuelMax(6));
    expect(fuelMax(6, 10)).toBe(Math.floor(fuelMax(6) * 1.5));
    expect(fuelMax(15, 99)).toBe(Math.floor(fuelMax(15) * 1.75));
    // Wagon Yard: gathering on the world map is 4 % faster per level
    expect(wagonGatherMul(5)).toBeCloseTo(1.2);
    const m = { fox: 0, mineSet: false };
    expect(gatherRate('wood', 3, { ...m, wagonLv: 5 })).toBeCloseTo(gatherRate('wood', 3, m) * 1.2);
    expect(gatherRate('alloy', 2, { ...m, wagonLv: 15 })).toBeCloseTo(gatherRate('alloy', 2, m) * 1.6);
    // Lantern Hall: Hope +1 per level, inside 0..100
    expect(hallHope(7)).toBe(7);
    const town = {
      laws: new Set<string>(),
      survivors: 4,
      cheerful: 0,
      sick: 0,
      beds: 4,
      fuel: 10,
      meat: 10,
      storm: false,
      overdrive: false,
      storyHope: 0,
    };
    expect(hopeTarget({ ...town, hallLvl: 7 })).toBe(hopeTarget(town) + 7);
    expect(hopeTarget({ ...town, laws: new Set(['festival', 'ration']), storyHope: 30, hallLvl: 15 })).toBe(
      100,
    );
  });

  it('fuel tank, heal time, speed-up gems match the prototype', () => {
    for (let L = 1; L <= 15; L++) {
      expect(fuelMax(L)).toBe(proto.fuelMaxL(L));
      expect(formula.fuelMax(L)).toBe(proto.fuelMaxL(L));
    }
    for (let L = 0; L <= 15; L++) expect(formula.healTime(L)).toBe(proto.healT(L));
    for (const s of [1, 19, 20, 21, 59, 600, 3601, 86400])
      expect(formula.speedUpGems(s)).toBe(proto.gemCost(s * 1000));
  });
});

describe('research formulas', () => {
  it.each(RESEARCH_IDS)('%s table = resCost/resTime', (id) => {
    const def = GAME_DATA.research[id];
    for (const row of def.levels) {
      expect(formula.researchCost(row.lvl)).toEqual(row.cost);
      expect(proto.resCost(id, row.lvl)).toEqual(row.cost);
      expect(formula.researchTime(row.lvl, 0)).toBe(row.secondsAtLab0);
      for (const lab of [0, 1, 3, 5]) {
        proto.B.lab.lvl = lab;
        expect(
          Math.abs(researchSeconds(id, row.lvl - 1, lab) - proto.resTime(id, row.lvl)),
        ).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('town rules', () => {
  it('vip levels and builders', () => {
    expect(vipLevel(0)).toBe(0);
    expect(vipLevel(99)).toBe(0);
    expect(vipLevel(100)).toBe(1);
    expect(vipLevel(6000)).toBe(6);
    expect(buildersMax(0, false)).toBe(1);
    expect(buildersMax(3, true)).toBe(3);
  });

  it('hope target follows GAME_DATA.survivors.hope', () => {
    const base = {
      laws: new Set<string>(),
      survivors: 4,
      cheerful: 0,
      sick: 0,
      beds: 4,
      fuel: 10,
      meat: 10,
      storm: false,
      overdrive: false,
      storyHope: 0,
    };
    expect(hopeTarget(base)).toBe(52);
    expect(hopeTarget({ ...base, laws: new Set(['festival', 'ration']) })).toBe(69);
    expect(hopeTarget({ ...base, fuel: 0, meat: 0 })).toBe(14);
    expect(hopeTarget({ ...base, sick: 2, storm: true, survivors: 5 })).toBe(52 - 8 - 6 - 8);
    expect(hopeTarget({ ...base, fuel: 0, meat: 0, storm: true, sick: 4 })).toBe(0);
    expect(hopeStep(50, 60)).toBeCloseTo(50.35);
    expect(hopeStep(50, 50.1)).toBeCloseTo(50.1);
    expect(hopeMul(0)).toBe(0.8);
    expect(hopeMul(100)).toBeCloseTo(1.2);
  });

  it('laws exclude their partner', () => {
    expect(lawBlockedBy('festival', new Set(['shifts']))).toBe('shifts');
    expect(lawBlockedBy('festival', new Set(['soup']))).toBeNull();
    expect(lawBlockedBy('tents', new Set(['shifts', 'soup']))).toBeNull();
  });

  it('production multiplier and rates', () => {
    const m = prodMul({
      monthlyCard: false,
      vipLvl: 0,
      sawsLvl: 0,
      laws: new Set(),
      hope: 50,
      lighthouseSet: false,
      pumpStory: false,
      allianceHearthLvl: 0,
    });
    expect(m).toBeCloseTo(1);
    const r = productionRates(
      {
        sawmill: { lvl: 2, active: true },
        drill: { lvl: 1, active: false },
        hunter: { lvl: 1, active: true },
      },
      m,
    );
    expect(r.w).toBeCloseTo(0.66);
    expect(r.c).toBe(0);
    expect(r.m).toBeCloseTo(0.22);
    const boosted = prodMul({
      monthlyCard: true,
      vipLvl: 6,
      sawsLvl: 2,
      laws: new Set(['shifts']),
      hope: 100,
      lighthouseSet: true,
      pumpStory: true,
      allianceHearthLvl: 1,
    });
    expect(boosted).toBeCloseTo(1.5 * 1.2 * 1.3 * 1.2 * 1.2 * 1.05 * 1.1 * 1.04);
  });

  it('beds, eating, burning, carry, pylons, storms', () => {
    expect(survivorBeds(0, false)).toBe(4);
    expect(survivorBeds(3, true)).toBe(18);
    expect(meatPerSec(4, 0, false)).toBeCloseTo(4 / 45);
    expect(meatPerSec(4, 2, true)).toBeCloseTo((3 * 0.7) / 45);
    expect(secondsPerFuel({ overdrive: false, oren: false, alloyLvl: 0, hearthLaw: false })).toBe(8);
    expect(secondsPerFuel({ overdrive: true, oren: true, alloyLvl: 5, hearthLaw: true })).toBeCloseTo(
      8 / (3 * 0.75 * 0.5 * 0.85),
    );
    expect(carryCap(0, false)).toBe(12);
    expect(carryCap(2, true)).toBe(26);
    expect(pylonLimit(1)).toBe(0);
    expect(pylonLimit(5)).toBe(2);
    expect(pylonCost(1)).toEqual({ w: 180, c: 80, m: 0 });
    expect(stormReward(1, false)).toEqual({ w: 100, c: 50, g: 30, s5: 1 });
    expect(stormReward(3, true)).toEqual({ w: 180, c: 90, g: 80, s5: 1 });
  });
});
