import { describe, expect, it } from 'vitest';
import { midi, model, Settings } from '@coderline/alphatab';
import { promoteNativeScore, readMusicXml } from '../../../app/frontend/music/musicxml';
import { demo } from '../../../app/frontend/music/score';
import { inspectMusicXmlTwoNoteTremolo, setMusicXmlTwoNoteTremolo } from '../../../app/frontend/music/editor/twoNoteTremolo';
import { setMusicXmlMark } from '../../../app/frontend/music/musicxml-editor';
import './support';
import fs from 'node:fs';
import { rich } from './support';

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

  it('pairs across a barline and removes the pair from the following measure', () => {
    const at = { measure: 0, beat: 7, voice: 0 };
    const after = { measure: 1, beat: 0, voice: 0 };
    const marked = setMusicXmlTwoNoteTremolo(source, read(), at, 2);
    expect(inspectMusicXmlTwoNoteTremolo(marked, read(marked), after)).toEqual({ strokes: 2, role: 'stop' });
    expect(setMusicXmlTwoNoteTremolo(marked, read(marked), after, null)).not.toContain('<tremolo');
  });

  it('defaults an imported unsupported stroke count and rejects orphan pair endpoints', () => {
    const marked = setMusicXmlTwoNoteTremolo(source, read(), first, 2).replace(/(<tremolo[^>]*>)2/g, '$19');
    expect(inspectMusicXmlTwoNoteTremolo(marked, read(), first)?.strokes).toBe(3);
    const endpoint = (position: { measure: number; beat: number; voice: number }, type: 'start' | 'stop') => {
      const document = new DOMParser().parseFromString(source, 'application/xml');
      const measures = document.getElementsByTagName('measure');
      const note = measures[position.measure].getElementsByTagName('note')[position.beat];
      const notations = note.getElementsByTagName('notations')[0] ?? note.appendChild(document.createElement('notations'));
      const ornaments = notations.appendChild(document.createElement('ornaments'));
      const tremolo = ornaments.appendChild(document.createElement('tremolo'));
      tremolo.setAttribute('type', type);
      tremolo.textContent = '2';
      return new XMLSerializer().serializeToString(document);
    };
    const opening = { measure: 0, beat: 0, voice: 0 };
    const last = { measure: 3, beat: 7, voice: 0 };
    expect(inspectMusicXmlTwoNoteTremolo(endpoint(opening, 'stop'), read(), opening)?.role).toBe('stop');
    expect(inspectMusicXmlTwoNoteTremolo(endpoint(last, 'start'), read(), last)?.role).toBe('start');
    expect(() => setMusicXmlTwoNoteTremolo(endpoint(opening, 'stop'), read(), opening, null)).toThrow('not part');
    expect(() => setMusicXmlTwoNoteTremolo(endpoint(last, 'start'), read(), last, null)).toThrow('not part');
    expect(() => setMusicXmlTwoNoteTremolo(source, read(), { measure: 0, beat: 0, voice: 99 }, 2)).toThrow('after this one');
    expect(() => setMusicXmlTwoNoteTremolo(source, new model.Score(), first, 2)).toThrow('after this one');
  });

  it('inspects rests without a pair and refuses rests grace notes and unequal durations', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const score = readMusicXml(tie, 'tie.musicxml').score;
    expect(inspectMusicXmlTwoNoteTremolo(tie, score, { measure: 1, beat: 1, voice: 0 })).toBeNull();
    expect(() => setMusicXmlTwoNoteTremolo(tie, score, { measure: 1, beat: 0, voice: 0 }, 1)).toThrow('not a rest or a grace note');
    expect(() => setMusicXmlTwoNoteTremolo(tie, score, { measure: 0, beat: 0, voice: 0 }, 1)).toThrow('must last the same time');
    expect(() => setMusicXmlTwoNoteTremolo(rich, readMusicXml(rich, 'rich.musicxml').score, { measure: 0, beat: 0, voice: 1 }, 1)).toThrow('not a rest or a grace note');
  });

  it('leaves a rest-only source lane unmarked when the rendered preview is stale', () => {
    const rest = rich.replace('<pitch><step>E</step><octave>3</octave></pitch>', '<rest/>');
    const score = readMusicXml(rich, 'rich.musicxml').score;
    const marked = setMusicXmlTwoNoteTremolo(rest, score, { measure: 0, beat: 1, voice: 1 }, 1);
    const document = new DOMParser().parseFromString(marked, 'application/xml');
    expect(document.getElementsByTagName('tremolo')).toHaveLength(3);
    expect(Array.from(document.getElementsByTagName('note')).filter(note => note.getElementsByTagName('rest').length)
      .every(note => !note.getElementsByTagName('tremolo').length)).toBe(true);
    expect(setMusicXmlTwoNoteTremolo(marked, score, { measure: 0, beat: 1, voice: 1 }, null)).not.toContain('<tremolo');
  });
});
