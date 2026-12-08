import { expect, test, type Page } from '@playwright/test';

/** Debug handle (window.THAW) as far as these tests touch it. */
interface March {
  id: string;
  k: string;
  st: string;
  t0: number;
  ta: number;
  tw: number | null;
  tb0: number | null;
  tb: number | null;
}
interface MapObj {
  id: string;
  k: string;
  x: number;
  y: number;
}
interface Thaw {
  city: {
    now(): number;
    gems: number;
    bait: number;
    mailUnread: number;
    army: { troops: Record<string, number[]> };
    world: {
      marches: March[];
      story: { pending: number[]; done: number[]; choice: Record<number, number> };
      cast: { biteAt: number } | null;
    };
    worldInfo: { home: { x: number; y: number } };
  };
  game: { started: boolean; mapView: { centerOn(x: number, y: number): void } };
  map: {
    open: boolean;
    objects: MapObj[];
    select(id: string | null): void;
    screenOf(id: string): { x: number; y: number } | null;
  };
  hud: { openFishing(): void; mapOpen: boolean };
  fishing: { reel: { prog: number } | null };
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

/** Open the world map from the nav (the WORLD button). */
async function openMap(page: Page): Promise<void> {
  await page.locator('#btnWorld').click();
  await expect(page.locator('#wmap')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.map.objects.length), {
      timeout: 15_000,
    })
    .toBeGreaterThan(10);
}

/** Centre the camera on an object and tap it like a player would. */
async function tapObj(page: Page, id: string): Promise<void> {
  await page.evaluate((oid) => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const o = T.map.objects.find((x) => x.id === oid)!;
    T.game.mapView.centerOn(o.x, o.y);
  }, id);
  // the camera may clamp at the map edge: tap where the object really is
  const p = await page.evaluate((oid) => (window as unknown as { THAW: Thaw }).THAW.map.screenOf(oid), id);
  expect(p).not.toBeNull();
  await page.mouse.click(p!.x, p!.y);
  await expect(page.locator('#wmCard')).toBeVisible({ timeout: 10_000 });
}

/** Local play: bring every march's next step forward to now (no fixed waits). */
async function skipMarches(page: Page): Promise<void> {
  await page.evaluate(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    const now = c.now();
    for (const m of c.world.marches) {
      const next = [m.ta, m.tw, m.tb]
        .filter((x): x is number => x != null && x > now)
        .sort((a, b) => a - b)[0];
      if (next == null) continue;
      const d = next - now + 5;
      m.t0 -= d;
      m.ta -= d;
      if (m.tw != null) m.tw -= d;
      if (m.tb0 != null) m.tb0 -= d;
      if (m.tb != null) m.tb -= d;
    }
  });
}

/** Nearest object of a kind to the home city. */
const nearest = (page: Page, k: string) =>
  page.evaluate((kind) => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const h = T.city.worldInfo.home;
    const list = T.map.objects.filter((o) => o.k === kind);
    list.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y));
    return list[0]!.id;
  }, k);

test('World map: opens from the nav, gather march shows in the MARCHES list', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await start(page);
  await openMap(page);
  await expect(page.locator('#wmMarch')).toContainText('MARCHES 0 / 2');
  const node = await nearest(page, 'node');
  await tapObj(page, node);
  await expect(page.locator('#wmCard [data-wa="gather"]')).toBeVisible();
  await page.locator('#wmCard [data-wa="gather"]').click();
  await expect(sheet(page).locator('#mGo')).toBeVisible();
  await sheet(page).locator('#mQuick').click();
  await expect(sheet(page).locator('#mPow')).not.toHaveText('0');
  await sheet(page).locator('#mGo').click();
  await expect(page.locator('#modal')).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('#wmMarch .mcard')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('#wmMarch')).toContainText('MARCHES 1 / 2');
  await expect(page.locator('#wmMarch [data-rc]')).toBeVisible();
  // M closes the map again
  await page.keyboard.press('KeyM');
  await expect(page.locator('#wmap')).toBeHidden();
  await expect(page.locator('#wbadge')).toHaveText('1');
  expect(errors).toEqual([]);
});

test('World map: beast hunt → report replay → report mail → replay again', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await start(page);
  await page.evaluate(() => {
    const tr = (window as unknown as { THAW: Thaw }).THAW.city.army.troops;
    for (const k of ['shield', 'lance', 'bow']) tr[k]![0] = 400;
  });
  await openMap(page);
  const beast = await nearest(page, 'beast');
  await tapObj(page, beast);
  await page.locator('#wmCard [data-wa="attack"]').click();
  await expect(sheet(page).locator('#mGo')).toBeVisible();
  await sheet(page).locator('#mGo').click();
  await expect(page.locator('#wmMarch .mcard')).toHaveCount(1, { timeout: 15_000 });
  // arrive: the battle report replays on its own while the map is open
  await expect
    .poll(
      async () => {
        await skipMarches(page);
        return page.locator('#rpC').count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);
  await expect(page.locator('#rpC')).toHaveAttribute('data-played', '1', { timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
  // the report is in the mailbox (J opens Mail)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.mailUnread), {
      timeout: 15_000,
    })
    .toBeGreaterThan(0);
  await page.keyboard.press('KeyJ');
  await expect(sheet(page).locator('h2')).toHaveText('Mail');
  await sheet(page).locator('[data-mt2="report"]').click();
  const row = sheet(page).locator('[data-mid]').first();
  await expect(row).toContainText(/Victory|Defeat/, { timeout: 15_000 });
  await row.click();
  await expect(sheet(page).locator('.rep')).toBeVisible();
  await expect(sheet(page).locator('#mBack')).toHaveText('← INBOX');
  await sheet(page).locator('#mRep').click();
  await expect(page.locator('#rpC')).toHaveAttribute('data-played', '1', { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('World map: explore the first frontier site and choose in the scene', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await start(page);
  await openMap(page);
  await tapObj(page, 'site:0');
  await page.locator('#wmCard [data-wa="explore"]').click();
  await expect(page.locator('#wmMarch .mcard')).toHaveCount(1, { timeout: 15_000 });
  // scouts arrive: the chapter scene opens on the map
  await expect
    .poll(
      async () => {
        await skipMarches(page);
        return sheet(page).locator('[data-ch]').count();
      },
      { timeout: 30_000 },
    )
    .toBe(2);
  await expect(sheet(page).locator('#scC')).toBeVisible();
  await sheet(page).locator('[data-ch="0"]').click();
  await expect(sheet(page)).toContainText('Your choice', { timeout: 15_000 });
  const story = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.world.story);
  expect(story.done).toContain(0);
  expect(story.choice[0]).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
  // the scouts come home
  await expect
    .poll(
      async () => {
        await skipMarches(page);
        return page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.world.marches.length);
      },
      { timeout: 30_000 },
    )
    .toBe(0);
  expect(errors).toEqual([]);
});

test('World map: first-visit tip, search and saved places', async ({ page }) => {
  const errors = await start(page);
  await openMap(page);
  // the tip explains the map once; GOT IT puts it away for good
  await expect(page.locator('#wmTip')).toBeVisible();
  await expect(page.locator('#wmTip')).toContainText('Easy');
  await page.locator('#wtOk').click();
  await expect(page.locator('#wmTip')).toBeHidden();
  await expect(page.locator('#wmXY')).toHaveText(/^X \d+ · Y \d+$/);
  // search: a monster camp, then a wood node, each opens its card
  await page.locator('#wmFind').click();
  await expect(page.locator('#wmFindBox')).toBeVisible();
  await page.locator('#wfGo').click();
  await expect(page.locator('#wmFindBox')).toBeHidden();
  await expect(page.locator('#wmCard')).toContainText('Beast Camp', { ignoreCase: true });
  await expect(page.locator('#wmCard [data-wa="attack"]')).toBeVisible();
  // save it, then fly back to it from the saved list
  await page.locator('#wcMark').click();
  await expect(page.locator('#wcMark')).toHaveText('★');
  const title = (await page.locator('#wmCard h3').textContent()) ?? '';
  await page.locator('#wcX').click();
  await page.locator('#wmFind').click();
  await page.locator('[data-fk="wood"]').click();
  await page.locator('#wfGo').click();
  await expect(page.locator('#wmCard [data-wa="gather"]')).toBeVisible();
  await page.locator('#wmFind').click();
  await expect(page.locator('#wmFindBox [data-bm="0"]')).toContainText(title);
  await page.locator('#wmFindBox [data-bm="0"]').click();
  await expect(page.locator('#wmCard h3')).toHaveText(title);
  // the tip stays closed next time (this device remembers)
  expect(await page.evaluate(() => localStorage.getItem('thaw.wmTip'))).toBe('1');
  expect(errors).toEqual([]);
});

test('Ice fishing: odds, cast, hook and reel', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await start(page);
  await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.hud.openFishing());
  await expect(sheet(page).locator('h2')).toHaveText('Ice Fishing');
  await expect(sheet(page).locator('#fsOdds')).toContainText('Frost Minnow');
  const bait = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.bait);
  await sheet(page).locator('#fsGo').click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.world.cast !== null), {
      timeout: 15_000,
    })
    .toBe(true);
  expect(await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.bait)).toBe(bait - 1);
  // bring the bite forward, then hook it
  await page.evaluate(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    c.world.cast!.biteAt = c.now();
  });
  await expect(sheet(page).locator('#fsGo')).toHaveText('HOOK!', { timeout: 15_000 });
  await sheet(page).locator('#fsGo').click();
  await expect(sheet(page).locator('#fsBar')).toBeVisible();
  await expect(sheet(page).locator('#fsGo')).toHaveText('HOLD TO REEL');
  // hold the line: the reel runs (progress moves), then land it — under software WebGL the
  // minigame runs at a few frames a second, too slow to play out in a test
  // press and release with pointer events only: a real mouse up after the catch would complete a
  // click on the button, which casts again once the result is in
  const pointer = (type: 'pointerdown' | 'pointerup') =>
    sheet(page)
      .locator('#fsGo')
      .evaluate((el, t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true })), type);
  await pointer('pointerdown');
  const prog = () => page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.fishing.reel?.prog ?? -1);
  const p0 = await prog();
  await expect.poll(prog, { timeout: 30_000 }).not.toBe(p0);
  await page.evaluate(() => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const r = T.fishing.reel;
    // move the bite back so the forced landing is never refused as impossibly fast
    if (T.city.world.cast) T.city.world.cast.biteAt = T.city.now() - 60_000;
    if (r && r.prog > 0) r.prog = 5;
  });
  await expect(sheet(page).locator('#fsMsg')).toHaveText(/catch!|snapped/, { timeout: 60_000 });
  await pointer('pointerup');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.world.cast), {
      timeout: 15_000,
    })
    .toBeNull();
  await expect(sheet(page).locator('#fsGo')).toHaveText('CAST · 1 BAIT');
  expect(errors).toEqual([]);
});
