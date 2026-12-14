import { useEffect, useRef } from 'react';
import { rulerLabel, rulerSteps } from '../lib/ruler';

export const RULER_PX = 22;

interface Props {
  width: number;
  height: number;
  /** Screen position of the page's top-left corner, and pixels per mm. */
  originX: number;
  originY: number;
  scale: number;
  pageW: number;
  pageH: number;
  /** Selected sticker(s) extent in mm, shown as a band on both rulers. */
  highlight: { x: number; y: number; w: number; h: number } | null;
}

const BG = '#f7f8fa';
const PAGE_BG = '#ffffff';
const TICK = '#8a919c';
const TEXT = '#4b5563';
const HIGHLIGHT = 'rgba(47, 111, 237, 0.18)';
const HIGHLIGHT_EDGE = '#2f6fed';

function drawRuler(
  canvas: HTMLCanvasElement,
  horizontal: boolean,
  length: number,
  origin: number,
  scale: number,
  pageLen: number,
  band: [number, number] | null,
) {
  const dpr = window.devicePixelRatio || 1;
  const w = horizontal ? length : RULER_PX;
  const h = horizontal ? RULER_PX : length;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, w, h);

  // Work in "along" (position on screen) / "across" (depth into the ruler) coordinates.
  const rect = (a0: number, a1: number, c0: number, c1: number) =>
    horizontal ? ctx.fillRect(a0, c0, a1 - a0, c1 - c0) : ctx.fillRect(c0, a0, c1 - c0, a1 - a0);
  const toScreen = (mm: number) => origin + mm * scale;

  ctx.fillStyle = PAGE_BG;
  rect(toScreen(0), toScreen(pageLen), 0, RULER_PX);
  if (band) {
    ctx.fillStyle = HIGHLIGHT;
    rect(toScreen(band[0]), toScreen(band[1]), 0, RULER_PX);
    ctx.fillStyle = HIGHLIGHT_EDGE;
    rect(toScreen(band[0]) - 0.5, toScreen(band[0]) + 0.5, 0, RULER_PX);
    rect(toScreen(band[1]) - 0.5, toScreen(band[1]) + 0.5, 0, RULER_PX);
  }

  const { label, minor } = rulerSteps(scale);
  const first = Math.floor(-origin / scale / minor) * minor;
  const last = (length - origin) / scale;
  ctx.fillStyle = TICK;
  ctx.font = '10px system-ui, sans-serif';
  ctx.textBaseline = 'top';
  const eps = minor / 1000;
  for (let mm = first; mm <= last + eps; mm += minor) {
    const v = Math.round(mm / minor) * minor; // avoid float drift
    const p = Math.round(toScreen(v)) + 0.5;
    const isLabel = Math.abs(v / label - Math.round(v / label)) < 1e-6;
    const isHalf = !isLabel && Math.abs((v * 2) / label - Math.round((v * 2) / label)) < 1e-6;
    const len = isLabel ? RULER_PX : isHalf ? RULER_PX * 0.45 : RULER_PX * 0.25;
    ctx.fillStyle = TICK;
    rect(p - 0.5, p + 0.5, RULER_PX - len, RULER_PX);
    if (isLabel) {
      ctx.fillStyle = TEXT;
      const text = rulerLabel(v);
      if (horizontal) {
        ctx.fillText(text, p + 3, 2);
      } else {
        // Read bottom-to-top, like most design apps.
        ctx.save();
        ctx.translate(2, p + 3);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'right';
        ctx.fillText(text, 0, 0);
        ctx.restore();
      }
    }
  }
  // Edge line next to the drawing area.
  ctx.fillStyle = '#d9dde3';
  rect(0, length, RULER_PX - 1, RULER_PX);
}

/** Top and left rulers in millimetres, measured from the page's top-left corner. */
export function Rulers({ width, height, originX, originY, scale, pageW, pageH, highlight }: Props) {
  const topRef = useRef<HTMLCanvasElement>(null);
  const leftRef = useRef<HTMLCanvasElement>(null);
  const steps = rulerSteps(scale);

  useEffect(() => {
    if (topRef.current) {
      drawRuler(topRef.current, true, width, originX, scale, pageW, highlight ? [highlight.x, highlight.x + highlight.w] : null);
    }
    if (leftRef.current) {
      drawRuler(leftRef.current, false, height, originY, scale, pageH, highlight ? [highlight.y, highlight.y + highlight.h] : null);
    }
  }, [width, height, originX, originY, scale, pageW, pageH, highlight?.x, highlight?.y, highlight?.w, highlight?.h]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <canvas ref={topRef} className="ruler ruler-top" data-testid="ruler-top" data-label-step={steps.label} aria-hidden="true" />
      <canvas ref={leftRef} className="ruler ruler-left" data-testid="ruler-left" data-label-step={steps.label} aria-hidden="true" />
      <div className="ruler-corner" title="Rulers show millimetres from the top-left corner of the page">mm</div>
    </>
  );
}
