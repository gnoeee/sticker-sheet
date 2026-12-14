import { describe, expect, it } from 'vitest';
import { grownCut, spreadEdgeColours } from '../../src/lib/bleed';
import { DEFAULT_CUT } from '../../src/state/types';

describe('bleed', () => {
  it('stretches the nearest edge colour into see-through pixels', () => {
    // 5×1: red, see-through, see-through, see-through, blue.
    const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 255]);
    const out = spreadEdgeColours(px, 5, 1)!;
    const colour = (i: number) => [...out.subarray(i * 4, i * 4 + 4)];
    expect(colour(1)).toEqual([255, 0, 0, 255]);
    expect(colour(3)).toEqual([0, 0, 255, 255]);
    expect([0, 1, 2, 3, 4].every((i) => out[i * 4 + 3] === 255)).toBe(true);
    expect([...px.subarray(4, 8)]).toEqual([0, 0, 0, 0]); // original unchanged
  });
  it('treats half-see-through edge pixels as empty', () => {
    const px = new Uint8ClampedArray([10, 200, 10, 255, 99, 99, 99, 60]);
    expect([...spreadEdgeColours(px, 2, 1)!.subarray(4, 8)]).toEqual([10, 200, 10, 255]);
  });
  it('gives nothing back for a picture with no solid pixels', () => {
    expect(spreadEdgeColours(new Uint8ClampedArray(8), 2, 1)).toBeNull();
  });
  it('grows every kind of cut line by the bleed', () => {
    const g = grownCut({ ...DEFAULT_CUT, bleedMm: 1.5 });
    expect([g.offsetMm, g.paddingMm, g.cornerRadiusMm]).toEqual([3.5, 3.5, 4.5]);
  });
});
