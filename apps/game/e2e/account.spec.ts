/**
 * Account and store-compliance screens without a game server (M8): the start screen's Terms and
 * Privacy links, Settings → Account in local play, and the "update the game" screen when the
 * server answers 426 (mocked).
 */
import { expect, test, type Page } from '@playwright/test';

interface Thaw {
  game: { started: boolean };
}

const ready = (page: Page) =>
  page.waitForFunction(() => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true);

test('local play: Terms and Privacy on the start screen, and the Account screen says what it is', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?seed=424242');
  await ready(page);
  const terms = page.locator('#startTerms');
  await expect(terms).toContainText('By playing you accept the Terms of Service and the Privacy Policy.');
  const origin = new URL(page.url()).origin;
  await expect(terms.locator('a')).toHaveCount(2);
  await expect(terms.locator('a').first()).toHaveAttribute('href', `${origin}/terms`);
  await expect(terms.locator('a').last()).toHaveAttribute('href', `${origin}/privacy`);
  await expect(terms.locator('a').first()).toHaveAttribute('target', '_blank');
  // the browser build has no Apple / Google sign-in
  await expect(page.locator('#startSignIn')).toBeHidden();

  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
  await page.locator('.chief .av').click();
  await page.locator('#sheet #pfAccount').click();
  const acct = page.locator('#sheet #acctScreen');
  await expect(acct).toContainText('saved on this device only');
  await expect(acct.locator('#acctLegal a')).toHaveText(['Privacy Policy', 'Terms of Service', 'Support']);
  await expect(acct.locator('#acctDel')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a build below the live minimum gets the update screen (426)', async ({ page }) => {
  const api = 'http://api.mock.test';
  let seen = '';
  await page.route(`${api}/**`, (route) => {
    seen = route.request().headers()['x-client'] ?? '';
    return route.fulfill({
      status: 426,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'update_required', message: 'update to 9.0.0' }),
    });
  });
  await page.goto(`/?api=${encodeURIComponent(api)}`);
  const upd = page.locator('#update');
  await expect(upd).toBeVisible({ timeout: 15_000 });
  await expect(upd.locator('h2')).toHaveText('Update THAWLINE');
  // the browser build reloads to pick up the new client
  await expect(upd.locator('#updGo')).toHaveText('RELOAD');
  expect(seen).toMatch(/^web\/\d+\.\d+\.\d+$/);
});
