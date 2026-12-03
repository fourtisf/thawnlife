/**
 * M5 in local play: the ALLIANCE screen explains that alliances need the game server, and the
 * Frost Colossus city fight runs end to end (forced to start now through the THAW debug handle).
 */
import { expect, test, type Page } from '@playwright/test';

interface Thaw {
  city: { gems: number; col: { actor: unknown; dmg: number } };
  game: { started: boolean };
  colossus: {
    start(): void;
    hit(d?: number): number;
    end(): void;
    state(): { n: number; at: number | null; best: number; live: boolean; dmg: number };
  };
}

async function start(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/?seed=424242');
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
  return errors;
}

test('local: the ALLIANCE screen opens greyed out with the offline note', async ({ page }) => {
  const errors = await start(page);
  await page.locator('#btnAlly').click();
  await expect(page.locator('#sheet #allyScreen')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sheet #allyOffline')).toHaveText(
    'Alliances need a connection to the game server',
  );
  await expect(page.locator('#sheet .ally-off')).toBeVisible();
  await expect(page.locator('#sheet #aCreate')).toBeDisabled();
  await page.locator('#sheet #mClose').click();
  await expect(page.locator('#modal')).toBeHidden();
  expect(errors).toEqual([]);
});

test('local: the Frost Colossus fight is scored and rewarded', async ({ page }) => {
  const errors = await start(page);
  const gems0 = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.gems);
  await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.colossus.start());
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.colossus.state().live), {
      timeout: 15_000,
    })
    .toBe(true);
  // the HUD chip shows the live fight
  await expect(page.locator('#trow .tchip.col')).toBeVisible({ timeout: 15_000 });
  // three torch-sized hits (20 units each ≈ 16 400 points) land in tier 1 (30K–80K)
  const pts = await page.evaluate(() => {
    const t = (window as unknown as { THAW: Thaw }).THAW;
    return [t.colossus.hit(20), t.colossus.hit(20), t.colossus.hit(20)];
  });
  for (const p of pts) expect(p).toBeGreaterThan(14_000);
  await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.colossus.end());
  const card = page.locator('#sheet #colResult');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card).toContainText('1 / 5');
  await expect(card).toContainText('Reward tier');
  await expect(card.locator('#colRew .it').first()).toBeVisible();
  // the local finish granted the reward and recorded the best damage
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.gems), {
      timeout: 15_000,
    })
    .toBeGreaterThan(gems0);
  const st = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.colossus.state());
  expect(st.live).toBe(false);
  expect(st.n).toBe(1);
  expect(st.best).toBeGreaterThanOrEqual(30_000);
  await card.locator('#claimCol').click();
  await expect(page.locator('#modal')).toBeHidden();
  expect(errors).toEqual([]);
});
