import { expect, type Page } from '@playwright/test';

// The redesign moved Appearance into the profile menu, next to Sign out.
export async function openAppearance(page: Page) {
  await page.getByLabel('Profile menu').click();
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Appearance' });
  await expect(dialog).toBeVisible();
  return dialog;
}
