/**
 * Phone layout (portrait, from 360 px wide): nothing in the HUD overlaps (the Chief card, the
 * resources, the event buttons, the storm timer, the quest card, the skills and the bottom bar),
 * touch screens see no keyboard hints, and a sheet rises from the bottom edge.
 */
import { expect, test, type Page } from '@playwright/test';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;

async function box(page: Page, sel: string): Promise<Box> {
  const b = await page.locator(sel).first().boundingBox();
  expect(b, sel).not.toBeNull();
  return b!;
}

async function boxes(page: Page, sel: string): Promise<Box[]> {
  const out: Box[] = [];
  for (const l of await page.locator(sel).all()) {
    if (!(await l.isVisible())) continue;
    const b = await l.boundingBox();
    if (b) out.push(b);
  }
  return out;
}

for (const size of [
  { width: 360, height: 740 },
  { width: 412, height: 915 },
]) {
  test(`phone HUD at ${size.width}×${size.height}: no overlaps, touch hints, bottom sheet`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'phone layout');
    await page.setViewportSize(size);
    await page.goto('/?seed=424242&quality=low');
    await page.waitForFunction(() => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__);
    await expect(page.locator('#start .chip.keys')).toBeHidden();
    await expect(page.locator('#start .chip.touch')).toBeVisible();
    await page.locator('#btnBegin').click();
    await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
    // big numbers, as late in the game
    await page.evaluate(() => {
      const c = (window as unknown as { THAW: { city: Record<string, number> } }).THAW.city;
      c.wood = 248_000;
      c.coal = 136_000;
      c.meat = 94_000;
      c.gems = 12_800;
    });
    await page.waitForTimeout(1200);

    const chief = await box(page, '.chief');
    // wood, coal, meat, gems: one row
    const pills = await boxes(page, '.tr .pill:not(.bld)');
    expect(pills.length).toBe(4);
    for (const p of pills) expect(Math.abs(p.y - pills[0]!.y)).toBeLessThanOrEqual(1);
    const rcol = await boxes(page, '.rcol .iconbtn');
    const storm = await box(page, '#storm');
    const quest = await box(page, '#quest');
    const skills = await boxes(page, '.skills .skill');
    const nav = await box(page, '#nav');
    for (const p of pills) {
      expect(overlap(chief, p), 'Chief card vs a resource').toBe(false);
      expect(p.x + p.width).toBeLessThanOrEqual(size.width);
      for (const r of rcol) expect(overlap(p, r), 'resource vs an event button').toBe(false);
    }
    for (const r of rcol) expect(overlap(storm, r), 'storm timer vs an event button').toBe(false);
    // the builders sit on the storm timer's row, clear of it and of the event buttons
    const bld = await box(page, '#bldPill');
    expect(bld.x + bld.width).toBeLessThanOrEqual(size.width);
    for (const o of [chief, storm, ...pills, ...rcol]) expect(overlap(bld, o), 'builders').toBe(false);
    for (const s of skills) {
      expect(overlap(quest, s), 'quest card vs a skill').toBe(false);
      expect(overlap(nav, s), 'bottom bar vs a skill').toBe(false);
    }
    expect(overlap(quest, nav)).toBe(false);
    await expect(page.locator('#ctxBtn kbd')).toBeHidden();

    // by an army building: UPGRADE and RECRUIT both show, clear of the quest card and the skills
    await page.evaluate(() => {
      type B = { x: number; y: number; built: boolean; lvl: number };
      const c = (
        window as unknown as { THAW: { city: { B: Record<string, B>; P: { x: number; y: number } } } }
      ).THAW.city;
      const y = c.B.yard!;
      y.built = true;
      y.lvl = 4;
      c.P.x = y.x;
      c.P.y = y.y + 30;
    });
    await expect(page.locator('#ctxAct')).toBeVisible();
    await expect(page.locator('#ctxBtn')).toBeVisible();
    for (const sel of ['#ctxBtn', '#ctxAct']) {
      const b = await box(page, sel);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(size.width);
      expect(overlap(b, await box(page, '#quest')), `${sel} vs the quest card`).toBe(false);
      for (const sk of await boxes(page, '.skills .skill'))
        expect(overlap(b, sk), `${sel} vs a skill`).toBe(false);
    }

    // a sheet is full width and sits on the bottom edge
    await page.locator('#btnEvents').click();
    await expect(page.locator('#sheet #evScreen')).toBeVisible();
    await page.waitForTimeout(500);
    const sheet = await box(page, '#sheet');
    expect(Math.round(sheet.width)).toBe(size.width);
    expect(Math.abs(sheet.y + sheet.height - size.height)).toBeLessThanOrEqual(1);
  });
}
