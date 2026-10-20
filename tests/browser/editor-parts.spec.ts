import { openFile } from './support/file';
import { test, expect, type Page } from './fixtures';
import { enterEditMode } from './support/edit';
import { closePartsMixer } from './support/parts-session';
import { positionText } from './support/navigate';

// While editing, the parts live in the sheet the `Parts & mixer` dock opens.
async function mixerParts(page: Page) {
  const sheet = page.getByRole('region', { name: 'Parts and mixer' });
  if (!await sheet.isVisible()) await page.getByRole('button', { name: /Parts & mixer/ }).click();
  await expect(sheet).toBeVisible();
  return sheet.getByRole('region', { name: 'Parts', exact: true });
}

// BW-01: a band score's parts beside the score while editing.
test('shows the parts beside the score while editing, with other parts dimmed around the edited part', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  // In practice the parts are in the same column.
  await expect(page.locator('.edit-parts').getByRole('region', { name: 'Parts' })).toBeVisible({ timeout: 30000 });
  await enterEditMode(page);

  const parts = await mixerParts(page);
  await expect(parts).toBeVisible();
  await expect(parts.locator('[aria-current="true"]')).toContainText('Banjo');
  await expect(parts.getByLabel('Show Banjo')).toBeDisabled();
  // Not also in the playback settings (the sheet covers them while open).
  await closePartsMixer(page);
  await page.getByRole('button', { name: 'Playback settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Playback settings' }).getByRole('region', { name: 'Parts' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Playback settings' }).click();
  await page.getByRole('button', { name: /Parts & mixer/ }).click();

  await expect(parts.getByLabel('Show Guitar')).toBeVisible();
  await parts.getByLabel('Show Guitar').check({ force: true });
  await closePartsMixer(page);
  const notation = page.getByTestId('notation');
  // The guitar (the only part playing fret 3) is drawn with the banjo; a
  // click on it edits it (BW-03, editor-switch-part.spec.ts).
  await expect(notation.locator('svg text').filter({ hasText: /^3$/ }).first()).toBeVisible();
  const status = page.getByRole('status', { name: 'Editor status' });
  await notation.locator('svg text').filter({ hasText: /^0$/ }).first().click();
  await expect(status).toContainText(`Banjo: ${positionText(1, 1)}`);

  await page.getByRole('button', { name: /Parts & mixer/ }).click();
  await parts.getByRole('button', { name: 'Mute Guitar' }).click();
  await page.getByRole('button', { name: 'Close parts and mixer' }).click();
  await expect(page.getByRole('region', { name: 'Parts and mixer' })).toBeHidden();
  await page.getByRole('button', { name: /Parts & mixer/ }).click();
  await expect(parts).toBeVisible();

  // The parts shown and the mix carry over to viewing.
  await closePartsMixer(page);
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  const viewParts = page.locator('.edit-parts').getByRole('region', { name: 'Parts' });
  await expect(viewParts.getByLabel('Show Guitar')).toBeChecked();
  await expect(viewParts.getByRole('button', { name: 'Mute Guitar' })).toHaveAttribute('aria-pressed', 'true');
  await expect(viewParts.getByText('Editing')).toHaveCount(0);
});

// Practice has the same column, to choose which parts are shown.
test('chooses the parts shown from the column in practice', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  const parts = page.locator('.edit-parts').getByRole('region', { name: 'Parts' });
  await expect(parts).toBeVisible({ timeout: 30000 });
  await expect(parts.getByLabel('Show Banjo')).toBeChecked();
  await expect(parts.getByLabel('Show Guitar')).not.toBeChecked();
  // Clicking a part's name shows that part alone.
  await parts.locator('.part-name', { hasText: 'Guitar' }).click();
  await expect(parts.getByLabel('Show Guitar')).toBeChecked();
  await expect(parts.getByLabel('Show Banjo')).not.toBeChecked();
  // Show all shows every part, and an eye hides one again.
  await parts.getByRole('button', { name: 'Show all' }).click();
  await expect(parts.getByLabel('Show Banjo')).toBeChecked();
  await expect(parts.getByRole('button', { name: 'Show all' })).toBeDisabled();
  await parts.getByLabel('Show Banjo').uncheck({ force: true });
  await expect(parts.getByLabel('Show Banjo')).not.toBeChecked();
  await expect(parts.getByLabel('Show Guitar')).toBeChecked();
  // Not repeated in the playback settings.
  await page.getByRole('button', { name: 'Playback settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Playback settings' }).getByRole('region', { name: 'Parts' })).toHaveCount(0);
});

test('keeps the parts in the playback settings on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await enterEditMode(page);
  await expect(page.locator('.edit-parts')).toHaveCount(0);
  // Editing on a narrow screen: the parts are in the Parts & mixer sheet.
  await expect((await mixerParts(page)).getByLabel('Show Guitar')).toBeVisible();
  // In practice they stay in the playback settings sheet.
  await closePartsMixer(page);
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Playback settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Playback settings' }).getByRole('region', { name: 'Parts' })).toBeVisible();
});
