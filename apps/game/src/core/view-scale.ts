/**
 * The player's own view settings, kept per device: how far the town camera is zoomed (on top of
 * the zoom that fits the screen) and how big the HUD is drawn (the CSS `--ui` scale, via `--ui-pick`).
 */
import type { KeyValueStore } from '../net/storage';

export const ZOOM_KEY = 'thawline.zoom';
export const UI_SIZE_KEY = 'thawline.uiSize';

/**
 * Town zoom range, as a multiple of the screen-fit zoom. How far out it really goes also depends
 * on the screen: see `zoomFloor`.
 */
export const ZOOM_MIN = 0.3;
export const ZOOM_MAX = 1.8;
/** One tap on the + / − buttons (or one key press). */
export const ZOOM_STEP = 1.2;
/**
 * Zoomed all the way out, the view is at most this many times the town's size across (the whole
 * town fits on screen; the frozen wilds and the whiteout fill the rest).
 */
export const WORLD_FIT = 1.8;

/** Pure: a zoom kept inside the range (1 for anything unreadable). */
export function clampZoom(z: number): number {
  return Number.isFinite(z) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) : 1;
}

/**
 * Pure: the farthest camera zoom (screen px per world px) for a `vw`×`vh` screen and a
 * `ww`×`wh` town: the view never grows past `WORLD_FIT` times the town on either side.
 */
export function zoomFloor(vw: number, vh: number, ww: number, wh: number): number {
  return Math.max(vw / (ww * WORLD_FIT), vh / (wh * WORLD_FIT));
}

/**
 * Pure: the zoom factor for one wheel event. A mouse notch (~100 px, or 3 lines) is about one
 * eighth; trackpad pinches (sent as wheel events with Ctrl held) move in small deltas, so they
 * count for more per pixel. Any one event is capped so a fast flick cannot jump the whole range.
 */
export function wheelFactor(deltaY: number, deltaMode: number, pinch: boolean): number {
  const px = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 400 : deltaY;
  const d = Math.max(-200, Math.min(200, px));
  return Math.exp(-d * (pinch ? 0.01 : 0.0013));
}

/** Pure: the zoom a pinch has reached, from where it started and how far the fingers moved. */
export function pinchZoom(startZoom: number, startDist: number, dist: number): number {
  if (!(startDist > 0) || !(dist > 0)) return clampZoom(startZoom);
  return clampZoom((startZoom * dist) / startDist);
}

export function loadZoom(store: KeyValueStore): number {
  const v = store.get(ZOOM_KEY);
  return v == null ? 1 : clampZoom(Number(v));
}

export function saveZoom(store: KeyValueStore, z: number): void {
  store.set(ZOOM_KEY, clampZoom(z).toFixed(3));
}

/** HUD sizes offered in Settings, smallest first. */
export const UI_SIZES = ['xs', 's', 'm', 'l'] as const;
export type UiSize = (typeof UI_SIZES)[number];
const UI_SCALE: Record<UiSize, number> = { xs: 0.8, s: 0.9, m: 1, l: 1.12 };

export const isUiSize = (v: unknown): v is UiSize =>
  typeof v === 'string' && (UI_SIZES as readonly string[]).includes(v);

/** Pure: the CSS `--ui` value for a HUD size (Normal for anything unknown). */
export const uiScale = (id: string): number => (isUiSize(id) ? UI_SCALE[id] : 1);

export function loadUiSize(store: KeyValueStore): UiSize {
  const v = store.get(UI_SIZE_KEY);
  return isUiSize(v) ? v : 'm';
}

export function saveUiSize(store: KeyValueStore, id: UiSize): void {
  store.set(UI_SIZE_KEY, id);
}

/**
 * Draw the HUD at this size: sets `--ui-pick` on the page root, which the CSS turns into `--ui`
 * (capped on short screens). Normal clears it back to the CSS default.
 */
export function applyUiSize(id: UiSize, root: HTMLElement = document.documentElement): void {
  if (id === 'm') root.style.removeProperty('--ui-pick');
  else root.style.setProperty('--ui-pick', String(uiScale(id)));
}
