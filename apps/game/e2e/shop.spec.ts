/**
 * Shop and live ops in local play (M7): the shop's catalogue with its buy buttons off and the note
 * saying why, the First Top-Up Gift and VIP screens, the Frost Pass (a tier reached and claimed on
 * the shared rules), and the Events entries for the Hall of Chiefs, the Frost Festival and the
 * Lucky Wheel (odds listed, the free spin landing on its segment), and the ITEMS tab (M10): a combat
 * boost bought with gems, used, its timer on the tab and its badge on the HUD. The test build's shop
 * (`?testshop`, the offline test APK) buys for free on this device's save. Also the builders, and the
 * later buildings the Furnace level opens (listed in Build with the level each needs).
 */
import { expect, test, type Page } from '@playwright/test';

interface Thaw {
  city: {
    gems: number;
    tokens: number;
    army: { items: Record<string, number>; boosts: Record<string, { v: number; until: number }> };
    st: { storms: number };
    live: { passXp: number; passClaimable: number; wheelFree: boolean; firstTopUp: number };
  };
  game: { started: boolean };
  hud: { openShop(): void; openPass(): void; openEvents(): void; openVip(): void };
}

const thaw = <R>(page: Page, f: (t: Thaw) => R): Promise<R> =>
  page.evaluate(`(${f.toString()})(window.THAW)`) as Promise<R>;
const sheet = (page: Page) => page.locator('#sheet');

async function start(page: Page, query = ''): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`/?seed=424242${query}`);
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
  await expect(sheet(page)).toContainText('$3.99');
  await expect(sheet(page).locator('.gem-card')).toHaveCount(6);
  await expect(sheet(page).locator('[data-buy="gems26000"]')).toContainText('BEST VALUE');
  await expect(sheet(page).locator('[data-buy="gems26000"]')).toContainText('+9,999 VIP');
  // value worked out from the game's gem prices, and how the payment and delivery work
  await expect(sheet(page).locator('#shStarter')).toContainText('+80% VALUE');
  await expect(sheet(page).locator('#shStarter')).not.toContainText('−80%');
  await expect(sheet(page).locator('#shTrust')).toContainText('Safe payment through');
  await expect(sheet(page).locator('#shTrust')).toContainText('$3.99 = 399 points');
  await expect(sheet(page).locator('#shVip')).toContainText('VIP 0');
  await expect(sheet(page).locator('#fbOpen')).toContainText('from $3.99');
  // every buy button is off, and the note says purchases need the app and the server
  const buys = sheet(page).locator('[data-buy]');
  expect(await buys.count()).toBeGreaterThanOrEqual(10);
  for (const b of await buys.all()) await expect(b).toBeDisabled();
  await expect(sheet(page).locator('#shopNote')).toContainText('THAWLINE app');
  await sheet(page).locator('[data-buy="gems500"]').click({ force: true });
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
  await expect(sheet(page).locator('#hallScreen')).toContainText('Go online');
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

test('items local: buy a combat boost with gems, use it, see its timer and the HUD badge', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  await thaw(page, (t) => {
    t.city.gems = 1000;
  });
  await expect(page.locator('#bstBadges')).toBeHidden();

  await page.locator('#btnShop').click();
  await expect(sheet(page).locator('[data-shtab="topup"]')).toHaveClass(/on/);
  await sheet(page).locator('[data-shtab="items"]').click();
  await expect(sheet(page).locator('[data-shtab="items"]')).toHaveClass(/on/);
  await expect(sheet(page).locator('.bst-card')).toHaveCount(5);
  await expect(sheet(page).locator('#bstNone')).toBeVisible();
  await expect(sheet(page).locator('[data-bstuse]')).toHaveCount(0);

  // Battle Banner: 600 gems for troop ATK +25% over 4 hours
  const banner = sheet(page).locator('.bst-card', { hasText: 'Battle Banner' });
  await expect(banner).toContainText('Troop ATK +25% · 4h');
  await banner.locator('[data-bstbuy="banner"]').click();
  await expect(sheet(page).locator('.bst-card', { hasText: 'Battle Banner' })).toContainText('Owned: 1');
  expect(await thaw(page, (t) => t.city.gems)).toBe(400);
  // 400 gems left: a second banner is out of reach, a horn is not
  await expect(sheet(page).locator('[data-bstbuy="banner"]')).toBeDisabled();
  await expect(sheet(page).locator('[data-bstbuy="horn"]')).toBeEnabled();

  await sheet(page).locator('[data-bstuse="banner"]').click();
  await expect(sheet(page).locator('#bstRun [data-bst="atk"]')).toContainText('Troop ATK +25%');
  await expect(sheet(page).locator('#bstRun [data-bst="atk"]')).toContainText('left');
  const army = await thaw(page, (t) => t.city.army);
  expect(army.items.banner ?? 0).toBe(0);
  expect(army.boosts.atk?.v).toBe(0.25);

  // a weaker horn waits while the banner runs
  await sheet(page).locator('[data-bstbuy="horn"]').click();
  await expect(sheet(page).locator('[data-bstuse="horn"]')).toBeDisabled();
  await close(page);

  // the HUD shows the running boost, and tapping it opens ITEMS
  await expect(page.locator('#bstBadges')).toBeVisible();
  await expect(page.locator('#bstBadges')).toContainText('+25%');
  await page.locator('#bstBadges').click();
  await expect(sheet(page).locator('[data-shtab="items"]')).toHaveClass(/on/);
  await close(page);
  // the plain shop button opens on TOP-UP again
  await page.locator('#btnShop').click();
  await expect(sheet(page).locator('[data-shtab="topup"]')).toHaveClass(/on/);
  await close(page);
  expect(errors).toEqual([]);
});

test('top-up local: Daily Deal, Growth Fund (claimed by furnace level), legendary bundles, War Chest', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  await expect(page.locator('#shopDot')).toBeHidden();
  await page.locator('#btnShop').click();
  const s = sheet(page);
  // every new product is listed, its buy button off here (local play)
  await expect(s.locator('#shDeal')).toContainText('Daily Deal');
  await expect(s.locator('#shDeal')).toContainText("Chief's Fury");
  await expect(s.locator('[data-buy="daily"]')).toBeDisabled();
  await expect(s.locator('#shFund .fst')).toHaveCount(7);
  await expect(s.locator('#shFund')).toContainText('5,000 Gems');
  await expect(s.locator('[data-buy="fund"]')).toBeDisabled();
  await expect(s.locator('#shBundles .lgb')).toHaveCount(6);
  for (const name of [
    'Phoenix of the Thaw',
    'Winter King',
    'Storm Caller',
    'Frost Empress',
    'Sunforge Titan',
    'Shadow Fang',
  ])
    await expect(s.locator('#shBundles')).toContainText(name);
  await expect(s.locator('#shBundles')).toContainText('+100% VALUE');
  await expect(s.locator('[data-buy="bundle.phoenix"]')).toBeDisabled();
  await expect(s.locator('[data-buy="warchest"]')).toBeDisabled();
  await close(page);

  // a fund owned (online it comes with the purchase) and the furnace at Lv.5: two milestones wait
  await page.evaluate(() => {
    const c = (
      window as unknown as {
        THAW: { city: { llive: { fund: { on: boolean } }; furnace: { lvl: number } } };
      }
    ).THAW.city;
    c.llive.fund.on = true;
    c.furnace.lvl = 5;
  });
  await expect(page.locator('#shopDot')).toBeVisible({ timeout: 5000 });
  await page.locator('#btnShop').click();
  await expect(s.locator('#shFund [data-fund]')).toHaveCount(2);
  await expect(s.locator('#fundProg')).toHaveText('0 / 5,000 Gems claimed');
  const gems = await thaw(page, (t) => t.city.gems);
  await s.locator('[data-fund="0"]').click();
  await expect(s.locator('#fundProg')).toHaveText('300 / 5,000 Gems claimed');
  await expect(s.locator('#shFund [data-fund]')).toHaveCount(1);
  expect(await thaw(page, (t) => t.city.gems)).toBe(gems + 300);
  await s.locator('[data-fund="1"]').click();
  await expect(s.locator('#fundProg')).toHaveText('700 / 5,000 Gems claimed');
  await close(page);
  await expect(page.locator('#shopDot')).toBeHidden({ timeout: 5000 });
  expect(errors).toEqual([]);
});

test('test shop (?testshop, the offline test APK): products bought free, kept in the save', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).host));
  const errors = await start(page, '&testshop');
  const gems = await thaw(page, (t) => t.city.gems);
  await page.locator('#btnShop').click();
  const s = sheet(page);
  await expect(s.locator('#shopNote')).toContainText('Test build: purchases are free');
  await expect(s.locator('[data-buy="daily"]')).toBeEnabled();
  await expect(s.locator('[data-buy="daily"] + .vipc')).toHaveText('+399 VIP');
  await s.locator('[data-buy="daily"]').click();
  // the receipt lists what came in, the VIP points and the First Top-Up Gift it unlocked
  const receipt = page.locator('#rcpt');
  await expect(receipt).toContainText('Daily Deal');
  await expect(receipt).toContainText('+399 VIP Points');
  await expect(receipt).toContainText('VIP 2 unlocked');
  await expect(receipt.locator('#rcptFirst')).toBeVisible();
  await receipt.locator('#rcptOk').click();
  await expect(receipt).toHaveCount(0);
  await expect(s.locator('[data-buy="daily"]')).toBeDisabled();
  await s.locator('[data-buy="bundle.phoenix"]').click();
  await expect(receipt).toContainText('Phoenix of the Thaw Skin — equipped');
  await expect(receipt.locator('#rcptFirst')).toHaveCount(0);
  // Esc closes the receipt, not the shop under it
  await page.keyboard.press('Escape');
  await expect(receipt).toHaveCount(0);
  await expect(s.locator('#shopScreen')).toBeVisible();
  await expect(s.locator('[data-buy="bundle.phoenix"]')).toBeDisabled();
  await close(page);
  const after = await thaw(page, (t) => ({
    gems: t.city.gems,
    first: t.city.live.firstTopUp,
    items: t.city.army.items,
  }));
  expect(after.gems).toBe(gems + 700 + 1000);
  expect(after.first).toBe(1);
  expect(after.items).toMatchObject({ horn: 1, ward: 1, fury: 6, banner: 2 });
  // the purchases live in this device's save
  await page.reload();
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  expect(await thaw(page, (t) => t.city.gems)).toBe(after.gems);
  // no server, no store: every request stays on the page's own host
  expect(new Set(requests)).toEqual(new Set([new URL(page.url()).host]));
  expect(errors).toEqual([]);
});

test('builders: the 🔨 pill, the tip when the builder is busy, and the Second Builder (test shop)', async ({
  page,
}) => {
  type BuildThaw = {
    THAW: {
      city: {
        builder2: boolean;
        now(): number;
        furnace: { build: { toLvl: number; startAt: number; endAt: number; total: number } | null };
      };
    };
  };
  const errors = await start(page, '&testshop');
  const pill = page.locator('#bldPill');
  await expect(page.locator('#bldN')).toHaveText('1/1');
  await expect(page.locator('#bldPlus')).toBeVisible();
  // the only builder goes to work on the Furnace
  await page.evaluate(() => {
    const c = (window as unknown as BuildThaw).THAW.city;
    const now = c.now();
    c.furnace.build = { toLvl: 2, startAt: now, endAt: now + 600_000, total: 600_000 };
  });
  await expect(page.locator('#bldN')).toHaveText('0/1');
  await expect(pill).toHaveClass(/want/);
  await expect(page.locator('#tkB')).toHaveClass(/want/);
  await expect(page.locator('#toasts')).toContainText('Your builder is busy', { timeout: 5_000 });
  // the pill opens the Builders screen: the job, and the Second Builder for sale
  await pill.click();
  const s = sheet(page);
  await expect(s.locator('.bs-slot.busy')).toContainText('Furnace → Lv.2');
  await expect(s.locator('.bs-slot.vip')).toBeVisible();
  const buy = s.locator('#bsBuy');
  await expect(buy).toBeEnabled();
  await expect(buy).toHaveText('$4.99');
  await buy.click();
  await expect(s.locator('.bs-slot.free')).toBeVisible();
  await expect(s.locator('#bsBuy')).toHaveCount(0);
  await expect(page.locator('#mtoasts')).toContainText('Builder unlocked!');
  expect(await page.evaluate(() => (window as unknown as BuildThaw).THAW.city.builder2)).toBe(true);
  await close(page);
  await expect(page.locator('#bldN')).toHaveText('1/2');
  await expect(page.locator('#bldPlus')).toBeHidden();
  await expect(pill).not.toHaveClass(/want/);
  expect(errors).toEqual([]);
});

test('builders: the Build menu leads to the Builders screen; without the app, gems buy it', async ({
  page,
}) => {
  type GemThaw = { THAW: { city: { gems: number; builder2: boolean } } };
  const errors = await start(page);
  await page.evaluate(() => {
    (window as unknown as GemThaw).THAW.city.gems = 400;
  });
  await page.locator('#btnBuild').click();
  const s = sheet(page);
  await s.locator('#bmBld').click();
  await expect(s.locator('#bldScreen')).toBeVisible();
  // the store price waits for the app; gems work here
  await expect(s.locator('#bsBuy')).toBeDisabled();
  await expect(s).toContainText('The $4.99 purchase is available in the THAWLINE app');
  const gem = s.locator('#bsGem');
  await expect(gem).toHaveClass(/short/);
  // too few gems: the shop opens on top-up
  await gem.click();
  await expect(page.locator('#mtoasts')).toContainText('600 more needed');
  await expect(s.locator('#shopScreen')).toBeVisible();
  await close(page);
  await page.evaluate(() => {
    (window as unknown as GemThaw).THAW.city.gems = 1500;
  });
  await page.locator('#bldPill').click();
  await expect(gem).not.toHaveClass(/short/);
  // the first tap asks, the second buys
  await gem.click();
  await expect(gem).toContainText('CONFIRM');
  expect(await page.evaluate(() => (window as unknown as GemThaw).THAW.city.builder2)).toBe(false);
  await gem.click();
  await expect(s.locator('.bs-slot.free')).toHaveCount(2);
  await expect(page.locator('#mtoasts')).toContainText('Builder unlocked!');
  const after = await page.evaluate(() => {
    const c = (window as unknown as GemThaw).THAW.city;
    return { gems: c.gems, builder2: c.builder2 };
  });
  expect(after.gems).toBe(500);
  expect(after.builder2).toBe(true);
  await close(page);
  await expect(page.locator('#bldN')).toHaveText('2/2');
  expect(errors).toEqual([]);
});

test('buildings: the later ones wait for the Furnace level; Build and the Furnace say which and when', async ({
  page,
}) => {
  type LateThaw = {
    THAW: {
      city: { quest: number; furnace: { lvl: number }; wood: number; coal: number; meat: number };
      hud: { openBuilding(id: string): void };
    };
  };
  const errors = await start(page);
  await page.evaluate(() => {
    const c = (window as unknown as LateThaw).THAW.city;
    c.quest = 30;
    c.furnace.lvl = 3;
    c.wood = c.coal = c.meat = 50_000;
  });
  await page.locator('#btnBuild').click();
  const s = sheet(page);
  const later = s.locator('#bsGrid .bs-card.st-furnace');
  await expect(later).toHaveCount(21);
  // sorted by the level that opens them, each with what it does, costs and takes
  const first = later.first();
  await expect(first).toHaveAttribute('data-card', 'workshop');
  await expect(first).toContainText('Workshop');
  await expect(first.locator('.bs-badge')).toContainText('FURNACE LV.4');
  await expect(first).toHaveAttribute('title', 'Upgrade the Furnace to Lv.4 to unlock it.');
  await expect(first).toContainText('Increases building speed');
  // the locked ones sit on their own shelf, after everything that can be done now
  await expect(s.locator('.bs-shelf.sec-locked .bs-card')).toHaveCount(21);
  await expect(s.locator('.bs-shelf').last()).toHaveClass(/sec-locked/);
  await expect(later.last().locator('.bs-badge')).toContainText('FURNACE LV.15');
  // the second wave is there too, each with its effect
  await expect(s.locator('[data-card="yard"]')).toContainText('Increases troop training speed');
  await expect(s.locator('[data-card="hall"] .bs-badge')).toContainText('FURNACE LV.13');
  // and the third: a building for each of the army's systems
  await expect(s.locator('[data-card="barracks"]')).toContainText('Increases march capacity');
  await expect(s.locator('[data-card="barracks"] .bs-badge')).toContainText('FURNACE LV.6');
  await expect(s.locator('[data-card="medtent"]')).toContainText('Reduces healing time and cost');
  await expect(s.locator('[data-card="outpost"] .bs-badge')).toContainText('FURNACE LV.14');
  // the category tabs narrow the shop: the Barracks is military, not defence
  await s.locator('.bs-tab[data-shop="mil"]').click();
  await expect(s.locator('#bsGrid [data-card="barracks"]')).toHaveCount(1);
  await expect(s.locator('#bsGrid [data-card="tower1"], #bsGrid [data-card="workshop"]')).toHaveCount(0);
  await s.locator('.bs-tab[data-shop="all"]').click();
  // the button leads to the Furnace, which names what its next level opens
  await first.click();
  await expect(s.locator('.f-opens')).toContainText('Lv.4 unlocks');
  await expect(s.locator('.f-opens')).toContainText('Workshop');
  await close(page);
  // at Furnace Lv.4 the Workshop opens up in the shop
  await page.evaluate(() => {
    (window as unknown as LateThaw).THAW.city.furnace.lvl = 4;
  });
  await page.locator('#btnBuild').click();
  await expect(later).toHaveCount(20);
  await expect(s.locator('[data-card="workshop"]')).not.toHaveClass(/st-furnace/);
  await expect(later.first().locator('.bs-badge')).toContainText('FURNACE LV.5');
  await close(page);
  expect(errors).toEqual([]);
});
