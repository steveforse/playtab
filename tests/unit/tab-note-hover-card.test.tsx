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

  it('names a release bend, an incoming connection without a destination, and why a hand was not chosen', () => {
    render(<TabNoteHoverCard target={target} pitch="A3" duration={null}
      techniques={{ picking: null, pickingReason: 'The picking hand is kept as written.', fretting: null, bend: { amount: 2, shape: 'release' } }}
      transitions={[{ kind: 'slide', direction: 'incoming', other: null }, { kind: 'pull-off', direction: 'incoming', other: { measure: 4, beat: 1, fret: 2 } }]}
      tied={false} marks={[]} />);
    const card = screen.getByRole('tooltip');
    expect(card.querySelector('.tab-note-hover-duration')).toBeNull();
    expect(card.textContent).toContain('Picking');
    expect(card.textContent).toContain('Kept as written');
    expect(card.textContent).toContain('Bend and release · Whole step');
    expect(card.textContent).toContain('Slide');
    expect(card.textContent).toContain('Pull-off from M4 B1');
  });

  it('keeps the fretting hand text when only the fretting hand has no choice', () => {
    render(<TabNoteHoverCard target={target} pitch="B3" duration="1/4"
      techniques={{ picking: 'i', fretting: null, frettingReason: 'Fretting is kept as written.', bend: null }}
      transitions={[]} tied={false} marks={[]} />);
    const card = screen.getByRole('tooltip');
    expect(card.textContent).toContain('i (index)');
    expect(card.textContent).toContain('Fretting');
    expect(card.textContent).toContain('Kept as written');
  });

  it('moves the card to stay inside the window', () => {
    render(<TabNoteHoverCard target={{ ...target, x: 5000, y: -40 }} pitch="C4" duration={null}
      techniques={null} transitions={[]} tied={false} marks={[]} />);
    const card = screen.getByRole('tooltip') as HTMLElement;
    expect(card.style.left).toBe(`${window.innerWidth - 260 - 8}px`);
    expect(card.style.top).toBe('8px');
  });
});
