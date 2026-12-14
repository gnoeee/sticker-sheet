// All geometry in this app is stored in millimetres.
// These helpers convert only at the edges: screen display and PDF points.

export const MM_PER_INCH = 25.4;
export const PT_PER_INCH = 72;

export type LengthUnit = 'mm' | 'cm' | 'in';

export function mmToPt(mm: number): number {
  return (mm * PT_PER_INCH) / MM_PER_INCH;
}

export function ptToMm(pt: number): number {
  return (pt * MM_PER_INCH) / PT_PER_INCH;
}

export function toMm(value: number, unit: LengthUnit): number {
  switch (unit) {
    case 'mm':
      return value;
    case 'cm':
      return value * 10;
    case 'in':
      return value * MM_PER_INCH;
  }
}

export function fromMm(mm: number, unit: LengthUnit): number {
  switch (unit) {
    case 'mm':
      return mm;
    case 'cm':
      return mm / 10;
    case 'in':
      return mm / MM_PER_INCH;
  }
}

/** CSS px are defined as 1/96 inch. */
export function pxToMm(px: number, dpi = 96): number {
  return (px / dpi) * MM_PER_INCH;
}

/** Effective print resolution of a bitmap shown at a given width. */
export function effectiveDpi(pixelWidth: number, widthMm: number): number {
  if (widthMm <= 0) return Infinity;
  return pixelWidth / (widthMm / MM_PER_INCH);
}

export interface PageSizeDef {
  id: string;
  label: string;
  /** Portrait width/height in mm. */
  w: number;
  h: number;
}

const inch = (n: number) => n * MM_PER_INCH;

export const PAGE_SIZES: PageSizeDef[] = [
  { id: 'A0', label: 'A0 (841 × 1189 mm)', w: 841, h: 1189 },
  { id: 'A1', label: 'A1 (594 × 841 mm)', w: 594, h: 841 },
  { id: 'A2', label: 'A2 (420 × 594 mm)', w: 420, h: 594 },
  { id: 'A3', label: 'A3 (297 × 420 mm)', w: 297, h: 420 },
  { id: 'A4', label: 'A4 (210 × 297 mm)', w: 210, h: 297 },
  { id: 'A5', label: 'A5 (148 × 210 mm)', w: 148, h: 210 },
  { id: 'A6', label: 'A6 (105 × 148 mm)', w: 105, h: 148 },
  { id: 'B4', label: 'B4 (250 × 353 mm)', w: 250, h: 353 },
  { id: 'B5', label: 'B5 (176 × 250 mm)', w: 176, h: 250 },
  { id: 'SRA3', label: 'SRA3 (320 × 450 mm)', w: 320, h: 450 },
  { id: 'Letter', label: 'US Letter (8.5 × 11 in)', w: inch(8.5), h: inch(11) },
  { id: 'Legal', label: 'Legal (8.5 × 14 in)', w: inch(8.5), h: inch(14) },
  { id: 'Tabloid', label: 'Tabloid (11 × 17 in)', w: inch(11), h: inch(17) },
  { id: '4x6', label: '4 × 6 in', w: inch(4), h: inch(6) },
  { id: '5x7', label: '5 × 7 in', w: inch(5), h: inch(7) },
  { id: '12x18', label: '12 × 18 in', w: inch(12), h: inch(18) },
  { id: '13x19', label: '13 × 19 in', w: inch(13), h: inch(19) },
];

export const CUSTOM_MIN_MM = 20;
export const CUSTOM_MAX_MM = 1500;

export type CustomSizeResult =
  | { ok: true; w: number; h: number }
  | { ok: false; error: string };

/** Validate a custom page size typed by the user. Returns portrait-agnostic mm values. */
export function parseCustomSize(
  widthText: string,
  heightText: string,
  unit: LengthUnit,
): CustomSizeResult {
  const parse = (t: string) => {
    const s = t.trim().replace(',', '.');
    if (!/^\d*\.?\d+$/.test(s)) return NaN;
    return Number(s);
  };
  const w = parse(widthText);
  const h = parse(heightText);
  if (!Number.isFinite(w) || !Number.isFinite(h)) {
    return { ok: false, error: 'Please type a number for both width and height.' };
  }
  const wMm = toMm(w, unit);
  const hMm = toMm(h, unit);
  const min = fromMm(CUSTOM_MIN_MM, unit);
  const max = fromMm(CUSTOM_MAX_MM, unit);
  const fmt = (n: number) => `${Number(n.toFixed(2))} ${unit}`;
  if (wMm < CUSTOM_MIN_MM || hMm < CUSTOM_MIN_MM) {
    return { ok: false, error: `Each side must be at least ${fmt(min)}.` };
  }
  if (wMm > CUSTOM_MAX_MM || hMm > CUSTOM_MAX_MM) {
    return { ok: false, error: `Each side must be at most ${fmt(max)}.` };
  }
  return { ok: true, w: wMm, h: hMm };
}

/** Parse a CSS/SVG length (e.g. "100", "100px", "25mm", "2in") into mm. */
export function svgLengthToMm(value: string | null | undefined): number | null {
  if (!value) return null;
  const m = /^\s*([\d.]+(?:e[-+]?\d+)?)\s*(px|pt|pc|mm|cm|in)?\s*$/i.exec(value);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  switch ((m[2] || 'px').toLowerCase()) {
    case 'px':
      return pxToMm(n);
    case 'pt':
      return ptToMm(n);
    case 'pc':
      return ptToMm(n * 12);
    case 'mm':
      return n;
    case 'cm':
      return n * 10;
    case 'in':
      return n * MM_PER_INCH;
  }
  return null;
}

export function round(n: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
