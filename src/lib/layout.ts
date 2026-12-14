// Arranging stickers: filling the page with copies, aligning and spacing. Units: mm.

import type { Box } from './geometry';

export interface Placed {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Box, b: Box, gap: number) =>
  a.x < b.x + b.w + gap - 1e-6 && b.x < a.x + a.w + gap - 1e-6 && a.y < b.y + b.h + gap - 1e-6 && b.y < a.y + a.h + gap - 1e-6;

/**
 * Positions (sticker x, y) for as many copies as fit on the page in a grid, centred inside
 * the margins, `gap` apart, measured between footprints (the cut line when there is one).
 * `footprint` is relative to the sticker's x, y. Spots that would touch `others` are skipped.
 */
export function fillPagePositions(opts: {
  footprint: Box;
  page: { w: number; h: number };
  marginMm: number;
  gapMm: number;
  others?: Box[];
}): { x: number; y: number }[] {
  const { footprint: f, page, marginMm: m, gapMm: g, others = [] } = opts;
  const W = page.w - 2 * m;
  const H = page.h - 2 * m;
  if (f.w <= 0 || f.h <= 0) return [];
  const cols = Math.floor((W + g + 1e-6) / (f.w + g));
  const rows = Math.floor((H + g + 1e-6) / (f.h + g));
  if (cols < 1 || rows < 1) return [];
  const x0 = m + (W - (cols * f.w + (cols - 1) * g)) / 2;
  const y0 = m + (H - (rows * f.h + (rows - 1) * g)) / 2;
  const out: { x: number; y: number }[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const box = { x: x0 + c * (f.w + g), y: y0 + r * (f.h + g), w: f.w, h: f.h };
      if (others.some((o) => overlaps(box, o, g))) continue;
      out.push({ x: box.x - f.x, y: box.y - f.y });
    }
  return out;
}

export type AlignMode = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';

/** Line stickers up along an edge or centre line of the selection. Returns new x/y per sticker. */
export function alignBoxes(boxes: Placed[], mode: AlignMode): { id: string; x: number; y: number }[] {
  if (boxes.length < 2) return boxes.map(({ id, x, y }) => ({ id, x, y }));
  const minX = Math.min(...boxes.map((b) => b.x));
  const maxX = Math.max(...boxes.map((b) => b.x + b.w));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxY = Math.max(...boxes.map((b) => b.y + b.h));
  return boxes.map((b) => {
    let { x, y } = b;
    if (mode === 'left') x = minX;
    if (mode === 'right') x = maxX - b.w;
    if (mode === 'centre') x = (minX + maxX) / 2 - b.w / 2;
    if (mode === 'top') y = minY;
    if (mode === 'bottom') y = maxY - b.h;
    if (mode === 'middle') y = (minY + maxY) / 2 - b.h / 2;
    return { id: b.id, x, y };
  });
}

/** Space stickers so the gaps between them are equal (the outermost ones stay put). Needs 3 or more. */
export function distributeBoxes(boxes: Placed[], axis: 'horizontal' | 'vertical'): { id: string; x: number; y: number }[] {
  if (boxes.length < 3) return boxes.map(({ id, x, y }) => ({ id, x, y }));
  const h = axis === 'horizontal';
  const pos = (b: Placed) => (h ? b.x : b.y);
  const size = (b: Placed) => (h ? b.w : b.h);
  const sorted = [...boxes].sort((a, b) => pos(a) - pos(b));
  const start = pos(sorted[0]);
  const end = Math.max(...sorted.map((b) => pos(b) + size(b)));
  const gap = (end - start - sorted.reduce((n, b) => n + size(b), 0)) / (sorted.length - 1);
  let cursor = start;
  const out = new Map<string, number>();
  for (const b of sorted) {
    out.set(b.id, cursor);
    cursor += size(b) + gap;
  }
  return boxes.map((b) => ({ id: b.id, x: h ? out.get(b.id)! : b.x, y: h ? b.y : out.get(b.id)! }));
}
