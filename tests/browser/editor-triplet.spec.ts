import { openFile } from './support/file';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { applyFret } from './support/tools';
import { runCommand, commandDisabled } from './support/ribbon';

test('ED-11 creates and removes a paired triplet with one undo step each', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/paired-staff.musicxml');
  const firstFret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole('button', { name: 'Triplet', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Selection beat' }).locator('option')).toHaveCount(5);
  await page.getByRole('combobox', { name: 'Selection beat' }).selectOption('2');
  const tripletNote = (await firstFret.boundingBox())!;
  await page.mouse.move(tripletNote.x + tripletNote.width / 2, tripletNote.y + tripletNote.height / 2);
  const hoverCard = page.getByRole('tooltip');
  await expect(hoverCard.locator('.tab-note-hover-duration')).toHaveText('1/8, triplet');
  await expect(page.getByRole('button', { name: '1/8 duration' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '1/8 duration' })).toHaveAttribute('data-tooltip', /Edit this triplet as a group/);
  await runCommand(page, 'Remove triplet');
  await expect(page.getByRole('combobox', { name: 'Selection beat' }).locator('option')).toHaveCount(3);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Selection beat' }).locator('option')).toHaveCount(5);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('ED-11 will not remove a triplet with a sounding later child', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/paired-staff.musicxml');
  const firstFret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole('button', { name: 'Triplet', exact: true }).click();
  await page.getByRole('combobox', { name: 'Selection beat' }).selectOption('2');
  await page.getByLabel('Fret', { exact: true }).fill('5');
  await applyFret(page);
  expect(await commandDisabled(page, 'Remove triplet')).toBe(true);
  await expect(page.getByRole('button', { name: 'Remove triplet' })).toHaveAttribute('data-tooltip', /Remove the last two notes or protected attachments/);
  await expect(page.getByRole('combobox', { name: 'Selection beat' }).locator('option')).toHaveCount(5);
});

test('creates and removes a quintuplet, a sextuplet and a septuplet with one undo step each', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/paired-staff.musicxml');
  const firstFret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const beats = page.getByRole('combobox', { name: 'Selection beat' }).locator('option');
  const before = await beats.count();
  for (const [name, extra] of [['Quintuplet', 4], ['Sextuplet', 5], ['Septuplet', 6]] as const) {
    await runCommand(page, name);
    await expect(beats).toHaveCount(before + extra);
    await expect(page.getByRole('button', { name: '1/8 duration' })).toHaveAttribute('data-tooltip', new RegExp(`Edit this ${name.toLowerCase()} as a group`));
    await runCommand(page, `Remove ${name.toLowerCase()}`);
    await expect(beats).toHaveCount(before);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(beats).toHaveCount(before + extra);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(beats).toHaveCount(before);
  }
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('creates and removes a duplet and a quadruplet on a dotted beat, and a nonuplet on a plain one', async ({ page }) => {
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/paired-staff.musicxml');
  const firstFret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const beats = page.getByRole('combobox', { name: 'Selection beat' }).locator('option');
  const before = await beats.count();
  // Nonuplet: a plain beat, nine notes in the time of eight.
  await runCommand(page, 'Nonuplet');
  await expect(beats).toHaveCount(before + 8);
  await runCommand(page, 'Remove nonuplet');
  await expect(beats).toHaveCount(before);
  // Duplet and quadruplet need a dotted beat (compound time): dot the second beat, which has rest after it.
  await page.getByRole('combobox', { name: 'Selection beat' }).selectOption('2');
  await expect(await commandDisabled(page, 'Duplet')).toBe(true);
  await page.getByRole('button', { name: 'Dotted', exact: true }).click();
  const dotted = await beats.count();
  for (const [name, extra] of [['Duplet', 1], ['Quadruplet', 3]] as const) {
    await runCommand(page, name);
    await expect(beats).toHaveCount(dotted + extra);
    await runCommand(page, `Remove ${name.toLowerCase()}`);
    await expect(beats).toHaveCount(dotted);
  }
  await expect(page.getByRole('alert')).toHaveCount(0);
});

