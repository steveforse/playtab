import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { enterEditMode } from './support/edit';
import { editFret, editorStatus, positionText } from './support/navigate';

// BW-02: a score with no banjo edits its guitar part on six strings.
test('edits a guitar part on its six strings', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-guitar-mandolin.musicxml');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg').first()).toBeVisible({ timeout: 45000 });
  await expect(page.locator('#read-only-reason')).toHaveCount(0);
  await enterEditMode(page);

  // The guitar's low G (string 6, fret 3).
  await notation.locator('svg text').filter({ hasText: /^3$/ }).first().click();
  const status = editorStatus(page);
  await expect(status).toContainText(`Guitar: ${positionText(1, 1, 6)} · Fret 3`);
  // Six strings: up to string 1 and back down to string 6, which then stops.
  await notation.focus();
  for (let press = 0; press < 5; press++) await notation.press('ArrowUp');
  await expect(status).toContainText(positionText(1, 1, 1));
  for (let press = 0; press < 5; press++) await notation.press('ArrowDown');
  await expect(status).toContainText(positionText(1, 1, 6));
  await notation.press('ArrowDown');
  await expect(status).toContainText(positionText(1, 1, 6));
  await notation.press('ArrowUp');
  await expect(status).toContainText(positionText(1, 1, 5));
  await editFret(page, 2);
  await expect(status).toContainText('Fret 2');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(notation.locator('svg text').filter({ hasText: /^2$/ })).toHaveCount(2);
});
