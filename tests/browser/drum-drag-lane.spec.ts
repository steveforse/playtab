import { showSurface } from './support/tools';
import { test, expect } from './fixtures';
import { drumPartWithSnare } from './support/notation-drums';
import { editFret, editorStatus } from './support/navigate';

// A hit dragged on the percussion staff to another drum on the same lane changes its fret, as
// one undo step (decision 61). A drag lands on the drum a lane plays open, so the low floor tom
// (key 41: the snare lane at fret 3, staff position 3) is dragged one staff space up onto the
// snare (key 38: that lane open, position 5). The floor tom hit is added at fret 3 on lane 2,
// since the Drum picker is gone.
// Known app bug: a drag from a percussion hit to another drum's line does nothing. The drag
// finds its drum from the same percussion-line mapping as the click (Player.tsx), which names
// no drum here, so the status bar stays on the hit's drum and no "Hit moved." appears.
test.fixme('dragging a hit to another drum on its lane changes the fret, and undo restores it', async ({ page }) => {
  const { notation } = await drumPartWithSnare(page);
  const status = editorStatus(page);
  await notation.focus();
  await editFret(page, 3);
  await expect(status).toContainText('Lane 2 · Fret 3 · Low Floor Tom');
  await showSurface(page, 'Notation');
  const head = notation.locator('svg text').filter({ hasText: /^[]$/ }).first();
  await expect(head).toBeVisible();
  await page.waitForTimeout(1500);
  const box = (await head.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 4, { steps: 4 });
  await page.mouse.move(x, y - 9, { steps: 4 });
  await page.mouse.up();
  await expect(status).toContainText('Hit moved.');
  await expect(status).toContainText('Lane 2 · Fret 0 · Acoustic Snare');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(status).toContainText('Low Floor Tom');
});
