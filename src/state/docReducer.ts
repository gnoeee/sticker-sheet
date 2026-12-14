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
  layers: { stickers: true, cutLines: true },
  sheetCut: { enabled: false, insetMm: 2, radiusMm: 4 },
};

export type StickerPatch = Partial<Omit<Sticker, 'id'>> & { id: string };

export type DocAction =
  | { type: 'setPage'; page: PageSetup }
  | { type: 'setMargin'; value: number }
  | { type: 'setGap'; value: number }
  | { type: 'setGrid'; grid: Partial<GridSettings> }
  | { type: 'setLayers'; layers: Partial<LayerVisibility> }
  | { type: 'addStickers'; stickers: Sticker[] }
  | { type: 'updateStickers'; patches: StickerPatch[] }
  | { type: 'deleteStickers'; ids: string[] }
  | { type: 'reorder'; ids: string[]; direction: 'forward' | 'backward' }
  | { type: 'applyCut'; ids: string[]; cut: CutSettings | null }
  | { type: 'load'; doc: DocState }
  | { type: 'setStickers'; stickers: Sticker[] }
  | { type: 'setSheetCut'; sheetCut: Partial<SheetCut> }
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

function applyDoc(doc: DocState, action: DocAction): DocState {
  switch (action.type) {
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
