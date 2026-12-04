/**
 * The world map screen (prototype `WM`): opening and closing, camera input (drag, pinch, wheel,
 * tap to pick), the DOM overlay (resource pills, MARCHES list, info card, zoom buttons) and,
 * online, loading the shared objects around the camera from `GET /world/view`.
 *
 * Rendering is the Pixi `MapView`; this controller feeds it a `MapFrame` every frame.
 */
import { WORLD, t } from '@thawline/content';
import { armyPower, siteId, stateSize, type GameEvent, type StateShape } from '@thawline/shared';
import { chiefPortrait } from '../render/painters';
import { beastIcon, paintScene } from '../render/map/painters';
import type { MapView, MapTerrain } from '../render/map/view';
import { protoMapOf } from '../sim/world';
import type { WorldPort } from '../net/world-port';
import { myProtection } from '../sim/pvp';
import { esc, fmtN, fmtT, icI } from './format';
import { patchHtml } from './morph';
import { power } from './model';
import { nextRaid, raidEnemyPower, whoName } from './pvp-model';
import { openMarchDialog, openRaidDialog, openRallyDialog, openRallyJoin, sendScouts } from './screens/march';
import { openReport } from './screens/report';
import type { ScreenHost } from './screens/host';
import {
  cardView,
  lootHtml as lootChips,
  mapObjects,
  marchRows,
  pickObj,
  type CardView,
  type MapObj,
} from './world-model';

const UI_TICK = 0.25;
/** Online: re-read the view this often while the map is open (ms). */
const VIEW_REFRESH_MS = 15_000;
const VIEW_DEBOUNCE_MS = 300;
/** Extra map units fetched around the visible box. */
const VIEW_MARGIN = 600;

export interface WorldMapDeps {
  host: ScreenHost;
  root: HTMLElement;
  /** The input surface over the map (drag, pinch, wheel, tap). */
  surface: HTMLElement;
  view: MapView;
  port: WorldPort;
  /** The map took over the screen (true) or gave it back to the city (false). */
  onToggle(open: boolean): void;
}

export class WorldMap {
  private isOpen = false;
  private sel: string | null = null;
  private objs: MapObj[] = [];
  private uiT = 0;
  private time = 0;
  private cardKey = '';
  /** The gathering rally the open titan card's JOIN RALLY joins. */
  private rallyId: string | null = null;
  /** The player or rival the open card's SCOUT and RAID go to. */
  private target: string | null = null;
  /** A Peace Shield or scout on its way to the server (a double tap does not pay twice). */
  private pvpBusy = false;
  private marchKey = '';
  private camSet = false;
  private hinted = false;
  private viewAt = 0;
  private viewDue = 0;
  private lastCam = '';
  private readonly ptr = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; cx: number; cy: number; moved: number } | null = null;
  private pinch: { d: number; z: number } | null = null;

  constructor(private readonly d: WorldMapDeps) {
    this.wire();
  }

  get open(): boolean {
    return this.isOpen;
  }

  private get h(): ScreenHost {
    return this.d.host;
  }

  private $(id: string): HTMLElement | null {
    return this.d.root.querySelector<HTMLElement>('#' + id);
  }

  // ------------------------------------------------------------------ open / close

  /** Prototype `WM.openMap`. */
  show(): void {
    const c = this.h.city;
    const info = c.worldInfo;
    const v = this.d.view;
    v.setTerrain(this.terrain());
    if (!this.camSet) {
      v.z = 0.8;
      v.centerOn(info.home.x, info.home.y);
      this.camSet = true;
    }
    this.isOpen = true;
    this.sel = null;
    this.$('wmap')?.classList.remove('hide');
    this.$('hud')?.classList.add('wm');
    this.$('worldDot')?.classList.add('hide');
    const sub = this.d.root.querySelector('.wm-title small');
    if (sub) sub.textContent = t('hud.wm.sub', { state: info.stateId });
    v.visible = true;
    this.d.onToggle(true);
    this.renderCard();
    this.renderUi(true);
    this.h.sfx('ui');
    this.requestView(true);
    if (!this.hinted) {
      this.hinted = true;
      this.h.toast(t('world.hint'), 'good');
    }
  }

  /** Prototype `WM.close`. */
  hide(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.sel = null;
    this.ptr.clear();
    this.drag = null;
    this.pinch = null;
    this.$('wmap')?.classList.add('hide');
    this.$('hud')?.classList.remove('wm');
    this.d.view.visible = false;
    this.d.onToggle(false);
    this.h.sfx('ui');
  }

  toggle(): void {
    if (this.isOpen) this.hide();
    else this.show();
  }

  private terrain(): MapTerrain {
    const info = this.h.city.worldInfo;
    if (!this.d.port.online) {
      const m = protoMapOf(info.seed || this.h.city.seed);
      return { kind: 'proto', seed: info.seed || this.h.city.seed, features: m.features, w: m.w, h: m.h };
    }
    const shape: StateShape = { seed: info.seed, sectorsX: info.sectorsX, sectorsY: info.sectorsY };
    const { w, h } = stateSize(shape);
    return { kind: 'state', shape, w, h, sw: WORLD.sector.w, sh: WORLD.sector.h };
  }

  // ------------------------------------------------------------------ frame

  /** Called every frame while open: render the map and refresh the overlay. */
  frame(dt: number, modalOpen: boolean): void {
    if (!this.isOpen) return;
    this.time += dt;
    const c = this.h.city;
    const now = c.now();
    this.objs = mapObjects(c.worldInfo, c.world, this.d.port);
    if (this.sel && !this.objs.some((o) => o.id === this.sel)) this.sel = null;
    if (!modalOpen)
      this.d.view.render({
        objs: this.objs,
        marches: c.world.marches,
        story: c.world.story,
        sel: this.sel,
        now,
        time: this.time,
        dt,
        myPower: armyPower(c.army.troops),
        furnaceLvl: c.furnace.lvl,
        home: {
          x: c.worldInfo.home.x,
          y: c.worldInfo.home.y,
          name: c.chiefName.trim() || t('army.profile.defaultName'),
          power: power(c),
          shield: myProtection(c) > now,
        },
        raids: c.pvp.incoming,
      });
    this.viewTick();
    this.uiT -= dt;
    if (this.uiT <= 0) {
      this.uiT = UI_TICK;
      this.renderUi(false);
    }
  }

  /** Online: fetch the view after the camera settles, and every 15 s. */
  private viewTick(): void {
    if (!this.d.port.online) return;
    const v = this.d.view;
    const cam = `${Math.round(v.cx / 200)}:${Math.round(v.cy / 200)}:${v.z.toFixed(2)}`;
    const ms = Date.now();
    if (cam !== this.lastCam) {
      this.lastCam = cam;
      this.viewDue = ms + VIEW_DEBOUNCE_MS;
    }
    if ((this.viewDue && ms >= this.viewDue) || ms - this.viewAt >= VIEW_REFRESH_MS) this.requestView(true);
  }

  /** Ask for the objects around the camera now (online). */
  requestView(now = false): void {
    if (!this.d.port.online || !this.isOpen) return;
    if (!now) {
      this.viewDue = Date.now() + VIEW_DEBOUNCE_MS;
      return;
    }
    this.viewDue = 0;
    this.viewAt = Date.now();
    void this.d.port.refresh(this.d.view.viewBox(VIEW_MARGIN));
  }

  // ------------------------------------------------------------------ overlay

  private renderUi(full: boolean): void {
    const c = this.h.city;
    const set = (id: string, v: number) => {
      const el = this.$(id);
      const s = fmtN(v);
      if (el && el.textContent !== s) el.textContent = s;
    };
    set('wmW', c.wood);
    set('wmC_', c.coal);
    set('wmM', c.meat);
    set('wmA', c.alloy);
    set('wmG', c.gems);
    const el = this.$('wmMarch');
    if (el) {
      const now = c.now();
      const rows = marchRows(c.worldInfo, c.world, this.d.port.objects(), now);
      const raid = nextRaid(c.pvp);
      const key =
        rows.map((r) => r.id + r.label + r.recall + r.leave).join('|') + c.worldInfo.slots + (raid?.id ?? '');
      const warn = raid ? t('pvp.march.incoming', { t: fmtT((raid.ta - now) / 1000) }) : '';
      const head = `<div class="mhead glass">${esc(t('march.list', { n: rows.length, max: c.worldInfo.slots }))}<span class="mraid" id="wmRaid">${warn ? ' · ' + esc(warn) : ''}</span></div>`;
      if (key !== this.marchKey) {
        this.marchKey = key;
        el.innerHTML =
          head +
          rows
            .map(
              (r) =>
                `<div class="glass mcard" data-mid="${esc(r.id)}"><span class="mi ${r.cls}">${r.glyph}</span><div class="grow"><b>${esc(r.label)}</b><div class="tbar"><i style="width:${r.pct}%"></i></div><small>${esc(r.remain)}</small></div>${r.recall || r.leave ? `<button class="btn ghost sm" data-rc="${esc(r.id)}" ${r.leave ? 'data-leave="1"' : ''}>${esc(t(r.leave ? 'rally.leave' : 'march.recall'))}</button>` : ''}</div>`,
            )
            .join('');
      } else {
        const w = this.$('wmRaid');
        const txt = warn ? ' · ' + warn : '';
        if (w && w.textContent !== txt) w.textContent = txt;
      }
      if (key === this.marchKey)
        rows.forEach((r) => {
          const card = el.querySelector<HTMLElement>(`[data-mid="${CSS.escape(r.id)}"]`);
          if (!card) return;
          const bar = card.querySelector<HTMLElement>('.tbar i');
          if (bar) bar.style.width = r.pct + '%';
          const sm = card.querySelector('small');
          if (sm && sm.textContent !== r.remain) sm.textContent = r.remain;
        });
    }
    if (this.sel && (full || this.sel === 'home' || this.uiT <= 0)) this.renderCard();
  }

  private selected(): MapObj | null {
    if (!this.sel) return null;
    return (
      this.objs.find((o) => o.id === this.sel) ??
      mapObjects(this.h.city.worldInfo, this.h.city.world, this.d.port).find((o) => o.id === this.sel) ??
      null
    );
  }

  /** The info card (prototype `WM.card`). */
  renderCard(): void {
    const el = this.$('wmCard');
    const o = this.selected();
    this.$('wmap')?.classList.toggle('card-open', !!o);
    if (!el) return;
    if (!o) {
      el.classList.add('hide');
      this.cardKey = '';
      return;
    }
    const c = this.h.city;
    const v = cardView(
      {
        c,
        info: c.worldInfo,
        D: c.world,
        now: c.now(),
        rallies: this.h.alliance.rallies(),
        scout: (id) => this.h.pvp.report(id),
      },
      o,
    );
    this.target = v.target ?? null;
    this.rallyId = v.rallyId ?? null;
    // another chief's city: their name can be reported (M8)
    if (o.k === 'city' && !o.tile.me && this.h.account.online)
      v.actions.push({ a: 'report', label: t('report.btn'), cls: 'ghost' });
    const html = cardHtml(v);
    if (html === this.cardKey) return;
    // same card, new text (a countdown, a status): patch it so a tap on a button is never lost
    const patch = this.cardKey !== '';
    this.cardKey = html;
    el.classList.remove('hide');
    if (patch && patchHtml(el, html)) return;
    el.innerHTML = html;
    this.h.fillIcons(el);
    el.querySelectorAll<HTMLCanvasElement>('canvas[data-wbeast]').forEach((cv) =>
      beastIcon(cv, cv.dataset.wbeast ?? 'wolf'),
    );
    el.querySelectorAll<HTMLCanvasElement>('canvas[data-scene-ic]').forEach((cv) =>
      paintScene(cv, Number(cv.dataset.sceneIc)),
    );
    const av = el.querySelector<HTMLCanvasElement>('#wcAv');
    if (av) chiefPortrait(av, c.army.skin);
    const x = el.querySelector<HTMLElement>('#wcX');
    if (x)
      x.onclick = () => {
        this.select(null);
      };
    // the card may be patched after this: read the action and the selection at tap time
    el.querySelectorAll<HTMLElement>('[data-wa]').forEach((b) => {
      b.onclick = () => {
        const cur = this.selected();
        if (cur) this.act(b.dataset.wa ?? '', cur);
      };
    });
  }

  select(id: string | null): void {
    this.sel = id;
    this.cardKey = '';
    this.renderCard();
  }

  /** Card buttons (prototype `WM.act`). */
  private act(a: string, o: MapObj): void {
    const h = this.h;
    if (a === 'town') return this.hide();
    if (a === 'troops') return h.openCamp();
    if (a === 'ally') return h.openAlliance();
    if (a === 'rally' && o.k === 'titan') return openRallyDialog(h, { start: o.o }, () => this.select(null));
    if (a === 'rallyJoin' && this.rallyId) {
      void openRallyJoin(h, this.rallyId);
      return;
    }
    if (a === 'read' && o.k === 'site') return h.openScene(o.ch);
    if (a === 'report' && o.k === 'city') {
      const tile = o.tile;
      return openReport(h, { kind: 'player', targetId: tile.id, name: whoName(tile) }, () => h.modal.close());
    }
    if (a === 'explore' && o.k === 'site') {
      void sendScouts(h, 'explore', siteId(o.ch)).then((ok) => ok && this.select(null));
      return;
    }
    if (a === 'dig' && o.k === 'dig') {
      void sendScouts(h, 'dig', o.id).then((ok) => ok && this.select(null));
      return;
    }
    if ((a === 'gather' || a === 'attack') && (o.k === 'node' || o.k === 'beast'))
      openMarchDialog(h, a === 'gather' ? 'gather' : 'beast', o.o, () => this.select(null));
    if (a === 'shield' && o.k === 'home') {
      if (this.pvpBusy) return;
      this.pvpBusy = true;
      void h.pvp.shield().then((until) => {
        this.pvpBusy = false;
        if (until === null) return;
        h.sfx('coin');
        h.toast(esc(t('pvp.toast.shield', { t: fmtT((until - h.city.now()) / 1000) })), 'good');
        h.save();
        this.cardKey = '';
        this.renderCard();
      });
      return;
    }
    const id = this.target;
    if (!id || (o.k !== 'city' && o.k !== 'rival')) return;
    if (a === 'scout') {
      if (this.pvpBusy) return;
      this.pvpBusy = true;
      void h.pvp.scout(id).then((r) => {
        this.pvpBusy = false;
        if (!r) return;
        h.sfx('coin');
        h.toast(esc(t('pvp.toast.scouted')), 'good');
        h.save();
        this.cardKey = '';
        this.renderCard();
      });
      return;
    }
    if (a === 'raid') {
      const c = h.city;
      const now = c.now();
      const ep =
        o.k === 'rival'
          ? raidEnemyPower(c, { kind: 'rival', r: o.r }, now)
          : raidEnemyPower(c, { kind: 'city', tile: o.tile, report: h.pvp.report(id) }, now);
      const title = o.k === 'rival' ? whoName(o.r) : whoName(o.tile);
      openRaidDialog(h, { id, x: o.x, y: o.y, title, ep }, () => this.select(null));
    }
  }

  /** Server events the map reacts to: reload the view after marches change. */
  onEvents(events: readonly GameEvent[]): void {
    if (
      events.some(
        (e) =>
          e.type === 'march.updated' ||
          e.type === 'march.done' ||
          e.type === 'report.new' ||
          e.type === 'raid.defended',
      )
    ) {
      this.marchKey = '';
      this.requestView(false);
      this.renderUi(true);
    }
  }

  /** Centre on the home city (the HOME button). */
  home(): void {
    const info = this.h.city.worldInfo;
    this.d.view.centerOn(info.home.x, info.home.y);
  }

  // ------------------------------------------------------------------ input

  private wire(): void {
    const on = (id: string, fn: () => void) => {
      const el = this.$(id);
      if (el) el.onclick = fn;
    };
    on('wmBack', () => this.hide());
    on('wmZin', () => this.d.view.zoom(1.25));
    on('wmZout', () => this.d.view.zoom(1 / 1.25));
    on('wmHome', () => this.home());
    on('wmTroops', () => this.h.openCamp());
    const m = this.$('wmMarch');
    m?.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rc]');
      if (!b) return;
      const id = b.dataset.rc ?? '';
      const leave = !!b.dataset.leave;
      const m = this.h.city.world.marches.find((x) => x.id === id);
      const lead =
        leave &&
        this.h.alliance.rallies().some((r) => r.id === m?.rid && r.leaderId === this.h.alliance.myId);
      void this.h.world.recall(id).then((ok) => {
        if (!ok) return;
        this.h.toast(esc(t(leave ? (lead ? 'rally.cancelled' : 'rally.left') : 'march.recalled')), '');
        this.marchKey = '';
        this.renderUi(true);
      });
    });
    const cv = this.d.surface;
    cv.addEventListener('pointerdown', (e) => this.down(e));
    cv.addEventListener('pointermove', (e) => this.move(e));
    cv.addEventListener('pointerup', (e) => this.up(e));
    cv.addEventListener('pointercancel', (e) => this.up(e));
    cv.addEventListener(
      'wheel',
      (e) => {
        if (!this.isOpen) return;
        e.preventDefault();
        this.d.view.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY);
      },
      { passive: false },
    );
  }

  private down(e: PointerEvent): void {
    if (!this.isOpen || this.h.modal.isOpen) return;
    try {
      this.d.surface.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic event */
    }
    this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = this.d.view;
    if (this.ptr.size === 1) this.drag = { x: e.clientX, y: e.clientY, cx: v.cx, cy: v.cy, moved: 0 };
    else {
      const [a, b] = [...this.ptr.values()];
      this.pinch = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1, z: v.z };
    }
  }

  private move(e: PointerEvent): void {
    if (!this.isOpen || !this.ptr.has(e.pointerId)) return;
    this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = this.d.view;
    if (this.ptr.size >= 2 && this.pinch) {
      const [a, b] = [...this.ptr.values()];
      const dd = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      v.zoom((this.pinch.z * dd) / this.pinch.d / v.z, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
      if (this.drag) this.drag.moved = 99;
      return;
    }
    const dr = this.drag;
    if (!dr) return;
    const dx = e.clientX - dr.x;
    const dy = e.clientY - dr.y;
    dr.moved = Math.max(dr.moved, Math.hypot(dx, dy));
    v.cx = dr.cx - dx / v.z;
    v.cy = dr.cy - dy / v.z;
    v.clampCam();
  }

  private up(e: PointerEvent): void {
    if (!this.ptr.has(e.pointerId)) return;
    this.ptr.delete(e.pointerId);
    if (this.ptr.size < 2) this.pinch = null;
    if (this.ptr.size === 0) {
      if (this.isOpen && this.drag && this.drag.moved < 7) this.tap(e.clientX, e.clientY);
      this.drag = null;
    }
  }

  /** Prototype `WM.pick`. */
  tap(sx: number, sy: number): void {
    const v = this.d.view;
    const p = v.s2w(sx, sy);
    const best = pickObj(this.objs, p.x, p.y, v.z);
    this.select(best?.id ?? null);
    if (best) this.h.sfx('ui');
  }

  /** Screen position of a map object (tests and QA). */
  screenOf(id: string): { x: number; y: number } | null {
    const o = this.objs.find((x) => x.id === id);
    if (!o) return null;
    const v = this.d.view;
    return {
      x: (o.x - v.cx) * v.z + window.innerWidth / 2,
      y: (o.y - 10 - v.cy) * v.z + window.innerHeight / 2,
    };
  }

  /** Map objects now (tests and QA). */
  get objects(): readonly MapObj[] {
    return this.objs;
  }
}

/** Info card markup (prototype `WM.card` HTML). */
export function cardHtml(v: CardView): string {
  const icon =
    v.icon.kind === 'chief'
      ? '<canvas class="wc-ic" id="wcAv" width="96" height="96"></canvas>'
      : v.icon.kind === 'beast'
        ? `<canvas class="wc-ic" data-wbeast="${esc(v.icon.t)}" width="96" height="96"></canvas>`
        : v.icon.kind === 'scene'
          ? `<canvas class="wc-ic" data-scene-ic="${v.icon.ch}" width="96" height="96"></canvas>`
          : v.icon.kind === 'city'
            ? `<span class="wc-ic2 city" style="--fc:${esc(v.icon.col)}">${esc(v.icon.tag)}</span>`
            : `<span class="wc-ic2"><canvas data-ic="${esc(v.icon.ic)}" width="48" height="48"></canvas></span>`;
  const tip = v.tip ? `<div class="wc-tip">💡 ${esc(v.tip)}</div>` : '';
  const hp = v.hp
    ? `<div class="tbar"><i style="width:${v.hp.pct.toFixed(1)}%;background:linear-gradient(90deg,#6fd0f6,#e8f8ff)"></i></div><p class="wc-sm">${esc(v.hp.text)}</p>`
    : '';
  const loot = v.loot ? `<div class="items">${lootChips(v.loot)}</div>` : '';
  const status = v.status
    ? `<div class="wc-row"><span class="pill2 ${v.status.cls}" id="wcStatus">${esc(v.status.text)}</span></div>`
    : '';
  const acts =
    (v.pill ? `<span class="pill2 ${v.pill.cls}">${esc(v.pill.text)}</span>` : '') +
    v.actions
      .map(
        (a) =>
          `<button class="btn ${a.cls} sm" data-wa="${a.a}" ${a.disabled ? 'disabled' : ''}>${esc(a.label)}${a.cost ? ` · ${icI(a.cost.ic)} ${fmtN(a.cost.n)}` : ''}</button>`,
      )
      .join('');
  return `<button class="m-close" id="wcX">✕</button><div class="wc-h">${icon}<div><div class="m-kicker">${esc(v.kicker)}</div><h3>${esc(v.title)}</h3><p>${esc(v.info)}</p></div></div>${status}${tip}${hp}${loot}<div class="row" style="justify-content:flex-start;margin-top:10px">${acts}</div>`;
}
