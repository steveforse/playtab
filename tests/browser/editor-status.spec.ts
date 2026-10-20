import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';

test('UI-06 the status bar summarises the selection, fret buffer, range and last result', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const zeros = notation.locator('svg text').filter({ hasText: /^0$/ });
  await expect(zeros.first()).toBeVisible({ timeout: 45000 });
  await expect(page.getByRole('status', { name: 'Editor status' })).toHaveCount(0);
  await enterEditMode(page);
  const bar = page.getByRole('status', { name: 'Editor status' });
  await expect(bar).toContainText('Nothing selected');
  const box = (await zeros.first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(bar.locator('.editor-status-selection')).toHaveText(/^Measure 1 · Beat 1 · String 3 · Fret 0 · [A-G]#?\d · 1\/8$/);
  // The shortcut hints are gone; the keyboard help (?) lists them.
  await expect(bar.locator('.editor-status-keys')).toHaveCount(0);
  await page.keyboard.press('7');
  await expect(bar).toContainText('Fret 7 — type another digit for a two-digit fret');
  await expect(bar.locator('.editor-status-selection')).toContainText('Fret 7');
  await page.keyboard.press('Escape');
  await expect(bar).not.toContainText('another digit');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(bar).toContainText('M1 B1 – M1 B2 selected');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Control+Shift+ArrowRight');
  await page.keyboard.press('Control+c');
  await expect(bar).toContainText('Copied 1 measure (1).');
  await expect(page.locator('p.success')).toHaveCount(0);
});
