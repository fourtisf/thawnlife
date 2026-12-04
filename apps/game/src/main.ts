import './styles/main.css';
import { t } from '@thawline/content';
import { Game } from './game';
import { ApiClient } from './net/api';
import { connectWithRetry } from './net/connect-screen';
import { LocalSource, type CitySource } from './net/local';
import { ServerSession } from './net/session';
import { browserStore } from './net/storage';
import { LocalCityRepository } from './sim/save';

declare const __APP_VERSION__: string;

async function boot(): Promise<void> {
  const root = document.getElementById('app')!;
  const params = new URLSearchParams(location.search);
  // Online when an API URL is configured (build env or ?api= for testing); local play otherwise.
  const apiUrl = params.get('api') ?? (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  let source: CitySource;
  let session: ServerSession | null = null;
  if (apiUrl && params.get('local') === null) {
    session = new ServerSession(new ApiClient({ baseUrl: apiUrl, store: browserStore }));
    const s = session;
    await connectWithRetry(root, () => s.prepare());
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
  const game = await Game.create({ root, version: __APP_VERSION__, source });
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
