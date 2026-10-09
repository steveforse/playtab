import { openFile } from './support/file';
import { test, expect } from '@playwright/test';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';

// BW-07: copying a measure of a band score and pasting it with every part.
test('copies a measure of the banjo and guitar and inserts it in both', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await page.getByRole('button', { name: 'Playback settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Playback settings' }).getByRole('region', { name: 'Parts' })).toBeVisible({ timeout: 30000 });
  await enterEditMode(page);
  const column = page.locator('.edit-parts');
  await column.getByLabel('Show Guitar').check({ force: true });
  const notation = page.getByTestId('notation');
  const guitarThrees = notation.locator('svg text').filter({ hasText: /^3$/ });
  await expect(guitarThrees).toHaveCount(4);

  await notation.locator('svg text:not([fill="#969E92"])').filter({ hasText: /^0$/ }).first().click();
  await runCommand(page, 'Select measure');
  await runCommand(page, 'Copy passage');
  await page.getByRole('combobox', { name: 'Selection measure' }).selectOption('2');
  await runCommand(page, 'Paste passage…');
  const dialog = page.getByRole('dialog', { name: 'Paste passage' });
  await expect(dialog.getByLabel('Also paste Guitar')).toBeChecked();
  await dialog.getByRole('button', { name: 'Paste', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(guitarThrees).toHaveCount(8);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(guitarThrees).toHaveCount(4);
});
