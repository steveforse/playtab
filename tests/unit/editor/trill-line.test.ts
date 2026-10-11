import { describe, expect, it } from 'vitest';
import { promoteNativeScore, readMusicXml } from '../../../app/frontend/music/musicxml';
import { demo } from '../../../app/frontend/music/score';
import { inspectMusicXmlTrillLine, setMusicXmlTrillLine, trillLineExtent } from '../../../app/frontend/music/editor/trillLine';
import './support';

const source = promoteNativeScore(demo);
const read = (value = source) => readMusicXml(value, 'demo.musicxml').score;
// The first measure's eighth notes, beats 2 to 4 (zero-based 1..3).
const run = [1, 2, 3].map(beat => ({ measure: 0, beat, voice: 0 }));

describe('trill lines', () => {
  const tabNotes = (value: string) => read(value).tracks[0].staves[0].bars[0].voices[0].beats.flatMap(beat => beat.notes);

  it('writes tr with a wavy line start, continuations and a stop on the note after, and alphaTab trills the run', () => {
    expect(inspectMusicXmlTrillLine(source, read(), run[0])).toBe(false);
    const marked = setMusicXmlTrillLine(source, read(), run, true);
    expect(marked.match(/<wavy-line type="start" number="1"\/>/g)).toHaveLength(1);
    expect(marked.match(/<wavy-line type="continue" number="1"\/>/g)).toHaveLength(2);
    expect(marked.match(/<wavy-line type="stop" number="1"\/>/g)).toHaveLength(1);
    expect(marked.match(/<trill-mark\/>/g)).toHaveLength(1);
    expect(inspectMusicXmlTrillLine(marked, read(marked), run[1])).toBe(true);
    // The three beats are trilled; the note after (the stop) is not.
    const notes = tabNotes(marked);
    expect(notes.slice(0, 5).map(note => note.isTrill)).toEqual([false, true, true, true, false]);
  });

  it('puts the stop on the last note when nothing follows, and takes the line out again', () => {
    const lastBeats = [6, 7].map(beat => ({ measure: 3, beat, voice: 0 }));
    const marked = setMusicXmlTrillLine(source, read(), lastBeats, true);
    expect(marked.match(/<wavy-line type="stop"/g)).toHaveLength(1);
    const off = setMusicXmlTrillLine(marked, read(marked), lastBeats, false);
    expect(off).not.toContain('wavy-line');
    expect(off).not.toContain('trill-mark');
    const first = setMusicXmlTrillLine(setMusicXmlTrillLine(source, read(), run, true), read(setMusicXmlTrillLine(source, read(), run, true)), run, false);
    expect(first).not.toContain('wavy-line');
    expect(first).not.toContain('trill-mark');
  });

  it('needs at least two beats', () => {
    expect(() => setMusicXmlTrillLine(source, read(), [run[0]], true)).toThrow('at least two');
  });

  it('finds the whole line from any beat under it, and nothing elsewhere', () => {
    const marked = setMusicXmlTrillLine(source, read(), run, true);
    const extent = trillLineExtent(marked, read(marked), run[1]);
    // The three trilled beats and the stop note after them.
    expect(extent.map(position => position.beat)).toEqual([1, 2, 3, 4]);
    expect(trillLineExtent(marked, read(marked), run[0])).toEqual(extent);
    expect(trillLineExtent(marked, read(marked), { measure: 0, beat: 0, voice: 0 })).toEqual([]);
    expect(trillLineExtent(source, read(), run[0])).toEqual([]);
    const off = setMusicXmlTrillLine(marked, read(marked), extent, false);
    expect(off).not.toContain('wavy-line');
  });

  it('puts the stop in the next measure when the range ends a measure', () => {
    const endOfBar = [6, 7].map(beat => ({ measure: 0, beat, voice: 0 }));
    const marked = setMusicXmlTrillLine(source, read(), endOfBar, true);
    const extent = trillLineExtent(marked, read(marked), endOfBar[0]);
    expect(extent.map(position => `${position.measure}:${position.beat}`)).toEqual(['0:6', '0:7', '1:0']);
    expect(inspectMusicXmlTrillLine(marked, read(marked), { measure: 1, beat: 0, voice: 0 })).toBe(true);
    // The line begins again after the stop: a second line elsewhere does not join it.
    const second = setMusicXmlTrillLine(marked, read(marked), [2, 3].map(beat => ({ measure: 2, beat, voice: 0 })), true);
    expect(trillLineExtent(second, read(second), { measure: 2, beat: 2, voice: 0 }).map(position => position.measure)).toEqual([2, 2, 2]);
  });
});

