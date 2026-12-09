import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CITY, GAME_DATA, pacingFor } from '@thawline/content';
import {
  formula,
  fuelMax,
  heroPow,
  newArmy,
  promoteCost,
  promoteSeconds,
  stagePow,
  trainSeconds,
  xpNeed,
} from '@thawline/shared';
import type { TimerJob } from '../src/jobs/timers';
import { makeApp, type Harness } from './support/harness';
import { layout } from './support/world';

let h: Harness;
const jobs: TimerJob[] = [];
beforeAll(async () => {
  h = await makeApp({
    timers: {
      async schedule(j) {
        jobs.push(j);
      },
      async close() {},
    },
  });
});
afterAll(async () => h.close());

const P = pacingFor('production');
type G = Awaited<ReturnType<Harness['guest']>>;
let keyN = 0;
const key = () => ({ 'idempotency-key': `k-${Date.now()}-${++keyN}` });

async function setArmy(g: G, data: Record<string, unknown>) {
  await h.db.army.update({ where: { playerId: g.playerId }, data: data as never });
}
async function giveHero(g: G, heroId: string, lvl = 1, stars = 1, leader = true) {
  await h.db.hero.upsert({
    where: { playerId_heroId: { playerId: g.playerId, heroId } },
    create: { playerId: g.playerId, heroId, lvl, stars, shards: 0 },
    update: { lvl, stars },
  });
  if (leader)
    await h.db.playerMeta.update({ where: { playerId: g.playerId }, data: { leaderHeroId: heroId } });
}
async function buildCamp(g: G, lvl = 1) {
  await h.db.building.updateMany({ where: { cityId: g.playerId, slot: 'camp' }, data: { built: true, lvl } });
}
async function rich(g: G) {
  await h.db.city.update({
    where: { playerId: g.playerId },
    data: { wood: 1_000_000, coal: 1_000_000, meat: 1_000_000, alloy: 100_000, petFood: 10_000 },
  });
  await h.db.player.update({ where: { id: g.playerId }, data: { gems: 100_000 } });
}
const audits = (g: G, reason: string) =>
  h.db.auditLog.findMany({ where: { playerId: g.playerId, reason }, orderBy: { id: 'asc' } });

describe('army state', () => {
  it('starts with starter troops, full energy, the fox and the default outfit', async () => {
    const g = await h.guest();
    const s = (await g.get('/me/sync')).body;
    const st = GAME_DATA.troops.rules.starterTroops;
    expect(s.army).toMatchObject({
      troops: {
        shield: [st.shield, 0, 0, 0, 0, 0],
        lance: [st.lance, 0, 0, 0, 0, 0],
        bow: [st.bow, 0, 0, 0, 0, 0],
      },
      stage: 1,
      energy: 10,
      energyCap: 10,
      pets: { fox: { lv: 1, readyAt: 0 } },
      skins: ['frost'],
      skin: 'frost',
      chiefLv: 1,
      trainQ: null,
      healQ: null,
    });
    expect(s.army.xpBase).toBeUndefined();
    expect(['kaia', 'sera']).toContain(s.army.banner);
    expect(s.army.bannerEndsAt).toBeGreaterThan(h.clock.t);
    expect(s.army.bannerEndsAt - h.clock.t).toBeLessThanOrEqual(P.bannerRotationSec * 1000);
    expect(s.army.power.troops).toBe(st.shield * 3 + st.lance * 3 + st.bow * 3);
    expect(s.army.power.total).toBeGreaterThan(s.army.power.troops);
    expect(await h.db.army.findUnique({ where: { playerId: g.playerId } })).not.toBeNull();
  });

  it('creates the army for a player from before M3 and keeps their heroes', async () => {
    const g = await h.guest();
    await giveHero(g, 'bram', 3);
    await h.db.army.delete({ where: { playerId: g.playerId } });
    const s = (await g.get('/me/sync')).body;
    expect(s.army.heroes.bram).toMatchObject({ lvl: 3, stars: 1 });
    expect(s.army.leader).toBe('bram');
    expect(s.leaderHeroId).toBe('bram');
    expect(s.heroes).toContainEqual({ heroId: 'bram', lvl: 3, stars: 1, shards: 0 });
    expect(await h.db.army.findUnique({ where: { playerId: g.playerId } })).not.toBeNull();
  });
});

describe('heroes', () => {
  it('recruits with server RNG behind an Idempotency-Key, logs the seed and replays retries', async () => {
    const g = await h.guest();
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 1000 } });
    expect((await g.post('/heroes/recruit', { n: 1 })).body.error).toBe('idempotency_required');
    expect((await g.post('/heroes/recruit', { n: 5 }, key())).status).toBe(400);
    const k = key();
    const r = await g.post('/heroes/recruit', { n: 1 }, k);
    expect(r.status).toBe(200);
    const id = r.body.result.ids[0];
    // the first recruit ever is an unowned SR/R hero
    expect(GAME_DATA.heroes[id as keyof typeof GAME_DATA.heroes].rar).not.toBe('SSR');
    expect(r.body.result.news).toEqual([true]);
    expect(r.body.state.player.gems).toBe(900);
    expect(r.body.state.army.heroes[id]).toMatchObject({ lvl: 1, stars: 1 });
    expect(r.body.state.army.firstRecruit).toBe(true);
    const again = await g.post('/heroes/recruit', { n: 1 }, k);
    expect(again.body.result).toEqual(r.body.result);
    expect(again.body.state.player.gems).toBe(900);
    const ten = await g.post('/heroes/recruit', { n: 10 }, key());
    expect(ten.body.result.ids).toHaveLength(10);
    expect(ten.body.state.player.gems).toBe(0);
    const rows = await audits(g, 'heroes.recruit');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.delta).toMatchObject({ g: -100, heroes: [id] });
    expect(typeof (rows[0]!.delta as { seed: number }).seed).toBe('number');
    expect(rows[0]!.ref).toMatch(/^seed:\d+$/);
    expect((await g.post('/heroes/recruit', { n: 1 }, key())).body.error).toBe('not_enough_gems');
    // daily task counter
    const t = (await g.get('/me/sync')).body;
    expect(t.stats.st2.recruits).toBe(11);
  });

  it('levels up with tomes, stars up with shards, sets the leader and the team', async () => {
    const g = await h.guest();
    await giveHero(g, 'oren', 1, 1, false);
    await giveHero(g, 'dax', 1, 1, false);
    await h.db.playerMeta.update({ where: { playerId: g.playerId }, data: { tomes: 8 } });
    const lv = await g.post('/heroes/levelup', { id: 'oren' });
    expect(lv.status).toBe(200);
    expect(lv.body.state.army.heroes.oren.lvl).toBe(2);
    expect(lv.body.state.inventory.tomes).toBe(0);
    expect((await g.post('/heroes/levelup', { id: 'oren' })).body.error).toBe('not_enough_tomes');
    expect((await g.post('/heroes/levelup', { id: 'sera' })).body.error).toBe('hero_not_owned');
    expect((await g.post('/heroes/levelup', { id: 'nobody' })).status).toBe(400);
    expect((await g.post('/heroes/starup', { id: 'oren' })).body.error).toBe('not_enough_shards');
    await h.db.hero.updateMany({ where: { playerId: g.playerId, heroId: 'oren' }, data: { shards: 12 } });
    const st = await g.post('/heroes/starup', { id: 'oren' });
    expect(st.body.state.army.heroes.oren).toMatchObject({ stars: 2, shards: 2 });
    expect((await g.post('/heroes/leader', { id: 'dax' })).body.state.leaderHeroId).toBe('dax');
    expect((await g.post('/heroes/team', { ids: ['oren', 'oren'] })).body.error).toBe('bad_team');
    const team = await g.post('/heroes/team', { ids: ['dax', 'oren'] });
    expect(team.body.state.army.team).toEqual(['dax', 'oren']);
    expect((await g.post('/heroes/team', { ids: ['a', 'b', 'c', 'd'] })).status).toBe(400);
    // the troops each hero leads on trips: only for heroes in the team, only real troop types
    expect((await g.post('/heroes/team', { ids: ['dax'], troops: { oren: 'bow' } })).body.error).toBe(
      'bad_team',
    );
    expect((await g.post('/heroes/team', { ids: ['dax'], troops: { dax: 'pike' } })).status).toBe(400);
    const lineup = await g.post('/heroes/team', {
      ids: ['dax', 'oren'],
      troops: { dax: 'lance', oren: 'bow' },
    });
    expect(lineup.body.state.army).toMatchObject({
      team: ['dax', 'oren'],
      lineup: { dax: 'lance', oren: 'bow' },
    });
    // persisted
    const s = (await g.get('/me/sync')).body;
    expect(s.army).toMatchObject({
      leader: 'dax',
      team: ['dax', 'oren'],
      lineup: { dax: 'lance', oren: 'bow' },
    });
    expect(s.army.heroes.oren).toMatchObject({ lvl: 2, stars: 2 });
    expect(await audits(g, 'heroes.levelup')).toHaveLength(1);
  });
});

describe('troops', () => {
  it('trains in the War Camp and finishes only on server time', async () => {
    const g = await h.guest();
    await rich(g);
    expect((await g.post('/troops/train', { k: 'shield', tier: 0, n: 10 })).body.error).toBe('camp_required');
    await buildCamp(g);
    expect((await g.post('/troops/train', { k: 'shield', tier: 1, n: 10 })).body.error).toBe('tier_locked');
    const before = (await g.get('/me/sync')).body;
    const r = await g.post('/troops/train', { k: 'shield', tier: 0, n: 10 });
    expect(r.status).toBe(200);
    const ms = trainSeconds(0, 10, 1, false, P.troopTrainSecondsEach) * 1000;
    expect(r.body.result).toMatchObject({ k: 'shield', t: 0, n: 10, endAt: h.clock.t + ms });
    expect(before.city.wood - r.body.state.city.wood).toBe(60);
    expect(before.city.meat - r.body.state.city.meat).toBe(50);
    expect((await g.post('/troops/train', { k: 'bow', tier: 0, n: 1 })).body.error).toBe('train_busy');
    // the worker is asked to finish (and push) it at the end time
    expect(jobs).toContainEqual({ playerId: g.playerId, ref: 't:train', at: h.clock.t + ms });
    // a client clock a year ahead changes nothing
    const tampered = await h.call('GET', '/me/sync', g.token, undefined, {
      date: new Date(h.clock.t + 365 * 86400_000).toUTCString(),
    });
    expect(tampered.body.army.trainQ).not.toBeNull();
    await h.advance(ms - 1000, g);
    expect((await g.get('/me/sync')).body.army.trainQ).not.toBeNull();
    await h.advance(1000);
    const s = (await g.get('/me/sync')).body;
    expect(s.army.trainQ).toBeNull();
    expect(s.army.troops.shield[0]).toBe(GAME_DATA.troops.rules.starterTroops.shield + 10);
    expect(s.army.counts.trained).toBe(10);
    expect(s.stats.st2.trained).toBe(10);
    expect(s.events).toContainEqual({ type: 'army.trained', k: 'shield', t: 0, n: 10 });
    expect(s.events).toContainEqual({ type: 'timer.done', kind: 'train', ref: 'shield:0', lvl: 10 });
    expect(await audits(g, 'troops.train')).toHaveLength(1);
  });

  it('promotes troops a tier up on server time; saves with four tiers are padded', async () => {
    const g = await h.guest();
    await rich(g);
    await buildCamp(g, 3);
    // an old save: four counts per type
    await h.db.army.update({
      where: { playerId: g.playerId },
      data: { troops: { shield: [50, 0, 0, 0], lance: [20, 0, 0, 0], bow: [20, 0, 0, 0] } },
    });
    const s0 = (await g.get('/me/sync')).body;
    expect(s0.army.troops.shield).toEqual([50, 0, 0, 0, 0, 0]);
    expect((await g.post('/troops/promote', { k: 'shield', tier: 1, n: 5 })).body.error).toBe('tier_locked');
    expect((await g.post('/troops/promote', { k: 'shield', tier: 5, n: 5 })).status).toBe(400);
    const r = await g.post('/troops/promote', { k: 'shield', tier: 0, n: 80 });
    expect(r.status).toBe(200);
    const ms = Math.round(promoteSeconds(0, 50, 3, false, P.troopTrainSecondsEach) * 1000);
    expect(r.body.result).toMatchObject({ k: 'shield', t: 1, from: 0, n: 50, endAt: h.clock.t + ms });
    const c = promoteCost(0, 50);
    expect(s0.city.wood - r.body.state.city.wood).toBe(c.w);
    expect(r.body.state.army.troops.shield[0]).toBe(0);
    expect((await g.post('/troops/train', { k: 'bow', tier: 0, n: 1 })).body.error).toBe('train_busy');
    await h.advance(ms);
    const s = (await g.get('/me/sync')).body;
    expect(s.army.trainQ).toBeNull();
    expect(s.army.troops.shield).toEqual([0, 50, 0, 0, 0, 0]);
    expect(s.events).toContainEqual({ type: 'army.trained', k: 'shield', t: 1, n: 50, from: 0 });
    expect(await audits(g, 'troops.promote')).toHaveLength(1);
  });

  it('speeds up training with gems, once per Idempotency-Key', async () => {
    const g = await h.guest();
    await rich(g);
    await buildCamp(g);
    const r = await g.post('/troops/train', { k: 'lance', tier: 0, n: 60 });
    const remain = (r.body.result.endAt - h.clock.t) / 1000;
    expect(remain).toBeGreaterThan(CITY.speedups.freeSec);
    expect((await g.post('/build/speedup', { slot: 'train', kind: 'free' })).body.error).toBe('not_free_yet');
    expect((await g.post('/build/speedup', { slot: 'heal', kind: 'gem' })).body.error).toBe('no_timer');
    const k = key();
    const gems0 = r.body.state.player.gems;
    const sp = await g.post('/build/speedup', { slot: 'train', kind: 'gem' }, k);
    expect(sp.status).toBe(200);
    expect(sp.body.state.army.trainQ).toBeNull();
    expect(sp.body.state.army.troops.lance[0]).toBe(GAME_DATA.troops.rules.starterTroops.lance + 60);
    const paid = gems0 - sp.body.state.player.gems;
    // Chief XP from the 60 troops may level the Chief (+gems): the speed-up audit has the exact price
    const row = (await audits(g, 'speedup')).at(-1)!;
    expect(row.delta).toEqual({ g: -formula.speedUpGems(remain) });
    expect(paid).toBeLessThanOrEqual(formula.speedUpGems(remain));
    const replay = await g.post('/build/speedup', { slot: 'train', kind: 'gem' }, k);
    expect(replay.body.state.player.gems).toBe(sp.body.state.player.gems);
  });

  it('heals the wounded for 40% of wood and meat', async () => {
    const g = await h.guest();
    await rich(g);
    expect((await g.post('/troops/heal')).body.error).toBe('nothing_to_heal');
    await setArmy(g, { wounded: { shield: [0, 50, 0, 0], lance: [0, 0, 0, 0], bow: [0, 0, 0, 0] } });
    const before = (await g.get('/me/sync')).body;
    const r = await g.post('/troops/heal', {});
    expect(r.status).toBe(200);
    expect(before.city.wood - r.body.state.city.wood).toBe(Math.round(50 * 10 * 0.4));
    expect(before.city.meat - r.body.state.city.meat).toBe(Math.round(50 * 8 * 0.4));
    expect(r.body.state.army.wounded.shield[1]).toBe(0);
    expect((await g.post('/troops/heal')).body.error).toBe('heal_busy');
    await h.advance(r.body.result.totalMs);
    const s = (await g.get('/me/sync')).body;
    expect(s.army.troops.shield[1]).toBe(50);
    expect(s.events.some((e: { type: string }) => e.type === 'army.healed')).toBe(true);
  });
});

describe('big chests', () => {
  it('give 10 shards of the current banner hero (prototype openChest)', async () => {
    const g = await h.guest();
    const s0 = (await g.get('/me/sync')).body;
    const big = layout(s0.city.seed).chests.findIndex((c) => c.big);
    expect(big).toBeGreaterThanOrEqual(0);
    const row = await h.db.city.findUniqueOrThrow({ where: { playerId: g.playerId } });
    const spots = row.spots as { ch: Record<string, number> };
    spots.ch = { [String(big)]: 1 };
    await h.db.city.update({ where: { playerId: g.playerId }, data: { spots } });
    h.clock.t += 5_000;
    const r = await g.post('/city/harvest', { seq: 1, chests: [big] });
    const banner = r.body.state.army.banner;
    expect(r.body.result.chests[0].reward.sh).toEqual({ [banner]: CITY.chests.big.bannerShards });
    expect(r.body.state.army.heroes[banner]).toMatchObject({
      stars: 0,
      shards: CITY.chests.big.bannerShards,
    });
  });
});

describe('expedition & AFK', () => {
  it('needs a team and energy; battles with server RNG, replayable by key', async () => {
    const g = await h.guest();
    await h.db.hero.deleteMany({ where: { playerId: g.playerId } });
    await h.db.playerMeta.update({ where: { playerId: g.playerId }, data: { leaderHeroId: null, team: [] } });
    expect((await g.post('/expedition/battle')).body.error).toBe('idempotency_required');
    expect((await g.post('/expedition/battle', {}, key())).body.error).toBe('no_team');
    await giveHero(g, 'sera', 60, 5);
    const k = key();
    const r = await g.post('/expedition/battle', {}, k);
    expect(r.status).toBe(200);
    const res = r.body.result;
    expect(res).toMatchObject({
      stage: 1,
      team: ['sera'],
      teamPow: heroPow('sera', 60, 5),
      enemyPow: stagePow(1),
    });
    // far stronger than stage 1: a sure win
    expect(res).toMatchObject({ chance: 1, win: true });
    expect(r.body.state.army.energy).toBe(9);
    expect(r.body.state.army.stage).toBe(2);
    expect(res.reward).toMatchObject({ t: 12, g: 5, xp: GAME_DATA.chief.xpSources.expWins });
    const again = await g.post('/expedition/battle', {}, k);
    expect(again.body.result).toEqual(res);
    expect(again.body.state.army.energy).toBe(9);
    const rows = await audits(g, 'expedition.battle');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.delta).toMatchObject({ stage: 1, win: res.win });
    expect(rows[0]!.ref).toMatch(/^seed:\d+$/);
  });

  it('regenerates energy on the pacing clock', async () => {
    const g = await h.guest();
    await giveHero(g, 'bram');
    await setArmy(g, { energy: 0, energyAt: new Date(h.clock.t) });
    expect((await g.post('/expedition/battle', {}, key())).body.error).toBe('no_energy');
    await h.advance(P.energyRegenSec * 1000 * 3 + 10, g);
    expect((await g.get('/me/sync')).body.army.energy).toBe(3);
  });

  it('collects AFK loot capped at the production 12 h', async () => {
    const g = await h.guest();
    const r0 = await g.post('/afk/collect', {}, key());
    expect(r0.body.error).toBe('nothing_to_collect');
    await setArmy(g, { stage: 2, afkAt: new Date(h.clock.t) });
    h.clock.t += 20 * 3600_000;
    const s0 = (await g.get('/me/sync')).body;
    const r = await g.post('/afk/collect', {}, key());
    expect(r.status).toBe(200);
    expect(r.body.result.hours).toBe(P.afkMaxHours);
    const per = GAME_DATA.afkCamp.perHourPerStage;
    expect(r.body.result.loot).toEqual({
      w: per.wood * 2 * 12,
      c: per.coal * 2 * 12,
      m: per.meat * 2 * 12,
      t: per.tomes * 2 * 12,
      a: per.alloy * 2 * 12,
    });
    expect(r.body.state.inventory.alloy - s0.inventory.alloy).toBe(per.alloy * 2 * 12);
    expect(r.body.state.army.afkAt).toBe(h.clock.t);
    expect((await audits(g, 'afk.collect'))[0]!.delta).toMatchObject({ a: per.alloy * 2 * 12 });
  });
});

describe('gear, pets, skins', () => {
  it('upgrades gear with alloy and coal, idempotently', async () => {
    const g = await h.guest();
    expect((await g.post('/gear/upgrade', { slot: 'hood' })).body.error).toBe('not_enough_alloy');
    await rich(g);
    const k = key();
    const r = await g.post('/gear/upgrade', { slot: 'hood' }, k);
    expect(r.body.result).toEqual({ slot: 'hood', lvl: 1 });
    expect(r.body.state.army.gear.hood).toBe(1);
    const again = await g.post('/gear/upgrade', { slot: 'hood' }, k);
    expect(again.body.state.army.gear.hood).toBe(1);
    expect(again.body.state.inventory.alloy).toBe(r.body.state.inventory.alloy);
    expect((await audits(g, 'gear.upgrade'))[0]!.delta).toEqual({ a: -10, c: -30 });
    expect((await g.post('/gear/upgrade', { slot: 'cape' })).status).toBe(400);
    await setArmy(g, { gear: { hood: 40, coat: 0, gloves: 0, charm: 0, boots: 0, belt: 0 } });
    expect((await g.post('/gear/upgrade', { slot: 'hood' }, key())).body.error).toBe('gear_max');
  });

  it('feeds, adopts and uses pets with server cooldowns', async () => {
    const g = await h.guest();
    await rich(g);
    const f = await g.post('/pets/feed', { id: 'fox' });
    expect(f.body.state.army.pets.fox.lv).toBe(2);
    expect(f.body.state.inventory.petFood).toBe(10_000 - 10);
    const w0 = f.body.state.city.wood;
    const s = await g.post('/pets/skill', { id: 'fox' }, key());
    expect(s.body.result.reward).toEqual({ w: 500, c: 500 });
    expect(s.body.state.city.wood - w0).toBeGreaterThanOrEqual(500);
    expect(s.body.state.army.pets.fox.readyAt).toBe(h.clock.t + GAME_DATA.pets.fox.cd * 1000);
    expect((await g.post('/pets/skill', { id: 'fox' }, key())).body.error).toBe('cooldown');
    expect((await g.post('/pets/skill', { id: 'owl' }, key())).body.error).toBe('pet_not_owned');
    const ad = await g.post('/pets/adopt', { id: 'hound' }, key());
    expect(ad.body.state.army.pets.hound).toEqual({ lv: 1, readyAt: 0 });
    expect(ad.body.state.player.gems).toBe(100_000 - 980);
    expect((await g.post('/pets/adopt', { id: 'hound' }, key())).body.error).toBe('pet_owned');
    const wc = await g.post('/pets/skill', { id: 'hound' }, key());
    expect(wc.body.state.army.warcry).toBe(true);
  });

  it('buys and wears outfits; the Ember Lord is a top-up gift', async () => {
    const g = await h.guest();
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 500 } });
    const b = await g.post('/skins/buy', { id: 'pine' }, key());
    expect(b.body.state.army).toMatchObject({ skin: 'pine', skins: ['frost', 'pine'] });
    expect(b.body.state.player.gems).toBe(20);
    expect((await g.post('/skins/buy', { id: 'ember' }, key())).body.error).toBe('skin_gift_only');
    expect((await g.post('/skins/buy', { id: 'aurora' }, key())).body.error).toBe('not_enough_gems');
    expect((await g.post('/skins/wear', { id: 'aurora' })).body.error).toBe('skin_not_owned');
    expect((await g.post('/skins/wear', { id: 'frost' })).body.state.army.skin).toBe('frost');
  });

  it('M10 outfits: a new epic for gems, legendaries only in their bundle, the Colossus cap', async () => {
    const g = await h.guest();
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 3000 } });
    const cap0 = (await g.get('/me/sync')).body.alliance.colossus.cap as number;
    expect((await g.post('/skins/buy', { id: 'phoenix' }, key())).body.error).toBe('skin_bundle_only');
    const b = await g.post('/skins/buy', { id: 'solstice' }, key());
    expect(b.body.state.army).toMatchObject({ skin: 'solstice', skins: ['frost', 'solstice'] });
    expect(b.body.state.player.gems).toBe(3000 - 2280);
    // Solstice Blade: +25% Chief damage raises the Colossus cap
    expect((await g.get('/me/sync')).body.alliance.colossus.cap).toBeGreaterThan(cap0);
  });

  it('hero outfits: bought for gems by the hero owner, worn, saved, replayed once', async () => {
    const g = await h.guest();
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 3000 } });
    const s0 = (await g.get('/me/sync')).body;
    expect(s0.army).toMatchObject({ heroSkins: [], heroLook: {} });
    expect((await g.post('/heroskins/buy', { id: 'dax_lava' }, key())).body.error).toBe('hero_not_owned');
    await giveHero(g, 'dax');
    const pow0 = (await g.get('/me/sync')).body.army.power.total as number;
    const k = key();
    const b = await g.post('/heroskins/buy', { id: 'dax_lava' }, k);
    expect(b.body.state.army).toMatchObject({ heroSkins: ['dax_lava'], heroLook: { dax: 'dax_lava' } });
    expect(b.body.state.player.gems).toBe(3000 - 1280);
    // a retry with the same key charges once
    const r = await g.post('/heroskins/buy', { id: 'dax_lava' }, k);
    expect(r.body.state.player.gems).toBe(3000 - 1280);
    expect((await g.post('/heroskins/buy', { id: 'dax_lava' }, key())).body.error).toBe('skin_owned');
    expect((await g.post('/heroskins/buy', { id: 'nope' }, key())).status).toBe(400);
    // the worn outfit adds Hero Power; the row keeps what was bought and worn
    const s1 = (await g.get('/me/sync')).body;
    expect(s1.army.power.total).toBeGreaterThan(pow0);
    expect((await h.db.army.findUnique({ where: { playerId: g.playerId } }))?.heroSkins).toEqual({
      own: ['dax_lava'],
      wear: { dax: 'dax_lava' },
    });
    expect((await g.post('/heroskins/wear', { hero: 'sera', id: 'dax_lava' })).body.error).toBe(
      'bad_request',
    );
    const off = await g.post('/heroskins/wear', { hero: 'dax', id: null });
    expect(off.body.state.army.heroLook).toEqual({});
    expect((await g.get('/me/sync')).body.army.power.total).toBe(pow0);
    const on = await g.post('/heroskins/wear', { hero: 'dax', id: 'dax_lava' });
    expect(on.body.state.army.heroLook).toEqual({ dax: 'dax_lava' });
    // an old or edited row: unknown ids are dropped
    await setArmy(g, { heroSkins: { own: ['dax_lava', 'zzz'], wear: { dax: 'dax_lava', nobody: 'x' } } });
    expect((await g.get('/me/sync')).body.army).toMatchObject({
      heroSkins: ['dax_lava'],
      heroLook: { dax: 'dax_lava' },
    });
  });
});

describe('combat boosts (M10)', () => {
  it('buys with gems, uses one, adds time, and refuses a weaker one; a replay charges once', async () => {
    const g = await h.guest();
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 1000 } });
    const k = key();
    const b = await g.post('/boosts/buy', { id: 'horn', n: 2 }, k);
    expect(b.body.result).toEqual({ id: 'horn', held: 2 });
    expect(b.body.state.player.gems).toBe(700);
    // the same Idempotency-Key answers the same and charges nothing more
    const again = await g.post('/boosts/buy', { id: 'horn', n: 2 }, k);
    expect(again.body.result).toEqual({ id: 'horn', held: 2 });
    expect((await g.get('/me/sync')).body.player.gems).toBe(700);
    expect((await g.post('/boosts/buy', { id: 'horn', n: 11 }, key())).status).toBe(400);
    expect((await g.post('/boosts/buy', { id: 'nope', n: 1 }, key())).status).toBe(400);
    expect((await g.post('/boosts/buy', { id: 'banner', n: 2 }, key())).body.error).toBe('not_enough_gems');
    const u = await g.post('/boosts/use', { id: 'horn' }, key());
    expect(u.body.result).toMatchObject({ id: 'horn', kind: 'atk', v: 0.1 });
    const until = u.body.result.until as number;
    expect(u.body.state.army.items).toEqual({ horn: 1 });
    expect(u.body.state.army.boosts.atk).toEqual({ v: 0.1, until });
    const u2 = await g.post('/boosts/use', { id: 'horn' }, key());
    expect(u2.body.result.until).toBe(until + 3_600_000);
    expect(u2.body.state.army.items).toEqual({});
    expect((await g.post('/boosts/use', { id: 'horn' }, key())).body.error).toBe('boost_none');
    // kept across requests
    expect((await g.get('/me/sync')).body.army.boosts.atk.until).toBe(until + 3_600_000);
  });

  it("Chief's Fury raises the Colossus cap while it runs", async () => {
    const g = await h.guest();
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 500 } });
    const cap0 = (await g.get('/me/sync')).body.alliance.colossus.cap as number;
    await g.post('/boosts/buy', { id: 'fury', n: 1 }, key());
    const u = await g.post('/boosts/use', { id: 'fury' }, key());
    expect(u.body.state.alliance.colossus.cap).toBeGreaterThan(cap0 * 1.3);
  });
});

describe('leader ultimate', () => {
  it('needs a leader, refuels with Oren and enforces the cooldown on the server', async () => {
    const g = await h.guest();
    await h.db.playerMeta.update({ where: { playerId: g.playerId }, data: { leaderHeroId: null } });
    await h.db.hero.deleteMany({ where: { playerId: g.playerId } });
    expect((await g.post('/city/skill', { id: 'ult' })).body.error).toBe('hero_not_owned');
    await giveHero(g, 'oren');
    await h.db.city.update({ where: { playerId: g.playerId }, data: { fuel: 2, coal: 0 } });
    const r = await g.post('/city/skill', { id: 'ult' });
    expect(r.body.result).toMatchObject({
      id: 'ult',
      hero: 'oren',
      until: h.clock.t + CITY.skills.ult.cd * 1000,
    });
    expect(r.body.state.city.fuel).toBe(fuelMax(1));
    expect((await g.post('/city/skill', { id: 'ult' })).body.error).toBe('cooldown');
    await h.advance(CITY.skills.ult.cd * 1000, g);
    expect((await g.post('/city/skill', { id: 'ult' })).status).toBe(200);
  });

  it('rushes timers with Dax and cures the sick with Lyra', async () => {
    const g = await h.guest();
    await h.db.city.update({ where: { playerId: g.playerId }, data: { wood: 1e6, coal: 1e6, meat: 1e6 } });
    await giveHero(g, 'dax');
    const b = await g.post('/build/start', { slot: 'furnace' });
    const end0 = b.body.result.endsAt;
    const r = await g.post('/city/skill', { id: 'ult' });
    const f = r.body.state.buildings.find((x: { slot: string }) => x.slot === 'furnace');
    if (end0 - h.clock.t > 60_000) expect(f.buildEndsAt).toBe(end0 - 60_000);
    else expect(f.lvl).toBe(2);
    const l = await h.guest();
    await giveHero(l, 'lyra');
    await h.db.survivor.create({
      data: {
        cityId: l.playerId,
        idx: 0,
        name: 'Ada',
        trait: 'Strong',
        job: 'wood',
        sickUntil: new Date(h.clock.t + 60_000),
      },
    });
    const c = await l.post('/city/skill', { id: 'ult' });
    expect(c.body.state.survivors[0].sickUntil).toBeNull();
  });
});

describe('Chief level', () => {
  it('turns city progress into XP, levels up with gems and alloy, and the owl arrives by mail', async () => {
    const g = await h.guest();
    const s0 = (await g.get('/me/sync')).body;
    const row = await h.db.city.findUniqueOrThrow({ where: { playerId: g.playerId } });
    const stats = row.stats as Record<string, number>;
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: { stats: { ...stats, wood: (stats.wood ?? 0) + 200 } },
    });
    const s1 = (await g.get('/me/sync')).body;
    expect(s1.events).toContainEqual({ type: 'chief.level', lv: 2, reward: { g: 20, a: 10 }, owl: false });
    expect(s1.army).toMatchObject({ chiefLv: 2, chiefXp: 200 - xpNeed(1) });
    expect(s1.player.gems - s0.player.gems).toBe(20);
    expect(s1.inventory.alloy - s0.inventory.alloy).toBe(10);
    expect((await audits(g, 'chief.level'))[0]!.delta).toEqual({ g: 20, a: 10 });
    // Lv.4 → 5 unlocks the Frost Owl
    await h.db.playerMeta.update({
      where: { playerId: g.playerId },
      data: { chiefLv: 4, chiefXp: xpNeed(4) - 5 },
    });
    await h.db.city.update({
      where: { playerId: g.playerId },
      data: { stats: { ...stats, wood: (stats.wood ?? 0) + 210 } },
    });
    const s2 = (await g.get('/me/sync')).body;
    expect(s2.events).toContainEqual({ type: 'chief.level', lv: 5, reward: { g: 50, a: 25 }, owl: true });
    expect(s2.army.pets.owl).toEqual({ lv: 1, readyAt: 0 });
    const mails = await h.db.mail.findMany({ where: { playerId: g.playerId, title: 'mail.owl.title' } });
    expect(mails).toHaveLength(1);
  });

  it('counts the Chief level, heroes and gear in the profile power', async () => {
    const g = await h.guest();
    await giveHero(g, 'sera', 5, 2);
    await setArmy(g, { gear: { ...newArmy(0).gear, hood: 3 } });
    const s = (await g.get('/me/sync')).body;
    expect(s.army.power.heroes).toBe(heroPow('sera', 5, 2) * 4);
    expect(s.army.power.gear).toBe(3 * 60);
    expect(s.army.power.pets).toBe(90);
    expect(s.army.power.chief).toBe(200 * s.army.chiefLv);
  });
});
