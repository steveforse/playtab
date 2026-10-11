import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { midi, model, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { isPercussionStaff, percussionTwins, tabBeatOf, tabNoteOf } from '../../../app/frontend/music/percussionStaff';
import { addMusicXmlNote } from '../../../app/frontend/music/musicxml-editor';
import { addMusicXmlPart, setEditedPart } from '../../../app/frontend/music/editor/parts';
import './support';

const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const score = (source: string) => readMusicXml(source, 'band.musicxml').score;
const kit = { name: 'Drums', tuning: [49, 46, 42, 38, 36], program: 0, drums: true };

// Lane 4 is the snare (38), lane 5 the bass drum (36), lane 3 the closed hi-hat (42).
function drumSource() {
  const { source, partId } = addMusicXmlPart(band, score(band), kit);
  let drums = setEditedPart(source, partId);
  for (const [measure, string, fret] of [[0, 4, 0], [0, 5, 0], [1, 3, 0]] as const) {
    drums = addMusicXmlNote(drums, score(drums), { measure, beat: 0, voice: 0, string, fret });
  }
  return drums;
}

describe('a drum part’s percussion staff', () => {
  const drums = drumSource();
  const loaded = score(drums);
  const track = loaded.tracks[0];

  it('follows the tab as a second, derived, percussion staff', () => {
    expect(track.staves).toHaveLength(2);
    const [perc, tab] = track.staves;
    expect(isPercussionStaff(tab)).toBe(false);
    expect(isPercussionStaff(perc)).toBe(true);
    expect(tab.showTablature).toBe(true);
    expect(perc.showTablature).toBe(false);
    expect(perc.showStandardNotation).toBe(false);
    expect(perc.isPercussion).toBe(true);
    expect(perc.index).toBe(0);
    expect(tab.index).toBe(1);
    expect(perc.standardNotationLineCount).toBe(5);
    expect(perc.bars[0].clef).toBe(model.Clef.Neutral);
    expect(perc.bars).toHaveLength(tab.bars.length);
    expect(perc.bars[0].masterBar).toBe(loaded.masterBars[0]);
  });

  it('writes each hit as a percussion note of the drum the lane plays', () => {
    const [perc] = track.staves;
    const note = (bar: number) => perc.bars[bar].voices[0].beats[0].notes.map(item => ({ perc: item.isPercussion, stringed: item.isStringed, drum: item.percussionArticulation }));
    expect(note(0)).toEqual([{ perc: true, stringed: false, drum: 38 }, { perc: true, stringed: false, drum: 36 }]);
    expect(note(1)).toEqual([{ perc: true, stringed: false, drum: 42 }]);
  });

  it('draws a key outside General MIDI as a snare', () => {
    const lowFloorTom = drums.replace(/<fret>0<\/fret>/, '<fret>5</fret>');
    const perc = score(lowFloorTom).tracks[0].staves[0];
    const articulations = perc.bars.flatMap(bar => bar.voices[0].beats.flatMap(beat => beat.notes.map(item => item.percussionArticulation)));
    expect(articulations.every(id => id >= 0)).toBe(true);
  });

  it('is silent: only the tab’s hits are played', () => {
    const noteOns = (value: ReturnType<typeof score>) => {
      const file = new midi.MidiFile();
      new midi.MidiFileGenerator(value, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
      return file.tracks.flatMap(item => item.events).filter(event => /NoteOn/.test(event.constructor.name)).length;
    };
    const withStaff = noteOns(loaded);
    const tabOnly = score(drums);
    tabOnly.tracks[0].staves = [tabOnly.tracks[0].staves[1]];
    expect(withStaff).toBe(noteOns(tabOnly));
    expect(withStaff).toBeGreaterThan(0);
  });

  it('leaves a score with no drum part alone', () => {
    expect(score(band).tracks.every(item => item.staves.length === 1)).toBe(true);
  });

  it('maps a percussion beat and note back to the tab, and a tab hit to its percussion twin', () => {
    const [perc, tab] = track.staves;
    const percBeat = perc.bars[0].voices[0].beats[0];
    const tabBeat = tab.bars[0].voices[0].beats[0];
    expect(tabBeatOf(percBeat)).toBe(tabBeat);
    expect(tabBeatOf(tabBeat)).toBeNull();
    expect(tabNoteOf(percBeat.notes[1])).toBe(tabBeat.notes[1]);
    expect(percussionTwins(tabBeat, tabBeat.notes[0])).toEqual([{ beat: percBeat, note: percBeat.notes[0] }]);
    expect(percussionTwins(tabBeat, null)).toEqual([{ beat: percBeat, note: null }]);
    expect(percussionTwins(percBeat, null)).toEqual([]);
  });
});
