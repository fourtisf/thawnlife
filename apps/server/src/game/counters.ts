/**
 * The city's event counters (prototype `CNT`, plus what the Frost Pass and the Hall of Chiefs
 * score). All only ever grow, so any period's progress is the difference from its start.
 */
import type { Counters } from '@thawline/content';
import type { CityAgg } from './types';

export function counters(a: CityAgg): Counters {
  const s2 = a.stats.st2 ?? {};
  let build = 0;
  for (const b of a.buildings.values()) if (b.built) build += b.lvl;
  return {
    chop: a.stats.wood,
    mine: a.stats.mined,
    feed: a.stats.fed,
    train: s2.trained ?? 0,
    beast: s2.beasts ?? 0,
    gath: s2.gathered ?? 0,
    fish: s2.fish ?? 0,
    build,
    speed: s2.speeds ?? 0,
    hero: s2.recruits ?? 0,
    help: s2.helps ?? 0,
    res: a.stats.research,
    kills: a.stats.kills,
    heal: s2.healed ?? 0,
    rescue: a.stats.rescued,
    storm: a.stats.storms,
    colossus: s2.colossus ?? 0,
    quest: a.quest.idx,
    exp: s2.expWins ?? 0,
    arena: s2.arenaWins ?? 0,
  };
}
