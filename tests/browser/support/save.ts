import { expect, type Page } from '@playwright/test';

// The status pill is the save state; the save buttons show only with pending changes.
export async function expectSaved(page: Page) {
  await expect(page.locator('.doc-panel:not([hidden]) .edit-save-pill')).toHaveText('Saved');
  await expect(page.locator('.doc-panel:not([hidden]) .save-button')).toHaveCount(0);
}
