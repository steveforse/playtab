import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';
import { editFret } from './support/navigate';

// BW-09: add a drum part and enter hits by drum name.
test('adds drums, enters a snare hit on the snare lane, and changes its drum', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await expect(page.locator('.edit-parts').getByRole('region', { name: 'Parts' })).toBeVisible({ timeout: 30000 });
  await enterEditMode(page);
  await runCommand(page, 'Parts…');
  const partsList = page.getByRole('dialog', { name: 'Parts' });
  await partsList.getByRole('button', { name: '＋ Add part…' }).click();
  const add = page.getByRole('dialog', { name: 'Add part' });
  await add.getByLabel('Instrument').selectOption('drums');
  await add.getByRole('button', { name: 'Add part' }).click();
  await partsList.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Drums added. Editing Drums.');

  const notation = page.getByTestId('notation');
  await notation.focus();
  await notation.press('ArrowRight');
  await notation.press('ArrowDown');
  const status = page.getByRole('status', { name: 'Editor status' });
  await expect(status).toContainText('Lane 2');
  // The snare is lane 2 at fret 0; the Edit fret dialog from the score menu sets the hit's fret.
  await editFret(page, 0);
  await expect(status).toContainText('Lane 2 · Fret 0 · Acoustic Snare');
  await editFret(page, 2);
  await expect(status).toContainText('Lane 2 · Fret 2 · Electric Snare');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await runCommand(page, 'Parts…');
  const settings = page.getByRole('dialog', { name: 'Parts' });
  await expect(settings.getByLabel('Lane 1 drum')).toHaveValue('42');
  await expect(settings.getByLabel('Capo')).toHaveCount(0);
  await settings.getByLabel('Lane 1 drum').selectOption({ label: 'Ride Cymbal 1' });
  await settings.getByRole('button', { name: 'Apply settings' }).click();
  // The dialog stays open, saying what changed.
  await expect(settings.getByRole('status')).toContainText('updated');
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(settings).toBeHidden();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
