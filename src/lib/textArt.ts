// Text stickers: words drawn into a high-resolution PNG with a see-through
// background, so the cut line can follow the letters and the print matches the screen.

export interface TextSpec {
  text: string;
  /** CSS font-family list. */
  font: string;
  bold: boolean;
  italic: boolean;
  color: string;
  align: 'left' | 'center' | 'right';
  outline: boolean;
  outlineColor: string;
  /** Outline thickness as a share of the letter size, 0–30 (%). */
  outlineWidth: number;
}

export const TEXT_FONTS: { label: string; css: string }[] = [
  { label: 'Clean (Arial)', css: 'Arial, Helvetica, sans-serif' },
  { label: 'Bold poster (Impact)', css: 'Impact, Haettenschweiler, "Arial Black", sans-serif' },
  { label: 'Classic (Georgia)', css: 'Georgia, "Times New Roman", serif' },
  { label: 'Friendly (Comic)', css: '"Comic Sans MS", "Comic Neue", "Chalkboard SE", cursive' },
  { label: 'Rounded (Trebuchet)', css: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { label: 'Typewriter (Courier)', css: '"Courier New", Courier, monospace' },
  { label: 'Handwritten (Script)', css: '"Segoe Script", "Bradley Hand", "Brush Script MT", cursive' },
];

export const DEFAULT_TEXT: TextSpec = {
  text: '',
  font: TEXT_FONTS[0].css,
  bold: true,
  italic: false,
  color: '#e11d48',
  align: 'center',
  outline: true,
  outlineColor: '#ffffff',
  outlineWidth: 8,
};

/** Letter size used for drawing: large enough for sharp printing at sticker sizes. */
const FONT_PX = 320;

/** The lines to draw (trailing spaces and empty end lines removed). */
export function textLines(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''));
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  while (lines.length && !lines[0]) lines.shift();
  return lines;
}

export const cssFont = (s: TextSpec, px = FONT_PX) => `${s.italic ? 'italic ' : ''}${s.bold ? 'bold ' : ''}${px}px ${s.font}`;

/** Draw the text onto a canvas cropped tightly around the letters (and outline). */
export async function renderTextCanvas(spec: TextSpec, fontPx = FONT_PX): Promise<HTMLCanvasElement | null> {
  const lines = textLines(spec.text);
  if (!lines.length) return null;
  const font = cssFont(spec, fontPx);
  try {
    await document.fonts.load(font, lines.join(''));
  } catch {
    /* system font or not available: the browser falls back */
  }
  const stroke = spec.outline ? Math.max(1, (spec.outlineWidth / 100) * fontPx) : 0;
  const lineH = fontPx * 1.22;
  const pad = Math.ceil(stroke + fontPx * 0.3);

  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = font;
  const widths = lines.map((l) => probe.measureText(l).width);
  const textW = Math.max(...widths, 1);
  const c = document.createElement('canvas');
  c.width = Math.ceil(textW + 2 * pad);
  c.height = Math.ceil(lines.length * lineH + 2 * pad);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  const xFor = (w: number) => pad + (spec.align === 'left' ? 0 : spec.align === 'right' ? textW - w : (textW - w) / 2);
  const yFor = (i: number) => pad + lineH * (i + 0.5);
  if (stroke) {
    ctx.strokeStyle = spec.outlineColor;
    ctx.lineWidth = stroke * 2;
    lines.forEach((l, i) => ctx.strokeText(l, xFor(widths[i]), yFor(i)));
  }
  ctx.fillStyle = spec.color;
  lines.forEach((l, i) => ctx.fillText(l, xFor(widths[i]), yFor(i)));

  // Crop to the visible pixels, leaving a small margin.
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (data[(y * c.width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const m = Math.round(fontPx * 0.04);
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
  x1 = Math.min(c.width - 1, x1 + m); y1 = Math.min(c.height - 1, y1 + m);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

export async function renderTextPng(spec: TextSpec): Promise<Uint8Array | null> {
  const c = await renderTextCanvas(spec);
  if (!c) return null;
  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

export function textAssetName(spec: TextSpec): string {
  const first = textLines(spec.text).join(' ');
  return `Text: “${first.length > 24 ? first.slice(0, 23) + '…' : first}”`;
}
