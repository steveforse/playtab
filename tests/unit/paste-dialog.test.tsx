// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { copyMusicXmlMeasures, cutMusicXmlMeasures } from '../../app/frontend/music/editor/clipboard';
import { PasteDialog } from '../../app/frontend/editor/dialogs/PasteDialog';

Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
afterEach(cleanup);

// BW-07: pasting measures in a band score, with or without the other parts.
const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const guitarMeasure = (source: string, index: number) =>
  new DOMParser().parseFromString(source, 'application/xml').querySelectorAll('part[id="P2"] > measure')[index];

describe('pasting in a band score', () => {
  it('pastes the other parts copied with the banjo, or rests for them', () => {
    const base = readMusicXml(band, 'band.musicxml');
    const clipboard = copyMusicXmlMeasures(band, base.score, 0, 0);
    const onApply = vi.fn((_candidate: string) => null);
    render(<PasteDialog target={{ base, measure: 2, replaceFrom: null, replaceCount: 0 }} clipboard={clipboard} onApply={onApply} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Paste passage' });
    const all = within(dialog).getByLabelText<HTMLInputElement>('Also paste Guitar');
    expect(all.checked).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste' }));
    expect(guitarMeasure(onApply.mock.calls[0][0], 1).getElementsByTagName('fret')).toHaveLength(4);

    fireEvent.click(all);
    expect(dialog.textContent).toContain('The other parts get rests in the new measures.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste' }));
    expect(guitarMeasure(onApply.mock.calls[1][0], 1).getElementsByTagName('rest')).toHaveLength(1);
  });

  it('pastes a cut passage into the edited part only, since only it was cut', () => {
    const base = readMusicXml(band, 'band.musicxml');
    const cut = cutMusicXmlMeasures(band, base.score, 0, 0);
    expect(cut.clipboard.parts).toBeUndefined();
    render(<PasteDialog target={{ base, measure: 2, replaceFrom: null, replaceCount: 0 }} clipboard={cut.clipboard} onApply={() => null} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Paste passage' });
    expect(within(dialog).queryByLabelText('Also paste Guitar')).toBeNull();
    expect(dialog.textContent).toContain('The other parts get rests in the new measures.');
  });

  it('says why when the other parts cannot be read from the score, instead of offering them', () => {
    const base = readMusicXml(band, 'band.musicxml');
    const clipboard = copyMusicXmlMeasures(band, base.score, 0, 0);
    expect(clipboard.parts?.length).toBeGreaterThan(0);
    render(<PasteDialog target={{ base: { ...base, source: '<score-partwise>' }, measure: 2, replaceFrom: null, replaceCount: 0 }} clipboard={clipboard} onApply={() => null} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Paste passage' });
    expect(within(dialog).queryByLabelText('Also paste Guitar')).toBeNull();
    expect(within(dialog).getByRole('alert')).toBeTruthy();
  });
});
