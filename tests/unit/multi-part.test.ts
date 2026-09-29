import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { midi, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { buildSelectionTargets } from '../../app/frontend/Player';
import './editor/support';

// A score with another instrument's part before the banjo's.
const source = fs.readFileSync('tests/fixtures/multi-part.musicxml', 'utf8');

describe('multi-part MusicXML', () => {
  it('puts the banjo part first and keeps the other instruments as tablature', () => {
    const { score } = readMusicXml(source, 'two.musicxml');
    expect(score.tracks.map(track => [track.name, track.index])).toEqual([['Banjo', 0], ['Guitar', 1]]);
    const [banjo, guitar] = score.tracks;
    expect(banjo.staves.map(staff => staff.tuning.length)).toEqual([5]);
    expect(guitar.staves.map(staff => [staff.tuning.length, staff.showTablature, staff.showStandardNotation])).toEqual([[6, true, false]]);
    // The guitar's own marks are placed on its track.
    const [from, to] = guitar.staves[0].bars[0].voices[0].beats.map(beat => beat.notes[0]);
    expect(from.hammerPullDestination).toBe(to);
    expect(guitar.playbackInfo.program).toBe(25);
    expect(banjo.playbackInfo.program).toBe(105);
  });

  it('opens a score with no five-string part for viewing only', () => {
    const guitarOnly = source.replace(/<score-part id="P2">[\s\S]*?<\/score-part>/, '').replace(/<part id="P2">[\s\S]*?<\/part>/, '');
    const preview = readMusicXml(guitarOnly, 'guitar.musicxml');
    expect(preview.score.tracks.map(track => track.staves[0].tuning.length)).toEqual([6]);
    expect(preview.readOnlyReason).toMatch(/no five-string banjo part/);
    expect(readMusicXml(source, 'two.musicxml').readOnlyReason).toBeUndefined();
  });

  it('selects only banjo notes and plays every part', () => {
    const { score } = readMusicXml(source, 'two.musicxml');
    expect(new Set(buildSelectionTargets(score).map(target => target.beat.voice.bar.staff.track.index))).toEqual(new Set([0]));
    const file = new midi.MidiFile();
    new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
    const keys = file.tracks.flatMap(track => track.events).filter((event): event is midi.NoteOnEvent => event instanceof midi.NoteOnEvent).map(event => event.noteKey);
    // Banjo D4 and B3, and the guitar's C3 (its D3 is hammered, no new pick).
    expect(keys.sort()).toEqual([48, 59, 62]);
  });
});
