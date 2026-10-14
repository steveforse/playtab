import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { demo } from '../../app/frontend/music/score';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { inspectSelection, staffSuggestion, suggestFret } from '../../app/frontend/editor/selectionInfo';
import './editor/support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const preview = readMusicXml(tie, 'tie.musicxml');
const note = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 4, fret: 0, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null };

describe('selection info for a source it cannot read', () => {
  it('falls back to nothing for each detail the source cannot answer, instead of failing', () => {
    // The source has lost a measure, so every question that is put to it by measure is refused.
    const lost = { ...preview, source: tie.replace(/<measure number="2">[\s\S]*<\/part>/, '</part>') };
    const info = inspectSelection(note, lost, demo, '2', 'fret');
    expect(info.selectedTransitions).toEqual([]);
    expect(info.selectedTie).toBe(false);
    expect(info.selectedTechniques).toMatchObject({ picking: null, fretting: null });
    expect(info.selectedMarks).toEqual({ marks: [], rest: false });
    expect(info.selectedSpanners).toBeDefined();
    // Not a source at all.
    const broken = { ...preview, source: '<score-partwise version="4.0"><part-list/></score-partwise>' };
    const none = inspectSelection(note, broken, demo, '2', 'fret');
    expect(none.selectedNavigation).toBeNull();
    expect(none.selectedClef).toBeNull();
    expect(none.selectedKey).toBeNull();
  });

  it('suggests a string and fret for a pitch, on the notation staff or none at all', () => {
    expect(suggestFret(62, [62, 59, 55, 50, 67], false, 5)).toMatchObject({ string: expect.any(Number), fret: expect.any(Number) });
    expect(suggestFret(10, [62, 59, 55, 50, 67], false, 5)).toBeNull();
    expect(staffSuggestion(62, preview, demo)).toMatchObject({ string: expect.any(Number) });
    expect(staffSuggestion(10, preview, demo)).toBeNull();
    expect(staffSuggestion(62, null, demo)).toMatchObject({ string: expect.any(Number) });
    expect(inspectSelection(note, preview, demo, '5', 'pitch').moveOutcome?.reason).toContain('outside 0–36');
  });

  it('reports invalid destination frets and the missing part of a fifth string', () => {
    const native = { ...demo, measures: [{ beats: [{ duration: 4 as const, notes: [{ string: 3, fret: 2 }] }] }] };
    const selected = { ...note, string: 3, fret: 2 };
    expect(inspectSelection(selected, null, native, '5', 'pitch').moveOutcome?.reason).toContain('fret -10');
    expect(inspectSelection(selected, null, native, '5', 'fret').moveOutcome?.reason).toContain('fret 2 is not on it');
    expect(inspectSelection(selected, null, native, '99', 'pitch').moveOutcome?.reason).toContain('outside 0–36');
    expect(inspectSelection(selected, null, native, 'not a string', 'pitch').moveOutcome).toBeNull();
    const chord = { ...native, measures: [{ beats: [{ duration: 4 as const, notes: [{ string: 3, fret: 2 }, { string: 2, fret: 0 }] }] }] };
    expect(inspectSelection(selected, null, chord, '2', 'fret').moveOutcome?.reason).toContain('already has a note');
    const high = { ...native, measures: [{ beats: [{ duration: 4 as const, notes: [{ string: 1, fret: 10 }] }] }] };
    const higher = { ...selected, string: 1, fret: 10 };
    expect(inspectSelection(higher, null, high, '5', 'pitch').moveOutcome).toMatchObject({ fret: 10, reason: null });
    expect(inspectSelection(higher, null, high, '5', 'fret').moveOutcome?.pitch).toBe('C5');
  });

  it('handles a stale native selection and a score with no playable open strings', () => {
    const info = inspectSelection({ ...note, measure: 99 }, null, demo, '2', 'fret');
    expect(info.selectedDetails).toMatchObject({ offset: 'Offset 0', pitch: 'Rest / empty string', pitchValue: null });
    expect(info.selectedBeatCount).toBe(1);
    expect(info.selectedRhythm?.denominator).toBeNull();
    expect(info.moveOutcome).toBeNull();
    expect(staffSuggestion(62, null, { ...demo, tuning: [] })).toBeNull();
  });
});
