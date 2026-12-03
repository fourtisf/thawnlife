/** What modal screens need from the HUD controller. */
import type { BannerKind, ToastKind } from '../../sim/presenter';
import type { City } from '../../sim/city';
import type { FlyLayer } from '../fly';
import type { Modal } from '../modal';
import type { SfxName } from '../../core/audio';

export interface ScreenHost {
  readonly city: City;
  readonly modal: Modal;
  readonly fly: FlyLayer;
  toast(html: string, kind?: ToastKind): void;
  banner(title: string, sub: string, kind?: BannerKind): void;
  save(): void;
  /** Point the guide arrow at a world position for `sec` seconds of game time. */
  locateAt(x: number, y: number, sec: number): void;
  openBuilding(id: string): void;
  openBuildMenu(): void;
  openResearch(): void;
  openSurvivors(): void;
  openLaws(): void;
  /** Feature that ships in a later milestone. */
  comingSoon(feature: string): void;
  sfx(name: SfxName): void;
}
