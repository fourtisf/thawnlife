/**
 * The offline test build for a PC or laptop: one HTML file that opens straight from disk
 * (double-click it, no server, no install) and plays locally with the free test shop, like the
 * test APK (`build-test-apk.sh`). Everything is inside the file: the code (one bundle, no lazy
 * chunks, since a page opened from disk cannot load more scripts), the styles, the fonts and the
 * icon. Usage: `pnpm --filter @thawline/game pc:test`.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const tmp = join(root, 'build', 'pc-web');

// local play (no API URL) with the test shop
process.env.VITE_API_URL = '';
process.env.VITE_TEST_SHOP = '1';

await build({
  root,
  configFile: join(root, 'vite.config.ts'),
  logLevel: 'warn',
  build: {
    outDir: tmp,
    emptyOutDir: true,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    chunkSizeWarningLimit: 8000, // one bundle on purpose
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

const read = (p) => readFileSync(join(tmp, p));
const dataUri = (p, type) => `data:${type};base64,${read(p).toString('base64')}`;
let html = read('index.html').toString('utf8');

/** The one `<tag ... attr="./path">` of a kind, with its path. */
function only(re, what) {
  const all = [...html.matchAll(re)];
  if (all.length !== 1) throw new Error(`expected one ${what}, found ${all.length}`);
  return all[0];
}

const script = only(/<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/g, 'script');
const style = only(/<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/g, 'stylesheet');

// the fonts the stylesheet points at (public/fonts) go in as data URIs
const css = read(style[1])
  .toString('utf8')
  .replace(/url\(\.\.\/fonts\/([\w-]+\.woff2)\)/g, (_, f) => `url(${dataUri(`fonts/${f}`, 'font/woff2')})`);
if (/url\((?!data:)/.test(css)) throw new Error('the stylesheet still loads a file');

// inline code must not end its own <script>/<style> element early
const js = read(script[1])
  .toString('utf8')
  .replace(/<\/script/gi, '<\\/script');
if (js.includes('<!--')) throw new Error('the bundle holds "<!--": inline it another way');

html = html
  .replace(script[0], () => '')
  .replace(style[0], () => `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`)
  .replace('href="./favicon.svg"', () => `href="${dataUri('favicon.svg', 'image/svg+xml')}"`)
  .replace('</body>', () => `<script type="module">${js}</script>\n  </body>`);
if (/(src|href)="\.\//.test(html)) throw new Error('the page still loads a file');

const out = join(root, 'build', `thawline-test-${version}.html`);
writeFileSync(out, html);
rmSync(tmp, { recursive: true, force: true });
console.log(
  `Test page: apps/game/build/thawline-test-${version}.html (${(html.length / 1e6).toFixed(1)} MB)`,
);
console.log('Open it in Chrome or Edge (double-click). The save stays in that browser.');
