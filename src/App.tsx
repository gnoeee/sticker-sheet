import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { CanvasView, type Warnings } from './components/CanvasView';
import { Library } from './components/Library';
import { PdfPagePicker } from './components/PdfPagePicker';
import { CutLinePanel } from './components/CutLinePanel';
import { outlineForSticker, sheetCutPolygon } from './lib/cutline';
import { bleedImageFor, bleedOutline, type BleedImage } from './lib/bleed';
import { SheetCutPanel } from './components/SheetCutPanel';
import { BackgroundDialog } from './components/BackgroundDialog';
import { TextDialog } from './components/TextDialog';
import { ExportDialog } from './components/ExportDialog';
import { buildPdf, downloadBytes } from './lib/exportPdf';
import { alignBoxes, distributeBoxes, fillPagePositions, type AlignMode } from './lib/layout';
import { buildCutSvg, contentBounds, printDpi, renderPrintPng } from './lib/exportCricut';
import { PAGE_SIZES } from './lib/units';
import { LayersPanel } from './components/LayersPanel';
import { cropMarkSegments, DEFAULT_CROP_MARKS, type CropMarkSettings } from './lib/cropMarks';
import { SpacingPanel } from './components/SpacingPanel';
import { StickerPanel } from './components/StickerPanel';
import { boundsOf, findGapViolations, findMarginViolations, findOffPage, placedRect, placePolygon, type Polygon, type Shape } from './lib/geometry';
import { TopBar } from './components/TopBar';
import { effectiveDpi, round } from './lib/units';
import { assetsFromPdfPages, importFile, UserFacingError, type PendingPdf } from './lib/importers';
import { allSheets, historyReducer, initHistory, initialDoc, newId, pageDims } from './state/docReducer';
import { SheetTabs } from './components/SheetTabs';
import { normalizeDoc, projectFromFileText, projectToFileText, serializeProject, ProjectError, PROJECT_EXTENSION, type SavedProject } from './lib/project';
import { restoreAssets } from './lib/restore';
import { clearAutosave, loadAutosave, saveAutosave } from './lib/storage';
import { isRaster, type Asset, type Sticker } from './state/types';

export default function App() {
  const [hist, dispatch] = useReducer(historyReducer, undefined, () => initHistory());
  const doc = hist.present;
  const [assetList, setAssetList] = useState<Asset[]>([]);
  const assets = useMemo(() => new Map(assetList.map((a) => [a.id, a])), [assetList]);
  const [selection, setSelection] = useState<string[]>([]);
  const [errors, setErrors] = useState<{ id: string; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [pdfQueue, setPdfQueue] = useState<PendingPdf[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [bgAssetId, setBgAssetId] = useState<string | null>(null);
  /** Text dialog: 'new', or the id of the text picture being edited. */
  const [textDialog, setTextDialog] = useState<string | null>(null);
  /**
   * Pictures removed from the library. They are kept in memory so Undo can bring back
   * stickers that used them; such a picture shows in the library again while it is in use.
   */
  const [removedAssets, setRemovedAssets] = useState<Set<string>>(() => new Set());

  // The same note again replaces the old one (moved to the end) instead of stacking.
  const addError = (text: string) => setErrors((e) => [...e.filter((x) => x.text !== text), { id: newId('e'), text }]);

  // ---------- library ----------
  const libraryAssets = useMemo(() => {
    const used = new Set(allSheets(doc).flat().map((s) => s.assetId));
    return assetList.filter((a) => !removedAssets.has(a.id) || used.has(a.id));
  }, [assetList, removedAssets, doc]);


  // ---------- saving ----------
  /** Not shown; kept on the page (data-save-state) so tests can wait for saving to finish. */
  const [saveStatus, setSaveStatus] = useState<'' | 'reopened' | 'opened' | 'saving' | 'saved' | 'failed'>('');
  const saveFailWarned = useRef(false);
  /** Autosave starts only after the last session has been restored, so it never overwrites it with an empty sheet. */
  const [autosaveReady, setAutosaveReady] = useState(false);
  /** What was just loaded: no need to save it again until something changes. */
  const loadedRef = useRef<{ doc: unknown; assets: unknown } | null>(null);

  const loadProject = useCallback(async (p: SavedProject) => {
    const { assets: restored, failed } = await restoreAssets(p);
    const ok = new Set(restored.map((a) => a.id));
    // Stickers whose artwork could not be read are dropped rather than shown blank.
    const keep = (list: Sticker[]) => list.filter((s) => ok.has(s.assetId));
    const doc = { ...p.doc, stickers: keep(p.doc.stickers), sheets: p.doc.sheets?.map(keep) };
    setAssetList(restored);
    setRemovedAssets(new Set());
    dispatch({ type: 'load', doc });
    loadedRef.current = { doc, assets: restored };
    setSelection([]);
    if (failed.length) addError(`Some artwork could not be reopened: ${failed.join(', ')}.`);
    return { doc, assets: restored };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await loadAutosave<SavedProject>();
        if (!cancelled && saved && (saved.assets.length || saved.doc.stickers.length)) {
          await loadProject({ ...saved, doc: normalizeDoc(saved.doc) });
          setSaveStatus('reopened');
        }
      } catch (e) {
        console.warn('autosave could not be read', e);
      }
      if (!cancelled) setAutosaveReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadProject]);

  useEffect(() => {
    if (!autosaveReady) return;
    const loaded = loadedRef.current;
    if (loaded && loaded.doc === doc && loaded.assets === assetList && !removedAssets.size) return;
    loadedRef.current = null;
    setSaveStatus('saving');
    const t = setTimeout(() => {
      saveAutosave(serializeProject(doc, libraryAssets))
        .then(() => setSaveStatus('saved'))
        .catch(() => {
          setSaveStatus('failed');
          if (!saveFailWarned.current) {
            saveFailWarned.current = true;
            addError("Your sheet couldn't be saved in this browser. Use “Save project” to keep a copy.");
          }
        });
    }, 600);
    return () => clearTimeout(t);
  }, [doc, libraryAssets, autosaveReady]);

  const newProject = () => {
    if ((doc.stickers.length || libraryAssets.length) && !window.confirm('Start a new, empty sheet? Your current sheet will be cleared. Use “Save project” first if you want to keep it.')) return;
    setAssetList([]);
    setRemovedAssets(new Set());
    dispatch({ type: 'load', doc: initialDoc });
    setSelection([]);
    clearAutosave().catch(() => {});
  };

  const openProject = async (file: File) => {
    setBusy(true);
    try {
      const opened = await loadProject(projectFromFileText(await file.text()));
      setSaveStatus('opened');
      saveAutosave(serializeProject(opened.doc, opened.assets)).catch(() => {});
    } catch (e) {
      addError(e instanceof ProjectError ? e.message : `"${file.name}" could not be opened as a project.`);
      if (!(e instanceof ProjectError)) console.error(e);
    }
    setBusy(false);
  };

  const saveProject = () => {
    const text = projectToFileText(serializeProject(doc, libraryAssets));
    downloadBytes(new TextEncoder().encode(text), 'sticker-sheet' + PROJECT_EXTENSION, 'application/json');
  };

  const onFiles = useCallback(async (files: File[]) => {
    setBusy(true);
    for (const f of files) {
      try {
        const r = await importFile(f);
        if (r.type === 'assets') setAssetList((l) => [...l, ...r.assets]);
        else setPdfQueue((q) => [...q, r.pdf]);
      } catch (e) {
        addError(e instanceof UserFacingError ? e.message : `"${f.name}" could not be opened.`);
        if (!(e instanceof UserFacingError)) console.error(e);
      }
    }
    setBusy(false);
  }, []);

  const placeAsset = (assetId: string, cx?: number, cy?: number, fresh?: Asset) => {
    const a = fresh ?? assets.get(assetId);
    if (!a) return;
    const { w: pw, h: ph } = pageDims(doc.page);
    // Shrink to fit inside the printable area if the art is bigger than the page.
    const maxW = Math.max(5, pw - 2 * doc.marginMm);
    const maxH = Math.max(5, ph - 2 * doc.marginMm);
    const s = Math.min(1, maxW / a.naturalW, maxH / a.naturalH);
    const w = a.naturalW * s;
    const h = a.naturalH * s;
    const sticker: Sticker = {
      id: newId('s'),
      assetId,
      x: (cx ?? pw / 2) - w / 2,
      y: (cy ?? ph / 2) - h / 2,
      w,
      h,
      lockAspect: true,
      cut: null,
    };
    dispatch({ type: 'addStickers', stickers: [sticker] });
    setSelection([sticker.id]);
  };

  // ---------- library ----------
  const removeAsset = (assetId: string) => {
    const a = assets.get(assetId);
    if (!a) return;
    const using = allSheets(doc).flat().filter((s) => s.assetId === assetId);
    if (using.length) {
      const n = using.length === 1 ? 'a sticker' : `${using.length} stickers`;
      if (!window.confirm(`"${a.name}" is used by ${n} on the page. Remove it from your artwork and take ${using.length === 1 ? 'that sticker' : 'those stickers'} off the page? (Undo brings ${using.length === 1 ? 'it' : 'them'} back.)`)) return;
      dispatch({ type: 'removeAsset', assetId });
    }
    setRemovedAssets((r) => new Set(r).add(assetId));
  };

  // ---------- arranging ----------
  /** The space a sticker takes up: its cut line when it has one, otherwise the artwork (relative to x, y). */
  const footprint = (s: Sticker) => {
    const cut = (s.cut ? outlines.get(s.id) : undefined) ?? [];
    const b = boundsOf([placedRect(s), ...cut.map((p) => placePolygon(p, s))]);
    return { ...b, x: b.x - s.x, y: b.y - s.y };
  };

  const fillPage = () => {
    const one = selectedStickers.length === 1 ? selectedStickers[0] : null;
    if (!one) return;
    const others = doc.stickers.filter((s) => s.id !== one.id).map((s) => {
      const f = footprint(s);
      return { ...f, x: s.x + f.x, y: s.y + f.y };
    });
    const spots = fillPagePositions({ footprint: footprint(one), page: { w: pageW, h: pageH }, marginMm: doc.marginMm, gapMm: doc.gapMm, others });
    if (spots.length <= 1) {
      addError(spots.length ? 'There is no room on the page for more copies of this sticker.' : 'This sticker is too big to fit inside the page margins.');
      return;
    }
    const copies = spots.slice(1).map((p) => ({ ...one, id: newId('s'), x: round(p.x, 4), y: round(p.y, 4), cut: one.cut ? { ...one.cut } : null }));
    const moved = { ...one, x: round(spots[0].x, 4), y: round(spots[0].y, 4) };
    dispatch({ type: 'setStickers', stickers: [...doc.stickers.map((s) => (s.id === one.id ? moved : s)), ...copies] });
    setSelection([one.id, ...copies.map((c) => c.id)]);
  };

  /** Line up / space by the artwork as it looks on the page (turned stickers use their outer box). */
  const moveByBoxes = (fn: (boxes: { id: string; x: number; y: number; w: number; h: number }[]) => { id: string; x: number; y: number }[]) => {
    const boxes = selectedStickers.map((s) => ({ id: s.id, ...boundsOf([placedRect(s)]) }));
    const before = new Map(boxes.map((b) => [b.id, b]));
    const patches = fn(boxes).map((p) => {
      const s = selectedStickers.find((o) => o.id === p.id)!;
      const b = before.get(p.id)!;
      return { id: p.id, x: round(s.x + p.x - b.x, 4), y: round(s.y + p.y - b.y, 4) };
    });
    // Nothing moved: no Undo step.
    if (patches.every((p) => { const s = selectedStickers.find((o) => o.id === p.id)!; return p.x === round(s.x, 4) && p.y === round(s.y, 4); })) return;
    dispatch({ type: 'updateStickers', patches });
  };
  const align = (mode: AlignMode) => moveByBoxes((b) => alignBoxes(b, mode));
  const distribute = (axis: 'horizontal' | 'vertical') =>
    moveByBoxes((b) => {
      const r = distributeBoxes(b, axis);
      const line = axis === 'horizontal' ? 'row' : 'column';
      if (r.tooTight && !r.spaced)
        addError(`These stickers can't be spaced evenly without overlapping. Move the outer ones further apart, or line them up first.`);
      else if (r.tooTight)
        addError(`${r.tooTight} ${line}${r.tooTight > 1 ? 's were' : ' was'} left as ${r.tooTight > 1 ? 'they were' : 'it was'}: spacing ${r.tooTight > 1 ? 'them' : 'it'} would make stickers overlap. Line them up first for a neater result.`);
      else if (!r.spaced)
        addError(`Nothing to space: no ${line} has 3 or more of the selected stickers. Space evenly works on each ${line} of 3 or more.`);
      return r.moves;
    });

  // ---------- editing commands ----------
  const selectedStickers = doc.stickers.filter((s) => selection.includes(s.id));

  const duplicate = () => {
    if (!selectedStickers.length) return;
    const offset = doc.grid.snap ? doc.grid.spacingMm : 5;
    const copies = selectedStickers.map((s) => ({ ...s, id: newId('s'), x: s.x + offset, y: s.y + offset, cut: s.cut ? { ...s.cut } : null }));
    dispatch({ type: 'addStickers', stickers: copies });
    setSelection(copies.map((c) => c.id));
  };
  const remove = () => {
    if (!selection.length) return;
    dispatch({ type: 'deleteStickers', ids: selection });
    setSelection([]);
  };
  const nudge = (dx: number, dy: number) => {
    if (!selectedStickers.length) return;
    dispatch({ type: 'updateStickers', patches: selectedStickers.map((s) => ({ id: s.id, x: round(s.x + dx, 4), y: round(s.y + dy, 4) })) });
  };

  // A different sheet: nothing selected.
  useEffect(() => setSelection([]), [doc.currentSheet]);

  // Keep selection valid after undo/redo.
  useEffect(() => {
    const ids = new Set(doc.stickers.map((s) => s.id));
    setSelection((sel) => (sel.every((id) => ids.has(id)) ? sel : sel.filter((id) => ids.has(id))));
  }, [doc.stickers]);

  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z') {
      e.preventDefault();
      dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
    } else if (mod && k === 'y') {
      e.preventDefault();
      dispatch({ type: 'redo' });
    } else if (mod && k === 'd') {
      e.preventDefault();
      duplicate();
    } else if (mod && k === 'a') {
      e.preventDefault();
      setSelection(doc.stickers.map((s) => s.id));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selection.length) {
        e.preventDefault();
        remove();
      }
    } else if (e.key === 'Escape') {
      setSelection([]);
    } else if (e.key.startsWith('Arrow') && selection.length) {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : doc.grid.spacingMm;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d) nudge(d[0], d[1]);
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // ---------- warnings ----------
  const lowDpi = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of doc.stickers) {
      const a = assets.get(s.assetId);
      if (!isRaster(a?.kind) || !a?.pixelW || !a.pixelH) continue;
      const dpi = Math.min(effectiveDpi(a.pixelW, s.w), effectiveDpi(a.pixelH, s.h));
      if (dpi < 300) m.set(s.id, dpi);
    }
    return m;
  }, [doc.stickers, assets]);

  /** Cut-line outlines in sticker-local mm (filled in by the die-cut step). */
  const { outlines, cutNotes } = useMemo(() => {
    const o = new Map<string, Polygon[]>();
    const n = new Map<string, string>();
    for (const s of doc.stickers) {
      const r = outlineForSticker(s, assets.get(s.assetId));
      if (!r) continue;
      o.set(s.id, r.polys);
      if (r.note) n.set(s.id, r.note);
    }
    return { outlines: o, cutNotes: n };
  }, [doc.stickers, assets]);

  /** Background fill shapes that reach past the cut line because of bleed. */
  const fills = useMemo(() => {
    const m = new Map<string, Polygon[]>();
    for (const s of doc.stickers) {
      if (!s.cut?.fill) continue;
      const grown = bleedOutline(s, assets.get(s.assetId));
      if (grown?.length) m.set(s.id, grown);
    }
    return m;
  }, [doc.stickers, assets]);

  /** Stretched edge colours (bleed without a fill). Made in the background. */
  const [bleeds, setBleeds] = useState<Map<string, BleedImage>>(new Map());

  const collectBleeds = useCallback(async (stickers: Sticker[]) => {
    const m = new Map<string, BleedImage>();
    await Promise.all(
      stickers.map(async (s) => {
        const b = await bleedImageFor(s, assets.get(s.assetId));
        if (b) m.set(s.id, b);
      }),
    );
    return m;
  }, [assets]);
  useEffect(() => {
    let cancelled = false;
    collectBleeds(doc.stickers).then((m) => !cancelled && setBleeds(m));
    return () => {
      cancelled = true;
    };
  }, [doc.stickers, collectBleeds]);

  const { w: pageW, h: pageH } = pageDims(doc.page);

  // ---------- cutting marks ----------
  /** Colour shown while dragging in the colour picker (saved when you let go). */
  const [markColourPreview, setMarkColourPreview] = useState<string | null>(null);
  const cropMarks: CropMarkSettings = { ...DEFAULT_CROP_MARKS, ...doc.cropMarks, ...(markColourPreview ? { colour: markColourPreview } : {}) };
  /** Marks around each sticker's cut line (or its artwork when it has none). */
  const marksFor = (stickers: Sticker[], outlineMap: Map<string, Polygon[]>) =>
    cropMarkSegments(
      stickers.map((s) => {
        const cut = (s.cut ? outlineMap.get(s.id) : undefined) ?? [];
        return boundsOf([placedRect(s), ...cut.map((p) => placePolygon(p, s))]);
      }),
      { w: pageW, h: pageH },
      cropMarks,
    );
  const markSegments = useMemo(
    () => (cropMarks.enabled ? marksFor(doc.stickers, outlines) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cropMarks.enabled, cropMarks.lengthMm, cropMarks.atPageEdges, doc.stickers, outlines, pageW, pageH],
  );
  const spacing = useMemo(() => {
    // Measure between cut lines, or the artwork edge when a sticker has no cut line.
    const shapes: Shape[] = doc.stickers.map((s) => {
      const local = s.cut ? outlines.get(s.id) : undefined;
      return {
        id: s.id,
        polys: local?.length ? local.map((p) => placePolygon(p, s)) : [placedRect(s)],
      };
    });
    const gapPairs = findGapViolations(shapes, doc.gapMm);
    // With a sheet cut, stickers need the gap between them and that line too.
    const sc = doc.sheetCut;
    const sheet = sc?.enabled ? new Set(findMarginViolations(shapes, pageW, pageH, sc.insetMm + doc.gapMm)) : new Set<string>();
    return {
      sheet,
      gapPairs,
      gap: new Set(gapPairs.flatMap((p) => [p.a, p.b])),
      margin: new Set(findMarginViolations(shapes, pageW, pageH, doc.marginMm)),
      offPage: new Set(findOffPage(shapes, pageW, pageH)),
    };
  }, [doc.stickers, doc.gapMm, doc.marginMm, doc.sheetCut, outlines, pageW, pageH]);

  const warnings: Warnings = useMemo(
    () => ({ gap: spacing.gap, margin: new Set([...spacing.margin, ...spacing.sheet]), offPage: spacing.offPage, lowDpi: new Set(lowDpi.keys()) }),
    [spacing, lowDpi],
  );
  const spacingWarningCount = new Set([...spacing.gap, ...spacing.margin, ...spacing.offPage, ...spacing.sheet]).size;

  const messages = useMemo(() => {
    const m = new Map<string, string[]>();
    const add = (id: string, t: string) => m.set(id, [...(m.get(id) ?? []), t]);
    for (const id of spacing.offPage) add(id, 'Part of this sticker is off the page and will not print.');
    for (const id of spacing.sheet)
      if (!spacing.offPage.has(id)) add(id, `This sticker is closer than ${doc.gapMm} mm to the cut line around the sheet, or crosses it.`);
    for (const id of spacing.margin) if (!spacing.offPage.has(id)) add(id, `This sticker is inside the ${doc.marginMm} mm page margin. Some printers can't print that close to the edge.`);
    for (const p of spacing.gapPairs) {
      const t = p.distance === 0 ? 'This sticker overlaps another one. Overlapping cut lines can cut into the other sticker.' : `This sticker is only ${p.distance.toFixed(1)} mm from another one (minimum ${doc.gapMm} mm).`;
      add(p.a, t);
      add(p.b, t);
    }
    for (const [id, dpi] of lowDpi) {
      add(id, `This picture is only ${Math.round(dpi)} DPI at this size, so it may print blurry. Make it smaller or use a larger image (300 DPI or more).`);
    }
    return m;
  }, [lowDpi, spacing, doc.marginMm, doc.gapMm]);

  return (
    <div
      className="app"
      data-save-state={saveStatus}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          onFiles(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <TopBar
        doc={doc}
        canUndo={hist.past.length > 0}
        canRedo={hist.future.length > 0}
        onPage={(page) => dispatch({ type: 'setPage', page })}
        onGrid={(grid) => dispatch({ type: 'setGrid', grid })}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        onExport={() => setExportOpen(true)}
        onNew={newProject}
        onOpen={openProject}
        onSave={saveProject}
      />
      <Library assets={libraryAssets} busy={busy} onFiles={onFiles} onPlace={(id) => placeAsset(id)} onRemove={removeAsset} onAddText={() => setTextDialog('new')} />
      <CanvasView
        doc={doc}
        assets={assets}
        selection={selection}
        outlines={outlines}
        fills={fills}
        bleeds={bleeds}
        cropMarks={cropMarks.enabled ? { segments: markSegments, colour: cropMarks.colour } : null}
        warnings={warnings}
        onSelect={setSelection}
        onUpdate={(patches) => dispatch({ type: 'updateStickers', patches })}
        onDropAsset={(id, x, y) => placeAsset(id, x, y)}
      >
        <SheetTabs
          count={allSheets(doc).length}
          current={doc.currentSheet ?? 0}
          sizes={allSheets(doc).map((s) => s.length)}
          onSwitch={(index) => dispatch({ type: 'switchSheet', index })}
          onAdd={() => dispatch({ type: 'addSheet' })}
          onDuplicate={(index) => dispatch({ type: 'duplicateSheet', index })}
          onDelete={(index) => dispatch({ type: 'deleteSheet', index })}
        />
      </CanvasView>
      <aside className="right">
        <StickerPanel
          selected={selectedStickers}
          total={doc.stickers.length}
          assets={assets}
          messages={messages}
          onUpdate={(patches) => dispatch({ type: 'updateStickers', patches })}
          onDuplicate={duplicate}
          onDelete={remove}
          onReorder={(direction) => dispatch({ type: 'reorder', ids: selection, direction })}
          onSelectAll={() => setSelection(doc.stickers.map((s) => s.id))}
          onRemoveBackground={() => selectedStickers[0] && setBgAssetId(selectedStickers[0].assetId)}
          onEditText={() => selectedStickers[0] && setTextDialog(selectedStickers[0].assetId)}
          onFillPage={fillPage}
          onAlign={align}
          onDistribute={distribute}
        />
        <CutLinePanel
          stickers={doc.stickers}
          selected={selectedStickers}
          notes={cutNotes}
          onApply={(ids, cut) => dispatch({ type: 'applyCut', ids, cut })}
        />
        <SpacingPanel
          marginMm={doc.marginMm}
          gapMm={doc.gapMm}
          onMargin={(value) => dispatch({ type: 'setMargin', value })}
          onGap={(value) => dispatch({ type: 'setGap', value })}
          warningCount={spacingWarningCount}
        />
        <SheetCutPanel sheetCut={doc.sheetCut ?? initialDoc.sheetCut!} onChange={(sheetCut) => dispatch({ type: 'setSheetCut', sheetCut })} />
        <LayersPanel
          layers={doc.layers}
          onChange={(layers) => dispatch({ type: 'setLayers', layers })}
          cropMarks={cropMarks}
          onCropMarks={(patch, commit = true) => {
            if (!commit) return setMarkColourPreview(patch.colour ?? null);
            setMarkColourPreview(null);
            dispatch({ type: 'setCropMarks', cropMarks: patch });
          }}
        />
      </aside>
      {errors.length > 0 && (
        <div className="errors" role="alert">
          {errors.map((e) => (
            <div key={e.id} className="msg error">
              <span>{e.text}</span>
              <button aria-label="Dismiss" onClick={() => setErrors((l) => l.filter((x) => x.id !== e.id))}>✕</button>
            </div>
          ))}
        </div>
      )}
      {bgAssetId && assets.get(bgAssetId) && (
        <BackgroundDialog
          asset={assets.get(bgAssetId)!}
          onCancel={() => setBgAssetId(null)}
          onApply={(newAsset) => {
            // Keep the original in the library; switch the selected sticker(s) to the cleaned copy (undoable).
            setAssetList((l) => [...l, newAsset]);
            const ids = selectedStickers.filter((s) => s.assetId === bgAssetId).map((s) => s.id);
            dispatch({ type: 'updateStickers', patches: ids.map((id) => ({ id, assetId: newAsset.id })) });
            setBgAssetId(null);
          }}
        />
      )}
      {textDialog && (
        <TextDialog
          initial={textDialog === 'new' ? undefined : assets.get(textDialog)?.text}
          onCancel={() => setTextDialog(null)}
          onDone={(asset) => {
            setAssetList((l) => [...l, asset]);
            if (textDialog === 'new') {
              placeAsset(asset.id, undefined, undefined, asset);
            } else {
              // Swap the selected stickers to the new text, keeping their letter height (undoable).
              const old = textDialog;
              const ratio = asset.naturalW / asset.naturalH;
              const using = selectedStickers.filter((s) => s.assetId === old);
              dispatch({
                type: 'updateStickers',
                patches: using.map((s) => ({ id: s.id, assetId: asset.id, w: round(s.h * ratio, 4), x: round(s.x + (s.w - s.h * ratio) / 2, 4) })),
              });
              // The old text leaves the library unless another sticker still uses it.
              const stillUsed = allSheets(doc).flat().some((s) => s.assetId === old && !using.includes(s));
              if (!stillUsed) setRemovedAssets((r) => new Set(r).add(old));
            }
            setTextDialog(null);
          }}
        />
      )}
      {exportOpen && (
        <ExportDialog
          pageLabel={doc.page.sizeId === 'custom' ? 'Custom' : PAGE_SIZES.find((p) => p.id === doc.page.sizeId)?.label.split(' (')[0] ?? doc.page.sizeId}
          pageW={pageW}
          pageH={pageH}
          defaults={{ ...doc.layers, cropMarks: cropMarks.enabled && doc.layers.cropMarks !== false }}
          cropMarks={cropMarks.enabled}
          stickerCount={doc.stickers.length}
          cutCount={doc.stickers.filter((s) => s.cut).length}
          sheetCut={!!sheetCutPolygon(doc.sheetCut, pageW, pageH)}
          warningCount={new Set([...messages.keys()]).size}
          printDpi={printDpi(doc)}
          contentSize={contentBounds(doc, outlines)}
          onCancel={() => setExportOpen(false)}
          sheetCount={allSheets(doc).length}
          currentSheet={doc.currentSheet ?? 0}
          onExport={async (format, layers, everySheet, layersOnSeparatePages) => {
            const sheets = everySheet ? allSheets(doc) : [doc.stickers];
            // Outlines and fills for stickers on every exported sheet (not just the one on screen).
            const all = sheets.flat();
            const allOutlines = new Map(outlines);
            const allFills = new Map(fills);
            for (const s of all) {
              const a = assets.get(s.assetId);
              const o = outlineForSticker(s, a);
              if (o) allOutlines.set(s.id, o.polys);
              const grown = s.cut?.fill ? bleedOutline(s, a) : null;
              if (grown?.length) allFills.set(s.id, grown);
            }
            const extras = { fills: allFills, bleeds: await collectBleeds(all) };
            const withMarks = cropMarks.enabled && layers.cropMarks !== false;
            if (format === 'pdf') {
              const marks = withMarks ? { segments: sheets.map((sh) => marksFor(sh, allOutlines)), colour: cropMarks.colour } : undefined;
              const bytes = await buildPdf(doc, assets, allOutlines, { includeStickers: layers.stickers, includeCutLines: layers.cutLines, cropMarks: marks, layersOnSeparatePages, ...extras }, sheets);
              downloadBytes(bytes, 'sticker-sheet.pdf');
            } else {
              const marks = withMarks ? { segments: markSegments, colour: cropMarks.colour } : undefined;
              if (layers.stickers) downloadBytes(await renderPrintPng(doc, assets, outlines, printDpi(doc), { ...extras, cropMarks: marks }), 'sticker-sheet-print.png', 'image/png');
              if (layers.cutLines) {
                if (layers.stickers) await new Promise((r) => setTimeout(r, 400)); // browsers may block two downloads at once
                downloadBytes(new TextEncoder().encode(buildCutSvg(doc, outlines)), 'sticker-sheet-cut.svg', 'image/svg+xml');
              }
            }
            setExportOpen(false);
          }}
        />
      )}
      {pdfQueue[0] && (
        <PdfPagePicker
          key={pdfQueue[0].name + pdfQueue.length}
          pdf={pdfQueue[0]}
          onCancel={() => setPdfQueue((q) => q.slice(1))}
          onConfirm={async (pages) => {
            const pdf = pdfQueue[0];
            setPdfQueue((q) => q.slice(1));
            setBusy(true);
            try {
              const list = await assetsFromPdfPages(pdf, pages);
              setAssetList((l) => [...l, ...list]);
            } catch {
              addError(`Some pages of "${pdf.name}" could not be read.`);
            }
            setBusy(false);
          }}
        />
      )}
    </div>
  );
}
