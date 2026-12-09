/**
 * DOM HUD controller (prototype updHUD, renderTrow, toast, banner, fly icons, start screen and
 * button wiring). Reads the simulation every frame; player actions go through `sim/actions`.
 *
 * M1 covers the city, M3 heroes, War Camp, Battle and the Chief profile, M4 the world map, mail,
 * the frontier story and ice fishing, M5 the alliance, rallies, the Frost Colossus and a small
 * Events calendar, M6 PvP, M7 the shop, VIP, the First Top-Up Gift, offers, the Frost Pass and the
 * live events (their badges come from `city.live`). The daily gift button keeps the prototype
 * layout and opens a "coming in a later update" sheet.
 */
import { CITY, TUTORIAL_QUESTS, dataText, t, type AnalyticsEventName } from '@thawline/content';
import {
  clamp,
  lerp,
  teamOf,
  type ColossusFinish,
  type GameEvent,
  type PvpEvent,
  type Replay,
  type SignInProvider,
} from '@thawline/shared';
import { Snd } from '../core/audio';
import {
  chiefPortrait,
  fillIcons,
  heroPortrait,
  setPortraitMotion,
  type IconAtlas,
  type SpriteAtlasSPR,
} from '../render/painters';
import { bLvlMax, maxBuilders, remainMs, useSkill, type SkillId } from '../sim/actions';
import { skillHints, skillInfo, type SkillCtx } from './skill-model';
import { browserStore } from '../net/storage';
import type { City } from '../sim/city';
import { COLPOS, type ColossusEnd } from '../sim/colossus';
import type { BannerKind, ToastKind } from '../sim/presenter';
import { skipQuest } from '../sim/quests-extra';
import type { OfflineReport } from '../sim/save';
import type { Building, Reward } from '../sim/types';
import type { AllianceEvent, AlliancePort } from '../net/alliance-port';
import type { AnalyticsProps } from '../net/analytics';
import type { ArmyPort } from '../net/army-port';
import type { AccountPort } from '../net/account-port';
import type { QualityProfile } from '../render/quality';
import type { PushService } from '../net/push';
import type { PvpPort } from '../net/pvp-port';
import type { ShopPort } from '../net/shop-port';
import type { WorldPort } from '../net/world-port';
import type { SpriteDef } from '../render/ctx';
import { setHeroLookSource } from '../render/painters/hero-looks';
import type { MapView } from '../render/map/view';
import { allyDotOn } from './alliance-model';
import { bossDotOn } from './boss-model';
import { batDotOn, heroDotOn } from './army-model';
import { FlyLayer } from './fly';
import { esc, fmtDec, fmtInt, fmtN, fmtT, icI, rewardHtml } from './format';
import { Modal } from './modal';
import {
  buildingActNow,
  contextBuilding,
  dayPhaseKey,
  guideTarget,
  power,
  questView,
  temperature,
  timerChips,
  topAxis,
  topChipsWidth,
  topMode,
  type Locate,
  type Point,
} from './model';
import {
  openBuilding,
  openBuildMenu,
  openLaws,
  openResearch,
  openSurvivors,
  runBuildingAct,
} from './screens/city';
import { openBuilders } from './screens/builders';
import { canBuyBuilder, freeBuilders, wantBuilder } from './builders-model';
import { openLogin, startGate } from './screens/account';
import { openAlliance } from './screens/alliance';
import { openBattle } from './screens/battle';
import { openCamp } from './screens/camp';
import { openHeroes } from './screens/heroes';
import type { ScreenHost } from './screens/host';
import { openEvents, showColossusResult } from './screens/events';
import { openFest, openHall, openWheel } from './screens/live';
import { goDailyTask, hintOf, openDaily, type DailyTab } from './screens/daily';
import { taskViews, type TaskView } from './daily-model';
import {
  dailySpot,
  nextBuild,
  questButton,
  questGo,
  type GuideAct,
  type NextBuild,
  type Screen,
} from './guide-model';
import { buildingTier } from '../sim/tier';
import { openPass } from './screens/pass';
import { openFirstBuy, openOffer, openShop, openVip, type ShopFocus, type ShopTab } from './screens/shop';
import { boostIcon } from './screens/items';
import { runningBoostViews } from './boost-model';
import { liveDots, passTierOf } from './shop-model';
import { openFishing } from './screens/fishing';
import { openMail } from './screens/mail';
import { openRallyJoin } from './screens/march';
import { openProfile, type ProfileTab } from './screens/profile';
import { openRank } from './screens/rank';
import { whoName } from './pvp-model';
import { playReplay } from './screens/replay';
import { announceArtifact, openScene } from './screens/story';
import { showComingSoon, showStormResult, showWelcome, type StormReward } from './screens/results';
import { WorldMap } from './world-map';
import type { ZoomControl } from '../core/input';
import { ZOOM_STEP } from '../core/view-scale';
import { chapterTitle, lootHtml, tk } from './world-model';

export interface HudDeps {
  city: City;
  atlas: { ICON: IconAtlas; SPR: SpriteAtlasSPR };
  drawMinimap(canvas: HTMLCanvasElement): void;
  worldToScreen(x: number, y: number): { x: number; y: number };
  /** Start screen buttons. */
  onBegin(): void;
  onNewGame(): void;
  /** Persist now (after purchases/modals). */
  save(): void;
  version: string;
  /** Army actions (local rules or the server). */
  army: ArmyPort;
  /** The Chief's outfit changed: repaint the Chief in the city. */
  setSkin?(id: string): void;
  /** World map, mail and fishing actions (local rules or the server). */
  world: WorldPort;
  /** Alliance, rallies and the Frost Colossus finish (M5). */
  alliance: AlliancePort;
  /** Scouting, raids, the Peace Shield, rankings and the arena (M6). */
  pvp: PvpPort;
  /** Shop, purchases, offers and the live events (M7). */
  shop: ShopPort;
  /** Push notification switches and the post-tutorial permission prompt (M7). */
  push: PushService;
  /** Account, sign-in, deletion, reports and blocks (M8). */
  account: AccountPort;
  /** Base URL of the legal and support pages (M8; `''` hides the links). */
  legalBase?: string;
  /** The web asks for an account (email + password) before play. */
  requireAccount?: boolean;
  /** The graphics tier in use and the player's choice (M8 settings; default: high). */
  quality?: Pick<QualityProfile, 'tier' | 'pref'>;
  /** Client analytics (M7). */
  track?(name: AnalyticsEventName, props?: AnalyticsProps): void;
  /** The Pixi world map renderer. */
  mapView: MapView;
  /** The world map took over the screen (true) or gave it back to the city (false). */
  onMapToggle?(open: boolean): void;
  /** The town camera zoom behind the + / − buttons. */
  zoom?: ZoomControl;
}

/** Later-milestone features reachable from the HUD, keyed by the i18n feature name. */
type Feature = 'city.feature.daily' | 'city.feature.rank' | 'city.feature.fishing';

const HUD_TICK = 0.08;
const MINI_TICK = 0.25;
/** A skill hint's reason is spelled out until the player has followed it this many times. */
const SKILL_HINT_TEXT_MAX = 3;
const SKILL_HINT_KEY = 'thaw.skHint';
/** The tip that points at the builder pill, shown once (the first time every builder is busy). */
const BUILDER_TIP_KEY = 'thawline.tip.builder';
/** A hint bubble stays at least this long (s), so it does not flicker. */
const SKILL_TIP_HOLD = 1.2;
/** Holding a skill button this long (ms) shows what it does instead of using it. */
const SKILL_HOLD_MS = 420;
const SKILL_BTN: Record<SkillId, string> = { flare: 'skFlare', over: 'skOver', ult: 'skUlt' };
/** Coal used is shown on its pill at most this often (s); smaller uses add up. */
const COAL_FX_SEC = 0.6;
const TROW_TICK = 0.5;
const NARROW = 760;
/** Delays before a report replay / chapter scene opens on its own (lets the toast land first). */
const AUTO_REPLAY_MS = 150;
const AUTO_SCENE_MS = 200;

export class Hud implements ScreenHost {
  readonly city: City;
  readonly modal: Modal;
  readonly fly: FlyLayer;
  readonly army: ArmyPort;
  readonly world: WorldPort;
  readonly alliance: AlliancePort;
  readonly pvp: PvpPort;
  readonly shop: ShopPort;
  readonly push: PushService;
  readonly account: AccountPort;
  readonly legalBase: string;
  readonly quality: Pick<QualityProfile, 'tier' | 'pref'>;
  readonly worldMap: WorldMap;
  private readonly root: HTMLElement;
  private readonly deps: HudDeps;
  private readonly els = new Map<string, HTMLElement>();
  private started = false;
  private locate: Locate | null = null;
  private ctxB: Building | null = null;
  private disp = { w: 0, c: 0, g: 0, m: 0 };
  /** Skills worth pressing now (lit buttons), times each hint was followed, the bubble's state. */
  private skHints: SkillId[] = [];
  private skUses: Partial<Record<SkillId, number>> | null = null;
  private skTipT = 0;
  private skTipKey = '';
  /** The skill whose "what it does" card is up (held or hovered), and a hold that ate the tap. */
  private skInfo: SkillId | null = null;
  private skHeld = false;
  private skHoldTimer: ReturnType<typeof setTimeout> | null = null;
  /** Coal seen last frame (-1 until the game starts), coal used since the last pill effect. */
  private coalSeen = -1;
  private coalUsed = 0;
  private coalFxT = 0;
  private hudT = 0;
  private miniT = 0;
  private trowT = 0;
  private shownHero: string | null = null;
  private shownSkin = '';
  private trowKey = '';
  /** The world map was open at the last top-row fit. */
  private topWm = false;
  private qRewKey = '';
  /** The Frost Pass tier last seen (the "tier reached" toast); -1 before the first sync. */
  private passTier = -1;

  constructor(root: HTMLElement, deps: HudDeps) {
    this.root = root;
    this.deps = deps;
    this.city = deps.city;
    this.army = deps.army;
    this.world = deps.world;
    this.alliance = deps.alliance;
    this.pvp = deps.pvp;
    this.shop = deps.shop;
    this.push = deps.push;
    this.account = deps.account;
    this.legalBase = deps.legalBase ?? '';
    this.quality = deps.quality ?? { tier: 'high', pref: 'high' };
    // hero portraits idle at a lower rate on weak phones
    setPortraitMotion(this.quality.tier === 'low' ? 15 : 30);
    this.modal = new Modal(root, deps.atlas);
    this.modal.onSheet = (open) => Snd.sfx(open ? 'open' : 'close');
    this.fly = new FlyLayer(root, deps.atlas);
    this.worldMap = new WorldMap({
      host: this,
      root,
      surface: root.querySelector<HTMLElement>('#wmC') ?? root,
      view: deps.mapView,
      port: deps.world,
      onToggle: (open) => deps.onMapToggle?.(open),
    });
    const c = this.city;
    this.disp = { w: c.wood, c: c.coal, g: c.gems, m: c.meat };
    this.coalSeen = c.coal;
    this.coalUsed = 0;
    // every hero portrait and battle figure dresses in the outfit the hero wears
    setHeroLookSource(() => this.city.army.heroLook);
    fillIcons(root, deps.atlas);
    this.paintSkin();
    this.addQuestSkip();
    this.wire();
    this.hookCity();
  }

  // ------------------------------------------------------------------ public API

  /** True while a modal/sheet is open: the simulation pauses (prototype `S.paused`). */
  get paused(): boolean {
    return this.modal.isOpen;
  }

  get isStarted(): boolean {
    return this.started;
  }

  /** The world map is on screen (the city is hidden; movement and skills are off). */
  get mapOpen(): boolean {
    return this.worldMap.open;
  }

  /** A fight is playing on the battle screen (its Skip button is up until the result shows). */
  get inBattle(): boolean {
    return this.modal.isOpen && this.modal.$('bSkip') !== null;
  }

  /** A toast (HTML; buttons inside stay clickable). `ms`: how long it stays (default 2.9 s). */
  toast(html: string, kind: ToastKind = '', ms = 2900): void {
    // a refusal or a warning: the "no" sound (its cooldown folds it into a caller's own)
    if (kind === 'bad') Snd.sfx('deny');
    // over an open screen the HUD's toast row is hidden behind it: use a layer on top instead
    const box = this.modal.isOpen ? this.overToasts() : this.$('toasts');
    if (!box) return;
    const d = document.createElement('div');
    d.className = 'glass toast ' + (kind || '');
    d.innerHTML = '<span class="tw">' + html + '</span>';
    box.appendChild(d);
    fillIcons(d, this.deps.atlas);
    while (box.children.length > 4) box.removeChild(box.firstChild!);
    setTimeout(() => {
      d.classList.add('out');
      setTimeout(() => d.remove(), 400);
    }, ms);
  }

  /** The toast row shown above open screens (made on first use). */
  private overToasts(): HTMLElement {
    let box = document.getElementById('mtoasts');
    if (!box) {
      box = document.createElement('div');
      box.id = 'mtoasts';
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    return box;
  }

  banner(title: string, sub: string, kind: BannerKind = ''): void {
    const b = this.$('banner');
    if (!b) return;
    this.$('bnT')!.textContent = title;
    this.$('bnS')!.textContent = sub || '';
    b.className = '';
    void b.offsetWidth;
    b.className = 'show ' + (kind || '');
  }

  flyIcon(type: string, worldX: number, worldY: number, delayMs = 0): void {
    if (!this.started) return;
    const p = this.deps.worldToScreen(worldX, worldY);
    this.fly.fly(type, p.x, p.y, delayMs);
  }

  packFull(): void {
    const pk = this.$('pack');
    if (!pk) return;
    pk.classList.remove('full');
    void pk.offsetWidth;
    pk.classList.add('full');
  }

  /** The coal pill flares and a small "−n" drops from it. */
  private coalBurn(n: number): void {
    const p = this.$('coal')?.parentElement;
    if (!p) return;
    p.classList.remove('burn');
    void p.offsetWidth;
    p.classList.add('burn');
    const s = document.createElement('span');
    s.className = 'res-delta';
    s.textContent = '−' + fmtN(n);
    p.appendChild(s);
    setTimeout(() => s.remove(), 900);
  }

  bump(res: 'wood' | 'coal' | 'meat' | 'gems'): void {
    const p = this.$(res)?.parentElement;
    if (!p) return;
    p.classList.remove('bump');
    void p.offsetWidth;
    p.classList.add('bump');
  }

  /** `allowNewGame`: local play can wipe its save; an online account cannot from here. */
  showStart(hasSave: boolean, allowNewGame = true): void {
    const st = this.$('start');
    if (!st) return;
    st.style.opacity = '1';
    st.classList.remove('hide');
    if (hasSave) {
      this.$('btnBegin')!.textContent = t('hud.start.continue');
      if (allowNewGame) this.$('btnNew')!.classList.remove('hide');
    }
    if (this.deps.requireAccount && this.account.online) this.startGate();
    else this.startSignIn();
  }

  /** The web: CREATE ACCOUNT / LOG IN in place of the play button until the account has a login. */
  private startGate(): void {
    const begin = this.$('btnBegin');
    const box = this.$('startGate');
    if (!begin || !box) return;
    begin.classList.add('hide');
    box.classList.remove('hide');
    startGate(this, box, () => begin.classList.remove('hide'));
  }

  /**
   * "Already have a city? LOG IN · Sign in with Apple / Google" (M8): opens an account made on
   * another device here (online only).
   */
  private startSignIn(): void {
    const box = this.$('startSignIn');
    const btns = this.$('startSignBtns');
    if (!box || !btns || !this.account.online) return;
    const ps = this.account.providers;
    btns.innerHTML =
      `<button class="btn ghost sm sign-email" id="startLogin">${esc(t('account.email.login'))}</button>` +
      ps
        .map(
          (p) =>
            `<button class="btn ghost sm sign-${p}" data-signin="${p}">${esc(t('account.signInWith', { provider: t(`account.provider.${p}`) }))}</button>`,
        )
        .join('');
    box.classList.remove('hide');
    const login = this.$('startLogin');
    if (login) login.onclick = () => openLogin(this, 'start');
    for (const b of Array.from(btns.querySelectorAll<HTMLButtonElement>('[data-signin]')))
      b.onclick = () => {
        b.disabled = true;
        void this.account.signIn(b.dataset.signin as SignInProvider).then((moved) => {
          if (!moved) b.disabled = false;
        });
      };
  }

  /** Fade out the start screen and reveal the HUD (the Begin button calls this, then onBegin). */
  hideStart(): void {
    const st = this.$('start');
    if (st) {
      st.style.transition = 'opacity .6s';
      st.style.opacity = '0';
      setTimeout(() => st.classList.add('hide'), 600);
    }
    const hud = this.$('hud')!;
    hud.classList.remove('hide');
    hud.classList.add('intro');
    setTimeout(() => hud.classList.remove('intro'), 1700);
    this.started = true;
    this.fly.enabled = true;
    const c = this.city;
    this.disp = { w: c.wood, c: c.coal, g: c.gems, m: c.meat };
    this.coalSeen = c.coal;
    this.coalUsed = 0;
    this.hudT = 0;
    this.miniT = 0;
    this.trowT = 0;
    // the admins' message of the day, once per start
    void this.shop.loadConfig().then((cfg) => {
      if (cfg.motd) this.toast(`<b>${esc(t('live.motd'))}</b> · ${esc(cfg.motd)}`, 'ember', 6000);
    });
  }

  showWelcome(report: OfflineReport, done?: () => void): void {
    showWelcome(this, report, done);
  }

  showStormResult(r: StormReward, kills: number): void {
    showStormResult(this, r, kills);
  }

  guideTarget(): Point | null {
    return guideTarget(this.city, this.locate);
  }

  // ------------------------------------------------------------------ ScreenHost

  save(): void {
    this.deps.save();
  }

  sfx(name: Parameters<typeof Snd.sfx>[0]): void {
    Snd.sfx(name);
  }

  locateAt(x: number, y: number, sec: number): void {
    this.locate = { x, y, until: this.city.time + sec };
  }

  openBuilding(id: string): void {
    openBuilding(this, id);
  }
  openBuildMenu(): void {
    if (this.started) openBuildMenu(this);
  }
  openBuilders(): void {
    if (this.started) openBuilders(this);
  }
  openResearch(): void {
    openResearch(this);
  }
  openSurvivors(): void {
    if (this.started) openSurvivors(this);
  }
  openLaws(): void {
    if (this.started) openLaws(this);
  }
  openHeroes(sel?: string | null, tab?: 'rec' | 'team' | 'battle'): void {
    if (this.started) openHeroes(this, sel, tab);
  }
  openCamp(focus?: 'heal'): void {
    if (this.started) openCamp(this, focus);
  }
  openBattle(): void {
    if (this.started) openBattle(this);
  }
  openProfile(tab?: ProfileTab): void {
    if (this.started) openProfile(this, tab);
  }
  fillIcons(el: ParentNode): void {
    fillIcons(el, this.deps.atlas);
  }
  comingSoon(feature: string): void {
    if (this.started) showComingSoon(this, feature);
  }
  openMap(): void {
    if (!this.started) return;
    this.closeModal();
    if (!this.worldMap.open) this.worldMap.show();
  }
  closeMap(): void {
    this.worldMap.hide();
  }
  /** M key / WORLD button. */
  toggleMap(): void {
    if (!this.started) return;
    if (this.worldMap.open) this.worldMap.hide();
    else this.openMap();
  }
  openMail(id?: string | null): void {
    if (this.started) openMail(this, id);
  }
  openScene(ch: number): void {
    if (this.started) openScene(this, ch);
  }
  openFishing(): void {
    if (this.started) openFishing(this);
  }
  openAlliance(tab?: 'boss'): void {
    if (!this.started) return;
    if (this.worldMap.open) this.worldMap.select(null);
    openAlliance(this, tab);
  }
  openEvents(): void {
    if (this.started) openEvents(this);
  }
  openRank(): void {
    if (this.started) openRank(this);
  }
  openShop(tab?: ShopTab, focus?: ShopFocus): void {
    if (this.started) openShop(this, tab, focus);
  }
  openVip(): void {
    if (this.started) openVip(this);
  }
  openFirstBuy(): void {
    if (this.started) openFirstBuy(this);
  }
  openOffer(): void {
    if (this.started) openOffer(this);
  }
  openPass(): void {
    if (this.started) openPass(this);
  }
  openDaily(tab?: DailyTab): void {
    if (this.started) openDaily(this, tab);
  }
  openHall(): void {
    if (this.started) openHall(this);
  }
  openFest(): void {
    if (this.started) openFest(this);
  }
  openWheel(): void {
    if (this.started) openWheel(this);
  }
  track(name: AnalyticsEventName, props?: AnalyticsProps): void {
    this.deps.track?.(name, props);
  }

  /** Raid reports already announced by a banner (their replay does not open on its own). */
  private readonly defReports = new Set<string>();
  /** Raids on my city already announced (a push and the sync after it carry the same raid). */
  private readonly raidsSeen = new Set<string>();

  /**
   * A PvP event (online pushes, local NPC raids): the raid warning (prototype `updRaids` banner and
   * toast), a raid called off, scouts at my gates. Each raid is announced once.
   */
  onPvpEvent(e: PvpEvent): void {
    if (!this.started) return;
    if (e.type === 'raid.incoming') {
      const r = e.raid;
      if (this.raidsSeen.has(r.id)) return;
      this.raidsSeen.add(r.id);
      const who = whoName(r.from);
      this.banner(
        t('pvp.banner.incoming'),
        t('pvp.banner.incomingSub', { who, t: fmtT((r.ta - this.city.now()) / 1000) }),
        'ice',
      );
      this.toast(esc(t('pvp.toast.incoming')), 'bad');
      this.sfx('hurt');
    } else if (e.type === 'raid.cancelled') this.toast(esc(t('pvp.toast.cancelled')), 'good');
    else this.toast(esc(t('pvp.toast.scoutedBy', { who: whoName(e.by) })), 'bad');
  }

  /** A raid on my city was resolved (prototype `resolveRaid` banner); the report is in Mail. */
  onRaidDefended(e: Extract<GameEvent, { type: 'raid.defended' }>): void {
    if (!this.started) return;
    this.defReports.add(`${e.id}:d`);
    if (e.raided) {
      this.banner(t('pvp.banner.raided'), t('pvp.banner.raidedSub'), 'ice');
      this.sfx('defeat');
    } else {
      this.banner(t('pvp.banner.held'), t('pvp.banner.heldSub'), '');
      this.sfx('victory');
    }
    this.worldMap.onEvents([e]);
  }

  /**
   * A Frost Colossus fight ended: score it (server or local rules, which grant the reward) and show
   * the result card once the Colossus has shattered (prototype: 600 ms).
   */
  colossusEnded(e: ColossusEnd): void {
    const t0 = Date.now();
    void this.alliance.finishColossus(e).then((r: ColossusFinish | null) => {
      this.save();
      setTimeout(() => showColossusResult(this, e, r), Math.max(0, 600 - (Date.now() - t0)));
    });
  }

  /** Alliance events pushed by the server (already de-duplicated): toasts with a JOIN for rallies. */
  onAllianceEvent(e: AllianceEvent): void {
    if (!this.started) return;
    const c = this.city;
    if (e.type === 'alliance.help') {
      const name = esc(e.from);
      this.toast(
        e.n > 1 ? t('ally.toast.helpedN', { name, n: e.n }) : t('ally.toast.helped', { name }),
        'good',
      );
    } else if (e.type === 'alliance.gift') {
      this.toast(esc(e.n > 1 ? t('ally.toast.gifts', { n: e.n }) : t('ally.toast.gift')), 'ember');
    } else if (e.type === 'rally.updated') {
      const r = e.rally;
      const mine = c.world.marches.some((m) => m.rid === r.id);
      if (r.status === 'gather' && r.leaderId !== this.alliance.myId && !mine && r.members.length <= 1) {
        const join = `<button class="btn ember sm" data-trj="${esc(r.id)}">${esc(t('ally.chat.join'))}</button>`;
        this.toast(t('ally.toast.rally', { name: esc(r.leaderName), lv: r.titanLv }) + join, 'ember', 8000);
      } else if (r.status === 'cancelled' && mine && r.leaderId !== this.alliance.myId)
        this.toast(esc(t('rally.cancelledToast')), 'bad');
    }
  }
  playReplay(rep: Replay, after?: () => void): void {
    playReplay(this, rep, after);
  }
  icon(id: string): SpriteDef | undefined {
    return (this.deps.atlas.ICON as Record<string, SpriteDef | undefined>)[id];
  }

  /**
   * World events (marches, reports, chapters, mail) from the local settle or the server, already
   * de-duplicated by the game: toasts, the report replay and the chapter scene (prototype
   * `wmEvents`).
   */
  onWorldEvents(events: readonly GameEvent[]): void {
    if (!this.started) return;
    for (const e of events) {
      if (e.type === 'march.updated') {
        if (e.st === 'back' && e.why && e.why !== 'recalled') {
          const key = 'march.why.' + e.why;
          const msg = tk(key);
          this.toast(esc(msg === key ? t('march.why.gone') : msg), 'bad');
        }
      } else if (e.type === 'march.done') {
        const loot = e.res ? lootHtml(e.res) : '';
        this.toast(loot ? t('march.back', { loot }) : esc(t('march.backEmpty')), 'good');
        announceArtifact(this, e.art);
      } else if (e.type === 'report.new') {
        // a raid on my city: its banner already told the story; the replay waits in Mail
        if (this.defReports.has(e.id)) continue;
        if (this.worldMap.open && !this.modal.isOpen) {
          const rep = e.replay;
          setTimeout(() => {
            if (!this.modal.isOpen) this.playReplay(rep);
          }, AUTO_REPLAY_MS);
        } else this.toast(esc(t(e.win ? 'march.victory' : 'march.defeat')), e.win ? 'good' : 'bad');
      } else if (e.type === 'story.found') {
        if (this.worldMap.open && !this.modal.isOpen) {
          const ch = e.ch;
          setTimeout(() => {
            if (!this.modal.isOpen) this.openScene(ch);
          }, AUTO_SCENE_MS);
        } else this.toast(esc(t('march.found', { ch: chapterTitle(e.ch) })), 'ember');
      }
    }
    this.worldMap.onEvents(events);
  }

  /** E key / context button: open the building the Chief stands next to. */
  openContext(): void {
    if (this.ctxB) this.openBuilding(this.ctxB.id);
  }

  /** The near building's own action (RECRUIT at the army buildings, HEAL, HEROES…): button or R. */
  contextAct(): void {
    const a = this.ctxB && buildingActNow(this.ctxB);
    if (!a) return;
    this.sfx('ui');
    runBuildingAct(this, a);
  }

  closeModal(): void {
    if (this.modal.isOpen) this.modal.close();
  }

  /** Skills from buttons or hotkeys (ignored while paused, on the map or before start). */
  skill(k: SkillId): void {
    if (!this.started || this.paused || this.mapOpen) return;
    const hinted = this.skHints.includes(k);
    if (!useSkill(this.city, k) || !hinted) return;
    const uses = this.skillUses();
    uses[k] = (uses[k] ?? 0) + 1;
    browserStore.set(SKILL_HINT_KEY, JSON.stringify(uses));
  }

  private skillUses(): Partial<Record<SkillId, number>> {
    if (this.skUses) return this.skUses;
    let u: Partial<Record<SkillId, number>> = {};
    try {
      const raw = JSON.parse(browserStore.get(SKILL_HINT_KEY) ?? '{}') as unknown;
      if (raw && typeof raw === 'object') u = raw as Partial<Record<SkillId, number>>;
    } catch {
      /* start counting again */
    }
    this.skUses = u;
    return u;
  }

  /** The moment for the skill hints. */
  private skillCtx(storm: boolean): SkillCtx {
    const c = this.city;
    const P = c.P;
    const reach = CITY.skills.flare.radius;
    let near = 0;
    let around = 0;
    for (const e of c.enemies) {
      if (e.dead) continue;
      const d2 = (e.x - P.x) ** 2 + (e.y - P.y) ** 2;
      if (d2 < reach * reach) near++;
      if (d2 < 300 * 300) around++;
    }
    const col = c.col.actor;
    const colD2 = col ? (col.x - P.x) ** 2 + (col.y - P.y) ** 2 : Infinity;
    if (colD2 < (reach + 80) ** 2) near++;
    const up = P.down <= 0;
    return {
      ready: {
        flare: up && c.cds.flare <= 0,
        over: up && c.cds.over <= 0,
        ult: up && c.cds.ult <= 0 && !!c.hero,
      },
      hero: c.hero,
      near,
      around,
      colossus: colD2 < 420 * 420,
      storm,
      stormIn: storm ? 0 : c.bliz.t,
      overdrive: c.overdrive > 0,
      coal: c.coal,
      fuel: c.fuel,
      fuelMax: c.fuelMax(),
      hp: P.maxhp > 0 ? P.hp / P.maxhp : 1,
      sick: c.workers.filter((w) => w.sick).length,
      building: Object.values(c.B).some((b) => !!b.build) || !!c.resQ,
    };
  }

  /** The bubble over the skills: the card of a held skill, else the most urgent hint. */
  private skillTip(hints: readonly { id: SkillId; why: string }[], dt: number): void {
    const el = this.$('skTip');
    if (!el) return;
    if (this.skInfo) return;
    const uses = this.skillUses();
    const h = hints.find((x) => (uses[x.id] ?? 0) < SKILL_HINT_TEXT_MAX);
    if (h) {
      this.skTipT = SKILL_TIP_HOLD;
      const first = Object.values(uses).every((n) => !n);
      const html = `<b>${esc(h.why)}</b>` + (first ? `<small>${esc(t('hud.skill.info.hold'))}</small>` : '');
      this.placeTip(h.id, html);
      return;
    }
    this.skTipT -= dt;
    if (this.skTipT <= 0 && this.skTipKey) {
      this.skTipKey = '';
      el.classList.add('hide');
    }
  }

  /** Show the bubble with this markup, its arrow over that skill's button. */
  private placeTip(k: SkillId, html: string): void {
    const el = this.$('skTip');
    const btn = this.$(SKILL_BTN[k]);
    const row = el?.parentElement;
    if (!el || !btn || !row) return;
    const key = k + html;
    if (key !== this.skTipKey) {
      this.skTipKey = key;
      el.innerHTML = html;
    }
    el.style.setProperty(
      '--ar',
      `${Math.round(row.offsetWidth - btn.offsetLeft - btn.offsetWidth / 2 - 7)}px`,
    );
    el.classList.toggle('info', !!this.skInfo);
    el.classList.remove('hide');
  }

  /** Hold (touch) or hover (mouse) a skill: what it does and when to use it. */
  private showSkillInfo(k: SkillId): void {
    const c = this.city;
    this.skInfo = k;
    const v = skillInfo(k, c.hero, c.cdMax[k]);
    this.placeTip(
      k,
      `<b>${esc(v.title)}</b><p>${esc(v.what)}</p>` +
        (v.when ? `<p class="sk-when"><i>${esc(t('hud.skill.whenLabel'))}</i> ${esc(v.when)}</p>` : ''),
    );
  }

  private hideSkillInfo(): void {
    if (this.skHoldTimer) clearTimeout(this.skHoldTimer);
    this.skHoldTimer = null;
    if (!this.skInfo) return;
    this.skInfo = null;
    this.skTipKey = '';
    this.skTipT = 0;
    this.$('skTip')?.classList.add('hide');
  }

  private wireSkill(k: SkillId): void {
    const el = this.$(SKILL_BTN[k]);
    if (!el) return;
    el.onclick = () => {
      // a hold showed the card: that press was not a tap
      if (this.skHeld) {
        this.skHeld = false;
        return;
      }
      this.skill(k);
    };
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (this.skHoldTimer) clearTimeout(this.skHoldTimer);
      this.skHoldTimer = setTimeout(() => this.showSkillInfo(k), 350);
    });
    el.addEventListener('pointerleave', () => this.hideSkillInfo());
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      this.skHeld = false;
      if (this.skHoldTimer) clearTimeout(this.skHoldTimer);
      this.skHoldTimer = setTimeout(() => {
        this.skHeld = true;
        this.showSkillInfo(k);
      }, SKILL_HOLD_MS);
    });
    for (const ev of ['pointerup', 'pointercancel'] as const)
      el.addEventListener(ev, (e) => {
        if (e.pointerType !== 'mouse') this.hideSkillInfo();
      });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** + / − on the town: step the camera zoom (pinch, wheel and keys go through Input). */
  stepZoom(f: number): void {
    const z = this.deps.zoom;
    if (!z) return;
    z.setZoom(z.zoom * f);
    Snd.sfx('ui');
    this.paintZoom();
  }

  /** Grey out + at the closest zoom and − at the farthest. */
  private paintZoom(): void {
    const z = this.deps.zoom;
    this.toggle('zoomc', 'hide', !z);
    if (!z) return;
    const r = z.range;
    this.toggle('zIn', 'off', z.zoom >= r.max - 1e-3);
    this.toggle('zOut', 'off', z.zoom <= r.min + 1e-3);
  }

  toggleSound(): void {
    Snd.setMuted(!Snd.muted);
    const b = this.$('btnSound');
    if (b) b.style.opacity = Snd.muted ? '0.45' : '1';
  }

  feature(key: Feature): void {
    this.comingSoon(t(key));
  }

  // ------------------------------------------------------------------ per frame

  update(dt: number): void {
    if (!this.started) return;
    const c = this.city;
    const d = this.disp;
    const k = Math.min(1, dt * 9);
    for (const [key, v] of [
      ['w', c.wood],
      ['c', c.coal],
      ['g', c.gems],
      ['m', c.meat],
    ] as const) {
      d[key] = lerp(d[key], v, k);
      if (Math.abs(d[key] - v) < 0.6) d[key] = v;
    }
    // coal burning: the furnace refills from it, buildings and troops spend it
    if (this.coalSeen >= 0 && c.coal < this.coalSeen) this.coalUsed += this.coalSeen - c.coal;
    this.coalSeen = c.coal;
    this.coalFxT -= dt;
    if (this.coalUsed >= 1 && this.coalFxT <= 0) {
      this.coalFxT = COAL_FX_SEC;
      const n = Math.floor(this.coalUsed);
      this.coalUsed -= n;
      this.coalBurn(n);
    }
    this.miniT -= dt;
    if (this.miniT <= 0) {
      this.miniT = MINI_TICK;
      const mc = this.$('miniC');
      if (mc instanceof HTMLCanvasElement) this.deps.drawMinimap(mc);
    }
    this.hudT -= dt;
    // real time, not a count of renders: one render a frame on a slow device would stretch it
    this.trowT -= dt;
    if (this.hudT > 0) return;
    this.hudT = HUD_TICK;
    this.render();
    // the world map opening or closing changes the top layout at once
    const wm = this.$('hud')?.classList.contains('wm') ?? false;
    if (this.trowT <= 0 || wm !== this.topWm) {
      this.trowT = TROW_TICK;
      this.topWm = wm;
      this.renderTrow();
      this.fitTop();
    }
  }

  /**
   * Keep the storm pill and the timer chips clear of the corner panels on wide screens: centred on
   * the top row when it has room, else with the pill rates hidden, else under the resource pills.
   * Phones and the world map keep their CSS layout.
   */
  private fitTop(): void {
    const hud = this.$('hud');
    const tc = this.$('tc');
    const storm = this.$('storm');
    const tl = this.root.querySelector<HTMLElement>('.tl');
    const tr = this.root.querySelector<HTMLElement>('.tr');
    const rail = this.root.querySelector<HTMLElement>('.rcol');
    if (!hud || !tc || !storm || !tl || !tr) return;
    hud.classList.remove('tight');
    const w = window.innerWidth;
    const pr = tr.getBoundingClientRect();
    if (w < NARROW || hud.classList.contains('wm') || !pr.width) {
      tc.style.left = tc.style.top = tc.style.maxWidth = tc.style.width = '';
      return;
    }
    let rates = 0;
    for (const s of tr.querySelectorAll('small')) {
      const sw = s.getBoundingClientRect().width;
      if (sw) rates += sw + 6; // + the pill's flex gap
    }
    const left = tl.getBoundingClientRect().right;
    const rr = rail?.getBoundingClientRect();
    const railL = rr?.width ? rr.left : w;
    const sw = storm.getBoundingClientRect().width;
    const mode = topMode({ w, left, pills: pr.left, compactPills: pr.left + rates, storm: sw });
    hud.classList.toggle('tight', mode === 'compact');
    const axis = mode === 'drop' ? topAxis(w, left, railL, sw) : w / 2;
    tc.style.left = mode === 'drop' ? `${Math.round(axis)}px` : '';
    tc.style.top = mode === 'drop' ? `${Math.round(pr.bottom + 8)}px` : '';
    // as wide as the chips need up to the free band (not just to the screen's right half)
    tc.style.width = 'max-content';
    tc.style.maxWidth = `${Math.floor(topChipsWidth(axis, left, railL))}px`;
  }

  private render(): void {
    const c = this.city;
    const d = this.disp;
    const narrow = window.innerWidth < NARROW;
    this.text('wood', fmtN(d.w));
    this.text('coal', fmtN(d.c));
    this.text('meat', fmtN(d.m));
    this.text('gems', fmtN(d.g));
    const r = c.rates;
    const rate = (v: number) => (v > 0 ? t('city.hud.rate', { n: Math.round(v * 60) }) : '');
    this.text('wRate', rate(r.w));
    this.text('cRate', rate(r.c));
    this.text('mRate', rate(r.m));
    this.toggle('meatPill', 'hungry', c.meat <= 0 && c.workers.length > 0);
    const cap = c.survCap();
    const n = c.workers.length;
    this.text('surv', `${Math.min(n, cap)}/${cap}${n > cap ? ` (+${n - cap})` : ''}`);
    this.text('power', fmtInt(power(c)));
    this.paintZoom();
    this.text('fLv', String(c.furnace.lvl));
    this.text('fLv2', String(c.furnace.lvl));
    this.text('btnVip', t('hud.chief.vip', { lvl: c.vipLv() }));
    this.paintBoosts();
    const storm = c.bliz.state === 'storm';
    const temp = temperature(c);
    this.text('tempV', `${temp > 0 ? '+' : ''}${temp}°C`);
    this.toggle('tempLine', 'cold', temp < 0);

    // quest panel
    const q = questView(c);
    this.text('qNum', q.num);
    this.text('qText', q.text);
    this.width('qBar', q.pct);
    this.text('qProg', q.prog);
    this.text('qHint', q.hint);
    const rh = q.reward ? rewardHtml(q.reward) : '';
    const qr = this.$('qRew');
    if (qr && this.qRewKey !== rh) {
      qr.innerHTML = rh;
      this.qRewKey = rh;
      fillIcons(qr, this.deps.atlas);
    }
    this.$('qSkip')?.classList.toggle('hide', !q.skippable);
    this.paintTasks(c);
    this.paintBuilders(c);

    // valley
    const pct = c.pct();
    this.text('vPct', fmtDec(pct, 1) + '%');
    this.width('vBar', pct);
    this.text('vSurv', t('hud.valley.frozen', { n: c.ices.filter((o) => !o.done).length }));
    this.text('vDeep', t('hud.valley.deep', { n: c.deeps.filter((z) => !z.done).length }));
    this.text('miniLbl', t('city.mini.label', { n: Math.floor(pct) }));
    const fm = c.fuelMax();
    this.text('fuelT', `${c.fuel} / ${fm}`);
    this.width('fuelBar', (c.fuel / fm) * 100);
    this.toggle('fuelBarW', 'low', c.fuel < fm * 0.25);
    const f = c.furnace;
    this.$('fHpW')?.classList.toggle('hide', !(storm || (f.hp ?? 0) < (f.maxhp ?? 0) - 1));
    this.width('fHp', ((f.hp ?? 0) / (f.maxhp ?? 1)) * 100);
    const hope = Math.round(c.hope);
    this.text('hopeV', String(hope));
    this.$('hopeV')?.parentElement?.classList.toggle('low', c.hope < 30);
    const sick = c.workers.filter((w) => w.sick).length;
    this.text(
      'vWork',
      t('hud.valley.workers', { n: Math.min(n, cap) - sick }) +
        (c.meat <= 0 && n ? t('city.hud.hungry') : ''),
    );
    this.text('vSick', sick ? t('city.hud.sick', { n: sick }) : '');

    // storm pill
    const z = c.bliz;
    this.toggle('storm', 'warn', z.state === 'calm' && z.t <= 20);
    this.toggle('storm', 'active', storm);
    if (storm) {
      const beasts = c.enemies.filter((e) => e.raid && !e.dead).length + z.queue.length;
      this.text('stLbl', t(narrow ? 'hud.storm.liveNarrow' : 'hud.storm.live', { n: beasts }));
      this.text('stT', fmtT(Math.max(0, z.t)));
    } else {
      this.text('stLbl', t(narrow ? 'hud.storm.inNarrow' : 'hud.storm.in'));
      this.text('stT', fmtT(z.t));
    }
    this.text('dayPhase', t(dayPhaseKey(c.day)));

    // pack & player
    const wood = c.carry.filter((i) => i === 'wood').length;
    this.text('pWood', String(wood));
    this.text('pCoal', String(c.carry.length - wood));
    this.text('pCap', `${c.carry.length} / ${c.cap}`);
    const warm = c.isWarm(c.P.x, c.P.y);
    this.text(
      'zoneState',
      t(c.carry.length >= c.cap ? 'hud.zone.full' : warm ? 'hud.zone.warm' : 'hud.zone.freezing'),
    );
    this.toggle('zoneState', 'cold', !warm);
    this.width('pHp', (c.P.hp / c.P.maxhp) * 100);
    this.toggle('php', 'low', c.P.hp < c.P.maxhp * 0.35);
    // a phone hides the bar while the Chief is unhurt (CSS)
    this.toggle('php', 'full', c.P.hp >= c.P.maxhp);

    // skills: light up the ones worth pressing now and say why
    const hints = skillHints(this.skillCtx(storm));
    this.skHints = hints.map((h) => h.id);
    this.skillTip(hints, HUD_TICK);
    for (const [id, key] of [
      ['skFlare', 'flare'],
      ['skOver', 'over'],
      ['skUlt', 'ult'],
    ] as const) {
      const el = this.$(id);
      if (!el) continue;
      const p = clamp(c.cds[key] / c.cdMax[key], 0, 1);
      el.querySelector<HTMLElement>('.cd')?.style.setProperty('--p', String(p));
      el.classList.toggle('ready', this.skHints.includes(key));
    }
    if (c.hero !== this.shownHero) {
      this.shownHero = c.hero;
      const uc = this.$('ultC');
      if (c.hero && uc instanceof HTMLCanvasElement) heroPortrait(uc, c.hero);
      this.toggle('skUlt', 'locked', !c.hero);
      this.text('ultLbl', (c.hero && dataText.heroUlt(c.hero)) || t('hud.skill.hero'));
    }

    // notification dots (M7: the pass, live events and the First Top-Up Gift from `city.live`;
    // M9: the sign-in, tasks and chests on DAILY, achievement tiers on the Chief's portrait)
    this.shop.tick();
    const dots = liveDots(c.live, this.shop.config);
    const prog = this.shop.progressDots();
    this.$('giftDot')?.classList.toggle('hide', prog.daily <= 0);
    this.$('profDot')?.classList.toggle('hide', prog.ach <= 0);
    this.$('passDot')?.classList.toggle('hide', !dots.pass);
    this.$('shopDot')?.classList.toggle('hide', !dots.shop);
    // the Ice Wyrm (weekly alliance boss): attacks left today light ALLIANCE and EVENTS
    const bossDot = bossDotOn(this.alliance.boss(), teamOf(c.army).length > 0, c.now());
    this.$('evDot')?.classList.toggle('hide', !c.col.actor && !dots.events && !bossDot);
    this.toggle('btnFirst', 'hide', dots.first === 'hide');
    this.toggle('btnFirst', 'ready', dots.first === 'ready');
    const tier = passTierOf(c.live.passXp);
    if (this.passTier >= 0 && tier > this.passTier) {
      this.toast(t('pass.tierUp', { n: tier }), 'ember');
      this.sfx('upgrade');
    }
    this.passTier = tier;
    this.$('allyDot')?.classList.toggle('hide', !allyDotOn(c.ally) && !bossDot);
    this.alliance.tick();
    this.$('mailDot')?.classList.toggle('hide', c.mailUnread <= 0);
    const marching = c.world.marches.length;
    const raids = c.pvp.incoming.length;
    const wb = this.$('wbadge');
    if (wb) {
      // a raid on its way turns the badge red (prototype: the WORLD dot lights up)
      wb.classList.toggle('hide', marching <= 0 && raids <= 0);
      wb.classList.toggle('raid', raids > 0);
      const s = raids > 0 ? '⚠' : String(marching);
      if (wb.textContent !== s) wb.textContent = s;
    }
    if (raids > 0) this.$('worldDot')?.classList.remove('hide');
    // a raid only the sync told about (socket down, a reload): announce it too
    for (const r of c.pvp.incoming)
      if (!this.raidsSeen.has(r.id)) this.onPvpEvent({ type: 'raid.incoming', raid: r });
    const A = c.army;
    this.$('heroDot')?.classList.toggle('hide', !heroDotOn(A, c.tomes, c.gems));
    this.$('batDot')?.classList.toggle('hide', !batDotOn(A, c.now(), c.pacing.afkMaxHours));
    if (A.skin !== this.shownSkin) this.paintSkin();
    for (const [b, dot] of [
      ['btnGift', 'giftDot'],
      ['btnPass', 'passDot'],
      ['btnHeroes', 'heroDot'],
      ['btnBattle', 'batDot'],
      ['btnAlly', 'allyDot'],
      ['btnEvents', 'evDot'],
      ['btnShop', 'shopDot'],
    ] as const)
      this.toggle(b, 'notify', !(this.$(dot)?.classList.contains('hide') ?? true));

    // context button
    this.ctxB = contextBuilding(c);
    const cb = this.$('ctxBtn');
    if (cb) {
      const b = this.ctxB;
      if (b && c.P.down <= 0) {
        cb.classList.remove('hide');
        const label = b.build
          ? `${b.name} · ${fmtT(remainMs(c, b.build) / 1000)}`
          : `${b.name} · ${t('city.lv', { lvl: b.lvl })} ${b.lvl < bLvlMax(c, b) ? '⬆' : ''}`;
        this.text('ctxTxt', label);
      } else cb.classList.add('hide');
    }
    const ab = this.$('ctxAct');
    if (ab) {
      const b = this.ctxB;
      const a = b && c.P.down <= 0 ? buildingActNow(b) : null;
      ab.classList.toggle('hide', !a);
      if (a) {
        ab.dataset.act = a;
        this.text('ctxActTxt', t(`hud.ctx.${a}`));
      }
    }
    // the row takes no room (no gap above the health bar) while both are hidden
    this.$('ctxRow')?.classList.toggle(
      'hide',
      !!cb?.classList.contains('hide') && !!ab?.classList.contains('hide'),
    );
  }

  private renderTrow(): void {
    const tr = this.$('trow');
    if (!tr) return;
    const list = timerChips(this.city, window.innerWidth < NARROW ? 2 : 4, this.shop.offer());
    const key = list.map((o) => o.key).join('|');
    if (this.trowKey !== key) {
      tr.innerHTML = list
        .map(
          (o) =>
            `<button class="glass tchip ${o.cls}" data-act="${esc(o.key)}">${esc(o.label)} <b>${esc(o.time)}</b></button>`,
        )
        .join('');
      this.trowKey = key;
    } else
      list.forEach((o, i) => {
        const el = tr.children[i]?.querySelector('b');
        if (el && el.textContent !== o.time) el.textContent = o.time;
      });
  }

  // ------------------------------------------------------------------ wiring

  private wire(): void {
    const on = (id: string, fn: () => void) => {
      const el = this.$(id);
      if (el) el.onclick = fn;
    };
    on('btnBegin', () => {
      Snd.init();
      Snd.resume();
      Snd.sfx('ui');
      this.hideStart();
      this.deps.onBegin();
    });
    on('btnNew', () => this.deps.onNewGame());
    on('btnBuild', () => this.openBuildMenu());
    on('bldPill', () => this.openBuilders());
    on('ctxBtn', () => this.openContext());
    on('ctxAct', () => this.contextAct());
    on('btnSound', () => this.toggleSound());
    on('zIn', () => this.stepZoom(ZOOM_STEP));
    on('zOut', () => this.stepZoom(1 / ZOOM_STEP));
    this.paintZoom();
    this.wireSkill('flare');
    this.wireSkill('over');
    this.wireSkill('ult');
    on('btnShop', () => this.openShop());
    on('gemPlus', () => this.openShop('topup', 'gems'));
    on('btnGift', () => this.openDaily());
    on('qGo', () => this.go(this.qAct));
    on('tkB', () => this.go(this.nb?.act ?? null));
    on('tkD', () => this.goDaily());
    on('btnHeroes', () => this.openHeroes());
    on('btnEvents', () => this.openEvents());
    on('btnPass', () => this.openPass());
    on('btnBattle', () => this.openBattle());
    on('btnAlly', () => this.openAlliance());
    on('btnVip', () => this.openVip());
    on('bstBadges', () => this.openShop('items'));
    on('btnWorld', () => this.toggleMap());
    on('btnTroops', () => this.openCamp());
    on('btnMail', () => this.openMail());
    on('btnFirst', () => this.openFirstBuy());
    this.root.querySelector<HTMLElement>('.chief')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('#btnVip, #bstBadges')) return;
      this.openProfile();
    });
    window.addEventListener('resize', () => this.fitTop());
    this.$('trow')?.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!b) return;
      const a = b.dataset.act ?? '';
      if (a.startsWith('b:')) this.openBuilding(a.slice(2));
      else if (a === 'res') this.openResearch();
      else if (a === 'col') this.locateAt(COLPOS.x, COLPOS.y - 60, 20);
      else if (a === 'events') this.openEvents();
      else if (a === 'raid') this.openMap();
      else if (a === 'offer') this.openOffer();
    });
    this.$('toasts')?.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-trj]');
      if (b) void openRallyJoin(this, b.dataset.trj ?? '');
    });
  }

  /** The Chief's outfit: HUD avatar and the Chief in the city. */
  /** Running combat boosts (M10) as badges beside VIP; the title lists each with its time left. */
  private paintBoosts(): void {
    const el = this.$('bstBadges');
    if (!el) return;
    const run = runningBoostViews(this.city.army, this.city.now());
    const key = run.map((b) => b.kind + b.short).join(',');
    el.classList.toggle('hide', run.length === 0);
    el.title = run.map((b) => b.line).join('\n');
    if (key === this.shownBoosts) return;
    this.shownBoosts = key;
    el.innerHTML = run
      .map((b) => `<i class="bstb b-${b.kind}">${boostIcon(b.kind)}<b>${b.short}</b></i>`)
      .join('');
  }
  private shownBoosts = '';

  private paintSkin(): void {
    const skin = this.city.army.skin;
    this.shownSkin = skin;
    const av = this.$('avC');
    if (av instanceof HTMLCanvasElement) chiefPortrait(av, skin);
    this.deps.setSkin?.(skin);
  }

  // ------------------------------------------------------------------ guided tasks

  private nb: NextBuild | null = null;
  private qAct: GuideAct | null = null;
  private dTask: TaskView | null = null;
  private tkIcon = '';
  private tkNeed = '';
  private guideEl: HTMLElement | null = null;

  /** The quest's GO, the next-build and daily-task rows, and the pointer on the button a quest needs. */
  private paintTasks(c: City): void {
    this.qAct = c.qDone ? null : questGo(c);
    this.toggle('qGo', 'hide', !this.qAct || this.qAct.k === 'spot');

    const nb = (this.nb = nextBuild(c));
    const row = this.$('tkB');
    row?.classList.toggle('hide', !nb);
    if (nb && row) {
      const v = { name: nb.name, lvl: nb.lvl };
      this.text(
        'tkBt',
        nb.kind === 'busy'
          ? t('hud.task.busy', v)
          : nb.kind === 'upgrade'
            ? t('hud.task.upgrade', v)
            : t('hud.task.buildNew', v),
      );
      const st =
        nb.kind === 'busy'
          ? esc(t(wantBuilder(c) ? 'hud.task.busyMore' : 'hud.task.busyLeft', { time: fmtT(nb.left) }))
          : nb.kind === 'frozen'
            ? esc(t('hud.task.frozen'))
            : nb.need
              ? esc(t('hud.task.need', { res: '' })) +
                [
                  nb.need.w ? `${fmtN(nb.need.w)}${icI('wood')}` : '',
                  nb.need.c ? `${fmtN(nb.need.c)}${icI('coal')}` : '',
                  nb.need.m ? `${fmtN(nb.need.m)}${icI('meat')}` : '',
                ].join(' ')
              : esc(t('hud.task.ready'));
      const em = this.$('tkBs');
      if (em && st !== this.tkNeed) {
        em.innerHTML = st;
        this.tkNeed = st;
        fillIcons(em, this.deps.atlas);
      }
      row.classList.toggle('ok', nb.ready);
      row.classList.toggle('busy', nb.kind === 'busy');
      row.classList.toggle('want', nb.kind === 'busy' && wantBuilder(c));
      row.classList.toggle('frozen', nb.kind === 'frozen');
      const b = c.B[nb.id];
      const lv = b ? (b.kind === 'furnace' ? c.furnace.lvl : b.lvl) : 0;
      const key = b?.built ? `${nb.spr}@${buildingTier(lv)}@${lv}` : `${nb.spr}@0`;
      const cv = this.$('tkBc');
      if (cv && key !== this.tkIcon) {
        this.tkIcon = key;
        cv.setAttribute('data-spr', key);
        delete cv.dataset.done;
        fillIcons(row, this.deps.atlas);
      }
    }

    const daily = this.shop.dailyNow?.() ?? null;
    const views = daily ? taskViews(daily) : [];
    const x = (this.dTask = views.find((v) => v.state !== 'done') ?? null);
    const dr = this.$('tkD');
    dr?.classList.toggle('hide', !daily || !views.length);
    if (dr && views.length) {
      const left = views.filter((v) => v.state !== 'done').length;
      this.text('tkDk', `${t('hud.task.daily')} · ${views.length - left}/${views.length}`);
      this.text(
        'tkDt',
        !x ? t('hud.task.dailyDone') : x.state === 'ready' ? t('hud.task.claim') : `${x.name} · ${x.prog}`,
      );
      this.width('tkDb', x ? x.pct : 100);
      dr.classList.toggle('ok', !x || x.state === 'ready');
    }

    // the pulsing pointer on the HUD button the quest needs
    const bid = questButton(c);
    let el = bid ? this.$(bid) : null;
    if (el instanceof HTMLCanvasElement) el = el.parentElement;
    if (el !== this.guideEl) {
      this.guideEl?.classList.remove('guide');
      el?.classList.add('guide');
      this.guideEl = el;
    }
  }

  private bldKey = '';
  /** Every builder was busy with one more for sale at the last paint (the tip shows once ever). */
  private bldWant = false;

  /**
   * The builder pill: free builders / all of them, the + while a Second Builder is for sale
   * (pulsing when every builder is busy), and once ever, the first time every builder is busy, a
   * tip that points at it.
   */
  private paintBuilders(c: City): void {
    const free = freeBuilders(c);
    const max = maxBuilders(c);
    const buy = canBuyBuilder(c);
    const want = wantBuilder(c);
    const key = `${free}/${max}/${buy ? 1 : 0}/${want ? 1 : 0}`;
    if (key !== this.bldKey) {
      this.bldKey = key;
      this.text('bldN', `${free}/${max}`);
      this.toggle('bldPill', 'full', free === 0);
      this.toggle('bldPill', 'want', want);
      this.toggle('bldPlus', 'hide', !buy);
      this.$('bldPill')?.setAttribute('aria-label', t('hud.aria.builders', { free, max }));
    }
    if (want && !this.bldWant && this.started && browserStore.get(BUILDER_TIP_KEY) !== '1') {
      browserStore.set(BUILDER_TIP_KEY, '1');
      // after the "upgrade started" toast
      setTimeout(() => this.toast(esc(t('city.builders.tip')), 'ember'), 1200);
    }
    this.bldWant = want;
  }

  /** Follow a GO: open the building, lead the arrow to a plot, or open the screen. */
  private go(a: GuideAct | null): void {
    if (!a) return;
    const c = this.city;
    Snd.sfx('ui');
    if (a.k === 'building') {
      const b = c.B[a.id];
      if (b) this.locateAt(b.x, b.y - 20, 12);
      this.openBuilding(a.id);
    } else if (a.k === 'plot') {
      const b = c.B[a.id];
      if (!b) return;
      this.locateAt(b.x, b.y - 20, 30);
      this.toast(t('hud.guide.plot', { name: esc(b.name) }), 'ember');
    } else if (a.k === 'spot') {
      this.toast(esc(t('hud.quest.followArrow')), 'ember');
    } else this.openScreen(a.s);
  }

  private openScreen(s: Screen): void {
    const open: Record<Screen, () => void> = {
      alliance: () => this.openAlliance(),
      heroes: () => this.openHeroes(),
      battle: () => this.openBattle(),
      camp: () => this.openCamp(),
      map: () => this.openMap(),
      profile: () => this.openProfile('gear'),
      laws: () => this.openLaws(),
      research: () => this.openResearch(),
      fishing: () => this.openFishing(),
      build: () => this.openBuildMenu(),
      builders: () => this.openBuilders(),
      events: () => this.openEvents(),
    };
    open[s]();
  }

  /** The daily row's GO: claim when done, else lead to the task (arrow in the valley, or its screen). */
  private goDaily(): void {
    const x = this.dTask;
    if (!x || x.state === 'ready') {
      Snd.sfx('ui');
      this.openDaily();
      return;
    }
    const p = dailySpot(this.city, x.id);
    Snd.sfx('ui');
    if (p) {
      this.locateAt(p.x, p.y, 25);
      this.toast(esc(hintOf(x.id)), 'ember');
    } else goDailyTask(this, x.id);
  }

  private addQuestSkip(): void {
    const q = this.$('quest');
    if (!q || this.$('qSkip')) return;
    const b = document.createElement('button');
    b.id = 'qSkip';
    b.className = 'btn ghost sm hide';
    b.style.cssText = 'margin-top:8px;width:100%;position:relative';
    b.textContent = t('city.quest.skip');
    b.onclick = () => {
      if (skipQuest(this.city)) {
        this.toast(t('city.toast.questSkipped'), '');
        Snd.sfx('ui');
        this.deps.save();
      }
    };
    q.appendChild(b);
    this.els.set('qSkip', b);
  }

  private hookCity(): void {
    const c = this.city;
    const prevComplete = c.onQuestComplete;
    c.onQuestComplete = (i: number, reward: Reward) => {
      prevComplete?.(i, reward);
      if (i < TUTORIAL_QUESTS) this.track('tutorial_step', { quest: i + 1 });
      const el = this.$('quest');
      this.fly.reward(reward, el);
      this.toast(t('city.toast.questComplete', { r: rewardHtml(reward) }), 'ember');
      if (el) {
        el.classList.remove('done');
        void el.offsetWidth;
        el.classList.add('done');
      }
    };
    const prevStart = c.onQuestStart;
    c.onQuestStart = (i: number) => {
      prevStart?.(i);
      this.deps.save();
      // the tutorial is over (the first blizzard survived): now the push permission may be asked
      if (i >= TUTORIAL_QUESTS) void this.push.afterTutorial();
    };
  }

  // ------------------------------------------------------------------ DOM helpers

  private $(id: string): HTMLElement | null {
    let el = this.els.get(id);
    if (el && el.isConnected) return el;
    el = this.root.querySelector<HTMLElement>('#' + id) ?? undefined;
    if (el) this.els.set(id, el);
    return el ?? null;
  }

  private text(id: string, v: string): void {
    const el = this.$(id);
    if (el && el.textContent !== v) el.textContent = v;
  }

  private width(id: string, pct: number): void {
    const el = this.$(id);
    if (el) el.style.width = clamp(pct, 0, 100) + '%';
  }

  private toggle(id: string, cls: string, on: boolean): void {
    this.$(id)?.classList.toggle(cls, on);
  }
}
