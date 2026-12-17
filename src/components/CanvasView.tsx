import { CROP_MARK_WIDTH_MM, type Segment } from '../lib/cropMarks';
import Konva from 'konva';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Group, Image as KImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva';
import { boundsOf, normalizeRotation, placedRect, snapResize, snapValue, type Box, type Corner, type Placement, type Polygon } from '../lib/geometry';
import { pageDims } from '../state/docReducer';
import { sheetCutPolygon } from '../lib/cutline';
import type { StickerPatch } from '../state/docReducer';
import type { Asset, DocState, Sticker } from '../state/types';
import { Rulers } from './Rulers';
import type { BleedImage } from '../lib/bleed';

export interface Warnings {
  gap: Set<string>;
  margin: Set<string>;
  offPage: Set<string>;
  lowDpi: Set<string>;
}

interface Props {
  doc: DocState;
  assets: Map<string, Asset>;
  selection: string[];
  outlines: Map<string, Polygon[]>;
  /** Fill shapes that differ from the cut line (bleed). */
  fills: Map<string, Polygon[]>;
  bleeds: Map<string, BleedImage>;
  /** Cutting marks to draw (null = off). */
  cropMarks: { segments: Segment[]; colour: string } | null;
  warnings: Warnings;
  onSelect: (ids: string[]) => void;
  onUpdate: (patches: StickerPatch[]) => void;
  onDropAsset: (assetId: string, xMm: number, yMm: number) => void;
  /** Extra controls drawn over the canvas (sheet tabs). */
  children?: React.ReactNode;
}

export const ASSET_DRAG_TYPE = 'application/x-sticker-asset';
const CUT_COLOR = '#ff00ff';
const PADDING_PX = 40;

function useImages(assets: Map<string, Asset>) {
  const cache = useRef(new Map<string, HTMLImageElement>());
  const [, setTick] = useState(0);
  useEffect(() => {
    for (const a of assets.values()) {
      if (cache.current.has(a.id)) continue;
      const img = new window.Image();
      img.onload = () => setTick((t) => t + 1);
      img.src = a.previewUrl;
      cache.current.set(a.id, img);
    }
  }, [assets]);
  return cache.current;
}

/** Images by URL (bleed pictures), loaded once. */
function useUrlImages(urls: string[]) {
  const cache = useRef(new Map<string, HTMLImageElement>());
  const [, setTick] = useState(0);
  useEffect(() => {
    for (const u of urls) {
      if (cache.current.has(u)) continue;
      const img = new window.Image();
      img.onload = () => setTick((t) => t + 1);
      img.src = u;
      cache.current.set(u, img);
    }
  }, [urls.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  return cache.current;
}

function flat(poly: Polygon, dx: number, dy: number, sx = 1, sy = 1): number[] {
  const out: number[] = [];
  for (const p of poly) out.push(dx + p.x * sx, dy + p.y * sy);
  return out;
}

export function CanvasView({ doc, assets, selection, outlines, fills, bleeds, cropMarks, warnings, onSelect, onUpdate, onDropAsset, children }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const nodeRefs = useRef(new Map<string, Konva.Group>());
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  /** Positions/sizes while a drag or resize is in progress (not yet committed). */
  const [live, setLiveState] = useState<Map<string, Placement>>(new Map());
  const liveRef = useRef<Map<string, Placement>>(new Map());
  const setLive = (m: Map<string, Placement>) => {
    liveRef.current = m;
    setLiveState(m);
  };
  const dragStart = useRef<Map<string, { x: number; y: number }>>(new Map());
  const images = useImages(assets);
  const bleedImages = useUrlImages([...bleeds.values()].map((b) => b.url));

  const { w: pageW, h: pageH } = pageDims(doc.page);
  const fit = Math.max(0.05, Math.min((size.w - PADDING_PX * 2) / pageW, (size.h - PADDING_PX * 2) / pageH));
  const scale = fit * zoom;
  const stageX = (size.w - pageW * scale) / 2 + pan.x;
  const stageY = (size.h - pageH * scale) / 2 + pan.y;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Re-fit when the page size changes.
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [pageW, pageH]);

  const selectedSet = useMemo(() => new Set(selection), [selection]);
  const selectedStickers = doc.stickers.filter((s) => selectedSet.has(s.id));
  const keepRatio = selectedStickers.length > 0 && selectedStickers.every((s) => s.lockAspect);

  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    const nodes = selection.map((id) => nodeRefs.current.get(id)).filter(Boolean) as Konva.Group[];
    tr.nodes(doc.layers.stickers ? nodes : []);
    tr.getLayer()?.batchDraw();
  }, [selection, doc.stickers, doc.layers.stickers]);

  const boxOf = (s: Sticker): Placement => live.get(s.id) ?? { x: s.x, y: s.y, w: s.w, h: s.h, rotation: s.rotation ?? 0 };

  // ---------- zoom & pan ----------
  const zoomAt = (newZoom: number, px: number, py: number) => {
    newZoom = Math.min(20, Math.max(0.1, newZoom));
    const mmX = (px - stageX) / scale;
    const mmY = (py - stageY) / scale;
    const ns = fit * newZoom;
    setZoom(newZoom);
    setPan({
      x: px - mmX * ns - (size.w - pageW * ns) / 2,
      y: py - mmY * ns - (size.h - pageH * ns) / 2,
    });
  };

  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const p = stageRef.current!.getPointerPosition() ?? { x: size.w / 2, y: size.h / 2 };
    const factor = e.evt.deltaY < 0 ? 1.1 : 1 / 1.1;
    zoomAt(zoom * factor, p.x, p.y);
  };

  // ---------- selection ----------
  const handlePointerDown = (s: Sticker, e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    e.cancelBubble = true;
    const shift = 'shiftKey' in e.evt && (e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey);
    if (shift) {
      onSelect(selectedSet.has(s.id) ? selection.filter((id) => id !== s.id) : [...selection, s.id]);
    } else if (!selectedSet.has(s.id)) {
      onSelect([s.id]);
    }
  };

  // ---------- dragging ----------
  const movingIds = (s: Sticker) => (selectedSet.has(s.id) ? selection : [s.id]);

  const onDragStart = (s: Sticker) => {
    dragStart.current = new Map(
      doc.stickers.filter((o) => movingIds(s).includes(o.id)).map((o) => [o.id, { x: o.x, y: o.y }]),
    );
  };

  const onDragMove = (s: Sticker, e: Konva.KonvaEventObject<DragEvent>) => {
    // Nodes sit at the sticker's centre (so they turn around it); x/y are the top-left.
    const node = e.target as unknown as Konva.Group;
    let nx = node.x() - s.w / 2;
    let ny = node.y() - s.h / 2;
    if (doc.grid.snap) {
      nx = snapValue(nx, doc.grid.spacingMm);
      ny = snapValue(ny, doc.grid.spacingMm);
      node.position({ x: nx + s.w / 2, y: ny + s.h / 2 });
    }
    const start = dragStart.current.get(s.id) ?? { x: s.x, y: s.y };
    const dx = nx - start.x;
    const dy = ny - start.y;
    const next = new Map<string, Placement>();
    for (const o of doc.stickers) {
      const st = dragStart.current.get(o.id);
      if (!st) continue;
      const pos = { x: st.x + dx, y: st.y + dy };
      if (o.id !== s.id) nodeRefs.current.get(o.id)?.position({ x: pos.x + o.w / 2, y: pos.y + o.h / 2 });
      next.set(o.id, { ...pos, w: o.w, h: o.h, rotation: o.rotation ?? 0 });
    }
    setLive(next);
  };

  const onDragEnd = () => {
    const patches: StickerPatch[] = [];
    for (const [id, b] of liveRef.current) patches.push({ id, x: b.x, y: b.y });
    dragStart.current = new Map();
    setLive(new Map());
    if (patches.some((p) => {
      const s = doc.stickers.find((o) => o.id === p.id);
      return s && (s.x !== p.x || s.y !== p.y);
    })) {
      onUpdate(patches);
    }
  };

  // ---------- resizing ----------
  const readNodes = (): Map<string, Placement> => {
    const m = new Map<string, Placement>();
    for (const s of selectedStickers) {
      const n = nodeRefs.current.get(s.id);
      if (!n) continue;
      const w = s.w * n.scaleX();
      const h = s.h * n.scaleY();
      m.set(s.id, { x: n.x() - w / 2, y: n.y() - h / 2, w, h, rotation: n.rotation() });
    }
    return m;
  };

  const boundBoxFunc = (oldBox: { x: number; y: number; width: number; height: number; rotation: number }, newBox: typeof oldBox) => {
    if (newBox.width < 4 || newBox.height < 4) return oldBox;
    const tr = trRef.current;
    if (!doc.grid.snap || selection.length !== 1 || !tr || newBox.rotation || oldBox.rotation) return newBox;
    const anchor = tr.getActiveAnchor() as Corner | null;
    if (!anchor || !['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(anchor)) return newBox;
    const s = selectedStickers[0];
    const mm: Box = {
      x: (newBox.x - stageX) / scale,
      y: (newBox.y - stageY) / scale,
      w: newBox.width / scale,
      h: newBox.height / scale,
    };
    const snapped = snapResize(mm, anchor, doc.grid.spacingMm, s.lockAspect ? s.w / s.h : null);
    return {
      ...newBox,
      x: stageX + snapped.x * scale,
      y: stageY + snapped.y * scale,
      width: snapped.w * scale,
      height: snapped.h * scale,
    };
  };

  const onTransformEnd = () => {
    const boxes = readNodes();
    const patches: StickerPatch[] = [];
    for (const [id, b] of boxes) {
      const n = nodeRefs.current.get(id)!;
      n.scale({ x: 1, y: 1 });
      patches.push({ id, x: b.x, y: b.y, w: b.w, h: b.h, rotation: normalizeRotation(b.rotation ?? 0) });
    }
    setLive(new Map());
    onUpdate(patches);
  };

  // ---------- drop from library ----------
  const onDrop = (e: React.DragEvent) => {
    const assetId = e.dataTransfer.getData(ASSET_DRAG_TYPE);
    if (!assetId) return;
    e.preventDefault();
    const stage = stageRef.current!;
    stage.setPointersPositions(e.nativeEvent);
    const p = stage.getPointerPosition();
    if (!p) return;
    onDropAsset(assetId, (p.x - stageX) / scale, (p.y - stageY) / scale);
  };

  // ---------- grid ----------
  const gridLines = useMemo(() => {
    if (!doc.grid.show) return [];
    let step = doc.grid.spacingMm;
    // Avoid drawing thousands of lines at tiny spacings / huge pages.
    while (Math.max(pageW, pageH) / step > 300) step *= 2;
    const lines: number[][] = [];
    for (let x = step; x < pageW - 1e-6; x += step) lines.push([x, 0, x, pageH]);
    for (let y = step; y < pageH - 1e-6; y += step) lines.push([0, y, pageW, y]);
    return lines;
  }, [doc.grid.show, doc.grid.spacingMm, pageW, pageH]);

  const px = 1 / scale; // one screen pixel in mm

  // Extent of the selection (following live drags/resizes), shown on the rulers.
  const highlight = (() => {
    if (!selectedStickers.length) return null;
    const boxes = selectedStickers.map((s) => boundsOf([placedRect(boxOf(s))]));
    const x0 = Math.min(...boxes.map((b) => b.x));
    const y0 = Math.min(...boxes.map((b) => b.y));
    const x1 = Math.max(...boxes.map((b) => b.x + b.w));
    const y1 = Math.max(...boxes.map((b) => b.y + b.h));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  })();
  const m = doc.marginMm;

  return (
    <div
      ref={containerRef}
      className="center"
      data-testid="canvas"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(ASSET_DRAG_TYPE)) e.preventDefault();
      }}
      onDrop={onDrop}
    >
      <Stage
        ref={stageRef}
        width={size.w}
        height={size.h}
        x={stageX}
        y={stageY}
        scaleX={scale}
        scaleY={scale}
        draggable
        onWheel={onWheel}
        onDragMove={(e) => {
          if (e.target === e.target.getStage()) {
            const st = e.target as Konva.Stage;
            setPan({ x: st.x() - (size.w - pageW * scale) / 2, y: st.y() - (size.h - pageH * scale) / 2 });
          }
        }}
        onMouseDown={(e) => {
          if (e.target === e.target.getStage() || e.target.name() === 'page') onSelect([]);
        }}
      >
        {/* Page, grid and margin guides (screen only, never exported). */}
        <Layer>
          <Rect name="page" x={0} y={0} width={pageW} height={pageH} fill="#fff" shadowColor="#000" shadowBlur={10 * px} shadowOpacity={0.2} />
          {gridLines.map((l, i) => (
            <Line key={i} points={l} stroke="#dde3ec" strokeWidth={1} strokeScaleEnabled={false} listening={false} />
          ))}
          {m > 0 && (
            <Rect
              x={m}
              y={m}
              width={Math.max(0, pageW - 2 * m)}
              height={Math.max(0, pageH - 2 * m)}
              stroke="#38bdf8"
              strokeWidth={1}
              dash={[6, 4]}
              strokeScaleEnabled={false}
              listening={false}
            />
          )}
        </Layer>

        {/* Stickers layer */}
        <Layer visible={doc.layers.stickers}>
          {doc.stickers.map((s) => {
            const asset = assets.get(s.assetId);
            const polys = outlines.get(s.id);
            return (
              <Group
                key={s.id}
                ref={(n) => {
                  if (n) nodeRefs.current.set(s.id, n);
                  else nodeRefs.current.delete(s.id);
                }}
                x={s.x + s.w / 2}
                y={s.y + s.h / 2}
                offsetX={s.w / 2}
                offsetY={s.h / 2}
                rotation={s.rotation ?? 0}
                draggable
                onMouseDown={(e) => handlePointerDown(s, e)}
                onTouchStart={(e) => handlePointerDown(s, e)}
                onDragStart={() => onDragStart(s)}
                onDragMove={(e) => onDragMove(s, e)}
                onDragEnd={onDragEnd}
                onTransform={() => setLive(readNodes())}
                onTransformEnd={onTransformEnd}
              >
                {s.cut?.fill &&
                  (fills.get(s.id) ?? polys)?.map((p, i) => <Line key={i} points={flat(p, 0, 0)} closed fill={s.cut!.fillColor} listening={false} />)}
                {(() => {
                  const b = bleeds.get(s.id);
                  const img = b && bleedImages.get(b.url);
                  return b && img?.complete ? <KImage image={img} x={b.box.x} y={b.box.y} width={b.box.w} height={b.box.h} listening={false} /> : null;
                })()}
                {/* Invisible hit area so transparent parts are still clickable. */}
                <Rect width={s.w} height={s.h} fill="rgba(0,0,0,0.001)" />
                {asset && images.get(asset.id) && (
                  <KImage image={images.get(asset.id)} width={s.w} height={s.h} listening={false} />
                )}
              </Group>
            );
          })}
        </Layer>

        {/* Cutting Marks layer: printed guides, between the stickers and the cut lines. */}
        {cropMarks && (
          <Layer visible={doc.layers.cropMarks !== false} listening={false}>
            {cropMarks.segments.map((m, i) => (
              <Line key={i} points={[m.x1, m.y1, m.x2, m.y2]} stroke={cropMarks.colour} strokeWidth={CROP_MARK_WIDTH_MM} hitStrokeWidth={0} />
            ))}
          </Layer>
        )}

        {/* Cut Lines layer: always drawn above stickers. */}
        <Layer visible={doc.layers.cutLines} listening={false}>
          {(() => {
            const sheet = sheetCutPolygon(doc.sheetCut, pageW, pageH);
            return sheet && <Line points={flat(sheet, 0, 0)} closed stroke={CUT_COLOR} strokeWidth={1.25} strokeScaleEnabled={false} />;
          })()}
          {doc.stickers.map((s) => {
            const polys = outlines.get(s.id);
            if (!polys || !s.cut) return null;
            const b = boxOf(s);
            return (
              <Group key={s.id} x={b.x + b.w / 2} y={b.y + b.h / 2} rotation={b.rotation ?? 0}>
                {polys.map((p, i) => (
                  <Line
                    key={i}
                    points={flat(p, -b.w / 2, -b.h / 2, b.w / s.w, b.h / s.h)}
                    closed
                    stroke={CUT_COLOR}
                    strokeWidth={1.25}
                    strokeScaleEnabled={false}
                  />
                ))}
              </Group>
            );
          })}
        </Layer>

        {/* Warnings overlay (screen only). */}
        <Layer listening={false}>
          {doc.stickers.map((s) => {
            const tags: string[] = [];
            if (warnings.offPage.has(s.id)) tags.push('Off the page');
            else if (warnings.margin.has(s.id)) tags.push('In the margin');
            if (warnings.gap.has(s.id)) tags.push('Too close');
            if (warnings.lowDpi.has(s.id)) tags.push('Low resolution');
            if (!tags.length) return null;
            const b = boxOf(s);
            const color = warnings.offPage.has(s.id) ? '#dc2626' : '#f59e0b';
            const polys = s.cut ? outlines.get(s.id) : undefined;
            const outer = boundsOf([placedRect(b)]);
            return (
              <Group key={s.id}>
                <Group x={b.x + b.w / 2} y={b.y + b.h / 2} rotation={b.rotation ?? 0}>
                  {polys && polys.length ? (
                    polys.map((p, i) => (
                      <Line key={i} points={flat(p, -b.w / 2, -b.h / 2, b.w / s.w, b.h / s.h)} closed stroke={color} strokeWidth={2} dash={[5, 4]} strokeScaleEnabled={false} />
                    ))
                  ) : (
                    <Rect x={-b.w / 2} y={-b.h / 2} width={b.w} height={b.h} stroke={color} strokeWidth={2} dash={[5, 4]} strokeScaleEnabled={false} />
                  )}
                </Group>
                <Text x={outer.x} y={outer.y - 16 * px} text={'⚠ ' + tags.join(' · ')} fontSize={11 * px} fill={color} fontStyle="bold" />
              </Group>
            );
          })}
        </Layer>

        <Layer>
          <Transformer
            ref={trRef}
            rotateEnabled
            rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
            rotationSnapTolerance={4}
            rotateAnchorOffset={22}
            keepRatio={keepRatio}
            enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
            boundBoxFunc={boundBoxFunc}
            ignoreStroke
            flipEnabled={false}
          />
        </Layer>
      </Stage>
      <Rulers
        width={size.w}
        height={size.h}
        originX={stageX}
        originY={stageY}
        scale={scale}
        pageW={pageW}
        pageH={pageH}
        highlight={highlight}
      />
      {children}
      <div className="canvas-tools">
        <span className="hint" style={{ margin: '0 4px' }} title="Scroll to zoom · drag empty space to pan">ⓘ</span>
        <button aria-label="Zoom out" onClick={() => zoomAt(zoom / 1.25, size.w / 2, size.h / 2)}>−</button>
        <span style={{ minWidth: 48, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
        <button aria-label="Zoom in" onClick={() => zoomAt(zoom * 1.25, size.w / 2, size.h / 2)}>+</button>
        <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Fit page</button>
      </div>
    </div>
  );
}
