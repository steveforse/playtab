import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { inspectMusicXmlFeel, setMusicXmlFeel } from '../../../app/frontend/music/musicxml-editor';
import './support';

// Three measures: the rich fixture's first measure repeated.
const source = (() => {
  const xml = fs.readFileSync('tests/fixtures/editor-rich.musicxml', 'utf8');
  const first = xml.match(/<measure number="1"[\s\S]*?<\/measure>/)![0];
  const plain = first.replace(/<attributes>[\s\S]*?<\/attributes>/, '').replace(/<tie[^>]*\/>|<tied[^>]*\/>/g, '');
  return xml.replace(/<\/part>/, `${plain.replace('number="1"', 'number="90"')}${plain.replace('number="1"', 'number="91"')}</part>`);
})();
const feels = (xml: string) => readMusicXml(xml, 'feel.musicxml').score.masterBars.map(bar => bar.tripletFeel);

describe('feel changes', () => {
  it('changes the feel from a measure on, back to straight, and removes the change', () => {
    const last = feels(source).length - 1;
    expect(inspectMusicXmlFeel(source, last - 1)).toEqual({ feel: 'straight', inherited: 'straight', local: false, opening: false });
    const swung = setMusicXmlFeel(source, last - 1, 'swing');
    expect(feels(swung).slice(-2)).toEqual([model.TripletFeel.Triplet8th, model.TripletFeel.Triplet8th]);
    expect(inspectMusicXmlFeel(swung, last)).toEqual({ feel: 'swing', inherited: 'swing', local: false, opening: false });

    const back = setMusicXmlFeel(swung, last, 'straight');
    expect(feels(back).slice(-2)).toEqual([model.TripletFeel.Triplet8th, model.TripletFeel.NoTripletFeel]);
    expect(back).toContain('<straight/>');
    expect(inspectMusicXmlFeel(back, last)).toMatchObject({ feel: 'straight', local: true });

    const dotted = setMusicXmlFeel(back, last, 'dotted');
    expect(feels(dotted).at(-1)).toBe(model.TripletFeel.Dotted8th);
    const removed = setMusicXmlFeel(dotted, last, null);
    expect(feels(removed).at(-1)).toBe(model.TripletFeel.Triplet8th);
    // A feel the measure already inherits is not written.
    expect(setMusicXmlFeel(removed, last, 'swing')).toBe(setMusicXmlFeel(removed, last, null));
  });

  it('leaves the opening feel to Score settings', () => {
    expect(inspectMusicXmlFeel(source, 0).opening).toBe(true);
    expect(() => setMusicXmlFeel(source, 0, 'swing')).toThrow('Score settings');
    expect(() => inspectMusicXmlFeel(source, 99)).toThrow('cannot be identified');
    expect(() => inspectMusicXmlFeel('<score-partwise><part-list/></score-partwise>', 1)).toThrow('cannot be identified');
  });
});
