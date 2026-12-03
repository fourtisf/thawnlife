import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { GAME_DATA } from '@thawline/content';
import { z } from 'zod';
import type { AppContext } from '../context';
import type { Tx } from '../db';
import {
  achievementValue,
  canSignin,
  claimAchievement,
  claimActivityChest,
  claimSignin,
  claimTask,
  dayKey,
  newDay,
  nextUtcMidnight,
  taskProgress,
  type DailyState,
} from '../game/progression';
import type { CityAgg } from '../game/types';
import { syncPayload, withCity } from '../game/service';
import { cityIntent, idempotent } from './helpers';

async function loadDaily(tx: Tx, a: CityAgg, now: number): Promise<DailyState> {
  const day = dayKey(now);
  const row = await tx.dailyTasks.findUnique({ where: { playerId_day: { playerId: a.playerId, day } } });
  if (row)
    return {
      day,
      base: row.base as Record<string, number>,
      done: row.done as Record<string, 1>,
      points: row.points,
      chests: row.chests as number[],
      week: row.week,
      weekPoints: row.weekPoints,
      weekChests: row.weekChests as number[],
    };
  const prev = await tx.dailyTasks.findFirst({ where: { playerId: a.playerId }, orderBy: { day: 'desc' } });
  const d = newDay(
    a,
    now,
    prev
      ? {
          day: prev.day,
          base: {},
          done: {},
          points: prev.points,
          chests: [],
          week: prev.week,
          weekPoints: prev.weekPoints,
          weekChests: prev.weekChests as number[],
        }
      : null,
  );
  await saveDaily(tx, a.playerId, d);
  return d;
}

async function saveDaily(tx: Tx, playerId: string, d: DailyState): Promise<void> {
  const j = (v: unknown) => v as Prisma.InputJsonValue;
  const data = {
    base: j(d.base),
    done: j(d.done),
    points: d.points,
    chests: j(d.chests),
    week: d.week,
    weekPoints: d.weekPoints,
    weekChests: j(d.weekChests),
  };
  await tx.dailyTasks.upsert({
    where: { playerId_day: { playerId, day: d.day } },
    create: { playerId, day: d.day, ...data },
    update: data,
  });
}

const dailyView = (a: CityAgg, d: DailyState, now: number) => ({
  day: d.day,
  resetsAt: nextUtcMidnight(now),
  points: d.points,
  weekPoints: d.weekPoints,
  chests: d.chests,
  weekChests: d.weekChests,
  tasks: GAME_DATA.dailyTasks.map((t) => ({
    id: t.id,
    goal: t.g,
    points: t.p,
    progress: Math.min(t.g, taskProgress(a, d, t.id)),
    done: !!d.done[t.id],
  })),
});

export async function progressRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get('/tasks', async (req) => {
    const r = await withCity(ctx.db, req.playerId, ctx.clock, async (a, now, tx) =>
      dailyView(a, await loadDaily(tx, a, now), now),
    );
    return r.out;
  });

  app.post('/tasks/claim', async (req) => {
    const { id } = z.object({ id: z.string().max(32) }).parse(req.body);
    return cityIntent(ctx, req, async (a, now, tx) =>
      idempotent(tx, req, 'tasks/claim', async () => {
        const d = await loadDaily(tx, a, now);
        const points = claimTask(a, d, id);
        await saveDaily(tx, a.playerId, d);
        return { points, daily: dailyView(a, d, now) };
      }),
    );
  });

  app.post('/tasks/chest', async (req) => {
    const { kind, i } = z
      .object({ kind: z.enum(['day', 'week']), i: z.number().int().min(0).max(10) })
      .parse(req.body);
    return cityIntent(ctx, req, async (a, now, tx) =>
      idempotent(tx, req, 'tasks/chest', async () => {
        const d = await loadDaily(tx, a, now);
        const reward = claimActivityChest(a, d, kind, i);
        await saveDaily(tx, a.playerId, d);
        return { reward, daily: dailyView(a, d, now) };
      }),
    );
  });

  app.get('/signin', async (req) => {
    const r = await withCity(ctx.db, req.playerId, ctx.clock, (a, now) => ({
      day: a.meta.signinDay,
      canClaim: canSignin(a, now),
      rewards: GAME_DATA.economy.dailySignIn,
      resetsAt: nextUtcMidnight(now),
    }));
    return r.out;
  });

  app.post('/signin/claim', async (req) =>
    cityIntent(ctx, req, (a, now, tx) => idempotent(tx, req, 'signin/claim', () => claimSignin(a, now))),
  );

  app.get('/achievements', async (req) => {
    const r = await withCity(ctx.db, req.playerId, ctx.clock, async (a, _now, tx) => {
      const rows = await tx.achievement.findMany({ where: { playerId: a.playerId } });
      const tiers = new Map(rows.map((x) => [x.achId, x.tier]));
      return GAME_DATA.achievements.map((d) => ({
        id: d.id,
        tiers: d.tiers,
        tier: tiers.get(d.id) ?? 0,
        value: achievementValue(a, d.id),
      }));
    });
    return r.out;
  });

  app.post('/achievements/claim', async (req) => {
    const { id } = z.object({ id: z.string().max(32) }).parse(req.body);
    return cityIntent(ctx, req, async (a, _now, tx) =>
      idempotent(tx, req, 'achievements/claim', async () => {
        const row = await tx.achievement.findUnique({
          where: { playerId_achId: { playerId: a.playerId, achId: id } },
        });
        const tier = row?.tier ?? 0;
        const reward = claimAchievement(a, id, tier);
        await tx.achievement.upsert({
          where: { playerId_achId: { playerId: a.playerId, achId: id } },
          create: { playerId: a.playerId, achId: id, tier: tier + 1 },
          update: { tier: tier + 1 },
        });
        return { id, tier: tier + 1, reward };
      }),
    );
  });

  void syncPayload;
}
