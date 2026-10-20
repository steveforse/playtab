import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';
import { selectPosition } from './support/navigate';
import { clearRange } from './support/notes-edit';

// BW-07: copying a measure of a band score and pasting it with every part.
test('copies a measure of the banjo and guitar and inserts it in both', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await expect(page.locator('.edit-parts').getByRole('region', { name: 'Parts' })).toBeVisible({ timeout: 30000 });
  await enterEditMode(page);
  await page.getByRole('button', { name: /Parts & mixer/ }).click();
  const column = page.getByRole('region', { name: 'Parts and mixer' });
  await column.getByLabel('Show Guitar').check({ force: true });
  await page.getByRole('button', { name: 'Close parts and mixer' }).click();
  const notation = page.getByTestId('notation');
  const guitarThrees = notation.locator('svg text').filter({ hasText: /^3$/ });
  await expect(guitarThrees).toHaveCount(4);

  await notation.locator('svg text:not([fill="#969E92"])').filter({ hasText: /^0$/ }).first().click();
  await runCommand(page, 'Select measure');
  await runCommand(page, 'Copy passage');
  await clearRange(page);
  await selectPosition(page, 2, 1);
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
