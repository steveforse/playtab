import { describe, expect, it } from 'vitest';
import { pitchOfStep, stepAtHeight, stepOf, writtenShift } from '../../app/frontend/editor/staffPitch';

describe('staff pitch', () => {
  it('places a pitch on the staff by its letter in the key', () => {
    expect(stepOf(60, 0)).toBe(4 * 7); // C4
    expect(stepOf(62, 0)).toBe(4 * 7 + 1); // D4
    // C♯ is written on C's line with sharps, D's with flats.
    expect(stepOf(61, 0)).toBe(4 * 7);
    expect(stepOf(61, -3)).toBe(4 * 7 + 1);
    expect(stepOf(61, 0, 'flat')).toBe(4 * 7 + 1);
    expect(stepOf(71, 0)).toBe(4 * 7 + 6); // B4
    expect(stepOf(59, 0, 'natural')).toBe(3 * 7 + 6);
  });

  it('gives a step the pitch its key signature makes of it', () => {
    expect(pitchOfStep(4 * 7, 0)).toBe(60); // C4
    expect(pitchOfStep(4 * 7 + 3, 0)).toBe(65); // F4
    expect(pitchOfStep(4 * 7 + 3, 1)).toBe(66); // F♯4 in G major
    expect(pitchOfStep(4 * 7 + 6, -2)).toBe(70); // B♭4 in B♭ major
    expect(pitchOfStep(4 * 7 + 2, -2)).toBe(63); // E♭4
    expect(pitchOfStep(4 * 7 + 4, -2)).toBe(67); // G4 is natural
    expect(pitchOfStep(-1, 0)).toBe(11); // the B below C0
  });

  it('writes a note an octave above its sound under an 8vb clef', () => {
    expect(writtenShift('regular')).toBe(0);
    expect(writtenShift('8vb')).toBe(12);
    expect(writtenShift('15mb')).toBe(24);
    expect(writtenShift('8va')).toBe(-12);
    expect(writtenShift('15ma')).toBe(-24);
  });

  it('reads a step off the heights of the noteheads already drawn', () => {
    // Steps 28 (C4) and 30 (E4) drawn at y 100 and 90: a staff space of 10.
    const at = stepAtHeight([{ y: 100, step: 28 }, { y: 90, step: 30 }], 10)!;
    expect(at(100)).toBe(28);
    expect(at(95)).toBe(29);
    expect(at(80)).toBe(32);
    expect(at(112)).toBe(26);
    // One notehead: half a staff space per step.
    const one = stepAtHeight([{ y: 50, step: 31 }], 8)!;
    expect(one(50)).toBe(31);
    expect(one(46)).toBe(32);
    expect(one(58)).toBe(29);
    // Samples that are not a staff (wrong spacing) fall back to the notehead's own space.
    const odd = stepAtHeight([{ y: 100, step: 28 }, { y: 99, step: 29 }], 10)!;
    expect(odd(95)).toBe(29);
    expect(stepAtHeight([], 10)).toBeNull();
  });
});
