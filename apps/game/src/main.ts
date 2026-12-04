import './styles/main.css';
import { getLocale, t } from '@thawline/content';
import { applyLocale, chooseLocale, deviceLanguages } from './core/locale';
import { Game } from './game';
import { Analytics } from './net/analytics';
import { ApiClient } from './net/api';
import { NoStore, createIapStore } from './net/iap';
import { PushService, createPushTransport } from './net/push';
import { connectWithRetry } from './net/connect-screen';
import { clientPlatform, hideSplash } from './net/native';
import { LocalSource, type CitySource } from './net/local';
import { ServerSession } from './net/session';
import { browserStore } from './net/storage';
import { LocalCityRepository } from './sim/save';

declare const __APP_VERSION__: string;

async function boot(): Promise<void> {
  // M8: the language before any text renders (Settings choice, else the device's languages)
  applyLocale(chooseLocale(browserStore, deviceLanguages()));
  const root = document.getElementById('app')!;
  const params = new URLSearchParams(location.search);
  // Online when an API URL is configured (build env or ?api= for testing); local play otherwise.
  const apiUrl = params.get('api') ?? (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  let source: CitySource;
  let session: ServerSession | null = null;
  if (apiUrl && params.get('local') === null) {
    const client = `${clientPlatform()}/${__APP_VERSION__}`;
    session = new ServerSession(new ApiClient({ baseUrl: apiUrl, store: browserStore, client }));
    const s = session;
    await connectWithRetry(root, () => s.prepare(), hideSplash);
    source = s;
  } else {
    const profile = params.get('pacing') === 'demo' ? 'demo' : 'production';
    const seedParam = params.get('seed');
    source = new LocalSource(
      new LocalCityRepository(),
      profile,
      seedParam ? Number(seedParam) | 0 : undefined,
    );
  }
  // M7: the device's store (online only: purchases are checked and granted by the server; `?iap=test`
  // uses test receipts against a server in test mode), analytics batches and push notifications
  const s = session;
  const iap = s ? await createIapStore({ test: params.get('iap') === 'test' }) : new NoStore();
  const analytics = new Analytics(s ? (body) => s.api.post('/analytics/batch', body) : null);
  const push = new PushService({
    post: s ? (path, body) => s.api.post(path, body) : null,
    transport: s ? await createPushTransport() : null,
    store: browserStore,
    track: (name, props) => analytics.track(name, props),
    locale: () => getLocale(),
  });
  const game = await Game.create({ root, version: __APP_VERSION__, source, iap, analytics, push });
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
  // sign-out (no screen offers it yet): this device stops getting the account's pushes first
  const signOut = s ? () => s.signOut(() => push.unregister()) : null;
  (window as unknown as { THAW: unknown }).THAW = { ...game.debugHandle(), session, signOut };
}

void boot();
