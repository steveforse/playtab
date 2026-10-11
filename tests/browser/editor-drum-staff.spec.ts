import { openFile } from './support/file';
import { test, expect } from '@playwright/test';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';

// Drum staff, step 2 (docs/design/drum-notation.md): a drum part's hits are also drawn on a
// percussion staff while Notation is on, and the tab stays the staff that is edited.
test('draws a drum part on a percussion staff under its tab while Notation is on', async ({ page }) => {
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
  await expect(page.locator('.edit-parts [aria-current="true"]')).toContainText('Drums');

  const notation = page.getByTestId('notation');
  await notation.focus();
  await notation.press('ArrowRight');
  await notation.press('ArrowDown');
  const inspector = page.getByLabel('Selection inspector');
  await inspector.getByLabel('Drum').selectOption({ label: 'Acoustic Snare' });
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Acoustic Snare');

  const before = await notation.locator('svg').first().evaluate(svg => svg.getBoundingClientRect().height);
  await page.locator('.edit-notation').click();
  await expect(page.locator('.edit-notation')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => notation.locator('svg').first().evaluate(svg => svg.getBoundingClientRect().height)).toBeGreaterThan(before * 1.5);
  // Turning it off takes the staff away again; the tab is untouched throughout.
  await page.locator('.edit-notation').click();
  await expect.poll(async () => notation.locator('svg').first().evaluate(svg => svg.getBoundingClientRect().height)).toBeLessThan(before * 1.2);
});
