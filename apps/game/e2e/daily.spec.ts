/**
 * The Daily screen in local play (M9): the DAILY dot, two tasks claimed for their points, today's
 * first chest opened into the city, the 7-Day Rewards sign-in claimed once a day, the Events
 * row for it, and an achievement tier claimed from the profile. Runs on desktop and on the phone.
 */
import { expect, test, type Page } from '@playwright/test';

interface Thaw {
  city: {
    gems: number;
    wood: number;
    coal: number;
    signin: { day: number; last: string };
    st: { wood: number; mined: number };
  };
  game: { started: boolean };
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
  await page.goto('/?seed=424242&quality=low');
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

test('daily local: tasks, a chest, the sign-in, the Events row and an achievement', async ({ page }) => {
  const errors = await start(page);
  // the sign-in is ready on a fresh city
  await expect(page.locator('#giftDot')).toBeVisible();

  // chop 30 logs and mine 15 ore today
  await thaw(page, (t) => {
    t.city.st.wood += 30;
    t.city.st.mined += 15;
  });
  await page.locator('#btnGift').click();
  await expect(sheet(page).locator('#dailyScreen')).toBeVisible();
  await expect(sheet(page).locator('[data-dt="day"]')).toHaveClass(/on/);
  const chop = sheet(page).locator('[data-tk="chop"]');
  await expect(chop).toBeEnabled();
  // a task still to do has no CLAIM: it says what to do, and GO takes you there
  await expect(sheet(page).locator('[data-tk="feed"]')).toHaveCount(0);
  await expect(sheet(page).locator('[data-go="feed"]')).toBeVisible();
  await expect(sheet(page).locator('.tk-how li')).toHaveCount(3);
  await expect(sheet(page).locator('.tk-chests .tk-chest')).toHaveCount(5);
  await chop.click();
  await expect(chop).toHaveCount(0);
  await sheet(page).locator('[data-tk="mine"]').click();
  await expect(sheet(page).locator('[data-tk="mine"]')).toHaveCount(0);
  await expect(sheet(page).locator('.tk-pts')).toHaveText('20');

  // 20 points open today's first chest; the second needs more
  const wood = await thaw(page, (t) => t.city.wood);
  await expect(sheet(page).locator('.actv [data-ch="day:0"]')).toHaveClass(/ready/);
  await sheet(page).locator('.actv [data-ch="day:0"]').click();
  await expect(sheet(page).locator('.actv [data-ch="day:0"]')).toHaveClass(/got/);
  expect(await thaw(page, (t) => t.city.wood)).toBeGreaterThan(wood);
  await sheet(page).locator('.actv [data-ch="day:1"]').click();
  await expect(page.locator('#mtoasts')).toContainText('40');

  // the week counts the same points
  await sheet(page).locator('[data-dt="week"]').click();
  await expect(sheet(page).locator('.tk-pts')).toHaveText('20');

  await expect(sheet(page).locator('[data-dt="sign"]')).toHaveText('SIGN-IN · 1');
  await sheet(page).locator('[data-dt="day"]').click();
  await expect(sheet(page).locator('.li.tk.todo', { hasText: 'Train troops' })).toContainText(
    'Open the Camp and train troops',
  );
  await sheet(page).locator('[data-go="train"]').click();
  await expect(sheet(page).locator('#dailyScreen')).toHaveCount(0);
  await expect(sheet(page)).toContainText('Troops');
  await close(page);

  // Events: the sign-in row's CLAIM opens 7-Day Rewards
  await page.locator('#btnEvents').click();
  await sheet(page).locator('[data-ev="signin"]').click();
  await expect(sheet(page).locator('#dailyScreen')).toBeVisible();
  await expect(sheet(page)).toContainText('7-Day Rewards');
  await expect(sheet(page).locator('.day.d7')).toBeVisible();
  // day 1 now, then tomorrow
  const claim = sheet(page).locator('#claimDaily');
  await expect(claim).toBeEnabled();
  await claim.click();
  await expect(sheet(page).locator('#claimDaily')).toBeDisabled();
  await expect(sheet(page).locator('#siNext')).toBeVisible();
  await expect(sheet(page).locator('[data-dt="sign"]')).toHaveText('SIGN-IN');
  expect(await thaw(page, (t) => t.city.signin.day)).toBe(1);
  await close(page);
  await expect(page.locator('#giftDot')).toBeHidden();
  await page.locator('#btnEvents').click();
  await expect(sheet(page).locator('[data-evd="signin"]')).toContainText('1 / 7');
  await expect(sheet(page).locator('[data-ev="signin"]')).toHaveCount(0);
  await close(page);

  // achievements: 30 logs reach no tier; 60 do
  await thaw(page, (t) => {
    t.city.st.wood = 60;
  });
  await expect(page.locator('#profDot')).toBeVisible();
  await page.locator('.chief').click();
  await sheet(page).locator('[data-pt="ach"]').click();
  await expect(sheet(page).locator('#achList')).toBeVisible();
  const gems = await thaw(page, (t) => t.city.gems);
  await sheet(page).locator('[data-ach="chop"]').click();
  await expect(sheet(page).locator('[data-ach="chop"]')).toBeDisabled();
  expect(await thaw(page, (t) => t.city.gems)).toBeGreaterThan(gems);
  await close(page);
  await expect(page.locator('#profDot')).toBeHidden();

  expect(errors).toEqual([]);
});
