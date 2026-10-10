import type { Page } from '@playwright/test';

// New score and Import a tab live in the title bar's File menu of the visible score.
export async function openFile(page: Page, item: string) {
  await page.locator('.doc-panel:not([hidden]) .wb-file-menu').evaluate(menu => { (menu as HTMLDetailsElement).open = true; });
  await page.getByRole('button', { name: item, exact: true }).click();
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
