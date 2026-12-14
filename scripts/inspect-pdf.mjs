// Inspects an exported sticker sheet PDF and checks it is print-ready.
//
// Usage:
//   node scripts/inspect-pdf.mjs sheet.pdf [--page 210x297] [--width 50] [--png 1] [--vector 2]
//
//   --page    expected page size in mm (±0.1)
//   --width   every placed artwork must measure this many mm wide (±0.2)
//   --png     expected number of placed PNG (bitmap) stickers
//   --vector  expected number of placed vector (SVG/PDF) stickers
//
// Exits with code 1 if any check fails.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream } from 'pdf-lib';

const PT_TO_MM = 25.4 / 72;

// ---------- content stream tokenizer (enough for page-level operators) ----------
function tokenize(src) {
  const tokens = [];
  let i = 0;
  const n = src.length;
  const isWs = (c) => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0';
  const isDelim = (c) => '()<>[]{}/%'.includes(c);
  while (i < n) {
    const c = src[i];
    if (isWs(c)) { i++; continue; }
    if (c === '%') { while (i < n && src[i] !== '\n' && src[i] !== '\r') i++; continue; }
    if (c === '/') {
      let j = i + 1;
      while (j < n && !isWs(src[j]) && !isDelim(src[j])) j++;
      tokens.push({ t: 'name', v: src.slice(i + 1, j) });
      i = j;
      continue;
    }
    if (c === '(') {
      let depth = 1, j = i + 1;
      while (j < n && depth) {
        if (src[j] === '\\') j += 2;
        else { if (src[j] === '(') depth++; else if (src[j] === ')') depth--; j++; }
      }
      tokens.push({ t: 'str', v: src.slice(i + 1, j - 1) });
      i = j;
      continue;
    }
    if (c === '<' && src[i + 1] === '<') { tokens.push({ t: 'dict<' }); i += 2; continue; }
    if (c === '>' && src[i + 1] === '>') { tokens.push({ t: 'dict>' }); i += 2; continue; }
    if (c === '<') { const j = src.indexOf('>', i); tokens.push({ t: 'hex', v: src.slice(i + 1, j) }); i = j + 1; continue; }
    if (c === '[' || c === ']') { tokens.push({ t: c }); i++; continue; }
    let j = i;
    while (j < n && !isWs(src[j]) && !isDelim(src[j])) j++;
    if (j === i) { i++; continue; }
    const word = src.slice(i, j);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) tokens.push({ t: 'num', v: Number(word) });
    else tokens.push({ t: 'op', v: word });
    i = j;
  }
  return tokens;
}

const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];
const apply = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

function streamText(stream) {
  const bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents();
  return Buffer.from(bytes).toString('latin1');
}

function numbers(arr) {
  return arr.asArray().map((o) => (o instanceof PDFNumber ? o.asNumber() : NaN));
}

export async function inspectPdf(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = doc.context;
  const page = doc.getPage(0);
  const { width, height } = page.getSize();
  const report = {
    pages: doc.getPageCount(),
    pageWidthMm: width * PT_TO_MM,
    pageHeightMm: height * PT_TO_MM,
    layers: [],
    spotColours: [],
    placements: [],
    cutLine: { strokeWidthPt: null, colourSpace: null, overprint: false, segments: 0, layer: null },
    rasterInsideVector: 0,
    /** Filled shapes (background fills) with their RGB colour (0–1) and layer. */
    fills: [],
  };

  // Optional content groups.
  const ocProps = doc.catalog.lookup(PDFName.of('OCProperties'));
  const ocgName = new Map();
  if (ocProps instanceof PDFDict) {
    const ocgs = ocProps.lookup(PDFName.of('OCGs'));
    if (ocgs instanceof PDFArray) {
      for (let i = 0; i < ocgs.size(); i++) {
        const ref = ocgs.get(i);
        const d = ctx.lookup(ref);
        const name = d.lookup(PDFName.of('Name')).decodeText();
        report.layers.push(name);
        ocgName.set(ref.toString(), name);
      }
    }
  }

  // Spot colours anywhere in the file.
  for (const [, obj] of ctx.enumerateIndirectObjects()) {
    if (obj instanceof PDFArray && obj.size() >= 4) {
      const kind = obj.get(0);
      if (kind instanceof PDFName && kind.decodeText() === 'Separation') report.spotColours.push(obj.get(1).decodeText());
    }
  }

  const res = page.node.Resources();
  const xobjects = res.lookup(PDFName.of('XObject'));
  const props = res.lookup(PDFName.of('Properties'));
  const colourSpaces = res.lookup(PDFName.of('ColorSpace'));
  const extG = res.lookup(PDFName.of('ExtGState'));

  const countImagesInForm = (form, seen = new Set()) => {
    const r = form.dict.lookup(PDFName.of('Resources'));
    if (!(r instanceof PDFDict)) return 0;
    const xo = r.lookup(PDFName.of('XObject'));
    if (!(xo instanceof PDFDict)) return 0;
    let count = 0;
    for (const [, ref] of xo.entries()) {
      if (seen.has(ref.toString())) continue;
      seen.add(ref.toString());
      const s = ctx.lookup(ref);
      const sub = s.dict.lookup(PDFName.of('Subtype')).decodeText();
      if (sub === 'Image') count++;
      else if (sub === 'Form') count += countImagesInForm(s, seen);
    }
    // Inline images inside the form's own content.
    if (/\bBI\b[\s\S]*?\bID\b/.test(streamText(form))) count++;
    return count;
  };

  // Walk the page content.
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => ctx.lookup(r)) : [contents instanceof PDFStream ? contents : ctx.lookup(contents)];
  const src = streams.map(streamText).join('\n');
  const tokens = tokenize(src);
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const ocStack = [];
  let operands = [];
  let lineWidth = 1;
  let strokeCS = null;
  let overprint = false;
  let fillRGB = [0, 0, 0];
  let pathSegments = 0;
  for (const tk of tokens) {
    if (tk.t !== 'op') { operands.push(tk); continue; }
    const o = tk.v;
    const nums = operands.filter((x) => x.t === 'num').map((x) => x.v);
    switch (o) {
      case 'q': stack.push({ ctm, lineWidth, strokeCS, overprint, fillRGB }); break;
      case 'Q': ({ ctm, lineWidth, strokeCS, overprint, fillRGB } = stack.pop()); break;
      case 'rg': fillRGB = nums.slice(0, 3); break;
      case 'cm': ctm = mul(nums, ctm); break;
      case 'w': lineWidth = nums[0]; break;
      case 'CS': strokeCS = operands[0]?.v; break;
      case 'gs': {
        const gs = extG?.lookup(PDFName.of(operands[0].v));
        const op = gs?.lookup(PDFName.of('OP'));
        overprint = op ? op.asBoolean() : overprint;
        break;
      }
      case 'BDC': {
        const tag = operands[0]?.v;
        const propName = operands[1]?.v;
        let layer = null;
        if (tag === 'OC' && props instanceof PDFDict && propName) {
          const ref = props.get(PDFName.of(propName));
          layer = ocgName.get(ref?.toString()) ?? null;
        }
        ocStack.push(layer);
        break;
      }
      case 'BMC': ocStack.push(null); break;
      case 'EMC': ocStack.pop(); break;
      case 'm': case 'l': case 'c': pathSegments++; break;
      case 'S': case 's': {
        const layer = ocStack.filter(Boolean).at(-1) ?? null;
        let csName = null;
        if (strokeCS && colourSpaces instanceof PDFDict) {
          const cs = colourSpaces.lookup(PDFName.of(strokeCS));
          if (cs instanceof PDFArray && cs.get(0).decodeText() === 'Separation') csName = cs.get(1).decodeText();
        }
        report.cutLine = { strokeWidthPt: lineWidth, colourSpace: csName, overprint, segments: report.cutLine.segments + pathSegments, layer };
        pathSegments = 0;
        break;
      }
      case 'f': case 'F': case 'f*':
        report.fills.push({ rgb: fillRGB, layer: ocStack.filter(Boolean).at(-1) ?? null });
        pathSegments = 0;
        break;
      case 'n': case 'B': case 'b': pathSegments = 0; break;
      case 'Do': {
        const name = operands[0].v;
        const ref = xobjects.get(PDFName.of(name));
        const xo = ctx.lookup(ref);
        const subtype = xo.dict.lookup(PDFName.of('Subtype')).decodeText();
        let corners;
        let rasterInside = 0;
        if (subtype === 'Image') {
          corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
        } else {
          const bb = numbers(xo.dict.lookup(PDFName.of('BBox')));
          const fm = xo.dict.lookup(PDFName.of('Matrix'));
          const m = fm ? numbers(fm) : [1, 0, 0, 1, 0, 0];
          corners = [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]]].map(([x, y]) => apply(m, x, y));
          rasterInside = countImagesInForm(xo);
          report.rasterInsideVector += rasterInside;
        }
        const pts = corners.map(([x, y]) => apply(ctm, x, y));
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        report.placements.push({
          name,
          kind: subtype === 'Image' ? 'bitmap' : 'vector',
          widthMm: (Math.max(...xs) - Math.min(...xs)) * PT_TO_MM,
          heightMm: (Math.max(...ys) - Math.min(...ys)) * PT_TO_MM,
          leftMm: Math.min(...xs) * PT_TO_MM,
          topMm: (height - Math.max(...ys)) * PT_TO_MM,
          layer: ocStack.filter(Boolean).at(-1) ?? null,
          imagePixels: subtype === 'Image' ? `${xo.dict.lookup(PDFName.of('Width'))}x${xo.dict.lookup(PDFName.of('Height'))}` : undefined,
          rasterInside,
        });
        break;
      }
    }
    operands = [];
  }
  return report;
}

export function checkReport(report, expect = {}) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });
  if (expect.page) {
    const [w, h] = expect.page;
    add(`page is ${w} × ${h} mm`, Math.abs(report.pageWidthMm - w) <= 0.1 && Math.abs(report.pageHeightMm - h) <= 0.1, `${report.pageWidthMm.toFixed(2)} × ${report.pageHeightMm.toFixed(2)} mm`);
  }
  if (expect.width) {
    const ws = report.placements.map((p) => p.widthMm);
    add(`placed artwork is ${expect.width} mm wide (±0.2)`, ws.length > 0 && ws.every((w) => Math.abs(w - expect.width) <= 0.2), ws.map((w) => w.toFixed(3)).join(', ') + ' mm');
  }
  add('layer "Stickers" exists', report.layers.includes('Stickers'), report.layers.join(', '));
  add('layer "Cut Lines" exists', report.layers.includes('Cut Lines'), report.layers.join(', '));
  add('spot colour "CutContour" exists', report.spotColours.includes('CutContour'), report.spotColours.join(', '));
  add('cut lines use CutContour, 0.25 pt, overprint, on "Cut Lines" layer',
    report.cutLine.colourSpace === 'CutContour' && Math.abs(report.cutLine.strokeWidthPt - 0.25) < 1e-6 && report.cutLine.overprint && report.cutLine.layer === 'Cut Lines' && report.cutLine.segments > 0,
    JSON.stringify(report.cutLine));
  add('all artwork is on the "Stickers" layer', report.placements.every((p) => p.layer === 'Stickers'), report.placements.map((p) => p.layer).join(', '));
  add('SVG/PDF art is vector (no bitmaps inside)', report.rasterInsideVector === 0, `${report.rasterInsideVector} bitmap(s) inside vector art`);
  if (expect.png != null) {
    const n = report.placements.filter((p) => p.kind === 'bitmap').length;
    add(`${expect.png} bitmap (PNG) placement(s)`, n === expect.png, String(n));
  }
  if (expect.vector != null) {
    const n = report.placements.filter((p) => p.kind === 'vector').length;
    add(`${expect.vector} vector (SVG/PDF) placement(s)`, n === expect.vector, String(n));
  }
  return checks;
}

// ---------- CLI ----------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && !/^[\dx.]+$/.test(a));
  if (!file) {
    console.error('Usage: node scripts/inspect-pdf.mjs sheet.pdf [--page 210x297] [--width 50] [--png 1] [--vector 2]');
    process.exit(2);
  }
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const expect = {};
  if (opt('--page')) expect.page = opt('--page').split('x').map(Number);
  if (opt('--width')) expect.width = Number(opt('--width'));
  if (opt('--png')) expect.png = Number(opt('--png'));
  if (opt('--vector')) expect.vector = Number(opt('--vector'));
  const report = await inspectPdf(readFileSync(file));
  console.log(`File: ${file}`);
  console.log(`Page: ${report.pageWidthMm.toFixed(2)} × ${report.pageHeightMm.toFixed(2)} mm, ${report.pages} page(s)`);
  console.log(`Layers (OCGs): ${report.layers.join(', ') || 'none'}`);
  console.log(`Spot colours: ${report.spotColours.join(', ') || 'none'}`);
  for (const p of report.placements) {
    console.log(`  ${p.kind.padEnd(6)} ${p.name.padEnd(8)} ${p.widthMm.toFixed(3)} × ${p.heightMm.toFixed(3)} mm at (${p.leftMm.toFixed(2)}, ${p.topMm.toFixed(2)}) layer=${p.layer}${p.imagePixels ? ' pixels=' + p.imagePixels : ''}`);
  }
  console.log(`Cut line: ${JSON.stringify(report.cutLine)}`);
  const checks = checkReport(report, expect);
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}  [${c.detail}]`);
  const failed = checks.filter((c) => !c.ok).length;
  console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
  process.exit(failed ? 1 : 0);
}
