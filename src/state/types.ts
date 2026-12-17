import type { CropMarkSettings } from '../lib/cropMarks';
// Document model. Every length is in millimetres.
import type { TextSpec } from '../lib/textArt';

export type Orientation = 'portrait' | 'landscape';

export interface PageSetup {
  /** One of PAGE_SIZES ids, or 'custom'. */
  sizeId: string;
  /** Portrait (unrotated) dimensions in mm. */
  baseW: number;
  baseH: number;
  orientation: Orientation;
}

export type PresetShape = 'circle' | 'oval' | 'square' | 'rectangle' | 'rounded';

export interface CutSettings {
  mode: 'contour' | 'preset';
  /** Contour mode: distance from artwork edge to cut line. */
  offsetMm: number;
  /** Contour mode: 0 (follow every detail) … 100 (very smooth). */
  smoothness: number;
  /** Contour mode: bridge notches and gaps narrower than about twice this, mm (0 = off). */
  fillGapsMm: number;
  /** Contour mode: round inward corners to at least this radius and draw a smooth curve, mm (0 = off). */
  roundCornersMm: number;
  /** Preset mode. */
  shape: PresetShape;
  paddingMm: number;
  cornerRadiusMm: number;
  /** Fill the space between artwork and cut line with a colour. */
  fill: boolean;
  /** Fill colour as #rrggbb. */
  fillColor: string;
  /** Print colour this far past the cut line (0 = off). */
  bleedMm: number;
}

export interface Sticker {
  id: string;
  assetId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  lockAspect: boolean;
  /** Degrees, clockwise, around the sticker's centre. Missing = 0. */
  rotation?: number;
  cut: CutSettings | null;
}

export interface GridSettings {
  spacingMm: number;
  show: boolean;
  snap: boolean;
}

export interface LayerVisibility {
  stickers: boolean;
  cutLines: boolean;
  /** Missing in projects saved before cutting marks existed (= shown). */
  cropMarks?: boolean;
}

/** A cut line around the whole sheet (rounded rectangle), for kiss-cut sticker sheets. */
export interface SheetCut {
  enabled: boolean;
  /** Distance from the paper edge, mm. */
  insetMm: number;
  /** Corner rounding, mm. */
  radiusMm: number;
}

export interface DocState {
  page: PageSetup;
  marginMm: number;
  gapMm: number;
  grid: GridSettings;
  /** Array order is stacking order: last item is on top. */
  stickers: Sticker[];
  layers: LayerVisibility;
  /** Missing in projects saved before this existed. */
  sheetCut?: SheetCut;
  /** Cutting marks for knife or guillotine. Missing = off. */
  cropMarks?: CropMarkSettings;
  /**
   * Every sheet of the project (same paper and settings). The entry at `currentSheet` is
   * out of date: `stickers` above is the sheet being edited. Missing = a single sheet.
   */
  sheets?: Sticker[][];
  currentSheet?: number;
}

export type AssetKind = 'png' | 'jpg' | 'svg' | 'pdf';

/** Pixel pictures (PNG, JPG): have a resolution, can have their background removed. */
export const isRaster = (kind: AssetKind | undefined) => kind === 'png' || kind === 'jpg';

export interface AlphaMask {
  width: number;
  height: number;
  /** One byte of alpha (0–255) per pixel, row-major. */
  data: Uint8Array;
}

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  /** PNG: original file. PDF: whole original file. SVG: sanitized SVG as UTF-8. */
  bytes: Uint8Array;
  /** PDF only: zero-based page index. */
  pageIndex?: number;
  /** URL of an image used for on-screen preview. */
  previewUrl: string;
  /** Size the artwork has when first placed, in mm. */
  naturalW: number;
  naturalH: number;
  /** PNG only: pixel dimensions (for the 300 DPI check). */
  pixelW?: number;
  pixelH?: number;
  mask: AlphaMask;
  hasTransparency: boolean;
  /** Text stickers: the settings they were drawn from, so they can be edited. */
  text?: TextSpec;
}

export const DEFAULT_CUT: CutSettings = {
  mode: 'contour',
  offsetMm: 2,
  smoothness: 40,
  fillGapsMm: 0,
  roundCornersMm: 0,
  shape: 'rounded',
  paddingMm: 2,
  cornerRadiusMm: 3,
  fill: false,
  fillColor: '#ffffff',
  bleedMm: 0,
};
