import type { Page } from '@playwright/test';

// New score and Import a tab live in the title bar's File menu of the visible score.
export async function openFile(page: Page, item: string) {
  await page.locator('.doc-panel:not([hidden]) .wb-file-menu').evaluate(menu => { (menu as HTMLDetailsElement).open = true; });
  await page.getByRole('button', { name: item, exact: true }).click();
}
