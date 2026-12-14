import { describe, expect, it } from 'vitest';
import { colorDistance, detectBackgroundColor, removeBackground, type RGB } from '../../src/lib/bgremove';

/** Build an RGBA image from a function returning [r,g,b] per pixel. */
function image(w: number, h: number, f: (x: number, y: number) => RGB) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = f(x, y);
      const i = (y * w + x) * 4;
      a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = 255;
    }
  return a;
}
const alpha = (a: Uint8ClampedArray, w: number, x: number, y: number) => a[(y * w + x) * 4 + 3];

const WHITE: RGB = [255, 255, 255];
const RED: RGB = [220, 30, 40];

// 20×20: white background, red ring (5..14), white "eye" inside the ring (8..11).
const ring = (x: number, y: number): RGB => {
  const inRing = x >= 5 && x <= 14 && y >= 5 && y <= 14;
  const inHole = x >= 8 && x <= 11 && y >= 8 && y <= 11;
  return inRing && !inHole ? RED : WHITE;
};

describe('background colour detection', () => {
  it('finds the colour around the border', () => {
    expect(detectBackgroundColor(image(20, 20, ring), 20, 20)).toEqual(WHITE);
    const green = image(10, 10, (x, y) => (x > 3 && x < 6 && y > 3 && y < 6 ? RED : [10, 200, 30]));
    expect(detectBackgroundColor(green, 10, 10)).toEqual([10, 200, 30]);
  });
  it('ignores a border that is already see-through', () => {
    const a = image(4, 4, () => WHITE);
    for (let i = 3; i < a.length; i += 4) a[i] = 0;
    expect(detectBackgroundColor(a, 4, 4)).toBeNull();
  });
});

describe('background removal', () => {
  const src = image(20, 20, ring);

  it('clears the outside background and keeps the artwork', () => {
    const out = removeBackground(src, 20, 20, { color: WHITE, tolerance: 10, edgesOnly: true, softEdge: false });
    expect(alpha(out, 20, 0, 0)).toBe(0);
    expect(alpha(out, 20, 19, 19)).toBe(0);
    expect(alpha(out, 20, 5, 5)).toBe(255); // red ring kept
  });

  it('keeps white inside the design when "edges only" is on', () => {
    const out = removeBackground(src, 20, 20, { color: WHITE, tolerance: 10, edgesOnly: true, softEdge: false });
    expect(alpha(out, 20, 9, 9)).toBe(255);
  });

  it('removes every matching colour when "edges only" is off', () => {
    const out = removeBackground(src, 20, 20, { color: WHITE, tolerance: 10, edgesOnly: false, softEdge: false });
    expect(alpha(out, 20, 9, 9)).toBe(0);
    expect(alpha(out, 20, 5, 5)).toBe(255);
  });

  it('uses the tolerance to include near-matching colours', () => {
    const offWhite = image(10, 10, (x, y) => (x === 5 && y === 5 ? RED : x < 5 ? [250, 248, 245] : WHITE));
    const strict = removeBackground(offWhite, 10, 10, { color: WHITE, tolerance: 0, edgesOnly: true, softEdge: false });
    expect(alpha(strict, 10, 1, 1)).toBe(255);
    const loose = removeBackground(offWhite, 10, 10, { color: WHITE, tolerance: 5, edgesOnly: true, softEdge: false });
    expect(alpha(loose, 10, 1, 1)).toBe(0);
    expect(alpha(loose, 10, 5, 5)).toBe(255);
  });

  it('softens anti-aliased edge pixels instead of leaving a white fringe', () => {
    // A pinkish edge pixel between white background and red art.
    const img = image(9, 1, (x) => (x < 3 ? WHITE : x === 3 ? [245, 215, 215] : RED));
    const hard = removeBackground(img, 9, 1, { color: WHITE, tolerance: 5, edgesOnly: true, softEdge: false });
    const soft = removeBackground(img, 9, 1, { color: WHITE, tolerance: 5, edgesOnly: true, softEdge: true });
    expect(alpha(hard, 9, 3, 0)).toBe(255);
    expect(alpha(soft, 9, 3, 0)).toBeGreaterThan(0);
    expect(alpha(soft, 9, 3, 0)).toBeLessThan(255);
    expect(alpha(soft, 9, 6, 0)).toBe(255); // solid art untouched
  });

  it('does not change the original pixels', () => {
    const copy = new Uint8ClampedArray(src);
    removeBackground(src, 20, 20, { color: WHITE, tolerance: 10, edgesOnly: true, softEdge: true });
    expect(src).toEqual(copy);
  });

  it('measures colour difference on a 0–100 scale', () => {
    expect(colorDistance(WHITE, 255, 255, 255)).toBe(0);
    expect(colorDistance([0, 0, 0], 255, 255, 255)).toBeCloseTo(100);
  });
});
