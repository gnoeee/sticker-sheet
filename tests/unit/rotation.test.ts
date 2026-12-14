import { describe, expect, it } from 'vitest';
import { boundsOf, normalizeRotation, placedRect, placePolygon, toPage } from '../../src/lib/geometry';

const near = (p: { x: number; y: number }) => ({ x: Math.round(p.x * 1e6) / 1e6, y: Math.round(p.y * 1e6) / 1e6 });

describe('turning stickers', () => {
  const s = { x: 10, y: 20, w: 40, h: 20 }; // centre (30, 30)

  it('leaves unturned stickers alone', () => {
    expect(toPage(s, { x: 0, y: 0 })).toEqual({ x: 10, y: 20 });
  });

  it('turns clockwise around the centre, as on screen (y points down)', () => {
    const r = { ...s, rotation: 90 };
    // The top-left corner ends up at the top-right of the turned shape.
    expect(near(toPage(r, { x: 0, y: 0 }))).toEqual({ x: 40, y: 10 });
    expect(near(toPage(r, { x: 20, y: 10 }))).toEqual({ x: 30, y: 30 }); // centre stays
    expect(boundsOf([placedRect(r)])).toEqual({ x: 20, y: 10, w: 20, h: 40 });
  });

  it('a half turn flips the shape in place', () => {
    const poly = placePolygon([{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }], { ...s, rotation: 180 });
    expect(poly.map(near)).toEqual([{ x: 50, y: 40 }, { x: 10, y: 40 }, { x: 10, y: 20 }]);
  });

  it('a 45° turn makes the outer box larger', () => {
    const b = boundsOf([placedRect({ x: 0, y: 0, w: 10, h: 10, rotation: 45 })]);
    expect(b.w).toBeCloseTo(Math.SQRT2 * 10);
    expect(b.x + b.w / 2).toBeCloseTo(5);
  });

  it('keeps angles between 0 and 360', () => {
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
    expect(normalizeRotation(360)).toBe(0);
  });
});
