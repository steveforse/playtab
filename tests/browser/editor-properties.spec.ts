import { openFile } from './support/file';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { commandDisabled } from './support/ribbon';

test('UX-03 the Properties panel follows the selection and edits the note it shows', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/techniques.musicxml');
  const notation = page.getByTestId('notation');
  const zero = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(zero).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await expect(panel.locator('.properties-kind').first()).toHaveText('Score');
  await expect(panel).toContainText('Select a note or empty string position to begin editing.');

  const box = (await zero.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(panel.locator('.properties-kind').first()).toHaveText('Note');
  // Pitch, rhythm and applied connections live in the note hover card.
  const hoverCard = page.getByRole('tooltip');
  await expect(hoverCard).toContainText('C3');
  await expect(hoverCard.locator('.tab-note-hover-duration')).toContainText('1/4');
  await expect(hoverCard).toContainText('Hammer-on');
  await expect(panel.locator('.properties-where')).toHaveCount(0);
  await expect(panel.locator('.properties-duration, .properties-chip')).toHaveCount(0);
  await expect(panel.getByLabel('Selection measure')).toHaveValue('1');
  await expect(panel.getByLabel('Selection beat')).toHaveValue('1');
  const fretField = panel.getByLabel('Fret', { exact: true });
  const typing = page.getByLabel('Editor status').locator('.editor-status-buffer');
  await expect(fretField).toHaveValue('0');
  await expect(panel.getByRole('button', { name: 'Lower fret' })).toBeDisabled();

  await panel.getByRole('button', { name: 'Raise fret' }).click();
  await expect(notation.locator('svg text').filter({ hasText: /^1$/ })).toHaveCount(1);
  await expect(fretField).toHaveValue('1');
  await expect(panel.getByRole('button', { name: 'Lower fret' })).toBeEnabled();

  await notation.focus();
  await page.keyboard.press('2');
  await expect(fretField).toHaveValue('2');
  await expect(typing).toHaveText('Fret 2 — type another digit for a two-digit fret');
  await expect(notation.locator('svg text').filter({ hasText: /^2$/ }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(typing).toHaveCount(0);
  await expect(fretField).toHaveValue('2');

  await page.keyboard.press('Shift+ArrowRight');
  await expect(panel.locator('.properties-range .properties-kind')).toHaveText('Range');
  await expect(panel.locator('.properties-range')).toContainText('M1 B1 – M1 B2 selected');
  expect(await commandDisabled(page, 'Copy passage')).toBe(true);
  expect(await commandDisabled(page, 'Clear to rests…')).toBe(false);
});

test('UX-02 ribbon menus run the shared commands and keep one row at 1080 px', async ({ page }) => {
  await page.setViewportSize({ width: 1080, height: 800 });
  await page.goto('/');
  const zeros = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ });
  await expect(zeros.first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const toolbar = page.getByRole('toolbar', { name: 'Editing toolbar' });
  const heights = await toolbar.locator('button').evaluateAll(nodes => new Set(nodes.map(node => Math.round(node.getBoundingClientRect().top))).size);
  expect(heights).toBe(1);
  const box = (await zeros.first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await toolbar.getByRole('button', { name: 'Measure' }).click();
  await page.getByRole('menu', { name: 'Measure' }).getByRole('menuitem', { name: /Insert measure after/ }).click();
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('M2 B1 S3 · whole rest');
  await expect(page.getByRole('combobox', { name: 'Selection measure' }).locator('option')).toHaveCount(5);
  await toolbar.getByRole('button', { name: 'Text' }).click();
  await page.getByRole('menu', { name: 'Text' }).getByRole('menuitem', { name: /Section label/ }).click();
  await expect(page.getByRole('dialog', { name: /Section/ })).toBeVisible();
});
