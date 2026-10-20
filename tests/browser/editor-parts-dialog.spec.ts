import { expect, test } from './fixtures';
import { openFile } from './support/file';
import { runCommand } from './support/ribbon';
import { editedPartRow, openPartsMixer } from './support/parts-session';

// The parts are managed in one dialog: Add part at the top, a dropdown to
// choose the part, and that part's own settings below it.
test('the Parts dialog adds a part, chooses between parts and configures each one', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'New score…');
  const create = page.getByRole('dialog', { name: 'New score' });
  await create.getByLabel('New score title').fill('Band practice');
  await create.getByLabel('New score instrument').selectOption('guitar');
  await create.getByRole('group', { name: 'Other parts' }).getByLabel('Upright bass').check();
  await create.getByRole('button', { name: 'Create score' }).click();
  // The edited part is the one the Parts & mixer sheet marks.
  await expect(editedPartRow(await openPartsMixer(page))).toContainText('Guitar');
  await page.getByRole('button', { name: 'Close parts and mixer' }).click();

  // Not in Score settings, which keeps to the score's own settings.
  await runCommand(page, 'Score settings…');
  const score = page.getByRole('dialog', { name: 'Score settings' });
  await expect(score.getByLabel('Part name')).toHaveCount(0);
  await expect(score.getByLabel('Tuning preset')).toHaveCount(0);
  await score.getByRole('button', { name: 'Cancel' }).click();

  await runCommand(page, 'Parts…');
  const parts = page.getByRole('dialog', { name: 'Parts' });
  // Add part comes first, then the dropdown of parts, the edited one chosen.
  const controls = parts.locator('.parts-dialog-head').locator('button, select');
  await expect(controls.first()).toHaveText('＋ Add part…');
  const choose = parts.getByLabel('Part', { exact: true });
  await expect(choose.locator('option')).toHaveText(['Guitar', 'Upright bass']);
  await expect(choose.locator('option:checked')).toHaveText('Guitar');
  await expect(parts.getByLabel('Part name')).toHaveValue('Guitar');
  await expect(parts.getByLabel('String 6 note')).toHaveCount(1);

  // Choosing another part shows its settings: a four-string bass.
  await choose.selectOption({ label: 'Upright bass' });
  await expect(parts.getByLabel('Part name')).toHaveValue('Upright bass');
  await expect(parts.getByLabel('String 5 note')).toHaveCount(0);
  await expect(parts.getByLabel('String 4 note')).toHaveCount(1);
  // The dropdown keeps one order after the edited part changes.
  await expect(choose.locator('option')).toHaveText(['Guitar', 'Upright bass']);
  await expect(choose.locator('option:checked')).toHaveText('Upright bass');

  await parts.getByLabel('Part name').fill('Walking bass');
  await parts.getByRole('button', { name: 'Apply settings' }).click();
  await expect(parts.getByRole('status')).toHaveText('Walking bass updated.');
  await expect(choose.locator('option')).toHaveText(['Guitar', 'Walking bass']);

  // Add part is there too, and the new part is the one then configured.
  await parts.getByRole('button', { name: '＋ Add part…' }).click();
  const add = page.getByRole('dialog', { name: 'Add part' });
  await add.getByRole('button', { name: 'Add part', exact: true }).click();
  await expect(add).toBeHidden();
  await expect(choose.locator('option')).toHaveCount(3);

  // Remove asks first; cancelling keeps the part, confirming removes it.
  await parts.getByRole('button', { name: 'Remove part…' }).click();
  const confirm = page.getByRole('dialog', { name: 'Remove part' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(choose.locator('option')).toHaveCount(3);
  await parts.getByRole('button', { name: 'Remove part…' }).click();
  await confirm.getByRole('button', { name: 'Remove part', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(choose.locator('option')).toHaveCount(2);
  await expect(parts.getByRole('status')).toContainText('removed.');
  await parts.getByRole('button', { name: 'Close' }).click();
  await expect(parts).toBeHidden();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
