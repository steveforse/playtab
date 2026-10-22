import fs from 'node:fs';
import { expectSaved } from './support/save';
import { openFile, openFileMenu } from './support/file';
import { enterEditMode } from './support/edit';
import { expect, test } from './fixtures';

test('imports a Guitar Pro file in the browser, shows its tablature and saves it as Guitar Pro', async ({ page }) => {
  const bytes = fs.readFileSync('tests/fixtures/synthetic-banjo.gp');
  let savedDocument: Record<string, unknown> | null = null;
  await page.route('**/api/songs', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ contentType: 'application/json', body: '[]' });
      return;
    }
    savedDocument = JSON.parse(route.request().postData() ?? '{}').score as Record<string, unknown>;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 43, title: savedDocument.title }) });
  });

  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles({ name: 'synthetic-banjo.gp', mimeType: 'application/octet-stream', buffer: bytes });
  await expect(page.getByRole('heading', { name: 'Synthetic Guitar Pro' })).toBeVisible();
  const tablature = page.getByRole('tabpanel', { name: 'Banjo tablature' });
  await expect(tablature).toBeVisible();
  await expect(page.getByText('96 BPM')).toBeVisible();

  await enterEditMode(page);
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  const fileMenu = await openFileMenu(page);
  const save = fileMenu.getByRole('button', { name: '＋ Save to library', exact: true });
  await expect(save).toBeEnabled();
  await save.click();
  await expectSaved(page);
  const persisted: Record<string, unknown> = savedDocument ?? {};
  expect(persisted).toMatchObject({ version: 2, kind: 'musicxml', sourceFormat: 'gp', sourceName: 'synthetic-banjo.musicxml' });
  expect(String(persisted.source)).toContain('<score-partwise');
});
