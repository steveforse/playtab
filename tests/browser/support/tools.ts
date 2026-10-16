import { expect, type Page } from '@playwright/test';
import { shownScore } from './shown';

// The contextual palette and score status of the score on screen. Every open
// score stays mounted, so role queries start from the visible one.
export const toolbox = (page: Page) => shownScore(page).getByRole('complementary', { name: 'Editing tools' });
export const properties = (page: Page) => shownScore(page).getByLabel('Selection inspector');

/** Open the View menu containing the editing-surface toggles. */
export async function editingSurfaceGroup(page: Page) {
  const score = shownScore(page);
  const view = score.getByRole('button', { name: /^View/ });
  if (await view.getAttribute('aria-expanded') !== 'true') await view.click();
  return score.getByRole('group', { name: 'Editing surface' });
}

/** Leave only the requested editing surface visible. */
export async function showSurface(page: Page, surface: 'Notation' | 'Tablature') {
  const group = await editingSurfaceGroup(page);
  const button = group.getByRole('button', { name: surface, exact: true });
  if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
  const other = group.getByRole('button', { name: surface === 'Notation' ? 'Tablature' : 'Notation', exact: true });
  if (await other.getAttribute('aria-pressed') === 'true') await other.click();
  const view = shownScore(page).getByRole('button', { name: /^View/ });
  if (await view.getAttribute('aria-expanded') === 'true') await view.click();
}

/** Palette groups fold away; open the group a tool lives in. */
export async function openGroup(page: Page, label: string) {
  const currentToolbox = toolbox(page);
  // A closed <details> hides its group from the accessibility tree, so find
  // the always-visible summary instead of filtering by the hidden group.
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const summary = currentToolbox.locator('summary').filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) });
  const details = summary.locator('xpath=..');
  if (await details.getAttribute('open') === null) await summary.click();
  // Some palette sections are divided into subsections, such as
  // “Articulation: Emphasis”. Return the opened section, not an ambiguous
  // role query that may match each subsection.
  return details;
}

/** Open the score actions menu at the current score selection. */
async function openSelectionMenu(page: Page) {
  await shownScore(page).getByTestId('notation').focus();
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Score actions' });
  await expect(menu).toBeVisible();
  return menu;
}

async function openVoiceMenu(page: Page) {
  const context = await openSelectionMenu(page);
  await context.getByRole('menuitem', { name: 'Voice', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Voice' });
  await expect(menu).toBeVisible();
  return menu;
}

/** Choose the selected voice from the score's right-click menu. */
export async function chooseVoice(page: Page, voice: number) {
  const menu = await openVoiceMenu(page);
  const item = menu.getByRole('menuitem', { name: `Voice ${voice}`, exact: true });
  if (await item.getAttribute('aria-disabled') === 'true') {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    return;
  }
  await item.click();
}

/** Read the current voice from the disabled choice in the context menu. */
export async function selectedVoice(page: Page) {
  const menu = await openVoiceMenu(page);
  let current: number | null = null;
  for (const voice of [1, 2, 3, 4]) {
    if (await menu.getByRole('menuitem', { name: `Voice ${voice}`, exact: true }).getAttribute('aria-disabled') === 'true') {
      current = voice;
      break;
    }
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  if (current === null) throw new Error('The context menu did not mark the selected voice.');
  return current;
}

/** Open the string destinations from the score context menu. */
export async function moveNoteMenu(page: Page, mode: 'fret' | 'pitch' = 'fret') {
  const context = await openSelectionMenu(page);
  await context.getByRole('menuitem', { name: 'Move note', exact: true }).click();
  const moveMenu = page.getByRole('menu', { name: 'Move note' });
  await expect(moveMenu).toBeVisible();
  const keep = mode === 'fret' ? 'Keep fret' : 'Keep pitch';
  await moveMenu.getByRole('menuitem', { name: keep, exact: true }).click();
  const strings = page.getByRole('menu', { name: keep });
  await expect(strings).toBeVisible();
  return strings;
}

/** Move the selected note to a string from its score context menu. */
export async function moveSelectedNote(page: Page, string: number, mode: 'fret' | 'pitch' = 'fret') {
  await (await moveNoteMenu(page, mode)).getByRole('menuitem', { name: `String ${string}`, exact: true }).click();
}

/** Run a palette tool by its accessible name, opening its group first. */
export async function clickTool(page: Page, name: string, group: string) {
  await (await openGroup(page, group)).getByRole('button', { name, exact: true }).click();
}

/** The state a palette tool reports: its pressed flag. */
export async function toolPressed(page: Page, name: string, group: string) {
  return await (await openGroup(page, group)).getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
}

/** Apply a fret draft in the context menu's Edit fret dialog. */
export async function applyFret(page: Page) {
  await shownScore(page).getByRole('dialog', { name: 'Edit fret' }).getByRole('button', { name: 'Apply' }).click();
}
