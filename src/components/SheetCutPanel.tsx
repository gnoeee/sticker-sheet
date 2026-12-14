import type { SheetCut } from '../state/types';
import { NumberField } from './NumberField';

interface Props {
  sheetCut: SheetCut;
  onChange: (patch: Partial<SheetCut>) => void;
}

export function SheetCutPanel({ sheetCut, onChange }: Props) {
  return (
    <div className="section" data-testid="sheet-cut-panel">
      <h2>Sheet cut</h2>
      <div className="row">
        <label>
          <input type="checkbox" checked={sheetCut.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} /> Cut around the whole
          sheet
        </label>
      </div>
      <p className="hint">
        Adds a cut line with rounded corners around the sheet, as on shop-bought sticker sheets: set your cutter to cut the stickers lightly
        (kiss cut) and this line all the way through.
      </p>
      {sheetCut.enabled && (
        <>
          <NumberField
            id="sheet-cut-inset"
            label="From paper edge"
            value={sheetCut.insetMm}
            min={0}
            max={50}
            step={0.5}
            onCommit={(insetMm) => onChange({ insetMm })}
          />
          <NumberField
            id="sheet-cut-radius"
            label="Corner rounding"
            value={sheetCut.radiusMm}
            min={0}
            max={50}
            step={0.5}
            onCommit={(radiusMm) => onChange({ radiusMm })}
          />
        </>
      )}
    </div>
  );
}
