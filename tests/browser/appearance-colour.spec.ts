import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { resetAppearance, storeAppearance } from './support/appearance';
import { enterEditMode } from './support/edit';

// These tests store a colour mode on the suite's shared account; the reset
// leaves every later spec on the defaults it was written for.
test.afterEach(async ({ page }) => { await resetAppearance(page); });

// The rendered score SVG is alphaTab's own; its ink is checked through the
// resources colours in the unit tests, so the audit covers the interface.
async function contrastViolations(page: Page) {
  const results = await new AxeBuilder({ page }).exclude('[data-testid="notation"] svg').analyze();
  return results.violations
    .filter(violation => violation.id === 'color-contrast')
    .map(violation => violation.nodes.map(node => `${node.target.join(' ')} ${node.failureSummary ?? ''}`).join(' | '));
}

const scoreTextFills = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('.at-surface text')].map(text => getComputedStyle(text).fill));

test('the stored colour mode is applied before the first paint and passes axe', async ({ page }) => {
  await storeAppearance(page, { colorMode: 'dark' });
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  expect(await page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  expect(await contrastViolations(page)).toEqual([]);
});

test('the colour mode control repaints the interface and the score', async ({ page }) => {
  await storeAppearance(page, {});
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  expect(await page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('light');
  const lightFills = await scoreTextFills(page);
  expect(lightFills).toContain('rgb(0, 0, 0)');

  await page.getByRole('button', { name: 'Appearance' }).click();
  const dialog = page.getByRole('dialog', { name: 'Appearance' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Dark').check();

  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  // The score's own ink: main glyphs, bar numbers and barlines from the dark palette.
  await expect.poll(() => scoreTextFills(page), { timeout: 30000 }).toEqual(
    expect.arrayContaining(['rgb(232, 239, 236)', 'rgb(255, 156, 134)']),
  );
  expect(await contrastViolations(page)).toEqual([]);
});

test('the editor passes axe in dark mode', async ({ page }) => {
  await storeAppearance(page, { colorMode: 'dark' });
  const firstFret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  expect(await contrastViolations(page)).toEqual([]);
});

test('print stays light whatever the screen mode', async ({ page }) => {
  await storeAppearance(page, { colorMode: 'dark' });
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  expect(await page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.score-paper-paginated, .score-paper').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});
