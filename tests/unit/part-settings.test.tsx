// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { inspectMusicXmlScoreSettings } from '../../app/frontend/music/musicxml-editor';
import { SettingsDialog } from '../../app/frontend/editor/dialogs/SettingsDialog';
import { PartsDialog } from '../../app/frontend/editor/dialogs/PartsDialog';
import { SelectionInspector } from '../../app/frontend/editor/sidebar/SelectionInspector';
import { addMusicXmlPart, setEditedPart } from '../../app/frontend/music/editor/parts';

Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
afterEach(cleanup);

// BW-04: each part's name, sound, tuning and capo in the Parts dialog.
const band = fs.readFileSync('tests/fixtures/editor-guitar-mandolin.musicxml', 'utf8');
const rich = fs.readFileSync('tests/fixtures/editor-rich.musicxml', 'utf8');
const part = (source: string, id: string) => new RegExp(`<part id="${id}">[\\s\\S]*?</part>`).exec(source)![0];
const listed = (source: string, id: string) => new RegExp(`<score-part id="${id}">[\\s\\S]*?</score-part>`).exec(source)![0];

describe('part settings', () => {
  it('sets the score\'s own typeface and text size, which Apply passes on with the other settings', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    const onApply = vi.fn((_candidate: unknown, _draft: unknown) => null);
    render(<SettingsDialog target={{ base, info: inspectMusicXmlScoreSettings(band, base.score) }} display={{ scoreFace: 'lora', scoreScale: 1.2 }}
      onApply={onApply} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Score settings' });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Score typeface').value).toBe('lora');
    expect(within(dialog).getByLabelText<HTMLInputElement>('Score text size').value).toBe('120');

    fireEvent.change(within(dialog).getByLabelText('Score typeface'), { target: { value: 'alegreya' } });
    fireEvent.change(within(dialog).getByLabelText('Score text size'), { target: { value: '90' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    const [, draft] = onApply.mock.calls[0] as unknown as [unknown, { scoreFace: string; scoreScale: number }];
    expect(draft).toMatchObject({ scoreFace: 'alegreya', scoreScale: 0.9 });
  });

  it('keeps the parts out of Score settings, which holds only the score\'s own settings', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    render(<SettingsDialog target={{ base, info: inspectMusicXmlScoreSettings(band, base.score) }} onApply={() => null} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Score settings' });
    for (const label of ['Part name', 'Part sound', 'Tuning preset', 'Capo']) expect(within(dialog).queryByLabelText(label)).toBeNull();
    for (const label of ['Title', 'Opening tempo', 'Feel', 'Key signature', 'Score typeface']) expect(within(dialog).getByLabelText(label)).toBeTruthy();
  });

  // The candidate is computed live, so an out-of-range tempo leaves Apply with nothing to apply.
  it('disables Apply while the opening tempo is out of range', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    render(<SettingsDialog target={{ base, info: inspectMusicXmlScoreSettings(band, base.score) }} onApply={() => null} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Score settings' });
    const apply = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Apply settings' });
    expect(apply.disabled).toBe(false);
    fireEvent.change(within(dialog).getByLabelText('Opening tempo'), { target: { value: '0' } });
    expect(within(dialog).getByRole('alert').textContent).toContain('Opening tempo must be a whole number from 30 to 240 BPM.');
    expect(apply.disabled).toBe(true);
  });

  const partsProps = (base: ReturnType<typeof readMusicXml>, source: string, overrides = {}) => ({
    target: { base, info: inspectMusicXmlScoreSettings(source, base.score) }, names: base.score.tracks.map(track => track.name),
    order: base.score.tracks.map((_, index) => index), notice: '', onSelect: () => undefined, onAdd: () => undefined, onRemove: () => undefined,
    onApply: () => null, onClose: () => undefined, ...overrides });

  it('removes the chosen part, except the only one a score has', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    const onRemove = vi.fn();
    const { unmount } = render(<PartsDialog {...partsProps(base, band, { onRemove })} />);
    const remove = within(screen.getByRole('dialog', { name: 'Parts' })).getByRole<HTMLButtonElement>('button', { name: 'Remove part…' });
    expect(remove.disabled).toBe(false);
    fireEvent.click(remove);
    expect(onRemove).toHaveBeenCalledTimes(1);
    unmount();

    render(<PartsDialog {...partsProps(base, band, { names: ['Guitar'], order: [0], onRemove })} />);
    const only = within(screen.getByRole('dialog', { name: 'Parts' })).getByRole<HTMLButtonElement>('button', { name: 'Remove part…' });
    expect(only.disabled).toBe(true);
    expect(only.title).toBe('A score needs at least one part');
  });

  it('puts Add part at the top and lists the parts in a dropdown, choosing one to configure it', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    const onSelect = vi.fn(); const onAdd = vi.fn();
    render(<PartsDialog {...partsProps(base, band, { onSelect, onAdd, notice: 'Guitar updated.' })} />);
    const dialog = screen.getByRole('dialog', { name: 'Parts' });
    const choose = within(dialog).getByLabelText<HTMLSelectElement>('Part');
    expect(Array.from(choose.options).map(option => option.textContent)).toEqual(['Guitar', 'Mandolin']);
    expect(choose.value).toBe('0');
    expect(within(dialog).getByRole('status').textContent).toBe('Guitar updated.');
    fireEvent.change(choose, { target: { value: '1' } });
    expect(onSelect).toHaveBeenLastCalledWith(1);
    fireEvent.click(within(dialog).getByRole('button', { name: '＋ Add part…' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    // Add part comes before the part's settings.
    const buttons = within(dialog).getAllByRole('button').map(button => button.textContent);
    expect(buttons.indexOf('＋ Add part…')).toBeLessThan(buttons.indexOf('Apply settings'));
  });

  it('lists the parts in the file\'s order, not the edited part first', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    render(<PartsDialog {...partsProps(base, band, { names: ['Mandolin', 'Guitar'], order: [1, 0] })} />);
    const choose = within(screen.getByRole('dialog', { name: 'Parts' })).getByLabelText<HTMLSelectElement>('Part');
    expect(Array.from(choose.options).map(option => option.textContent)).toEqual(['Guitar', 'Mandolin']);
    // The edited part (track 0) is the one selected.
    expect(choose.selectedOptions[0].textContent).toBe('Mandolin');
  });

  it('changes the edited guitar part\'s name, sound and tuning from its own presets', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    const onApply = vi.fn(() => null);
    render(<PartsDialog {...partsProps(base, band, { onApply })} />);
    const dialog = screen.getByRole('dialog', { name: 'Parts' });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Part').selectedOptions[0].textContent).toBe('Guitar');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Tuning preset').value).toBe('Guitar standard');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Tuning preset').selectedOptions[0].textContent).toBe('Guitar standard — E A D G B E');
    expect(within(dialog).queryByLabelText('5th-string capo')).toBeNull();
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Part sound').value).toBe('25');

    fireEvent.change(within(dialog).getByLabelText('Tuning preset'), { target: { value: 'Guitar drop D' } });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('String 6 note').selectedOptions[0].textContent).toBe('D2');
    fireEvent.change(within(dialog).getByLabelText('Part name'), { target: { value: 'Lead guitar' } });
    fireEvent.change(within(dialog).getByLabelText('Part sound'), { target: { value: '24' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    const [candidate] = onApply.mock.calls[0] as unknown as [{ source: string }];
    expect(listed(candidate.source, 'P1')).toContain('<part-name>Lead guitar</part-name>');
    expect(listed(candidate.source, 'P1')).toContain('<midi-program>25</midi-program>');
    expect(part(candidate.source, 'P1')).toContain('<staff-tuning line="1"><tuning-step>D</tuning-step><tuning-octave>2</tuning-octave></staff-tuning>');
    expect(part(candidate.source, 'P2')).toBe(part(band, 'P2'));
    expect(listed(candidate.source, 'P2')).toBe(listed(band, 'P2'));
  });

  // The part keeps its name, so only its sound goes into the part list.
  it('changes a part\'s sound alone, keeping the name the file has', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    const onApply = vi.fn(() => null);
    render(<PartsDialog {...partsProps(base, band, { onApply })} />);
    const dialog = screen.getByRole('dialog', { name: 'Parts' });
    fireEvent.change(within(dialog).getByLabelText('Part sound'), { target: { value: '24' } });
    expect(within(dialog).getByLabelText<HTMLInputElement>('Part name').value).toBe('Guitar');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    const [candidate] = onApply.mock.calls[0] as unknown as [{ source: string }];
    expect(listed(candidate.source, 'P1')).toContain('<part-name>Guitar</part-name>');
    expect(listed(candidate.source, 'P1')).toContain('<midi-program>25</midi-program>');
    expect(listed(candidate.source, 'P2')).toBe(listed(band, 'P2'));
  });

  // A five-string banjo: a capo preset sets the capo and the 5th-string capo that follows it.
  it('carries a capo preset into the capo fields, over the measures its tuning covers', () => {
    const base = readMusicXml(rich, 'rich.musicxml');
    render(<PartsDialog {...partsProps(base, rich)} />);
    const dialog = screen.getByRole('dialog', { name: 'Parts' });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Tuning preset').value).toBe('Open G');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Capo').value).toBe('0');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('5th-string capo').value).toBe('');
    // The fixture tunes again in measure 2, so a change covers measure 1 only.
    expect(dialog.textContent).toContain('A tuning change would apply to measures 1–1; measure 2 changes tuning again and is not affected.');
    fireEvent.change(within(dialog).getByLabelText('Tuning preset'), { target: { value: 'Open A' } });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Capo').value).toBe('2');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('5th-string capo').value).toBe('7');
    // Open A adds a capo to the same open-string tuning, so the tuning itself
    // is unchanged and its range is described as a possible future change.
    expect(dialog.textContent).toContain('A tuning change would apply to measures 1–1; measure 2 changes tuning again and is not affected.');
  });

  it('writes the 5th-string capo chosen by hand', () => {
    const base = readMusicXml(rich, 'rich.musicxml');
    const onApply = vi.fn(() => null);
    render(<PartsDialog {...partsProps(base, rich, { onApply })} />);
    const dialog = screen.getByRole('dialog', { name: 'Parts' });
    const apply = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Apply settings' });
    fireEvent.change(within(dialog).getByLabelText('5th-string capo'), { target: { value: '7' } });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('5th-string capo').value).toBe('7');
    expect(apply.disabled).toBe(false);
    fireEvent.click(apply);
    const [candidate] = onApply.mock.calls[0] as unknown as [{ source: string }];
    expect(candidate.source).toContain('<miscellaneous-field name="playtab-fifth-string-capo">7</miscellaneous-field>');
    // 'None' clears the 5th-string capo the player chose by hand.
    fireEvent.change(within(dialog).getByLabelText('5th-string capo'), { target: { value: '' } });
    const fifth = within(dialog).getByLabelText<HTMLSelectElement>('5th-string capo');
    expect(fifth.value).toBe('');
    expect(fifth.selectedOptions[0].textContent).toBe('None');
  });

  it('refuses an empty part name before applying', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    render(<PartsDialog {...partsProps(base, band)} />);
    const dialog = screen.getByRole('dialog', { name: 'Parts' });
    fireEvent.change(within(dialog).getByLabelText('Part name'), { target: { value: ' ' } });
    expect(within(dialog).getByRole('alert').textContent).toContain('Give the part a name');
    expect(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Apply settings' }).disabled).toBe(true);
  });

  it('chooses each lane\'s drum for a drum part, with no capo or sound', () => {
    const drumBand = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
    const added = addMusicXmlPart(drumBand, readMusicXml(drumBand, 'band.musicxml').score, { name: 'Drums', tuning: [42, 38, 36], program: 0, drums: true });
    const source = setEditedPart(added.source, added.partId);
    const base = readMusicXml(source, 'band.musicxml');
    const onApply = vi.fn(() => null);
    render(<PartsDialog {...partsProps(base, source, { onApply })} />);
    const dialog = screen.getByRole('dialog', { name: 'Parts' });
    const lanes = within(dialog).getByRole('group', { name: 'Lanes' });
    expect(within(lanes).getByLabelText<HTMLSelectElement>('Lane 2 drum').selectedOptions[0].textContent).toBe('Acoustic Snare');
    expect(within(dialog).queryByLabelText('Capo')).toBeNull();
    expect(within(dialog).queryByLabelText('Part sound')).toBeNull();
    expect(dialog.textContent).toContain('Keep each hit');
    fireEvent.change(within(lanes).getByLabelText('Lane 2 drum'), { target: { value: '40' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    const [candidate] = onApply.mock.calls[0] as unknown as [{ source: string }];
    expect(readMusicXml(candidate.source, 'band.musicxml').score.tracks[0].staves.find(staff => staff.tuning.length)!.tuning).toEqual([42, 40, 36]);
  });

  it('names a drum part\'s lanes and hits and chooses a hit by drum', () => {
    const commands = new Proxy({}, { get: () => ({ label: 'Command', run: () => undefined }) }) as never;
    const onDrum = vi.fn();
    const selection = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 2, fret: 0, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null };
    const { unmount } = render(<SelectionInspector selection={selection} details={{ offset: 'Offset 0', pitch: 'Acoustic Snare', grace: null, drums: true, tuning: [42, 38, 36], pitchValue: 38 }}
      measureCount={1} beatCount={1} onNavigate={() => undefined} fretDraft="0" onFretDraft={() => undefined} moveString="1" onMoveString={() => undefined}
      moveMode="fret" onMoveMode={() => undefined} moveOutcome={null} commands={commands} strings={3} onDrum={onDrum} />);
    expect(screen.getByText('Drum hit')).toBeTruthy();
    expect(screen.getByText('Lane 2')).toBeTruthy();
    const drum = screen.getByLabelText<HTMLSelectElement>('Drum');
    expect(drum.selectedOptions[0].textContent).toBe('Acoustic Snare');
    // A lane plays its own drum and those above it.
    expect(Array.from(drum.options).map(option => Number(option.value))[0]).toBe(38);
    fireEvent.change(drum, { target: { value: '40' } });
    expect(onDrum).toHaveBeenCalledWith(40);
    unmount();
    // A rest on a lane has no drum yet: the menu offers drums and sends none of them.
    const onNoDrum = vi.fn();
    render(<SelectionInspector selection={{ ...selection, kind: 'rest' as const, fret: null }} details={{ offset: 'Offset 0', pitch: 'Closed Hi-Hat', grace: null, drums: true, tuning: [42, 38, 36], pitchValue: null }}
      measureCount={1} beatCount={1} onNavigate={() => undefined} fretDraft="0" onFretDraft={() => undefined} moveString="1" onMoveString={() => undefined}
      moveMode="fret" onMoveMode={() => undefined} commands={commands} strings={3} onDrum={onNoDrum} />);
    expect(screen.getByText('Rest')).toBeTruthy();
    const empty = screen.getByLabelText<HTMLSelectElement>('Drum');
    expect(empty.selectedOptions[0].textContent).toBe('Choose a drum…');
    fireEvent.change(empty, { target: { value: '' } });
    expect(onNoDrum).not.toHaveBeenCalled();
  });

  it('runs Apply on Enter in the Fret field only while Apply is enabled', () => {
    const selection = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 2, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null };
    const commandsWith = (disabled: boolean) => {
      const run = vi.fn();
      const commands = new Proxy({}, { get: (_, key) => key === 'apply-fret' ? { label: 'Apply', disabled, run } : { label: 'Command', run: () => undefined } }) as never;
      return { run, commands };
    };
    const renderWith = (commands: unknown) => render(<SelectionInspector selection={selection} details={{ offset: 'Offset 0', pitch: 'E2', grace: null }}
      measureCount={1} beatCount={1} onNavigate={() => undefined} fretDraft="5" onFretDraft={() => undefined} onMoveTo={() => undefined}
      moveMode="fret" onMoveMode={() => undefined} commands={commands as never} strings={5} />);
    const disabled = commandsWith(true);
    const first = renderWith(disabled.commands);
    fireEvent.keyDown(screen.getByLabelText('Fret'), { key: 'Enter' });
    expect(disabled.run).not.toHaveBeenCalled();
    first.unmount();
    const enabled = commandsWith(false);
    renderWith(enabled.commands);
    fireEvent.keyDown(screen.getByLabelText('Fret'), { key: 'Enter' });
    expect(enabled.run).toHaveBeenCalledTimes(1);
  });

  it('says why the selected note has no string that plays it', () => {
    const commands = new Proxy({}, { get: () => ({ label: 'Command', run: () => undefined }) }) as never;
    const selection = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 2, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null, mappingReason: 'No string plays this pitch.' };
    render(<SelectionInspector selection={selection} details={{ offset: 'Offset 0', pitch: 'G3', grace: null }}
      measureCount={1} beatCount={1} onNavigate={() => undefined} fretDraft="2" onFretDraft={() => undefined} onMoveTo={() => undefined}
      moveMode="fret" onMoveMode={() => undefined} commands={commands} strings={5} />);
    const reason = screen.getByText('No string plays this pitch.');
    expect(reason.tagName).toBe('P');
    expect(reason.className).toContain('editor-selection-reason');
  });

  it('offers every string but the selected one as a move target, from 1 to the score\'s strings', () => {
    const selection = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 2, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null };
    const onMoveTo = vi.fn(); const onNavigate = vi.fn();
    const commands = new Proxy({}, { get: () => ({ label: 'Command', run: () => undefined }) }) as never;
    render(<SelectionInspector selection={selection} details={{ offset: 'Offset 0', pitch: 'G3', grace: null }}
      measureCount={1} beatCount={1} onNavigate={onNavigate} fretDraft="2" onFretDraft={() => undefined} onMoveTo={onMoveTo}
      moveMode="fret" onMoveMode={() => undefined} commands={commands} strings={4} />);
    const targets = screen.getAllByRole('button', { name: /^String \d$/ });
    expect(targets.map(button => button.getAttribute('aria-label'))).toEqual(['String 1', 'String 2', 'String 3', 'String 4']);
    expect(screen.getByRole('button', { name: 'String 3' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'String 1' }));
    expect(onMoveTo).toHaveBeenCalledWith(1);
    // The empty choice in the string menu clears the string the selection is on.
    fireEvent.change(screen.getByLabelText('Selection string'), { target: { value: '' } });
    expect(onNavigate).toHaveBeenLastCalledWith({ string: null });
  });
});
