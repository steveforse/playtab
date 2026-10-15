import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { applyFret } from './support/tools';

// BW-08: a new score for a band, editing its first instrument.
test('starts a new score with a guitar to edit and a bass beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'New score…');
  const dialog = page.getByRole('dialog', { name: 'New score' });
  await dialog.getByLabel('New score title').fill('Band practice');
  await dialog.getByLabel('New score instrument').selectOption('guitar');
  await dialog.getByRole('group', { name: 'Other parts' }).getByLabel('Upright bass').check();
  await dialog.getByRole('button', { name: 'Create score' }).click();
  const partTabs = page.getByRole('group', { name: 'Edit a part' });
  await expect(partTabs.getByRole('button', { name: 'Edit Guitar' })).toHaveAttribute('aria-pressed', 'true');
  await expect(partTabs.getByRole('button')).toHaveCount(2);
  await expect(page.getByLabel('Selection inspector').getByLabel('Selection string').locator('option')).toHaveText(['—', '1', '2', '3', '4', '5', '6']);
  await page.getByLabel('Fret', { exact: true }).fill('3');
  await applyFret(page);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Guitar: M1 B1 S1 · fret 3');
});
