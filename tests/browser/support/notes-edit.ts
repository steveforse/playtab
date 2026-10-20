import { expect, type Page } from '@playwright/test';
import { editorStatus, openScoreMenu } from './navigate';
import { shownScore } from './shown';

// An empty position offers "Add a note…" rather than "Edit fret…" in the score
// menu, which replaced the inspector's Add note button.
export async function expectAddNoteOffered(page: Page) {
  const menu = await openScoreMenu(page);
  await expect(menu.getByRole('menuitem', { name: 'Add a note…' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
}

// Moves the selected string with ArrowUp and ArrowDown, which the status bar
// reports as "String N" (the selected position keeps its measure and beat).
export async function selectString(page: Page, string: number) {
  const status = editorStatus(page);
  const notation = shownScore(page).getByTestId('notation');
  if (!await notation.evaluate(element => element.contains(document.activeElement))) await notation.focus();
  for (let step = 0; step < 12; step++) {
    const text = (await status.textContent()) ?? '';
    const current = /String (\d)/.exec(text);
    if (current && Number(current[1]) === string) return;
    if (!current) throw new Error(`No string is selected: ${text}`);
    await page.keyboard.press(Number(current[1]) < string ? 'ArrowDown' : 'ArrowUp');
    await expect(status, `moving to string ${string}`).not.toHaveText(text);
  }
  throw new Error(`String ${string} was not reached`);
}

// Clears a selected range (Escape), so the arrow keys move the cursor again.
export async function clearRange(page: Page) {
  const status = editorStatus(page);
  if (!/ selected/.test((await status.textContent()) ?? '')) return;
  await page.keyboard.press('Escape');
  await expect(status).not.toContainText(' selected');
}

// Extends the range from its start with Shift+ArrowRight until its end is the
// given measure and beat (the status reads "M1 B1 – M2 B3 selected"). Once the
// range covers whole measures it reads "Measures 1–N selected" instead.
export async function extendRangeTo(page: Page, measure: number, beat: number) {
  const status = editorStatus(page);
  for (let step = 0; step < 2048; step++) {
    const text = (await status.textContent()) ?? '';
    if (text.includes(`– M${measure} B${beat} selected`) || text.includes(`Measures 1–${measure} selected`)) return;
    await page.keyboard.press('Shift+ArrowRight');
    await expect(status, `extending the range to measure ${measure} beat ${beat}`).not.toHaveText(text);
  }
  throw new Error(`The range did not reach measure ${measure} beat ${beat}`);
}
