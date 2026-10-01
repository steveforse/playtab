import { expect, test, type Page } from '@playwright/test';
import { enterEditMode } from './support/edit';

async function openRich(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: '＋ Import a tab' }).click();
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-rich.musicxml');
  const notation = page.getByTestId('notation');
  await expect(notation.locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  return notation;
}

test('the workbench: mode switch, context line, title menu and bottom-bar playback', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const notation = await openRich(page);
  // One title bar: the title opens the score's own actions.
  await page.getByLabel(/: score actions$/).click();
  await expect(page.getByRole('button', { name: 'Save a copy…' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discard unsaved changes…' })).toBeVisible();
  await page.getByLabel(/: score actions$/).click();
  const mode = page.getByRole('group', { name: 'Mode' });
  await expect(mode.getByRole('button', { name: 'Edit', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // The score drops its title block and tuning legend; the context line
  // names the part, tuning, meter and tempo.
  await expect(page.getByLabel('Score context')).toHaveText('Banjo · A4 D3 G3 B3 D4 · 4/4 · 96 BPM');
  await expect(notation.locator('svg text').filter({ hasText: 'Rich editor exercise' })).toHaveCount(0);
  await expect(page.locator('.wb-bottombar').getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.locator('.edit-titlebar').getByRole('button', { name: 'Play', exact: true })).toHaveCount(0);
  // Practice brings the paper presentation back.
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await expect(notation.locator('svg text').filter({ hasText: 'Rich editor exercise' })).toHaveCount(1);
  await expect(notation.locator('svg text').filter({ hasText: /=\s*D/ }).first()).toBeVisible();
});

test('the workbench: string buttons, hand buttons and a Properties panel that can be hidden', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const notation = await openRich(page);
  const fret = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  const box = (await fret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await expect(panel.getByRole('button', { name: 'String 3', exact: true })).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('workbench-1440.png') });
  // One click moves the note; Undo puts it back.
  await panel.getByRole('button', { name: 'String 2', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'String 2', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'String 3', exact: true })).toBeDisabled();
  await panel.getByRole('button', { name: 'Picking hand: I' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Picking hand set to I.' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Picking hand: I' })).toHaveAttribute('aria-pressed', 'true');

  // Hiding the panel gives the score the width, and is remembered.
  const width = (await notation.boundingBox())!.width;
  const toggle = page.getByRole('button', { name: 'Properties panel' });
  await toggle.click();
  await expect(panel).toHaveCount(0);
  await expect.poll(async () => (await notation.boundingBox())!.width).toBeGreaterThan(width + 200);
  await page.reload();
  await page.getByRole('button', { name: '＋ Import a tab' }).click();
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-rich.musicxml');
  await expect(notation.locator('svg text').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await expect(page.getByRole('complementary', { name: 'Properties' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Properties panel' }).click();
  await expect(page.getByRole('complementary', { name: 'Properties' })).toBeVisible();
});

for (const [name, width, height] of [['1100', 1100, 800], ['390', 390, 844]] as const) {
  test(`the workbench fits a ${name} px screen without sideways scrolling`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await openRich(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const toolbar = page.getByRole('toolbar', { name: 'Editing toolbar' });
    for (const menu of ['Note', 'Techniques', 'Measure', 'Text', 'Selection', 'Score']) {
      const box = (await toolbar.getByRole('button', { name: menu, exact: true }).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await expect(page.locator('.wb-bottombar').getByRole('button', { name: 'Play', exact: true })).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(`workbench-${name}.png`) });
  });
}
