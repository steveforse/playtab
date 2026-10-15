import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';

// BW-09: add a drum part and enter hits by drum name.
test('adds drums, enters a snare hit from the Drum list, and changes a lane', async ({ page }) => {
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
  await expect(page.getByRole('group', { name: 'Edit a part' }).locator('[aria-current="true"]')).toContainText('Drums');

  const notation = page.getByTestId('notation');
  await notation.focus();
  await notation.press('ArrowRight');
  await notation.press('ArrowDown');
  const inspector = page.getByLabel('Selection inspector');
  await expect(inspector).toContainText('Lane 2');
  await inspector.getByLabel('Drum').selectOption({ label: 'Acoustic Snare' });
  const status = page.getByRole('status', { name: 'Editor status' });
  await expect(status).toContainText('Drums: M1 B1 L2 · fret 0 · Acoustic Snare');
  await inspector.getByLabel('Drum').selectOption({ label: 'Electric Snare' });
  await expect(status).toContainText('fret 2 · Electric Snare');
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
