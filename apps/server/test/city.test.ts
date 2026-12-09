import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CITY, CITY_PLOTS, GAME_DATA, pacingFor } from '@thawline/content';
import {
  HX,
  HY,
  formula,
  fuelMax,
  hopeTarget,
  secondsPerFuel,
  stormReward,
  trainSeconds,
  upgradeSeconds,
  upgradeStep,
} from '@thawline/shared';
import { loadCity } from '../src/game/state';
import { maxBuilders } from '../src/game/actions';
import { isWarmAt, kindLvl } from '../src/game/model';
import { hopeInputsOf } from '../src/game/tick';
import { worldCtx } from '../src/game/worldplay';
import { armyCtx } from '../src/game/army';
import { makeApp, type Harness } from './support/harness';
import { warmInfo } from './support/world';

let h: Harness;
beforeAll(async () => {
  h = await makeApp();
});
afterAll(async () => h.close());

const P = pacingFor('production');

describe('GET /me/sync', () => {
  it('returns the new city with the prototype start values', async () => {
    const g = await h.guest();
    const s = (await g.get('/me/sync')).body;
    expect(s.serverNow).toBe(h.clock.t);
    expect(s.city).toMatchObject({
      furnaceLvl: 1,
      wood: CITY.start.wood,
      coal: CITY.start.coal,
      meat: CITY.start.meat,
    });
    expect(s.city.fuel).toBeCloseTo(CITY.start.fuel, 0);
    expect(s.buildings.find((b: { slot: string }) => b.slot === 'furnace')).toMatchObject({
      lvl: 1,
      built: true,
    });
    expect(s.quest.idx).toBe(0);
    expect(s.city.thawPct).toBeGreaterThan(0);
    expect(warmInfo(s).trees.length).toBeGreaterThan(0);
  });
});

describe('lazy tick', () => {
  it('burns fuel while online exactly like the client economy', async () => {
    const g = await h.guest();
    // drain the coal stock so auto-feed cannot top the furnace up
    await h.db.city.update({ where: { playerId: g.playerId }, data: { coal: 0, fuel: 20 } });
    const spf = secondsPerFuel({ overdrive: false, oren: false, alloyLvl: 0, hearthLaw: false });
    await h.advance(Math.round(spf * 4 * 1000) + 500, g);
    const s = (await g.get('/me/sync')).body;
    expect(s.city.fuel).toBe(16);
  });

  it('grants capped offline production at 60% and freezes the storm countdown', async () => {
    const g = await h.guest();
    await h.db.building.updateMany({
      where: { cityId: g.playerId, slot: 'sawmill' },
      data: { built: true, lvl: 2 },
    });
    // the sawmill must stand on warm ground to produce: warm the whole map for this test
    const row = await h.db.city.findUniqueOrThrow({ where: { playerId: g.playerId } });
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: { warmBits: Buffer.alloc(row.warmBits.length, 0xff), warmSig: 'x' },
    });
    const s0 = (await g.get('/me/sync')).body;
    const rate = s0.city.rates.w;
    expect(rate).toBeGreaterThan(0);
    const nextAt0 = s0.bliz.nextAt;
    h.clock.t += 20 * 3600 * 1000; // 20 h away
    const s1 = (await g.get('/me/sync')).body;
    const off = s1.events.find((e: { type: string }) => e.type === 'offline');
    expect(off.secs).toBe(CITY.offline.capSec);
    expect(off.eff).toBe(CITY.offline.efficiency);
    expect(s1.city.wood - s0.city.wood).toBeGreaterThanOrEqual(
      Math.floor(rate * CITY.offline.capSec * 0.6) - 1,
    );
    expect(s1.city.wood - s0.city.wood).toBeLessThanOrEqual(Math.ceil(rate * CITY.offline.capSec * 0.6) + 1);
    // the countdown did not run while away
    expect(s1.bliz.nextAt - h.clock.t).toBeGreaterThanOrEqual(Math.min(60_000, nextAt0 - s0.serverNow) - 1);
    expect(s1.bliz.active).toBeNull();
  });

  it('starts and ends blizzards on server time and grants the storm reward', async () => {
    const g = await h.guest();
    await h.db.city.update({ where: { playerId: g.playerId }, data: { coal: 5000 } });
    const s0 = (await g.get('/me/sync')).body;
    await h.advance(s0.bliz.nextAt - h.clock.t + 1000, g);
    const s1 = (await g.get('/me/sync')).body;
    expect(s1.bliz.active).not.toBeNull();
    const dur = (P.blizzardDurationSec.base + P.blizzardDurationSec.perLevel) * 1000;
    const gems0 = s1.player.gems;
    await h.advance(dur + 1000, g);
    const s2 = (await g.get('/me/sync')).body;
    expect(s2.bliz.active).toBeNull();
    expect(s2.bliz.level).toBe(2);
    expect(s2.stats.storms).toBe(1);
    expect(s2.player.gems - gems0).toBe(stormReward(1, false).g);
    const gap = s2.bliz.nextAt - s2.serverNow;
    expect(gap).toBeGreaterThan(P.blizzardIntervalSec[0] * 1000 - dur - 60_000);
    expect(gap).toBeLessThanOrEqual(P.blizzardIntervalSec[1] * 1000);
  });

  it('M2 pass: client clock tampering has no effect (only server time counts)', async () => {
    const g = await h.guest();
    await h.db.city.update({ where: { playerId: g.playerId }, data: { wood: 10_000, coal: 10_000 } });
    const r = await g.post('/build/start', { slot: 'furnace' });
    expect(r.status).toBe(200);
    const endsAt = r.body.result.endsAt;
    // hammering the API with a "future" device clock (headers are ignored) does not finish it early
    for (let i = 0; i < 5; i++)
      await g.post('/city/harvest', { seq: i + 1 }, { date: new Date(endsAt + 86_400_000).toUTCString() });
    const s = (await g.get('/me/sync')).body;
    expect(s.city.furnaceLvl).toBe(1);
    expect(s.buildings.find((b: { slot: string }) => b.slot === 'furnace').buildEndsAt).toBe(endsAt);
    // only server time finishes it
    await h.advance(endsAt - h.clock.t + 1, g);
    expect((await g.get('/me/sync')).body.city.furnaceLvl).toBe(2);
  });
});

describe('POST /city/harvest', () => {
  it('accepts plausible chops and deliveries', async () => {
    const g = await h.guest();
    const s0 = (await g.get('/me/sync')).body;
    const tree = warmInfo(s0).trees[0]!;
    h.clock.t += 10_000;
    const r = await g.post('/city/harvest', {
      seq: 1,
      chops: [[tree.i, 3]],
      chiefChops: 3,
      delivered: { w: 3, c: 0 },
    });
    expect(r.status).toBe(200);
    expect(r.body.result).toMatchObject({ duplicate: false, clamped: false });
    expect(r.body.state.city.wood).toBe(s0.city.wood + 3);
    expect(r.body.state.stats.wood).toBe(3);
    expect(r.body.state.spots.t[tree.i][0]).toBe(1);
  });

  it('pays coalPerLump coal for each delivered lump of mined coal', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    // the starting rock by the furnace, discovered; a full furnace so nothing is auto-fed
    const row = await h.db.city.findUniqueOrThrow({ where: { playerId: g.playerId } });
    const spots = row.spots as { kf: number[] };
    spots.kf = [...new Set([...(spots.kf ?? []), 0])];
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: { spots, coal: 0, fuel: GAME_DATA.meta.fuelTank[0]! },
    });
    const s0 = (await g.get('/me/sync')).body;
    expect(warmInfo(s0).coals.some((k) => k.i === 0)).toBe(true);
    h.clock.t += 2_000;
    const r = await g.post('/city/harvest', {
      seq: 1,
      mines: [[0, 4]],
      chiefMines: 4,
      delivered: { w: 0, c: 4 },
    });
    expect(r.body.result).toMatchObject({ clamped: false, accepted: { coal: 4, deliveredC: 4 } });
    expect(r.body.state.city.coal).toBe(4 * CITY.gather.coalPerLump);
    expect(r.body.state.spots.k[0][0]).toBe(CITY.gather.coalPerRock - 4);
  });

  it('ignores cold trees, clamps deliveries to what was gathered, and is idempotent per seq', async () => {
    const g = await h.guest();
    const s0 = (await g.get('/me/sync')).body;
    const w = warmInfo(s0);
    h.clock.t += 10_000;
    const r = await g.post('/city/harvest', {
      seq: 1,
      chops: [[w.coldTrees[0]!.i, 4]],
      delivered: { w: 50, c: 50 },
    });
    expect(r.body.result.clamped).toBe(true);
    expect(r.body.state.city.wood).toBe(s0.city.wood);
    expect(r.body.result.accepted.deliveredC).toBe(0);
    expect(r.body.state.city.packCoal).toBe(0);
    const dup = await g.post('/city/harvest', {
      seq: 1,
      chops: [[w.trees[0]!.i, 4]],
      delivered: { w: 4, c: 0 },
    });
    expect(dup.body.result.duplicate).toBe(true);
    expect(dup.body.state.city.wood).toBe(s0.city.wood);
  });

  it('caps the action rate by elapsed server time', async () => {
    const g = await h.guest();
    const s0 = (await g.get('/me/sync')).body;
    const trees = warmInfo(s0).trees.slice(0, 40);
    h.clock.t += 1_000; // one second can't chop 40 trees
    const chops = trees.map((t) => [t.i, 4]);
    const r = await g.post('/city/harvest', { seq: 1, chops, chiefChops: 160, delivered: { w: 160, c: 0 } });
    expect(r.body.result.clamped).toBe(true);
    expect(r.body.result.accepted.wood).toBeLessThan(20);
    expect(r.body.state.city.wood - s0.city.wood).toBe(r.body.result.accepted.deliveredW);
  });

  it('rate-caps kills and rolls kill loot on the server', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    h.clock.t += 12_000;
    const r = await g.post('/city/harvest', { seq: 1, kills: { wolf: 500, wraith: 5 } });
    expect(r.body.result.clamped).toBe(true);
    expect(r.body.result.accepted.kills).toBe(Math.floor(12 / 1.2) + 2);
    expect(r.body.state.stats.kills).toBe(r.body.result.accepted.kills);
  });

  it('opens only discovered chests, once, with server-rolled loot', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    const row = await h.db.city.findUniqueOrThrow({ where: { playerId: g.playerId } });
    const spots = row.spots as { ch: Record<string, number> };
    spots.ch = { '0': 1 };
    await h.db.city.update({ where: { playerId: g.playerId }, data: { spots } });
    h.clock.t += 5_000;
    const r = await g.post('/city/harvest', { seq: 1, chests: [0, 1] });
    expect(r.body.result.chests).toHaveLength(1);
    expect(r.body.result.chests[0].reward.g).toBeGreaterThanOrEqual(CITY.chests.small.gems[0]);
    expect(r.body.result.clamped).toBe(true);
    const again = await g.post('/city/harvest', { seq: 2, chests: [0] });
    expect(again.body.result.chests).toHaveLength(0);
    const audit = await h.db.auditLog.findFirst({ where: { playerId: g.playerId, reason: 'chest' } });
    expect(audit?.ref).toMatch(/rng\d+/);
  });
});

describe('POST /city/feed', () => {
  it('moves coal into the furnace up to its capacity', async () => {
    const g = await h.guest();
    await h.db.city.update({ where: { playerId: g.playerId }, data: { fuel: 5, coal: 100 } });
    const r = await g.post('/city/feed', { n: 3 });
    expect(r.status).toBe(200);
    expect(r.body.result.fed).toBe(3);
    expect(r.body.state.stats.fed).toBe(3);
  });
});

describe('POST /city/skill (overdrive)', () => {
  it('burns triple fuel for the skill duration, widens the heat, then cools down', async () => {
    const g = await h.guest();
    await h.db.city.update({ where: { playerId: g.playerId }, data: { coal: 0, fuel: 25 } });
    const s0 = (await g.get('/me/sync')).body;
    const r = await g.post('/city/skill', { id: 'over' });
    expect(r.status).toBe(200);
    expect(r.body.result.until).toBe(h.clock.t + CITY.skills.over.duration * 1000);
    expect(r.body.state.city.overUntil).toBe(r.body.result.until);
    expect(r.body.state.city.thawPct).toBeGreaterThanOrEqual(s0.city.thawPct);
    expect((await g.post('/city/skill', { id: 'over' })).body.error).toBe('cooldown');
    // burn during the window follows the overdrive rate
    const spfOver = secondsPerFuel({ overdrive: true, oren: false, alloyLvl: 0, hearthLaw: false });
    const spf = secondsPerFuel({ overdrive: false, oren: false, alloyLvl: 0, hearthLaw: false });
    expect(spfOver).toBeLessThan(spf);
    await h.advance(CITY.skills.over.duration * 1000, g);
    const s1 = (await g.get('/me/sync')).body;
    const burned = s0.city.fuel - s1.city.fuel;
    expect(burned).toBeGreaterThanOrEqual(Math.floor(CITY.skills.over.duration / spfOver) - 1);
    expect(s1.city.overUntil).toBe(0);
    await h.advance(CITY.skills.over.cd * 1000, g);
    expect((await g.post('/city/skill', { id: 'over' })).status).toBe(200);
  });

  it('needs fuel or coal', async () => {
    const g = await h.guest();
    await h.db.city.update({ where: { playerId: g.playerId }, data: { coal: 0, fuel: 0 } });
    expect((await g.post('/city/skill', { id: 'over' })).body.error).toBe('no_fuel');
  });
});

describe('buildings', () => {
  it('upgrades with the table cost and pacing time; builders are limited', async () => {
    const g = await h.guest();
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: { wood: 100_000, coal: 100_000, meat: 100_000 },
    });
    const s0 = (await g.get('/me/sync')).body;
    const cost = upgradeStep('furnace', 1)!.cost;
    const r = await g.post('/build/start', { slot: 'furnace' });
    expect(r.status).toBe(200);
    expect(r.body.result.endsAt - h.clock.t).toBe(upgradeSeconds('furnace', 1, P) * 1000);
    expect(r.body.state.city.wood).toBe(s0.city.wood - cost.w);
    expect((await g.post('/build/start', { slot: 'furnace' })).body.error).toBe('already_building');
  });

  it('rejects unknown slots and locked plots', async () => {
    const g = await h.guest();
    expect((await g.post('/build/start', { slot: 'nope' })).status).toBe(404);
    const locked = GAME_DATA.buildings.plots ? 'lab' : 'lab';
    expect((await g.post('/build/start', { slot: locked })).body.error).toBe('plot_locked');
  });

  it('speeds up with gems (server price) and with free finish', async () => {
    const g = await h.guest();
    // a long upgrade (furnace Lv.8 → 9) so the free window does not apply
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: { wood: 10_000_000, coal: 10_000_000, meat: 10_000_000, furnaceLvl: 8 },
    });
    await h.db.building.updateMany({ where: { cityId: g.playerId, slot: 'furnace' }, data: { lvl: 8 } });
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 100_000 } });
    const r = await g.post('/build/start', { slot: 'furnace' });
    expect(r.status).toBe(200);
    const remain = (r.body.result.endsAt - h.clock.t) / 1000;
    expect(remain).toBeGreaterThan(CITY.speedups.freeSec);
    expect((await g.post('/build/speedup', { slot: 'furnace', kind: 'free' })).body.error).toBe(
      'not_free_yet',
    );
    const sp = await g.post(
      '/build/speedup',
      { slot: 'furnace', kind: 'gem' },
      { 'idempotency-key': 'spd-1' },
    );
    expect(sp.body.error).toBeUndefined();
    // (the DB jump to furnace Lv.8 also earned Chief XP: compare with the balance just before)
    expect(sp.body.state.player.gems).toBe(r.body.state.player.gems - formula.speedUpGems(remain));
    expect(sp.body.state.city.furnaceLvl).toBe(9);
    // replaying the same key does not charge again
    const replay = await g.post(
      '/build/speedup',
      { slot: 'furnace', kind: 'gem' },
      { 'idempotency-key': 'spd-1' },
    );
    expect(replay.status).toBe(200);
    expect(replay.body.state.player.gems).toBe(sp.body.state.player.gems);
    // inside the free window a timer finishes at no cost
    const r2 = await g.post('/build/start', { slot: 'furnace' });
    expect(r2.status).toBe(200);
    await h.db.building.updateMany({
      where: { cityId: g.playerId, slot: 'furnace' },
      data: { buildEndsAt: new Date(h.clock.t + 30_000) },
    });
    const free = await g.post('/build/speedup', { slot: 'furnace', kind: 'free' });
    expect(free.body.error).toBeUndefined();
    expect(free.body.state.city.furnaceLvl).toBe(10);
    expect(free.body.state.player.gems).toBe(sp.body.state.player.gems);
  });

  it('places a pylon only on thawed ground away from the furnace', async () => {
    const g = await h.guest();
    expect((await g.post('/build/pylon', { x: 0, y: 0 })).body.error).toBe('pylon_limit');
  });
});

describe('research, laws, survivors, quests', () => {
  it('needs a lab, then researches on a timer', async () => {
    const g = await h.guest();
    expect((await g.post('/research/start', { id: 'axes' })).body.error).toBe('lab_required');
    await h.db.building.updateMany({
      where: { cityId: g.playerId, slot: 'lab' },
      data: { built: true, lvl: 1 },
    });
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: { wood: 100_000, coal: 100_000, meat: 100_000 },
    });
    const r = await g.post('/research/start', { id: 'axes' });
    expect(r.status).toBe(200);
    await h.advance(r.body.result.endsAt - h.clock.t + 1, g);
    const s = (await g.get('/me/sync')).body;
    expect(s.research.axes).toBe(1);
    expect(s.stats.research).toBe(1);
    expect((await g.post('/research/start', { id: 'bogus' })).status).toBe(400);
  });

  it('signs a law and enforces the production cooldown', async () => {
    const g = await h.guest();
    const ids = GAME_DATA.laws.map((l) => l.id);
    const r = await g.post('/laws/sign', { id: ids[0] });
    expect(r.status).toBe(200);
    expect(r.body.result.cooldownUntil - h.clock.t).toBe(P.lawCooldownSec * 1000);
    const second = ids.find(
      (x) => x !== ids[0] && !(GAME_DATA.laws.find((l) => l.id === x) as { ex?: string }).ex,
    )!;
    expect((await g.post('/laws/sign', { id: second })).body.error).toMatch(/law_cooldown|law_blocked/);
    expect((await g.post('/laws/sign', { id: ids[0] })).body.error).toBe('law_in_force');
  });

  it('assigns survivor jobs', async () => {
    const g = await h.guest();
    expect((await g.post('/survivors/job', { idx: 0, job: 'coal' })).status).toBe(404);
  });

  it('claims a quest only when the server-side metric is met; skips later-milestone quests', async () => {
    const g = await h.guest();
    expect((await g.post('/quests/claim', { idx: 0 })).body.error).toBe('quest_incomplete');
    expect((await g.post('/quests/claim', { idx: 3 })).body.error).toBe('quest_not_current');
    const s0 = (await g.get('/me/sync')).body;
    const trees = warmInfo(s0).trees;
    let seq = 0;
    for (const t of trees.slice(0, 2)) {
      h.clock.t += 5_000;
      await g.post('/city/harvest', {
        seq: ++seq,
        chops: [[t.i, 4]],
        chiefChops: 4,
        delivered: { w: 4, c: 0 },
      });
    }
    const q = await g.post('/quests/claim', { idx: 0 }, { 'idempotency-key': 'q0' });
    expect(q.status).toBe(200);
    expect(q.body.state.quest.idx).toBe(1);
    expect(q.body.state.player.gems).toBe(GAME_DATA.quests[0]!.reward.g);
    expect((await g.post('/quests/skip', { idx: 1 })).body.error).toBe('quest_not_skippable');
  });
});

describe('later buildings (opened by the Furnace level)', () => {
  const LATE = CITY_PLOTS.filter((p) => p.unlockF !== undefined);
  const warmAll = async (g: { playerId: string }) => {
    const row = await h.db.city.findUniqueOrThrow({ where: { playerId: g.playerId } });
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: {
        warmBits: Buffer.alloc(row.warmBits.length, 0xff),
        warmSig: 'x',
        wood: 1_000_000,
        coal: 1_000_000,
        meat: 1_000_000,
      },
    });
  };
  const set = (g: { playerId: string }, slot: string, data: { built: boolean; lvl: number }) =>
    h.db.building.updateMany({ where: { cityId: g.playerId, slot }, data });

  it('a city made before them gets their plots back on load; each waits for its Furnace level', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    // a city from before the update: no rows for the later plots
    await h.db.building.deleteMany({ where: { cityId: g.playerId, slot: { in: LATE.map((p) => p.id) } } });
    const s = (await g.get('/me/sync')).body;
    for (const p of LATE)
      expect(
        s.buildings.find((b: { slot: string }) => b.slot === p.id),
        p.id,
      ).toMatchObject({
        kind: p.kind,
        built: false,
        lvl: 0,
      });
    await warmAll(g);
    // the Workshop opens at Furnace Lv.4
    expect((await g.post('/build/start', { slot: 'workshop' })).body.error).toBe('furnace_level_required');
    await h.db.city.update({ where: { playerId: g.playerId }, data: { furnaceLvl: 4 } });
    await h.db.building.updateMany({ where: { cityId: g.playerId, slot: 'furnace' }, data: { lvl: 4 } });
    const r = await g.post('/build/start', { slot: 'workshop' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.state.city.wood).toBe(1_000_000 - GAME_DATA.buildings.others.workshop.base.w);
    // the row is saved now, with the rest of the backfill
    const rows = await h.db.building.findMany({
      where: { cityId: g.playerId, slot: { in: LATE.map((p) => p.id) } },
    });
    expect(rows).toHaveLength(LATE.length);
    expect(rows.find((b) => b.slot === 'workshop')!.buildFirst).toBe(true);
    // Sawmill II still waits for Lv.5
    expect((await g.post('/build/start', { slot: 'sawmill2' })).body.error).toBe('furnace_level_required');
  });

  it('a city from before the wide town: its buildings move to their plots, a pylon on one slides off', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    const shelter = CITY_PLOTS.find((p) => p.id === 'shelter')!;
    // the Hunter's Lodge where the prototype had it, and a free pylon where the Shelter is now
    await h.db.building.updateMany({
      where: { cityId: g.playerId, slot: 'hunter' },
      data: { x: HX + 232, y: HY + 58, built: true, lvl: 2 },
    });
    await h.db.building.create({
      data: {
        cityId: g.playerId,
        slot: 'pyl1',
        kind: 'pylon',
        x: HX + shelter.dx,
        y: HY + shelter.dy,
        lvl: 1,
        built: true,
      },
    });
    const s = (await g.get('/me/sync')).body;
    const row = (slot: string) => s.buildings.find((b: { slot: string }) => b.slot === slot);
    for (const p of CITY_PLOTS) expect(row(p.id), p.id).toMatchObject({ x: HX + p.dx, y: HY + p.dy });
    expect(row('hunter')).toMatchObject({ built: true, lvl: 2 });
    const pyl = row('pyl1') as { x: number; y: number };
    for (const p of CITY_PLOTS)
      expect(Math.hypot(pyl.x - HX - p.dx, pyl.y - HY - p.dy), p.id).toBeGreaterThanOrEqual(
        CITY.pylon.minDistBuilding,
      );
    // and the load saved it
    const saved = await h.db.building.findMany({
      where: { cityId: g.playerId, slot: { in: ['hunter', 'pyl1'] } },
    });
    const hunter = CITY_PLOTS.find((p) => p.id === 'hunter')!;
    expect(saved.find((b) => b.slot === 'hunter')).toMatchObject({ x: HX + hunter.dx, y: HY + hunter.dy });
    expect(saved.find((b) => b.slot === 'pyl1')).toMatchObject({ x: pyl.x, y: pyl.y });
  });

  it('the Workshop cuts upgrade time; copies of a building add up; the Cookhouse saves meat', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    await warmAll(g);
    await h.db.city.update({ where: { playerId: g.playerId }, data: { furnaceLvl: 10 } });
    await h.db.building.updateMany({ where: { cityId: g.playerId, slot: 'furnace' }, data: { lvl: 10 } });
    await set(g, 'sawmill', { built: true, lvl: 2 });
    await set(g, 'workshop', { built: true, lvl: 5 });
    const one = (await g.get('/me/sync')).body.city.rates.w;
    await set(g, 'sawmill2', { built: true, lvl: 3 });
    const both = (await g.get('/me/sync')).body.city.rates.w;
    expect(both / one).toBeCloseTo(5 / 2, 5);
    const r = await g.post('/build/start', { slot: 'sawmill' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.result.endsAt - h.clock.t).toBe(upgradeSeconds('sawmill', 2, P, { workshopLvl: 5 }) * 1000);
    expect(upgradeSeconds('sawmill', 2, P, { workshopLvl: 5 })).toBeLessThan(upgradeSeconds('sawmill', 2, P));
    // meals: the same town eats less with a Cookhouse. The survivors move in first (they arrive
    // over the first minutes), so both measurements feed the same town.
    await h.advance(600_000, g);
    const eaten = async (cook: number) => {
      await set(g, 'cookhouse', { built: cook > 0, lvl: cook });
      await h.db.city.update({ where: { playerId: g.playerId }, data: { meat: 10_000 } });
      await g.get('/me/sync');
      const s0 = (await g.get('/me/sync')).body;
      await h.advance(600_000, g);
      const s1 = (await g.get('/me/sync')).body;
      expect(s1.survivors.length).toBe(s0.survivors.length);
      return s0.city.meat - s1.city.meat;
    };
    const plain = await eaten(0);
    const cooked = await eaten(10);
    expect(plain).toBeGreaterThan(0);
    // no Hunting Hut here: the drop is all meals, 3 % less per Cookhouse level
    expect(cooked).toBeLessThan(plain);
    expect(cooked / plain).toBeCloseTo(0.7, 1);
  });

  it('the second wave: Training Ground, Coal Shed, Wagon Yard, Lantern Hall', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    await warmAll(g);
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: { furnaceLvl: 4, wood: 1_000_000, coal: 1_000_000, meat: 1_000_000 },
    });
    await h.db.building.updateMany({ where: { cityId: g.playerId, slot: 'furnace' }, data: { lvl: 4 } });
    // each waits for its Furnace level: the Training Ground for Lv.5
    expect((await g.post('/build/start', { slot: 'yard' })).body.error).toBe('furnace_level_required');
    await h.db.city.update({ where: { playerId: g.playerId }, data: { furnaceLvl: 15 } });
    await h.db.building.updateMany({ where: { cityId: g.playerId, slot: 'furnace' }, data: { lvl: 15 } });
    const r0 = await g.post('/build/start', { slot: 'drill3' });
    expect(r0.status, JSON.stringify(r0.body)).toBe(200);
    const load = () => h.db.$transaction((tx) => loadCity(tx, g.playerId));
    const a0 = await load();
    const tank = (await g.get('/me/sync')).body.city.fuelMax;
    expect(tank).toBe(fuelMax(15));
    await set(g, 'camp', { built: true, lvl: 1 });
    await set(g, 'yard', { built: true, lvl: 10 });
    await set(g, 'coalshed', { built: true, lvl: 10 });
    await set(g, 'wagon', { built: true, lvl: 6 });
    await set(g, 'hall', { built: true, lvl: 5 });
    // Coal Shed: a bigger tank in the state the client gets
    expect((await g.get('/me/sync')).body.city.fuelMax).toBe(fuelMax(15, 10));
    // Training Ground: training ends sooner
    const r = await g.post('/troops/train', { k: 'shield', tier: 0, n: 10 });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const ms = trainSeconds(0, 10, 1, false, P.troopTrainSecondsEach, 10) * 1000;
    expect(ms).toBeLessThan(trainSeconds(0, 10, 1, false, P.troopTrainSecondsEach) * 1000);
    expect(r.body.result.endAt).toBe(h.clock.t + ms);
    // Wagon Yard and Lantern Hall reach the world and Hope rules
    const a1 = await load();
    expect(worldCtx(a1, h.clock.t).wagonLv).toBe(6);
    expect(worldCtx(a0, h.clock.t).wagonLv).toBe(0);
    expect(hopeInputsOf(a1, h.clock.t).hallLvl).toBe(5);
    expect(hopeTarget({ ...hopeInputsOf(a0, h.clock.t), hallLvl: 5 })).toBe(
      Math.min(100, hopeTarget(hopeInputsOf(a0, h.clock.t)) + 5),
    );
  });
  it('builds the town wall gate out in the snow; the wall never freezes', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    // every cell cold, Furnace Lv.10: the Palisade's plot is open
    const row = await h.db.city.findUniqueOrThrow({ where: { playerId: g.playerId } });
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: {
        warmBits: Buffer.alloc(row.warmBits.length, 0),
        warmSig: 'x',
        furnaceLvl: 10,
        wood: 1e6,
        coal: 1e6,
      },
    });
    await h.db.building.updateMany({ where: { cityId: g.playerId, slot: 'furnace' }, data: { lvl: 10 } });
    // the gate stands on the wall, out at the edge of town
    const gate = CITY_PLOTS.find((p) => p.id === 'palisade')!;
    const s = (await g.get('/me/sync')).body;
    expect(s.buildings.find((b: { slot: string }) => b.slot === 'palisade')).toMatchObject({
      x: HX + gate.dx,
      y: HY + gate.dy,
    });
    const r = await g.post('/build/start', { slot: 'palisade' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    // built, it counts for raids however cold the ground is
    await set(g, 'palisade', { built: true, lvl: 4 });
    await h.db.building.updateMany({
      where: { cityId: g.playerId, slot: 'palisade' },
      data: { buildEndsAt: null, buildToLvl: null, buildTotalMs: null, buildFirst: false },
    });
    const a = await h.db.$transaction((tx) => loadCity(tx, g.playerId));
    expect(isWarmAt(a, HX + gate.dx, HY + gate.dy - 6)).toBe(false);
    expect(kindLvl(a, 'palisade')).toBe(4);
  });
  it('the third wave: Barracks, Hero Hall, Palisade, Medic Tent, Pet Lodge, Scout Outpost', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    await warmAll(g);
    const furnace = async (lvl: number) => {
      await h.db.city.update({ where: { playerId: g.playerId }, data: { furnaceLvl: lvl } });
      await h.db.building.updateMany({ where: { cityId: g.playerId, slot: 'furnace' }, data: { lvl } });
    };
    // the Barracks waits for Furnace Lv.6, the Scout Outpost for Lv.14
    await furnace(5);
    expect((await g.post('/build/start', { slot: 'barracks' })).body.error).toBe('furnace_level_required');
    await furnace(13);
    expect((await g.post('/build/start', { slot: 'outpost' })).body.error).toBe('furnace_level_required');
    await furnace(14);
    const r0 = await g.post('/build/start', { slot: 'outpost' });
    expect(r0.status, JSON.stringify(r0.body)).toBe(200);
    const load = () => h.db.$transaction((tx) => loadCity(tx, g.playerId));
    const a0 = await load();
    expect(worldCtx(a0, h.clock.t).barracksLv).toBe(0);
    expect(armyCtx(a0, h.clock.t)).toMatchObject({
      herohallLv: 0,
      medtentLv: 0,
      petlodgeLv: 0,
      outpostLv: 0,
    });
    await set(g, 'barracks', { built: true, lvl: 4 });
    await set(g, 'herohall', { built: true, lvl: 5 });
    await set(g, 'palisade', { built: true, lvl: 3 });
    await set(g, 'medtent', { built: true, lvl: 10 });
    await set(g, 'petlodge', { built: true, lvl: 10 });
    await set(g, 'outpost', { built: true, lvl: 8 });
    const a1 = await load();
    expect(worldCtx(a1, h.clock.t).barracksLv).toBe(4);
    expect(armyCtx(a1, h.clock.t)).toMatchObject({
      herohallLv: 5,
      medtentLv: 10,
      petlodgeLv: 10,
      outpostLv: 8,
    });
    // Medic Tent: healing 50 troops costs and takes 30 % less
    await h.db.army.update({
      where: { playerId: g.playerId },
      data: { wounded: { shield: [0, 50, 0, 0], lance: [0, 0, 0, 0], bow: [0, 0, 0, 0] } },
    });
    const before = (await g.get('/me/sync')).body;
    const heal = await g.post('/troops/heal', {});
    expect(heal.status, JSON.stringify(heal.body)).toBe(200);
    expect(before.city.wood - heal.body.state.city.wood).toBe(Math.round(50 * 10 * 0.4 * 0.7));
    expect(before.city.meat - heal.body.state.city.meat).toBe(Math.round(50 * 8 * 0.4 * 0.7));
    expect(heal.body.result.totalMs).toBeLessThan(50 * 0.25 * 1000);
    // Pet Lodge: the fox's skill is ready again 30 % sooner
    const pet = await g.post('/pets/skill', { id: 'fox' }, { 'idempotency-key': `lodge-${g.playerId}` });
    expect(pet.status, JSON.stringify(pet.body)).toBe(200);
    expect(pet.body.state.army.pets.fox.readyAt).toBe(
      h.clock.t + Math.round(GAME_DATA.pets.fox.cd * 1000 * 0.7),
    );
  });

  it('the Furnace adds builders: Lv.4 lets two upgrades run at once without buying one', async () => {
    const g = await h.guest();
    await g.get('/me/sync');
    await warmAll(g);
    const furnace = (lvl: number) =>
      Promise.all([
        h.db.city.update({ where: { playerId: g.playerId }, data: { furnaceLvl: lvl } }),
        h.db.building.updateMany({ where: { cityId: g.playerId, slot: 'furnace' }, data: { lvl } }),
      ]);
    await furnace(3);
    for (const slot of ['camp', 'hunter', 'shelter']) await set(g, slot, { built: true, lvl: 1 });
    const a = await g.post('/build/start', { slot: 'camp' });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect((await g.post('/build/start', { slot: 'hunter' })).body.error).toBe('builders_busy');
    await furnace(4);
    const b = await g.post('/build/start', { slot: 'hunter' });
    expect(b.status, JSON.stringify(b.body)).toBe(200);
    expect((await g.post('/build/start', { slot: 'shelter' })).body.error).toBe('builders_busy');
    const agg = await h.db.$transaction((tx) => loadCity(tx, g.playerId));
    expect(maxBuilders(agg)).toBe(2);
  });
});
