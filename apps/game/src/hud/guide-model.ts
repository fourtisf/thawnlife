/**
 * Guided tasks on the HUD: what to build next and where each GO leads.
 *
 * - `nextBuild` picks one building job: the build that is running when every builder is busy,
 *   else a new plot that is unlocked and thawed, else the best upgrade (one you can pay for now
 *   first, the Furnace when it holds most of the town back or a plot is still frozen, else the
 *   cheapest), else a plot still frozen (melt it with the Furnace).
 * - `questGo` turns the current quest into a GO: open the building, walk to a plot or a spot in
 *   the valley (the guide arrow), or open a screen and point at its button.
 */
import { GAME_DATA, QUEST_BINDINGS } from '@thawline/content';
import { canAfford, type Cost } from '@thawline/shared';
import { bLvlMax, busyBuilders, maxBuilders, remainMs, upCost } from '../sim/actions';
import type { City } from '../sim/city';
import type { Building } from '../sim/types';
import { canBuyBuilder } from './builders-model';

export type Screen =
  | 'alliance'
  | 'heroes'
  | 'battle'
  | 'camp'
  | 'map'
  | 'profile'
  | 'laws'
  | 'research'
  | 'fishing'
  | 'build'
  | 'events'
  | 'builders';

/** Where a GO takes the player. */
export type GuideAct =
  { k: 'building'; id: string } | { k: 'plot'; id: string } | { k: 'spot' } | { k: 'screen'; s: Screen };

/**
 * The HUD button (element id) that opens each screen, for the pointer; null for screens opened
 * from inside a building (GO opens them straight away).
 */
export const SCREEN_BUTTON: Record<Screen, string | null> = {
  alliance: 'btnAlly',
  heroes: 'btnHeroes',
  battle: 'btnBattle',
  camp: 'btnTroops',
  map: 'btnWorld',
  profile: 'avC',
  laws: 'btnBuild',
  research: null,
  fishing: null,
  build: 'btnBuild',
  events: 'btnEvents',
  builders: 'bldPill',
};

export interface NextBuild {
  /** Building id. */
  id: string;
  spr: string;
  name: string;
  /** `busy`: under construction; `frozen`: the plot needs heat first. */
  kind: 'build' | 'upgrade' | 'busy' | 'frozen';
  /** The level it is going to. */
  lvl: number;
  /** Can be started (or walked to and paid) right now. */
  ready: boolean;
  /** What is still missing to pay for it. */
  need: Cost | null;
  /** Seconds left while `busy`. */
  left: number;
  act: GuideAct;
}

const have = (c: City): Cost => ({ w: c.wood, c: c.coal, m: c.meat });
const missing = (h: Cost, k: Cost): Cost | null => {
  const m = { w: Math.max(0, k.w - h.w), c: Math.max(0, k.c - h.c), m: Math.max(0, k.m - h.m) };
  return m.w || m.c || m.m ? m : null;
};
const weight = (k: Cost): number => k.w + k.c * 2 + k.m * 2;
const lvlOf = (c: City, b: Building): number => (b.kind === 'furnace' ? c.furnace.lvl : b.lvl);

function plotCost(b: Building): Cost {
  return { w: Math.max(0, (b.cost?.w ?? 0) - b.pw), c: Math.max(0, (b.cost?.c ?? 0) - b.pc), m: 0 };
}

export function nextBuild(c: City): NextBuild | null {
  const all = Object.values(c.B).filter((b) => b.kind !== 'pylon');
  const pack = (
    b: Building,
    kind: NextBuild['kind'],
    lvl: number,
    need: Cost | null,
    act: GuideAct,
  ): NextBuild => ({
    id: b.id,
    spr: b.spr,
    name: b.name,
    kind,
    lvl,
    ready: kind !== 'busy' && kind !== 'frozen' && !need,
    need,
    left: b.build ? Math.ceil(remainMs(c, b.build) / 1000) : 0,
    act,
  });
  // every builder busy: the job that ends first
  if (busyBuilders(c) >= maxBuilders(c)) {
    const run = all
      .filter((b) => b.build && !b.build.first)
      .sort((a, z) => (a.build?.endAt ?? 0) - (z.build?.endAt ?? 0))[0];
    // with a Second Builder for sale, GO opens the Builders screen (speed up there, or add one)
    const act: GuideAct = canBuyBuilder(c)
      ? { k: 'screen', s: 'builders' }
      : { k: 'building', id: run?.id ?? '' };
    if (run?.build) return pack(run, 'busy', run.build.toLvl, null, act);
  }
  // a new building on an open, thawed plot
  const plots = all
    .filter((b) => !b.built && !b.build && c.plotUnlocked(b))
    .sort((a, z) => (a.unlockQ ?? 0) - (z.unlockQ ?? 0));
  const open = plots.find((b) => c.plotLand(b));
  if (open) {
    const k = plotCost(open);
    // a plot is paid by carrying the goods there, so what is missing is what is not in the stores
    return pack(open, 'build', 1, missing(have(c), k), { k: 'plot', id: open.id });
  }
  // the best upgrade
  const ups = all
    .filter((b) => b.built && !b.build && upCost(b) && lvlOf(c, b) < bLvlMax(c, b))
    .map((b) => {
      const k = upCost(b)!;
      return { b, k, ok: canAfford(have(c), k) };
    });
  if (ups.length) {
    const others = all.filter((b) => b.built && b.kind !== 'furnace');
    const capped = others.filter((b) => b.lvl >= bLvlMax(c, b)).length;
    // the Furnace leads when most of the town waits on it, or a plot is still under the ice
    const furnaceFirst = (others.length > 0 && capped * 2 >= others.length) || plots.length > 0;
    ups.sort((a, z) => {
      if (a.ok !== z.ok) return a.ok ? -1 : 1;
      if (furnaceFirst && (a.b.kind === 'furnace') !== (z.b.kind === 'furnace'))
        return a.b.kind === 'furnace' ? -1 : 1;
      return weight(a.k) - weight(z.k);
    });
    const u = ups[0]!;
    return pack(u.b, 'upgrade', lvlOf(c, u.b) + 1, missing(have(c), u.k), { k: 'building', id: u.b.id });
  }
  // a plot under the ice: the Furnace melts it
  const frozen = plots[0];
  if (frozen) return pack(frozen, 'frozen', 1, null, { k: 'building', id: c.furnace.id });
  return null;
}

/** The GO for the current quest (null when the list is finished). */
export function questGo(c: City): GuideAct | null {
  const b = QUEST_BINDINGS[c.quest];
  if (!b || !GAME_DATA.quests[c.quest]) return null;
  const m = b.metric;
  const at = (id: string): GuideAct =>
    c.B[id]?.built || id === 'furnace'
      ? { k: 'building', id: id === 'furnace' ? c.furnace.id : id }
      : { k: 'plot', id };
  switch (m.m) {
    case 'built':
    case 'buildingLvl':
      return at(m.id);
    case 'furnaceAtLeast':
    case 'furnaceLvl':
    case 'thawPct':
      return at('furnace');
    case 'stat':
      if (m.key === 'research') return c.B.lab?.built ? { k: 'screen', s: 'research' } : at('lab');
      if (m.key === 'storms') return at('furnace');
      return { k: 'spot' };
    case 'stat2':
      if (m.key === 'trained') return { k: 'screen', s: 'camp' };
      if (m.key === 'beasts') return { k: 'screen', s: 'map' };
      return c.B.fishhut?.built ? { k: 'screen', s: 'fishing' } : at('fishhut');
    case 'hasHero':
      return { k: 'spot' };
    case 'heroCount':
    case 'maxStar':
      return { k: 'screen', s: 'heroes' };
    case 'inAlliance':
      return { k: 'screen', s: 'alliance' };
    case 'expeditionCleared':
      return { k: 'screen', s: 'battle' };
    case 'freePylons':
      return { k: 'screen', s: 'build' };
    case 'colossusBestK':
      return { k: 'screen', s: 'events' };
    case 'gearForged':
      return { k: 'screen', s: 'profile' };
    case 'lawSigned':
      return { k: 'screen', s: 'laws' };
    case 'storyExplored':
      return { k: 'screen', s: 'map' };
  }
  return null;
}

/** The HUD button the current quest needs, for the pulsing pointer (null: the arrow leads). */
export function questButton(c: City): string | null {
  const g = questGo(c);
  return g?.k === 'screen' ? SCREEN_BUTTON[g.s] : null;
}

/** For the valley's daily tasks (chop, mine, refuel): where the arrow should point. */
export function dailySpot(c: City, id: string): { x: number; y: number } | null {
  const near = <T extends { x: number; y: number }>(arr: readonly T[], ok: (o: T) => boolean) => {
    let best: T | null = null;
    let bd = Infinity;
    for (const o of arr) {
      if (!ok(o)) continue;
      const d = (o.x - c.P.x) ** 2 + (o.y - c.P.y) ** 2;
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best ? { x: best.x, y: best.y - 24 } : null;
  };
  if (id === 'chop') return near(c.trees, (o) => c.treeReady(o));
  if (id === 'mine') return near(c.coals, (o) => c.coalReady(o));
  if (id === 'feed') {
    const z = c.feedZone();
    return { x: z.x, y: z.y };
  }
  return null;
}
