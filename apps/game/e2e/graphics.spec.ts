/**
 * Graphics quality (M8 performance pass), local play: Settings → Graphics names the tier "Auto"
 * picked, choosing Low saves and reloads into the low tier (fewer device pixels, half-size ground),
 * and the scene behind an open menu (the game is paused there) is drawn less often.
 */
import { expect, test, type Page } from '@playwright/test';

interface Thaw {
  game: {
    started: boolean;
    quality: { tier: 'high' | 'low'; pref: string; resolution: number; menuFps: number };
    app: { renderer: { resolution: number; render: (...a: unknown[]) => void } };
  };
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

test('Settings → Graphics: Auto names its tier, Low reloads into the low tier', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?seed=424242');
  await ready(page);
  const auto = await thaw(page, (t) => t.game.quality);
  expect(auto.pref).toBe('auto');
  await begin(page);
  await page.locator('.chief .av').click();
  const gfx = page.locator('#sheet #pfGfx');
  await expect(gfx.locator('[data-gfx="auto"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(gfx.locator('[data-gfx="auto"]')).toHaveText(
    auto.tier === 'low' ? 'Auto (Low)' : 'Auto (High)',
  );
  await gfx.locator('[data-gfx="low"]').click();
  await expect(page.locator('.toast').filter({ hasText: 'Graphics changed' })).toBeVisible();
  await page.waitForEvent('load');
  await ready(page);
  const q = await thaw(page, (t) => ({ ...t.game.quality, res: t.game.app.renderer.resolution }));
  expect(q.tier).toBe('low');
  expect(q.pref).toBe('low');
  expect(q.res).toBeLessThanOrEqual(1.5);
  await begin(page);
  await page.locator('.chief .av').click();
  await expect(page.locator('#sheet #pfGfx [data-gfx="low"]')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('behind an open menu the scene is drawn less often', async ({ page }) => {
  await page.goto('/?seed=424242&quality=high');
  await ready(page);
  await begin(page);
  // count scene draws for two seconds with nothing open, then with the profile open
  const draws = (ms: number) =>
    page.evaluate((ms) => {
      const r = (window as unknown as { THAW: Thaw }).THAW.game.app.renderer;
      const orig = r.render;
      let n = 0;
      r.render = function (...a: unknown[]) {
        n++;
        return orig.apply(this, a);
      };
      return new Promise<number>((done) =>
        setTimeout(() => {
          r.render = orig;
          done(n);
        }, ms),
      );
    }, ms);
  const open = await draws(2000);
  await page.locator('.chief .av').click();
  await expect(page.locator('#sheet .m-kicker').first()).toBeVisible();
  const menu = await draws(2000);
  // at most menuFps (20) a second behind the menu, plus the lighting pass's own draws
  expect(menu).toBeLessThanOrEqual(2 * 20 * 2 + 4);
  expect(menu).toBeGreaterThan(0);
  if (open > 2 * 25 * 2) expect(menu).toBeLessThan(open);
});
