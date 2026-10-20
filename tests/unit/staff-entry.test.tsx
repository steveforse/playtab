// @vitest-environment jsdom
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { demo } from '../../app/frontend/music/score';
import { staffSuggestion, suggestFret } from '../../app/frontend/editor/selectionInfo';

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
});
