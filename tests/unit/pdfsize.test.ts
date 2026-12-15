import { describe, expect, it } from 'vitest';
import { buildPdf } from '../../src/lib/exportPdf';
import { initialDoc } from '../../src/state/docReducer';
import { DEFAULT_CUT, type Sticker } from '../../src/state/types';
import type { Polygon } from '../../src/lib/geometry';

describe('PDF with very detailed cut lines', () => {
  it('handles a sheet whose cut lines have hundreds of thousands of points', async () => {
    // 40 stickers, each with a 5000-point smooth cut line (like Round corners on a full A3 sheet).
    const circle: Polygon = Array.from({ length: 5000 }, (_, i) => ({ x: 20 + 20 * Math.cos((i / 5000) * 2 * Math.PI), y: 20 + 20 * Math.sin((i / 5000) * 2 * Math.PI) }));
    const stickers: Sticker[] = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, assetId: 'missing', x: (i % 6) * 45, y: Math.floor(i / 6) * 45, w: 40, h: 40, lockAspect: true, cut: { ...DEFAULT_CUT } }));
    const outlines = new Map(stickers.map((s) => [s.id, [circle]]));
    const bytes = await buildPdf({ ...initialDoc, stickers }, new Map(), outlines, { includeStickers: false, includeCutLines: true });
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
