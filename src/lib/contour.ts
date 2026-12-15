// Contour cut lines: trace the outer edge of artwork from its transparency,
// pushed outward by a distance. Pure functions, no DOM. Units: mm.
//
// Pipeline:
//  1. Resample the alpha mask onto a square grid in mm (with room for the offset).
//  2. Grow the artwork by the offset using an exact Euclidean distance transform.
//     Separate parts merge automatically once the grown areas touch.
//  3. Trace pixel boundaries into closed loops; drop holes and anything nested inside.
//  4. Smooth (moving average) and simplify (Ramer–Douglas–Peucker).

import { pointInPolygon, polygonArea, type Polygon, type Pt } from './geometry';

export interface MaskLike {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface ContourOptions {
  widthMm: number;
  heightMm: number;
  offsetMm: number;
  /** 0 = follow every detail, 100 = very smooth. */
  smoothness: number;
  /** Alpha (0–255) at or above which a pixel counts as artwork. */
  threshold?: number;
  /** Longest grid side in cells (precision vs. speed). */
  maxGrid?: number;
  /**
   * Bridge notches and gaps in the cut line narrower than about twice this (mm),
   * without moving the line further from the artwork elsewhere. 0 = off.
   */
  fillGapsMm?: number;
  /**
   * Round inward corners of the cut line to at least this radius (mm) and
   * output a smooth curve instead of straight segments. 0 = off.
   */
  roundCornersMm?: number;
}

const INF = 1e20;

/** 1-D squared Euclidean distance transform (Felzenszwalb & Huttenlocher). */
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/** Squared distance (in cells) from every cell to the nearest foreground cell. */
export function distanceTransform(fg: Uint8Array, w: number, h: number): Float64Array {
  const out = new Float64Array(w * h);
  const n = Math.max(w, h);
  const f = new Float64Array(n),
    d = new Float64Array(n),
    z = new Float64Array(n + 1);
  const v = new Int32Array(n);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = fg[y * w + x] ? 0 : INF;
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) out[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = out[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) out[y * w + x] = d[x];
  }
  return out;
}

/**
 * Trace the boundaries of a binary grid into closed loops (vertices at cell
 * corners). Outer boundaries have positive area, holes negative. Diagonal-only
 * contact does not connect cells.
 */
export function traceLoops(fg: Uint8Array, w: number, h: number): Polygon[] {
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? fg[y * w + x] : 0);
  // Directed edges, with the foreground on the walker's right (clockwise on screen).
  const ex0: number[] = [],
    ey0: number[] = [],
    ex1: number[] = [],
    ey1: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!fg[y * w + x]) continue;
      if (!at(x, y - 1)) { ex0.push(x); ey0.push(y); ex1.push(x + 1); ey1.push(y); }
      if (!at(x + 1, y)) { ex0.push(x + 1); ey0.push(y); ex1.push(x + 1); ey1.push(y + 1); }
      if (!at(x, y + 1)) { ex0.push(x + 1); ey0.push(y + 1); ex1.push(x); ey1.push(y + 1); }
      if (!at(x - 1, y)) { ex0.push(x); ey0.push(y + 1); ex1.push(x); ey1.push(y); }
    }
  }
  const W = w + 1;
  const outgoing = new Map<number, number[]>();
  for (let i = 0; i < ex0.length; i++) {
    const k = ey0[i] * W + ex0[i];
    const list = outgoing.get(k);
    if (list) list.push(i);
    else outgoing.set(k, [i]);
  }
  const used = new Uint8Array(ex0.length);
  const loops: Polygon[] = [];
  for (let start = 0; start < ex0.length; start++) {
    if (used[start]) continue;
    const loop: Pt[] = [];
    let e = start;
    while (!used[e]) {
      used[e] = 1;
      // Use edge midpoints: removes the hard staircase and keeps points evenly spaced.
      loop.push({ x: (ex0[e] + ex1[e]) / 2, y: (ey0[e] + ey1[e]) / 2 });
      const cands = outgoing.get(ey1[e] * W + ex1[e]);
      if (!cands) break;
      const free = cands.filter((c) => !used[c]);
      if (!free.length) break;
      if (free.length === 1) {
        e = free[0];
      } else {
        // Saddle point: turn right, so cells touching only at a corner stay separate.
        const dx = ex1[e] - ex0[e],
          dy = ey1[e] - ey0[e];
        const rx = -dy,
          ry = dx;
        e = free.find((c) => ex1[c] - ex0[c] === rx && ey1[c] - ey0[c] === ry) ?? free[0];
      }
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

/** Circular moving average over `radius` neighbours on each side. */
export function smoothLoop(poly: Polygon, radius: number): Polygon {
  const n = poly.length;
  if (radius < 1 || n < 5) return poly;
  const r = Math.min(radius, Math.floor((n - 1) / 2));
  const out: Polygon = new Array(n);
  let sx = 0,
    sy = 0;
  for (let k = -r; k <= r; k++) {
    const p = poly[(k + n) % n];
    sx += p.x;
    sy += p.y;
  }
  const c = 2 * r + 1;
  for (let i = 0; i < n; i++) {
    out[i] = { x: sx / c, y: sy / c };
    const add = poly[(i + r + 1) % n],
      rem = poly[(i - r + n) % n];
    sx += add.x - rem.x;
    sy += add.y - rem.y;
  }
  return out;
}

/** Ramer–Douglas–Peucker simplification for a closed loop. */
export function simplifyLoop(poly: Polygon, tolerance: number): Polygon {
  if (poly.length < 8 || tolerance <= 0) return poly;
  // Split the loop at two far-apart points and simplify each half.
  let far = 0,
    best = -1;
  for (let i = 1; i < poly.length; i++) {
    const d = (poly[i].x - poly[0].x) ** 2 + (poly[i].y - poly[0].y) ** 2;
    if (d > best) {
      best = d;
      far = i;
    }
  }
  const a = rdp(poly.slice(0, far + 1), tolerance);
  const b = rdp([...poly.slice(far), poly[0]], tolerance);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

function rdp(pts: Polygon, tol: number): Polygon {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  const tol2 = tol * tol;
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const a = pts[s],
      b = pts[e];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1e-12;
    let maxD = -1,
      idx = -1;
    for (let i = s + 1; i < e; i++) {
      const p = pts[i];
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
      const qx = a.x + t * dx - p.x,
        qy = a.y + t * dy - p.y;
      const d = qx * qx + qy * qy;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tol2 && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * Build the cut outline(s) for artwork. Returns polygons in sticker-local mm
 * (0,0 = top-left of the artwork box). Empty array means no artwork was found.
 */
export function traceContour(mask: MaskLike, opts: ContourOptions): Polygon[] {
  const { widthMm: W, heightMm: H } = opts;
  const offset = Math.max(0, opts.offsetMm);
  const gap = Math.max(0, opts.fillGapsMm ?? 0);
  const corner = Math.max(0, opts.roundCornersMm ?? 0);
  const threshold = opts.threshold ?? 128;
  const maxGrid = opts.maxGrid ?? 420;
  const res = Math.max(W, H) / maxGrid; // mm per cell
  const pad = Math.ceil((offset + gap + corner) / res) + 2;
  const gw = Math.ceil(W / res) + 2 * pad;
  const gh = Math.ceil(H / res) + 2 * pad;

  // 1. Resample (nearest neighbour) onto the grid.
  const fg = new Uint8Array(gw * gh);
  let any = false;
  for (let gy = 0; gy < gh; gy++) {
    const Y = (gy - pad + 0.5) * res;
    if (Y < 0 || Y >= H) continue;
    const my = Math.min(mask.height - 1, Math.floor((Y / H) * mask.height));
    for (let gx = 0; gx < gw; gx++) {
      const X = (gx - pad + 0.5) * res;
      if (X < 0 || X >= W) continue;
      const mx = Math.min(mask.width - 1, Math.floor((X / W) * mask.width));
      if (mask.data[my * mask.width + mx] >= threshold) {
        fg[gy * gw + gx] = 1;
        any = true;
      }
    }
  }
  if (!any) return [];

  // 2. Grow by the offset. To fill gaps, grow further by the gap size and then
  //    shrink back by it ("closing"): narrow notches stay filled, the rest returns
  //    to the normal distance.
  let grown: Uint8Array = fg;
  if (offset + gap > 0) {
    const dist2 = distanceTransform(fg, gw, gh);
    const r = (offset + gap) / res;
    const r2 = r * r;
    grown = new Uint8Array(gw * gh);
    for (let i = 0; i < grown.length; i++) grown[i] = dist2[i] <= r2 ? 1 : 0;
  }
  if (gap > 0) {
    const outside = new Uint8Array(gw * gh);
    for (let i = 0; i < outside.length; i++) outside[i] = grown[i] ? 0 : 1;
    const toOutside2 = distanceTransform(outside, gw, gh);
    const g = gap / res;
    const g2 = g * g;
    for (let i = 0; i < grown.length; i++) if (grown[i] && toOutside2[i] <= g2) grown[i] = 0;
    // Never cut closer to the artwork than the plain offset would.
    if (offset > 0) {
      const d2 = distanceTransform(fg, gw, gh);
      const r2 = (offset / res) ** 2;
      for (let i = 0; i < grown.length; i++) if (d2[i] <= r2) grown[i] = 1;
    } else for (let i = 0; i < grown.length; i++) if (fg[i]) grown[i] = 1;
  }

  // 2b. Round corners: give inward corners (dips) at least the corner radius
  //     ("closing" only adds area, so the line never moves closer to the art).
  //     Outward corners already curve with the offset as radius; the smooth
  //     curve output below stops them looking pointed.
  if (corner > 0) {
    const c = corner / res;
    grown = erode(dilate(grown, gw, gh, c), gw, gh, c);
  }

  // 3. Trace, keep outer loops only (holes are ignored).
  const minArea = 4; // cells²: ignore specks
  let outers = traceLoops(grown, gw, gh).filter((l) => polygonArea(l) > minArea);
  // Drop islands sitting inside a hole of another shape.
  outers = outers.filter((l, i) => !outers.some((o, j) => j !== i && polygonArea(o) > polygonArea(l) && pointInPolygon(l[0], o)));

  // 4. Smooth + simplify, convert cells → mm.
  const s = Math.max(0, Math.min(100, opts.smoothness)) / 100;
  const radiusCells = Math.round((s * 2.5) / res); // up to ±2.5 mm of averaging
  const tolMm = Math.max(0.02, res * 0.35) + s * 0.1;
  return outers.map((loop) => {
    if (corner > 0) {
      // Smooth curve instead of straight segments: no simplification; evenly
      // spaced points (0.25 mm) averaged twice. The averaging span is kept small
      // next to the offset (outward curves have the offset as radius, and
      // averaging pulls them in slightly).
      const span = Math.min(1, Math.max(0.25, 0.4 * offset)); // mm each side
      const pre = smoothLoop(loop, Math.max(radiusCells, Math.round(Math.min(span, 0.5) / res)));
      const mm = pre.map((p) => ({ x: (p.x - pad) * res, y: (p.y - pad) * res }));
      const k = Math.max(1, Math.round(span / 0.25));
      // Then drop points that don't change the curve (within 0.005 mm): far
      // fewer on gentle curves, all of them kept on tight bends.
      return simplifyLoop(smoothLoop(smoothLoop(resampleLoop(mm, 0.25), k), k), 0.005);
    }
    const smooth = smoothLoop(loop, radiusCells);
    const mm = smooth.map((p) => ({ x: (p.x - pad) * res, y: (p.y - pad) * res }));
    return simplifyLoop(mm, tolMm);
  });
}

/** Cells within `r` cells of a set cell. */
function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const d2 = distanceTransform(mask, w, h);
  const r2 = r * r;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d2[i] <= r2 ? 1 : 0;
  return out;
}

/** Set cells further than `r` cells from any unset cell. */
function erode(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
  const d2 = distanceTransform(inv, w, h);
  const r2 = r * r;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = mask[i] && d2[i] > r2 ? 1 : 0;
  return out;
}

/** Points every `step` mm along a closed loop (keeps its shape, evens out spacing). */
export function resampleLoop(poly: Polygon, step: number): Polygon {
  const n = poly.length;
  if (n < 3) return poly;
  let total = 0;
  for (let i = 0; i < n; i++) total += Math.hypot(poly[(i + 1) % n].x - poly[i].x, poly[(i + 1) % n].y - poly[i].y);
  const count = Math.max(8, Math.round(total / step));
  const d = total / count;
  const out: Polygon = [];
  let i = 0,
    t = 0; // position: segment i, distance t into it
  for (let k = 0; k < count; k++) {
    let target = d;
    if (k === 0) target = 0;
    for (;;) {
      const a = poly[i],
        b = poly[(i + 1) % n];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (t + target <= len || i === n - 1) {
        t += target;
        const f = len > 0 ? Math.min(1, t / len) : 0;
        out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
        break;
      }
      target -= len - t;
      t = 0;
      i++;
    }
  }
  return out;
}
