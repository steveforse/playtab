import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { editFret, editorStatus, positionText } from './support/navigate';
import { closePartsMixer, editedPartRow, openPartsMixer } from './support/parts-session';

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
  const parts = await openPartsMixer(page);
  await expect(parts.getByRole('listitem')).toHaveCount(2);
  await expect(editedPartRow(parts)).toContainText('Guitar');
  await closePartsMixer(page);
  const notation = page.getByTestId('notation');
  await notation.focus();
  // Six strings: up to string 1 and down to string 6, which then stops.
  const status = editorStatus(page);
  for (let press = 0; press < 5; press++) await notation.press('ArrowUp');
  await expect(status).toContainText(`Guitar: ${positionText(1, 1, 1)}`);
  for (let press = 0; press < 5; press++) await notation.press('ArrowDown');
  await expect(status).toContainText(`Guitar: ${positionText(1, 1, 6)}`);
  await notation.press('ArrowDown');
  await expect(status).toContainText(`Guitar: ${positionText(1, 1, 6)}`);
  await notation.press('ArrowUp');
  await expect(status).toContainText(`Guitar: ${positionText(1, 1, 5)}`);
  await notation.press('ArrowDown');
  await editFret(page, 3);
  await expect(status).toContainText(`Guitar: ${positionText(1, 1, 6)} · Fret 3`);
});
