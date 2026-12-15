import type { StickerPatch } from '../state/docReducer';
import { isRaster, type Asset, type Sticker } from '../state/types';
import { NumberField } from './NumberField';
import type { AlignMode } from '../lib/layout';
import { normalizeRotation } from '../lib/geometry';

interface Props {
  selected: Sticker[];
  total: number;
  assets: Map<string, Asset>;
  /** Plain-language warnings per sticker id. */
  messages: Map<string, string[]>;
  onUpdate: (patches: StickerPatch[]) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onReorder: (dir: 'forward' | 'backward') => void;
  onSelectAll: () => void;
  onRemoveBackground: () => void;
  onEditText: () => void;
  onFillPage: () => void;
  onAlign: (mode: AlignMode) => void;
  onDistribute: (axis: 'horizontal' | 'vertical') => void;
}

export function StickerPanel({ selected, total, assets, messages, onUpdate, onDuplicate, onDelete, onReorder, onSelectAll, onRemoveBackground, onEditText, onFillPage, onAlign, onDistribute }: Props) {
  const one = selected.length === 1 ? selected[0] : null;
  const asset = one ? assets.get(one.assetId) : undefined;

  const setW = (w: number) => {
    if (!one) return;
    onUpdate([{ id: one.id, w, h: one.lockAspect ? (w * one.h) / one.w : one.h }]);
  };
  const setH = (h: number) => {
    if (!one) return;
    onUpdate([{ id: one.id, h, w: one.lockAspect ? (h * one.w) / one.h : one.w }]);
  };

  const warnList = selected.flatMap((s) => messages.get(s.id) ?? []);
  const uniqueWarnings = [...new Set(warnList)];

  return (
    <div className="section" data-testid="sticker-panel">
      <h2>Selected sticker</h2>
      {selected.length === 0 && (
        <>
          <p className="hint">Click a sticker on the page to change it. Shift+click picks several.</p>
          {total > 0 && (
            <div className="row">
              <button onClick={onSelectAll}>Select all stickers</button>
            </div>
          )}
        </>
      )}
      {selected.length > 1 && (
        <>
          <p>{selected.length} stickers selected</p>
          <div className="field-label">Line up</div>
          <div className="row align-row" role="group" aria-label="Line up">
            <button onClick={() => onAlign('left')} title="Line up left edges" aria-label="Line up left edges">⇤</button>
            <button onClick={() => onAlign('centre')} title="Line up centres (across)" aria-label="Line up centres across">↔</button>
            <button onClick={() => onAlign('right')} title="Line up right edges" aria-label="Line up right edges">⇥</button>
            <button onClick={() => onAlign('top')} title="Line up top edges" aria-label="Line up top edges">⤒</button>
            <button onClick={() => onAlign('middle')} title="Line up middles (up and down)" aria-label="Line up middles">↕</button>
            <button onClick={() => onAlign('bottom')} title="Line up bottom edges" aria-label="Line up bottom edges">⤓</button>
          </div>
          <div className="row">
            <button onClick={() => onDistribute('horizontal')} disabled={selected.length < 3} title="Equal space between stickers in each row, left to right">
              Space evenly across
            </button>
            <button onClick={() => onDistribute('vertical')} disabled={selected.length < 3} title="Equal space between stickers in each column, top to bottom">
              Space evenly down
            </button>
          </div>
          {selected.length < 3 && <p className="hint">Select 3 or more stickers to space them evenly.</p>}
        </>
      )}
      {one && (
        <div key={one.id}>
          <p className="hint" style={{ marginBottom: 6 }} title={asset?.name}>
            {asset?.name}
          </p>
          <NumberField label="Width" value={one.w} min={1} max={2000} step={0.5} onCommit={setW} id="sticker-width" />
          <NumberField label="Height" value={one.h} min={1} max={2000} step={0.5} onCommit={setH} id="sticker-height" />
          <div className="row">
            <label>
              <input
                type="checkbox"
                checked={one.lockAspect}
                onChange={(e) => onUpdate([{ id: one.id, lockAspect: e.target.checked }])}
              />{' '}
              Keep proportions
            </label>
          </div>
          <p className="hint">Untick to stretch the picture freely.</p>
          {asset?.text ? (
            <div className="row">
              <button onClick={onEditText}>Edit text…</button>
            </div>
          ) : isRaster(asset?.kind) ? (
            <div className="row">
              <button onClick={onRemoveBackground}>Remove background…</button>
            </div>
          ) : (
            <p className="hint">Remove background works on PNG and JPG pictures. SVG and PDF artwork usually has a see-through background already.</p>
          )}
          <NumberField label="From left" value={one.x} min={-2000} max={4000} step={0.5} onCommit={(x) => onUpdate([{ id: one.id, x }])} id="sticker-x" />
          <NumberField label="From top" value={one.y} min={-2000} max={4000} step={0.5} onCommit={(y) => onUpdate([{ id: one.id, y }])} id="sticker-y" />
          <div className="row">
            <button onClick={onFillPage} title="Fill the empty space on the page with copies, keeping the margin and gap">Fill page with copies</button>
          </div>
        </div>
      )}
      {selected.length > 0 && (
        <>
          {one && (
            <NumberField
              key={one.id + ':' + (one.rotation ?? 0)}
              label="Turn"
              unit="°"
              value={one.rotation ?? 0}
              min={-360}
              max={360}
              step={1}
              onCommit={(r) => onUpdate([{ id: one.id, rotation: normalizeRotation(r) }])}
              id="sticker-rotation"
            />
          )}
          <div className="row">
            <button
              aria-label="Turn left 90°"
              title="Turn left 90°"
              onClick={() => onUpdate(selected.map((s) => ({ id: s.id, rotation: normalizeRotation((s.rotation ?? 0) - 90) })))}
            >
              ↺ 90°
            </button>
            <button
              aria-label="Turn right 90°"
              title="Turn right 90°"
              onClick={() => onUpdate(selected.map((s) => ({ id: s.id, rotation: normalizeRotation((s.rotation ?? 0) + 90) })))}
            >
              ↻ 90°
            </button>
            <span className="hint" style={{ margin: 0 }}>or drag the round handle above the sticker</span>
          </div>
          <div className="row">
            <button onClick={onDuplicate} title="Ctrl+D">Duplicate</button>
            <button onClick={onDelete} title="Delete key">Delete</button>
          </div>
          <div className="row">
            <button onClick={() => onReorder('forward')} title="Put in front of the sticker above">Bring forward</button>
            <button onClick={() => onReorder('backward')} title="Put behind the sticker below">Send backward</button>
          </div>
          <p className="hint">Arrow keys move by one grid step; Shift+arrow moves 0.5 mm.</p>
          {uniqueWarnings.map((w) => (
            <div key={w} className="msg warn">⚠ {w}</div>
          ))}
        </>
      )}
    </div>
  );
}
