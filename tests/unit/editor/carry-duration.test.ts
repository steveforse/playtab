import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import './support';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote, changeMusicXmlDuration } from '../../../app/frontend/music/musicxml-editor';

// What note input does with a carried duration: the empty beat is resized, then the note goes into it.
describe('entering a note with a carried duration', () => {
  const source = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
  const loaded = readMusicXml(source, 'tie.musicxml');
  const bars = loaded.score.tracks[0].staves[0].bars;
  const measure = bars.findIndex(bar => bar.voices[0].beats.some(beat => beat.isRest));
  const beat = bars[measure].voices[0].beats.findIndex(candidate => candidate.isRest);
  const position = { measure, beat, voice: 0 };

  it('finds a rest to enter on', () => {
    expect(measure).toBeGreaterThanOrEqual(0);
  });

  it('gives the note the carried duration and leaves the measure the same length', () => {
    const before = bars[measure].voices[0].beats.reduce((sum, candidate) => sum + candidate.playbackDuration, 0);
    const resized = changeMusicXmlDuration(source, loaded.score, position, 16, false);
    const between = readMusicXml(resized, 'tie.musicxml');
    const entered = addMusicXmlNote(resized, between.score, { ...position, string: 1, fret: 3 });
    const after = readMusicXml(entered, 'tie.musicxml').score.tracks[0].staves[0].bars[measure].voices[0];
    expect(after.beats[beat].isRest).toBe(false);
    expect(after.beats[beat].playbackDuration).toBe(960 * 4 / 16);
    expect(after.beats.reduce((sum, candidate) => sum + candidate.playbackDuration, 0)).toBe(before);
  });
});
