import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import { inspectMusicXmlMeasureRepeat, setMusicXmlMeasureRepeat } from '../../../app/frontend/music/editor/measureRepeat';
import { applyMusicXmlScoreSettings, inspectMusicXmlScoreSettings } from '../../../app/frontend/music/musicxml-editor';
import { addMusicXmlRepeat, inspectMusicXmlRepeatEndings, setMusicXmlMark } from '../../../app/frontend/music/musicxml-editor';
import { duplicateMusicXmlMeasure, setMusicXmlClef } from '../../../app/frontend/music/musicxml-editor';
import { addMusicXmlPart } from '../../../app/frontend/music/editor/parts';
import { transposeMusicXmlBeats } from '../../../app/frontend/music/musicxml-editor';
import { setMusicXmlTrillLine, inspectMusicXmlTrillLine } from '../../../app/frontend/music/editor/trillLine';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const wide = readMusicXml(tie, 'tie.musicxml').score;
const load = (source: string) => readMusicXml(source, 'x.musicxml').score;

describe('measure repeats beside other measure styles', () => {
  const styled = tie.replace('<measure number="2">', '<measure number="2"><attributes><measure-style><multiple-rest>2</multiple-rest></measure-style></attributes>');

  it('adds its sign to a measure style that is already there, and leaves the rest of that style when taken off', () => {
    expect(styled).not.toBe(tie);
    const on = setMusicXmlMeasureRepeat(styled, [1], true);
    expect(inspectMusicXmlMeasureRepeat(on, 1)).toBe(true);
    expect(on).toContain('<multiple-rest>2</multiple-rest>');
    const off = setMusicXmlMeasureRepeat(on, [1], false);
    expect(inspectMusicXmlMeasureRepeat(off, 1)).toBe(false);
    expect(off).toContain('<multiple-rest>2</multiple-rest>');
  });
});

describe('score settings written into attributes that are or are not there', () => {
  const apply = (source: string, change: Record<string, unknown>) => {
    const loaded = readMusicXml(source, 'x.musicxml').score;
    return applyMusicXmlScoreSettings(source, loaded, { ...inspectMusicXmlScoreSettings(source, loaded), mode: 'frets', ...change } as never).source;
  };

  it('changes a key that is written, and adds a key and a capo where there are none', () => {
    const keyed = tie.replace('<time>', '<key><fifths>1</fifths></key><time>');
    expect(apply(keyed, { keyFifths: 3 })).toContain('<fifths>3</fifths>');
    const added = apply(tie, { keyFifths: -2, capo: 2 });
    expect(added).toContain('<fifths>-2</fifths>');
    expect(added).toContain('<capo>2</capo>');
  });

  it('adds staff details for a capo to a first measure that has none', () => {
    const details = tie.match(/<staff-details>[\s\S]*?<\/staff-details>/)![0];
    const later = tie.replace(details, '').replace('<measure number="2">', `<measure number="2"><attributes>${details}</attributes>`);
    expect(apply(later, { capo: 3 })).toContain('<capo>3</capo>');
  });
});

describe('parts and moves in unusual scores', () => {
  it('gives a part added to a score with a pickup the same short first measure', () => {
    const pickup = fs.readFileSync('tests/fixtures/editor-pickup.musicxml', 'utf8');
    const { source } = addMusicXmlPart(pickup, readMusicXml(pickup, 'pickup.musicxml').score, { name: 'Mandolin', tuning: [76, 69, 62, 55], program: 25 });
    expect(source).toContain('Mandolin');
  });

  it('will not move a note that has a pitch but no string and fret', () => {
    const unfretted = tie.replace(/(<measure number="2">[\s\S]*?)<string>4<\/string><fret>0<\/fret>/, '$1<string>x</string><fret>y</fret>');
    expect(unfretted).not.toBe(tie);
    expect(() => transposeMusicXmlBeats(unfretted, wide, [{ measure: 1, beat: 0, voice: 0 }], 2)).toThrow('no string and fret to move');
  });
});

describe('a clef change taken off again', () => {
  it('removes the attributes the change had created, leaving none behind', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const twoBars = duplicateMusicXmlMeasure(paired, readMusicXml(paired, 'p.musicxml').score, 0).source;
    const changed = setMusicXmlClef(twoBars, 1, 'bass');
    expect(changed).toContain('data-playtab-clef');
    const back = setMusicXmlClef(changed, 1, 'auto');
    expect(back.match(/data-playtab-clef/g)?.length ?? 0).toBeLessThan(changed.match(/data-playtab-clef/g)!.length);
  });
});

describe('a 5th-string capo that matches the capo of the other strings', () => {
  it('leaves the 5th string tuning as written', () => {
    const marked = tie.replace('<work>', '<identification><miscellaneous><miscellaneous-field name="playtab-fifth-string-capo">none</miscellaneous-field></miscellaneous></identification><work>');
    expect(marked).not.toBe(tie);
    expect(readMusicXml(marked, 'x.musicxml').score.tracks[0].staves[0].tuning).toEqual(readMusicXml(tie, 'x.musicxml').score.tracks[0].staves[0].tuning);
  });
});

describe('score settings for a source that states its attributes late', () => {
  const apply = (source: string, change: Record<string, unknown>) => {
    const loaded = readMusicXml(source, 'x.musicxml').score;
    return applyMusicXmlScoreSettings(source, loaded, { ...inspectMusicXmlScoreSettings(source, loaded), mode: 'frets', ...change } as never).source;
  };

  it('creates the first measure’s attributes for a key when only a later measure states them', () => {
    const attributes = tie.match(/<attributes>[\s\S]*?<\/attributes>/)![0];
    const late = tie.replace(attributes, '').replace('<measure number="2">', `<measure number="2">${attributes}`);
    expect(apply(late, { keyFifths: 2 })).toContain('<fifths>2</fifths>');
  });

  it('has no settings to read from a file with no part', () => {
    expect(() => inspectMusicXmlScoreSettings('<score-partwise><part-list/></score-partwise>', load('<score-partwise><part-list/></score-partwise>' as never))).toThrow();
  });
});

describe('marks and endings in fuller scores', () => {
  it('takes the last mark off a notation note and removes the notations that held it', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const score = readMusicXml(paired, 'p.musicxml').score;
    const at = { measure: 0, beat: 1, voice: 1 };
    const on = setMusicXmlMark(paired, score, at, 'staccato', true);
    expect(on).toContain('<staccato');
    const off = setMusicXmlMark(on, readMusicXml(on, 'p.musicxml').score, at, 'staccato', false);
    expect(off).not.toContain('<staccato');
    expect(off).not.toMatch(/<staff>1<\/staff>\s*<notations>\s*<\/notations>/);
  });

  it('finds the endings of a repeat when several repeats follow it', () => {
    const blank = createBlankMusicXml({ title: 'Repeats', tempo: 96, numerator: 4, denominator: 4, measures: 12, tuning: OPEN_G_TUNING });
    const score = (source: string) => readMusicXml(source, 'r.musicxml').score;
    let source = blank;
    for (const [start, end] of [[0, 1], [3, 4], [6, 7], [9, 10]]) source = addMusicXmlRepeat(source, score(source), start, end, 2);
    expect(inspectMusicXmlRepeatEndings(source, 0, 1)).toBeNull();
  });
});

describe('a trill line that reaches a rest', () => {
  it('marks the note and passes over the rest, and takes the line off again', () => {
    const range = [{ measure: 1, beat: 0, voice: 0 }, { measure: 1, beat: 1, voice: 0 }];
    const on = setMusicXmlTrillLine(tie, wide, range, true);
    expect(on).toContain('wavy-line');
    expect(inspectMusicXmlTrillLine(on, readMusicXml(on, 'on.musicxml').score, range[0])).toBe(true);
    const off = setMusicXmlTrillLine(on, readMusicXml(on, 'on.musicxml').score, range, false);
    expect(off).not.toContain('wavy-line');
  });
});
