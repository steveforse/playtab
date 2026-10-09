import { test, expect } from '@playwright/test';
import { enterEditMode } from './support/edit';

// BW-01: a band score's parts beside the score while editing.
test('shows the parts beside the score while editing, with other parts dimmed around the edited part', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: '＋ Import a tab' }).click();
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await page.getByRole('button', { name: 'Playback settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Playback settings' }).getByRole('region', { name: 'Parts' })).toBeVisible({ timeout: 30000 });
  await enterEditMode(page);

  const column = page.locator('.edit-parts');
  const parts = column.getByRole('region', { name: 'Parts' });
  await expect(parts).toBeVisible();
  await expect(parts.locator('[aria-current="true"]')).toContainText('Banjo');
  await expect(parts.getByLabel('Show Banjo')).toBeDisabled();
  // Not also in the playback settings.
  await page.getByRole('button', { name: 'Playback settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Playback settings' }).getByRole('region', { name: 'Parts' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Playback settings' }).click();

  await parts.getByLabel('Show Guitar').check({ force: true });
  const notation = page.getByTestId('notation');
  // The guitar (the only part playing fret 3) is drawn with the banjo; a
  // click on it edits it (BW-03, editor-switch-part.spec.ts).
  await expect(notation.locator('svg text').filter({ hasText: /^3$/ }).first()).toBeVisible();
  const status = page.getByRole('status', { name: 'Editor status' });
  await notation.locator('svg text').filter({ hasText: /^0$/ }).first().click();
  await expect(status).toContainText('Banjo: M1 B1');

  await parts.getByRole('button', { name: 'Mute Guitar' }).click();
  await column.getByRole('button', { name: 'Collapse parts' }).click();
  await expect(column.getByRole('button', { name: 'Expand parts' })).toBeVisible();
  await column.getByRole('button', { name: 'Expand parts' }).click();

  // The parts shown and the mix carry over to viewing.
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Playback settings' }).click();
  const viewParts = page.getByRole('dialog', { name: 'Playback settings' }).getByRole('region', { name: 'Parts' });
  await expect(viewParts.getByLabel('Show Guitar')).toBeChecked();
  await expect(viewParts.getByRole('button', { name: 'Mute Guitar' })).toHaveAttribute('aria-pressed', 'true');
});

test('keeps the parts in the playback settings on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: '＋ Import a tab' }).click();
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await enterEditMode(page);
  await expect(page.locator('.edit-parts')).toHaveCount(0);
  await page.getByRole('button', { name: 'Playback settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Playback settings' }).getByRole('region', { name: 'Parts' })).toBeVisible();
});
