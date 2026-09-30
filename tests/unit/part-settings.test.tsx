// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { inspectMusicXmlScoreSettings } from '../../app/frontend/music/musicxml-editor';
import { SettingsDialog } from '../../app/frontend/editor/dialogs/SettingsDialog';

Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
afterEach(cleanup);

// BW-04: the edited part's name, sound, tuning and capo in Score settings.
const band = fs.readFileSync('tests/fixtures/editor-guitar-mandolin.musicxml', 'utf8');
const part = (source: string, id: string) => new RegExp(`<part id="${id}">[\\s\\S]*?</part>`).exec(source)![0];
const listed = (source: string, id: string) => new RegExp(`<score-part id="${id}">[\\s\\S]*?</score-part>`).exec(source)![0];

describe('part settings', () => {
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
});
