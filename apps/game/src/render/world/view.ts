/**
 * The city world renderer (prototype render() + updCamera / updSnow / drawLighting / drawMini).
 *
 * Reads the `City` simulation every frame and replays the prototype's draw order with the ported
 * drawers (actors.ts) through `Pen`s, plus pooled Pixi text, a shader-composited ground, a
 * RenderTexture lighting pass and screen-space weather. Owns all cosmetic FX (`fx`) and exposes a
 * `sink` implementing the simulation's `FxSink`.
 *
 * Layer order (bottom → top): ground · ground FX/pipes/zone/plots · zone caption · y-sorted actors +
 * overlays + label shapes · label text · floats · guide chevron · lighting · grade / aurora /
 * whiteout / snow / vignettes / flash · edge indicators.
 */
import { Container, type Application } from 'pixi.js';
import { GAME_DATA } from '@thawline/content';
import { C, D2, DRILL_COAL_INDEX, H, HX, HY, W, cellCX, cellCY, clamp, lerp } from '@thawline/shared';
import type { City } from '../../sim/city';
import { freeMs, maxBuilders, remainMs } from '../../sim/actions';
import { colossusLeft } from '../../sim/colossus';
import type { FxSink } from '../../sim/presenter';
import type { Building, Coal, Enemy, Worker } from '../../sim/types';
import { TAU } from '../ctx';
import type { Mat } from '../geom';
import { Pen } from '../pen';
import { buildGrounds, skinPalette, type IconAtlas, type SpriteAtlasSPR } from '../painters';
import {
  chiefFullLabel,
  drawBirds,
  drawBolts,
  drawBuilding,
  drawChest,
  drawChief,
  drawCoal,
  drawColWarn,
  drawColossus,
  drawCorpse,
  drawEnemyW,
  drawFeedZone,
  drawFlies,
  drawGroundFx,
  drawIce,
  drawMarcher,
  drawPipes,
  drawPlot,
  drawPod,
  drawRings,
  drawStockpile,
  drawTree,
  drawWorker,
  drawZaps,
  hpBar,
  marcherPos,
} from './actors';
import { Fx, drawParticles, type AmbientEnv, type Particle } from './fx';
import { GroundLayer } from './ground';
import { impactParticles, treeLandParticles } from './impact';
import {
  buildTag,
  colossusHud,
  deepLabel,
  defaultWorldText,
  drawFloats,
  frozenTag,
  fullLabel,
  furnaceHud,
  guideWorld,
  lvTag,
  needsShelter,
  plotLabel,
  pylonTag,
  zoneCaption,
  type LabelEnv,
  type WorldText,
} from './labels';
import { LightingLayer, type Light } from './lighting';
import { drawMinimap as paintMinimap } from './minimap';
import { ScreenFx } from './screenfx';
import type { QualityProfile } from '../quality';
import { TextPool } from './text';
import { ZOOM_MAX, ZOOM_MIN, clampZoom, zoomFloor } from '../../core/view-scale';
import {
  sprOf,
  type Atlas,
  type BuildingView,
  type ChiefView,
  type CoalView,
  type ColossusView,
  type FrameInfo,
  type PlotView,
  type WorkerView,
} from './views';
import { fmtN } from '../../hud/format';
import { TownWall } from './wall';
import { campLights } from './camp';
import { yardLights } from './yard';
import {
  Crew,
  YARD_DX,
  YARD_DY,
  bodyBox,
  drawTukang,
  drawWorkbench,
  type Box,
  type CrewSite,
  type Tukang,
} from './crew';
import { buildingScale } from '../painters/tiers';

export interface WorldViewOptions {
  app: Application;
  city: City;
  atlas: { ICON: IconAtlas; SPR: SpriteAtlasSPR };
  skinId?: string;
  /** World-label translator (defaults to the i18n `world.*` keys). */
  text?: WorldText;
  /** Graphics tier (M8): snow density, ground texture size and the heat-mask refresh. */
  quality?: Pick<QualityProfile, 'snow' | 'maskEvery' | 'groundScale'> &
    Partial<Pick<QualityProfile, 'tier'>>;
  /** The player's saved zoom (pinch, wheel, + / −), a multiple of the screen-fit zoom. */
  zoom?: number;
}

type Vis = (x: number, y: number, m: number) => boolean;

interface DlEntry {
  y: number;
  k: number;
  o: unknown;
}

const rgbCache = new Map<string, number>();
/** "r,g,b" → 0xRRGGBB */
function rgbNum(s: string): number {
  let n = rgbCache.get(s);
  if (n === undefined) {
    const [r = 255, g = 255, b = 255] = s.split(',').map((v) => parseInt(v, 10));
    n = (r << 16) | (g << 8) | b;
    rgbCache.set(s, n);
  }
  return n;
}
const hexNum = (h: string): number => parseInt(h.slice(1), 16);

const L_FURNACE = 0xff9646;
const L_WARM = 0xffaa5a;
const L_TOWER = 0xffa050;
const L_SAW = 0xffbe78;
const L_HOUSE = 0xffb46e;
const L_ICE = 0x96dcff;
const L_POD = 0x96e6ff;
const L_CHEST = 0xbef0ff;
const L_BEAST = 0x8cdcff;
const L_FLASH = 0xffaa64;

/** Screen pixels the HUD covers at each edge: how far the camera may look past the map's edge. */
const CAM_PAD_X = 90;
const CAM_PAD_TOP = 130;
const CAM_PAD_BOTTOM = 270;

export class WorldView {
  readonly fx: Fx;
  readonly sink: FxSink;
  /** Off until the run starts (furnace pulse rings), like the prototype's `S.started`. */
  started = true;

  private readonly app: Application;
  private readonly city: City;
  private readonly atlas: Atlas;
  private readonly t: WorldText;
  private readonly root = new Container();
  private readonly ground: GroundLayer;
  private readonly groundPen = new Pen();
  private readonly groundText = new TextPool();
  private readonly pen = new Pen();
  private readonly labelText = new TextPool();
  private readonly floatText = new TextPool();
  private readonly guidePen = new Pen();
  private readonly lighting: LightingLayer;
  private readonly screen: ScreenFx;
  private readonly edgePen = new Pen();
  /** Containers that follow the camera transform (ground + text layers). */
  private readonly camLayers: Container[];

  private cam = { x: HX, y: HY, px: HX, py: HY };
  private Z = 1;
  private Zbase = 1;
  /** The player's zoom on top of the screen-fit zoom; `zoomFast` eases to a new one quickly. */
  private zoomUser = 1;
  private zoomFast = 0;
  private vw = 1;
  private vh = 1;
  private readonly base: Mat = [1, 0, 0, 1, 0, 0];
  private readonly frame: FrameInfo;
  private readonly env: AmbientEnv;
  private readonly chief: ChiefView;
  private readonly coalViews = new WeakMap<Coal, CoalView>();
  private readonly workerViews = new WeakMap<Worker, WorkerView>();
  private readonly buildingViews = new Map<string, BuildingView>();
  /** The Palisade's ring round the town. */
  private readonly wall = new TownWall();
  private readonly crew = new Crew();
  private readonly crewSites: CrewSite[] = [];
  private readonly allWorkerViews: WorkerView[] = [];
  private readonly dlPool: DlEntry[] = [];
  private readonly order: DlEntry[] = [];
  private readonly lights: Light[] = [];
  private lightN = 0;
  private vx0 = 0;
  private vy0 = 0;
  private vx1 = 0;
  private vy1 = 0;
  private readonly vis: Vis = (x, y, m) =>
    x > this.vx0 - m && x < this.vx1 + m && y > this.vy0 - m && y < this.vy1 + m;
  private destroyed = false;

  constructor(opts: WorldViewOptions) {
    this.app = opts.app;
    this.city = opts.city;
    this.atlas = opts.atlas as unknown as Atlas;
    this.t = opts.text ?? defaultWorldText;
    const c = this.city;
    this.fx = new Fx(Math.random);
    const fx = this.fx;
    this.app.renderer.background.color = 0xb9cddd;

    const q = opts.quality;
    const grounds = buildGrounds(c.layout, c.layout.rng, q?.groundScale);
    this.ground = new GroundLayer(this.app.renderer, grounds.frozen, grounds.thawed, c.warm, q?.maskEvery);
    c.dirtyCells.length = 0;
    this.lighting = new LightingLayer(this.app.renderer);
    this.screen = new ScreenFx(
      Math.max(1, window.innerWidth || 1),
      Math.max(1, window.innerHeight || 1),
      q?.snow ?? 1,
    );

    this.root.eventMode = 'none';
    this.root.interactiveChildren = false;
    this.camLayers = [this.ground.view, this.groundText.view, this.labelText.view, this.floatText.view];
    this.root.addChild(
      this.ground.view,
      this.groundPen.view,
      this.groundText.view,
      this.pen.view,
      this.labelText.view,
      this.floatText.view,
      this.guidePen.view,
      this.lighting.view,
      this.screen.view,
      this.edgePen.view,
    );
    this.app.stage.addChildAt(this.root, 0);

    this.frame = {
      time: 0,
      nowMs: 0,
      stormIntensity: 0,
      night: 0,
      fuel: 0,
      fuelMax: 1,
      overdrive: 0,
      furnaceLvl: 1,
      furnaceX: HX,
      furnaceY: HY,
      wood: 0,
      coal: 0,
      meat: 0,
      isWarm: (x, y) => c.isWarm(x, y),
      playerX: 0,
      playerY: 0,
      skin: skinPalette(opts.skinId),
      atlas: this.atlas,
      fx,
      rand: Math.random,
      lite: q?.tier === 'low',
    };
    this.env = {
      camX: HX,
      camY: HY,
      viewW: 1,
      viewH: 1,
      isWarm: (x, y) => c.isWarm(x, y),
      near: (x, y) => c.near(x, y),
      workers: this.allWorkerViews,
      fuel: 0,
      overdrive: 0,
      stormIntensity: 0,
      storm: false,
      night: 0,
      started: true,
      furnaceX: HX,
      furnaceY: HY,
      furnaceLvl: 1,
      pylons: [],
    };
    this.chief = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      flip: false,
      up: false,
      walk: 0,
      moving: false,
      act: null,
      cast: 0,
      hit: 0,
      lagX: 0,
      carry: c.carry,
      cap: c.cap,
      down: 0,
    };

    this.sink = {
      puff: (x, y, n, col) => fx.puff(x, y, n, col),
      sparkle: (x, y, n, col) => fx.sparkle(x, y, n, col),
      embers: (x, y, n, spd) => fx.embers(x, y, n, spd),
      shards: (x, y, n) => fx.shards(x, y, n),
      ring: (r) => fx.ring(r),
      zap: (x, y) => fx.zap(x, y),
      corpse: (e: Enemy) => fx.corpse(e.x, e.y, e.kind, e.raid, e.flip),
      march: (o) => fx.march(o),
      footprint: (x, y, a, cold) => fx.footprint(x, y, a, 7, cold),
      melt: (x, y) => {
        fx.melts.push({ x, y, t: 0.9 });
      },
      particle: (p) => fx.add(p as unknown as Particle),
      fly: (type, x0, y0, x1, y1, o) => {
        const to = o.toP ? () => c.backPos() : null;
        if (to) {
          const p = to();
          x1 = p.x;
          y1 = p.y;
        }
        fx.fly(type, x0, y0, x1, y1, { dur: o.dur, h: o.h, to, done: o.done ?? null });
      },
    };

    // presentation hooks
    c.onImpact = (type, o, byChief, dir, near, groundY, ax) =>
      impactParticles(fx, o, type, byChief, dir, { x: ax, y: groundY }, near);
    c.onTreeLanded = (t) => treeLandParticles(fx, t);
    c.onThaw = (thawed, frozen) => this.thawVisuals(thawed, frozen);

    // initial camera (prototype boot: cam on the Chief, slightly zoomed out)
    this.readViewport();
    this.cam.x = this.cam.px = c.P.x;
    this.cam.y = this.cam.py = c.P.y - 30;
    this.zoomUser = clampZoom(opts.zoom ?? 1);
    this.Z = this.Zbase * 0.9 * this.zoomUser;

    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.ready.then(() => {
        if (this.destroyed) return;
        this.groundText.reset();
        this.labelText.reset();
        this.floatText.reset();
      });
    }
  }

  // ------------------------------------------------------------------ public API

  /** The player's zoom (a multiple of the screen-fit zoom). */
  get userZoom(): number {
    return this.zoomUser;
  }

  /** The player's zoom range on this screen: out until the whole town fits, in to `ZOOM_MAX`. */
  get zoomRange(): { min: number; max: number } {
    this.readViewport();
    const min = Math.max(ZOOM_MIN, zoomFloor(this.vw, this.vh, W, H) / this.Zbase);
    return { min: Math.min(min, ZOOM_MAX), max: ZOOM_MAX };
  }

  /** Zoom the town in or out (kept inside the range for this screen); the camera eases there. */
  setUserZoom(z: number): void {
    const r = this.zoomRange;
    const n = clamp(clampZoom(z), r.min, r.max);
    if (n === this.zoomUser) return;
    this.zoomUser = n;
    this.zoomFast = 0.35;
  }

  update(dt: number): void {
    const c = this.city;
    // ground mask from cells that changed since the last frame
    const dc = c.dirtyCells;
    if (dc.length) {
      for (const i of dc) this.ground.paint(i, c.warm[i] === 1);
      dc.length = 0;
    }
    this.refreshWorkerViews();
    // prototype updFx: ambient first, then particle physics / flies / floats / rings
    const e = this.env;
    e.camX = this.cam.x;
    e.camY = this.cam.y;
    e.viewW = this.vw / this.Z;
    e.viewH = this.vh / this.Z;
    e.fuel = c.fuel;
    e.overdrive = c.overdrive;
    e.stormIntensity = c.bliz.intensity;
    e.storm = c.bliz.state === 'storm';
    e.night = this.night();
    e.started = this.started;
    e.furnaceLvl = c.furnace.lvl;
    e.pylons = c.pylons();
    this.fx.updateAmbient(dt, e);
    this.fx.update(dt);
    this.updateCamera(dt);
    this.screen.updateSnow(
      dt,
      c.time,
      c.bliz.intensity,
      (this.cam.x - this.cam.px) * this.Z,
      (this.cam.y - this.cam.py) * this.Z,
      this.vw,
      this.vh,
    );
  }

  render(guide: { x: number; y: number } | null, paused: boolean): void {
    const c = this.city;
    this.readViewport();
    const Z = this.Z;
    const vw = this.vw;
    const vh = this.vh;
    const shX = (Math.random() - 0.5) * c.shake * 14;
    const shY = (Math.random() - 0.5) * c.shake * 14;
    const ox = vw / 2 - this.cam.x * Z + shX;
    const oy = vh / 2 - this.cam.y * Z + shY;
    const base = this.base;
    base[0] = Z;
    base[3] = Z;
    base[4] = ox;
    base[5] = oy;
    for (const l of this.camLayers) {
      l.position.set(ox, oy);
      l.scale.set(Z);
    }
    const res = this.app.renderer.resolution * Math.max(1, Math.ceil(Z * 4) / 4);
    this.groundText.setResolution(res);
    this.labelText.setResolution(res);
    this.floatText.setResolution(res);
    this.ground.update(c.time);

    this.vx0 = this.cam.x - vw / 2 / Z - 60;
    this.vy0 = this.cam.y - vh / 2 / Z - 60;
    this.vx1 = this.cam.x + vw / 2 / Z + 60;
    this.vy1 = this.cam.y + vh / 2 / Z + 260;
    const vis = this.vis;
    const F = this.updateFrame();
    const fx = this.fx;
    const night = this.night();
    const ti = c.bliz.intensity;

    // ---- ground layer: footprints & melts, pipes, stockpile, drop zone, plots
    const gp = this.groundPen;
    gp.begin(base);
    this.groundText.begin();
    drawGroundFx(gp, fx, vis);
    const pylons = c.pylons();
    drawPipes(gp, pylons, F);
    drawStockpile(gp, F);
    this.wall.update(c.B.palisade, c.P.x, c.P.y);
    this.wall.drawGround(gp);
    const z = c.feedZone();
    const act = Math.abs(c.P.x - z.x) < z.w / 2 && Math.abs(c.P.y - z.y) < z.h / 2;
    zoneCaption(gp, this.groundText, drawFeedZone(gp, z, act, F), this.t('dropResources'));
    for (const b of c.plots)
      if (!b.built && !b.build && b.cost && c.plotUnlocked(b)) drawPlot(gp, b as PlotView, c.plotLand(b), F);
    const col = this.colView();
    if (col && vis(col.x, col.y, 260)) drawColWarn(gp, col);
    gp.end();
    this.groundText.end();

    // ---- y-sorted actors
    const g = this.pen;
    g.begin(base);
    this.labelText.begin();
    this.drawActors(g, F, vis);
    for (const e of c.enemies)
      if (vis(e.x, e.y, 60) && e.hp < e.maxhp)
        hpBar(
          g,
          e.x,
          e.y - (e.kind === 'wraith' ? 60 : 36),
          e.kind === 'wraith' ? 46 : 30,
          e.hp / e.maxhp,
          '#9fdcff',
        );
    for (const cp of fx.corpses) if (vis(cp.x, cp.y, 60)) drawCorpse(g, cp, F);
    drawParticles(g, fx.parts, vis);
    drawBirds(g, fx.birds);
    drawBolts(g, c.bolts);
    drawRings(g, fx.rings);
    drawFlies(g, fx.flies, this.atlas);

    // ---- labels and tags
    const le: LabelEnv = { g, tx: this.labelText, atlas: this.atlas, time: c.time, t: this.t };
    for (const b of c.plots)
      if (!b.built && !b.build && b.cost && c.plotUnlocked(b))
        plotLabel(
          le,
          { name: b.name, spr: b.spr, cost: b.cost, pw: b.pw, pc: b.pc },
          c.plotRect(b),
          c.plotLand(b),
          c.wood,
          c.coal,
        );
    const fur = c.furnace;
    furnaceHud(le, {
      x: HX,
      y: HY,
      fuel: c.fuel,
      fuelMax: c.fuelMax(),
      storm: c.bliz.state === 'storm',
      hp: fur.hp ?? 1,
      maxhp: fur.maxhp ?? 1,
    });
    for (const b of pylons) if (b.built) pylonTag(le, b);
    const fm = freeMs(c);
    for (const id in c.B) {
      const b = c.B[id]!;
      if (b.frozen && !b.build) frozenTag(le, b);
      if (b.build) buildTag(le, b, b.build, remainMs(c, b.build), fm);
      else if (b.built && b.kind !== 'furnace') lvTag(le, b);
    }
    for (const d of c.deeps) if (!d.done && vis(d.x, d.y, 100)) deepLabel(le, d);
    if (col && vis(col.x, col.y - 300, 120))
      colossusHud(le, { x: col.x, y: col.y, left: colossusLeft(c), dmg: fmtN(c.col.dmg) });
    drawZaps(g, fx.zaps, Math.random);
    for (const w of c.workers)
      if (w.needs && vis(w.x, w.y, 40) && Math.sin(c.time * 3 + w.ph) > 0.3) needsShelter(le, w);
    if (c.P.down <= 0) {
      const fl = chiefFullLabel(this.chief);
      if (fl) fullLabel(this.labelText, fl, this.t);
    }
    g.end();
    this.labelText.end();

    this.floatText.begin();
    drawFloats(this.floatText, fx.floats);
    this.floatText.end();

    // ---- objective chevron
    const gd = this.guidePen;
    gd.begin(base);
    if (guide && !paused) {
      const p = this.worldToScreen(guide.x, guide.y);
      const onScreen = !(p.x < 40 || p.y < 60 || p.x > vw - 40 || p.y > vh - 40);
      if (onScreen && D2(c.P.x, c.P.y, guide.x, guide.y) >= 50 * 50) guideWorld(gd, guide.x, guide.y, c.time);
    }
    gd.end();

    // ---- lighting
    this.collectLights(night, ti);
    const dark = clamp(0.05 + 0.56 * Math.pow(night, 1.1) + 0.12 * ti, 0, 0.82);
    this.lighting.draw(vw, vh, dark, night, this.lights.slice(0, this.lightN));

    // ---- weather + post
    const P = c.P;
    const coldA = (!c.isWarm(P.x, P.y) ? 0.12 : 0) + ti * 0.18;
    let hurtA = 0;
    if (P.hp < P.maxhp * 0.4 || P.hit > 0.3)
      hurtA = Math.max(P.hit * 0.3, (1 - P.hp / (P.maxhp * 0.4)) * 0.3);
    this.screen.draw({ vw, vh, time: c.time, night, storm: ti, coldA, hurtA, flash: c.flash });

    // ---- edge indicators
    const ep = this.edgePen;
    ep.begin();
    if (!paused) {
      if (guide) this.drawGuideEdge(ep, guide);
      this.drawEnemyEdges(ep);
    }
    ep.end();
  }

  worldToScreen(x: number, y: number): { x: number; y: number } {
    return { x: (x - this.cam.x) * this.Z + this.vw / 2, y: (y - this.cam.y) * this.Z + this.vh / 2 };
  }

  /**
   * The low tier's lighter painting from now on: fewer glows and flames, less snow. False when it
   * already paints that way.
   */
  lighten(): boolean {
    if (this.frame.lite) return false;
    this.frame.lite = true;
    this.screen.setSnow(0.55);
    return true;
  }

  drawMinimap(canvas: HTMLCanvasElement): void {
    const c = this.city;
    const Z = this.Z;
    paintMinimap(canvas, this.ground.maskC, this.ground.version, {
      deeps: c.deeps,
      ices: c.ices,
      dens: c.dens,
      enemies: c.enemies,
      pylons: c.pylons(),
      player: c.P,
      colossus: c.col.actor,
      trees: c.trees,
      rocks: c.rocks,
      coals: c.coals,
      chests: c.chests,
      buildings: Object.values(c.B),
      workers: c.workers,
      time: c.time,
      view: {
        x: this.cam.x - this.vw / 2 / Z,
        y: this.cam.y - this.vh / 2 / Z,
        w: this.vw / Z,
        h: this.vh / Z,
      },
    });
  }

  isNear(x: number, y: number): boolean {
    return this.city.near(x, y);
  }

  float(x: number, y: number, text: string, col = '#fff', big = false): void {
    this.fx.float(x, y, text, col, big);
  }

  setSkin(id: string): void {
    this.frame.skin = skinPalette(id);
  }

  /** Hidden while the world map is on screen. */
  get visible(): boolean {
    return this.root.visible;
  }

  set visible(v: boolean) {
    this.root.visible = v;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    const c = this.city;
    c.onImpact = undefined;
    c.onTreeLanded = undefined;
    c.onThaw = undefined;
    this.root.parent?.removeChild(this.root);
    this.ground.destroy();
    this.lighting.destroy();
    this.screen.destroy();
    for (const tp of [this.groundText, this.labelText, this.floatText]) tp.reset();
    this.root.destroy({ children: true });
  }

  // ------------------------------------------------------------------ internals

  private readViewport(): void {
    const s = this.app.screen;
    this.vw = Math.max(1, s.width);
    this.vh = Math.max(1, s.height);
    this.Zbase = clamp(Math.min(this.vw / 980, this.vh / 700) + 0.1, 0.6, 1.12);
  }

  private night(): number {
    return (1 - Math.cos(this.city.day * TAU)) / 2;
  }

  /** Prototype updCamera: eased follow with look-ahead, storm zoom-out, kick decay, world clamp. */
  private updateCamera(dt: number): void {
    const c = this.city;
    this.readViewport();
    c.zk = Math.max(0, (c.zk || 0) - dt * 0.3);
    // never farther out than the whole town (a saved zoom from a bigger screen, the storm pull-back)
    const zFar = zoomFloor(this.vw, this.vh, W, H);
    const zt =
      Math.max(zFar, this.Zbase * this.zoomUser * (c.bliz.state === 'storm' ? 0.9 : 1)) * (1 + (c.zk || 0));
    // the player's own zoom follows the fingers or the wheel closely; storms and kicks ease slowly
    this.zoomFast = Math.max(0, this.zoomFast - dt);
    this.Z = lerp(this.Z, zt, Math.min(1, dt * (this.zoomFast > 0 ? 14 : 2)));
    const P = c.P;
    const lx = P.x + P.vx * 0.2;
    const ly = P.y - 30 + P.vy * 0.2;
    const cam = this.cam;
    cam.px = cam.x;
    cam.py = cam.y;
    cam.x = lerp(cam.x, lx, Math.min(1, dt * 5));
    cam.y = lerp(cam.y, ly, Math.min(1, dt * 5));
    const hw = this.vw / 2 / this.Z;
    const hh = this.vh / 2 / this.Z;
    // the HUD covers the screen's edges (the bottom bar and the Chief's panel most of all): the
    // camera may go that far past the edge of the map (into the fog), so a Chief out by the edge
    // still shows above the bar instead of under it
    const px = CAM_PAD_X / this.Z;
    const pt = CAM_PAD_TOP / this.Z;
    const pb = CAM_PAD_BOTTOM / this.Z;
    cam.x = W + 2 * px > hw * 2 ? clamp(cam.x, hw - px, W - hw + px) : W / 2;
    cam.y = H + pt + pb > hh * 2 ? clamp(cam.y, hh - pt, H - hh + pb) : H / 2;
  }

  private updateFrame(): FrameInfo {
    const c = this.city;
    const f = this.frame;
    f.time = c.time;
    f.nowMs = c.now();
    f.stormIntensity = c.bliz.intensity;
    f.night = this.night();
    f.fuel = c.fuel;
    f.fuelMax = c.fuelMax();
    f.overdrive = c.overdrive;
    f.furnaceLvl = c.furnace.lvl;
    f.wood = c.wood;
    f.coal = c.coal;
    f.meat = c.meat;
    f.playerX = c.P.x;
    f.playerY = c.P.y;
    const P = c.P;
    const ch = this.chief;
    ch.x = P.x;
    ch.y = P.y;
    ch.vx = P.vx;
    ch.vy = P.vy;
    ch.flip = P.flip;
    ch.up = P.up;
    ch.walk = P.walk;
    ch.moving = P.moving;
    ch.act = P.act;
    ch.cast = P.cast;
    ch.hit = P.hit;
    ch.lagX = P.lagX;
    ch.carry = c.carry;
    ch.cap = c.cap;
    ch.down = P.down;
    return f;
  }

  private refreshWorkerViews(): void {
    const list = this.allWorkerViews;
    list.length = 0;
    for (const w of this.city.workers) {
      let v = this.workerViews.get(w);
      if (!v) {
        v = {
          x: 0,
          y: 0,
          flip: false,
          mv: false,
          ph: 0,
          shiver: 0,
          state: '',
          t: 0,
          hasTarget: false,
          targetIsTree: false,
          carry: w.carry,
          col: w.col,
          sick: false,
        };
        this.workerViews.set(w, v);
      }
      v.x = w.x;
      v.y = w.y;
      v.flip = w.flip;
      v.mv = w.mv;
      v.ph = w.ph;
      v.shiver = w.shiver;
      v.state = w.state;
      v.t = w.t;
      v.hasTarget = !!w.target;
      v.targetIsTree = !!w.target && 'logs' in w.target;
      v.carry = w.carry;
      v.col = w.col;
      v.sick = !!w.sick;
      list.push(v);
    }
  }

  private coalView(k: Coal, hidden: boolean): CoalView {
    let v = this.coalViews.get(k);
    if (!v) {
      v = { x: k.x, y: k.y, s: k.s, rich: k.rich, coal: k.coal, found: k.found, hidden, shake: 0 };
      this.coalViews.set(k, v);
    }
    v.coal = k.coal;
    v.found = k.found;
    v.hidden = hidden;
    v.shake = k.shake;
    return v;
  }

  private buildingView(b: Building): BuildingView {
    let v = this.buildingViews.get(b.id);
    if (!v) {
      v = {
        id: b.id,
        kind: b.kind,
        spr: b.spr,
        x: b.x,
        y: b.y,
        fw: b.fw,
        fh: b.fh,
        built: b.built,
        lvl: b.lvl,
        build: null,
        anim: 0,
        frozen: false,
        buf: 0,
        fade: 1,
      };
      this.buildingViews.set(b.id, v);
    }
    v.kind = b.kind;
    v.spr = b.spr;
    v.x = b.x;
    v.y = b.y;
    v.fw = b.fw;
    v.fh = b.fh;
    v.built = b.built;
    v.lvl = b.lvl;
    v.anim = b.anim;
    v.frozen = b.frozen;
    v.buf = b.buf;
    const bd = b.build;
    if (bd) {
      const t = v.build ?? { first: false, toLvl: 0, startAt: 0, endAt: 0, total: 1 };
      t.first = !!bd.first;
      t.toLvl = bd.toLvl;
      t.startAt = bd.startAt;
      t.endAt = bd.endAt;
      t.total = bd.total;
      v.build = t;
    } else v.build = null;
    v.crew = this.crew.builderAt(b.id);
    return v;
  }

  private dl(y: number, k: number, o: unknown): void {
    let e = this.dlPool[this.order.length];
    if (!e) {
      e = { y, k, o };
      this.dlPool.push(e);
    } else {
      e.y = y;
      e.k = k;
      e.o = o;
    }
    this.order.push(e);
  }

  /** Prototype display list: everything standing on the ground, sorted by foot y. */
  private drawActors(g: Pen, F: FrameInfo, vis: Vis): void {
    const c = this.city;
    this.order.length = 0;
    // the builders first: the scaffolds show them only once they have walked over
    const sites = this.crewSites;
    let ns = 0;
    for (const id in c.B) {
      const bd = c.B[id]!.build;
      if (!bd) continue;
      const b = c.B[id]!;
      const s = sites[ns] ?? (sites[ns] = { id, x: 0, y: 0, fw: 0, startAt: 0, total: 0 });
      s.id = id;
      s.x = b.x;
      s.y = b.y;
      s.fw = b.fw;
      s.startAt = bd.startAt;
      s.total = bd.total;
      ns++;
    }
    sites.length = ns;
    this.crew.update(sites, maxBuilders(c), F.nowMs, F.time, F.furnaceX, F.furnaceY, this.crewBoxes);
    const yx = F.furnaceX + YARD_DX;
    const yy = F.furnaceY + YARD_DY;
    if (vis(yx, yy, 90)) this.dl(yy, 15, null);
    for (const k of this.crew.list) if (vis(k.x, k.y, 50)) this.dl(k.y, 16, k);
    for (const t of c.trees) if (vis(t.x, t.y, 150)) this.dl(t.y, 0, t);
    const drillBuilt = !!c.B.drill?.built;
    for (let i = 0; i < c.coals.length; i++) {
      const k = c.coals[i]!;
      if (k.found && vis(k.x, k.y, 80))
        this.dl(k.y, 1, this.coalView(k, drillBuilt && i === DRILL_COAL_INDEX));
    }
    for (const o of c.ices) if (!o.done && vis(o.x, o.y, 80)) this.dl(o.y, 2, o);
    for (const o of c.chests) if (vis(o.x, o.y, 60)) this.dl(o.y, 3, o);
    if (vis(c.pod.x, c.pod.y, 140)) this.dl(c.pod.y, 4, c.pod);
    for (const d of c.dens) if (vis(d.x, d.y, 120)) this.dl(d.y, 5, d);
    for (const r of c.rocks) if (vis(r.x, r.y, 50)) this.dl(r.y, 6, r);
    for (const id in c.B) {
      const b = c.B[id]!;
      if ((b.built || b.build) && vis(b.x, b.y, 320)) this.dl(b.y, 7, this.buildingView(b));
    }
    for (const t of c.tents) if (vis(t.x, t.y, 80)) this.dl(t.y, 8, t);
    for (const p of this.wall.visible(vis)) this.dl(p.y, 14, p);
    for (const w of c.workers) if (vis(w.x, w.y, 50)) this.dl(w.y, 9, this.workerViews.get(w));
    for (const e of c.enemies) if (vis(e.x, e.y, 60)) this.dl(e.y, 10, e);
    for (const m of this.fx.marchers)
      if (m.t >= 0) {
        const p = marcherPos(m);
        if (vis(p.x, p.y, 60)) this.dl(p.y, 13, m);
      }
    if (c.P.down <= 0) this.dl(c.P.y, 11, this.chief);
    const col = this.colView();
    if (col && vis(col.x, col.y - 120, 260)) this.dl(col.y, 12, col);
    this.order.sort((a, b) => a.y - b.y);
    const A = this.atlas;
    for (const it of this.order) {
      const o = it.o as never;
      switch (it.k) {
        case 0:
          drawTree(g, o, F);
          break;
        case 1:
          drawCoal(g, o, F);
          break;
        case 2:
          drawIce(g, o, F);
          break;
        case 3:
          drawChest(g, o, F);
          break;
        case 4:
          drawPod(g, o, F);
          break;
        case 5: {
          const d = it.o as { x: number; y: number };
          g.sprite(sprOf(A, 'den'), d.x, d.y);
          break;
        }
        case 6: {
          const r = it.o as { x: number; y: number; s: number };
          g.sprite(sprOf(A, 'rock'), r.x, r.y, r.s);
          break;
        }
        case 7:
          drawBuilding(g, o, F);
          break;
        case 8: {
          const t = it.o as { x: number; y: number };
          g.sprite(sprOf(A, 'tent'), t.x, t.y);
          break;
        }
        case 9:
          if (o) drawWorker(g, o, F);
          break;
        case 10:
          drawEnemyW(g, o, F);
          break;
        case 11:
          drawChief(g, o, F);
          break;
        case 12:
          drawColossus(g, o);
          break;
        case 13:
          drawMarcher(g, o, F);
          break;
        case 14:
          this.wall.draw(g, o, F.time, F.night);
          break;
        case 15:
          drawWorkbench(g, F.furnaceX + YARD_DX, F.furnaceY + YARD_DY, F.time, F.night);
          break;
        case 16:
          drawTukang(g, it.o as Tukang, F.time);
          break;
      }
    }
  }

  /** What the builders walk round: every standing building's body, and the Furnace's platform. */
  private readonly crewBoxes = (): Box[] => {
    const c = this.city;
    const out: Box[] = [];
    for (const id in c.B) {
      const b = c.B[id]!;
      if (!b.built && !b.build) continue;
      out.push(
        b.kind === 'furnace'
          ? { x0: b.x - 172, x1: b.x + 172, y0: b.y - 210, y1: b.y + 48 }
          : bodyBox(b.x, b.y, b.fw, b.kind === 'pylon' ? 70 : 125),
      );
    }
    return out;
  };

  /** The live Frost Colossus as the painters see it (null when no fight is on). */
  private colView(): ColossusView | null {
    const c = this.city;
    const a = c.col.actor;
    if (!a) return null;
    const v = this.colV;
    v.x = a.x;
    v.y = a.y;
    v.ph = a.ph;
    v.hit = a.hit;
    v.warnT = c.col.warnT;
    return v;
  }
  private readonly colV: ColossusView = { x: 0, y: 0, ph: 0, hit: 0, warnT: 0 };

  /** Cells thawed / refrozen this step: melt glow + steam, frost motes, hiss (prototype updThaw). */
  private thawVisuals(thawed: readonly number[], frozen: readonly number[]): void {
    const Z = this.Z;
    const x0 = this.cam.x - this.vw / 2 / Z - 40;
    const x1 = this.cam.x + this.vw / 2 / Z + 40;
    const y0 = this.cam.y - this.vh / 2 / Z - 40;
    const y1 = this.cam.y + this.vh / 2 / Z + 40;
    let snd = 0;
    for (const i of thawed) {
      const x = cellCX(i) * C + C / 2;
      const y = cellCY(i) * C + C / 2;
      if (x > x0 && x < x1 && y > y0 && y < y1) {
        snd++;
        this.fx.thawCell(x, y);
      }
    }
    for (const i of frozen) {
      const x = cellCX(i) * C + C / 2;
      const y = cellCY(i) * C + C / 2;
      if (x > x0 && x < x1 && y > y0 && y < y1) this.fx.freezeCell(x, y);
    }
    if (snd > 0) this.city.fx.hiss(Math.min(1, snd / 12));
  }

  private light(x: number, y: number, r: number, i: number, c: number, glow: number): void {
    const p = this.worldToScreen(x, y);
    let l = this.lights[this.lightN];
    if (!l) {
      l = { x: 0, y: 0, r: 0, i: 0, c: 0, glow: 0 };
      this.lights.push(l);
    }
    l.x = p.x;
    l.y = p.y;
    l.r = r * this.Z;
    l.i = i;
    l.c = c;
    l.glow = glow;
    this.lightN++;
  }

  /** Prototype drawLighting light list (world coordinates → screen). */
  private collectLights(night: number, ti: number): void {
    const c = this.city;
    this.lightN = 0;
    const t = c.time;
    const fl = 1 + 0.04 * Math.sin(t * 7) + 0.03 * Math.sin(t * 13);
    const on = c.fuel > 0;
    this.light(
      HX,
      HY - 60,
      (on ? (240 + c.furnace.lvl * 60) * (c.overdrive > 0 ? 1.3 : 1) : 120) * fl,
      on ? 0.95 : 0.5,
      L_FURNACE,
      on ? 0.32 : 0.08,
    );
    for (const b of c.pylons())
      if (b.built)
        this.light(b.x, b.y - 140, b.buf > 0 ? 170 * fl : 40, 0.85, L_FURNACE, b.buf > 0 ? 0.28 : 0);
    for (const b of c.towers()) if (b.built) this.light(b.x, b.y - 110, 150 * fl, 0.8, L_TOWER, 0.24);
    this.wall.lights((x, y, r) => this.light(x, y, r * fl, 0.7, L_TOWER, 0.18), this.vis);
    const B = c.B;
    for (const b of Object.values(B))
      if (b.kind === 'yard' && b.built && !b.frozen)
        yardLights(b, buildingScale('yard', b.lvl), (x, y) => this.light(x, y, 80 * fl, 0.55, L_TOWER, 0.12));
      else if (b.kind === 'camp' && b.built && !b.frozen)
        campLights(b, buildingScale('camp', b.lvl), (x, y, r) =>
          this.light(x, y, r * fl, 0.65, L_TOWER, 0.16),
        );
    for (const b of [B.sawmill, B.sawmill2, B.sawmill3])
      if (b?.built) this.light(b.x, b.y - 40, 90, 0.5, L_SAW, 0.08);
    for (const b of [B.shelter, B.shelter2]) if (b?.built) this.light(b.x, b.y - 30, 110, 0.6, L_HOUSE, 0.1);
    for (const b of [B.drill, B.drill2, B.drill3])
      if (b?.built) this.light(b.x, b.y - 50, 90, 0.55, L_WARM, 0.1);
    const P = c.P;
    this.light(P.x + (P.flip ? -12 : 12), P.y - 50, night > 0.25 || ti > 0.2 ? 160 : 100, 0.75, L_WARM, 0.18);
    if (c.seraAura > 0) this.light(P.x, P.y - 40, 220, 0.6, hexNum(GAME_DATA.heroes.sera.proj), 0.3);
    for (const tn of c.tents) this.light(tn.x, tn.y - 20, 70, 0.45, L_HOUSE, 0.06);
    for (const o of c.bolts) this.light(o.x, o.y, 46, 0.6, rgbNum(o.col), 0.22);
    for (const o of c.ices) if (!o.done) this.light(o.x, o.y - 30, 50, 0.4, L_ICE, 0.14);
    if (!c.pod.opened) this.light(c.pod.x, c.pod.y - 80, 70, 0.5, L_POD, 0.2);
    for (const o of c.chests) if (o.found && !o.opened) this.light(o.x, o.y - 20, 50, 0.4, L_CHEST, 0.16);
    for (const e of c.enemies)
      this.light(
        e.x,
        e.y - 14,
        e.kind === 'wraith' ? 80 : 34,
        0.45,
        L_BEAST,
        e.kind === 'wraith' ? 0.25 : 0.1,
      );
    for (const id of [
      'hunter',
      'hunter2',
      'hunter3',
      'lab',
      'infirmary',
      'workshop',
      'storehouse',
      'cookhouse',
      'yard',
      'coalshed',
      'wagon',
      'hall',
      'barracks',
      'herohall',
      'medtent',
      'petlodge',
    ]) {
      const b = B[id];
      if (b?.built) this.light(b.x, b.y - 40, 100, 0.55, id === 'lab' ? L_ICE : L_HOUSE, 0.1);
    }
    const col = c.col.actor;
    if (col) this.light(col.x, col.y - 130, 280, 0.65, L_ICE, 0.3);
    if (c.flash > 0) this.light(HX, HY - 80, 700 * c.flash + 200, c.flash, L_FLASH, 0.35 * c.flash);
  }

  private drawGuideEdge(g: Pen, t: { x: number; y: number }): void {
    const p = this.worldToScreen(t.x, t.y);
    const m = 46;
    const vw = this.vw;
    const vh = this.vh;
    if (p.x > m && p.y > m && p.x < vw - m && p.y < vh - m) return;
    const ang = Math.atan2(p.y - vh / 2, p.x - vw / 2);
    const ex = clamp(p.x, m, vw - m);
    const ey = clamp(p.y, m + 50, vh - m - 70);
    g.save();
    g.translate(ex, ey);
    g.rotate(ang);
    const sc = 1 + 0.1 * Math.sin(this.city.time * 6);
    g.scale(sc, sc);
    g.fillStyle = 'rgba(8,18,30,0.78)';
    g.beginPath();
    g.arc(0, 0, 20, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,170,90,0.9)';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#ffb06a';
    g.beginPath();
    g.moveTo(11, 0);
    g.lineTo(-5, -8);
    g.lineTo(-2, 0);
    g.lineTo(-5, 8);
    g.closePath();
    g.fill();
    g.restore();
  }

  private drawEnemyEdges(g: Pen): void {
    const c = this.city;
    const m = 26;
    const vw = this.vw;
    const vh = this.vh;
    const a = 0.6 + 0.4 * Math.sin(c.time * 8);
    const col = c.col.actor;
    const list: readonly { x: number; y: number; dead: boolean; raid?: boolean; kind: string }[] = col
      ? [...c.enemies, { x: col.x, y: col.y - 120, dead: false, raid: true, kind: 'wraith' }]
      : c.enemies;
    for (const e of list) {
      if (e.dead || !(e.raid || D2(e.x, e.y, c.P.x, c.P.y) < 520 * 520)) continue;
      const p = this.worldToScreen(e.x, e.y);
      if (p.x > 0 && p.y > 0 && p.x < vw && p.y < vh) continue;
      const ang = Math.atan2(p.y - vh / 2, p.x - vw / 2);
      const ex = clamp(p.x, m, vw - m);
      const ey = clamp(p.y, m + 50, vh - m - 90);
      g.save();
      g.translate(ex, ey);
      g.rotate(ang);
      g.globalAlpha = a;
      g.fillStyle = e.kind === 'wraith' ? '#ffffff' : '#9fdcff';
      g.beginPath();
      g.moveTo(e.kind === 'wraith' ? 13 : 10, 0);
      g.lineTo(-6, -7);
      g.lineTo(-2, 0);
      g.lineTo(-6, 7);
      g.closePath();
      g.fill();
      g.restore();
    }
  }
}
