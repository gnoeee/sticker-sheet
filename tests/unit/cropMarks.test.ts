import { describe, expect, it } from 'vitest';
import { cropMarkSegments, type Segment } from '../../src/lib/cropMarks';

const page = { w: 210, h: 297 };
const len = (s: Segment) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
const startsAt = (segs: Segment[], x: number, y: number) => segs.filter((s) => Math.abs(s.x1 - x) < 1e-6 && Math.abs(s.y1 - y) < 1e-6);
/** True if any point of the segment lies strictly inside the rectangle. */
const crosses = (s: Segment, r: { x: number; y: number; w: number; h: number }) => {
  for (let t = 0.02; t < 1; t += 0.02) {
    const x = s.x1 + (s.x2 - s.x1) * t,
      y = s.y1 + (s.y2 - s.y1) * t;
    if (x > r.x + 0.01 && x < r.x + r.w - 0.01 && y > r.y + 0.01 && y < r.y + r.h - 0.01) return true;
  }
  return false;
};

describe('cutting marks', () => {
  it('draws a full cross where four touching cards meet', () => {
    // 2 × 2 cards of 50 × 80 mm touching each other, the shared corner at (60, 100).
    const boxes = [
      { x: 10, y: 20, w: 50, h: 80 },
      { x: 60, y: 20, w: 50, h: 80 },
      { x: 10, y: 100, w: 50, h: 80 },
      { x: 60, y: 100, w: 50, h: 80 },
    ];
    const segs = cropMarkSegments(boxes, page, { lengthMm: 5, atPageEdges: false });
    const cross = startsAt(segs, 60, 100);
    expect(cross).toHaveLength(4);
    for (const s of cross) expect(len(s)).toBeCloseTo(5, 1);
    // An outer corner (top-left of the block) only gets marks pointing away from the card.
    const outer = startsAt(segs, 10, 20);
    expect(outer).toHaveLength(2);
    expect(outer.every((s) => s.x2 <= 10 + 1e-6 && s.y2 <= 20 + 1e-6)).toBe(true);
  });

  it('puts one cross in the middle of the gap between four spaced stickers', () => {
    // 2 × 2 stickers of 40 mm with 4 mm gaps: the gap crossing is at (52, 52).
    const boxes = [
      { x: 10, y: 10, w: 40, h: 40 },
      { x: 54, y: 10, w: 40, h: 40 },
      { x: 10, y: 54, w: 40, h: 40 },
      { x: 54, y: 54, w: 40, h: 40 },
    ];
    const segs = cropMarkSegments(boxes, page, { lengthMm: 5, atPageEdges: false });
    const cross = startsAt(segs, 52, 52);
    expect(cross).toHaveLength(4);
    for (const s of cross) expect(len(s)).toBeCloseTo(5, 1);
    for (const s of segs) for (const r of boxes) expect(crosses(s, r)).toBe(false);
    // No little squares: no mark starts at an individual corner inside the gap.
    expect(startsAt(segs, 50, 50)).toHaveLength(0);
  });

  it('gives far-apart corners their own outward marks, stopping before the next sticker', () => {
    const a = { x: 10, y: 10, w: 40, h: 40 };
    const b = { x: 62, y: 10, w: 40, h: 40 }; // 12 mm gap: too far to share a mark
    const segs = cropMarkSegments([a, b], page, { lengthMm: 5, atPageEdges: false });
    const tr = startsAt(segs, 50, 10);
    expect(tr).toHaveLength(2);
    for (const s of tr) expect(len(s)).toBeCloseTo(5, 1);
    for (const s of segs) {
      expect(crosses(s, a)).toBe(false);
      expect(crosses(s, b)).toBe(false);
    }
  });

  it('never runs along the edge of a single sticker', () => {
    const segs = cropMarkSegments([{ x: 50, y: 50, w: 40, h: 40 }], page, { lengthMm: 5, atPageEdges: false });
    // 4 corners × 2 outward marks, none lying on the sticker's own edges.
    expect(segs).toHaveLength(8);
    for (const s of segs) {
      const alongTop = s.y1 === 50 && s.y2 === 50 && Math.max(s.x1, s.x2) > 50 && Math.min(s.x1, s.x2) < 90;
      expect(alongTop).toBe(false);
    }
  });

  it('adds ticks at the page edges in line with the sticker edges', () => {
    const segs = cropMarkSegments([{ x: 50, y: 60, w: 40, h: 40 }], page, { lengthMm: 5, atPageEdges: true });
    const top = segs.filter((s) => s.y1 === 0);
    expect(top.map((s) => s.x1).sort((p, q) => p - q)).toEqual([50, 90]);
    expect(segs.filter((s) => s.x1 === 0).map((s) => s.y1).sort((p, q) => p - q)).toEqual([60, 100]);
    expect(segs.filter((s) => s.y1 === 297)).toHaveLength(2);
    expect(segs.filter((s) => s.x1 === 210)).toHaveLength(2);
  });

  it('keeps marks on the page', () => {
    const segs = cropMarkSegments([{ x: 2, y: 2, w: 40, h: 40 }], page, { lengthMm: 5, atPageEdges: true });
    for (const s of segs) for (const v of [s.x1, s.x2]) expect(v).toBeGreaterThanOrEqual(-0.05);
    for (const s of segs) for (const v of [s.y1, s.y2]) expect(v).toBeGreaterThanOrEqual(-0.05);
  });
});
