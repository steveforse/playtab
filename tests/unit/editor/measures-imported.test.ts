import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { changeMusicXmlMeter, deleteMusicXmlMeasure, duplicateMusicXmlMeasure, excludedCopySpans, firstLaneLength, inheritedTempo, insertMusicXmlMeasure, inspectMusicXmlMeterRange, meterRange } from '../../../app/frontend/music/editor/measures';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const score = (source = tie) => readMusicXml(source, 'measures.musicxml').score;
const measures = (source: string) => Array.from(parseDocument(source).getElementsByTagName('measure'));

describe('whole-measure edits on sparse imports', () => {
  it('refuses measure edits when the source has no part', () => {
    const source = '<score-partwise/>';
    const imported = score();
    for (const invoke of [() => insertMusicXmlMeasure(source, imported, 0, 'after'),
      () => duplicateMusicXmlMeasure(source, imported, 0), () => deleteMusicXmlMeasure(source, imported, 0),
      () => inspectMusicXmlMeterRange(source, imported, 0, 'this'), () => changeMusicXmlMeter(source, imported, 0, 3, 4, 'this')]) {
      expect(invoke).toThrow(/measure cannot be identified safely/);
    }
  });

  it('uses voice one when imported notes omit their voices', () => {
    const source = tie.replaceAll('<voice>1</voice>', '').replaceAll('<staff>1</staff>', '');
    const inserted = insertMusicXmlMeasure(source, score(), 0, 'after');
    expect(measures(inserted)[1].getElementsByTagName('voice')[0].textContent).toBe('1');
    const resized = changeMusicXmlMeter(source, score(), 1, 3, 4, 'this').source;
    expect(firstLaneLength(measures(resized)[1], 1n)).toEqual([3n, 1n]);
    const spanSource = source.replace('<notations><technical><string>4</string><fret>0</fret></technical></notations>', '<tie type="stop"/>');
    const original = measures(spanSource)[0];
    expect(excludedCopySpans(original, original.cloneNode(true) as Element).excluded).toEqual(['cross-measure tie']);
  });

  it('retains the following measure own divisions after precision increases', () => {
    const source = tie.replace('<measure number="2">', '<measure number="2"><attributes><divisions>1</divisions></attributes>');
    const imported = score();
    imported.masterBars[0].timeSignatureNumerator = 1; imported.masterBars[0].timeSignatureDenominator = 8;
    const result = insertMusicXmlMeasure(source, imported, 0, 'after');
    expect(measures(result)[1].getElementsByTagName('divisions')[0].textContent).toBe('2');
    expect(measures(result)[2].getElementsByTagName('divisions')[0].textContent).toBe('1');
  });

  it('duplicates styled barlines and excludes incoming hammer-on endpoints', () => {
    const source = tie.replace('<measure number="2">', '<measure number="2"><barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>')
      .replace('<type>quarter</type>', '<type>quarter</type><notations><technical><hammer-on type="stop"/></technical></notations>');
    const result = duplicateMusicXmlMeasure(source, score(), 1);
    expect(result.excluded).toContain('cross-measure hammer-on/pull-off');
    expect(measures(result.source)[2].getElementsByTagName('bar-style')[0].textContent).toBe('light-heavy');
    expect(measures(result.source)[2].getElementsByTagName('hammer-on')).toHaveLength(0);
  });

  it('restates opening tempo into an empty following measure when deleting the first', () => {
    const source = tie.replace('<note>', '<direction><sound tempo="90"/></direction><note>')
      .replace(/<measure number="2">[\s\S]*?<\/measure>/, '<measure number="2"/>');
    const result = deleteMusicXmlMeasure(source, score(), 0).source;
    expect(measures(result)[0].getElementsByTagName('sound')[0].getAttribute('tempo')).toBe('90');
  });

  it('stops a meter range at the next explicit signature', () => {
    const source = tie.replace('<measure number="2">', '<measure number="2"><attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>');
    expect(meterRange(measures(source), 0, 'from')).toEqual({ firstMeasure: 1, lastMeasure: 1 });
    expect(inheritedTempo(measures(source), 1)).toBeNull();
  });
});
