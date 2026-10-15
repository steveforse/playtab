import { editingSurfaceGroup } from './support/tools';
import { test, expect, type Page } from './fixtures';
import { openFile } from './support/file';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';

// A hit dragged on the percussion staff to another drum on the same lane changes its fret, as
// one undo step (decision 61). A drag lands on the drum a lane plays open, so the low floor tom
// (key 41: the snare lane at fret 3, staff position 3) is dragged one staff space up onto the
// snare (key 38: that lane open, position 5).
async function drumPartWithSnare(page: Page) {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await expect(page.locator('.edit-parts').getByRole('region', { name: 'Parts' })).toBeVisible({ timeout: 30000 });
  await enterEditMode(page);
  await runCommand(page, 'Parts…');
  const partsList = page.getByRole('dialog', { name: 'Parts' });
  await partsList.getByRole('button', { name: '＋ Add part…' }).click();
  const add = page.getByRole('dialog', { name: 'Add part' });
  await add.getByLabel('Instrument').selectOption('drums');
  await add.getByRole('button', { name: 'Add part' }).click();
  await partsList.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('group', { name: 'Edit a part' }).locator('[aria-current="true"]')).toContainText('Drums');
  const notation = page.getByTestId('notation');
  await notation.focus();
  await notation.press('ArrowRight');
  await notation.press('ArrowDown');
  const inspector = page.getByLabel('Selection inspector');
  await inspector.getByLabel('Drum').selectOption({ label: 'Acoustic Snare' });
  const status = page.getByRole('status', { name: 'Editor status' });
  await expect(status).toContainText('Acoustic Snare');
  return { notation, status, inspector };
}

test('dragging a hit to another drum on its lane changes the fret, and undo restores it', async ({ page }) => {
  const { notation, status, inspector } = await drumPartWithSnare(page);
  await inspector.getByLabel('Drum').selectOption({ label: 'Low Floor Tom' });
  await expect(status).toContainText('L2 · fret 3');
  await (await editingSurfaceGroup(page)).getByRole('button', { name: 'Show both', exact: true }).click();
  const head = notation.locator('svg text').filter({ hasText: /^[\uE0A2\uE0A3\uE0A4]$/ }).first();
  await expect(head).toBeVisible();
  await page.waitForTimeout(1500);
  const box = (await head.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 4, { steps: 4 });
  await page.mouse.move(x, y - 8, { steps: 4 });
  await page.mouse.up();
  await expect(status).toContainText('Hit moved.');
  await expect(status).toContainText('L2 · fret 0');
  await expect(inspector.getByLabel('Drum')).toHaveValue('38');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(status).toContainText('Low Floor Tom');
});
