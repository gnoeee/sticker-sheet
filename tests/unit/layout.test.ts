import { describe, expect, it } from 'vitest';
import { alignBoxes, distributeBoxes, fillPagePositions } from '../../src/lib/layout';

describe('fill page with copies', () => {
  it('fits a centred grid inside the margins, gap apart', () => {
    // A4, margin 5, gap 3, 30×30 footprint → (200+3)/33 = 6 cols, (287+3)/33 = 8 rows.
    const pos = fillPagePositions({ footprint: { x: 0, y: 0, w: 30, h: 30 }, page: { w: 210, h: 297 }, marginMm: 5, gapMm: 3 });
    expect(pos).toHaveLength(48);
    const xs = [...new Set(pos.map((p) => Math.round(p.x * 100) / 100))];
    expect(xs).toHaveLength(6);
    expect(xs[1] - xs[0]).toBeCloseTo(33);
    // Centred: equal space left and right inside the margins.
    const right = 210 - (xs[5] + 30);
    expect(xs[0]).toBeCloseTo(right);
    expect(xs[0]).toBeGreaterThanOrEqual(5);
  });

  it('measures the cut-line footprint, not just the artwork', () => {
    // Artwork 30×30 with a cut line 2 mm outside: footprint (-2,-2, 34×34).
    const pos = fillPagePositions({ footprint: { x: -2, y: -2, w: 34, h: 34 }, page: { w: 210, h: 297 }, marginMm: 5, gapMm: 3 });
    expect(pos).toHaveLength(5 * 7);
    expect(Math.min(...pos.map((p) => p.x)) - 2).toBeGreaterThanOrEqual(5);
  });

  it('leaves room around other stickers', () => {
    const all = fillPagePositions({ footprint: { x: 0, y: 0, w: 30, h: 30 }, page: { w: 210, h: 297 }, marginMm: 5, gapMm: 3 });
    const some = fillPagePositions({
      footprint: { x: 0, y: 0, w: 30, h: 30 },
      page: { w: 210, h: 297 },
      marginMm: 5,
      gapMm: 3,
      others: [{ x: 90, y: 130, w: 30, h: 30 }],
    });
    expect(some.length).toBeLessThan(all.length);
    expect(some.length).toBeGreaterThanOrEqual(all.length - 4);
  });

  it('returns nothing when the sticker is bigger than the printable area', () => {
    expect(fillPagePositions({ footprint: { x: 0, y: 0, w: 300, h: 30 }, page: { w: 210, h: 297 }, marginMm: 5, gapMm: 3 })).toEqual([]);
  });
});

describe('align and space evenly', () => {
  const boxes = [
    { id: 'a', x: 10, y: 10, w: 20, h: 10 },
    { id: 'b', x: 50, y: 40, w: 10, h: 30 },
    { id: 'c', x: 100, y: 20, w: 40, h: 20 },
  ];
  it('lines stickers up along an edge or centre', () => {
    expect(alignBoxes(boxes, 'left').map((b) => b.x)).toEqual([10, 10, 10]);
    expect(alignBoxes(boxes, 'right').map((b) => b.x)).toEqual([120, 130, 100]);
    expect(alignBoxes(boxes, 'top').map((b) => b.y)).toEqual([10, 10, 10]);
    expect(alignBoxes(boxes, 'middle').map((b, i) => b.y + boxes[i].h / 2)).toEqual([40, 40, 40]);
    expect(alignBoxes(boxes, 'centre').map((b, i) => b.x + boxes[i].w / 2)).toEqual([75, 75, 75]);
  });
  it('makes the gaps between stickers equal, keeping the outer ones in place', () => {
    const out = distributeBoxes(boxes, 'horizontal');
    // Span 10..140 = 130, widths 70 → 2 gaps of 30.
    expect(out.map((b) => b.x)).toEqual([10, 60, 100]);
    const v = distributeBoxes(boxes, 'vertical');
    // Sorted by y: a(10,h10), c(20,h20), b(40,h30) → span 10..70 = 60, sizes 60 → gaps 0.
    expect(v.find((b) => b.id === 'a')!.y).toBe(10);
    expect(v.find((b) => b.id === 'c')!.y).toBe(20);
    expect(v.find((b) => b.id === 'b')!.y).toBe(40);
  });
});
