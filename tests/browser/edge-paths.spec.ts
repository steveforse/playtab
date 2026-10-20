import { asciiBars, importAscii, openFile } from './support/file';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { clickTool, moveSelectedNote, showSurface } from './support/tools';
import { editFret, editorStatus, positionText } from './support/navigate';


// Paths the other specs do not take: a hairpin on a grace note with nothing after it,
// the import notice dismissed while editing, and a sign-out the server refuses on a phone.

test('a hairpin on an end-of-measure grace note says there is no note to place it on', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-after-grace.musicxml');
  const grace = page.getByTestId('notation').locator('svg text').filter({ hasText: /^3$/ });
  await expect(grace).toHaveCount(1, { timeout: 45000 });
  await enterEditMode(page);
  const box = (await grace.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await showSurface(page, 'Notation');
  await clickTool(page, 'Crescendo', 'Hairpin');
  await expect(page.getByRole('alert')).toContainText('This grace note has no note after it to place that on.');
});

test('the import notice can be dismissed while editing', async ({ page }) => {
  await page.goto('/');
  await importAscii(page, 'Notice while editing', asciiBars(2));
  await enterEditMode(page);
  const notice = page.getByRole('note', { name: 'Import warnings' });
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Dismiss import warnings' }).click();
  await expect(notice).toHaveCount(0);
});

test('a sign-out the server refuses on a phone is reported and keeps the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/session', route => (route.request().method() === 'DELETE'
    ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Could not sign out.' }) })
    : route.continue()));
  await page.goto('/');
  await page.locator('.phone-account .wb-profile-trigger').click();
  const signOut = page.locator('.phone-account .wb-profile-signout');
  await expect(signOut).toBeVisible();
  await signOut.click();
  await expect(page.getByRole('alert')).toContainText('Could not sign out');
  await expect(page).toHaveURL(/\/$/);
});

test('the editor opens when the browser refuses access to site storage', async ({ page }) => {
  // What a browser that blocks site data does: reading localStorage throws.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); } });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'An open-G kind of morning' })).toBeVisible();
  await enterEditMode(page);
  await expect(page.getByRole('complementary', { name: 'Editing tools' })).toBeVisible();
});

// The demo is a native score: its first beat is a 0 on string 3.
async function selectFirstNote(page: import('./fixtures').Page) {
  await page.goto('/');
  const zero = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(zero).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await zero.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(editorStatus(page)).toContainText(positionText(1, 1, 3));
  await expect(editorStatus(page)).toContainText('Fret 0');
}

test('a native note moved to a string where keeping its pitch needs a fret above 22 says why', async ({ page }) => {
  await selectFirstNote(page);
  await editFret(page, 20);
  await expect(editorStatus(page)).toContainText('Fret 20');
  await moveSelectedNote(page, 4, 'pitch');
  await expect(page.getByRole('alert')).toContainText('Notes');
});

test('a note of a native chord moves to another string and the chord stays in string order', async ({ page }) => {
  await selectFirstNote(page);
  const notation = page.getByTestId('notation');
  await notation.focus();
  // String 2 of the same beat is empty: a fret typed there makes the beat a chord.
  await page.keyboard.press('ArrowUp');
  await expect(editorStatus(page)).toContainText('String 2');
  await expect(editorStatus(page)).not.toContainText('Fret');
  await page.keyboard.press('1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  await expect(editorStatus(page)).toContainText('String 3 · Fret 0');
  await moveSelectedNote(page, 4);
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /Move note to string 4/);
});

test('Delete on an empty string of a native beat leaves the beat alone', async ({ page }) => {
  await selectFirstNote(page);
  await page.getByTestId('notation').focus();
  await page.keyboard.press('ArrowUp');
  await expect(editorStatus(page)).toContainText('String 2');
  await expect(editorStatus(page)).not.toContainText('Fret');
  await page.keyboard.press('Delete');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

for (const [command, message] of [
  ['Crescendo', 'Select the notes the hairpin covers.'],
  ['8va (octave higher)', 'Select the notes the octave line covers.'],
  // A slur over a range covers the range even from a grace note (decision 62); a range of only a grace note has no notes for it.
  ['Slur', 'Select the notes the slur covers.'],
] as const) {
  test(`a ${command} over a range holding only a grace note asks for notes`, async ({ page }) => {
    await page.goto('/');
    await openFile(page, 'Import a tab…');
    await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-after-grace.musicxml');
    const grace = page.getByTestId('notation').locator('svg text').filter({ hasText: /^3$/ });
    await expect(grace).toHaveCount(1, { timeout: 45000 });
    await enterEditMode(page);
    const box = (await grace.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down('Shift');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.up('Shift');
    await showSurface(page, 'Notation');
    const group = command === 'Crescendo' ? 'Hairpin' : command === 'Slur' ? 'Lines' : 'Octave line';
    await clickTool(page, command, group);
    await expect(page.getByRole('alert')).toContainText(message);
  });
}
