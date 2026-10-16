import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';

test('UI-04 uses the practice range highlight for edit selections by beat and measure', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const zeros = notation.locator('svg text').filter({ hasText: /^0$/ });
  await expect(zeros.first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await zeros.first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const summary = page.getByLabel('Selection inspector');

  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(summary).toHaveText('M1 B1 – M1 B3 selected');
  const highlight = notation.locator('.at-selection > *');
  await expect(highlight).toHaveCount(1);
  const band = (await highlight.boundingBox())!;
  expect(band.height).toBeGreaterThan(box.height * 3);

  await page.keyboard.press('Control+Shift+ArrowRight');
  await expect(summary).toHaveText('Measure 1 selected');
  await page.keyboard.press('Control+Shift+ArrowRight');
  await expect(summary).toHaveText('Measures 1–2 selected');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(summary).toContainText('M1 B1 – M2 B');

  await page.keyboard.press('Escape');
  await expect(summary).not.toContainText('selected');
  await expect(highlight).toHaveCount(0);

  await page.keyboard.press('Control+a');
  await expect(summary).toHaveText('Measures 1–4 selected');
});

test('clears a practice range highlight when entering edit mode', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const notes = notation.locator('svg text').filter({ hasText: /^0$/ });
  await expect(notes.nth(2)).toBeVisible({ timeout: 45000 });
  const first = (await notes.first().boundingBox())!;
  const third = (await notes.nth(2).boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(third.x + third.width / 2, third.y + third.height / 2, { steps: 4 });
  await page.mouse.up();
  const practiceHighlight = notation.locator('.at-selection > *');
  await expect(practiceHighlight).toHaveCount(1);

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(practiceHighlight).toHaveCount(0);
  await expect(notation.locator('.editor-playback-selection')).toHaveCount(0);
});

test('hides the practice measure cursor while editing', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const notes = notation.locator('svg text').filter({ hasText: /^0$/ });
  await expect(notes.first()).toBeVisible({ timeout: 45000 });
  const note = (await notes.first().boundingBox())!;
  await page.mouse.click(note.x + note.width / 2, note.y + note.height / 2);

  const measureCursor = notation.locator('.at-cursor-bar');
  await expect.poll(() => measureCursor.evaluate(element => getComputedStyle(element).backgroundColor))
    .not.toBe('rgba(0, 0, 0, 0)');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect.poll(() => measureCursor.evaluate(element => getComputedStyle(element).backgroundColor))
    .toBe('rgba(0, 0, 0, 0)');
});

test('UI-04 clicking above the staff selects the measure and Shift-click extends by measure', async ({ page }) => {
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const frets = notation.locator('svg text').filter({ hasText: /^[0-9]$/ });
  await expect(frets.first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  // Edit mode drops the score's title block, so the notes move up once.
  await expect(page.locator('.paper-topline')).toHaveCount(0);
  let settled = -1;
  await expect.poll(async () => {
    const y = (await frets.first().boundingBox())?.y ?? -1;
    const same = y === settled;
    settled = y;
    return same && y > 0;
  }, { intervals: [250] }).toBe(true);
  const boxes = (await frets.evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })));
  const top = Math.min(...boxes.map(item => item.y));
  const twos = notation.locator('svg text').filter({ hasText: /^2$/ });
  const measureTwo = (await twos.first().boundingBox())!;
  await page.mouse.click(measureTwo.x + measureTwo.width / 2, top - 16);
  const summary = page.getByLabel('Selection inspector');
  await expect(summary).toHaveText('Measure 2 selected');

  const first = (await frets.first().boundingBox())!;
  await page.keyboard.down('Shift');
  await page.mouse.click(first.x + first.width / 2, top - 16);
  await page.keyboard.up('Shift');
  await expect(summary).toHaveText('Measures 1–2 selected');
});
