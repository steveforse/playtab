import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlPart, copyRepeatBarlines, moveMusicXmlPart, partName, partNoteCount, renumber, setPartInstrument } from '../../../app/frontend/music/editor/parts';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const score = readMusicXml(band, 'band.musicxml').score;
const spec = { name: 'Mandolin', tuning: [76, 69, 62, 55], program: 25 };

describe('parts with incomplete import metadata', () => {
  it('names unlisted and unnamed parts safely and counts absent parts as zero', () => {
    const document = parseDocument('<score-partwise><part id="P1"><measure number="intro"/></part></score-partwise>');
    const part = document.getElementsByTagName('part')[0];
    expect(partName(document, part)).toBe('Another part');
    renumber(part, false);
    expect(part.getElementsByTagName('measure')[0].getAttribute('number')).toBe('intro');
    expect(partNoteCount(band, 'absent')).toBe(0);
    const unnamed = parseDocument('<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"/></score-partwise>');
    expect(partName(unnamed, unnamed.getElementsByTagName('part')[0])).toBe('Another part');
  });

  it('preserves ordinary styled barlines when copying score repeats', () => {
    const document = parseDocument('<score-partwise><part id="P1"><measure><barline><bar-style>light-heavy</bar-style></barline><barline location="left"><ending number="1" type="start"/></barline></measure></part><part id="P2"><measure><barline><bar-style>regular</bar-style></barline></measure></part></score-partwise>');
    copyRepeatBarlines(document);
    const other = document.getElementsByTagName('part')[1];
    expect(other.getElementsByTagName('bar-style')[0].textContent).toBe('regular');
    expect(other.getElementsByTagName('ending')).toHaveLength(1);
  });

  it('creates missing instrument names and reuses a previously chosen sound marker', () => {
    const source = band.replace('<score-part id="P2"><part-name>Guitar</part-name></score-part>', '<score-part id="P2"><score-instrument/><midi-instrument><midi-channel>2</midi-channel></midi-instrument></score-part>');
    const renamed = setPartInstrument(source, 'P2', { name: 'Fiddle', program: 40 });
    expect(renamed).toContain('<part-name>Fiddle</part-name>');
    expect(renamed).toContain('<instrument-name>Fiddle</instrument-name>');
    const changed = setPartInstrument(renamed, 'P2', { program: 41 });
    expect(changed).toContain('<midi-program>42</midi-program>');
    expect(changed.match(/name="playtab-chosen-sounds"/g)).toHaveLength(1);
  });

  it('refuses adding a part when no source part exists, and moves unlisted parts safely', () => {
    expect(() => addMusicXmlPart('<score-partwise><part-list/></score-partwise>', score, spec)).toThrow('measures cannot be matched safely');
    const source = '<score-partwise><part id="P1"/><part id="P2"/></score-partwise>';
    const moved = moveMusicXmlPart(source, 'P2', 'up');
    expect(Array.from(parseDocument(moved).getElementsByTagName('part')).map(item => item.getAttribute('id'))).toEqual(['P2', 'P1']);
  });

  it('reuses channel one when all available melodic channels are occupied', () => {
    const occupied = Array.from({ length: 16 }, (_, index) => `<midi-instrument><midi-channel>${index + 1}</midi-channel></midi-instrument>`).join('');
    const source = band.replace('</part-list>', `<score-part id="channels">${occupied}</score-part></part-list>`);
    const added = addMusicXmlPart(source, score, spec).source;
    const listed = Array.from(parseDocument(added).getElementsByTagName('score-part')).find(item => item.getAttribute('id') === 'P3')!;
    expect(listed.getElementsByTagName('midi-channel')[0].textContent).toBe('1');
    const chosen = setPartInstrument(source, 'P2', { program: 40 });
    const second = Array.from(parseDocument(chosen).getElementsByTagName('score-part')).find(item => item.getAttribute('id') === 'P2')!;
    expect(second.getElementsByTagName('midi-channel')[0].textContent).toBe('1');
  });
});
