import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { convertPastedTuning, copyMusicXmlMeasures, cutMusicXmlMeasures, pasteMusicXmlMeasures, pasteableParts, replaceMusicXmlMeasures } from '../../../app/frontend/music/editor/clipboard';
import { parseDocument, serializeDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const score = (source = tie) => readMusicXml(source, 'clip.musicxml').score;
const clip = () => copyMusicXmlMeasures(tie, score(), 0, 0);

describe('clipboard on sparse imported measures', () => {
  it('refuses scores without an editable source part for every clipboard operation', () => {
    expect(() => pasteMusicXmlMeasures(tie, score(), clip(), 0, 'insert', 'unknown' as 'frets')).toThrow('Choose Keep frets or Keep pitches');
    for (const invoke of [() => copyMusicXmlMeasures('<score-partwise/>', score(), 0, 0),
      () => pasteMusicXmlMeasures('<score-partwise/>', score(), clip(), 0, 'insert', 'frets'),
      () => replaceMusicXmlMeasures('<score-partwise/>', score(), clip(), 0, 'frets')]) {
      expect(invoke).toThrow(/source measure count|destination measure/);
    }
  });

  it('copies a model title and preserves a styled barline after excluding repeats', () => {
    const source = tie.replace(/<work>[\s\S]*?<\/work>/, '').replace('</measure>', '<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline></measure>');
    const imported = score(); imported.title = 'Fallback title';
    const copied = copyMusicXmlMeasures(source, imported, 0, 0);
    expect(copied.title).toBe('Fallback title');
    expect(copied.measures[0]).toContain('<bar-style>light-heavy</bar-style>');
    expect(copied.measures[0]).not.toContain('<repeat');
  });

  it('refuses insertion when the destination has no reconstructable timing', () => {
    const source = tie.replace(/<attributes>[\s\S]*?<\/attributes>/, '');
    const copied = { ...clip(), measures: [clip().measures[0].replace(/<attributes>[\s\S]*?<\/attributes>/, '')] };
    expect(() => pasteMusicXmlMeasures(source, score(), copied, 0, 'insert', 'frets')).toThrow('effective timing attributes');
  });

  it('inserts empty clips and restores timing into an empty following measure', () => {
    const copied = { ...clip(), measures: ['<measure number="1"/>'] };
    const atStart = pasteMusicXmlMeasures(tie, score(), copied, 0, 'insert', 'frets');
    expect(parseDocument(atStart).getElementsByTagName('measure')).toHaveLength(3);
    const emptyFollowing = tie.replace(/<measure number="2">[\s\S]*?<\/measure>/, '<measure number="2"/>');
    const changed = { ...clip(), measures: [clip().measures[0].replace('<beats>4</beats>', '<beats>3</beats>')] };
    const result = pasteMusicXmlMeasures(emptyFollowing, score(), changed, 1, 'insert', 'frets');
    const following = parseDocument(result).getElementsByTagName('measure')[2];
    expect(following.getElementsByTagName('beats')[0].textContent).toBe('4');
  });

  it('preserves malformed-offset playback directions when replacing a bar', () => {
    const source = tie.replace('<measure number="2">', '<measure number="2"><direction><offset>unknown</offset><sound tempo="90"/></direction>');
    const copied = copyMusicXmlMeasures(tie, score(), 1, 1);
    const result = replaceMusicXmlMeasures(source, score(), copied, 1, 'frets');
    expect(result).toContain('<offset>unknown</offset><sound tempo="90"/>');
  });

  it('copies empty measures and inherits divisions through a multi-measure replacement', () => {
    const source = tie.replace(/<measure number="2">[\s\S]*?<\/measure>/, '<measure number="2"/>');
    expect(copyMusicXmlMeasures(source, score(), 1, 1).measures[0]).toContain('<attributes>');
    const copied = copyMusicXmlMeasures(tie, score(), 0, 1);
    const result = replaceMusicXmlMeasures(tie, score(), copied, 0, 'frets');
    expect(parseDocument(result).getElementsByTagName('measure')).toHaveLength(2);
    const other = '<part><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><rest/><duration>4</duration><type>whole</type></note></measure><measure number="2"><note><rest/><duration>4</duration><type>whole</type></note></measure></part>';
    const band = tie.replace('</score-partwise>', `${other}</score-partwise>`);
    expect(copyMusicXmlMeasures(band, score(), 0, 0).parts![0].id).toBe('');
    expect(replaceMusicXmlMeasures(band, score(), clip(), 0, 'frets', true)).toContain('<part>');
  });

  it('refuses multiple imported attribute blocks before merging timing', () => {
    const source = tie.replace('<attributes><divisions>', '<attributes/><attributes><divisions>');
    expect(() => pasteMusicXmlMeasures(source, score(), clip(), 0, 'insert', 'frets')).toThrow('Multiple attributes blocks');
  });

  it('pastes into unnumbered measures without renumbering their labels', () => {
    const source = tie.replace('number="1"', 'number="intro"').replace('number="2"', 'number="verse"');
    const result = pasteMusicXmlMeasures(source, score(), clip(), 1, 'insert', 'frets');
    expect(Array.from(parseDocument(result).getElementsByTagName('measure')).map(item => item.getAttribute('number'))).toEqual(['intro', '1', 'verse']);
  });

  it('uses fret-derived pitch when a copied note has no pitch', () => {
    const document = parseDocument(tie.replaceAll('<pitch><step>D</step><octave>3</octave></pitch>', ''));
    const pasted = new Set(Array.from(document.getElementsByTagName('measure')));
    convertPastedTuning(document, pasted, clip(), [62, 59, 55, 49, 67], 'pitches', 0);
    expect(Array.from(document.getElementsByTagName('fret')).map(item => item.textContent)).toEqual(['1', '1']);
  });

  it('preserves a replacement followed by explicit timing, and cuts notes without durations', () => {
    const source = tie.replace('<measure number="2">', '<measure number="2"><attributes><divisions>1</divisions></attributes>');
    const copied = { ...clip(), measures: [clip().measures[0].replace('<divisions>1</divisions>', '<divisions>2</divisions>').replace('<duration>4</duration>', '<duration>8</duration>')] };
    const result = replaceMusicXmlMeasures(source, score(), copied, 0, 'frets');
    expect(Array.from(parseDocument(result).getElementsByTagName('divisions')).map(item => item.textContent)).toEqual(['2', '1']);
    const durationless = tie.replace('<duration>4</duration><voice>1</voice><type>whole</type><staff>1</staff>', '');
    const cut = cutMusicXmlMeasures(durationless, score(), 0, 0);
    expect(cut.notes).toBe(1);
    expect(cut.source).toContain('<note><rest/></note>');
  });

  it('does not offer malformed or incompatible band parts for pasting', () => {
    const other = '<part id="P2"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><rest/><duration>4</duration><type>whole</type></note></measure><measure number="2"><note><rest/><duration>4</duration><type>whole</type></note></measure></part>';
    const source = tie.replace('</score-partwise>', `${other}</score-partwise>`);
    const copied = copyMusicXmlMeasures(source, score(), 0, 0);
    expect(copied.parts?.[0]).toMatchObject({ tabStaff: 1, tuning: [] });
    expect(pasteableParts(source, copied, 0)).toHaveLength(1);
    const whole = copyMusicXmlMeasures(source, score(), 0, 1);
    const pasted = pasteMusicXmlMeasures(source, score(), whole, 1, 'insert', 'frets');
    expect(parseDocument(pasted).getElementsByTagName('measure')).toHaveLength(8);
    const replaced = replaceMusicXmlMeasures(source, score(), copied, 0, 'frets', true);
    expect(parseDocument(replaced).getElementsByTagName('measure')).toHaveLength(4);
    expect(pasteableParts(source, { ...copied, parts: [{ ...copied.parts![0], tuning: [42] }] }, 0)).toEqual([]);
    expect(pasteableParts(source, { ...copied, parts: [{ ...copied.parts![0], measures: [] }] }, 0)).toEqual([]);
    expect(serializeDocument(parseDocument(source))).toContain('id="P2"');
  });
});
