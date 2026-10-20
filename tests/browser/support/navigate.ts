import { expect, type Page } from '@playwright/test';
import { shownScore } from './shown';

// The 2026-10-16 editor redesign removed the Properties panel, with its
// measure and beat pickers and its fret field. These helpers reach the same
// places the way a player now does: with the arrow keys, the status bar and
// the score's context menu.

// The bottom status bar, which names the selection as
// "Measure 1 · Beat 3 · String 1 · Fret 0 · D4 · 1/8" (or "Lane 2" on drums).
export const editorStatus = (page: Page) => page.getByRole('status', { name: 'Editor status' });

// The status bar's text for a selected position.
export function positionText(measure: number, beat: number, string?: number, lane = false) {
  return [`Measure ${measure}`, `Beat ${beat}`, ...(string === undefined ? [] : [`${lane ? 'Lane' : 'String'} ${string}`])].join(' · ');
}

// Moves the selection to a measure and beat with the arrow keys, keeping the
// selected string. The first arrow selects the first beat when nothing is.
export async function selectPosition(page: Page, measure: number, beat: number) {
  const status = editorStatus(page);
  const notation = shownScore(page).getByTestId('notation');
  if (!await notation.evaluate(element => element.contains(document.activeElement))) await notation.focus();
  for (let step = 0; step < 2048; step++) {
    const text = (await status.textContent()) ?? '';
    const at = /Measure (\d+) · Beat (\d+)/.exec(text);
    const current = at ? [Number(at[1]), Number(at[2])] : null;
    if (current && current[0] === measure && current[1] === beat) return;
    const forward = !current || current[0] < measure || (current[0] === measure && current[1] < beat);
    await page.keyboard.press(forward ? 'ArrowRight' : 'ArrowLeft');
    // A move that changes nothing means the position is past either end of the score.
    await expect(status, `moving towards measure ${measure} beat ${beat}`).not.toHaveText(text);
  }
  throw new Error(`Measure ${measure} beat ${beat} was not reached`);
}

// Opens the score's context menu for the selection from the keyboard.
export async function openScoreMenu(page: Page) {
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Score actions' });
  await expect(menu).toBeVisible();
  return menu;
}

// Sets the selected position's fret through the context menu's Edit fret
// dialog (Add a note… on an empty position). Returns the dialog, still open
// when the fret is refused.
export async function editFret(page: Page, fret: number | string) {
  const menu = await openScoreMenu(page);
  await menu.getByRole('menuitem', { name: /^(Edit fret|Add a note)…/ }).click();
  const dialog = shownScore(page).getByRole('dialog', { name: 'Edit fret' });
  await dialog.getByLabel('Fret').fill(String(fret));
  await dialog.getByRole('button', { name: 'Apply' }).click();
  return dialog;
}
