import { describe, expect, it } from 'vitest';
import { midi, model, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { inspectMusicXmlMeasureRepeat, setMusicXmlMeasureRepeat } from '../../../app/frontend/music/editor/measureRepeat';
import './support';
import { promoteNativeScore } from '../../../app/frontend/music/musicxml';
import { demo } from '../../../app/frontend/music/score';

// Four measures of eight eighth notes each.
const rich = promoteNativeScore(demo);
const read = (source = rich) => readMusicXml(source, 'demo.musicxml').score;

describe('measure repeats', () => {
  it('marks a measure, which alphaTab clears and draws as a % sign, and writes a stop after it', () => {
    expect(inspectMusicXmlMeasureRepeat(rich, 1)).toBe(false);
    const marked = setMusicXmlMeasureRepeat(rich, [1], true);
    expect(inspectMusicXmlMeasureRepeat(marked, 1)).toBe(true);
    expect(marked).toContain('<measure-repeat type="start" slashes="1">1</measure-repeat>');
    expect(marked).toContain('<measure-repeat type="stop"/>');
    const bars = read(marked).tracks[0].staves[0].bars;
    expect(bars[1].simileMark).toBe(model.SimileMark.Simple);
    expect(bars[0].simileMark).toBe(model.SimileMark.None);
    expect(bars[1].voices[0].beats.every(beat => beat.isEmpty || beat.notes.length === 0)).toBe(true);
  });

  it('plays the measure before it', () => {
    const noteOns = (value: model.Score) => {
      const file = new midi.MidiFile();
      new midi.MidiFileGenerator(value, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
      return file.tracks.flatMap(item => item.events).filter(event => /NoteOn/.test(event.constructor.name)).length;
    };
    const marked = setMusicXmlMeasureRepeat(rich, [1], true);
    const bars = read(rich).tracks[0].staves[0].bars;
    const first = bars[0].voices[0].beats.reduce((sum, beat) => sum + beat.notes.length, 0);
    const second = bars[1].voices[0].beats.reduce((sum, beat) => sum + beat.notes.length, 0);
    // The repeated measure sounds the first measure's notes instead of its own.
    expect(noteOns(read(marked)) - noteOns(read(rich))).toBe(first - second);
  });

  it('keeps the measure’s notes, so turning it off brings them back', () => {
    const marked = setMusicXmlMeasureRepeat(rich, [1], true);
    const off = setMusicXmlMeasureRepeat(marked, [1], false);
    expect(inspectMusicXmlMeasureRepeat(off, 1)).toBe(false);
    expect(off).not.toContain('measure-repeat');
    expect(read(off).tracks[0].staves[0].bars[1].simileMark).toBe(model.SimileMark.None);
    const notesIn = (value: model.Score) => value.tracks[0].staves[0].bars[1].voices.flatMap(voice => voice.beats).reduce((sum, beat) => sum + beat.notes.length, 0);
    expect(notesIn(read(off))).toBe(notesIn(read(rich)));
    expect(notesIn(read(marked))).toBe(0);
  });

  it('puts one stop after a run of repeated measures, and refuses the first measure', () => {
    const run = setMusicXmlMeasureRepeat(rich, [1, 2], true);
    expect(run.match(/<measure-repeat type="start"/g)).toHaveLength(2);
    expect(run.match(/<measure-repeat type="stop"\/>/g)).toHaveLength(1);
    // Nothing follows the last measure, so a run that ends there needs no stop.
    expect(setMusicXmlMeasureRepeat(rich, [2, 3], true)).not.toContain('type="stop"');
    expect(() => setMusicXmlMeasureRepeat(rich, [0], true)).toThrow('first measure');
    expect(() => setMusicXmlMeasureRepeat(rich, [], true)).toThrow('Select a measure');
    expect(() => setMusicXmlMeasureRepeat(rich, [99], true)).toThrow('cannot be found');
  });
});
