import { describe, expect, it } from 'vitest';
import { QUEST_BINDINGS } from '@thawline/content';
import { dailySpot, nextBuild, questButton, questGo } from '../src/hud/guide-model';
import { maxBuilders, startUpgrade } from '../src/sim/actions';
import { City } from '../src/sim/city';
import { nullPresenter } from '../src/sim/presenter';

const city = () => new City(1234, nullPresenter());
const rich = (c: City) => {
  c.wood = 1e6;
  c.coal = 1e6;
  c.meat = 1e6;
};
const questOf = (pred: (b: (typeof QUEST_BINDINGS)[number]) => boolean) => QUEST_BINDINGS.findIndex(pred);

describe('next build', () => {
  it('a new town upgrades the Furnace, telling what is missing until the stores can pay', () => {
    const c = city();
    c.wood = 0;
    c.coal = 0;
    const nb = nextBuild(c)!;
    expect(nb).toMatchObject({ id: c.furnace.id, kind: 'upgrade', lvl: c.furnace.lvl + 1, ready: false });
    expect(nb.need && nb.need.w + nb.need.c).toBeGreaterThan(0);
    expect(nb.act).toEqual({ k: 'building', id: c.furnace.id });
    rich(c);
    expect(nextBuild(c)).toMatchObject({ kind: 'upgrade', ready: true, need: null });
  });

  it('an open, warm plot comes first and leads the arrow to it', () => {
    const c = city();
    rich(c);
    c.quest = questOf((b) => b.metric.m === 'built' && b.target === 'sawmill');
    c.plotLand = () => true;
    expect(nextBuild(c)).toMatchObject({
      id: 'sawmill',
      kind: 'build',
      lvl: 1,
      ready: true,
      act: { k: 'plot', id: 'sawmill' },
    });
    // carried in part already: only the rest is needed
    c.wood = 0;
    c.coal = 0;
    const s = c.B.sawmill!;
    s.pw = s.cost?.w ?? 0;
    expect(nextBuild(c)?.need?.w ?? 0).toBe(0);
  });

  it('a plot still under the ice puts the Furnace first', () => {
    const c = city();
    rich(c);
    c.quest = questOf((b) => b.metric.m === 'built' && b.target === 'sawmill');
    for (const id of ['sawmill', 'hunter', 'tower1']) if (c.B[id]) c.B[id]!.built = true;
    c.plotLand = () => false;
    expect(nextBuild(c)).toMatchObject({ id: c.furnace.id, kind: 'upgrade' });
  });

  it('with every builder busy it shows the running job and its time left', () => {
    const c = city();
    rich(c);
    expect(maxBuilders(c)).toBeGreaterThan(0);
    const order = Object.values(c.B).filter((b) => b.built && b.kind !== 'pylon');
    for (const b of order) {
      if (startUpgrade(c, b) && nextBuild(c)?.kind === 'busy') break;
    }
    const nb = nextBuild(c)!;
    expect(nb.kind).toBe('busy');
    expect(nb.left).toBeGreaterThan(0);
    expect(nb.ready).toBe(false);
    expect(c.B[nb.id]?.build?.toLvl).toBe(nb.lvl);
  });
});

describe('quest GO', () => {
  it('furnace quests open the Furnace; a building quest leads to its plot', () => {
    const c = city();
    c.quest = 2;
    expect(questGo(c)).toEqual({ k: 'building', id: c.furnace.id });
    c.quest = questOf((b) => b.metric.m === 'built' && b.target === 'sawmill');
    expect(questGo(c)).toEqual({ k: 'plot', id: 'sawmill' });
    c.B.sawmill!.built = true;
    expect(questGo(c)).toEqual({ k: 'building', id: 'sawmill' });
  });

  it('valley quests follow the arrow; screen quests point at their HUD button', () => {
    const c = city();
    c.quest = 0;
    expect(questGo(c)).toEqual({ k: 'spot' });
    expect(questButton(c)).toBeNull();
    c.quest = questOf((b) => b.metric.m === 'inAlliance');
    expect(questGo(c)).toEqual({ k: 'screen', s: 'alliance' });
    expect(questButton(c)).toBe('btnAlly');
    c.quest = questOf((b) => b.metric.m === 'heroCount');
    expect(questButton(c)).toBe('btnHeroes');
    c.quest = questOf((b) => b.metric.m === 'gearForged');
    expect(questButton(c)).toBe('avC');
    // research is opened from the Lab itself: GO goes there, no HUD pointer
    c.quest = questOf((b) => b.metric.m === 'stat' && b.metric.key === 'research');
    c.B.lab!.built = true;
    expect(questGo(c)).toEqual({ k: 'screen', s: 'research' });
    expect(questButton(c)).toBeNull();
  });

  it('every quest has a GO or an arrow, and the finished list has neither', () => {
    const c = city();
    for (let i = 0; i < QUEST_BINDINGS.length; i++) {
      c.quest = i;
      expect(questGo(c), `quest ${i}`).not.toBeNull();
    }
    c.quest = QUEST_BINDINGS.length + 5;
    expect(questGo(c)).toBeNull();
  });
});

describe('daily task spot', () => {
  it('chop points over the nearest ready tree, feed at the Furnace drop zone', () => {
    const c = city();
    const p = dailySpot(c, 'chop')!;
    const t = c.trees
      .filter((o) => c.treeReady(o))
      .sort(
        (a, b) => (a.x - c.P.x) ** 2 + (a.y - c.P.y) ** 2 - ((b.x - c.P.x) ** 2 + (b.y - c.P.y) ** 2),
      )[0]!;
    expect(p).toEqual({ x: t.x, y: t.y - 24 });
    const z = c.feedZone();
    expect(dailySpot(c, 'feed')).toEqual({ x: z.x, y: z.y });
    expect(dailySpot(c, 'train')).toBeNull();
  });
});
