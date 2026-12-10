import { describe, expect, it } from 'vitest';
import { ARMY, CITY, GAME_DATA, t } from '@thawline/content';
import {
  armyBonus,
  grantHero as armyGrantHero,
  heroMul,
  mulberry32,
  promoteCost,
  starUpShards,
} from '@thawline/shared';
import {
  BATTLE_TICKS,
  afkView,
  battleScript,
  battleView,
  beastSquad,
  lineupView,
  campCaps,
  heroCards,
  heroDetail,
  heroDotOn,
  heroSquad,
  leadBonus,
  heroOdds,
  oddsRows,
  oddsText,
  pickCards,
  pickHero,
  powerParts,
  pullsToBanner,
  rivalSquad,
  squadSize,
  stageBeasts,
  stageRewards,
  staminaNextSec,
  strongestTeam,
  swapSlot,
  teamSlots,
  tenPullSaving,
  togglePick,
  trainView,
  promoteView,
  typeTotals,
} from '../src/hud/army-model';
import { bestRarity } from '../src/hud/screens/heroes';
import { powerBreakdown } from '../src/hud/model';
import { LocalArmyPort } from '../src/net/army-port';
import { applyServerState } from '../src/net/reconcile';
import { useSkill } from '../src/sim/actions';
import { Fx } from '../src/render/world/fx';
import { chiefMul, leaderMul, recruitMarch, updArmy } from '../src/sim/army';
import { City } from '../src/sim/city';
import { localColossusCap } from '../src/sim/colossus';
import { nullPresenter, type MarchOrder, type Presenter } from '../src/sim/presenter';
import { restore, snapshot } from '../src/sim/save';
import { grantHero, spawnWolf } from '../src/sim/systems';
import type { CityAction } from '../src/sim/types';
import { payloadOf } from './support/payload';

const T0 = 1_780_000_000_000;

function setup(seed = 99) {
  const toasts: string[] = [];
  const banners: string[] = [];
  const fx: Presenter = {
    ...nullPresenter(),
    toast: (h) => void toasts.push(h),
    banner: (t) => void banners.push(t),
  };
  const c = new City(seed, fx, 'production');
  const clock = { now: T0 };
  c.now = () => clock.now;
  c.army.afkAt = T0;
  c.army.energyAt = T0;
  return { c, toasts, banners, clock };
}

const buildCamp = (c: City, lvl = 1) => {
  const b = c.B.camp!;
  b.built = true;
  b.lvl = lvl;
};

// ------------------------------------------------------------------ view-models

describe('army view-models', () => {
  it('lists every hero with ownership, stars, shards and the leader', () => {
    const { c } = setup();
    armyGrantHero(c.army, 'sera');
    c.army.heroes.kaia = { lvl: 1, stars: 0, shards: 7 };
    const cards = heroCards(c.army);
    expect(cards.map((h) => h.id)).toEqual(Object.keys(GAME_DATA.heroes));
    expect(cards.find((h) => h.id === 'sera')).toMatchObject({ owned: true, stars: 1, leader: true });
    expect(cards.find((h) => h.id === 'kaia')).toMatchObject({ owned: false, shards: 7 });
    expect(pickHero(c.army)).toBe('sera');
    expect(pickHero(c.army, 'nika')).toBe('nika');
    expect(pickHero(c.army, 'nobody')).toBe('sera');
  });

  it('hero detail gates level up on tomes and the cap, star up on shards', () => {
    const { c } = setup();
    armyGrantHero(c.army, 'bram');
    let d = heroDetail(c.army, 'bram', 7);
    expect(d.tomeCost).toBe(8);
    expect(d.canLevel).toBe(false);
    expect(heroDetail(c.army, 'bram', 8).canLevel).toBe(true);
    c.army.heroes.bram!.lvl = d.cap;
    expect(heroDetail(c.army, 'bram', 1e6)).toMatchObject({ atCap: true, canLevel: false });
    expect(d.starNeed).toBe(starUpShards(1));
    c.army.heroes.bram!.shards = starUpShards(1);
    d = heroDetail(c.army, 'bram', 0);
    expect(d.canStar).toBe(true);
    expect(heroDotOn(c.army, 0, 0)).toBe(true);
    c.army.heroes.bram!.stars = 5;
    expect(heroDetail(c.army, 'bram', 0)).toMatchObject({ starNeed: null, canStar: false });
  });

  it('shows the published odds', () => {
    const s = oddsText(321);
    expect(s).toContain('SSR 5%');
    expect(s).toContain('SR 35%');
    expect(s).toContain('R 60%');
    expect(s).toContain('50 pulls');
    expect(s).toContain('Gems: 321');
  });

  it("each hero's own chance: the banner takes its share of SSR, the rest split evenly", () => {
    const o = heroOdds('kaia');
    const sum = Object.values(o).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 9);
    // four SSRs (the banner takes 70% of the 5%), six SRs and five Rs
    expect(o.kaia).toBeCloseTo(0.035, 9);
    expect(o.sera).toBeCloseTo(0.015 / 3, 9);
    expect(o.kenji).toBeCloseTo(0.015 / 3, 9);
    expect(o.bram).toBeCloseTo(0.35 / 6, 9);
    expect(o.oren).toBeCloseTo(0.6 / 5, 9);
    expect(heroOdds('sera').sera).toBeCloseTo(0.035, 9);
  });

  it('the rates table lists every rarity with its heroes, banner first', () => {
    const rows = oddsRows('kaia');
    expect(rows.map((r) => [r.rar, r.p])).toEqual([
      ['SSR', '5%'],
      ['SR', '35%'],
      ['R', '60%'],
    ]);
    expect(rows[0]!.heroes.map((h) => [h.id, h.p, h.banner])).toEqual([
      ['kaia', '3.5%', true],
      ['sera', '0.5%', false],
      ['kenji', '0.5%', false],
      ['solenne', '0.5%', false],
    ]);
    expect(rows[1]!.heroes.map((h) => h.p)).toEqual(Array(6).fill('5.8%'));
    expect(rows[2]!.heroes.map((h) => h.p)).toEqual(Array(5).fill('12%'));
    expect(rows.flatMap((r) => r.heroes)).toHaveLength(Object.keys(GAME_DATA.heroes).length);
  });

  it('pity counts down to the banner hero; ten at once saves 10%; the reveal takes the best rarity', () => {
    expect(pullsToBanner(0)).toBe(50);
    expect(pullsToBanner(49)).toBe(1);
    expect(pullsToBanner(80)).toBe(1);
    expect(tenPullSaving()).toBe(10);
    expect(bestRarity(['dax', 'oren'])).toBe('R');
    expect(bestRarity(['dax', 'nika'])).toBe('SR');
    expect(bestRarity(['bram', 'kaia', 'dax'])).toBe('SSR');
  });

  it('team slots fill from the strongest heroes and a tap cycles to the next free hero', () => {
    const { c } = setup();
    expect(teamSlots(c.army)).toEqual([null, null, null]);
    expect(swapSlot(c.army, 0)).toBeNull();
    for (const id of ['sera', 'bram', 'nika', 'dax'] as const) armyGrantHero(c.army, id);
    expect(teamSlots(c.army)).toEqual(['sera', 'bram', 'nika']);
    const next = swapSlot(c.army, 2)!;
    expect(next).toEqual(['sera', 'bram', 'dax']);
    c.army.team = ['sera'];
    expect(swapSlot(c.army, 1)).toEqual(['sera', 'bram']);
  });

  it('the team picker: tap to add while there is room, tap again to take out; strongest suggestion', () => {
    expect(togglePick([], 'sera')).toEqual(['sera']);
    expect(togglePick(['sera', 'bram'], 'nika')).toEqual(['sera', 'bram', 'nika']);
    expect(togglePick(['sera', 'bram', 'nika'], 'dax')).toEqual(['sera', 'bram', 'nika']); // full
    expect(togglePick(['sera', 'bram', 'nika'], 'bram')).toEqual(['sera', 'nika']);
    const { c } = setup();
    for (const id of ['sera', 'bram', 'nika', 'dax'] as const) armyGrantHero(c.army, id);
    c.army.heroes.dax!.lvl = 40; // the strongest now
    expect(strongestTeam(c.army)[0]).toBe('dax');
    expect(strongestTeam(c.army)).toHaveLength(3);
    const cards = pickCards(c.army, ['bram', 'dax']);
    expect(cards.map((k) => k.id)).toHaveLength(4); // every owned hero, strongest first
    expect(cards[0]!.id).toBe('dax');
    expect(cards.find((k) => k.id === 'bram')!.pick).toBe(1);
    expect(cards.find((k) => k.id === 'dax')!.pick).toBe(2);
    expect(cards.find((k) => k.id === 'sera')!.pick).toBe(0);
    expect(cards.every((k, i) => i === 0 || cards[i - 1]!.pow >= k.pow)).toBe(true);
  });

  it('battle view compares team power with the stage beasts', () => {
    const { c } = setup();
    armyGrantHero(c.army, 'sera');
    const v = battleView(c.army, 0, c.pacing);
    expect(v).toMatchObject({ stage: 1, boss: false, energy: 10, cap: 10, canBattle: true });
    expect(v.teamPow).toBeGreaterThan(0);
    expect(stageBeasts(1)).toEqual(['wolf', 'wolf', 'wolf']);
    expect(stageBeasts(4)).toEqual(['wolf', 'wolf', 'wraith']);
    expect(stageBeasts(5)).toEqual(['titan', 'wraith', 'wolf']);
  });

  it('expedition screen helpers: stage rewards, one enemy per beast kind and the next Stamina point', () => {
    expect(stageRewards(4)).toEqual({ t: 18, g: 5, sh: 0 });
    expect(stageRewards(5)).toEqual({ t: 20, g: 25, sh: 5 });
    const { c } = setup();
    const A = c.army;
    // packs of one kind show as one enemy with their numbers added up
    const one = lineupView(A, A.team, {}, 1).beasts;
    expect(one.map((b) => [b.kind, b.n])).toEqual([['wolf', 3]]);
    expect(one[0]!.nums.troops).toBe(beastSquad('wolf', 1).size * 3);
    expect(lineupView(A, A.team, {}, 4).beasts.map((b) => [b.kind, b.n])).toEqual([
      ['wolf', 2],
      ['wraith', 1],
    ]);
    A.energy = 10;
    expect(staminaNextSec(A, 10, 90, T0)).toBe(0);
    A.energy = 4;
    A.energyAt = T0;
    expect(staminaNextSec(A, 10, 90, T0 + 30_000)).toBe(60);
    expect(staminaNextSec(A, 10, 90, T0 + 200_000)).toBe(0);
  });

  it('on the battle stage every hero leads a squad of their troops; beasts bring a pack', () => {
    const { c } = setup();
    // starter troops: 100 Shieldwall, 80 Lancers, 80 Crossbows, all Recruits
    expect(heroSquad(c.army, 'bram')).toEqual({
      lead: { kind: 'hero', id: 'bram' },
      troop: 'shield',
      tier: 0,
      size: squadSize(100),
    });
    expect(heroSquad(c.army, 'sera')).toMatchObject({ troop: 'lance', tier: 0, size: squadSize(80) });
    expect(heroSquad(c.army, 'kaia')).toMatchObject({ troop: 'bow' });
    // the best tier owned sets the armour; the count sets the squad (3 to 7)
    c.army.troops.bow = [0, 0, 5, 0];
    expect(heroSquad(c.army, 'oren')).toMatchObject({ troop: 'bow', tier: 2, size: 3 });
    c.army.troops.shield = [400, 0, 0, 2];
    expect(heroSquad(c.army, 'dax')).toMatchObject({ tier: 3, size: 7 });
    // Legends wear the top armour
    c.army.troops.shield = [0, 0, 0, 0, 0, 9];
    expect(heroSquad(c.army, 'dax')).toMatchObject({ tier: 5 });
    expect([0, 20, 60, 110, 5000].map(squadSize)).toEqual([3, 3, 5, 7, 7]);
    expect(beastSquad('wolf', 1)).toEqual({
      lead: { kind: 'beast', beast: 'wolf' },
      troop: 'wolf',
      tier: 0,
      size: 3,
    });
    expect(beastSquad('wraith', 9)).toMatchObject({ troop: 'wisp', size: 5 });
    expect(beastSquad('titan', 40)).toMatchObject({ troop: 'golem', size: 6 });
    expect(rivalSquad('nika', 25)).toMatchObject({ troop: 'lance', tier: 2, size: 5 });
  });

  it('the battle animation replays the same from a seed and ends with the loser down', () => {
    const a = battleScript(12345, true, 3, 3);
    const b = battleScript(12345, true, 3, 3);
    expect(a).toEqual(b);
    expect(a.hits).toHaveLength(BATTLE_TICKS);
    expect(a.hp.enemy).toEqual([0, 0, 0]);
    for (const v of a.hp.ally) expect(v).toBeGreaterThanOrEqual(12);
    const l = battleScript(777, false, 2, 3);
    expect(l.hp.ally).toEqual([0, 0]);
    expect(battleScript(778, false, 2, 3)).not.toEqual(l);
  });

  it('AFK camp and training views follow the shared rules', () => {
    const { c } = setup();
    expect(afkView(c.army, T0, 8)).toMatchObject({ any: false, full: false });
    const v = afkView(c.army, T0 + 9 * 3_600_000, 8);
    expect(v).toMatchObject({ full: true, pct: 100, any: true, bonus: 0 });
    // the rates per hour behind every reward tile; a Scout Outpost adds its bonus to each
    expect(Object.keys(v.rate).sort()).toEqual(['a', 'c', 'm', 't', 'w']);
    expect(v.rate.t).toBeGreaterThan(0);
    const o = afkView(c.army, T0 + 3_600_000, 8, 2);
    expect(o.bonus).toBeGreaterThan(0);
    expect(o.rate.w / v.rate.w).toBeCloseTo(1 + o.bonus / 100);
    const tv = trainView(1, false, c.pacing, null, null);
    expect(tv).toMatchObject({ tier: 0, unlocked: 1, max: 140, n: 140 });
    expect(tv.cost.w).toBeGreaterThan(0);
    expect(trainView(1, false, c.pacing, 3, 999)).toMatchObject({ tier: 0, n: 140 });
    expect(trainView(15, false, c.pacing, null, null)).toMatchObject({ tier: 5, unlocked: 6 });
  });

  it('the promotion box picks a step with troops and an unlocked tier above it', () => {
    const { c } = setup();
    const tr = c.army.troops; // 100 / 80 / 80 Recruits
    // camp Lv.1: Veterans are locked, so nothing can move up yet
    const locked = promoteView(tr, 'shield', 1, false, c.pacing, null, null);
    expect(locked).toMatchObject({ from: null, why: 'top', nextCamp: 3, n: 0 });
    expect(locked.steps).toHaveLength(5);
    expect(locked.steps[0]).toEqual({ from: 0, own: 100, needCamp: 3 });
    // camp Lv.3: Recruits → Veterans, for the difference in cost
    const v = promoteView(tr, 'shield', 3, false, c.pacing, null, 30);
    expect(v).toMatchObject({ from: 0, why: null, n: 30, max: 100, gain: { atk: 6, hp: 18 } });
    expect(v.cost).toEqual(promoteCost(0, 30));
    expect(v.seconds).toBeGreaterThan(0);
    // a step with no troops falls back to one that has them
    expect(promoteView(tr, 'shield', 6, false, c.pacing, 1, null).from).toBe(0);
    // nobody of the type at all; everyone already a Legend
    const none = { shield: [0, 0, 0, 0, 0, 0], lance: [0, 0, 0, 0, 0, 0], bow: [0, 0, 0, 0, 0, 0] };
    expect(promoteView(none, 'bow', 15, false, c.pacing, null, null).why).toBe('none');
    none.bow[5] = 4;
    expect(promoteView(none, 'bow', 15, false, c.pacing, null, null).why).toBe('max');
  });

  it("the War Camp shows its capacities and every type's attack and health", () => {
    const { c } = setup();
    c.army.chiefLv = 3;
    c.army.troops = { shield: [100, 10, 0, 0], lance: [0, 0, 5, 0], bow: [0, 0, 0, 0] };
    const cap = campCaps(c.army, 4);
    const R = ARMY.troops;
    expect(cap).toEqual({
      inCamp: 115,
      army: R.marchCap.base + 4 * R.marchCap.perCamp + 3 * R.marchCap.perChief,
      batch: R.batch.base + 4 * R.batch.perCamp,
      armyPerCamp: R.marchCap.perCamp,
      armyPerChief: R.marchCap.perChief,
      batchPerCamp: R.batch.perCamp,
    });
    // the slider in the camp stops at the batch capacity
    expect(trainView(4, false, c.pacing, 0, 1e6).max).toBe(cap.batch);
    const T = GAME_DATA.troops.tiers;
    const tot = typeTotals(c.army.troops);
    expect(tot.shield).toEqual({
      n: 110,
      atk: 100 * T[0]!.atk + 10 * T[1]!.atk,
      hp: 100 * T[0]!.hp + 10 * T[1]!.hp,
    });
    expect(tot.lance).toEqual({ n: 5, atk: 5 * T[2]!.atk, hp: 5 * T[2]!.hp });
    expect(tot.bow).toEqual({ n: 0, atk: 0, hp: 0 });
    // heroes in the team picker: the troops they lead and their bonus as a leader
    expect(leadBonus(c.army, 'kaia')).toEqual({ atk: 0, hp: 0 });
    armyGrantHero(c.army, 'kaia');
    const kaia = pickCards(c.army, []).find((k) => k.id === 'kaia')!;
    expect(kaia.troop).toBe('bow');
    expect(kaia.bonus.atk).toBeGreaterThan(kaia.bonus.hp);
    expect(kaia.bonus).toEqual(leadBonus(c.army, 'kaia'));
  });

  it('power parts add up to the total', () => {
    const { c } = setup();
    const b = powerBreakdown(c);
    const parts = powerParts(b);
    expect(parts.reduce((a, p) => a + p.v, 0)).toBe(b.total);
    expect(parts.every((p) => p.pct >= 0 && p.pct <= 100)).toBe(true);
  });
});

// ------------------------------------------------------------------ local play

describe('LocalArmyPort', () => {
  it('recruits with the seeded local RNG, spending gems and saving', async () => {
    const { c } = setup();
    let saves = 0;
    const port = new LocalArmyPort(c, () => saves++, mulberry32(7));
    c.gems = 100;
    const r = await port.recruit(1);
    expect(r.ids).toHaveLength(1);
    expect(r.news).toEqual([true]);
    expect(GAME_DATA.heroes[r.ids[0]!].rar).not.toBe('SSR');
    expect(c.gems).toBe(0);
    expect(c.heroes.has(r.ids[0]!)).toBe(true);
    expect(c.hero).toBe(r.ids[0]);
    expect(saves).toBe(1);
    await expect(port.recruit(1)).rejects.toThrow('not_enough_gems');
  });

  it('refuses an action with a translated toast and no change', () => {
    const { c, toasts } = setup();
    const port = new LocalArmyPort(c, () => undefined, mulberry32(1));
    expect(port.act({ t: 'heroes.levelup', id: 'sera' })).toBeNull();
    expect(toasts.at(-1)).toBe(t('net.error.hero_not_owned'));
    expect(port.act({ t: 'troops.train', k: 'shield', tier: 0, n: 10 })).toBeNull();
    expect(toasts.at(-1)).toBe(t('net.error.camp_required'));
  });

  it('trains troops, finishes them on time with a toast, and speeds the queue up', () => {
    const { c, toasts, clock } = setup();
    buildCamp(c);
    c.wood = c.coal = c.meat = 1e6;
    const port = new LocalArmyPort(c, () => undefined, mulberry32(1));
    const before = c.army.troops.shield[0]!;
    const q = port.act<{ endAt: number }>({ t: 'troops.train', k: 'shield', tier: 0, n: 10 })!;
    expect(c.army.trainQ).not.toBeNull();
    expect(c.wood).toBeLessThan(1e6);
    clock.now = q.endAt;
    c.armyT = 0;
    updArmy(c, 0.1);
    expect(c.army.trainQ).toBeNull();
    expect(c.army.troops.shield[0]).toBe(before + 10);
    expect(toasts.some((h) => h.includes('10') && h.includes('trained'))).toBe(true);
    // queue speed-ups: a 5-minute item takes time off the queue
    port.act({ t: 'troops.train', k: 'bow', tier: 0, n: 60 });
    c.sp5 = 1;
    const end = c.army.trainQ!.endAt;
    expect(port.speedup('train', 's5')).toBe(true);
    expect(c.sp5).toBe(0);
    expect(c.army.trainQ?.endAt ?? 0).toBeLessThan(end);
  });

  it('marches recruits into the War Camp and the trained batch back out in front of it', () => {
    const marches: MarchOrder[] = [];
    const base = nullPresenter();
    const fx: Presenter = { ...base, fx: { ...base.fx, march: (o) => void marches.push(o) } };
    const c = new City(99, fx, 'production');
    const clock = { now: T0 };
    c.now = () => clock.now;
    // no camp, no soldiers on the map
    recruitMarch(c, 'shield', 0, 10, 'in');
    expect(marches).toHaveLength(0);
    buildCamp(c);
    c.wood = c.coal = c.meat = 1e6;
    const b = c.B.camp!;
    recruitMarch(c, 'bow', 2, 40, 'in');
    const into = marches.at(-1)!;
    // along the front of the camp (never through the palisade behind it), ending at its gate
    expect(into).toMatchObject({ k: 'bow', tier: 2, n: 40, mode: 'in', x1: b.x });
    expect(into.y0).toBeGreaterThan(into.y1);
    expect(into.y1).toBeGreaterThanOrEqual(b.y);
    // a finished batch comes out and forms up in front
    const port = new LocalArmyPort(c, () => undefined, mulberry32(1));
    const q = port.act<{ endAt: number }>({ t: 'troops.train', k: 'lance', tier: 0, n: 12 })!;
    clock.now = q.endAt;
    c.armyT = 0;
    updArmy(c, 0.1);
    const out = marches.at(-1)!;
    expect(out).toMatchObject({ k: 'lance', tier: 0, n: 12, mode: 'out', x0: b.x });
    expect(out.y1).toBeGreaterThan(out.y0);
    // the map draws a handful of soldiers for any batch size, walking in step and then gone
    const f = new Fx(mulberry32(3));
    f.march(into);
    f.march({ ...out, n: 5000 });
    expect(f.marchers.filter((m) => m.inward)).toHaveLength(Math.round(Math.sqrt(40) * 0.9));
    expect(f.marchers.filter((m) => !m.inward)).toHaveLength(8);
    expect(f.marchers.every((m) => m.walk > 0 && m.t <= 0)).toBe(true);
  });

  it('runs an expedition battle and announces Chief level-ups locally', async () => {
    const { c } = setup();
    armyGrantHero(c.army, 'sera');
    c.army.chiefXp = 1e6;
    const port = new LocalArmyPort(c, () => undefined, mulberry32(3));
    const r = await port.battle();
    expect(r.stage).toBe(1);
    expect(c.army.energy).toBe(9);
    expect(typeof r.anim).toBe('number');
    if (r.win) expect(c.army.stage).toBe(2);
  });

  it('turns city progress into Chief XP in local play and levels the Chief up', () => {
    const { c, banners } = setup();
    c.armyT = 0;
    updArmy(c, 0.1); // first call records the baseline
    c.st.wood += 5000;
    c.armyT = 0;
    updArmy(c, 0.1);
    expect(c.army.chiefLv).toBeGreaterThan(1);
    expect(banners.some((b) => b.startsWith('CHIEF LV.'))).toBe(true);
  });

  it('renames the Chief locally with the server name rule', () => {
    const { c } = setup();
    let saves = 0;
    const port = new LocalArmyPort(c, () => saves++, mulberry32(1));
    expect(port.rename('Ash-Walker 2')).toBe(true);
    expect(c.chiefName).toBe('Ash-Walker 2');
    expect(saves).toBe(1);
    expect(port.rename('<script>')).toBe(false);
    expect(c.chiefName).toBe('Ash-Walker 2');
  });

  it('online, the local settle stays quiet (the server announces)', () => {
    const { c, toasts, clock } = setup();
    c.serverAuth = true;
    buildCamp(c);
    c.wood = c.coal = c.meat = 1e6;
    const port = new LocalArmyPort(c, () => undefined, mulberry32(1));
    const q = port.act<{ endAt: number }>({ t: 'troops.train', k: 'lance', tier: 0, n: 5 })!;
    clock.now = q.endAt;
    c.armyT = 0;
    updArmy(c, 0.1);
    expect(c.army.trainQ).toBeNull();
    expect(toasts).toHaveLength(0);
  });
});

// ------------------------------------------------------------------ sim effects

describe('army sim effects', () => {
  it('the leader multiplier scales with level and stars', () => {
    const { c } = setup();
    expect(leaderMul(c)).toBe(1);
    grantHero(c, 'sera', false);
    c.army.heroes.sera!.lvl = 5;
    c.army.heroes.sera!.stars = 2;
    expect(leaderMul(c)).toBeCloseTo(heroMul(5, 2));
  });

  it('economic ultimates send the skill intent; combat ones do not', () => {
    const { c } = setup();
    const sent: CityAction[] = [];
    c.onAction = (a) => void sent.push(a);
    grantHero(c, 'oren', false);
    expect(c.hero).toBe('oren');
    expect(useSkill(c, 'ult')).not.toBe(false);
    expect(sent).toEqual([{ t: 'skill', id: 'ult' }]);
    // on cooldown: nothing sent
    useSkill(c, 'ult');
    expect(sent).toHaveLength(1);
    const { c: c2 } = setup();
    const sent2: CityAction[] = [];
    c2.onAction = (a) => void sent2.push(a);
    grantHero(c2, 'sera', false);
    useSkill(c2, 'ult');
    expect(sent2).toHaveLength(0);
  });

  it('M10 outfits: the Chief damage of the outfit scales the Flare and the Colossus cap', () => {
    const flareHit = (skin: 'frost' | 'solstice'): number => {
      const { c } = setup();
      c.army.skins.push(skin);
      c.army.skin = skin;
      spawnWolf(c, c.dens[0]!);
      const e = c.enemies.at(-1)!;
      e.x = c.P.x + 20;
      e.y = c.P.y;
      e.hp = e.maxhp = 1000;
      expect(useSkill(c, 'flare')).not.toBe(false);
      return 1000 - e.hp;
    };
    expect(flareHit('frost')).toBe(CITY.skills.flare.dmg);
    expect(flareHit('solstice')).toBeCloseTo(CITY.skills.flare.dmg * 1.25, 9);
    const { c } = setup();
    expect(chiefMul(c)).toBe(1);
    const cap = localColossusCap(c, 1, chiefMul(c));
    c.army.skins.push('phoenix');
    c.army.skin = 'phoenix';
    expect(chiefMul(c)).toBeCloseTo(1.3, 12);
    expect(localColossusCap(c, 1, chiefMul(c))).toBeGreaterThan(cap);
  });

  it('M10 outfits: a legendary is refused with a toast; an epic is bought and counts in the wardrobe', () => {
    const { c, toasts } = setup();
    const port = new LocalArmyPort(c, () => undefined, mulberry32(1));
    c.gems = 2000;
    expect(port.act({ t: 'skins.buy', id: 'winterking' })).toBeNull();
    expect(toasts.at(-1)).toBe(t('net.error.skin_bundle_only'));
    expect(port.act({ t: 'skins.buy', id: 'blizzard' })).not.toBeNull();
    expect(c.gems).toBe(120);
    expect(c.army.skin).toBe('blizzard');
    expect(armyBonus(c.army, null, c.now()).atk).toBeCloseTo(1 + 0.08 + 0.02, 12);
  });

  it('a duplicate hero from the pod becomes shards', () => {
    const { c } = setup();
    expect(grantHero(c, 'bram', false)).toBe(true);
    expect(grantHero(c, 'bram', false)).toBe(false);
    expect(c.army.heroes.bram!.shards).toBe(10);
  });
});

// ------------------------------------------------------------------ persistence and sync

describe('army persistence and reconcile', () => {
  it('the local save keeps the army, pet food and Chief name', () => {
    const { c } = setup();
    grantHero(c, 'nika', false);
    c.army.stage = 7;
    c.petFood = 42;
    c.chiefName = 'Frost';
    const s = JSON.parse(JSON.stringify(snapshot(c))) as ReturnType<typeof snapshot>;
    const r = restore(s, nullPresenter()).city;
    expect(r.army.stage).toBe(7);
    expect(r.hero).toBe('nika');
    expect(r.petFood).toBe(42);
    expect(r.chiefName).toBe('Frost');
  });

  it('an M1 save without an army migrates its heroes and leader', () => {
    const { c } = setup();
    const s = snapshot(c);
    delete s.army;
    s.heroes = ['bram', 'sera'];
    s.hero = 'sera';
    const r = restore(s, nullPresenter()).city;
    expect([...r.heroes].sort()).toEqual(['bram', 'sera']);
    expect(r.hero).toBe('sera');
    expect(r.army.troops.shield[0]).toBeGreaterThan(0);
  });

  it('reconcile takes the army, pet food and name from the server', () => {
    const { c } = setup();
    c.serverAuth = true;
    const server = new City(99, nullPresenter(), 'production');
    server.now = () => T0;
    armyGrantHero(server.army, 'kaia');
    server.army.stage = 4;
    server.army.gear.hood = 3;
    server.petFood = 17;
    const s = payloadOf(server, T0);
    s.player.name = 'Ember';
    applyServerState(c, s, { initial: true });
    expect(c.army.stage).toBe(4);
    expect(c.army.gear.hood).toBe(3);
    expect(c.hero).toBe('kaia');
    expect(c.petFood).toBe(17);
    expect(c.chiefName).toBe('Ember');
    expect(c.army.xpBase).toBeNull();
    expect('banner' in c.army).toBe(false);
  });

  it('holds the pod hero back until the pod-cracking animation ends', () => {
    const { c } = setup();
    c.serverAuth = true;
    const server = new City(99, nullPresenter(), 'production');
    server.now = () => T0;
    armyGrantHero(server.army, CITY.pod.hero as 'bram');
    const s = payloadOf(server, T0);
    s.spots.pod = [1, 1];
    c.pod.found = true;
    c.pod.opened = false;
    applyServerState(c, s);
    expect(c.heroes.has(CITY.pod.hero)).toBe(false);
    expect(c.hero).toBeNull();
    // the animation ends: the hero joins and leads
    grantHero(c, CITY.pod.hero, false);
    expect(c.hero).toBe(CITY.pod.hero);
  });
});
