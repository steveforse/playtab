import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';
import { applyFret } from './support/tools';

// BW-05: add a part to a banjo score and fill it in.
test('adds a mandolin part to a banjo score, enters a note in it, and undoes both', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/paired-staff.musicxml');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const partTabs = page.getByRole('group', { name: 'Edit a part' });
  await expect(partTabs).toBeVisible();

  // Parts are added from the Parts dialog.
  await runCommand(page, 'Parts…');
  const parts = page.getByRole('dialog', { name: 'Parts' });
  await parts.getByRole('button', { name: '＋ Add part…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add part' });
  await dialog.getByLabel('Instrument').selectOption('mandolin');
  await expect(dialog.getByLabel('Part name')).toHaveValue('Mandolin');
  await expect(dialog.getByLabel('Tuning preset')).toHaveValue('Mandolin / fiddle (GDAE)');
  await dialog.getByRole('button', { name: 'Add part' }).click();
  await expect(dialog).toBeHidden();
  await parts.getByRole('button', { name: 'Close' }).click();

  // The mandolin is now the edited part, beside the banjo.
  await expect(partTabs.getByRole('button', { name: 'Edit Mandolin' })).toHaveAttribute('aria-pressed', 'true');
  const status = page.getByRole('status', { name: 'Editor status' });
  await notation.focus();
  await notation.press('ArrowRight');
  await expect(status).toContainText('Mandolin: M1 B1');
  const inspector = page.getByLabel('Selection inspector');
  await expect(inspector.getByLabel('Selection string').locator('option')).toHaveText(['—', '1', '2', '3', '4']);
  await page.getByLabel('Fret', { exact: true }).fill('2');
  await applyFret(page);
  await expect(status).toContainText('fret 2');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAttribute('title', /Add Mandolin/);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(partTabs.getByRole('button', { name: 'Edit Mandolin' })).toHaveCount(0);
});
