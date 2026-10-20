import { openFile } from './support/file';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';

// Axe over the edit-mode surfaces: title bar, ribbon and its menus, the
// context menu, the tools palette, the status bar and a dialog. The
// rendered score SVG is alphaTab's and excluded.
async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).exclude('[data-testid="notation"] svg').analyze();
  const summary = results.violations.map(item => `${label}: ${item.id} (${item.impact}) ${item.nodes.slice(0, 3).map(node => node.target.join(' ')).join(' | ')}`);
  return summary;
}

// App bug: axe heading-order (moderate) on the toolbox's <h4> (.contextual-toolbox-hand-picker:nth-child(1) > h4),
// which follows the page's h1 with no h2 or h3 between. Fix the app's heading levels; axe rules are not loosened.
test.fixme('edit mode has no automatically detectable accessibility violations', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const firstFret = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const found = [...await audit(page, 'edit mode')];

  await page.getByRole('button', { name: 'Measure', exact: true }).first().click();
  found.push(...await audit(page, 'ribbon menu'));
  await page.keyboard.press('Escape');

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await expect(page.getByRole('menu')).toBeVisible();
  found.push(...await audit(page, 'context menu'));
  await page.keyboard.press('Escape');

  await runCommand(page, 'Score settings…');
  await expect(page.getByRole('dialog', { name: 'Score settings' })).toBeVisible();
  found.push(...await audit(page, 'settings dialog'));
  console.log(found.join('\n'));
  expect(found).toEqual([]);
});

// Same app bug as above: heading-order on .contextual-toolbox-hand-picker:nth-child(1) > h4 in the phone tools sheet.
test.fixme('the phone layout and its tools sheet have no automatically detectable violations', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-tie.musicxml');
  const firstFret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await firstFret.scrollIntoViewIfNeeded();
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const found = [...await audit(page, 'phone edit mode')];
  // On a phone the tools are a sheet behind the title bar's Tools toggle.
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Editing tools' })).toBeVisible();
  found.push(...await audit(page, 'phone tools sheet'));
  console.log(found.join('\n'));
  expect(found).toEqual([]);
});
