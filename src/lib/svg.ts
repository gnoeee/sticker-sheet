import { pxToMm, svgLengthToMm } from './units';

export class UserFacingError extends Error {}

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

/** Elements that can run code, load other documents or embed HTML. */
const BLOCKED_ELEMENTS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'embed',
  'object',
  'audio',
  'video',
  'handler',
  'listener',
  'animate',
  'set',
  'animatemotion',
  'animatetransform',
  'discard',
]);

/** href values we keep: internal references and inline raster images. */
function isSafeHref(v: string): boolean {
  const t = v.trim().toLowerCase();
  return t.startsWith('#') || /^data:image\/(png|jpe?g|gif|webp);/.test(t);
}

/** Remove url(...) references that point outside the file, and @import rules. */
export function cleanCss(css: string): string {
  return css
    .replace(/@import[^;]*;?/gi, '')
    .replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (m, _q, target: string) => (isSafeHref(target) ? m : 'none'))
    .replace(/expression\s*\(/gi, 'none(');
}

export interface SanitizedSvg {
  text: string;
  widthMm: number;
  heightMm: number;
  /** Pixel size used for on-screen preview and rasterising the transparency mask. */
  pxW: number;
  pxH: number;
}

/**
 * Parse and sanitize an SVG: strips scripts, event handlers, external links and
 * external CSS resources. Also makes sure width/height are set so it can be
 * drawn as an image.
 */
export function sanitizeSvg(source: string): SanitizedSvg {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  if (doc.getElementsByTagName('parsererror').length || !root || root.localName !== 'svg') {
    throw new UserFacingError('This SVG file could not be read. It may be damaged or not really an SVG.');
  }

  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      if (BLOCKED_ELEMENTS.has(child.localName.toLowerCase())) {
        child.remove();
        continue;
      }
      walk(child);
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      else if (name === 'href' || name === 'xlink:href' || name.endsWith(':href')) {
        if (!isSafeHref(attr.value)) el.removeAttributeNode(attr);
      } else if (name === 'style') {
        el.setAttribute(attr.name, cleanCss(attr.value));
      } else if (/url\(/i.test(attr.value)) {
        el.setAttribute(attr.name, cleanCss(attr.value));
      }
    }
    if (el.localName.toLowerCase() === 'style') el.textContent = cleanCss(el.textContent ?? '');
    // <a> links could navigate away; unwrap their content.
    if (el.localName.toLowerCase() === 'a' && el.parentNode) {
      while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el);
      el.remove();
    }
  };
  walk(root);
  // Processing instructions such as <?xml-stylesheet?> can load external CSS.
  for (const node of Array.from(doc.childNodes)) {
    if (node.nodeType === Node.PROCESSING_INSTRUCTION_NODE) doc.removeChild(node);
  }

  // Work out the natural size.
  const vb = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const hasVb = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0;
  let wMm = svgLengthToMm(root.getAttribute('width'));
  let hMm = svgLengthToMm(root.getAttribute('height'));
  if (wMm == null && hMm == null) {
    if (hasVb) {
      wMm = pxToMm(vb[2]);
      hMm = pxToMm(vb[3]);
    } else {
      wMm = pxToMm(300);
      hMm = pxToMm(150);
    }
  } else if (wMm == null) {
    wMm = hasVb ? (hMm! * vb[2]) / vb[3] : hMm!;
  } else if (hMm == null) {
    hMm = hasVb ? (wMm * vb[3]) / vb[2] : wMm;
  }
  if (!hasVb) {
    // Without a viewBox the drawing is in px units of the original width/height.
    root.setAttribute('viewBox', `0 0 ${(wMm! / 25.4) * 96} ${(hMm! / 25.4) * 96}`);
  }
  // Set explicit pixel width/height so browsers rasterise it at a predictable size.
  const scale = 1024 / Math.max(wMm!, hMm!);
  const pxW = Math.max(1, Math.round(wMm! * scale));
  const pxH = Math.max(1, Math.round(hMm! * scale));
  root.setAttribute('width', String(pxW));
  root.setAttribute('height', String(pxH));
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', SVG_NS);
  if (root.getAttribute('xmlns:xlink') == null && source.includes('xlink:')) root.setAttribute('xmlns:xlink', XLINK_NS);

  const text = new XMLSerializer().serializeToString(root);
  return { text, widthMm: wMm!, heightMm: hMm!, pxW, pxH };
}
