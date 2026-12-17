import { CROP_MARK_WIDTH_MM, type Segment } from './cropMarks';
// PDF export. Writes the page at exactly the chosen size (1 mm = 72/25.4 pt):
//  - "Stickers" and "Cut Lines" as real optional content groups (OCGs)
//  - SVG and PDF art as vector Form XObjects, PNG at original resolution
//  - cut lines as 0.25 pt vector strokes in a Separation colour "CutContour",
//    magenta alternate, overprinted.
// pdf-lib has no layer API, so the OCGs, colour space and content stream are
// written with its low-level objects.

import {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFString,
  type PDFDict,
  type PDFOperatorNames,
  type PDFRef,
} from 'pdf-lib';
import { pageDims } from '../state/docReducer';
import { isRaster, type Asset, type DocState, type Sticker } from '../state/types';
import { hexToRgb01 } from './color';
import { placePolygon, toPage, type Placement, type Polygon } from './geometry';
import type { BleedImage } from './bleed';
import { sheetCutPolygon } from './cutline';
import { mmToPt } from './units';

export interface ExportOptions {
  includeStickers: boolean;
  includeCutLines: boolean;
  /** Background fill shapes per sticker when they differ from the cut line (bleed). */
  fills?: Map<string, Polygon[]>;
  /** Bleed pictures (stretched edge colours) per sticker, drawn under the artwork. */
  bleeds?: Map<string, BleedImage>;
  /**
   * Each layer on its own page: per sheet, a page of stickers, then one of
   * cutting marks, then one of cut lines (only the layers included).
   */
  layersOnSeparatePages?: boolean;
  /** Cutting marks, one list per sheet (same order as the sheets), and their colour. */
  cropMarks?: { segments: Segment[][]; colour: string };
}

/** `cm` matrix that maps an image's unit square onto a sticker-local rectangle on the page (follows turns). */
function localRectMatrix(s: Placement, r: { x: number; y: number; w: number; h: number }, pageH: number): number[] {
  const pt = (x: number, y: number) => {
    const p = toPage(s, { x, y });
    return [mmToPt(p.x), pageH - mmToPt(p.y)];
  };
  const [ax, ay] = pt(r.x, r.y + r.h); // image bottom-left
  const [ux, uy] = pt(r.x + r.w, r.y + r.h);
  const [vx, vy] = pt(r.x, r.y);
  return [ux - ax, uy - ay, vx - ax, vy - ay, ax, ay];
}

export const CUT_SPOT_NAME = 'CutContour';
export const CUT_STROKE_PT = 0.25;

const op = (name: string, ...args: (PDFName | PDFNumber)[]) => PDFOperator.of(name as PDFOperatorNames, args);
const num = (v: number) => PDFNumber.of(Math.round(v * 10000) / 10000);
/** Placement matrices need more precision: scale factors multiply large sizes. */
const numFine = (v: number) => PDFNumber.of(Math.round(v * 1e8) / 1e8);

/** Convert SVG text to a one-page vector PDF with jsPDF + svg2pdf.js. */
async function svgToPdfBytes(svgText: string, wPt: number, hPt: number): Promise<Uint8Array> {
  const [{ jsPDF }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
  const parsed = new DOMParser().parseFromString(svgText, 'image/svg+xml').documentElement;
  // svg2pdf reads computed styles, so the SVG must be in the document while converting.
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none';
  const el = document.importNode(parsed, true);
  holder.appendChild(el);
  document.body.appendChild(holder);
  try {
    const doc = new jsPDF({ unit: 'pt', format: [wPt, hPt], orientation: wPt > hPt ? 'landscape' : 'portrait', compress: true });
    await doc.svg(el, { x: 0, y: 0, width: wPt, height: hPt });
    return new Uint8Array(doc.output('arraybuffer'));
  } finally {
    holder.remove();
  }
}

interface ArtXObject {
  ref: PDFRef;
  /** Size of the XObject's own drawing space (1×1 for images). */
  bw: number;
  bh: number;
  /** Page rotation of an imported PDF page (clockwise degrees). */
  rotate: number;
}

/** Matrix that maps an XObject's (0,0)-(bw,bh) space onto the target rectangle. */
function placementMatrix(a: ArtXObject, x: number, y: number, W: number, H: number): number[] {
  const { bw, bh } = a;
  switch (((a.rotate % 360) + 360) % 360) {
    case 90:
      return [0, -H / bw, W / bh, 0, x, y + H];
    case 180:
      return [-W / bw, 0, 0, -H / bh, x + W, y + H];
    case 270:
      return [0, H / bw, -W / bh, 0, x + W, y];
    default:
      return [W / bw, 0, 0, H / bh, x, y];
  }
}

export async function buildPdf(
  doc: DocState,
  assets: Map<string, Asset>,
  outlines: Map<string, Polygon[]>,
  opts: ExportOptions,
  /** One page per sheet. Defaults to the sheet being edited. */
  sheets: Sticker[][] = [doc.stickers],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Sticker sheet');
  pdf.setCreator('Sticker Sheet Maker');
  const ctx = pdf.context;
  const { w, h } = pageDims(doc.page);
  const pageH = mmToPt(h);

  // ---- Optional content groups (layers), shared by every page ----
  const properties = ctx.obj({});
  const ocgRefs: PDFRef[] = [];
  const addOcg = (name: string, key: string) => {
    const ref = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of(name), Intent: 'View' }));
    properties.set(PDFName.of(key), ref);
    ocgRefs.push(ref);
  };
  if (opts.includeStickers) addOcg('Stickers', 'OCStickers');
  const marks = opts.cropMarks && opts.cropMarks.segments.some((l) => l.length) ? opts.cropMarks : null;
  if (marks) addOcg('Cutting Marks', 'OCCropMarks');
  if (opts.includeCutLines) addOcg('Cut Lines', 'OCCutLines');
  if (ocgRefs.length) {
    pdf.catalog.set(
      PDFName.of('OCProperties'),
      ctx.obj({
        OCGs: ocgRefs,
        D: { Name: PDFString.of('Layers'), Order: ocgRefs, ON: ocgRefs, OFF: [], BaseState: 'ON' },
      }),
    );
  }

  // ---- Cut line colour: Separation "CutContour" (tint 1 = 100% magenta preview), overprinting ----
  let colourSpaces: PDFDict | null = null;
  let gsCut: PDFRef | null = null;
  if (opts.includeCutLines) {
    const tint = ctx.obj({ FunctionType: 2, Domain: [0, 1], C0: [0, 0, 0, 0], C1: [0, 1, 0, 0], N: 1 });
    const sep = ctx.register(ctx.obj(['Separation', CUT_SPOT_NAME, 'DeviceCMYK', tint]));
    colourSpaces = ctx.obj({ CS_Cut: sep });
    gsCut = ctx.register(ctx.obj({ Type: 'ExtGState', OP: true, op: true, OPM: 1 }));
  }

  // ---- Artwork, embedded once and reused on every page ----
  const art = new Map<string, ArtXObject>();
  const loadedPdfs = new Map<Uint8Array, PDFDocument>();
  const getArt = async (a: Asset): Promise<ArtXObject> => {
    const cached = art.get(a.id);
    if (cached) return cached;
    let x: ArtXObject;
    if (a.kind === 'png' || a.kind === 'jpg') {
      // Embeds the original file: full resolution, no resampling (JPG stays JPG, no re-compression).
      const img = a.kind === 'png' ? await pdf.embedPng(a.bytes) : await pdf.embedJpg(a.bytes);
      x = { ref: img.ref, bw: 1, bh: 1, rotate: 0 };
    } else {
      let src: PDFDocument;
      let index = 0;
      if (a.kind === 'pdf') {
        src = loadedPdfs.get(a.bytes) ?? (await PDFDocument.load(a.bytes));
        loadedPdfs.set(a.bytes, src);
        index = a.pageIndex ?? 0;
      } else {
        const svgPdf = await svgToPdfBytes(new TextDecoder().decode(a.bytes), mmToPt(a.naturalW), mmToPt(a.naturalH));
        src = await PDFDocument.load(svgPdf);
      }
      const srcPage = src.getPage(index);
      const cb = srcPage.getCropBox();
      const emb = await pdf.embedPage(srcPage, { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height });
      x = { ref: emb.ref, bw: cb.width, bh: cb.height, rotate: srcPage.getRotation().angle };
    }
    art.set(a.id, x);
    return x;
  };
  const bleedRefs = new Map<Uint8Array, PDFRef>();
  const getBleed = async (b: BleedImage) => {
    let ref = bleedRefs.get(b.bytes);
    if (!ref) {
      ref = (await pdf.embedPng(b.bytes)).ref;
      bleedRefs.set(b.bytes, ref);
    }
    return ref;
  };
  const sheet = sheetCutPolygon(doc.sheetCut, w, h);

  type Part = 'stickers' | 'marks' | 'cut';
  const pages: { sheetIndex: number; stickers: Sticker[]; parts: Part[] }[] = [];
  for (const [sheetIndex, stickers] of sheets.entries()) {
    const parts: Part[] = [];
    if (opts.includeStickers) parts.push('stickers');
    if (marks && (marks.segments[sheetIndex]?.length ?? 0) > 0) parts.push('marks');
    if (opts.includeCutLines) parts.push('cut');
    if (opts.layersOnSeparatePages) for (const part of parts) pages.push({ sheetIndex, stickers, parts: [part] });
    else pages.push({ sheetIndex, stickers, parts });
  }

  for (const { sheetIndex, stickers, parts } of pages) {
    const page = pdf.addPage([mmToPt(w), pageH]);
    const resources = page.node.normalizedEntries().Resources as PDFDict;
    if (ocgRefs.length) resources.set(PDFName.of('Properties'), properties);
    if (colourSpaces && gsCut) {
      resources.set(PDFName.of('ColorSpace'), colourSpaces);
      resources.set(PDFName.of('ExtGState'), ctx.obj({ GS_Cut: gsCut }));
    }

    const ops: PDFOperator[] = [];
    const toPt = (xMm: number, yMm: number) => [mmToPt(xMm), pageH - mmToPt(yMm)];
    /** A sticker-local outline, placed (and turned) on the page. */
    const pathOps = (poly: Polygon, s: Placement) => {
      placePolygon(poly, s).forEach((p, i) => {
        const [x, y] = toPt(p.x, p.y);
        ops.push(op(i === 0 ? 'm' : 'l', num(x), num(y)));
      });
      ops.push(op('h'));
    };

    // ---- Stickers layer ----
    if (parts.includes('stickers')) {
      ops.push(op('BDC', PDFName.of('OC'), PDFName.of('OCStickers')));
      for (const s of stickers) {
        const asset = assets.get(s.assetId);
        if (!asset) continue;
        const polys = s.cut ? (opts.fills?.get(s.id) ?? outlines.get(s.id)) : undefined;
        if (s.cut?.fill && polys?.length) {
          const [r, g, b] = hexToRgb01(s.cut.fillColor);
          ops.push(op('q'), op('rg', num(r), num(g), num(b)));
          for (const p of polys) pathOps(p, s);
          ops.push(op('f'), op('Q'));
        }
        const bleed = opts.bleeds?.get(s.id);
        if (bleed) {
          const bn = page.node.newXObject('Bleed', await getBleed(bleed));
          ops.push(op('q'), op('cm', ...localRectMatrix(s, bleed.box, pageH).map(numFine)), op('Do', bn), op('Q'));
        }
        const x = await getArt(asset);
        const name = page.node.newXObject(isRaster(asset.kind) ? 'Im' : 'Art', x.ref);
        const [px, pyTop] = toPt(s.x, s.y);
        const W = mmToPt(s.w);
        const H = mmToPt(s.h);
        const m = placementMatrix(x, px, pyTop - H, W, H);
        ops.push(op('q'));
        const deg = s.rotation ?? 0;
        if (deg) {
          // Turn clockwise (as seen on the page) around the sticker's centre. PDF's y axis points up.
          const t = (deg * Math.PI) / 180;
          const [a, b, c, d] = [Math.cos(t), -Math.sin(t), Math.sin(t), Math.cos(t)];
          const cx = px + W / 2;
          const cy = pyTop - H / 2;
          ops.push(op('cm', ...[a, b, c, d, cx - (a * cx + c * cy), cy - (b * cx + d * cy)].map(numFine)));
        }
        ops.push(op('cm', ...m.map(numFine)), op('Do', name), op('Q'));
      }
      ops.push(op('EMC'));
    }

    // ---- Cutting Marks layer (printed, in the chosen colour) ----
    const sheetMarks = marks?.segments[sheetIndex] ?? [];
    if (marks && sheetMarks.length && parts.includes('marks')) {
      const [r, g, b] = hexToRgb01(marks.colour);
      ops.push(op('BDC', PDFName.of('OC'), PDFName.of('OCCropMarks')), op('q'), op('RG', num(r), num(g), num(b)), op('w', num(mmToPt(CROP_MARK_WIDTH_MM))), op('J', num(0)));
      for (const m of sheetMarks) {
        const [x1, y1] = toPt(m.x1, m.y1);
        const [x2, y2] = toPt(m.x2, m.y2);
        ops.push(op('m', num(x1), num(y1)), op('l', num(x2), num(y2)));
      }
      ops.push(op('S'), op('Q'), op('EMC'));
    }

    // ---- Cut Lines layer (drawn last, so always on top) ----
    if (parts.includes('cut')) {
      const cutStickers = stickers.filter((s) => s.cut && outlines.get(s.id)?.length);
      ops.push(op('BDC', PDFName.of('OC'), PDFName.of('OCCutLines')));
      if (cutStickers.length || sheet) {
        ops.push(
          op('q'),
          op('gs', PDFName.of('GS_Cut')),
          op('CS', PDFName.of('CS_Cut')),
          op('SCN', num(1)),
          op('w', num(CUT_STROKE_PT)),
          op('J', num(1)),
          op('j', num(1)),
        );
        for (const s of cutStickers) for (const p of outlines.get(s.id)!) pathOps(p, s);
        if (sheet) pathOps(sheet, { x: 0, y: 0, w: 0, h: 0 });
        ops.push(op('S'), op('Q'));
      }
      ops.push(op('EMC'));
    }

    // In batches: a sheet of detailed cut lines can have more drawing steps
    // than a browser allows as arguments to one call.
    for (let i = 0; i < ops.length; i += 10000) page.pushOperators(...ops.slice(i, i + 10000));
  }
  return pdf.save();
}

export function downloadBytes(bytes: Uint8Array, filename: string, type = 'application/pdf') {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
