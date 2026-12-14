import { describe, expect, it } from 'vitest';
import { buildCutSvg, contentBounds, printDpi, setPngDpi } from '../../src/lib/exportCricut';
import { initialDoc } from '../../src/state/docReducer';
import { DEFAULT_CUT, type DocState } from '../../src/state/types';

const square = [{ x: -2, y: -2 }, { x: 12, y: -2 }, { x: 12, y: 12 }, { x: -2, y: 12 }];
const doc: DocState = {
  ...initialDoc,
  stickers: [
    { id: 'a', assetId: 'x', x: 20, y: 30, w: 10, h: 10, lockAspect: true, cut: { ...DEFAULT_CUT } },
    { id: 'b', assetId: 'x', x: 100, y: 100, w: 10, h: 10, lockAspect: true, cut: null },
  ],
};
const outlines = new Map([['a', [square]], ['b', [square]]]);

describe('Cricut / Silhouette cut file', () => {
  it('is the page size in millimetres, with one path per sticker that has a cut line', () => {
    const svg = buildCutSvg(doc, outlines);
    expect(svg).toContain('width="210mm" height="297mm" viewBox="0 0 210 297"');
    expect(svg.match(/<path /g)).toHaveLength(1); // sticker b has no cut line
    expect(svg).toContain('d="M18 28 L32 28 L32 42 L18 42 Z"');
    expect(svg).toContain('fill="none"');
  });
  it('follows landscape pages', () => {
    const svg = buildCutSvg({ ...doc, page: { ...doc.page, orientation: 'landscape' } }, outlines);
    expect(svg).toContain('width="297mm" height="210mm"');
  });
});

describe('print picture', () => {
  it('is 300 DPI, lower only for very large pages', () => {
    expect(printDpi(doc)).toBe(300);
    const a0 = printDpi({ ...doc, page: { sizeId: 'A0', baseW: 841, baseH: 1189, orientation: 'portrait' } });
    expect(a0).toBeLessThan(300);
    expect(a0).toBeGreaterThan(150);
  });
  it('measures the area the stickers and cut lines cover', () => {
    expect(contentBounds(doc, outlines)).toEqual({ x: 18, y: 28, w: 92, h: 82 });
    expect(contentBounds({ ...doc, stickers: [] }, outlines)).toBeNull();
  });
  it('records its resolution in the PNG', () => {
    // Minimal PNG: signature + IHDR + IEND (CRCs are not checked here).
    const ihdr = [0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0];
    const iend = [0, 0, 0, 0, 73, 69, 78, 68, 0xae, 0x42, 0x60, 0x82];
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...ihdr, ...iend]);
    const out = setPngDpi(setPngDpi(png, 150), 300); // replacing, not adding twice
    const text = String.fromCharCode(...out);
    expect(text.split('pHYs')).toHaveLength(2);
    const at = text.indexOf('pHYs') + 4;
    const ppm = new DataView(out.buffer).getUint32(at);
    expect(ppm).toBe(Math.round(300 / 0.0254));
    expect(text.indexOf('pHYs')).toBeLessThan(text.indexOf('IEND'));
  });
});

describe('sheet cut', () => {
  it('is a rounded rectangle inset from the paper edge, in the cut file too', async () => {
    const { sheetCutPolygon } = await import('../../src/lib/cutline');
    expect(sheetCutPolygon({ enabled: false, insetMm: 2, radiusMm: 4 }, 210, 297)).toBeNull();
    const poly = sheetCutPolygon({ enabled: true, insetMm: 2, radiusMm: 4 }, 210, 297)!;
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((v) => Math.round(v * 1000) / 1000)).toEqual([2, 208, 2, 295]);
    expect(poly.some((p) => Math.abs(p.x - 2) < 1e-6 && Math.abs(p.y - 2) < 1e-6)).toBe(false); // corners are rounded
    const svg = buildCutSvg({ ...doc, sheetCut: { enabled: true, insetMm: 2, radiusMm: 4 } }, outlines);
    expect(svg).toContain('id="sheet-cut"');
  });
});
