import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { newId } from '../state/docReducer';
import type { AlphaMask, Asset, AssetKind } from '../state/types';
import { sanitizeSvg, UserFacingError } from './svg';
import { ptToMm } from './units';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { UserFacingError };

/** Longest side, in pixels, of the alpha mask used for contour cut lines. */
const MASK_MAX = 512;
/** Default largest side when artwork is first placed. */
const MAX_PLACE_MM = 80;
const PNG_DEFAULT_DPI = 300;

export function detectKind(bytes: Uint8Array): AssetKind | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  const head = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (head.includes('%PDF-')) return 'pdf';
  const start = head.replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(start) || /<svg[\s>]/i.test(head)) return 'svg';
  return null;
}

function pngSize(bytes: Uint8Array): { w: number; h: number } | null {
  if (bytes.length < 24) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = dv.getUint32(16);
  const h = dv.getUint32(20);
  return w > 0 && h > 0 ? { w, h } : null;
}

/**
 * EXIF orientation of a JPEG (1 = upright). Phones often store photos sideways
 * with this tag; browsers turn the picture on screen but PDF files don't.
 */
export function jpegOrientation(bytes: Uint8Array): number {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 2;
  while (p + 4 <= bytes.length && bytes[p] === 0xff) {
    const marker = bytes[p + 1];
    const len = dv.getUint16(p + 2);
    if (marker === 0xda || len < 2) break; // start of image data: no more headers
    // APP1 "Exif\0\0"
    if (marker === 0xe1 && p + 10 <= bytes.length && dv.getUint32(p + 4) === 0x45786966 && dv.getUint16(p + 8) === 0) {
      const t = p + 10; // TIFF header
      if (t + 8 > bytes.length) return 1;
      const le = dv.getUint16(t) === 0x4949;
      const u16 = (o: number) => dv.getUint16(o, le);
      const u32 = (o: number) => dv.getUint32(o, le);
      const ifd = t + u32(t + 4);
      if (ifd + 2 > bytes.length) return 1;
      const n = u16(ifd);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (e + 12 > bytes.length) return 1;
        if (u16(e) === 0x0112) {
          const v = u16(e + 8);
          return v >= 1 && v <= 8 ? v : 1;
        }
      }
      return 1;
    }
    p += 2 + len;
  }
  return 1;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed to load'));
    img.src = url;
  });
}

function maskFromSource(src: CanvasImageSource, w: number, h: number): AlphaMask {
  const s = Math.min(1, MASK_MAX / Math.max(w, h));
  const mw = Math.max(1, Math.round(w * s));
  const mh = Math.max(1, Math.round(h * s));
  const c = document.createElement('canvas');
  c.width = mw;
  c.height = mh;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, mw, mh);
  const rgba = ctx.getImageData(0, 0, mw, mh).data;
  const data = new Uint8Array(mw * mh);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  return { width: mw, height: mh, data };
}

/** True when a meaningful part of the artwork is see-through. */
export function maskHasTransparency(mask: AlphaMask): boolean {
  let clear = 0;
  for (let i = 0; i < mask.data.length; i++) if (mask.data[i] < 128) clear++;
  return clear / mask.data.length > 0.005;
}

function fitNatural(wMm: number, hMm: number): { w: number; h: number } {
  const s = Math.min(1, MAX_PLACE_MM / Math.max(wMm, hMm));
  return { w: wMm * s, h: hMm * s };
}

/** Make a library asset from PNG bytes (also used for background-removed copies). */
export async function importPng(name: string, bytes: Uint8Array, id = newId('a')): Promise<Asset> {
  const size = pngSize(bytes);
  if (!size) throw new UserFacingError(`"${name}" looks damaged and could not be opened.`);
  return rasterAsset(name, bytes, 'png', id);
}

/** Make a library asset from JPG bytes. Sideways phone photos are turned upright. */
export async function importJpg(name: string, bytes: Uint8Array, id = newId('a')): Promise<Asset> {
  if (jpegOrientation(bytes) === 1) return rasterAsset(name, bytes, 'jpg', id);
  // Store an upright copy (the browser applies the orientation when drawing).
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/jpeg' }));
  try {
    const img = await loadImage(url);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.95));
    return rasterAsset(name, new Uint8Array(await blob.arrayBuffer()), 'jpg', id);
  } catch {
    throw new UserFacingError(`"${name}" looks damaged and could not be opened.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function rasterAsset(name: string, bytes: Uint8Array, kind: 'png' | 'jpg', id: string): Promise<Asset> {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: kind === 'png' ? 'image/png' : 'image/jpeg' }));
  let img: HTMLImageElement;
  try {
    img = await loadImage(url);
  } catch {
    URL.revokeObjectURL(url);
    throw new UserFacingError(`"${name}" looks damaged and could not be opened.`);
  }
  const size = { w: img.naturalWidth, h: img.naturalHeight };
  const mask = maskFromSource(img, size.w, size.h);
  const nat = fitNatural((size.w / PNG_DEFAULT_DPI) * 25.4, (size.h / PNG_DEFAULT_DPI) * 25.4);
  return {
    id,
    name,
    kind,
    bytes,
    previewUrl: url,
    naturalW: nat.w,
    naturalH: nat.h,
    pixelW: size.w,
    pixelH: size.h,
    mask,
    hasTransparency: maskHasTransparency(mask),
  };
}

export async function importSvg(name: string, bytes: Uint8Array, id = newId('a')): Promise<Asset> {
  const text = new TextDecoder().decode(bytes);
  const clean = sanitizeSvg(text);
  const cleanBytes = new TextEncoder().encode(clean.text);
  const url = URL.createObjectURL(new Blob([cleanBytes as BlobPart], { type: 'image/svg+xml' }));
  let img: HTMLImageElement;
  try {
    img = await loadImage(url);
  } catch {
    URL.revokeObjectURL(url);
    throw new UserFacingError(`"${name}" could not be drawn. The SVG may be damaged.`);
  }
  const mask = maskFromSource(img, clean.pxW, clean.pxH);
  const nat = fitNatural(clean.widthMm, clean.heightMm);
  return {
    id,
    name,
    kind: 'svg',
    bytes: cleanBytes,
    previewUrl: url,
    naturalW: nat.w,
    naturalH: nat.h,
    mask,
    hasTransparency: maskHasTransparency(mask),
  };
}

// ---------- PDF ----------

export interface PendingPdf {
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  doc: pdfjs.PDFDocumentProxy;
}

async function renderPdfPage(doc: pdfjs.PDFDocumentProxy, index: number, maxPx: number) {
  const page = await doc.getPage(index + 1);
  const base = page.getViewport({ scale: 1 });
  const scale = maxPx / Math.max(base.width, base.height);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  // Render with a 2D context on the main thread (canvas: null): the worker
  // renderer in pdfjs v6 draws onto an opaque surface and loses transparency.
  const ctx = canvas.getContext('2d', { alpha: true })!;
  await page.render({ canvas: null, canvasContext: ctx, viewport: vp, background: 'rgba(0,0,0,0)' }).promise;
  return { canvas, widthPt: base.width, heightPt: base.height };
}

export async function openPdf(name: string, bytes: Uint8Array): Promise<PendingPdf> {
  // pdf-lib must also be able to read it, or export would fail later.
  const { PDFDocument } = await import('pdf-lib');
  try {
    await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/encrypt/i.test(msg)) {
      throw new UserFacingError(`"${name}" is password-protected. Save an unprotected copy and try again.`);
    }
    throw new UserFacingError(`"${name}" looks damaged and could not be opened.`);
  }
  try {
    const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    return { name, bytes, pageCount: doc.numPages, doc };
  } catch (e) {
    if ((e as Error)?.name === 'PasswordException') {
      throw new UserFacingError(`"${name}" is password-protected. Save an unprotected copy and try again.`);
    }
    throw new UserFacingError(`"${name}" looks damaged and could not be opened.`);
  }
}

/** Render one page of a PDF file to a canvas, longest side `maxPx` (used for picture exports). */
export async function renderPdfToCanvas(bytes: Uint8Array, pageIndex: number, maxPx: number): Promise<HTMLCanvasElement> {
  const task = pdfjs.getDocument({ data: bytes.slice() });
  try {
    return (await renderPdfPage(await task.promise, pageIndex, maxPx)).canvas;
  } finally {
    await task.destroy();
  }
}

export async function pdfThumbnail(pdf: PendingPdf, index: number): Promise<string> {
  const { canvas } = await renderPdfPage(pdf.doc, index, 220);
  return canvas.toDataURL('image/png');
}

/** `keep` restores saved assets with their original id and name. */
export async function assetsFromPdfPages(pdf: PendingPdf, indices: number[], keep?: { id: string; name: string }[]): Promise<Asset[]> {
  const out: Asset[] = [];
  for (const [k, i] of indices.entries()) {
    const { canvas, widthPt, heightPt } = await renderPdfPage(pdf.doc, i, 1400);
    const mask = maskFromSource(canvas, canvas.width, canvas.height);
    const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), 'image/png'));
    const nat = fitNatural(ptToMm(widthPt), ptToMm(heightPt));
    out.push({
      id: keep?.[k]?.id ?? newId('a'),
      name: keep?.[k]?.name ?? (pdf.pageCount > 1 ? `${pdf.name} (page ${i + 1})` : pdf.name),
      kind: 'pdf',
      bytes: pdf.bytes,
      pageIndex: i,
      previewUrl: URL.createObjectURL(blob),
      naturalW: nat.w,
      naturalH: nat.h,
      mask,
      hasTransparency: maskHasTransparency(mask),
    });
  }
  return out;
}

export type ImportOutcome =
  | { type: 'assets'; assets: Asset[] }
  | { type: 'choosePages'; pdf: PendingPdf };

/** Read one file. Throws UserFacingError with a plain-language message on failure. */
export async function importFile(file: File): Promise<ImportOutcome> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new UserFacingError(`"${file.name}" could not be read from your computer.`);
  }
  if (!bytes.length) throw new UserFacingError(`"${file.name}" is empty.`);
  const kind = detectKind(bytes);
  if (!kind) {
    throw new UserFacingError(`"${file.name}" isn't a supported file. Please use PNG, JPG, SVG or PDF files.`);
  }
  if (kind === 'png') return { type: 'assets', assets: [await importPng(file.name, bytes)] };
  if (kind === 'jpg') return { type: 'assets', assets: [await importJpg(file.name, bytes)] };
  if (kind === 'svg') return { type: 'assets', assets: [await importSvg(file.name, bytes)] };
  const pdf = await openPdf(file.name, bytes);
  if (pdf.pageCount === 1) return { type: 'assets', assets: await assetsFromPdfPages(pdf, [0]) };
  return { type: 'choosePages', pdf };
}
