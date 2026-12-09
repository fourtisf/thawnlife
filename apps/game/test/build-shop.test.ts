import { describe, expect, it } from 'vitest';
import {
  catOf,
  cardsIn,
  readyCount,
  sectionOf,
  shopCard,
  shopCards,
  shopSections,
} from '../src/hud/build-shop-model';
import { Crew, bodyBox, crewPath, siteDoor, walkTime, type CrewSite } from '../src/render/world/crew';
import { buildPlot, plotNeed, plotTime, startUpgrade } from '../src/sim/actions';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';

const city = (rich = true) => {
  const c = new City(1234, nullPresenter());
  if (rich) c.wood = c.coal = c.meat = 1e6;
  return c;
};
/** A town where every unlocked plot stands on warm ground. */
const thawed = (c: City) => {
  c.quest = 30;
  c.plotLand = () => true;
  return c;
};

describe('build shop: cards', () => {
  it('every building has a shelf, the unknown ones go to Town', () => {
    expect(catOf('sawmill')).toBe('res');
    expect(catOf('camp')).toBe('mil');
    expect(catOf('palisade')).toBe('def');
    expect(catOf('furnace')).toBe('town');
    expect(catOf('something-new')).toBe('town');
  });

  it('a new plot that is open, thawed and affordable is ready, with its price and the first-build time', () => {
    const c = thawed(city());
    const saw = c.B.sawmill!;
    expect(c.plotUnlocked(saw)).toBe(true);
    const k = shopCard(c, saw);
    expect(k).toMatchObject({ state: 'ready', lvl: 0, cat: 'res', need: 0 });
    expect(k.cost).toEqual(plotNeed(saw));
    expect(k.secs).toBe(plotTime(c));
  });

  it('short when the stockpile cannot pay; frozen when the ground is ice', () => {
    const c = thawed(city(false));
    c.wood = c.coal = c.meat = 0;
    expect(shopCard(c, c.B.sawmill!).state).toBe('short');
    c.plotLand = () => false;
    expect(shopCard(c, c.B.sawmill!).state).toBe('frozen');
  });

  it('locked plots name the quest or the Furnace level they wait for', () => {
    const c = city();
    c.quest = 30;
    c.furnace.lvl = 3;
    const ws = shopCard(c, c.B.workshop!);
    expect(ws).toMatchObject({ state: 'furnace', need: 4 });
    c.quest = 0;
    const late = c.plots.find((b) => (b.unlockQ ?? 0) > 0 && b.unlockF === undefined)!;
    expect(shopCard(c, late)).toMatchObject({ state: 'quest', need: (late.unlockQ ?? 0) + 1 });
  });

  it('built buildings offer the next level, or MAX at the Furnace cap; a job in progress shows as building', () => {
    const c = city();
    const up = shopCard(c, c.furnace);
    expect(up.state).toBe('upgrade');
    expect(up.lvl).toBe(c.furnace.lvl);
    expect(up.cost).not.toBeNull();
    expect(up.secs).toBeGreaterThan(0);
    expect(startUpgrade(c, c.furnace)).toBe(true);
    const busy = shopCard(c, c.furnace);
    expect(busy.state).toBe('building');
    expect(busy.build).toBe(c.furnace.build);
  });

  it('the shelf puts what can be done now first and the Furnace locks last, by level', () => {
    const c = thawed(city());
    c.quest = 30;
    c.furnace.lvl = 3;
    const cards = shopCards(c);
    const ids = cards.map((k) => k.b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(c.furnace.id);
    for (const b of c.plots) expect(ids).toContain(b.id);
    expect(cards[0]!.state).toBe('ready');
    const locks = cards.filter((k) => k.state === 'furnace');
    expect(locks.length).toBe(21);
    expect(locks[0]!.b.id).toBe('workshop');
    expect(locks.map((k) => k.need)).toEqual([...locks.map((k) => k.need)].sort((a, z) => a - z));
    expect(cards.slice(-locks.length)).toEqual(locks);
  });

  it('the tabs filter by shelf and count what is ready to build', () => {
    const c = thawed(city());
    c.quest = 30;
    c.furnace.lvl = 30;
    const cards = shopCards(c);
    expect(cardsIn(cards, 'all')).toEqual(cards);
    for (const tab of ['res', 'mil', 'def', 'town'] as const)
      expect(cardsIn(cards, tab).every((k) => k.cat === tab)).toBe(true);
    const total = (['res', 'mil', 'def', 'town'] as const).reduce((n, t) => n + readyCount(cards, t), 0);
    expect(readyCount(cards, 'all')).toBe(total);
    expect(total).toBeGreaterThan(0);
  });
});

describe('build shop: shelves', () => {
  it('each state has its shelf: jobs, new buildings, upgrades, locked', () => {
    expect(sectionOf({ state: 'building' })).toBe('building');
    for (const st of ['ready', 'short', 'frozen'] as const) expect(sectionOf({ state: st })).toBe('new');
    for (const st of ['upgrade', 'max'] as const) expect(sectionOf({ state: st })).toBe('upgrade');
    for (const st of ['quest', 'furnace'] as const) expect(sectionOf({ state: st })).toBe('locked');
  });

  it('shelves come in order, hold every card of the tab once, and skip the empty ones', () => {
    const c = thawed(city());
    c.furnace.lvl = 3;
    expect(startUpgrade(c, c.furnace)).toBe(true);
    const cards = shopCards(c);
    const secs = shopSections(cards, 'all');
    expect(secs.map((s) => s.id)).toEqual(['building', 'new', 'upgrade', 'locked']);
    expect(secs.flatMap((s) => s.cards)).toHaveLength(cards.length);
    expect(secs[0]!.cards.map((k) => k.b.id)).toEqual([c.furnace.id]);
    for (const s of secs) expect(s.cards.every((k) => sectionOf(k) === s.id)).toBe(true);
    // the Furnace locks keep their order by level inside their shelf
    const locks = secs
      .at(-1)!
      .cards.filter((k) => k.state === 'furnace')
      .map((k) => k.need);
    expect(locks).toEqual([...locks].sort((a, z) => a - z));
    // a tab with nothing under construction has no jobs shelf
    expect(shopSections(cards, 'mil').some((s) => s.id === 'building')).toBe(false);
  });
});

describe('build shop: BUILD', () => {
  it('pays the rest of the price and puts the building up at once, with no builder held', () => {
    const c = thawed(city());
    const saw = c.B.sawmill!;
    const need = plotNeed(saw);
    const before = { w: c.wood, c: c.coal };
    const acts: unknown[] = [];
    c.onAction = (a) => acts.push(a);
    expect(buildPlot(c, saw)).toBe(true);
    expect(c.wood).toBe(before.w - need.w);
    expect(c.coal).toBe(before.c - need.c);
    expect(saw.build).toMatchObject({ first: true, toLvl: 1 });
    expect(saw.pw).toBe(saw.cost!.w);
    expect(saw.pc).toBe(saw.cost!.c);
    expect(acts).toContainEqual({ t: 'build', slot: 'sawmill' });
    expect(shopCard(c, saw).state).toBe('building');
    // and not twice
    expect(buildPlot(c, saw)).toBe(false);
  });

  it('refuses a locked, frozen or unaffordable plot and spends nothing', () => {
    const c = city();
    c.quest = 30;
    c.furnace.lvl = 3;
    const w0 = c.wood;
    expect(buildPlot(c, c.B.workshop!)).toBe(false);
    c.plotLand = () => false;
    expect(buildPlot(c, c.B.sawmill!)).toBe(false);
    c.plotLand = () => true;
    c.wood = c.coal = 0;
    expect(buildPlot(c, c.B.sawmill!)).toBe(false);
    expect(c.B.sawmill!.build).toBeNull();
    expect(c.B.workshop!.build).toBeNull();
    expect(w0).toBe(1e6);
  });
});

describe('builders walking to work', () => {
  it('walks straight when nothing is in the way and round a building when one is', () => {
    const open = crewPath(0, 0, 300, 0, []);
    expect(open.pts).toHaveLength(2);
    expect(open.len).toBeCloseTo(300);
    const wall = bodyBox(150, 40, 100, 125);
    const round = crewPath(0, 0, 300, 0, [wall]);
    expect(round.pts.length).toBeGreaterThan(2);
    expect(round.len).toBeGreaterThan(300);
    for (let i = 1; i < round.pts.length; i++) {
      const a = round.pts[i - 1]!;
      const b = round.pts[i]!;
      for (let k = 0; k <= 20; k++) {
        const x = a.x + ((b.x - a.x) * k) / 20;
        const y = a.y + ((b.y - a.y) * k) / 20;
        expect(x > wall.x0 && x < wall.x1 && y > wall.y0 && y < wall.y1).toBe(false);
      }
    }
  });

  it('a box that holds an end is ignored, so a builder can always step out', () => {
    const box = bodyBox(0, 0, 100, 125);
    expect(crewPath(0, -20, 300, 0, [box]).pts).toHaveLength(2);
  });

  it('a walk takes at most part of the build; a long one becomes a run', () => {
    expect(walkTime(120, 60_000)).toEqual({ dur: 1, run: false });
    const r = walkTime(1200, 6_000);
    expect(r.run).toBe(true);
    expect(r.dur).toBeCloseTo(2.4);
  });

  it('a builder leaves the bench, reaches the site, then cheers and walks home when it is done', () => {
    const crew = new Crew();
    const site: CrewSite = { id: 'sawmill', x: 400, y: 0, fw: 120, startAt: 10_000, total: 60_000 };
    const none = () => [];
    crew.update([], 1, 9_000, 0, 0, 0, none);
    expect(crew.list.map((k) => k.mode)).toEqual(['idle']);
    // set off: walking with a plank, nobody on the scaffold yet
    crew.update([site], 1, 10_500, 1, 0, 0, none);
    expect(crew.list).toHaveLength(1);
    expect(crew.list[0]).toMatchObject({ n: 1, mode: 'walk', load: true });
    expect(crew.builderAt('sawmill')).toBe(0);
    // arrived: on the scaffold, gone from the ground
    const door = siteDoor(site);
    const h = crew.home(1, 0, 0);
    const dur = walkTime(Math.hypot(door.x - h.x, door.y - h.y), site.total).dur;
    crew.update([site], 1, 10_000 + dur * 1000 + 50, 2, 0, 0, none);
    expect(crew.list).toHaveLength(0);
    expect(crew.builderAt('sawmill')).toBe(1);
    // done: a cheer at the site, then the walk back without the plank
    crew.update([], 1, 70_000, 3, 0, 0, none);
    expect(crew.list[0]).toMatchObject({ n: 1, mode: 'cheer', load: false });
    expect(crew.builderAt('sawmill')).toBe(0);
    crew.update([], 1, 71_500, 4.5, 0, 0, none);
    expect(crew.list[0]).toMatchObject({ mode: 'walk', load: false });
    // home again
    crew.update([], 1, 90_000, 60, 0, 0, none);
    expect(crew.list.map((k) => k.mode)).toEqual(['idle']);
  });

  it('two jobs take two builders; the rest wait at the bench', () => {
    const crew = new Crew();
    const a: CrewSite = { id: 'a', x: 300, y: 0, fw: 100, startAt: 0, total: 60_000 };
    const b: CrewSite = { id: 'b', x: -300, y: 0, fw: 100, startAt: 0, total: 60_000 };
    crew.update([a, b], 3, 100, 0, 0, 0, () => []);
    const modes = crew.list.map((k) => `${k.n}:${k.mode}`).sort();
    expect(modes).toEqual(['1:walk', '2:walk', '3:idle']);
  });
});
