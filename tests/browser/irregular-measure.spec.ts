import { openFile } from './support/file';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';

// An irregular measure: a measure after the first one is shortened to a half note.
// The inserted measure is all rests, so it can be shortened without cutting any notes.
test('shortens a measure after the first one and reports the new length', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-pickup.musicxml');
  const fret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(fret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await fret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole('combobox', { name: 'Selection measure' }).selectOption('2');
  await page.getByText('Measure', { exact: true }).last().click();
  await runCommand(page, 'Insert measure before');
  await expect(page.getByRole('combobox', { name: 'Selection measure' }).locator('option')).toHaveCount(3);

  await page.getByRole('combobox', { name: 'Selection measure' }).selectOption('2');
  await page.getByText('Measure', { exact: true }).last().click();
  await runCommand(page, 'Measure length…');
  const dialog = page.getByRole('dialog', { name: 'Measure length' });
  await expect(dialog.getByRole('heading', { name: 'Measure 2 length' })).toBeVisible();
  await dialog.getByLabel('Numerator').fill('1');
  await dialog.getByLabel('Denominator').selectOption('2');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Measure 2 length changed. Edit and playback selections cleared.')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('refuses a measure length longer than the measure, and says a full measure is already full', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-pickup.musicxml');
  const fret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(fret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await fret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole('combobox', { name: 'Selection measure' }).selectOption('2');
  await page.getByText('Measure', { exact: true }).last().click();
  await runCommand(page, 'Measure length…');
  const dialog = page.getByRole('dialog', { name: 'Measure length' });
  await dialog.getByLabel('Numerator').fill('5');
  await dialog.getByLabel('Denominator').selectOption('4');
  await expect(dialog.getByRole('alert')).toContainText('shorter than the measure’s time signature');
  // Its full time signature would restore a shortened measure; this one is already full.
  await dialog.getByLabel('Numerator').fill('4');
  await expect(dialog.getByRole('alert')).toContainText('already full length');
  await expect(dialog.getByRole('button', { name: 'Apply' })).toBeDisabled();
});
