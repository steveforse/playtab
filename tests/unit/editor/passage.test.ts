import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import './support';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { inspectMusicXmlNoteStyle, setMusicXmlStems } from '../../../app/frontend/music/musicxml-editor';
import type { PlaybackEndpoints } from '../../../app/frontend/editor/audition';
import { principalBeat, passagePositions, passagePositionsAllVoices } from '../../../app/frontend/editor/passage';
import { model } from '@coderline/alphatab';

// Only a beat's measure and number matter to a passage.
const range = (start: [number, number], end: [number, number]) => ({ start: { measure: start[0], beat: start[1] }, end: { measure: end[0], beat: end[1] } }) as unknown as PlaybackEndpoints;

describe('passagePositionsAllVoices', () => {
  const loaded = readMusicXml(fs.readFileSync('tests/fixtures/editor-rich.musicxml', 'utf8'), 'rich.musicxml');
  const bars = loaded.score.tracks[0].staves[0].bars;
  const measure = bars.findIndex(bar => bar.voices.filter(voice => voice.beats.some(beat => !beat.isEmpty)).length > 1);
  // The voice the range is selected in: the first with notes.
  const selected = bars[measure].voices.findIndex(voice => voice.beats.some(beat => !beat.isEmpty));

  it('adds the other voices’ beats that sound inside the range', () => {
    expect(measure).toBeGreaterThanOrEqual(0);
    const passage = range([measure + 1, 1], [measure + 1, bars[measure].voices[selected].beats.length]);
    const own = passagePositions(loaded.score, passage, selected);
    const all = passagePositionsAllVoices(loaded.score, passage, selected);
    expect(all.slice(0, own.length)).toEqual(own);
    expect(all.length).toBeGreaterThan(own.length);
    expect(all.slice(own.length).every(position => position.voice !== selected && position.measure === measure)).toBe(true);
  });

  it('lets a stem edit reach the other voice’s notes', () => {
    const passage = range([measure + 1, 1], [measure + 1, bars[measure].voices[selected].beats.length]);
    const positions = passagePositionsAllVoices(loaded.score, passage, selected);
    const other = positions.find(position => position.voice !== selected)!;
    const stemmed = setMusicXmlStems(loaded.source, loaded.score, positions, 'down');
    const reread = readMusicXml(stemmed, 'rich.musicxml').score;
    expect(inspectMusicXmlNoteStyle(stemmed, reread, other).stem).toBe('down');
  });

  it('is just the voice itself when the range is empty', () => {
    const passage = range([1, 99], [1, 99]);
    expect(passagePositionsAllVoices(loaded.score, passage, selected)).toEqual([]);
  });

  it('spans intermediate bars and includes only other voices that start inside the selected time interval', () => {
    const score = new model.Score();
    const track = new model.Track(); score.addTrack(track);
    const staff = new model.Staff(); track.addStaff(staff);
    for (let measure = 0; measure < 3; measure++) {
      const bar = new model.Bar(); staff.addBar(bar);
      for (let voiceIndex = 0; voiceIndex < 2; voiceIndex++) {
        const voice = new model.Voice(); bar.addVoice(voice);
        for (const time of [0, 960, 1920]) {
          const beat = new model.Beat(); voice.addBeat(beat);
          beat.displayStart = time;
          beat.displayDuration = 960;
          beat.isEmpty = false;
        }
      }
    }
    const passage = range([1, 2], [3, 1]);
    const own = passagePositions(score, passage, 0);
    expect(own).toEqual([
      { measure: 0, beat: 1, voice: 0 }, { measure: 0, beat: 2, voice: 0 },
      { measure: 1, beat: 0, voice: 0 }, { measure: 1, beat: 1, voice: 0 }, { measure: 1, beat: 2, voice: 0 },
      { measure: 2, beat: 0, voice: 0 },
    ]);
    expect(passagePositionsAllVoices(score, passage, 0)).toEqual([...own, ...own.map(position => ({ ...position, voice: 1 }))]);
  });
});

describe('principalBeat', () => {
  const beats = [{ graceType: 1 }, { graceType: 1 }, { graceType: 0 }, { graceType: 0 }];
  const score = { tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } as never;
  it('is the first ordinary beat after a grace note', () => {
    expect(principalBeat(score, { measure: 0, beat: 0, voice: 0 })).toEqual({ measure: 0, beat: 2, voice: 0 });
    expect(principalBeat(score, { measure: 0, beat: 1, voice: 0 })).toEqual({ measure: 0, beat: 2, voice: 0 });
  });
  it('is nothing when no ordinary beat follows in the bar', () => {
    expect(principalBeat(score, { measure: 0, beat: 3, voice: 0 })).toBeNull();
    expect(principalBeat(score, { measure: 5, beat: 0, voice: 0 })).toBeNull();
  });
});
