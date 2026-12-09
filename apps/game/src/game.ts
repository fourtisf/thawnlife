/**
 * Game orchestrator: owns the Pixi application, the city simulation, the world renderer, the DOM
 * HUD, input and audio, and runs the prototype frame order (`frame0`):
 * input → sim (or paused tick) → fx/camera/snow → audio → render → HUD.
 */
import { Application } from 'pixi.js';
import { TUTORIAL_QUESTS, t } from '@thawline/content';
import { Music, Snd, type SfxName } from './core/audio';
import { Input, type ZoomControl } from './core/input';
import { loadZoom, saveZoom } from './core/view-scale';
import { Hud } from './hud/controller';
import { hudMarkup } from './hud/markup';
import { buildSpriteAtlas } from './render/painters';
import { WorldView } from './render/world/view';
import { MapView } from './render/map/view';
import type { City } from './sim/city';
import type { FxSink, Presenter } from './sim/presenter';
import type { OfflineReport } from './sim/save';
import type { CitySource } from './net/local';
import type { CityBoot } from './net/session';
import type { ChiefLevelUp, GameEvent, PvpEvent } from '@thawline/shared';
import type { AllianceEvent, AlliancePort } from './net/alliance-port';
import type { ArmyPort } from './net/army-port';
import type { PvpPort } from './net/pvp-port';
import type { Analytics, AnalyticsProps } from './net/analytics';
import type { ErrorWhere } from './net/errors';
import { NoStore, type IapStore } from './net/iap';
import { LocalAccountPort, type AccountPort } from './net/account-port';
import { PushService } from './net/push';
import type { ShopPort } from './net/shop-port';
import { browserStore, memoryStore } from './net/storage';
import { EventDedup, isWorldEvent, type WorldPort } from './net/world-port';
import { announceHealed, announceLevelUps, announceTrained } from './sim/army';
import { spawnWolf, updateCity, updatePaused } from './sim/systems';
import * as actions from './sim/actions';
import * as systems from './sim/systems';
import { fishingQA } from './hud/screens/fishing';
import { endColossus, forceColossus, startColossus } from './sim/colossus';
import { ensureLocalPvp } from './sim/pvp';
import { qualityProfile, type QualityProfile } from './render/quality';
import { gradCacheSize, gradStats } from './render/pen';
import { guardEmptyBatches } from './render/pixi-fixes';
import { FrameCap, FrameWatch } from './render/adaptive';

export interface GameOptions {
  root: HTMLElement;
  version: string;
  /** Local snapshot or the game server. */
  source: CitySource;
  /** The device's store (M7; none: buying is off). */
  iap?: IapStore;
  /** Client analytics (M7; none in local play). */
  analytics?: Analytics | null;
  /** Uncaught problems as `error` analytics: the loop's frame errors and a lost WebGL context. */
  reportError?: (where: ErrorWhere, err: unknown, extra?: AnalyticsProps) => void;
  /** Push notifications and their switches (M7). */
  push?: PushService;
  /** The account screen's way to the server (M8; none: local play, no account). */
  account?: (city: City) => AccountPort;
  /** Base URL of the privacy policy, terms and support pages (M8). */
  legalBase?: string;
  /** The web asks for an account before play (online web build). */
  requireAccount?: boolean;
  /** Graphics tier (M8; default: high). */
  quality?: QualityProfile;
}

const SAVE_EVERY_SEC = 10;
const MAX_DT = 0.05;
/** Renderer clear colours: the city's snow and the world map's night sea. */
const CITY_BG = 0xb9cddd;
const MAP_BG = 0x0b1a28;

/** Forwards sim presentation calls to whichever views exist (they are created after the city). */
class Relay implements Presenter {
  world: WorldView | null = null;
  hud: Hud | null = null;
  city: City | null = null;

  readonly fx: FxSink = {
    puff: (...a) => this.world?.sink.puff(...a),
    sparkle: (...a) => this.world?.sink.sparkle(...a),
    embers: (...a) => this.world?.sink.embers(...a),
    shards: (...a) => this.world?.sink.shards(...a),
    ring: (...a) => this.world?.sink.ring(...a),
    zap: (...a) => this.world?.sink.zap(...a),
    corpse: (...a) => this.world?.sink.corpse(...a),
    march: (...a) => this.world?.sink.march(...a),
    footprint: (...a) => this.world?.sink.footprint(...a),
    melt: (...a) => this.world?.sink.melt(...a),
    particle: (...a) => this.world?.sink.particle(...a),
    fly: (type, x0, y0, x1, y1, o) => {
      // Without a renderer the item still has to arrive (delivery happens in `done`).
      if (this.world) this.world.sink.fly(type, x0, y0, x1, y1, o);
      else o.done?.();
    },
  };

  sfx(name: string): void {
    Snd.sfx(name as SfxName);
  }
  hiss(level: number): void {
    Snd.hiss(level);
  }
  toast(html: string, kind?: Parameters<Presenter['toast']>[1]): void {
    this.hud?.toast(html, kind);
  }
  banner(title: string, sub: string, kind?: Parameters<Presenter['banner']>[2]): void {
    this.hud?.banner(title, sub, kind);
  }
  float(x: number, y: number, text: string, col?: string, big?: boolean): void {
    this.world?.float(x, y, text, col, big);
  }
  flyIcon(type: string, worldX: number, worldY: number, delayMs?: number): void {
    this.hud?.flyIcon(type, worldX, worldY, delayMs);
  }
  packFull(): void {
    this.hud?.packFull();
  }
  bump(res: 'wood' | 'coal' | 'meat' | 'gems'): void {
    this.hud?.bump(res);
  }
  isNear(x: number, y: number): boolean {
    return this.city ? this.city.near(x, y) : false;
  }
}

export class Game {
  readonly app: Application;
  readonly city: City;
  readonly world: WorldView;
  readonly hud: Hud;
  readonly input: Input;
  readonly army: ArmyPort;
  readonly worldPort: WorldPort;
  readonly alliance: AlliancePort;
  readonly pvp: PvpPort;
  readonly shop: ShopPort;
  readonly push: PushService;
  readonly account: AccountPort;
  readonly mapView: MapView;
  /** Graphics tier (M8). */
  readonly quality: QualityProfile;
  started = false;
  private readonly dedup = new EventDedup();
  private readonly relay: Relay;
  private readonly offline: OfflineReport | null;
  private readonly hadSave: boolean;
  private saveT = SAVE_EVERY_SEC;
  private last = 0;
  private loopErr = 0;
  private readonly loopErrs = new Set<string>();
  private loopToastAt = -Infinity;
  /** Seconds until the scene behind an open menu is drawn again (M8). */
  private menuT = 0;
  /** At most 60 frames a second, also on 90–144 Hz screens. */
  private readonly cap = new FrameCap(60);
  /** On Auto graphics: lightens the look while the device can't keep up (null when off). */
  private readonly watch: FrameWatch | null;
  private readonly opts: GameOptions;

  private constructor(opts: GameOptions, app: Application, relay: Relay, boot: CityBoot) {
    this.opts = opts;
    this.app = app;
    this.quality = opts.quality ?? qualityProfile('high', 'high', app.renderer.resolution);
    this.watch = this.quality.adaptive
      ? new FrameWatch([
          () => this.dropBlur(),
          () => this.lowerResolution(),
          () => this.lowerResolution(),
          () => this.world.lighten(),
        ])
      : null;
    this.relay = relay;
    const city = boot.city;
    this.hadSave = boot.hadSave;
    this.offline = boot.offline;
    this.city = city;
    relay.city = city;
    // The prototype seeds every den with two wolves at boot (before a save is applied).
    for (const d of city.dens) for (let k = 0; k < 2; k++) spawnWolf(city, d);

    const atlas = buildSpriteAtlas({ buildingSS: buildingSupersampling(app, this.quality.tier) });
    this.world = new WorldView({ app, city, atlas, quality: this.quality, zoom: loadZoom(browserStore) });
    this.world.started = false;
    const world = this.world;
    // the town zoom (pinch, wheel, + / − keys and buttons), kept on this device
    const zoom: ZoomControl = {
      get zoom() {
        return world.userZoom;
      },
      get range() {
        return world.zoomRange;
      },
      setZoom(z, save = true) {
        world.setUserZoom(z);
        if (save) saveZoom(browserStore, world.userZoom);
      },
    };
    relay.world = this.world;
    this.army = opts.source.armyPort(city);
    this.mapView = new MapView(app, atlas.ICON);
    this.worldPort = opts.source.worldPort(city);
    this.alliance = opts.source.alliancePort(city);
    this.pvp = opts.source.pvpPort(city);
    this.shop = opts.source.shopPort(city, opts.iap ?? new NoStore(), opts.analytics ?? null);
    this.push = opts.push ?? new PushService({ post: null, transport: null, store: memoryStore() });
    this.account = opts.account?.(city) ?? new LocalAccountPort(city);
    // the prototype's `trigOffer` moments: the server decides whether an offer shows
    city.onOffer = (tr) => this.shop.trigger(tr);
    city.onWorldEvents = (e) => this.onServerEvents(e);
    city.onPvpEvent = (e) => this.onPvp(e);

    opts.root.insertAdjacentHTML(
      'beforeend',
      hudMarkup({ version: opts.version, legalBase: opts.legalBase ?? '', online: !!opts.account }),
    );
    this.hud = new Hud(opts.root, {
      city,
      atlas,
      drawMinimap: (cv) => this.world.drawMinimap(cv),
      worldToScreen: (x, y) => this.world.worldToScreen(x, y),
      onBegin: () => this.begin(),
      onNewGame: () => this.newGame(),
      save: () => this.save(),
      version: opts.version,
      army: this.army,
      setSkin: (id) => this.world.setSkin(id),
      world: this.worldPort,
      alliance: this.alliance,
      pvp: this.pvp,
      shop: this.shop,
      push: this.push,
      account: this.account,
      legalBase: opts.legalBase ?? '',
      requireAccount: opts.requireAccount,
      quality: this.quality,
      track: (name, props) => opts.analytics?.track(name, props),
      mapView: this.mapView,
      zoom,
      onMapToggle: (open) => {
        this.world.visible = !open;
        this.app.renderer.background.color = open ? MAP_BG : CITY_BG;
      },
    });
    relay.hud = this.hud;
    city.onStormEnd = (r, kills) => this.hud.showStormResult(r, kills);
    city.onColossusEnd = (e) => this.hud.colossusEnded(e);
    this.input = new Input(app.canvas, city, this.hud, zoom);
    this.hud.showStart(this.hadSave, boot.allowNewGame);
  }

  static async create(opts: GameOptions): Promise<Game> {
    const app = new Application();
    const q = opts.quality ?? qualityProfile('high', 'high', window.devicePixelRatio || 1);
    await app.init({
      background: '#b9cddd',
      resizeTo: window,
      antialias: q.antialias,
      autoDensity: true,
      resolution: q.resolution,
      powerPreference: 'high-performance',
    });
    guardEmptyBatches(app.renderer.renderPipes);
    // the GPU took the context back (driver reset, memory pressure, the app in the background)
    app.canvas.addEventListener('webglcontextlost', () => opts.reportError?.('webgl', 'WebGL context lost'));
    app.canvas.id = 'game';
    opts.root.appendChild(app.canvas);
    app.ticker.stop();
    const relay = new Relay();
    const boot = await opts.source.open(relay);
    const g = new Game(opts, app, relay, boot);
    g.installLifecycle();
    opts.source.attach?.();
    return g;
  }

  /**
   * Server events that need a screen or a toast: offline earnings after a long background, army
   * progress (online, the local settle stays quiet and the server announces it) and world events
   * (marches, reports, chapters, mail; also from the local settle). World events can arrive twice
   * (an answer's state and the socket), so they are de-duplicated.
   */
  onServerEvents(events: GameEvent[]): void {
    const c = this.city;
    const ups: ChiefLevelUp[] = [];
    const fresh = this.dedup.fresh(events);
    for (const e of fresh) {
      if (e.type === 'offline' && this.started && e.secs >= 60)
        this.hud.showWelcome({ secs: e.secs, eff: e.eff, w: e.w, c: e.c, m: e.m, builds: e.builds });
      else if (e.type === 'army.trained') announceTrained(c, e.k, e.t, e.n, e.from);
      else if (e.type === 'army.healed') announceHealed(c, e.n);
      else if (e.type === 'chief.level') ups.push({ lv: e.lv, reward: e.reward, owl: e.owl });
    }
    announceLevelUps(c, ups);
    // a raid on my city was resolved: its banner before the report's mail (M6)
    for (const e of fresh) if (e.type === 'raid.defended') this.hud.onRaidDefended(e);
    const world = fresh.filter(isWorldEvent);
    if (world.length) this.hud.onWorldEvents(world);
  }

  /** An alliance event pushed over the socket (M5): the store updates, fresh ones are announced. */
  onAlliance(e: AllianceEvent): void {
    if (this.alliance.onEvent(e)) this.hud.onAllianceEvent(e);
  }

  /** A game event pushed over the socket: world events are announced at once (the sync follows). */
  onPush(e: GameEvent): void {
    if (isWorldEvent(e) || e.type === 'raid.defended') this.onServerEvents([e]);
  }

  /**
   * A PvP event (M6): pushed over the socket online, or an NPC raid of local play. My city's state
   * takes it in at once (the sync that follows confirms it); the HUD announces each raid once.
   */
  onPvp(e: PvpEvent): void {
    this.pvp.onEvent(e);
    this.hud.onPvpEvent(e);
  }

  /** Start screen → play (prototype btnBegin; the HUD already started audio and faded the screen). */
  private begin(): void {
    this.started = true;
    this.world.started = true;
    this.opts.analytics?.track('session_start', { quest: this.city.quest, returning: this.hadSave });
    // tokens rotate: register again when allowed before; a returning player past the tutorial is asked
    void this.push.resume().then(() => {
      if (this.city.quest >= TUTORIAL_QUESTS) return this.push.afterTutorial();
    });
    if (this.offline) this.hud.showWelcome(this.offline);
    else if (this.hadSave) this.hud.banner(t('city.banner.welcomeBack'), t('city.banner.welcomeBackSub'), '');
    else this.hud.banner(t('city.banner.intro'), t('city.banner.introSub'), '');
  }

  private newGame(): void {
    this.opts.source.reset();
    location.reload();
  }

  save(): void {
    if (!this.started) return;
    this.opts.source.save(this.city);
  }

  private installLifecycle(): void {
    document.addEventListener('visibilitychange', () => {
      this.last = performance.now();
      if (document.hidden) this.save();
    });
    window.addEventListener('beforeunload', () => this.save());
    requestAnimationFrame((t) => {
      this.last = t;
      requestAnimationFrame(this.frame);
    });
  }

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    this.watch?.frame(now, this.started && !document.hidden);
    if (!this.cap.ready(now)) return;
    try {
      this.frame0(now);
    } catch (err) {
      this.onLoopError(err, now);
    }
  };

  /**
   * A frame that threw: the next frame runs as usual. Each different error is logged and reported
   * once (with where it came from), and the player hears about it at most once a minute.
   */
  private onLoopError(err: unknown, now: number): void {
    this.loopErr++;
    const msg = String(err).slice(0, 100);
    if (this.loopErrs.size < 8 && !this.loopErrs.has(msg)) {
      this.loopErrs.add(msg);
      console.error(err);
      this.opts.reportError?.('loop', err);
    }
    if (now - this.loopToastAt < 60_000) return;
    this.loopToastAt = now;
    try {
      this.hud.toast(t('city.toast.recovered'), 'bad');
    } catch {
      /* HUD itself failed */
    }
  }

  private frame0(now: number): void {
    let dt = (now - this.last) / 1000;
    this.last = now;
    // the HUD refreshes on real time: on a slow device the simulation step is capped, the HUD is not
    const uiDt = Math.min(1, Math.max(0, dt));
    if (dt > MAX_DT) dt = MAX_DT;
    if (dt < 0) dt = 0;
    const c = this.city;
    if (c.hitStop > 0) {
      c.hitStop -= dt;
      dt *= 0.12;
    }
    const paused = !this.started || this.hud.paused;
    this.input.update();
    if (!paused) {
      updateCity(c, dt);
      this.saveT -= dt;
      if (this.saveT <= 0) {
        this.saveT = SAVE_EVERY_SEC;
        this.save();
      }
    } else if (this.started) updatePaused(c, dt);
    else {
      // start screen: the prototype keeps time (snow, flames) moving at half speed
      c.time += dt * 0.5;
    }
    this.world.update(dt);
    const night = (1 - Math.cos(c.day * Math.PI * 2)) / 2;
    Snd.update(dt, {
      storm: c.bliz.intensity,
      night,
      fireOn: c.fuel > 0,
      overdrive: c.overdrive > 0,
      playerCold: !c.isWarm(c.P.x, c.P.y),
      furnaceDist: Math.hypot(c.P.x - c.furnace.x, c.P.y - c.furnace.y),
    });
    const raid = c.enemies.some((e) => e.raid && !e.dead);
    Music.tick({
      enabled: !Snd.muted,
      started: this.started,
      hidden: document.hidden,
      tense: c.bliz.state === 'storm' || raid,
      // the battle music while a fight plays on the battle screen or raiders are in the town
      battle: raid || this.hud.inBattle,
      night,
    });
    // behind an open menu (the sheet and a blur cover the scene) the scene is drawn less often
    this.menuT -= uiDt;
    const drawScene = !this.hud.paused || this.menuT <= 0;
    if (drawScene && window.innerWidth > 1 && window.innerHeight > 1) {
      if (this.hud.paused) this.menuT = 1 / this.quality.menuFps;
      // the world map replaces the city on screen (the city keeps simulating underneath)
      if (this.hud.mapOpen) this.hud.worldMap.frame(dt, this.hud.paused);
      else this.world.render(paused ? null : this.hud.guideTarget(), paused);
      this.app.renderer.render(this.app.stage);
    }
    if (this.started) this.hud.update(uiDt);
    const w = window as unknown as { __THAW_READY__?: boolean };
    if (!w.__THAW_READY__) w.__THAW_READY__ = true;
  }

  /** Adaptive step 1: no live blur behind the HUD panels and menus (`fx-lite`, as on the low tier). */
  private dropBlur(): boolean {
    const root = document.documentElement.classList;
    if (root.contains('fx-lite')) return false;
    root.add('fx-lite');
    return true;
  }

  /** Adaptive step 2: draw the scene with fewer device pixels (2 → 1.5 → 1), one step at a time. */
  private lowerResolution(): boolean {
    const R = this.app.renderer;
    const next = Math.max(1, Math.round((R.resolution - 0.5) * 4) / 4);
    if (next >= R.resolution - 0.01) return false;
    R.resize(R.screen.width, R.screen.height, next);
    return true;
  }

  /** Debug handle (prototype `window.THAW`), for QA and Playwright. */
  debugHandle() {
    return {
      game: this,
      city: this.city,
      world: this.world,
      hud: this.hud,
      map: this.hud.worldMap,
      worldPort: this.worldPort,
      alliance: this.alliance,
      pvp: this.pvp,
      pvpQA: this.pvpQA(),
      shop: this.shop,
      push: this.push,
      account: this.account,
      iap: this.opts.iap ?? null,
      analytics: this.opts.analytics ?? null,
      actions,
      systems,
      fishing: fishingQA,
      colossus: this.colossusQA(),
      gradients: { stats: gradStats, size: gradCacheSize },
      // which audio files decoded (`snd.samples.status(file)`) and the music track playing
      audio: { snd: Snd, music: Music },
    };
  }

  /**
   * PvP QA (e2e, local play): an NPC raid sets off on the next tick (its 45 s warning as usual),
   * or every raid on its way lands now.
   */
  private pvpQA() {
    const c = this.city;
    return {
      raidSoon: (): void => {
        ensureLocalPvp(c).raidT = 0;
      },
      land: (): void => {
        const now = c.now();
        for (const r of c.pvp.incoming) r.ta = Math.min(r.ta, now);
      },
    };
  }

  /**
   * Frost Colossus QA (e2e): start a fight now, hit it through the real damage path, end it now.
   * Ending moves the schedule so the fight's 60 s are over (local rules then accept the finish).
   */
  private colossusQA() {
    const c = this.city;
    return {
      start: (): void => {
        forceColossus(c);
        startColossus(c);
      },
      hit: (d = 30): number => {
        const a = c.col.actor;
        if (!a) return 0;
        const before = c.col.dmg;
        systems.hitEnemy(c, a, d, a.x, a.y - 100);
        return c.col.dmg - before;
      },
      end: (): void => {
        if (!c.col.actor) return;
        const dur = c.col.endAt - (c.colossus.at ?? c.now());
        c.colossus.at = c.now() - dur;
        c.col.endAt = c.now();
        endColossus(c);
      },
      state: () => ({ ...c.colossus, live: !!c.col.actor, dmg: c.col.dmg, ally: c.col.ally }),
    };
  }
}

/**
 * Buildings are painted at 3× where they are drawn at more device pixels than the usual 2× sprites
 * hold (HiDPI laptops and tablets, high quality): the camera's zoom for this screen (as the world view
 * picks it) × the renderer's resolution × a building's typical size. Phones zoomed out keep 2×.
 */
function buildingSupersampling(app: Application, tier: 'high' | 'low'): number {
  if (tier !== 'high') return 2;
  const zoom = Math.min(1.12, Math.max(0.6, Math.min(app.screen.width / 980, app.screen.height / 700) + 0.1));
  return zoom * app.renderer.resolution * 1.35 > 2.3 ? 3 : 2;
}
