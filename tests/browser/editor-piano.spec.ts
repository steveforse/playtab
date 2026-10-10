import { expect, test } from '@playwright/test';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';

test('the piano keyboard, toggled from the Score menu, enters a note at the selected beat', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);

  await expect(page.getByRole('group', { name: 'Piano keyboard' })).toHaveCount(0);
  await runCommand(page, 'Piano keyboard');
  const keyboard = page.getByRole('group', { name: 'Piano keyboard' });
  await expect(keyboard).toBeVisible();

  const fret = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await fret.waitFor();
  const box = (await fret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await keyboard.getByRole('button', { name: 'Enter D4', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.save-status')).toContainText('Unsaved changes');

  // Toggling the menu item again hides the keyboard.
  await runCommand(page, 'Piano keyboard');
  await expect(keyboard).toHaveCount(0);
});

test('the fingerboard enters a note at the selected beat and replaces the piano keyboard', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);

  await runCommand(page, 'Piano keyboard');
  await expect(page.getByRole('group', { name: 'Piano keyboard' })).toBeVisible();
  await runCommand(page, 'Fingerboard');
  await expect(page.getByRole('group', { name: 'Piano keyboard' })).toHaveCount(0);
  const board = page.getByRole('group', { name: 'Fingerboard' });
  await expect(board).toBeVisible();

  const fret = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await fret.waitFor();
  const box = (await fret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await board.getByRole('button', { name: 'String 1, fret 2', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.save-status')).toContainText('Unsaved changes');
});
