/**
 * PvP online (M6), against a running server (see online.spec.ts): Rankings, an arena fight replayed
 * from the server's result, a second chief (made with a direct fetch) whose newbie protection keeps
 * SCOUT and RAID off its card and the server refusing a scout, and the Peace Shield.
 *
 * Not covered: a raid between two e2e players. Every new chief starts with three days of newbie
 * protection that only attacking someone gives up, so no fresh player can be scouted or raided.
 */
import { expect, test, type Page } from '@playwright/test';
import { GAME_DATA } from '@thawline/content';

const API = process.env.E2E_API_URL;

interface MapObj {
  id: string;
  k: string;
  x: number;
  y: number;
  o?: { t: string | null; lv: number; occ: string | null };
  tile?: { id: string; protectedUntil: number };
}
interface Thaw {
  city: {
    serverAuth: boolean;
    gems: number;
    quest: number;
    now(): number;
    ally: { tag: string | null } | null;
    army: { heroes: Record<string, { stars: number } | undefined> };
    pvp: { shieldUntil: number; newbieUntil: number };
    worldInfo: { stateId: number; home: { x: number; y: number } };
  };
  game: {
    started: boolean;
    mapView: { centerOn(x: number, y: number): void };
    army: { recruit(n: number): Promise<unknown> };
  };
  map: { objects: MapObj[]; screenOf(id: string): { x: number; y: number } | null };
  worldPort: { claimAllMail(): Promise<unknown> };
  alliance: { create(b: { tag: string; name: string }): Promise<unknown> };
  pvp: {
    scout(id: string): Promise<unknown>;
    arenaState: { wins: number; losses: number; points: number } | null;
  };
  session: {
    api: { get<T>(p: string): Promise<T> };
    request<T>(path: string, body: unknown, key?: string): Promise<T>;
  };
}
interface Peek {
  world: { marches: { id: string; k: string; st: string }[] };
}

const W = (page: Page) => page.evaluate.bind(page);
const thaw = <R>(page: Page, f: (t: Thaw) => R): Promise<R> =>
  page.evaluate(`(${f.toString()})(window.THAW)`) as Promise<R>;
const peek = (page: Page) =>
  W(page)(() => (window as unknown as { THAW: Thaw }).THAW.session.api.get<Peek>('/me/peek'));
const sheet = (page: Page) => page.locator('#sheet');

test.skip(!API, 'E2E_API_URL not set');

async function begin(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/?api=${encodeURIComponent(API!)}`);
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  expect(await thaw(page, (t) => t.city.serverAuth)).toBe(true);
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
  return errors;
}

const randomTag = () =>
  Array.from({ length: 3 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(
    '',
  );

/** Welcome mail (50 gems) and founding an alliance (50 gems for the first join). */
async function gems100(page: Page): Promise<void> {
  const g0 = await thaw(page, (t) => t.city.gems);
  await W(page)(() => (window as unknown as { THAW: Thaw }).THAW.worldPort.claimAllMail());
  const tag = randomTag();
  await W(page)(
    (tg) => (window as unknown as { THAW: Thaw }).THAW.alliance.create({ tag: tg, name: `Frost ${tg}` }),
    tag,
  );
  await expect.poll(() => thaw(page, (t) => t.city.gems), { timeout: 30_000 }).toBe(g0 + 100);
}

async function tapObj(page: Page, id: string): Promise<void> {
  await W(page)((oid) => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const o = T.map.objects.find((x) => x.id === oid)!;
    T.game.mapView.centerOn(o.x, o.y);
  }, id);
  const p = await W(page)((oid) => (window as unknown as { THAW: Thaw }).THAW.map.screenOf(oid), id);
  expect(p).not.toBeNull();
  await page.mouse.click(p!.x, p!.y);
  await expect(page.locator('#wmCard')).toBeVisible({ timeout: 15_000 });
}

async function openMap(page: Page): Promise<void> {
  await page.locator('#btnWorld').click();
  await expect(page.locator('#wmap')).toBeVisible();
  await expect.poll(() => thaw(page, (t) => t.map.objects.length), { timeout: 30_000 }).toBeGreaterThan(10);
}

/** A second chief, made with direct calls: its id, state and home slot. */
async function otherChief(): Promise<{ id: string; stateId: number; slot: number; x: number; y: number }> {
  const deviceId = `e2e-pvp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const auth = (await (
    await fetch(`${API}/auth/guest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId }),
    })
  ).json()) as { accessToken: string; playerId: string };
  const sync = (await (
    await fetch(`${API}/me/sync`, { headers: { authorization: `Bearer ${auth.accessToken}` } })
  ).json()) as {
    player: { id: string };
    world: { stateId: number; slot: number; home: { x: number; y: number } };
  };
  return {
    id: sync.player.id,
    stateId: sync.world.stateId,
    slot: sync.world.slot,
    x: sync.world.home.x,
    y: sync.world.home.y,
  };
}

test('online PvP: Rankings, an arena fight, and a protected chief can’t be scouted', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  test.setTimeout(300_000);
  const errors = await begin(page);

  // ---- a hero for the arena: 100 gems → recruit ×1
  await gems100(page);
  await W(page)(() => (window as unknown as { THAW: Thaw }).THAW.game.army.recruit(1));
  await expect
    .poll(() => thaw(page, (t) => Object.values(t.city.army.heroes).filter((h) => h && h.stars > 0).length), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);

  // ---- Rankings from the Chief profile: my row is highlighted (or pinned below the top 50)
  await page.locator('.chief .av').click();
  await sheet(page).locator('#pfRank').click();
  await expect(sheet(page).locator('#rankRows .rkr').first()).toBeVisible({ timeout: 30_000 });
  await expect(sheet(page).locator('#rankRows .rkr.me')).toHaveCount(1);
  await expect(sheet(page).locator('#rankMe')).toContainText('#');
  await expect(sheet(page).locator('#rankKicker')).toContainText('season ends in');
  await expect(sheet(page).locator('#rankRewards')).toBeVisible();
  await sheet(page).locator('[data-rt="alliance"]').click();
  await expect(sheet(page).locator('[data-rt="alliance"]')).toHaveClass(/on/);
  await expect(sheet(page).locator('#rankMe')).toBeVisible({ timeout: 30_000 });
  await sheet(page).locator('[data-rt="arena"]').click();
  await expect(sheet(page).locator('#rankKicker')).toContainText('Cross-State', { timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
  // K opens it too
  await page.keyboard.press('KeyK');
  await expect(sheet(page).locator('#rankBody')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();

  // ---- the arena: three opponents, FIGHT plays the server's result
  await page.locator('#btnBattle').click();
  await sheet(page).locator('[data-btab="arena"]').click();
  await expect(sheet(page).locator('#arenaKv')).toBeVisible({ timeout: 30_000 });
  const fight = sheet(page).locator('#arenaOpps [data-opp]').first();
  await expect(fight).toBeEnabled();
  await fight.click();
  await expect(sheet(page).locator('.battle')).toBeVisible({ timeout: 30_000 });
  await expect(sheet(page).locator('#arenaRes')).toContainText('Arena pts', { timeout: 120_000 });
  expect(await thaw(page, (t) => (t.pvp.arenaState?.wins ?? 0) + (t.pvp.arenaState?.losses ?? 0))).toBe(1);
  await sheet(page).locator('#bBack').click();
  await expect(sheet(page).locator('#arenaKv')).toBeVisible();
  await expect(sheet(page).locator('#arenaTk')).toContainText('4 / 5');
  // REFRESH waits for its cooldown after a fight
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();

  // ---- a second chief: newbie protection keeps SCOUT and RAID off its card
  const b = await otherChief();
  const mine = await thaw(page, (t) => t.city.worldInfo.stateId);
  await openMap(page);
  if (b.stateId === mine) {
    await W(page)(([x, y]) => (window as unknown as { THAW: Thaw }).THAW.game.mapView.centerOn(x, y), [
      b.x,
      b.y,
    ] as const);
    const tid = `city:${b.slot}`;
    await expect
      .poll(
        () =>
          W(page)(
            (id) => (window as unknown as { THAW: Thaw }).THAW.map.objects.some((o) => o.id === id),
            tid,
          ),
        {
          timeout: 30_000,
        },
      )
      .toBe(true);
    await tapObj(page, tid);
    await expect(page.locator('#wmCard')).toContainText('Protected', { timeout: 15_000 });
    await expect(page.locator('#wmCard [data-wa="scout"]')).toHaveCount(0);
    await expect(page.locator('#wmCard [data-wa="raid"]')).toHaveCount(0);
  }
  // the server refuses a scout all the same (a stale card, a second tab): the reason shows
  await W(page)((id) => (window as unknown as { THAW: Thaw }).THAW.pvp.scout(id), b.id);
  await expect(page.locator('#toasts')).toContainText(
    b.stateId === mine ? 'protected by a Peace Shield' : 'another state',
    { timeout: 15_000 },
  );
  expect(errors).toEqual([]);
});

test('online PvP: the Peace Shield (120 gems) from my city card', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  test.setTimeout(300_000);
  const errors = await begin(page);
  await gems100(page);

  // ---- 30 more gems: clear a beast camp, then claim Beast Hunter
  await openMap(page);
  const beasts = await W(page)(() => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const h = T.city.worldInfo.home;
    const list = T.map.objects.filter((o) => o.k === 'beast' && o.o?.lv === 1 && !o.o.occ);
    list.sort((a, c) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(c.x - h.x, c.y - h.y));
    return list.slice(0, 6).map((o) => o.id);
  });
  expect(beasts.length).toBeGreaterThan(0);
  // another test's march may take (or clear) the nearest camp first: try the next one
  const attack = page.locator('#wmCard [data-wa="attack"]');
  for (const id of beasts) {
    await tapObj(page, id);
    if (
      await expect(attack)
        .toBeEnabled({ timeout: 5000 })
        .then(
          () => true,
          () => false,
        )
    )
      break;
    await page.locator('#wcX').click();
  }
  await attack.click();
  await sheet(page).locator('#mQuick').click();
  await sheet(page).locator('#mGo').click();
  await expect(page.locator('#wmMarch .mcard')).toHaveCount(1, { timeout: 30_000 });
  await expect
    .poll(async () => (await peek(page)).world.marches.length, { timeout: 200_000, intervals: [2000] })
    .toBe(0);
  // the hunt's report replayed on the map on arrival: close it
  if (await page.locator('#modal').isVisible()) {
    await page.keyboard.press('Escape');
    await expect(page.locator('#modal')).toBeHidden();
  }
  await W(page)(() =>
    (window as unknown as { THAW: Thaw }).THAW.session.request(
      '/achievements/claim',
      { id: 'beast' },
      `ach:beast:${Date.now()}`,
    ),
  );
  // the hunt's rewards can land in more than one sync: wait until the balance holds still
  let gems = -1;
  await expect
    .poll(
      async () => {
        const g = await thaw(page, (t) => t.city.gems);
        const settled = g === gems && g >= 120;
        gems = g;
        return settled;
      },
      { timeout: 45_000, intervals: [2000] },
    )
    .toBe(true);

  // ---- my city card: Beginner Protection, then PEACE SHIELD
  await tapObj(page, 'home');
  await expect(page.locator('#wcStatus')).toContainText('Beginner Protection');
  await expect(page.locator('#wmCard')).toContainText('ends your Peace Shield and Beginner Protection');
  // the Chief keeps chopping, so a quest reward ("Chop 8 wood": +10 gems) can land in the same
  // window as the shield: read both together and count any quest gems claimed meanwhile
  const [g0, q0] = await thaw(page, (t) => [t.city.gems, t.city.quest] as const);
  await page.locator('#wmCard [data-wa="shield"]').click();
  await expect
    .poll(
      async () => {
        const [g, q] = await thaw(page, (t) => [t.city.gems, t.city.quest] as const);
        const questGems = GAME_DATA.quests.slice(q0, q).reduce((s, x) => s + (x.reward.g ?? 0), 0);
        return g - questGems;
      },
      { timeout: 30_000 },
    )
    .toBe(g0 - 120);
  expect(await thaw(page, (t) => t.city.pvp.shieldUntil > t.city.now())).toBe(true);
  await expect(page.locator('#wcStatus')).toContainText('Peace Shield', { timeout: 15_000 });
  await expect(page.locator('#toasts')).toContainText('Peace Shield active for');
  expect(errors).toEqual([]);
});
