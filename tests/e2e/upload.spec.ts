import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const fx = (n: string) => path.join(import.meta.dirname, '..', 'fixtures', n);

test('uploads PNG, SVG and a multi-page PDF; rejects unsupported files', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByLabel('Page size')).toHaveValue('A4');
  await page.getByTestId('file-input').setInputFiles([fx('heart.png'), fx('star.svg'), fx('shapes.pdf'), fx('notes.txt')]);
  await expect(page.getByRole('dialog', { name: 'Choose PDF pages' })).toBeVisible();
  await page.getByLabel('Page 2').check();
  await page.getByRole('button', { name: 'Add 2 pages' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(4);
  await expect(page.getByRole('alert')).toContainText('isn\'t a supported file');
});

test('sanitizes SVG files', async ({ page }) => {
  test.skip(!!process.env.PW_BASE_URL, 'imports source modules, which only the dev server serves');
  await page.goto('./');
  const result = await page.evaluate(async () => {
    const mod = await import('/src/lib/svg.ts' as string);
    const src = await (await fetch('/tests/fixtures/evil.svg')).text();
    return mod.sanitizeSvg(src).text as string;
  });
  expect(result).not.toMatch(/<script/i);
  expect(result).not.toMatch(/onload|onclick/i);
  expect(result).not.toMatch(/foreignObject/i);
  expect(result).not.toContain('https://example.com');
  expect(result).toContain('<circle');
  expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined();
});

test('drag and drop: files onto the upload area, artwork onto the page', async ({ page }) => {
  await page.goto('./');
  // Drop two files at once on the upload area.
  const files = ['heart.png', 'star.svg'].map((n) => ({ n, b64: readFileSync(fx(n)).toString('base64') }));
  const dt = await page.evaluateHandle((list) => {
    const d = new DataTransfer();
    for (const { n, b64 } of list) {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      d.items.add(new File([bytes], n));
    }
    return d;
  }, files);
  await page.locator('.dropzone').dispatchEvent('drop', { dataTransfer: dt });
  await expect(page.getByTestId('library-item')).toHaveCount(2);

  // Drag the star from the library onto the page; place the same upload twice.
  await page.getByTestId('library-item').nth(1).dragTo(page.getByTestId('canvas'), { targetPosition: { x: 300, y: 250 } });
  await expect(page.getByTestId('sticker-panel')).toContainText('star.svg');
  await page.getByTestId('library-item').nth(1).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('3 stickers selected');

  // Undo the duplicate, then redo it.
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('2 stickers selected');
  await page.keyboard.press('Control+Shift+z');
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('3 stickers selected');
});

test('custom page size is validated and page changes keep stickers', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('star.svg')]);
  await page.getByTestId('library-item').first().click();
  await page.locator('#sticker-x').fill('150');
  await page.locator('#sticker-x').press('Enter');
  await page.getByLabel('Page size').selectOption('custom');
  await page.getByLabel('Custom unit').selectOption('in');
  await page.getByLabel('Custom width').fill('0.1');
  await page.getByLabel('Custom width').press('Enter');
  await expect(page.getByRole('alert')).toContainText('at least');
  await page.getByLabel('Custom width').fill('4');
  await page.getByLabel('Custom height').fill('6');
  await page.getByLabel('Custom height').press('Enter');
  await expect(page.getByRole('alert')).toHaveCount(0);
  // 4×6 in is ~101.6 mm wide, so the sticker at 150 mm is now off the page — but still there.
  await expect(page.getByTestId('sticker-panel')).toContainText('off the page');
  await expect(page.locator('#sticker-x')).toHaveValue('150');
});

test('rulers are shown and re-space their numbers when zooming', async ({ page }) => {
  await page.goto('./');
  const top = page.getByTestId('ruler-top');
  await expect(top).toBeVisible();
  await expect(page.getByTestId('ruler-left')).toBeVisible();
  const before = Number(await top.getAttribute('data-label-step'));
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  const after = Number(await top.getAttribute('data-label-step'));
  expect(after).toBeLessThan(before); // zoomed in → numbers closer together in mm
});

test('remove background: keeps inner white, adds a cleaned copy, cut line follows the shape, undoable', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('whitebg.png')]);
  await page.getByTestId('library-item').first().click();

  // Before: no transparency, so a contour cut line falls back to a rounded rectangle with a note.
  await page.getByRole('button', { name: 'Add cut lines' }).click();
  await expect(page.getByTestId('cut-panel')).toContainText('no see-through background');

  await page.getByRole('button', { name: 'Remove background…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove background' });
  await expect(dialog.getByTestId('bg-color')).toHaveText('#ffffff'); // detected from the border
  await dialog.getByRole('button', { name: 'Remove background' }).click();
  await expect(dialog).toHaveCount(0);

  // Original stays in the library; the sticker now uses the cleaned copy.
  await expect(page.getByTestId('library-item')).toHaveCount(2);
  await expect(page.getByTestId('sticker-panel')).toContainText('whitebg (no background).png');
  // The cut line can now follow the artwork: the fallback note is gone.
  await expect(page.getByTestId('cut-panel')).not.toContainText('no see-through background');

  // The pixels: outside is clear, the white dot in the middle is kept.
  const px = await page.evaluate(async () => {
    const img = [...document.querySelectorAll<HTMLImageElement>('[data-testid=library-item] img')][1];
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const a = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
    return { size: [img.naturalWidth, img.naturalHeight], corner: a(5, 5), ring: a(300, 150), centre: a(300, 300) };
  });
  expect(px).toEqual({ size: [600, 600], corner: 0, ring: 255, centre: 255 });

  // Undo switches back to the original picture.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('sticker-panel')).toContainText('whitebg.png');
  await expect(page.getByTestId('sticker-panel')).not.toContainText('no background');
});

test('pictures can be removed from Your artwork; stickers using them go too, and Undo brings them back', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('heart.png'), fx('star.svg')]);
  await expect(page.getByTestId('library-item')).toHaveCount(2);

  // An unused picture goes straight away.
  await page.getByRole('button', { name: 'Remove "star.svg" from your artwork' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await expect(page.getByTestId('sticker-panel')).not.toContainText('star.svg');

  // A picture in use asks first. Saying no keeps everything.
  await page.getByTestId('library-item').first().click();
  await page.getByTestId('library-item').first().click();
  let message = '';
  page.once('dialog', (d) => {
    message = d.message();
    d.dismiss();
  });
  await page.getByRole('button', { name: 'Remove "heart.png" from your artwork' }).click();
  expect(message).toContain('used by 2 stickers');
  await expect(page.getByTestId('library-item')).toHaveCount(1);

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Remove "heart.png" from your artwork' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(0);
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('Click a sticker');

  // Undo: the stickers and their picture come back.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('2 stickers selected');
});

async function placeAt(page: import('@playwright/test').Page, w: number, x: number, y: number) {
  await page.getByTestId('library-item').first().click();
  for (const [id, v] of [['sticker-width', w], ['sticker-x', x], ['sticker-y', y]] as const) {
    await page.locator('#' + id).fill(String(v));
    await page.locator('#' + id).press('Enter');
    await expect(page.locator('#' + id)).toHaveValue(String(v));
  }
}

test('fill the page with copies that keep the margin and gap; one Undo removes them', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('star.svg')]);
  await page.getByTestId('library-item').first().click();
  await page.locator('#sticker-width').fill('40');
  await page.locator('#sticker-width').press('Enter');
  await page.getByRole('button', { name: 'Add cut lines' }).click();

  await page.getByRole('button', { name: 'Fill page with copies' }).click();
  const panel = page.getByTestId('sticker-panel');
  await expect(panel).toContainText(/\d+ stickers selected/);
  const count = Number((await panel.locator('p').first().innerText()).split(' ')[0]);
  expect(count).toBeGreaterThanOrEqual(12);
  await expect(panel.locator('.msg.warn')).toHaveCount(0); // no margin or gap warnings

  await page.getByRole('button', { name: 'Undo' }).click();
  await page.keyboard.press('Control+a');
  await expect(panel).not.toContainText('stickers selected');
  await expect(page.locator('#sticker-width')).toHaveValue('40');
});

/** Sticker positions, read from a saved project file. */
async function savedStickers(page: import('@playwright/test').Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save project' }).click()]);
  const project = JSON.parse(readFileSync(await download.path(), 'utf8'));
  return (project.doc.stickers as { x: number; y: number; w: number; h: number }[]).map((s) => ({
    x: Math.round(s.x * 100) / 100,
    y: Math.round(s.y * 100) / 100,
    w: Math.round(s.w * 100) / 100,
  }));
}

test('line up and space evenly', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('star.svg')]);
  await placeAt(page, 20, 10, 200);
  await placeAt(page, 30, 70, 230);
  await placeAt(page, 20, 160, 210);
  await page.locator('#sticker-y').blur();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('3 stickers selected');

  await page.getByRole('button', { name: 'Line up top edges' }).click();
  await page.getByRole('button', { name: 'Space evenly across' }).click();
  // Span 10..180, widths 20+30+20 = 70 → two gaps of 50: the middle one moves to x 80.
  expect(await savedStickers(page)).toEqual([
    { x: 10, y: 200, w: 20 },
    { x: 80, y: 200, w: 30 },
    { x: 160, y: 200, w: 20 },
  ]);

  await page.getByRole('button', { name: 'Line up right edges' }).click();
  expect((await savedStickers(page)).map((s) => s.x + s.w)).toEqual([180, 180, 180]);
});

test('space evenly works row by row on a multi-row sheet, without overlaps', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('star.svg')]);
  // Row 1 (y 20): three stickers, unevenly spaced. Row 2 (y 80): two stickers.
  await placeAt(page, 30, 10, 20);
  await placeAt(page, 30, 50, 20);
  await placeAt(page, 30, 150, 20);
  await placeAt(page, 30, 10, 80);
  await placeAt(page, 30, 100, 80);
  await page.locator('#sticker-y').blur();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('5 stickers selected');

  await page.getByRole('button', { name: 'Space evenly across' }).click();
  // Row 1: span 10..180, widths 90 → gaps of 40, the middle one moves to x 80. Row 2 (two) stays.
  expect(await savedStickers(page)).toEqual([
    { x: 10, y: 20, w: 30 },
    { x: 80, y: 20, w: 30 },
    { x: 150, y: 20, w: 30 },
    { x: 10, y: 80, w: 30 },
    { x: 100, y: 80, w: 30 },
  ]);
  await expect(page.getByText('overlaps another one')).toHaveCount(0);

  // No column has 3 stickers: nothing moves, and a note says why.
  await page.getByRole('button', { name: 'Space evenly down' }).click();
  await expect(page.getByText('Nothing to space: no column has 3 or more')).toBeVisible();
  expect((await savedStickers(page)).map((s) => s.y)).toEqual([20, 20, 20, 80, 80]);
});
