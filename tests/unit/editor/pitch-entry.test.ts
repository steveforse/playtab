import { describe, expect, it } from 'vitest';
import { isBlackKey, keyboardPitches, pitchName, placementFor, PIANO_KEY_COUNT } from '../../../app/frontend/music/editor/pitchEntry';

// Open G: strings 1–5 are D4, B3, G3, D3 and G4 (MIDI 62, 59, 55, 50, 67).
const openG = [62, 59, 55, 50, 67];

describe('placing a pitch on the instrument', () => {
  it('writes a pitch on the lowest fret when no string is preferred', () => {
    expect(placementFor(62, openG, false, null)).toEqual({ string: 1, fret: 0 });
    expect(placementFor(67, openG, false, null)).toEqual({ string: 5, fret: 0 });
  });

  it('keeps the selected string when it can sound the pitch', () => {
    expect(placementFor(67, openG, false, 1)).toEqual({ string: 1, fret: 5 });
  });

  it('moves to another string when the selected one cannot sound the pitch', () => {
    expect(placementFor(50, openG, false, 1)).toEqual({ string: 4, fret: 0 });
  });

  it('counts 5th-string frets from the neck, so frets 1–5 are never written', () => {
    expect(placementFor(68, openG, true, 5)).toEqual({ string: 5, fret: 6 });
    expect(placementFor(67, openG, true, 5)).toEqual({ string: 5, fret: 0 });
  });

  it('starts the 5th string at fret 8 on a long-neck banjo', () => {
    // E tuning: strings 1–5 are B3, G♯3, E3, B2 and E4.
    const longNeck = [59, 56, 52, 47, 64];
    // F♯4 is 2 semitones above the open 5th string (E4): fret 10 on a long neck.
    expect(placementFor(64, longNeck, true, 5, 8)).toEqual({ string: 5, fret: 0 });
    expect(placementFor(66, longNeck, true, 5, 8)).toEqual({ string: 5, fret: 10 });
    // A standard nut would number the same pitch at fret 7.
    expect(placementFor(66, longNeck, true, 5, 5)).toEqual({ string: 5, fret: 7 });
    // No fret below the 8th is ever written on the 5th string.
    for (let pitch = 65; pitch <= 80; pitch++) {
      const placement = placementFor(pitch, longNeck, true, 5, 8)!;
      expect(placement.string === 5 ? placement.fret >= 9 : true).toBe(true);
    }
  });

  it('returns nothing for a pitch below the strings or above the fret range', () => {
    expect(placementFor(40, openG, false, null)).toBeNull();
    expect(placementFor(62 + 23, [62], false, null)).toBeNull();
  });
});

describe('the keyboard', () => {
  it('shows the full 88 keys, from A0 to C8', () => {
    const pitches = keyboardPitches();
    expect(pitches).toHaveLength(PIANO_KEY_COUNT);
    expect(pitches[0]).toBe(21);
    expect(pitchName(pitches[0])).toBe('A0');
    expect(pitchName(pitches[pitches.length - 1])).toBe('C8');
  });

  it('names keys in scientific pitch notation, with sharps and black keys', () => {
    expect(pitchName(60)).toBe('C4');
    expect(pitchName(62)).toBe('D4');
    expect(pitchName(61)).toBe('C♯4');
    expect(isBlackKey(61)).toBe(true);
    expect(isBlackKey(62)).toBe(false);
  });
});
