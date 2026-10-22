import { expectSaved } from './support/save';
import { openFile, openFileMenu } from './support/file';
import { enterEditMode } from './support/edit';
import { openLibrary } from './support/library';
import { selectPosition } from './support/navigate';
import { encode, note } from '../unit/support/guitarProLegacyBytes';
import { expect, test } from './fixtures';
import { exporter, importer } from '@coderline/alphatab';
import fs from 'node:fs';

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
  await page.route('**/api/songs/44', async route => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 44, title: savedDocument?.title, score: savedDocument, source_text: null }) });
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

  await openLibrary(page, 'Synthetic Legacy');
  await expect(page.getByRole('heading', { name: 'Synthetic Legacy' })).toBeVisible();
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible();
});

test('edits and plays a Guitar Pro 1 or 2 import', async ({ page }) => {
  await page.route('**/api/songs', async route => {
    if (route.request().method() === 'GET') await route.fulfill({ contentType: 'application/json', body: '[]' });
    else await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 45, title: 'Synthetic Legacy' }) });
  });

  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles({ name: 'synthetic-legacy.gtp', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await expect(page.getByRole('heading', { name: 'Synthetic Legacy' })).toBeVisible();
  await enterEditMode(page);
  const score = page.getByTestId('notation');
  await selectPosition(page, 1, 1);
  await page.keyboard.press('3');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Fret 3');

  const play = page.getByRole('button', { name: 'Play', exact: true }).first();
  await expect(play).toBeEnabled({ timeout: 45000 });
  await play.click();
  const pause = page.getByRole('button', { name: 'Pause', exact: true }).first();
  await expect(pause).toBeVisible({ timeout: 10000 });
  await pause.click();
});

test('preserves Guitar Pro album and instructions through save and library reopen', async ({ page }) => {
  const score = importer.ScoreLoader.loadAlphaTex('\\title "Metadata round trip"\n\\track "Guitar"\n.\n0.1.4 |');
  score.album = 'Live session';
  score.instructions = 'Use capo on fret 2';
  const gpBytes = new exporter.Gp7Exporter().export(score);
  let saved: { title: string; source: string; [key: string]: unknown } | null = null;
  await page.route('**/api/songs', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: saved ? [{ id: 46, title: saved.title }] : [] });
    saved = route.request().postDataJSON().score as { title: string; source: string; [key: string]: unknown };
    return route.fulfill({ json: { id: 46, title: saved!.title } });
  });
  await page.route('**/api/songs/46', async route => route.fulfill({ json: { id: 46, title: saved?.title, score: saved, source_text: null } }));

  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles({ name: 'metadata-round-trip.gp', mimeType: 'application/octet-stream', buffer: Buffer.from(gpBytes) });
  await expect(page.getByRole('heading', { name: 'Metadata round trip' })).toBeVisible();
  await enterEditMode(page);
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await (await openFileMenu(page)).getByRole('button', { name: '＋ Save to library', exact: true }).click();
  await expectSaved(page);
  const savedSource = () => (saved as { source: string } | null)?.source ?? '';
  expect(savedSource()).toContain('<miscellaneous-field name="playtab-gp-album">Live session</miscellaneous-field>');
  expect(savedSource()).toContain('<miscellaneous-field name="playtab-gp-instructions">Use capo on fret 2</miscellaneous-field>');

  await openLibrary(page, 'Metadata round trip');
  await expect(page.getByRole('heading', { name: 'Metadata round trip' })).toBeVisible();
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible();

  await openFile(page, 'Export…');
  const exportDialog = page.locator('.export-dialog');
  await expect(exportDialog).toBeVisible();
  await exportDialog.getByLabel('Export format').selectOption('musicxml');
  const exportedDownload = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'Export file', exact: true }).click();
  const reopenedSource = fs.readFileSync((await (await exportedDownload).path())!, 'utf8');
  expect(reopenedSource).toContain('<miscellaneous-field name="playtab-gp-album">Live session</miscellaneous-field>');
  expect(reopenedSource).toContain('<miscellaneous-field name="playtab-gp-instructions">Use capo on fret 2</miscellaneous-field>');
});
