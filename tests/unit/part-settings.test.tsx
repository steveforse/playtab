// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { inspectMusicXmlScoreSettings } from '../../app/frontend/music/musicxml-editor';
import { SettingsDialog } from '../../app/frontend/editor/dialogs/SettingsDialog';
import { SelectionInspector } from '../../app/frontend/editor/sidebar/SelectionInspector';
import { addMusicXmlPart, setEditedPart } from '../../app/frontend/music/editor/parts';

Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
afterEach(cleanup);

// BW-04: the edited part's name, sound, tuning and capo in Score settings.
const band = fs.readFileSync('tests/fixtures/editor-guitar-mandolin.musicxml', 'utf8');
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

  it('changes the edited guitar part\'s name, sound and tuning from its own presets', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    const onApply = vi.fn(() => null);
    render(<SettingsDialog target={{ base, info: inspectMusicXmlScoreSettings(band, base.score) }} onApply={onApply} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Score settings' });
    expect(within(dialog).getByRole('heading', { name: 'Part: Guitar' })).toBeTruthy();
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

  it('refuses an empty part name before applying', () => {
    const base = readMusicXml(band, 'guitar-mandolin.musicxml');
    render(<SettingsDialog target={{ base, info: inspectMusicXmlScoreSettings(band, base.score) }} onApply={() => null} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Score settings' });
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
    render(<SettingsDialog target={{ base, info: inspectMusicXmlScoreSettings(source, base.score) }} onApply={onApply} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Score settings' });
    const lanes = within(dialog).getByRole('group', { name: 'Lanes' });
    expect(within(lanes).getByLabelText<HTMLSelectElement>('Lane 2 drum').selectedOptions[0].textContent).toBe('Acoustic Snare');
    expect(within(dialog).queryByLabelText('Capo')).toBeNull();
    expect(within(dialog).queryByLabelText('Part sound')).toBeNull();
    expect(dialog.textContent).toContain('Keep each hit');
    fireEvent.change(within(lanes).getByLabelText('Lane 2 drum'), { target: { value: '40' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    const [candidate] = onApply.mock.calls[0] as unknown as [{ source: string }];
    expect(readMusicXml(candidate.source, 'band.musicxml').score.tracks[0].staves[0].tuning).toEqual([42, 40, 36]);
  });

  it('names a drum part\'s lanes and hits and chooses a hit by drum', () => {
    const commands = new Proxy({}, { get: () => ({ label: 'Command', run: () => undefined }) }) as never;
    const onDrum = vi.fn();
    const selection = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 2, fret: 0, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null };
    render(<SelectionInspector selection={selection} details={{ offset: 'Offset 0', pitch: 'Acoustic Snare', grace: null, drums: true, tuning: [42, 38, 36], pitchValue: 38 }}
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
  });
});
