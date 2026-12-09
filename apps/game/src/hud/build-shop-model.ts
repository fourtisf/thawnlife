/**
 * The Build shop: the town's building catalogue. Every building (the Furnace, each plot and the
 * fishing hut) is a card with what it costs, how long it takes and what the player can do with it
 * right now, in four groups. Pure (reads the city, changes nothing) so it is unit tested.
 */
import { canAfford, type Cost } from '@thawline/shared';
import { bLvlMax, busyBuilders, maxBuilders, plotNeed, plotTime, upCost, upTime } from '../sim/actions';
import type { City } from '../sim/city';
import type { Building, BuildTimer } from '../sim/types';

export type ShopCat = 'res' | 'mil' | 'def' | 'town';
export const SHOP_TABS = ['all', 'res', 'mil', 'def', 'town'] as const;
export type ShopTabId = (typeof SHOP_TABS)[number];

const CAT: Readonly<Record<string, ShopCat>> = {
  sawmill: 'res',
  hunter: 'res',
  drill: 'res',
  fish: 'res',
  cookhouse: 'res',
  coalshed: 'res',
  storehouse: 'res',
  camp: 'mil',
  yard: 'mil',
  barracks: 'mil',
  herohall: 'mil',
  infirmary: 'mil',
  medtent: 'mil',
  petlodge: 'mil',
  tower: 'def',
  palisade: 'def',
  pylon: 'def',
  furnace: 'town',
  shelter: 'town',
  lab: 'town',
  workshop: 'town',
  hall: 'town',
  wagon: 'town',
  outpost: 'town',
};
export const catOf = (kind: string): ShopCat => CAT[kind] ?? 'town';

/**
 * What a card offers now:
 * - `ready`: a new building that can go up now (BUILD);
 * - `short`: the same, but the stockpile is short of its price;
 * - `frozen`: unlocked, but the ground under it is still ice;
 * - `quest` / `furnace`: still locked behind a quest or a Furnace level (`need`);
 * - `building`: being built or upgraded now;
 * - `upgrade`: built, and the next level is within the Furnace cap;
 * - `max`: built and at the cap the Furnace allows.
 */
export type CardState = 'ready' | 'short' | 'frozen' | 'quest' | 'furnace' | 'building' | 'upgrade' | 'max';

export interface ShopCard {
  b: Building;
  cat: ShopCat;
  state: CardState;
  /** Level now (0 for a building not yet put up). */
  lvl: number;
  /** What the button pays: a new plot's remaining price, or the next upgrade. */
  cost: Cost | null;
  /** Seconds the job takes. */
  secs: number;
  /** The Furnace level, or the quest number (1-based), the card waits for. */
  need: number;
  /** The live construction, if any. */
  build: BuildTimer | null;
  /** Upgrades need an idle builder (new buildings never do). */
  crewBusy: boolean;
}

/** Order on the shelf: what can be done now first, the far-off locks last. */
const RANK: Record<CardState, number> = {
  ready: 0,
  building: 1,
  upgrade: 2,
  short: 3,
  frozen: 4,
  max: 5,
  quest: 6,
  furnace: 7,
};

const have = (c: City): Cost => ({ w: c.wood, c: c.coal, m: c.meat });

export function shopCard(c: City, b: Building): ShopCard {
  const lvl = b.kind === 'furnace' ? c.furnace.lvl : b.lvl;
  const crewBusy = busyBuilders(c) >= maxBuilders(c);
  const card: ShopCard = {
    b,
    cat: catOf(b.kind),
    state: 'max',
    lvl: b.built ? lvl : 0,
    cost: null,
    secs: 0,
    need: 0,
    build: b.build,
    crewBusy,
  };
  if (b.build) {
    card.state = 'building';
    return card;
  }
  if (!b.built) {
    card.cost = plotNeed(b);
    card.secs = plotTime(c);
    if (!c.plotUnlocked(b)) {
      const furnaceLock = b.unlockF !== undefined && c.furnace.lvl < b.unlockF;
      card.state = furnaceLock ? 'furnace' : 'quest';
      card.need = furnaceLock ? b.unlockF! : (b.unlockQ ?? 0) + 1;
    } else if (!c.plotLand(b)) card.state = 'frozen';
    else card.state = canAfford(have(c), card.cost) ? 'ready' : 'short';
    return card;
  }
  const k = upCost(b);
  if (k && lvl < bLvlMax(c, b)) {
    card.state = 'upgrade';
    card.cost = k;
    card.secs = upTime(c, b);
  }
  return card;
}

/** Every card, shelf order (rank, then Furnace locks by level, then the plot order). */
export function shopCards(c: City): ShopCard[] {
  const list: Building[] = [c.furnace, ...c.plots];
  for (const b of Object.values(c.B))
    if (b.built && b.kind !== 'pylon' && b.kind !== 'furnace' && !list.includes(b)) list.push(b);
  const order = new Map(list.map((b, i) => [b, i]));
  return list
    .map((b) => shopCard(c, b))
    .sort(
      (a, z) =>
        RANK[a.state] - RANK[z.state] ||
        (a.state === 'furnace' ? a.need - z.need : 0) ||
        order.get(a.b)! - order.get(z.b)!,
    );
}

/** The cards of one group (`all`: every card). */
export const cardsIn = (cards: readonly ShopCard[], tab: ShopTabId): ShopCard[] =>
  tab === 'all' ? [...cards] : cards.filter((k) => k.cat === tab);

/** New buildings that can go up right now, per group (the tab badges). */
export function readyCount(cards: readonly ShopCard[], tab: ShopTabId): number {
  return cardsIn(cards, tab).filter((k) => k.state === 'ready').length;
}

/** The shop's shelves, top to bottom. */
export type ShopSection = 'building' | 'new' | 'upgrade' | 'locked';
export const SECTIONS: readonly ShopSection[] = ['building', 'new', 'upgrade', 'locked'];
const SECTION_OF: Record<CardState, ShopSection> = {
  building: 'building',
  ready: 'new',
  short: 'new',
  frozen: 'new',
  upgrade: 'upgrade',
  max: 'upgrade',
  quest: 'locked',
  furnace: 'locked',
};
export const sectionOf = (k: Pick<ShopCard, 'state'>): ShopSection => SECTION_OF[k.state];

/** A tab's cards grouped by shelf, in shelf order (shelf order kept inside each); empty shelves left out. */
export function shopSections(
  cards: readonly ShopCard[],
  tab: ShopTabId,
): { id: ShopSection; cards: ShopCard[] }[] {
  const list = cardsIn(cards, tab);
  return SECTIONS.map((id) => ({ id, cards: list.filter((k) => sectionOf(k) === id) })).filter(
    (s) => s.cards.length,
  );
}
