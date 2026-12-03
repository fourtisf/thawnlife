/**
 * Game orchestrator: owns the Pixi application, the city simulation, the world renderer, the DOM
 * HUD, input and audio, and runs the prototype frame order (`frame0`):
 * input → sim (or paused tick) → fx/camera/snow → audio → render → HUD.
 */
import { Application } from 'pixi.js';
import { t, type PacingProfile } from '@thawline/content';
import { Music, Snd, type SfxName } from './core/audio';
import { Input } from './core/input';
import { Hud } from './hud/controller';
import { hudMarkup } from './hud/markup';
import { buildSpriteAtlas, chiefPortrait } from './render/painters';
import { WorldView } from './render/world/view';
import { City } from './sim/city';
import type { FxSink, Presenter } from './sim/presenter';
import { restore, snapshot, type CityRepository, type OfflineReport } from './sim/save';
import { spawnWolf, updateCity, updatePaused } from './sim/systems';
import * as actions from './sim/actions';
import * as systems from './sim/systems';

export interface GameOptions {
  root: HTMLElement;
  version: string;
  /** Pacing for a brand-new city (an existing save keeps its own). */
  profile: PacingProfile;
  repo: CityRepository;
  /** Fixed seed for tests/debugging; random otherwise. */
  seed?: number;
}

const SAVE_EVERY_SEC = 10;
const MAX_DT = 0.05;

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
  started = false;
  private readonly relay: Relay;
  private readonly offline: OfflineReport | null;
  private readonly hadSave: boolean;
  private saveT = SAVE_EVERY_SEC;
  private last = 0;
  private loopErr = 0;
  private readonly opts: GameOptions;

  private constructor(opts: GameOptions, app: Application) {
    this.opts = opts;
    this.app = app;
    const relay = new Relay();
    this.relay = relay;
    const saved = opts.repo.load();
    let city: City;
    let offline: OfflineReport | null = null;
    if (saved) {
      try {
        const r = restore(saved, relay);
        city = r.city;
        offline = r.offline;
      } catch (e) {
        console.warn('save load failed', e);
        city = this.freshCity(relay);
      }
    } else city = this.freshCity(relay);
    this.hadSave = !!saved;
    this.offline = offline;
    this.city = city;
    relay.city = city;
    // The prototype seeds every den with two wolves at boot (before a save is applied).
    for (const d of city.dens) for (let k = 0; k < 2; k++) spawnWolf(city, d);

    const atlas = buildSpriteAtlas();
    this.world = new WorldView({ app, city, atlas });
    this.world.started = false;
    relay.world = this.world;

    opts.root.insertAdjacentHTML('beforeend', hudMarkup({ version: opts.version }));
    this.hud = new Hud(opts.root, {
      city,
      atlas,
      drawMinimap: (cv) => this.world.drawMinimap(cv),
      worldToScreen: (x, y) => this.world.worldToScreen(x, y),
      onBegin: () => this.begin(),
      onNewGame: () => this.newGame(),
      save: () => this.save(),
      version: opts.version,
    });
    relay.hud = this.hud;
    city.onStormEnd = (r, kills) => this.hud.showStormResult(r, kills);
    this.input = new Input(app.canvas, city, this.hud);
    const av = document.getElementById('avC');
    if (av instanceof HTMLCanvasElement) chiefPortrait(av);
    this.hud.showStart(this.hadSave);
  }

  static async create(opts: GameOptions): Promise<Game> {
    const app = new Application();
    await app.init({
      background: '#b9cddd',
      resizeTo: window,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      powerPreference: 'high-performance',
    });
    app.canvas.id = 'game';
    opts.root.appendChild(app.canvas);
    app.ticker.stop();
    const g = new Game(opts, app);
    g.installLifecycle();
    return g;
  }

  private freshCity(relay: Relay): City {
    const seed = this.opts.seed ?? (Math.random() * 2147483647) | 0;
    const c = new City(seed, relay, this.opts.profile);
    c.qBase = c.questValue(0);
    return c;
  }

  /** Start screen → play (prototype btnBegin; the HUD already started audio and faded the screen). */
  private begin(): void {
    this.started = true;
    this.world.started = true;
    if (this.offline) this.hud.showWelcome(this.offline);
    else if (this.hadSave) this.hud.banner(t('city.banner.welcomeBack'), t('city.banner.welcomeBackSub'), '');
    else this.hud.banner(t('city.banner.intro'), t('city.banner.introSub'), '');
  }

  private newGame(): void {
    this.opts.repo.clear();
    location.reload();
  }

  save(): void {
    if (!this.started) return;
    this.opts.repo.save(snapshot(this.city));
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
    try {
      this.frame0(now);
    } catch (err) {
      if (!this.loopErr++) {
        console.error(err);
        try {
          this.hud.toast(t('city.toast.recovered'), 'bad');
        } catch {
          /* HUD itself failed */
        }
      }
    }
  };

  private frame0(now: number): void {
    let dt = (now - this.last) / 1000;
    this.last = now;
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
    Music.tick({
      enabled: !Snd.muted,
      started: this.started,
      hidden: document.hidden,
      tense: c.bliz.state === 'storm' || c.enemies.some((e) => e.raid && !e.dead),
      night,
    });
    if (window.innerWidth > 1 && window.innerHeight > 1) {
      this.world.render(paused ? null : this.hud.guideTarget(), paused);
      this.app.renderer.render(this.app.stage);
    }
    if (this.started) this.hud.update(dt);
    const w = window as unknown as { __THAW_READY__?: boolean };
    if (!w.__THAW_READY__) w.__THAW_READY__ = true;
  }

  /** Debug handle (prototype `window.THAW`), for QA and Playwright. */
  debugHandle() {
    return { game: this, city: this.city, world: this.world, hud: this.hud, actions, systems };
  }
}
