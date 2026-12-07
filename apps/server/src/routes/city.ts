import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context';
import { GameError } from '../errors';
import {
  buyBuilder,
  claimQuest,
  placePylon,
  setJob,
  signLaw,
  skipQuest,
  speedUp,
  startBuild,
  startResearch,
  useOverdrive,
} from '../game/actions';
import { useUlt } from '../game/army';
import { applyHarvest, HarvestReport } from '../game/harvest';
import { fuelMaxOf } from '../game/model';
import { loadCity } from '../game/state';
import { syncPayload } from '../game/service';
import { cityIntent, idempotent, readCity } from './helpers';

const Slot = z
  .string()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9_]+$/);

export async function cityRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  /** Full authoritative state after a lazy tick (also reports offline earnings once). */
  app.get('/me/sync', async (req) => {
    const r = await readCity(ctx, req, () => null);
    return syncPayload(r.agg, r.now, r.events);
  });

  /** Read-only peek without ticking (debug/admin tooling and tests). */
  app.get('/me/peek', async (req) => {
    const a = await loadCity(ctx.db, req.playerId);
    return syncPayload(a, ctx.clock());
  });

  app.post('/city/harvest', async (req) => {
    const report = HarvestReport.parse(req.body);
    return cityIntent(ctx, req, (a, now) => applyHarvest(a, report, now));
  });

  /** Shovel coal from the stockpile into the furnace by hand. */
  app.post('/city/feed', async (req) => {
    const { n } = z.object({ n: z.number().int().min(1).max(500) }).parse(req.body);
    return cityIntent(ctx, req, (a) => {
      const room = Math.floor(fuelMaxOf(a) - a.city.fuel);
      const k = Math.min(n, room, Math.floor(a.city.coal));
      if (k <= 0) throw new GameError(a.city.coal < 1 ? 'not_enough_resources' : 'furnace_full');
      a.city.coal -= k;
      a.city.fuel += k;
      a.stats.fed += k;
      return { fed: k };
    });
  });

  /**
   * City skills with an economic effect: overdrive burns triple fuel; the leader's ultimate refuels
   * (Oren), rushes timers (Dax) or cures the sick (Lyra).
   */
  app.post('/city/skill', async (req) => {
    const { id } = z.object({ id: z.enum(['over', 'ult']) }).parse(req.body);
    return cityIntent(ctx, req, (a, now) =>
      id === 'over' ? { id, until: useOverdrive(a, now) } : { id, ...useUlt(a, now) },
    );
  });

  app.post('/build/start', async (req) => {
    const { slot } = z.object({ slot: Slot }).parse(req.body);
    return cityIntent(ctx, req, (a, now) => {
      const b = startBuild(a, slot, now);
      return { slot: b.slot, endsAt: b.buildEndsAt, toLvl: b.buildToLvl };
    });
  });

  app.post('/build/pylon', async (req) => {
    const { x, y } = z.object({ x: z.number().finite(), y: z.number().finite() }).parse(req.body);
    return cityIntent(ctx, req, (a, now) => {
      const b = placePylon(a, x, y, now);
      return { slot: b.slot, endsAt: b.buildEndsAt };
    });
  });

  app.post('/build/speedup', async (req) => {
    const body = z
      .object({ slot: z.union([Slot, z.literal('research')]), kind: z.enum(['free', 's5', 's60', 'gem']) })
      .parse(req.body);
    return cityIntent(ctx, req, (a, now, tx) =>
      idempotent(tx, req, 'build/speedup', () => {
        speedUp(a, body.slot, body.kind, now);
        return { ok: true };
      }),
    );
  });

  app.post('/research/start', async (req) => {
    const { id } = z.object({ id: z.string().min(1).max(32) }).parse(req.body);
    return cityIntent(ctx, req, (a, now) => {
      startResearch(a, id, now);
      return { id, endsAt: a.resQ!.endsAt };
    });
  });

  app.post('/laws/sign', async (req) => {
    const { id } = z.object({ id: z.string().min(1).max(32) }).parse(req.body);
    return cityIntent(ctx, req, (a, now) => {
      signLaw(a, id, now);
      return { id, cooldownUntil: a.city.lawCdUntil };
    });
  });

  app.post('/survivors/job', async (req) => {
    const { idx, job } = z.object({ idx: z.number().int().min(0).max(999), job: z.string() }).parse(req.body);
    return cityIntent(ctx, req, (a) => {
      setJob(a, idx, job);
      return { idx, job };
    });
  });

  app.post('/quests/claim', async (req) => {
    const { idx } = z.object({ idx: z.number().int().min(0) }).parse(req.body);
    return cityIntent(ctx, req, (a, _now, tx) =>
      idempotent(tx, req, 'quests/claim', () => ({ idx, reward: claimQuest(a, idx) })),
    );
  });

  /** The Second Builder for gems (a retry carries the same idempotency key, so gems go once). */
  app.post('/builder/buy', async (req) =>
    cityIntent(ctx, req, (a, _now, tx) =>
      idempotent(tx, req, 'builder/buy', () => {
        buyBuilder(a);
        return { builder2: true };
      }),
    ),
  );

  app.post('/quests/skip', async (req) => {
    const { idx } = z.object({ idx: z.number().int().min(0) }).parse(req.body);
    return cityIntent(ctx, req, (a) => {
      skipQuest(a, idx);
      return { idx };
    });
  });
}
