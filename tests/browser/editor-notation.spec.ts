import { expect, test, type Page } from '@playwright/test';
import { enterEditMode } from './support/edit';

// Standard notation while editing (docs/design/notation-editing.md): the notehead
// and its fret number are one note.
const NOTEHEAD = /^$/;

async function showNotation(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await page.locator('.edit-notation').click();
  await expect(page.getByTestId('notation').locator('svg text').filter({ hasText: NOTEHEAD }).first()).toBeVisible({ timeout: 20000 });
}

async function clickNotehead(page: Page, index: number) {
  const box = await page.getByTestId('notation').locator('svg text').filter({ hasText: NOTEHEAD }).nth(index).boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

test('shows standard notation while editing and selects a note from its notehead', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);

  const notation = page.getByTestId('notation');
  const toggle = page.locator('.edit-notation');
  await expect(toggle).toBeEnabled();
  await expect(notation.locator('svg text').filter({ hasText: NOTEHEAD })).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const heads = notation.locator('svg text').filter({ hasText: NOTEHEAD });
  await expect(heads.first()).toBeVisible({ timeout: 20000 });

  // The third notehead of the first measure is the third beat's note.
  await clickNotehead(page, 2);
  const status = page.getByRole('status', { name: 'Editor status' });
  await expect(status).toContainText('M1 B3');
  // Both the notehead and the fret number are outlined.
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);

  // Another notehead moves the selection; the notation shows through it.
  await clickNotehead(page, 4);
  await expect(status).toContainText('M1 B5');
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);
  await toggle.click();
  await expect(heads).toHaveCount(0);
});

test('marks a note with an articulation from the Notation menu and takes it off again', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  await clickNotehead(page, 2);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('M1 B3');

  const toolbar = page.getByRole('toolbar', { name: 'Editing toolbar' });
  const staccato = /^[]$/;
  const openGroup = async (group: string) => {
    await toolbar.getByRole('button', { name: 'Notation', exact: true }).click();
    await page.getByRole('menu', { name: 'Notation' }).getByRole('menuitem', { name: group }).click();
  };
  const choose = async (group: string, name: string) => {
    await openGroup(group);
    await page.getByRole('menu', { name: group }).getByRole('menuitem', { name }).click();
  };
  await expect(notation.locator('svg text').filter({ hasText: staccato })).toHaveCount(0);
  await choose('Articulation', 'Staccato');
  await expect(page.getByText('Staccato added.')).toBeVisible();
  await expect(notation.locator('svg text').filter({ hasText: staccato })).toHaveCount(1);

  // The menu shows it is on, and choosing it again takes it off.
  await openGroup('Articulation');
  await expect(page.getByRole('menu', { name: 'Articulation' }).locator('.context-menu-item-pressed')).toHaveText(/Staccato/);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // The ribbon takes a press just after a menu closed for the one that closed it.
  await page.waitForTimeout(400);
  await choose('Articulation', 'Staccato');
  await expect(page.getByText('Staccato removed.')).toBeVisible();
  await expect(notation.locator('svg text').filter({ hasText: staccato })).toHaveCount(0);

  // A mark is one undo step.
  await choose('Ornament', 'Trill');
  await expect(page.getByText('Trill added.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeEnabled();
});
