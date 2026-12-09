import { expect, test, type Page } from '@playwright/test';

interface ThawHandle {
  city: { P: { x: number; y: number }; time: number; wood: number };
  game: { started: boolean };
}

async function boot(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/?seed=424242');
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  return errors;
}

const city = (page: Page) =>
  page.evaluate(() => {
    const t = (window as unknown as { THAW: ThawHandle }).THAW;
    return { x: t.city.P.x, y: t.city.P.y, time: t.city.time, started: t.game.started };
  });

test('web build boots to the start screen and renders the world', async ({ page }) => {
  const errors = await boot(page);
  await expect(page.locator('canvas#game')).toBeVisible();
  await expect(page.locator('#btnBegin')).toBeVisible();
  // the world animates behind the start screen
  const a = await city(page);
  await expect.poll(async () => (await city(page)).time, { timeout: 15_000 }).toBeGreaterThan(a.time);
  expect(a.started).toBe(false);
  expect(errors).toEqual([]);
});

test('begin starts the run and the chief walks', async ({ page, isMobile }) => {
  const errors = await boot(page);
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: ThawHandle }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden();
  const p0 = await city(page);
  const moved = async () => {
    const p = await city(page);
    return Math.hypot(p.x - p0.x, p.y - p0.y);
  };
  // hold the input until the chief has walked (CI renders with software WebGL at a low frame rate)
  if (isMobile) {
    // virtual joystick: drag from a point in the lower half of the screen
    const vp = page.viewportSize()!;
    const sx = vp.width * 0.3;
    const sy = vp.height * 0.75;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 60, sy, { steps: 6 });
    await expect.poll(moved, { timeout: 8000 }).toBeGreaterThan(10);
    await page.mouse.up();
  } else {
    await page.keyboard.down('KeyD');
    await expect.poll(moved, { timeout: 8000 }).toBeGreaterThan(10);
    await page.keyboard.up('KeyD');
  }
  expect(errors).toEqual([]);
});

test('skills light up when they would help and say why; holding one explains it', async ({ page }) => {
  type SkillThaw = {
    THAW: { game: { started: boolean }; city: { bliz: { t: number }; coal: number; cds: { flare: number } } };
  };
  const errors = await boot(page);
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as SkillThaw).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('#skOver')).not.toHaveClass(/ready/);
  // a blizzard is seconds away: HEAT UP lights up and the bubble says why
  await page.evaluate(() => {
    const c = (window as unknown as SkillThaw).THAW.city;
    c.bliz.t = 6;
    c.coal = Math.max(c.coal, 100);
  });
  await expect(page.locator('#skOver')).toHaveClass(/ready/);
  await expect(page.locator('#skTip')).toContainText('Blizzard! Tap HEAT UP');
  // holding BLAST shows what it does and when to use it; that press is not a tap
  const flare = page.locator('#skFlare');
  await flare.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true });
  await expect(page.locator('#skTip')).toContainText('When to Use', { timeout: 3_000 });
  await expect(page.locator('#skTip')).toContainText('BLAST');
  await flare.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true });
  await flare.dispatchEvent('click');
  expect(await page.evaluate(() => (window as unknown as SkillThaw).THAW.city.cds.flare)).toBe(0);
  // a quick tap uses it
  await flare.dispatchEvent('click');
  expect(await page.evaluate(() => (window as unknown as SkillThaw).THAW.city.cds.flare)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('a building waits for a busy builder: the job, its time, SPEED UP, then UPGRADE again', async ({
  page,
}) => {
  type BuildThaw = {
    THAW: {
      game: { started: boolean };
      city: {
        wood: number;
        coal: number;
        meat: number;
        now(): number;
        furnace: {
          lvl: number;
          build: { toLvl: number; startAt: number; endAt: number; total: number } | null;
        };
        B: Record<
          string,
          {
            built: boolean;
            lvl: number;
            build?: { toLvl: number; startAt: number; endAt: number; total: number } | null;
          }
        >;
      };
      hud: { openBuilding(id: string): void; toast(html: string, kind: string): void };
    };
  };
  const errors = await boot(page);
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as BuildThaw).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
  // both builders (the first one and the Furnace Lv.4 one) are busy, the Furnace's job ends first;
  // the Sawmill could go up a level
  await page.evaluate(() => {
    const t = (window as unknown as BuildThaw).THAW;
    const c = t.city;
    Object.assign(c, { wood: 5000, coal: 3000, meat: 2000 });
    Object.assign(c.B.sawmill!, { built: true, lvl: 4 });
    c.furnace.lvl = 6;
    const now = c.now();
    c.furnace.build = { toLvl: 7, startAt: now, endAt: now + 60_000, total: 60_000 };
    Object.assign(c.B.hunter!, {
      built: true,
      lvl: 2,
      build: { toLvl: 3, startAt: now, endAt: now + 600_000, total: 600_000 },
    });
    t.hud.openBuilding('sawmill');
  });
  const up = page.locator('#bUp');
  await expect(up).toBeDisabled();
  await expect(up).toContainText('BUILDERS BUSY');
  await expect(page.locator('.busy-box')).toContainText('Furnace → Lv.7');
  await expect(page.locator('.busy-box [data-job]')).toHaveCount(2);
  // a toast while a screen is open shows above it
  await page.evaluate(() => (window as unknown as BuildThaw).THAW.hud.toast('All builders are busy', 'bad'));
  await expect(page.locator('#mtoasts .toast')).toBeVisible();
  // once the Furnace is done, the Sawmill screen offers the upgrade again
  await page.evaluate(() => {
    const c = (window as unknown as BuildThaw).THAW.city;
    c.furnace.build!.endAt = c.now() + 300;
  });
  await expect(up).toBeEnabled({ timeout: 10_000 });
  await expect(up).toContainText('UPGRADE TO LV.5');
  // every level brings a new look: the sheet shows it now and at the next level
  await expect(page.locator('#lkPrev canvas')).toHaveCount(2);
  await expect(page.locator('#lkPrev canvas').last()).toHaveAttribute('data-spr', 'sawmill@2@5');
  expect(errors).toEqual([]);
});
