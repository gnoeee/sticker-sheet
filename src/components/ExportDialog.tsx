import { useState } from 'react';
import { round } from '../lib/units';
import { CRICUT_PRINT_AREA_MM } from '../lib/exportCricut';
import type { LayerVisibility } from '../state/types';

export type ExportFormat = 'pdf' | 'cricut';

interface Props {
  pageLabel: string;
  pageW: number;
  pageH: number;
  defaults: LayerVisibility;
  stickerCount: number;
  cutCount: number;
  /** A cut line around the whole sheet is included. */
  sheetCut: boolean;
  warningCount: number;
  /** Resolution of the Cricut/Silhouette print picture. */
  printDpi: number;
  /** Box around everything that prints or cuts (mm), or null when the page is empty. */
  contentSize: { w: number; h: number } | null;
  /** Number of sheets in the project, and the one being edited (0-based). */
  sheetCount: number;
  currentSheet: number;
  onCancel: () => void;
  onExport: (format: ExportFormat, layers: LayerVisibility, allSheets: boolean, layersOnSeparatePages: boolean) => Promise<void>;
  /** Cutting marks are switched on for this project. */
  cropMarks?: boolean;
}

export function ExportDialog(props: Props) {
  const { cropMarks, pageLabel, pageW, pageH, defaults, stickerCount, cutCount, sheetCut, warningCount, printDpi, contentSize, sheetCount, currentSheet, onCancel, onExport } = props;
  const [everySheet, setEverySheet] = useState(true);
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [layers, setLayers] = useState<LayerVisibility>(defaults);
  const [busy, setBusy] = useState(false);
  const [separatePages, setSeparatePages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pdf = format === 'pdf';

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onExport(format, layers, format === 'pdf' && sheetCount > 1 && everySheet, format === 'pdf' && separatePages);
    } catch (e) {
      console.error(e);
      setError(
        pdf
          ? 'Sorry, the PDF could not be made. Try removing the most recently added artwork and export again.'
          : 'Sorry, the files could not be made. Try a smaller page size, or remove the most recently added artwork.',
      );
      setBusy(false);
    }
  };

  const tooBigForCricut =
    !pdf &&
    contentSize &&
    !(
      (contentSize.w <= CRICUT_PRINT_AREA_MM.w && contentSize.h <= CRICUT_PRINT_AREA_MM.h) ||
      (contentSize.w <= CRICUT_PRINT_AREA_MM.h && contentSize.h <= CRICUT_PRINT_AREA_MM.w)
    );

  return (
    <div className="modal-bg" role="dialog" aria-label="Export PDF">
      <div className="modal">
        <h3>Export</h3>
        <p>
          Page: <b>{pageLabel}</b> ({round(pageW, 1)} × {round(pageH, 1)} mm), printed at 100% size.
        </p>
        <div className="radio-col" role="radiogroup" aria-label="File type">
          <label>
            <input type="radio" name="export-format" checked={pdf} onChange={() => setFormat('pdf')} /> <b>PDF</b> – for print shops and
            professional cutters (Roland, Mimaki, Summa, Graphtec)
          </label>
          <label>
            <input type="radio" name="export-format" checked={!pdf} onChange={() => setFormat('cricut')} /> <b>Cricut or Silhouette</b> – a
            picture to print and a cut file
          </label>
        </div>

        {sheetCount > 1 &&
          (pdf ? (
            <div className="radio-col" role="radiogroup" aria-label="Sheets">
              <label>
                <input type="radio" name="export-sheets" checked={everySheet} onChange={() => setEverySheet(true)} /> All {sheetCount} sheets
                (one page each)
              </label>
              <label>
                <input type="radio" name="export-sheets" checked={!everySheet} onChange={() => setEverySheet(false)} /> Only Sheet{' '}
                {currentSheet + 1}
              </label>
            </div>
          ) : (
            <div className="msg info">ℹ The files are made for the sheet you are looking at (Sheet {currentSheet + 1}). Export each sheet in turn.</div>
          ))}
        <div className="row">
          <label>
            <input type="checkbox" checked={layers.stickers} onChange={(e) => setLayers({ ...layers, stickers: e.target.checked })} />{' '}
            {pdf ? 'Stickers' : 'Print picture (PNG)'}
          </label>
          <span className="hint">· {stickerCount} placed{!pdf && `, ${printDpi} DPI, see-through background`}</span>
        </div>
        <div className="row">
          <label>
            <input type="checkbox" checked={layers.cutLines} onChange={(e) => setLayers({ ...layers, cutLines: e.target.checked })} />{' '}
            {pdf ? 'Cut Lines' : 'Cut lines (SVG)'}
          </label>
          <span className="hint">· {cutCount} with a cut line{sheetCut && ', plus the sheet cut'}{pdf && ', saved as spot colour “CutContour”'}</span>
        </div>

        {cropMarks && (
          <div className="row">
            <label>
              <input type="checkbox" checked={layers.cropMarks !== false} onChange={(e) => setLayers({ ...layers, cropMarks: e.target.checked })} /> Cutting marks
            </label>
            <span className="hint">· {pdf ? 'their own layer, in your colour' : 'printed on the picture'}</span>
          </div>
        )}

        {pdf && (() => {
          const chosen = [layers.stickers && 'stickers', cropMarks && layers.cropMarks !== false && 'cutting marks', layers.cutLines && 'cut lines'].filter(Boolean) as string[];
          const sheetsOut = sheetCount > 1 && everySheet ? sheetCount : 1;
          return (
            <>
              <div className="row">
                <label>
                  <input type="checkbox" checked={separatePages} onChange={(e) => setSeparatePages(e.target.checked)} /> Each layer on its own page
                </label>
              </div>
              {separatePages && (
                <p className="hint" data-testid="separate-pages-hint">
                  One PDF with {chosen.length * sheetsOut} page{chosen.length * sheetsOut === 1 ? '' : 's'}: {sheetsOut > 1 ? 'for each sheet, ' : ''}
                  {chosen.length ? chosen.join(', then ') : 'no layers chosen'}. Every page is the full paper size, so they line up exactly.
                </p>
              )}
            </>
          );
        })()}

        {pdf ? (
          <>
            <p className="hint">Print it at “Actual size” (not “Fit to page”) so the cut lines line up.</p>
            <p className="hint">Both are saved as separate layers you can switch on and off in Acrobat. Grid, guides and warnings are never included.</p>
          </>
        ) : (
          <div className="hint">
            Both files are exactly the size of the page, so they line up when placed at 100%:
            <ol style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              <li>Upload both files to Design Space or Silhouette Studio.</li>
              <li>Put the cut lines exactly over the picture (same size, same position) and attach or group them.</li>
              <li>Cricut: set the picture to “Print then Cut”. Silhouette: add registration marks, print, then cut.</li>
            </ol>
          </div>
        )}
        {tooBigForCricut && (
          <div className="msg warn">
            ⚠ Your stickers cover {round(contentSize!.w, 0)} × {round(contentSize!.h, 0)} mm. Cricut “Print then Cut” only prints up to{' '}
            {CRICUT_PRINT_AREA_MM.w} × {CRICUT_PRINT_AREA_MM.h} mm (6.75 × 9.25 in), so move them closer together, or check your Silhouette’s limit.
          </div>
        )}
        {layers.cutLines && cutCount === 0 && !sheetCut && (
          <div className="msg info">ℹ No sticker has a cut line yet, so the cut lines {pdf ? 'layer' : 'file'} will be empty.</div>
        )}
        {warningCount > 0 && <div className="msg warn">⚠ {warningCount} sticker{warningCount === 1 ? ' has' : 's have'} a warning. You can still export.</div>}
        {error && <div className="msg error">{error}</div>}
        <div className="actions">
          <button onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="primary" onClick={run} disabled={busy || (!layers.stickers && !layers.cutLines && !(pdf && cropMarks && layers.cropMarks !== false))}>
            {busy ? (pdf ? 'Making PDF…' : 'Making files…') : pdf ? 'Download PDF' : 'Download files'}
          </button>
        </div>
      </div>
    </div>
  );
}
