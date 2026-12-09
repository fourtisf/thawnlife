/**
 * The Ice Wyrm, the weekly alliance boss, in local play: the ALLIANCE screen's BOSS tab (the
 * simulated alliance), one attack through the prep sheet and the battle stage, and the damage and
 * attacks left on the tab afterwards.
 */
import { expect, test, type Page } from '@playwright/test';

interface Thaw {
  game: { started: boolean };
  city: unknown;
  systems: { grantHero(c: unknown, id: string, announce: boolean): boolean };
  alliance: { boss(): { left: number; mine: number; dmg: number } | null };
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

const sheet = (page: Page) => page.locator('#sheet');

test('local: the BOSS tab, one attack on the Ice Wyrm, damage and attacks left', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await start(page);
  await page.evaluate(() => {
    const t = (window as unknown as { THAW: Thaw }).THAW;
    t.systems.grantHero(t.city, 'sera', false);
  });
  await page.locator('#btnAlly').click();
  await expect(sheet(page).locator('#allyScreen')).toBeVisible({ timeout: 15_000 });
  // not in an alliance: the offline note stays on the first tab, the boss has its own
  await expect(sheet(page).locator('#allyOffline')).toBeVisible();
  await sheet(page).locator('[data-jt="boss"]').click();
  const tab = sheet(page).locator('#bossTab');
  await expect(tab).toBeVisible();
  await expect(tab.locator('#bossTitle')).toHaveText(/Ice Wyrm · Lv\.\d+/);
  await expect(tab.locator('#bossSegs .boss-seg')).toHaveCount(5);
  await expect(tab.locator('#bossLeft')).toHaveText('3 / 3');
  await expect(tab.locator('#bossSim')).toBeVisible();
  // the board lists who dealt damage this week: not the player yet
  await expect(tab.locator('#bossRanking .boss-rk.you')).toHaveCount(0);
  // ATTACK opens the prep sheet against the boss; FIGHT plays the fixed-length fight
  await tab.locator('#bossAttack').click();
  await expect(sheet(page).locator('.lp-foe canvas[data-squad^="enemy|wyrm|"]')).toHaveCount(1);
  await expect(sheet(page).locator('#lpEst')).toHaveText(/\d/);
  // free attacks: no Stamina on the button
  await expect(sheet(page).locator('#lpFight')).toHaveText('ATTACK · 3 LEFT');
  await expect(sheet(page).locator('#lpFight')).toBeEnabled();
  await sheet(page).locator('#lpFight').click();
  await expect(sheet(page).locator('.battle')).toBeVisible({ timeout: 15_000 });
  await expect(sheet(page).locator('#bossLive')).toBeVisible();
  await sheet(page).locator('#bSkip').click();
  const res = sheet(page).locator('#bossResult');
  await expect(res).toBeVisible({ timeout: 60_000 });
  const dmg = Number((await res.locator('#bossResDmg').innerText()).replace(/\D/g, ''));
  expect(dmg).toBeGreaterThan(0);
  await expect(res.locator('#bossResLeft')).toContainText('2 / 3');
  await res.locator('#bBack').click();
  // back on the tab: one attack spent, my damage this week on the board
  await expect(sheet(page).locator('#bossTab #bossLeft')).toHaveText('2 / 3', { timeout: 15_000 });
  await expect(sheet(page).locator('#bossTab #bossMine')).not.toHaveText('0');
  await expect(sheet(page).locator('#bossTab #bossRanking .boss-rk.you')).toHaveCount(1);
  const s = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.alliance.boss());
  expect(s?.left).toBe(2);
  expect(s?.mine).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
