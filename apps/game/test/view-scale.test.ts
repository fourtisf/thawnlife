import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  UI_SIZES,
  ZOOM_MAX,
  ZOOM_MIN,
  WORLD_FIT,
  ZOOM_STEP,
  applyUiSize,
  clampZoom,
  isUiSize,
  loadUiSize,
  loadZoom,
  pinchZoom,
  saveUiSize,
  saveZoom,
  uiScale,
  wheelFactor,
  zoomFloor,
} from '../src/core/view-scale';
import { Input, type ZoomControl } from '../src/core/input';
import { memoryStore } from '../src/net/storage';
import type { City } from '../src/sim/city';
import type { Hud } from '../src/hud/controller';

describe('town zoom', () => {
  it('stays inside the range and survives junk', () => {
    expect(clampZoom(1.3)).toBe(1.3);
    expect(clampZoom(9)).toBe(ZOOM_MAX);
    expect(clampZoom(0.1)).toBe(ZOOM_MIN);
    expect(clampZoom(NaN)).toBe(1);
    expect(clampZoom(Infinity)).toBe(1);
  });

  it('zooms in on wheel up, out on wheel down, a little per mouse notch', () => {
    const up = wheelFactor(-100, 0, false);
    const down = wheelFactor(100, 0, false);
    expect(up).toBeGreaterThan(1);
    expect(down).toBeLessThan(1);
    expect(up * down).toBeCloseTo(1, 9);
    expect(up).toBeLessThan(ZOOM_STEP);
    // line mode (Firefox) is about the same as pixel mode for one notch
    expect(wheelFactor(-3, 1, false)).toBeCloseTo(up, 1);
    // a huge flick is capped
    expect(wheelFactor(-100000, 0, false)).toBe(wheelFactor(-200, 0, false));
    // a trackpad pinch (Ctrl + small deltas) still moves a useful amount
    expect(wheelFactor(-10, 0, true)).toBeGreaterThan(wheelFactor(-10, 0, false));
  });

  it('goes out until the whole town fits, on any screen shape', () => {
    // a wide PC window: the town's width decides; a tall phone: its height does
    const wide = zoomFloor(1920, 890, 2496, 1872);
    expect(1920 / wide).toBeCloseTo(2496 * WORLD_FIT);
    expect(890 / wide).toBeGreaterThan(1872);
    const tall = zoomFloor(390, 844, 2496, 1872);
    expect(844 / tall).toBeCloseTo(1872 * WORLD_FIT);
    // so the old limit (0.65 of the screen-fit zoom, 1.12 on that PC) was well short of it
    expect(wide).toBeLessThan(1.12 * 0.65 * 0.75);
  });

  it('follows the fingers in a pinch', () => {
    expect(pinchZoom(1, 100, 150)).toBeCloseTo(1.5);
    expect(pinchZoom(1, 100, 80)).toBeCloseTo(0.8);
    expect(pinchZoom(1, 100, 1000)).toBe(ZOOM_MAX);
    expect(pinchZoom(1.2, 0, 50)).toBe(1.2);
  });

  it('is kept on the device', () => {
    const s = memoryStore();
    expect(loadZoom(s)).toBe(1);
    saveZoom(s, 1.4);
    expect(loadZoom(s)).toBeCloseTo(1.4);
    saveZoom(s, 50);
    expect(loadZoom(s)).toBe(ZOOM_MAX);
    s.set('thawline.zoom', 'nonsense');
    expect(loadZoom(s)).toBe(1);
  });
});

describe('HUD size', () => {
  it('offers smaller and bigger sizes around Normal', () => {
    const scales = UI_SIZES.map(uiScale);
    expect([...scales].sort((a, b) => a - b)).toEqual(scales);
    expect(uiScale('m')).toBe(1);
    expect(scales[0]).toBeLessThan(1);
    expect(scales.at(-1)).toBeGreaterThan(1);
    expect(uiScale('huge')).toBe(1);
    expect(isUiSize('l')).toBe(true);
    expect(isUiSize('toString')).toBe(false);
  });

  it('is kept on the device, Normal by default', () => {
    const s = memoryStore();
    expect(loadUiSize(s)).toBe('m');
    saveUiSize(s, 'xs');
    expect(loadUiSize(s)).toBe('xs');
    s.set('thawline.uiSize', 'giant');
    expect(loadUiSize(s)).toBe('m');
  });

  it('sets the CSS pick on the page root, Normal clears it', () => {
    const props = new Map<string, string>();
    const root = {
      style: {
        setProperty: (k: string, v: string) => props.set(k, v),
        removeProperty: (k: string) => props.delete(k),
      },
    } as unknown as HTMLElement;
    applyUiSize('l', root);
    expect(props.get('--ui-pick')).toBe(String(uiScale('l')));
    applyUiSize('m', root);
    expect(props.has('--ui-pick')).toBe(false);
  });
});

describe('Input: pinch, wheel and keys zoom the town', () => {
  const g = globalThis as unknown as { window?: unknown; document?: unknown };
  let saved: { window?: unknown; document?: unknown };
  let canvas: EventTarget & { setPointerCapture(id: number): void };
  let zoom: { zoom: number; saves: number; range: ZoomControl['range']; setZoom: ZoomControl['setZoom'] };
  let city: { input: { ix: number; iy: number } };
  let input: Input;
  const hud = {
    paused: false,
    mapOpen: false,
    isStarted: true,
    modal: { onOpen: null as null | (() => void) },
  };

  const ptr = (type: string, id: number, x: number, y = 300) =>
    canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: id, clientX: x, clientY: y }));

  beforeEach(() => {
    saved = { window: g.window, document: g.document };
    g.window = new EventTarget();
    g.document = { getElementById: () => null };
    canvas = Object.assign(new EventTarget(), { setPointerCapture: () => {} });
    zoom = {
      zoom: 1,
      range: { min: ZOOM_MIN, max: ZOOM_MAX },
      saves: 0,
      setZoom(z, save = true) {
        this.zoom = clampZoom(z);
        if (save) this.saves++;
      },
    };
    city = { input: { ix: 0, iy: 0 } };
    hud.paused = hud.mapOpen = false;
    input = new Input(
      canvas as unknown as HTMLCanvasElement,
      city as unknown as City,
      hud as unknown as Hud,
      zoom,
    );
  });

  afterEach(() => {
    input.destroy();
    g.window = saved.window;
    g.document = saved.document;
  });

  it('one finger walks; a second finger stops walking and pinches the zoom', () => {
    ptr('pointerdown', 1, 100);
    ptr('pointermove', 1, 160);
    input.update();
    expect(city.input.ix).toBeGreaterThan(0);
    ptr('pointerdown', 2, 200);
    input.update();
    expect(city.input.ix).toBe(0);
    // fingers 40 px apart (160 → 200) spread to 60 px: the zoom grows by half
    ptr('pointermove', 2, 220);
    expect(zoom.zoom).toBeCloseTo(1.5);
    // and back together to 30 px: three quarters of the starting zoom
    ptr('pointermove', 2, 190);
    expect(zoom.zoom).toBeCloseTo(0.75);
    expect(zoom.saves).toBe(0);
    // lifting a finger ends the pinch and saves once; the finger left down does not walk
    ptr('pointerup', 2, 190);
    expect(zoom.saves).toBe(1);
    ptr('pointermove', 1, 40);
    input.update();
    expect(city.input.ix).toBe(0);
    const z = zoom.zoom;
    ptr('pointermove', 1, 10);
    expect(zoom.zoom).toBe(z);
  });

  it('the wheel and the + / − keys step the zoom; not on the world map', () => {
    const wheel = (deltaY: number) =>
      canvas.dispatchEvent(
        Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaMode: 0, ctrlKey: false }),
      );
    wheel(-100);
    expect(zoom.zoom).toBeGreaterThan(1);
    wheel(100);
    expect(zoom.zoom).toBeCloseTo(1);
    const key = (code: string) =>
      (g.window as EventTarget).dispatchEvent(Object.assign(new Event('keydown'), { code }));
    key('Equal');
    expect(zoom.zoom).toBeCloseTo(ZOOM_STEP);
    key('Minus');
    expect(zoom.zoom).toBeCloseTo(1);
    hud.mapOpen = true;
    wheel(-100);
    key('Equal');
    expect(zoom.zoom).toBeCloseTo(1);
  });
});
