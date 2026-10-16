import { openFile } from './support/file';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';
import fs from 'node:fs';

test('ED-06 auditions selected beats without displaying a playback range badge', async ({ page }) => {
  const errors: string[] = [];
  let phase = 'load';
  page.on('pageerror', error => errors.push(`${phase}: ${error.stack ?? error.message}`));
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const notes = notation.locator('svg text').filter({ hasText: /^0$/ });
  await expect(notes.first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await expect(page.getByRole('button', { name: 'Play selection' })).toHaveCount(0);
  const first = (await notes.first().boundingBox())!;
  await page.mouse.click(first.x + first.width / 2, first.y + first.height / 2);
  phase = 'play selected beat';
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(/^Playing range:/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Clear playback range' })).toHaveCount(0);
  await expect(notation.locator('.editor-playback-selection')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 5000 });
  const second = (await notes.nth(1).boundingBox())!;
  phase = 'select next';
  await page.mouse.click(second.x + second.width / 2, second.y + second.height / 2);
  await expect(page.getByText(/^Playing range:/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('ED-06 Shift-click selects a passage for audition without a playback range badge', async ({ page }, testInfo) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const notes = notation.locator('svg text').filter({ hasText: /^0$/ });
  await expect(notes.nth(2)).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const first = (await notes.first().boundingBox())!;
  await page.mouse.click(first.x + first.width / 2, first.y + first.height / 2);
  const third = (await notes.nth(2).boundingBox())!;
  await page.keyboard.down('Shift');
  await page.mouse.click(third.x + third.width / 2, third.y + third.height / 2);
  await page.keyboard.up('Shift');
  const selectionInspector = page.getByLabel('Selection inspector');
  await expect(selectionInspector).toHaveText('M1 B1 – M1 B3 selected');
  await expect(notation.locator('.at-selection > *')).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('edit-passage.png') });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.getByText(/^Playing range:/)).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('playback-passage.png') });
  await page.getByRole('button', { name: 'Loop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Loop', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/^Playing range:/)).toHaveCount(0);
});

test('ED-06 sets passage endpoints through keyboard-accessible inspector controls', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const first = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(first).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await runCommand(page, 'Set range start');
  await notation.focus();
  await notation.press('ArrowRight');
  await notation.press('ArrowRight');
  await runCommand(page, 'Set range end');
  const selectionInspector = page.getByLabel('Selection inspector');
  await expect(selectionInspector).toHaveText('M1 B1 – M1 B3 selected');
  await expect(notation.locator('.at-selection > *')).toHaveCount(1);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.getByText(/^Playing range:/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await runCommand(page, 'Clear selection');
  await expect(selectionInspector).not.toContainText('selected');
  await expect(page.getByText(/^Playing range:/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
});

test('ED-06 drags a passage only after crossing the pointer threshold', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const notes = notation.locator('svg text').filter({ hasText: /^0$/ });
  await expect(notes.nth(2)).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const first = (await notes.first().boundingBox())!;
  const third = (await notes.nth(2).boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(first.x + first.width / 2 + 3, first.y + first.height / 2);
  await expect(page.getByLabel('Selection inspector')).not.toContainText('selected');
  await page.mouse.move(third.x + third.width / 2, third.y + third.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByLabel('Selection inspector')).toHaveText('M1 B1 – M1 B3 selected');
});

test('ED-06 stops selection audio on an edit and retains playback settings', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.stack ?? error.message));
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const first = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(first).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole('button', { name: 'Loop', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await notation.focus();
  await notation.press('4');
  await notation.press('Enter');
  await expect(page.getByText('Score updated. Press Play to listen.')).toHaveCount(0);
  await expect(page.getByText(/^Playing range:/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Loop', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('ED-06 auditions a repeated measure once in written order without audio errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.stack ?? error.message));
  const source = fs.readFileSync('tests/fixtures/techniques.musicxml', 'utf8')
    .replace('</attributes>', '</attributes><barline location="left"><repeat direction="forward"/></barline>')
    .replace('</measure>', '<barline location="right"><repeat direction="backward"/></barline></measure>');
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles({ name: 'repeat.musicxml', mimeType: 'application/xml', buffer: Buffer.from(source) });
  const notation = page.getByTestId('notation');
  const first = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(first).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.getByText(/^Playing range:/)).toHaveCount(0);
  expect(errors).toEqual([]);
});
