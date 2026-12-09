/**
 * Language (M8), local play: every player starts in English, even on a device set to Indonesian,
 * and switches to Indonesian from the Chief profile's Settings (the page reloads into it).
 */
import { expect, test, type Page } from '@playwright/test';

interface Thaw {
  game: { started: boolean };
}

async function boot(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/?seed=424242');
  await ready(page);
  return errors;
}

const ready = (page: Page) =>
  page.waitForFunction(() => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true);

async function begin(page: Page): Promise<void> {
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
}

test.describe('Indonesian device', () => {
  test.use({ locale: 'id-ID' });

  test('still starts in English', async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#btnBegin')).toHaveText('LIGHT THE FURNACE');
    await begin(page);
    await expect(page.locator('#btnBuild .nl')).toHaveText('BUILD');
    expect(errors).toEqual([]);
  });
});

test.describe('English device', () => {
  test.use({ locale: 'en-US' });

  test('Settings → Language → Bahasa Indonesia reloads into Indonesian', async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#btnBegin')).toHaveText('LIGHT THE FURNACE');
    await begin(page);
    await expect(page.locator('#btnBuild .nl')).toHaveText('BUILD');
    await page.locator('.chief .av').click();
    const lang = page.locator('#sheet #pfLang');
    await expect(lang.locator('[data-lang="en"]')).toHaveAttribute('aria-pressed', 'true');
    await lang.locator('[data-lang="id"]').click();
    await page.waitForEvent('load');
    await ready(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
    // the run was saved before the reload
    await expect(page.locator('#btnBegin')).toHaveText('LANJUTKAN');
    await begin(page);
    await expect(page.locator('#btnBuild .nl')).toHaveText('BANGUN');
    await expect(page.locator('#qText')).toHaveText(/^Tebang 8 kayu/);
    await page.locator('.chief .av').click();
    await expect(page.locator('#sheet #pfLang [data-lang="id"]')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });
});
