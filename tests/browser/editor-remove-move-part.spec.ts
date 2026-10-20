import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { enterEditMode } from './support/edit';
import { closePartsMixer, editedPartRow, openPartsMixer } from './support/parts-session';
import { positionText } from './support/navigate';

// BW-06: move a part above the edited one, then remove it; undo restores it.
test('moves the guitar above the banjo, keeps editing working, and removes and restores it', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await expect(page.locator('.edit-parts').getByRole('region', { name: 'Parts' })).toBeVisible({ timeout: 30000 });
  await enterEditMode(page);
  await page.getByRole('button', { name: /Parts & mixer/ }).click();
  const column = page.getByRole('region', { name: 'Parts and mixer' });
  await column.getByLabel('Show Guitar').check({ force: true });
  await column.getByRole('button', { name: 'Rename or change the sound of Guitar' }).click();
  await column.getByRole('button', { name: 'Move Guitar up' }).click();
  await expect(column.getByRole('listitem').first()).toContainText('Guitar');
  await closePartsMixer(page);

  // The banjo, now drawn below the guitar, is still edited by a click on it.
  const notation = page.getByTestId('notation');
  const status = page.getByRole('status', { name: 'Editor status' });
  // Dimmed parts are grey; the banjo's frets are not.
  await notation.locator('svg text:not([fill="#969E92"])').filter({ hasText: /^0$/ }).first().click();
  await expect(status).toContainText(`Banjo: ${positionText(1, 1, 1)}`);
  // A click on the guitar above edits the guitar.
  await notation.locator('svg text').filter({ hasText: /^3$/ }).first().click();
  await expect(status).toContainText(`Guitar: ${positionText(1, 1, 5)} · Fret 3`);

  await page.getByRole('button', { name: /Parts & mixer/ }).click();
  await column.getByRole('button', { name: 'Rename or change the sound of Guitar' }).click();
  await column.getByRole('button', { name: 'Remove Guitar…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove part' });
  await expect(dialog).toContainText('its 8 notes');
  await expect(dialog).toContainText('another part will be edited instead');
  await dialog.getByRole('button', { name: 'Remove part' }).click();
  await expect(page.locator('.edit-parts')).toHaveCount(0);
  await expect(column.getByRole('listitem')).toHaveCount(1);
  await expect(editedPartRow(column)).toContainText('Banjo');
  await expect(status).toContainText('Guitar removed.');

  await closePartsMixer(page);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  const restored = await openPartsMixer(page);
  await expect(restored.getByRole('listitem')).toHaveCount(2);
  await expect(editedPartRow(restored)).toContainText('Guitar');
});
