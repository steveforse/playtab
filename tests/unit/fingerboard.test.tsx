// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Fingerboard } from '../../app/frontend/editor/Fingerboard';

afterEach(cleanup);

const openG = [62, 59, 55, 50, 67];
const longNeck = [59, 56, 52, 47, 64];

describe('the fingerboard', () => {
  it('runs 5 to 1 from left to right and lists every fret of each string', () => {
    render(<Fingerboard tuning={openG} neck={false} selectedString={null} onPress={() => {}} />);
    const board = screen.getByRole('group', { name: 'Fingerboard' });
    expect(board.querySelectorAll('button[aria-label^="String 1,"]')).toHaveLength(23);
    expect(board.querySelectorAll('.fingerboard-head .fingerboard-label')).toHaveLength(5);
    expect([...board.querySelectorAll('.fingerboard-head .fingerboard-label')].map(label => label.textContent)).toEqual(['5', '4', '3', '2', '1']);
  });

  it('starts the 5th string at fret 5 on a standard banjo, leaving frets 1–5 empty', () => {
    render(<Fingerboard tuning={openG} neck selectedString={null} onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'String 5, fret 0' })).toBeTruthy();
    for (let fret = 1; fret <= 5; fret++) expect(screen.queryByRole('button', { name: `String 5, fret ${fret}` })).toBeNull();
    expect(screen.getByRole('button', { name: 'String 5, fret 6' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'String 4, fret 1' })).toBeTruthy();
  });

  it('starts the 5th string at fret 8 on a long-neck banjo', () => {
    render(<Fingerboard tuning={longNeck} neck nut={8} selectedString={null} onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'String 5, fret 0' })).toBeTruthy();
    for (let fret = 1; fret <= 8; fret++) expect(screen.queryByRole('button', { name: `String 5, fret ${fret}` })).toBeNull();
    expect(screen.getByRole('button', { name: 'String 5, fret 9' })).toBeTruthy();
    // The other strings are unaffected.
    expect(screen.getByRole('button', { name: 'String 1, fret 1' })).toBeTruthy();
  });

  it('enters the string and fret of the cell pressed', () => {
    const onPress = vi.fn();
    render(<Fingerboard tuning={longNeck} neck nut={8} selectedString={3} onPress={onPress} />);
    fireEvent.click(screen.getByRole('button', { name: 'String 5, fret 9' }));
    expect(onPress).toHaveBeenLastCalledWith(5, 9);
    fireEvent.click(screen.getByRole('button', { name: 'String 1, fret 2' }));
    expect(onPress).toHaveBeenLastCalledWith(1, 2);
  });

  it('highlights every string and fret used by the selected beat', () => {
    render(<Fingerboard tuning={openG} neck={false} selectedString={null}
      selectedNotes={[{ string: 1, fret: 2 }, { string: 3, fret: 4 }]} onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'String 1, fret 2, in selected beat' }).classList.contains('is-selected')).toBe(true);
    expect(screen.getByRole('button', { name: 'String 3, fret 4, in selected beat' }).classList.contains('is-selected')).toBe(true);
    expect(screen.getByRole('button', { name: 'String 2, fret 2' }).classList.contains('is-selected')).toBe(false);
  });
});
