import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import { copyMusicXmlMeasures, deleteMusicXmlMeasure, insertMusicXmlMeasure, pasteMusicXmlMeasures } from '../../../app/frontend/music/musicxml-editor';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const wide = readMusicXml(tie, 'tie.musicxml').score;

describe('inserting a measure', () => {
  it('refuses a time signature it cannot fill, a source it cannot place rests in, and a score at its limit', () => {
    const badTime = { ...wide, masterBars: [{ timeSignatureNumerator: 0, timeSignatureDenominator: 4 }, wide.masterBars[1]] } as typeof wide;
    expect(() => insertMusicXmlMeasure(tie, badTime, 0, 'after')).toThrow('inherited time signature cannot be used');
    expect(() => insertMusicXmlMeasure(tie.replace('<staff>1</staff>', '<staff>0</staff>'), wide, 0, 'after')).toThrow('unsupported staff number');
    const empty = tie.replace(/<note>[\s\S]*?<\/note>/g, '');
    expect(() => insertMusicXmlMeasure(empty, wide, 0, 'after')).toThrow('no existing voices to fill');
    const noAttributes = tie.replace(/<attributes>[\s\S]*?<\/attributes>/, '');
    expect(() => insertMusicXmlMeasure(noAttributes, wide, 0, 'before')).toThrow('first measure has no source attributes');
    const long = createBlankMusicXml({ title: 'Long', tempo: 96, numerator: 4, denominator: 4, measures: 512, tuning: OPEN_G_TUNING });
    expect(() => insertMusicXmlMeasure(long, readMusicXml(long, 'long.musicxml').score, 0, 'after')).toThrow('cannot contain more than 512 measures');
  });
});

describe('measures whose inherited attributes are unusual', () => {
  const clip = copyMusicXmlMeasures(tie, wide, 0, 0);
  const paste = (source: string) => () => pasteMusicXmlMeasures(source, wide, clip, 1, 'insert', 'frets');

  it('refuses attributes it cannot carry across a pasted measure', () => {
    const twice = tie.replace('</attributes>', '</attributes><attributes><key><fifths>0</fifths></key></attributes>');
    expect(paste(twice)).toThrow('Multiple attributes blocks in one measure');
    const staffSize = tie.replace('<measure number="2">', '<measure number="2"><attributes><staff-details><staff-size>80</staff-size></staff-details></attributes>');
    expect(paste(staffSize)).toThrow('unsupported staff-size staff detail');
    const noDivisions = tie.replace('<divisions>1</divisions>', '');
    expect(paste(noDivisions)).toThrow('effective timing attributes cannot be reconstructed');
    const unfamiliar = tie.replace('</attributes>', '<transpose><chromatic>0</chromatic></transpose></attributes>');
    expect(paste(unfamiliar)).toThrow('unsupported transpose attributes');
    // A later detail for the same staff replaces the earlier line or adds a new one.
    const merged = tie.replace('<measure number="2">', '<measure number="2"><attributes><staff-details><staff-lines>5</staff-lines><staff-tuning line="9"><tuning-step>C</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes>');
    expect(paste(merged)).not.toThrow();
  });

  it('refuses to delete a measure that holds a span reaching into another', () => {
    const wedge = tie.replace('<measure number="2">', '<measure number="2"><direction><direction-type><wedge type="crescendo"/></direction-type></direction>');
    expect(() => deleteMusicXmlMeasure(wedge, wide, 1)).toThrow(/span/);
  });
});
