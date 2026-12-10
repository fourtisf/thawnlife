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
    carry: unknown[];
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
  test.setTimeout(120_000);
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
  // CI renders with software WebGL at a low frame rate: poll for game progress, never sleep
  const chopped = () => thaw(page)(() => (window as unknown as { THAW: Thaw }).THAW.city.st.wood);
  await expect.poll(chopped, { timeout: 30_000 }).toBeGreaterThan(0);
  await thaw(page)(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    const z = c.feedZone();
    c.P.x = z.x;
    c.P.y = z.y;
  });
  await expect
    .poll(() => thaw(page)(() => (window as unknown as { THAW: Thaw }).THAW.city.carry.length), {
      timeout: 30_000,
    })
    .toBe(0);
  // the Chief may keep chopping a nearby tree: compare both sides in one step until they agree
  const both = () =>
    thaw(page)(async () => {
      const T = (window as unknown as { THAW: Thaw }).THAW;
      T.session.flush();
      await T.session.idle();
      const local = { wood: Math.floor(T.city.wood), chopped: T.city.st.wood };
      const s = await T.session.api.get<{ city: { wood: number }; stats: { wood: number } }>('/me/peek');
      return { local, server: { wood: Math.floor(s.city.wood), chopped: s.stats.wood } };
    });
  await expect
    .poll(
      async () => {
        const b = await both();
        return b.server.chopped === b.local.chopped && Math.abs(b.server.wood - b.local.wood) <= 2;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  const { local } = await both();
  expect(local.chopped).toBeGreaterThan(0);

  await page.reload();
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  const after = await thaw(page)(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    return { seed: c.seed, chopped: c.st.wood };
  });
  expect(after.seed).toBe(boot.seed);
  expect(after.chopped).toBeGreaterThanOrEqual(local.chopped);
  expect(errors).toEqual([]);
});

test('online: the army comes from the server and the Heroes screen shows the odds', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/?api=${encodeURIComponent(API!)}`);
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  const army = await thaw(page)(() => {
    const c = (
      window as unknown as { THAW: { city: { army: { troops: { shield: number[] }; energy: number } } } }
    ).THAW.city;
    return { shield: c.army.troops.shield[0] ?? 0, energy: c.army.energy };
  });
  expect(army.shield).toBeGreaterThan(0);
  expect(army.energy).toBeGreaterThan(0);
  await page.locator('#btnBegin').click();
  await page.locator('#btnHeroes').click();
  await expect(page.locator('#sheet #odds')).toContainText('SSR 5%');
  await expect(page.locator('#sheet .hcard')).toHaveCount(15);
  expect(errors).toEqual([]);
});

test('online: an army intent applies at once and the server agrees', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/?api=${encodeURIComponent(API!)}`);
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  await page.locator('#btnBegin').click();
  type Port = { act(i: { t: string; id: string }): unknown };
  type T = Thaw & { game: { army: Port }; city: Thaw['city'] & { coal: number } };
  const r = await thaw(page)(async () => {
    const t = (window as unknown as { THAW: T }).THAW;
    const before = Math.floor(t.city.wood);
    const ok = t.game.army.act({ t: 'pets.skill', id: 'fox' }) !== null;
    const optimistic = Math.floor(t.city.wood);
    await t.session.idle();
    const s = await t.session.api.get<{ city: { wood: number } }>('/me/peek');
    return { ok, before, optimistic, client: Math.floor(t.city.wood), server: Math.floor(s.city.wood) };
  });
  expect(r.ok).toBe(true);
  expect(r.optimistic).toBeGreaterThan(r.before);
  expect(Math.abs(r.server - r.client)).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});
