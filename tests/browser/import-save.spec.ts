import { expectSaved } from './support/save';
import { openFile, openFileMenu } from './support/file';
import { openLibrary } from './support/library';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import fs from 'node:fs';

test('saves and reopens an imported MusicXML document', async ({ page }) => {
  const originalSource = fs.readFileSync('tests/fixtures/editor-rich.musicxml', 'utf8');
  let savedDocument: Record<string, unknown> | null = null;
  await page.route('**/api/songs', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ contentType: 'application/json', body: '[]' });
      return;
    }
    savedDocument = JSON.parse(route.request().postData() ?? '{}').score as Record<string, unknown>;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 42, title: (savedDocument as Record<string, unknown>).title }) });
  });
  await page.route('**/api/songs/42', async route => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 42, title: savedDocument?.title, score: savedDocument, source_text: null }) });
  });

  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles({ name: 'editor-rich.musicxml', mimeType: 'application/xml', buffer: Buffer.from(originalSource) });
  await expect(page.getByRole('heading', { name: 'Rich editor exercise' })).toBeVisible();
  await enterEditMode(page);
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  const fileMenu = await openFileMenu(page);
  const save = fileMenu.getByRole('button', { name: '＋ Save to library', exact: true });
  await expect(save).toBeEnabled();
  await save.click();
  await expectSaved(page);
  const persisted: Record<string, unknown> = savedDocument ?? {};
  expect(persisted).toMatchObject({ version: 2, kind: 'musicxml', sourceFormat: 'musicxml' });
  expect(persisted.source).toBe(originalSource);

  await openLibrary(page, 'Rich editor exercise');
  await expect(page.getByRole('heading', { name: 'Rich editor exercise' })).toBeVisible();
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible();
  await expectSaved(page);
});
