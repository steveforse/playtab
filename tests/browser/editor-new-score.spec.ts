import { openFile } from './support/file';
import { openLibrary } from './support/library';
import { editFret, editorStatus, positionText, selectPosition } from './support/navigate';
import { expect, test } from './fixtures';
import { DOMParser } from '@xmldom/xmldom';

test('ED-21 creates a blank score, edits it, saves it, and reopens it from the library', async ({ page }, testInfo) => {
  let saved: { title: string; source: string; sourceName: string; sourceFormat: string } | null = null;
  await page.route('**/api/songs**', route => {
    const request = route.request();
    if (request.method() === 'GET' && /\/api\/songs\/\d+/.test(request.url())) {
      return route.fulfill({ json: { id: 94, title: saved!.title, score: saved, source_text: null, revision: 0 } });
    }
    if (request.method() === 'GET') return route.fulfill({ json: saved ? [{ id: 94, title: saved.title }] : [] });
    saved = request.postDataJSON().score;
    return route.fulfill({ status: 201, json: { id: 94, title: saved!.title, revision: 0 } });
  });
  await page.goto('/');
  await openFile(page, 'New score…');
  const dialog = page.getByRole('dialog', { name: 'New score' });
  await expect(dialog.getByLabel('New score title')).toHaveValue('Untitled');
  await dialog.getByLabel('New score title').fill('Blank waltz');
  await dialog.getByLabel('New score beats').selectOption('3');
  await dialog.getByLabel('New score measures').fill('4');
  await dialog.screenshot({ path: testInfo.outputPath('new-score-dialog.png') });
  await dialog.getByRole('button', { name: 'Create score' }).click();
  await expect(page.getByRole('heading', { name: 'Blank waltz', level: 1 })).toBeVisible({ timeout: 45000 });
  await expect(page.getByRole('button', { name: 'Practice', exact: true })).toBeVisible();
  const status = editorStatus(page);
  await expect(status).toContainText(positionText(1, 1, 1));
  // Down to string 4.
  await page.getByTestId('notation').focus();
  for (let press = 0; press < 3; press++) await page.keyboard.press('ArrowDown');
  await expect(status).toContainText(positionText(1, 1, 4));
  // Four measures: measure 4 is reached, and moving right from there never reaches measure 5.
  await selectPosition(page, 4, 1);
  for (let press = 0; press < 8; press++) {
    await page.keyboard.press('ArrowRight');
    await expect(status).not.toContainText('Measure 5');
  }
  await expect(status).toContainText('Measure 4');
  await selectPosition(page, 1, 1);
  await expect(status).toContainText(positionText(1, 1, 4));
  await editFret(page, 2);
  await expect(status).toContainText('Fret 2');
  await page.getByRole('button', { name: '1/4 duration' }).click();
  await expect(page.getByTestId('notation').locator('svg text').filter({ hasText: /^2$/ })).toHaveCount(1);
  await page.getByTestId('notation').screenshot({ path: testInfo.outputPath('new-score.png') });

  await openFile(page, '＋ Save to library');
  await expect.poll(() => saved?.title).toBe('Blank waltz');
  expect(saved!.sourceName).toBe('Blank waltz.musicxml');
  expect(saved!.sourceFormat).toBe('musicxml');
  const measures = new DOMParser().parseFromString(saved!.source, 'application/xml').getElementsByTagName('measure');
  expect(measures).toHaveLength(4);
  expect(measures[0].getElementsByTagName('beats')[0].textContent).toBe('3');
  expect(measures[0].getElementsByTagName('fret')[0].textContent).toBe('2');

  await page.goto('/');
  await openLibrary(page, 'Blank waltz');
  await expect(page.getByRole('heading', { name: 'Blank waltz', level: 1 })).toBeVisible({ timeout: 45000 });
  await expect(page.getByTestId('notation').locator('svg text').filter({ hasText: /^2$/ })).toHaveCount(1);
});
