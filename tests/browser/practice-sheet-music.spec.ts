import { editingSurfaceGroup } from './support/tools';
import { expect, test } from './fixtures';

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`toggles sheet music from practice View options at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Practice', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const notation = page.getByTestId('notation');
    await expect(notation.locator('svg').first()).toBeVisible({ timeout: 45000 });
    const noteheads = notation.locator('svg text').filter({ hasText: /^$/ });
    await expect(noteheads).toHaveCount(0);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    const sheetMusic = page.getByRole('dialog', { name: 'View options' }).getByRole('checkbox', { name: 'Show sheet music' });
    await expect(sheetMusic).toBeVisible();
    await sheetMusic.check();
    await expect(noteheads.first()).toBeVisible({ timeout: 20000 });
    await expect(sheetMusic).toBeChecked();
    await sheetMusic.uncheck();
    await expect(noteheads).toHaveCount(0);
    await sheetMusic.check();
    await expect(noteheads.first()).toBeVisible({ timeout: 20000 });
    const viewOptions = page.getByRole('dialog', { name: 'View options' });
    if (await viewOptions.isVisible()) await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    // In edit mode the sheet-music preference picks the notation surface.
    const surface = await editingSurfaceGroup(page);
    await expect(surface.getByRole('button', { name: 'Notation', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const editViewOptions = page.getByRole('dialog', { name: 'View options' });
    await expect(editViewOptions.getByRole('checkbox', { name: 'Show sheet music' })).toHaveCount(0);
    await expect(editViewOptions.getByRole('tab', { name: 'Tablature', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('button', { name: 'Practice', exact: true }).click();
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(sheetMusic).toBeChecked();
    await expect(noteheads.first()).toBeVisible();
  });
}
