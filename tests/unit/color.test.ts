import { describe, expect, it } from 'vitest';
import { FILL_SWATCHES, hexToRgb01, normalizeHex } from '../../src/lib/color';

describe('fill colours', () => {
  it('accepts colour codes in the usual forms', () => {
    expect(normalizeHex('#FF8800')).toBe('#ff8800');
    expect(normalizeHex('ff8800')).toBe('#ff8800');
    expect(normalizeHex('#f80')).toBe('#ff8800');
    expect(normalizeHex(' #abc ')).toBe('#aabbcc');
  });
  it('rejects anything that is not a colour code', () => {
    for (const bad of ['', 'red', '#12', '#12345', '#gggggg', 'rgb(1,2,3)']) expect(normalizeHex(bad)).toBeNull();
  });
  it('converts to PDF colour values (0–1)', () => {
    expect(hexToRgb01('#ffffff')).toEqual([1, 1, 1]);
    expect(hexToRgb01('#000000')).toEqual([0, 0, 0]);
    const [r, g, b] = hexToRgb01('#3b82f6');
    expect(r).toBeCloseTo(59 / 255);
    expect(g).toBeCloseTo(130 / 255);
    expect(b).toBeCloseTo(246 / 255);
    expect(hexToRgb01('nonsense')).toEqual([1, 1, 1]);
  });
  it('offers valid, distinct swatches with white first', () => {
    expect(FILL_SWATCHES[0].hex).toBe('#ffffff');
    expect(new Set(FILL_SWATCHES.map((s) => s.hex)).size).toBe(FILL_SWATCHES.length);
    for (const s of FILL_SWATCHES) expect(normalizeHex(s.hex)).toBe(s.hex);
  });
});
