import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlGraceSlur, addMusicXmlNote, addMusicXmlSlur, changeMusicXmlAnchor, copyMusicXmlMeasures, cutMusicXmlMeasures, pasteMusicXmlMeasures,
  removeMusicXmlNotes, setMusicXmlClef, transposeMusicXmlBeats } from '../../../app/frontend/music/musicxml-editor';
import { addMusicXmlPart, moveMusicXmlPart, removeMusicXmlPart, setEditedPart } from '../../../app/frontend/music/editor/parts';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const scoreOf = (source: string) => readMusicXml(source, 'tie.musicxml').score;
const wide = scoreOf(tie);
const shortened = tie.replace(/<measure number="2">[\s\S]*<\/part>/, '</part>');
const first = { measure: 0, beat: 0, voice: 0 };
const missing = { measure: 0, beat: 99, voice: 0 };

describe('clipboard edits', () => {
  it('refuse a source that is not the rendered score, an empty clipboard and a bad choice', () => {
    expect(() => copyMusicXmlMeasures(shortened, wide, 0, 1)).toThrow('source measure count does not match the rendered score');
    const clipboard = copyMusicXmlMeasures(tie, wide, 0, 0);
    expect(() => pasteMusicXmlMeasures(tie, wide, clipboard, 0, 'copy' as never, 'frets')).toThrow('Choose Insert measures before');
    expect(() => pasteMusicXmlMeasures(tie, wide, clipboard, 0, 'insert', 'tones' as never)).toThrow('Choose Keep frets or Keep pitches.');
    expect(() => pasteMusicXmlMeasures(tie, wide, clipboard, 9, 'insert', 'frets')).toThrow('destination measure cannot be identified safely');
    expect(() => pasteMusicXmlMeasures(shortened, wide, clipboard, 1, 'insert', 'frets')).toThrow('destination measure cannot be identified safely');
    expect(() => pasteMusicXmlMeasures(tie, wide, { ...clipboard, measures: [] }, 0, 'insert', 'frets')).toThrow('The clipboard is empty.');
    expect(() => cutMusicXmlMeasures(shortened, wide, 0, 1)).toThrow('source measure count does not match the rendered score');
  });
});

describe('part edits', () => {
  it('refuse parts that cannot be found, too long a name, and a score they cannot match', () => {
    expect(() => setEditedPart(tie, 'P9')).toThrow();
    expect(() => removeMusicXmlPart(tie, 'P9')).toThrow();
    expect(() => moveMusicXmlPart(tie, 'P9', 'up')).toThrow();
    const spec = { name: 'x'.repeat(200), instrumentId: 'banjo' } as never;
    expect(() => addMusicXmlPart(tie, wide, spec)).toThrow();
    expect(() => addMusicXmlPart(shortened, wide, { name: 'Guitar' } as never)).toThrow();
  });
});

describe('note edits', () => {
  it('refuse a beat they cannot find or match, in the source or the rendered score', () => {
    expect(() => addMusicXmlNote(tie, wide, { ...missing, string: 3, fret: 2 })).toThrow('source beat cannot be mapped safely');
    // A rest has no note to remove.
    expect(removeMusicXmlNotes(tie, wide, { measure: 1, beat: 1, voice: 0 })).toBeNull();
    const otherSource = tie.replace('<string>4</string><fret>0</fret>', '<string>4</string><fret>7</fret>');
    expect(() => removeMusicXmlNotes(otherSource, wide, first)).toThrow('source chord does not match the selected beat');
  });
});

describe('spans, anchors, clefs and moving notes', () => {
  it('refuse a beat that is not an ordinary one, a bar that is not there, and a note with no string', () => {
    expect(() => addMusicXmlSlur(tie, wide, missing, null)).toThrow('Select an ordinary beat first.');
    expect(() => addMusicXmlGraceSlur(tie, wide, first)).toThrow();
    expect(() => changeMusicXmlAnchor(tie, wide, missing, 'words', null, 'Hello')).toThrow();
    expect(() => changeMusicXmlAnchor(tie, wide, first, 'words', null, 'x'.repeat(500))).toThrow('Text must be 1–');
    expect(() => setMusicXmlClef(tie, 0, 'soprano' as never)).toThrow('Choose treble');
    expect(() => transposeMusicXmlBeats(tie, wide, [first], 40)).toThrow('Move by 1 to 24 semitones.');
    expect(() => transposeMusicXmlBeats(tie, wide, [{ measure: 1, beat: 1, voice: 0 }], 2)).toThrow('Select a note to move.');
  });
});
