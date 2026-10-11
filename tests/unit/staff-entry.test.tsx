// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demo } from '../../app/frontend/music/score';
import { staffSuggestion, suggestFret } from '../../app/frontend/editor/selectionInfo';
import { SelectionInspector } from '../../app/frontend/editor/sidebar/SelectionInspector';

afterEach(cleanup);

// An open-G banjo as the editor holds it: strings 1 to 5, the 5th a short string.
const banjo = [62, 59, 55, 50, 67];

describe('entering a note from the staff', () => {
  it('finds the string and fret that play a pitch most easily', () => {
    // Open strings first, then the lowest fret; the higher string when two tie.
    expect(suggestFret(55, banjo, true, 5)).toEqual({ string: 3, fret: 0 });
    expect(suggestFret(62, banjo, true, 5)).toEqual({ string: 1, fret: 0 });
    expect(suggestFret(57, banjo, true, 5)).toEqual({ string: 3, fret: 2 });
    expect(suggestFret(64, banjo, true, 5)).toEqual({ string: 1, fret: 2 });
    // Below the lowest string, or more than two octaves above one, nothing plays.
    expect(suggestFret(40, banjo, true, 5)).toBeNull();
    expect(suggestFret(100, banjo, true, 5)).toBeNull();
    // The 5th string's frets are numbered from its nut: a note above its open pitch is 6 or higher.
    expect(suggestFret(68, [30, 30, 30, 30, 67], true, 5)).toEqual({ string: 5, fret: 6 });
    expect(suggestFret(68, [30, 30, 30, 30, 67], true, 8)).toEqual({ string: 5, fret: 9 });
  });

  it('reads the tuning of a native score', () => {
    expect(staffSuggestion(demo.tuning[2], null, demo)?.string).toBeTruthy();
    expect(staffSuggestion(20, null, demo)).toBeNull();
  });

  it('names a drum lane for the drum a percussion-staff click writes', () => {
    // Lanes as the editor holds them: string 1 is the first lane (hi-hat), then snare, kick.
    const kit = { score: { tracks: [{ playbackInfo: { primaryChannel: 9 }, staves: [{ tuning: [42, 38, 36], capo: 0 }] }] } } as never;
    expect(staffSuggestion(38, kit, demo)).toEqual({ string: 2, fret: 0 });
    expect(staffSuggestion(36, kit, demo)).toEqual({ string: 3, fret: 0 });
    // A drum that is no lane's open drum comes from the lane with the lowest fret that reaches it.
    expect(staffSuggestion(39, kit, demo)).toEqual({ string: 2, fret: 1 });
    expect(staffSuggestion(20, kit, demo)).toBeNull();
  });

  it('offers each drum written on the clicked line of a percussion staff', () => {
    const selection = { noteId: null, track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 1, fret: null, kind: 'empty' as const, graceIndex: null, graceGroupId: null };
    const onAlternative = vi.fn();
    const commands = new Proxy({}, { get: () => ({ label: 'x', run: () => undefined }) }) as never;
    render(<SelectionInspector selection={selection} details={{ offset: 'Offset 0', pitch: 'Closed Hi-Hat', grace: null }} measureCount={1} beatCount={1} onNavigate={() => undefined}
      fretDraft="" onFretDraft={() => undefined} onMoveTo={() => undefined} moveMode="fret" onMoveMode={() => undefined} commands={commands}
      staffNote={{ string: 1, fret: 0, pitch: 'Closed Hi-Hat' }} onAddStaffNote={() => undefined}
      staffAlternatives={[{ string: 2, fret: 0, pitch: 'Open Hi-Hat' }]} onAddStaffAlternative={onAlternative} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add Open Hi-Hat · fret 0' }));
    expect(onAlternative).toHaveBeenCalledWith({ string: 2, fret: 0, pitch: 'Open Hi-Hat' });
  });

  it('offers the note a staff click names, and adds it from the inspector', () => {
    const selection = { noteId: null, track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: null, kind: 'empty' as const, graceIndex: null, graceGroupId: null };
    const onAdd = vi.fn();
    const commands = new Proxy({}, { get: () => ({ label: 'x', run: () => undefined }) }) as never;
    const props = { selection, details: { offset: 'Offset 0', pitch: 'G3', grace: null }, measureCount: 1, beatCount: 1, onNavigate: () => undefined, fretDraft: '', onFretDraft: () => undefined,
      onMoveTo: () => undefined, moveMode: 'fret' as const, onMoveMode: () => undefined, commands };
    const { rerender } = render(<SelectionInspector {...props} />);
    expect(screen.queryByRole('button', { name: /^Add G3/ })).toBeNull();
    rerender(<SelectionInspector {...props} staffNote={{ string: 3, fret: 0, pitch: 'G3' }} onAddStaffNote={onAdd} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add G3 · fret 0' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    // A note already there is edited, not offered again.
    rerender(<SelectionInspector {...props} selection={{ ...selection, kind: 'note', fret: 0, noteId: 4 }} staffNote={{ string: 3, fret: 0, pitch: 'G3' }} onAddStaffNote={onAdd} />);
    expect(screen.queryByRole('button', { name: /^Add G3/ })).toBeNull();
  });
});
