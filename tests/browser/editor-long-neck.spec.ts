import { expect, test } from '@playwright/test';
import { enterEditMode } from './support/edit';
import { openFile } from './support/file';
import { runCommand } from './support/ribbon';

// A long-neck banjo is three frets longer: its 5th string starts at fret 8.
test('a new long-neck score starts its 5th string at fret 8, in settings and on the fingerboard', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'New score…');
  const dialog = page.getByRole('dialog', { name: 'New score' });
  await dialog.getByLabel('New score title').fill('Long neck tune');
  await expect(dialog.getByLabel('New score 5th string start')).toHaveValue('5');
  await dialog.getByLabel('New score tuning preset').selectOption('Long neck (E)');
  await expect(dialog.getByLabel('New score 5th string start')).toHaveValue('8');
  await expect(dialog.getByLabel('New score string 5 note')).toHaveValue('64');
  await dialog.getByRole('button', { name: 'Create score' }).click();

  await runCommand(page, 'Fingerboard');
  const board = page.getByRole('group', { name: 'Fingerboard' });
  await expect(board.getByRole('button', { name: 'String 5, fret 0' })).toBeVisible();
  for (const fret of [1, 5, 8]) await expect(board.getByRole('button', { name: `String 5, fret ${fret}`, exact: true })).toHaveCount(0);
  await expect(board.getByRole('button', { name: 'String 5, fret 9', exact: true })).toBeVisible();
  // The other strings still run from fret 1.
  await expect(board.getByRole('button', { name: 'String 1, fret 1', exact: true })).toBeVisible();

  // Fret 10 is 2 semitones above the open 5th string (E4): F♯4.
  await board.getByRole('button', { name: 'String 5, fret 10', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('S5 · fret 10 · F♯4');

  await runCommand(page, 'Score settings…');
  const settings = page.getByRole('dialog', { name: 'Score settings' });
  await expect(settings.getByLabel('5th string start')).toHaveValue('8');
  await expect(settings.getByLabel('Tuning preset')).toHaveValue('Long neck (E)');
});

test('moving a standard score to a long neck in Score settings moves its 5th-string start', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('notation').locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await runCommand(page, 'Score settings…');
  const settings = page.getByRole('dialog', { name: 'Score settings' });
  await expect(settings.getByLabel('5th string start')).toHaveValue('5');
  await settings.getByLabel('5th string start').selectOption('8');
  await settings.getByRole('button', { name: 'Apply settings' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Score settings applied.' })).toBeVisible();

  await runCommand(page, 'Fingerboard');
  const board = page.getByRole('group', { name: 'Fingerboard' });
  await expect(board.getByRole('button', { name: 'String 5, fret 8', exact: true })).toHaveCount(0);
  await expect(board.getByRole('button', { name: 'String 5, fret 9', exact: true })).toBeVisible();
});
