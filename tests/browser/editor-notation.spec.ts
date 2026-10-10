import { expect, test } from '@playwright/test';
import { enterEditMode } from './support/edit';

// Standard notation while editing (docs/design/notation-editing.md): the notehead
// and its fret number are one note.
const NOTEHEAD = /^$/;

test('shows standard notation while editing and selects a note from its notehead', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);

  const notation = page.getByTestId('notation');
  const toggle = page.getByRole('button', { name: 'Notation', exact: true });
  await expect(toggle).toBeEnabled();
  await expect(notation.locator('svg text').filter({ hasText: NOTEHEAD })).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const heads = notation.locator('svg text').filter({ hasText: NOTEHEAD });
  await expect(heads.first()).toBeVisible({ timeout: 20000 });

  // The third notehead of the first measure is the third beat's note.
  const box = await heads.nth(2).boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  const status = page.getByRole('status', { name: 'Editor status' });
  await expect(status).toContainText('M1 B3');
  // Both the notehead and the fret number are outlined.
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);

  // Another notehead moves the selection; the notation shows through it.
  const next = await heads.nth(4).boundingBox();
  await page.mouse.click(next!.x + next!.width / 2, next!.y + next!.height / 2);
  await expect(status).toContainText('M1 B5');
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);
  await toggle.click();
  await expect(heads).toHaveCount(0);
});
