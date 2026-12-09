/**
 * Shop and live ops online (M7), against a running server in IAP test mode (`IAP_TEST_MODE=1`)
 * with the client's test store (`?iap=test`: `test:<id>` receipts): a gem pack bought once (the
 * same receipt sent again is a replay that grants nothing), the First Top-Up Gift claimed, the
 * free Lucky Wheel spin landing on the server's segment, the Frost Pass (claimed when a tier is
 * reached), the Frost Festival and the Hall of Chiefs, and an offer shown after a reported moment.
 *
 * Every test is a fresh guest (its own browser context), so the tests run side by side.
 */
import { expect, test, type Page } from '@playwright/test';

const API = process.env.E2E_API_URL;

interface Thaw {
  city: {
    serverAuth: boolean;
    gems: number;
    tokens: number;
    vipPts: number;
    army: { skins: string[]; pets: Record<string, unknown> };
    live: { firstTopUp: number; passClaimable: number; wheelFree: boolean; offer: { id: string } | null };
  };
  game: { started: boolean };
  iap: { finished: string[] } | null;
  shop: { trigger(t: string): void; offer(): { id: string; until: number } | null; buyBlock: string | null };
  session: { request<T>(path: string, body: unknown, key?: string): Promise<T> };
}
interface Purchase {
  product: string;
  replay: boolean;
  reward: { g?: number };
}

const W = (page: Page) => page.evaluate.bind(page);
const thaw = <R>(page: Page, f: (t: Thaw) => R): Promise<R> =>
  page.evaluate(`(${f.toString()})(window.THAW)`) as Promise<R>;
const sheet = (page: Page) => page.locator('#sheet');

test.skip(!API, 'E2E_API_URL not set');

async function begin(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/?api=${encodeURIComponent(API!)}&iap=test`);
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  expect(await thaw(page, (t) => t.city.serverAuth)).toBe(true);
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
  return errors;
}

async function close(page: Page): Promise<void> {
  await page.locator('#mClose').click();
  await expect(page.locator('#modal')).toBeHidden();
}

test('online shop: a test-receipt gem pack granted once, then the First Top-Up Gift', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  test.setTimeout(120_000);
  const errors = await begin(page);
  expect(await thaw(page, (t) => t.shop.buyBlock)).toBeNull();
  expect(await thaw(page, (t) => t.city.live.firstTopUp)).toBe(0);
  const g0 = await thaw(page, (t) => t.city.gems);

  await page.locator('#btnShop').click();
  await expect(sheet(page).locator('#shopScreen')).toBeVisible();
  await expect(sheet(page)).toContainText('Test store');
  const buy = sheet(page).locator('[data-buy="gems500"]');
  await expect(buy).toBeEnabled({ timeout: 15_000 });
  await buy.click();
  await expect.poll(() => thaw(page, (t) => t.city.gems), { timeout: 30_000 }).toBe(g0 + 680);
  expect(await thaw(page, (t) => t.city.vipPts)).toBe(399);
  // the store transaction was finished after the grant
  const receipts = await thaw(page, (t) => t.iap?.finished ?? []);
  expect(receipts).toHaveLength(1);
  expect(receipts[0]).toMatch(/^test:/);
  const receipt = page.locator('#rcpt');
  await expect(receipt).toContainText('+399 VIP Points');
  await expect(receipt).toContainText('Handful of Gems');

  // the same receipt again: a replay, nothing more is granted
  const again = await W(page)(
    (receipt) =>
      (window as unknown as { THAW: Thaw }).THAW.session.request<Purchase>('/iap/validate', {
        platform: 'apple',
        sku: 'thawline.gems500',
        receipt,
      }),
    receipts[0]!,
  );
  expect(again.replay).toBe(true);
  await page.waitForTimeout(500);
  expect(await thaw(page, (t) => t.city.gems)).toBe(g0 + 680);

  // the gift is unlocked: the strip and the 1ST TOP-UP button say so
  await expect.poll(() => thaw(page, (t) => t.city.live.firstTopUp)).toBe(1);
  await expect(page.locator('#btnFirst')).toHaveClass(/ready/);
  await expect(sheet(page).locator('#fbOpen')).toContainText('Ready to claim');
  // the receipt leads straight to the gift
  await expect(receipt).toContainText('First Top-Up Gift unlocked');
  await receipt.locator('#rcptFirst').click();
  await expect(receipt).toHaveCount(0);
  await expect(sheet(page).locator('#fbScreen')).toBeVisible();
  await sheet(page).locator('#fbGo').click();
  await expect(sheet(page).locator('#fbScreen .pill2.good')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => thaw(page, (t) => t.city.gems), { timeout: 30_000 }).toBe(g0 + 680 + 500);
  expect(await thaw(page, (t) => t.city.army.skins.includes('ember'))).toBe(true);
  expect(await thaw(page, (t) => !!t.city.army.pets.hound)).toBe(true);
  await close(page);
  await expect(page.locator('#btnFirst')).toBeHidden();
  expect(errors).toEqual([]);
});

test('online live ops: free wheel spin, Frost Pass, Festival, Hall, and an offer', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  test.setTimeout(150_000);
  const errors = await begin(page);

  // Lucky Wheel: the odds come from the server; the free spin lands on its segment
  await expect(page.locator('#evDot')).toBeVisible({ timeout: 15_000 });
  await page.locator('#btnEvents').click();
  await sheet(page).locator('[data-ev="wheel"]').click();
  await expect(sheet(page).locator('#whOdds .rkr')).toHaveCount(8, { timeout: 15_000 });
  await expect(sheet(page)).toContainText('game server');
  await expect(sheet(page).locator('#whGo')).toHaveText('FREE SPIN');
  await sheet(page).locator('#whGo').click();
  await expect(sheet(page).locator('#whRes')).toContainText('You won', { timeout: 30_000 });
  await expect(sheet(page).locator('#whGo')).not.toHaveText('FREE SPIN');
  await expect.poll(() => thaw(page, (t) => t.city.live.wheelFree)).toBe(false);
  await close(page);

  // Frost Pass: the server's tiers; a reached tier is claimed
  await page.locator('#btnPass').click();
  await expect(sheet(page).locator('.ptier')).toHaveCount(20, { timeout: 15_000 });
  await expect(sheet(page).locator('#buyPass')).toBeEnabled();
  if ((await thaw(page, (t) => t.city.live.passClaimable)) > 0) {
    await sheet(page).locator('.pcell.claim').first().click();
    await expect.poll(() => thaw(page, (t) => t.city.live.passClaimable), { timeout: 30_000 }).toBe(0);
  } else await expect(sheet(page).locator('#claimAll')).toBeDisabled();
  await close(page);

  // Frost Festival and Hall of Chiefs
  await page.locator('#btnEvents').click();
  await sheet(page).locator('[data-ev="fest"]').click();
  await expect(sheet(page).locator('#festScreen .fcard')).toHaveCount(6, { timeout: 15_000 });
  await close(page);
  await page.locator('#btnEvents').click();
  await sheet(page).locator('[data-ev="hall"]').click();
  await expect(sheet(page).locator('#hallScreen .hocm')).toHaveCount(5, { timeout: 15_000 });
  await expect(sheet(page).locator('#hallScreen')).not.toContainText(/requires? a server connection/);
  await close(page);

  // an offer moment (not enough gems): the server shows an offer, its chip opens the pop-up
  await thaw(page, (t) => t.shop.trigger('not_enough_gems'));
  await expect.poll(() => thaw(page, (t) => t.shop.offer()?.id ?? null), { timeout: 15_000 }).toBe('gems');
  const chip = page.locator('#trow [data-act="offer"]');
  await expect(chip).toBeVisible({ timeout: 10_000 });
  await chip.click();
  await expect(sheet(page).locator('#offerScreen')).toBeVisible();
  await expect(sheet(page).locator('#ofBuy')).toBeEnabled();
  const g0 = await thaw(page, (t) => t.city.gems);
  await sheet(page).locator('#ofBuy').click();
  await expect(page.locator('#modal')).toBeHidden({ timeout: 30_000 });
  await expect.poll(() => thaw(page, (t) => t.city.gems), { timeout: 30_000 }).toBeGreaterThan(g0);
  expect(await thaw(page, (t) => t.shop.offer())).toBeNull();
  await expect(chip).toBeHidden();
  expect(errors).toEqual([]);
});
