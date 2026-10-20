import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { showNotation } from '../../../app/frontend/Player';
import { inspectMusicXmlClef, inspectMusicXmlKey, readClefChanges, setMusicXmlClef, setMusicXmlKey } from '../../../app/frontend/music/musicxml-editor';
import { addMusicXmlPart, setEditedPart } from '../../../app/frontend/music/editor/parts';
import './support';
import { rich } from './support';

const preview = (source: string) => readMusicXml(source, 'rich.musicxml');
const xml = (source: string) => new DOMParser().parseFromString(source, 'application/xml');
const clefsOf = (source: string, number: string) => Array.from(xml(source).getElementsByTagName('clef')).filter(clef => clef.getAttribute('number') === number)
  .map(clef => `${clef.getElementsByTagName('sign')[0].textContent}${clef.getElementsByTagName('line')[0].textContent}${clef.getElementsByTagName('clef-octave-change')[0]?.textContent ?? ''}`);

describe('clef changes', () => {
  it('sets a clef at a measure that holds until the next, in the source and on the notation staff', () => {
    const source = setMusicXmlClef(rich, 1, 'bass');
    expect(readClefChanges(source)).toEqual([{ part: 'P1', measure: 2, clef: 'bass' }]);
    expect(source).toContain('name="playtab-clefs">P1:2:bass<');
    expect(inspectMusicXmlClef(source, 1)).toEqual({ here: 'bass', effective: 'bass' });
    expect(inspectMusicXmlClef(source, 0)).toEqual({ here: null, effective: null });
    // The notation staff has an ordinary clef for other programs; the TAB clef is untouched.
    expect(clefsOf(source, '1')).toEqual(['G2', 'F4']);
    expect(clefsOf(source, '2')).toEqual(['TAB5']);
  });

  it('is drawn from the measure it is set at, until the next change', () => {
    let source = setMusicXmlClef(rich, 0, 'treble');
    source = setMusicXmlClef(source, 1, 'tenor');
    const loaded = preview(source).score;
    showNotation(loaded, true);
    const bars = loaded.tracks[0].staves[0].bars;
    expect(bars.map(bar => bar.clef)).toEqual([model.Clef.G2, model.Clef.C4]);
    expect(bars[0].clefOttava).toBe(model.Ottavia.Regular);
    // Without a change the clef follows the instrument: an octave-down treble for a banjo.
    const plain = preview(rich).score;
    showNotation(plain, true);
    expect(plain.tracks[0].staves[0].bars.map(bar => [bar.clef, bar.clefOttava])).toEqual([[model.Clef.G2, model.Ottavia._8vb], [model.Clef.G2, model.Ottavia._8vb]]);
  });

  it('takes a change out again, and the opening clef returns to the banjo default', () => {
    const changed = setMusicXmlClef(setMusicXmlClef(rich, 0, 'bass'), 1, 'alto');
    expect(clefsOf(changed, '1')).toEqual(['F4', 'C3']);
    const half = setMusicXmlClef(changed, 1, 'auto');
    expect(clefsOf(half, '1')).toEqual(['F4']);
    expect(readClefChanges(half)).toEqual([{ part: 'P1', measure: 1, clef: 'bass' }]);
    const none = setMusicXmlClef(half, 0, 'auto');
    expect(readClefChanges(none)).toEqual([]);
    expect(none).not.toContain('playtab-clefs');
    expect(clefsOf(none, '1')).toEqual(['G2-1']);
    expect(setMusicXmlClef(none, 1, 'auto')).toBe(none);
  });

  it('puts the 8vb and 8va octave marks in the clef, and refuses a clef it does not know', () => {
    const source = setMusicXmlClef(setMusicXmlClef(rich, 0, 'treble-8va'), 1, 'treble-8vb');
    expect(clefsOf(source, '1')).toEqual(['G21', 'G2-1']);
    expect(() => setMusicXmlClef(rich, 1, 'soprano' as 'bass')).toThrow('Choose treble');
    expect(() => setMusicXmlClef(rich, 9, 'bass')).toThrow('cannot be found');
  });
});

describe('key changes', () => {
  it('writes a key change that holds until the next, and alphaTab draws it', () => {
    expect(inspectMusicXmlKey(rich, 1)).toEqual({ here: null, effective: 0 });
    const source = setMusicXmlKey(rich, 1, 2);
    expect(inspectMusicXmlKey(source, 1)).toEqual({ here: 2, effective: 2 });
    expect(inspectMusicXmlKey(source, 0)).toEqual({ here: null, effective: 0 });
    expect(preview(source).score.masterBars.map(bar => bar.keySignature)).toEqual([0, 2]);
    // MusicXML's order: the key comes before the time.
    expect(source).toMatch(/<attributes><key><fifths>2<\/fifths><\/key><time>/);
    const flats = setMusicXmlKey(source, 1, -3);
    expect(preview(flats).score.masterBars[1].keySignature).toBe(-3);
  });

  it('takes a key change out, and keeps the opening key for Score settings', () => {
    const source = setMusicXmlKey(rich, 1, 2);
    const removed = setMusicXmlKey(source, 1, null);
    expect(removed).not.toContain('<fifths>2</fifths>');
    expect(inspectMusicXmlKey(removed, 1).effective).toBe(0);
    expect(setMusicXmlKey(removed, 1, null)).toBe(removed);
    expect(() => setMusicXmlKey(rich, 0, 2)).toThrow('Score settings');
    expect(() => setMusicXmlKey(rich, 1, 8)).toThrow('7 flats');
    expect(() => setMusicXmlKey(rich, 9, 1)).toThrow('cannot be found');
  });

  it('refuses a percussion clef on a pitched part, and says why', () => {
    expect(() => setMusicXmlClef(rich, 1, 'percussion')).toThrow('The percussion clef is for drum parts');
    // Taking a change out still works, so a clef that is already there can go.
    const bass = setMusicXmlClef(rich, 1, 'bass');
    expect(setMusicXmlClef(bass, 1, 'auto')).not.toContain('playtab-clefs');
  });

  it('draws a percussion clef on a drum part as the neutral clef, and keeps the other clefs', () => {
    const added = addMusicXmlPart(rich, preview(rich).score, { name: 'Drums', tuning: [49, 46, 42, 38, 36], program: 0, drums: true });
    const source = setMusicXmlClef(setEditedPart(added.source, added.partId), 1, 'percussion');
    expect(readClefChanges(source)).toEqual([{ part: added.partId, measure: 2, clef: 'percussion' }]);
    const loaded = preview(source).score;
    showNotation(loaded, true);
    // A drum part's notation is its derived percussion staff, which is always drawn on the percussion clef.
    expect(loaded.tracks[0].staves[0].bars.map(bar => bar.clef)).toEqual([model.Clef.Neutral, model.Clef.Neutral]);
    expect(readClefChanges(setMusicXmlClef(source, 1, 'bass'))).toEqual([{ part: added.partId, measure: 2, clef: 'bass' }]);
  });
});
