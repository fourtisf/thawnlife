import { expect, test, type Page } from '@playwright/test';

/** Debug handle (window.THAW) as far as these tests touch it. */
interface Thaw {
  city: {
    gems: number;
    wood: number;
    coal: number;
    meat: number;
    tomes: number;
    B: Record<string, { built: boolean; lvl: number }>;
    army: {
      heroes: Record<string, { stars: number } | undefined>;
      troops: Record<string, number[]>;
      trainQ: unknown;
      energy: number;
      skin: string;
      lineup: Record<string, string>;
    };
  };
  game: { started: boolean };
  systems: { grantHero(c: unknown, id: string, announce: boolean): boolean };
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

test('Heroes: odds always shown, recruit ×1 reveals a new hero', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  await page.evaluate(() => {
    (window as unknown as { THAW: Thaw }).THAW.city.gems = 250;
  });
  await page.locator('#btnHeroes').click();
  await expect(sheet(page).locator('h2')).toHaveText('Heroes');
  await expect(sheet(page).locator('.hcard')).toHaveCount(7);
  await expect(sheet(page).locator('#odds')).toContainText('SSR 5%');
  await expect(sheet(page).locator('#odds')).toContainText('R 60%');
  await expect(sheet(page).locator('#bnEnd')).toBeVisible();
  await sheet(page).locator('#rec1').click();
  await expect(sheet(page).locator('.reveal .rcard')).toHaveCount(1);
  await expect(sheet(page).locator('.rcard .new')).toHaveText('NEW');
  const gems = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.gems);
  expect(gems).toBe(150);
  await sheet(page).locator('#recOk').click();
  await expect(sheet(page).locator('.hcard:not(.lock)')).toHaveCount(1);
  await expect(sheet(page).locator('#odds')).toContainText('150 gems');
  expect(errors).toEqual([]);
});

test('War Camp: train troops and finish them with a speed-up', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  const before = await page.evaluate(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    c.B.camp!.built = true;
    c.B.camp!.lvl = 1;
    c.wood = c.coal = c.meat = 100_000;
    c.gems = 5000;
    return c.army.troops.shield![0]!;
  });
  await page.locator('#btnTroops').click();
  await expect(sheet(page).locator('h2')).toHaveText('Troops');
  await expect(sheet(page).locator('.tcard')).toHaveCount(4);
  await sheet(page).locator('#cR').fill('20');
  await expect(sheet(page).locator('#cN')).toHaveText('20');
  await sheet(page).locator('#cGo').click();
  await expect(sheet(page).locator('#cTime')).toBeVisible();
  // finish now: free when short enough, otherwise with gems
  await sheet(page).locator('[data-qsp^="train:"]').last().click();
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const c = (window as unknown as { THAW: Thaw }).THAW.city;
          return c.army.trainQ === null ? c.army.troops.shield![0]! : -1;
        }),
      { timeout: 30_000 },
    )
    .toBe(before + 20);
  await expect(sheet(page).locator('#cGo')).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('Battle: expedition battle plays out and spends energy', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await start(page);
  await page.evaluate(() => {
    const t = (window as unknown as { THAW: Thaw }).THAW;
    t.systems.grantHero(t.city, 'sera', false);
  });
  await page.locator('#btnBattle').click();
  await expect(sheet(page).locator('h2')).toHaveText('Trip');
  await expect(sheet(page).locator('.afk')).toBeVisible();
  await expect(sheet(page).locator('[data-slot]').first()).toContainText('Sera');
  // the team is the player's pick: open the prep sheet, take Sera out and back in, pick her
  // troops, save
  await sheet(page).locator('#teamEdit').click();
  await expect(sheet(page).locator('h2')).toHaveText('Prepare your army');
  await expect(sheet(page).locator('.lp-foe')).toHaveCount(3);
  await expect(sheet(page).locator('.tp-card')).toHaveCount(1);
  await sheet(page).locator('.tp-card').first().click();
  await expect(sheet(page).locator('#tpOk')).toBeDisabled();
  // an empty slot can be tapped: it points at the heroes to pick (they sit right under the slots)
  await sheet(page).locator('[data-add]').first().click();
  await expect(sheet(page).locator('#lpGrid')).toHaveClass(/\bflash\b/);
  await sheet(page).locator('.tp-card').first().click();
  await expect(sheet(page).locator('.lp-slot:not(.empty)')).toHaveCount(1);
  await sheet(page).locator('[data-tr="sera:shield"]').click();
  await expect(sheet(page).locator('[data-tr="sera:shield"]')).toHaveClass(/\bon\b/);
  await sheet(page).locator('#tpOk').click();
  await expect(sheet(page).locator('#goExp')).toBeVisible();
  const lineup = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.army.lineup);
  expect(lineup).toEqual({ sera: 'shield' });
  // BATTLE opens the prep sheet again, FIGHT goes in
  await sheet(page).locator('#goExp').click();
  await expect(sheet(page).locator('#lpFight')).toBeEnabled();
  await sheet(page).locator('#lpFight').click();
  await expect(sheet(page).locator('.battle')).toBeVisible();
  // the skill buttons and AUTO (AUTO plays the skills on its own)
  await expect(sheet(page).locator('#sk-h0')).toBeVisible();
  await expect(sheet(page).locator('#sk-a0')).toBeVisible();
  await sheet(page).locator('#skAuto').click();
  await expect(sheet(page).locator('#skAuto')).toHaveClass(/\bon\b/);
  // the speed button cycles 1× → 2× → 3× → 4× (and is remembered)
  await expect(sheet(page).locator('#skSpd')).toHaveText('1×');
  for (const n of [2, 3, 4]) {
    await sheet(page).locator('#skSpd').click();
    await expect(sheet(page).locator('#skSpd')).toHaveText(`${n}×`);
  }
  expect(await page.evaluate(() => localStorage.getItem('thawline.battle.speed'))).toBe('4');
  // the replay runs on timers; software WebGL on CI starves them, so allow a long playback
  await expect(sheet(page).locator('#bBack')).toBeVisible({ timeout: 120_000 });
  await expect(sheet(page).locator('#bRes h2')).toHaveText(/VICTORY|DEFEAT/);
  const energy = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.army.energy);
  expect(energy).toBe(9);
  await sheet(page).locator('#bBack').click();
  await expect(sheet(page).locator('#goExp')).toBeVisible();
  await sheet(page).locator('[data-btab="arena"]').click();
  // M6: the arena needs the game server; local play shows why
  await expect(sheet(page).locator('#arenaOffline')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Profile: Chief, Gear, Pets and Skins tabs', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  await page.locator('.chief .av').click();
  await expect(sheet(page).locator('.m-kicker').first()).toHaveText('Chief profile');
  await expect(sheet(page).locator('.pbars .pb')).toHaveCount(7);
  await sheet(page).locator('[data-pt="gear"]').click();
  await expect(sheet(page).locator('.gslot')).toHaveCount(6);
  await sheet(page).locator('[data-pt="pets"]').click();
  await expect(sheet(page).locator('.petc')).toHaveCount(3);
  await sheet(page).locator('[data-pt="skins"]').click();
  await expect(sheet(page).locator('.skc')).toHaveCount(12);
  await expect(sheet(page).locator('#skWard')).toContainText('Outfits 1 / 12');
  // the gift-only outfit points to the First Top-Up Gift (M7)
  await expect(sheet(page).locator('[data-fb]')).toHaveText('1ST TOP-UP GIFT');
  await sheet(page).locator('[data-fb]').click();
  await expect(sheet(page).locator('#fbScreen')).toBeVisible();
  await page.locator('#mClose').click();
  await expect(page.locator('#modal')).toBeHidden();
  await page.locator('.chief .av').click();
  await sheet(page).locator('[data-pt="skins"]').click();
  await page.evaluate(() => {
    (window as unknown as { THAW: Thaw }).THAW.city.gems = 5000;
  });
  await sheet(page).locator('[data-buysk="pine"]').click();
  await expect(sheet(page).locator('.skc.on')).toContainText('Pine');
  const skin = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.army.skin);
  expect(skin).toBe('pine');
  // M10: an epic outfit for gems adds to the wardrobe; legendaries point to their bundle
  await sheet(page).locator('[data-buysk="blizzard"]').click();
  await expect(sheet(page).locator('.skc.on')).toContainText('Blizzard Warlord');
  await expect(sheet(page).locator('#skWard')).toContainText('Outfits 3 / 12');
  await expect(sheet(page).locator('#skWard')).toContainText('+3.0% troop attack & health');
  await expect(sheet(page).locator('.skc.legendary')).toHaveCount(2);
  await sheet(page).locator('[data-skshop="phoenix"]').click();
  await expect(sheet(page).locator('#shopScreen')).toBeVisible();
  expect(errors).toEqual([]);
});
