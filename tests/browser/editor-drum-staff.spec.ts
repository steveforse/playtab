import { test, expect } from './fixtures';
import { clickTool, editingSurfaceGroup, showSurface, toolPressed } from './support/tools';
import { drumPartWithSnare } from './support/notation-drums';
import { editFret, openScoreMenu, selectPosition } from './support/navigate';

// Drum staff, step 2 (docs/design/drum-notation.md): a drum part's hits are also drawn on a
// percussion staff while Notation is on, and the tab stays the staff that is edited.
// The hits are added with the score's "Add a note…" dialog on the snare lane (fret 0), since the
// Drum picker is gone.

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
  const clefTop = (await notation.locator('svg text').filter({ hasText: /^[-]$/ }).first().boundingBox())!.y;
  const tabTop = (await notation.locator('svg text').filter({ hasText: /^0$/ }).first().boundingBox())!.y;
  expect(clefTop).toBeLessThan(tabTop);
  // A click on a hit on the percussion staff selects it, outlined on both staves.
  await notation.press('ArrowRight');
  await expect(status).toContainText('Measure 2 · Beat 1');
  const head = notation.locator('svg text').filter({ hasText: /^[]$/ }).first();
  const box = await head.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.getByRole('button', { name: /^View/ }).click();
  await expect(surface.getByRole('button', { name: 'Notation', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^View/ }).click();
  await expect(status).toContainText('Measure 1 · Beat 1');
  await expect(status).toContainText('Acoustic Snare');
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);
  // A mark set on the hit is drawn on the percussion staff.
  const accents = notation.locator('svg text').filter({ hasText: /^[]$/ });
  await expect(accents).toHaveCount(0);
  await clickTool(page, 'Accent', 'Articulation');
  await expect(page.getByText('Accent added.')).toBeVisible();
  await expect(accents).toHaveCount(1);
  // A second snare hit in the next measure, on the snare's lane.
  await selectPosition(page, 2, 1);
  await editFret(page, 0);
  await expect(status).toContainText('Measure 2 · Beat 1 · Lane 2');
  await expect(status).toContainText('Acoustic Snare');
  await expect(notation.locator('svg text').filter({ hasText: /^[]$/ })).toHaveCount(2);
  // Turning it off takes the staff away again; the tab is untouched throughout.
  await page.getByRole('button', { name: /^View/ }).click();
  await surface.getByRole('button', { name: 'Notation', exact: true }).click();
  await expect.poll(async () => notation.locator('svg').first().evaluate(svg => svg.getBoundingClientRect().height)).toBeLessThan(before * 1.2);
});

// Known app bug: a click on an empty spot of a percussion line should name the drum written there,
// and the score menu then offers "Add <drum>" under "Add written pitch" (drum-notation.md step 4).
// On main the click on the snare's line (measure 2, beat 1) leaves the status bar on the lane with
// no drum named ("Drums: Measure 2 · Beat 1 · Lane 1 · whole rest"), and the menu has no such group.
// Fixme until a percussion-line click sets the drum.
test.fixme('an empty spot on a percussion line offers Add <drum> for the drum written there', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  const { notation, status } = await drumPartWithSnare(page);
  await showSurface(page, 'Notation');
  const head = notation.locator('svg text').filter({ hasText: /^[\uE0A2\uE0A3\uE0A4]$/ }).first();
  await expect(head).toBeVisible();
  const box = (await head.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2 + 105, box.y + box.height / 2);
  await expect(status).toContainText('Measure 2 · Beat 1');
  const menu = await openScoreMenu(page);
  await menu.getByRole('menuitem', { name: 'Add written pitch' }).click();
  await page.getByRole('menuitem', { name: /^Add Acoustic Snare · fret 0$/ }).click();
  await expect(status).toContainText('Measure 2 · Beat 1 · Lane 2 · Fret 0 · Acoustic Snare');
});

// Known app bug: a drag from a percussion hit to another drum's line does nothing. The drag
// finds its drum from the same percussion-line mapping as the click (Player.tsx), which names
// no drum here, so the status bar stays on the hit's drum and no "Hit moved." appears.
test.fixme('drags a hit on the percussion staff up to another drum’s line', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  const { notation, status } = await drumPartWithSnare(page);
  await showSurface(page, 'Notation');
  const head = notation.locator('svg text').filter({ hasText: /^[]$/ }).first();
  await expect(head).toBeVisible();
  await page.waitForTimeout(1500);
  const box = (await head.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 9, { steps: 4 });
  await page.mouse.move(x, y - 18, { steps: 4 });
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

// The Drum palette (drum parts only): a ghost note draws its head in parentheses.
test('a ghost note draws its notehead in parentheses, and again takes them off', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  const { notation, status } = await drumPartWithSnare(page);
  await showSurface(page, 'Notation');
  await expect(notation.locator('svg text').filter({ hasText: /^[]$/ }).first()).toBeVisible();
  // alphaTab draws each parenthesis as a small path either side of the head.
  const parens = () => notation.locator('svg path').count();
  const before = await parens();
  await clickTool(page, 'Ghost note (in parentheses)', 'Drum');
  await expect(page.getByText('Ghost note set.')).toBeVisible();
  await expect(await toolPressed(page, 'Ghost note (in parentheses)', 'Drum')).toBe('true');
  await expect.poll(parens).toBe(before + 2);
  await clickTool(page, 'Ghost note (in parentheses)', 'Drum');
  await expect(page.getByText('Ghost note cleared.')).toBeVisible();
  await expect.poll(parens).toBe(before);
  await expect(status).toContainText('Acoustic Snare');
});

// The Drum palette's buzz roll (alphaTab draws it as SMuFL's buzz-roll glyph, E22A).
test('a buzz roll is drawn on a drum hit', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  const { notation } = await drumPartWithSnare(page);
  await showSurface(page, 'Notation');
  const buzz = notation.locator('svg text').filter({ hasText: new RegExp(String.fromCodePoint(0xE22A)) });
  await expect(buzz).toHaveCount(0);
  await clickTool(page, 'Buzz roll', 'Drum');
  await expect(page.getByText('Buzz roll added.')).toBeVisible();
  await expect(buzz).toHaveCount(1);
  await expect(await toolPressed(page, 'Buzz roll', 'Drum')).toBe('true');
  await clickTool(page, 'Buzz roll', 'Drum');
  await expect(page.getByText('Buzz roll removed.')).toBeVisible();
  await expect(buzz).toHaveCount(0);
});

