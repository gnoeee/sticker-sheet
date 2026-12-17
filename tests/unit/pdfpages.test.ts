import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { buildPdf } from '../../src/lib/exportPdf';
import { initialDoc } from '../../src/state/docReducer';
import { DEFAULT_CUT, type Sticker } from '../../src/state/types';
import type { Polygon } from '../../src/lib/geometry';

const square: Polygon = [
  { x: 0, y: 0 },
  { x: 30, y: 0 },
  { x: 30, y: 30 },
  { x: 0, y: 30 },
];
const sticker = (id: string): Sticker => ({ id, assetId: 'missing', x: 20, y: 20, w: 30, h: 30, lockAspect: true, cut: { ...DEFAULT_CUT } });
const sheets = [[sticker('a')], [sticker('b')]];
const outlines = new Map([
  ['a', [square]],
  ['b', [square]],
]);
const marks = { segments: [[{ x1: 20, y1: 20, x2: 15, y2: 20 }], [{ x1: 20, y1: 20, x2: 20, y2: 15 }]], colour: '#cc0000' };

/** Which layers each page draws (from its content stream). */
async function layersPerPage(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((p) => {
    const c = p.node.Contents()!;
    const refs = 'asArray' in c ? c.asArray() : [c];
    const text = refs
      .map((r) => pdf.context.lookup(r))
      .map((st) => (st instanceof PDFRawStream ? new TextDecoder().decode(decodePDFRawStream(st).decode()) : String(st)))
      .join('\n');
    return ['OCStickers', 'OCCropMarks', 'OCCutLines'].filter((k) => text.includes(`/${k} BDC`));
  });
}

describe('PDF pages', () => {
  it('puts every layer of a sheet on one page by default', async () => {
    const bytes = await buildPdf(initialDoc, new Map(), outlines, { includeStickers: true, includeCutLines: true, cropMarks: marks }, sheets);
    expect(await layersPerPage(bytes)).toEqual([
      ['OCStickers', 'OCCropMarks', 'OCCutLines'],
      ['OCStickers', 'OCCropMarks', 'OCCutLines'],
    ]);
  });

  it('puts each layer on its own page, sheet by sheet, when asked', async () => {
    const bytes = await buildPdf(initialDoc, new Map(), outlines, { includeStickers: true, includeCutLines: true, cropMarks: marks, layersOnSeparatePages: true }, sheets);
    expect(await layersPerPage(bytes)).toEqual([['OCStickers'], ['OCCropMarks'], ['OCCutLines'], ['OCStickers'], ['OCCropMarks'], ['OCCutLines']]);
    // Every page is the full paper size.
    const pdf = await PDFDocument.load(bytes);
    const sizes = new Set(pdf.getPages().map((p) => `${Math.round(p.getWidth())}x${Math.round(p.getHeight())}`));
    expect(sizes.size).toBe(1);
  });

  it('leaves out layers that were not chosen', async () => {
    const bytes = await buildPdf(initialDoc, new Map(), outlines, { includeStickers: false, includeCutLines: true, layersOnSeparatePages: true }, sheets);
    expect(await layersPerPage(bytes)).toEqual([['OCCutLines'], ['OCCutLines']]);
  });
});
