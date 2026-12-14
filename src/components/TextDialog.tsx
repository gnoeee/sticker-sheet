import { useEffect, useRef, useState } from 'react';
import { DEFAULT_TEXT, renderTextCanvas, renderTextPng, TEXT_FONTS, textAssetName, textLines, type TextSpec } from '../lib/textArt';
import { importPng } from '../lib/importers';
import type { Asset } from '../state/types';

interface Props {
  /** Editing an existing text sticker (otherwise a new one). */
  initial?: TextSpec;
  onCancel: () => void;
  onDone: (asset: Asset) => void;
}

export function TextDialog({ initial, onCancel, onDone }: Props) {
  const [spec, setSpec] = useState<TextSpec>(initial ?? DEFAULT_TEXT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const set = (patch: Partial<TextSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const empty = !textLines(spec.text).length;

  // Live preview (smaller letters, same drawing).
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      const c = await renderTextCanvas(spec, 90);
      const view = previewRef.current;
      if (cancelled || !view) return;
      const ctx = view.getContext('2d')!;
      if (!c) {
        view.width = view.height = 1;
        return;
      }
      view.width = c.width;
      view.height = c.height;
      ctx.drawImage(c, 0, 0);
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [spec]);

  const done = async () => {
    setBusy(true);
    setError(null);
    try {
      const bytes = await renderTextPng(spec);
      if (!bytes) throw new Error('empty');
      const asset = await importPng(textAssetName(spec), bytes);
      onDone({ ...asset, text: spec });
    } catch (e) {
      console.error(e);
      setError('Sorry, this text could not be made into a sticker.');
      setBusy(false);
    }
  };

  return (
    <div className="modal-bg" role="dialog" aria-label={initial ? 'Edit text' : 'Add text'}>
      <div className="modal" style={{ width: 620 }}>
        <h3>{initial ? 'Edit text' : 'Add text'}</h3>
        <textarea
          aria-label="Text"
          rows={2}
          autoFocus
          placeholder="Type your words (Enter for a new line)"
          value={spec.text}
          onChange={(e) => set({ text: e.target.value })}
          style={{ width: '100%', fontSize: 16, padding: 6, boxSizing: 'border-box' }}
        />
        <div className="row">
          <label className="field" htmlFor="text-font">Font</label>
          <select id="text-font" value={spec.font} onChange={(e) => set({ font: e.target.value })}>
            {TEXT_FONTS.map((f) => (
              <option key={f.css} value={f.css} style={{ fontFamily: f.css }}>
                {f.label}
              </option>
            ))}
          </select>
          <label>
            <input type="checkbox" checked={spec.bold} onChange={(e) => set({ bold: e.target.checked })} /> Bold
          </label>
          <label>
            <input type="checkbox" checked={spec.italic} onChange={(e) => set({ italic: e.target.checked })} /> Italic
          </label>
        </div>
        <div className="row">
          <label className="field" htmlFor="text-colour">Colour</label>
          <input id="text-colour" type="color" value={spec.color} onChange={(e) => set({ color: e.target.value })} />
          <span className="field" style={{ marginLeft: 12 }}>Lines</span>
          {(['left', 'center', 'right'] as const).map((a) => (
            <label key={a}>
              <input type="radio" name="text-align" checked={spec.align === a} onChange={() => set({ align: a })} />{' '}
              {a === 'center' ? 'Centred' : a === 'left' ? 'Left' : 'Right'}
            </label>
          ))}
        </div>
        <div className="row">
          <label>
            <input type="checkbox" checked={spec.outline} onChange={(e) => set({ outline: e.target.checked })} /> Outline
          </label>
          {spec.outline && (
            <>
              <input aria-label="Outline colour" type="color" value={spec.outlineColor} onChange={(e) => set({ outlineColor: e.target.value })} />
              <label className="field" htmlFor="text-outline-width">Thickness</label>
              <input
                id="text-outline-width"
                type="range"
                min={2}
                max={30}
                value={spec.outlineWidth}
                onChange={(e) => set({ outlineWidth: Number(e.target.value) })}
              />
            </>
          )}
        </div>
        <p className="hint">A thick outline makes a sturdier sticker: thin letters on their own are hard to cut and peel.</p>
        <div className="text-preview" data-testid="text-preview">
          {empty ? <span className="hint">Your text will appear here.</span> : <canvas ref={previewRef} />}
        </div>
        {error && <div className="msg error">{error}</div>}
        <div className="actions">
          <button onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="primary" onClick={done} disabled={busy || empty}>
            {busy ? 'Working…' : initial ? 'Update text' : 'Add to page'}
          </button>
        </div>
      </div>
    </div>
  );
}
