import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { changeMusicXmlMeter, deleteMusicXmlMeasure, duplicateMusicXmlMeasure, insertMusicXmlMeasure } from '../../../app/frontend/music/editor/measures';
import { addMusicXmlRepeat } from '../../../app/frontend/music/editor/repeats';
import { makeMainBanjoPart } from '../../../app/frontend/music/editor/parts';
import { addMusicXmlNote } from '../../../app/frontend/music/musicxml-editor';
import { copyMusicXmlMeasures, pasteMusicXmlMeasures } from '../../../app/frontend/music/editor/clipboard';
import './support';

// Banjo and guitar: bar 1 both play, bar 2 both rest, bar 3 only the guitar.
const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const score = (source: string) => readMusicXml(source, 'band.musicxml').score;
const part = (source: string, id: string) => Array.from(new DOMParser().parseFromString(source, 'application/xml')
  .getElementsByTagName('part')).find(item => item.getAttribute('id') === id)!;
const measures = (source: string, id: string) => Array.from(part(source, id).childNodes)
  .filter((item): item is Element => item.nodeType === 1 && (item as Element).localName === 'measure');
const serialized = (source: string, id: string) => new XMLSerializer().serializeToString(part(source, id));

describe('editing the banjo part of a band arrangement', () => {
  it('leaves the other parts untouched by a banjo edit', () => {
    const edited = addMusicXmlNote(band, score(band), { measure: 1, beat: 0, voice: 0, string: 2, fret: 0 });
    expect(serialized(edited, 'P1')).not.toBe(serialized(band, 'P1'));
    expect(serialized(edited, 'P2')).toBe(serialized(band, 'P2'));
  });

  it('adds, copies and removes a measure in every part', () => {
    const inserted = insertMusicXmlMeasure(band, score(band), 0, 'after');
    expect([measures(inserted, 'P1').length, measures(inserted, 'P2').length]).toEqual([4, 4]);
    expect(measures(inserted, 'P2')[1].getElementsByTagName('rest')).toHaveLength(1);
    expect(measures(inserted, 'P2').map(measure => measure.getAttribute('number'))).toEqual(['1', '2', '3', '4']);

    const copied = duplicateMusicXmlMeasure(band, score(band), 2).source;
    expect(measures(copied, 'P2')).toHaveLength(4);
    expect(measures(copied, 'P2')[3].getElementsByTagName('fret')).toHaveLength(4);

    const removed = deleteMusicXmlMeasure(band, score(band), 1).source;
    expect([measures(removed, 'P1').length, measures(removed, 'P2').length]).toEqual([2, 2]);
    expect(measures(removed, 'P2')[1].getElementsByTagName('fret')).toHaveLength(4);
  });

  it('changes the meter of every part, or names the part whose notes it would cut', () => {
    const resized = changeMusicXmlMeter(band, score(band), 1, 3, 4, 'this').source;
    expect(measures(resized, 'P2')[1].getElementsByTagName('beats')[0].textContent).toBe('3');
    expect(score(resized).masterBars.map(bar => bar.timeSignatureNumerator)).toEqual([4, 3, 4]);
    expect(() => changeMusicXmlMeter(band, score(band), 2, 3, 4, 'this')).toThrow(/^Guitar cannot follow this change/);
  });

  it('pastes over banjo measures but does not insert measures the other parts lack', () => {
    const clipboard = copyMusicXmlMeasures(band, score(band), 0, 0);
    expect(() => pasteMusicXmlMeasures(band, score(band), clipboard, 1, 'insert', 'frets')).toThrow(/other instruments’ parts/);
    const replaced = pasteMusicXmlMeasures(band, score(band), clipboard, 1, 'replace', 'frets');
    expect(measures(replaced, 'P1')[1].getElementsByTagName('fret')).toHaveLength(4);
    expect(serialized(replaced, 'P2')).toBe(serialized(band, 'P2'));
  });

  it('gives every part the banjo part’s repeats', () => {
    const repeated = addMusicXmlRepeat(band, score(band), 0, 1, 2);
    expect(measures(repeated, 'P2')[0].getElementsByTagName('repeat')[0].getAttribute('direction')).toBe('forward');
    expect(measures(repeated, 'P2')[1].getElementsByTagName('repeat')[0].getAttribute('times')).toBe('2');
  });
});

describe('choosing which banjo part to edit', () => {
  // A backup banjo (P3) after the lead banjo and the guitar; TablEdit listed
  // the backup banjo first.
  const three = band
    .replace('<score-part id="P2"><part-name>Guitar</part-name></score-part>', '<score-part id="P2"><part-name>Guitar</part-name></score-part><score-part id="P3"><part-name>Backup banjo</part-name></score-part>')
    .replace('</score-partwise>', `${new XMLSerializer().serializeToString(part(band, 'P1')).replace('id="P1"', 'id="P3"').replace(/<fret>0<\/fret>/g, '<fret>2</fret>')}</score-partwise>`)
    .replace('<work>', '<identification><miscellaneous><miscellaneous-field name="playtab-tef-instrument-order">1,2,0</miscellaneous-field></miscellaneous></identification><work>');

  it('moves another five-string part first, with the TablEdit order', () => {
    const preview = readMusicXml(three, 'three.musicxml');
    expect(preview.partIds).toEqual(['P1', 'P2', 'P3']);
    const moved = makeMainBanjoPart(three, 'P3');
    const next = readMusicXml(moved, 'three.musicxml');
    expect(next.partIds).toEqual(['P3', 'P1', 'P2']);
    expect(next.score.tracks[0].name.replace(/\s+/g, ' ')).toBe('Backup banjo');
    expect(moved).toContain('<miscellaneous-field name="playtab-tef-instrument-order">0,1,2</miscellaneous-field>');
    expect(() => makeMainBanjoPart(three, 'P2')).toThrow('Only a five-string banjo part');
    const ownFifthCapo = three.replace('</miscellaneous>', '<miscellaneous-field name="playtab-fifth-string-capo">10</miscellaneous-field></miscellaneous>');
    expect(() => makeMainBanjoPart(ownFifthCapo, 'P3')).toThrow('own 5th-string capo');
  });
});
