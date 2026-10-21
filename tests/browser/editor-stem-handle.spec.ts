import { expect, test, type Page } from './fixtures';
import { enterEditMode } from './support/edit';
import { editingSurfaceGroup, showSurface } from './support/tools';

// The stem length handle (decision 68): a drag on the square at a selected beat's stem end lengthens or
// shortens the stem in half staff spaces, as one undo step, and the staff makes room for it.
async function showNotation(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await (await editingSurfaceGroup(page)).getByRole('button', { name: 'Notation', exact: true }).click();
  await showSurface(page, 'Notation');
  await page.waitForTimeout(1000);
}

// The first beat's notehead in the demo tune: its beam's first note, which has a stem.
async function selectFirstBeat(page: Page) {
  const notation = page.getByTestId('notation');
  await notation.click({ position: { x: 126, y: 104 } });
  await expect(page.getByRole('button', { name: 'Stem length handle' })).toBeVisible();
}

test('dragging the stem length handle lengthens the stem and undo takes it back', async ({ page }) => {
  await showNotation(page);
  await selectFirstBeat(page);
  const notation = page.getByTestId('notation');
  const before = (await notation.boundingBox())!.height;
  const handle = page.getByRole('button', { name: 'Stem length handle' });
  const box = (await handle.boundingBox())!;
  // A 24 px target, as WCAG 2.5.8 asks.
  expect(box.width).toBeGreaterThanOrEqual(24);
  expect(box.height).toBeGreaterThanOrEqual(24);
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y - 40, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('Stem length set.')).toBeVisible();
  await expect.poll(async () => (await notation.boundingBox())!.height, { timeout: 10000 }).toBeGreaterThan(before + 10);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText('Stem length set.')).toHaveCount(0);
  // The drag was one step: undone, Redo has it back and Undo has nothing left.
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('Escape cancels a drag of the stem length handle', async ({ page }) => {
  await showNotation(page);
  await selectFirstBeat(page);
  const notation = page.getByTestId('notation');
  const before = (await notation.boundingBox())!.height;
  const box = (await page.getByRole('button', { name: 'Stem length handle' }).boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y - 40, { steps: 8 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForTimeout(500);
  await expect(page.getByText('Stem length set.')).toHaveCount(0);
  expect(Math.abs((await notation.boundingBox())!.height - before)).toBeLessThan(3);
});

test('the handle is only offered for one beat, not a range', async ({ page }) => {
  await showNotation(page);
  await selectFirstBeat(page);
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByRole('button', { name: 'Stem length handle' })).toHaveCount(0);
});

// Undo and redo change the score, never the view (decision 69): the surface and the selection stay.
test('undo keeps the editing surface and the selection', async ({ page }) => {
  await showNotation(page);
  await selectFirstBeat(page);
  const handle = page.getByRole('button', { name: 'Stem length handle' });
  const box = (await handle.boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y - 30, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('Stem length set.')).toBeVisible();
  const status = page.getByRole('status', { name: 'Editor status' });
  const selected = await status.textContent();
  // The user moves to tablature after the edit.
  await showSurface(page, 'Tablature');
  const pressed = async (name: 'Notation' | 'Tablature') => (await editingSurfaceGroup(page)).getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
  expect(await pressed('Tablature')).toBe('true');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeEnabled();
  expect(await pressed('Tablature')).toBe('true');
  expect(await pressed('Notation')).toBe('false');
  // The selection is where it was (the status names the beat; the message after it is the undo's own).
  expect(await status.textContent()).toContain(selected!.split('Stem length set.')[0]);
});
