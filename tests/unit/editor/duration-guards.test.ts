import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { changeMusicXmlDuration, createMusicXmlTriplet, createMusicXmlTuplet, insertMusicXmlBeat, inspectMusicXmlDuration, inspectMusicXmlTriplet, removeMusicXmlTriplet } from '../../../app/frontend/music/musicxml-editor';
import './support';

// One banjo part, a tablature staff with a single voice: a whole note, then a quarter and a dotted half rest.
const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const score = (source = tie) => readMusicXml(source, 'tie.musicxml').score;
const first = { measure: 0, beat: 0, voice: 0 };
const quarter = { measure: 1, beat: 0, voice: 0 };
const rest = { measure: 1, beat: 1, voice: 0 };
const insert = (position: typeof first) => ({ ...position, placement: 'after' as const, kind: 'rest' as const, denominator: 4 as const, dotted: false });

// The same measure with its fret changed: score from `tie`, source from this, and the beat the
// editor shows is not the one the source has.
const otherSource = tie.replace('<string>4</string><fret>0</fret>', '<string>4</string><fret>7</fret>');

describe('rhythm edits refuse a beat they cannot place', () => {
  it('names a beat that is not there, and a duration that is not offered', () => {
    const missing = { measure: 0, beat: 99, voice: 0 };
    expect(() => changeMusicXmlDuration(tie, score(), missing, 8)).toThrow('Select an ordinary beat to change its duration.');
    expect(() => changeMusicXmlDuration(tie, score(), first, 3 as never)).toThrow('Unsupported note duration.');
    expect(() => insertMusicXmlBeat(tie, score(), insert(missing))).toThrow('Select an ordinary beat before inserting another beat.');
    expect(() => createMusicXmlTriplet(tie, score(), missing)).toThrow('Select an ordinary beat to make a triplet.');
    expect(() => removeMusicXmlTriplet(tie, score(), missing)).toThrow('Select a tuplet child to remove its group.');
    expect(() => createMusicXmlTuplet(tie, score(), first, 8 as never)).toThrow('Choose a duplet');
  });

  it('refuses when the source has no such measure, or its beat is not the one drawn', () => {
    // The score has two measures; this source keeps only the first.
    const shortened = tie.replace(/<measure number="2">[\s\S]*<\/part>/, '</part>');
    const wide = score();
    expect(() => changeMusicXmlDuration(shortened, wide, quarter, 8)).toThrow('source measure cannot be identified safely');
    expect(() => insertMusicXmlBeat(shortened, wide, insert(quarter))).toThrow('source measure cannot be identified safely');
    expect(() => createMusicXmlTriplet(shortened, wide, quarter)).toThrow('source measure cannot be identified safely');
    expect(() => removeMusicXmlTriplet(shortened, wide, quarter)).toThrow('source measure cannot be identified safely');
    // The rendered beat does not match the source's.
    expect(() => changeMusicXmlDuration(otherSource, wide, first, 8)).toThrow('does not match the rendered score');
    expect(() => insertMusicXmlBeat(otherSource, wide, insert(first))).toThrow('does not match the rendered score');
    expect(() => createMusicXmlTriplet(otherSource, wide, first)).toThrow('does not match the rendered score');
    expect(() => removeMusicXmlTriplet(otherSource, wide, first)).toThrow('does not match the rendered score');
  });

  it('asks for a whole tuplet to be edited as a group, and keeps an imported ratio as it is', () => {
    const tupleted = tie.replace('<voice>1</voice><type>quarter</type>', '<voice>1</voice><type>quarter</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>');
    expect(tupleted).not.toBe(tie);
    const drawn = score(tupleted);
    expect(inspectMusicXmlDuration(tupleted, quarter).reason).toContain('triplet as a group');
    expect(() => changeMusicXmlDuration(tupleted, drawn, quarter, 8)).toThrow();
    expect(() => createMusicXmlTriplet(tupleted, drawn, quarter)).toThrow('Edit this tuplet or grace group as a group.');
    const unusual = tupleted.replace('<actual-notes>3</actual-notes><normal-notes>2</normal-notes>', '<actual-notes>11</actual-notes><normal-notes>2</normal-notes>');
    expect(inspectMusicXmlDuration(unusual, quarter).reason).toContain('imported tuplet ratio is preserved');
    expect(inspectMusicXmlTriplet(unusual, quarter).triplet).toBe(false);
  });

  it('reads an unfamiliar or multiply dotted value as unavailable, and an unchanged value as already done', () => {
    const odd = tie.replace('<voice>1</voice><type>quarter</type>', '<voice>1</voice><type>breve</type>');
    expect(inspectMusicXmlDuration(odd, quarter).reason).toContain('cannot be edited with these buttons');
    const dotted = tie.replace('<voice>1</voice><type>quarter</type>', '<voice>1</voice><type>quarter</type><dot/><dot/>');
    expect(inspectMusicXmlDuration(dotted, quarter).reason).toContain('multiple-dot');
    expect(inspectMusicXmlDuration(tie, { measure: 9, beat: 0, voice: 0 }).reason).toContain('Select an ordinary beat');
    // Choosing the value the beat already has changes nothing.
    expect(changeMusicXmlDuration(tie, score(), quarter, 4, false)).toBe(tie);
    // A rest of that kind is read as a rest.
    expect(inspectMusicXmlDuration(tie, rest)).toMatchObject({ rest: true, denominator: 2, dots: 1 });
  });
});
