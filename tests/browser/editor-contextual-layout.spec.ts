import { editingSurfaceGroup } from './support/tools';
import { openFile } from './support/file';
import { enterEditMode } from './support/edit';
import { expect, test, type Page } from './fixtures';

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
  const parts = page.getByRole('group', { name: 'Edit a part' });

  await notation.click();
  await expect(notation).toHaveAttribute('aria-pressed', 'true');
  await expect(tools).toContainText('Pitch spelling');
  await expect(tools).not.toContainText('Fret entry');

  await tablature.click();
  await expect(tablature).toHaveAttribute('aria-pressed', 'true');
  await expect(tools).toContainText('Fret number');
  await expect(tools).toContainText('String techniques');
  await expect(tools).not.toContainText('Pitch spelling');
  await expect(tools).toContainText('Dynamics');

  // Guitar remembers its own tab surface while Banjo keeps notation mode.
  await notation.click();
  await parts.getByRole('button', { name: 'Edit Guitar' }).click();
  await expect(parts.getByRole('button', { name: 'Edit Guitar' })).toHaveAttribute('aria-pressed', 'true');
  await expect(tablature).toHaveAttribute('aria-pressed', 'true');
  await parts.getByRole('button', { name: 'Edit Banjo' }).click();
  await expect(notation).toHaveAttribute('aria-pressed', 'true');
  await expect(tools).toContainText('Pitch spelling');
});

test('opens the Parts and mixer dialog for visibility, playback mix, volume, and settings', async ({ page }) => {
  await openBandEditor(page);

  // Keep a direct locator so the collapsed drawer can be asserted while hidden.
  const drawer = page.locator('[aria-label="Parts and mixer"]');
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
  await drawer.getByRole('button', { name: 'Close parts and mixer' }).click();
  await expect(drawer).toBeHidden();
  await expect(dock).toBeFocused();
});

test('notation-only editing selects a note and Show both exposes the matching tab', async ({ page }) => {
  await openBandEditor(page);
  const surface = await editingSurfaceGroup(page);
  await surface.getByRole('button', { name: 'Notation', exact: true }).click();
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
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('M1 B1');
  await expect(page.locator('.editor-note-selection')).toHaveCount(1);
  await surface.getByRole('button', { name: 'Show both' }).click();
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);
  const fret = page.getByTestId('notation').locator('svg text').filter({ hasText: /^0$/ }).first();
  await expect(fret).toBeVisible();
  await fret.click();
  await expect(surface.getByRole('button', { name: 'Tablature', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('complementary', { name: 'Editing tools' })).toContainText('Fret number');
});

test('fits four toolbox buttons and aligns the toolbox and playback bar to the viewport', async ({ page }) => {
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
      barTop: bar.top, barBottom: bar.bottom, viewportBottom: window.innerHeight };
  });
  expect(layout.toolboxWidth).toBe(165);
  expect(layout.lastButtonRight).toBeLessThanOrEqual(layout.toolboxRight);
  expect(Math.abs(layout.toolboxBottom - layout.barTop)).toBeLessThanOrEqual(1);
  expect(Math.abs(layout.barBottom - layout.viewportBottom)).toBeLessThanOrEqual(1);
});
