import './styles/main.css';
import { getLocale, t } from '@thawline/content';
import { applyLocale, chooseLocale } from './core/locale';
import { Game } from './game';
import { ServerAccountPort } from './net/account-port';
import { Analytics } from './net/analytics';
import { ApiClient } from './net/api';
import { ErrorReporter, deviceContext } from './net/errors';
import { NoStore, createIapStore } from './net/iap';
import { PushService, createPushTransport } from './net/push';
import { connectWithRetry } from './net/connect-screen';
import { legalBase } from './net/legal';
import { clientPlatform, hideSplash, isNative } from './net/native';
import { LocalSource, type CitySource } from './net/local';
import { ServerSession } from './net/session';
import { createSignIn } from './net/signin';
import { browserStore } from './net/storage';
import { showUpdateRequired, storeUrl } from './net/update-screen';
import { chooseQuality, readQualityPref } from './render/quality';
import { applyUiSize, loadUiSize } from './core/view-scale';
import { LocalCityRepository } from './sim/save';

declare const __APP_VERSION__: string;

// uncaught problems → `error` analytics from the first line on (they wait until analytics exists;
// local play sends nothing)
const errors = new ErrorReporter();
errors.install(window);

async function boot(): Promise<void> {
  // M8: the language before any text renders (Settings choice, else English)
  applyLocale(chooseLocale(browserStore));
  const root = document.getElementById('app')!;
  const params = new URLSearchParams(location.search);
  // Online when an API URL is configured (build env or ?api= for testing); local play otherwise.
  const apiUrl = params.get('api') ?? (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  let source: CitySource;
  let session: ServerSession | null = null;
  if (apiUrl && params.get('local') === null) {
    const platform = clientPlatform();
    const client = `${platform}/${__APP_VERSION__}`;
    const api = new ApiClient({ baseUrl: apiUrl, store: browserStore, client });
    // M8: a build below the live minimum gets the update screen (at boot or mid-game)
    const store = storeUrl(platform, import.meta.env.VITE_APP_STORE_URL as string | undefined);
    api.onUpdateRequired = () => {
      hideSplash();
      showUpdateRequired(root, store);
    };
    session = new ServerSession(api);
    const s = session;
    await connectWithRetry(root, () => s.prepare(), hideSplash);
    source = s;
  } else {
    const profile = params.get('pacing') === 'demo' ? 'demo' : 'production';
    const seedParam = params.get('seed');
    // a test build (or `?testshop`) grants purchases for free on this device: no store, no server
    const testShop = import.meta.env.VITE_TEST_SHOP === '1' || params.get('testshop') !== null;
    source = new LocalSource(
      new LocalCityRepository(),
      profile,
      seedParam ? Number(seedParam) | 0 : undefined,
      testShop,
    );
  }
  // M7: the device's store (online only: purchases are checked and granted by the server; `?iap=test`
  // uses test receipts against a server in test mode), analytics batches and push notifications
  const s = session;
  const iap = s ? await createIapStore({ test: params.get('iap') === 'test' }) : new NoStore();
  const analytics = new Analytics(
    s ? (body, o) => s.api.post('/analytics/batch', body, { keepalive: !!o?.final }) : null,
  );
  errors.bind(
    (name, props) => analytics.track(name, props),
    deviceContext({ build: __APP_VERSION__, platform: clientPlatform(), mode: s ? 'online' : 'local' }),
  );
  const push = new PushService({
    post: s ? (path, body) => s.api.post(path, body) : null,
    transport: s ? await createPushTransport() : null,
    store: browserStore,
    track: (name, props) => analytics.track(name, props),
    locale: () => getLocale(),
  });
  const legal = legalBase({
    legalUrl: import.meta.env.VITE_LEGAL_URL as string | undefined,
    apiUrl,
    webOrigin: !isNative() && /^https?:$/.test(location.protocol) ? location.origin : undefined,
  });
  const signIn = s ? createSignIn() : undefined;
  // the web build asks for an account before play (VITE_ACCOUNT_REQUIRED=1; `?gate` for tests); the
  // phone apps keep guest play
  const requireAccount =
    !!s && !isNative() && (import.meta.env.VITE_ACCOUNT_REQUIRED === '1' || params.get('gate') !== null);
  // the HUD size chosen in Settings
  applyUiSize(loadUiSize(browserStore));
  // M8: graphics tier (Settings choice, else detected; `?quality=` for QA)
  const quality = chooseQuality(readQualityPref(browserStore, params.get('quality')));
  // automated browsers (tests, store screenshots, the perf probe) keep the full look; `?fx=auto`
  // turns the run-time lightening back on to measure it
  if (navigator.webdriver && params.get('fx') !== 'auto') quality.adaptive = false;
  // the low tier never blurs behind panels (a phone's GPU pays for it on every frame)
  if (quality.tier === 'low') document.documentElement.classList.add('fx-lite');
  let game: Game;
  try {
    game = await Game.create({
      root,
      version: __APP_VERSION__,
      source,
      quality,
      iap,
      analytics,
      reportError: (where, err, extra) => errors.report(where, err, extra),
      push,
      legalBase: legal,
      requireAccount,
      account: s ? (city) => new ServerAccountPort(city, { session: s, push, signIn }) : undefined,
    });
  } catch (e) {
    // the game could not start (no WebGL, a failed load): report it now, the player may leave
    errors.report('boot', e);
    analytics.flush(true);
    throw e;
  }
  hideSplash();
  analytics.attach();
  if (session) {
    session.hooks = {
      events: (e) => game.onServerEvents(e),
      push: (e) => game.onPush(e),
      alliance: (e) => game.onAlliance(e),
      pvp: (e) => game.onPvp(e),
      status: (s) =>
        game.hud.toast(t(s === 'online' ? 'net.back' : 'net.offline'), s === 'online' ? 'good' : 'bad'),
    };
  }
  (window as unknown as { THAW: unknown }).THAW = { ...game.debugHandle(), session };
}

void boot();
