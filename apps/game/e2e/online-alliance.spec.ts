/**
 * Alliances online, against a running server (see online.spec.ts): found an alliance with a random
 * tag, chat, donate to its tech (wood from a world gather march), spend the coins in the alliance
 * shop, then start a rally on the Ice Titan from its map card and see it gather in MARCHES.
 */
import { expect, test, type Page } from '@playwright/test';

const API = process.env.E2E_API_URL;

interface MapObj {
  id: string;
  k: string;
  x: number;
  y: number;
  o?: { t: string | null; occ: string | null; left: number | null; readyAt: number | null };
}
interface Thaw {
  city: {
    serverAuth: boolean;
    wood: number;
    bait: number;
    allianceCoins: number;
    ally: { id: string | null; tag: string | null; don: number } | null;
    worldInfo: { home: { x: number; y: number } };
  };
  game: { started: boolean; mapView: { centerOn(x: number, y: number): void } };
  map: { objects: MapObj[]; screenOf(id: string): { x: number; y: number } | null };
  session: { api: { get<T>(p: string): Promise<T> } };
}
interface Peek {
  world: { marches: { id: string; k: string; tid: string; st: string }[] };
}

const W = (page: Page) => page.evaluate.bind(page);
const thaw = <R>(page: Page, f: (t: Thaw) => R): Promise<R> =>
  page.evaluate(`(${f.toString()})(window.THAW)`) as Promise<R>;
const peek = (page: Page) =>
  W(page)(() => (window as unknown as { THAW: Thaw }).THAW.session.api.get<Peek>('/me/peek'));
const sheet = (page: Page) => page.locator('#sheet');

test.skip(!API, 'E2E_API_URL not set');

/** Center the map on an object and tap it. */
async function tapObj(page: Page, id: string): Promise<void> {
  await W(page)((oid) => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const o = T.map.objects.find((x) => x.id === oid)!;
    T.game.mapView.centerOn(o.x, o.y);
  }, id);
  const p = await W(page)((oid) => (window as unknown as { THAW: Thaw }).THAW.map.screenOf(oid), id);
  await page.mouse.click(p!.x, p!.y);
}

/**
 * A full, free wood node near home that was not tried yet: one of the three nearest at random, so
 * players placed side by side by parallel tests rarely pick the same one.
 */
const freeWood = (page: Page, tried: string[]) =>
  W(page)((skip) => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const h = T.city.worldInfo.home;
    const list = T.map.objects.filter(
      (o) =>
        o.k === 'node' &&
        o.o?.t === 'wood' &&
        !o.o.occ &&
        (o.o.readyAt === null || o.o.readyAt <= Date.now()) &&
        (o.o.left === null || o.o.left >= 900) &&
        !skip.includes(o.id),
    );
    list.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y));
    const near = list.slice(0, 3);
    return near[Math.floor(Math.random() * near.length)]?.id ?? null;
  }, tried);

/** The nearest map object to home matching a kind (and node type). */
const nearest = (page: Page, k: string, t?: string) =>
  W(page)(
    ([kind, type]) => {
      const T = (window as unknown as { THAW: Thaw }).THAW;
      const h = T.city.worldInfo.home;
      const list = T.map.objects.filter((o) => o.k === kind && (!type || o.o?.t === type));
      list.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y));
      return list[0]?.id ?? null;
    },
    [k, t ?? ''] as const,
  );

test('online: found an alliance, chat, donate, shop and rally on the Ice Titan', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  test.setTimeout(300_000);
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

  // ---- wood for three donations (300 each): a gather march to the nearest wood node
  await page.locator('#btnWorld').click();
  await expect(page.locator('#wmap')).toBeVisible();
  await expect.poll(() => thaw(page, (t) => t.map.objects.length), { timeout: 30_000 }).toBeGreaterThan(10);
  // a march that finds its node taken (another test's player) comes home empty: try another node
  const tried: string[] = [];
  for (let i = 0; i < 3 && (await thaw(page, (t) => t.city.wood)) < 900; i++) {
    const node = await freeWood(page, tried);
    expect(node).not.toBeNull();
    tried.push(node!);
    await tapObj(page, node!);
    await expect(page.locator('#wmCard [data-wa="gather"]')).toBeVisible({ timeout: 15_000 });
    await page.locator('#wmCard [data-wa="gather"]').click();
    await sheet(page).locator('#mQuick').click();
    await sheet(page).locator('#mGo').click();
    await expect(page.locator('#wmMarch .mcard')).toHaveCount(1, { timeout: 30_000 });
    // there, gather and home again (server timing): the wood arrives with the troops
    await expect
      .poll(async () => (await peek(page)).world.marches.length, { timeout: 150_000, intervals: [2000] })
      .toBe(0);
    await page
      .waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.city.wood >= 900, null, {
        timeout: 20_000,
      })
      .catch(() => undefined);
  }
  expect(await thaw(page, (t) => t.city.wood)).toBeGreaterThanOrEqual(900);

  // ---- found an alliance with a random tag
  await page.locator('#wmBack').click();
  await expect(page.locator('#wmap')).toBeHidden();
  await page.locator('#btnAlly').click();
  await expect(sheet(page).locator('#allyScreen')).toBeVisible({ timeout: 15_000 });
  await expect(sheet(page).locator('#aCreate')).toBeEnabled({ timeout: 15_000 });
  const tag = Array.from(
    { length: 3 },
    () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)],
  ).join('');
  await sheet(page).locator('#aTag').fill(tag);
  await sheet(page).locator('#aName').fill(`Frost ${tag}`);
  await sheet(page).locator('#aCreate').click();
  await expect(sheet(page).locator('#allyTabs')).toBeVisible({ timeout: 30_000 });
  expect(await thaw(page, (t) => t.city.ally?.tag)).toBe(tag);
  await expect(sheet(page).locator('#allyScreen .m-kicker')).toContainText(`[${tag}]`);

  // ---- chat: the line comes back (socket echo or the POST answer) and shows as mine
  const line = `hello from ${tag}`;
  await expect(sheet(page).locator('#chatIn')).toBeVisible();
  await sheet(page).locator('#chatIn').fill(line);
  await sheet(page).locator('#chatSend').click();
  await expect(sheet(page).locator('#chatBox .msg.me')).toContainText(line, { timeout: 30_000 });

  // ---- donate three times (15 coins each) to Shared Hearth
  await sheet(page).locator('[data-at="tech"]').click();
  for (let i = 0; i < 3; i++) {
    const don = await thaw(page, (t) => t.city.ally?.don ?? 0);
    const btn = sheet(page).locator('[data-don="hearth"]');
    await expect(btn).toBeEnabled({ timeout: 15_000 });
    await btn.click();
    await expect.poll(() => thaw(page, (t) => t.city.ally?.don ?? 0), { timeout: 30_000 }).toBe(don - 1);
  }
  await expect
    .poll(() => thaw(page, (t) => t.city.allianceCoins), { timeout: 30_000 })
    .toBeGreaterThanOrEqual(45);

  // ---- buy Bait ×5 (40 coins)
  const bait = await thaw(page, (t) => t.city.bait);
  const coins = await thaw(page, (t) => t.city.allianceCoins);
  await sheet(page).locator('[data-at="shop"]').click();
  await sheet(page).locator('[data-ash="bt"]').click();
  await expect.poll(() => thaw(page, (t) => t.city.bait), { timeout: 30_000 }).toBe(bait + 5);
  expect(await thaw(page, (t) => t.city.allianceCoins)).toBe(coins - 40);
  await sheet(page).locator('#mClose').click();
  await expect(page.locator('#modal')).toBeHidden();

  // ---- the Ice Titan card offers START RALLY; the rally gathers in MARCHES
  await page.locator('#btnWorld').click();
  await expect(page.locator('#wmap')).toBeVisible();
  await expect.poll(() => nearest(page, 'titan'), { timeout: 30_000 }).not.toBeNull();
  const titan = (await nearest(page, 'titan'))!;
  expect(titan).toMatch(/^\d+\.\d+\.titan$/);
  await tapObj(page, titan);
  await expect(page.locator('#wmCard')).toContainText('Ice Titan', { timeout: 15_000 });
  await expect(page.locator('#wmCard .tbar')).toBeVisible();
  await expect(page.locator('#wmCard')).toContainText(/HP/);
  await page.locator('#wmCard [data-wa="rally"]').click();
  await expect(sheet(page).locator('#mGo')).toHaveText('START RALLY');
  await sheet(page).locator('#mQuick').click();
  await sheet(page).locator('#mGo').click();
  const card = page.locator('#wmMarch .mcard');
  await expect(card).toHaveCount(1, { timeout: 30_000 });
  await expect(card).toContainText('Rallying', { timeout: 15_000 });
  await expect(page.locator('#wmMarch [data-leave]')).toBeVisible();
  const sent = await peek(page);
  expect(sent.world.marches[0]).toMatchObject({ k: 'rally', tid: titan, st: 'rally' });
  // the titan card now says my troops are in
  await tapObj(page, titan);
  await expect(page.locator('#wmCard')).toContainText('Your troops are in this rally', { timeout: 15_000 });
  expect(errors).toEqual([]);
});
