import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlGraceGroup, addMusicXmlGlissando, removeMusicXmlSlur, connectMusicXmlTransition, addMusicXmlGraceSlur, addMusicXmlNote, addMusicXmlSlur, changeMusicXmlAnchor, copyMusicXmlMeasures, cutMusicXmlMeasures, pasteMusicXmlMeasures,
  insertMusicXmlMeasure, removeMusicXmlNotes, setMusicXmlClef, setMusicXmlKey, transposeMusicXmlBeats } from '../../../app/frontend/music/musicxml-editor';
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

describe('transitions between notes of one string', () => {
  const quarterOf = (fret: number, extra = '') => `<note><pitch><step>E</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff><notations><technical><string>4</string><fret>${fret}</fret></technical>${extra}</notations></note>`;
  // Measure two: three quarter notes on string 4 (frets 0, 2, 4) and a quarter rest.
  const measure = (second = '', third = '') => tie.replace(/<measure number="2">[\s\S]*<\/measure>/,
    `<measure number="2">${quarterOf(0)}${quarterOf(2, second)}${quarterOf(4, third)}<note><rest/><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note></measure>`);
  const at = (beat: number, fret: number) => ({ measure: 1, beat, voice: 1, string: 4, fret });

  it('refuses a destination that already ends one, and numbers a new slide after the ones in the bar', () => {
    const ending = measure('<slide type="stop" number="1"/>');
    expect(() => connectMusicXmlTransition(ending, scoreOf(ending), 'hammer-on', at(0, 0), at(1, 2))).toThrow('destination already ends a tie or transition');
    const crowded = measure('', '<slide type="start" number="1"/>');
    const joined = connectMusicXmlTransition(crowded, scoreOf(crowded), 'slide', at(0, 0), at(1, 2));
    expect(joined).toContain('<slide type="start" number="2"/>');
    expect(joined).toContain('<slide type="stop" number="2"/>');
  });
});

describe('adding a part', () => {
  const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
  const bandScore = readMusicXml(band, 'band.musicxml').score;
  const spec = { name: 'Mandolin', tuning: [76, 69, 62, 55], program: 25 };

  it('refuses what it cannot write, and says what to change', () => {
    expect(() => addMusicXmlPart(band, bandScore, { ...spec, name: '   ' })).toThrow('Give the part a name.');
    expect(() => addMusicXmlPart(band, bandScore, { ...spec, name: 'x'.repeat(200) })).toThrow('A part name can be at most');
    expect(() => addMusicXmlPart(band, bandScore, { ...spec, tuning: [] })).toThrow('one to twelve strings');
    expect(() => addMusicXmlPart(band, bandScore, { ...spec, tuning: [10, 62] })).toThrow('one to twelve strings');
    expect(() => addMusicXmlPart(band, bandScore, { ...spec, program: 200 })).toThrow('Choose a sound from the list.');
    expect(() => addMusicXmlPart(band, bandScore, { ...spec, capo: 20 })).toThrow('Capo must be a fret from 0 to 12.');
    // Another part with a different number of measures blocks measure changes.
    const crowded = (() => { let source = band; for (let part = 0; part < 14; part++) source = addMusicXmlPart(source, bandScore, { ...spec, name: `Extra ${part}` }).source; return source; })();
    expect(() => addMusicXmlPart(crowded, bandScore, spec)).toThrow('A score can have at most 16 parts.');
  });

  it('gives a drum part the drum channel, a capo where asked, and an unused id and channel to the rest', () => {
    const drums = addMusicXmlPart(band, bandScore, { name: 'Kit', tuning: [36, 38, 42], program: 0, drums: true });
    expect(drums.source).toMatch(/<midi-channel>10<\/midi-channel>/);
    const capoed = addMusicXmlPart(band, bandScore, { ...spec, capo: 2 });
    expect(capoed.source).toContain('<capo>2</capo>');
    expect(capoed.partId).toMatch(/^P\d+$/);
    // A taken id is skipped.
    const taken = band.replaceAll('id="P2"', 'id="P3"');
    expect(addMusicXmlPart(taken, bandScore, spec).partId).toBe('P4');
    // A part whose measures do not line up with the edited one stops measure changes, and so does copying their repeats.
    const lopsided = band.replace(/(<part id="P2">[\s\S]*?)<measure number="3">[\s\S]*?<\/measure>/, '$1');
    expect(() => insertMusicXmlMeasure(lopsided, bandScore, 0, 'after')).toThrow('does not have the same measures');
  });

  it('refuses to edit a part that is not tablature', () => {
    const staffOnly = band.replace(/<staff-details[\s\S]*?<\/staff-details>/g, '').replace(/<clef><sign>TAB<\/sign>[\s\S]*?<\/clef>/g, '<clef><sign>G</sign><line>2</line></clef>');
    expect(() => setEditedPart(staffOnly, 'P2')).toThrow('Only a part written as tablature can be edited.');
  });
});

describe('clefs and keys written into bars that have none', () => {
  const rich = fs.readFileSync('tests/fixtures/editor-rich.musicxml', 'utf8');
  const measure = (source: string, index: number) => Array.from(new DOMParser().parseFromString(source, 'application/xml').getElementsByTagName('measure'))[index];

  it('makes the attributes a key change needs, and takes them out with the change', () => {
    const keyed = setMusicXmlKey(tie, 1, 3);
    expect(measure(keyed, 1).getElementsByTagName('fifths')[0].textContent).toBe('3');
    expect(measure(keyed, 1).getElementsByTagName('attributes')).toHaveLength(1);
    const back = setMusicXmlKey(keyed, 1, null);
    expect(measure(back, 1).getElementsByTagName('attributes')).toHaveLength(0);
    expect(setMusicXmlKey(tie, 1, null)).toBe(tie);
  });

  it('writes a clef change for a source with no notation staff without trouble, and takes the notation clef out again', () => {
    expect(() => setMusicXmlClef(tie, 1, 'bass')).not.toThrow();
    const bass = setMusicXmlClef(rich, 1, 'bass');
    expect(measure(bass, 1).getElementsByTagName('clef').length).toBeGreaterThan(0);
    const auto = setMusicXmlClef(bass, 1, 'auto');
    expect(auto).not.toContain('data-playtab-clef');
  });
});

describe('slurs that overlap', () => {
  const across = [first, { measure: 1, beat: 0, voice: 0 }] as const;

  it('numbers up to six, refuses a seventh, and takes the innermost one off', () => {
    let source = tie;
    for (let count = 0; count < 6; count++) source = addMusicXmlSlur(source, scoreOf(source), across[0], across[1]);
    expect(source.match(/<slur type="start" number="\d"\/>/g)).toHaveLength(6);
    expect(() => addMusicXmlSlur(source, scoreOf(source), across[0], across[1])).toThrow('Too many slurs overlap here.');
    const lighter = removeMusicXmlSlur(source, scoreOf(source), first);
    expect(lighter.match(/<slur type="start"/g)).toHaveLength(5);
    expect(() => removeMusicXmlSlur(tie, wide, first)).toThrow('not under a slur');
    // One glissando at a time, and a line needs two notes.
    const glide = addMusicXmlGlissando(tie, wide, across[0]);
    expect(() => addMusicXmlGlissando(glide, scoreOf(glide), across[0])).toThrow('already runs here');
    expect(() => addMusicXmlSlur(tie, wide, first, first)).toThrow('needs two notes');
  });

  it('needs the note a grace note leads to', () => {
    const after = fs.readFileSync('tests/fixtures/editor-after-grace.musicxml', 'utf8');
    const lastGrace = after.replace(/<measure number="2">[\s\S]*<\/part>/, '</part>');
    expect(() => addMusicXmlGraceSlur(lastGrace, scoreOf(lastGrace), { measure: 0, beat: 2, voice: 0 })).toThrow('needs the note it leads to');
    // The note it leads to already ends six slurs: there is no number left for another.
    const graced = addMusicXmlGraceGroup(tie, wide, { measure: 0, beat: 0, voice: 0 }, [{ string: 2, fret: 2, from: 'none' } as never], 16);
    const crowded = graced.replace(/(<duration>4<\/duration><voice>1<\/voice><type>whole<\/type><staff>1<\/staff><notations>)/, `$1${[1, 2, 3, 4, 5, 6].map(number => `<slur type="stop" number="${number}"/>`).join('')}`);
    expect(crowded).not.toBe(graced);
    expect(() => addMusicXmlGraceSlur(crowded, scoreOf(crowded), { measure: 0, beat: 0, voice: 0 })).toThrow('Too many slurs overlap here.');
  });
});

