import { expect, type Locator, type Page } from '@playwright/test';

// While editing, every part is listed in the Parts & mixer sheet that the
// title bar opens. The sheet is a modal dialog: it covers the score until it
// is closed. Its list is the region named "Parts"; the edited part is the
// row marked aria-current.

// Opens the Parts & mixer sheet if needed and returns its parts list.
export async function openPartsMixer(page: Page) {
  const sheet = page.getByRole('region', { name: 'Parts and mixer' });
  if (!await sheet.isVisible()) await page.getByRole('button', { name: /Parts & mixer/ }).click();
  await expect(sheet).toBeVisible();
  return sheet.getByRole('region', { name: 'Parts', exact: true });
}

// Closes the Parts & mixer sheet so the score and the title bar are usable again.
export async function closePartsMixer(page: Page) {
  await page.getByRole('button', { name: 'Close parts and mixer' }).click();
  await expect(page.getByRole('region', { name: 'Parts and mixer' })).toBeHidden();
}

// The row of the part being edited, in a parts list.
export const editedPartRow = (parts: Locator) => parts.locator('[aria-current="true"]');
