import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { dimOtherParts } from '../../app/frontend/music/dimParts';
import './editor/support';

const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');

describe('dimmed parts while editing', () => {
  it('preserves styles on elements added while their track was dimmed', () => {
    const { score } = readMusicXml(band, 'band.musicxml');
    dimOtherParts(score, true);
    const beat = score.tracks[1].staves[0].bars[0].voices[0].beats[0];
    const added = new model.Note();
    const own = new model.NoteStyle();
    added.style = own;
    beat.addNote(added);
    dimOtherParts(score, false);
    expect(added.style).toBe(own);
    dimOtherParts({} as model.Score, false);
  });
  it('greys every element of the other parts and restores their own styles after', () => {
    const { score } = readMusicXml(band, 'band.musicxml');
    const [banjo, guitar] = score.tracks;
    const note = guitar.staves[0].bars[0].voices[0].beats[0].notes[0];
    const own = new model.NoteStyle();
    note.style = own;

    dimOtherParts(score, true);
    expect(banjo.style).toBeUndefined();
    expect(banjo.staves[0].bars[0].voices[0].beats[0].notes[0].style).toBeUndefined();
    const grey = note.style!.colors.get(model.NoteSubElement.GuitarTabFretNumber)!;
    expect([grey.r, grey.g, grey.b]).toEqual([150, 158, 146]);
    expect(guitar.style!.colors.get(model.TrackSubElement.TrackName)).toBeTruthy();
    expect(guitar.staves[0].bars[0].style!.colors.get(model.BarSubElement.GuitarTabsStaffLine)).toBeTruthy();
    expect(guitar.staves[0].bars[0].voices[0].beats[0].style!.colors.get(model.BeatSubElement.GuitarTabStem)).toBeTruthy();

    // Dimming again keeps the original to come back to.
    dimOtherParts(score, true);
    dimOtherParts(score, false);
    expect(note.style).toBe(own);
    expect(guitar.style).toBeUndefined();
    expect(guitar.staves[0].bars[0].style).toBeUndefined();
  });
});
