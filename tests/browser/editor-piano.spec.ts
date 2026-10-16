import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';

test('the piano keyboard, toggled from the Score menu, enters a note at the selected beat', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);

  await expect(page.getByRole('group', { name: 'Piano keyboard' })).toHaveCount(0);
  await runCommand(page, 'Piano keyboard');
  const keyboard = page.getByRole('group', { name: 'Piano keyboard' });
  await expect(keyboard).toBeVisible();

  const fret = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await fret.waitFor();
  const box = (await fret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await keyboard.getByRole('button', { name: 'Enter D4', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('fret');

  // Toggling the menu item again hides the keyboard.
  await runCommand(page, 'Piano keyboard');
  await expect(keyboard).toHaveCount(0);
});

test('the fingerboard enters a note at the selected beat and replaces the piano keyboard', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);

  await runCommand(page, 'Piano keyboard');
  await expect(page.getByRole('group', { name: 'Piano keyboard' })).toBeVisible();
  await runCommand(page, 'Fingerboard');
  await expect(page.getByRole('group', { name: 'Piano keyboard' })).toHaveCount(0);
  const board = page.getByRole('group', { name: 'Fingerboard' });
  await expect(board).toBeVisible();

  const fret = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await fret.waitFor();
  const box = (await fret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(board.locator('.fingerboard-cell.is-selected').first()).toBeVisible();

  await board.getByRole('button', { name: 'String 1, fret 2', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('fret 2');
  await expect(board.getByRole('button', { name: 'String 1, fret 2, in selected beat' })).toHaveClass(/is-selected/);
});

test('the fingerboard uses the space beside the score when Properties is hidden', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('notation').locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await runCommand(page, 'Fingerboard');

  const board = page.locator('.entry-column');
  await expect(board).toBeVisible();
  const barCoversRightEdge = () => page.locator('.wb-bottombar').evaluate(element => {
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(window.innerWidth - 2, box.top + 2);
    return Math.abs(box.right - window.innerWidth) <= 1 && hit?.closest('.wb-bottombar') === element;
  });
  await expect.poll(barCoversRightEdge).toBe(true);

  const propertiesToggle = page.getByRole('button', { name: 'Properties panel' });
  await expect(propertiesToggle).toHaveAttribute('aria-pressed', 'true');
  expect(await page.locator('.wb-bottombar').evaluate(element => Number(getComputedStyle(element).zIndex)))
    .toBeGreaterThan(Number(await page.locator('.edit-properties').evaluate(element => getComputedStyle(element).zIndex)));
  expect(await page.locator('.wb-bottombar').evaluate(element => Number(getComputedStyle(element).zIndex)))
    .toBeGreaterThan(Number(await board.evaluate(element => getComputedStyle(element).zIndex)));
  await propertiesToggle.click();

  await expect.poll(async () => {
    const box = await board.boundingBox();
    return Math.round(page.viewportSize()!.width - box!.x - box!.width);
  }).toBe(0);
  await expect.poll(() => page.locator('.shell main').evaluate(element =>
    Math.round(parseFloat(getComputedStyle(element).paddingRight)))).toBe(180);
  await expect.poll(barCoversRightEdge).toBe(true);
});
