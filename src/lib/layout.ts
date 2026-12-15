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

export interface DistributeResult {
  moves: { id: string; x: number; y: number }[];
  /** Rows (or columns) of 3 or more that were spaced. */
  spaced: number;
  /** Rows (or columns) of 3 or more left alone because spacing them would make stickers overlap. */
  tooTight: number;
}

/**
 * Space evenly, row by row (across) or column by column (down). Stickers whose
 * centres sit within the first sticker's height (width) form one row (column).
 * Each row of 3 or more keeps its outer two stickers and its order and gets
 * equal gaps in between. A row that would overlap, within itself or with
 * another sticker, is left as it is.
 */
export function distributeBoxes(boxes: Placed[], axis: 'horizontal' | 'vertical'): DistributeResult {
  const h = axis === 'horizontal';
  const pos = (b: Placed) => (h ? b.x : b.y);
  const size = (b: Placed) => (h ? b.w : b.h);
  // The other direction decides which line a sticker belongs to.
  const crossPos = (b: Placed) => (h ? b.y : b.x);
  const crossSize = (b: Placed) => (h ? b.h : b.w);
  const crossMid = (b: Placed) => crossPos(b) + crossSize(b) / 2;

  const lines: Placed[][] = [];
  for (const b of [...boxes].sort((a, c) => crossMid(a) - crossMid(c))) {
    const line = lines.find((l) => crossMid(b) >= crossPos(l[0]) && crossMid(b) <= crossPos(l[0]) + crossSize(l[0]));
    if (line) line.push(b);
    else lines.push([b]);
  }

  // Planned positions per line.
  const plans: Map<string, number>[] = [];
  let tooTight = 0;
  for (const line of lines) {
    if (line.length < 3) continue;
    const sorted = [...line].sort((a, c) => pos(a) - pos(c));
    const start = pos(sorted[0]);
    const end = Math.max(...sorted.map((b) => pos(b) + size(b)));
    const gap = (end - start - sorted.reduce((n, b) => n + size(b), 0)) / (sorted.length - 1);
    if (gap < 0) {
      tooTight++;
      continue;
    }
    const plan = new Map<string, number>();
    let cursor = start;
    for (const b of sorted) {
      plan.set(b.id, cursor);
      cursor += size(b) + gap;
    }
    plans.push(plan);
  }

  // A line whose spacing would push a sticker into one it didn't touch before
  // (for example a sticker of a neighbouring, uneven row) is left as it is.
  const place = (active: Map<string, number>[]) =>
    boxes.map((b) => {
      const p = active.find((pl) => pl.has(b.id))?.get(b.id);
      return { ...b, x: h && p !== undefined ? p : b.x, y: !h && p !== undefined ? p : b.y };
    });
  const touch = (a: Placed, c: Placed) => a.x < c.x + c.w - 1e-6 && c.x < a.x + a.w - 1e-6 && a.y < c.y + c.h - 1e-6 && c.y < a.y + a.h - 1e-6;
  let active = plans;
  for (;;) {
    const placed = place(active);
    let blocked: Map<string, number> | undefined;
    for (let i = 0; i < placed.length && !blocked; i++)
      for (let j = i + 1; j < placed.length && !blocked; j++)
        if (touch(placed[i], placed[j]) && !touch(boxes[i], boxes[j]))
          blocked = active.find((pl) => pl.has(placed[i].id) && pl.get(placed[i].id) !== pos(boxes[i])) ?? active.find((pl) => pl.has(placed[j].id));
    if (!blocked) break;
    active = active.filter((pl) => pl !== blocked);
    tooTight++;
  }
  const moves = place(active).map(({ id, x, y }) => ({ id, x, y }));
  return { moves, spaced: active.length, tooTight };
}
