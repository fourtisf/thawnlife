import { describe, expect, it } from 'vitest';
import { GAME_DATA, QUEST_BINDINGS } from '@thawline/content';
import { HX, HY, questLater, troopPow } from '@thawline/shared';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';
import { canSkipQuest, skipQuest } from '../src/sim/quests-extra';
import { costHtml, esc, fmtN, fmtT, rewardHtml } from '../src/hud/format';
import {
  buildingEffect,
  contextBuilding,
  dayPhaseKey,
  guideTarget,
  power,
  powerBreakdown,
  questView,
  temperature,
  timerChips,
  topAxis,
  topChipsWidth,
  topMode,
} from '../src/hud/model';
import { joyDeflect, moveVector } from '../src/core/input';

const city = () => new City(1234, nullPresenter());

describe('format', () => {
  it('fmtN matches the prototype', () => {
    expect(fmtN(0)).toBe('0');
    expect(fmtN(999.9)).toBe('999');
    expect(fmtN(1234)).toBe('1,234');
    expect(fmtN(12345)).toBe('12.3K');
    expect(fmtN(123456)).toBe('123K');
    expect(fmtN(1_500_000)).toBe('1.5M');
    expect(fmtN(15_000_000)).toBe('15M');
  });
  it('fmtT rounds up and switches to hours', () => {
    expect(fmtT(0)).toBe('0:00');
    expect(fmtT(0.2)).toBe('0:01');
    expect(fmtT(75)).toBe('1:15');
    expect(fmtT(3599)).toBe('59:59');
    expect(fmtT(3725)).toBe('1h 02m');
    expect(fmtT(-5)).toBe('0:00');
  });
  it('rewardHtml lists rewards in prototype order', () => {
    const h = rewardHtml({ g: 30, w: 20, s5: 2 });
    expect(h.indexOf('+20')).toBeLessThan(h.indexOf('+30'));
    expect(h).toContain('data-ic="wood"');
    expect(h).toContain('2×');
    expect(rewardHtml({})).toBe('');
  });
  it('costHtml marks unaffordable costs and skips zeros', () => {
    const h = costHtml({ w: 50, c: 10, m: 0 }, { wood: 100, coal: 5, meat: 0 });
    expect(h.match(/class="cost "/g)).toHaveLength(1);
    expect(h.match(/class="cost no"/g)).toHaveLength(1);
    expect(h).not.toContain('meat');
  });
  it('esc escapes markup', () => {
    expect(esc('<b>"x"&\'')).toBe('&lt;b&gt;&quot;x&quot;&amp;&#39;');
  });
});

describe('quest skip (later-milestone systems)', () => {
  it('only quests measuring systems this mode lacks can be skipped (alliances in local play)', () => {
    const c = city();
    expect(canSkipQuest(c)).toBe(false);
    expect(skipQuest(c)).toBe(false);
    expect(c.quest).toBe(0);
    expect(QUEST_BINDINGS.some((b) => questLater(b.metric))).toBe(false);
    const later = QUEST_BINDINGS.findIndex((b) => questLater(b.metric, true));
    expect(later).toBeGreaterThan(0);
    c.quest = later;
    expect(canSkipQuest(c)).toBe(true);
    const gems = c.gems;
    expect(skipQuest(c)).toBe(true);
    expect(c.quest).toBe(later + 1);
    expect(c.gems).toBe(gems);
    expect(c.qDone).toBe(false);
  });
  it('questView flags skippable quests and formats progress', () => {
    const c = city();
    const v0 = questView(c);
    expect(v0.num).toBe(`1 / ${GAME_DATA.quests.length}`);
    expect(v0.prog).toBe(`0 / ${GAME_DATA.quests[0]!.target}`);
    expect(v0.skippable).toBe(false);
    c.quest = QUEST_BINDINGS.findIndex((b) => b.metric.m === 'inAlliance');
    expect(questView(c).skippable).toBe(true);
    c.quest = GAME_DATA.quests.length;
    expect(questView(c).num).toBe('✓');
  });
  it('thaw quests show a percent suffix', () => {
    const c = city();
    c.quest = QUEST_BINDINGS.findIndex((b) => b.metric.m === 'thawPct');
    expect(questView(c).prog.endsWith('%')).toBe(true);
  });
});

describe('guide target', () => {
  it('points at the nearest ready tree, then the feed zone once the pack holds 8', () => {
    const c = city();
    const g = guideTarget(c, null)!;
    const t = c.trees
      .filter((o) => c.treeReady(o))
      .sort(
        (a, b) => (a.x - c.P.x) ** 2 + (a.y - c.P.y) ** 2 - ((b.x - c.P.x) ** 2 + (b.y - c.P.y) ** 2),
      )[0]!;
    expect(g).toEqual({ x: t.x, y: t.y - 24 });
    c.carry = Array(8).fill('wood');
    const z = c.feedZone();
    expect(guideTarget(c, null)).toEqual({ x: z.x, y: z.y });
  });
  it('furnace quests point in front of the furnace; plot quests at the plot', () => {
    const c = city();
    c.quest = 2;
    expect(guideTarget(c, null)).toEqual({ x: HX, y: HY + 40 });
    c.quest = QUEST_BINDINGS.findIndex((b) => b.metric.m === 'built' && b.target === 'sawmill');
    expect(guideTarget(c, null)).toEqual({ x: c.B.sawmill!.x, y: c.B.sawmill!.y - 20 });
  });
  it('a located building wins until it expires; no arrow while a quest is completing', () => {
    const c = city();
    expect(guideTarget(c, { x: 5, y: 6, until: c.time + 1 })).toEqual({ x: 5, y: 6 });
    expect(guideTarget(c, { x: 5, y: 6, until: c.time - 1 })).not.toEqual({ x: 5, y: 6 });
    c.qDone = true;
    expect(guideTarget(c, null)).toBeNull();
  });
  it('later-milestone quests have no arrow', () => {
    const c = city();
    c.quest = QUEST_BINDINGS.findIndex((b) => b.metric.m === 'inAlliance');
    expect(guideTarget(c, null)).toBeNull();
  });
});

describe('hud values', () => {
  it('temperature follows the prototype formula', () => {
    const c = city();
    expect(temperature(c)).toBe(2 + 4 * c.furnace.lvl);
    c.overdrive = 5;
    expect(temperature(c)).toBe(2 + 4 * c.furnace.lvl + 8);
    c.fuel = 0;
    expect(temperature(c)).toBe(-21);
    c.bliz.state = 'storm';
    expect(temperature(c)).toBe(-34);
  });
  it('day phase', () => {
    expect(dayPhaseKey(0)).toBe('hud.phase.day');
    expect(dayPhaseKey(0.25)).toBe('hud.phase.dusk');
    expect(dayPhaseKey(0.5)).toBe('hud.phase.night');
    expect(dayPhaseKey(0.75)).toBe('hud.phase.dawn');
  });
  it('power is the shared breakdown: buildings, troops, heroes, gear, pets, Chief and land', () => {
    const c = city();
    const built = Object.values(c.B)
      .filter((b) => b.built && b.kind !== 'furnace')
      .reduce((a, b) => a + 450 * b.lvl, 0);
    const b = powerBreakdown(c);
    expect(b.buildings).toBe(1200 * c.furnace.lvl + built);
    expect(b.land).toBe(c.workers.length * 150 + Math.floor(c.warmN * 1.5));
    expect(b.troops).toBe(troopPow(c.army.troops));
    expect(b.troops).toBeGreaterThan(0);
    expect(b.chief).toBe(200);
    expect(power(c)).toBe(b.buildings + b.troops + b.heroes + b.gear + b.pets + b.chief + b.land);
  });
  it('context building is the furnace when standing at it', () => {
    const c = city();
    c.P.x = HX;
    c.P.y = HY + 60;
    expect(contextBuilding(c)?.id).toBe('furnace');
    c.P.x = 10;
    c.P.y = 10;
    expect(contextBuilding(c)).toBeNull();
  });
  it('building effect strings', () => {
    const c = city();
    expect(buildingEffect(c, 'furnace', 1)).toMatch(/^Heat range \d+ · Heat Lv\.1 · Coal tank \d+$/);
    expect(buildingEffect(c, 'shelter', 2)).toBe('+8 beds for survivors');
    expect(buildingEffect(c, 'infirmary', 0)).toBe('Sick survivors get better in 45s');
    expect(buildingEffect(c, 'workshop', 5)).toBe('Building and Furnace upgrades take 10% less time');
    expect(buildingEffect(c, 'storehouse', 5)).toBe('20% of your wood, coal and meat is safe from raids');
    expect(buildingEffect(c, 'cookhouse', 10)).toBe('Survivors eat 30% less meat');
    expect(buildingEffect(c, 'unknown', 1)).toBe('');
  });
  it('timer chips list upgrades and research but not first builds', () => {
    const c = city();
    const now = c.now();
    c.furnace.build = { toLvl: 2, startAt: now, endAt: now + 65_000, total: 65_000 };
    c.B.sawmill!.build = { first: true, toLvl: 1, startAt: now, endAt: now + 6000, total: 6000 };
    c.resQ = { id: 'axes', toLvl: 1, startAt: now, endAt: now + 10_000, total: 10_000 };
    const chips = timerChips(c, 4);
    expect(chips.map((x) => x.key)).toEqual(['b:furnace', 'res']);
    expect(chips[0]!.time).toBe('1:05');
    expect(timerChips(c, 1)).toHaveLength(1);
  });
});

describe('input maths', () => {
  it('keys combine and normalise; the joystick overrides keys', () => {
    expect(moveVector({ l: true }, { active: false, dx: 0, dy: 0 })).toEqual({ ix: -1, iy: 0 });
    const d = moveVector({ r: true, d: true }, { active: false, dx: 0, dy: 0 });
    expect(Math.hypot(d.ix, d.iy)).toBeCloseTo(1);
    expect(moveVector({ l: true }, { active: true, dx: 0.5, dy: 0 })).toEqual({ ix: 0.5, iy: 0 });
  });
  it('joystick clamps to its radius and has a dead zone', () => {
    const far = joyDeflect(200, 0);
    expect(far.kx).toBeCloseTo(54);
    expect(far.vx).toBeCloseTo(1);
    const tiny = joyDeflect(3, 3);
    expect(tiny.vx).toBe(0);
    expect(tiny.vy).toBe(0);
  });
});

describe('top row fit (wide screens)', () => {
  // the Chief card ends at 286, the storm pill is 242 wide
  const box = (w: number, pills: number, compactPills: number) => ({
    w,
    left: 286,
    pills,
    compactPills,
    storm: 242,
  });
  it('keeps the storm pill centred while the row has room, then hides the rates, then drops it', () => {
    expect(topMode(box(1536, 950, 1080))).toBe('row');
    // 1280 wide: the pills with rates reach under the pill, without them they clear it
    expect(topMode(box(1280, 694, 832))).toBe('compact');
    expect(topMode(box(1100, 514, 634))).toBe('drop');
    // never over the Chief card either
    expect(topMode({ w: 800, left: 286, pills: 790, compactPills: 790, storm: 242 })).toBe('drop');
  });
  it('drops the column to the middle, nudged clear of the side panels', () => {
    expect(topAxis(1100, 286, 1040, 242)).toBe(550);
    expect(topAxis(800, 286, 740, 242)).toBe(286 + 12 + 121);
  });
  it('lets the chips wrap only inside the free band', () => {
    expect(topChipsWidth(640, 286, 1220)).toBe(2 * (640 - 286 - 12));
    expect(topChipsWidth(550, 286, 1040)).toBe(2 * (550 - 298));
    expect(topChipsWidth(300, 286, 1040)).toBe(4);
    expect(topChipsWidth(200, 286, 1040)).toBe(0);
  });
});
