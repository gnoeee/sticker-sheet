import { expect, test } from '@playwright/test';
import path from 'node:path';

const fx = (n: string) => path.join(import.meta.dirname, '..', 'fixtures', n);

test('the sheet comes back after reloading the page', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('heart.png'), fx('shapes.pdf')]);
  await page.getByLabel('Page 2').check();
  await page.getByRole('button', { name: 'Add 2 pages' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(3);
  await page.getByTestId('library-item').first().click();
  await page.getByRole('button', { name: 'Add cut lines' }).click();
  await page.locator('#page-margin').fill('8');
  await page.locator('#page-margin').press('Enter');
  await expect(page.getByTestId('save-status')).toHaveText('Saved in this browser');

  await page.reload();
  await expect(page.getByTestId('save-status')).toHaveText('Your last sheet was reopened');
  await expect(page.getByTestId('library-item')).toHaveCount(3);
  await expect(page.locator('#page-margin')).toHaveValue('8');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  // The sticker and its cut line are back: select it and check the panel.
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('heart.png');
  await expect(page.getByRole('button', { name: 'Update cut lines' })).toBeVisible();
});

test('save a project file, start over, and open it again', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('star.svg')]);
  await page.getByTestId('library-item').first().click();
  await page.getByLabel('Page size').selectOption('A5');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save project' }).click()]);
  expect(download.suggestedFilename()).toBe('sticker-sheet.stickersheet');
  const saved = await download.path();

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'New' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(0);
  await expect(page.getByLabel('Page size')).toHaveValue('A4');

  await page.getByTestId('project-input').setInputFiles(saved);
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await expect(page.getByLabel('Page size')).toHaveValue('A5');
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('sticker-panel')).toContainText('star.svg');

  // A file that isn't a project gets a plain message.
  await page.getByTestId('project-input').setInputFiles(fx('notes.txt'));
  await expect(page.getByRole('alert')).toContainText("isn't a sticker sheet project");
});

test('an opened project is what comes back after reloading', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles([fx('star.svg')]);
  await page.getByTestId('library-item').first().click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save project' }).click()]);
  const saved = await download.path();
  // Change the sheet, then open the saved file and reload.
  await page.getByTestId('file-input').setInputFiles([fx('heart.png')]);
  await expect(page.getByTestId('library-item')).toHaveCount(2);
  await expect(page.getByTestId('save-status')).toHaveText('Saved in this browser');
  await page.getByTestId('project-input').setInputFiles(saved);
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await expect(page.getByTestId('save-status')).toContainText('Opened');
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.getByTestId('save-status')).toHaveText('Your last sheet was reopened');
  await expect(page.getByTestId('library-item')).toHaveCount(1);
});
