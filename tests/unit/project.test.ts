import { describe, expect, it } from 'vitest';
import { normalizeDoc, ProjectError, projectFromFileText, projectToFileText, serializeProject } from '../../src/lib/project';
import { initialDoc } from '../../src/state/docReducer';
import { DEFAULT_CUT, type Asset, type DocState } from '../../src/state/types';

const pdfBytes = new Uint8Array([37, 80, 68, 70, 1, 2, 3]);
const asset = (id: string, kind: Asset['kind'], bytes: Uint8Array, pageIndex?: number) =>
  ({ id, name: id + '.x', kind, bytes, pageIndex, previewUrl: '', naturalW: 10, naturalH: 10, mask: null, hasTransparency: true }) as unknown as Asset;

const doc: DocState = {
  ...initialDoc,
  marginMm: 7,
  stickers: [{ id: 's1', assetId: 'a1', x: 10, y: 20, w: 30, h: 40, lockAspect: true, cut: { ...DEFAULT_CUT, fill: true, fillColor: '#3b82f6' } }],
};

describe('project files', () => {
  it('round-trips the sheet and every artwork byte', () => {
    const assets = [asset('a1', 'png', new Uint8Array([137, 80, 78, 71, 0, 255])), asset('p1', 'pdf', pdfBytes, 0), asset('p2', 'pdf', pdfBytes, 1)];
    const saved = serializeProject(doc, assets);
    expect(saved.blobs).toHaveLength(2); // two pages of one PDF share their bytes
    const back = projectFromFileText(projectToFileText(saved));
    expect(back.doc).toEqual(doc);
    expect(back.assets.map((a) => [a.id, a.kind, a.pageIndex, a.blob])).toEqual([
      ['a1', 'png', undefined, 0],
      ['p1', 'pdf', 0, 1],
      ['p2', 'pdf', 1, 1],
    ]);
    expect([...back.blobs[0]]).toEqual([137, 80, 78, 71, 0, 255]);
    expect([...back.blobs[1]]).toEqual([...pdfBytes]);
  });

  it('refuses files that are not projects, with a plain message', () => {
    expect(() => projectFromFileText('hello')).toThrow(ProjectError);
    expect(() => projectFromFileText('{"app":"other"}')).toThrow(/isn't a sticker sheet project/);
    expect(() => projectFromFileText(JSON.stringify({ app: 'sticker-sheet', version: 99, doc: {}, assets: [], blobs: [] }))).toThrow(/newer version/);
  });

  it('fills in settings missing from older projects', () => {
    const old = normalizeDoc({ marginMm: 4, stickers: [{ id: 's', assetId: 'a', x: 0, y: 0, w: 5, h: 5, cut: { mode: 'contour', whiteFill: true } }] });
    expect(old.marginMm).toBe(4);
    expect(old.gapMm).toBe(initialDoc.gapMm);
    expect(old.grid).toEqual(initialDoc.grid);
    expect(old.stickers[0].lockAspect).toBe(true);
    expect(old.stickers[0].cut).toMatchObject({ fill: true, fillColor: '#ffffff', offsetMm: DEFAULT_CUT.offsetMm });
    expect(old.stickers[0].cut).not.toHaveProperty('whiteFill');
  });
});
