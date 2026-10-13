import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { midi, Settings } from '@coderline/alphatab';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote, addMusicXmlVoice, measureTabVoices, removeMusicXmlNotes, removeMusicXmlVoice } from '../../../app/frontend/music/musicxml-editor';
import './support';

const source = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
const noteKeys = (xml: string) => {
  const file = new midi.MidiFile();
  new midi.MidiFileGenerator(readMusicXml(xml, 'voices.musicxml').score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
  return file.events.filter((event): event is midi.NoteOnEvent => event instanceof midi.NoteOnEvent).map(event => event.noteKey);
};

describe('second voice in a measure', () => {
  it('removes all rests of a five-quarter voice without removing the original voice', () => {
    const blank = createBlankMusicXml({ title: 'Five quarters', tempo: 96, numerator: 5, denominator: 4, measures: 1, tuning: OPEN_G_TUNING });
    const original = readMusicXml(blank, 'five.musicxml').score;
    const added = addMusicXmlVoice(blank, original, 0);
    expect(measureTabVoices(added.source, 0)).toHaveLength(2);
    const removed = removeMusicXmlVoice(added.source, readMusicXml(added.source, 'five.musicxml').score, 0);
    expect(measureTabVoices(removed, 0)).toEqual(measureTabVoices(blank, 0));
    expect(removed).not.toContain('<backup>');
    expect(readMusicXml(removed, 'five.musicxml').score.masterBars[0].timeSignatureNumerator).toBe(5);
  });

  it('keeps a named imported voice when adding a numbered second voice', () => {
    const named = createBlankMusicXml({ title: 'Named voice', tempo: 96, numerator: 4, denominator: 4, measures: 1, tuning: OPEN_G_TUNING }).replaceAll('<voice>1</voice>', '<voice>upper</voice>');
    const score = readMusicXml(named, 'named.musicxml').score;
    const added = addMusicXmlVoice(named, score, 0);
    expect(added.voice).toBe('2');
    expect(measureTabVoices(added.source, 0)).toEqual(['upper', '2']);
  });
  it('adds a voice of rests, takes a note in it, and removes it once cleared', () => {
    const original = readMusicXml(source, 'voices.musicxml');
    expect(measureTabVoices(source, 0)).toEqual(['2']);
    const { source: added, voice } = addMusicXmlVoice(source, original.score, 0);
    expect(voice).toBe('3');
    expect(measureTabVoices(added, 0)).toEqual(['2', '3']);
    const withVoice = readMusicXml(added, 'voices.musicxml');
    const voices = withVoice.score.tracks[0].staves[0].bars[0].voices;
    expect(voices[2].beats.every(beat => beat.isRest)).toBe(true);
    expect(noteKeys(added)).toEqual(noteKeys(source));
    expect(() => addMusicXmlVoice(added, withVoice.score, 0)).toThrow('already has a second voice');

    const noted = addMusicXmlNote(added, withVoice.score, { measure: 0, beat: 0, voice: 2, string: 3, fret: 2 });
    const notedPreview = readMusicXml(noted, 'voices.musicxml');
    const second = notedPreview.score.tracks[0].staves[0].bars[0].voices[2].beats[0];
    expect(second.notes.map(note => note.fret)).toEqual([2]);
    expect(noteKeys(noted)).toContain(57);
    expect(noteKeys(noted).length).toBe(noteKeys(source).length + 1);
    expect(() => removeMusicXmlVoice(noted, notedPreview.score, 0)).toThrow('Clear the second voice to rests');

    const cleared = removeMusicXmlNotes(noted, notedPreview.score, { measure: 0, beat: 0, voice: 2 })!.source;
    const removed = removeMusicXmlVoice(cleared, readMusicXml(cleared, 'voices.musicxml').score, 0);
    expect(measureTabVoices(removed, 0)).toEqual(['2']);
    expect(removed.match(/<backup>/g)).toHaveLength(1);
    expect(noteKeys(removed)).toEqual(noteKeys(source));
    expect(() => removeMusicXmlVoice(removed, readMusicXml(removed, 'voices.musicxml').score, 0)).toThrow('has no second voice');
  });

  it('refuses measures it cannot identify or that use other voices', () => {
    const original = readMusicXml(source, 'voices.musicxml');
    expect(() => addMusicXmlVoice(source, original.score, 9)).toThrow('cannot be identified');
    const third = source.replace('<voice>1</voice>', '<voice>3</voice>');
    expect(() => addMusicXmlVoice(third, readMusicXml(third, 'voices.musicxml').score, 0)).toThrow('other voices');
    expect(measureTabVoices(source, 9)).toEqual([]);
    const noPart = '<score-partwise><part-list/></score-partwise>';
    expect(measureTabVoices(noPart, 0)).toEqual([]);
    expect(() => addMusicXmlVoice(noPart, original.score, 0)).toThrow('cannot be identified');
  });

  it('adds a rest voice to an empty measure and preserves its closing barline', () => {
    const empty = '<score-partwise><part id="P1"><measure><attributes><divisions>1</divisions><staff-details><staff-lines>5</staff-lines></staff-details></attributes><barline location="right"><bar-style>light-heavy</bar-style></barline></measure></part></score-partwise>';
    const score = { masterBars: [{ timeSignatureNumerator: 4, timeSignatureDenominator: 4 }] } as ReturnType<typeof readMusicXml>['score'];
    const added = addMusicXmlVoice(empty, score, 0);
    expect(added.voice).toBe('1');
    expect(measureTabVoices(added.source, 0)).toEqual(['1']);
    expect(added.source.indexOf('<rest')).toBeLessThan(added.source.indexOf('<barline'));
    expect(added.source).toContain('<duration>4</duration>');
  });

  it('refuses a second voice when the source divisions cannot represent the meter', () => {
    const score = { masterBars: [{ timeSignatureNumerator: 1, timeSignatureDenominator: 8 }] } as ReturnType<typeof readMusicXml>['score'];
    const one = '<score-partwise><part id="P1"><measure><attributes><divisions>1</divisions></attributes><note><rest/><duration>1</duration><type>eighth</type></note></measure></part></score-partwise>';
    expect(() => addMusicXmlVoice(one, score, 0)).toThrow('finer MusicXML timing');
  });
});
