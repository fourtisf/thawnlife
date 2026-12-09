/**
 * Pure view-models for the army screens (Heroes, War Camp, Battle, Profile): what each card,
 * bar and button shows, derived from the shared army rules. No DOM, unit-tested headless.
 */
import { ARMY, GAME_DATA, dataText, t } from '@thawline/content';
import {
  GACHA_ODDS,
  HERO_IDS,
  afkLoot,
  afkRate,
  aggregate,
  bannerEndsAt,
  bannerHero,
  batchMax,
  counterBonus,
  counterOf,
  energyCap,
  expeditionPow,
  healCost,
  heroTroop,
  leadsTroops,
  stageBeasts,
  heroLvCap,
  heroPowerOf,
  isBossStage,
  leaderBonus,
  levelUpTomes,
  marchCap,
  mulberry32,
  outpostLootMul,
  ownsHero,
  promoteCost,
  promoteSeconds,
  TIER_COUNT,
  TIERS,
  ownedHeroes,
  recruitCost,
  stagePow,
  starUpShards,
  teamOf,
  tiersUnlocked,
  trainCost,
  trainSeconds,
  troopCount,
  typeCount,
  winChance,
  type ArmyData,
  type BeastKind,
  type HeroId,
  type HeroRarity,
  type PowerBreakdown,
  type Troops,
  type TroopType,
} from '@thawline/shared';
import type { Pacing } from '@thawline/content';
import { fmtDec } from './format';

// ------------------------------------------------------------------ heroes

export interface HeroCardView {
  id: HeroId;
  name: string;
  rar: HeroRarity;
  owned: boolean;
  stars: number;
  lvl: number;
  shards: number;
  leader: boolean;
}

export function heroCards(A: ArmyData): HeroCardView[] {
  return HERO_IDS.map((id) => {
    const h = A.heroes[id];
    const d = GAME_DATA.heroes[id];
    return {
      id,
      name: d.name,
      rar: d.rar,
      owned: ownsHero(A, id),
      stars: h?.stars ?? 0,
      lvl: h?.lvl ?? 1,
      shards: h?.shards ?? 0,
      leader: A.leader === id,
    };
  });
}

export interface HeroDetailView extends HeroCardView {
  role: string;
  desc: string;
  cap: number;
  pow: number;
  tomeCost: number;
  atCap: boolean;
  canLevel: boolean;
  /** Shards for the next star; null at max stars. */
  starNeed: number | null;
  canStar: boolean;
}

export function heroDetail(A: ArmyData, id: HeroId, tomes: number, hallLv = 0): HeroDetailView {
  const card = heroCards(A).find((h) => h.id === id)!;
  const cap = heroLvCap(card.stars);
  const tomeCost = levelUpTomes(card.lvl, hallLv);
  const atCap = card.lvl >= cap;
  const maxStars = card.stars >= ARMY.heroes.maxStars;
  const starNeed = maxStars ? null : starUpShards(card.stars);
  return {
    ...card,
    role: dataText.heroRole(id),
    desc: dataText.heroDesc(id),
    cap,
    pow: heroPowerOf(A, id),
    tomeCost,
    atCap,
    canLevel: card.owned && !atCap && tomes >= tomeCost,
    starNeed,
    canStar: card.owned && starNeed !== null && card.shards >= starNeed,
  };
}

/** The roster selection: the asked hero, else the leader, else the first hero (prototype `sera`). */
export const pickHero = (A: ArmyData, sel?: string | null): HeroId =>
  sel && sel in GAME_DATA.heroes ? (sel as HeroId) : (A.leader ?? HERO_IDS[0]!);

export interface BannerView {
  hero: HeroId;
  name: string;
  endsInSec: number;
  pity: number;
  pityMax: number;
}

export function bannerView(A: ArmyData, now: number, rotationSec: number): BannerView {
  const hero = bannerHero(now, rotationSec);
  return {
    hero,
    name: GAME_DATA.heroes[hero].name,
    endsInSec: Math.max(0, (bannerEndsAt(now, rotationSec) - now) / 1000),
    pity: A.pity,
    pityMax: GACHA_ODDS.pity,
  };
}

const pct = (v: number): string => `${fmtDec(Math.round(v * 1000) / 10)}%`;

/** The published odds, always visible under the recruit buttons. */
export function oddsText(gems: number): string {
  return t('army.heroes.odds', {
    ssr: pct(GACHA_ODDS.SSR),
    sr: pct(GACHA_ODDS.SR),
    r: pct(GACHA_ODDS.R),
    pity: GACHA_ODDS.pity,
    banner: pct(GACHA_ODDS.bannerShareOfSSR),
    gems,
  });
}

export const canRecruit = (gems: number, n: 1 | 10): boolean => gems >= recruitCost(n);

/**
 * Each hero's chance on one recruit at the published rates (before the pity guarantee and the
 * first-recruit gift): the banner hero takes `bannerShareOfSSR` of the SSR rate and the other SSR
 * heroes share the rest; SR and R heroes split their rate evenly (shared `rollHero`).
 */
export function heroOdds(banner: HeroId): Record<HeroId, number> {
  const pool = (rar: HeroRarity) => HERO_IDS.filter((id) => GAME_DATA.heroes[id].rar === rar);
  const out = {} as Record<HeroId, number>;
  const ssr = pool('SSR');
  const others = ssr.filter((id) => id !== banner);
  for (const id of ssr)
    out[id] =
      id === banner
        ? GACHA_ODDS.SSR * (others.length ? GACHA_ODDS.bannerShareOfSSR : 1)
        : (GACHA_ODDS.SSR * (1 - GACHA_ODDS.bannerShareOfSSR)) / others.length;
  for (const rar of ['SR', 'R'] as const) {
    const ids = pool(rar);
    for (const id of ids) out[id] = GACHA_ODDS[rar] / ids.length;
  }
  return out;
}

export interface OddsRow {
  rar: HeroRarity;
  /** The rarity's rate, "5%". */
  p: string;
  heroes: { id: HeroId; name: string; p: string; banner: boolean }[];
}

/** The rates table on the recruit page: each rarity with its heroes and their own chance. */
export function oddsRows(banner: HeroId): OddsRow[] {
  const odds = heroOdds(banner);
  return (['SSR', 'SR', 'R'] as const).map((rar) => ({
    rar,
    p: pct(GACHA_ODDS[rar]),
    heroes: HERO_IDS.filter((id) => GAME_DATA.heroes[id].rar === rar)
      .sort((a, b) => odds[b] - odds[a])
      .map((id) => ({ id, name: GAME_DATA.heroes[id].name, p: pct(odds[id]), banner: id === banner })),
  }));
}

/** "5%" for a chance of 0.05 (one decimal at most). */
export const oddsPct = (v: number): string => pct(v);

/** Recruits until the banner SSR is certain (the pity count resets on any SSR). */
export const pullsToBanner = (pity: number): number => Math.max(1, GACHA_ODDS.pity - pity);

/** How much cheaper ×10 is than ten ×1, in whole percent. */
export const tenPullSaving = (): number =>
  Math.max(0, Math.round((1 - recruitCost(10) / (10 * recruitCost(1))) * 100));

/** Something to do on the Heroes screen: a star up, a level up, or the free-feeling first recruit. */
export function heroDotOn(A: ArmyData, tomes: number, gems: number): boolean {
  if (!A.firstRecruit && canRecruit(gems, 1)) return true;
  return ownedHeroes(A).some((id) => {
    const v = heroDetail(A, id, tomes);
    return v.canStar;
  });
}

// ------------------------------------------------------------------ battle

/** The three team slots (prototype `teamHtml`). */
export function teamSlots(A: ArmyData): (HeroId | null)[] {
  const t0 = teamOf(A);
  return Array.from({ length: ARMY.heroes.teamSize }, (_, i) => t0[i] ?? null);
}

// ------------------------------------------------------------------ team picker

/** Tap a hero in the team picker: add it while there is room, take it out when it is in. */
export function togglePick(
  team: readonly HeroId[],
  id: HeroId,
  size: number = ARMY.heroes.teamSize,
): HeroId[] {
  if (team.includes(id)) return team.filter((x) => x !== id);
  return team.length < size ? [...team, id] : [...team];
}

/** The strongest team the roster can field (the picker's one-tap suggestion). */
export const strongestTeam = (A: ArmyData): HeroId[] =>
  ownedHeroes(A)
    .sort((a, b) => heroPowerOf(A, b) - heroPowerOf(A, a))
    .slice(0, ARMY.heroes.teamSize);

export interface PickCard {
  id: HeroId;
  name: string;
  role: string;
  rar: HeroRarity;
  stars: number;
  lvl: number;
  pow: number;
  /** The hero's place in the team being picked (1-based), 0 when not picked. */
  pick: number;
  /** The troops the hero leads on the battle stage, and their attack/health bonus as a leader. */
  troop: TroopType;
  bonus: { atk: number; hp: number };
}

/** Every owned hero to pick from, strongest first, with its place in `team`. */
export function pickCards(A: ArmyData, team: readonly HeroId[]): PickCard[] {
  return ownedHeroes(A)
    .map((id) => ({
      id,
      name: GAME_DATA.heroes[id].name,
      role: dataText.heroRole(id),
      rar: GAME_DATA.heroes[id].rar as HeroRarity,
      stars: A.heroes[id]?.stars ?? 0,
      lvl: A.heroes[id]?.lvl ?? 1,
      pow: heroPowerOf(A, id),
      pick: team.indexOf(id) + 1,
      troop: heroTroop(A, id),
      bonus: leadBonus(A, id),
    }))
    .sort((a, b) => b.pow - a.pow);
}

/** Tap a team slot: cycle it to the next owned hero not already in the team (prototype `wireSlots`). */
export function swapSlot(A: ArmyData, i: number): HeroId[] | null {
  const owned = ownedHeroes(A);
  if (!owned.length) return null;
  const team = teamOf(A).slice();
  const cur = team[i];
  const cand = owned.filter((h) => !team.includes(h) || h === cur);
  if (!cand.length) return null;
  const nx = cand[(cur ? cand.indexOf(cur) + 1 : 0) % cand.length]!;
  if (i < team.length) team[i] = nx;
  else team.push(nx);
  return [...new Set(team)];
}

export interface BattleView {
  stage: number;
  boss: boolean;
  energy: number;
  cap: number;
  team: HeroId[];
  teamPow: number;
  enemyPow: number;
  chance: number;
  canBattle: boolean;
  regenSec: number;
}

export function battleView(A: ArmyData, vip: number, pacing: Pacing): BattleView {
  const team = teamOf(A);
  const tp = expeditionPow(A, team, A.stage);
  const ep = stagePow(A.stage);
  return {
    stage: A.stage,
    boss: isBossStage(A.stage),
    energy: A.energy,
    cap: energyCap(vip),
    team,
    teamPow: tp,
    enemyPow: ep,
    chance: winChance(tp, ep),
    canBattle: team.length > 0 && A.energy >= 1,
    regenSec: pacing.energyRegenSec,
  };
}

/** Seconds until the next Stamina point (0 when Stamina is full or the clock has not started). */
export function staminaNextSec(A: ArmyData, cap: number, regenSec: number, now: number): number {
  if (A.energy >= cap || !A.energyAt) return 0;
  return Math.max(0, Math.ceil((A.energyAt + regenSec * 1000 - now) / 1000));
}

export interface StageRewards {
  /** EXP Tomes and Gems for a win at this stage. */
  t: number;
  g: number;
  /** Hero Shards (of a random hero) on a Boss Stage, else 0. */
  sh: number;
}

/** What a win at `stage` pays (the same numbers `expeditionBattle` gives). */
export function stageRewards(stage: number): StageRewards {
  const R = ARMY.expedition.reward;
  const boss = isBossStage(stage);
  return {
    t: R.tomesBase + stage * R.tomesPerStage,
    g: R.gems + (boss ? R.bossGems : 0),
    sh: boss ? R.bossShards : 0,
  };
}

/** The stage's beasts as "name ×count" groups, in order of first appearance. */
export { stageBeasts, type BeastKind };

// ------------------------------------------------------------------ trip lineup (the prep sheet)

/** The army with the troops picked on the prep sheet (not saved yet) laid over its lineup. */
export const withLineup = (A: ArmyData, troops: Partial<Record<HeroId, TroopType>>): ArmyData => ({
  ...A,
  lineup: { ...A.lineup, ...troops },
});

/** Soldiers of each type at home. */
export const troopsAtHome = (A: ArmyData): Record<TroopType, number> => ({
  shield: typeCount(A.troops, 'shield'),
  lance: typeCount(A.troops, 'lance'),
  bow: typeCount(A.troops, 'bow'),
});

export interface LineupSlot {
  id: HeroId;
  name: string;
  troop: TroopType;
  /** The player has soldiers of that type (else the squad cannot counter anything). */
  has: boolean;
  /** These troops counter one of the stage's beasts. */
  counter: boolean;
  /** Its damage, HP and the soldiers it leads into this fight. */
  nums: SquadNums;
  /** The squad as drawn on the prep sheet and the battle stage (`data-squad`). */
  scene: string;
}

/** One kind of beast on the stage: its packs of that kind together, shown as one enemy. */
export interface LineupBeast {
  kind: BeastKind;
  /** How many packs of it the stage sends. */
  n: number;
  /** The troops that beat it, and whether the lineup brings them. */
  weak: TroopType;
  covered: boolean;
  /** The damage, HP and beasts of all its packs together. */
  nums: SquadNums;
  scene: string;
}

export interface LineupView {
  stage: number;
  boss: boolean;
  beasts: LineupBeast[];
  slots: LineupSlot[];
  counts: Record<TroopType, number>;
  pow: number;
  foe: number;
  chance: number;
  /** Counter bonus in whole percent. */
  bonus: number;
}

/** The prep sheet: who fights, which troops each leads, and what that does against this stage. */
export function lineupView(
  A: ArmyData,
  team: readonly HeroId[],
  troops: Partial<Record<HeroId, TroopType>>,
  stage: number = A.stage,
): LineupView {
  const T = withLineup(A, troops);
  const counts = troopsAtHome(A);
  const beasts = stageBeasts(stage);
  const brought = new Set(team.filter((id) => leadsTroops(T, id)).map((id) => heroTroop(T, id)));
  const pow = team.length ? expeditionPow(T, team.slice(), stage) : 0;
  const foe = stagePow(stage);
  const heroPart = heroShares(T, team);
  const beastPart = beastShares(stage);
  const led = splitTroops(T, team);
  return {
    stage,
    boss: isBossStage(stage),
    beasts: [...new Set(beasts)].map((kind) => {
      const q = beastSquad(kind, stage);
      const at = beasts.flatMap((k, i) => (k === kind ? [i] : []));
      const share = at.reduce((sum, i) => sum + beastPart[i]!, 0);
      return {
        kind,
        n: at.length,
        weak: counterOf(kind),
        covered: brought.has(counterOf(kind)),
        nums: squadNums(foe * share, q.size * at.length),
        scene: squadKey('enemy', q),
      };
    }),
    slots: team.map((id, i) => {
      const troop = heroTroop(T, id);
      const has = counts[troop] > 0;
      const q = heroSquad(T, id);
      return {
        id,
        name: GAME_DATA.heroes[id].name,
        troop,
        has,
        counter: has && beasts.some((b) => counterOf(b) === troop),
        nums: squadNums(pow * heroPart[i]!, led[i]!),
        scene: squadKey('ally', has ? q : { ...q, size: 0 }),
      };
    }),
    counts,
    pow,
    foe,
    chance: team.length ? winChance(pow, foe) : 0,
    bonus: Math.round(counterBonus(T, team, stage) * 100),
  };
}

/**
 * The prep sheet's one-tap suggestion for the troops: for each beast of the stage, a hero leads
 * the troops that beat it (when there are any at home), a hero whose own troops they are first;
 * everyone else keeps their pick, or takes the biggest troop type if theirs has no soldiers.
 */
export function bestTroops(
  A: ArmyData,
  team: readonly HeroId[],
  stage: number,
): Partial<Record<HeroId, TroopType>> {
  const counts = troopsAtHome(A);
  const beasts = stageBeasts(stage);
  const need = [...new Set(beasts.map(counterOf))].sort(
    (a, b) =>
      beasts.filter((x) => counterOf(x) === b).length - beasts.filter((x) => counterOf(x) === a).length,
  );
  const out: Partial<Record<HeroId, TroopType>> = {};
  const free = team.slice();
  const take = (id: HeroId, k: TroopType) => {
    out[id] = k;
    free.splice(free.indexOf(id), 1);
  };
  // heroes whose own troops beat a beast lead them; the other beasts go to whoever is left
  const left: TroopType[] = [];
  for (const k of need) {
    if (counts[k] <= 0) continue;
    const id = free.find((h) => ARMY.lineup.natural[h] === k) ?? free.find((h) => heroTroop(A, h) === k);
    if (id) take(id, k);
    else left.push(k);
  }
  for (const k of left) if (free[0]) take(free[0], k);
  const biggest = (Object.keys(counts) as TroopType[]).sort((a, b) => counts[b] - counts[a])[0]!;
  for (const id of free) {
    const k = heroTroop(A, id);
    out[id] = counts[k] > 0 ? k : biggest;
  }
  return out;
}

// ------------------------------------------------------------------ battle numbers

/** A beast squad's weight in its stage's power: the titan hits hardest, then the wraith. */
const BEAST_WEIGHT: Readonly<Record<BeastKind, number>> = { wolf: 1, wraith: 1.25, titan: 2 };
/** A squad's damage (one hit) and HP per point of power; the battle's damage numbers use the same HP. */
export const SQUAD_ATK = 0.8;
export const SQUAD_HP = 4;

/** What a squad brings to a fight: power, damage per hit, HP and the soldiers (or pack) with it. */
export interface SquadNums {
  pow: number;
  atk: number;
  hp: number;
  troops: number;
}

export const squadNums = (pow: number, troops: number): SquadNums => ({
  pow: Math.round(pow),
  atk: Math.max(1, Math.round(pow * SQUAD_ATK)),
  hp: Math.max(10, Math.round(pow * SQUAD_HP)),
  troops: Math.max(0, Math.round(troops)),
});

/** Shares of a side's power, one per squad (even shares when every weight is 0). */
const shares = (w: readonly number[]): number[] => {
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => (sum > 0 ? x / sum : 1 / Math.max(1, w.length)));
};

/** Each beast squad's share of its stage's power. */
export const beastShares = (stage: number): number[] =>
  shares(stageBeasts(stage).map((b) => BEAST_WEIGHT[b]));

/** Each hero's share of the team's power. */
export const heroShares = (A: ArmyData, team: readonly HeroId[]): number[] =>
  shares(team.map((id) => heroPowerOf(A, id)));

/**
 * The soldiers each hero leads in: every soldier at home of their troop type, shared out evenly
 * when two heroes lead the same type (0 when the player has none of it).
 */
export function splitTroops(A: ArmyData, team: readonly HeroId[]): number[] {
  const counts = troopsAtHome(A);
  const types = team.map((id) => heroTroop(A, id));
  return types.map((k, i) => {
    const same = types.filter((x) => x === k).length;
    const nth = types.slice(0, i).filter((x) => x === k).length;
    const n = counts[k];
    return Math.floor(n / same) + (nth < n % same ? 1 : 0);
  });
}

// ------------------------------------------------------------------ the battle stage's armies

/** Who leads a squad on the battle stage. */
export type Fighter = { kind: 'hero'; id: string } | { kind: 'beast'; beast: string };
/** The troops behind a leader: the three troop types, or a beast's pack. */
export type TroopKind = TroopType | 'wolf' | 'wisp' | 'golem';
/** One squad on the battle stage: a leader, the troops behind them, their tier and head count. */
export interface SquadSpec {
  lead: Fighter;
  troop: TroopKind;
  /** Troop tier 0 (Recruit) … 3 (Champion): their armour. */
  tier: number;
  /** Soldiers drawn behind the leader. */
  size: number;
}

/** Soldiers drawn behind a leader: more troops at home, a bigger squad (3–7). */
export const squadSize = (troops: number): number =>
  Math.max(3, Math.min(7, Math.round(Math.sqrt(Math.max(0, troops)) / 1.5)));

/** The best tier of `k` the player has (0 with none). */
export function troopTier(A: ArmyData, k: TroopType): number {
  let tier = 0;
  A.troops[k].forEach((n, i) => {
    if (n > 0) tier = i;
  });
  return tier;
}

/** A player's hero with the troops of their type: the best tier owned, sized by the count. */
export function heroSquad(A: ArmyData, id: HeroId): SquadSpec {
  const k = heroTroop(A, id);
  return {
    lead: { kind: 'hero', id },
    troop: k,
    tier: troopTier(A, k),
    size: squadSize(typeCount(A.troops, k)),
  };
}

const PACK: Readonly<Record<BeastKind, TroopKind>> = { wolf: 'wolf', wraith: 'wisp', titan: 'golem' };

/** A beast with its pack, bigger on later stages (3–6). */
export const beastSquad = (b: BeastKind, stage: number): SquadSpec => ({
  lead: { kind: 'beast', beast: b },
  troop: PACK[b],
  tier: 0,
  size: Math.min(6, 3 + Math.floor((Math.max(1, stage) - 1) / 4)),
});

/**
 * A squad for the prep sheet's animated scenes (`data-squad`): side, leader (a hero id or a beast),
 * troops, tier and soldiers drawn ("ally|bram|shield|1|5", "enemy|wolf|wolf|0|3").
 */
export const squadKey = (side: 'ally' | 'enemy', q: SquadSpec): string =>
  [side, q.lead.kind === 'hero' ? q.lead.id : q.lead.beast, q.troop, q.tier, Math.min(5, q.size)].join('|');

/** An arena rival's hero with troops of their type, armoured by the hero's level. */
export const rivalSquad = (id: HeroId, lvl: number): SquadSpec => ({
  lead: { kind: 'hero', id },
  troop: ARMY.lineup.natural[id] ?? 'shield',
  tier: Math.max(0, Math.min(3, Math.floor(lvl / 10))),
  size: 5,
});

export interface BattleHit {
  side: 'ally' | 'enemy';
  idx: number;
  hp: number;
}

export const BATTLE_TICKS = 22;
export const BATTLE_TICK_MS = 120;

/**
 * The battle animation (prototype `runBattle` ticks), replayed from the result's `anim` seed so
 * it is the same on every device. Purely visual: the outcome was decided by the rules.
 * Returns one hit per tick (or null when the side has no one left) and the final HP per side.
 */
export function battleScript(
  anim: number,
  win: boolean,
  allies: number,
  enemies: number,
): { hits: (BattleHit | null)[]; hp: { ally: number[]; enemy: number[] } } {
  const rng = mulberry32(anim >>> 0);
  const rand = (a: number, b: number) => a + rng() * (b - a);
  const hp = { ally: Array<number>(allies).fill(100), enemy: Array<number>(enemies).fill(100) };
  const loser = win ? 'enemy' : 'ally';
  const winner = win ? 'ally' : 'enemy';
  const hits: (BattleHit | null)[] = [];
  for (let tick = 1; tick <= BATTLE_TICKS; tick++) {
    const side = tick > BATTLE_TICKS - 6 ? loser : rng() < 0.62 ? loser : winner;
    const arr = hp[side];
    const alive = arr.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
    if (!alive.length) {
      hits.push(null);
      continue;
    }
    const idx = alive[Math.floor(rng() * alive.length)]!;
    const dmg = side === winner ? rand(6, 14) : rand(14, 30);
    arr[idx] = Math.max(side === winner ? 12 : 0, arr[idx]! - dmg);
    hits.push({ side, idx, hp: arr[idx]! });
  }
  hp[loser].fill(0);
  return { hits, hp };
}

export type AfkKey = 'w' | 'c' | 'm' | 't' | 'a';

/** The Idle Rewards rows, most valuable first, with their icon. */
export const AFK_ROWS: readonly { k: AfkKey; ic: string }[] = [
  { k: 't', ic: 'tome' },
  { k: 'a', ic: 'alloy' },
  { k: 'w', ic: 'wood' },
  { k: 'c', ic: 'coal' },
  { k: 'm', ic: 'meat' },
];

export interface AfkView {
  loot: Partial<Record<AfkKey, number>>;
  /** What each reward earns per hour at this stage (Scout Outpost bonus included). */
  rate: Record<AfkKey, number>;
  /** The Scout Outpost's bonus, in percent (0 without one). */
  bonus: number;
  hours: number;
  pct: number;
  full: boolean;
  any: boolean;
}

export function afkView(A: ArmyData, now: number, maxHours: number, outpostLv = 0): AfkView {
  const { loot, hours } = afkLoot(A.stage, A.afkAt, now, maxHours, outpostLv);
  const mul = outpostLootMul(outpostLv);
  const base = afkRate(A.stage);
  const rate = Object.fromEntries(AFK_ROWS.map(({ k }) => [k, base[k] * mul])) as Record<AfkKey, number>;
  return {
    loot,
    rate,
    bonus: Math.round((mul - 1) * 100),
    hours,
    pct: Math.min(100, (hours / maxHours) * 100),
    full: hours >= maxHours,
    any: Object.keys(loot).length > 0,
  };
}

/** Prototype: the Battle button lights up after half an hour of AFK loot. */
export const batDotOn = (A: ArmyData, now: number, maxHours: number): boolean =>
  afkLoot(A.stage, A.afkAt, now, maxHours).hours >= 0.5;

// ------------------------------------------------------------------ war camp

export interface TrainView {
  tier: number;
  unlocked: number;
  max: number;
  n: number;
  cost: { w: number; c: number; m: number };
  seconds: number;
}

/** The training box for a chosen tier and amount (clamped to what the camp allows). */
export function trainView(
  campLv: number,
  drills: boolean,
  pacing: Pacing,
  tier: number | null,
  n: number | null,
  yardLv = 0,
): TrainView {
  const unlocked = tiersUnlocked(campLv);
  const t0 = Math.max(0, Math.min(tier ?? unlocked - 1, unlocked - 1));
  const max = batchMax(campLv);
  const amount = Math.max(1, Math.min(n ?? max, max));
  return {
    tier: t0,
    unlocked,
    max,
    n: amount,
    cost: trainCost(t0, amount),
    seconds: trainSeconds(t0, amount, campLv, drills, pacing.troopTrainSecondsEach, yardLv),
  };
}

/** One step of the promotion picker: troops of a type moving from tier `from` to `from + 1`. */
export interface PromoteStep {
  from: number;
  /** Troops of the type in tier `from`. */
  own: number;
  /** The camp level that unlocks tier `from + 1` (null: unlocked). */
  needCamp: number | null;
}

export interface PromoteView {
  /** Every step up the tiers, for the picker. */
  steps: PromoteStep[];
  /** The chosen step (null: nothing can be promoted now; `why` says why). */
  from: number | null;
  why: 'none' | 'top' | 'max' | null;
  /** War Camp level that unlocks the next tier, for `why: 'top'`. */
  nextCamp: number;
  max: number;
  n: number;
  cost: { w: number; c: number; m: number };
  seconds: number;
  /** What each promoted troop gains. */
  gain: { atk: number; hp: number };
}

/**
 * The promotion box for troops of type `k`: from the chosen tier (or the lowest that has troops
 * and an unlocked tier above it), up to a batch or the troops there are.
 */
export function promoteView(
  troops: Troops,
  k: TroopType,
  campLv: number,
  drills: boolean,
  pacing: Pacing,
  from: number | null,
  n: number | null,
  yardLv = 0,
): PromoteView {
  const unlocked = tiersUnlocked(campLv);
  const steps: PromoteStep[] = [];
  for (let t = 0; t + 1 < TIER_COUNT; t++)
    steps.push({
      from: t,
      own: troops[k][t] ?? 0,
      needCamp: t + 1 < unlocked ? null : TIERS[t + 1]!.unlockCampLvl,
    });
  const ok = (s: PromoteStep): boolean => s.own > 0 && s.needCamp === null;
  const pick = steps.find((s) => s.from === from && ok(s)) ?? steps.find(ok) ?? null;
  const has = steps.some((s) => s.own > 0);
  const nextCamp = TIERS[unlocked]?.unlockCampLvl ?? 0;
  const atTop = (troops[k][TIER_COUNT - 1] ?? 0) > 0;
  const why = pick ? null : has ? 'top' : atTop ? 'max' : 'none';
  const f = pick?.from ?? 0;
  const max = pick ? Math.min(batchMax(campLv), pick.own) : 0;
  const amount = pick ? Math.max(1, Math.min(n ?? max, max)) : 0;
  return {
    steps,
    from: pick ? f : null,
    why,
    nextCamp,
    max,
    n: amount,
    cost: pick ? promoteCost(f, amount) : { w: 0, c: 0, m: 0 },
    seconds: pick ? promoteSeconds(f, amount, campLv, drills, pacing.troopTrainSecondsEach, yardLv) : 0,
    gain: pick
      ? { atk: TIERS[f + 1]!.atk - TIERS[f]!.atk, hp: TIERS[f + 1]!.hp - TIERS[f]!.hp }
      : { atk: 0, hp: 0 },
  };
}

/**
 * The War Camp's capacities: troops it holds now, how many fit in one army (one march), how many
 * train in one batch, and what each camp level and Chief level adds.
 */
export interface CampCaps {
  inCamp: number;
  army: number;
  batch: number;
  armyPerCamp: number;
  armyPerChief: number;
  batchPerCamp: number;
}

export function campCaps(A: ArmyData, campLv: number, barracksLv = 0): CampCaps {
  const R = ARMY.troops;
  return {
    inCamp: troopCount(A.troops),
    army: marchCap(campLv, A.chiefLv, barracksLv),
    batch: batchMax(campLv),
    armyPerCamp: R.marchCap.perCamp,
    armyPerChief: R.marchCap.perChief,
    batchPerCamp: R.batch.perCamp,
  };
}

/** Total attack and health of the troops of each type (every tier added up). */
export function typeTotals(tr: Troops): Record<TroopType, { n: number; atk: number; hp: number }> {
  const g = aggregate(tr);
  const o = {} as Record<TroopType, { n: number; atk: number; hp: number }>;
  for (const k of Object.keys(g) as TroopType[]) o[k] = { n: typeCount(tr, k), atk: g[k].a, hp: g[k].h };
  return o;
}

/** A hero leading troops: their attack and health bonus, in whole percent. */
export function leadBonus(A: ArmyData, id: HeroId): { atk: number; hp: number } {
  const h = A.heroes[id];
  if (!h || h.stars <= 0) return { atk: 0, hp: 0 };
  const b = leaderBonus(id, h.lvl, h.stars);
  return { atk: Math.round(b.atk * 100), hp: Math.round(b.hp * 100) };
}

export const healView = (A: ArmyData, medtentLv = 0) => healCost(A.wounded, medtentLv);

export const troopName = (k: TroopType): string => dataText.troopName(k);
export const tierName = (t0: number): string => dataText.troopTier(t0);

// ------------------------------------------------------------------ profile

export type PowerPart = 'buildings' | 'troops' | 'heroes' | 'gear' | 'pets' | 'chief' | 'land';
export const POWER_PARTS: readonly PowerPart[] = [
  'buildings',
  'troops',
  'heroes',
  'gear',
  'pets',
  'chief',
  'land',
];

/** Profile power bars: each part's value and its share of the total (percent). */
export function powerParts(b: PowerBreakdown): { key: PowerPart; v: number; pct: number }[] {
  return POWER_PARTS.map((key) => ({
    key,
    v: b[key],
    pct: Math.min(100, (b[key] / Math.max(1, b.total)) * 100),
  }));
}
