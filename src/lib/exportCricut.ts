import { CROP_MARK_WIDTH_MM, type Segment } from './cropMarks';
// Export for home cutting machines (Cricut Design Space, Silhouette Studio):
// they don't read spot colours in PDFs. Instead they take a picture to print
// and a separate SVG with the cut lines, both the size of the page.

import { boundsOf, placedRect, placePolygon, type Polygon } from './geometry';
import type { Asset, DocState } from '../state/types';
import { pageDims } from '../state/docReducer';
import { isRaster } from '../state/types';
import { renderPdfToCanvas } from './importers';
import { sheetCutPolygon } from './cutline';
import type { BleedImage } from './bleed';

/** Largest canvas we try to make (browsers refuse much bigger ones). */
const MAX_SIDE_PX = 16000;
const MAX_AREA_PX = 120_000_000;

/** Cricut "Print Then Cut" printable area: 6.75 × 9.25 in. */
export const CRICUT_PRINT_AREA_MM = { w: 171.45, h: 234.95 };

const f = (n: number) => String(Math.round(n * 1000) / 1000);

/**
 * SVG of the cut lines in millimetres: one path per sticker, the same size as the page,
 * so it lines up with the print picture when both are placed at 100%.
 */
export function buildCutSvg(doc: DocState, outlines: Map<string, Polygon[]>): string {
  const { w, h } = pageDims(doc.page);
  const paths: string[] = [];
  for (const s of doc.stickers) {
    const polys = s.cut ? outlines.get(s.id) : undefined;
    if (!polys?.length) continue;
    const d = polys
      .filter((p) => p.length > 2)
      .map((p) => 'M' + placePolygon(p, s).map((pt) => `${f(pt.x)} ${f(pt.y)}`).join(' L') + ' Z')
      .join(' ');
    if (d) paths.push(`    <path id="cut-${s.id}" d="${d}"/>`);
  }
  const sheet = sheetCutPolygon(doc.sheetCut, w, h);
  if (sheet) paths.push(`    <path id="sheet-cut" d="M${sheet.map((pt) => `${f(pt.x)} ${f(pt.y)}`).join(' L')} Z"/>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}mm" height="${f(h)}mm" viewBox="0 0 ${f(w)} ${f(h)}">`,
    `  <g id="cut-lines" fill="none" stroke="#000000" stroke-width="0.25">`,
    ...paths,
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}

/** The resolution the print picture will be made at (lower for very large pages). */
export function printDpi(doc: DocState, wanted = 300): number {
  const { w, h } = pageDims(doc.page);
  const inW = w / 25.4;
  const inH = h / 25.4;
  const bySide = MAX_SIDE_PX / Math.max(inW, inH);
  const byArea = Math.sqrt(MAX_AREA_PX / (inW * inH));
  return Math.floor(Math.min(wanted, bySide, byArea));
}

/** Smallest box around everything that prints or cuts, in page mm. */
export function contentBounds(doc: DocState, outlines: Map<string, Polygon[]>) {
  const { w, h } = pageDims(doc.page);
  const sheet = sheetCutPolygon(doc.sheetCut, w, h);
  if (!doc.stickers.length && !sheet) return null;
  return boundsOf([...(sheet ? [sheet] : []), ...doc.stickers.flatMap((s) => [placedRect(s), ...((s.cut ? outlines.get(s.id) : undefined) ?? []).map((p) => placePolygon(p, s))])]);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed to load'));
    img.src = url;
  });
}

/** A PNG of the stickers (and background fills) on a see-through page. */
export async function renderPrintPng(
  doc: DocState,
  assets: Map<string, Asset>,
  outlines: Map<string, Polygon[]>,
  dpi: number,
  extras: { fills?: Map<string, Polygon[]>; bleeds?: Map<string, BleedImage>; cropMarks?: { segments: Segment[]; colour: string } } = {},
): Promise<Uint8Array> {
  const { w, h } = pageDims(doc.page);
  const pxPerMm = dpi / 25.4;
  const c = document.createElement('canvas');
  c.width = Math.round(w * pxPerMm);
  c.height = Math.round(h * pxPerMm);
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas too large');
  ctx.scale(pxPerMm, pxPerMm);
  ctx.imageSmoothingQuality = 'high';

  for (const s of doc.stickers) {
    const a = assets.get(s.assetId);
    if (!a) continue;
    const polys = s.cut ? (extras.fills?.get(s.id) ?? outlines.get(s.id)) : undefined;
    // Draw in the sticker's own coordinates, turned around its centre.
    ctx.save();
    ctx.translate(s.x + s.w / 2, s.y + s.h / 2);
    ctx.rotate(((s.rotation ?? 0) * Math.PI) / 180);
    ctx.translate(-s.w / 2, -s.h / 2);
    if (s.cut?.fill && polys?.length) {
      ctx.beginPath();
      for (const p of polys) p.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
      ctx.closePath();
      ctx.fillStyle = s.cut.fillColor;
      ctx.fill('nonzero');
    }
    const bleed = extras.bleeds?.get(s.id);
    if (bleed) ctx.drawImage(await loadImage(bleed.url), bleed.box.x, bleed.box.y, bleed.box.w, bleed.box.h);
    const targetPx = Math.max(s.w, s.h) * pxPerMm;
    if (a.kind === 'pdf') {
      // Re-render the page at the size it prints, so it stays sharp.
      const page = await renderPdfToCanvas(a.bytes, a.pageIndex ?? 0, Math.min(8000, Math.ceil(targetPx)));
      ctx.drawImage(page, 0, 0, s.w, s.h);
    } else if (a.kind === 'svg') {
      // Vector: draw an SVG sized to the print resolution.
      const img = await loadImage(a.previewUrl);
      const tmp = document.createElement('canvas');
      tmp.width = Math.max(1, Math.round(s.w * pxPerMm));
      tmp.height = Math.max(1, Math.round(s.h * pxPerMm));
      tmp.getContext('2d')!.drawImage(img, 0, 0, tmp.width, tmp.height);
      ctx.drawImage(tmp, 0, 0, s.w, s.h);
    } else if (isRaster(a.kind)) {
      ctx.drawImage(await loadImage(a.previewUrl), 0, 0, s.w, s.h);
    }
    ctx.restore();
  }
  if (extras.cropMarks?.segments.length) {
    ctx.strokeStyle = extras.cropMarks.colour;
    ctx.lineWidth = CROP_MARK_WIDTH_MM;
    ctx.beginPath();
    for (const m of extras.cropMarks.segments) {
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
    }
    ctx.stroke();
  }

  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/png'));
  // Record the resolution in the PNG (pHYs), so apps open it at the right size.
  return setPngDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
}

// ---------- PNG resolution tag ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Insert (or replace) the pHYs chunk so the PNG says its DPI. */
export function setPngDpi(png: Uint8Array, dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  chunk[16] = 1; // unit: metre
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));

  const src = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts: Uint8Array[] = [png.subarray(0, 8)];
  let p = 8;
  let inserted = false;
  while (p + 8 <= png.length) {
    const len = src.getUint32(p);
    const type = String.fromCharCode(...png.subarray(p + 4, p + 8));
    const end = p + 12 + len;
    if (type !== 'pHYs') parts.push(png.subarray(p, end));
    if (type === 'IHDR' && !inserted) {
      parts.push(chunk);
      inserted = true;
    }
    p = end;
  }
  const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of parts) {
    out.set(x, o);
    o += x.length;
  }
  return out;
}
