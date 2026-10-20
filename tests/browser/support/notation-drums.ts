import { expect, type Page } from '@playwright/test';
import { openFile } from './file';
import { enterEditMode } from './edit';
import { editFret, editorStatus } from './navigate';
import { runCommand } from './ribbon';

// Drum parts for the notation specs. The Drum picker is gone: a hit is added with the score's
// "Add a note…" (or "Edit fret…") dialog on the drum's lane, where the fret picks the drum
// (lane 2 is the snare: fret 0 Acoustic Snare, fret 2 Electric Snare, fret 3 Low Floor Tom).

// Imports the band fixture and adds a drum part to it, editing that part.
export async function addDrumPart(page: Page) {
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
  await expect(editorStatus(page)).toContainText('Drums added. Editing Drums.');
  return { notation: page.getByTestId('notation'), status: editorStatus(page) };
}

// A drum part with an Acoustic Snare hit on measure 1 beat 1 (lane 2, fret 0).
export async function drumPartWithSnare(page: Page) {
  const { notation, status } = await addDrumPart(page);
  await notation.focus();
  await notation.press('ArrowRight');
  await notation.press('ArrowDown');
  await editFret(page, 0);
  await expect(status).toContainText('Acoustic Snare');
  return { notation, status };
}
