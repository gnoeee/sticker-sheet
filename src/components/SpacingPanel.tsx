import { NumberField } from './NumberField';

interface Props {
  marginMm: number;
  gapMm: number;
  onMargin: (v: number) => void;
  onGap: (v: number) => void;
  warningCount: number;
}

export function SpacingPanel({ marginMm, gapMm, onMargin, onGap, warningCount }: Props) {
  return (
    <div className="section">
      <h2>Print spacing</h2>
      <NumberField
        id="page-margin"
        label="Page margin"
        value={marginMm}
        min={0}
        max={100}
        step={0.5}
        onCommit={onMargin}
        hint="Keep stickers this far from the paper edge (blue dashed line)."
      />
      <NumberField
        id="sticker-gap"
        label="Gap between stickers"
        value={gapMm}
        min={0}
        max={50}
        step={0.5}
        onCommit={onGap}
        hint="Smallest space between cut lines, so the cutter has room."
      />
      {warningCount > 0 ? (
        <div className="msg warn" data-testid="spacing-warnings">
          ⚠ {warningCount} sticker{warningCount === 1 ? ' needs' : 's need'} attention (marked in orange). You can still print — these are only warnings.
        </div>
      ) : (
        <p className="hint">No spacing problems.</p>
      )}
    </div>
  );
}
