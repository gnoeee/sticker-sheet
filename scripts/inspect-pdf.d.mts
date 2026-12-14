export interface Placement { name: string; kind: 'bitmap' | 'vector'; widthMm: number; heightMm: number; leftMm: number; topMm: number; layer: string | null; rasterInside: number; imagePixels?: string }
export interface Report {
  pages: number; pageWidthMm: number; pageHeightMm: number; layers: string[]; spotColours: string[]; placements: Placement[];
  cutLine: { strokeWidthPt: number | null; colourSpace: string | null; overprint: boolean; segments: number; layer: string | null };
  rasterInsideVector: number;
  fills: { rgb: number[]; layer: string | null }[];
}
export function inspectPdf(bytes: Uint8Array): Promise<Report>;
export function checkReport(report: Report, expect?: { page?: [number, number]; width?: number; png?: number; vector?: number }): { name: string; ok: boolean; detail: string }[];
