import { expect, test } from '@playwright/test';

test('changes the feel from a measure on and removes the change', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '＋ Import a tab' }).click();
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-rich.musicxml');
  const firstFret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole('combobox', { name: 'Selection measure' }).selectOption('2');

  await page.getByText('Measure', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Feel…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change feel' });
  await expect(dialog).toContainText('Straight eighths continue here');
  await dialog.getByRole('combobox', { name: 'Feel from this measure' }).selectOption('swing');
  await dialog.getByRole('button', { name: 'Apply feel' }).click();
  await expect(page.getByText('Swung eighths from measure 2.')).toBeVisible();

  await page.getByRole('button', { name: 'Feel…' }).click();
  await expect(dialog).toContainText('changes to swung eighths here');
  await dialog.getByRole('button', { name: 'Remove feel change' }).click();
  await expect(page.getByText(/Feel change removed at measure 2/)).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
