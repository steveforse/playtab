import { openFile } from './support/file';
import { expect, test, type Page } from './fixtures';
import { enterEditMode } from './support/edit';
import { shownScore } from './support/shown';
import { openGroup, showSurface, toolbox } from './support/tools';

// Opens the tie fixture in edit mode on Music Notation, where the customise dialog is for the notation tools.
async function openNotationEditor(page: Page) {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-tie.musicxml');
  const first = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(first).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await showSurface(page, 'Notation');
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Customise toolbox' });
const listedGroups = (page: Page) => dialog(page).locator('li label').allTextContents()
  .then(labels => labels.map(label => label.replace(/^\s*Show /, '').trim()));
const summaries = (page: Page) => toolbox(page).locator('.contextual-toolbox-group > summary').allTextContents()
  .then(labels => labels.map(label => label.trim()));

// Its own account: the suite shares one, and a run that stopped before the reset would leave its toolbox changed for every other spec.
test('the toolbox is customised from its dialog: hide, move, favourite, reload and reset', async ({ browser }) => {
  const context = await browser.newContext({ storageState: undefined });
  const page = await context.newPage();
  await page.goto('/signup');
  await page.getByLabel('Email address').fill(`toolbox-${Date.now()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('password');
  await page.getByLabel('Repeat password').fill('password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('/');
  await openNotationEditor(page);
  await expect(toolbox(page).getByRole('heading', { name: 'TOOLBOX — Music Notation' })).toBeVisible();

  await toolbox(page).getByRole('button', { name: 'Customise toolbox' }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('heading', { name: 'Music Notation tools' })).toBeVisible();

  // Hide a group: it leaves the palette and the dialog's list stays as it was.
  await expect(toolbox(page).locator('.contextual-toolbox-group > summary', { hasText: /^\s*Rhythm\s*$/ })).toHaveCount(1);
  await dialog(page).getByRole('checkbox', { name: 'Show Rhythm' }).uncheck();
  await expect(toolbox(page).locator('.contextual-toolbox-group > summary', { hasText: /^\s*Rhythm\s*$/ })).toHaveCount(0);
  await expect(dialog(page).getByRole('checkbox', { name: 'Show Rhythm' })).not.toBeChecked();

  // Move a group: Text moves up one place in the dialog and in the palette.
  const before = (await listedGroups(page)).filter(label => label !== 'Rhythm');
  const text = before.indexOf('Text');
  expect(text).toBeGreaterThan(0);
  await dialog(page).getByRole('button', { name: 'Move Text up' }).click();
  const moved = [...before];
  [moved[text - 1], moved[text]] = [moved[text], moved[text - 1]];
  expect((await listedGroups(page)).filter(label => label !== 'Rhythm')).toEqual(moved);
  // The palette lists the groups that have tools in this part, so compare it with the dialog's order for those.
  const shown = (await summaries(page)).filter(label => label !== 'Favourites' && label !== 'Hand fingering');
  expect(shown).toEqual(moved.filter(label => shown.includes(label)));
  expect(shown.indexOf('Text')).toBeLessThan(shown.indexOf('Connections'));
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toBeHidden();

  // Add a favourite from the tool's context menu. Staccato is disabled until a note is selected; a favourite can still be
  // chosen for it, so the right-click is forced past the disabled check.
  await openGroup(page, 'Articulation');
  await toolbox(page).getByRole('button', { name: /staccato/i }).first().click({ button: 'right', force: true });
  const menu = page.getByRole('menu', { name: 'Tool actions' });
  await menu.getByRole('menuitem', { name: 'Add to Favourites' }).click();
  const favourites = toolbox(page).getByRole('group', { name: 'Favourites' });
  await expect(favourites).toBeVisible();
  await expect(favourites.getByRole('button', { name: /staccato/i })).toHaveCount(1);
  await expect(toolbox(page).locator('.contextual-toolbox-group > summary').first()).toHaveText('Favourites');

  // The choices survive a reload (the page is opened again, in edit mode on the notation surface).
  await page.reload();
  await openNotationEditor(page);
  await expect(toolbox(page).getByRole('group', { name: 'Favourites' })).toBeVisible();
  await expect(toolbox(page).locator('.contextual-toolbox-group > summary', { hasText: /^\s*Rhythm\s*$/ })).toHaveCount(0);

  // Reset to default brings back the hidden group and removes the favourites.
  await toolbox(page).getByRole('button', { name: 'Customise toolbox' }).click();
  await dialog(page).getByRole('button', { name: 'Reset to default' }).click();
  await expect(toolbox(page).getByRole('group', { name: 'Favourites' })).toHaveCount(0);
  await expect(toolbox(page).locator('.contextual-toolbox-group > summary', { hasText: /^\s*Rhythm\s*$/ })).toHaveCount(1);
  await expect(dialog(page).getByRole('checkbox', { name: 'Show Rhythm' })).toBeChecked();
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toBeHidden();
  await context.close();
});

test('the customise button works on a phone, where the toolbox is a sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-tie.musicxml');
  const firstFret = shownScore(page).getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  const sheet = page.getByRole('complementary', { name: 'Editing tools' });
  await expect(sheet).toBeVisible();

  await sheet.getByRole('button', { name: 'Customise toolbox' }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('heading', { name: 'Tablature tools' })).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toBeHidden();
});
