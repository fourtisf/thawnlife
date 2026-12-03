/**
 * Quest helpers for M1. Some quests measure systems that ship in later milestones (alliance,
 * expedition, Colossus, gear, fishing, story, hero stars); `questAvailable` is false for those and
 * the HUD offers a Skip button that moves on without granting the reward.
 */
import { GAME_DATA } from '@thawline/content';
import { questAvailable, type City } from './city';
import { advanceQuest } from './systems';

/** Whether the current quest can be skipped (its system is not in this build). */
export function canSkipQuest(c: City): boolean {
  return !!GAME_DATA.quests[c.quest] && !c.qDone && !questAvailable(c.quest, !c.serverAuth);
}

/** Skip the current quest without reward. Returns false if it is playable or already done. */
export function skipQuest(c: City): boolean {
  if (!canSkipQuest(c)) return false;
  c.onAction?.({ t: 'questSkip', idx: c.quest });
  advanceQuest(c);
  return true;
}
