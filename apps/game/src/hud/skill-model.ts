/**
 * When the three skill buttons are worth pressing, and what to tell the player about them.
 *
 * `skillHints` looks at the moment (enemies near the Chief, a blizzard, low HP, a hungry furnace,
 * something being built) and names the skills that would help now, each with a short reason. The
 * HUD lights those buttons up and shows the most urgent reason in a bubble. `skillInfo` is the
 * longer text for holding (or hovering) a button: what it does and when to use it.
 */
import { dataText, t } from '@thawline/content';
import type { SkillId } from '../sim/actions';

/** The moment, as far as the skills care. */
export interface SkillCtx {
  /** Off cooldown (and, for the hero skill, a hero picked). */
  ready: Record<SkillId, boolean>;
  hero: string | null;
  /** Enemies BLAST would reach (the Colossus counts when it is in reach). */
  near: number;
  /** Enemies around the Chief (a fight). */
  around: number;
  /** The Colossus close enough to fight. */
  colossus: boolean;
  storm: boolean;
  /** Seconds to the next blizzard (0 while one is on). */
  stormIn: number;
  overdrive: boolean;
  coal: number;
  fuel: number;
  fuelMax: number;
  /** Chief HP, 0..1. */
  hp: number;
  sick: number;
  /** A building or research in progress (the builder's speed-up helps). */
  building: boolean;
}

/** What each hero's special skill is for. */
export type UltUse = 'fight' | 'heal' | 'fuel' | 'rush';
export const ultUse = (hero: string | null): UltUse =>
  hero === 'lyra' ? 'heal' : hero === 'oren' ? 'fuel' : hero === 'dax' ? 'rush' : 'fight';

/** A blizzard this close (s) already counts: HEAT UP lasts 15 s. */
export const STORM_SOON_SEC = 8;
/** Enemies around the Chief that make a fight worth the hero skill. */
export const FIGHT_CROWD = 3;

/** The label on a skill button. */
export const skillName = (k: SkillId, hero: string | null): string =>
  k === 'flare'
    ? t('hud.skill.flare')
    : k === 'over'
      ? t('hud.skill.overdrive')
      : (hero && dataText.heroUlt(hero)) || t('hud.skill.hero');

/** Skills worth pressing now, with why. Most urgent first: BLAST, then the hero skill, then HEAT UP. */
export function skillHints(s: SkillCtx): { id: SkillId; why: string }[] {
  const out: { id: SkillId; why: string }[] = [];
  const hint = (id: SkillId, key: 'flare' | 'over' | UltUse) =>
    out.push({ id, why: t(`hud.skill.hint.${key}`, { name: skillName(id, s.hero) }) });
  if (s.ready.flare && s.near > 0) hint('flare', 'flare');
  if (s.ready.ult && s.hero) {
    const use = ultUse(s.hero);
    const worth =
      use === 'heal'
        ? s.hp < 0.5 || s.sick > 0
        : use === 'fuel'
          ? s.fuelMax > 0 && s.fuel / s.fuelMax < 0.3
          : use === 'rush'
            ? s.building
            : s.around >= FIGHT_CROWD || s.colossus;
    if (worth) hint('ult', use);
  }
  if (s.ready.over && !s.overdrive && s.coal + s.fuel > 0 && (s.storm || s.stormIn <= STORM_SOON_SEC))
    hint('over', 'over');
  return out;
}

/** The text for holding a skill button: its name, what it does, when to use it. */
export function skillInfo(
  k: SkillId,
  hero: string | null,
  /** The skill's cooldown now (upgrades shorten it), seconds. */
  cd: number,
): { title: string; what: string; when: string } {
  const title = skillName(k, hero);
  const again = t('hud.skill.info.ready', { n: Math.round(cd) });
  if (k === 'flare')
    return { title, what: `${t('hud.skill.info.flare')} ${again}`, when: t('hud.skill.when.flare') };
  if (k === 'over')
    return { title, what: `${t('hud.skill.info.over')} ${again}`, when: t('hud.skill.when.over') };
  if (!hero) return { title, what: t('hud.skill.info.locked'), when: '' };
  // the hero's description ends with "Ult — <name>: <what it does>"
  const desc = dataText.heroDesc(hero);
  const ult = desc.split('Ult — ')[1] ?? desc;
  return {
    title,
    what: `${ult} ${again}`,
    when: t(`hud.skill.when.${ultUse(hero)}`),
  };
}
