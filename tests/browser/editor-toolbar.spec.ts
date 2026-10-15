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
  await page.getByRole('button', { name: /^View/ }).click();
  await page.getByRole('group', { name: 'Editing surface' }).getByRole('button', { name: 'Notation', exact: true }).click();
  const noteheads = notation.locator('svg text').filter({ hasText: /^$/ });
  await expect(noteheads.first()).toBeVisible({ timeout: 20000 });
  const toolbox = page.getByRole('complementary', { name: 'Editing tools' });
  await expect(toolbar).toBeVisible();
  const view = page.getByRole('button', { name: /^View/ });
  await expect(view).toBeVisible();
  await expect(page.locator('.wb-mode')).toBeVisible();
  const signOut = page.getByRole('button', { name: 'Sign out', exact: true });
  await expect(signOut).toHaveClass(/primary/);
  await expect(signOut.locator('svg')).toBeVisible();
  await expect(toolbox).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Techniques', exact: true })).toHaveCount(0);
  await expect(toolbox.getByRole('group', { name: 'Connections' }).getByRole('button', { name: 'Tie' })).toBeDisabled();
  await expect(toolbox.getByRole('group', { name: 'Connections' }).getByRole('button', { name: 'Tie' })).toHaveAttribute('title', 'Tie — Select a note first');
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
