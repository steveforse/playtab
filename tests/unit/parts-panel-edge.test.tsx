// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PartsPanel, partInstrument } from '../../app/frontend/PartsPanel';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('part instruments by name and program', () => {
  it('uses the GM program when present, with names as a fallback', () => {
    expect(partInstrument({ name: 'Snare and kick' }, 2)).toBe('instrument-drums');
    expect(partInstrument({ name: 'Lead', playbackInfo: { program: 105 } } as never, 2)).toBe('instrument-banjo');
    expect(partInstrument({ name: 'Lead', playbackInfo: { program: 12 } } as never, 2)).toBe('instrument-mallets');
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

describe('part instruments from names and programs', () => {
  it('reads an instrument name when the GM program does not decide it', () => {
    const named = (name: string) => partInstrument({ name } as never, 2);
    expect(named('Dobro')).toBe('instrument-dobro');
    expect(named('Uke')).toBe('instrument-ukulele');
    expect(named('Violin')).toBe('instrument-fiddle');
    expect(named('Viola')).toBe('instrument-viola');
    expect(named('Cello')).toBe('instrument-cello');
    expect(named('Snare')).toBe('instrument-drums');
    expect(named('Gtr')).toBe('instrument-guitar');
    expect(named('Keys')).toBe('instrument-piano');
    expect(named('Organ')).toBe('instrument-organ');
    expect(named('Accordion')).toBe('instrument-accordion');
    expect(named('Harmonica')).toBe('instrument-harmonica');
    expect(named('Sax')).toBe('instrument-saxophone');
    expect(named('Whistle')).toBe('instrument-flute');
    expect(named('Bouzouki')).toBe('instrument-mandolin');
    expect(named('Contrabass')).toBe('instrument-bass');
    expect(named('Strings')).toBe('instrument-other');
  });

  it('gives a missing track or an unnamed first part the banjo, and a five-string tab staff too', () => {
    expect(partInstrument(undefined, 0)).toBe('instrument-banjo');
    expect(partInstrument(undefined, 1)).toBe('instrument-other');
    expect(partInstrument({ name: 'Lead', staves: [{ tuning: [62, 59, 55, 50, 67] }] } as never, 1)).toBe('instrument-banjo');
  });

  it('keeps the named icon for a preset whose GM program is the same instrument', () => {
    expect(partInstrument({ name: 'Mandolin', playbackInfo: { program: 25 } } as never, 1)).toBe('instrument-mandolin');
    expect(partInstrument({ name: 'Dobro', playbackInfo: { program: 25 } } as never, 1)).toBe('instrument-dobro');
    expect(partInstrument({ name: 'Ukulele', playbackInfo: { program: 24 } } as never, 1)).toBe('instrument-ukulele');
    expect(partInstrument({ playbackInfo: { program: 24 } } as never, 1)).toBe('instrument-guitar');
    expect(partInstrument({ name: 'Ukulele', playbackInfo: { program: 24 } } as never, 1)).not.toBe('instrument-guitar');
  });
});

describe('parts panel actions', () => {
  const tracks = [
    { name: 'Banjo', playbackInfo: { program: 105 } },
    { name: 'Guitar', playbackInfo: { program: 24 } },
    { name: 'Drums', playbackInfo: { primaryChannel: 9 } },
  ] as never;
  const panel = (overrides: Record<string, unknown> = {}) => ({
    names: ['Banjo', 'Guitar', 'Drums'], tracks, shown: [0], onShowChange: vi.fn(),
    mix: [{ mute: false, solo: false, volume: 1 }, { mute: true, solo: false, volume: 1 }, { mute: false, solo: false, volume: 1 }],
    onMixChange: vi.fn(), editing: false, ...overrides,
  });

  it('shows one part, shows all, and changes mix, solo and volume', () => {
    const props = panel({ editable: [false, true, false], onEditPart: vi.fn() });
    render(<PartsPanel {...props} />);
    fireEvent.click(screen.getByTitle('Show only Guitar'));
    expect(props.onShowChange).toHaveBeenLastCalledWith([1]);
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(props.onShowChange).toHaveBeenLastCalledWith([0, 1, 2]);
    fireEvent.click(screen.getByRole('button', { name: 'Solo Guitar' }));
    expect(props.onMixChange).toHaveBeenLastCalledWith([
      { mute: false, solo: false, volume: 1 }, { mute: true, solo: true, volume: 1 }, { mute: false, solo: false, volume: 1 },
    ]);
    fireEvent.change(screen.getByRole('slider', { name: 'Guitar volume' }), { target: { value: '0.5' } });
    expect(props.onMixChange).toHaveBeenLastCalledWith(expect.arrayContaining([expect.objectContaining({ volume: 0.5 })]));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Guitar' }));
    expect(props.onEditPart).toHaveBeenCalledWith(1);
  });

  it('renames a part, changes its sound, and moves or removes it from its details', () => {
    const onPartChange = vi.fn(() => true);
    const onMovePart = vi.fn();
    const onRemovePart = vi.fn();
    render(<PartsPanel {...panel({ shown: [0, 1, 2], onPartChange, onMovePart, onRemovePart, order: [0, 1, 2] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Guitar' }));
    const form = screen.getByRole('form', { name: 'Guitar details' });
    fireEvent.change(within(form).getByLabelText('Part name'), { target: { value: '  Guitar  ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(onPartChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Guitar' }));
    const again = screen.getByRole('form', { name: 'Guitar details' });
    fireEvent.change(within(again).getByLabelText('Part sound'), { target: { value: '30' } });
    fireEvent.click(within(again).getByRole('button', { name: 'Save' }));
    expect(onPartChange).toHaveBeenLastCalledWith(1, { program: 30 });

    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Guitar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Guitar up' }));
    expect(onMovePart).toHaveBeenLastCalledWith(1, 'up');
    fireEvent.click(screen.getByRole('button', { name: 'Move Guitar down' }));
    expect(onMovePart).toHaveBeenLastCalledWith(1, 'down');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Guitar…' }));
    expect(onRemovePart).toHaveBeenCalledWith(1, expect.any(HTMLElement));
  });

  it('keeps the details open when the part is refused, closes them on cancel, and blocks moves past the ends', () => {
    const onPartChange = vi.fn(() => false);
    const onMovePart = vi.fn();
    render(<PartsPanel {...panel({ shown: [0, 1, 2], onPartChange, onMovePart, order: [0, 1, 2] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Banjo' }));
    expect(screen.getByRole('button', { name: 'Move Banjo up' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Move Banjo down' }));
    expect(onMovePart).toHaveBeenLastCalledWith(0, 'down');
    fireEvent.change(screen.getByLabelText('Part name'), { target: { value: 'Lead' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onPartChange).toHaveBeenCalledWith(0, { name: 'Lead' });
    expect(screen.getByRole('form', { name: 'Banjo details' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form', { name: 'Banjo details' })).toBeNull();
  });

  it('disables moving the last listed part down', () => {
    render(<PartsPanel {...panel({ shown: [0, 1, 2], onPartChange: vi.fn(() => true), onMovePart: vi.fn(), order: [0, 1, 2] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Drums' }));
    expect(screen.getByRole('button', { name: 'Move Drums down' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Move Drums up' }).hasAttribute('disabled')).toBe(false);
  });

  it('explains that a drum part keeps the drum kit, and closes details that change nothing', () => {
    const onPartChange = vi.fn(() => true);
    render(<PartsPanel {...panel({ shown: [0, 1, 2], onPartChange, order: [0, 1, 2] })} note="Mixed meter." />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Drums' }));
    expect(screen.getByText('Drum parts play the drum kit.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onPartChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('form', { name: 'Drums details' })).toBeNull();
    expect(screen.getByText('Mixed meter.')).toBeTruthy();
  });

  it('shows the sound family groups in the sound menu', () => {
    render(<PartsPanel {...panel({ shown: [0, 1, 2], onPartChange: vi.fn(() => true) })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Banjo' }));
    const sound = screen.getByLabelText<HTMLSelectElement>('Part sound');
    expect(sound.querySelector('optgroup[label="Common in a band"]')).toBeTruthy();
    expect(sound.querySelectorAll('optgroup').length).toBeGreaterThan(2);
  });
});

describe('collapsed parts column', () => {
  afterEach(() => { localStorage.removeItem('playtab.partsCollapsed'); });

  it('remembers a folded column, marks the edited and muted part, and expands on request', () => {
    localStorage.setItem('playtab.partsCollapsed', 'true');
    const props = { names: ['Banjo', 'Guitar'], tracks: [{ name: 'Banjo' }, { name: 'Guitar' }] as never, shown: [0], onShowChange: vi.fn(),
      mix: [{ mute: true, solo: false, volume: 1 }, { mute: false, solo: false, volume: 1 }], onMixChange: vi.fn(), editing: true };
    const { container } = render(<PartsPanel {...props} collapsible />);
    const rows = container.querySelectorAll('.parts-panel-collapsed .part-row');
    expect(rows[0].className).toContain('part-row-edited');
    expect(rows[0].className).toContain('part-row-muted');
    expect(rows[1].getAttribute('title')).toBe('Guitar');
    fireEvent.click(screen.getByRole('button', { name: 'Expand parts' }));
    expect(localStorage.getItem('playtab.partsCollapsed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse parts' }));
    expect(localStorage.getItem('playtab.partsCollapsed')).toBe('true');
  });

  it('shows the note under the part actions', () => {
    render(<PartsPanel names={['Banjo']} tracks={[{}] as never} shown={[0]} onShowChange={vi.fn()} mix={[{ mute: false, solo: false, volume: 1 }]}
      onMixChange={vi.fn()} editing={false} note="Tuned to open G." />);
    expect(screen.getByText('Tuned to open G.')).toBeTruthy();
  });
});

describe('General MIDI icon table', () => {
  it('refuses to load when a General MIDI sound has no icon', async () => {
    vi.resetModules();
    vi.doMock('../../app/frontend/music/general-midi', async importOriginal => ({
      ...await importOriginal<typeof import('../../app/frontend/music/general-midi')>(),
      GENERAL_MIDI_SOUNDS: ['Only one sound'],
    }));
    await expect(import('../../app/frontend/PartsPanel')).rejects.toThrow('Each General MIDI program needs an instrument icon.');
    vi.doUnmock('../../app/frontend/music/general-midi');
    vi.resetModules();
  });
});
