/**
 * M9 client: the Daily screen's view models, local play's daily tasks, chests, sign-in and
 * achievements on the shared rules (saved with the city), and the online port against a scripted
 * server (the routes, Idempotency-Keys on claims, the sign-in from the sync, the DAILY dot counting
 * on from the last read).
 */
import { describe, expect, it } from 'vitest';
import { GAME_DATA, t } from '@thawline/content';
import type { AchievementRow, DailyBody, SyncPayload } from '@thawline/shared';
import { achievementViews, activityView, signinView, taskViews } from '../src/hud/daily-model';
import { ApiClient } from '../src/net/api';
import { ServerSession } from '../src/net/session';
import { LocalShopPort } from '../src/net/shop-port';
import { memoryStore } from '../src/net/storage';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { restore, snapshot } from '../src/sim/save';
import { payloadOf } from './support/payload';

const DAY = 86_400_000;
// Wednesday 2026-12-02, 10:00 UTC
const NOW = Date.UTC(2026, 11, 2, 10);

const city = (now = NOW): City & { T: { now: number } } => {
  const c = new City(4242, nullPresenter(), 'production') as City & { T: { now: number } };
  c.T = { now };
  c.now = () => c.T.now;
  return c;
};

const body = (o: Partial<DailyBody> = {}): DailyBody => ({
  day: '2026-12-02',
  resetsAt: Date.UTC(2026, 11, 3),
  points: 0,
  weekPoints: 0,
  chests: [0, 0, 0, 0, 0],
  weekChests: [0, 0, 0, 0],
  tasks: GAME_DATA.dailyTasks.map((x) => ({ id: x.id, goal: x.g, points: x.p, progress: 0, done: false })),
  ...o,
});

describe('Daily view models', () => {
  it('activity bars place the chests by points and mark them got / ready / locked', () => {
    const a = activityView(body({ points: 45, chests: [1, 0, 0, 0, 0] }), 'day');
    expect(a.max).toBe(100);
    expect(a.pct).toBe(45);
    expect(a.chests.map((c) => c.state)).toEqual(['got', 'ready', 'locked', 'locked', 'locked']);
    const w = activityView(body({ weekPoints: 275 }), 'week');
    expect(w.max).toBe(550);
    expect(w.chests.map((c) => c.state)).toEqual(['ready', 'ready', 'locked', 'locked']);
    expect(w.chests[0]!.pct).toBeCloseTo((100 / 550) * 100);
  });

  it('tasks: ready first, claimed last, progress capped at the goal', () => {
    const b = body();
    b.tasks.find((x) => x.id === 'feed')!.progress = 99;
    b.tasks.find((x) => x.id === 'chop')!.done = true;
    b.tasks.find((x) => x.id === 'chop')!.progress = 30;
    const v = taskViews(b);
    expect(v[0]).toMatchObject({ id: 'feed', state: 'ready', pct: 100, prog: '20 / 20' });
    expect(v[v.length - 1]).toMatchObject({ id: 'chop', state: 'done' });
    expect(v.find((x) => x.id === 'mine')!.name).toBe(t('data.daily.mine'));
  });

  it('sign-in: days 1–6, the hero on day 7, and the button for each state', () => {
    const rewards = GAME_DATA.economy.dailySignIn;
    const v = signinView({ day: 2, canClaim: true, rewards, resetsAt: NOW + DAY });
    expect(v.days).toHaveLength(6);
    expect(v.days.map((d) => d.state).slice(0, 3)).toEqual(['claimed', 'claimed', 'today']);
    expect(v.hero).toBe('sera');
    expect(v.button).toBe(t('signin.claim', { n: 3 }));
    expect(signinView({ day: 3, canClaim: false, rewards, resetsAt: 0 }).button).toBe(t('signin.tomorrow'));
    expect(signinView({ day: 7, canClaim: false, rewards, resetsAt: 0 }).button).toBe(t('signin.allClaimed'));
  });

  it('achievements: ready first, finished last, the next tier reward', () => {
    const rows: AchievementRow[] = [
      { id: 'chop', tiers: [50, 300, 1500], tier: 3, value: 2000 },
      { id: 'mine', tiers: [30, 200, 1000], tier: 0, value: 10 },
      { id: 'save', tiers: [3, 10, 25], tier: 1, value: 12 },
    ];
    const v = achievementViews(rows);
    expect(v.map((a) => a.id)).toEqual(['save', 'mine', 'chop']);
    expect(v[0]).toMatchObject({ ready: true, stars: 1, reward: GAME_DATA.achievementRewards[1] });
    expect(v[2]).toMatchObject({ done: true, reward: null, stars: 3 });
    expect(v[1]!.line).toBe(
      t('ach.progress', { desc: t('data.achievement.mine.desc'), value: '10', goal: '30' }),
    );
  });
});

describe('LocalShopPort: daily tasks, sign-in, achievements', () => {
  it('tasks count from the day start; points open a chest whose reward lands in the city', async () => {
    let saved = 0;
    const c = city();
    c.st.wood = 500; // before today: does not count
    const port = new LocalShopPort(c, () => void saved++);
    expect((await port.daily())!.tasks.find((x) => x.id === 'chop')!.progress).toBe(0);
    c.st.wood += 30;
    c.st.mined += 15;
    port.tick();
    expect(port.progressDots().daily).toBe(3); // two tasks and the sign-in
    expect(await port.claimTask('feed')).toBeNull();
    expect((await port.claimTask('chop'))!.points).toBe(10);
    expect((await port.claimTask('mine'))!.daily.points).toBe(20);
    expect(await port.claimTask('chop')).toBeNull();
    const coal = c.coal;
    const wood = c.wood;
    const r = await port.claimChest('day', 0);
    expect(r!.reward).toEqual(GAME_DATA.dailyChests[0]!.reward);
    expect(c.wood - wood).toBe(GAME_DATA.dailyChests[0]!.reward.w);
    expect(c.coal - coal).toBe(GAME_DATA.dailyChests[0]!.reward.c);
    expect(await port.claimChest('day', 1)).toBeNull();
    expect(saved).toBe(3);
    // the next day starts over; the week keeps its points
    c.T.now += DAY;
    const next = (await port.daily())!;
    expect(next).toMatchObject({ day: '2026-12-03', points: 0, weekPoints: 20 });
  });

  it('sign-in: one a UTC day, day 7 recruits the hero', async () => {
    const c = city();
    const port = new LocalShopPort(c);
    expect(await port.signin()).toMatchObject({ day: 0, canClaim: true });
    const gems = c.gems;
    expect(await port.claimSignin()).toEqual({ day: 1, reward: GAME_DATA.economy.dailySignIn[0] });
    expect(await port.claimSignin()).toBeNull();
    expect(c.signin).toEqual({ day: 1, last: '2026-12-02' });
    for (let i = 1; i < 7; i++) {
      c.T.now += DAY;
      expect((await port.claimSignin())!.day).toBe(i + 1);
    }
    expect(c.gems - gems).toBe(50 + 80);
    expect(c.army.heroes.sera?.stars ?? 0).toBeGreaterThan(0);
    c.T.now += DAY;
    expect(await port.signin()).toMatchObject({ day: 7, canClaim: false });
  });

  it('achievements: a reached tier is claimed once and the next tier is the goal', async () => {
    const c = city();
    const port = new LocalShopPort(c);
    c.st.wood = 60;
    port.tick();
    expect(port.progressDots().ach).toBe(1);
    const chop = port.achievementsNow()!.find((a) => a.id === 'chop')!;
    expect(chop).toMatchObject({ tier: 0, value: 60 });
    const gems = c.gems;
    expect(await port.claimAchievement('chop')).toEqual({
      id: 'chop',
      tier: 1,
      reward: GAME_DATA.achievementRewards[0],
    });
    expect(c.gems - gems).toBe(GAME_DATA.achievementRewards[0]!.g);
    expect(await port.claimAchievement('chop')).toBeNull();
    expect(port.progressDots().ach).toBe(0);
  });

  it('the sign-in and the local progress survive a save and load', async () => {
    const c = city();
    const port = new LocalShopPort(c);
    c.st.wood += 30;
    await port.claimTask('chop');
    await port.claimSignin();
    c.st.mined = 40;
    await port.claimAchievement('mine');
    const snap = JSON.parse(JSON.stringify(snapshot(c))) as ReturnType<typeof snapshot>;
    const d = restore(snap, nullPresenter()).city;
    expect(d.signin).toEqual(c.signin);
    expect(d.lprog).toEqual(c.lprog);
    expect(d.lprog).not.toBe(c.lprog);
    // an old save without them
    delete snap.signin;
    delete snap.lprog;
    const old = restore(snap, nullPresenter()).city;
    expect(old.signin).toEqual({ day: 0, last: '' });
    expect(old.lprog).toBeNull();
  });
});

// ------------------------------------------------------------------ online

interface Call {
  path: string;
  method: string;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
}

function harness(route: (c: Call, state: () => SyncPayload) => unknown) {
  const calls: Call[] = [];
  const presenter: Presenter = nullPresenter();
  const serverCity = new City(4242, nullPresenter(), 'production');
  const T = { now: NOW };
  serverCity.now = () => T.now;
  const state = (): SyncPayload => payloadOf(serverCity, T.now);
  const api = new ApiClient({
    baseUrl: 'http://api.test',
    store: memoryStore(),
    now: () => T.now,
    fetch: (async (url: string, init: RequestInit) => {
      const c: Call = {
        path: url.replace('http://api.test', ''),
        method: init.method ?? 'GET',
        body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
        headers: (init.headers ?? {}) as Record<string, string>,
      };
      calls.push(c);
      let r: unknown;
      if (c.path === '/auth/guest')
        r = { playerId: 'p1', isNew: false, accessToken: 'a', refreshToken: 'r', expiresIn: 900 };
      else if (c.path === '/me/sync') r = state();
      else r = route(c, state) ?? { result: null, state: state() };
      return new Response(JSON.stringify(r), { status: 200 });
    }) as unknown as typeof fetch,
  });
  const session = new ServerSession(api, {
    ws: null,
    setTimeout: () => undefined,
    setInterval: () => undefined,
  });
  return { calls, presenter, serverCity, session, T, state };
}

const keyOf = (c: Call | undefined): string | undefined => c?.headers['idempotency-key']?.split(':')[0];

describe('ServerShopPort: daily tasks, sign-in, achievements', () => {
  it('reads and claims through the server with Idempotency-Keys; the sign-in comes from the sync', async () => {
    const h = harness((c, state) => {
      if (c.path === '/tasks') return body();
      if (c.path === '/tasks/claim')
        return { result: { points: 10, daily: body({ points: 10, weekPoints: 10 }) }, state: state() };
      if (c.path === '/tasks/chest')
        return { result: { reward: { w: 300, c: 150 }, daily: body() }, state: state() };
      if (c.path === '/signin')
        return { day: 0, canClaim: true, rewards: GAME_DATA.economy.dailySignIn, resetsAt: 0 };
      if (c.path === '/signin/claim') {
        h.serverCity.signin = { day: 1, last: '2026-12-02' };
        h.serverCity.coal += 40;
        return { result: { day: 1, reward: { c: 40 } }, state: state() };
      }
      if (c.path === '/achievements')
        return GAME_DATA.achievements.map((a) => ({ id: a.id, tiers: a.tiers, tier: 0, value: 0 }));
      if (c.path === '/achievements/claim')
        return { result: { id: 'chop', tier: 1, reward: { g: 30, a: 10 } }, state: state() };
      return null;
    });
    const { city: c } = await h.session.open(h.presenter);
    const port = h.session.shopPort(c, { kind: 'none' } as never, null);
    expect(port.achievementsNow()).toBeNull();
    expect((await port.daily())!.day).toBe('2026-12-02');
    expect((await port.claimTask('chop'))!.points).toBe(10);
    expect((await port.claimChest('day', 0))!.reward).toEqual({ w: 300, c: 150 });
    const coal = c.coal;
    expect(await port.claimSignin()).toEqual({ day: 1, reward: { c: 40 } });
    expect(c.signin).toEqual({ day: 1, last: '2026-12-02' });
    expect(c.coal).toBe(coal + 40);
    expect((await port.achievements())!).toHaveLength(GAME_DATA.achievements.length);
    expect((await port.claimAchievement('chop'))!.tier).toBe(1);
    expect(port.achievementsNow()!.find((a) => a.id === 'chop')!.tier).toBe(1);
    const posts = h.calls.filter((x) => x.method === 'POST' && x.path !== '/auth/guest');
    expect(posts.map((x) => x.path)).toEqual([
      '/tasks/claim',
      '/tasks/chest',
      '/signin/claim',
      '/achievements/claim',
    ]);
    expect(posts.map(keyOf)).toEqual(['task', 'chest', 'signin', 'ach']);
    expect(posts[0]!.body).toEqual({ id: 'chop' });
    expect(posts[1]!.body).toEqual({ kind: 'day', i: 0 });
  });

  it('the DAILY dot: the sign-in from the sync, tasks counted on from the last read', async () => {
    const h = harness((c) => {
      if (c.path === '/tasks') return body();
      if (c.path === '/achievements') return [];
      return null;
    });
    const { city: c } = await h.session.open(h.presenter);
    const port = h.session.shopPort(c, { kind: 'none' } as never, null);
    expect(port.progressDots().daily).toBe(1); // the sign-in only, before any read
    await port.daily();
    expect(port.progressDots().daily).toBe(1);
    c.st.wood += 30; // the synced counters move on
    expect(port.progressDots().daily).toBe(2);
    c.signin = { day: 1, last: '2026-12-02' };
    expect(port.progressDots().daily).toBe(1);
    // a view from yesterday does not count
    c.now = () => NOW + DAY;
    expect(port.progressDots().daily).toBe(1); // tomorrow's sign-in
  });
});
