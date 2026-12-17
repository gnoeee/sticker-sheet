// Saving and reopening work: a project = the document + the original artwork bytes.
// Used for the browser's autosave (IndexedDB) and for "Save project" files.

import { initialDoc } from '../state/docReducer';
import type { TextSpec } from './textArt';
import { DEFAULT_CUT, type Asset, type AssetKind, type DocState, type Sticker } from '../state/types';

export const PROJECT_APP = 'sticker-sheet';
export const PROJECT_VERSION = 1;
export const PROJECT_EXTENSION = '.stickersheet';

export interface SavedAsset {
  id: string;
  name: string;
  kind: AssetKind;
  pageIndex?: number;
  /** Text stickers: how to draw them again when edited. */
  text?: TextSpec;
  /** Index into `blobs`. Pages of one PDF share the same blob. */
  blob: number;
}

export interface SavedProject<B = Uint8Array> {
  app: typeof PROJECT_APP;
  version: number;
  savedAt: string;
  doc: DocState;
  assets: SavedAsset[];
  blobs: B[];
}

/** Snapshot the project. Artwork bytes are shared, not copied, when several assets use the same file. */
export function serializeProject(doc: DocState, assets: Asset[]): SavedProject {
  const blobs: Uint8Array[] = [];
  const index = new Map<Uint8Array, number>();
  const saved = assets.map((a) => {
    let i = index.get(a.bytes);
    if (i === undefined) {
      i = blobs.length;
      blobs.push(a.bytes);
      index.set(a.bytes, i);
    }
    return { id: a.id, name: a.name, kind: a.kind, pageIndex: a.pageIndex, text: a.text, blob: i };
  });
  return { app: PROJECT_APP, version: PROJECT_VERSION, savedAt: new Date().toISOString(), doc, assets: saved, blobs };
}

// ---------- file format (JSON with base64 artwork) ----------

function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function projectToFileText(p: SavedProject): string {
  return JSON.stringify({ ...p, blobs: p.blobs.map(toBase64) });
}

export class ProjectError extends Error {}

/** Parse a project file. Throws ProjectError with a plain message if it isn't one. */
export function projectFromFileText(text: string): SavedProject {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectError("This file isn't a sticker sheet project, or it is damaged.");
  }
  const r = raw as Partial<SavedProject<string>>;
  if (!r || r.app !== PROJECT_APP || !Array.isArray(r.blobs) || !Array.isArray(r.assets) || typeof r.doc !== 'object') {
    throw new ProjectError("This file isn't a sticker sheet project, or it is damaged.");
  }
  if ((r.version ?? 0) > PROJECT_VERSION) {
    throw new ProjectError('This project was saved by a newer version of the app. Reload the page to update, then try again.');
  }
  try {
    return { ...(r as SavedProject<string>), blobs: r.blobs.map(fromBase64), doc: normalizeDoc(r.doc) };
  } catch {
    throw new ProjectError("This file isn't a sticker sheet project, or it is damaged.");
  }
}

function fixSticker(s: Sticker): Sticker {
  const raw = s.cut as (Partial<NonNullable<Sticker['cut']>> & { whiteFill?: boolean }) | null;
  const { whiteFill, ...cut } = raw ?? {};
  return {
    ...s,
    lockAspect: s.lockAspect ?? true,
    cut: raw
      ? {
          ...DEFAULT_CUT,
          ...cut,
          // Older projects had a white-only fill.
          fill: cut.fill ?? !!whiteFill,
          fillColor: cut.fillColor ?? '#ffffff',
        }
      : null,
  };
}

/** Fill in anything missing (projects from older versions) so the app never sees half a document. */
export function normalizeDoc(d: unknown): DocState {
  const doc = (d ?? {}) as Partial<DocState>;
  const cleanStickers = (list: unknown): Sticker[] =>
    (Array.isArray(list) ? list : [])
      .filter((s): s is Sticker => !!s && typeof s.id === 'string' && typeof s.assetId === 'string')
      .map(fixSticker);
  const stickers = cleanStickers(doc.stickers);
  const sheets = Array.isArray(doc.sheets) && doc.sheets.length ? doc.sheets.map(cleanStickers) : undefined;
  const currentSheet = sheets ? Math.max(0, Math.min(Number(doc.currentSheet) || 0, sheets.length - 1)) : undefined;
  return {
    ...initialDoc,
    ...doc,
    page: { ...initialDoc.page, ...(doc.page ?? {}) },
    grid: { ...initialDoc.grid, ...(doc.grid ?? {}) },
    layers: { ...initialDoc.layers, ...(doc.layers ?? {}) },
    cropMarks: { ...initialDoc.cropMarks!, ...(doc.cropMarks ?? {}) },
    sheetCut: { ...initialDoc.sheetCut!, ...(doc.sheetCut ?? {}) },
    stickers,
    sheets,
    currentSheet,
  };
}
