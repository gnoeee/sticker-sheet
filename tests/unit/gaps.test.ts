import { describe, expect, it } from 'vitest';
import { findGapViolations, findMarginViolations, findOffPage, polygonDistance, rectPolygon, type Polygon, type Shape } from '../../src/lib/geometry';

const rect = (id: string, x: number, y: number, w: number, h: number): Shape => ({ id, polys: [rectPolygon({ x, y, w, h })] });
const circle = (cx: number, cy: number, r: number, n = 180): Polygon =>
  Array.from({ length: n }, (_, i) => ({ x: cx + r * Math.cos((i / n) * 2 * Math.PI), y: cy + r * Math.sin((i / n) * 2 * Math.PI) }));

describe('distance between outlines', () => {
  it('measures the gap between two rectangles', () => {
    expect(polygonDistance(rectPolygon({ x: 0, y: 0, w: 10, h: 10 }), rectPolygon({ x: 12, y: 0, w: 10, h: 10 }))).toBeCloseTo(2);
    expect(polygonDistance(rectPolygon({ x: 0, y: 0, w: 10, h: 10 }), rectPolygon({ x: 13, y: 14, w: 5, h: 5 }))).toBeCloseTo(5);
  });
  it('is 0 for overlapping or nested shapes', () => {
    expect(polygonDistance(rectPolygon({ x: 0, y: 0, w: 10, h: 10 }), rectPolygon({ x: 5, y: 5, w: 10, h: 10 }))).toBe(0);
    expect(polygonDistance(rectPolygon({ x: 0, y: 0, w: 30, h: 30 }), rectPolygon({ x: 10, y: 10, w: 2, h: 2 }))).toBe(0);
  });
  it('measures between curved cut lines, not bounding boxes', () => {
    // Two circles of radius 10 whose centres are 23 mm apart → 3 mm gap,
    // even though their bounding boxes are only 3 mm apart horizontally too.
    const d = polygonDistance(circle(0, 0, 10), circle(23, 0, 10));
    expect(d).toBeCloseTo(3, 1);
    // Diagonal neighbours: bounding boxes touch, but the circles are far apart.
    const diag = polygonDistance(circle(0, 0, 10), circle(20, 20, 10));
    expect(diag).toBeGreaterThan(8);
  });
});

describe('gap warnings', () => {
  it('flags pairs closer than the minimum gap', () => {
    const v = findGapViolations([rect('a', 0, 0, 10, 10), rect('b', 12, 0, 10, 10), rect('c', 30, 0, 10, 10)], 3);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ a: 'a', b: 'b' });
    expect(v[0].distance).toBeCloseTo(2);
  });
  it('does not flag a gap exactly equal to the minimum', () => {
    expect(findGapViolations([rect('a', 0, 0, 10, 10), rect('b', 13, 0, 10, 10)], 3)).toHaveLength(0);
  });
  it('flags overlaps (overlap is allowed, but warned about)', () => {
    const v = findGapViolations([rect('a', 0, 0, 10, 10), rect('b', 5, 5, 10, 10)], 3);
    expect(v).toEqual([{ a: 'a', b: 'b', distance: 0 }]);
  });
  it('uses diagonal cut-line distance for round stickers', () => {
    const shapes: Shape[] = [{ id: 'a', polys: [circle(10, 10, 10)] }, { id: 'b', polys: [circle(30, 30, 10)] }];
    expect(findGapViolations(shapes, 3)).toHaveLength(0);
  });
});

describe('margin and page checks', () => {
  it('flags stickers inside the margin and off the page', () => {
    const shapes = [rect('ok', 10, 10, 20, 20), rect('margin', 2, 10, 20, 20), rect('off', 200, 10, 20, 20)];
    expect(findMarginViolations(shapes, 210, 297, 5).sort()).toEqual(['margin', 'off']);
    expect(findOffPage(shapes, 210, 297)).toEqual(['off']);
  });
  it('re-checks after a page size change', () => {
    const shapes = [rect('s', 150, 150, 40, 40)];
    expect(findOffPage(shapes, 210, 297)).toEqual([]);
    expect(findOffPage(shapes, 148, 210)).toEqual(['s']); // A5
  });
});
