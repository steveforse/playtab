import { openFile } from './support/file';
import { test, expect, type Page } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';
import { clickTool, editingSurfaceGroup, showSurface, toolPressed } from './support/tools';

// Drum staff, step 2 (docs/design/drum-notation.md): a drum part's hits are also drawn on a
// percussion staff while Notation is on, and the tab stays the staff that is edited.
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
  const status = page.getByRole('status', { name: 'Editor status' });
  await expect(status).toContainText('Drums added. Editing Drums.');

  const notation = page.getByTestId('notation');
  await notation.focus();
  await notation.press('ArrowRight');
  await notation.press('ArrowDown');
  const inspector = page.getByLabel('Selection inspector');
  await inspector.getByLabel('Drum').selectOption({ label: 'Acoustic Snare' });
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Acoustic Snare');
  return { notation, status };
}

test('draws a drum part on a percussion staff above its tab while Notation is on', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  const { notation, status } = await drumPartWithSnare(page);
  const before = await notation.locator('svg').first().evaluate(svg => svg.getBoundingClientRect().height);
  const surface = await editingSurfaceGroup(page);
  await surface.getByRole('button', { name: 'Notation', exact: true }).click();
  await expect(surface.getByRole('button', { name: 'Notation', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(surface.getByRole('button', { name: 'Tablature', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^View/ }).click();
  await expect.poll(async () => notation.locator('svg').first().evaluate(svg => svg.getBoundingClientRect().height)).toBeGreaterThan(before * 1.5);
  // Notation above tab: the snare's notehead sits higher on the page than the tab's fret number.
  const clefTop = (await notation.locator('svg text').filter({ hasText: /^[\uE0A2-\uE0A4]$/ }).first().boundingBox())!.y;
  const tabTop = (await notation.locator('svg text').filter({ hasText: /^0$/ }).first().boundingBox())!.y;
  expect(clefTop).toBeLessThan(tabTop);
  // A click on a hit on the percussion staff selects it, outlined on both staves.
  await notation.press('ArrowRight');
  await expect(status).toContainText('M2 B1');
  const head = notation.locator('svg text').filter({ hasText: /^[\uE0A2\uE0A3\uE0A4]$/ }).first();
  const box = await head.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.getByRole('button', { name: /^View/ }).click();
  await expect(surface.getByRole('button', { name: 'Notation', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^View/ }).click();
  await expect(status).toContainText('M1 B1');
  await expect(status).toContainText('Acoustic Snare');
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);
  // A mark set on the hit is drawn on the percussion staff.
  const accents = notation.locator('svg text').filter({ hasText: /^[\uE4A0\uE4A1]$/ });
  await expect(accents).toHaveCount(0);
  await clickTool(page, 'Accent', 'Articulation');
  await expect(page.getByText('Accent added.')).toBeVisible();
  await expect(accents).toHaveCount(1);
  // An empty spot on a line names the drum written there: the snare's line, in the next measure.
  await page.mouse.click(box!.x + box!.width / 2 + 105, box!.y + box!.height / 2);
  await expect(status).toContainText('M2 B1');
  await expect(page.getByLabel('Selection inspector').getByRole('button', { name: /^Add Acoustic Snare/ })).toBeVisible();
  await page.getByLabel('Selection inspector').getByRole('button', { name: /^Add Acoustic Snare/ }).click();
  await expect(status).toContainText('Acoustic Snare');
  await expect(notation.locator('svg text').filter({ hasText: /^[\uE0A2\uE0A3\uE0A4]$/ })).toHaveCount(2);
  // Turning it off takes the staff away again; the tab is untouched throughout.
  await page.getByRole('button', { name: /^View/ }).click();
  await surface.getByRole('button', { name: 'Notation', exact: true }).click();
  await expect.poll(async () => notation.locator('svg').first().evaluate(svg => svg.getBoundingClientRect().height)).toBeLessThan(before * 1.2);
});

test('drags a hit on the percussion staff up to another drum’s line', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  const { notation, status } = await drumPartWithSnare(page);
  await showSurface(page, 'Notation');
  const head = notation.locator('svg text').filter({ hasText: /^[\uE0A2\uE0A3\uE0A4]$/ }).first();
  await expect(head).toBeVisible();
  await page.waitForTimeout(1500);
  const box = (await head.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 8, { steps: 4 });
  await page.mouse.move(x, y - 16, { steps: 4 });
  await page.mouse.up();
  await expect(status).toContainText('Hi-Hat');
});

test('a notehead chosen for a hit is drawn on the percussion staff', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  const { notation } = await drumPartWithSnare(page);
  await showSurface(page, 'Notation');
  await page.waitForTimeout(1500);
  const glyphs = async () => (await notation.locator('svg text').allTextContents()).map(text => [...text].map(char => char.codePointAt(0)!.toString(16)).join(',')).filter(code => /^e0/.test(code));
  const before = await glyphs();
  await clickTool(page, 'X notehead', 'Notehead');
  await page.waitForTimeout(1500);
  const after = await glyphs();
  // The whole-note head becomes the X whole-note head.
  expect(before).toContain('e0a2');
  expect(after).toContain('e0a7');
  expect(after).not.toContain('e0a2');
});

test('writes a sticking R over a drum hit', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  const { notation, status } = await drumPartWithSnare(page);
  await expect(status).toContainText('Acoustic Snare');
  await showSurface(page, 'Notation');
  await clickTool(page, 'Sticking: right hand (R)', 'Sticking');
  await expect(page.getByText('Sticking R set.')).toBeVisible();
  await expect(await toolPressed(page, 'Sticking: right hand (R)', 'Sticking')).toBe('true');
  await expect(notation.locator('svg text').filter({ hasText: /^R$/ })).toHaveCount(1);
  await clickTool(page, 'Sticking: left hand (L)', 'Sticking');
  await expect(notation.locator('svg text').filter({ hasText: /^R$/ })).toHaveCount(0);
  await expect(notation.locator('svg text').filter({ hasText: /^L$/ })).toHaveCount(1);
});
