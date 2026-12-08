/**
 * Graphics quality (M8 performance pass). `high` is the prototype's look; `low` is for weak phones
 * and for WebGL drawn in software: fewer device pixels (the GPU's fill rate is what a low-tier
 * phone runs out of first), no multisampling, half-resolution ground textures (a quarter of the
 * memory), less falling snow, and a slower heat-mask refresh.
 * Both tiers draw the city behind an open menu at a reduced rate (the sheet and a blur cover it).
 * The low tier also drops the live blur behind panels (`fx-lite` on <html>).
 *
 * The tier is picked once at boot: the player's choice from Settings, else detected from the
 * device. Changing it saves the choice and reloads, like the language.
 */
import type { KeyValueStore } from '../net/storage';

export type Quality = 'high' | 'low';
export type QualityPref = 'auto' | Quality;

export const QUALITY_KEY = 'thawline.quality';
export const QUALITY_PREFS: readonly QualityPref[] = ['auto', 'high', 'low'];

export interface QualityProfile {
  tier: Quality;
  /** What the player chose in Settings (`auto` = detected). */
  pref: QualityPref;
  /** Renderer resolution: device pixels per CSS pixel. */
  resolution: number;
  antialias: boolean;
  /** Share of the falling snow flakes drawn (0..1). */
  snow: number;
  /** Ground texture pixels per world px (the two ground canvases are world-sized at 1). */
  groundScale: number;
  /** Seconds of game time between heat-mask uploads while the warm area changes. */
  maskEvery: number;
  /** Frames a second for the city or the world map behind an open menu. */
  menuFps: number;
  /**
   * Lighten the look at run time when the device can't keep up (`render/adaptive.ts`): only on
   * Auto, a chosen tier stays as chosen.
   */
  adaptive: boolean;
}

/** What the browser tells about the device (all optional: browsers hide some). */
export interface DeviceHints {
  dpr: number;
  /** `navigator.hardwareConcurrency`. */
  cores?: number;
  /** `navigator.deviceMemory` in GB (Chromium only, rounded down to a power of two). */
  memoryGB?: number;
  /** The WebGL renderer string, when the driver shares it. */
  gpu?: string | null;
}

const isPref = (v: unknown): v is QualityPref => QUALITY_PREFS.includes(v as QualityPref);

/** A `?quality=` override (QA, the perf probe), else the saved choice, else `auto`. */
export function readQualityPref(store: KeyValueStore, param?: string | null): QualityPref {
  if (isPref(param)) return param;
  const saved = store.get(QUALITY_KEY);
  return isPref(saved) ? saved : 'auto';
}

export const saveQualityPref = (store: KeyValueStore, p: QualityPref): void => store.set(QUALITY_KEY, p);

const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * The detected tier: low for software WebGL, 2 GB of memory or less (Chromium reports 3 GB phones
 * as 2), or two cores or fewer. Everything else (and anything that hides these) is high.
 */
export function autoTier(h: DeviceHints): Quality {
  if (h.gpu && SOFTWARE_GL.test(h.gpu)) return 'low';
  if (h.memoryGB !== undefined && h.memoryGB > 0 && h.memoryGB <= 2) return 'low';
  if (h.cores !== undefined && h.cores > 0 && h.cores <= 2) return 'low';
  return 'high';
}

export function qualityProfile(tier: Quality, pref: QualityPref, dpr: number): QualityProfile {
  const d = dpr > 0 ? dpr : 1;
  return tier === 'low'
    ? {
        tier,
        pref,
        resolution: Math.min(1.5, d),
        antialias: false,
        snow: 0.55,
        groundScale: 0.5,
        maskEvery: 0.2,
        menuFps: 8,
        adaptive: pref === 'auto',
      }
    : {
        tier,
        pref,
        resolution: Math.min(2, d),
        antialias: true,
        snow: 1,
        groundScale: 1,
        maskEvery: 0.08,
        menuFps: 15,
        adaptive: pref === 'auto',
      };
}

/** The WebGL renderer string from a throwaway context (null when the driver hides it). */
export function gpuName(): string | null {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return null;
  }
}

/** The profile for this device: the choice, or detection when it is `auto`. */
export function chooseQuality(pref: QualityPref): QualityProfile {
  const nav = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
  const dpr = globalThis.devicePixelRatio || 1;
  const tier =
    pref !== 'auto'
      ? pref
      : autoTier({ dpr, cores: nav?.hardwareConcurrency, memoryGB: nav?.deviceMemory, gpu: gpuName() });
  return qualityProfile(tier, pref, dpr);
}
