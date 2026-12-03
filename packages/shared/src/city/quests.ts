/**
 * Quest progress, shared by the client simulation and the server so both agree on when a quest is
 * complete. The view is a minimal read-only projection of a city.
 */
import { GAME_DATA, QUEST_BINDINGS, type QuestMetric } from '@thawline/content';

export interface QuestView {
  stats: Readonly<Record<'wood' | 'mined' | 'fed' | 'rescued' | 'storms' | 'research' | 'deep', number>>;
  stats2?: Readonly<Partial<Record<'trained' | 'beasts' | 'fish', number>>>;
  furnaceLvl: number;
  building(id: string): { built: boolean; lvl: number } | undefined;
  heroes: ReadonlySet<string>;
  /** Highest star count among owned heroes. */
  maxStar?: number;
  /** Pylons other than the quest-built 'pylonA'. */
  freePylons: number;
  thawPct: number;
  lawCount: number;
  inAlliance?: boolean;
  expeditionCleared?: number;
  colossusBestK?: number;
  gearForged?: number;
  storyExplored?: number;
}

export const QUESTS = GAME_DATA.quests;
export const QUEST_COUNT = QUESTS.length;

/** Raw metric value (before the relative base of `rel` quests is subtracted). */
export function questRawMetric(v: QuestView, m: QuestMetric): number {
  switch (m.m) {
    case 'stat':
      return v.stats[m.key];
    case 'stat2':
      return v.stats2?.[m.key] ?? 0;
    case 'built':
      return v.building(m.id)?.built ? 1 : 0;
    case 'buildingLvl':
      return v.building(m.id)?.lvl ?? 0;
    case 'furnaceAtLeast':
      return v.furnaceLvl >= m.lvl ? 1 : 0;
    case 'furnaceLvl':
      return v.furnaceLvl;
    case 'hasHero':
      return v.heroes.has(m.hero) ? 1 : 0;
    case 'heroCount':
      return v.heroes.size;
    case 'maxStar':
      return v.maxStar ?? (v.heroes.size ? 1 : 0);
    case 'freePylons':
      return v.freePylons;
    case 'thawPct':
      return Math.floor(v.thawPct);
    case 'lawSigned':
      return v.lawCount;
    case 'inAlliance':
      return v.inAlliance ? 1 : 0;
    case 'expeditionCleared':
      return v.expeditionCleared ?? 0;
    case 'colossusBestK':
      return v.colossusBestK ?? 0;
    case 'gearForged':
      return v.gearForged ?? 0;
    case 'storyExplored':
      return v.storyExplored ?? 0;
  }
}

export const questIsRelative = (i: number): boolean => {
  const m = QUEST_BINDINGS[i]?.metric;
  return !!m && m.m === 'stat' && !!m.rel;
};

/** The base recorded when quest `i` starts (prototype `qBase`). */
export function questBase(v: QuestView, i: number): number {
  const b = QUEST_BINDINGS[i];
  return b && questIsRelative(i) ? questRawMetric(v, b.metric) : 0;
}

/** Progress of quest `i` toward its target. */
export function questProgress(v: QuestView, i: number, base: number): number {
  const b = QUEST_BINDINGS[i];
  if (!b) return 0;
  const raw = questRawMetric(v, b.metric);
  return questIsRelative(i) ? raw - base : raw;
}

export function questComplete(v: QuestView, i: number, base: number): boolean {
  const q = QUESTS[i];
  return !!q && questProgress(v, i, base) >= q.target;
}

/**
 * Quest metrics whose systems ship in a later milestone. Such quests can be skipped (no reward) so
 * the chain keeps moving; remove entries as the systems land. M3 brought heroes, expedition, gear
 * and troop training; M4 the world map (beasts), fishing and the frontier story; M5 alliances and
 * the Frost Colossus. Every quest metric is live now; the set stays for later chains.
 */
export const QUEST_LATER_METRICS: ReadonlySet<QuestMetric['m']> = new Set<QuestMetric['m']>([]);

/** Metrics that need the game server (alliances): skippable in local play only. */
export const QUEST_ONLINE_METRICS: ReadonlySet<QuestMetric['m']> = new Set<QuestMetric['m']>(['inAlliance']);

/** `stat2` counters that exist (every one the quest chain uses, since M4). */
const STAT2_LIVE: ReadonlySet<string> = new Set(['trained', 'beasts', 'fish']);

/**
 * True when the quest's system is not in the game (yet, or in local play without a server), so the
 * quest may be skipped.
 */
export function questLater(m: QuestMetric, offline = false): boolean {
  if (m.m === 'stat2') return !STAT2_LIVE.has(m.key);
  return QUEST_LATER_METRICS.has(m.m) || (offline && QUEST_ONLINE_METRICS.has(m.m));
}
