/**
 * Online mode against a running server (CI starts one with PostgreSQL; locally:
 * `E2E_API_URL=http://localhost:4000 pnpm --filter @thawline/game e2e`). Skipped without it.
 */
import { expect, test, type Page } from '@playwright/test';

const API = process.env.E2E_API_URL;

interface Thaw {
  city: {
    seed: number;
    wood: number;
    st: { wood: number };
    serverAuth: boolean;
    P: { x: number; y: number };
    furnace: { x: number; y: number };
    trees: { x: number; y: number }[];
    treeReady(t: unknown): boolean;
    feedZone(): { x: number; y: number };
  };
  session: { flush(): void; idle(): Promise<void>; api: { get<T>(p: string): Promise<T> } };
}

const thaw = (page: Page) => page.evaluate.bind(page);

test.skip(!API, 'E2E_API_URL not set');

test('online: gathering reaches the server and a reload restores the city', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/?api=${encodeURIComponent(API!)}`);
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  const boot = await thaw(page)(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    return { seed: c.seed, auth: c.serverAuth };
  });
  expect(boot.auth).toBe(true);
  await page.locator('#btnBegin').click();

  // stand next to the closest ready tree, chop, then carry the logs to the furnace
  await thaw(page)(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    const t = c.trees
      .filter((x) => c.treeReady(x))
      .sort(
        (a, b) =>
          Math.hypot(a.x - c.furnace.x, a.y - c.furnace.y) - Math.hypot(b.x - c.furnace.x, b.y - c.furnace.y),
      )[0]!;
    c.P.x = t.x - 30;
    c.P.y = t.y + 4;
  });
  await page.waitForTimeout(6000);
  await thaw(page)(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    const z = c.feedZone();
    c.P.x = z.x;
    c.P.y = z.y;
  });
  await page.waitForTimeout(4000);
  const local = await thaw(page)(async () => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    T.session.flush();
    await T.session.idle();
    return { wood: Math.floor(T.city.wood), chopped: T.city.st.wood };
  });
  expect(local.chopped).toBeGreaterThan(0);
  const server = await thaw(page)(async () => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const s = await T.session.api.get<{ city: { wood: number }; stats: { wood: number } }>('/me/peek');
    return { wood: Math.floor(s.city.wood), chopped: s.stats.wood };
  });
  expect(server.chopped).toBe(local.chopped);
  expect(Math.abs(server.wood - local.wood)).toBeLessThanOrEqual(2);

  await page.reload();
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  const after = await thaw(page)(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    return { seed: c.seed, chopped: c.st.wood };
  });
  expect(after).toEqual({ seed: boot.seed, chopped: local.chopped });
  expect(errors).toEqual([]);
});
