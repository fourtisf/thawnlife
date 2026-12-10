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
      heroSkins: string[];
      heroLook: Record<string, string>;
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
  await expect(sheet(page).locator('.hcard')).toHaveCount(15);
  await expect(sheet(page).locator('#odds')).toContainText('SSR 5%');
  await expect(sheet(page).locator('#odds')).toContainText('R 60%');
  await expect(sheet(page).locator('#bnEnd')).toBeVisible();
  // every hero the recruit can give is on the reel; the featured hero is marked UP
  await expect(sheet(page).locator('#gReel .rl-card:not([aria-hidden])')).toHaveCount(15);
  await expect(sheet(page).locator('#gReel .rl-card.bn .rl-up').first()).toHaveText('UP');
  await sheet(page).locator('#rec1').click();
  // the reel spins and stops on the hero recruited, then the summon reveal plays over the screen
  await expect(sheet(page).locator('#gReel')).toHaveClass(/\bgo\b/);
  const reveal = page.locator('#rcReveal');
  await expect(reveal).toBeVisible({ timeout: 15_000 });
  await expect(reveal.locator('.rcc')).toHaveCount(1);
  // SKIP jumps past the portal and the spotlight to the result card
  await reveal.locator('#rcvSkip').click();
  await expect(reveal).toHaveClass(/\brcv-done\b/);
  await expect(reveal.locator('.rcc .rcc-new')).toHaveText('NEW');
  const gems = await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.gems);
  expect(gems).toBe(150);
  await reveal.locator('#recOk').click();
  await expect(reveal).toHaveCount(0);
  await expect(sheet(page).locator('.hcard:not(.lock)')).toHaveCount(1);
  await expect(sheet(page).locator('#recGems')).toContainText('150');
  // a locked hero in the roster leads back to the recruit page, with how to get that hero
  await sheet(page).locator('[data-htab="team"]').click();
  await expect(sheet(page).locator('[data-hpane="team"]')).toBeVisible();
  await sheet(page).locator('.hcard.lock').first().click();
  await expect(sheet(page).locator('[data-hpane="rec"]')).toBeVisible();
  await expect(sheet(page).locator('#gWant')).toContainText('Want ');
  // the Battle tab: the next stage, BATTLE and the lineup, without leaving the Heroes screen
  await page.evaluate(() => {
    (window as unknown as { THAW: Thaw }).THAW.city.army.energy = 5;
  });
  await sheet(page).locator('[data-htab="battle"]').click();
  await expect(sheet(page).locator('[data-hpane="battle"] .xb')).toBeVisible();
  await expect(sheet(page).locator('[data-hpane="battle"] .xl-c')).toHaveCount(3);
  await expect(sheet(page).locator('#hbMore')).toBeVisible();
  await sheet(page).locator('#goExp').click();
  await expect(sheet(page).locator('#lpFight')).toBeVisible();
  // Back returns to the Heroes screen's Battle tab
  await sheet(page).locator('#tpBack').click();
  await expect(sheet(page).locator('[data-htab="battle"]')).toHaveClass(/\bon\b/);
  await expect(sheet(page).locator('[data-hpane="battle"]')).toBeVisible();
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
  await expect(sheet(page).locator('.tcard')).toHaveCount(6);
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

test('War Camp: promote Recruits to Veterans and finish with a speed-up', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  const before = await page.evaluate(() => {
    const c = (window as unknown as { THAW: Thaw }).THAW.city;
    c.B.camp!.built = true;
    c.B.camp!.lvl = 3;
    c.wood = c.coal = c.meat = 100_000;
    c.gems = 5000;
    return { t1: c.army.troops.shield![0]!, t2: c.army.troops.shield![1]! };
  });
  await page.locator('#btnTroops').click();
  await expect(sheet(page).locator('#cProm')).toBeVisible();
  await expect(sheet(page).locator('.pstep')).toHaveCount(5);
  await expect(sheet(page).locator('.pstep.sel')).toContainText('T1');
  await sheet(page).locator('#pR').fill('30');
  await expect(sheet(page).locator('#pN')).toHaveText('30');
  await sheet(page).locator('#pGo').click();
  await expect(sheet(page).locator('#cTime')).toBeVisible();
  await expect(sheet(page).locator('.li h4').first()).toContainText('Promoting 30');
  await sheet(page).locator('[data-qsp^="train:"]').last().click();
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const c = (window as unknown as { THAW: Thaw }).THAW.city;
          const s = c.army.troops.shield!;
          return c.army.trainQ === null ? [s[0], s[1]] : null;
        }),
      { timeout: 30_000 },
    )
    .toEqual([before.t1 - 30, before.t2 + 30]);
  expect(errors).toEqual([]);
});

test('Battle: expedition battle plays out and spends Stamina', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await start(page);
  await page.evaluate(() => {
    const t = (window as unknown as { THAW: Thaw }).THAW;
    t.systems.grantHero(t.city, 'sera', false);
  });
  await page.locator('#btnBattle').click();
  await expect(sheet(page).locator('h2')).toHaveText('Expedition');
  // the stage card: your lead squad against the stage's beast, rewards and Stamina
  await expect(sheet(page).locator('.xb canvas[data-squad^="ally|sera|"]')).toHaveCount(1);
  await expect(sheet(page).locator('.xb canvas[data-squad^="enemy|"]')).toHaveCount(1);
  await expect(sheet(page).locator('.xb-rw .it')).toHaveCount(2);
  await expect(sheet(page).locator('#xbNext')).toBeVisible();
  await expect(sheet(page).locator('.xi')).toBeVisible();
  // Idle Rewards: a tile per reward with its rate per hour, and the clock counting up
  await expect(sheet(page).locator('.xi-r')).toHaveCount(5);
  await expect(sheet(page).locator('.xi-r small').first()).toContainText('/h');
  await expect(sheet(page).locator('#afkT')).not.toHaveText('0:00');
  await expect(sheet(page).locator('[data-slot]').first()).toContainText('Sera');
  // the team is the player's pick: open the prep sheet, take Sera out and back in, pick her
  // troops, save
  await sheet(page).locator('#teamEdit').click();
  await expect(sheet(page).locator('h2')).toHaveText('Edit Lineup');
  // stage 1 sends three wolf packs: one enemy card, with its squad, damage, HP and pack added up
  await expect(sheet(page).locator('.lp-foe')).toHaveCount(1);
  await expect(sheet(page).locator('.lp-foe canvas[data-squad]')).toHaveCount(1);
  await expect(sheet(page).locator('.lp-foe .lps.is-pack')).toContainText('×9');
  await expect(sheet(page).locator('.lp-foe .lps.is-dmg').first()).toContainText(/\d/);
  await expect(sheet(page).locator('.lp-foe .lps.is-hp').first()).toContainText(/\d/);
  await expect(sheet(page).locator('.tp-card')).toHaveCount(1);
  await sheet(page).locator('.tp-card').first().click();
  await expect(sheet(page).locator('#tpOk')).toBeDisabled();
  // an empty slot can be tapped: it points at the heroes to pick (they sit right under the slots)
  await sheet(page).locator('[data-add]').first().click();
  await expect(sheet(page).locator('#lpGrid')).toHaveClass(/\bflash\b/);
  await sheet(page).locator('.tp-card').first().click();
  await expect(sheet(page).locator('.lp-slot:not(.empty)')).toHaveCount(1);
  await expect(sheet(page).locator('.lp-slot:not(.empty) canvas[data-squad^="ally|sera|"]')).toHaveCount(1);
  // every hero is in: the free slots ask for more heroes (they lead to the recruit page)
  await expect(sheet(page).locator('.lp-slot.empty.rec[data-recruit]')).toHaveCount(2);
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
  // "Recruit more heroes" in the lineup opens the Heroes screen on the recruit page (the gacha)
  await sheet(page).locator('[data-btab="exp"]').click();
  await expect(sheet(page).locator('.xl-c.empty.rec[data-recruit]')).toHaveCount(2);
  await sheet(page).locator('[data-recruit]').first().click();
  await expect(sheet(page).locator('h2')).toHaveText('Heroes');
  await expect(sheet(page).locator('[data-htab="rec"]')).toHaveClass(/\bon\b/);
  await expect(sheet(page).locator('#recBox')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Profile: Chief, Gear, Pets and Skins tabs', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  await page.locator('.chief .av').click();
  await expect(sheet(page).locator('.m-kicker').first()).toHaveText('Chief Profile');
  await expect(sheet(page).locator('.pbars .pb')).toHaveCount(7);
  await sheet(page).locator('[data-pt="gear"]').click();
  await expect(sheet(page).locator('.gslot')).toHaveCount(6);
  await sheet(page).locator('[data-pt="pets"]').click();
  await expect(sheet(page).locator('.petc')).toHaveCount(3);
  await sheet(page).locator('[data-pt="skins"]').click();
  await expect(sheet(page).locator('.skc')).toHaveCount(16);
  await expect(sheet(page).locator('#skWard')).toContainText('Collection 1 / 16');
  // the gift-only skin points to the First Top-Up Gift (M7)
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
  // M10: an epic skin for gems adds to the collection; legendaries point to their bundle
  await sheet(page).locator('[data-buysk="blizzard"]').click();
  await expect(sheet(page).locator('.skc.on')).toContainText('Blizzard Warlord');
  await expect(sheet(page).locator('#skWard')).toContainText('Collection 3 / 16');
  await expect(sheet(page).locator('#skWard')).toContainText('+3.0% troop ATK & HP');
  await expect(sheet(page).locator('.skc.legendary')).toHaveCount(6);
  await sheet(page).locator('[data-skshop="sunforge"]').click();
  await expect(sheet(page).locator('#shopScreen')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Hero Outfits: a wardrobe on the hero card (pick, buy, back to classic); the shop by rarity', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  const army = () => page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.army);
  await page.evaluate(() => {
    const t = (window as unknown as { THAW: Thaw }).THAW;
    t.systems.grantHero(t.city, 'sera', false);
    t.city.gems = 5000;
  });
  await page.locator('#btnHeroes').click();
  await sheet(page).locator('[data-htab="team"]').click();
  await sheet(page).locator('.hcard[data-sel="sera"]').click();
  const out = sheet(page).locator('#hOut');
  // classic, rare, epic, legendary; the classic clothes picked and worn
  await expect(out.locator('.hot')).toHaveCount(4);
  await expect(out.locator('.hot.sel')).toContainText('DEFAULT');
  await expect(out.locator('.hout-name')).toContainText('Classic');
  await expect(out.locator('.hout-own')).toHaveText('0 / 3 OWNED');
  await expect(sheet(page).locator('.hd-port .hd-try')).toHaveCount(0);
  // picking a thumbnail tries it on the card's portrait, with its rarity, bonus and price
  await out.locator('[data-hpick="sera_phoenix"]').click();
  await expect(out.locator('.hout-name')).toHaveText('Phoenix Queen Sera');
  await expect(out.locator('.hout-info .sk-rar')).toHaveText('LEGENDARY');
  await expect(sheet(page).locator('.hd-port canvas')).toHaveAttribute('data-hskin', 'sera_phoenix');
  await expect(sheet(page).locator('.hd-port .hd-try')).toHaveText('PREVIEW');
  await expect(out.locator('.hout-pow')).toHaveText('+12% Power');
  await expect(out.locator('[data-hsbuy="sera_phoenix"]')).toContainText('3,280');
  await out.locator('[data-hpick="sera_frost"]').click();
  await expect(out.locator('.hout-info .sk-rar')).toHaveText('EPIC');
  await out.locator('[data-hsbuy="sera_frost"]').click();
  // the change plays above the screen: the classic hero, a flash, then the outfit
  const reveal = page.locator('#hsReveal');
  await expect(reveal).toBeVisible();
  await expect(reveal).toHaveClass(/\bon\b/);
  await expect(reveal.locator('h3')).toHaveText('Frostfire Sera');
  await expect(reveal).toContainText('+8% Power');
  await expect(reveal.locator('.sk-rar')).toHaveText('EPIC');
  await reveal.locator('#hsrOk').click();
  await expect(reveal).toHaveCount(0);
  await expect(sheet(page).locator('#hOut .hout-name')).toHaveText('Frostfire Sera');
  await expect(sheet(page).locator('#hOut .hout-info .pill2')).toHaveText('EQUIPPED');
  await expect(sheet(page).locator('#hOut .hout-own')).toHaveText('1 / 3 OWNED');
  expect((await army()).heroLook).toEqual({ sera: 'sera_frost' });
  expect(await page.evaluate(() => (window as unknown as { THAW: Thaw }).THAW.city.gems)).toBe(5000 - 1980);
  // the hero card portrait wears it, no longer a preview; the classic clothes are one tap away
  await expect(sheet(page).locator('.hd-port canvas')).toHaveAttribute('data-hskin', 'sera_frost');
  await expect(sheet(page).locator('.hd-port .hd-try')).toHaveCount(0);
  await sheet(page).locator('#hOut [data-hpick=""]').click();
  await expect(sheet(page).locator('.hd-port .hd-try')).toHaveText('PREVIEW');
  await sheet(page).locator('#hOut [data-hswear=""]').click();
  await expect(sheet(page).locator('.hd-port .hd-try')).toHaveCount(0);
  await expect(sheet(page).locator('#hOut .hot.sel')).toContainText('DEFAULT');
  await expect(sheet(page).locator('#hOut .hout-info .pill2')).toHaveText('EQUIPPED');
  expect((await army()).heroLook).toEqual({});
  expect((await army()).heroSkins).toEqual(['sera_frost']);
  await page.locator('#mClose').click();
  await page.evaluate(() =>
    (window as unknown as { THAW: { hud: { openShop(tab: string): void } } }).THAW.hud.openShop('topup'),
  );
  // the shop lists one rarity at a time: legendary first, 15 each
  const list = sheet(page).locator('#shOfList');
  await expect(list.locator('.hof-tab.on')).toContainText('LEGENDARY');
  await expect(list.locator('.hoc.legendary')).toHaveCount(15);
  await list.locator('[data-hof="epic"]').click();
  await expect(sheet(page).locator('#shOfList .hoc.epic')).toHaveCount(15);
  // owned outfit: EQUIP; a hero not recruited yet: RECRUIT FIRST, which opens the recruit page
  const shop = sheet(page).locator('#shOutfits');
  await expect(shop.locator('[data-hswear="sera_frost"]')).toHaveText('EQUIP');
  await shop.locator('[data-hsrec="kaia"]').click();
  await expect(sheet(page).locator('[data-hpane="rec"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Army buildings: TRAIN beside UPGRADE opens the troops; Hero Hall, Medic Tent too', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await start(page);
  /** Stands the Chief by a building. */
  const near = (id: string) =>
    page.evaluate((id) => {
      type Pos = { x: number; y: number };
      const c = (window as unknown as { THAW: { city: { B: Record<string, Pos>; P: Pos } } }).THAW.city;
      const b = c.B[id]!;
      c.P.x = b.x;
      c.P.y = b.y + 30;
    }, id);
  await page.evaluate(() => {
    const B = (window as unknown as { THAW: Thaw }).THAW.city.B;
    for (const id of ['camp', 'yard', 'barracks', 'herohall', 'medtent', 'sawmill']) {
      B[id]!.built = true;
      B[id]!.lvl = 3;
    }
  });
  const act = page.locator('#ctxAct');
  // the floating buttons bob forever, so they never count as "stable" for a normal click
  const tap = (l: typeof act) => l.click({ force: true });
  for (const id of ['yard', 'barracks', 'camp']) {
    await near(id);
    await expect(act).toBeVisible();
    await expect(act).toHaveText(/TRAIN/);
    await expect(page.locator('#ctxBtn')).toBeVisible();
  }
  await tap(act);
  await expect(sheet(page).locator('h2')).toHaveText('Troops');
  await page.keyboard.press('Escape');
  // R does the same from the Training Ground
  await near('yard');
  await expect(act).toBeVisible();
  await page.keyboard.press('KeyR');
  await expect(sheet(page).locator('h2')).toHaveText('Troops');
  await page.keyboard.press('Escape');
  // the building panel offers it too
  await tap(page.locator('#ctxBtn'));
  await expect(sheet(page).locator('#bTrain')).toHaveText('TRAIN TROOPS');
  await sheet(page).locator('#bTrain').click();
  await expect(sheet(page).locator('h2')).toHaveText('Troops');
  await page.keyboard.press('Escape');
  await near('herohall');
  await expect(act).toHaveText(/HEROES/);
  await tap(act);
  await expect(sheet(page).locator('h2')).toHaveText('Heroes');
  await page.keyboard.press('Escape');
  await near('medtent');
  await expect(act).toHaveText(/HEAL/);
  await tap(act);
  await expect(sheet(page).locator('#cHeal')).toBeVisible();
  await page.keyboard.press('Escape');
  // a building with nothing else to do shows UPGRADE alone
  await near('sawmill');
  await expect(page.locator('#ctxBtn')).toBeVisible();
  await expect(act).toBeHidden();
  expect(errors).toEqual([]);
});
