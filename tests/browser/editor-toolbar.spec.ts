import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';

test('UI-02 the structural ribbon stays compact while the contextual toolbox runs editing commands', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg').first()).toBeVisible({ timeout: 45000 });
  await expect(page.locator('.edit-ribbon')).toHaveCount(0);
  await expect(page.locator('.edit-save-pill')).toHaveCount(0);
  await enterEditMode(page);
  const toolbar = page.getByRole('toolbar', { name: 'Editing toolbar' });
  await expect(page.getByRole('button', { name: 'Keyboard shortcuts' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Score', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Note input', exact: true })).toHaveCount(0);
  await page.getByRole('menuitem', { name: /Keyboard help/ }).click();
  const keyboardHelp = page.getByRole('dialog', { name: 'Keyboard help' });
  await expect(keyboardHelp).toBeVisible();
  await expect.poll(async () => (await keyboardHelp.boundingBox())!.width).toBeGreaterThan(700);
  const modifier = await page.evaluate(() => /mac|iphone|ipad|ipod/i.test(navigator.platform) ? 'Cmd' : 'Ctrl');
  await expect(keyboardHelp.getByText(`${modifier}+S`, { exact: true })).toBeVisible();
  await keyboardHelp.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /^View/ }).click();
  const surface = page.getByRole('group', { name: 'Editing surface' });
  await surface.getByRole('button', { name: 'Notation', exact: true }).click();
  await expect(surface.getByRole('button', { name: 'Notation', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(surface.getByRole('button', { name: 'Tablature', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const noteheads = notation.locator('svg text').filter({ hasText: /^$/ });
  await expect(noteheads.first()).toBeVisible({ timeout: 20000 });
  const toolbox = page.getByRole('complementary', { name: 'Editing tools' });
  await expect(toolbar).toBeVisible();
  const view = page.getByRole('button', { name: /^View/ });
  await expect(view).toBeVisible();
  await expect.poll(() => page.locator('.edit-titlebar-commandbar .editor-toolbar-group').first()
    .evaluate(element => getComputedStyle(element).borderLeftWidth)).toBe('1px');
  await expect(page.locator('.wb-mode')).toBeVisible();
  await page.getByLabel('Profile menu').click();
  const signOut = page.getByRole('button', { name: 'Sign out', exact: true });
  await expect(signOut).toHaveClass(/wb-profile-signout/);
  await expect(signOut.locator('svg')).toBeVisible();
  await expect(toolbox).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Techniques', exact: true })).toHaveCount(0);
  await expect(toolbox.getByRole('group', { name: 'Connections' }).getByRole('button', { name: 'Tie' })).toBeDisabled();
  await expect(toolbox.getByRole('group', { name: 'Connections' }).getByRole('button', { name: 'Tie' })).toHaveAttribute('data-tooltip', 'Tie — Select a note first');
  const point = await noteheads.first().evaluate(element => {
    const text = element as SVGTextElement;
    const x = Number(text.getAttribute('x')) + text.getBBox().width / 2;
    const y = Number(text.getAttribute('y'));
    const matrix = text.getScreenCTM()!;
    return { x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f };
  });
  await page.mouse.click(point.x, point.y);
  const rhythm = toolbox.getByRole('group', { name: 'Rhythm' });
  await expect(rhythm.getByRole('button', { name: '1/8 duration' })).toHaveAttribute('aria-pressed', 'true');
  await rhythm.getByRole('button', { name: '1/16 duration' }).click();
  await expect(rhythm.getByRole('button', { name: '1/16 duration' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rhythm.getByRole('button', { name: '1/8 duration' })).toHaveAttribute('aria-pressed', 'true');
});

test('UI-02 the contextual toolbox and structural ribbon fit on a phone without widening the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('notation').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  const toolbar = page.getByRole('toolbar', { name: 'Editing toolbar' });
  await expect(toolbar).toBeVisible();
  for (const menu of ['Note', 'Measure', 'Text', 'Selection', 'Score']) {
    const box = (await toolbar.getByRole('button', { name: menu, exact: true }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  const toolbox = page.getByRole('complementary', { name: 'Editing tools' });
  await expect(toolbox).toBeVisible();
  const toolsBox = (await toolbox.boundingBox())!;
  expect(toolsBox.x).toBeGreaterThanOrEqual(0);
  expect(toolsBox.x + toolsBox.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
