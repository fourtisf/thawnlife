/**
 * Heroes, army and Chief tuning ported from the prototype (v0.7) code. GAME_DATA.json holds the
 * tables (heroes, troop tiers, gear costs, Chief XP curve…); the constants and formula
 * coefficients the prototype hard-coded live here, so live-ops can tune them in one place.
 * `@thawline/shared/army` reads every value below; none is duplicated in game code.
 */
import type { HeroId, PetId, SkinId, SkinRarity } from './schema';

/** Combat boost items (M10). */
export type BoostId = 'horn' | 'banner' | 'ward' | 'bulwark' | 'fury';
/** What a boost raises: troop attack, troop health, or the Chief's own hits in the city. */
export type BoostKind = 'atk' | 'hp' | 'chief';
export interface BoostDef {
  kind: BoostKind;
  /** Bonus as a fraction (+0.25 = +25%). */
  v: number;
  /** Seconds it lasts. */
  sec: number;
  /** Gem price of one item. */
  gems: number;
}

/**
 * Hero outfits (M10): alternate costumes bought with gems and worn per hero. Every hero has three:
 * a rare one (+5% power), an epic one (+8%) and a legendary one (+12%, a full transformation).
 */
/** How grand a hero outfit is: a new colourway and accessory, a new costume, a transformation. */
export type HeroSkinRarity = 'rare' | 'epic' | 'legendary';
export type HeroSkinId =
  | 'sera_rose'
  | 'sera_frost'
  | 'sera_phoenix'
  | 'kaia_jade'
  | 'kaia_crimson'
  | 'kaia_celestial'
  | 'bram_oak'
  | 'bram_lion'
  | 'bram_titan'
  | 'nika_snow'
  | 'nika_fox'
  | 'nika_aurora'
  | 'lyra_blossom'
  | 'lyra_moon'
  | 'lyra_archangel'
  | 'oren_desert'
  | 'oren_neon'
  | 'oren_mech'
  | 'dax_mountain'
  | 'dax_lava'
  | 'dax_thunder'
  | 'kenji_ronin'
  | 'kenji_oni'
  | 'kenji_dragon'
  | 'solenne_dawn'
  | 'solenne_eclipse'
  | 'solenne_seraph'
  | 'torvin_ash'
  | 'torvin_bear'
  | 'torvin_spirit'
  | 'zara_berry'
  | 'zara_witch'
  | 'zara_philosopher'
  | 'ivy_autumn'
  | 'ivy_frostbloom'
  | 'ivy_worldtree'
  | 'pip_picnic'
  | 'pip_pirate'
  | 'pip_feast'
  | 'hal_night'
  | 'hal_viking'
  | 'hal_forest'
  | 'finn_sunny'
  | 'finn_skypirate'
  | 'finn_starlight';
export interface HeroSkinDef {
  hero: HeroId;
  rarity: HeroSkinRarity;
  /** Gem price. */
  gems: number;
  /** Extra power for the hero wearing it (+0.08 = +8%). */
  pow: number;
  /** Battle colours of the outfit: main and dark cloth, hair, the hero's shots. */
  kit: { col: string; col2: string; hair: string; proj: string };
}

export const ARMY = {
  heroes: {
    /** Order of the roster (prototype `Object.keys(HEROES)`). Random picks index into it. */
    order: [
      'sera',
      'kaia',
      'bram',
      'nika',
      'lyra',
      'oren',
      'dax',
      // the second wave, appended so seeded picks of the first seven keep their index
      'kenji',
      'solenne',
      'torvin',
      'zara',
      'ivy',
      'pip',
      'hal',
      'finn',
    ] as HeroId[],
    /** Level cap = base + perStar × stars (prototype `lvCap`). */
    lvCap: { base: 10, perStar: 10 },
    maxStars: 5,
    /** heroPow = round(base × rarity × bias × (1 + lvl·(L−1)) × (1 + star·(S−1))). */
    pow: { base: 100, lvl: 0.12, star: 0.35 },
    /**
     * Each hero's own share of their rarity's power, by role (fighters a little above, healers and
     * helpers a little below), averaging about 1 per rarity. The ranges never overlap: the weakest
     * SSR (Solenne, 190) stays above the strongest SR (Torvin, 148), and the weakest SR (Lyra,
     * 130) above the strongest R (Hal, 106).
     */
    powBias: {
      kenji: 1.06,
      sera: 1.025,
      kaia: 0.99,
      solenne: 0.95,
      torvin: 1.06,
      zara: 1.04,
      nika: 1.02,
      ivy: 0.99,
      bram: 0.96,
      lyra: 0.93,
      hal: 1.06,
      finn: 1.02,
      pip: 1,
      dax: 0.97,
      oren: 0.95,
    } satisfies Record<HeroId, number>,
    /** heroMul = (1 + lvl·(L−1)) × (1 + star·(S−1)). Scales ultimates and the leader bonus. */
    mul: { lvl: 0.08, star: 0.25 },
    /**
     * Leader troop bonus = rarity × atk × heroMul (attack); hp share of that for health. The
     * rarity factor keeps the prototype's 1.6 / 1.25 / 1, so troop battles stay as tuned even
     * though hero power spreads the rarities wider.
     */
    leaderBonus: { atk: 0.05, hpShare: 0.6, rarity: { SSR: 1.6, SR: 1.25, R: 1 } },
    /** Tomes to level up from L: perLevel × L. */
    tomesPerLevel: 8,
    /** Team size for expedition and arena. */
    teamSize: 3,
  },
  gacha: {
    /** SSR heroes that take turns on the limited banner (prototype `['kaia','sera']`, then the new SSRs). */
    bannerCycle: ['kaia', 'sera', 'kenji', 'solenne'] as HeroId[],
    /** The first recruit ever gives an unowned non-SSR hero (prototype `firstRecruit`). */
    firstRecruitNonSsr: true,
    duplicateShards: 10,
  },
  troops: {
    /** Batch = base + perCamp × max(1, camp level). */
    batch: { base: 100, perCamp: 40 },
    /** March capacity = base + perCamp × max(1, camp) + perChief × chief level. */
    marchCap: { base: 300, perCamp: 100, perChief: 20 },
    /** Wounded capacity = base + perInfirmary × infirmary level. */
    woundCap: { base: 500, perInfirmary: 250 },
    /** Training-time divisor per camp level above 1, and the Militia Drills law divisor. */
    trainCampBonus: 0.08,
    drillsDivisor: 1.15,
    minTrainSec: 3,
    /** Healing: share of the wood and meat training cost, seconds per troop, minimum seconds. */
    heal: { costShare: 0.4, secPerTroop: 0.25, minSec: 3 },
    /** Chief XP per troops trained (prototype `chiefXP(ceil(n/5))`). */
    xpPerTrained: 5,
    /**
     * Promotion: troops move up one tier for the difference between the two tiers' training costs
     * (`costShare` of it) and the difference of their training times (`timeShare` of it), in the
     * training queue. A batch is capped like training.
     */
    promote: { costShare: 1, timeShare: 1 },
  },
  battle: {
    counterBonus: 0.35,
    counterPenalty: 0.25,
    maxWinnerLoss: 0.85,
    winnerLossFactor: 0.5,
    attackerLoserLoss: 0.75,
    warcryAtk: 0.2,
  },
  expedition: {
    /**
     * Stage power = round(base × growth^(stage − 1) × scale). `scale` keeps the fights as hard as
     * before the heroes' power rework (SSR ×2, SR ×1.4): a usual mixed team grew about 12%.
     */
    enemyPow: { base: 220, growth: 1.2, scale: 1.12 },
    /**
     * Early stages are softer so a new Chief with one hero can win them: stage 1 has `start` × the
     * stage power above, rising evenly to the full power at stage `stages` (later stages unchanged).
     */
    earlyRamp: { start: 0.4, stages: 10 },
    /**
     * Win chance: a squad at least as strong as the enemy always wins; a weaker one wins
     * clamp(1 − (1 − team/enemy) × slope, min, 1) of the time (10% weaker → 60%, 20% → 20%).
     */
    chance: { slope: 4, min: 0.04 },
    bossEvery: 5,
    /** Reward on a win: tomes base + perStage × stage, gems base (+ boss), boss shards. */
    reward: { tomesBase: 10, tomesPerStage: 2, gems: 5, bossGems: 20, bossShards: 5 },
    energyCap: 10,
    /** VIP level that adds `vipEnergyBonus` to the cap. */
    vipEnergyLevel: 4,
    vipEnergyBonus: 5,
  },
  /**
   * The trip lineup: the troops each hero leads into a beast battle. Every beast fights like a
   * troop type (wolves rush in like Lancers, wraiths shoot like Crossbows, ice titans hold the
   * line like Shieldwall), so the troop that beats that type in the usual cycle counters it.
   */
  lineup: {
    /** The troops a hero leads until the player picks other ones (and in arena replays). */
    natural: {
      sera: 'lance',
      kaia: 'bow',
      bram: 'shield',
      nika: 'lance',
      lyra: 'shield',
      oren: 'bow',
      dax: 'shield',
      kenji: 'lance',
      solenne: 'shield',
      torvin: 'lance',
      zara: 'bow',
      ivy: 'bow',
      pip: 'shield',
      hal: 'lance',
      finn: 'bow',
    } as Record<HeroId, 'shield' | 'lance' | 'bow'>,
    /** The beast each troop type is strong against. */
    counters: { shield: 'wolf', lance: 'wraith', bow: 'titan' } as const,
    /**
     * Trip power bonus for countering every beast squad of the stage; a share of it for some.
     * A hero counts when they lead a troop type the player has at least one soldier of.
     */
    counterBonus: 0.15,
  },
  chief: {
    maxLevel: 60,
    /** Level-up reward: gems perLevel.g × L, alloy perLevel.a × L. */
    levelReward: { g: 10, a: 5 },
    /** XP per building level gained and per quest completed (prototype `updXP`). */
    xpPerBuildingLevel: 25,
    xpPerQuest: 20,
    /** Chief level that unlocks the Frost Owl by mail. */
    owlAtLevel: 5,
  },
  gear: {
    maxLevel: 40,
    /** Quality steps every N levels (Common → Legendary). */
    qualityEvery: 8,
    statPerLevel: 0.5,
    /** Boots add march speed at this multiple of the stat. */
    spdMult: 1.2,
    powPerLevel: 60,
  },
  pets: {
    maxLevel: 30,
    /** Feed cost = perLevel × L + base pet food. */
    feed: { perLevel: 5, base: 5 },
    powPerLevel: 90,
    /** Gem price to adopt without meeting the unlock condition. */
    adoptGems: { owl: 300, hound: 980 } as Partial<Record<PetId, number>>,
    /** Snow Fox Forage: wood and coal per pet level. */
    foragePerLevel: 250,
  },
  skins: {
    default: 'frost' as SkinId,
    /** Ember Lord comes only with the first top-up (M7). */
    giftOnly: ['ember'] as SkinId[],
    /** Legendary outfits come only with their top-up bundle (M10). */
    bundleOnly: [
      'phoenix',
      'winterking',
      'stormcaller',
      'frostempress',
      'sunforge',
      'shadowfang',
    ] as SkinId[],
    /** Gameplay bonuses of the outfit worn (GAME_DATA keeps only the text). */
    chopMine: { pine: 0.03 } as Partial<Record<SkinId, number>>,
    marchSpeed: { aurora: 0.05, stormcaller: 0.08 } as Partial<Record<SkinId, number>>,
    troopAtk: {
      ember: 0.05,
      raven: 0.04,
      blizzard: 0.08,
      bastion: 0.03,
      solstice: 0.04,
      phoenix: 0.12,
      winterking: 0.1,
      stormcaller: 0.12,
      frostempress: 0.04,
      sunforge: 0.07,
      shadowfang: 0.14,
    } as Partial<Record<SkinId, number>>,
    troopHp: {
      glacier: 0.05,
      raven: 0.04,
      bastion: 0.08,
      winterking: 0.1,
      frostempress: 0.14,
      sunforge: 0.07,
    } as Partial<Record<SkinId, number>>,
    /** The Chief's own hits in the city: torch, Flare and the hero skill (not the watchtowers). */
    chiefDmg: { hunter: 0.15, solstice: 0.25, phoenix: 0.3, sunforge: 0.2 } as Partial<
      Record<SkinId, number>
    >,
    /** Wardrobe: every outfit owned adds troop attack and health, worn or not (M10). */
    collection: { common: 0, rare: 0.01, epic: 0.02, legendary: 0.03 } as Record<SkinRarity, number>,
  },
  heroSkins: {
    /** The shop's order: by hero (the roster's order), rare to legendary. */
    order: [
      'sera_rose',
      'sera_frost',
      'sera_phoenix',
      'kaia_jade',
      'kaia_crimson',
      'kaia_celestial',
      'bram_oak',
      'bram_lion',
      'bram_titan',
      'nika_snow',
      'nika_fox',
      'nika_aurora',
      'lyra_blossom',
      'lyra_moon',
      'lyra_archangel',
      'oren_desert',
      'oren_neon',
      'oren_mech',
      'dax_mountain',
      'dax_lava',
      'dax_thunder',
      'kenji_ronin',
      'kenji_oni',
      'kenji_dragon',
      'solenne_dawn',
      'solenne_eclipse',
      'solenne_seraph',
      'torvin_ash',
      'torvin_bear',
      'torvin_spirit',
      'zara_berry',
      'zara_witch',
      'zara_philosopher',
      'ivy_autumn',
      'ivy_frostbloom',
      'ivy_worldtree',
      'pip_picnic',
      'pip_pirate',
      'pip_feast',
      'hal_night',
      'hal_viking',
      'hal_forest',
      'finn_sunny',
      'finn_skypirate',
      'finn_starlight',
    ] as HeroSkinId[],
    defs: {
      sera_frost: {
        hero: 'sera',
        rarity: 'epic',
        gems: 1980,
        pow: 0.08,
        kit: { col: '#7fd8ff', col2: '#1d3c86', hair: '#e2f4ff', proj: '#9fe8ff' },
      },
      kaia_crimson: {
        hero: 'kaia',
        rarity: 'epic',
        gems: 1980,
        pow: 0.08,
        kit: { col: '#ff4a6a', col2: '#3a0a18', hair: '#ffe0e8', proj: '#ff7a90' },
      },
      bram_lion: {
        hero: 'bram',
        rarity: 'epic',
        gems: 1680,
        pow: 0.08,
        kit: { col: '#ffcf5a', col2: '#8a1420', hair: '#7a4a2a', proj: '#ffe08a' },
      },
      nika_fox: {
        hero: 'nika',
        rarity: 'epic',
        gems: 1680,
        pow: 0.08,
        kit: { col: '#ff8a2a', col2: '#3a2418', hair: '#ffd8b8', proj: '#ffb070' },
      },
      lyra_moon: {
        hero: 'lyra',
        rarity: 'epic',
        gems: 1680,
        pow: 0.08,
        kit: { col: '#c8ccff', col2: '#22226a', hair: '#e6e8ff', proj: '#d8dcff' },
      },
      oren_neon: {
        hero: 'oren',
        rarity: 'epic',
        gems: 1280,
        pow: 0.08,
        kit: { col: '#36e0ff', col2: '#16243e', hair: '#3a2a20', proj: '#ff4ae0' },
      },
      dax_lava: {
        hero: 'dax',
        rarity: 'epic',
        gems: 1280,
        pow: 0.08,
        kit: { col: '#ff6a2a', col2: '#2a1e1e', hair: '#c27a42', proj: '#ffb03a' },
      },
      sera_rose: {
        hero: 'sera',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#ff6fae', col2: '#5a1036', hair: '#ff9cc8', proj: '#ffb0d8' },
      },
      sera_phoenix: {
        hero: 'sera',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#ffb43a', col2: '#7a1408', hair: '#ffdf7a', proj: '#ffd060' },
      },
      kaia_jade: {
        hero: 'kaia',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#3fd69a', col2: '#0f3a2c', hair: '#d8fff0', proj: '#8affc8' },
      },
      kaia_celestial: {
        hero: 'kaia',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#f4f0ff', col2: '#2a2a6e', hair: '#fff6d8', proj: '#ffe27a' },
      },
      bram_oak: {
        hero: 'bram',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#6fb84a', col2: '#3a2a14', hair: '#5a3a1e', proj: '#b8f08a' },
      },
      bram_titan: {
        hero: 'bram',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#9fe6ff', col2: '#1a3a5e', hair: '#e8f8ff', proj: '#c8f4ff' },
      },
      nika_snow: {
        hero: 'nika',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#e8f4ff', col2: '#4a6a8a', hair: '#ffffff', proj: '#cfeaff' },
      },
      nika_aurora: {
        hero: 'nika',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#4a3ec0', col2: '#1a1650', hair: '#e8fff8', proj: '#5affc8' },
      },
      lyra_blossom: {
        hero: 'lyra',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#ffb0d0', col2: '#7a3a5a', hair: '#ffc2da', proj: '#ffd0e4' },
      },
      lyra_archangel: {
        hero: 'lyra',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#ffe8a0', col2: '#3a4a8a', hair: '#fff8e0', proj: '#fff0b0' },
      },
      oren_desert: {
        hero: 'oren',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#d8b06a', col2: '#4a3418', hair: '#2a1e14', proj: '#ffd890' },
      },
      oren_mech: {
        hero: 'oren',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#ff5a3a', col2: '#1e2430', hair: '#2a1e14', proj: '#ffd03a' },
      },
      dax_mountain: {
        hero: 'dax',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#5a8a6a', col2: '#2a2e30', hair: '#a8642e', proj: '#9ad8a8' },
      },
      dax_thunder: {
        hero: 'dax',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#5ab8ff', col2: '#1a1e3a', hair: '#e8c06a', proj: '#a8e0ff' },
      },
      kenji_ronin: {
        hero: 'kenji',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#4a6fb8', col2: '#1a2440', hair: '#23203a', proj: '#9fc0ff' },
      },
      kenji_oni: {
        hero: 'kenji',
        rarity: 'epic',
        gems: 1980,
        pow: 0.08,
        kit: { col: '#d8283a', col2: '#1a0a10', hair: '#f4f4f4', proj: '#ff5a4a' },
      },
      kenji_dragon: {
        hero: 'kenji',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#3ab8ff', col2: '#0a2048', hair: '#cfeaff', proj: '#5ae0ff' },
      },
      solenne_dawn: {
        hero: 'solenne',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#ff9ab0', col2: '#6a2a3a', hair: '#fff0e0', proj: '#ffc0c8' },
      },
      solenne_eclipse: {
        hero: 'solenne',
        rarity: 'epic',
        gems: 1980,
        pow: 0.08,
        kit: { col: '#8a5aff', col2: '#160c2e', hair: '#e8dcff', proj: '#c08aff' },
      },
      solenne_seraph: {
        hero: 'solenne',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#fff2c0', col2: '#2f6fd0', hair: '#ffffff', proj: '#ffe88a' },
      },
      torvin_ash: {
        hero: 'torvin',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#4e474a', col2: '#8a2e1e', hair: '#d8d0c8', proj: '#ff9a5a' },
      },
      torvin_bear: {
        hero: 'torvin',
        rarity: 'epic',
        gems: 1680,
        pow: 0.08,
        kit: { col: '#a8703a', col2: '#3a2414', hair: '#f0e8dc', proj: '#ffc070' },
      },
      torvin_spirit: {
        hero: 'torvin',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#6ad8ff', col2: '#10203a', hair: '#e0f4ff', proj: '#8af0ff' },
      },
      zara_berry: {
        hero: 'zara',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#ff5aa8', col2: '#4a1036', hair: '#ff8ad0', proj: '#ff9ad8' },
      },
      zara_witch: {
        hero: 'zara',
        rarity: 'epic',
        gems: 1680,
        pow: 0.08,
        kit: { col: '#7a4adf', col2: '#140a24', hair: '#2a1a4a', proj: '#b07aff' },
      },
      zara_philosopher: {
        hero: 'zara',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#c0283a', col2: '#3a0810', hair: '#ff4a5a', proj: '#ffc84a' },
      },
      ivy_autumn: {
        hero: 'ivy',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#e8742a', col2: '#4a1e0e', hair: '#c83a1e', proj: '#ffb05a' },
      },
      ivy_frostbloom: {
        hero: 'ivy',
        rarity: 'epic',
        gems: 1680,
        pow: 0.08,
        kit: { col: '#8ad8ff', col2: '#1a3a5a', hair: '#e0f0ff', proj: '#c0f0ff' },
      },
      ivy_worldtree: {
        hero: 'ivy',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#9aff5a', col2: '#2a3a10', hair: '#ffd86a', proj: '#e8ff8a' },
      },
      pip_picnic: {
        hero: 'pip',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#e84a4a', col2: '#f4f0e8', hair: '#c8c0b8', proj: '#ffd0a0' },
      },
      pip_pirate: {
        hero: 'pip',
        rarity: 'epic',
        gems: 1280,
        pow: 0.08,
        kit: { col: '#2a2a3a', col2: '#8a1a1a', hair: '#b8b0a8', proj: '#ffcf5a' },
      },
      pip_feast: {
        hero: 'pip',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#ffd04a', col2: '#7a1a3a', hair: '#f4f0ea', proj: '#ffe88a' },
      },
      hal_night: {
        hero: 'hal',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#3a5aaa', col2: '#141e3a', hair: '#1a1410', proj: '#8ab0ff' },
      },
      hal_viking: {
        hero: 'hal',
        rarity: 'epic',
        gems: 1280,
        pow: 0.08,
        kit: { col: '#8a6a4a', col2: '#2a2a30', hair: '#2a1c14', proj: '#ffb06a' },
      },
      hal_forest: {
        hero: 'hal',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#4ad86a', col2: '#2a1e10', hair: '#1a1410', proj: '#9aff8a' },
      },
      finn_sunny: {
        hero: 'finn',
        rarity: 'rare',
        gems: 680,
        pow: 0.05,
        kit: { col: '#ffc83a', col2: '#7a4a14', hair: '#ffe08a', proj: '#ffe07a' },
      },
      finn_skypirate: {
        hero: 'finn',
        rarity: 'epic',
        gems: 1280,
        pow: 0.08,
        kit: { col: '#d83a3a', col2: '#2a1a14', hair: '#f0c86a', proj: '#ff9a5a' },
      },
      finn_starlight: {
        hero: 'finn',
        rarity: 'legendary',
        gems: 3280,
        pow: 0.12,
        kit: { col: '#8a7aff', col2: '#0e0e2e', hair: '#fff2b0', proj: '#c8c0ff' },
      },
    } as Record<HeroSkinId, HeroSkinDef>,
  },
  /**
   * Combat boosts (M10): items bought with gems or in top-up packs, used for a timed bonus. One boost
   * per kind runs at a time: the same item adds its time (up to `maxSec`), a stronger one replaces a
   * weaker one, and a weaker one waits.
   */
  boosts: {
    items: {
      horn: { kind: 'atk', v: 0.1, sec: 3600, gems: 150 },
      banner: { kind: 'atk', v: 0.25, sec: 4 * 3600, gems: 600 },
      ward: { kind: 'hp', v: 0.1, sec: 3600, gems: 150 },
      bulwark: { kind: 'hp', v: 0.25, sec: 4 * 3600, gems: 600 },
      fury: { kind: 'chief', v: 0.5, sec: 1800, gems: 120 },
    } as Record<BoostId, BoostDef>,
    /** The shop's order. */
    order: ['horn', 'banner', 'ward', 'bulwark', 'fury'] as BoostId[],
    maxSec: 24 * 3600,
    /** Most of one item held, and most bought at once. */
    maxHeld: 99,
    maxBuy: 10,
  },
  /** Chief power (prototype `power`). */
  power: {
    furnacePerLvl: 1200,
    buildingPerLvl: 450,
    perSurvivor: 150,
    heroMult: 4,
    perWarmCell: 1.5,
    perChiefLvl: 200,
  },
} as const;
