import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote, inspectMusicXmlSpelling, removeMusicXmlNotes, transposeMusicXmlBeats } from '../../../app/frontend/music/musicxml-editor';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const wide = readMusicXml(tie, 'tie.musicxml').score;
const first = { measure: 0, beat: 0, voice: 0 };
const quarter = { measure: 1, beat: 0, voice: 0 };
const rest = { measure: 1, beat: 1, voice: 0 };

describe('removing a note', () => {
  it('names what is attached to it, and a beat the source does not have as drawn', () => {
    // A bend is a dependency the editor reports before removing the note.
    const bent = tie.replace('<string>4</string><fret>0</fret></technical>', '<string>4</string><fret>0</fret><bend><bend-alter>1</bend-alter></bend></technical>');
    expect(bent).not.toBe(tie);
    const removed = removeMusicXmlNotes(bent, wide, first)!;
    expect(removed.dependencies).toContain('bend');
    // The source has a rest where the score shows a note.
    const rested = tie.replace(/<note><pitch><step>D<\/step><octave>3<\/octave><\/pitch><duration>4<\/duration>[\s\S]*?<\/note>/, '<note><rest/><duration>4</duration><voice>1</voice><type>whole</type><staff>1</staff></note>');
    expect(() => removeMusicXmlNotes(rested, wide, first)).toThrow('cannot be matched safely for removal');
    // A string the beat does not have leaves nothing to remove.
    expect(removeMusicXmlNotes(tie, wide, { ...first, string: 9 } as never)).toBeNull();
  });
});

describe('adding a note', () => {
  it('refuses a string with no tuning, and a beat that is not the one the source has', () => {
    expect(() => addMusicXmlNote(tie, wide, { ...first, string: 9, fret: 2 })).toThrow('no valid source tuning');
    // A rest drawn where the source has a note.
    const noted = tie.replace('<note><rest/><duration>3</duration><voice>1</voice><type>half</type><dot/><staff>1</staff></note>',
      '<note><pitch><step>D</step><octave>3</octave></pitch><duration>3</duration><voice>1</voice><type>half</type><dot/><staff>1</staff></note>');
    expect(noted).not.toBe(tie);
    expect(() => addMusicXmlNote(noted, wide, { ...rest, string: 3, fret: 2 })).toThrow('does not match the selected beat');
    // A chord drawn where the source has a different one, or a rest.
    const other = tie.replace('<string>4</string><fret>0</fret>', '<string>4</string><fret>9</fret>');
    expect(() => addMusicXmlNote(other, wide, { ...first, string: 3, fret: 2 })).toThrow('source chord does not match the selected beat');
    expect(() => addMusicXmlNote(tie, wide, { ...quarter, string: 3, fret: 2 })).not.toThrow();
  });
});

describe('spelling and moving', () => {
  it('reports no notes for a rest, and refuses to move a beat with none', () => {
    expect(inspectMusicXmlSpelling(tie, wide, rest)).toEqual({ spelling: null, available: [], courtesy: null, quarter: null });
    expect(() => transposeMusicXmlBeats(tie, wide, [rest], 2)).toThrow('Select a note to move.');
  });
});
