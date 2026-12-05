/**
 * The world map renderer (prototype `WM.render`), drawn by Pixi in place of the city while the map
 * is open.
 *
 * Layers (bottom → top): terrain sprites and the home glow · march lines and the selection ring
 * (pen) · y-sorted objects with their badges and labels (baked sprites) · animated bits (pen:
 * flames, beacons, glints, progress arcs) · march tokens and beacon glyphs (sprites) · snow (pen,
 * screen space) · vignette.
 *
 * Static object art is painted once per look into a texture (cached by key); per-frame drawing is
 * limited to what animates, so the scene stays light for software WebGL.
 */
import { Container, Sprite, Texture, type Application } from 'pixi.js';
import { t } from '@thawline/content';
import {
  armyPower,
  beastArmy,
  clamp,
  lerp,
  marchPos,
  marchProgress,
  nodeLeft,
  objUp,
  rivalPow,
  rivalShield,
  sectorOf,
  threat,
  type MarchWire,
  type StateShape,
  type WorldData,
} from '@thawline/shared';
import type { Features } from '@thawline/shared';
import type { BeastKind } from '@thawline/content';
import { fmtN } from '../../hud/format';
import {
  CITY_COL,
  THREAT_RING,
  THREAT_TEXT,
  chapterTitle,
  marchColor,
  marchGlyph,
  marchLine,
  siteLabel,
  type MapObj,
} from '../../hud/world-model';
import type { Mat } from '../geom';
import type { IconAtlas } from '../painters';
import { Pen } from '../pen';
import {
  BEAST_BOUNDS,
  CITY_BOUNDS,
  DIG_BOUNDS,
  GLYPH_BOUNDS,
  HOME_BOUNDS,
  HPBAR_BOUNDS,
  NODE_BOUNDS,
  SITE_BOUNDS,
  TITAN_BOUNDS,
  TOKEN_BOUNDS,
  badgeBounds,
  labelBounds,
  nodeIconId,
  paintBadge,
  paintBeastCamp,
  paintCity,
  paintDig,
  paintGlyph,
  paintHome,
  paintHomeGlow,
  paintHpBar,
  paintLabel,
  paintNode,
  paintSite,
  paintTitan,
  paintToken,
  paintVignette,
  type Bounds,
} from './painters';
import { TERRAIN_SCALE, paintProtoTerrain, paintSectorTerrain } from './terrain';

const TAU = Math.PI * 2;
export const Z_MIN = 0.42;
export const Z_MAX = 1.7;
/** Object art is baked at this many texels per map unit (sharp at max zoom on 2× screens). */
const OBJ_RES = 3;
const LABEL_RES = 2.5;
const BAKE_CAP = 400;
/** Online: terrain canvases kept (LRU). */
const SECTOR_CAP = 12;

/** What the map shows: the prototype map (local) or a state of sectors (online). */
export type MapTerrain =
  | { kind: 'proto'; seed: number; features: Features; w: number; h: number }
  | { kind: 'state'; shape: StateShape; w: number; h: number; sw: number; sh: number };

export interface MapFrame {
  objs: readonly MapObj[];
  marches: readonly MarchWire[];
  story: WorldData['story'];
  sel: string | null;
  /** Clock (ms) for marches and objects. */
  now: number;
  /** Animation time (s). */
  time: number;
  dt: number;
  /** Troops at home, for the beast threat ring. */
  myPower: number;
  furnaceLvl: number;
  /** `shield`: a Peace Shield or newbie protection is up (M6). */
  home: { x: number; y: number; name: string; power: number; shield?: boolean };
  /** Raids on their way to my city (M6): a red line from where they set off. */
  raids?: readonly { x: number; y: number; t0: number; ta: number }[];
  /** Starred targets ("start here"): object ids. */
  goals?: readonly string[];
  /** My alliance tag: my city's territory is drawn in its colour. */
  myTag?: string | null;
}

/** Territory colours for alliance tags without one of their own (online cities). */
const TAG_COLS = ['#ff9a5a', '#7fe0a0', '#c79bff', '#ffd36b', '#ff7aa8', '#6fd6ff', '#b7e36b', '#ffb4e0'];
const MY_TERRITORY = '#8fe3ff';
const TERRITORY_R = 240;

const tagCol = (tag: string): string => {
  let h = 0;
  for (let i = 0; i < tag.length; i++) h = (h * 33 + tag.charCodeAt(i)) >>> 0;
  return TAG_COLS[h % TAG_COLS.length]!;
};

/** A stable 0..1 number for an integer pair (storm cells). */
const cellRand = (i: number, j: number): number => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const STORM_CELL = 2400;

interface Baked {
  tex: Texture;
  b: Bounds;
}

/** Immediate-mode sprites: `put` every frame, unused ones hide at `end`. */
class SpritePool {
  readonly view = new Container();
  private items: Sprite[] = [];
  private used = 0;

  begin(): void {
    this.used = 0;
  }

  put(k: Baked, x: number, y: number, s = 1, alpha = 1): void {
    let sp = this.items[this.used];
    if (!sp) {
      sp = new Sprite();
      this.items.push(sp);
      this.view.addChild(sp);
    }
    this.used++;
    sp.visible = true;
    if (sp.texture !== k.tex) sp.texture = k.tex;
    sp.position.set(x + k.b.x * s, y + k.b.y * s);
    sp.width = k.b.w * s;
    sp.height = k.b.h * s;
    sp.alpha = alpha;
  }

  end(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i]!.visible = false;
  }
}

interface Flake {
  x: number;
  y: number;
  s: number;
  v: number;
}

export class MapView {
  readonly root = new Container();
  /** Camera: centre (map units) and zoom. */
  cx = 0;
  cy = 0;
  z = 0.8;
  private readonly low = new Container();
  private readonly lines = new Pen();
  private readonly objs = new SpritePool();
  private readonly anim = new Pen();
  private readonly top = new SpritePool();
  private readonly snow = new Pen();
  private readonly vignette: Sprite;
  private readonly glow: Sprite;
  private readonly baked = new Map<string, Baked>();
  private terrainKey = '';
  private readonly terrain = new Map<string, Sprite>();
  private flakes: Flake[] = [];
  private vw = 1;
  private vh = 1;
  private size = { w: 1, h: 1 };

  constructor(
    private readonly app: Application,
    private readonly icons: IconAtlas,
  ) {
    this.root.eventMode = 'none';
    this.root.interactiveChildren = false;
    this.root.visible = false;
    const vc = document.createElement('canvas');
    vc.width = vc.height = 256;
    paintVignette(vc);
    this.vignette = new Sprite(Texture.from(vc));
    const gc = document.createElement('canvas');
    gc.width = gc.height = 128;
    paintHomeGlow(gc);
    this.glow = new Sprite(Texture.from(gc));
    this.glow.anchor.set(0.5);
    this.root.addChild(
      this.low,
      this.lines.view,
      this.objs.view,
      this.anim.view,
      this.top.view,
      this.snow.view,
      this.vignette,
    );
    this.app.stage.addChild(this.root);
  }

  get visible(): boolean {
    return this.root.visible;
  }

  set visible(v: boolean) {
    this.root.visible = v;
  }

  // ------------------------------------------------------------------ camera

  /** Map size the camera is clamped to. */
  setSize(w: number, h: number): void {
    this.size = { w, h };
  }

  s2w(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.vw / 2) / this.z + this.cx, y: (sy - this.vh / 2) / this.z + this.cy };
  }

  /** Map units visible now (for view requests). */
  viewBox(margin = 0): { x: number; y: number; w: number; h: number } {
    const hw = this.vw / 2 / this.z + margin;
    const hh = this.vh / 2 / this.z + margin;
    return { x: this.cx - hw, y: this.cy - hh, w: hw * 2, h: hh * 2 };
  }

  clampCam(): void {
    this.vw = Math.max(1, window.innerWidth);
    this.vh = Math.max(1, window.innerHeight);
    const { w: MW, h: MH } = this.size;
    const hw = this.vw / 2 / this.z;
    const hh = this.vh / 2 / this.z;
    this.cx = clamp(this.cx, Math.min(hw, MW / 2), Math.max(MW - hw, MW / 2));
    this.cy = clamp(this.cy, Math.min(hh, MH / 2), Math.max(MH - hh, MH / 2));
  }

  /** Prototype `WM.zoom`: zoom by `f` around a screen point (the centre by default). */
  zoom(f: number, sx?: number, sy?: number): void {
    const px = sx ?? this.vw / 2;
    const py = sy ?? this.vh / 2;
    const a = this.s2w(px, py);
    this.z = clamp(this.z * f, Z_MIN, Z_MAX);
    const b = this.s2w(px, py);
    this.cx += a.x - b.x;
    this.cy += a.y - b.y;
    this.clampCam();
  }

  centerOn(x: number, y: number): void {
    this.cx = x;
    this.cy = y;
    this.clampCam();
  }

  // ------------------------------------------------------------------ baking

  private bake(key: string, b: Bounds, res: number, paint: (g: CanvasRenderingContext2D) => void): Baked {
    const hit = this.baked.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(b.w * res));
    c.height = Math.max(1, Math.ceil(b.h * res));
    const g = c.getContext('2d');
    if (g) {
      g.scale(res, res);
      g.translate(-b.x, -b.y);
      paint(g);
    }
    const k: Baked = { tex: Texture.from(c), b };
    this.baked.set(key, k);
    if (this.baked.size > BAKE_CAP) {
      const [oldKey, old] = this.baked.entries().next().value!;
      this.baked.delete(oldKey);
      old.tex.destroy(true);
    }
    return k;
  }

  private badge(txt: string, col: string): Baked {
    return this.bake(`b|${txt}|${col}`, badgeBounds(txt), LABEL_RES, (g) => paintBadge(g, txt, col));
  }

  private label(txt: string, col: string, sub?: string, subCol?: string): Baked {
    return this.bake(`l|${txt}|${col}|${sub ?? ''}|${subCol ?? ''}`, labelBounds(txt, sub), LABEL_RES, (g) =>
      paintLabel(g, txt, col, sub, subCol),
    );
  }

  /** A chief's city (rival or player) with its banner colour, under a Peace Shield bubble or not. */
  private city(col: string, shield: boolean): Baked {
    return this.bake(`ci|${col}|${shield}`, CITY_BOUNDS, OBJ_RES, (g) => paintCity(g, col, shield));
  }

  /** A march token sprite (the HUD list reuses the colours). */
  private token(col: string, glyph: string): Baked {
    return this.bake(`t|${col}|${glyph}`, TOKEN_BOUNDS, OBJ_RES, (g) => paintToken(g, col, glyph));
  }

  // ------------------------------------------------------------------ terrain

  /** Use this map's terrain (repaints only when it changes). */
  setTerrain(tr: MapTerrain): void {
    const key =
      tr.kind === 'proto' ? `p:${tr.seed}` : `s:${tr.shape.seed}:${tr.shape.sectorsX}x${tr.shape.sectorsY}`;
    this.setSize(tr.w, tr.h);
    this.current = tr;
    if (key === this.terrainKey) return;
    this.terrainKey = key;
    for (const s of this.terrain.values()) {
      s.destroy({ texture: true, textureSource: true });
    }
    this.terrain.clear();
    this.low.removeChildren();
    this.low.addChild(this.glow);
  }

  private current: MapTerrain | null = null;

  private terrainFrame(): void {
    const tr = this.current;
    if (!tr) return;
    if (tr.kind === 'proto') {
      if (!this.terrain.has('p')) {
        const sp = new Sprite(Texture.from(paintProtoTerrain(tr.seed, tr.features, tr.w, tr.h)));
        sp.scale.set(1 / TERRAIN_SCALE);
        this.terrain.set('p', sp);
        this.low.addChildAt(sp, 0);
      }
      return;
    }
    // online: the sectors in view; at most one new sector painted per frame
    const b = this.viewBox(80);
    const a = sectorOf(Math.max(0, b.x), Math.max(0, b.y));
    const z = sectorOf(Math.min(tr.w - 1, b.x + b.w), Math.min(tr.h - 1, b.y + b.h));
    let painted = false;
    const want = new Set<string>();
    for (let sy = Math.max(0, a.sy); sy <= Math.min(tr.shape.sectorsY - 1, z.sy); sy++)
      for (let sx = Math.max(0, a.sx); sx <= Math.min(tr.shape.sectorsX - 1, z.sx); sx++) {
        const k = `${sx}.${sy}`;
        want.add(k);
        const hit = this.terrain.get(k);
        if (hit) {
          // keep recently seen sectors at the end (LRU order)
          this.terrain.delete(k);
          this.terrain.set(k, hit);
          continue;
        }
        if (painted) continue;
        painted = true;
        const sp = new Sprite(Texture.from(paintSectorTerrain(tr.shape, sx, sy, tr.sw, tr.sh)));
        sp.scale.set(1 / TERRAIN_SCALE);
        sp.position.set(sx * tr.sw, sy * tr.sh);
        this.terrain.set(k, sp);
        this.low.addChildAt(sp, 0);
      }
    while (this.terrain.size > SECTOR_CAP) {
      const [k, sp] = this.terrain.entries().next().value!;
      if (want.has(k)) break;
      this.terrain.delete(k);
      sp.destroy({ texture: true, textureSource: true });
    }
  }

  // ------------------------------------------------------------------ frame

  render(f: MapFrame): void {
    this.clampCam();
    const { vw, vh, z } = this;
    const ox = vw / 2 - this.cx * z;
    const oy = vh / 2 - this.cy * z;
    for (const c of [this.low, this.objs.view, this.top.view]) {
      c.scale.set(z);
      c.position.set(ox, oy);
    }
    const base: Mat = [z, 0, 0, z, ox, oy];
    this.terrainFrame();
    const tm = f.time;
    const fs = 1 / Math.max(0.55, z);
    const vis = (x: number, y: number, m: number) => {
      const sx = (x - this.cx) * z + vw / 2;
      const sy = (y - this.cy) * z + vh / 2;
      return sx > -m && sy > -m && sx < vw + m && sy < vh + m;
    };

    // home glow
    this.glow.position.set(f.home.x, f.home.y);
    this.glow.width = this.glow.height = 520;

    // march lines and the selection ring
    const g = this.lines;
    g.begin(base);
    this.territory(g, f, vis);
    for (const m of f.marches) {
      g.strokeStyle = marchLine(m.k);
      g.lineWidth = 3 * fs;
      g.setLineDash([10 * fs, 8 * fs]);
      g.lineDashOffset = -tm * 40;
      g.beginPath();
      g.moveTo(m.hx, m.hy);
      g.lineTo(m.x, m.y - 10);
      g.stroke();
      g.setLineDash([]);
    }
    // raids on my city (prototype `S.raid`: red, faster dashes, from the raider to home)
    for (const r of f.raids ?? []) {
      g.strokeStyle = 'rgba(255,70,90,.95)';
      g.lineWidth = 3.5 * fs;
      g.setLineDash([12 * fs, 8 * fs]);
      g.lineDashOffset = -tm * 60;
      g.beginPath();
      g.moveTo(r.x, r.y);
      g.lineTo(f.home.x, f.home.y);
      g.stroke();
      g.setLineDash([]);
    }
    const sel = f.sel ? f.objs.find((o) => o.id === f.sel) : null;
    if (sel && vis(sel.x, sel.y, 160)) {
      const big =
        sel.k === 'titan'
          ? [70, 24]
          : sel.k === 'home'
            ? [78, 26]
            : sel.k === 'rival' || sel.k === 'city'
              ? [50, 18]
              : [34, 12];
      g.strokeStyle = `rgba(255,220,150,${0.6 + 0.3 * Math.sin(tm * 6)})`;
      g.lineWidth = 3 * fs;
      g.beginPath();
      g.ellipse(sel.x, sel.y + (sel.k === 'home' ? 6 : 4), big[0]!, big[1]!, 0, 0, TAU);
      g.stroke();
    }
    g.end();

    // objects (y-sorted), animated bits, tokens
    const a = this.anim;
    a.begin(base);
    this.objs.begin();
    this.top.begin();
    const working = new Map<string, MarchWire>();
    for (const m of f.marches) if (m.st === 'work') working.set(m.tid, m);
    const list = [...f.objs].sort((p, q) => p.y - q.y);
    const goals = new Set(f.goals ?? []);
    for (const o of list) {
      if (!vis(o.x, o.y, 140)) continue;
      this.drawObj(o, f, fs, working);
      if (goals.has(o.id)) this.goal(o.x, o.y, tm, fs);
    }
    this.caravans(list, tm, vis);
    this.storms(tm, vis);
    for (const m of f.marches) {
      const p = marchPos(m as never, f.now);
      const x = lerp(m.hx, m.x, p);
      const y = lerp(m.hy, m.y - 10, p);
      if (!vis(x, y, 40)) continue;
      const s = fs * (m.st === 'work' ? 1 + 0.08 * Math.sin(tm * 8) : 1);
      this.top.put(this.token(marchColor(m.k), marchGlyph(m.k)), x, y, s);
    }
    for (const r of f.raids ?? []) {
      const p = clamp((f.now - r.t0) / Math.max(1, r.ta - r.t0), 0, 1);
      const x = lerp(r.x, f.home.x, p);
      const y = lerp(r.y, f.home.y, p);
      if (vis(x, y, 40)) this.top.put(this.token('#ff5a6e', '⚔'), x, y, fs);
    }
    this.objs.end();
    this.top.end();
    a.end();

    // snow (screen space) and vignette
    const sn = this.snow;
    sn.begin();
    if (this.flakes.length < 110)
      for (let i = 0; i < 110; i++)
        this.flakes.push({
          x: Math.random() * vw,
          y: Math.random() * vh,
          s: Math.random() * 1.8 + 0.6,
          v: Math.random() * 30 + 20,
        });
    sn.fillStyle = 'rgba(255,255,255,.7)';
    const dt = f.dt;
    for (const fl of this.flakes) {
      fl.y += fl.v * dt;
      fl.x += Math.sin(tm + fl.s * 4) * 12 * dt - 8 * dt;
      if (fl.y > vh) fl.y = -4;
      if (fl.x < 0) fl.x = vw;
      sn.beginPath();
      sn.arc(fl.x, fl.y, fl.s, 0, TAU);
      sn.fill();
    }
    sn.end();
    this.vignette.width = vw;
    this.vignette.height = vh;
  }

  /**
   * Alliance territory: a soft area around every city of a tag (one path per tag, so overlaps do
   * not darken), mine in ice blue.
   */
  private territory(g: Pen, f: MapFrame, vis: (x: number, y: number, m: number) => boolean): void {
    const byTag = new Map<string, { col: string; pts: { x: number; y: number }[] }>();
    const add = (tag: string, col: string, x: number, y: number) => {
      if (!vis(x, y, TERRITORY_R + 60)) return;
      const e = byTag.get(tag) ?? { col, pts: [] };
      e.pts.push({ x, y });
      byTag.set(tag, e);
    };
    for (const o of f.objs) {
      if (o.k === 'rival') add(o.r.tag, o.r.col, o.x, o.y);
      else if (o.k === 'city' && o.tile.tag)
        add(o.tile.tag, o.tile.tag === f.myTag ? MY_TERRITORY : tagCol(o.tile.tag), o.x, o.y);
    }
    if (f.myTag) add(f.myTag, MY_TERRITORY, f.home.x, f.home.y);
    const r = TERRITORY_R;
    const N = 56;
    for (const { col, pts } of byTag.values()) {
      g.fillStyle = col;
      g.globalAlpha = 0.07;
      for (const p of pts) {
        g.beginPath();
        g.ellipse(p.x, p.y, r, r * 0.72, 0, 0, TAU);
        g.fill();
      }
      // the border of the union: the stretches of each rim no other city of the tag covers
      g.globalAlpha = 0.55;
      g.strokeStyle = col;
      g.lineWidth = 2.5;
      g.setLineDash([14, 9]);
      for (const p of pts) {
        const inside = (x: number, y: number) =>
          pts.some((q) => q !== p && ((x - q.x) / r) ** 2 + ((y - q.y) / (r * 0.72)) ** 2 < 1);
        g.beginPath();
        let open = false;
        for (let i = 0; i <= N; i++) {
          const an = (i / N) * TAU;
          const x = p.x + Math.cos(an) * r;
          const y = p.y + Math.sin(an) * r * 0.72;
          if (inside(x, y)) open = false;
          else if (open) g.lineTo(x, y);
          else {
            g.moveTo(x, y);
            open = true;
          }
        }
        g.stroke();
      }
      g.setLineDash([]);
      g.globalAlpha = 1;
    }
  }

  /** Chimney smoke over a chief's city. */
  private smoke(x: number, y: number, tm: number): void {
    const a = this.anim;
    for (let i = 0; i < 2; i++) {
      const p = (tm * 0.35 + i / 2 + x * 0.001) % 1;
      a.fillStyle = `rgba(225,232,240,${(0.32 * (1 - p)).toFixed(3)})`;
      a.beginPath();
      a.arc(x + 6 + p * 12, y - 34 - p * 30, 4 + p * 8, 0, TAU);
      a.fill();
    }
  }

  /** A starred target: a pulsing gold ring and a "start here" tag. */
  private goal(x: number, y: number, tm: number, fs: number): void {
    const a = this.anim;
    const p = 0.5 + 0.5 * Math.sin(tm * 3.2);
    a.strokeStyle = `rgba(255,214,110,${(0.55 + 0.35 * p).toFixed(3)})`;
    a.lineWidth = 3 * fs;
    a.beginPath();
    a.ellipse(x, y + 4, 38 + 5 * p, 15 + 2 * p, 0, 0, TAU);
    a.stroke();
    this.top.put(this.badge(t('world.suggest'), '#ffd36b'), x, y - 54 - 4 * p, fs);
  }

  /**
   * Sledge caravans going between the cities and resources on screen (scenery: no march of anyone's
   * troops), each trip 40 s along a faint trail.
   */
  private caravans(
    list: readonly MapObj[],
    tm: number,
    vis: (x: number, y: number, m: number) => boolean,
  ): void {
    const towns = list.filter(
      (o) => (o.k === 'city' || o.k === 'rival' || o.k === 'home') && vis(o.x, o.y, 400),
    );
    const spots = list.filter((o) => o.k === 'node' && vis(o.x, o.y, 400));
    if (!towns.length || !spots.length) return;
    const a = this.anim;
    const n = Math.min(4, towns.length + spots.length - 1);
    for (let i = 0; i < n; i++) {
      const phase = tm / 40 + i * 0.29;
      const trip = Math.floor(phase);
      const p = phase - trip;
      const from = towns[(trip * 3 + i * 7) % towns.length]!;
      const to = spots[(trip * 5 + i * 3) % spots.length]!;
      // there and back: out in the first half, home in the second
      const k = p < 0.5 ? p * 2 : 2 - p * 2;
      const x = lerp(from.x, to.x, k);
      const y = lerp(from.y + 12, to.y + 12, k);
      a.strokeStyle = 'rgba(120,140,160,.22)';
      a.lineWidth = 2;
      a.setLineDash([3, 9]);
      a.beginPath();
      a.moveTo(from.x, from.y + 12);
      a.lineTo(to.x, to.y + 12);
      a.stroke();
      a.setLineDash([]);
      const dir = Math.sign((p < 0.5 ? to.x - from.x : from.x - to.x) || 1);
      a.fillStyle = 'rgba(10,20,30,.25)';
      a.beginPath();
      a.ellipse(x, y + 4, 11, 3.5, 0, 0, TAU);
      a.fill();
      a.fillStyle = '#6d5238';
      a.fillRect(x - 8, y - 4, 13, 6);
      a.fillStyle = '#e9eef3';
      a.fillRect(x - 7, y - 8, 9, 4);
      a.fillStyle = '#3b4b5c';
      for (let d = 0; d < 2; d++) {
        a.beginPath();
        a.arc(x + dir * (11 + d * 6), y - 1 + Math.sin(tm * 10 + d) * 0.8, 2.2, 0, TAU);
        a.fill();
      }
    }
  }

  /** Blizzards drifting across the map: soft white patches with streaks, here and there. */
  private storms(tm: number, vis: (x: number, y: number, m: number) => boolean): void {
    const a = this.anim;
    const i0 = Math.floor(this.cx / STORM_CELL);
    const j0 = Math.floor(this.cy / STORM_CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++)
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        if ((i + j) % 2 !== 0) continue;
        const r = cellRand(i, j);
        const span = STORM_CELL + 1200;
        const x = i * STORM_CELL - 600 + ((tm * 16 + r * span) % span);
        const y = j * STORM_CELL + STORM_CELL * (0.3 + 0.4 * r) + Math.sin(tm * 0.07 + r * 9) * 160;
        if (!vis(x, y, 520)) continue;
        const rad = 340 + r * 140;
        const gr = a.createRadialGradient(x, y, 10, x, y, rad);
        gr.addColorStop(0, 'rgba(240,248,255,.42)');
        gr.addColorStop(0.6, 'rgba(230,242,252,.22)');
        gr.addColorStop(1, 'rgba(230,242,252,0)');
        a.fillStyle = gr;
        a.beginPath();
        a.ellipse(x, y, rad, rad * 0.62, 0, 0, TAU);
        a.fill();
        a.strokeStyle = 'rgba(255,255,255,.5)';
        a.lineWidth = 2;
        for (let s = 0; s < 22; s++) {
          const q = (tm * 0.9 + s / 22 + r) % 1;
          const sx = x - rad * 0.7 + ((s * 97) % (rad * 1.4));
          const sy = y - rad * 0.4 + q * rad * 0.8;
          a.beginPath();
          a.moveTo(sx, sy);
          a.lineTo(sx - 14, sy + 7);
          a.stroke();
        }
      }
  }

  private drawObj(o: MapObj, f: MapFrame, fs: number, working: Map<string, MarchWire>): void {
    const a = this.anim;
    const tm = f.time;
    const P = this.objs;
    switch (o.k) {
      case 'node': {
        const w = o.o;
        const left = nodeLeft(w, f.now);
        const tt = w.t ?? 'wood';
        const icon = this.icons[nodeIconId(tt) as keyof IconAtlas];
        P.put(
          this.bake(`n|${tt}`, NODE_BOUNDS, OBJ_RES, (g) => paintNode(g, tt, icon)),
          o.x,
          o.y,
          1,
          left > 0 ? 1 : 0.45,
        );
        if (tt === 'alloy') {
          a.globalAlpha = left > 0 ? 1 : 0.45;
          a.fillStyle = `rgba(180,230,255,${0.4 + 0.3 * Math.sin(tm * 3)})`;
          a.beginPath();
          a.arc(o.x + 12, o.y - 28, 3, 0, TAU);
          a.fill();
          a.globalAlpha = 1;
        }
        P.put(this.badge(t('world.lv', { lv: w.lv }), '#d8f2ff'), o.x, o.y + 16, fs);
        const busy = working.get(w.id);
        if (busy) {
          a.strokeStyle = '#3fb0f0';
          a.lineWidth = 4 * fs;
          a.beginPath();
          const p = marchProgress(busy as never, f.now);
          a.arc(o.x, o.y - 16, 30, -Math.PI / 2, -Math.PI / 2 + Math.max(0.01, p) * TAU);
          a.stroke();
        }
        return;
      }
      case 'beast': {
        const w = o.o;
        const up = objUp(w, f.now);
        const bt = (w.t ?? 'wolf') as BeastKind;
        const th = threat(f.myPower, armyPower(beastArmy(bt, w.lv)));
        const ring = THREAT_RING[th];
        P.put(
          this.bake(`be|${bt}|${ring}`, BEAST_BOUNDS, OBJ_RES, (g) => paintBeastCamp(g, bt, ring)),
          o.x,
          o.y,
          1,
          up ? 1 : 0.4,
        );
        P.put(this.badge(t('world.lv', { lv: w.lv }), up ? THREAT_TEXT[th] : '#9ab3c7'), o.x, o.y + 14, fs);
        return;
      }
      case 'titan': {
        const w = o.o;
        const bob = Math.sin(tm * 1.4) * 3;
        P.put(this.bake('ti', TITAN_BOUNDS, OBJ_RES, paintTitan), o.x, o.y + bob);
        a.fillStyle = `rgba(120,230,255,${0.7 + 0.3 * Math.sin(tm * 4)})`;
        a.fillRect(o.x - 12, o.y + bob - 106, 8, 5);
        a.fillRect(o.x + 4, o.y + bob - 106, 8, 5);
        const max = Math.max(1, Math.round(4e5 * Math.pow(1.8, w.lv - 1)));
        const pct = clamp((w.hp ?? max) / max, 0, 1);
        P.put(
          this.bake(`hp|${pct.toFixed(2)}`, HPBAR_BOUNDS, OBJ_RES, (g) => paintHpBar(g, pct)),
          o.x,
          o.y,
        );
        P.put(this.label(t('world.titan.label', { lv: w.lv }), '#cfeeff'), o.x, o.y + 36, fs);
        return;
      }
      case 'dig': {
        const w = o.o;
        if (!objUp(w, f.now) || w.occ) return;
        P.put(this.bake('dg', DIG_BOUNDS, OBJ_RES, paintDig), o.x, o.y);
        const p = (tm * 1.3 + o.x * 0.01) % 1;
        a.fillStyle = `rgba(255,240,180,${1 - p})`;
        a.beginPath();
        a.arc(o.x + 6, o.y - 10 - p * 6, 2.5 + p * 2, 0, TAU);
        a.fill();
        return;
      }
      case 'site': {
        const { st, sub } = siteLabel({ story: f.story }, { ch: o.ch, x: o.x, y: o.y }, f.furnaceLvl);
        const done = st === 'done';
        P.put(
          this.bake(`si|${done}`, SITE_BOUNDS, OBJ_RES, (g) => paintSite(g, done)),
          o.x,
          o.y,
        );
        if (st === 'open' || st === 'ready') {
          const p = 0.5 + 0.5 * Math.sin(tm * 3);
          a.fillStyle = `rgba(255,210,122,${0.35 + 0.4 * p})`;
          a.beginPath();
          a.arc(o.x, o.y - 56, 8 + 4 * p, 0, TAU);
          a.fill();
          const ch = st === 'ready' ? '!' : '?';
          this.top.put(
            this.bake(`gl|${ch}`, GLYPH_BOUNDS, OBJ_RES, (g) => paintGlyph(g, ch)),
            o.x,
            o.y - 56,
          );
        }
        P.put(this.label(chapterTitle(o.ch), done ? '#9ab3c7' : '#ffe2a8', sub), o.x, o.y + 20, fs);
        return;
      }
      case 'rival': {
        const r = o.r;
        const sh = rivalShield(r, f.now);
        P.put(this.city(r.col, sh), o.x, o.y);
        const pow = rivalPow(r, f.home.power, f.now);
        const th = THREAT_TEXT[threat(f.home.power, pow)];
        P.put(this.label(`[${r.tag}] ${r.name}`, r.col, '⚔ ' + fmtN(pow), th), o.x, o.y + 26, fs);
        this.smoke(o.x, o.y, tm);
        return;
      }
      case 'city': {
        const tl = o.tile;
        P.put(this.city(CITY_COL, tl.protectedUntil > f.now), o.x, o.y);
        const name = tl.tag ? `[${tl.tag}] ${tl.name}` : tl.name;
        const th = THREAT_TEXT[threat(f.home.power, tl.power)];
        P.put(this.label(name, '#d8f2ff', '⚔ ' + fmtN(tl.power), th), o.x, o.y + 26, fs);
        this.smoke(o.x, o.y, tm);
        return;
      }
      case 'home': {
        const { x, y } = o;
        P.put(this.bake('ho', HOME_BOUNDS, OBJ_RES, paintHome), x, y);
        const fl = 0.7 + 0.3 * Math.sin(tm * 9);
        const fg = a.createRadialGradient(x, y - 30, 2, x, y - 30, 46);
        fg.addColorStop(0, `rgba(255,200,120,${(0.7 * fl).toFixed(3)})`);
        fg.addColorStop(1, 'rgba(255,140,60,0)');
        a.fillStyle = fg;
        a.beginPath();
        a.arc(x, y - 30, 46, 0, TAU);
        a.fill();
        a.fillStyle = '#ffe2a8';
        a.beginPath();
        a.ellipse(x, y - 28, 6, 9 * fl, 0, 0, TAU);
        a.fill();
        for (let i = 0; i < 3; i++) {
          const p = (tm * 0.4 + i / 3) % 1;
          a.fillStyle = `rgba(230,235,240,${(0.4 * (1 - p)).toFixed(3)})`;
          a.beginPath();
          a.arc(x + 8 + p * 16, y - 58 - p * 40, 6 + p * 10, 0, TAU);
          a.fill();
        }
        if (f.home.shield) {
          // Peace Shield bubble over my city (the prototype drew one on shielded rivals only)
          const k = 0.75 + 0.25 * Math.sin(tm * 2.4);
          a.fillStyle = `rgba(120,210,255,${(0.14 * k).toFixed(3)})`;
          a.strokeStyle = `rgba(170,230,255,${(0.7 * k).toFixed(3)})`;
          a.lineWidth = 2;
          a.beginPath();
          a.ellipse(x, y - 14, 78, 66, 0, Math.PI, 0);
          a.lineTo(x + 78, y - 4);
          a.ellipse(x, y - 4, 78, 22, 0, 0, Math.PI);
          a.closePath();
          a.fill();
          a.stroke();
        }
        P.put(
          this.label(f.home.name, '#ffcf9f', t('world.home.label', { n: fmtN(f.home.power) })),
          x,
          y + 34,
          fs,
        );
        return;
      }
    }
  }
}
