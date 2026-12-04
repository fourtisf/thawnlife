/**
 * Local single-player source (M1 behaviour, and the fallback when no API URL is configured):
 * the city lives in a versioned snapshot on the device.
 */
import type { PacingProfile } from '@thawline/content';
import { City } from '../sim/city';
import type { Presenter } from '../sim/presenter';
import { restore, snapshot, type CityRepository, type OfflineReport } from '../sim/save';
import { ensureLocalWorld } from '../sim/world';
import { LocalAlliancePort, type AlliancePort } from './alliance-port';
import { LocalArmyPort, type ArmyPort } from './army-port';
import type { Analytics } from './analytics';
import type { IapStore } from './iap';
import { LocalPvpPort, type PvpPort } from './pvp-port';
import { LocalShopPort, type ShopPort } from './shop-port';
import { LocalWorldPort, type WorldPort } from './world-port';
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
  /** Where the world map, mail and fishing send theirs. */
  worldPort(city: City): WorldPort;
  /** Where the ALLIANCE screen, rallies and the Frost Colossus send theirs (M5). */
  alliancePort(city: City): AlliancePort;
  /** Where scouting, raids, the Peace Shield, rankings and the arena go (M6). */
  pvpPort(city: City): PvpPort;
  /** Where the shop, purchases, offers and the live events go (M7). */
  shopPort(city: City, iap: IapStore, analytics: Analytics | null): ShopPort;
}

export class LocalSource implements CitySource {
  constructor(
    private readonly repo: CityRepository,
    private readonly profile: PacingProfile,
    private readonly seed?: number,
    /** A test build: the shop grants every product for free on this device (`VITE_TEST_SHOP`). */
    private readonly testShop = false,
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
    ensureLocalWorld(city);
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

  worldPort(city: City): WorldPort {
    return new LocalWorldPort(city, () => this.save(city));
  }

  alliancePort(city: City): AlliancePort {
    return new LocalAlliancePort(city, () => this.save(city));
  }

  pvpPort(city: City): PvpPort {
    return new LocalPvpPort(city, () => this.save(city));
  }

  /** Nothing can be bought here (a test build gives everything free); the live events run on the shared rules. */
  shopPort(city: City): ShopPort {
    return new LocalShopPort(city, () => this.save(city), this.testShop);
  }
}
