// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TabNoteHoverCard } from '../../app/frontend/editor/TabNoteHoverCard';
import type { TabNoteHoverTarget } from '../../app/frontend/Player';

afterEach(cleanup);

const target: TabNoteHoverTarget = {
  selection: { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 5, noteId: 10, kind: 'note', graceIndex: null, graceGroupId: null },
  x: 120, y: 80, source: 'pointer',
};

describe('TabNoteHoverCard', () => {
  it('shows the pitch, applied hand fingering and note techniques without repeating tab coordinates', () => {
    render(<TabNoteHoverCard target={target} pitch="G3" duration="1/8, dotted, triplet"
      techniques={{ picking: 'p', fretting: 'T', bend: { amount: 0.5, shape: 'bend' } }}
      transitions={[{ kind: 'hammer-on', direction: 'outgoing', other: { measure: 2, beat: 3, fret: 7 } }]}
      tied marks={['staccato']} />);

    const card = screen.getByRole('tooltip');
    expect(card.querySelector('strong')?.textContent).toBe('G3');
    expect(card.querySelector('.tab-note-hover-duration')?.textContent).toBe('1/8, dotted, triplet');
    expect(card.textContent).toContain('p (thumb)');
    expect(card.textContent).toContain('T (thumb)');
    expect(card.textContent).toContain('Bend · 1/4 tone');
    expect(card.textContent).toContain('Hammer-on to M2 B3');
    expect(card.textContent).toContain('Tie');
    expect(card.textContent).toContain('Staccato');
    expect(card.textContent).not.toMatch(/Measure 1|Beat 1|String 3|Fret 5|PIMACE|TIMRP/);
  });

  it('still reports the pitch when a note has no applied fingering or technique', () => {
    render(<TabNoteHoverCard target={{ ...target, source: 'keyboard' }} pitch="D4" duration="1/4"
      techniques={{ picking: 'none', fretting: 'none', bend: 'none' }} transitions={[]} tied={false} marks={[]} />);
    const card = screen.getByRole('tooltip');
    expect(card.querySelector('strong')?.textContent).toBe('D4');
    expect(card.querySelector('dl')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Applied techniques' })).toBeNull();
    expect(card.getAttribute('data-source')).toBe('keyboard');
  });
});
