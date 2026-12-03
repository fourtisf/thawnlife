/** What modal screens need from the HUD controller. */
import type { BannerKind, ToastKind } from '../../sim/presenter';
import type { City } from '../../sim/city';
import type { FlyLayer } from '../fly';
import type { Modal } from '../modal';
import type { SfxName } from '../../core/audio';
import type { ArmyPort } from '../../net/army-port';
import type { ProfileTab } from './profile';

export interface ScreenHost {
  readonly city: City;
  readonly modal: Modal;
  readonly fly: FlyLayer;
  /** Army actions (local rules or the server). */
  readonly army: ArmyPort;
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
  openHeroes(sel?: string | null): void;
  openCamp(): void;
  openBattle(): void;
  openProfile(tab?: ProfileTab): void;
  /** Paint icon/portrait canvases inside an element updated after `modal.open`. */
  fillIcons(el: ParentNode): void;
  /** Feature that ships in a later milestone. */
  comingSoon(feature: string): void;
  sfx(name: SfxName): void;
}
