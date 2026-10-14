import { describe, expect, it, vi } from 'vitest';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import fs from 'node:fs';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { addMusicXmlGraceGroup, addMusicXmlNote } from '../../app/frontend/music/musicxml-editor';
import { createSourceIdentityMap, reconcileSourceIdentityMap, sourceBeatCount } from '../../app/frontend/music/source-identity';

vi.stubGlobal('DOMParser', DOMParser);
vi.stubGlobal('XMLSerializer', XMLSerializer);

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');

describe('source identity on files it cannot map', () => {
  it('honors an explicit carry over an unchanged occupant without assigning its identity twice', () => {
    const note = '<note><pitch><step>C</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><notations><technical><string>4</string><fret>0</fret></technical></notations></note>';
    const source = `<score-partwise><part id="P1"><measure number="1">${note}${note}</measure></part></score-partwise>`;
    const before = createSourceIdentityMap(source);
    const afterSource = source.replace('</measure>', '<direction><direction-type><words>New annotation</words></direction-type></direction></measure>');
    const after = reconcileSourceIdentityMap(source, before, afterSource, [
      { kind: 'measure', id: before.measureIds[0], address: '0' },
      { kind: 'note', id: before.noteIds[1], address: '0:1:0:main:main:4' },
    ]);
    expect(after.noteIds[0]).toBe(before.noteIds[1]);
    expect(after.noteIds[1]).toBe(before.noteIds[0]);
    expect(new Set(after.noteIds).size).toBe(2);
    expect(after.measureIds).toEqual(before.measureIds);
    expect(() => reconcileSourceIdentityMap(source, before, afterSource, [
      { kind: 'note', id: before.noteIds[0], address: '99:1:0:main:main:4' },
    ])).toThrow('The moved source note cannot be identified uniquely.');
  });

  it('refuses a file that is not a partwise score', () => {
    expect(() => sourceBeatCount('<score-timewise version="4.0"/>', 0, 1)).toThrow('Invalid MusicXML for source identity mapping.');
  });

  it('refuses a carry that names the same old note for two new ones', () => {
    const before = createSourceIdentityMap(tie);
    const added = '<note><pitch><step>D</step><octave>3</octave></pitch><duration>1</duration><voice>2</voice><type>quarter</type><staff>1</staff><notations><technical><string>4</string><fret>0</fret></technical></notations></note>';
    const after = tie.replace('</measure>\n    <measure number="2">', `${added}</measure>\n    <measure number="2">`);
    expect(after).not.toBe(tie);
    expect(() => reconcileSourceIdentityMap(tie, before, after, [
      { kind: 'note', id: before.noteIds[0], address: '0:1:0:main:main:4' },
      { kind: 'note', id: before.noteIds[0], address: '0:2:0:main:main:4' },
    ])).toThrow(/carried source note cannot be identified uniquely|Source identity carry is ambiguous/);
  });

  it('gives a map to a source that gained a grace note, each note with its own id', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const before = createSourceIdentityMap(paired);
    // A grace note is added before the second beat: its note has no beat of its own to link.
    const graced = paired.replace('<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>2</voice><type>quarter</type><staff>2</staff><notations><technical><string>3</string><fret>0</fret></technical></notations></note>\n    <note><rest/>',
      '<note><grace slash="yes"/><pitch><step>A</step><octave>3</octave></pitch><voice>2</voice><type>eighth</type><staff>2</staff><notations><technical><string>3</string><fret>2</fret></technical></notations></note><note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>2</voice><type>quarter</type><staff>2</staff><notations><technical><string>3</string><fret>0</fret></technical></notations></note>\n    <note><rest/>');
    expect(graced).not.toBe(paired);
    const after = reconcileSourceIdentityMap(paired, before, graced);
    expect(after.noteIds.length).toBeGreaterThan(before.noteIds.length);
    expect(new Set(after.noteIds).size).toBe(after.noteIds.length);
  });

  it('keeps the identity of the notes of a chord that is split into two beats', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const before = createSourceIdentityMap(paired);
    const split = paired.replace('<note><chord/><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>2</voice>', '<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>2</voice>');
    expect(split).not.toBe(paired);
    const after = reconcileSourceIdentityMap(paired, before, split);
    expect(after.noteIds).toHaveLength(before.noteIds.length);
  });

  it('carries a grace note’s id through an edit elsewhere in the score', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const score = readMusicXml(paired, 'p.musicxml').score;
    const graced = addMusicXmlGraceGroup(paired, score, { measure: 0, beat: 1, voice: 1 }, [{ string: 2, fret: 2, from: 'none' }] as never, 16);
    const before = createSourceIdentityMap(graced);
    const after = addMusicXmlNote(graced, readMusicXml(graced, 'g.musicxml').score, { measure: 0, beat: 3, voice: 1, string: 2, fret: 2 });
    const reconciled = reconcileSourceIdentityMap(graced, before, after);
    expect(reconciled.noteIds.filter(id => before.noteIds.includes(id)).length).toBeGreaterThan(0);
  });

  it('follows a chord whose two notes end up on different beats, giving the moved note the carried id', () => {
    const score = (second: string) => `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions>`
      + `<staff-details><staff-lines>5</staff-lines></staff-details></attributes>`
      + `<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><notations><technical><string>3</string><fret>0</fret></technical></notations></note>`
      + `${second}</measure></part></score-partwise>`;
    const note = (chord: boolean) => `<note>${chord ? '<chord/>' : ''}<pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><notations><technical><string>2</string><fret>3</fret></technical></notations></note>`;
    const chordSource = score(note(true));
    const splitSource = score(note(false));
    const before = createSourceIdentityMap(chordSource);
    expect(before.noteIds).toHaveLength(2);
    const after = reconcileSourceIdentityMap(chordSource, before, splitSource, [{ kind: 'note', id: before.noteIds[1], address: '0:1:1:main:main:2' }]);
    expect(after.noteIds).toEqual(before.noteIds);
    expect(new Set(after.beatIds).size).toBe(after.beatIds.length);
  });

  it('gives notes of a six-line tablature staff their ids even though its beats are not tracked', () => {
    const build = (fret: number) => `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions>`
      + `<staves>2</staves><staff-details number="2"><staff-lines>6</staff-lines><staff-tuning line="1"><tuning-step>E</tuning-step><tuning-octave>2</tuning-octave></staff-tuning></staff-details></attributes>`
      + `<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>2</staff><notations><technical><string>3</string><fret>${fret}</fret></technical></notations></note>`
      + `<note><pitch><step>A</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>2</staff><notations><technical><string>3</string><fret>2</fret></technical></notations></note>`
      + `</measure></part></score-partwise>`;
    const before = createSourceIdentityMap(build(0));
    expect(before.noteIds).toHaveLength(2);
    const after = reconcileSourceIdentityMap(build(0), before, build(1));
    expect(after.noteIds[1]).toBe(before.noteIds[1]);
    expect(after.noteIds[0]).not.toBe(before.noteIds[0]);
  });
});
