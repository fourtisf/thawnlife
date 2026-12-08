#!/usr/bin/env node
/**
 * Frame-cost probe (M8 performance pass). Runs the web build in Chromium on a phone-sized viewport
 * with the CPU slowed down (a low-tier phone is about 4× slower than a laptop core) and reports,
 * per scene, the game's own work per frame: the simulation, the Pixi scene update and draw-call
 * submission, and the DOM HUD. That is the part the client controls on any GPU; the GPU's share is
 * not measured here (the container renders WebGL in software), use QA_DEVICE.md on real phones.
 *
 *   pnpm --filter @thawline/game build
 *   node apps/game/scripts/perf.mjs [--cpu 4] [--secs 8] [--width 360 --height 780 --dpr 2]
 *                                   [--quality auto|high|low] [--json out.json]
 *
 * Scenes: the town at dusk, a blizzard with wolves, the world map, the Heroes screen, the
 * Expedition screen, the prep sheet and an expedition battle. `fps` counts the frames the page
 * shows (menus and their animated canvases included); the js columns are the game's frame only.
 * The preview server (port 4173) is started when nothing answers there.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(' ')
    .split('--')
    .filter(Boolean)
    .map((a) => a.trim().split(/\s+/))
    .map(([k, v]) => [k, v ?? '1']),
);
const CPU = Number(args.cpu ?? 4);
const SECS = Number(args.secs ?? 8);
const W = Number(args.width ?? 360);
const H = Number(args.height ?? 780);
const DPR = Number(args.dpr ?? 2);
const QUALITY = args.quality ?? '';
const URL0 = args.url ?? 'http://localhost:4173';

async function up(url) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

async function ensurePreview() {
  if (await up(URL0)) return null;
  const p = spawn('pnpm', ['preview'], { cwd: resolve(here, '..'), stdio: 'ignore', detached: true });
  for (let i = 0; i < 60; i++) {
    if (await up(URL0)) return p;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('vite preview did not start');
}

const pct = (xs, q) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r1 = (x) => Math.round(x * 10) / 10;

/** The functions with the most self time in a CPU profile (by name and source position). */
function topFunctions(scene, profile, n = Number(args.top ?? 25)) {
  const self = new Map();
  const byId = new Map(profile.nodes.map((nd) => [nd.id, nd]));
  const dt = profile.timeDeltas;
  const count = new Map();
  profile.samples.forEach((id, i) => count.set(id, (count.get(id) ?? 0) + (dt[i] ?? 0)));
  let total = 0;
  for (const [id, us] of count) {
    const cf = byId.get(id).callFrame;
    if (cf.functionName === '(idle)' || cf.functionName === '(program)') continue;
    const file = cf.url.split('/').pop();
    const key = `${cf.functionName || '(anon)'} ${file}:${cf.lineNumber + 1}:${cf.columnNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + us);
    total += us;
  }
  if (args.callers) {
    // who calls the named native functions (texSubImage2D, drawImage, …): parent chains by weight
    const parent = new Map();
    for (const nd of profile.nodes) for (const c of nd.children ?? []) parent.set(c, nd.id);
    const want = new Set(String(args.callers).split(','));
    const chains = new Map();
    for (const [id, us] of count) {
      if (!want.has(byId.get(id).callFrame.functionName)) continue;
      const names = [];
      for (let p = id, k = 0; p !== undefined && k < 7; p = parent.get(p), k++) {
        const cf = byId.get(p).callFrame;
        names.push(`${cf.functionName || '(anon)'}:${cf.lineNumber + 1}`);
      }
      const key = names.join(' < ');
      chains.set(key, (chains.get(key) ?? 0) + us);
    }
    for (const [k, us] of [...chains].sort((a, b) => b[1] - a[1]).slice(0, 12))
      console.log(`    ${String(Math.round(us / 1000)).padStart(5)} ms  ${k}`);
  }
  console.log(`  top self time, ${scene} (${Math.round(total / 1000)} ms busy):`);
  for (const [k, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, n))
    console.log(`    ${String(Math.round((us / total) * 1000) / 10).padStart(5)}%  ${k}`);
}

async function main() {
  const preview = await ensurePreview();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: DPR,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const q = QUALITY ? `&quality=${QUALITY}` : '';
  await page.goto(`${URL0}/?seed=424242&local=1${q}`);
  await page.waitForFunction(() => window.__THAW_READY__ === true);
  const info = await page.evaluate(() => ({
    quality: window.THAW.game.quality?.tier ?? 'n/a',
    resolution: window.THAW.game.app?.renderer?.resolution ?? null,
  }));
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => window.THAW.game.started);
  await page.waitForTimeout(1500);

  // the game's work per frame: wrap the frame body (it is looked up on the instance every frame)
  await page.evaluate(() => {
    const g = window.THAW.game;
    const orig = g.frame0;
    window.__perf = { js: [], gap: [], last: 0, raf: 0 };
    // frames the page actually shows, menus and DOM animations included
    const count = () => {
      window.__perf.raf++;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    g.frame0 = function (now) {
      const P = window.__perf;
      if (P.last) P.gap.push(now - P.last);
      P.last = now;
      const t = performance.now();
      orig.call(this, now);
      P.js.push(performance.now() - t);
    };
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });

  const metrics = async () =>
    Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));

  const results = [];
  async function measure(name, setup) {
    if (setup) await setup();
    await page.waitForTimeout(800);
    await page.evaluate(() => {
      window.__perf.js = [];
      window.__perf.gap = [];
      window.__perf.last = 0;
      window.__perf.raf = 0;
    });
    const m0 = await metrics();
    const prof = args.profile === name || args.profile === 'all';
    if (prof) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
      await cdp.send('Profiler.start');
    }
    await page.waitForTimeout(SECS * 1000);
    if (prof) topFunctions(name, (await cdp.send('Profiler.stop')).profile);
    const m1 = await metrics();
    const p = await page.evaluate(() => window.__perf);
    const secs = m1.Timestamp - m0.Timestamp;
    const d = (k) => ((m1[k] ?? 0) - (m0[k] ?? 0)) / secs;
    const row = {
      scene: name,
      frames: p.js.length,
      fps: r1(p.raf / secs),
      jsAvg: r1(avg(p.js)),
      jsP95: r1(pct(p.js, 0.95)),
      jsMax: r1(Math.max(0, ...p.js)),
      over16: p.js.filter((x) => x > 16.7).length,
      over33: p.js.filter((x) => x > 33.3).length,
      // share of each second spent on the main thread, by kind (all scripts, style, layout)
      scriptMsPerS: Math.round(d('ScriptDuration') * 1000),
      styleMsPerS: Math.round(d('RecalcStyleDuration') * 1000),
      layoutMsPerS: Math.round(d('LayoutDuration') * 1000),
      nodes: m1.Nodes,
      heapMB: r1(m1.JSHeapUsedSize / 1048576),
    };
    results.push(row);
    console.log(
      `${name.padEnd(8)} fps ${String(row.fps).padStart(4)}  frames ${String(row.frames).padStart(4)}  js avg ${row.jsAvg} p95 ${row.jsP95} max ${row.jsMax} ms` +
        `  >16.7ms ${row.over16}  script ${row.scriptMsPerS} style ${row.styleMsPerS} layout ${row.layoutMsPerS} ms/s` +
        `  heap ${row.heapMB} MB`,
    );
  }

  console.log(
    `viewport ${W}×${H} @${DPR}, CPU ×${CPU}, ${SECS}s a scene, quality ${info.quality}, resolution ${info.resolution}`,
  );
  await measure('city');
  await measure('storm', () => page.evaluate(() => window.THAW.systems.startStorm(window.THAW.city)));
  await measure('world', async () => {
    await page.evaluate(() => window.THAW.hud.closeModal());
    await page.locator('#btnWorld').click();
    await page.waitForFunction(() => window.THAW.map.objects.length > 10, null, { timeout: 30_000 });
  });
  // menus: the Heroes screen, the Expedition screen and the prep sheet, with their animated scenes
  await measure('heroes', async () => {
    await page.evaluate(() => {
      window.THAW.hud.closeMap?.();
      window.THAW.hud.closeModal();
      for (const id of ['sera', 'bram', 'nika']) window.THAW.systems.grantHero(window.THAW.city, id, false);
      window.THAW.city.army.energy = 30;
    });
    await page.locator('#btnHeroes').click();
    await page.locator('#sheet canvas').first().waitFor({ timeout: 30_000 });
  });
  await measure('exped', async () => {
    await page.evaluate(() => window.THAW.hud.closeModal());
    await page.locator('#btnBattle').click();
    await page.locator('#sheet #goExp').waitFor({ timeout: 30_000 });
  });
  await measure('prep', async () => {
    await page.locator('#sheet #teamEdit').click();
    await page.locator('#sheet .lp-foe').first().waitFor({ timeout: 30_000 });
  });
  await measure('battle', async () => {
    await page.locator('#sheet #lpFight, #sheet #tpOk').first().click({ timeout: 30_000 });
    const fight = page.locator('#sheet #goExp');
    if (await fight.isVisible()) {
      await fight.click();
      await page.locator('#sheet #lpFight').click({ timeout: 30_000 });
    }
    await page.locator('#sheet .battle').waitFor({ timeout: 30_000 });
  });
  if (errors.length) console.log('page errors:', errors);
  if (args.json) writeFileSync(args.json, JSON.stringify({ W, H, DPR, CPU, SECS, info, results }, null, 2));
  await browser.close();
  if (preview) process.kill(-preview.pid);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
