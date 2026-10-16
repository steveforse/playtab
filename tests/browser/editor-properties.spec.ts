import { openFile } from './support/file';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { commandDisabled } from './support/ribbon';

test('UX-03 note details live in the hover card and fret editing lives in the score menu', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/techniques.musicxml');
  const notation = page.getByTestId('notation');
  const zero = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(zero).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const tools = page.getByRole('complementary', { name: 'Editing tools' });
  await expect(tools).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Properties' })).toHaveCount(0);

  const box = (await zero.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const hoverCard = page.getByRole('tooltip');
  await expect(hoverCard).toContainText('C3');
  await expect(hoverCard.locator('.tab-note-hover-duration')).toContainText('1/4');
  await expect(hoverCard).toContainText('Hammer-on');

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Score actions' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Edit fret…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit fret' });
  const fret = dialog.getByLabel('Fret');
  await expect(fret).toHaveValue('0');
  await fret.fill('1');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(notation.locator('svg text').filter({ hasText: /^1$/ })).toHaveCount(1);

  const typing = page.getByLabel('Editor status').locator('.editor-status-buffer');
  await notation.focus();
  await page.keyboard.press('2');
  await expect(typing).toHaveText('Fret 2 — type another digit for a two-digit fret');
  await expect(notation.locator('svg text').filter({ hasText: /^2$/ }).first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(typing).toHaveCount(0);
  await expect(page.getByLabel('Editor status')).toContainText('Fret 2');

  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByLabel('Editor status')).toContainText('M1 B1 – M1 B2 selected');
  expect(await commandDisabled(page, 'Copy passage')).toBe(true);
  expect(await commandDisabled(page, 'Clear to rests…')).toBe(false);
});
