import { describe, expect, it } from 'vitest';
import { stemEndOf, stemShiftForDrag, stemShiftOf } from '../../../app/frontend/music/editor/stemHandle';

describe('stem length handle', () => {
  it('turns a drag into a shift in half staff spaces, upward positive', () => {
    // One staff space is 10 px here, so 5 px up is half a space: 5 tenths.
    expect(stemShiftForDrag(0, 5, 10)).toBe(5);
    expect(stemShiftForDrag(0, -5, 10)).toBe(-5);
    expect(stemShiftForDrag(0, 2, 10)).toBe(0);
    expect(stemShiftForDrag(0, 3, 10)).toBe(5);
    expect(stemShiftForDrag(0, 22, 10)).toBe(20);
    // It starts from the shift the drag began at, and a stem already off the grid snaps to it.
    expect(stemShiftForDrag(10, 10, 10)).toBe(20);
    expect(stemShiftForDrag(10, 6, 10)).toBe(15);
    expect(stemShiftForDrag(12, 0, 10)).toBe(10);
  });

  it('keeps a drag within the commands limit of four staff spaces', () => {
    expect(stemShiftForDrag(0, 1000, 10)).toBe(40);
    expect(stemShiftForDrag(0, -1000, 10)).toBe(-40);
    expect(stemShiftForDrag(35, 100, 10)).toBe(40);
  });

  it('keeps the start when the staff space has no size', () => {
    expect(stemShiftForDrag(15, 50, 0)).toBe(15);
    expect(stemShiftForDrag(15, 50, Number.NaN)).toBe(15);
  });

  it('reads the shift and the recorded stem end of a beat', () => {
    const end = { x: 10, y: 20, space: 8, up: true, moves: true };
    expect(stemEndOf({ playtabStemEnd: end })).toBe(end);
    expect(stemEndOf({})).toBeUndefined();
    expect(stemShiftOf({ playtabStemShift: -15 })).toBe(-15);
    expect(stemShiftOf({})).toBe(0);
  });
});
