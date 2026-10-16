import { openFile } from './support/file';
import { expect, test, type Page } from './fixtures';
import { enterEditMode } from './support/edit';
import { moveNoteMenu, moveSelectedNote } from './support/tools';

async function openRich(page: Page) {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-rich.musicxml');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  return notation;
}

test('the workbench: mode switch, context line, title menu and bottom-bar playback', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const notation = await openRich(page);
  const menuSpacing = await page.evaluate(() => {
    const file = document.querySelector<HTMLElement>('.wb-file-menu > summary')!;
    const view = document.querySelector<HTMLElement>('.edit-titlebar-view .edit-view-button')!;
    const menus = Array.from(document.querySelectorAll<HTMLElement>('.edit-titlebar-commandbar .editor-toolbar-menu'));
    const groups = Array.from(document.querySelectorAll<HTMLElement>('.edit-titlebar-commandbar .editor-toolbar-group'));
    return {
      fileViewGap: Math.round(view.getBoundingClientRect().left - file.getBoundingClientRect().right),
      editMenuGap: Math.round(menus[1].getBoundingClientRect().left - menus[0].getBoundingClientRect().right),
      filePadding: getComputedStyle(file).paddingRight,
      viewPadding: getComputedStyle(view).paddingLeft,
      editMenuPadding: getComputedStyle(menus[0]).paddingInline,
      outerRule: getComputedStyle(groups[0]).borderLeft,
      innerRule: getComputedStyle(groups[1]).borderLeft,
    };
  });
  expect(menuSpacing).toMatchObject({ fileViewGap: 0, editMenuGap: 0, filePadding: '6px', viewPadding: '6px', editMenuPadding: '6px' });
  expect(menuSpacing.outerRule).toBe(menuSpacing.innerRule);
  // One title bar: the title is a heading only; saving and discarding sit beside it.
  await expect(page.getByRole('heading', { name: 'Rich editor exercise', level: 1 })).toHaveCount(1);
  const mode = page.getByRole('group', { name: 'Mode' });
  await expect(mode.getByRole('button', { name: 'Edit', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // The score drops its title block and tuning legend.
  await expect(notation.locator('svg text').filter({ hasText: 'Rich editor exercise' })).toHaveCount(0);
  await expect(page.locator('.wb-bottombar').getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.locator('.edit-titlebar').getByRole('button', { name: 'Play', exact: true })).toHaveCount(0);
  // Practice brings the paper presentation back.
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await expect(notation.locator('svg text').filter({ hasText: 'Rich editor exercise' })).toHaveCount(1);
  await expect(notation.locator('svg text').filter({ hasText: /=\s*D/ }).first()).toBeVisible();
});

test('File and toolbar dropdowns close each other when opened', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRich(page);
  const file = page.locator('.wb-file-menu');
  const fileSummary = file.locator(':scope > summary');
  const noteButton = page.getByRole('button', { name: 'Note', exact: true });
  await fileSummary.click();
  await expect(file).toHaveAttribute('open', '');
  await noteButton.click();
  await expect(file).not.toHaveAttribute('open', '');
  const noteMenu = page.getByRole('menu', { name: 'Note' });
  await expect(noteMenu).toBeVisible();
  await fileSummary.click();
  await expect(file).toHaveAttribute('open', '');
  await expect(noteMenu).toHaveCount(0);
});

test('the workbench: string buttons, hand buttons and a Properties panel that can be hidden', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const notation = await openRich(page);
  const fret = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  const box = (await fret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  let moveMenu = await moveNoteMenu(page);
  await expect(moveMenu.getByRole('menuitem', { name: 'String 3', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await page.screenshot({ path: testInfo.outputPath('workbench-1440.png') });
  // One click moves the note; Undo puts it back.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await moveSelectedNote(page, 2);
  moveMenu = await moveNoteMenu(page);
  await expect(moveMenu.getByRole('menuitem', { name: 'String 2', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  moveMenu = await moveNoteMenu(page);
  await expect(moveMenu.getByRole('menuitem', { name: 'String 3', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const pickingHand = page.getByRole('button', { name: 'Picking hand: I — index finger', exact: true });
  await pickingHand.scrollIntoViewIfNeeded();
  await pickingHand.click();
  await expect(page.getByRole('status').filter({ hasText: 'Picking hand set to I.' })).toBeVisible();
  await expect(pickingHand).toHaveAttribute('aria-pressed', 'true');

  // Hiding the panel gives the score the width, and is remembered.
  const width = (await notation.boundingBox())!.width;
  const toggle = page.getByRole('button', { name: 'Properties panel' });
  await expect(toggle).toHaveCSS('position', 'fixed');
  expect(await toggle.evaluate(element => getComputedStyle(element).right)).toBe('300px');
  await toggle.click();
  expect(await toggle.evaluate(element => getComputedStyle(element).right)).toBe('0px');
  await expect(panel).toHaveCount(0);
  await expect.poll(async () => (await notation.boundingBox())!.width).toBeGreaterThan(width + 200);
  await page.reload();
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-rich.musicxml');
  await expect(notation.locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await expect(page.getByRole('complementary', { name: 'Properties' })).toHaveCount(0);
  const restoredToggle = page.getByRole('button', { name: 'Properties panel' });
  await restoredToggle.click();
  expect(await restoredToggle.evaluate(element => getComputedStyle(element).right)).toBe('300px');
  await expect(page.getByRole('complementary', { name: 'Properties' })).toBeVisible();
});

for (const [name, width, height] of [['1100', 1100, 800], ['390', 390, 844]] as const) {
  test(`the workbench fits a ${name} px screen without sideways scrolling`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await openRich(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const toolbar = page.getByRole('toolbar', { name: 'Editing toolbar' });
    // The compact ribbon keeps the five structural menus; notation and
    // technique tools live in the contextual palette, not here.
    for (const menu of ['Note', 'Measure', 'Text', 'Selection', 'Score']) {
      const box = (await toolbar.getByRole('button', { name: menu, exact: true }).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await expect(page.locator('.wb-bottombar').getByRole('button', { name: 'Play', exact: true })).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(`workbench-${name}.png`) });
  });
}
