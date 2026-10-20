import { expect, type Page } from '@playwright/test';
import { shownScore } from './shown';
import { editorStatus, selectPosition } from './navigate';

// Where the status bar says the selection is. Measure and beat are null when
// nothing is selected; string is null on a measure or beat without a string.
export async function currentPosition(page: Page) {
  const text = (await editorStatus(page).textContent()) ?? '';
  const at = /Measure (\d+) · Beat (\d+)/.exec(text);
  const string = /(?:String|Lane) (\d+)/.exec(text);
  return { measure: at ? Number(at[1]) : null, beat: at ? Number(at[2]) : null, string: string ? Number(string[1]) : null };
}

// The number of beats in a measure, counted by walking the selection across
// it with the arrow keys. The selection goes back to where it was.
export async function beatCount(page: Page, measure: number) {
  const start = await currentPosition(page);
  await selectPosition(page, measure, 1);
  let count = 1;
  for (;;) {
    const text = (await editorStatus(page).textContent()) ?? '';
    await page.keyboard.press('ArrowRight');
    // Past the last beat of the score the arrow key moves nothing, which ends the count.
    const moved = await expect(editorStatus(page)).not.toHaveText(text, { timeout: 500 }).then(() => true, () => false);
    if (!moved) break;
    const now = await currentPosition(page);
    if (now.measure !== measure) break;
    count = now.beat ?? count;
  }
  if (start.measure !== null && start.beat !== null) await selectPosition(page, start.measure, start.beat);
  return count;
}

// Moves the selection to a string with the arrow keys, keeping the beat.
export async function selectString(page: Page, string: number) {
  const notation = shownScore(page).getByTestId('notation');
  if (!await notation.evaluate(element => element.contains(document.activeElement))) await notation.focus();
  for (let step = 0; step < 16; step++) {
    const current = (await currentPosition(page)).string;
    if (current === string) return;
    const text = (await editorStatus(page).textContent()) ?? '';
    // With no string selected yet (a measure or a beat), the first arrow picks one.
    await page.keyboard.press(current === null || current > string ? 'ArrowUp' : 'ArrowDown');
    await expect(editorStatus(page)).not.toHaveText(text);
  }
  throw new Error(`String ${string} was not reached`);
}

// The number of measures in the score, found by walking every beat with the
// arrow keys from the first one. The selection goes back to where it was.
export async function measureCount(page: Page) {
  const start = await currentPosition(page);
  await selectPosition(page, 1, 1);
  let last = 1;
  for (;;) {
    const text = (await editorStatus(page).textContent()) ?? '';
    await page.keyboard.press('ArrowRight');
    // Past the last beat of the score the arrow key moves nothing, which ends the count.
    const moved = await expect(editorStatus(page)).not.toHaveText(text, { timeout: 500 }).then(() => true, () => false);
    if (!moved) break;
    last = (await currentPosition(page)).measure ?? last;
  }
  if (start.measure !== null && start.beat !== null) await selectPosition(page, start.measure, start.beat);
  return last;
}

// Whether a command is offered as a button right now, in the editing toolbar
// or the contextual palette. Unlike hasCommand it does not open ribbon menus:
// the redesign left the technique menu out of the toolbar.
export async function offersButton(page: Page, name: string) {
  const toolbar = page.getByRole('toolbar', { name: 'Editing toolbar' }).getByRole('button', { name, exact: true });
  const palette = shownScore(page).getByRole('complementary', { name: 'Editing tools' }).getByRole('button', { name, exact: true });
  return await toolbar.count() + await palette.count() > 0;
}

// Puts keyboard focus on the score, where the arrow keys and Shift+F10 act on
// the selection. Used after a dialog hands focus back elsewhere.
export async function focusScore(page: Page) {
  await shownScore(page).getByTestId('notation').focus();
}
