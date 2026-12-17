import type { LayerVisibility } from '../state/types';
import type { CropMarkSettings } from '../lib/cropMarks';
import { FillColour } from './CutLinePanel';
import { NumberField } from './NumberField';

interface Props {
  layers: LayerVisibility;
  onChange: (layers: Partial<LayerVisibility>) => void;
  cropMarks: CropMarkSettings;
  onCropMarks: (patch: Partial<CropMarkSettings>, commit?: boolean) => void;
}

export function LayersPanel({ layers, onChange, cropMarks, onCropMarks }: Props) {
  // Listed top to bottom: Cut Lines always sit above the others.
  const rows: { key: keyof LayerVisibility; name: string; color: string; hint: string }[] = [
    { key: 'cutLines', name: 'Cut Lines', color: '#ff00ff', hint: 'Always on top' },
    ...(cropMarks.enabled ? [{ key: 'cropMarks' as const, name: 'Cutting Marks', color: cropMarks.colour, hint: 'Printed guides' }] : []),
    { key: 'stickers', name: 'Stickers', color: '#888888', hint: 'Your artwork' },
  ];
  return (
    <div className="section" data-testid="layers-panel">
      <h2>Layers</h2>
      {rows.map((r) => (
        <div key={r.key} className="layer">
          <span>
            <span className="swatch" style={{ background: r.color }} />
            {r.name} <span className="hint">· {r.hint}</span>
          </span>
          <label>
            <input
              type="checkbox"
              aria-label={`Show ${r.name}`}
              checked={layers[r.key] !== false}
              onChange={(e) => onChange({ [r.key]: e.target.checked })}
            />{' '}
            Show
          </label>
        </div>
      ))}
      <p className="hint">Hiding a layer only hides it on screen. You choose what goes in the PDF when you export.</p>

      <div className="row">
        <label>
          <input type="checkbox" checked={cropMarks.enabled} onChange={(e) => onCropMarks({ enabled: e.target.checked })} /> Add cutting marks
        </label>
      </div>
      <p className="hint">Printed marks at the corners of your stickers (and the page edges), to show where to cut with a knife or guillotine. They go on their own layer.</p>
      {cropMarks.enabled && (
        <>
          <FillColour label="Cutting mark colour" value={cropMarks.colour} onPreview={(c) => onCropMarks({ colour: c }, false)} onCommit={(c) => onCropMarks({ colour: c })} />
          <NumberField id="crop-mark-length" label="Mark length" value={cropMarks.lengthMm} min={1} max={20} step={0.5} onCommit={(v) => onCropMarks({ lengthMm: v })} />
          <div className="row">
            <label>
              <input type="checkbox" checked={cropMarks.atPageEdges} onChange={(e) => onCropMarks({ atPageEdges: e.target.checked })} /> Also at the page edges
            </label>
          </div>
        </>
      )}
    </div>
  );
}
