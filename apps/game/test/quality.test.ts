import { describe, expect, it } from 'vitest';
import { memoryStore } from '../src/net/storage';
import {
  QUALITY_KEY,
  autoTier,
  qualityProfile,
  readQualityPref,
  saveQualityPref,
} from '../src/render/quality';

describe('graphics quality (M8)', () => {
  it('detects the low tier from software WebGL, little memory or few cores', () => {
    expect(autoTier({ dpr: 2, gpu: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))' })).toBe(
      'low',
    );
    expect(autoTier({ dpr: 1, gpu: 'llvmpipe (LLVM 15.0.7, 256 bits)' })).toBe('low');
    expect(autoTier({ dpr: 2.6, memoryGB: 2, cores: 8, gpu: 'Mali-G52 MC2' })).toBe('low');
    expect(autoTier({ dpr: 2, cores: 2 })).toBe('low');
    // real GPUs, 4 GB and up, or browsers that hide everything: high
    expect(autoTier({ dpr: 3, memoryGB: 4, cores: 8, gpu: 'Adreno (TM) 642L' })).toBe('high');
    expect(autoTier({ dpr: 3, cores: 6, gpu: 'Apple GPU' })).toBe('high');
    expect(autoTier({ dpr: 2 })).toBe('high');
    expect(autoTier({ dpr: 2, memoryGB: 0, cores: 0, gpu: null })).toBe('high');
  });

  it('low draws fewer pixels, no MSAA, half-size ground, less snow, and slower refreshes', () => {
    const hi = qualityProfile('high', 'auto', 3);
    const lo = qualityProfile('low', 'auto', 3);
    expect(hi).toMatchObject({ resolution: 2, antialias: true, groundScale: 1, snow: 1 });
    expect(lo).toMatchObject({ resolution: 1.5, antialias: false, groundScale: 0.5 });
    expect(lo.snow).toBeLessThan(hi.snow);
    expect(lo.maskEvery).toBeGreaterThan(hi.maskEvery);
    expect(lo.menuFps).toBeLessThan(hi.menuFps);
    // never above the device's own density
    expect(qualityProfile('high', 'high', 1).resolution).toBe(1);
    expect(qualityProfile('low', 'low', 1.25).resolution).toBe(1.25);
    expect(qualityProfile('high', 'high', 0).resolution).toBe(1);
  });

  it('the Settings choice is saved; ?quality= overrides it; anything else is auto', () => {
    const s = memoryStore();
    expect(readQualityPref(s)).toBe('auto');
    saveQualityPref(s, 'low');
    expect(s.get(QUALITY_KEY)).toBe('low');
    expect(readQualityPref(s)).toBe('low');
    expect(readQualityPref(s, 'high')).toBe('high');
    expect(readQualityPref(s, 'ultra')).toBe('low');
    s.set(QUALITY_KEY, 'potato');
    expect(readQualityPref(s)).toBe('auto');
  });
});
