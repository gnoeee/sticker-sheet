import { describe, expect, it } from 'vitest';
import { distanceTransform, traceContour, traceLoops } from '../../src/lib/contour';
import { polygonArea, type Polygon } from '../../src/lib/geometry';

/** Make an alpha mask by testing each pixel centre (in mm) against a shape. */
function mask(wMm: number, hMm: number, px: number, inside: (x: number, y: number) => boolean) {
  const width = px;
  const height = Math.round((px * hMm) / wMm);
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (inside(((x + 0.5) / width) * wMm, ((y + 0.5) / height) * hMm)) data[y * width + x] = 255;
  return { width, height, data };
}

const radii = (poly: Polygon, cx: number, cy: number) => poly.map((p) => Math.hypot(p.x - cx, p.y - cy));

describe('distance transform', () => {
  it('computes exact Euclidean distances', () => {
    const fg = new Uint8Array(7 * 7);
    fg[3 * 7 + 3] = 1;
    const d = distanceTransform(fg, 7, 7);
    expect(d[3 * 7 + 3]).toBe(0);
    expect(d[3 * 7 + 6]).toBe(9);
    expect(d[0]).toBe(18);
  });
});

describe('contour offset', () => {
  const disc = mask(20, 20, 400, (x, y) => Math.hypot(x - 10, y - 10) <= 10);

  it('pushes the cut line out by the chosen distance (2 mm)', () => {
    const polys = traceContour(disc, { widthMm: 20, heightMm: 20, offsetMm: 2, smoothness: 0 });
    expect(polys).toHaveLength(1);
    const r = radii(polys[0], 10, 10);
    expect(Math.min(...r)).toBeGreaterThan(12 - 0.15);
    expect(Math.max(...r)).toBeLessThan(12 + 0.15);
  });

  it('works for other distances, including 0', () => {
    for (const off of [0, 1, 5]) {
      const [p] = traceContour(disc, { widthMm: 20, heightMm: 20, offsetMm: off, smoothness: 0 });
      const r = radii(p, 10, 10);
      const mean = r.reduce((a, b) => a + b, 0) / r.length;
      expect(mean).toBeCloseTo(10 + off, 0);
      expect(Math.abs(mean - (10 + off))).toBeLessThan(0.15);
    }
  });

  it('stays accurate when the smoothness control is turned up', () => {
    const [p] = traceContour(disc, { widthMm: 20, heightMm: 20, offsetMm: 2, smoothness: 80 });
    const r = radii(p, 10, 10);
    expect(Math.min(...r)).toBeGreaterThan(11.6);
    expect(Math.max(...r)).toBeLessThan(12.2);
  });

  it('measures the offset in mm, whatever size the sticker is shown at', () => {
    // Same artwork shown at 60 mm: radius 30 + 2.
    const [p] = traceContour(disc, { widthMm: 60, heightMm: 60, offsetMm: 2, smoothness: 0 });
    const r = radii(p, 30, 30);
    expect(Math.min(...r)).toBeGreaterThan(32 - 0.3);
    expect(Math.max(...r)).toBeLessThan(32 + 0.3);
  });

  it('rounds the corners of square artwork with the offset radius', () => {
    const sq = mask(10, 10, 200, () => true);
    const [p] = traceContour(sq, { widthMm: 10, heightMm: 10, offsetMm: 2, smoothness: 0 });
    const xs = p.map((q) => q.x);
    expect(Math.min(...xs)).toBeCloseTo(-2, 0);
    expect(Math.max(...xs)).toBeCloseTo(12, 0);
    // Furthest point from the centre is at the rounded corner: 5√2 + 2, not 7√2.
    const maxR = Math.max(...radii(p, 5, 5));
    expect(maxR).toBeLessThan(5 * Math.SQRT2 + 2 + 0.15);
    expect(maxR).toBeGreaterThan(5 * Math.SQRT2 + 2 - 0.15);
  });

  it('ignores holes', () => {
    const ring = mask(20, 20, 400, (x, y) => {
      const d = Math.hypot(x - 10, y - 10);
      return d <= 10 && d >= 6;
    });
    const polys = traceContour(ring, { widthMm: 20, heightMm: 20, offsetMm: 1, smoothness: 0 });
    expect(polys).toHaveLength(1);
    expect(Math.min(...radii(polys[0], 10, 10))).toBeGreaterThan(10.8);
  });

  it('keeps separate parts separate until the offset makes them touch', () => {
    // Two 4 mm dots whose edges are 6 mm apart.
    const dots = mask(20, 8, 500, (x, y) => Math.hypot(x - 4, y - 4) <= 2 || Math.hypot(x - 14, y - 4) <= 2);
    const near = traceContour(dots, { widthMm: 20, heightMm: 8, offsetMm: 2, smoothness: 0 });
    expect(near).toHaveLength(2);
    const joined = traceContour(dots, { widthMm: 20, heightMm: 8, offsetMm: 3.5, smoothness: 0 });
    expect(joined).toHaveLength(1);
    expect(polygonArea(joined[0])).toBeGreaterThan(0);
  });

  it('returns nothing for fully transparent artwork', () => {
    const empty = mask(10, 10, 50, () => false);
    expect(traceContour(empty, { widthMm: 10, heightMm: 10, offsetMm: 2, smoothness: 0 })).toEqual([]);
  });
});

describe('boundary tracing', () => {
  it('gives outer loops positive area and holes negative area', () => {
    // 3×3 block with the centre missing.
    const fg = new Uint8Array([1, 1, 1, 1, 0, 1, 1, 1, 1]);
    const loops = traceLoops(fg, 3, 3);
    const areas = loops.map(polygonArea).sort((a, b) => a - b);
    expect(areas).toHaveLength(2);
    expect(areas[0]).toBeLessThan(0);
    expect(areas[1]).toBeGreaterThan(0);
  });
  it('does not join cells that only touch at a corner', () => {
    const fg = new Uint8Array([1, 0, 0, 1]);
    expect(traceLoops(fg, 2, 2)).toHaveLength(2);
  });
});
