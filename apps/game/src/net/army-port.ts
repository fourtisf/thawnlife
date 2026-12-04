/**
 * The army's way to the source of truth. Screens call the port; it applies the shared army rules
 * (`@thawline/shared` army module) locally and, online, sends the matching intent.
 *
 * - Deterministic intents (level up, train, gear…) apply at once (optimistic) and are queued for
 *   the server with the rest of the session's intents. A server rejection rolls back by resync.
 * - Recruits and expedition battles use RNG: local play rolls with a seeded local RNG, online play
 *   waits for the server's roll.
 * - Queue speed-ups go through the city's `speedup` action (`/build/speedup` with slot
 *   `train` | `heal` online).
 */
import { en, t as tr, type I18nKey } from '@thawline/content';
import {
  ARMY_IDEMPOTENT,
  ArmyError,
  applyArmyIntent,
  armyIntentBody,
  armyIntentPath,
  expeditionBattle,
  mulberry32,
  recruit,
  tailwind,
  type ArmyIntent,
  type ExpeditionResult,
  type PetSkillResult,
  type RecruitResult,
  type Rng,
} from '@thawline/shared';
import {
  announceLevelUps,
  armyCtx,
  cityWallet,
  speedUpQueue,
  type QueueSlot,
  type QueueSpeedKind,
} from '../sim/army';
import type { City } from '../sim/city';
import { newIdempotencyKey } from './api';
import type { ServerSession } from './session';

export interface ArmyPort {
  /** Online ports wait for the server on recruits and battles. */
  readonly online: boolean;
  recruit(n: 1 | 10): Promise<RecruitResult>;
  battle(): Promise<ExpeditionResult>;
  /** Apply a deterministic intent now. Returns the action's result, or null (with a toast) when refused. */
  act<R = unknown>(i: ArmyIntent): R | null;
  speedup(slot: QueueSlot, kind: QueueSpeedKind): boolean;
  /** Rename the Chief (2–16 letters, digits, spaces, `_ . -`). False (with a toast) when invalid. */
  rename(name: string): boolean;
}

/** The server's name rule (`POST /account/name`). */
export const validChiefName = (name: string): boolean => /^[\p{L}\p{N} _.-]{2,16}$/u.test(name);

/** Toast text for a rule or server error code. */
export function armyErrorText(code: string): string {
  const key = 'net.error.' + code;
  return tr(key in en ? (key as I18nKey) : 'net.error.generic');
}

/**
 * Frost Owl's Tailwind brings every march on the road home now (M4). The shared pet rule leaves the
 * count at 0; the world part runs here (the server does the same on its side).
 */
function owlTailwind(c: City, i: ArmyIntent, r: unknown): void {
  if (i.t !== 'pets.skill' || i.id !== 'owl' || !r) return;
  (r as PetSkillResult).tailwind = tailwind(c.world, c.now());
}

function refused(c: City, e: unknown): null {
  if (e instanceof ArmyError) {
    c.fx.toast(armyErrorText(e.code), 'bad');
    if (e.code === 'not_enough_gems') c.onOffer?.('not_enough_gems');
    return null;
  }
  throw e;
}

/** Single-player: the shared actions run on the city's own army and wallet. */
export class LocalArmyPort implements ArmyPort {
  readonly online = false;
  private readonly rng: Rng;

  constructor(
    private readonly c: City,
    private readonly persist: () => void = () => undefined,
    rng?: Rng,
  ) {
    this.rng = rng ?? mulberry32((c.seed ^ Date.now()) >>> 0);
  }

  recruit(n: 1 | 10): Promise<RecruitResult> {
    return this.roll(() => recruit(armyCtx(this.c), this.c.army, cityWallet(this.c), n, this.rng));
  }

  battle(): Promise<ExpeditionResult> {
    return this.roll(() => {
      const r = expeditionBattle(armyCtx(this.c), this.c.army, cityWallet(this.c), this.rng);
      announceLevelUps(this.c, r.levelUps);
      return r;
    });
  }

  act<R = unknown>(i: ArmyIntent): R | null {
    try {
      const r = applyArmyIntent(armyCtx(this.c), this.c.army, cityWallet(this.c), i) as R;
      owlTailwind(this.c, i, r);
      this.c.invalidateHeat();
      this.persist();
      return r;
    } catch (e) {
      return refused(this.c, e);
    }
  }

  speedup(slot: QueueSlot, kind: QueueSpeedKind): boolean {
    return speedUpQueue(this.c, slot, kind);
  }

  rename(name: string): boolean {
    if (!validChiefName(name)) return refused(this.c, new ArmyError('bad_name')) ?? false;
    this.c.chiefName = name;
    this.persist();
    return true;
  }

  private roll<R>(run: () => R): Promise<R> {
    try {
      const r = run();
      this.persist();
      return Promise.resolve(r);
    } catch (e) {
      if (e instanceof ArmyError) refused(this.c, e);
      return Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
  }
}

/** Online: optimistic deterministic intents through the session queue; RNG actions wait for the server. */
export class ServerArmyPort implements ArmyPort {
  readonly online = true;

  constructor(
    private readonly s: ServerSession,
    private readonly c: City,
  ) {}

  recruit(n: 1 | 10): Promise<RecruitResult> {
    return this.s.request<RecruitResult>('/heroes/recruit', { n }, newIdempotencyKey('recruit'));
  }

  battle(): Promise<ExpeditionResult> {
    return this.s.request<ExpeditionResult>('/expedition/battle', {}, newIdempotencyKey('battle'));
  }

  act<R = unknown>(i: ArmyIntent): R | null {
    let r: R;
    try {
      r = applyArmyIntent(armyCtx(this.c), this.c.army, cityWallet(this.c), i) as R;
    } catch (e) {
      return refused(this.c, e);
    }
    owlTailwind(this.c, i, r);
    this.c.invalidateHeat();
    const key = ARMY_IDEMPOTENT.has(i.t) ? newIdempotencyKey(i.t) : undefined;
    this.s.intent(armyIntentPath(i.t), armyIntentBody(i), key);
    return r;
  }

  speedup(slot: QueueSlot, kind: QueueSpeedKind): boolean {
    return speedUpQueue(this.c, slot, kind);
  }

  rename(name: string): boolean {
    if (!validChiefName(name)) return refused(this.c, new ArmyError('bad_name')) ?? false;
    this.c.chiefName = name;
    this.s.intent('/account/name', { name });
    return true;
  }
}
