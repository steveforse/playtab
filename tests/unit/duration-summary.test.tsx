import { describe, expect, it } from 'vitest';
import { durationText } from '../../app/frontend/editor/sidebar/RhythmTools';

describe('duration text', () => {
  it('names preserved durations, whole rests, dots and tuplets', () => {
    expect(durationText({ denominator: null, dots: 0, rest: false }, null)).toBe('Kept as written');
    expect(durationText({ denominator: 1, dots: 0, rest: true }, null)).toBe('Whole rest');
    expect(durationText({ denominator: 8, dots: 1, rest: false }, null)).toBe('1/8, dotted');
    expect(durationText({ denominator: 4, dots: 2, rest: false }, { triplet: true, canRemove: true })).toBe('1/4, 2 dots, triplet');
    expect(durationText({ denominator: null, dots: 0, rest: false, writtenDenominator: 8, writtenDots: 0 },
      { triplet: true, canRemove: true, size: 5 })).toBe('1/8, quintuplet');
    // A written duration with no written dots of its own keeps the beat's dots.
    expect(durationText({ denominator: null, dots: 1, rest: false, writtenDenominator: 8 }, null)).toBe('1/8, dotted');
  });
});
