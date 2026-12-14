import { useEffect, useState } from 'react';
import { round } from '../lib/units';

interface Props {
  label: string;
  value: number;
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  hint?: string;
  id?: string;
  disabled?: boolean;
}

/** A number box that only applies its value on Enter or when you leave the field. */
export function NumberField({ label, value, onCommit, min = -Infinity, max = Infinity, step = 1, unit = 'mm', hint, id, disabled }: Props) {
  const [text, setText] = useState(String(round(value)));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(String(round(value)));
    setBad(false);
  }, [value]);
  const fieldId = id ?? 'f-' + label.toLowerCase().replace(/\W+/g, '-');

  const commit = () => {
    const v = Number(text.replace(',', '.'));
    if (text.trim() === '' || !Number.isFinite(v) || v < min || v > max) {
      setBad(true);
      return;
    }
    setBad(false);
    if (Math.abs(v - value) > 1e-9) onCommit(v);
  };

  return (
    <div>
      <div className="row" style={{ margin: '4px 0' }}>
        <label className="field" htmlFor={fieldId}>{label}</label>
        <input
          id={fieldId}
          type="number"
          className={bad ? 'invalid' : ''}
          value={text}
          step={step}
          min={Number.isFinite(min) ? min : undefined}
          max={Number.isFinite(max) ? max : undefined}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            e.stopPropagation();
          }}
        />
        <span>{unit}</span>
      </div>
      {bad && (
        <p className="hint" style={{ color: 'var(--error)' }}>
          Enter a number{Number.isFinite(min) ? ` from ${min}` : ''}{Number.isFinite(max) ? ` to ${max}` : ''}.
        </p>
      )}
      {hint && !bad && <p className="hint">{hint}</p>}
    </div>
  );
}
