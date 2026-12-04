/**
 * PvP in local play (M6): scout and raid a prototype rival from its map card, an NPC raid's warning
 * (chip, banner, WORLD badge) and its report, and the offline notes of Rankings and the arena.
 */
import { expect, test, type Page } from '@playwright/test';

interface March {
  id: string;
  k: string;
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
  r?: { id: string; sh: boolean; name: string };
}
interface Mail {
  title: string;
  scout?: { id: string } | null;
  report?: { kind: string } | null;
}
interface Thaw {
  city: {
    now(): number;
    meat: number;
    gems: number;
    mailUnread: number;
    army: { troops: Record<string, number[]>; chiefLv: number };
    world: { marches: March[] };
    pvp: { shieldUntil: number; incoming: { id: string; ta: number }[]; scouts: Record<string, number> };
    lw: { mail: Mail[] } | null;
  };
  game: { started: boolean; mapView: { centerOn(x: number, y: number): void } };
  map: { objects: MapObj[]; screenOf(id: string): { x: number; y: number } | null };
  pvpQA: { raidSoon(): void; land(): void };
}

const W = (page: Page) => page.evaluate.bind(page);
const thaw = <R>(page: Page, f: (t: Thaw) => R): Promise<R> =>
  page.evaluate(`(${f.toString()})(window.THAW)`) as Promise<R>;
const sheet = (page: Page) => page.locator('#sheet');

async function start(page: Page, query = ''): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/?seed=424242' + query);
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
  return errors;
}

async function openMap(page: Page): Promise<void> {
  await page.locator('#btnWorld').click();
  await expect(page.locator('#wmap')).toBeVisible();
  await expect.poll(() => thaw(page, (t) => t.map.objects.length), { timeout: 15_000 }).toBeGreaterThan(10);
}

async function tapObj(page: Page, id: string): Promise<void> {
  await W(page)((oid) => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const o = T.map.objects.find((x) => x.id === oid)!;
    T.game.mapView.centerOn(o.x, o.y);
  }, id);
  const p = await W(page)((oid) => (window as unknown as { THAW: Thaw }).THAW.map.screenOf(oid), id);
  expect(p).not.toBeNull();
  await page.mouse.click(p!.x, p!.y);
  await expect(page.locator('#wmCard')).toBeVisible({ timeout: 10_000 });
}

/** Local play: bring every march's next step forward to now. */
async function skipMarches(page: Page): Promise<void> {
  await W(page)(() => {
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

/** The nearest rival that never raises a shield. */
const openRival = (page: Page) =>
  thaw(page, (T) => {
    const home = T.map.objects.find((o) => o.k === 'home')!;
    const list = T.map.objects.filter((o) => o.k === 'rival' && o.r && !o.r.sh);
    list.sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
    return list[0]!.id;
  });

test('PvP local: scout a rival (report mail), then raid it and read the report', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await start(page);
  await W(page)(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    c.meat = 500;
    for (const k of ['shield', 'lance', 'bow']) c.army.troops[k]![0] = 400;
  });
  await openMap(page);
  const rival = await openRival(page);
  await tapObj(page, rival);
  await expect(page.locator('#wmCard [data-wa="scout"]')).toBeVisible();
  await expect(page.locator('#wmCard [data-wa="raid"]')).toBeVisible();
  await expect(page.locator('#wmCard')).toContainText('Scout first to see');
  await page.locator('#wmCard [data-wa="scout"]').click();
  await expect.poll(() => thaw(page, (t) => t.city.meat)).toBe(470);
  // the card now knows the rival's army; the report is in Mail
  await expect(page.locator('#wmCard')).not.toContainText('Scout first to see', { timeout: 10_000 });
  expect(await thaw(page, (t) => t.city.lw?.mail.some((m) => !!m.scout) ?? false)).toBe(true);

  // RAID: the march dialog in raid mode knows the enemy power from the fresh scout
  await page.locator('#wmCard [data-wa="raid"]').click();
  await expect(sheet(page).locator('#mGo')).toBeVisible();
  await expect(sheet(page)).toContainText('Raid');
  await expect(sheet(page)).not.toContainText('Unknown — scout first');
  await sheet(page).locator('#mQuick').click();
  await sheet(page).locator('#mGo').click();
  await expect(page.locator('#modal')).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('#wmMarch .mcard')).toHaveCount(1, { timeout: 15_000 });
  expect(await thaw(page, (t) => t.city.world.marches[0]?.k)).toBe('pvp');

  // it arrives: the raid report replays on the map
  await expect
    .poll(
      async () => {
        await skipMarches(page);
        return page.locator('#rpC').count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);
  await expect(page.locator('#rpC')).toHaveAttribute('data-played', '1', { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
  expect(await thaw(page, (t) => t.city.lw?.mail.some((m) => m.report?.kind === 'pvp') ?? false)).toBe(true);

  // Mail: the scout report and the raid report
  await page.keyboard.press('KeyJ');
  await expect(sheet(page).locator('h2')).toHaveText('Mail');
  await sheet(page).locator('[data-mt2="report"]').click();
  const scoutRow = sheet(page).locator('[data-mid]').filter({ hasText: 'Scout report' }).first();
  await expect(scoutRow).toBeVisible({ timeout: 15_000 });
  await scoutRow.click();
  await expect(sheet(page).locator('#mBack')).toBeVisible();
  await expect(sheet(page)).toContainText('Army power');
  expect(errors).toEqual([]);
});

test('PvP local: an NPC raid warns (chip, banner, WORLD badge) and lands with a report', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await start(page, '&pacing=demo');
  await W(page)(() => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    T.city.army.chiefLv = 4;
    T.pvpQA.raidSoon();
  });
  await expect(page.locator('.tchip.raid')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#banner')).toContainText('INCOMING RAID');
  await expect(page.locator('#wbadge')).toHaveClass(/raid/);
  // the WORLD map draws the raid and the MARCHES header warns
  await openMap(page);
  await expect(page.locator('#wmRaid')).not.toBeEmpty();
  // it lands: the banner tells the outcome, the report waits in Mail
  await W(page)(() => (window as unknown as { THAW: Thaw }).THAW.pvpQA.land());
  await expect.poll(() => thaw(page, (t) => t.city.pvp.incoming.length), { timeout: 15_000 }).toBe(0);
  await expect(page.locator('#banner')).toContainText(/CITY RAIDED|RAID REPELLED/);
  expect(await thaw(page, (t) => t.city.lw?.mail[0]?.report?.kind)).toBe('def');
  await expect(page.locator('#wbadge')).not.toHaveClass(/raid/);
  await page.keyboard.press('KeyJ');
  await sheet(page).locator('[data-mt2="report"]').click();
  const row = sheet(page).locator('[data-mid]').first();
  // either outcome: 'Your city was raided' or 'Raid repelled!'
  await expect(row).toContainText(/raided|repelled/i, { timeout: 15_000 });
  await row.click();
  await expect(sheet(page).locator('.rep')).toBeVisible();
  expect(errors).toEqual([]);
});

test('PvP local: the Peace Shield costs gems and turns an NPC raid back', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await start(page, '&pacing=demo');
  await W(page)(() => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    T.city.army.chiefLv = 4;
    T.city.gems = 500;
    T.pvpQA.raidSoon();
  });
  await expect(page.locator('.tchip.raid')).toBeVisible({ timeout: 20_000 });
  await openMap(page);
  await tapObj(page, 'home');
  await expect(page.locator('#wcStatus')).toContainText('No shield');
  // the card refreshes while the raid counts down, but its buttons stay the same elements
  const btn = await page.locator('#wmCard [data-wa="shield"]').elementHandle();
  await page.waitForTimeout(2500);
  expect(await btn!.evaluate((b) => b.isConnected)).toBe(true);
  await page.locator('#wmCard [data-wa="shield"]').click();
  await expect.poll(() => thaw(page, (t) => t.city.gems)).toBe(380);
  expect(await thaw(page, (t) => t.city.pvp.shieldUntil > t.city.now())).toBe(true);
  await expect.poll(() => thaw(page, (t) => t.city.pvp.incoming.length)).toBe(0);
  await expect(page.locator('#wcStatus')).toContainText('Peace Shield', { timeout: 10_000 });
  await expect(page.locator('.tchip.raid')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('PvP local: Rankings and the arena need the server', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  // Rankings from the Chief profile
  await page.locator('.chief .av').click();
  await sheet(page).locator('#pfRank').click();
  await expect(sheet(page).locator('#rankOffline')).toBeVisible();
  await expect(sheet(page).locator('[data-rt]').first()).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
  // … and with K
  await page.keyboard.press('KeyK');
  await expect(sheet(page).locator('#rankOffline')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
  // the arena tab of the battle screen
  await page.locator('#btnBattle').click();
  await sheet(page).locator('[data-btab="arena"]').click();
  await expect(sheet(page).locator('#arenaOffline')).toBeVisible();
  expect(errors).toEqual([]);
});
