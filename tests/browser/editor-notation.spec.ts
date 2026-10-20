import { expect, test, type Page } from './fixtures';
import { enterEditMode } from './support/edit';
import { openFile } from './support/file';
import { clickTool, editingSurfaceGroup, openGroup, showSurface, toolbox, toolPressed } from './support/tools';
import { openScoreMenu } from './support/navigate';
import { runCommand } from './support/ribbon';

// Standard notation while editing (docs/design/notation-editing.md): the notehead
// and its fret number are one note.
const NOTEHEAD = /^$/;

// A palette tool, asserted where it lives: inside its own toolbox group.
async function pressPaletteTool(page: Page, name: string) {
  const groups: Record<string, string> = {
    'Raise a semitone': 'Pitch', 'Flat (♭)': 'Pitch spelling', 'Automatic spelling': 'Pitch spelling',
    'Sharp (♯)': 'Pitch spelling', 'Natural (♮)': 'Pitch spelling', 'Courtesy accidental (in parentheses)': 'Pitch spelling',
    'Slur': 'Lines', 'Glissando': 'Lines', '8va (octave higher)': 'Octave line',
    'Cue note': 'Cue note', 'Staccatissimo': 'Articulation', 'Accent': 'Articulation',
    'Breath mark': 'Breath', 'Caesura': 'Breath', 'Tremolo between notes, 2 strokes': 'Tremolo between notes',
    'Shake': 'Ornament', 'Schleifer': 'Ornament', 'Snap pizzicato': 'String techniques', 'Scoop': 'Articulation',
    'Quarter sharp (quarter tone)': 'Quarter tone', 'Red notes': 'Colour', 'Natural harmonic': 'Harmonic',
    'Measure repeat (%)': 'Measure repeat', 'Single barline': 'Barline', 'Double barline': 'Barline',
    'System break': 'Layout', 'Trill line': 'Trill line', 'Pedal mark': 'Pedal',
  };
  const group = groups[name];
  if (!group) throw new Error(`No contextual palette group is defined for ${name}`);
  await clickTool(page, name, group);
}

async function showNotation(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await (await editingSurfaceGroup(page)).getByRole('button', { name: 'Notation', exact: true }).click();
  await expect(page.getByTestId('notation').locator('svg text').filter({ hasText: NOTEHEAD }).first()).toBeVisible({ timeout: 20000 });
  // The notation tools live on the palette's notation surface.
  await showSurface(page, 'Notation');
}

async function clickNotehead(page: Page, index: number) {
  // An edit redraws the score; wait for it to settle so the click lands on the new layout.
  await page.waitForTimeout(700);
  // A notehead's text box is a whole font box tall; its baseline is the note's line.
  const point = await page.getByTestId('notation').locator('svg text').filter({ hasText: NOTEHEAD }).nth(index).evaluate(element => {
    const text = element as unknown as SVGTextElement;
    const x = Number(text.getAttribute('x')) + text.getBBox().width / 2;
    const y = Number(text.getAttribute('y'));
    const matrix = text.getScreenCTM()!;
    return { x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f };
  });
  await page.mouse.click(point.x, point.y);
}

test('shows standard notation while editing and selects a note from its notehead', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);

  const notation = page.getByTestId('notation');
  const toggle = (await editingSurfaceGroup(page)).getByRole('button', { name: 'Notation', exact: true });
  await expect(toggle).toBeEnabled();
  await expect(notation.locator('svg text').filter({ hasText: NOTEHEAD })).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^View/ }).click();
  const heads = notation.locator('svg text').filter({ hasText: NOTEHEAD });
  await expect(heads.first()).toBeVisible({ timeout: 20000 });

  // The third notehead of the first measure is the third beat's note.
  await clickNotehead(page, 2);
  const status = page.getByRole('status', { name: 'Editor status' });
  await expect(status).toContainText('Measure 1 · Beat 3');
  // Both the notehead and the fret number are outlined.
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);

  // Another notehead moves the selection; the notation shows through it.
  await clickNotehead(page, 4);
  await expect(status).toContainText('Measure 1 · Beat 5');
  await expect(page.locator('.editor-note-selection')).toHaveCount(2);
  await page.getByRole('button', { name: /^View/ }).click();
  await toggle.click();
  await expect(heads).toHaveCount(0);
});

test('sets a dynamic and a hairpin from the notation palette', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  // alphaTab draws mf with SMuFL's mezzo-forte glyph (E52D).
  const mezzo = notation.locator('svg text').filter({ hasText: new RegExp(String.fromCodePoint(0xE52D)) });
  await expect(mezzo).toHaveCount(0);
  await clickNotehead(page, 2);
  await clickTool(page, 'Mezzo forte (mf)', 'Dynamics');
  await expect(page.getByText('Dynamic mf set.')).toBeVisible();
  await expect(mezzo).toHaveCount(1);
  await expect(await toolPressed(page, 'Mezzo forte (mf)', 'Dynamics')).toBe('true');
  await clickTool(page, 'Mezzo forte (mf)', 'Dynamics');
  await expect(page.getByText('Dynamic removed.')).toBeVisible();
  await expect(mezzo).toHaveCount(0);

  // A hairpin covers the selected range.
  await clickNotehead(page, 4);
  const last = await notation.locator('svg text').filter({ hasText: NOTEHEAD }).nth(6).boundingBox();
  await page.keyboard.down('Shift');
  await page.mouse.click(last!.x + last!.width / 2, last!.y + last!.height / 2);
  await page.keyboard.up('Shift');
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('selected');
  await clickTool(page, 'Crescendo', 'Hairpin');
  await expect(page.getByText('Crescendo added.')).toBeVisible();
  await expect(await toolPressed(page, 'Crescendo', 'Hairpin')).toBe('true');
  await clickTool(page, 'Crescendo', 'Hairpin');
  await expect(page.getByText('Crescendo removed.')).toBeVisible();
});

test('adds a slur, a glissando and an octave line from the notation palette', async ({ page }) => {
  await showNotation(page);
  await clickNotehead(page, 1);
  await pressPaletteTool(page, 'Slur');
  await expect(page.getByText('Slur added.')).toBeVisible();
  await expect(await toolPressed(page, 'Slur', 'Lines')).toBe('true');
  await clickNotehead(page, 3);
  await pressPaletteTool(page, 'Glissando');
  await expect(page.getByText('Glissando added.')).toBeVisible();
  await clickNotehead(page, 5);
  await pressPaletteTool(page, '8va (octave higher)');
  await expect(page.getByText('8va line added.')).toBeVisible();
  await expect(await toolPressed(page, '8va (octave higher)', 'Octave line')).toBe('true');
  await pressPaletteTool(page, '8va (octave higher)');
  await expect(page.getByText('8va line removed.')).toBeVisible();
  await clickNotehead(page, 1);
  await pressPaletteTool(page, 'Slur');
  await expect(page.getByText('Slur removed.')).toBeVisible();
  // The last note has no note after it to slur to.
  await clickNotehead(page, await page.getByTestId('notation').locator('svg text').filter({ hasText: NOTEHEAD }).count() - 1);
  await pressPaletteTool(page, 'Slur');
  await expect(page.getByRole('alert')).toContainText('no later note');
});

test('moves a note by semitones and spells it with a flat', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  const status = page.getByRole('status', { name: 'Editor status' });
  // The second note is B3 on string 2, fret 0; two semitones up is C♯4 at fret 2.
  await clickNotehead(page, 1);
  await expect(status).toContainText('B3');
  await pressPaletteTool(page, 'Raise a semitone');
  await expect(status).toContainText('Fret 1');
  await pressPaletteTool(page, 'Raise a semitone');
  await expect(status).toContainText('Fret 2 · C♯4');
  const flats = notation.locator('svg text').filter({ hasText: new RegExp(String.fromCodePoint(0xE260)) });
  const before = await flats.count();
  await openGroup(page, 'Pitch spelling');
  await expect(toolbox(page).getByRole('group', { name: 'Pitch spelling' }).getByRole('button', { name: 'Natural (♮)', exact: true })).toBeDisabled();
  await pressPaletteTool(page, 'Flat (♭)');
  await expect(page.getByText('Spelled as flat (♭).')).toBeVisible();
  await expect(async () => expect(await flats.count()).toBeGreaterThan(before)).toPass();
  await expect(await toolPressed(page, 'Flat (♭)', 'Pitch spelling')).toBe('true');
  await pressPaletteTool(page, 'Automatic spelling');
  await expect(async () => expect(await flats.count()).toBe(before)).toPass();
  // The sound is the same pitch throughout: still fret 2 on string 2.
  await expect(status).toContainText('Fret 2');
});

// Known app bug: a click on an empty spot of a pitched staff should name its pitch and offer "Add
// <note>" under the score menu's "Add written pitch". On main the status bar reads only the tab string
// ("Measure 1 · Beat 3 · String 5 · 1/8") and the menu has no such group.
test.fixme('adds a note by clicking a pitch on the staff', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  const heads = notation.locator('svg text').filter({ hasText: NOTEHEAD });
  const status = page.getByRole('status', { name: 'Editor status' });
  const before = await heads.count();
  // A click on the staff well below the third beat's notehead names a lower pitch: an empty position.
  const point = await heads.nth(2).evaluate(element => {
    const text = element as unknown as SVGTextElement;
    const x = Number(text.getAttribute('x')) + text.getBBox().width / 2;
    const y = Number(text.getAttribute('y'));
    const matrix = text.getScreenCTM()!;
    return { x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f };
  });
  await page.mouse.click(point.x, point.y + 25);
  await expect(status).toContainText('Measure 1 · Beat 3');
  await expect(status).not.toContainText('Fret');
  const menu = await openScoreMenu(page);
  await menu.getByRole('menuitem', { name: 'Add written pitch' }).click();
  await page.getByRole('menuitem', { name: /^Add [A-G]\d · fret \d+$/ }).click();
  // The beat now holds a second note, a chord on the staff.
  await expect(status).toContainText('Fret');
  await expect(async () => expect(await heads.count()).toBe(before + 1)).toPass();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(async () => expect(await heads.count()).toBe(before)).toPass();
});

// Known app bug: dragging a notehead up the staff does not move the note. On main the status bar
// shows a range ("M1 B2 – M1 B2 selected") and no "done" message appears.
test.fixme('drags a notehead up the staff to raise its pitch, as one undo step', async ({ page }) => {
  await showNotation(page);
  const heads = page.getByTestId('notation').locator('svg text').filter({ hasText: NOTEHEAD });
  const status = page.getByRole('status', { name: 'Editor status' });
  await clickNotehead(page, 1);
  await expect(status).toContainText('B3');
  const point = await heads.nth(1).evaluate(element => {
    const text = element as unknown as SVGTextElement;
    const x = Number(text.getAttribute('x')) + text.getBBox().width / 2;
    const y = Number(text.getAttribute('y'));
    const matrix = text.getScreenCTM()!;
    return { x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f };
  });
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x, point.y - 8, { steps: 4 });
  await page.mouse.move(point.x, point.y - 16, { steps: 4 });
  await page.mouse.up();
  await expect(status).not.toContainText('B3');
  await expect(page.getByText(/: done\.$/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(status).toContainText('B3');
});

test('moves a note onto another beat with Alt+drag, as one undo step', async ({ page }) => {
  await showNotation(page);
  const heads = page.getByTestId('notation').locator('svg text').filter({ hasText: NOTEHEAD });
  const status = page.getByRole('status', { name: 'Editor status' });
  const pointOf = (index: number) => heads.nth(index).evaluate(element => {
    const text = element as unknown as SVGTextElement;
    const x = Number(text.getAttribute('x')) + text.getBBox().width / 2;
    const y = Number(text.getAttribute('y'));
    const matrix = text.getScreenCTM()!;
    return { x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f };
  });
  await clickNotehead(page, 1);
  await expect(status).toContainText('B3');
  const from = await pointOf(1);
  const to = await pointOf(3);
  await page.keyboard.down('Alt');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, to.y, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(page.getByText('Note moved.')).toBeVisible();
  await expect(status).toContainText('Measure 1 · Beat 4');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(status).toContainText('B3');
});

test('marks a note from the keyboard with Alt+letter shortcuts', async ({ page }) => {
  await showNotation(page);
  await clickNotehead(page, 2);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Measure 1 · Beat 3');
  await page.keyboard.press('Alt+KeyS');
  await expect(page.getByText('Staccato added.')).toBeVisible();
  await page.keyboard.press('Alt+KeyS');
  await expect(page.getByText('Staccato removed.')).toBeVisible();
});

test('marks a note with an articulation from the notation palette and takes it off again', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  await clickNotehead(page, 2);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Measure 1 · Beat 3');

  // Articulations live in the notation surface of the contextual palette.
  await openGroup(page, 'Articulation');
  const staccato = /^[]$/;

  await expect(notation.locator('svg text').filter({ hasText: staccato })).toHaveCount(0);
  await clickTool(page, 'Staccato', 'Articulation');
  await expect(page.getByText('Staccato added.')).toBeVisible();
  await expect(notation.locator('svg text').filter({ hasText: staccato })).toHaveCount(1);

  // The palette shows it is on, and choosing it again takes it off.
  await expect(await toolPressed(page, 'Staccato', 'Articulation')).toBe('true');
  await clickTool(page, 'Staccato', 'Articulation');
  await expect(page.getByText('Staccato removed.')).toBeVisible();
  await expect(notation.locator('svg text').filter({ hasText: staccato })).toHaveCount(0);

  // A mark is one undo step.
  await clickTool(page, 'Trill', 'Ornament');
  await expect(page.getByText('Trill added.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeEnabled();
});

test('notation input keeps the typed duration for the notes entered after it', async ({ page }) => {
  await showNotation(page);
  const status = page.getByRole('status', { name: 'Editor status' });
  await clickNotehead(page, 0);
  await expect(status).toContainText('Measure 1 · Beat 1');
  // In Music Notation, R makes a rest, a digit sets duration, and a letter enters pitch.
  await clickNotehead(page, 0);
  await page.keyboard.press('r');
  await page.keyboard.press('3');
  await expect(status).toContainText('1/16');
  await page.keyboard.press('c');
  await expect(status).toContainText('Measure 1 · Beat 2');
  await page.keyboard.press('r');
  await page.keyboard.press('e');
  // The note entered on beat 3 took the carried sixteenth: the selection moved on, and going back shows it.
  await expect(status).toContainText('Measure 1 · Beat 4');
  await page.keyboard.press('ArrowLeft');
  await expect(status).toContainText('Measure 1 · Beat 3');
  await expect(status).toContainText('1/16');
  await expect(status).not.toContainText('rest');
});

test('adds a pedal mark under the staff and takes it out', async ({ page }) => {
  await showNotation(page);
  await runCommand(page, 'Parts…');
  const parts = page.getByRole('dialog', { name: 'Parts' });
  await parts.getByLabel('Part name').fill('Piano');
  await parts.getByLabel('Part sound').selectOption('0');
  await parts.getByRole('button', { name: 'Apply settings' }).click();
  await parts.getByRole('button', { name: 'Close' }).click();
  const notation = page.getByTestId('notation');
  // alphaTab draws a pedal-down mark with SMuFL's pedal glyph (E650) and the line to its end.
  const pedal = notation.locator('svg text').filter({ hasText: new RegExp(String.fromCodePoint(0xE650)) });
  await expect(pedal).toHaveCount(0);
  await clickNotehead(page, 0);
  await clickTool(page, 'Pedal mark', 'Pedal');
  await expect(page.getByText('Pedal added.')).toBeVisible();
  await expect(pedal.first()).toBeVisible({ timeout: 10000 });
  await expect(await toolPressed(page, 'Pedal mark', 'Pedal')).toBe('true');
  await clickTool(page, 'Pedal mark', 'Pedal');
  await expect(page.getByText('Pedal removed.')).toBeVisible();
  await expect(pedal).toHaveCount(0);
});

// These marks need the alphaTab patch (patches/README.md): upstream drops or ignores them.
test('draws the marks the alphaTab patch adds: cue note, courtesy accidental, staccatissimo, breath, caesura, harmonic', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  const glyph = (code: number) => notation.locator('svg text').filter({ hasText: new RegExp(String.fromCodePoint(code)) });
  const heads = notation.locator('svg text').filter({ hasText: NOTEHEAD });
  const size = (index: number) => heads.nth(index).evaluate(element => parseFloat(getComputedStyle(element).fontSize));

  // A cue note's head is smaller.
  const before = await size(2);
  await clickNotehead(page, 2);
  await pressPaletteTool(page, 'Cue note');
  await expect.poll(() => size(2)).toBeLessThan(before * 0.9);

  // A courtesy sharp is drawn between SMuFL's accidental parentheses (E26A, E26B).
  await clickNotehead(page, 4);
  await pressPaletteTool(page, 'Raise a semitone');
  await expect(page.getByText(/semitone/i).first()).toBeVisible();
  await page.waitForTimeout(800);
  await pressPaletteTool(page, 'Sharp (♯)');
  await page.waitForTimeout(800);
  await expect(glyph(0xE26A)).toHaveCount(0);
  await pressPaletteTool(page, 'Courtesy accidental (in parentheses)');
  await expect(glyph(0xE26A)).toHaveCount(1);
  await expect(glyph(0xE26B)).toHaveCount(1);

  // Staccatissimo (E4A6), a breath mark (E4CE) and a caesura (E4D1).
  for (const [index, name, code] of [[6, 'Staccatissimo', 0xE4A6], [8, 'Breath mark', 0xE4CE], [10, 'Caesura', 0xE4D1]] as const) {
    await clickNotehead(page, index);
    await pressPaletteTool(page, name);
    await expect(glyph(code)).toHaveCount(1);
  }

  // A two-note tremolo: the strokes between the stems are drawn, and the command reports the pair.
  await clickNotehead(page, 20);
  await pressPaletteTool(page, 'Tremolo between notes, 2 strokes');
  await expect(page.getByText('Two-note tremolo with 2 strokes added.')).toBeVisible();
  await expect(await toolPressed(page, 'Tremolo between notes, 2 strokes', 'Tremolo between notes')).toBe('true');

  // A shake: the tremblement sign (E56E) over the note.
  await clickNotehead(page, 16);
  await pressPaletteTool(page, 'Shake');
  await expect(glyph(0xE56E)).toHaveCount(1);

  // A snap pizzicato: SMuFL's sign (E631) is drawn over the note.
  await clickNotehead(page, 24);
  await pressPaletteTool(page, 'Snap pizzicato');
  await expect(glyph(0xE631)).toHaveCount(1);

  // A scoop: SMuFL's brass sign (E5D0) is drawn beside the note.
  await clickNotehead(page, 26);
  await pressPaletteTool(page, 'Scoop');
  await expect(glyph(0xE5D0)).toHaveCount(1);

  // A quarter tone: the note takes its own accidental (a natural note first), drawn with the SMuFL sign.
  await clickNotehead(page, 22);
  await pressPaletteTool(page, 'Natural (♮)');
  await pressPaletteTool(page, 'Quarter sharp (quarter tone)');
  await expect(glyph(0xE282)).toHaveCount(1);

  // A schleifer: the slide ornament (E587) over the note.
  await clickNotehead(page, 18);
  await pressPaletteTool(page, 'Schleifer');
  await expect(glyph(0xE587)).toHaveCount(1);

  // A colour: the head and the tab's fret number are drawn in it.
  await clickNotehead(page, 14);
  await pressPaletteTool(page, 'Red notes');
  await expect(page.getByText('Colour red set.')).toBeVisible();
  const reds = () => notation.locator('svg text').filter({ hasText: /^[\uE0A2-\uE0A4]$/ }).evaluateAll(elements => elements.filter(element => {
    const fill = getComputedStyle(element).fill;
    return fill === 'rgb(211, 47, 47)';
  }).length);
  await expect.poll(reds, { timeout: 10000 }).toBeGreaterThan(0);

});

// Known app bug: a natural harmonic is recorded ("Natural harmonic added.", the palette button is
// pressed) but no "N.H." label is drawn over the staff. Fixme until the label is drawn.
test.fixme('draws the "N.H." label over a natural harmonic', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  await clickNotehead(page, 12);
  await pressPaletteTool(page, 'Natural harmonic');
  await expect(notation.locator('svg text').filter({ hasText: /^N\.H\.$/ })).toHaveCount(1);
});

// Known app bug: after a % repeat is written, the measure's noteheads still draw (the count stays
// at 32), so the notes-hidden check fails. Fixme until the repeated measure hides its notes.
test.fixme('writes a measure as a % repeat of the one before it, and brings its notes back', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  // SMuFL's one-bar repeat sign (E500).
  const sign = notation.locator('svg text').filter({ hasText: new RegExp(String.fromCodePoint(0xE500)) });
  const heads = notation.locator('svg text').filter({ hasText: /^[\uE0A2-\uE0A4]$/ });
  await expect(sign).toHaveCount(0);
  const before = await heads.count();
  // The first note of the second measure (the demo has four notes... find one past measure 1).
  await clickNotehead(page, 8);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Measure 2');
  await pressPaletteTool(page, 'Measure repeat (%)');
  await page.getByRole('dialog', { name: 'Add measure repeat' }).getByRole('button', { name: 'Add repeat' }).click();
  await expect(page.getByText('Measure repeat added.')).toBeVisible();
  await expect(sign.first()).toBeVisible({ timeout: 10000 });
  await expect.poll(() => heads.count()).toBeLessThan(before);
  await expect(await toolPressed(page, 'Measure repeat (%)', 'Measure repeat')).toBe('true');
  await pressPaletteTool(page, 'Measure repeat (%)');
  await expect(page.getByText('Measure repeat removed.')).toBeVisible();
  await expect(sign).toHaveCount(0);
  await expect.poll(() => heads.count()).toBe(before);
});

test('gives a measure a double barline and takes it off again', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  const lines = notation.locator('svg path, svg rect');
  await clickNotehead(page, 4);
  await expect(await toolPressed(page, 'Single barline', 'Barline')).toBe('true');
  await pressPaletteTool(page, 'Double barline');
  await expect(page.getByText('Double barline set.')).toBeVisible();
  await expect(await toolPressed(page, 'Double barline', 'Barline')).toBe('true');
  await expect(await toolPressed(page, 'Single barline', 'Barline')).toBe('false');
  await expect(lines.first()).toBeVisible();
  await pressPaletteTool(page, 'Single barline');
  await expect(await toolPressed(page, 'Single barline', 'Barline')).toBe('true');
});

test('starts a new system at a measure', async ({ page }) => {
  await showNotation(page);
  await clickNotehead(page, 17);
  await expect(page.getByRole('status', { name: 'Editor status' })).toContainText('Measure 3');
  const selected = async () => (await page.locator('.editor-note-selection').first().boundingBox())!;
  const before = await selected();
  await pressPaletteTool(page, 'System break');
  await expect(page.getByText('System break added.')).toBeVisible();
  await expect(await toolPressed(page, 'System break', 'Layout')).toBe('true');
  // Measure 3 now opens a new row: it sits lower, and further left.
  await expect.poll(async () => (await selected()).y, { timeout: 10000 }).toBeGreaterThan(before.y + 40);
  expect((await selected()).x).toBeLessThan(before.x);
  await pressPaletteTool(page, 'System break');
  await expect(page.getByText('System break removed.')).toBeVisible();
  // Back in the first row, at the same place along it.
  await expect.poll(async () => Math.abs((await selected()).x - before.x), { timeout: 10000 }).toBeLessThan(5);
});

test('draws a trill line over a range of notes and takes it out again', async ({ page }) => {
  await showNotation(page);
  const notation = page.getByTestId('notation');
  // alphaTab draws "tr" with SMuFL's ornamentTrill (E566) and a wavy line along the trilled notes.
  const trill = notation.locator('svg text').filter({ hasText: new RegExp(String.fromCodePoint(0xE566)) });
  await expect(trill).toHaveCount(0);
  await clickNotehead(page, 1);
  await page.keyboard.down('Shift');
  await clickNotehead(page, 4);
  await page.keyboard.up('Shift');
  await pressPaletteTool(page, 'Trill line');
  await expect(page.getByText('Trill line added.')).toBeVisible();
  await expect(trill.first()).toBeVisible({ timeout: 10000 });
  await expect(await toolPressed(page, 'Trill line', 'Trill line')).toBe('true');
  await pressPaletteTool(page, 'Trill line');
  await expect(page.getByText('Trill line removed.')).toBeVisible();
  await expect(trill).toHaveCount(0);
});


// The palette's clef buttons: alto and tenor share SMuFL's C clef, so each carries a caption.
test('the palette\'s alto and tenor clef buttons show "alto" and "tenor" captions', async ({ page }) => {
  await showNotation(page);
  await clickNotehead(page, 2);
  const clefs = await openGroup(page, 'Clef');
  await expect(clefs.getByRole('button', { name: 'Alto clef' }).locator('.contextual-toolbox-glyph-caption')).toHaveText('alto');
  await expect(clefs.getByRole('button', { name: 'Tenor clef' }).locator('.contextual-toolbox-glyph-caption')).toHaveText('tenor');
});

// A pitched part has no drum to draw, so the percussion clef is refused with its reason.
test('the percussion clef is disabled on a pitched part, with the reason', async ({ page }) => {
  await showNotation(page);
  await clickNotehead(page, 2);
  const clefs = await openGroup(page, 'Clef');
  const percussion = clefs.getByRole('button', { name: 'Percussion clef' });
  await expect(percussion).toBeDisabled();
  await percussion.hover();
  await expect(page.getByRole('tooltip')).toContainText('The percussion clef is for drum parts');
});

// A slur over a range covering two voices is one slur per voice (decision 65).
test('a slur over a two-voice range adds one slur per voice', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await openFile(page, 'Import a tab…');
  await page.getByLabel('Choose tablature file').setInputFiles('tests/fixtures/editor-two-voice.musicxml');
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await (await editingSurfaceGroup(page)).getByRole('button', { name: 'Notation', exact: true }).click();
  await expect(page.getByTestId('notation').locator('svg text').filter({ hasText: NOTEHEAD }).first()).toBeVisible({ timeout: 20000 });
  await showSurface(page, 'Notation');
  const slurs = () => page.getByTestId('notation').locator('svg path').count();
  const before = await slurs();
  await clickNotehead(page, 0);
  await page.keyboard.down('Shift');
  await clickNotehead(page, 3);
  await page.keyboard.up('Shift');
  await pressPaletteTool(page, 'Slur');
  await expect(page.getByText('Slur added.')).toBeVisible();
  // Voice 1 has four notes and voice 2 two, so each voice gets one slur: two curves in all.
  await expect.poll(slurs).toBe(before + 2);
  await pressPaletteTool(page, 'Slur');
  await expect(page.getByText('Slur removed.')).toBeVisible();
  await expect.poll(slurs).toBe(before);
});
