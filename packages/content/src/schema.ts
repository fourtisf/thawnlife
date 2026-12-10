/**
 * Runtime schema for docs/GAME_DATA.json. The generator validates the JSON against this
 * schema before emitting `src/generated/gameData.ts`, and every type the rest of the
 * codebase uses for content is inferred from it.
 */
import { z } from 'zod';

/** Short resource codes used in costs. */
export const Cost = z.object({ w: z.number(), c: z.number(), m: z.number() });
export type Cost = z.infer<typeof Cost>;

/**
 * Reward bundle. Keys follow the prototype's short codes:
 * w wood · c coal · m meat · g gems · a alloy · t hero tomes · s5 5-min speed-ups ·
 * s60 1-h speed-ups · pf pet food · tok festival tokens · bait · sh hero shards by hero ·
 * shb shards of the banner hero · hero a whole hero · builder permanent 2nd builder.
 */
export const Reward = z
  .object({
    w: z.number(),
    c: z.number(),
    m: z.number(),
    g: z.number(),
    a: z.number(),
    t: z.number(),
    s5: z.number(),
    s60: z.number(),
    pf: z.number(),
    tok: z.number(),
    bait: z.number(),
    sh: z.record(z.string(), z.number()),
    shb: z.number(),
    hero: z.string(),
    builder: z.number(),
  })
  .partial()
  .strict();
export type Reward = z.infer<typeof Reward>;

const Upgrade = z.object({ toLvl: z.number().int(), cost: Cost, seconds: z.number() });

const BuildingDef = z.object({
  name: z.string(),
  base: z.object({ w: z.number(), c: z.number() }),
  upgrades: z.array(Upgrade),
});

const ResearchDef = z.object({
  name: z.string(),
  branch: z.enum(['Economy', 'Survival', 'Defense']),
  max: z.number().int(),
  levels: z.array(
    z.object({ lvl: z.number().int(), effect: z.string(), cost: Cost, secondsAtLab0: z.number() }),
  ),
});

const Rarity = z.enum(['SSR', 'SR', 'R']);
const HeroDef = z.object({
  name: z.string(),
  rar: Rarity,
  role: z.string(),
  col: z.string(),
  col2: z.string(),
  hair: z.string(),
  desc: z.string(),
  range: z.number(),
  dmg: z.number(),
  rate: z.number(),
  proj: z.string(),
  ult: z.string(),
});

const TroopType = z.enum(['shield', 'lance', 'bow']);
const TroopTypeDef = z.object({
  name: z.string(),
  role: z.string(),
  col: z.string(),
  beats: TroopType,
  desc: z.string(),
});
const TroopTier = z.object({
  tier: z.number().int(),
  name: z.string(),
  atk: z.number(),
  hp: z.number(),
  power: z.number(),
  load: z.number(),
  trainSecondsEach: z.number(),
  cost: Cost,
  unlockCampLvl: z.number().int(),
});

const Weights = z.object({ shield: z.number(), lance: z.number(), bow: z.number() });

const GearSlot = z.enum(['hood', 'coat', 'gloves', 'charm', 'boots', 'belt']);

const SkinDef = z.object({
  name: z.string(),
  coat: z.tuple([z.string(), z.string(), z.string()]),
  hood: z.string(),
  a1: z.string(),
  a2: z.string(),
  scarf: z.string(),
  bonus: z.string(),
  price: z.number(),
  first: z.boolean().optional(),
  /** Rarity tier (M10): sets the collection bonus and the card's frame. */
  rarity: z.enum(['common', 'rare', 'epic', 'legendary']),
  /** Legendary outfits glow in this colour. */
  aura: z.string().optional(),
});

const PetDef = z.object({
  name: z.string(),
  passive: z.string(),
  per: z.number(),
  skill: z.string(),
  sd: z.string(),
  cd: z.number(),
  unlock: z.string(),
});

const ArtifactSet = z.object({
  n: z.string(),
  bonus: z.string(),
  col: z.string(),
  items: z.record(z.string(), z.string()),
});

const StoryChapter = z.object({
  title: z.string(),
  furnaceLvl: z.number().int(),
  artifact: z.string(),
  text: z.array(z.string()),
  choices: z.tuple([
    z.object({ title: z.string(), effect: z.string() }),
    z.object({ title: z.string(), effect: z.string() }),
  ]),
});

const Fish = z.object({
  n: z.string(),
  r: z.enum(['Common', 'Rare', 'Epic', 'Legendary']),
  c: z.string(),
  w: z.number(),
  sp: z.number(),
  rw: Reward,
});

const Offer = z.object({
  title: z.string(),
  desc: z.string(),
  items: Reward,
  rp: z.number(),
});

export const GameDataSchema = z
  .object({
    meta: z.object({
      name: z.string(),
      prototype: z.string(),
      grid: z.object({ tile: z.number(), cols: z.number(), rows: z.number() }),
      furnaceHeatRadiusTiles: z.array(z.number()),
      fuelTank: z.array(z.number()),
    }),
    buildings: z.object({
      furnace: z.object({ name: z.string(), levels: z.array(Upgrade) }),
      others: z.object({
        sawmill: BuildingDef,
        hunter: BuildingDef,
        drill: BuildingDef,
        shelter: BuildingDef,
        fish: BuildingDef,
        camp: BuildingDef,
        tower: BuildingDef,
        pylon: BuildingDef,
        lab: BuildingDef,
        infirmary: BuildingDef,
        workshop: BuildingDef,
        storehouse: BuildingDef,
        cookhouse: BuildingDef,
        yard: BuildingDef,
        coalshed: BuildingDef,
        wagon: BuildingDef,
        hall: BuildingDef,
        barracks: BuildingDef,
        herohall: BuildingDef,
        palisade: BuildingDef,
        medtent: BuildingDef,
        petlodge: BuildingDef,
        outpost: BuildingDef,
      }),
      plots: z.array(z.unknown()),
      rules: z.record(z.string(), z.string()),
    }),
    research: z.object({
      axes: ResearchDef,
      pack: ResearchDef,
      saws: ResearchDef,
      pipes: ResearchDef,
      alloy: ResearchDef,
      medic: ResearchDef,
      arrows: ResearchDef,
      torch: ResearchDef,
      hardy: ResearchDef,
    }),
    heroes: z.object({
      sera: HeroDef,
      kaia: HeroDef,
      bram: HeroDef,
      nika: HeroDef,
      lyra: HeroDef,
      oren: HeroDef,
      dax: HeroDef,
      kenji: HeroDef,
      solenne: HeroDef,
      torvin: HeroDef,
      zara: HeroDef,
      ivy: HeroDef,
      pip: HeroDef,
      hal: HeroDef,
      finn: HeroDef,
    }),
    heroRules: z.object({
      rarityPowerMult: z.object({ SSR: z.number(), SR: z.number(), R: z.number() }),
      starShardsNeeded: z.array(z.number()),
      levelUpTomes: z.string(),
      gacha: z.object({
        SSR: z.number(),
        SR: z.number(),
        R: z.number(),
        pity: z.number().int(),
        bannerShareOfSSR: z.number(),
        cost1: z.number(),
        cost10: z.number(),
        duplicate: z.string(),
      }),
    }),
    troops: z.object({
      types: z.object({ shield: TroopTypeDef, lance: TroopTypeDef, bow: TroopTypeDef }),
      beatenBy: z.object({ shield: TroopType, lance: TroopType, bow: TroopType }),
      tiers: z.array(TroopTier),
      rules: z.object({
        batch: z.string(),
        marchCap: z.string(),
        woundCap: z.string(),
        trainTime: z.string(),
        heal: z.string(),
        /** Promotion: how troops move up a tier (text; the numbers are in ARMY.troops.promote). */
        promote: z.string().optional(),
        starterTroops: z.object({ shield: z.number(), lance: z.number(), bow: z.number() }),
      }),
    }),
    battleModel: z.string(),
    world: z.object({
      size: z.object({ w: z.number(), h: z.number() }),
      beasts: z.object({
        wolf: z.object({ name: z.string(), w: Weights, tip: z.string() }),
        bear: z.object({ name: z.string(), w: Weights, tip: z.string() }),
        raider: z.object({ name: z.string(), w: Weights, tip: z.string() }),
      }),
      beastArmyPower: z.string(),
      beastRewards: z.string(),
      nodes: z.object({
        wood: z.object({ name: z.string(), ic: z.string(), amt: z.array(z.number()) }),
        coal: z.object({ name: z.string(), ic: z.string(), amt: z.array(z.number()) }),
        meat: z.object({ name: z.string(), ic: z.string(), amt: z.array(z.number()) }),
        alloy: z.object({ name: z.string(), ic: z.string(), amt: z.array(z.number()) }),
      }),
      gatherRate: z.string(),
      marchSpeed: z.string(),
      marchSlots: z.string(),
      rivals: z.string(),
      titan: z.string(),
      raids: z.string(),
      digs: z.string(),
      frontierSites: z.number().int(),
    }),
    chief: z.object({
      xpPerLevel: z.array(z.number()),
      xpSources: z.object({
        wood: z.number(),
        mined: z.number(),
        fed: z.number(),
        rescued: z.number(),
        kills: z.number(),
        research: z.number(),
        chests: z.number(),
        expWins: z.number(),
        arenaWins: z.number(),
      }),
      xpOther: z.string(),
      levelReward: z.string(),
      gear: z.record(GearSlot, z.object({ name: z.string(), stat: z.enum(['hp', 'atk', 'spd', 'def']) })),
      gearQuality: z.array(z.object({ n: z.string(), c: z.string() })),
      gearCostByLevel: z.array(z.object({ a: z.number(), c: z.number(), g: z.number() })),
      gearStat: z.string(),
    }),
    pets: z.object({ fox: PetDef, owl: PetDef, hound: PetDef }),
    petRules: z.string(),
    skins: z.object({
      frost: SkinDef,
      pine: SkinDef,
      aurora: SkinDef,
      ember: SkinDef,
      glacier: SkinDef,
      hunter: SkinDef,
      raven: SkinDef,
      blizzard: SkinDef,
      bastion: SkinDef,
      solstice: SkinDef,
      phoenix: SkinDef,
      winterking: SkinDef,
      stormcaller: SkinDef,
      frostempress: SkinDef,
      sunforge: SkinDef,
      shadowfang: SkinDef,
    }),
    achievements: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        desc: z.string(),
        tiers: z.tuple([z.number(), z.number(), z.number()]),
      }),
    ),
    achievementRewards: z.array(Reward),
    dailyTasks: z.array(z.object({ id: z.string(), n: z.string(), g: z.number(), p: z.number() })),
    dailyChests: z.array(z.object({ points: z.number(), reward: Reward })),
    weeklyChests: z.array(z.object({ points: z.number(), reward: Reward })),
    hallOfChiefs: z.object({
      themes: z.array(z.object({ name: z.string(), scoring: z.string() })),
      milestones: z.array(z.object({ points: z.number(), reward: Reward })),
    }),
    festivalShop: z.array(
      z.object({
        id: z.string(),
        n: z.string(),
        r: Reward.optional(),
        skin: z.string().optional(),
        c: z.number(),
        lim: z.number(),
      }),
    ),
    luckyWheel: z.array(z.object({ r: Reward, w: z.number(), c: z.string() })),
    survivors: z.object({
      names: z.array(z.string()),
      traits: z.object({
        Hardy: z.string(),
        Swift: z.string(),
        Strong: z.string(),
        Frugal: z.string(),
        Cheerful: z.string(),
      }),
      hope: z.string(),
      eating: z.string(),
      sickness: z.string(),
    }),
    laws: z.array(
      z.object({
        id: z.string(),
        n: z.string(),
        d: z.string(),
        hope: z.number(),
        x: z.string().optional(),
        ic: z.string(),
      }),
    ),
    lawRules: z.string(),
    artifacts: z.object({ light: ArtifactSet, mine: ArtifactSet, fauna: ArtifactSet, star: ArtifactSet }),
    artifactSources: z.object({
      story: z.string(),
      fishing: z.string(),
      digging: z.string(),
      beasts: z.string(),
    }),
    story: z.array(StoryChapter),
    fishing: z.object({
      fish: z.array(Fish),
      rarityColors: z.record(z.string(), z.string()),
      rules: z.string(),
    }),
    afkCamp: z.object({
      maxHours: z.number(),
      perHourPerStage: z.object({
        wood: z.number(),
        coal: z.number(),
        meat: z.number(),
        tomes: z.number(),
        alloy: z.number(),
      }),
    }),
    expedition: z.object({ enemyPower: z.string() }),
    alliance: z.object({
      tech: z.array(z.object({ id: z.string(), n: z.string(), d: z.string(), max: z.number() })),
      techNeed: z.string(),
      shop: z.array(
        z.object({
          id: z.string(),
          n: z.string(),
          r: Reward.optional(),
          shield: z.number().optional(),
          c: z.number(),
        }),
      ),
      coins: z.string(),
    }),
    economy: z.object({
      dailySignIn: z.array(Reward),
      vipThresholds: z.array(z.number()),
      vipPerks: z.array(z.string()),
      offers: z.record(z.string(), Offer),
      firstTopUp: Reward,
      shopPacksIDR: z.record(z.string(), z.number()),
      passFree: z.array(Reward),
      passPremium: z.array(Reward),
      speedUpGemCost: z.string(),
    }),
    quests: z.array(
      z.object({
        n: z.number().int(),
        text: z.string(),
        target: z.number(),
        reward: Reward,
        hint: z.string().nullable(),
      }),
    ),
  })
  .strict();

export type GameData = z.infer<typeof GameDataSchema>;
export type BuildingKindOther = keyof GameData['buildings']['others'];
export type BuildingKind = 'furnace' | BuildingKindOther;
export type ResearchId = keyof GameData['research'];
export type HeroId = keyof GameData['heroes'];
export type HeroRarity = z.infer<typeof Rarity>;
export type TroopTypeId = z.infer<typeof TroopType>;
export type GearSlotId = z.infer<typeof GearSlot>;
export type PetId = keyof GameData['pets'];
export type SkinId = keyof GameData['skins'];
export type SkinRarity = GameData['skins'][SkinId]['rarity'];
export type ArtifactSetId = keyof GameData['artifacts'];
export type BeastKind = keyof GameData['world']['beasts'];
export type NodeKind = keyof GameData['world']['nodes'];
