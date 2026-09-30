import { test, expect } from '@playwright/test';

// BW-07: copying a measure of a band score and pasting it with every part.
test('copies a measure of the banjo and guitar and inserts it in both', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: '＋ Import a tab' }).click();
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await expect(page.getByRole('region', { name: 'Parts' })).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'Edit score' }).click();
  const column = page.locator('.edit-parts');
  await column.getByLabel('Show Guitar').check({ force: true });
  const notation = page.getByTestId('notation');
  const guitarThrees = notation.locator('svg text').filter({ hasText: /^3$/ });
  await expect(guitarThrees).toHaveCount(4);

  await notation.locator('svg text:not([fill="#969E92"])').filter({ hasText: /^0$/ }).first().click();
  await page.locator('summary', { hasText: /^Measure$/ }).click();
  await page.getByRole('button', { name: 'Select measure' }).click();
  await page.locator('summary', { hasText: /^Select passage$/ }).click();
  await page.getByRole('button', { name: 'Copy passage' }).click();
  await page.getByRole('combobox', { name: 'Selection measure' }).selectOption('2');
  await page.getByRole('button', { name: 'Paste passage…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Paste passage' });
  await expect(dialog.getByLabel('Also paste Guitar')).toBeChecked();
  await dialog.getByRole('button', { name: 'Paste', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(guitarThrees).toHaveCount(8);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(guitarThrees).toHaveCount(4);
});
