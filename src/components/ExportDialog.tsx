import { useState } from 'react';
import { round } from '../lib/units';
import type { LayerVisibility } from '../state/types';

interface Props {
  pageLabel: string;
  pageW: number;
  pageH: number;
  defaults: LayerVisibility;
  stickerCount: number;
  cutCount: number;
  warningCount: number;
  onCancel: () => void;
  onExport: (layers: LayerVisibility) => Promise<void>;
}

export function ExportDialog({ pageLabel, pageW, pageH, defaults, stickerCount, cutCount, warningCount, onCancel, onExport }: Props) {
  const [layers, setLayers] = useState<LayerVisibility>(defaults);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onExport(layers);
    } catch (e) {
      console.error(e);
      setError('Sorry, the PDF could not be made. Try removing the most recently added artwork and export again.');
      setBusy(false);
    }
  };

  return (
    <div className="modal-bg" role="dialog" aria-label="Export PDF">
      <div className="modal">
        <h3>Export PDF</h3>
        <p>
          Page: <b>{pageLabel}</b> ({round(pageW, 1)} × {round(pageH, 1)} mm), printed at 100% size.
        </p>
        <p className="hint">Print it at “Actual size” (not “Fit to page”) so the cut lines line up.</p>
        <div className="row">
          <label>
            <input type="checkbox" checked={layers.stickers} onChange={(e) => setLayers({ ...layers, stickers: e.target.checked })} /> Stickers
          </label>
          <span className="hint">· {stickerCount} placed</span>
        </div>
        <div className="row">
          <label>
            <input type="checkbox" checked={layers.cutLines} onChange={(e) => setLayers({ ...layers, cutLines: e.target.checked })} /> Cut Lines
          </label>
          <span className="hint">· {cutCount} with a cut line, saved as spot colour “CutContour”</span>
        </div>
        <p className="hint">Both are saved as separate layers you can switch on and off in Acrobat. Grid, guides and warnings are never included.</p>
        {layers.cutLines && cutCount === 0 && <div className="msg info">ℹ No sticker has a cut line yet, so the Cut Lines layer will be empty.</div>}
        {warningCount > 0 && <div className="msg warn">⚠ {warningCount} sticker{warningCount === 1 ? ' has' : 's have'} a warning. You can still export.</div>}
        {error && <div className="msg error">{error}</div>}
        <div className="actions">
          <button onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="primary" onClick={run} disabled={busy || (!layers.stickers && !layers.cutLines)}>
            {busy ? 'Making PDF…' : 'Download PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}
