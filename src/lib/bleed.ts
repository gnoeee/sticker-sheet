// Bleed: printing colour a little past the cut line, so a cut that is slightly off
// doesn't leave a thin white edge. Without a background fill, the artwork's edge
// colours are stretched outward; with a fill, the fill reaches past the cut line.

import type { Asset, CutSettings, Sticker } from '../state/types';
import { boundsOf, type Box, type Polygon } from './geometry';
import { outlineForSticker } from './cutline';

/**
 * Give every see-through pixel the colour of the nearest solid pixel (alpha ≥ 128), so the
 * artwork's edge colours carry on outward. Returns a new, fully opaque image (or null if
 * there is no solid pixel at all).
 */
export function spreadEdgeColours(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8ClampedArray | null {
  const n = w * h;
  const out = new Uint8ClampedArray(rgba);
  const done = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0,
    tail = 0;
  for (let p = 0; p < n; p++)
    if (rgba[p * 4 + 3] >= 128) {
      done[p] = 1;
      out[p * 4 + 3] = 255;
      queue[tail++] = p;
    }
  if (!tail) return null;
  const visit = (from: number, to: number) => {
    if (done[to]) return;
    done[to] = 1;
    const a = from * 4,
      b = to * 4;
    out[b] = out[a];
    out[b + 1] = out[a + 1];
    out[b + 2] = out[a + 2];
    out[b + 3] = 255;
    queue[tail++] = to;
  };
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    if (x > 0) visit(p, p - 1);
    if (x < w - 1) visit(p, p + 1);
    if (p >= w) visit(p, p - w);
    if (p < n - w) visit(p, p + w);
  }
  return out;
}

/** Cut settings grown by the bleed: the outline the colour must reach. */
export function grownCut(cut: CutSettings): CutSettings {
  const b = cut.bleedMm ?? 0;
  return { ...cut, offsetMm: cut.offsetMm + b, paddingMm: cut.paddingMm + b, cornerRadiusMm: cut.cornerRadiusMm + b };
}

/** The cut line moved outward by the bleed (sticker-local mm), or null without bleed. */
export function bleedOutline(s: Sticker, asset: Asset | undefined): Polygon[] | null {
  if (!s.cut || !(s.cut.bleedMm > 0)) return null;
  return outlineForSticker({ ...s, cut: grownCut(s.cut) }, asset)?.polys ?? null;
}

export interface BleedImage {
  /** Where it goes, in sticker-local mm (it is larger than the sticker). */
  box: Box;
  url: string;
  bytes: Uint8Array;
}

const PX_PER_MM = 8;
const MAX_SIDE = 2400;
const cache = new Map<string, Promise<BleedImage | null>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed to load'));
    img.src = url;
  });
}

/**
 * A picture of the artwork's edge colours stretched out to the bleed outline, to draw
 * underneath the artwork. Only for stickers with bleed and no background fill.
 */
export function bleedImageFor(s: Sticker, asset: Asset | undefined): Promise<BleedImage | null> {
  const grown = bleedOutline(s, asset);
  if (!asset || !s.cut || s.cut.fill || !grown?.length) return Promise.resolve(null);
  const key = [asset.id, s.w.toFixed(2), s.h.toFixed(2), JSON.stringify(grownCut(s.cut))].join('|');
  let p = cache.get(key);
  if (!p) {
    p = makeBleedImage(s.w, s.h, asset, grown).catch(() => null);
    cache.set(key, p);
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
  }
  return p;
}

async function makeBleedImage(w: number, h: number, asset: Asset, grown: Polygon[]): Promise<BleedImage | null> {
  const b = boundsOf([...grown, [{ x: 0, y: 0 }, { x: w, y: h }]]);
  const scale = Math.min(PX_PER_MM, MAX_SIDE / Math.max(b.w, b.h));
  const cw = Math.max(1, Math.ceil(b.w * scale));
  const ch = Math.max(1, Math.ceil(b.h * scale));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(await loadImage(asset.previewUrl), (0 - b.x) * scale, (0 - b.y) * scale, w * scale, h * scale);
  const spread = spreadEdgeColours(ctx.getImageData(0, 0, cw, ch).data, cw, ch);
  if (!spread) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(spread), cw, ch), 0, 0);
  // Keep only what lies inside the bleed outline.
  ctx.globalCompositeOperation = 'destination-in';
  ctx.beginPath();
  for (const poly of grown) poly.forEach((pt, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, (pt.x - b.x) * scale, (pt.y - b.y) * scale));
  ctx.closePath();
  ctx.fill('nonzero');
  const blob: Blob = await new Promise((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('encode'))), 'image/png'));
  return { box: { x: b.x, y: b.y, w: cw / scale, h: ch / scale }, url: URL.createObjectURL(blob), bytes: new Uint8Array(await blob.arrayBuffer()) };
}
