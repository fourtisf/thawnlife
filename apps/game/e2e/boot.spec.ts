import { expect, test, type Page } from '@playwright/test';

interface ThawHandle {
  city: { P: { x: number; y: number }; time: number; wood: number };
  game: { started: boolean };
}

async function boot(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/?seed=424242');
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  return errors;
}

const city = (page: Page) =>
  page.evaluate(() => {
    const t = (window as unknown as { THAW: ThawHandle }).THAW;
    return { x: t.city.P.x, y: t.city.P.y, time: t.city.time, started: t.game.started };
  });

test('web build boots to the start screen and renders the world', async ({ page }) => {
  const errors = await boot(page);
  await expect(page.locator('canvas#game')).toBeVisible();
  await expect(page.locator('#btnBegin')).toBeVisible();
  // the world animates behind the start screen
  const a = await city(page);
  await page.waitForTimeout(400);
  const b = await city(page);
  expect(b.time).toBeGreaterThan(a.time);
  expect(a.started).toBe(false);
  expect(errors).toEqual([]);
});

test('begin starts the run and the chief walks', async ({ page, isMobile }) => {
  const errors = await boot(page);
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: ThawHandle }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden();
  const p0 = await city(page);
  const moved = async () => {
    const p = await city(page);
    return Math.hypot(p.x - p0.x, p.y - p0.y);
  };
  // hold the input until the chief has walked (CI renders with software WebGL at a low frame rate)
  if (isMobile) {
    // virtual joystick: drag from a point in the lower half of the screen
    const vp = page.viewportSize()!;
    const sx = vp.width * 0.3;
    const sy = vp.height * 0.75;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 60, sy, { steps: 6 });
    await expect.poll(moved, { timeout: 8000 }).toBeGreaterThan(10);
    await page.mouse.up();
  } else {
    await page.keyboard.down('KeyD');
    await expect.poll(moved, { timeout: 8000 }).toBeGreaterThan(10);
    await page.keyboard.up('KeyD');
  }
  expect(errors).toEqual([]);
});
