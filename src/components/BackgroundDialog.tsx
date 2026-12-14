import { useEffect, useRef, useState } from 'react';
import { detectBackgroundColor, removeBackground, type RGB } from '../lib/bgremove';
import { importPng } from '../lib/importers';
import type { Asset } from '../state/types';

interface Props {
  asset: Asset;
  onCancel: () => void;
  onApply: (newAsset: Asset) => void;
}

const PREVIEW_MAX = 420;

interface Pixels {
  data: Uint8ClampedArray;
  w: number;
  h: number;
}

function readPixels(img: HTMLImageElement, maxSide?: number): Pixels {
  const s = maxSide ? Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight)) : 1;
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return { data: ctx.getImageData(0, 0, w, h).data, w, h };
}

function paint(canvas: HTMLCanvasElement | null, px: Pixels | null) {
  if (!canvas || !px) return;
  canvas.width = px.w;
  canvas.height = px.h;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.w, px.h), 0, 0);
}

const hex = (c: RGB) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

export function BackgroundDialog({ asset, onCancel, onApply }: Props) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [preview, setPreview] = useState<Pixels | null>(null);
  const [color, setColor] = useState<RGB>([255, 255, 255]);
  const [alreadyClear, setAlreadyClear] = useState(false);
  const [tolerance, setTolerance] = useState(12);
  const [edgesOnly, setEdgesOnly] = useState(true);
  const [softEdge, setSoftEdge] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const beforeRef = useRef<HTMLCanvasElement>(null);
  const afterRef = useRef<HTMLCanvasElement>(null);

  // Load the picture once, and guess the background colour from its border.
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      const px = readPixels(img, PREVIEW_MAX);
      setPreview(px);
      const full = readPixels(img);
      const detected = detectBackgroundColor(full.data, full.w, full.h);
      if (detected) setColor(detected);
      else setAlreadyClear(true);
    };
    img.onerror = () => setError('This picture could not be opened.');
    img.src = asset.previewUrl;
  }, [asset.previewUrl]);

  useEffect(() => paint(beforeRef.current, preview), [preview]);

  // Live "after" preview.
  useEffect(() => {
    if (!preview) return;
    const t = setTimeout(() => {
      const data = removeBackground(preview.data, preview.w, preview.h, { color, tolerance, edgesOnly, softEdge });
      paint(afterRef.current, { data, w: preview.w, h: preview.h });
    }, 60);
    return () => clearTimeout(t);
  }, [preview, color, tolerance, edgesOnly, softEdge]);

  /** Click on the picture to choose the colour to remove. */
  const pick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!preview) return;
    // The picture is letterboxed inside the box (object-fit: contain): find where it is drawn.
    const r = e.currentTarget.getBoundingClientRect();
    const s = Math.min(r.width / preview.w, r.height / preview.h);
    const ox = r.left + (r.width - preview.w * s) / 2;
    const oy = r.top + (r.height - preview.h * s) / 2;
    const fx = (e.clientX - ox) / s;
    const fy = (e.clientY - oy) / s;
    if (fx < 0 || fy < 0 || fx >= preview.w || fy >= preview.h) return;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const i = (y * preview.w + x) * 4;
    if (preview.data[i + 3] < 8) return;
    setColor([preview.data[i], preview.data[i + 1], preview.data[i + 2]]);
  };

  const apply = async () => {
    const img = imgRef.current;
    if (!img) return;
    setBusy(true);
    setError(null);
    try {
      // Full resolution: same pixel size as the original, so print quality is kept.
      const full = readPixels(img);
      const data = removeBackground(full.data, full.w, full.h, { color, tolerance, edgesOnly, softEdge });
      const c = document.createElement('canvas');
      c.width = full.w;
      c.height = full.h;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), full.w, full.h), 0, 0);
      const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/png'));
      const name = asset.name.replace(/\.(png|jpe?g)$/i, '') + ' (no background).png';
      onApply(await importPng(name, new Uint8Array(await blob.arrayBuffer())));
    } catch (e) {
      console.error(e);
      setError('Sorry, the background could not be removed from this picture.');
      setBusy(false);
    }
  };

  return (
    <div className="modal-bg" role="dialog" aria-label="Remove background">
      <div className="modal" style={{ width: 760 }}>
        <h3>Remove background</h3>
        <p className="hint">
          Makes the background colour see-through, so the cut line can follow your design. Your original picture stays in the library.
        </p>
        {alreadyClear && <div className="msg info">ℹ This picture already has a see-through edge. Click the picture to choose a colour to remove.</div>}
        <div className="bg-previews">
          <figure>
            <canvas ref={beforeRef} onClick={pick} title="Click to choose the colour to remove" data-testid="bg-before" />
            <figcaption>Before · click to pick a colour</figcaption>
          </figure>
          <figure>
            <canvas ref={afterRef} onClick={pick} title="Click to choose the colour to remove" data-testid="bg-after" />
            <figcaption>After</figcaption>
          </figure>
        </div>
        <div className="row">
          <span className="field">Colour to remove</span>
          <span className="swatch" style={{ background: hex(color), width: 18, height: 18, border: '1px solid #bbb' }} />
          <code data-testid="bg-color">{hex(color)}</code>
        </div>
        <div className="row">
          <label className="field" htmlFor="bg-tolerance">Strength</label>
          <input id="bg-tolerance" type="range" min={0} max={60} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} />
          <span>{tolerance}</span>
        </div>
        <p className="hint">Higher removes colours that are only roughly like the background. Lower if parts of your design disappear.</p>
        <div className="row">
          <label>
            <input type="checkbox" checked={edgesOnly} onChange={(e) => setEdgesOnly(e.target.checked)} /> Only the outside background
          </label>
        </div>
        <p className="hint">Keeps matching colours inside your design (for example white eyes or letters). Untick to remove them everywhere.</p>
        <div className="row">
          <label>
            <input type="checkbox" checked={softEdge} onChange={(e) => setSoftEdge(e.target.checked)} /> Smooth edges
          </label>
        </div>
        {error && <div className="msg error">{error}</div>}
        <div className="actions">
          <button onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="primary" onClick={apply} disabled={busy || !preview}>
            {busy ? 'Working…' : 'Remove background'}
          </button>
        </div>
      </div>
    </div>
  );
}
