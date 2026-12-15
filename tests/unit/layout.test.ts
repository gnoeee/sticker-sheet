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
  it('makes the gaps between stickers in a row equal, keeping the outer ones in place', () => {
    // A single row (the three boxes share a band of height).
    const row = [
      { id: 'a', x: 10, y: 10, w: 20, h: 40 },
      { id: 'b', x: 40, y: 15, w: 20, h: 40 },
      { id: 'c', x: 140, y: 12, w: 30, h: 40 },
    ];
    const r = distributeBoxes(row, 'horizontal');
    // Span 10..170 = 160, widths 70 → 2 gaps of 45.
    expect(r.moves.map((b) => b.x)).toEqual([10, 75, 140]);
    expect(r.moves.map((b) => b.y)).toEqual([10, 15, 12]);
    expect(r.spaced).toBe(1);
  });

  // A loose 3-column layout like a real sheet: 45 mm stickers, rows 50 mm apart.
  const S = 45;
  const sheet = [
    // row 1: three stickers, unevenly spaced
    { id: 'r1a', x: 10, y: 10, w: S, h: S },
    { id: 'r1b', x: 58, y: 12, w: S, h: S },
    { id: 'r1c', x: 160, y: 10, w: S, h: S },
    // row 2: two stickers (nothing to space)
    { id: 'r2a', x: 10, y: 60, w: S, h: S },
    { id: 'r2b', x: 100, y: 61, w: S, h: S },
    // column of four on the left continues down
    { id: 'r3a', x: 11, y: 140, w: S, h: S },
    { id: 'r4a', x: 10, y: 260, w: S, h: S },
  ];
  const overlaps = (bs: { x: number; y: number }[]) =>
    bs.some((p, i) => bs.some((q, j) => j > i && Math.abs(p.x - q.x) < S && Math.abs(p.y - q.y) < S));

  it('spaces each row on its own and never makes stickers overlap', () => {
    const r = distributeBoxes(sheet, 'horizontal');
    const at = (id: string) => r.moves.find((m) => m.id === id)!;
    expect(r.spaced).toBe(1);
    expect([at('r1a').x, at('r1b').x, at('r1c').x]).toEqual([10, 85, 160]);
    expect(at('r2b').x).toBe(100); // row of two: unchanged
    expect(at('r3a').x).toBe(11);
    expect(r.moves.every((m) => m.y === sheet.find((s) => s.id === m.id)!.y)).toBe(true);
    expect(overlaps(r.moves)).toBe(false);
  });

  it('spaces each column on its own', () => {
    const r = distributeBoxes(sheet, 'vertical');
    const at = (id: string) => r.moves.find((m) => m.id === id)!;
    // Left column: r1a(10) r2a(60) r3a(140) r4a(260) → span 10..305, gaps (295-180)/3.
    const g = (305 - 10 - 4 * S) / 3;
    expect(at('r2a').y).toBeCloseTo(10 + S + g);
    expect(at('r3a').y).toBeCloseTo(10 + 2 * (S + g));
    expect(at('r4a').y).toBe(260);
    expect(at('r1b').y).toBe(12); // columns of one or two stay put
    expect(r.spaced).toBe(1);
    expect(overlaps(r.moves)).toBe(false);
  });

  it('leaves a row alone when it cannot fit without overlapping', () => {
    const tight = [
      { id: 'a', x: 0, y: 0, w: 40, h: 40 },
      { id: 'b', x: 20, y: 0, w: 40, h: 40 },
      { id: 'c', x: 50, y: 0, w: 40, h: 40 },
    ];
    const r = distributeBoxes(tight, 'horizontal');
    expect(r.tooTight).toBe(1);
    expect(r.spaced).toBe(0);
    expect(r.moves.map((m) => m.x)).toEqual([0, 20, 50]);
  });
  it('leaves a column alone when spacing it would push a sticker into a neighbouring one', () => {
    // Like a real sheet: a left column of four, and a sticker of the next column
    // sitting 20 mm further left than the ones below it.
    const boxes = [
      { id: 'L1', x: 10, y: 10, w: S, h: S },
      { id: 'L2', x: 10, y: 110, w: S, h: S },
      { id: 'L3', x: 10, y: 160, w: S, h: S },
      { id: 'L4', x: 10, y: 260, w: S, h: S },
      { id: 'odd', x: 40, y: 58, w: S, h: S }, // touches nothing now; the left column's spacing would hit it
    ];
    const r = distributeBoxes(boxes, 'vertical');
    expect(overlaps(r.moves)).toBe(false);
    expect(r.tooTight).toBe(1);
    expect(r.moves.map((m) => m.y)).toEqual(boxes.map((b) => b.y));
  });
});
