import './styles/main.css';
import { Game } from './game';
import { LocalCityRepository } from './sim/save';

declare const __APP_VERSION__: string;

async function boot(): Promise<void> {
  const root = document.getElementById('app')!;
  const params = new URLSearchParams(location.search);
  const profile = params.get('pacing') === 'demo' ? 'demo' : 'production';
  const seedParam = params.get('seed');
  const game = await Game.create({
    root,
    version: __APP_VERSION__,
    profile,
    repo: new LocalCityRepository(),
    seed: seedParam ? Number(seedParam) | 0 : undefined,
  });
  (window as unknown as { THAW: unknown }).THAW = game.debugHandle();
}

void boot();
