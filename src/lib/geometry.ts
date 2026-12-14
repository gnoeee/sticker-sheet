// Pure geometry helpers (snapping, spacing checks). Units: mm.

export interface Pt {
  x: number;
  y: number;
}
export type Polygon = Pt[];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

// ---------- Snapping ----------

export function snapValue(v: number, step: number): number {
  if (!(step > 0)) return v;
  // Round to remove float noise such as 14.999999.
  return Math.round(Math.round(v / step) * step * 1e6) / 1e6;
}

export function snapPoint(p: Pt, step: number): Pt {
  return { x: snapValue(p.x, step), y: snapValue(p.y, step) };
}

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/**
 * Snap a box being resized from one corner. The opposite corner stays fixed,
 * the dragged corner lands on the grid. With an aspect ratio (w / h), only the
 * width is snapped and the height follows it.
 */
export function snapResize(
  box: Box,
  corner: Corner,
  step: number,
  aspect: number | null,
  minSize = 1,
): Box {
  const left = corner.includes('left');
  const top = corner.includes('top');
  const fixedX = left ? box.x + box.w : box.x;
  const fixedY = top ? box.y + box.h : box.y;
  const movingX = left ? box.x : box.x + box.w;
  const movingY = top ? box.y : box.y + box.h;

  let w = Math.abs(snapValue(movingX, step) - fixedX);
  if (w < minSize) w = Math.max(minSize, step > 0 ? step : minSize);
  let h: number;
  if (aspect && aspect > 0) {
    h = w / aspect;
  } else {
    h = Math.abs(snapValue(movingY, step) - fixedY);
    if (h < minSize) h = Math.max(minSize, step > 0 ? step : minSize);
  }
  return {
    x: left ? fixedX - w : fixedX,
    y: top ? fixedY - h : fixedY,
    w,
    h,
  };
}

// ---------- Polygons ----------

export function bboxOf(poly: Polygon): BBox {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function bboxOfMany(polys: Polygon[]): BBox {
  return polys.map(bboxOf).reduce(
    (a, b) => ({
      minX: Math.min(a.minX, b.minX),
      minY: Math.min(a.minY, b.minY),
      maxX: Math.max(a.maxX, b.maxX),
      maxY: Math.max(a.maxY, b.maxY),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );
}

export function rectPolygon(b: Box): Polygon {
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ];
}

/** A sticker's box and turn: `rotation` is in degrees, clockwise, around the box centre. */
export interface Placement extends Box {
  rotation?: number;
}

/** Turn degrees into the range 0 ≤ r < 360. */
export const normalizeRotation = (r: number) => ((Math.round(r * 1000) / 1000) % 360 + 360) % 360;

/** Map a point in the sticker's own (unturned) coordinates to the page. */
export function toPage(s: Placement, p: Pt): Pt {
  const r = ((s.rotation ?? 0) * Math.PI) / 180;
  if (!r) return { x: s.x + p.x, y: s.y + p.y };
  const cx = s.w / 2;
  const cy = s.h / 2;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return { x: s.x + cx + dx * cos - dy * sin, y: s.y + cy + dx * sin + dy * cos };
}

/** A sticker-local polygon (such as its cut line) as it sits on the page. */
export const placePolygon = (poly: Polygon, s: Placement): Polygon => poly.map((p) => toPage(s, p));

/** The sticker's artwork rectangle as it sits on the page (turned when rotated). */
export const placedRect = (s: Placement): Polygon => placePolygon(rectPolygon({ x: 0, y: 0, w: s.w, h: s.h }), s);

/** Smallest upright box around some polygons. */
export function boundsOf(polys: Polygon[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys)
    for (const pt of p) {
      x0 = Math.min(x0, pt.x); y0 = Math.min(y0, pt.y);
      x1 = Math.max(x1, pt.x); y1 = Math.max(y1, pt.y);
    }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function translatePolygon(poly: Polygon, dx: number, dy: number): Polygon {
  return poly.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

export function polygonArea(poly: Polygon): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  }
  return a / 2;
}

export function pointInPolygon(p: Pt, poly: Polygon): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function pointSegDist2(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = a.x + t * dx - p.x,
    qy = a.y + t * dy - p.y;
  return qx * qx + qy * qy;
}

function cross(o: Pt, a: Pt, b: Pt): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function segmentsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a),
    d2 = cross(c, d, b),
    d3 = cross(a, b, c),
    d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function segmentDistance(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.sqrt(
    Math.min(pointSegDist2(a, c, d), pointSegDist2(b, c, d), pointSegDist2(c, a, b), pointSegDist2(d, a, b)),
  );
}

/** Shortest distance between two closed outlines. 0 if they overlap or one contains the other. */
export function polygonDistance(P: Polygon, Q: Polygon): number {
  if (!P.length || !Q.length) return Infinity;
  if (pointInPolygon(P[0], Q) || pointInPolygon(Q[0], P)) return 0;
  let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    for (let j = 0; j < Q.length; j++) {
      const d = segmentDistance(a, b, Q[j], Q[(j + 1) % Q.length]);
      if (d < best) {
        best = d;
        if (best === 0) return 0;
      }
    }
  }
  return best;
}

export function shapesDistance(A: Polygon[], B: Polygon[]): number {
  let best = Infinity;
  for (const p of A) for (const q of B) best = Math.min(best, polygonDistance(p, q));
  return best;
}

// ---------- Spacing checks ----------

export interface Shape {
  id: string;
  /** Outline(s) in page coordinates: cut line, or the artwork box when there is no cut line. */
  polys: Polygon[];
}

export interface GapViolation {
  a: string;
  b: string;
  distance: number;
}

/** Find pairs of stickers closer than `minGap` (measured between outlines). Warnings only. */
export function findGapViolations(shapes: Shape[], minGap: number): GapViolation[] {
  const boxes = shapes.map((s) => bboxOfMany(s.polys));
  const out: GapViolation[] = [];
  const eps = 1e-6;
  for (let i = 0; i < shapes.length; i++) {
    for (let j = i + 1; j < shapes.length; j++) {
      const a = boxes[i],
        b = boxes[j];
      // Quick reject: bounding boxes are already far enough apart.
      if (
        a.maxX + minGap <= b.minX ||
        b.maxX + minGap <= a.minX ||
        a.maxY + minGap <= b.minY ||
        b.maxY + minGap <= a.minY
      ) {
        continue;
      }
      const d = shapesDistance(shapes[i].polys, shapes[j].polys);
      if (d < minGap - eps) out.push({ a: shapes[i].id, b: shapes[j].id, distance: d });
    }
  }
  return out;
}

/** Stickers whose outline crosses into the page margin (or beyond). */
export function findMarginViolations(shapes: Shape[], pageW: number, pageH: number, margin: number): string[] {
  const eps = 1e-6;
  return shapes
    .filter((s) => {
      const b = bboxOfMany(s.polys);
      return b.minX < margin - eps || b.minY < margin - eps || b.maxX > pageW - margin + eps || b.maxY > pageH - margin + eps;
    })
    .map((s) => s.id);
}

/** Stickers that are partly or fully outside the page. */
export function findOffPage(shapes: Shape[], pageW: number, pageH: number): string[] {
  const eps = 1e-6;
  return shapes
    .filter((s) => {
      const b = bboxOfMany(s.polys);
      return b.minX < -eps || b.minY < -eps || b.maxX > pageW + eps || b.maxY > pageH + eps;
    })
    .map((s) => s.id);
}
