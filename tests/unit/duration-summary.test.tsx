// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DurationSummary, durationText } from '../../app/frontend/editor/sidebar/RhythmTools';

afterEach(cleanup);

describe('duration summary', () => {
  it('names preserved durations, whole rests, dots and triplets', () => {
    expect(durationText({ denominator: null, dots: 0, rest: false }, null)).toBe('Kept as written');
    expect(durationText({ denominator: 1, dots: 0, rest: true }, null)).toBe('Whole rest');
    expect(durationText({ denominator: 8, dots: 1, rest: false }, null)).toBe('1/8, dotted');
    expect(durationText({ denominator: 4, dots: 2, rest: false }, { triplet: true, canRemove: true })).toBe('1/4, 2 dots, triplet');
  });

  it('shows distinct reasons once and does not repeat a shared rhythm restriction', () => {
    const rhythm = { denominator: 4 as const, dots: 0, rest: false, reason: 'Preserved rhythm' };
    const { rerender } = render(<DurationSummary rhythm={rhythm} triplet={{ triplet: true, canRemove: false, reason: 'Unsupported triplet' }} />);
    expect(screen.getByText('Preserved rhythm')).toBeTruthy();
    expect(screen.getByText('Unsupported triplet')).toBeTruthy();
    rerender(<DurationSummary rhythm={rhythm} triplet={{ triplet: true, canRemove: false, reason: 'Preserved rhythm' }} />);
    expect(screen.getAllByText('Preserved rhythm')).toHaveLength(1);
    expect(screen.queryByText('Unsupported triplet')).toBeNull();
  });
});
