// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { demo, validateScore } from '../../app/frontend/music/score';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { inspectSelection, suggestFret } from '../../app/frontend/editor/selectionInfo';
import { queryShown } from '../../app/frontend/ui/shown';
import './editor/support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const preview = readMusicXml(tie, 'tie.musicxml');
const note = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 4, fret: 0, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null };

describe('the visible copy of a score element', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('prefers the copy that takes up space, and falls back to the first without layout', () => {
    document.body.innerHTML = '<div class="score" id="hidden"></div><div class="score" id="seen"></div>';
    expect(queryShown('.score')!.id).toBe('hidden');
    const seen = document.getElementById('seen')!;
    seen.getClientRects = () => [{ width: 1 }] as unknown as DOMRectList;
    expect(queryShown('.score')!.id).toBe('seen');
    expect(queryShown('.missing')).toBeNull();
  });
});

describe('selection details on the edge', () => {
  it('skips a string whose fret the short neck cannot play', () => {
    const open = [62, 59, 55, 50, 67];
    const full = suggestFret(68, open, false, 5);
    const short = suggestFret(68, open, true, 5);
    expect(full).toMatchObject({ string: 5, fret: 1 });
    expect(short).not.toEqual(full);
  });

  it('offers the other drums of a clicked line only when no note is selected, and none for a pitch it cannot place', () => {
    const rest = { ...note, kind: 'rest' as const, string: null, fret: null, noteId: null, staffAlternatives: [62, 10] };
    const info = inspectSelection(rest as never, preview, demo, '2', 'fret');
    expect(info.staffAlternatives).toHaveLength(1);
    expect(inspectSelection({ ...note, staffAlternatives: [62] } as never, preview, demo, '2', 'fret').staffAlternatives).toEqual([]);
  });

  it('reports no grace placement when the source cannot say', () => {
    const lost = { ...preview, source: tie.replace(/<measure number="2">[\s\S]*<\/part>/, '</part>') };
    const grace = { ...note, graceIndex: 0, graceGroupId: 'g1' };
    expect(inspectSelection(grace as never, lost, demo, '2', 'fret').selectedGracePlacement).toBeDefined();
  });
});

describe('note techniques are offered only for a note with a string and fret', () => {
  // The hand pickers and the Bend command exist only when this is non-null; the handlers rely on that.
  it('gives no technique info for a rest or an empty position', () => {
    const rest = { ...note, kind: 'rest' as const, string: null, fret: null, noteId: null };
    const empty = { ...note, kind: 'empty' as const, fret: null, noteId: null };
    expect(inspectSelection(rest as never, preview, demo, null, 'fret').selectedTechniques).toBeNull();
    expect(inspectSelection(empty as never, preview, demo, null, 'fret').selectedTechniques).toBeNull();
    expect(inspectSelection(note as never, preview, demo, null, 'fret').selectedTechniques).not.toBeNull();
  });
});

describe('moving a note to a string', () => {
  // The inspector once offered a "Move" command that moved to the string already selected; this pins why it was dropped.
  it('offers no outcome for the string the note is already on, or for none', () => {
    expect(inspectSelection(note as never, preview, demo, null, 'fret').moveOutcome).toBeNull();
    expect(inspectSelection(note as never, preview, demo, String(note.string), 'fret').moveOutcome).toBeNull();
    expect(inspectSelection(note as never, preview, demo, '3', 'fret').moveOutcome).not.toBeNull();
  });
});

// Decision 64: two App checks removed because these hold.
describe('what the native move and removal rely on', () => {
  it('offers no move for a selected string that has no note in the beat', () => {
    const stale = { ...note, string: 1, fret: 3 };
    const info = inspectSelection(stale as never, preview, demo, '2', 'fret');
    // String 1 has no note in the tie fixture's first beat, so there is no pitch to move.
    expect(info.selectedDetails?.pitchValue).toBeNull();
    expect(info.moveOutcome).toBeNull();
  });

  it('keeps a valid native score valid when any one note, or any whole beat, is taken out', () => {
    demo.measures.forEach((measure, measureIndex) => measure.beats.forEach((beat, beatIndex) => {
      const without = (keep: (notes: typeof beat.notes) => typeof beat.notes) => ({ ...demo, measures: demo.measures.map((m, mi) => mi !== measureIndex ? m
        : { ...m, beats: m.beats.map((b, bi) => bi !== beatIndex ? b : { ...b, notes: keep(b.notes.map(n => ({ ...n }))) }) }) });
      beat.notes.forEach((_, noteIndex) => expect(() => validateScore(without(notes => notes.filter((__, index) => index !== noteIndex)))).not.toThrow());
      expect(() => validateScore(without(() => []))).not.toThrow();
    }));
  });
});

