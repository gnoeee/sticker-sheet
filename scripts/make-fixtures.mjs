// Generates the test artwork in tests/fixtures (run: npm run fixtures).
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { PDFDocument, rgb } from 'pdf-lib';

const out = new URL('../tests/fixtures/', import.meta.url);
mkdirSync(out, { recursive: true });

// ---- PNG (RGBA, transparent background) ----
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
function makePng(w, h, inside, color) {
  const rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    const i = (y * w + x) * 4;
    rgba[i] = color[0]; rgba[i + 1] = color[1]; rgba[i + 2] = color[2]; rgba[i + 3] = 255;
  }
  return encodePng(w, h, rgba);
}
// A heart-ish blob: two circles and a triangle, 900x900 px (76 mm at 300 DPI).
const heart = (x, y) => {
  const s = 900, nx = x / s, ny = y / s;
  const c1 = (nx - 0.32) ** 2 + (ny - 0.35) ** 2 < 0.2 ** 2;
  const c2 = (nx - 0.68) ** 2 + (ny - 0.35) ** 2 < 0.2 ** 2;
  const tri = ny > 0.4 && ny < 0.9 && Math.abs(nx - 0.5) < (0.9 - ny) * 0.9;
  return c1 || c2 || tri;
};
writeFileSync(new URL('heart.png', out), makePng(900, 900, heart, [230, 60, 90]));
// A small low-resolution PNG (100 px wide) for the DPI warning.
writeFileSync(new URL('lowres.png', out), makePng(100, 100, (x, y) => (x - 50) ** 2 + (y - 50) ** 2 < 45 ** 2, [40, 120, 220]));
// A fully opaque PNG (no transparency) for the rounded-rectangle fallback.
writeFileSync(new URL('opaque.png', out), makePng(300, 200, () => true, [250, 200, 40]));

// A red badge with a white dot in the middle, on a solid white background (for background removal).
writeFileSync(new URL('whitebg.png', out), (() => {
  const w = 600, h = 600, rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - 300, y - 300);
    const red = d < 220 && d > 60;
    const i = (y * w + x) * 4;
    rgba[i] = red ? 210 : 255; rgba[i + 1] = red ? 40 : 255; rgba[i + 2] = red ? 50 : 255; rgba[i + 3] = 255;
  }
  return encodePng(w, h, rgba);
})());

// ---- SVG ----
writeFileSync(new URL('star.svg', out), `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="60mm" viewBox="0 0 100 100">
  <polygon points="50,5 61,38 95,38 67,59 78,92 50,72 22,92 33,59 5,38 39,38" fill="#f5b700" stroke="#7a4f00" stroke-width="2"/>
  <circle cx="50" cy="52" r="8" fill="#ffffff"/>
</svg>
`);
// SVG containing things that must be stripped.
writeFileSync(new URL('evil.svg', out), `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="100" onload="window.__pwned=1">
  <script>window.__pwned=2</script>
  <style>@import url(https://example.com/x.css); rect { fill: url(https://example.com/p.svg#a) }</style>
  <foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">hi</div></foreignObject>
  <a href="https://example.com"><rect width="80" height="80" fill="green" onclick="alert(1)"/></a>
  <image xlink:href="https://example.com/tracker.png" width="10" height="10"/>
  <circle cx="50" cy="50" r="10" fill="red"/>
</svg>
`);

// ---- 2-page vector PDF (no background, so it has transparency) ----
const pdf = await PDFDocument.create();
const p1 = pdf.addPage([170, 170]); // 60 mm square
p1.drawCircle({ x: 85, y: 85, size: 70, color: rgb(0.2, 0.6, 0.3), borderColor: rgb(0, 0.3, 0.1), borderWidth: 3 });
p1.drawRectangle({ x: 60, y: 60, width: 50, height: 50, color: rgb(1, 1, 1) });
const p2 = pdf.addPage([200, 120]);
p2.drawEllipse({ x: 100, y: 60, xScale: 90, yScale: 50, color: rgb(0.3, 0.3, 0.9) });
writeFileSync(new URL('shapes.pdf', out), await pdf.save());

writeFileSync(new URL('notes.txt', out), 'This is not artwork.\n');
console.log('fixtures written to', out.pathname);
