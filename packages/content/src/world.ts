/**
 * World map, marches, frontier story, artifacts and ice fishing tuning, ported from the prototype
 * (v0.7) code. GAME_DATA.json holds the tables (nodes, beasts, story, artifacts, fish); the
 * constants and coefficients the prototype hard-coded live here. `@thawline/shared/world` reads
 * every value below.
 */
import type { ArtifactSetId, BeastKind, NodeKind } from './schema';

export type ArtifactId =
  'lamp' | 'log' | 'key' | 'pick' | 'lantern' | 'badge' | 'fang' | 'claw' | 'tshard' | 'lens' | 'map' | 'cog';

export const WORLD = {
  /** One prototype map. Online, a state is a grid of sectors of this size. */
  sector: { w: 2600, h: 1900 },
  /** Default state shape. 12 × 12 sectors × 16 city slots = 2,304 cities (HANDOFF: 1,500–3,000). */
  state: { sectorsX: 12, sectorsY: 12, citiesPerSector: 16 },
  /** Prototype generation (`WM.gen`). Rings are distances from the home (prototype) or sector centre. */
  gen: {
    lakes: { n: 7, margin: 200, clear: 420, rx: [90, 190], ry: [60, 120], a: [-0.5, 0.5] },
    mountains: { n: 6, margin: 150, clear: 460, peaks: [7, 13], dx: 170, dy: 60, s: [40, 90] },
    woods: { n: 34, margin: 80, trees: [6, 21], dx: 90, dy: 55, s: [9, 17] },
    /** Objects keep this far from the home (prototype 230). */
    clear: 230,
    /** Ellipse stretch of the placement rings. */
    stretch: { x: 1.25, y: 0.95 },
    nodes: {
      types: [
        'wood',
        'wood',
        'wood',
        'wood',
        'wood',
        'wood',
        'wood',
        'coal',
        'coal',
        'coal',
        'coal',
        'coal',
        'coal',
        'coal',
        'meat',
        'meat',
        'meat',
        'meat',
        'meat',
        'meat',
        'alloy',
        'alloy',
        'alloy',
        'alloy',
        'alloy',
      ] as NodeKind[],
      space: 110,
      ring: [240, 980],
      /** Level = clamp(1 + floor((d − base) / step), 1, max). */
      lvl: { base: 200, step: 190, max: 5 },
    },
    beasts: {
      n: 18,
      types: ['wolf', 'bear', 'raider'] as BeastKind[],
      space: 110,
      ring: [260, 1050],
      lvl: { base: 220, step: 95, max: 10 },
    },
    rivals: {
      n: 11,
      space: 170,
      ring: [420, 1100],
      factors: [0.35, 0.5, 0.62, 0.75, 0.88, 1, 1.15, 1.4, 1.8, 2.6, 3.6],
    },
    titan: { space: 260, ring: [520, 760], fallback: [560, -400] },
    /** Frontier site i: ring [base + i × step]. */
    sites: { n: 5, space: 150, ring: [360, 540], ringStep: [90, 120] },
    digs: { n: 6, space: 100, ring: [260, 1000] },
    attempts: 400,
  },
  /**
   * Online sectors: the city slots fill the centre, so the object rings move outwards by `offset`
   * and the level formulas subtract it again (same level mix as the prototype).
   */
  online: {
    clear: 400,
    offset: 160,
    /** City slots: up to `ring` from the sector centre, at least `spacing` apart. */
    citySlots: { ring: 330, spacing: 150, attempts: 600 },
  },
  march: {
    /** Map units per second (prototype `marchSpd`). */
    speed: 55,
    bootsSpeedMult: 1.2,
    auroraSkin: 0.05,
    starSet: 1.05,
    chartsStory: 1.08,
    roadsPerLvl: 0.04,
    slots: 2,
    /** +1 slot from this VIP level. */
    vipSlotAt: 3,
    /** Troops sent to explore a frontier site or dig a mound. */
    scouts: 10,
    digSec: 8,
    rallySec: 15,
  },
  gather: {
    /** Units per second: rate × (1 + perLvl × lvl) × (1 + fox) × Miner's Legacy. */
    rate: 60,
    alloyRate: 3,
    perLvl: 0.1,
    alloyLoadDiv: 20,
    minSec: 4,
    mineSet: 1.1,
    regrowSec: 180,
    /** Quick Select sends enough troops for the node: amount ÷ this. */
    quickDiv: 14,
  },
  beasts: {
    pow: { base: 260, growth: 1.55 },
    /** Max troop tier = floor((lvl − 1) / tierEvery). */
    tierEvery: 3,
    respawnSec: 120,
    reward: { w: 110, c: 60, m: 80, aPer: 6, aBase: 4, xp: 14, pfFrom: 2, gFrom: 5, gPer: 5 },
    art: { fromLvl: 5, chance: 0.06, pool: ['fang', 'claw'] as ArtifactId[] },
    /** Quick Select weights the counter type ×2. */
    counter: { wolf: 'shield', bear: 'bow', raider: 'lance' } as Record<
      BeastKind,
      'shield' | 'lance' | 'bow'
    >,
  },
  digs: {
    respawnSec: 600,
    loot: { w: [300, 700], c: [150, 350], tok: 8, a: [4, 10], gemChance: 0.35, g: [5, 20] },
    art: { chance: 0.28, pool: ['lantern', 'badge', 'map', 'claw'] as ArtifactId[] },
  },
  titan: {
    hp: { base: 4e5, growth: 1.8 },
    army: { base: 5000, growth: 1.6, w: { shield: 2, lance: 1, bow: 1 }, tier: 3 },
  },
  /** Threat colour: my ÷ enemy above `easy` is easy, above `even` is even, else risky. */
  threat: { easy: 1.6, even: 1.05 },
  story: {
    /** Tokens the scouts bring back from a frontier site. */
    scoutReward: { tok: 10 },
    /** Every chapter choice also gives this. */
    chooseReward: { xp: 120, tok: 30 },
    /**
     * Choice effects (prototype `CH[i].c[k].f`). `perk` choices are permanent: `pump` +10%
     * production, `charts` +8% march speed, `vent` +5 Hope.
     */
    choices: [
      [
        { reward: { c: 600 }, fullFuel: true },
        { survivors: 2, hope: 8 },
      ],
      [{ reward: { a: 120 } }, { perk: 'pump' }],
      [{ perk: 'charts' }, { reward: { g: 150 } }],
      [{ xp: 600 }, { reward: { tok: 80, a: 60 } }],
      [{ perk: 'vent' }, { reward: { g: 300 } }],
    ] as StoryChoiceEffect[][],
    ventHope: 5,
  },
  artifacts: {
    /** A duplicate artifact becomes festival tokens. */
    dupTokens: 20,
    sets: {
      light: ['lamp', 'log', 'key'],
      mine: ['pick', 'lantern', 'badge'],
      fauna: ['fang', 'claw', 'tshard'],
      star: ['lens', 'map', 'cog'],
    } as Record<ArtifactSetId, ArtifactId[]>,
    /** Set bonuses: production, gathering, troop attack, march speed and troop health. */
    bonus: { light: 0.05, mine: 0.1, fauna: 0.05, star: 0.05 },
  },
  fishing: {
    bait: { base: 8, perHut: 2, buy: { n: 5, gems: 30 } },
    /** Rare+ weights × (1 + perHut × (hut − 1)). */
    rareBonusPerHut: 0.15,
    rareFrom: 2,
    biteSec: [1.4, 3.8],
    hookSec: 0.95,
    reel: { start: 0.4, inZone: 0.4, outZone: 0.15, zone: 0.32 },
    art: { fromFish: 2, chance: 0.18, pool: ['log', 'key', 'fang'] as ArtifactId[] },
    /** A cast not resolved within this time expires. */
    castTtlSec: 90,
  },
  view: {
    /** Largest bounding box a client may ask for, in map units. */
    maxW: 9000,
    maxH: 7000,
    /** Redis cache lifetime of a sector's objects, seconds. */
    cacheSec: 15,
  },
  /** Names and banner colours of the prototype's simulated rivals (local mode). */
  rivalNames: [
    'Valka',
    'Torvald',
    'Aiko',
    'Brann',
    'Sigrid',
    'Kael',
    'Mirela',
    'Haldor',
    'Renji',
    'Astrid',
    'Bayu',
    'Ingrid',
    'Oskar',
    'Yara',
    'Leif',
    'Sora',
    'Danu',
    'Freya',
    'Magnus',
    'Ilsa',
    'Rurik',
    'Kenta',
    'Elin',
    'Gunnar',
    'Wulan',
    'Jarl',
    'Saga',
    'Toma',
    'Vidar',
    'Nala',
    'Arvid',
    'Hana',
    'Ketut',
    'Runa',
    'Bodil',
    'Tariq',
    'Selma',
    'Joon',
    'Eir',
    'Banyu',
  ],
  rivalTags: [
    ['FRB', '#6fb6ff'],
    ['EMB', '#ff8a4a'],
    ['NST', '#ffd27a'],
    ['ICE', '#8fe3ff'],
    ['WLF', '#c3ccd6'],
    ['AUR', '#b48cff'],
    ['RVN', '#ff5a6e'],
    ['SNW', '#e8f6ff'],
    ['BLZ', '#7ef0c8'],
    ['KNG', '#ffb35c'],
  ] as [string, string][],
} as const;

export type StoryPerk = 'pump' | 'charts' | 'vent';

export interface StoryChoiceEffect {
  reward?: Partial<Record<'w' | 'c' | 'm' | 'a' | 'g' | 'tok', number>>;
  fullFuel?: boolean;
  survivors?: number;
  hope?: number;
  xp?: number;
  perk?: StoryPerk;
}
