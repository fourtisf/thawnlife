import { expect, test } from '@playwright/test';

test('web build boots and renders a canvas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  await expect(page.locator('canvas').first()).toBeVisible();
  expect(errors).toEqual([]);
});
