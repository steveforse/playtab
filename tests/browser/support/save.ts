import { expect, type Page } from '@playwright/test';
import { openFile } from './file';

// Open the File menu for a save action now that save commands live there.
export async function saveFromFileMenu(page: Page, action: 'Save changes' | '＋ Save to library' = 'Save changes') {
  await openFile(page, action);
}

// A clean score exposes no save or discard commands in File.
export async function expectSaved(page: Page) {
  const menu = page.locator('.doc-panel:not([hidden]) .wb-file-menu');
  await menu.evaluate(element => { (element as HTMLDetailsElement).open = true; });
  await expect(menu.getByRole('button', { name: /^(Save changes|＋ Save to library|Discard changes)$/ })).toHaveCount(0);
  await menu.evaluate(element => { (element as HTMLDetailsElement).open = false; });
}
