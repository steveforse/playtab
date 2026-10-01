import { expect, test } from '@playwright/test';
import { enterEditMode } from './support/edit';

test('printing from edit mode prints the score paper only', async ({ page }, testInfo) => {
  await page.goto('/');
  const firstFret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.score-paper')).toBeVisible();
  for (const name of ['Practice', 'Properties']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
  await expect(page.getByRole('status', { name: 'Editor status' })).toBeHidden();
  await expect(page.locator('.editor-note-selection')).toBeHidden();
  const paper = (await page.locator('.score-paper').boundingBox())!;
  expect(paper.y).toBeLessThan(5);
  await page.screenshot({ path: testInfo.outputPath('edit-print.png') });
  await page.screenshot({ path: 'tmp/reading-list/edit-print.png' });
});
