import { openFile } from './support/file';
import { expect, test } from './fixtures';
import { enterEditMode } from './support/edit';
import { runCommand } from './support/ribbon';
import { chooseVoice } from './support/tools';
import { DOMParser } from '@xmldom/xmldom';
import fs from 'node:fs';

test('ED-17 edits picking, fretting and bend independently on a hammer-on note', async ({ page }, testInfo) => {
  let savedSource = '';
  await page.route('**/api/songs**', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] });
    savedSource = route.request().postDataJSON().score.source;
    return route.fulfill({ status: route.request().method() === 'POST' ? 201 : 200,
      json: { id: 87, title: 'Rich editor exercise', revision: route.request().method() === 'POST' ? 0 : 1 } });
  });
  const technical = () => {
    const note = Array.from(new DOMParser().parseFromString(savedSource, 'application/xml').getElementsByTagName('note'))
      .find(item => item.getElementsByTagName('staff')[0]?.textContent === '2' && !item.getElementsByTagName('grace').length)!;
    return Array.from(note.getElementsByTagName('technical')[0].childNodes).filter(item => item.nodeType === 1)
      .map(node => node as unknown as Element).map(item => `${item.localName}=${item.textContent}`);
  };
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-rich.musicxml');
  const notation = page.getByTestId('notation');
  const firstFret = notation.locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(firstFret).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  const box = (await firstFret.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await chooseVoice(page, 2);
  // Selection navigation now lives on the score: move to the next beat and
  // its string-4 note, where the imported picking and fretting marks live.
  await notation.press('ArrowRight');
  await notation.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Picking hand: T' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Fretting hand: 1' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Fretting hand: 3' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Fretting hand set to 3.' })).toBeVisible();
  const pickingIndex = page.getByRole('button', { name: 'Picking hand: I — index finger', exact: true });
  await pickingIndex.click();
  await expect(page.getByRole('status').filter({ hasText: 'Picking hand set to I.' })).toBeVisible();
  await expect(notation.locator('svg text').filter({ hasText: /③/ })).toHaveCount(1);
  await expect(notation.locator('svg text').filter({ hasText: /^I$/ })).toHaveCount(1);
  await expect(notation.locator('svg text').filter({ hasText: /^H$/ })).toHaveCount(1);

  await runCommand(page, 'Bend…');
  const dialog = page.getByRole('dialog', { name: 'Bend' });
  await expect(dialog.getByRole('button', { name: 'Remove bend' })).toHaveCount(0);
  await dialog.getByLabel('Amount').selectOption('2');
  await dialog.getByLabel('Shape').selectOption('release');
  await dialog.screenshot({ path: testInfo.outputPath('bend-dialog.png') });
  await dialog.getByRole('button', { name: 'Apply bend' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Bend and release Whole step applied.' })).toBeVisible();
  await notation.screenshot({ path: testInfo.outputPath('techniques-score.png') });
  await openFile(page, '＋ Save to library');
  await expect.poll(() => savedSource).not.toBe('');
  expect(technical()).toEqual(['string=4', 'fret=0', 'hammer-on=H', 'fingering=3', 'other-technical=TEF fingering I', 'bend=2', 'bend=2']);

  await runCommand(page, 'Bend…');
  await expect(dialog.getByLabel('Shape')).toHaveValue('release');
  await dialog.getByRole('button', { name: 'Remove bend' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Bend removed.' })).toBeVisible();
  await pickingIndex.click();
  await expect(page.getByRole('status').filter({ hasText: 'Picking hand set to None.' })).toBeVisible();
  await expect(pickingIndex).toHaveAttribute('aria-pressed', 'false');
  await openFile(page, 'Save changes');
  await expect.poll(() => technical().join('|')).toBe('string=4|fret=0|hammer-on=H|fingering=3');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(pickingIndex).toHaveAttribute('aria-pressed', 'true');
});

test('keeps picking and fretting thumb marks distinct in either edit order', async ({ page }) => {
  const base = fs.readFileSync('tests/fixtures/editor-rich.musicxml', 'utf8');
  const marks = '<fingering enclosure="circle">1</fingering><other-technical>TEF fingering T</other-technical>';
  const pickingFirst = base.replace(marks,
    '<other-technical>TEF fingering T</other-technical><fingering enclosure="circle">t</fingering>');
  const frettingFirst = base.replace(marks,
    '<fingering enclosure="circle">t</fingering><other-technical>TEF fingering T</other-technical>');
  await page.goto('/');
  const notation = page.getByTestId('notation');
  const importSource = async (filename: string, source: string) => {
    await openFile(page, 'Import a tab…');
    await page.getByLabel('Choose tablature file').setInputFiles({
      name: filename, mimeType: 'application/xml', buffer: Buffer.from(source),
    });
    await expect(notation.locator('svg text').filter({ hasText: /^Ⓣ$/ })).toHaveCount(1);
    await expect(notation.locator('svg text').filter({ hasText: /^T$/ })).toHaveCount(1);
  };
  const readMarks = () => notation.locator('svg').evaluateAll(svgs => svgs.flatMap(svg => {
    return [...svg.querySelectorAll('text')]
      .filter(node => node.textContent === 'T' || node.textContent === 'Ⓣ')
      .map(node => {
        const box = (node as SVGGraphicsElement).getBBox();
        return { label: node.textContent, x: Math.round(box.x), y: Math.round(box.y) };
      });
  }).sort((left, right) => left.y - right.y || left.x - right.x));

  await importSource('picking-first.musicxml', pickingFirst);
  await expect.poll(async () => (await readMarks()).length).toBe(2);
  const pickingFirstMarks = await readMarks();
  expect(pickingFirstMarks.map(mark => mark.label)).toEqual(['T', 'Ⓣ']);

  await page.goto('/');
  await importSource('fretting-first.musicxml', frettingFirst);
  await expect.poll(async () => (await readMarks()).length).toBe(2);
  expect(await readMarks()).toEqual(pickingFirstMarks);
});
