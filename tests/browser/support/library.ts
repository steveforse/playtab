import type { Page } from '@playwright/test';

// The library lives in the title bar's Open menu of the visible score.
export async function openLibrary(page: Page, title: string) {
  await page.locator('.doc-panel:not([hidden]) .wb-file-menu').evaluate(menu => { (menu as HTMLDetailsElement).open = true; });
  await page.getByRole('button', { name: title, exact: true }).click();
}
