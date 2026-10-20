import { expectSaved } from './support/save';
import { openFile } from './support/file';
import { test, expect } from './fixtures';
import { enterEditMode } from './support/edit';
import { closePartsMixer, editedPartRow, openPartsMixer } from './support/parts-session';
import { editFret, editorStatus, positionText } from './support/navigate';

// BW-03: another part becomes the edited part, from a click on its note,
// Alt+Up/Down or the parts list; undo and saving keep track of it.
test('switches the edited part by clicking its note, with undo, Alt+Down and save', async ({ page }) => {
  let saved: Record<string, unknown> | null = null;
  await page.route('**/api/songs', async route => {
    if (route.request().method() === 'GET') { await route.fulfill({ contentType: 'application/json', body: '[]' }); return; }
    saved = JSON.parse(route.request().postData() ?? '{}').score as Record<string, unknown>;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 43, title: saved.title }) });
  });
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await expect(page.locator('.edit-parts').getByRole('region', { name: 'Parts' })).toBeVisible({ timeout: 30000 });
  await enterEditMode(page);
  await page.getByRole('button', { name: /Parts & mixer/ }).click();
  const column = page.getByRole('region', { name: 'Parts and mixer' });
  const status = editorStatus(page);
  await expect(status).toContainText('Banjo: Nothing selected');
  await column.getByLabel('Show Guitar').check({ force: true });
  await closePartsMixer(page);

  // The guitar's fret 3 (string 5) becomes the selection in the guitar.
  const notation = page.getByTestId('notation');
  await notation.locator('svg text').filter({ hasText: /^3$/ }).first().click();
  await expect(status).toContainText(`Guitar: ${positionText(1, 1, 5)} · Fret 3`);
  await expect(editedPartRow(await openPartsMixer(page))).toContainText('Guitar');
  await closePartsMixer(page);
  // An edit changes the guitar.
  await notation.focus();
  await editFret(page, 5);
  await expect(status).toContainText(`Guitar: ${positionText(1, 1, 5)} · Fret 5`);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(editedPartRow(await openPartsMixer(page))).toContainText('Banjo');
  await closePartsMixer(page);

  await notation.focus();
  await notation.press('Alt+ArrowDown');
  await expect(editedPartRow(await openPartsMixer(page))).toContainText('Guitar');
  await closePartsMixer(page);
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await openFile(page, '＋ Save to library');
  await expectSaved(page);
  expect(String((saved as Record<string, unknown> | null)?.source)).toContain('<miscellaneous-field name="playtab-edited-part">P2</miscellaneous-field>');

  // From viewing, a part's Edit button opens the editor on it.
  await page.locator('.edit-parts').getByRole('region', { name: 'Parts' }).getByRole('button', { name: 'Edit Banjo' }).click();
  await expect(page.getByRole('button', { name: 'Practice', exact: true })).toBeVisible();
  await expect(editedPartRow(await openPartsMixer(page))).toContainText('Banjo');
  await closePartsMixer(page);
});
