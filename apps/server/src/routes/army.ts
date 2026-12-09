/**
 * M3 routes: recruiting and expedition battles (server RNG, seed logged, Idempotency-Key required)
 * and one route per deterministic army intent (`heroes.levelup` → `POST /heroes/levelup`, …).
 * Every rule lives in the shared army module; this file only validates input, picks the RNG and
 * writes audit rows.
 */
import { randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ARMY } from '@thawline/content';
import {
  applyArmyIntent,
  armyIntentPath,
  ARMY_IDEMPOTENT,
  ARMY_INTENT_TYPES,
  BOOST_IDS,
  expeditionBattle,
  GEAR_SLOTS,
  HERO_IDS,
  HERO_SKIN_IDS,
  PET_IDS,
  recruit,
  rngFor,
  SKIN_IDS,
  tailwind,
  TIER_COUNT,
  TROOP_TYPES,
  type ArmyIntent,
  type ArmyIntentType,
  type ExpeditionResultBody,
  type PetSkillResult,
  type RecruitResultBody,
} from '@thawline/shared';
import type { AppContext } from '../context';
import { badRequest } from '../errors';
import { addStat2, armyCtx, auditSince, pushLevelUps, snapWallet, wallet } from '../game/army';
import { settleMarches } from '../game/worldplay';
import { cityIntent, idempotent } from './helpers';

const enumOf = <T extends string>(xs: readonly T[]) => z.enum(xs as unknown as [T, ...T[]]);
const Hero = enumOf(HERO_IDS);
const Pet = enumOf(PET_IDS);
const Skin = enumOf(SKIN_IDS);
const HeroSkin = enumOf(HERO_SKIN_IDS);
const Empty = z.object({});
/** A troop tier index (0 = Recruit). */
const Tier = z.number().int().min(0);

/** Request bodies (the intent without `t`). Unknown keys are dropped. */
const BODIES: Record<ArmyIntentType, z.ZodTypeAny> = {
  'heroes.levelup': z.object({ id: Hero }),
  'heroes.starup': z.object({ id: Hero }),
  'heroes.leader': z.object({ id: Hero }),
  'heroes.team': z.object({
    ids: z.array(Hero).max(3),
    /** The troops each hero leads into trip battles (optional; kept per hero). */
    troops: z.record(Hero, enumOf(TROOP_TYPES)).optional(),
  }),
  'troops.train': z.object({
    k: enumOf(TROOP_TYPES),
    tier: Tier.max(TIER_COUNT - 1),
    n: z.number().int().min(1).max(100_000),
  }),
  'troops.promote': z.object({
    k: enumOf(TROOP_TYPES),
    /** The tier to promote from: the top tier has none above it. */
    tier: Tier.max(TIER_COUNT - 2),
    n: z.number().int().min(1).max(100_000),
  }),
  'troops.heal': Empty,
  'afk.collect': Empty,
  'gear.upgrade': z.object({ slot: enumOf(GEAR_SLOTS) }),
  'pets.feed': z.object({ id: Pet }),
  'pets.adopt': z.object({ id: Pet }),
  'pets.skill': z.object({ id: Pet }),
  'skins.buy': z.object({ id: Skin }),
  'skins.wear': z.object({ id: Skin }),
  'heroskins.buy': z.object({ id: HeroSkin }),
  'heroskins.wear': z.object({ hero: Hero, id: HeroSkin.nullable() }),
  'boosts.buy': z.object({ id: enumOf(BOOST_IDS), n: z.number().int().min(1).max(ARMY.boosts.maxBuy) }),
  'boosts.use': z.object({ id: enumOf(BOOST_IDS) }),
};

/** Seeded draws must be replayable from the audit log, and a retry must not draw again. */
function requireKey(req: FastifyRequest): void {
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || !key) throw badRequest('idempotency_required');
}

const newSeed = (): number => randomInt(1, 2 ** 31 - 1);

const refOf = (i: ArmyIntent): string | undefined =>
  'id' in i ? String(i.id) : 'slot' in i ? i.slot : 'k' in i ? `${i.k}:${i.tier}x${i.n}` : undefined;

export async function armyRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.post('/heroes/recruit', async (req) => {
    const { n } = z.object({ n: z.union([z.literal(1), z.literal(10)]) }).parse(req.body ?? {});
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'heroes/recruit', (): RecruitResultBody => {
        const seed = newSeed();
        const before = snapWallet(a);
        const r = recruit(armyCtx(a, now), a.army, wallet(a), n, rngFor(seed, 'recruit'));
        addStat2(a, 'recruits', n);
        auditSince(a, before, 'heroes.recruit', `seed:${seed}`, {
          seed,
          heroes: r.ids,
          news: r.news,
          pity: r.pity,
        });
        return r;
      }),
    );
  });

  app.post('/expedition/battle', async (req) => {
    requireKey(req);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'expedition/battle', (): ExpeditionResultBody => {
        const seed = newSeed();
        const before = snapWallet(a);
        const r = expeditionBattle(armyCtx(a, now), a.army, wallet(a), rngFor(seed, 'expedition'));
        pushLevelUps(a, r.levelUps);
        if (r.win) addStat2(a, 'expWins', 1);
        auditSince(
          a,
          before,
          'expedition.battle',
          `seed:${seed}`,
          { seed, stage: r.stage, win: r.win, chance: r.chance },
          r.levelUps,
        );
        return r;
      }),
    );
  });

  for (const t of ARMY_INTENT_TYPES) {
    app.post(armyIntentPath(t), async (req) => {
      const intent = { t, ...(BODIES[t].parse(req.body ?? {}) as object) } as ArmyIntent;
      return cityIntent(ctx, req, (a, now, tx) => {
        const run = () => {
          const before = snapWallet(a);
          const out = applyArmyIntent(armyCtx(a, now), a.army, wallet(a), intent);
          // Frost Owl's Tailwind: every march on the road arrives or returns now
          if (intent.t === 'pets.skill' && intent.id === 'owl' && a.world) {
            (out as PetSkillResult).tailwind = tailwind(a.world.data, now);
            settleMarches(a, now);
          }
          auditSince(a, before, t, refOf(intent));
          return out;
        };
        return ARMY_IDEMPOTENT.has(t) ? idempotent(tx, req, t, run) : run();
      });
    });
  }
}
