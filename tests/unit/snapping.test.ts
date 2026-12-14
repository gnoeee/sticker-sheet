import { describe, expect, it } from 'vitest';
import { snapPoint, snapResize, snapValue } from '../../src/lib/geometry';
import { historyReducer, initHistory, reorderStickers } from '../../src/state/docReducer';
import type { Sticker } from '../../src/state/types';

describe('snapping', () => {
  it('snaps values to the nearest grid line', () => {
    expect(snapValue(12.4, 5)).toBe(10);
    expect(snapValue(12.6, 5)).toBe(15);
    expect(snapValue(-3, 5)).toBe(-5);
    expect(snapValue(0.74, 0.5)).toBe(0.5);
    expect(snapValue(0.3 * 3, 0.1)).toBe(0.9); // no float noise
    expect(snapValue(7.3, 0)).toBe(7.3); // spacing 0 = no snapping
    expect(snapPoint({ x: 21, y: 39 }, 10)).toEqual({ x: 20, y: 40 });
  });

  it('snaps the dragged corner while the opposite corner stays fixed', () => {
    const r = snapResize({ x: 10, y: 10, w: 23, h: 18 }, 'bottom-right', 5, null);
    expect(r).toEqual({ x: 10, y: 10, w: 25, h: 20 });
    const l = snapResize({ x: 7, y: 8, w: 23, h: 22 }, 'top-left', 5, null);
    expect(l).toEqual({ x: 5, y: 10, w: 25, h: 20 });
  });

  it('keeps the aspect ratio when locked (width snaps, height follows)', () => {
    const r = snapResize({ x: 0, y: 0, w: 31, h: 15.5 }, 'bottom-right', 5, 2);
    expect(r.w).toBe(30);
    expect(r.h).toBe(15);
    const tl = snapResize({ x: 2, y: 20, w: 48, h: 24 }, 'top-left', 5, 2);
    expect(tl.x + tl.w).toBe(50);
    expect(tl.y + tl.h).toBe(44);
    expect(tl.w / tl.h).toBeCloseTo(2);
  });

  it('never snaps a size down to zero', () => {
    const r = snapResize({ x: 10, y: 10, w: 1, h: 1 }, 'bottom-right', 5, null);
    expect(r.w).toBeGreaterThan(0);
    expect(r.h).toBeGreaterThan(0);
  });
});

describe('document history', () => {
  const st = (id: string): Sticker => ({ id, assetId: 'a', x: 0, y: 0, w: 10, h: 10, lockAspect: true, cut: null });

  it('undoes and redoes changes', () => {
    let h = initHistory();
    h = historyReducer(h, { type: 'addStickers', stickers: [st('1')] });
    h = historyReducer(h, { type: 'updateStickers', patches: [{ id: '1', x: 20 }] });
    expect(h.present.stickers[0].x).toBe(20);
    h = historyReducer(h, { type: 'undo' });
    expect(h.present.stickers[0].x).toBe(0);
    h = historyReducer(h, { type: 'redo' });
    expect(h.present.stickers[0].x).toBe(20);
  });

  it('brings stickers forward and sends them backward', () => {
    const list = ['a', 'b', 'c'].map(st);
    expect(reorderStickers(list, ['a'], 'forward').map((s) => s.id)).toEqual(['b', 'a', 'c']);
    expect(reorderStickers(list, ['c'], 'backward').map((s) => s.id)).toEqual(['a', 'c', 'b']);
    expect(reorderStickers(list, ['c'], 'forward').map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });
});
