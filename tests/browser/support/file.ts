import type { Page } from '@playwright/test';

// File commands live in a native details menu on the visible score.
export async function openFileMenu(page: Page) {
  const menu = page.locator('.doc-panel:not([hidden]) .wb-file-menu');
  await menu.evaluate(element => { (element as HTMLDetailsElement).open = true; });
  return menu;
}

export async function openFile(page: Page, item: string) {
  const menu = await openFileMenu(page);
  await menu.getByRole('button', { name: item, exact: true }).click();
}

// Plain-text tablature imports as a .txt file, titled after its name.
export async function importAscii(page: Page, title: string, text: string) {
  await page.getByLabel('Choose tablature file').setInputFiles({ name: `${title}.txt`, mimeType: 'text/plain', buffer: Buffer.from(text) });
}

// Five strings of bars of eighth-note open strings.
export function asciiBars(count: number) {
  const bars = Array.from({ length: count }, () => '0-0-0-0-0-0-0-0').join('|');
  return ['D', 'B', 'G', 'D', 'g'].map(label => `${label}|${bars}|`).join('\n');
}
