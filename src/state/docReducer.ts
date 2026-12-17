import { DEFAULT_CROP_MARKS, type CropMarkSettings } from '../lib/cropMarks';
import type { CutSettings, DocState, GridSettings, LayerVisibility, PageSetup, SheetCut, Sticker } from './types';

export function pageDims(page: PageSetup): { w: number; h: number } {
  const short = Math.min(page.baseW, page.baseH);
  const long = Math.max(page.baseW, page.baseH);
  return page.orientation === 'portrait' ? { w: short, h: long } : { w: long, h: short };
}

export const initialDoc: DocState = {
  page: { sizeId: 'A4', baseW: 210, baseH: 297, orientation: 'portrait' },
  marginMm: 5,
  gapMm: 3,
  grid: { spacingMm: 5, show: true, snap: false },
  stickers: [],
  layers: { stickers: true, cutLines: true, cropMarks: true },
  cropMarks: { ...DEFAULT_CROP_MARKS },
  sheetCut: { enabled: false, insetMm: 2, radiusMm: 4 },
};

export type StickerPatch = Partial<Omit<Sticker, 'id'>> & { id: string };

export type DocAction =
  | { type: 'setPage'; page: PageSetup }
  | { type: 'setMargin'; value: number }
  | { type: 'setGap'; value: number }
  | { type: 'setGrid'; grid: Partial<GridSettings> }
  | { type: 'setLayers'; layers: Partial<LayerVisibility> }
  | { type: 'setCropMarks'; cropMarks: Partial<CropMarkSettings> }
  | { type: 'addStickers'; stickers: Sticker[] }
  | { type: 'updateStickers'; patches: StickerPatch[] }
  | { type: 'deleteStickers'; ids: string[] }
  | { type: 'reorder'; ids: string[]; direction: 'forward' | 'backward' }
  | { type: 'applyCut'; ids: string[]; cut: CutSettings | null }
  | { type: 'load'; doc: DocState }
  | { type: 'setStickers'; stickers: Sticker[] }
  | { type: 'setSheetCut'; sheetCut: Partial<SheetCut> }
  | { type: 'addSheet' }
  | { type: 'switchSheet'; index: number }
  | { type: 'duplicateSheet'; index: number }
  | { type: 'deleteSheet'; index: number }
  | { type: 'removeAsset'; assetId: string }
  | { type: 'undo' }
  | { type: 'redo' };

export interface History {
  past: DocState[];
  present: DocState;
  future: DocState[];
}

const MAX_HISTORY = 200;

export function initHistory(doc: DocState = initialDoc): History {
  return { past: [], present: doc, future: [] };
}

/** Move selected stickers one step up or down the stacking order. */
export function reorderStickers(
  stickers: Sticker[],
  ids: string[],
  direction: 'forward' | 'backward',
): Sticker[] {
  const set = new Set(ids);
  const arr = stickers.slice();
  if (direction === 'forward') {
    for (let i = arr.length - 2; i >= 0; i--) {
      if (set.has(arr[i].id) && !set.has(arr[i + 1].id)) {
        [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
      }
    }
  } else {
    for (let i = 1; i < arr.length; i++) {
      if (set.has(arr[i].id) && !set.has(arr[i - 1].id)) {
        [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]];
      }
    }
  }
  return arr;
}

/** All sheets, with the one being edited up to date. */
export function allSheets(doc: DocState): Sticker[][] {
  const sheets = doc.sheets?.length ? [...doc.sheets] : [[]];
  sheets[Math.min(doc.currentSheet ?? 0, sheets.length - 1)] = doc.stickers;
  return sheets;
}

const showSheet = (doc: DocState, sheets: Sticker[][], index: number): DocState => {
  const i = Math.max(0, Math.min(index, sheets.length - 1));
  return { ...doc, sheets, currentSheet: i, stickers: sheets[i] };
};

function applyDoc(doc: DocState, action: DocAction): DocState {
  switch (action.type) {
    case 'addSheet': {
      const sheets = [...allSheets(doc), []];
      return showSheet(doc, sheets, sheets.length - 1);
    }
    case 'switchSheet':
      if (action.index === (doc.currentSheet ?? 0)) return doc;
      return showSheet(doc, allSheets(doc), action.index);
    case 'duplicateSheet': {
      const sheets = allSheets(doc);
      const copy = (sheets[action.index] ?? []).map((s) => ({ ...s, id: newId('s'), cut: s.cut ? { ...s.cut } : null }));
      sheets.splice(action.index + 1, 0, copy);
      return showSheet(doc, sheets, action.index + 1);
    }
    case 'deleteSheet': {
      const sheets = allSheets(doc);
      if (sheets.length < 2) return doc;
      sheets.splice(action.index, 1);
      const cur = doc.currentSheet ?? 0;
      return showSheet(doc, sheets, action.index < cur ? cur - 1 : Math.min(cur, sheets.length - 1));
    }
    case 'removeAsset': {
      const sheets = allSheets(doc).map((st) => st.filter((s) => s.assetId !== action.assetId));
      return showSheet(doc, sheets, doc.currentSheet ?? 0);
    }
    case 'setPage':
      return { ...doc, page: action.page };
    case 'setMargin':
      return { ...doc, marginMm: action.value };
    case 'setGap':
      return { ...doc, gapMm: action.value };
    case 'setGrid':
      return { ...doc, grid: { ...doc.grid, ...action.grid } };
    case 'setLayers':
      return { ...doc, layers: { ...doc.layers, ...action.layers } };
    case 'setCropMarks':
      return { ...doc, cropMarks: { ...DEFAULT_CROP_MARKS, ...doc.cropMarks, ...action.cropMarks } };
    case 'setSheetCut':
      return { ...doc, sheetCut: { ...(doc.sheetCut ?? initialDoc.sheetCut!), ...action.sheetCut } };
    case 'setStickers':
      return { ...doc, stickers: action.stickers };
    case 'addStickers':
      return { ...doc, stickers: [...doc.stickers, ...action.stickers] };
    case 'updateStickers': {
      const map = new Map(action.patches.map((p) => [p.id, p]));
      return {
        ...doc,
        stickers: doc.stickers.map((s) => (map.has(s.id) ? { ...s, ...map.get(s.id)! } : s)),
      };
    }
    case 'deleteStickers': {
      const set = new Set(action.ids);
      return { ...doc, stickers: doc.stickers.filter((s) => !set.has(s.id)) };
    }
    case 'reorder':
      return { ...doc, stickers: reorderStickers(doc.stickers, action.ids, action.direction) };
    case 'applyCut': {
      const set = new Set(action.ids);
      return {
        ...doc,
        stickers: doc.stickers.map((s) =>
          set.has(s.id) ? { ...s, cut: action.cut ? { ...action.cut } : null } : s,
        ),
      };
    }
    default:
      return doc;
  }
}

export function historyReducer(state: History, action: DocAction): History {
  // Opening a project replaces everything and starts a fresh undo history.
  if (action.type === 'load') return initHistory(action.doc);
  if (action.type === 'undo') {
    if (!state.past.length) return state;
    const prev = state.past[state.past.length - 1];
    return { past: state.past.slice(0, -1), present: prev, future: [state.present, ...state.future] };
  }
  if (action.type === 'redo') {
    if (!state.future.length) return state;
    const [next, ...rest] = state.future;
    return { past: [...state.past, state.present], present: next, future: rest };
  }
  const next = applyDoc(state.present, action);
  if (next === state.present) return state;
  return {
    past: [...state.past, state.present].slice(-MAX_HISTORY),
    present: next,
    future: [],
  };
}

let idCounter = 0;
export function newId(prefix = 's'): string {
  idCounter += 1;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}`;
}
