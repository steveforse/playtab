import { describe, expect, it } from 'vitest';
import { midi, model, Settings } from '@coderline/alphatab';
import { promoteNativeScore, readMusicXml } from '../../../app/frontend/music/musicxml';
import { demo } from '../../../app/frontend/music/score';
import { inspectMusicXmlTwoNoteTremolo, setMusicXmlTwoNoteTremolo } from '../../../app/frontend/music/editor/twoNoteTremolo';
import { setMusicXmlMark } from '../../../app/frontend/music/musicxml-editor';
import './support';

const source = promoteNativeScore(demo);
const read = (value = source) => readMusicXml(value, 'demo.musicxml').score;
const first = { measure: 0, beat: 1, voice: 0 };
const second = { measure: 0, beat: 2, voice: 0 };

type PairBeat = model.Beat & { playtabTremoloPair?: string; playtabTremoloMarks?: number };
const beatsOf = (value: string) => read(value).tracks[0].staves[0].bars[0].voices[0].beats as PairBeat[];

describe('two-note tremolo', () => {
  it('writes start and stop on the two notes in both staves, and alphaTab reads a pair, not two one-note tremolos', () => {
    expect(inspectMusicXmlTwoNoteTremolo(source, read(), first)).toBeNull();
    const marked = setMusicXmlTwoNoteTremolo(source, read(), first, 2);
    expect(marked.match(/<tremolo type="start">2<\/tremolo>/g)).toHaveLength(1);
    expect(marked.match(/<tremolo type="stop">2<\/tremolo>/g)).toHaveLength(1);
    expect(inspectMusicXmlTwoNoteTremolo(marked, read(marked), first)).toEqual({ strokes: 2, role: 'start' });
    expect(inspectMusicXmlTwoNoteTremolo(marked, read(marked), second)).toEqual({ strokes: 2, role: 'stop' });
    const beats = beatsOf(marked);
    expect([beats[1].playtabTremoloPair, beats[2].playtabTremoloPair]).toEqual(['start', 'stop']);
    expect(beats[1].playtabTremoloMarks).toBe(2);
    // Neither beat is also a one-note tremolo.
    expect(beats[1].tremoloPicking).toBeUndefined();
  });

  it('alternates the two pitches over both beats when played', () => {
    const keys = (value: string) => {
      const file = new midi.MidiFile();
      new midi.MidiFileGenerator(read(value), new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
      return file.tracks.flatMap(item => item.events).filter(event => /NoteOn/.test(event.constructor.name) && (event as unknown as { tick: number }).tick >= 480 && (event as unknown as { tick: number }).tick < 960)
        .map(event => (event as unknown as { noteKey: number }).noteKey);
    };
    const plain = keys(source);
    const marked = keys(setMusicXmlTwoNoteTremolo(source, read(), first, 3));
    // Plain: one note per eighth beat in that half beat range; tremolo: several, alternating two keys.
    expect(marked.length).toBeGreaterThan(plain.length);
    expect(new Set(marked).size).toBe(2);
    expect(marked.every((key, index) => index === 0 || key !== marked[index - 1])).toBe(true);
  });

  it('takes the pair out from either note, and replaces a one-note tremolo', () => {
    const single = setMusicXmlMark(source, read(), first, 'tremolo-2', true);
    const marked = setMusicXmlTwoNoteTremolo(single, read(single), first, 1);
    expect(marked).not.toContain('type="single"');
    const fromSecond = setMusicXmlTwoNoteTremolo(marked, read(marked), second, null);
    expect(fromSecond).not.toContain('<tremolo');
    const fromFirst = setMusicXmlTwoNoteTremolo(marked, read(marked), first, null);
    expect(fromFirst).not.toContain('<tremolo');
  });

  it('refuses what cannot be paired', () => {
    expect(() => setMusicXmlTwoNoteTremolo(source, read(), first, 4 as never)).toThrow('one, two or three');
    expect(() => setMusicXmlTwoNoteTremolo(source, read(), first, null)).toThrow('not part of');
    const last = { measure: 3, beat: 7, voice: 0 };
    expect(() => setMusicXmlTwoNoteTremolo(source, read(), last, 2)).toThrow('after this one');
  });
});
