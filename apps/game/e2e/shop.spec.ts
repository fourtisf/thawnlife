/**
 * Shop and live ops in local play (M7): the shop's catalogue with its buy buttons off and the note
 * saying why, the First Top-Up Gift and VIP screens, the Frost Pass (a tier reached and claimed on
 * the shared rules), and the Events entries for the Hall of Chiefs, the Frost Festival and the
 * Lucky Wheel (odds listed, the free spin landing on its segment).
 */
import { expect, test, type Page } from '@playwright/test';

interface Thaw {
  city: {
    gems: number;
    tokens: number;
    st: { storms: number };
    live: { passXp: number; passClaimable: number; wheelFree: boolean; firstTopUp: number };
  };
  game: { started: boolean };
  hud: { openShop(): void; openPass(): void; openEvents(): void; openVip(): void };
}

const thaw = <R>(page: Page, f: (t: Thaw) => R): Promise<R> =>
  page.evaluate(`(${f.toString()})(window.THAW)`) as Promise<R>;
const sheet = (page: Page) => page.locator('#sheet');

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

async function close(page: Page): Promise<void> {
  await page.locator('#mClose').click();
  await expect(page.locator('#modal')).toBeHidden();
}

test('shop local: catalogue with buying off and why, first top-up gift, VIP', async ({ page }) => {
  const errors = await start(page);
  const gems = await thaw(page, (t) => t.city.gems);

  await page.locator('#btnShop').click();
  await expect(sheet(page).locator('#shopScreen')).toBeVisible();
  await expect(sheet(page)).toContainText('Welcome Pack');
  await expect(sheet(page)).toContainText('Monthly Card');
  await expect(sheet(page)).toContainText('Rp 15.000');
  // every buy button is off, and the note says purchases need the app and the server
  const buys = sheet(page).locator('[data-buy]');
  expect(await buys.count()).toBeGreaterThanOrEqual(10);
  for (const b of await buys.all()) await expect(b).toBeDisabled();
  await expect(sheet(page).locator('#shopNote')).toContainText('THAWLINE app');
  await sheet(page).locator('[data-buy="gems160"]').click({ force: true });
  expect(await thaw(page, (t) => t.city.gems)).toBe(gems);

  // the strip opens the First Top-Up Gift
  await sheet(page).locator('#fbOpen').click();
  await expect(sheet(page).locator('#fbScreen')).toBeVisible();
  await expect(sheet(page)).toContainText('First Top-Up Gift');
  await expect(sheet(page).locator('#fbShop')).toBeVisible();
  await close(page);

  // 1ST TOP-UP button and VIP
  await page.locator('#btnFirst').click();
  await expect(sheet(page).locator('#fbScreen')).toBeVisible();
  await close(page);
  await page.locator('#btnVip').click();
  await expect(sheet(page).locator('#vipScreen')).toBeVisible();
  await expect(sheet(page).locator('.vipl > div')).toHaveCount(6);
  await sheet(page).locator('#vShop').click();
  await expect(sheet(page).locator('#shopScreen')).toBeVisible();
  await close(page);
  expect(errors).toEqual([]);
});

test('live local: Frost Pass claim, Hall, Festival, Lucky Wheel odds and free spin', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await start(page);

  // a survived blizzard is 120 Pass XP: tier 1 is reached and its free reward can be claimed
  await thaw(page, (t) => {
    t.city.st.storms += 1;
  });
  await expect.poll(() => thaw(page, (t) => t.city.live.passClaimable), { timeout: 10_000 }).toBe(1);
  await expect(page.locator('#passDot')).toBeVisible();
  await page.locator('#btnPass').click();
  await expect(sheet(page).locator('.ptier')).toHaveCount(20);
  await expect(sheet(page).locator('#buyPass')).toBeDisabled();
  const cell = sheet(page).locator('[data-pc="f0"]');
  await expect(cell).toHaveClass(/claim/);
  await cell.click();
  await expect(sheet(page).locator('[data-pc="f0"]')).toHaveClass(/done/);
  await expect.poll(() => thaw(page, (t) => t.city.live.passClaimable)).toBe(0);
  await close(page);

  // Events: the live rows come first
  await page.locator('#btnEvents').click();
  await expect(sheet(page).locator('[data-ev="hall"]')).toBeVisible();
  await expect(sheet(page).locator('[data-ev="fest"]')).toBeVisible();
  await expect(sheet(page).locator('[data-ev="wheel"]')).toBeVisible();

  await sheet(page).locator('[data-ev="hall"]').click();
  await expect(sheet(page).locator('#hallScreen .hocm')).toHaveCount(5);
  await expect(sheet(page).locator('#hallScreen')).toContainText('need a connection');
  await close(page);

  await page.locator('#btnEvents').click();
  await sheet(page).locator('[data-ev="fest"]').click();
  await expect(sheet(page).locator('#festScreen .fcard')).toHaveCount(6);
  await close(page);

  // Lucky Wheel: the odds are listed and add up to 100%; the free spin lands and pays
  await page.locator('#btnEvents').click();
  await sheet(page).locator('[data-ev="wheel"]').click();
  await expect(sheet(page).locator('#whOdds .rkr')).toHaveCount(8);
  const pcts = await sheet(page).locator('#whOdds .rkr > span').allTextContents();
  const sum = pcts.reduce((a, s) => a + Number(s.replace('%', '')), 0);
  expect(Math.abs(sum - 100)).toBeLessThan(1);
  await expect(sheet(page).locator('#whGo')).toHaveText('FREE SPIN');
  await sheet(page).locator('#whGo').click();
  await expect(sheet(page).locator('#whRes')).toContainText('You won', { timeout: 15_000 });
  await expect(sheet(page).locator('#whGo')).toContainText('SPIN');
  await expect(sheet(page).locator('#whGo')).not.toHaveText('FREE SPIN');
  expect(await thaw(page, (t) => t.city.live.wheelFree)).toBe(false);
  await close(page);
  expect(errors).toEqual([]);
});
