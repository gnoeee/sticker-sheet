// Background removal by colour: makes pixels close to a background colour
// see-through. Pure functions on RGBA pixel arrays (no DOM), so they can be tested.

export type RGB = [number, number, number];

export interface RemoveOptions {
  /** Colour to remove. */
  color: RGB;
  /** 0–100: how different a colour may be and still count as background. */
  tolerance: number;
  /** Only remove background connected to the picture's edges (keeps white inside the design). */
  edgesOnly: boolean;
  /** Fade the border pixels for a smooth edge instead of a hard, jagged one. */
  softEdge: boolean;
}

const MAX_DIST = Math.sqrt(3 * 255 * 255);

/** Colour distance on a 0–100 scale. */
export function colorDistance(a: RGB, r: number, g: number, b: number): number {
  return (Math.sqrt((a[0] - r) ** 2 + (a[1] - g) ** 2 + (a[2] - b) ** 2) / MAX_DIST) * 100;
}

/**
 * Guess the background colour: the most common colour along the picture's
 * border (colours grouped into small buckets), averaged within its bucket.
 * Returns null if the border is already see-through.
 */
export function detectBackgroundColor(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): RGB | null {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  const visit = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    if (rgba[i + 3] < 128) return;
    const key = ((rgba[i] >> 4) << 8) | ((rgba[i + 1] >> 4) << 4) | (rgba[i + 2] >> 4);
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += rgba[i];
    e.g += rgba[i + 1];
    e.b += rgba[i + 2];
    buckets.set(key, e);
  };
  for (let x = 0; x < w; x++) {
    visit(x, 0);
    visit(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    visit(0, y);
    visit(w - 1, y);
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const e of buckets.values()) if (!best || e.n > best.n) best = e;
  if (!best) return null;
  return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
}

/** Returns a new RGBA array with the background made transparent. The input is not changed. */
export function removeBackground(
  rgba: Uint8ClampedArray | Uint8Array,
  w: number,
  h: number,
  opts: RemoveOptions,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const n = w * h;
  const tol = Math.max(0, Math.min(100, opts.tolerance));
  const dist = new Float32Array(n);
  const matches = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    dist[p] = colorDistance(opts.color, rgba[i], rgba[i + 1], rgba[i + 2]);
    // Already see-through pixels count as background too (so the fill can pass through them).
    if (dist[p] <= tol || rgba[i + 3] < 8) matches[p] = 1;
  }

  // Which pixels to clear.
  let remove: Uint8Array;
  if (!opts.edgesOnly) {
    remove = matches;
  } else {
    remove = new Uint8Array(n);
    const queue = new Int32Array(n);
    let head = 0,
      tail = 0;
    const seed = (p: number) => {
      if (matches[p] && !remove[p]) {
        remove[p] = 1;
        queue[tail++] = p;
      }
    };
    for (let x = 0; x < w; x++) {
      seed(x);
      seed((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      seed(y * w);
      seed(y * w + w - 1);
    }
    while (head < tail) {
      const p = queue[head++];
      const x = p % w,
        y = (p - x) / w;
      if (x > 0) seed(p - 1);
      if (x < w - 1) seed(p + 1);
      if (y > 0) seed(p - w);
      if (y < h - 1) seed(p + w);
    }
  }

  for (let p = 0; p < n; p++) if (remove[p]) out[p * 4 + 3] = 0;

  if (opts.softEdge) {
    // Pixels touching the cleared area that are fairly close to the background
    // colour (anti-aliased edge pixels) become partly see-through.
    const soft = tol + 25;
    for (let p = 0; p < n; p++) {
      if (remove[p]) continue;
      const x = p % w,
        y = (p - x) / w;
      const touches =
        (x > 0 && remove[p - 1]) || (x < w - 1 && remove[p + 1]) || (y > 0 && remove[p - w]) || (y < h - 1 && remove[p + w]);
      if (!touches || dist[p] >= soft) continue;
      const keep = (dist[p] - tol) / (soft - tol); // 0 = background-like … 1 = clearly artwork
      const i = p * 4;
      out[i + 3] = Math.round(rgba[i + 3] * Math.max(0, Math.min(1, keep)));
    }
  }
  return out;
}
