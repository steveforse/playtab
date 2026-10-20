import { openFile } from './support/file';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { shownScore } from './support/shown';

test('ED-24 keeps only the newest revision and one player through rapid edits, view changes and song switches', async ({ page, context }) => {
  await context.addInitScript(() => {
    const Original = window.AudioContext;
    const created: AudioContext[] = [];
    (window as unknown as { __audioContexts: AudioContext[] }).__audioContexts = created;
    window.AudioContext = class extends Original {
      constructor(...args: ConstructorParameters<typeof AudioContext>) { super(...args); created.push(this); }
    } as typeof AudioContext;
  });
  const errors: string[] = [];
  // The dev server's hot-reload socket can fail to open on a worktree stack; that is not an app error.
  page.on('pageerror', error => { if (!error.message.includes('WebSocket closed without opened')) errors.push(error.message); });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await shownScore(page).getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-tie.musicxml');
  const notation = shownScore(page).getByTestId('notation');
  const first = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(first).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  // Two commits without waiting for the first render: 12, then 15.
  for (const key of ['1', '2', 'Enter', '1', '5', 'Enter']) await page.keyboard.press(key);
  await expect(notation.locator('svg text').filter({ hasText: /^15$/ })).toHaveCount(1);
  for (const stale of ['1', '12']) await expect(notation.locator('svg text').filter({ hasText: new RegExp(`^${stale}$`) })).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Fret 15');
  // A dirty score offers Discard changes in File (a clean one does not).
  const fileMenu = shownScore(page).locator('.wb-file-menu');
  await fileMenu.evaluate(element => { (element as HTMLDetailsElement).open = true; });
  await expect(fileMenu.getByRole('button', { name: 'Discard changes' })).toBeVisible();
  await fileMenu.evaluate(element => { (element as HTMLDetailsElement).open = false; });

  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('combobox', { name: 'View' }).selectOption('a4-portrait');
  await page.getByRole('combobox', { name: 'View' }).selectOption('continuous');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(notation.locator('svg text').filter({ hasText: /^15$/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await openFile(page, 'Import a tab…');
  await shownScore(page).getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-rich.musicxml');
  await page.getByRole('navigation', { name: 'Open scores' }).getByRole('button', { name: /^Close / }).first().click();
  const guard = page.getByRole('dialog', { name: 'Unsaved changes' });
  await guard.getByRole('button', { name: 'Discard', exact: true }).click();
  const confirm = page.getByRole('dialog').filter({ hasText: /discard/i }).getByRole('button', { name: /^Discard/ });
  if (await confirm.count()) await confirm.last().click();
  await expect(page.getByRole('heading', { name: 'Rich editor exercise', level: 1 })).toBeVisible({ timeout: 45000 });
  await expect(notation.locator('svg').first()).toBeVisible({ timeout: 45000 });
  await page.getByRole('button', { name: 'Play', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).first().click();

  await expect(shownScore(page).locator('.at-surface')).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Playback controls' })).toHaveCount(1);
  // Player destruction awaits the synth worker's acknowledgement, followed by
  // AudioContext.close(). Verify the eventual bound after that async cleanup.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __audioContexts: AudioContext[] }).__audioContexts
    .filter(context => context.state !== 'closed').length)).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});
