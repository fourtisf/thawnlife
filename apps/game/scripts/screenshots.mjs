#!/usr/bin/env node
/**
 * Store screenshots (M8, docs/STORE.md "Screenshots"). Plays the web build in local mode with a
 * seeded city, sets up each of the eight scenes through the game's debug handle (`window.THAW`,
 * the same one the e2e tests use), captures the real game, and frames it under a caption band in
 * the game's style: navy glass, Cinzel title in ember, Inter subtitle in ice blue. The fonts are
 * embedded from public/fonts, so nothing is fetched.
 *
 *   pnpm --filter @thawline/game build
 *   pnpm --filter @thawline/game screenshots            # every store and language
 *   node apps/game/scripts/screenshots.mjs --store play --lang id --only 1,5
 *
 * Output: store/screenshots/<appstore|play>/<en|id>/NN.png (App Store 1320×2868, Google Play
 * 1080×1920, both RGB without alpha) and store/screenshots/play/<lang>/feature.jpg (1024×500).
 * The preview server (port 4173) is started when nothing answers there.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const game = resolve(here, '..');
const repo = resolve(game, '../..');
const URL0 = 'http://localhost:4173';

const argv = process.argv.slice(2);
const opt = (k) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const STORE_SEL = opt('store');
const LANG_SEL = opt('lang');
const ONLY = opt('only')?.split(',').map(Number);
const OUT = resolve(repo, opt('out') ?? 'store/screenshots');

/** Page size in CSS px at 3× gives the store's pixel size. */
const STORES = {
  appstore: { w: 440, h: 956, dpr: 3, title: 33, sub: 15.5 },
  play: { w: 360, h: 640, dpr: 3, title: 27, sub: 13 },
};

/** Captions (keep in step with docs/STORE.md). */
const CAPTIONS = {
  en: [
    ['Keep the fire alive', 'Fuel the furnace and thaw the frozen valley'],
    ['Survive the blizzard', 'Wolves come with the storm. Hold the warm zone'],
    ['Lead your survivors', 'Give every survivor a job, a home and hope'],
    ['Recruit legendary heroes', 'Odds always shown. Build your strongest team'],
    ['Battle beasts and raiders', 'Lead troops and heroes into real-time fights'],
    ['Explore the frozen valley', 'Gather, hunt beasts and uncover old ruins'],
    ['Rally your alliance', 'Strike the Ice Wyrm together for rewards'],
    ['Climb the rankings', 'Season tiers, events and the Frost Pass'],
  ],
  id: [
    ['Jaga api tetap menyala', 'Isi tungku dan cairkan lembah yang membeku'],
    ['Bertahan dari badai salju', 'Serigala datang bersama badai. Jaga zona hangat'],
    ['Pimpin para penyintas', 'Beri setiap penyintas tugas, rumah, dan harapan'],
    ['Rekrut pahlawan legendaris', 'Peluang selalu ditampilkan. Bentuk tim terkuat'],
    ['Lawan monster dan perampok', 'Pimpin pasukan dan pahlawan dalam pertempuran'],
    ['Jelajahi lembah beku', 'Kumpulkan sumber daya, buru monster, temukan reruntuhan'],
    ['Satukan aliansimu', 'Serang Naga Es bersama demi hadiah'],
    ['Puncaki peringkat', 'Tingkat musim, event, dan Frost Pass'],
  ],
};
const TAGLINE = { en: 'Keep the fire alive.', id: 'Jaga apinya tetap menyala.' };

const font = (f) =>
  `data:font/woff2;base64,${readFileSync(resolve(game, 'public/fonts', f)).toString('base64')}`;
const FONTS = `@font-face{font-family:Inter;font-weight:100 900;src:url(${font('inter.woff2')}) format('woff2')}
@font-face{font-family:Cinzel;font-weight:400 900;src:url(${font('cinzel.woff2')}) format('woff2')}`;
const ICON = readFileSync(resolve(game, 'resources/icon-foreground.svg'), 'utf8');

async function up() {
  try {
    return (await fetch(URL0)).ok;
  } catch {
    return false;
  }
}

async function ensurePreview() {
  if (await up()) return null;
  const p = spawn('pnpm', ['preview'], { cwd: game, stdio: 'ignore', detached: true });
  for (let i = 0; i < 60; i++) {
    if (await up()) return p;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('vite preview did not start');
}

// ------------------------------------------------------------------ scenes

const ready = (page) => page.waitForFunction(() => window.__THAW_READY__ === true, null, { timeout: 60_000 });

/** Boot a fresh seeded city, start the run, and grow the town (every plot built, survivors). */
async function town(page, { day = 0.3 } = {}) {
  await page.goto(`${URL0}/?seed=424242&local=1&quality=high`);
  await ready(page);
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => window.THAW.game.started);
  await page.waitForTimeout(400);
  await page.evaluate((day) => {
    const T = window.THAW;
    const c = T.city;
    const S = T.systems;
    for (const b of Object.values(c.B)) {
      if (b.kind === 'furnace') {
        b.build = { first: false, toLvl: 3, startAt: c.now(), endAt: c.now(), total: 1 };
        S.finishBuild(c, b);
      } else if (!b.built && b.kind !== 'pylon') {
        S.startFirst(c, b);
        S.finishBuild(c, b);
      }
    }
    for (let i = 0; i < 5; i++)
      S.spawnWorker(c, c.furnace.x + (i - 2) * 40, c.furnace.y + 140 + (i % 3) * 30, true);
    c.wood = 2480;
    c.coal = 1360;
    c.meat = 940;
    c.gems = 1280;
    c.fuel = c.fuelMax();
    c.day = day;
    c.flash = 0;
    c.shake = 0;
  }, day);
  // the opening banner, build toasts, upgrade flashes and the chief's level-ups settle; then
  // toasts and banners stay quiet (they pop up at random moments) unless a scene asks for one
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const h = window.THAW.hud;
    window.__quiet = { banner: h.banner, toast: h.toast };
    h.banner = () => {};
    h.toast = () => {};
  });
  await clearTransient(page);
  await page.waitForTimeout(1200);
}

/** Let the HUD show the storm's banners again (ice kind), nothing else (the storm scene). */
const allowStormBanners = (page) =>
  page.evaluate(() => {
    const h = window.THAW.hud;
    h.banner = (t, s, k) => {
      if (k === 'ice') window.__quiet.banner.call(h, t, s, k);
    };
  });

async function clearTransient(page) {
  await page.evaluate(() => {
    document.getElementById('toasts')?.replaceChildren();
    const b = document.getElementById('banner');
    if (b) b.className = '';
  });
}

const sheetUp = (page, sel) => page.locator(`#sheet ${sel}`).first().waitFor({ timeout: 30_000 });

const SCENES = [
  // 1 · the town at dusk, the furnace lit, the warm circle on the snow
  async (page) => {
    await town(page, { day: 0.4 });
  },
  // 2 · a blizzard over the town, the storm banner up
  async (page) => {
    await town(page, { day: 0.2 });
    await allowStormBanners(page);
    await page.evaluate(() => {
      const c = window.THAW.city;
      window.THAW.systems.startStorm(c);
      // full strength at once (it builds up over a few seconds), while the banner is still up
      c.bliz.intensity = 1;
    });
    await page.waitForTimeout(1200);
  },
  // 3 · survivors at work (the Survivors screen over the town)
  async (page) => {
    await town(page, { day: 0.12 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.THAW.hud.openSurvivors());
    await sheetUp(page, 'h2');
    await page.waitForTimeout(900);
  },
  // 4 · the hero roster with an SSR hero open
  async (page) => {
    await town(page, { day: 0.15 });
    await page.evaluate(() => {
      const T = window.THAW;
      for (const id of ['sera', 'kaia', 'bram', 'nika', 'lyra', 'oren'])
        T.systems.grantHero(T.city, id, false);
      T.hud.openHeroes('kaia');
    });
    await sheetUp(page, 'h2');
    await page.waitForTimeout(900);
  },
  // 5 · an expedition battle in progress against beasts
  async (page) => {
    await town(page, { day: 0.2 });
    await page.evaluate(() => {
      const T = window.THAW;
      for (const id of ['sera', 'bram', 'lyra']) T.systems.grantHero(T.city, id, false);
      T.city.army.energy = 30;
      T.hud.openBattle();
    });
    await page.locator('#sheet #goExp').click({ timeout: 30_000 });
    // the lineup sheet comes first: FIGHT starts the battle stage
    await page.locator('#sheet #lpFight').click({ timeout: 30_000 });
    await sheetUp(page, '.battle');
    await page.waitForTimeout(2600);
  },
  // 6 · the world map with a march out and gathering nodes
  async (page) => {
    await town(page, { day: 0.2 });
    await page.evaluate(() => window.THAW.hud.openMap());
    await page.waitForFunction(() => window.THAW.map.objects.length > 10, null, { timeout: 30_000 });
    const node = await page.evaluate(() => {
      const T = window.THAW;
      const home = T.map.objects.find((o) => o.k === 'city' && o.tile?.me) ?? { x: 0, y: 0 };
      const ns = T.map.objects.filter((o) => o.k === 'node');
      ns.sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
      return ns[2]?.id ?? ns[0]?.id;
    });
    await page.evaluate((id) => {
      const T = window.THAW;
      const o = T.map.objects.find((x) => x.id === id);
      T.game.mapView.centerOn(o.x, o.y);
    }, node);
    const p = await page.evaluate((id) => window.THAW.map.screenOf(id), node);
    await page.mouse.click(p.x, p.y);
    await page.locator('#wmCard [data-wa="gather"]').click({ timeout: 15_000 });
    await page.locator('#sheet #mQuick').click({ timeout: 15_000 });
    await page.locator('#sheet #mGo').click();
    await page.locator('#modal').waitFor({ state: 'hidden', timeout: 15_000 });
    await page.waitForTimeout(500);
    // halfway out, the camera between home and the node
    await page.evaluate(() => {
      const T = window.THAW;
      const c = T.city;
      const m = c.world.marches[0];
      if (m) {
        const d = (m.ta - m.t0) / 2;
        m.t0 -= d;
        m.ta -= d;
        if (m.tw != null) m.tw -= d;
        if (m.tb != null) m.tb -= d;
      }
      T.hud.closeModal();
    });
    await page.waitForTimeout(1200);
    await clearTransient(page);
  },
  // 7 · the alliance boss: the Ice Wyrm fight from the ALLIANCE screen's BOSS tab, shared HP above
  async (page) => {
    await town(page, { day: 0.22 });
    await page.evaluate(() => {
      const T = window.THAW;
      for (const id of ['sera', 'bram', 'lyra']) T.systems.grantHero(T.city, id, false);
    });
    await page.locator('#btnAlly').click();
    await sheetUp(page, '#allyScreen');
    await page.locator('#sheet [data-jt="boss"]').click();
    await page.locator('#sheet #bossAttack').click({ timeout: 30_000 });
    await page.locator('#sheet #lpFight').click({ timeout: 30_000 });
    await sheetUp(page, '#bossLive');
    // long enough for the first blows to land and the damage counter to climb
    await page.waitForTimeout(11000);
  },
  // 8 · the Frost Pass (season tiers) with rewards to claim
  async (page) => {
    await town(page, { day: 0.2 });
    await page.evaluate(() => {
      const T = window.THAW;
      // Pass XP counts the city's deeds this season: five storms survived and eighty kills
      T.city.st.storms += 5;
      T.city.st.kills += 80;
      T.hud.openPass();
    });
    await sheetUp(page, 'h2');
    await page.waitForTimeout(900);
  },
];

// ------------------------------------------------------------------ framing

function framePage(store, shot, [title, sub]) {
  const { w, h } = store;
  const cap = Math.round(h * 0.2);
  const fh = h - cap - Math.round(h * 0.035);
  const fw = Math.round((fh * w) / h);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${FONTS}
*{margin:0;box-sizing:border-box}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:#0a1520}
body{position:relative;font-family:Inter,sans-serif;
 background:radial-gradient(120% 60% at 50% 18%,#173452 0%,#0d2036 45%,#0a1520 100%)}
.snow{position:absolute;inset:0;opacity:.55;background-image:
 radial-gradient(1.6px 1.6px at 12% 22%,#d9ecff 50%,transparent 51%),radial-gradient(1.2px 1.2px at 78% 12%,#d9ecff 50%,transparent 51%),
 radial-gradient(1.8px 1.8px at 64% 34%,#d9ecff 50%,transparent 51%),radial-gradient(1.1px 1.1px at 30% 8%,#d9ecff 50%,transparent 51%),
 radial-gradient(1.4px 1.4px at 90% 28%,#d9ecff 50%,transparent 51%),radial-gradient(1.2px 1.2px at 6% 40%,#d9ecff 50%,transparent 51%),
 radial-gradient(1.5px 1.5px at 46% 16%,#d9ecff 50%,transparent 51%),radial-gradient(1px 1px at 22% 30%,#d9ecff 50%,transparent 51%)}
.cap{position:absolute;left:0;right:0;top:0;height:${cap}px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 ${Math.round(w * 0.07)}px;text-align:center}
h1,p{text-wrap:balance}
h1{font-family:Cinzel,serif;font-weight:800;font-size:${store.title}px;line-height:1.08;letter-spacing:.02em;
 background:linear-gradient(180deg,#ffd27a 0%,#ff9a4a 55%,#ff7a2f 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
 filter:drop-shadow(0 2px 10px rgba(255,122,47,.35))}
p{margin-top:${Math.round(store.sub * 0.6)}px;font-size:${store.sub}px;font-weight:500;line-height:1.35;color:#9fd4ff;letter-spacing:.01em}
.glow{position:absolute;left:50%;top:${cap + fh * 0.42}px;width:${fw * 1.25}px;height:${fh * 0.7}px;transform:translate(-50%,-50%);
 background:radial-gradient(closest-side,rgba(255,140,60,.28),rgba(80,150,220,.10) 60%,transparent);filter:blur(10px)}
.frame{position:absolute;left:${(w - fw) / 2}px;top:${cap}px;width:${fw}px;height:${fh}px;border-radius:${Math.round(w * 0.06)}px;overflow:hidden;
 border:1.5px solid rgba(159,212,255,.38);box-shadow:0 18px 50px rgba(0,0,0,.55),0 0 0 6px rgba(13,32,54,.65)}
.frame img{display:block;width:100%;height:100%}
</style></head><body><div class="snow"></div><div class="glow"></div>
<div class="cap"><h1>${title}</h1><p>${sub}</p></div>
<div class="frame"><img src="data:image/png;base64,${shot.toString('base64')}"></div></body></html>`;
}

function featurePage(lang) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${FONTS}
*{margin:0;box-sizing:border-box}
html,body{width:1024px;height:500px;overflow:hidden}
body{position:relative;font-family:Inter,sans-serif;background:
 radial-gradient(60% 90% at 26% 60%,rgba(255,122,47,.30),transparent 70%),
 radial-gradient(70% 60% at 80% 0%,rgba(90,255,190,.10),transparent 70%),
 linear-gradient(160deg,#173452 0%,#0d2036 50%,#0a1520 100%)}
.snow{position:absolute;inset:0;opacity:.6;background-image:
 radial-gradient(2px 2px at 8% 20%,#d9ecff 50%,transparent 51%),radial-gradient(1.5px 1.5px at 18% 80%,#d9ecff 50%,transparent 51%),
 radial-gradient(2.2px 2.2px at 44% 14%,#d9ecff 50%,transparent 51%),radial-gradient(1.6px 1.6px at 58% 86%,#d9ecff 50%,transparent 51%),
 radial-gradient(1.8px 1.8px at 72% 30%,#d9ecff 50%,transparent 51%),radial-gradient(1.4px 1.4px at 86% 70%,#d9ecff 50%,transparent 51%),
 radial-gradient(2px 2px at 94% 18%,#d9ecff 50%,transparent 51%),radial-gradient(1.3px 1.3px at 34% 50%,#d9ecff 50%,transparent 51%),
 radial-gradient(1.7px 1.7px at 64% 58%,#d9ecff 50%,transparent 51%),radial-gradient(1.2px 1.2px at 4% 62%,#d9ecff 50%,transparent 51%)}
.icon{position:absolute;left:96px;top:50%;width:300px;height:300px;transform:translateY(-50%);filter:drop-shadow(0 0 40px rgba(255,140,60,.55))}
.icon svg{width:100%;height:100%}
.txt{position:absolute;left:430px;right:60px;top:50%;transform:translateY(-50%)}
h1{font-family:Cinzel,serif;font-weight:900;font-size:86px;letter-spacing:.04em;line-height:1;
 background:linear-gradient(180deg,#ffd27a 0%,#ff9a4a 55%,#ff7a2f 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
 filter:drop-shadow(0 4px 18px rgba(255,122,47,.4))}
p{margin-top:18px;font-size:30px;font-weight:600;color:#9fd4ff;letter-spacing:.02em}
</style></head><body><div class="snow"></div><div class="icon">${ICON}</div>
<div class="txt"><h1>THAWLINE</h1><p>${TAGLINE[lang]}</p></div></body></html>`;
}

/** PNG colour type from the IHDR chunk: 2 = RGB (no alpha), 6 = RGBA. */
const colorType = (png) => png[25];

// ------------------------------------------------------------------ run

async function main() {
  const preview = await ensurePreview();
  const browser = await chromium.launch();
  const stores = Object.entries(STORES).filter(([k]) => !STORE_SEL || k === STORE_SEL);
  const langs = Object.keys(CAPTIONS).filter((l) => !LANG_SEL || l === LANG_SEL);
  let n = 0;
  for (const lang of langs) {
    for (const [name, store] of stores) {
      const dir = resolve(OUT, name, lang);
      mkdirSync(dir, { recursive: true });
      for (let i = 0; i < SCENES.length; i++) {
        if (ONLY && !ONLY.includes(i + 1)) continue;
        const ctx = await browser.newContext({
          viewport: { width: store.w, height: store.h },
          deviceScaleFactor: store.dpr,
          isMobile: true,
          hasTouch: true,
          locale: lang === 'id' ? 'id-ID' : 'en-US',
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        await SCENES[i](page);
        const shot = await page.screenshot({ type: 'png' });
        if (errors.length) throw new Error(`scene ${i + 1} (${lang}): ${errors.join('; ')}`);
        const fp = await ctx.newPage();
        await fp.setContent(framePage(store, shot, CAPTIONS[lang][i]));
        await fp.evaluate(() => document.fonts.ready);
        const png = await fp.screenshot({ type: 'png' });
        if (colorType(png) !== 2) throw new Error(`scene ${i + 1}: PNG has an alpha channel`);
        const file = resolve(dir, `${String(i + 1).padStart(2, '0')}.png`);
        writeFileSync(file, png);
        n++;
        console.log(
          `${name}/${lang}/${String(i + 1).padStart(2, '0')}.png  ${store.w * store.dpr}×${store.h * store.dpr}`,
        );
        await ctx.close();
      }
    }
    if (!STORE_SEL || STORE_SEL === 'play') {
      const ctx = await browser.newContext({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
      const fp = await ctx.newPage();
      await fp.setContent(featurePage(lang));
      await fp.evaluate(() => document.fonts.ready);
      const dir = resolve(OUT, 'play', lang);
      mkdirSync(dir, { recursive: true });
      writeFileSync(resolve(dir, 'feature.jpg'), await fp.screenshot({ type: 'jpeg', quality: 92 }));
      console.log(`play/${lang}/feature.jpg  1024×500`);
      await ctx.close();
    }
  }
  await browser.close();
  if (preview) process.kill(-preview.pid);
  console.log(`${n} screenshots in ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
