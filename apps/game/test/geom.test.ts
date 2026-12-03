import { describe, expect, it } from 'vitest';
import {
  arcSweep,
  dashPolyline,
  identity,
  matMul,
  matRotate,
  matScale,
  matScaleOf,
  matTranslate,
  parseColor,
} from '../src/render/geom';

const apply = (m: number[], x: number, y: number) => [
  m[0]! * x + m[2]! * y + m[4]!,
  m[1]! * x + m[3]! * y + m[5]!,
];

describe('canvas-semantics matrices', () => {
  it('translate then rotate rotates local axes (like canvas)', () => {
    const m = identity();
    matTranslate(m, 10, 0);
    matRotate(m, Math.PI / 2);
    const [x, y] = apply(m, 5, 0);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(5);
  });
  it('scale then translate scales the translation', () => {
    const m = identity();
    matScale(m, 2, 3);
    matTranslate(m, 1, 1);
    expect(apply(m, 0, 0)).toEqual([2, 3]);
    expect(matScaleOf(m)).toBeCloseTo(Math.sqrt(6));
  });
  it('transform() post-multiplies (skew)', () => {
    const m = identity();
    matMul(m, 1, 0, 0.5, 1, 0, 0);
    expect(apply(m, 0, 10)).toEqual([5, 10]);
  });
});

describe('arcSweep', () => {
  it('full circle and wrap-around like canvas', () => {
    expect(arcSweep(0, Math.PI * 2, false)).toEqual([0, Math.PI * 2]);
    expect(arcSweep(Math.PI, 0, false)[1]).toBeCloseTo(Math.PI);
    expect(arcSweep(0, Math.PI, true)[1]).toBeCloseTo(-Math.PI);
  });
});

describe('parseColor', () => {
  it('parses hex and rgba', () => {
    expect(parseColor('#fff')).toEqual([0xffffff, 1]);
    expect(parseColor('#ff8a4a')).toEqual([0xff8a4a, 1]);
    expect(parseColor('rgba(20,35,55,0.3)')).toEqual([(20 << 16) | (35 << 8) | 55, 0.3]);
    expect(parseColor('rgb(255, 170, 90)')).toEqual([0xffaa5a, 1]);
    expect(parseColor('rgba(255,255,255,.55)')[1]).toBeCloseTo(0.55);
  });
});

describe('dashPolyline', () => {
  it('splits a straight line into dashes', () => {
    const d = dashPolyline([0, 0, 100, 0], false, [10, 10], 0);
    expect(d).toHaveLength(5);
    expect(d[0]).toEqual([0, 0, 10, 0]);
    expect(d[1]).toEqual([20, 0, 30, 0]);
  });
  it('respects the dash offset', () => {
    const d = dashPolyline([0, 0, 30, 0], false, [10, 10], 5);
    expect(d[0]).toEqual([0, 0, 5, 0]);
    expect(d[1]).toEqual([15, 0, 25, 0]);
  });
  it('closes closed paths', () => {
    const d = dashPolyline([0, 0, 10, 0, 10, 10, 0, 10], true, [1000, 1], 0);
    expect(d[0]!.slice(-2)).toEqual([0, 0]);
  });
});
