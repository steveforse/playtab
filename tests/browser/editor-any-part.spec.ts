import { openFile } from './support/file';
import { test, expect } from '@playwright/test';
import { enterEditMode } from './support/edit';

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
  const inspector = page.getByLabel('Selection inspector');
  await expect(inspector).toContainText('String 6');
  await expect(inspector.getByLabel('Selection string').locator('option')).toHaveText(['—', '1', '2', '3', '4', '5', '6']);
  await notation.focus();
  await notation.press('ArrowDown');
  await expect(inspector).toContainText('String 6');
  await notation.press('ArrowUp');
  await expect(inspector).toContainText('String 5');
  await page.getByLabel('Fret', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(inspector).toContainText('Fret 2');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(notation.locator('svg text').filter({ hasText: /^2$/ })).toHaveCount(2);
});
