// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PartsPanel, partInstrument } from '../../app/frontend/PartsPanel';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('part instruments by name and program', () => {
  it('picks drums by name, a banjo by its General MIDI program, and anything else as other', () => {
    expect(partInstrument({ name: 'Snare and kick' }, 2)).toBe('instrument-drums');
    expect(partInstrument({ name: 'Lead', playbackInfo: { program: 105 } } as never, 2)).toBe('instrument-banjo');
    expect(partInstrument({ name: 'Lead', playbackInfo: { program: 12 } } as never, 2)).toBe('instrument-other');
    expect(partInstrument({ name: 'Lead' }, 2)).toBe('instrument-other');
  });
});

describe('parts panel', () => {
  const props = () => ({ names: ['Banjo', 'Guitar'], tracks: [{ name: 'Banjo' }, { name: 'Guitar' }] as never, shown: [0, 1], onShowChange: vi.fn(), mix: [{ mute: true, solo: true, volume: 1 }, { mute: false, solo: false, volume: 1 }], onMixChange: vi.fn(), editing: false });

  it('puts the whole band back to unmuted and unsoloed, and the first part alone on solo', () => {
    const shown = props();
    render(<PartsPanel {...shown} />);
    fireEvent.click(screen.getByRole('button', { name: 'Whole band' }));
    expect(shown.onMixChange).toHaveBeenLastCalledWith([{ mute: false, solo: false, volume: 1 }, { mute: false, solo: false, volume: 1 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Banjo only' }));
    expect(shown.onMixChange).toHaveBeenLastCalledWith([{ mute: false, solo: true, volume: 1 }, { mute: false, solo: false, volume: 1 }]);
  });

  it('lists the parts in the order it is given, and keeps working when storage is unavailable', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    render(<PartsPanel {...props()} collapsible order={[1, 0]} />);
    const names = screen.getAllByRole('listitem').map(item => item.textContent ?? '');
    expect(names[0]).toContain('Guitar');
    // Folding still works without storage to remember it.
    fireEvent.click(screen.getByRole('button', { name: /Collapse parts|Fold/i }));
    expect(screen.getByRole('button', { name: 'Expand parts' })).toBeTruthy();
  });
});
