/**
 * Cutting marks (crop marks): short printed lines that show where to cut with a
 * knife or guillotine. All in mm, page coordinates.
 *
 * - Corners of neighbouring stickers (touching, or up to 8 mm apart) merge into
 *   one point in the middle of the gap, and the marks run along the middle of
 *   the gaps: a cross between four cards, a "T" at the edge of the block.
 * - A corner with no neighbour gets marks pointing outwards (an "L"), stopping
 *   before they reach another sticker.
 * - Marks never run over a sticker or along an edge that has a sticker on one
 *   side only, so nothing is printed on a sticker itself.
 * - Optionally, short ticks at the page edges line up with every sticker edge.
 */

export interface CropMarkSettings {
  enabled: boolean;
  /** CSS hex colour. */
  colour: string;
  /** Length of each mark, mm. */
  lengthMm: number;
  /** Also put ticks at the page edges, in line with the sticker edges. */
  atPageEdges: boolean;
}

export const DEFAULT_CROP_MARKS: CropMarkSettings = { enabled: false, colour: '#000000', lengthMm: 5, atPageEdges: true };

/** Line thickness of the marks, mm. */
export const CROP_MARK_WIDTH_MM = 0.2;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const EPS = 0.05; // mm: edges this close count as touching
const STEP = 0.1; // mm: walking step along a mark
const MIN_MARK = 2; // mm: shorter marks are dropped
const MERGE = 8; // mm: corners of different stickers this close share one mark

export function cropMarkSegments(boxes: Rect[], page: { w: number; h: number }, opts: Pick<CropMarkSettings, 'lengthMm' | 'atPageEdges'>): Segment[] {
  const L = Math.max(0.5, opts.lengthMm);
  const rects = boxes.filter((b) => b.w > 0 && b.h > 0).map((b) => ({ x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y + b.h }));
  if (!rects.length) return [];

  // Corners of neighbouring stickers merge into one point (their average).
  const groups: { x0: number; y0: number; boxes: Set<number>; xs: number[]; ys: number[] }[] = [];
  rects.forEach((r, i) => {
    for (const [x, y] of [
      [r.x1, r.y1],
      [r.x2, r.y1],
      [r.x1, r.y2],
      [r.x2, r.y2],
    ]) {
      const g = groups.find((g) => !g.boxes.has(i) && Math.abs(g.x0 - x) <= MERGE && Math.abs(g.y0 - y) <= MERGE);
      if (g) {
        g.boxes.add(i);
        g.xs.push(x);
        g.ys.push(y);
      } else groups.push({ x0: x, y0: y, boxes: new Set([i]), xs: [x], ys: [y] });
    }
  });
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const points = groups.map((g) => ({ x: mean(g.xs), y: mean(g.ys) }));

  /** May a mark pass through (x, y), moving horizontally (h) or vertically? */
  const free = (x: number, y: number, h: boolean) => {
    if (x < -EPS || y < -EPS || x > page.w + EPS || y > page.h + EPS) return false;
    let before = false,
      after = false;
    for (const r of rects) {
      if (x > r.x1 + EPS && x < r.x2 - EPS && y > r.y1 + EPS && y < r.y2 - EPS) return false; // over a sticker
      if (h) {
        // Running along a horizontal edge: is there a sticker just above / below?
        if (x > r.x1 + EPS && x < r.x2 - EPS) {
          if (Math.abs(r.y2 - y) <= EPS) before = true;
          if (Math.abs(r.y1 - y) <= EPS) after = true;
        }
      } else if (y > r.y1 + EPS && y < r.y2 - EPS) {
        if (Math.abs(r.x2 - x) <= EPS) before = true;
        if (Math.abs(r.x1 - x) <= EPS) after = true;
      }
    }
    // Along an edge with a sticker on one side only: that is the sticker's own edge.
    return before === after;
  };

  const segments: Segment[] = [];
  const mark = (x: number, y: number, dx: number, dy: number) => {
    let len = 0;
    while (len + STEP <= L + 1e-9 && free(x + dx * (len + STEP), y + dy * (len + STEP), dy === 0)) len += STEP;
    if (len >= MIN_MARK) segments.push({ x1: x, y1: y, x2: x + dx * len, y2: y + dy * len });
  };

  for (const p of points) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) mark(p.x, p.y, dx, dy);

  if (opts.atPageEdges) {
    const uniq = (vals: number[]) => vals.sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 0.5);
    for (const x of uniq(points.map((p) => p.x))) {
      if (x <= EPS || x >= page.w - EPS) continue;
      mark(x, 0, 0, 1);
      mark(x, page.h, 0, -1);
    }
    for (const y of uniq(points.map((p) => p.y))) {
      if (y <= EPS || y >= page.h - EPS) continue;
      mark(0, y, 1, 0);
      mark(page.w, y, -1, 0);
    }
  }
  return segments;
}
