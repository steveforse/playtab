// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { inspectMusicXmlClef, inspectMusicXmlKey, setMusicXmlClef } from '../../../app/frontend/music/editor/clefs';
import { parseDocument } from '../../../app/frontend/music/editor/xml';

const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');

describe('clefs on imported browser XML', () => {
  it('uses the default part ID and staff number for omitted attributes', () => {
    const source = paired.replace('<part id="P1">', '<part>').replace('<clef number="1">', '<clef>').replaceAll('<staff>1</staff>', '');
    const result = setMusicXmlClef(source, 0, 'bass');
    expect(inspectMusicXmlClef(result, 0)).toEqual({ here: 'bass', effective: 'bass' });
    expect(result).toContain('P1:1:bass');
    expect(Array.from(parseDocument(result).getElementsByTagName('clef')).filter(item => item.getAttribute('number') === '1')).toHaveLength(1);
  });

  it('handles resetting metadata-like text in an import comment without crashing', () => {
    const source = paired.replace('<work>', '<!-- <miscellaneous-field name="playtab-clefs">P1:1:bass</miscellaneous-field> --><work>');
    expect(() => setMusicXmlClef(source, 0, 'auto')).not.toThrow();
    expect(setMusicXmlClef(source, 0, 'auto')).toContain('<!-- <miscellaneous-field');
  });

  it('removes a generated clef and its otherwise empty attributes block', () => {
    const source = paired.replace('</measure>', '</measure><measure number="2"><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note><backup><duration>4</duration></backup><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>2</voice><staff>2</staff></note></measure>');
    const set = setMusicXmlClef(source, 1, 'bass');
    const result = setMusicXmlClef(set, 1, 'auto');
    expect(parseDocument(result).getElementsByTagName('measure')[1].getElementsByTagName('attributes')).toHaveLength(0);
    expect(() => setMusicXmlClef('<score-partwise/>', 0, 'bass')).toThrow('no part');
  });

  it('removes imported clef metadata while preserving sibling metadata and an unmanaged notation clef', () => {
    const source = paired.replace('<work>', '<identification><miscellaneous><miscellaneous-field name="playtab-clefs">P1:1:bass</miscellaneous-field><miscellaneous-field name="other">keep</miscellaneous-field></miscellaneous></identification><work>');
    const result = setMusicXmlClef(source, 0, 'auto');
    expect(result).toContain('name="other">keep');
    expect(result).not.toContain('name="playtab-clefs"');
    expect(inspectMusicXmlKey(result, 99)).toEqual({ here: null, effective: 0 });
    const later = source.replace('P1:1:bass', 'P1:2:bass').replace('</measure>', '</measure><measure number="2"><attributes><clef number="1"><sign>F</sign><line>4</line></clef></attributes></measure>');
    expect(setMusicXmlClef(later, 1, 'auto')).toContain('<clef number="1"><sign>F</sign><line>4</line></clef>');
  });
});
