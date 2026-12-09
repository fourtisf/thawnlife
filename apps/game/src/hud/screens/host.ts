/** What modal screens need from the HUD controller. */
import type { BannerKind, ToastKind } from '../../sim/presenter';
import type { City } from '../../sim/city';
import type { FlyLayer } from '../fly';
import type { Modal } from '../modal';
import type { SfxName } from '../../core/audio';
import type { AlliancePort } from '../../net/alliance-port';
import type { ArmyPort } from '../../net/army-port';
import type { PvpPort } from '../../net/pvp-port';
import type { AnalyticsProps } from '../../net/analytics';
import type { AccountPort } from '../../net/account-port';
import type { PushService } from '../../net/push';
import type { QualityProfile } from '../../render/quality';
import type { ShopPort } from '../../net/shop-port';
import type { WorldPort } from '../../net/world-port';
import type { SpriteDef } from '../../render/ctx';
import type { Replay } from '@thawline/shared';
import type { AnalyticsEventName } from '@thawline/content';
import type { ProfileTab } from './profile';
import type { DailyTab } from './daily';
import type { ShopFocus, ShopTab } from './shop';

export interface ScreenHost {
  readonly city: City;
  readonly modal: Modal;
  readonly fly: FlyLayer;
  /** Army actions (local rules or the server). */
  readonly army: ArmyPort;
  /** World map, mail and fishing actions (local rules or the server). */
  readonly world: WorldPort;
  /** Alliance, rallies and the Frost Colossus finish (M5; local play has no alliances). */
  readonly alliance: AlliancePort;
  /** Scouting, raids, the Peace Shield, rankings and the arena (M6). */
  readonly pvp: PvpPort;
  /** Shop, purchases, the first top-up, offers, Frost Pass, Hall, Festival and Wheel (M7). */
  readonly shop: ShopPort;
  /** Push notification switches (M7 settings). */
  readonly push: PushService;
  /** Account, sign-in, deletion, reports and blocks (M8 settings; local play has no account). */
  readonly account: AccountPort;
  /** Where the privacy policy, terms and support pages live (`''`: unknown, links hidden). */
  readonly legalBase: string;
  /** The graphics tier in use and the player's choice (M8 settings). */
  readonly quality: Pick<QualityProfile, 'tier' | 'pref'>;
  /** Client analytics (M7; a no-op in local play). */
  track(name: AnalyticsEventName, props?: AnalyticsProps): void;
  /** The world map is on screen. */
  readonly mapOpen: boolean;
  toast(html: string, kind?: ToastKind): void;
  banner(title: string, sub: string, kind?: BannerKind): void;
  save(): void;
  /** Point the guide arrow at a world position for `sec` seconds of game time. */
  locateAt(x: number, y: number, sec: number): void;
  openBuilding(id: string): void;
  openBuildMenu(): void;
  /** Builders: who builds what, and getting one more (the 🔨 pill). */
  openBuilders(): void;
  openResearch(): void;
  openSurvivors(): void;
  openLaws(): void;
  /** The Heroes screen; `tab` opens the recruit page (`rec`) or the hero team (`team`). */
  openHeroes(sel?: string | null, tab?: 'rec' | 'team' | 'battle'): void;
  /** The War Camp screen; `heal` scrolls to the wounded. */
  openCamp(focus?: 'heal'): void;
  openBattle(): void;
  openProfile(tab?: ProfileTab): void;
  openMap(): void;
  openMail(id?: string | null): void;
  /** A frontier chapter's scene (read, and choose once found). */
  openScene(ch: number): void;
  openFishing(): void;
  /** The ALLIANCE screen (button, L key); `boss` opens the Ice Wyrm tab. */
  openAlliance(tab?: 'boss'): void;
  /** The Events calendar (Frost Colossus, Blizzard). */
  openEvents(): void;
  /** Rankings (profile RANKINGS button, K key). */
  openRank(): void;
  /** The shop (SHOP button, the + next to the gems). */
  openShop(tab?: ShopTab, focus?: ShopFocus): void;
  openVip(): void;
  openFirstBuy(): void;
  /** The offer on screen (its timer chip). */
  openOffer(): void;
  openPass(): void;
  /** The DAILY screen: tasks, weekly chests, the 7-day sign-in (M9). */
  openDaily(tab?: DailyTab): void;
  openHall(): void;
  openFest(): void;
  openWheel(): void;
  /** Battle replay; `after` runs on CONTINUE (default: close). */
  playReplay(rep: Replay, after?: () => void): void;
  /** A HUD icon sprite (replay troop icons). */
  icon(id: string): SpriteDef | undefined;
  /** Paint icon/portrait canvases inside an element updated after `modal.open`. */
  fillIcons(el: ParentNode): void;
  /** Feature that ships in a later milestone. */
  comingSoon(feature: string): void;
  sfx(name: SfxName): void;
}
