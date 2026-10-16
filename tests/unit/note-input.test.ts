import { describe, expect, it } from 'vitest';
import { INPUT_DURATIONS, INPUT_SHIFTS, isNoteLetter, nearestPitch } from '../../app/frontend/editor/noteInput';

describe('Music Notation keyboard input', () => {
  it('recognises the letters A to G', () => {
    expect(['a', 'G', 'c'].every(isNoteLetter)).toBe(true);
    expect(['h', '1', 'r', 'ab'].some(isNoteLetter)).toBe(false);
  });

  it('enters a letter at the octave nearest the one before', () => {
    expect(nearestPitch('c', 0, 67)).toBe(72); // C5 is 5 from G4, C4 is 7
    expect(nearestPitch('d', 0, 62)).toBe(62);
    expect(nearestPitch('b', 0, 62)).toBe(59);
    expect(nearestPitch('g', 0, 50)).toBe(55);
  });

  it('shifts by a semitone or an octave', () => {
    expect(INPUT_SHIFTS).toEqual({ '+': 1, '-': -1, "'": 12, ',': -12 });
  });

  it('names durations with the digits 1 to 7', () => {
    expect(Object.values(INPUT_DURATIONS)).toEqual([64, 32, 16, 8, 4, 2, 1]);
  });

  it('applies the key signature', () => {
    expect(nearestPitch('f', 1, 66)).toBe(66); // F♯ in G major
    expect(nearestPitch('b', -2, 70)).toBe(70); // B♭ in B♭ major
    expect(nearestPitch('e', -2, 63)).toBe(63);
  });
});
