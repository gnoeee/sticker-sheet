// Builds the cut line for a sticker, in sticker-local mm (0,0 = artwork top-left).
import type { Asset, CutSettings, PresetShape, SheetCut, Sticker } from '../state/types';
import { traceContour, type MaskLike } from './contour';
import type { Polygon } from './geometry';

const CIRCLE_SEGMENTS = 144;
const CORNER_SEGMENTS = 16;

function ellipse(cx: number, cy: number, rx: number, ry: number): Polygon {
  return Array.from({ length: CIRCLE_SEGMENTS }, (_, i) => {
    const a = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
  });
}

export function roundedRect(x: number, y: number, w: number, h: number, radius: number): Polygon {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  if (r === 0) {
    return [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
  }
  const pts: Polygon = [];
  const corners = [
    { cx: x + w - r, cy: y + r, start: -Math.PI / 2 },
    { cx: x + w - r, cy: y + h - r, start: 0 },
    { cx: x + r, cy: y + h - r, start: Math.PI / 2 },
    { cx: x + r, cy: y + r, start: Math.PI },
  ];
  for (const c of corners) {
    for (let i = 0; i <= CORNER_SEGMENTS; i++) {
      const a = c.start + (i / CORNER_SEGMENTS) * (Math.PI / 2);
      pts.push({ x: c.cx + r * Math.cos(a), y: c.cy + r * Math.sin(a) });
    }
  }
  return pts;
}

/** Preset cut shapes around a w×h artwork box. */
/** The cut line around the whole sheet, in page mm, or null when it is off. */
export function sheetCutPolygon(sheet: SheetCut | undefined, pageW: number, pageH: number): Polygon | null {
  if (!sheet?.enabled) return null;
  const w = pageW - 2 * sheet.insetMm;
  const h = pageH - 2 * sheet.insetMm;
  if (w <= 1 || h <= 1) return null;
  return roundedRect(sheet.insetMm, sheet.insetMm, w, h, Math.max(0, Math.min(sheet.radiusMm, w / 2, h / 2)));
}

export function presetOutline(shape: PresetShape, w: number, h: number, padding: number, cornerRadius: number): Polygon {
  const cx = w / 2,
    cy = h / 2;
  switch (shape) {
    case 'circle': {
      const r = Math.max(w, h) / 2 + padding;
      return ellipse(cx, cy, r, r);
    }
    case 'oval':
      return ellipse(cx, cy, w / 2 + padding, h / 2 + padding);
    case 'square': {
      const side = Math.max(w, h) + 2 * padding;
      return roundedRect(cx - side / 2, cy - side / 2, side, side, 0);
    }
    case 'rectangle':
      return roundedRect(-padding, -padding, w + 2 * padding, h + 2 * padding, 0);
    case 'rounded':
      return roundedRect(-padding, -padding, w + 2 * padding, h + 2 * padding, cornerRadius);
  }
}

export interface OutlineResult {
  polys: Polygon[];
  /** Plain-language note shown to the user (e.g. why a fallback shape was used). */
  note?: string;
}

const FALLBACK_RADIUS = 3;

export function computeOutline(
  w: number,
  h: number,
  cut: CutSettings,
  art: { mask: MaskLike; hasTransparency: boolean },
): OutlineResult {
  if (cut.mode === 'preset') {
    return { polys: [presetOutline(cut.shape, w, h, cut.paddingMm, cut.cornerRadiusMm)] };
  }
  const fallback = (note: string): OutlineResult => ({
    polys: [roundedRect(-cut.offsetMm, -cut.offsetMm, w + 2 * cut.offsetMm, h + 2 * cut.offsetMm, FALLBACK_RADIUS)],
    note,
  });
  if (!art.hasTransparency) {
    return fallback(
      "This artwork has no see-through background, so its edge can't be traced. A rounded rectangle was used instead. Try “Remove background” in the Selected sticker panel, or use a PNG with a transparent background, to get a shaped cut line.",
    );
  }
  const polys = traceContour(art.mask, { widthMm: w, heightMm: h, offsetMm: cut.offsetMm, smoothness: cut.smoothness, fillGapsMm: cut.fillGapsMm ?? 0, roundCornersMm: cut.roundCornersMm ?? 0 });
  if (!polys.length) return fallback('No visible artwork was found to trace, so a rounded rectangle was used instead.');
  return { polys };
}

// Cache: tracing is the slow part, so reuse results for identical inputs.
const cache = new Map<string, OutlineResult>();
const CACHE_MAX = 400;

export function outlineForSticker(s: Sticker, asset: Asset | undefined): OutlineResult | null {
  if (!s.cut || !asset) return null;
  // Fill and bleed settings don't change the outline, so leave them out of the cache key.
  const { fill: _fill, fillColor: _fillColor, bleedMm: _bleed, ...shapeSettings } = s.cut;
  const key = [asset.id, s.w.toFixed(3), s.h.toFixed(3), JSON.stringify(shapeSettings)].join('|');
  let r = cache.get(key);
  if (!r) {
    r = computeOutline(s.w, s.h, s.cut, asset);
    cache.set(key, r);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return r;
}
