import { expect, test } from '@playwright/test';
import { openFile } from './support/file';

// Runs of empty measures can be drawn as one measure with a count over it (alphaTab's multi-bar
// rests). It is a reading option: while editing, every measure stays selectable.
test('combines empty measures into one multi-measure rest, and splits them again', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg').first()).toBeVisible({ timeout: 45000 });
  // The banjo's last two measures are empty. Combined, they become one bar whose count (2) is drawn
  // with SMuFL's time-signature digit (E082) over a long rest.
  const count = notation.locator('svg text').filter({ hasText: new RegExp(String.fromCodePoint(0xE082)) });
  await expect(count).toHaveCount(0);
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByLabel('Combine empty measures').check();
  await expect(count.first()).toBeVisible({ timeout: 10000 });
  await page.getByLabel('Combine empty measures').uncheck();
  await expect(count).toHaveCount(0, { timeout: 10000 });
});
