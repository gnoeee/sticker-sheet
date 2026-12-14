import { useEffect, useState } from 'react';
import { DEFAULT_CUT, type CutSettings, type PresetShape, type Sticker } from '../state/types';
import { NumberField } from './NumberField';

interface Props {
  stickers: Sticker[];
  selected: Sticker[];
  notes: Map<string, string>;
  onApply: (ids: string[], cut: CutSettings | null) => void;
}

const SHAPES: { id: PresetShape; label: string }[] = [
  { id: 'circle', label: 'Circle' },
  { id: 'oval', label: 'Oval' },
  { id: 'square', label: 'Square' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'rounded', label: 'Rounded rectangle' },
];

export function CutLinePanel({ stickers, selected, notes, onApply }: Props) {
  const [scope, setScope] = useState<'selection' | 'all'>(selected.length ? 'selection' : 'all');
  const [cut, setCut] = useState<CutSettings>(DEFAULT_CUT);
  const firstSelected = selected[0];

  // Follow the selection: show the settings of the selected sticker's cut line.
  useEffect(() => {
    setScope(selected.length ? 'selection' : 'all');
    if (firstSelected?.cut) setCut(firstSelected.cut);
  }, [firstSelected?.id, selected.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const targets = scope === 'selection' ? selected : stickers;
  const allHaveCut = targets.length > 0 && targets.every((s) => s.cut);
  const anyHaveCut = targets.some((s) => s.cut);

  /** Change a setting; stickers that already have a cut line update straight away. */
  const change = (patch: Partial<CutSettings>, commit = true) => {
    const next = { ...cut, ...patch };
    setCut(next);
    if (commit && allHaveCut) onApply(targets.map((s) => s.id), next);
  };

  const targetNotes = [...new Set(targets.map((s) => notes.get(s.id)).filter(Boolean) as string[])];

  return (
    <div className="section" data-testid="cut-panel">
      <h2>Cut line</h2>
      <p className="hint" style={{ marginTop: 0 }}>The line your cutting machine follows (shown in pink).</p>
      <div className="row">
        <span className="field">Apply to</span>
        <label>
          <input type="radio" name="cut-scope" checked={scope === 'selection'} disabled={!selected.length} onChange={() => setScope('selection')} />{' '}
          {selected.length > 1 ? `Selected (${selected.length})` : 'Selected sticker'}
        </label>
        <label>
          <input type="radio" name="cut-scope" checked={scope === 'all'} onChange={() => setScope('all')} /> All stickers
        </label>
      </div>
      <div className="row">
        <span className="field">Shape</span>
        <label>
          <input type="radio" name="cut-mode" checked={cut.mode === 'contour'} onChange={() => change({ mode: 'contour' })} /> Follow the artwork
        </label>
        <label>
          <input type="radio" name="cut-mode" checked={cut.mode === 'preset'} onChange={() => change({ mode: 'preset' })} /> Simple shape
        </label>
      </div>

      {cut.mode === 'contour' ? (
        <>
          <NumberField
            id="cut-distance"
            label="Cut line distance"
            value={cut.offsetMm}
            min={0}
            max={20}
            step={0.5}
            onCommit={(v) => change({ offsetMm: v })}
            hint="How far outside your artwork the cut line sits."
          />
          <div className="row">
            <label className="field" htmlFor="cut-smooth">Smoothness</label>
            <input
              id="cut-smooth"
              type="range"
              min={0}
              max={100}
              value={cut.smoothness}
              onChange={(e) => change({ smoothness: Number(e.target.value) }, false)}
              onPointerUp={(e) => change({ smoothness: Number((e.target as HTMLInputElement).value) })}
              onKeyUp={(e) => change({ smoothness: Number((e.target as HTMLInputElement).value) })}
            />
            <span>{cut.smoothness}</span>
          </div>
          <p className="hint">Higher = rounder curves, ignores tiny details.</p>
        </>
      ) : (
        <>
          <div className="row">
            <label className="field" htmlFor="cut-shape">Shape</label>
            <select id="cut-shape" value={cut.shape} onChange={(e) => change({ shape: e.target.value as PresetShape })}>
              {SHAPES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>
          <NumberField
            id="cut-padding"
            label="Padding"
            value={cut.paddingMm}
            min={0}
            max={50}
            step={0.5}
            onCommit={(v) => change({ paddingMm: v })}
            hint="Space between the artwork box and the cut line."
          />
          {cut.shape === 'rounded' && (
            <NumberField
              id="cut-radius"
              label="Corner radius"
              value={cut.cornerRadiusMm}
              min={0}
              max={100}
              step={0.5}
              onCommit={(v) => change({ cornerRadiusMm: v })}
              hint="Bigger = rounder corners."
            />
          )}
        </>
      )}

      <div className="row">
        <label>
          <input type="checkbox" checked={cut.whiteFill} onChange={(e) => change({ whiteFill: e.target.checked })} /> White fill
        </label>
      </div>
      <p className="hint">Fills the space between artwork and cut line with white.</p>

      <div className="row">
        <button className="primary" disabled={!targets.length} onClick={() => onApply(targets.map((s) => s.id), cut)}>
          {allHaveCut ? 'Update cut lines' : 'Add cut lines'}
        </button>
        <button disabled={!anyHaveCut} onClick={() => onApply(targets.map((s) => s.id), null)}>Remove</button>
      </div>
      {!stickers.length && <p className="hint">Place some artwork on the page first.</p>}
      {targetNotes.map((n) => (
        <div key={n} className="msg info">ℹ {n}</div>
      ))}
    </div>
  );
}
