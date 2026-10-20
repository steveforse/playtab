import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';
import { closePartsMixer, editedPartRow, openPartsMixer } from './support/parts-session';
import { editFret, editorStatus, positionText } from './support/navigate';

// BW-05: add a part to a banjo score and fill it in.
test('adds a mandolin part to a banjo score, enters a note in it, and undoes both', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/paired-staff.musicxml');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);

  // Parts are added from the Parts dialog.
  await runCommand(page, 'Parts…');
  const partsDialog = page.getByRole('dialog', { name: 'Parts' });
  await partsDialog.getByRole('button', { name: '＋ Add part…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add part' });
  await dialog.getByLabel('Instrument').selectOption('mandolin');
  await expect(dialog.getByLabel('Part name')).toHaveValue('Mandolin');
  await expect(dialog.getByLabel('Tuning preset')).toHaveValue('Mandolin / fiddle (GDAE)');
  await dialog.getByRole('button', { name: 'Add part' }).click();
  await expect(dialog).toBeHidden();
  await partsDialog.getByRole('button', { name: 'Close' }).click();

  // The mandolin is now the edited part, beside the banjo.
  await expect(editedPartRow(await openPartsMixer(page))).toContainText('Mandolin');
  await closePartsMixer(page);
  const status = editorStatus(page);
  await notation.focus();
  await notation.press('ArrowRight');
  await expect(status).toContainText(`Mandolin: ${positionText(1, 1)}`);
  await editFret(page, 2);
  await expect(status).toContainText('Fret 2');
  // Four strings: up to string 1, down to string 4, which then stops.
  await notation.focus();
  for (let press = 0; press < 5; press++) await notation.press('ArrowUp');
  await expect(status).toContainText(positionText(1, 1, 1));
  for (let press = 0; press < 3; press++) await notation.press('ArrowDown');
  await expect(status).toContainText(positionText(1, 1, 4));
  await notation.press('ArrowDown');
  await expect(status).toContainText(positionText(1, 1, 4));
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAttribute('title', /Add Mandolin/);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  const parts = await openPartsMixer(page);
  await expect(parts.getByRole('listitem')).toHaveCount(1);
  await expect(editedPartRow(parts)).toContainText('Banjo');
});
