// Turn a saved project back into library assets (re-reads each artwork file).
import type { Asset } from '../state/types';
import { assetsFromPdfPages, importJpg, importPng, importSvg, openPdf } from './importers';
import type { SavedProject } from './project';

export async function restoreAssets(p: SavedProject): Promise<{ assets: Asset[]; failed: string[] }> {
  const assets: Asset[] = [];
  const failed: string[] = [];
  const pdfs = new Map<number, Awaited<ReturnType<typeof openPdf>>>();
  for (const a of p.assets) {
    const bytes = p.blobs[a.blob];
    try {
      if (!bytes) throw new Error('missing');
      if (a.kind === 'png') assets.push({ ...(await importPng(a.name, bytes, a.id)), ...(a.text ? { text: a.text } : {}) });
      else if (a.kind === 'jpg') assets.push(await importJpg(a.name, bytes, a.id));
      else if (a.kind === 'svg') assets.push(await importSvg(a.name, bytes, a.id));
      else {
        let pdf = pdfs.get(a.blob);
        if (!pdf) {
          pdf = await openPdf(a.name, bytes);
          pdfs.set(a.blob, pdf);
        }
        assets.push(...(await assetsFromPdfPages(pdf, [a.pageIndex ?? 0], [{ id: a.id, name: a.name }])));
      }
    } catch {
      failed.push(a.name);
    }
  }
  return { assets, failed };
}
