import { editingSurfaceGroup } from './support/tools';
import { openFile } from './support/file';
import { enterEditMode } from './support/edit';
import { expect, test, type Page } from './fixtures';
import { editorStatus, positionText } from './support/navigate';

async function openBandEditor(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-band.musicxml');
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
}

test('filters the toolbox by editing surface and remembers each part surface', async ({ page }) => {
  await openBandEditor(page);

  const surface = await editingSurfaceGroup(page);
  const tools = page.getByRole('complementary', { name: 'Editing tools' });
  const notation = surface.getByRole('button', { name: 'Notation', exact: true });
  const tablature = surface.getByRole('button', { name: 'Tablature', exact: true });
  const partsButton = page.getByRole('button', { name: /Parts & mixer/ });

  await notation.click();
  await expect(notation).toHaveAttribute('aria-pressed', 'true');
  await expect(tablature).toHaveAttribute('aria-pressed', 'true');
  await expect(tools).toContainText('Pitch spelling');
  await expect(tools).not.toContainText('Fret entry');

  await tablature.click();
  await expect(tablature).toHaveAttribute('aria-pressed', 'false');
  await expect(notation).toHaveAttribute('aria-pressed', 'true');
  await expect(notation).toHaveAttribute('aria-disabled', 'true');
  await expect(tools).toContainText('Pitch spelling');

  await tablature.click();
  await expect(tablature).toHaveAttribute('aria-pressed', 'true');
  await notation.click();
  await expect(notation).toHaveAttribute('aria-pressed', 'false');
  await expect(tablature).toHaveAttribute('aria-pressed', 'true');
  await expect(tools).toContainText('TOOLBOX — Tablature');
  await expect(tools).toContainText('String techniques');
  await expect(tools).not.toContainText('Pitch spelling');
  await expect(tools.getByRole('button', { name: 'Sharp (♯)' })).toHaveCount(0);
  await expect(tools).toContainText('Dynamics');

  // The active editing context is remembered for each part even when both staves are visible.
  await notation.click();
  await partsButton.click();
  const partsDialog = page.getByRole('dialog', { name: 'Parts & mixer' });
  const parts = partsDialog.getByRole('region', { name: 'Parts', exact: true });
  await parts.getByRole('button', { name: 'Edit Guitar' }).click();
  await partsDialog.getByRole('button', { name: 'Close parts and mixer' }).click();
  await page.getByRole('button', { name: /^View/ }).click();
  await expect(tablature).toHaveAttribute('aria-pressed', 'true');
  await expect(tools).toContainText('TOOLBOX — Tablature');
  await partsButton.click();
  await parts.getByRole('button', { name: 'Edit Banjo' }).click();
  await partsDialog.getByRole('button', { name: 'Close parts and mixer' }).click();
  await page.getByRole('button', { name: /^View/ }).click();
  await expect(notation).toHaveAttribute('aria-pressed', 'true');
  await expect(tools).toContainText('Pitch spelling');
});

test('opens the Parts and mixer dialog for visibility, playback mix, volume, and settings', async ({ page }) => {
  await openBandEditor(page);

  // Keep a direct locator so the collapsed drawer can be asserted while hidden.
  const dialog = page.getByRole('dialog', { name: 'Parts & mixer' });
  const drawer = dialog.getByRole('region', { name: 'Parts and mixer' });
  await expect(drawer).toBeHidden();
  await page.getByRole('button', { name: /Parts & mixer/ }).click();
  await expect(drawer).toBeVisible();

  const showGuitar = drawer.getByLabel('Show Guitar');
  await showGuitar.locator('..').click();
  await expect(showGuitar).toBeChecked();
  await drawer.getByRole('button', { name: 'Mute Guitar' }).click();
  await expect(drawer.getByRole('button', { name: 'Mute Guitar' })).toHaveAttribute('aria-pressed', 'true');
  await drawer.getByRole('button', { name: 'Solo Guitar' }).click();
  await expect(drawer.getByRole('button', { name: 'Solo Guitar' })).toHaveAttribute('aria-pressed', 'true');

  const volume = drawer.getByLabel('Guitar volume');
  await volume.fill('0.4');
  await expect(volume).toHaveValue('0.4');

  await drawer.getByRole('button', { name: 'Rename or change the sound of Guitar' }).click();
  const settings = drawer.getByRole('form', { name: 'Guitar details' });
  await expect(settings).toBeVisible();
  await settings.getByRole('button', { name: 'Cancel' }).click();
  await expect(settings).toHaveCount(0);

  await drawer.getByRole('button', { name: 'Whole band' }).click();
  await expect(drawer.getByRole('button', { name: 'Mute Guitar' })).toHaveAttribute('aria-pressed', 'false');
  await expect(drawer.getByRole('button', { name: 'Solo Guitar' })).toHaveAttribute('aria-pressed', 'false');

  // Closing the dialog hands focus back to the title-bar button that opened it.
  const dock = page.getByRole('button', { name: /Parts & mixer/ });
  await dialog.getByRole('button', { name: 'Close parts and mixer' }).click();
  await expect(drawer).toBeHidden();
  await expect(dock).toBeFocused();
});

test('editing surfaces toggle independently and keep at least one staff visible', async ({ page }) => {
  await openBandEditor(page);
  const surface = await editingSurfaceGroup(page);
  await surface.getByRole('button', { name: 'Notation', exact: true }).click();
  await surface.getByRole('button', { name: 'Tablature', exact: true }).click();
  await expect(surface.getByRole('button', { name: 'Notation', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(surface.getByRole('button', { name: 'Tablature', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(surface.getByRole('button', { name: 'Notation', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: /^View/ }).click();
  const noteheads = page.getByTestId('notation').locator('svg text').filter({ hasText: /^$/ });
  await expect(noteheads.first()).toBeVisible({ timeout: 20000 });
  const note = noteheads.first();
  const point = await note.evaluate(element => {
    const text = element as SVGTextElement;
    const x = Number(text.getAttribute('x')) + text.getBBox().width / 2;
    const y = Number(text.getAttribute('y'));
    const matrix = text.getScreenCTM()!;
    return { x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f };
  });
  await page.mouse.click(point.x, point.y);
  await expect(editorStatus(page)).toContainText(positionText(1, 1));
  await expect(page.locator('.editor-note-selection')).toHaveCount(1);
  await page.getByRole('button', { name: /^View/ }).click();
  await surface.getByRole('button', { name: 'Tablature', exact: true }).click();
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);
  await expect(surface.getByRole('button', { name: 'Tablature', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('complementary', { name: 'Editing tools' })).toContainText('TOOLBOX — Tablature');
});

test('fits four toolbox buttons and fills the left gutter below the toolbox', async ({ page }) => {
  await openBandEditor(page);
  const firstGroup = page.locator('.contextual-toolbox-group').first();
  if (!(await firstGroup.evaluate(element => (element as HTMLDetailsElement).open))) await firstGroup.locator('summary').click();
  const layout = await page.evaluate(() => {
    const toolbox = document.querySelector('.contextual-tools-column')!.getBoundingClientRect();
    const row = document.querySelector('.contextual-toolbox-items')!;
    const buttons = Array.from(row.querySelectorAll<HTMLElement>('.contextual-toolbox-button-slot'));
    const lastButton = buttons[buttons.length - 1].getBoundingClientRect();
    const bar = document.querySelector('.wb-bottombar')!.getBoundingClientRect();
    return { toolboxWidth: toolbox.width, toolboxRight: toolbox.right, toolboxBottom: toolbox.bottom, lastButtonRight: lastButton.right,
      barLeft: bar.left, barTop: bar.top, barBottom: bar.bottom, viewportBottom: window.innerHeight };
  });
  // The toolbox column is --contextual-toolbox-width (198px) in contextual-layout.css.
  expect(layout.toolboxWidth).toBe(198);
  expect(layout.lastButtonRight).toBeLessThanOrEqual(layout.toolboxRight);
  expect(Math.abs(layout.toolboxBottom - layout.viewportBottom)).toBeLessThanOrEqual(1);
  expect(layout.barLeft).toBeGreaterThanOrEqual(layout.toolboxRight - 1);
  expect(Math.abs(layout.barBottom - layout.viewportBottom)).toBeLessThanOrEqual(1);
});
