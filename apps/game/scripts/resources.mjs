/**
 * Rasterizes the icon and splash masters (resources/*.svg) with Playwright's Chromium, then lets
 * @capacitor/assets write every Android and iOS size from them:
 *
 *   pnpm --filter @thawline/game cap:assets
 *
 * PNG intermediates go to resources/build/ (ignored); the native projects' icons and splashes are
 * committed. The Play listing icon (512) is written to store/icon-512.png.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const res = join(root, 'resources');
const out = join(res, 'build');
mkdirSync(out, { recursive: true });
mkdirSync(join(root, 'store'), { recursive: true });

/** [source svg, output png, size in px, transparent background] */
const jobs = [
  ['icon.svg', join(out, 'icon-only.png'), 1024, false],
  ['icon-foreground.svg', join(out, 'icon-foreground.png'), 1024, true],
  ['icon-background.svg', join(out, 'icon-background.png'), 1024, false],
  ['splash.svg', join(out, 'splash.png'), 2732, false],
  ['icon.svg', join(root, 'store', 'icon-512.png'), 512, false],
];

const browser = await chromium.launch();
try {
  for (const [src, dest, size, transparent] of jobs) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const svg = readFileSync(join(res, src), 'utf8').replace(
      /<svg ([^>]*?)width="\d+" height="\d+"/,
      '<svg $1',
    );
    await page.setContent(
      `<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body></html>`,
    );
    await page.screenshot({
      path: dest,
      omitBackground: transparent,
      clip: { x: 0, y: 0, width: size, height: size },
    });
    await page.close();
    console.log('wrote', dest.slice(root.length + 1));
  }
} finally {
  await browser.close();
}

execFileSync(
  'pnpm',
  [
    'dlx',
    '@capacitor/assets@4.0.0',
    'generate',
    '--assetPath',
    'resources/build',
    '--iconBackgroundColor',
    '#0b1a2b',
    '--splashBackgroundColor',
    '#0a1520',
    '--android',
    '--ios',
  ],
  { cwd: root, stdio: 'inherit' },
);

// Themed icons (Android 13+): the foreground's shape doubles as the monochrome layer.
for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  const file = join(root, 'android/app/src/main/res/mipmap-anydpi-v26', name);
  const xml = readFileSync(file, 'utf8');
  if (xml.includes('<monochrome>')) continue;
  writeFileSync(
    file,
    xml.replace(
      '</adaptive-icon>',
      '    <monochrome>\n        <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="16.7%" />\n    </monochrome>\n</adaptive-icon>',
    ),
  );
}
