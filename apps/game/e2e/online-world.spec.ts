/**
 * World map online, against a running server (see online.spec.ts). The map objects come from
 * `GET /world/view`, a gather march waits for the server, and a recall turns it around there.
 */
import { expect, test, type Page } from '@playwright/test';

const API = process.env.E2E_API_URL;

interface MapObj {
  id: string;
  k: string;
  x: number;
  y: number;
}
interface Thaw {
  city: { serverAuth: boolean; worldInfo: { home: { x: number; y: number } } };
  game: { started: boolean; mapView: { centerOn(x: number, y: number): void } };
  map: { objects: MapObj[]; screenOf(id: string): { x: number; y: number } | null };
  session: { api: { get<T>(p: string): Promise<T> } };
}
interface Peek {
  world: { stateId: number; slot: number; marches: { id: string; k: string; tid: string; st: string }[] };
}

const T = (page: Page) => page.evaluate.bind(page);
const peek = (page: Page) =>
  T(page)(() => (window as unknown as { THAW: Thaw }).THAW.session.api.get<Peek>('/me/peek'));

test.skip(!API, 'E2E_API_URL not set');

test('online: the world map comes from the server and a gather march round-trips', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/?api=${encodeURIComponent(API!)}`);
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  expect(await T(page)(() => (window as unknown as { THAW: Thaw }).THAW.city.serverAuth)).toBe(true);
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  const before = await peek(page);
  expect(before.world.stateId).toBeGreaterThan(0);
  expect(before.world.slot).toBeGreaterThanOrEqual(0);

  await page.locator('#btnWorld').click();
  await expect(page.locator('#wmap')).toBeVisible();
  // objects arrive from GET /world/view; their ids carry the sector ("sx.sy.n3")
  await expect
    .poll(() => T(page)(() => (window as unknown as { THAW: Thaw }).THAW.map.objects.length), {
      timeout: 30_000,
    })
    .toBeGreaterThan(10);
  const node = await T(page)(() => {
    const W = (window as unknown as { THAW: Thaw }).THAW;
    const h = W.city.worldInfo.home;
    const list = W.map.objects.filter((o) => o.k === 'node');
    list.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y));
    return list[0]!.id;
  });
  expect(node).toMatch(/^\d+\.\d+\.n\d+$/);
  await T(page)((id) => {
    const W = (window as unknown as { THAW: Thaw }).THAW;
    const o = W.map.objects.find((x) => x.id === id)!;
    W.game.mapView.centerOn(o.x, o.y);
  }, node);
  const p = await T(page)((id) => (window as unknown as { THAW: Thaw }).THAW.map.screenOf(id), node);
  await page.mouse.click(p!.x, p!.y);
  await expect(page.locator('#wmCard [data-wa="gather"]')).toBeVisible({ timeout: 15_000 });
  await page.locator('#wmCard [data-wa="gather"]').click();
  await page.locator('#sheet #mQuick').click();
  await page.locator('#sheet #mGo').click();
  await expect(page.locator('#wmMarch .mcard')).toHaveCount(1, { timeout: 30_000 });
  const sent = await peek(page);
  expect(sent.world.marches).toHaveLength(1);
  expect(sent.world.marches[0]).toMatchObject({ k: 'gather', tid: node });

  // RECALL turns it around on the server
  await page.locator('#wmMarch [data-rc]').click();
  await expect
    .poll(async () => (await peek(page)).world.marches.map((m) => m.st).join(','), { timeout: 30_000 })
    .toMatch(/^(back)?$/);
  expect(errors).toEqual([]);
});
