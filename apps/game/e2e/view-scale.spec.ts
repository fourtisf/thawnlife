/**
 * The player's view, local play: + / − and the mouse wheel zoom the town and the zoom is kept
 * after a reload; Settings → HUD size scales the HUD right away and is kept too.
 */
import { expect, test, type Page } from '@playwright/test';

interface Thaw {
  game: { started: boolean };
  world: { userZoom: number };
}

const thaw = <R>(page: Page, f: (t: Thaw) => R): Promise<R> =>
  page.evaluate(`(${f.toString()})(window.THAW)`) as Promise<R>;

const ready = (page: Page) =>
  page.waitForFunction(() => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true);

async function begin(page: Page): Promise<void> {
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
}

const zoom = (page: Page) => thaw(page, (t) => t.world.userZoom);

test('town zoom: + / −, the wheel, kept after a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?seed=424242');
  await ready(page);
  await begin(page);
  expect(await zoom(page)).toBe(1);
  await page.locator('#zIn').click();
  await page.locator('#zIn').click();
  const zin = await zoom(page);
  expect(zin).toBeGreaterThan(1.3);
  // the wheel over the town zooms out again
  const vp = page.viewportSize()!;
  await page.mouse.move(vp.width / 2, vp.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => zoom(page)).toBeLessThan(zin);
  // − all the way: stops at the farthest zoom and greys out
  for (let i = 0; i < 8; i++) await page.locator('#zOut').click();
  await expect(page.locator('#zOut')).toHaveClass(/\boff\b/);
  const far = await zoom(page);
  expect(far).toBeLessThan(1);
  await page.reload();
  await ready(page);
  await begin(page);
  expect(await zoom(page)).toBeCloseTo(far, 2);
  expect(errors).toEqual([]);
});

test('Settings → HUD size scales the HUD at once and is kept', async ({ page }) => {
  await page.goto('/?seed=424242');
  await ready(page);
  await begin(page);
  const width = () => page.locator('#skFlare').evaluate((e) => e.getBoundingClientRect().width);
  const normal = await width();
  await page.locator('.chief .av').click();
  const row = page.locator('#sheet #pfUi');
  await expect(row.locator('[data-ui="m"]')).toHaveAttribute('aria-pressed', 'true');
  await row.locator('[data-ui="xs"]').click();
  await expect(page.locator('#sheet #pfUi [data-ui="xs"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect.poll(width).toBeLessThan(normal * 0.9);
  await page.reload();
  await ready(page);
  await begin(page);
  await expect.poll(width).toBeLessThan(normal * 0.9);
});
