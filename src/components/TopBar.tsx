import { useEffect, useRef, useState } from 'react';
import { PROJECT_EXTENSION } from '../lib/project';
import { PAGE_SIZES, fromMm, parseCustomSize, round, type LengthUnit } from '../lib/units';
import type { DocState, GridSettings, PageSetup } from '../state/types';

interface Props {
  doc: DocState;
  canUndo: boolean;
  canRedo: boolean;
  onPage: (page: PageSetup) => void;
  onGrid: (grid: Partial<GridSettings>) => void;
  onUndo: () => void;
  onRedo: () => void;
  onExport: () => void;
  onNew: () => void;
  onOpen: (file: File) => void;
  onSave: () => void;
  saveStatus: string;
}

export function TopBar({ doc, canUndo, canRedo, onPage, onGrid, onUndo, onRedo, onExport, onNew, onOpen, onSave, saveStatus }: Props) {
  const openRef = useRef<HTMLInputElement>(null);
  const { page, grid } = doc;
  const [unit, setUnit] = useState<LengthUnit>('mm');
  const [cw, setCw] = useState(String(round(fromMm(page.baseW, 'mm'))));
  const [ch, setCh] = useState(String(round(fromMm(page.baseH, 'mm'))));
  const [customError, setCustomError] = useState<string | null>(null);
  const [gridText, setGridText] = useState(String(grid.spacingMm));

  useEffect(() => setGridText(String(grid.spacingMm)), [grid.spacingMm]);

  const chooseSize = (id: string) => {
    if (id === 'custom') {
      // Start the custom fields from the current page size.
      setCw(String(round(fromMm(page.baseW, unit))));
      setCh(String(round(fromMm(page.baseH, unit))));
      setCustomError(null);
      onPage({ ...page, sizeId: 'custom' });
      return;
    }
    const def = PAGE_SIZES.find((p) => p.id === id)!;
    onPage({ ...page, sizeId: id, baseW: def.w, baseH: def.h });
  };

  const applyCustom = (w = cw, h = ch, u = unit) => {
    const r = parseCustomSize(w, h, u);
    if (!r.ok) {
      setCustomError(r.error);
      return;
    }
    setCustomError(null);
    // Custom sizes keep the typed width/height; orientation toggle swaps them.
    onPage({ ...page, sizeId: 'custom', baseW: r.w, baseH: r.h, orientation: r.w > r.h ? 'landscape' : 'portrait' });
  };

  const changeUnit = (u: LengthUnit) => {
    setUnit(u);
    setCw(String(round(fromMm(page.baseW, u), 3)));
    setCh(String(round(fromMm(page.baseH, u), 3)));
  };

  return (
    <header className="topbar">
      <span className="brand">Sticker Sheet</span>
      <div className="group">
        <button onClick={onNew} title="Start an empty sheet">New</button>
        <button onClick={() => openRef.current?.click()} title="Open a project you saved earlier">Open…</button>
        <button onClick={onSave} title="Download your sheet and artwork as one file, to open again later">Save project</button>
        <input
          ref={openRef}
          type="file"
          data-testid="project-input"
          accept={`${PROJECT_EXTENSION},.json`}
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onOpen(f);
          }}
        />
        <span className="hint" data-testid="save-status" style={{ margin: 0 }}>{saveStatus}</span>
      </div>
      <span className="sep" />
      <div className="group">
        <label htmlFor="page-size">Page size</label>
        <select id="page-size" value={page.sizeId} onChange={(e) => chooseSize(e.target.value)}>
          {PAGE_SIZES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value="custom">Custom…</option>
        </select>
        <button
          aria-label="Orientation"
          title="Switch between portrait (tall) and landscape (wide)"
          onClick={() => onPage({ ...page, orientation: page.orientation === 'portrait' ? 'landscape' : 'portrait' })}
        >
          {page.orientation === 'portrait' ? '▯ Portrait' : '▭ Landscape'}
        </button>
      </div>
      {page.sizeId === 'custom' && (
        <div className="group" title="Type your page size, then press Enter">
          <input
            aria-label="Custom width"
            type="text"
            className={customError ? 'invalid' : ''}
            style={{ width: 64 }}
            value={cw}
            onChange={(e) => setCw(e.target.value)}
            onBlur={() => applyCustom()}
            onKeyDown={(e) => e.key === 'Enter' && applyCustom()}
          />
          ×
          <input
            aria-label="Custom height"
            type="text"
            className={customError ? 'invalid' : ''}
            style={{ width: 64 }}
            value={ch}
            onChange={(e) => setCh(e.target.value)}
            onBlur={() => applyCustom()}
            onKeyDown={(e) => e.key === 'Enter' && applyCustom()}
          />
          <select aria-label="Custom unit" value={unit} onChange={(e) => changeUnit(e.target.value as LengthUnit)}>
            <option value="mm">mm</option>
            <option value="cm">cm</option>
            <option value="in">inches</option>
          </select>
          {customError && (
            <span className="msg error" role="alert" style={{ margin: 0 }}>
              {customError}
            </span>
          )}
        </div>
      )}
      <span className="sep" />
      <div className="group">
        <label>
          <input type="checkbox" checked={grid.show} onChange={(e) => onGrid({ show: e.target.checked })} /> Show grid
        </label>
        <label title="Stickers jump to grid lines when you move or resize them">
          <input type="checkbox" checked={grid.snap} onChange={(e) => onGrid({ snap: e.target.checked })} /> Snap to grid
        </label>
        <label htmlFor="grid-spacing">Grid spacing</label>
        <input
          id="grid-spacing"
          type="number"
          min={0.5}
          step={0.5}
          value={gridText}
          onChange={(e) => {
            setGridText(e.target.value);
            const v = Number(e.target.value);
            if (v >= 0.5 && v <= 200) onGrid({ spacingMm: v });
          }}
          style={{ width: 60 }}
        />
        mm
      </div>
      <span className="sep" />
      <div className="group">
        <button onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          ↶ Undo
        </button>
        <button onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
          ↷ Redo
        </button>
      </div>
      <span className="spacer" />
      <button className="primary" onClick={onExport}>
        Export PDF
      </button>
    </header>
  );
}
