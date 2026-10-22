import { expectSaved } from './support/save';
import { openFile, openFileMenu } from './support/file';
import { enterEditMode } from './support/edit';
import { encode, note } from '../unit/support/guitarProLegacyBytes';
import { expect, test } from './fixtures';

// A synthetic Guitar Pro 1.04 file: one banjo bar of notes and a rest, written in the test.
const bytes = encode({
  title: 'Synthetic Legacy',
  tempo: 110,
  bars: [{ voices: [[{ duration: 1, notes: [note(4, 2), note(1, 5)] }, { duration: 0, notes: [note(0, 0)] }, { duration: 0, rest: true }]] }],
});

test('imports a Guitar Pro 1 or 2 file (.gtp) in the browser, shows its tablature and saves it as Guitar Pro', async ({ page }) => {
  let savedDocument: Record<string, unknown> | null = null;
  await page.route('**/api/songs', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ contentType: 'application/json', body: '[]' });
      return;
    }
    savedDocument = JSON.parse(route.request().postData() ?? '{}').score as Record<string, unknown>;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 44, title: savedDocument.title }) });
  });

  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles({ name: 'synthetic-legacy.gtp', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await expect(page.getByRole('heading', { name: 'Synthetic Legacy' })).toBeVisible();
  await expect(page.getByRole('tabpanel', { name: 'Banjo tablature' })).toBeVisible();
  await expect(page.getByText('110 BPM')).toBeVisible();

  await enterEditMode(page);
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  const fileMenu = await openFileMenu(page);
  const save = fileMenu.getByRole('button', { name: '＋ Save to library', exact: true });
  await expect(save).toBeEnabled();
  await save.click();
  await expectSaved(page);
  const persisted: Record<string, unknown> = savedDocument ?? {};
  expect(persisted).toMatchObject({ version: 2, kind: 'musicxml', sourceFormat: 'gp', sourceName: 'synthetic-legacy.musicxml' });
  expect(String(persisted.source)).toContain('<score-partwise');
});
