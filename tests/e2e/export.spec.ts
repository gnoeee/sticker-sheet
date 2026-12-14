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
