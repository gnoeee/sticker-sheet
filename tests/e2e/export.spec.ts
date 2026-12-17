import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { checkReport, inspectPdf } from '../../scripts/inspect-pdf.mjs';

const fx = (n: string) => path.join(import.meta.dirname, '..', 'fixtures', n);

async function setField(page: Page, id: string, value: number) {
  await page.locator(`#${id}`).fill(String(value));
  await page.locator(`#${id}`).press('Enter');
}

async function buildSheet(page: Page) {
  await page.goto('./');
  await expect(page.getByLabel('Page size')).toHaveValue('A4');
  await expect(page.getByLabel('Orientation')).toHaveText(/Portrait/);

  // Upload one PNG, one SVG and one (multi-page) PDF.
  await page.getByTestId('file-input').setInputFiles([fx('heart.png'), fx('star.svg'), fx('shapes.pdf')]);
  await page.getByRole('button', { name: 'Add 1 page' }).click(); // page 1 is ticked by default
  await expect(page.getByTestId('library-item')).toHaveCount(3);

  // Place each one, 50 mm wide, spread over the page.
  const spots = [[20, 20], [110, 20], [20, 110]];
  for (let i = 0; i < 3; i++) {
    const item = page.getByTestId('library-item').nth(i);
    const name = (await item.locator('.name').innerText()).trim();
    await item.click();
    await expect(page.getByTestId('sticker-panel')).toContainText(name);
    await expect(page.getByTestId('sticker-panel')).not.toContainText('stickers selected');
    await setField(page, 'sticker-width', 50);
    await expect(page.locator('#sticker-width')).toHaveValue('50');
    await setField(page, 'sticker-x', spots[i][0]);
    await setField(page, 'sticker-y', spots[i][1]);
  }

  // Add contour cut lines to every sticker.
  await page.getByLabel('All stickers').check();
  await page.getByRole('button', { name: 'Add cut lines' }).click();
  await expect(page.getByRole('button', { name: 'Update cut lines' })).toBeVisible();
}

async function exportPdf(page: Page, file: string) {
  await page.getByRole('button', { name: 'Export PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export PDF' });
  await expect(dialog).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download PDF' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('sticker-sheet.pdf');
  const out = path.join(import.meta.dirname, '..', '..', 'test-results', file);
  await download.saveAs(out);
  return out;
}

test('PNG + SVG + PDF on A4 with cut lines exports a print-ready PDF', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await buildSheet(page);
  // The 300 DPI check: heart.png is 900 px, so at 50 mm it is 457 DPI — no warning expected.
  await expect(page.getByText(/DPI at this size/)).toHaveCount(0);

  const dialogCheck = async () => {
    await page.getByRole('button', { name: 'Export PDF' }).click();
    const d = page.getByRole('dialog', { name: 'Export PDF' });
    await expect(d.getByLabel('Stickers')).toBeChecked();
    await expect(d.getByLabel('Cut Lines')).toBeChecked();
    await d.getByRole('button', { name: 'Cancel' }).click();
  };
  await dialogCheck();

  const file = await exportPdf(page, 'sticker-sheet.pdf');
  const report = await inspectPdf(readFileSync(file));
  const checks = checkReport(report, { page: [210, 297], width: 50, png: 1, vector: 2 });
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}  [${c.detail}]`);
  expect(checks.filter((c) => !c.ok)).toEqual([]);
  expect(errors).toEqual([]);
});

test('export dialog follows on-screen layer visibility', async ({ page }) => {
  await buildSheet(page);
  await page.getByLabel('Show Cut Lines').uncheck();
  await page.getByRole('button', { name: 'Export PDF' }).click();
  const d = page.getByRole('dialog', { name: 'Export PDF' });
  await expect(d.getByLabel('Stickers')).toBeChecked();
  await expect(d.getByLabel('Cut Lines')).not.toBeChecked();
  await d.getByRole('button', { name: 'Cancel' }).click();
  const file = await exportPdf(page, 'stickers-only.pdf');
  const report = await inspectPdf(readFileSync(file));
  expect(report.layers).toEqual(['Stickers']);
  expect(report.placements).toHaveLength(3);
});

test('background fill colour (swatch and typed code) reaches the PDF', async ({ page }) => {
  await buildSheet(page); // all three stickers have cut lines, "All stickers" chosen
  await page.getByLabel('Background fill').check();
  await page.getByRole('radio', { name: 'Blue' }).click();
  await expect(page.getByRole('radio', { name: 'Blue' })).toHaveAttribute('aria-checked', 'true');

  let report = await inspectPdf(readFileSync(await exportPdf(page, 'fill-blue.pdf')));
  expect(report.fills).toHaveLength(3);
  for (const f of report.fills) {
    expect(f.layer).toBe('Stickers');
    expect(f.rgb.map((v) => Math.round(v * 255))).toEqual([59, 130, 246]);
  }

  // A typed colour code applies too.
  await page.getByLabel('Fill colour code').fill('#f80');
  await page.getByLabel('Fill colour code').press('Enter');
  await expect(page.getByLabel('Fill colour code')).toHaveValue('#ff8800');
  report = await inspectPdf(readFileSync(await exportPdf(page, 'fill-orange.pdf')));
  expect(report.fills.map((f) => f.rgb.map((v) => Math.round(v * 255)))).toEqual([[255, 136, 0], [255, 136, 0], [255, 136, 0]]);
});

test('JPG photos: placed at full resolution, sideways phone photos turned upright, exported unchanged', async ({ page }) => {
  await page.goto('./');
  // Make a 600×300 px JPG in the browser.
  const b64 = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 300;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 600, 300);
    ctx.fillStyle = '#c33';
    ctx.fillRect(100, 50, 400, 200);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (const x of bytes) s += String.fromCharCode(x);
    return btoa(s);
  });
  const jpg = Buffer.from(b64, 'base64');
  // The same photo with an EXIF "turn 90°" tag, as phones save it.
  const tiff = Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 8 + tiff.length, 0x45, 0x78, 0x69, 0x66, 0, 0]), tiff]);
  const sideways = Buffer.concat([jpg.subarray(0, 2), app1, jpg.subarray(2)]);

  await page.getByTestId('file-input').setInputFiles([
    { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: jpg },
    { name: 'phone.jpeg', mimeType: 'image/jpeg', buffer: sideways },
  ]);
  await expect(page.getByTestId('library-item')).toHaveCount(2);

  // 600 px at 300 DPI = 50.8 mm.
  await page.getByTestId('library-item').nth(0).click();
  await expect(page.locator('#sticker-width')).toHaveValue('50.8');
  await expect(page.locator('#sticker-height')).toHaveValue('25.4');
  await setField(page, 'sticker-x', 20);
  await setField(page, 'sticker-y', 20);
  await page.getByTestId('library-item').nth(1).click();
  await expect(page.getByTestId('sticker-panel')).toContainText('phone.jpeg');
  await expect(page.locator('#sticker-width')).toHaveValue('25.4');
  await expect(page.locator('#sticker-height')).toHaveValue('50.8');
  // JPGs can have their background removed too.
  await expect(page.getByRole('button', { name: 'Remove background…' })).toBeVisible();

  const report = await inspectPdf(readFileSync(await exportPdf(page, 'jpg.pdf')));
  const images = report.placements.filter((p) => p.imagePixels);
  expect(images.map((p) => p.imagePixels)).toEqual(['600x300', '300x600']);
  expect(images.map((p) => Math.round(p.widthMm * 10) / 10)).toEqual([50.8, 25.4]);
});

test('Cricut / Silhouette export: a 300 DPI print picture and a matching cut-line SVG', async ({ page }) => {
  await buildSheet(page);
  await page.getByRole('button', { name: 'Export PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export PDF' });
  await dialog.getByLabel('Cricut or Silhouette').check();
  await expect(dialog).toContainText('300 DPI');
  const downloads: import('@playwright/test').Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await dialog.getByRole('button', { name: 'Download files' }).click();
  await expect.poll(() => downloads.length).toBe(2);
  expect(downloads.map((d) => d.suggestedFilename()).sort()).toEqual(['sticker-sheet-cut.svg', 'sticker-sheet-print.png']);

  const png = readFileSync(await downloads.find((d) => d.suggestedFilename().endsWith('.png'))!.path());
  const svg = readFileSync(await downloads.find((d) => d.suggestedFilename().endsWith('.svg'))!.path(), 'utf8');

  // A4 at 300 DPI, with the resolution recorded in the file.
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2480, 3508]);
  expect(png.includes(Buffer.from('pHYs'))).toBe(true);

  // Cut file: page-sized, one outline per sticker.
  expect(svg).toContain('width="210mm" height="297mm"');
  expect(svg.match(/<path /g)).toHaveLength(3);

  // Stickers are drawn where they sit on the page; everything else is see-through.
  const alpha = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const at = (xMm: number, yMm: number) => ctx.getImageData(Math.round((xMm / 25.4) * 300), Math.round((yMm / 25.4) * 300), 1, 1).data[3];
    // Star is at x 110 mm, y 20 mm, 50 mm wide: its centre is solid.
    return { star: at(135, 45), empty: at(180, 250), corner: at(1, 1) };
  }, png.toString('base64'));
  expect(alpha).toEqual({ star: 255, empty: 0, corner: 0 });
});

test('turned stickers: the panel, the spacing checks and the PDF follow the turn', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('star.svg')]);
  await page.getByTestId('library-item').first().click();
  await page.getByLabel('Keep proportions').uncheck();
  await setField(page, 'sticker-width', 60);
  await setField(page, 'sticker-height', 30);
  await setField(page, 'sticker-x', 50);
  await setField(page, 'sticker-y', 50);
  await page.getByRole('button', { name: 'Add cut lines' }).click();

  await page.getByRole('button', { name: 'Turn right 90°' }).click();
  await expect(page.locator('#sticker-rotation')).toHaveValue('90');
  await page.getByRole('button', { name: 'Turn left 90°' }).click();
  await page.getByRole('button', { name: 'Turn left 90°' }).click();
  await expect(page.locator('#sticker-rotation')).toHaveValue('270');
  await setField(page, 'sticker-rotation', 90);
  await expect(page.locator('#sticker-rotation')).toHaveValue('90');

  // Turned 90°, the 60 × 30 sticker stands 30 wide and 60 tall, around the same centre (80, 65).
  const report = await inspectPdf(readFileSync(await exportPdf(page, 'turned.pdf')));
  const art = report.placements[0];
  expect([art.widthMm, art.heightMm].map((v) => Math.round(v * 10) / 10)).toEqual([30, 60]);
  expect(Math.round((art.leftMm + art.widthMm / 2) * 10) / 10).toBe(80);
  expect(Math.round((art.topMm + art.heightMm / 2) * 10) / 10).toBe(65);
  expect(report.cutLine).toBeTruthy();

  // Moved to the top edge, the turned sticker (now 60 tall) pokes into the margin and off the page.
  await setField(page, 'sticker-y', 0);
  await expect(page.getByTestId('sticker-panel')).toContainText('off the page');
});

test('sheet cut: a rounded cut line around the sheet, in the PDF, with a warning for stickers too close to it', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Cut around the whole sheet').check();
  await setField(page, 'sheet-cut-inset', 3);
  // Even an empty page exports the sheet cut on the CutContour layer.
  const report = await inspectPdf(readFileSync(await exportPdf(page, 'sheet-cut.pdf')));
  expect(report.cutLine.colourSpace).toBe('CutContour');
  expect(report.cutLine.segments).toBeGreaterThan(4);

  // A sticker 1 mm from the paper edge crosses the sheet cut (and the margin).
  await page.getByTestId('file-input').setInputFiles([fx('star.svg')]);
  await page.getByTestId('library-item').first().click();
  await setField(page, 'sticker-x', 1);
  await expect(page.getByTestId('sticker-panel')).toContainText('cut line around the sheet');
  // Moved well inside, no warning.
  await setField(page, 'sticker-x', 30);
  await setField(page, 'sticker-y', 30);
  await expect(page.getByTestId('sticker-panel')).not.toContainText('cut line around the sheet');

  // The setting is saved with the sheet and comes back with Undo.
  await page.getByLabel('Cut around the whole sheet').uncheck();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Cut around the whole sheet')).toBeChecked();
});

test('bleed: colour reaches past the cut line in the PDF and the print picture', async ({ page }) => {
  await page.goto('./');
  // A picture with no see-through background: its cut line is a rounded rectangle 2 mm outside it.
  await page.getByTestId('file-input').setInputFiles([fx('opaque.png')]);
  await page.getByTestId('library-item').first().click();
  await setField(page, 'sticker-width', 40);
  await setField(page, 'sticker-x', 50);
  await setField(page, 'sticker-y', 50);
  await page.getByRole('button', { name: 'Add cut lines' }).click();
  const h = Number(await page.locator('#sticker-height').inputValue());

  /** Alpha of the print picture 2.5 mm left of the artwork: between the cut line (2 mm) and 1 mm bleed (3 mm). */
  const alphaOutsideCut = async () => {
    await page.getByRole('button', { name: 'Export PDF' }).click();
    const dialog = page.getByRole('dialog', { name: 'Export PDF' });
    await dialog.getByLabel('Cricut or Silhouette').check();
    await dialog.getByLabel('Cut lines (SVG)').uncheck();
    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download files' }).click()]);
    const b64 = readFileSync(await download.path()).toString('base64');
    return page.evaluate(
      async ([data, y]) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + data;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const px = (mm: number) => Math.round((mm / 25.4) * 300);
        return ctx.getImageData(px(47.5), px(y), 1, 1).data[3];
      },
      [b64, 50 + h / 2] as const,
    );
  };

  expect(await alphaOutsideCut()).toBe(0);
  await setField(page, 'cut-bleed', 1);
  expect(await alphaOutsideCut()).toBe(255);

  // The PDF gets the bleed picture underneath the artwork, on the Stickers layer.
  const report = await inspectPdf(readFileSync(await exportPdf(page, 'bleed.pdf')));
  const images = report.placements.filter((p) => p.kind === 'bitmap');
  expect(images).toHaveLength(2);
  expect(images[0].widthMm).toBeGreaterThan(images[1].widthMm + 5); // bleed is bigger and drawn first
  expect(images.every((p) => p.layer === 'Stickers')).toBe(true);
});

test('several sheets: tabs, a page per sheet in the PDF, kept after reloading', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('heart.png'), fx('star.svg')]);
  await expect(page.getByTestId('library-item')).toHaveCount(2);
  await page.getByTestId('library-item').nth(0).click();
  await page.getByRole('button', { name: 'Add cut lines' }).click();

  await page.getByRole('button', { name: 'Add sheet' }).click();
  await expect(page.getByRole('tab', { name: 'Sheet 2' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('Click a sticker'); // empty sheet
  await page.getByTestId('library-item').nth(1).click();
  await page.getByTestId('library-item').nth(1).click();
  await page.locator('#sticker-x').blur();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('2 stickers selected');

  await page.getByRole('tab', { name: 'Sheet 1' }).click();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('heart.png');

  // PDF: all sheets, one page each — or just this one.
  const all = await inspectPdf(readFileSync(await exportPdf(page, 'sheets-all.pdf')));
  expect(all.pages).toBe(2);
  await page.getByRole('button', { name: 'Export PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export PDF' });
  await dialog.getByLabel('Only Sheet 1').check();
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download PDF' }).click()]);
  expect((await inspectPdf(readFileSync(await download.path()))).pages).toBe(1);

  // Sheets are saved in the browser.
  await expect(page.locator('.app')).toHaveAttribute('data-save-state', 'saved');
  await page.reload();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await page.getByRole('tab', { name: 'Sheet 2' }).click();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('2 stickers selected');

  // Copy, then delete (asks first because the sheet has stickers); Undo brings it back.
  await page.getByRole('button', { name: 'Copy sheet' }).click();
  await expect(page.getByRole('tab')).toHaveCount(3);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete sheet 3' }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('tab')).toHaveCount(3);
});

test('text stickers: add, cut line follows the letters, edit, export and reopen', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Add text…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add text' });
  await expect(dialog.getByRole('button', { name: 'Add to page' })).toBeDisabled();
  await dialog.getByLabel('Text').fill('Hello\nWorld');
  await dialog.getByLabel('Font').selectOption({ label: 'Bold poster (Impact)' });
  await expect(dialog.getByTestId('text-preview').locator('canvas')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add to page' }).click();
  await expect(dialog).toHaveCount(0);

  // It is in the library and placed on the page, selected.
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  const panel = page.getByTestId('sticker-panel');
  await expect(panel).toContainText('Text: “Hello World”');
  const h = Number(await page.locator('#sticker-height').inputValue());

  // A contour cut line traces the letters (no rounded-rectangle fallback).
  await page.getByRole('button', { name: 'Add cut lines' }).click();
  await expect(page.getByTestId('cut-panel')).not.toContainText('rounded rectangle');

  // Edit: new words, same letter height; the old text leaves the library.
  await panel.getByRole('button', { name: 'Edit text…' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit text' });
  await expect(edit.getByLabel('Text')).toHaveValue('Hello\nWorld');
  await edit.getByLabel('Text').fill('Hi');
  await edit.getByRole('button', { name: 'Update text' }).click();
  await expect(panel).toContainText('Text: “Hi”');
  await expect(page.locator('#sticker-height')).toHaveValue(String(h));
  await expect(page.getByTestId('library-item')).toHaveCount(1);

  // Exported as a picture on the Stickers layer, with its cut line.
  const report = await inspectPdf(readFileSync(await exportPdf(page, 'text.pdf')));
  expect(report.placements.filter((p) => p.kind === 'bitmap')).toHaveLength(1);
  expect(report.cutLine.segments).toBeGreaterThan(10);

  // Still editable after reloading.
  await expect(page.locator('.app')).toHaveAttribute('data-save-state', 'saved');
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-save-state', 'reopened');
  await page.keyboard.press('Control+a');
  await panel.getByRole('button', { name: 'Edit text…' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit text' }).getByLabel('Text')).toHaveValue('Hi');
});

test('fill in gaps: a picture above its text gets one cut line instead of a pinched one', async ({ page }) => {
  await page.goto('./');
  // A logo-like picture: a round "globe" above a band of "text", a small gap between them.
  const b64 = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 600;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#555';
    ctx.beginPath();
    ctx.arc(300, 200, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(40, 440, 520, 120);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (const x of bytes) s += String.fromCharCode(x);
    return btoa(s);
  });
  await page.getByTestId('file-input').setInputFiles([{ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') }]);
  await page.getByTestId('library-item').first().click();
  await setField(page, 'sticker-width', 60); // gap between globe and text ≈ 5 mm
  await page.getByRole('button', { name: 'Add cut lines' }).click();

  const cutPaths = async () => {
    await page.getByRole('button', { name: 'Export PDF' }).click();
    const dialog = page.getByRole('dialog', { name: 'Export PDF' });
    await dialog.getByLabel('Cricut or Silhouette').check();
    await dialog.getByLabel('Print picture (PNG)').uncheck();
    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download files' }).click()]);
    // One path per sticker; each closed outline in it ends with Z.
    return (readFileSync(await download.path(), 'utf8').match(/ Z/g) ?? []).length;
  };

  expect(await cutPaths()).toBe(2); // globe and text cut separately (2 mm each side of a 5 mm gap)
  await setField(page, 'cut-fill-gaps', 4);
  expect(await cutPaths()).toBe(1); // one outline bridging the gap
  await expect(page.locator('#cut-distance')).toHaveValue('2'); // border distance unchanged
});

test('round corners: the cut line becomes a smooth curve', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles(fx('heart.png'));
  await page.getByTestId('library-item').first().click();
  await page.getByRole('button', { name: 'Add cut lines' }).click();

  const cutPoints = async () => {
    await page.getByRole('button', { name: 'Export PDF' }).click();
    const dialog = page.getByRole('dialog', { name: 'Export PDF' });
    await dialog.getByLabel('Cricut or Silhouette').check();
    await dialog.getByLabel('Print picture (PNG)').uncheck();
    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download files' }).click()]);
    const d = readFileSync(await download.path(), 'utf8').match(/ d="([^"]+)"/)![1];
    return (d.match(/[ML]/g) ?? []).length;
  };

  const plain = await cutPoints();
  await expect(page.locator('#cut-round-corners')).toHaveCount(0);
  await page.getByLabel('Round corners').check();
  await expect(page.locator('#cut-round-corners')).toHaveValue('3');
  const rounded = await cutPoints();
  expect(rounded).toBeGreaterThan(plain * 3); // drawn as a fine curve, not a few straight segments
  await page.getByLabel('Round corners').uncheck();
  expect(await cutPoints()).toBe(plain);
});

test('cutting marks: their own layer, in the chosen colour, on screen and in the PDF', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('heart.png')]);
  await page.getByTestId('library-item').first().click();
  await setField(page, 'sticker-width', 40);
  await page.getByRole('button', { name: 'Add cut lines' }).click();
  await page.getByRole('button', { name: 'Fill page with copies' }).click();

  const layers = page.getByTestId('layers-panel');
  await expect(layers.getByLabel('Show Cutting Marks')).toHaveCount(0);
  await layers.getByLabel('Add cutting marks').check();
  await expect(layers.getByLabel('Show Cutting Marks')).toBeChecked();
  await layers.getByLabel('Cutting mark colour code').fill('#cc0000');
  await layers.getByLabel('Cutting mark colour code').press('Enter');
  await expect(page.locator('#crop-mark-length')).toHaveValue('5');
  await page.locator('main, .canvas-wrap, body').first().screenshot({ path: 'test-results/cutting-marks.png' });

  // Export dialog offers the marks; the PDF gets a "Cutting Marks" layer drawn in red.
  await page.getByRole('button', { name: 'Export PDF' }).click();
  await expect(page.getByRole('dialog', { name: 'Export PDF' }).getByLabel('Cutting marks')).toBeChecked();
  await page.getByRole('button', { name: 'Cancel' }).click();
  const file = await exportPdf(page, 'cutting-marks.pdf');
  const report = await inspectPdf(readFileSync(file));
  expect(report.layers).toEqual(expect.arrayContaining(['Stickers', 'Cutting Marks', 'Cut Lines']));
  const { PDFDocument, PDFRawStream, decodePDFRawStream } = await import('pdf-lib');
  const pdf = await PDFDocument.load(readFileSync(file));
  const contents = pdf
    .getPage(0)
    .node.Contents();
  const streams = contents && 'asArray' in contents ? contents.asArray() : [contents];
  const text = streams
    .map((ref) => pdf.context.lookup(ref!))
    .map((st) => (st instanceof PDFRawStream ? new TextDecoder().decode(decodePDFRawStream(st).decode()) : String(st)))
    .join('\n');
  expect(text).toMatch(/\/OC \/OCCropMarks BDC\s*q\s*0\.8 0 0 RG/);

  // Switching it off removes the layer from the PDF.
  await layers.getByLabel('Add cutting marks').uncheck();
  const off = await inspectPdf(readFileSync(await exportPdf(page, 'no-marks.pdf')));
  expect(off.layers).not.toContain('Cutting Marks');
});

test('export: each layer on its own page of one PDF', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('heart.png')]);
  await page.getByTestId('library-item').first().click();
  await page.getByRole('button', { name: 'Add cut lines' }).click();
  await page.getByRole('button', { name: 'Add sheet' }).click();
  await page.getByTestId('library-item').first().click();
  await page.getByRole('button', { name: 'Add cut lines' }).click();

  await page.getByRole('button', { name: 'Export PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export PDF' });
  await expect(dialog.getByTestId('separate-pages-hint')).toHaveCount(0);
  await dialog.getByLabel('Each layer on its own page').check();
  await expect(dialog.getByTestId('separate-pages-hint')).toContainText('One PDF with 4 pages: for each sheet, stickers, then cut lines');
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download PDF' }).click()]);
  const report = await inspectPdf(readFileSync(await download.path()));
  expect(report.pages).toBe(4);
  expect(report.layers).toEqual(expect.arrayContaining(['Stickers', 'Cut Lines']));
});
