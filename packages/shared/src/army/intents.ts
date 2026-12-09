/**
 * Army intents: the deterministic actions a client sends (one route each) and the dispatcher the
 * server and local mode both run. Recruiting and expedition battles use RNG and have their own
 * routes (`/heroes/recruit`, `/expedition/battle`).
 */
import { buyBoost, useBoost } from './boosts';
import type { BoostId, GearSlotId, HeroId, HeroSkinId, PetId, SkinId, TroopType } from './rules';
import {
  adoptPet,
  buyHeroSkin,
  buySkin,
  collectAfk,
  feedPet,
  levelUpHero,
  setLeader,
  setTeam,
  starUpHero,
  startHeal,
  startPromote,
  startTrain,
  upgradeGear,
  usePetSkill,
  wearHeroSkin,
  wearSkin,
  type ArmyCtx,
  type ArmyData,
  type Wallet,
} from './state';

export type ArmyIntent =
  | { t: 'heroes.levelup'; id: HeroId }
  | { t: 'heroes.starup'; id: HeroId }
  | { t: 'heroes.leader'; id: HeroId }
  | { t: 'heroes.team'; ids: HeroId[]; troops?: Partial<Record<HeroId, TroopType>> }
  | { t: 'troops.train'; k: TroopType; tier: number; n: number }
  /** Move `n` troops of `k` from `tier` up to the next tier. */
  | { t: 'troops.promote'; k: TroopType; tier: number; n: number }
  | { t: 'troops.heal' }
  | { t: 'afk.collect' }
  | { t: 'gear.upgrade'; slot: GearSlotId }
  | { t: 'pets.feed'; id: PetId }
  | { t: 'pets.adopt'; id: PetId }
  | { t: 'pets.skill'; id: PetId }
  | { t: 'skins.buy'; id: SkinId }
  | { t: 'skins.wear'; id: SkinId }
  /** Hero outfits (M10): buy one with gems; put one on (`null` = the hero's own clothes). */
  | { t: 'heroskins.buy'; id: HeroSkinId }
  | { t: 'heroskins.wear'; hero: HeroId; id: HeroSkinId | null }
  | { t: 'boosts.buy'; id: BoostId; n: number }
  | { t: 'boosts.use'; id: BoostId };

export type ArmyIntentType = ArmyIntent['t'];

export const ARMY_INTENT_TYPES: readonly ArmyIntentType[] = [
  'heroes.levelup',
  'heroes.starup',
  'heroes.leader',
  'heroes.team',
  'troops.train',
  'troops.promote',
  'troops.heal',
  'afk.collect',
  'gear.upgrade',
  'pets.feed',
  'pets.adopt',
  'pets.skill',
  'skins.buy',
  'skins.wear',
  'heroskins.buy',
  'heroskins.wear',
  'boosts.buy',
  'boosts.use',
];

/** `heroes.levelup` → `/heroes/levelup`. */
export const armyIntentPath = (t: ArmyIntentType): string => '/' + t.replace('.', '/');

/** The JSON body for an intent (everything but `t`). */
export function armyIntentBody(i: ArmyIntent): Record<string, unknown> {
  const { t: _t, ...body } = i;
  return body;
}

/** Intents that spend gems or premium items; the client sends an Idempotency-Key with them. */
export const ARMY_IDEMPOTENT: ReadonlySet<ArmyIntentType> = new Set([
  'gear.upgrade',
  'pets.adopt',
  'pets.skill',
  'skins.buy',
  'heroskins.buy',
  'afk.collect',
  'boosts.buy',
  'boosts.use',
]);

/** Apply one intent. Throws `ArmyError` when it is not allowed. */
export function applyArmyIntent(ctx: ArmyCtx, A: ArmyData, W: Wallet, i: ArmyIntent): unknown {
  switch (i.t) {
    case 'heroes.levelup':
      return levelUpHero(A, W, i.id, ctx.herohallLv);
    case 'heroes.starup':
      return starUpHero(A, i.id);
    case 'heroes.leader':
      setLeader(A, i.id);
      return { leader: i.id };
    case 'heroes.team':
      setTeam(A, i.ids, i.troops);
      return { team: A.team, lineup: A.lineup };
    case 'troops.train':
      return startTrain(ctx, A, W, i.k, i.tier, i.n);
    case 'troops.promote':
      return startPromote(ctx, A, W, i.k, i.tier, i.n);
    case 'troops.heal':
      return startHeal(ctx, A, W);
    case 'afk.collect':
      return collectAfk(ctx, A, W);
    case 'gear.upgrade':
      return { slot: i.slot, lvl: upgradeGear(A, W, i.slot) };
    case 'pets.feed':
      return { id: i.id, lv: feedPet(A, W, i.id) };
    case 'pets.adopt':
      adoptPet(A, W, i.id);
      return { id: i.id };
    case 'pets.skill':
      return usePetSkill(ctx, A, W, i.id);
    case 'skins.buy':
      buySkin(A, W, i.id);
      return { id: i.id };
    case 'skins.wear':
      wearSkin(A, i.id);
      return { id: i.id };
    case 'heroskins.buy':
      buyHeroSkin(A, W, i.id);
      return { id: i.id };
    case 'heroskins.wear':
      wearHeroSkin(A, i.hero, i.id);
      return { hero: i.hero, id: i.id };
    case 'boosts.buy':
      return { id: i.id, held: buyBoost(A, W, i.id, i.n) };
    case 'boosts.use':
      return useBoost(A, i.id, ctx.now);
  }
}
