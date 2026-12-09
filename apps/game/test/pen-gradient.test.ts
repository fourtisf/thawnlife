import { describe, expect, it } from 'vitest';
import { PenGradient, quantizeStop } from '../src/render/pen';

describe('gradient stops', () => {
  it('rounds animated alphas so glows reuse a few textures', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) seen.add(quantizeStop(`rgba(255,180,90,${(i / 1000).toFixed(4)})`));
    expect(seen.size).toBe(65);
    expect(quantizeStop('rgba(255,180,90,0.5013)')).toBe('rgba(255,180,90,0.5)');
    expect(quantizeStop('rgba(255,180,90,0.4999)')).toBe(quantizeStop('rgba(255,180,90,0.5)'));
  });

  it('leaves plain colours alone', () => {
    expect(quantizeStop('#ffd27a')).toBe('#ffd27a');
    expect(quantizeStop('rgb(10,20,30)')).toBe('rgb(10,20,30)');
    expect(quantizeStop('rgba(10,20,30,1)')).toBe('rgba(10,20,30,1)');
  });

  it('records rounded stops on a gradient', () => {
    const g = new PenGradient('radial', [0, 0, 0, 0, 0, 10]);
    g.addColorStop(0.33333, 'rgba(255,255,255,0.333)');
    expect(g.stops).toEqual([[0.335, 'rgba(255,255,255,0.328125)']]);
  });
});
