/**
 * Headless tests for the M1 city simulation: the sim runs without Pixi/DOM through `nullPresenter`
 * and a fake wall clock, so gameplay can be checked deterministically.
 */
import { describe, expect, it } from 'vitest';
import { CITY, GAME_DATA } from '@thawline/content';
import { D2, HX, HY, cellAt, lawBlockedBy, mulberry32, secondsPerFuel } from '@thawline/shared';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';
import { finishBuild, updateCity } from '../src/sim/systems';
import {
  lawCooldownMs,
  remainMs,
  signLaw,
  startResearch,
  startUpgrade,
  upCost,
  upTime,
} from '../src/sim/actions';
import { restore, snapshot, type CitySave } from '../src/sim/save';
import { armyCtx } from '../src/sim/army';
import { worldCtx } from '../src/sim/world';
import { buildingEffect, cityHopeTarget } from '../src/hud/model';
import { dialogCap } from '../src/hud/world-model';
import { campCaps, healView } from '../src/hud/army-model';

const T0 = 1_750_000_000_000;

function makeCity(seed = 424242, profile: 'demo' | 'production' = 'production') {
  const c = new City(seed, nullPresenter(), profile);
  const clock = { t: T0 };
  c.now = () => clock.t;
  c.rand = mulberry32(99);
  const step = (sec: number, dt = 1 / 30) => {
    const n = Math.round(sec / dt);
    for (let i = 0; i < n; i++) {
      clock.t += dt * 1000;
      updateCity(c, dt);
    }
  };
  return { c, clock, step };
}

describe('City construction', () => {
  it('is deterministic per seed', () => {
    const a = makeCity(7).c;
    const b = makeCity(7).c;
    const d = makeCity(8).c;
    expect(a.warmN).toBe(b.warmN);
    expect(a.trees.map((t) => [t.x, t.y])).toEqual(b.trees.map((t) => [t.x, t.y]));
    expect(a.trees.map((t) => [t.x, t.y])).not.toEqual(d.trees.map((t) => [t.x, t.y]));
  });

  it('starts with the prototype resources and a lit furnace', () => {
    const { c } = makeCity();
    expect([c.wood, c.coal, c.meat, c.gems, c.fuel]).toEqual([
      CITY.start.wood,
      CITY.start.coal,
      CITY.start.meat,
      CITY.start.gems,
      CITY.start.fuel,
    ]);
    expect(c.furnace.lvl).toBe(1);
    expect(c.isWarm(HX, HY + 40)).toBe(true);
    expect(c.warmN).toBeGreaterThan(0);
  });
});

describe('furnace economy', () => {
  it('burns one fuel per secondsPerFuel and auto-feeds from the coal stock', () => {
    const { c, step } = makeCity();
    c.fuel = 20;
    const spf = secondsPerFuel({ overdrive: false, oren: false, alloyLvl: 0, hearthLaw: false });
    // keep the coal stock empty (quest rewards would otherwise be auto-fed)
    const dt = 1 / 30;
    for (let i = 0; i < Math.round((spf * 5 + 0.5) / dt); i++) {
      c.coal = 0;
      updateCity(c, dt);
    }
    expect(c.fuel).toBe(15);
    c.coal = 6;
    const before = c.coal + c.fuel;
    step(6);
    expect(c.coal).toBeLessThan(6);
    // coal moved into the fire; the only loss is what burned meanwhile
    expect(before - (c.coal + c.fuel)).toBeLessThanOrEqual(1);
  });

  it('lets the ice creep back when the furnace is out', () => {
    const { c, step } = makeCity();
    const warm0 = c.warmN;
    c.coal = 0;
    c.fuel = 0;
    step(30);
    expect(c.warmN).toBeLessThan(warm0);
  });
});

describe('gathering', () => {
  it('chops a nearby warm tree into the pack and feeds the furnace in the feed zone', () => {
    const { c, step } = makeCity();
    const tree = c.trees
      .filter((t) => c.treeReady(t))
      .sort((a, b) => D2(a.x, a.y, HX, HY) - D2(b.x, b.y, HX, HY))[0]!;
    expect(tree).toBeDefined();
    c.P.x = tree.x - 30;
    c.P.y = tree.y + 4;
    step(3);
    expect(tree.logs).toBeLessThan(CITY.gather.logsPerTree);
    expect(c.carry.length + c.pendingIn).toBeGreaterThan(0);
    step(3);
    const carried = c.carry.length;
    expect(carried).toBeGreaterThan(0);

    const wood0 = c.wood;
    const z = c.feedZone();
    c.P.x = z.x;
    c.P.y = z.y;
    step(4);
    expect(c.carry.length).toBe(0);
    expect(c.wood).toBeGreaterThan(wood0);
  });

  it('respects the carry cap', () => {
    const { c, step } = makeCity();
    c.carry = Array.from({ length: c.cap }, () => 'wood' as const);
    const tree = c.trees.find((t) => c.treeReady(t))!;
    c.P.x = tree.x - 30;
    c.P.y = tree.y + 4;
    step(2);
    expect(c.carry.length).toBe(c.cap);
    expect(tree.logs).toBe(CITY.gather.logsPerTree);
  });
});

describe('blizzards', () => {
  it('arrives after the production first-storm delay', () => {
    const { c, step } = makeCity(5, 'production');
    c.coal = 9999;
    step(CITY_FIRST('production') - 2, 0.1);
    expect(c.bliz.state).toBe('calm');
    step(4, 0.1);
    expect(c.bliz.state).toBe('storm');
  });

  it('uses the faster prototype cadence with the demo profile', () => {
    const { c, step } = makeCity(5, 'demo');
    c.coal = 9999;
    step(CITY_FIRST('demo') + 2, 0.1);
    expect(c.bliz.state).toBe('storm');
  });
});

function CITY_FIRST(p: 'demo' | 'production'): number {
  return new City(1, nullPresenter(), p).pacing.blizzardFirstSec;
}

describe('buildings and research', () => {
  it('upgrades the furnace on a timer and charges its cost', () => {
    const { c, clock, step } = makeCity();
    c.wood = 10_000;
    c.coal = 10_000;
    const cost = upCost(c.furnace)!;
    expect(startUpgrade(c, c.furnace)).toBe(true);
    expect(c.wood).toBe(10_000 - cost.w);
    expect(c.coal).toBe(10_000 - cost.c);
    expect(c.furnace.build).not.toBeNull();
    expect(startUpgrade(c, c.furnace)).toBe(false);
    clock.t += remainMs(c, c.furnace.build!) + 10;
    step(0.1);
    expect(c.furnace.build).toBeNull();
    expect(c.furnace.lvl).toBe(2);
  });

  it('researches at the lab and applies the level', () => {
    const { c, clock, step } = makeCity();
    c.B.lab!.built = true;
    c.B.lab!.lvl = 1;
    c.wood = 10_000;
    c.coal = 10_000;
    expect(startResearch(c, 'axes')).toBe(true);
    expect(c.resQ).not.toBeNull();
    clock.t += remainMs(c, c.resQ!) + 10;
    step(0.1);
    expect(c.resQ).toBeNull();
    expect(c.res.axes).toBe(1);
  });
});

describe('later buildings (opened by the Furnace level)', () => {
  it('wait for their Furnace level, then count like the first copy', () => {
    const { c } = makeCity();
    c.quest = 30;
    const ws = c.B.workshop!;
    expect(ws.unlockF).toBe(4);
    expect(c.plotUnlocked(ws)).toBe(false);
    c.furnace.lvl = 4;
    expect(c.plotUnlocked(ws)).toBe(true);
    expect(c.plotUnlocked(c.B.sawmill2!)).toBe(false);
    // copies add up: beds from both Shelters, production from both Sawmills
    const beds0 = c.survCap();
    c.B.shelter!.built = true;
    c.B.shelter!.lvl = 2;
    c.B.shelter2!.built = true;
    c.B.shelter2!.lvl = 3;
    expect(c.survCap() - beds0).toBe(CITY.survivors.bedsPerShelterLvl * 5);
    c.B.sawmill!.built = true;
    c.B.sawmill!.lvl = 2;
    c.B.sawmill2!.built = true;
    c.B.sawmill2!.lvl = 3;
    c.B.sawmill2!.frozen = true;
    expect(c.kindLvl('sawmill')).toBe(2);
    c.B.sawmill2!.frozen = false;
    expect(c.kindLvl('sawmill')).toBe(5);
  });

  it('a Furnace level-up names the buildings it opens', () => {
    const toasts: string[] = [];
    const c = new City(424242, { ...nullPresenter(), toast: (h) => void toasts.push(h) }, 'production');
    c.now = () => T0;
    c.quest = 30;
    c.furnace.lvl = 3;
    c.furnace.build = { toLvl: 4, startAt: T0 - 1000, endAt: T0 - 1, total: 1000 };
    finishBuild(c, c.furnace);
    expect(c.furnace.lvl).toBe(4);
    expect(toasts.some((h) => h.includes('New building: <b>Workshop</b>'))).toBe(true);
    expect(toasts.some((h) => h.includes('Sawmill II'))).toBe(false);
  });

  it('the Workshop shortens upgrades and the Cookhouse saves meat', () => {
    const { c, step } = makeCity();
    c.furnace.lvl = 10;
    const saw = c.B.sawmill!;
    saw.built = true;
    saw.lvl = 3;
    const plain = upTime(c, saw);
    c.B.workshop!.built = true;
    c.B.workshop!.lvl = 10;
    expect(upTime(c, saw)).toBe(Math.round(plain * 0.8));
    // meals over five minutes, without and with a Lv.10 Cookhouse
    const eat = () => {
      c.meat = 10_000;
      const m0 = c.meat;
      step(300, 1 / 10);
      return m0 - c.meat;
    };
    const before = eat();
    c.B.cookhouse!.built = true;
    c.B.cookhouse!.lvl = 10;
    const after = eat();
    expect(c.B.cookhouse!.frozen).toBe(false);
    expect(before).toBeGreaterThan(0);
    // 3 % less per level: about 70 % of the meals
    expect(after).toBeLessThan(before);
    expect(after).toBeCloseTo(before * 0.7, -1);
  });

  it('the second wave: Training Ground, Coal Shed, Wagon Yard, Lantern Hall', () => {
    const { c } = makeCity();
    c.quest = 30;
    const open = (lvl: number) => {
      c.furnace.lvl = lvl;
      return ['yard', 'coalshed', 'wagon', 'sawmill3', 'hall', 'hunter3', 'drill3'].filter((id) =>
        c.plotUnlocked(c.B[id]!),
      );
    };
    expect(open(4)).toEqual([]);
    expect(open(5)).toEqual(['yard']);
    expect(open(11)).toEqual(['yard', 'coalshed', 'wagon', 'sawmill3']);
    expect(open(15)).toHaveLength(7);
    const lv = (id: string, lvl: number) => Object.assign(c.B[id]!, { built: true, lvl });
    // Training Ground → shorter training, through the army context
    expect(armyCtx(c).yardLv).toBe(0);
    lv('yard', 10);
    expect(armyCtx(c).yardLv).toBe(10);
    // Coal Shed → a bigger tank, kept when its ground freezes
    const tank = c.fuelMax();
    lv('coalshed', 10);
    expect(c.fuelMax()).toBe(Math.floor(tank * 1.5));
    c.B.coalshed!.frozen = true;
    expect(c.fuelMax()).toBe(Math.floor(tank * 1.5));
    // Wagon Yard → faster gathering, through the world context
    lv('wagon', 6);
    expect(worldCtx(c).wagonLv).toBe(6);
    // Lantern Hall → more Hope
    const hope = cityHopeTarget(c);
    lv('hall', 5);
    expect(cityHopeTarget(c)).toBe(Math.min(100, hope + 5));
    // the copies add their level to the first
    lv('sawmill', 2);
    lv('sawmill2', 3);
    lv('sawmill3', 4);
    expect(c.kindLvl('sawmill')).toBe(9);
  });

  it('the third wave: Barracks, Hero Hall, Palisade, Medic Tent, Pet Lodge, Scout Outpost', () => {
    const { c } = makeCity();
    c.quest = 30;
    const ids = ['barracks', 'herohall', 'palisade', 'medtent', 'petlodge', 'outpost'];
    const open = (lvl: number) => {
      c.furnace.lvl = lvl;
      return ids.filter((id) => c.plotUnlocked(c.B[id]!));
    };
    expect(open(5)).toEqual([]);
    expect(open(6)).toEqual(['barracks']);
    expect(open(8)).toEqual(['barracks', 'herohall']);
    expect(open(10)).toEqual(['barracks', 'herohall', 'palisade']);
    expect(open(11)).toHaveLength(4);
    expect(open(12)).toHaveLength(5);
    expect(open(13)).toHaveLength(5);
    expect(open(14)).toEqual(ids);
    // each is a kind of its own, built from nothing
    for (const id of ids) {
      expect(c.B[id]!.kind).toBe(id);
      expect(c.B[id]!.built).toBe(false);
      expect(c.kindLvl(id)).toBe(0);
    }
    const lv = (id: string, lvl: number) => Object.assign(c.B[id]!, { built: true, lvl });
    // Barracks → bigger armies, in the march dialog and the camp
    const army = dialogCap(c);
    expect(worldCtx(c).barracksLv).toBe(0);
    lv('barracks', 4);
    expect(worldCtx(c).barracksLv).toBe(4);
    expect(dialogCap(c)).toBe(army + 120);
    expect(campCaps(c.army, 1, 4).army).toBe(campCaps(c.army, 1).army + 120);
    // the rest reach the army through its context
    const ctx0 = armyCtx(c);
    expect([ctx0.herohallLv, ctx0.medtentLv, ctx0.petlodgeLv, ctx0.outpostLv]).toEqual([0, 0, 0, 0]);
    lv('herohall', 5);
    lv('medtent', 6);
    lv('petlodge', 7);
    lv('outpost', 8);
    lv('palisade', 3);
    const ctx = armyCtx(c);
    expect([ctx.herohallLv, ctx.medtentLv, ctx.petlodgeLv, ctx.outpostLv]).toEqual([5, 6, 7, 8]);
    expect(c.kindLvl('palisade')).toBe(3);
    // a frozen copy gives nothing
    c.B.medtent!.frozen = true;
    expect(armyCtx(c).medtentLv).toBe(0);
    c.B.medtent!.frozen = false;
    // healing gets cheaper and faster with the Medic Tent
    c.army.wounded.shield[0] = 200;
    expect(healView(c.army, 6).seconds).toBeCloseTo(healView(c.army).seconds * 0.82);
    // the building card says what each one gives
    for (const id of ids) expect(buildingEffect(c, id, 2)).not.toBe('');
    expect(buildingEffect(c, 'barracks', 2)).toContain('60');
    expect(buildingEffect(c, 'outpost', 3)).toContain('15');
  });
});

describe('laws', () => {
  it('signs a law, then blocks the next one until the cooldown ends', () => {
    const { c, clock } = makeCity();
    const ids = GAME_DATA.laws.map((l) => l.id);
    const first = ids[0]!;
    expect(signLaw(c, first)).toBe(true);
    expect(c.law(first)).toBe(true);
    expect(lawCooldownMs(c)).toBe(c.pacing.lawCooldownSec * 1000);
    const other = ids.find((id) => id !== first && !lawBlockedBy(id, c.laws))!;
    expect(signLaw(c, other)).toBe(false);
    clock.t += c.pacing.lawCooldownSec * 1000 + 1;
    expect(signLaw(c, other)).toBe(true);
  });
});

describe('save / restore', () => {
  it('round-trips the city through a JSON snapshot', () => {
    const { c, step } = makeCity(31337);
    c.wood = 321;
    c.coal = 77;
    c.quest = 3;
    c.B.sawmill!.built = true;
    c.B.sawmill!.lvl = 2;
    step(5);
    const s = JSON.parse(JSON.stringify(snapshot(c))) as CitySave;
    s.savedAt = Date.now();
    const { city: r, offline } = restore(s, nullPresenter());
    expect(offline).toBeNull();
    expect(r.wood).toBe(c.wood);
    expect(r.coal).toBe(c.coal);
    expect(r.quest).toBe(3);
    expect(r.B.sawmill!.lvl).toBe(2);
    expect(r.warmN).toBe(c.warmN);
    expect(r.trees.map((t) => t.logs)).toEqual(c.trees.map((t) => t.logs));
  });

  it('reports capped offline production at 60% efficiency', () => {
    const { c } = makeCity(31337);
    const saw = c.B.sawmill!;
    saw.built = true;
    saw.lvl = 1;
    for (let x = saw.x - 120; x <= saw.x + 120; x += 8)
      for (let y = saw.y - 60; y <= saw.y + 20; y += 8) c.thawCell(cellAt(x, y));
    const s = snapshot(c);
    s.savedAt = Date.now() - 20 * 3600 * 1000;
    const { offline } = restore(s, nullPresenter());
    expect(offline).not.toBeNull();
    expect(offline!.secs).toBeCloseTo(CITY.offline.capSec, 0);
    expect(offline!.eff).toBe(CITY.offline.efficiency);
    expect(offline!.w).toBeGreaterThan(0);
  });
});
