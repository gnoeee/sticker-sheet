import type { LayerVisibility } from '../state/types';

interface Props {
  layers: LayerVisibility;
  onChange: (layers: Partial<LayerVisibility>) => void;
}

export function LayersPanel({ layers, onChange }: Props) {
  // Listed top to bottom: Cut Lines always sit above Stickers.
  const rows: { key: keyof LayerVisibility; name: string; color: string; hint: string }[] = [
    { key: 'cutLines', name: 'Cut Lines', color: '#ff00ff', hint: 'Always on top' },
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
              checked={layers[r.key]}
              onChange={(e) => onChange({ [r.key]: e.target.checked })}
            />{' '}
            Show
          </label>
        </div>
      ))}
      <p className="hint">Hiding a layer only hides it on screen. You choose what goes in the PDF when you export.</p>
    </div>
  );
}
