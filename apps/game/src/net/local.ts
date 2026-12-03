/**
 * Local single-player source (M1 behaviour, and the fallback when no API URL is configured):
 * the city lives in a versioned snapshot on the device.
 */
import type { PacingProfile } from '@thawline/content';
import { City } from '../sim/city';
import type { Presenter } from '../sim/presenter';
import { restore, snapshot, type CityRepository, type OfflineReport } from '../sim/save';
import { LocalArmyPort, type ArmyPort } from './army-port';
import type { CityBoot } from './session';

/** Where the city comes from and goes to (local snapshot or the game server). */
export interface CitySource {
  open(fx: Presenter): Promise<CityBoot>;
  /** Start background work once the game runs (server loops). */
  attach?(): void;
  /** Called every 10 s and when the app is hidden. */
  save(city: City): void;
  /** Start-screen "New game" (local only). */
  reset(): void;
  /** Where the army screens send their actions. */
  armyPort(city: City): ArmyPort;
}

export class LocalSource implements CitySource {
  constructor(
    private readonly repo: CityRepository,
    private readonly profile: PacingProfile,
    private readonly seed?: number,
  ) {}

  open(fx: Presenter): Promise<CityBoot> {
    const saved = this.repo.load();
    let city: City | null = null;
    let offline: OfflineReport | null = null;
    if (saved) {
      try {
        const r = restore(saved, fx);
        city = r.city;
        offline = r.offline;
      } catch (e) {
        console.warn('save load failed', e);
      }
    }
    city ??= this.fresh(fx);
    return Promise.resolve({ city, offline, hadSave: !!saved, allowNewGame: true });
  }

  private fresh(fx: Presenter): City {
    const seed = this.seed ?? (Math.random() * 2147483647) | 0;
    const c = new City(seed, fx, this.profile);
    c.qBase = c.questValue(0);
    return c;
  }

  save(city: City): void {
    this.repo.save(snapshot(city));
  }

  reset(): void {
    this.repo.clear();
  }

  armyPort(city: City): ArmyPort {
    return new LocalArmyPort(city, () => this.save(city));
  }
}
