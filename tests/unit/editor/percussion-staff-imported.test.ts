import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote } from '../../../app/frontend/music/editor/notes';
import { addMusicXmlPart, setEditedPart } from '../../../app/frontend/music/editor/parts';
import { addPercussionStaves, percussionTwins, tabNoteOf, tabStaffOf } from '../../../app/frontend/music/percussionStaff';
import './support';

const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const load = (source: string) => readMusicXml(source, 'drums.musicxml').score;
const added = addMusicXmlPart(band, load(band), { name: 'Drums', tuning: [96, 38], program: 0, drums: true });
const selected = setEditedPart(added.source, added.partId);
const source = addMusicXmlNote(selected, load(selected), { measure: 0, beat: 0, voice: 0, string: 1, fret: 0 });
type Json = Map<string, unknown>;
const converter = (model as unknown as { JsonConverter: { scoreToJsObject(score: model.Score): Json } }).JsonConverter;
afterEach(() => vi.restoreAllMocks());

describe('percussion mappings with incomplete derived data', () => {
  it('draws unsupported drum keys as snare and leaves tab notes without a source twin', () => {
    const track = load(source).tracks[0];
    const [percussion, tab] = track.staves;
    expect(percussion.bars[0].voices[0].beats[0].notes[0].percussionArticulation).toBe(38);
    expect(tabNoteOf(tab.bars[0].voices[0].beats[0].notes[0])).toBeNull();
    expect(tabStaffOf({ staves: [percussion] })).toBe(percussion);
  });

  it('keeps rest beats when the converter omits their empty notes array', () => {
    const score = load(source);
    const track = score.tracks[0]; const tab = track.staves[1]; track.staves = [tab]; tab.index = 0;
    const original = converter.scoreToJsObject.bind(converter);
    vi.spyOn(converter, 'scoreToJsObject').mockImplementation(value => {
      const json = original(value);
      for (const item of json.get('tracks') as Json[]) for (const staff of item.get('staves') as Json[])
        for (const bar of staff.get('bars') as Json[]) for (const voice of bar.get('voices') as Json[])
          for (const beat of voice.get('beats') as Json[]) if ((beat.get('notes') as unknown[]).length === 0) beat.delete('notes');
      return json;
    });
    addPercussionStaves(score);
    expect(track.staves).toHaveLength(2);
    expect(track.staves[0].bars[1].voices[0].beats[0].notes).toEqual([]);
  });

  it('uses a safe drum fallback for an imported lane outside the written tuning', () => {
    const score = load(source);
    const track = score.tracks[0]; const tab = track.staves[1]; track.staves = [tab]; tab.index = 0;
    tab.bars[0].voices[0].beats[0].notes[0].string = 99;
    addPercussionStaves(score);
    expect(track.staves).toHaveLength(2);
    expect(track.staves[0].bars[0].voices[0].beats[0].notes[0].percussionArticulation).toBe(38);
  });

  it('returns safe empty twins while the derived staff awaits a tab update', () => {
    const [percussion, tab] = load(source).tracks[0].staves;
    const beat = tab.bars[0].voices[0].beats[0];
    const added = new model.Note(); added.string = 1; added.fret = 1; beat.addNote(added);
    expect(percussionTwins(beat, added)).toEqual([{ beat: percussion.bars[0].voices[0].beats[0], note: null }]);
    percussion.bars.splice(0);
    expect(percussionTwins(beat, beat.notes[0])).toEqual([]);
  });
});
