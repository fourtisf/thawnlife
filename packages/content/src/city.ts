/**
 * City-map tuning constants ported from the prototype (v0.7) code. These values are not in
 * GAME_DATA.json (which holds tables), so they live here as typed config. Live-ops can tune
 * them without touching game logic. Every number below is read by `@thawline/shared` or the
 * client; none of them is duplicated in code.
 */
import type { BuildingKind, BuildingKindOther } from './schema';

export interface PlotDef {
  /** Stable id (prototype `B` key). */
  id: string;
  kind: BuildingKindOther;
  /** Offset from the furnace centre in world px. */
  dx: number;
  dy: number;
  /** Sprite name. */
  spr: string;
  /** Footprint (collision) width/height. */
  fw: number;
  fh: number;
  /** Quest index at which the plot appears. `null` = pre-built. */
  unlockQ: number | null;
  /** Furnace level the plot also needs (the later buildings, added after the prototype). */
  unlockF?: number;
  name: string;
  desc: string;
}

/**
 * Fixed building plots around the furnace (prototype `initWorld`, laid out wider: each one opens
 * warm at the Furnace level its quest or `unlockF` needs). Order matters (it is the save order).
 */
export const CITY_PLOTS: readonly PlotDef[] = [
  {
    id: 'sawmill',
    kind: 'sawmill',
    dx: 230,
    dy: -200,
    spr: 'sawmill',
    fw: 84,
    fh: 40,
    unlockQ: 4,
    name: 'Sawmill',
    desc: 'Produces wood automatically',
  },
  {
    id: 'pylonA',
    kind: 'pylon',
    dx: -201,
    dy: -257,
    spr: 'pylon',
    fw: 40,
    fh: 22,
    unlockQ: 5,
    name: 'Heat Pylon',
    desc: 'Extends Furnace heat to the north',
  },
  {
    id: 'hunter',
    kind: 'hunter',
    dx: -317,
    dy: 20,
    spr: 'hunter',
    fw: 110,
    fh: 36,
    unlockQ: 7,
    name: 'Hunting Hut',
    desc: 'Produces meat to feed survivors',
  },
  {
    id: 'tower1',
    kind: 'tower',
    dx: 243,
    dy: 224,
    spr: 'tower',
    fw: 56,
    fh: 26,
    unlockQ: 8,
    name: 'Watchtower',
    desc: 'Fires flaming arrows at Beasts',
  },
  {
    id: 'shelter',
    kind: 'shelter',
    dx: -36,
    dy: 330,
    spr: 'shelter',
    fw: 120,
    fh: 36,
    unlockQ: 10,
    name: 'Shelter',
    desc: 'Provides beds for survivors',
  },
  {
    id: 'fishhut',
    kind: 'fish',
    dx: 69,
    dy: -335,
    spr: 'fishhut',
    fw: 64,
    fh: 26,
    unlockQ: null,
    name: 'Ice Fishing Hut',
    desc: 'Ice fishing yields food, pet food and treasure',
  },
  {
    id: 'camp',
    kind: 'camp',
    dx: 321,
    dy: 11,
    spr: 'camp',
    fw: 100,
    fh: 34,
    unlockQ: 7,
    name: 'War Camp',
    desc: 'Trains Shieldwall, Lancers and Crossbows',
  },
  {
    id: 'lab',
    kind: 'lab',
    dx: -312,
    dy: 242,
    spr: 'lab',
    fw: 120,
    fh: 40,
    unlockQ: 14,
    name: 'Research Lab',
    desc: 'Unlocks research',
  },
  {
    id: 'infirmary',
    kind: 'infirmary',
    dx: -432,
    dy: -174,
    spr: 'infirmary',
    fw: 120,
    fh: 36,
    unlockQ: 16,
    name: 'Infirmary',
    desc: 'Treats sick survivors and wounded troops',
  },
  {
    id: 'drill',
    kind: 'drill',
    dx: 307,
    dy: -390,
    spr: 'drill',
    fw: 80,
    fh: 30,
    unlockQ: 17,
    name: 'Coal Drill',
    desc: 'Extracts coal from the deposit below',
  },
  {
    id: 'tower2',
    kind: 'tower',
    dx: 463,
    dy: -174,
    spr: 'tower',
    fw: 56,
    fh: 26,
    unlockQ: 20,
    name: 'Watchtower II',
    desc: 'Bolsters town defense during the Blizzard',
  },
  // ---- later buildings, opened by the Furnace level (appended: everything is keyed by id)
  {
    id: 'workshop',
    kind: 'workshop',
    dx: 196,
    dy: 449,
    spr: 'workshop',
    fw: 110,
    fh: 36,
    unlockQ: 0,
    unlockF: 4,
    name: 'Workshop',
    desc: 'Increases building speed',
  },
  {
    id: 'sawmill2',
    kind: 'sawmill',
    dx: -281,
    dy: 473,
    spr: 'sawmill',
    fw: 84,
    fh: 40,
    unlockQ: 0,
    unlockF: 5,
    name: 'Sawmill II',
    desc: 'A second Sawmill for more wood',
  },
  {
    id: 'storehouse',
    kind: 'storehouse',
    dx: 527,
    dy: 190,
    spr: 'storehouse',
    fw: 120,
    fh: 38,
    unlockQ: 0,
    unlockF: 6,
    name: 'Storehouse',
    desc: 'Protects part of your resources from raids',
  },
  {
    id: 'hunter2',
    kind: 'hunter',
    dx: -39,
    dy: 621,
    spr: 'hunter',
    fw: 110,
    fh: 36,
    unlockQ: 0,
    unlockF: 7,
    name: 'Hunting Hut II',
    desc: 'A second Hunting Hut for more meat',
  },
  {
    id: 'cookhouse',
    kind: 'cookhouse',
    dx: 508,
    dy: 407,
    spr: 'cookhouse',
    fw: 110,
    fh: 36,
    unlockQ: 0,
    unlockF: 8,
    name: 'Cookhouse',
    desc: 'Reduces survivor meat consumption',
  },
  {
    id: 'shelter2',
    kind: 'shelter',
    dx: 670,
    dy: -20,
    spr: 'shelter',
    fw: 120,
    fh: 36,
    unlockQ: 0,
    unlockF: 9,
    name: 'Shelter II',
    desc: 'A second Shelter for more survivors',
  },
  {
    id: 'drill2',
    kind: 'drill',
    dx: 218,
    dy: 680,
    spr: 'drill',
    fw: 80,
    fh: 30,
    unlockQ: 0,
    unlockF: 10,
    name: 'Coal Drill II',
    desc: 'A second Coal Drill for more coal',
  },
  {
    id: 'tower3',
    kind: 'tower',
    dx: 751,
    dy: 281,
    spr: 'tower',
    fw: 56,
    fh: 26,
    unlockQ: 0,
    unlockF: 12,
    name: 'Watchtower III',
    desc: 'Further bolsters Blizzard defense',
  },
  // ---- the second wave of later buildings (appended)
  {
    id: 'yard',
    kind: 'yard',
    dx: -263,
    dy: -486,
    spr: 'yard',
    fw: 120,
    fh: 36,
    unlockQ: 0,
    unlockF: 5,
    name: 'Training Ground',
    desc: 'Increases troop training speed',
  },
  {
    id: 'coalshed',
    kind: 'coalshed',
    dx: -610,
    dy: 107,
    spr: 'coalshed',
    fw: 100,
    fh: 34,
    unlockQ: 0,
    unlockF: 7,
    name: 'Coal Shed',
    desc: 'Increases Furnace coal capacity',
  },
  {
    id: 'wagon',
    kind: 'wagon',
    dx: -598,
    dy: 352,
    spr: 'wagon',
    fw: 120,
    fh: 36,
    unlockQ: 0,
    unlockF: 9,
    name: 'Wagon Yard',
    desc: 'Increases gathering speed on the World Map',
  },
  {
    id: 'sawmill3',
    kind: 'sawmill',
    dx: 401,
    dy: -678,
    spr: 'sawmill',
    fw: 84,
    fh: 40,
    unlockQ: 0,
    unlockF: 11,
    name: 'Sawmill III',
    desc: 'A third Sawmill for more wood',
  },
  {
    id: 'hall',
    kind: 'hall',
    dx: 628,
    dy: -509,
    spr: 'hall',
    fw: 110,
    fh: 38,
    unlockQ: 0,
    unlockF: 13,
    name: 'Lantern Hall',
    desc: 'Raises survivor Hope',
  },
  {
    id: 'hunter3',
    kind: 'hunter',
    dx: -520,
    dy: 578,
    spr: 'hunter',
    fw: 110,
    fh: 36,
    unlockQ: 0,
    unlockF: 14,
    name: 'Hunting Hut III',
    desc: 'A third Hunting Hut for more meat',
  },
  {
    id: 'drill3',
    kind: 'drill',
    dx: 468,
    dy: 615,
    spr: 'drill',
    fw: 80,
    fh: 30,
    unlockQ: 0,
    unlockF: 15,
    name: 'Coal Drill III',
    desc: 'A third Coal Drill for more coal',
  },
  // ---- the third wave: a building for each of the army's systems (appended)
  {
    id: 'barracks',
    kind: 'barracks',
    dx: 78,
    dy: -606,
    spr: 'barracks',
    fw: 120,
    fh: 36,
    unlockQ: 0,
    unlockF: 6,
    name: 'Barracks',
    desc: 'Increases march capacity',
  },
  {
    id: 'herohall',
    kind: 'herohall',
    dx: -552,
    dy: -366,
    spr: 'herohall',
    fw: 120,
    fh: 38,
    unlockQ: 0,
    unlockF: 8,
    name: 'Hero Hall',
    desc: 'Hero Level Up costs fewer EXP Tomes',
  },
  {
    id: 'palisade',
    kind: 'palisade',
    // the main gate of the wall around the town (render/world/wall.ts draws the ring through it)
    dx: -220,
    dy: 786,
    spr: 'palisade',
    fw: 120,
    fh: 34,
    unlockQ: 0,
    unlockF: 10,
    name: 'Town Gate',
    desc: 'The main gate of your town wall. Boosts Garrison ATK and HP in raids',
  },
  {
    id: 'medtent',
    kind: 'medtent',
    dx: -216,
    dy: -729,
    spr: 'medtent',
    fw: 110,
    fh: 34,
    unlockQ: 0,
    unlockF: 11,
    name: 'Medic Tent',
    desc: 'Reduces healing time and cost for wounded troops',
  },
  {
    id: 'petlodge',
    kind: 'petlodge',
    dx: 724,
    dy: -265,
    spr: 'petlodge',
    fw: 110,
    fh: 36,
    unlockQ: 0,
    unlockF: 12,
    name: 'Pet Lodge',
    desc: 'Reduces pet skill cooldowns',
  },
  {
    id: 'outpost',
    kind: 'outpost',
    dx: -537,
    dy: -616,
    spr: 'outpost',
    fw: 110,
    fh: 36,
    unlockQ: 0,
    unlockF: 14,
    name: 'Scout Outpost',
    desc: 'Increases Idle Rewards',
  },
];

/**
 * The starting objects by the Furnace (offsets from its centre), placed for the wide town:
 * the four trees for the first wood, the first coal rock, the three frozen survivors, the first
 * chest, the crashed pod and the two tents. World generation first puts them where the prototype
 * did (so each seed still makes the same map), then moves them here. The coal under the Coal Drill
 * follows the drill's plot.
 */
export const TOWN_SPOTS = {
  trees: [
    [213, -53],
    [-210, -71],
    [-163, 105],
    [163, 118],
  ],
  coal: [-134, -150],
  ices: [
    [-318, -166],
    [319, 81],
    [39, -480],
  ],
  chest: [-118, -408],
  pod: [-60, -480],
  tents: [
    [-170, -150],
    [155, -120],
  ],
} as const satisfies Record<string, readonly (readonly [number, number])[] | readonly [number, number]>;

/** Furnace footprint. */
export const FURNACE_FOOTPRINT = { fw: 128, fh: 46 } as const;
/** Player-placed pylon footprint. */
export const PYLON_FOOTPRINT = { fw: 40, fh: 22 } as const;

/** Sprite of each building kind. */
export const BUILDING_SPRITES: Record<BuildingKind, string> = {
  furnace: 'furnace',
  sawmill: 'sawmill',
  hunter: 'hunter',
  drill: 'drill',
  shelter: 'shelter',
  fish: 'fishhut',
  camp: 'camp',
  tower: 'tower',
  pylon: 'pylon',
  lab: 'lab',
  infirmary: 'infirmary',
  workshop: 'workshop',
  storehouse: 'storehouse',
  cookhouse: 'cookhouse',
  yard: 'yard',
  coalshed: 'coalshed',
  wagon: 'wagon',
  hall: 'hall',
  barracks: 'barracks',
  herohall: 'herohall',
  palisade: 'palisade',
  medtent: 'medtent',
  petlodge: 'petlodge',
  outpost: 'outpost',
};

export const CITY = {
  start: { wood: 30, coal: 12, meat: 40, gems: 0, fuel: 24, hope: 62, bait: 8, furnaceHp: 400 },
  dayLengthSec: 300,
  dayStart: 0.22,
  player: {
    speed: 225,
    starterSpeedMul: 1.15,
    nikaSpeedMul: 1.15,
    coldSpeedMul: 0.9,
    baseHp: 100,
    hpPerHardy: 20,
    warmRegenPerSec: 6,
    stormColdDps: 2.2,
    downSec: 2.5,
    respawnHpFrac: 0.7,
    radius: 13,
  },
  gather: {
    treeReach: 62,
    coalReach: 72,
    breakReach: 95,
    treeDurSec: 0.48,
    coalDurSec: 0.46,
    axesPerLvl: 0.15,
    bramMul: 1.2,
    pineSkinMul: 1.03,
    impactAt: 0.6,
    whooshAt: 0.45,
    hitStopSec: 0.035,
    logsPerTree: 4,
    treeFallSec: 0.95,
    /** Lumps a coal rock holds at full stock (one lump per strike). */
    coalPerRock: 16,
    coalPerRichRock: 32,
    coalRegenSec: 8,
    richCoalRegenSec: 15,
    /** Coal one carried lump is worth when it reaches the Furnace (Chief's and survivors'). */
    coalPerLump: 2,
    carryBase: 12,
    carryPerPack: 4,
    carryStarterBonus: 6,
    /** Movement speed above which input cancels a swing (|vx|+|vy|). */
    inputCancelSpeed: 70,
  },
  feedZone: { dx: 0, dy: 82, w: 124, h: 56, intervalSec: 0.06 },
  furnace: {
    burnIntervalSec: 8,
    overdriveBurnMul: 3,
    orenBurnMul: 0.75,
    alloyResearchPerLvl: 0.1,
    hearthLawMul: 0.85,
    autoFeedSec: 0.7,
    hpBase: 300,
    hpPerLvl: 100,
    hpRegenPerSec: 6,
    /** Lv.16–20 are the endgame ("Ascended" levels); see `endgame` for their gentler cost curve. */
    maxLevel: 20,
    firstBuildSec: 6,
  },
  /**
   * The endgame levels past the old cap of 15. From Lv.15 → 16 on, costs stop following the steep
   * prototype curve (×1.65 / ×1.72 a level) and grow by these factors instead, so each of the
   * last five levels takes days, not weeks. Times keep the prototype curve.
   */
  endgame: {
    /** The first level whose upgrade (L → L+1) follows the endgame curve. */
    fromLvl: 15,
    costGrowth: 1.4,
    furnaceCostGrowth: 1.45,
  },
  pylon: {
    bufferMax: 6,
    initialBuffer: 8,
    burnEverySec: 10,
    pullEverySec: 2,
    radiusBase: 7.5,
    radiusPerLvl: 0.8,
    radiusPerPipes: 0.8,
    costWood: 90,
    costCoal: 40,
    minDistFurnace: 200,
    minDistPylon: 190,
    minDistBuilding: 110,
  },
  heat: {
    stormRadiusMul: 0.8,
    fuelOutRadiusMul: 0.45,
    overdriveRadiusMul: 1.3,
    seraAuraRadius: 4.5,
    seraAuraPower: 6,
    thawStepSec: 0.1,
    heatRecomputeSec: 0.2,
    thawBaseChance: 0.25,
    thawDeepChance: 0.12,
    thawHeatChance: 0.55,
    refreezeChance: 0.035,
    refreezeStormChance: 0.12,
  },
  production: {
    /** Units per second per building level (prototype `rates()`). */
    sawmillPerSecPerLvl: 0.33,
    drillPerSecPerLvl: 0.45,
    hunterPerSecPerLvl: 0.22,
    monthlyCardMul: 1.5,
    vip1Bonus: 0.1,
    vip6Bonus: 0.2,
    sawsPerLvl: 0.15,
    shiftsLawMul: 1.2,
    festivalLawMul: 0.92,
    lighthouseSetMul: 1.05,
    pumpStoryMul: 1.1,
    allianceHearthPerLvl: 0.04,
  },
  offline: { capSec: 8 * 3600, vip5CapSec: 12 * 3600, efficiency: 0.6, vip5Efficiency: 1, minSec: 60 },
  survivors: {
    bedsBase: 4,
    bedsPerShelterLvl: 4,
    tentsLawBeds: 2,
    eatEverySec: 45,
    frugalEat: 0.5,
    soupEatMul: 0.7,
    sicknessCheckSec: 8,
    sicknessChance: 0.22,
    hardySickMul: 0.35,
    soupSickMul: 1.2,
    medicPerLvl: 0.25,
    lyraHealMul: 2,
    triageHealMul: 2,
    walkSpeed: 96,
    coldWalkSpeed: 70,
    hungryWalkMul: 0.75,
    swiftMul: 1.25,
    workSec: 0.9,
    coldWorkMul: 0.55,
    hungryWorkMul: 0.5,
    carry: 3,
    strongCarry: 4,
    seekRange: 900,
  },
  hope: {
    base: 52,
    cheerful: 2,
    fireOut: -18,
    noMeat: -20,
    sickShare: -20,
    storm: -6,
    overcrowded: -8,
    overdrive: 4,
    storySealVent: 5,
    driftPerSec: 0.35,
    prodMin: 0.8,
    prodRange: 0.4,
    lawSignBonusPos: 4,
    lawSignBonusNeg: -2,
  },
  blizzard: {
    wolvesBase: 6,
    wolvesPerLvl: 3,
    spawnSpread: 0.7,
    graceAfterSec: 30,
    reward: {
      woodBase: 60,
      woodPerLvl: 40,
      coalBase: 30,
      coalPerLvl: 20,
      gemsBase: 20,
      gemsPerLvl: 10,
      passPremiumGems: 30,
      s5: 1,
    },
    raidWolf: { hpBase: 3, hpPerLvl: 1, speed: 74, dmgPlayer: 8, dmgFurnace: 6 },
    raidWraith: { hpBase: 12, hpPerLvl: 4, speed: 52, dmgPlayer: 14, dmgFurnace: 16 },
    spawnRadiusX: [900, 1080] as [number, number],
    spawnRadiusY: [700, 840] as [number, number],
    furnaceDownFuelKeep: 0.4,
    furnaceDownHpFrac: 0.4,
  },
  dens: {
    spawnEverySec: [12, 18] as [number, number],
    maxPerDen: 2,
    wolfHp: 3,
    wolfSpeed: 78,
    aggroRange: 250,
    aggroMul: 1.25,
  },
  towers: {
    rangeBase: 280,
    rangePerLvl: 20,
    dmgBase: 2,
    cdBase: 0.78,
    cdPerLvl: 0.03,
    cdMin: 0.4,
    topY: 112,
  },
  torch: {
    range: 150,
    colossusBonusRange: 60,
    baseDmg: 2,
    heroDmgFrac: 0.6,
    noHeroCd: 0.9,
    maxCd: 0.85,
    boltSpeed: 560,
  },
  skills: {
    flare: { cd: 7, radius: 165, dmg: 3, stun: 0.8 },
    over: { cd: 25, duration: 15 },
    ult: { cd: 18 },
  },
  colossus: {
    /**
     * Off: the Frost Colossus never wakes in the town (no fight, no timer, no event row). Its
     * rules stay for an easy return; set true to bring it back.
     */
    enabled: false as boolean,
    // open snow on the west side, clear of every building (the town has spread out round it)
    dx: -680,
    dy: -110,
    tiers: [30000, 80000, 150000, 300000, 600000],
    durationSec: 60,
    firstDelaySec: 240,
    intervalSec: 420,
    slamEverySec: 4.5,
    slamWarnSec: 1.2,
    slamRadius: 210,
    slamDmg: 18,
    startQuest: 11,
    damagePerHit: 820,
    /** Each hit scores damagePerHit × d × (1 ± hitJitter). */
    hitJitter: 0.1,
    /** Reward for tier t (prototype `endColossus`): gems, tomes, 5-min speed-ups, banner shards. */
    reward: { gBase: 20, gPer: 25, tBase: 20, tPer: 30, s5Per: 1, shardsFrom: 3, shardsPer: 5 },
    passXp: 100,
  },
  chests: {
    small: {
      gems: [20, 40] as [number, number],
      wood: [10, 30] as [number, number],
      tomes: [10, 25] as [number, number],
      s5Chance: 0.35,
    },
    big: { gems: [80, 120] as [number, number], tomes: 60, s5: 2, bannerShards: 10 },
    openReach: 62,
  },
  pod: { hero: 'bram', duplicateGems: 80, crackSec: 1.4 },
  ice: { crackSec: 1.1 },
  kills: { wolfMeat: 2, gemChance: 0.3, wraithGemChance: 1, gems: 1, wraithGems: 5 },
  speedups: {
    freeSec: 60,
    vip2FreeSec: 180,
    secPerGem: 20,
    s5Sec: 300,
    s60Sec: 3600,
    helpBase: 0.05,
    helpPerAid: 0.02,
    helpMinSec: 10,
  },
  research: { labSpeedPerLvl: 0.1 },
  /** Workshop: building and Furnace upgrades take this much less time per level. */
  workshop: { buildTimePerLvl: 0.02 },
  /** Storehouse: this share of wood, coal and meat per level is out of raiders' reach. */
  storehouse: { safePerLvl: 0.04 },
  /** Cookhouse: survivors eat this much less meat per level. */
  cookhouse: { eatLessPerLvl: 0.03 },
  /** Training Ground: troops train this much faster per level. */
  yard: { trainTimePerLvl: 0.03 },
  /** Coal Shed: the Furnace's coal tank holds this much more per level. */
  coalshed: { tankPerLvl: 0.05 },
  /** Wagon Yard: gathering on the world map is this much faster per level. */
  wagon: { gatherPerLvl: 0.04 },
  /** Lantern Hall: this much Hope per level. */
  hall: { hopePerLvl: 1 },
  /** Barracks: this many more troops in each army (march) per level. */
  barracks: { marchPerLvl: 30 },
  /** Hero Hall: a hero level costs this much fewer tomes per level (rounded up). */
  herohall: { tomesLessPerLvl: 0.03 },
  /** Palisade: troops defending a raid get this much attack and health per level. */
  palisade: { defPerLvl: 0.04 },
  /** Medic Tent: healing wounded troops takes this much less time and goods per level. */
  medtent: { healLessPerLvl: 0.03 },
  /** Pet Lodge: pet skills recharge this much faster per level. */
  petlodge: { cooldownLessPerLvl: 0.03 },
  /** Scout Outpost: the trip (AFK) camp brings back this much more per level. */
  outpost: { lootPerLvl: 0.05 },
  infirmary: { noInfirmarySec: 45, baseSec: 30, perLvl: 0.6, minSec: 6 },
} as const;

/** Chief outfit palettes come from GAME_DATA.skins; this is the in-city worker palette (prototype WCOL). */
export const WORKER_COLORS = [
  '#ff7a3a',
  '#3fb8ea',
  '#ffd25a',
  '#c58bff',
  '#7ef0c8',
  '#ff8fb8',
  '#e8e0ff',
  '#9fe870',
] as const;

/**
 * How each quest in GAME_DATA.quests measures progress. `rel` quests count from the value at the
 * moment the quest starts (prototype `qBase`).
 */
export type QuestMetric =
  | { m: 'stat'; key: 'wood' | 'mined' | 'fed' | 'rescued' | 'storms' | 'research' | 'deep'; rel?: boolean }
  | { m: 'stat2'; key: 'trained' | 'beasts' | 'fish' }
  | { m: 'built'; id: string }
  | { m: 'buildingLvl'; id: string }
  | { m: 'furnaceAtLeast'; lvl: number }
  | { m: 'furnaceLvl' }
  | { m: 'hasHero'; hero: string }
  | { m: 'heroCount' }
  | { m: 'maxStar' }
  | { m: 'inAlliance' }
  | { m: 'expeditionCleared' }
  | { m: 'freePylons' }
  | { m: 'colossusBestK' }
  | { m: 'thawPct' }
  | { m: 'gearForged' }
  | { m: 'lawSigned' }
  | { m: 'storyExplored' };

export interface QuestBinding {
  metric: QuestMetric;
  /** Building id the guide arrow points at, when relevant. */
  target?: string;
}

/** One binding per GAME_DATA.quests entry, same order. */
export const QUEST_BINDINGS: readonly QuestBinding[] = [
  { metric: { m: 'stat', key: 'wood', rel: true } },
  { metric: { m: 'stat', key: 'fed', rel: true } },
  { metric: { m: 'furnaceAtLeast', lvl: 2 }, target: 'furnace' },
  { metric: { m: 'stat', key: 'rescued' } },
  { metric: { m: 'built', id: 'sawmill' }, target: 'sawmill' },
  { metric: { m: 'built', id: 'pylonA' }, target: 'pylonA' },
  { metric: { m: 'hasHero', hero: 'bram' } },
  { metric: { m: 'built', id: 'hunter' }, target: 'hunter' },
  { metric: { m: 'built', id: 'tower1' }, target: 'tower1' },
  { metric: { m: 'stat', key: 'storms', rel: true }, target: 'furnace' },
  { metric: { m: 'built', id: 'shelter' }, target: 'shelter' },
  { metric: { m: 'inAlliance' } },
  { metric: { m: 'furnaceAtLeast', lvl: 3 }, target: 'furnace' },
  { metric: { m: 'expeditionCleared' } },
  { metric: { m: 'built', id: 'lab' }, target: 'lab' },
  { metric: { m: 'stat', key: 'research' }, target: 'lab' },
  { metric: { m: 'built', id: 'infirmary' }, target: 'infirmary' },
  { metric: { m: 'built', id: 'drill' }, target: 'drill' },
  { metric: { m: 'freePylons' } },
  { metric: { m: 'buildingLvl', id: 'sawmill' }, target: 'sawmill' },
  { metric: { m: 'heroCount' } },
  { metric: { m: 'maxStar' } },
  // was the Frost Colossus damage quest, now a later Trip stage (the Colossus is switched off)
  { metric: { m: 'expeditionCleared' } },
  { metric: { m: 'furnaceLvl' }, target: 'furnace' },
  { metric: { m: 'stat', key: 'deep' } },
  { metric: { m: 'stat', key: 'rescued' } },
  { metric: { m: 'furnaceLvl' }, target: 'furnace' },
  { metric: { m: 'thawPct' } },
  { metric: { m: 'stat', key: 'storms' }, target: 'furnace' },
  { metric: { m: 'furnaceLvl' }, target: 'furnace' },
  { metric: { m: 'furnaceLvl' }, target: 'furnace' },
  { metric: { m: 'furnaceLvl' }, target: 'furnace' },
  { metric: { m: 'furnaceLvl' }, target: 'furnace' },
  { metric: { m: 'furnaceLvl' }, target: 'furnace' },
  { metric: { m: 'furnaceLvl' }, target: 'furnace' },
  { metric: { m: 'thawPct' } },
  { metric: { m: 'built', id: 'camp' }, target: 'camp' },
  { metric: { m: 'stat2', key: 'trained' } },
  { metric: { m: 'stat2', key: 'beasts' } },
  { metric: { m: 'gearForged' } },
  { metric: { m: 'stat2', key: 'fish' }, target: 'fishhut' },
  { metric: { m: 'lawSigned' } },
  { metric: { m: 'storyExplored' } },
];
