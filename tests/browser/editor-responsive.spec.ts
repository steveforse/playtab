import { editFret, editorStatus, positionText, selectPosition } from './support/navigate';
import { openFile } from './support/file';
import { expect, test, type Page } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';

async function openTieExercise(page: Page) {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-tie.musicxml');
  const first = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(first).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  return first;
}
async function tap(page: Page, target: import('@playwright/test').Locator) {
  await target.scrollIntoViewIfNeeded();
  // Opening a sheet can re-lay out the score; tap only once the note is still.
  let previous = '';
  await expect.poll(async () => {
    const current = JSON.stringify(await target.boundingBox());
    const settled = current === previous;
    previous = current;
    return settled;
  }, { intervals: [150] }).toBe(true);
  const box = (await target.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test('ED-23 edits on a phone through the tools sheet and title-bar playback', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const first = await openTieExercise(page);
  // On a phone the tools are a sheet behind the title bar's Tools toggle.
  const toggle = page.getByRole('button', { name: 'Tools', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await tap(page, first);
  await toggle.click();
  const sheet = page.getByRole('complementary', { name: 'Editing tools' });
  await expect(sheet).toBeVisible();
  const sheetBox = (await sheet.boundingBox())!;
  // ED-23.1 (amended 2026-10-20): a left drawer the toolbox column's width (at most 85% of the
  // viewport), from below the title bar down to the bottom playback bar, leaving the score beside it.
  expect(sheetBox.x).toBeLessThanOrEqual(1);
  expect(sheetBox.width).toBeLessThanOrEqual(Math.min(198, 390 * 0.85) + 1);
  const titlebar = (await page.locator('.edit-titlebar').boundingBox())!;
  expect(sheetBox.y).toBeGreaterThanOrEqual(titlebar.y + titlebar.height - 1);
  const dock = (await page.locator('.wb-bottombar').boundingBox())!;
  expect(Math.abs(sheetBox.y + sheetBox.height - dock.y)).toBeLessThanOrEqual(1);
  await expect(editorStatus(page)).toContainText('Fret 0');
  // The fret is edited from the score's context menu, opened from the score's focus.
  await page.getByTestId('notation').focus();
  await editFret(page, 5);
  await expect(page.getByTestId('notation').locator('svg text').filter({ hasText: /^5$/ })).toHaveCount(1);
  await expect(editorStatus(page)).toContainText('Fret 5');
  const close = page.getByRole('button', { name: 'Close tools', exact: true });
  const target = await close.boundingBox();
  expect(target!.height).toBeGreaterThanOrEqual(24);
  await page.screenshot({ path: testInfo.outputPath('phone-sheet.png') });
  await close.click();
  await expect(sheet).toHaveCount(0);
  await expect(toggle).toBeFocused();
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeEnabled({ timeout: 45000 });
  await play.click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('ED-23 uses a side sheet on short screens and keeps the score operable at 200% zoom', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 720, height: 525 });
  const first = await openTieExercise(page);
  await tap(page, first);
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  const sheet = page.getByRole('complementary', { name: 'Editing tools' });
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(301);
  expect(box.x).toBeLessThanOrEqual(1);
  await expect(editorStatus(page)).toContainText('Fret 0');
  // Score settings and every other command are in the ribbon's menus.
  const scoreMenu = page.getByRole('toolbar', { name: 'Editing toolbar' }).getByRole('button', { name: 'Score', exact: true });
  await scoreMenu.scrollIntoViewIfNeeded();
  await expect(scoreMenu).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('side-sheet.png') });
});

test('ED-23 keeps selection, draft, range and history when crossing the 800 px breakpoint', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const first = await openTieExercise(page);
  const tools = page.getByRole('complementary', { name: 'Editing tools' });
  // ED-23.4 (amended 2026-10-20): every pointer target is at least 24×24 px (WCAG 2.2 AA); a text
  // field's target is its whole label.
  const small = await tools.locator('button:visible, select:visible, input:visible').evaluateAll(nodes => nodes
    .map(node => ({ name: node.getAttribute('aria-label') || node.textContent?.trim() || node.tagName,
      box: (node.tagName === 'INPUT' ? node.closest('label') ?? node : node).getBoundingClientRect() }))
    .filter(item => item.box.height > 0 && (item.box.height < 24 || item.box.width < 24))
    .map(item => `${item.name} ${Math.round(item.box.width)}x${Math.round(item.box.height)}`));
  expect(small).toEqual([]);
  await tap(page, first);
  await page.keyboard.press('4');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
  // The fret is set before the range starts: a range has no single-note Edit fret item.
  await editFret(page, 9);
  await expect(editorStatus(page)).toContainText('Fret 9');
  await runCommand(page, 'Set range start');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  const sheet = page.getByRole('complementary', { name: 'Editing tools' });
  await expect(editorStatus(page)).toHaveCount(1);
  // With a range started, the status bar names the range rather than the note.
  await expect(editorStatus(page)).toContainText('Measure 1');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Close tools', exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByRole('button', { name: 'Tools', exact: true })).toHaveCount(0);
  await expect(editorStatus(page)).toHaveCount(1);
  await expect(editorStatus(page)).toContainText('Measure 1');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
  await expect(page.getByRole('group', { name: 'Playback controls' })).toHaveCount(1);
});

test('ED-23 completes correction, audition, a technique and save with the keyboard only', async ({ page }) => {
  let saved = '';
  await page.route('**/api/songs**', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] });
    saved = route.request().postDataJSON().score.source;
    return route.fulfill({ status: 201, json: { id: 96, title: 'Tie exercise', revision: 0 } });
  });
  const source = (await import('node:fs')).readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8')
    .replace(/(<measure number="2">[\s\S]*?<step>)D(<\/step>[\s\S]*?<fret>)0(<\/fret>)/, '$1E$2' + '2$3');
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles({ name: 'keyboard.musicxml', mimeType: 'application/xml', buffer: Buffer.from(source) });
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg text').filter({ hasText: /^0$/ })).toHaveCount(1, { timeout: 45000 });
  await page.getByRole('button', { name: 'Edit', exact: true }).focus();
  await page.keyboard.press('Enter');
  for (let index = 0; index < 120 && !(await notation.evaluate(node => node === document.activeElement)); index++) await page.keyboard.press('Tab');
  await expect(notation).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(editorStatus(page)).toContainText(positionText(1, 1, 1));
  for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowDown');
  await expect(editorStatus(page)).toContainText(positionText(1, 1, 4));
  await expect(editorStatus(page)).toContainText('Fret 0');
  // The status bar is the polite live region that announces the selection.
  await expect(editorStatus(page)).toHaveAttribute('role', 'status');
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  await expect(notation.locator('svg text').filter({ hasText: /^1$/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Play', exact: true }).first()).toBeEnabled({ timeout: 45000 });
  await expect(notation).toBeFocused();
  await page.keyboard.press(' ');
  await expect(page.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible({ timeout: 45000 });
  await page.keyboard.press(' ');
  await expect(page.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();

  // Techniques come from the contextual palette: focus a tool, arrow keys move
  // between the palette's tools, Enter runs the focused one.
  const toolbox = page.getByRole('complementary', { name: 'Editing tools' });
  const bend = toolbox.getByRole('button', { name: 'Bend…', exact: true });
  await bend.focus();
  await page.keyboard.press('ArrowUp');
  await expect(bend).not.toBeFocused();
  await expect(toolbox.locator('button:focus')).toBeVisible();
  await bend.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Bend' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Bend' })).toHaveCount(0);
  const hammer = toolbox.getByRole('button', { name: 'Hammer-on', exact: true });
  await hammer.focus();
  await page.keyboard.press('Enter');
  await expect(editorStatus(page)).toContainText('Choose the next note on string 4');
  // Arriving on the destination note with the arrow keys completes the connection.
  await selectPosition(page, 2, 1);
  await expect(editorStatus(page)).toContainText('Measure 2');
  await expect(page.getByRole('status').filter({ hasText: 'Hammer-on added between the selected notes.' })).toBeVisible();
  await expect(notation.locator('svg text').filter({ hasText: /^H$/ })).toHaveCount(1);

  // A fret that is not a number is refused in the Edit fret dialog and changes nothing.
  const refused = await editFret(page, '7 ');
  await expect(refused.getByRole('alert')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(notation.locator('svg text').filter({ hasText: /^7$/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();
  await editFret(page, 2);
  await expect(editorStatus(page)).toContainText('Fret 2');
  await page.keyboard.press('Control+s');
  await expect(editorStatus(page)).toContainText('Saved to your library.');
  expect(saved).toContain('<hammer-on type="start">H</hammer-on>');
  expect(saved).toContain('<fret>1</fret>');
});
