// Fill colours for the area between artwork and cut line.

export const FILL_SWATCHES: { hex: string; name: string }[] = [
  { hex: '#ffffff', name: 'White' },
  { hex: '#000000', name: 'Black' },
  { hex: '#9ca3af', name: 'Grey' },
  { hex: '#ef4444', name: 'Red' },
  { hex: '#f97316', name: 'Orange' },
  { hex: '#facc15', name: 'Yellow' },
  { hex: '#22c55e', name: 'Green' },
  { hex: '#14b8a6', name: 'Teal' },
  { hex: '#3b82f6', name: 'Blue' },
  { hex: '#8b5cf6', name: 'Purple' },
  { hex: '#ec4899', name: 'Pink' },
  { hex: '#92400e', name: 'Brown' },
];

/** "#ABC", "abc", "#aabbcc" → "#aabbcc". Returns null for anything that isn't a hex colour. */
export function normalizeHex(input: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return '#' + h;
}

/** Hex colour → RGB components from 0 to 1 (for PDF "rg"). Falls back to white. */
export function hexToRgb01(hex: string): [number, number, number] {
  const h = normalizeHex(hex) ?? '#ffffff';
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}
