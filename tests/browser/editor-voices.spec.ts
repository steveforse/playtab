import { openFile } from './support/file';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { chooseVoice, properties, selectedVoice } from './support/tools';
import { editFret, selectPosition } from './support/navigate';
import { clearRange, selectString } from './support/notes-edit';
import { runCommand } from './support/ribbon';

test('adds a second voice to a measure, enters a note in it, and removes it again', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/paired-staff.musicxml');
  const notation = page.getByTestId('notation');
  const firstFret = notation.locator('svg text').filter({ hasText: /^\d+$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  const before = await selectedVoice(page);
  await page.getByText('Measure', { exact: true }).last().click();
  await runCommand(page, 'Add second voice');
  await expect(page.getByText(/Measure 1 has a second voice/)).toBeVisible();
  expect(await selectedVoice(page)).not.toBe(before);
  await expect(properties(page)).toContainText(/rest/i);

  await selectString(page, 3);
  const frets = await notation.locator('svg text').filter({ hasText: /^7$/ }).count();
  await editFret(page, 7);
  await expect(notation.locator('svg text').filter({ hasText: /^7$/ })).toHaveCount(frets + 1);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await runCommand(page, 'Select measure');
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Measure 1 selected, all voices');

  await runCommand(page, 'Remove second voice');
  await expect(page.getByRole('alert')).toContainText('Clear the second voice to rests');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  // The undos leave a range; move back to a note so the context menu offers voices.
  await clearRange(page);
  await selectPosition(page, 1, 1);
  await chooseVoice(page, before);
  expect(await selectedVoice(page)).toBe(before);
});
