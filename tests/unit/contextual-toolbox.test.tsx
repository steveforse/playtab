// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextualToolbox, TOOLBOX_TOOLTIP_DELAY_MS, toolboxInstrumentKind, type ToolboxInstrumentCapability } from '../../app/frontend/editor/ContextualToolbox';
import { NOTATION_GROUPS } from '../../app/frontend/editor/notationEntries';
import { DURATION_COMMANDS } from '../../app/frontend/editor/sidebar/RhythmTools';
import type { EditorCommands } from '../../app/frontend/editor/commands';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const ids = [...new Set([...NOTATION_GROUPS.flatMap(group => group.commands.map(item => item.id)), ...DURATION_COMMANDS,
  'dotted', 'triplet', 'tuplet-2', 'tuplet-4', 'tuplet-5', 'tuplet-6', 'tuplet-7', 'tuplet-9', 'remove-triplet',
  'make-rest', 'tie', 'grace', 'remove-grace', 'chord', 'lyric', 'section', 'words', 'lyrics-chords',
  'edit-fret', 'confirm-fret', 'fret-lower', 'fret-higher', 'apply-fret', 'hammer-on', 'pull-off', 'slide', 'bend'])];
const staccatoId = 'mark-staccato';
const bassClefId = 'clef-F4';
const commandLabels: Record<string, string> = {
  'mark-snap-pizzicato': 'Snap pizzicato', 'mark-open': 'Open (o)', 'mark-stopped': 'Stopped (+)',
  'dynamic-f': 'Forte (f)',
  triplet: 'Triplet', 'make-rest': 'Replace chord with rest',
};
const commands = (hidden: string[] = [], disabled: string[] = []): EditorCommands => Object.fromEntries(ids.map(id => {
  const glyph = NOTATION_GROUPS.flatMap(group => group.commands).find(item => item.id === id);
  return [id, { label: commandLabels[id] ?? (id === staccatoId ? 'Staccato' : glyph?.label ?? id.replaceAll('-', ' ')), ariaLabel: glyph?.ariaLabel, title: glyph?.title, hidden: hidden.includes(id), disabled: disabled.includes(id), pressed: id === staccatoId, run: vi.fn() }];
})) as EditorCommands;
const cap = (kind: ToolboxInstrumentCapability['kind'] = 'other', hasTabStaff = true): ToolboxInstrumentCapability => ({ kind, hasTabStaff });

describe('ContextualToolbox', () => {
  it('classifies instruments from the sound program before a user-editable name', () => {
    expect(toolboxInstrumentKind(105, 'Piano', true)).toBe('percussion');
    expect(toolboxInstrumentKind(0, 'Banjo', false)).toBe('piano');
    expect(toolboxInstrumentKind(7, 'Banjo', false)).toBe('piano');
    expect(toolboxInstrumentKind(40, 'Banjo', false)).toBe('bowed-string');
    expect(toolboxInstrumentKind(43, 'Banjo', false)).toBe('bowed-string');
    expect(toolboxInstrumentKind(8, 'Piano', false)).toBe('other');
    expect(toolboxInstrumentKind(39, 'Fiddle', false)).toBe('other');
    expect(toolboxInstrumentKind(44, 'Fiddle', false)).toBe('other');
    expect(toolboxInstrumentKind(-1, 'Piano', false)).toBe('other');
    expect(toolboxInstrumentKind(undefined, 'Keyboard', false)).toBe('piano');
    expect(toolboxInstrumentKind(undefined, 'Violin', false)).toBe('bowed-string');
    expect(toolboxInstrumentKind(undefined, 'Banjo', false)).toBe('other');
  });

  it('filters notation groups by instrument and searches, including an empty result', () => {
    const { rerender } = render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap('piano')} />);
    expect(screen.getByRole('heading', { name: 'TOOLBOX — Music Notation' })).toBeTruthy();
    expect(screen.getByText('Pedal')).toBeTruthy();
    expect(screen.queryByText('Bowing')).toBeNull();
    expect(screen.queryByText('Sticking')).toBeNull();
    expect(screen.queryByText('Drum')).toBeNull();
    rerender(<ContextualToolbox surface="notation" commands={commands()} instrument={cap('bowed-string')} />);
    expect(screen.getByText('Bowing')).toBeTruthy();
    expect(screen.queryByText('Pedal')).toBeNull();
    rerender(<ContextualToolbox surface="notation" commands={commands()} instrument={cap('percussion')} />);
    expect(screen.getByText('Sticking')).toBeTruthy();
    expect(screen.queryByText('Bowing')).toBeNull();
    expect(screen.getByText('Drum')).toBeTruthy();

    const search = screen.getByRole('searchbox', { name: 'Find a notation tool' });
    fireEvent.change(search, { target: { value: 'impossible query' } });
    expect(screen.getByText('No tools match “impossible query”.')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'staccato' } });
    expect(screen.getByRole('button', { name: /staccato/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tie' })).toBeNull();
    const articulation = screen.getByText('Articulation');
    fireEvent.click(articulation);
    const articulationGroup = articulation.parentElement as HTMLDetailsElement;
    fireEvent(articulationGroup, new Event('toggle'));
  });

  it('uses compact notation names, semantic articulation sections and string-technique placement', () => {
    const { rerender } = render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    expect(screen.getByRole('heading', { name: 'TOOLBOX — Music Notation' })).toBeTruthy();
    expect(screen.queryByText('Tools for the active staff')).toBeNull();
    expect(screen.queryByText('Fret entry')).toBeNull();
    fireEvent.click(screen.getByText('Articulation'));
    fireEvent.click(screen.getByText('String techniques'));
    expect(screen.getByRole('group', { name: 'Articulation: Note length' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Articulation: Emphasis' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Articulation: Jazz inflections' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'String techniques' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Snap pizzicato' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open (o)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stopped (+)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Replace chord with rest' })).toBeTruthy();
    expect(screen.getByText('Pitch spelling')).toBeTruthy();

    rerender(<ContextualToolbox surface="tab" commands={commands()} instrument={cap()} />);
    expect(screen.getByRole('heading', { name: 'TOOLBOX — Tablature' })).toBeTruthy();
    expect(screen.queryByText('Type a fret number to enter')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Snap pizzicato' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open (o)' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stopped (+)' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Note entry' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Replace chord with rest' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Dynamics' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Forte (f)' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Hairpin' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Fret is correct' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit fret…' })).toBeNull();
  });

  it('puts both hand pickers under String techniques and keeps TIMRP and PIMACE tokens distinct', () => {
    const onHand = vi.fn();
    render(<ContextualToolbox surface="tab" commands={commands()} instrument={cap()}
      techniques={{ picking: 'M', fretting: '2', bend: 'none' }} onHand={onHand} />);
    const group = screen.getByText('String techniques').parentElement as HTMLDetailsElement;
    expect(group.open).toBe(true);
    const handSummary = within(group).getByText('Hand fingering');
    const handDetails = handSummary.closest('details');
    expect(handDetails?.open).toBe(true);
    const timrp = within(group).getByRole('group', { name: 'Picking hand TIMRP' });
    const pimace = within(group).getByRole('group', { name: 'Picking hand PIMACE' });
    // The system names are visual labels, not headings (they sit under a summary, and an h4 broke heading order).
    expect(within(group).getByText('TIMRP').className).toBe('contextual-toolbox-hand-label');
    expect(within(group).getByText('PIMACE').className).toBe('contextual-toolbox-hand-label');
    expect(within(group).queryByRole('heading', { name: 'TIMRP' })).toBeNull();
    expect(within(timrp).getByRole('button', { name: 'Picking hand: M — middle finger' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByRole('button', { name: 'Fretting hand: 2' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).queryByRole('button', { name: 'Fretting hand: None' })).toBeNull();
    expect(within(timrp).getAllByRole('button').map(button => button.querySelector('.contextual-toolbox-glyph-content')?.textContent)).toEqual(['T', 'I', 'M', 'R', 'P']);
    expect(within(pimace).getAllByRole('button').map(button => button.querySelector('.contextual-toolbox-glyph-content')?.textContent)).toEqual(['p', 'i', 'm', 'a', 'c', 'e']);
    expect(within(timrp).getByRole('button', { name: 'Picking hand: P — pinky' }).getAttribute('data-tooltip')).toBe('Pinky');
    expect(within(pimace).getByRole('button', { name: 'Picking hand: p — thumb' }).getAttribute('data-tooltip')).toBe('Thumb');
    expect(within(pimace).getByRole('button', { name: 'Picking hand: e — pinky' }).getAttribute('data-tooltip')).toBe('Pinky');
    fireEvent.click(within(timrp).getByRole('button', { name: 'Picking hand: M — middle finger' }));
    expect(onHand).toHaveBeenCalledWith('picking', 'none');
    fireEvent.click(within(pimace).getByRole('button', { name: 'Picking hand: p — thumb' }));
    expect(onHand).toHaveBeenCalledWith('picking', 'p');
    fireEvent.click(within(timrp).getByRole('button', { name: 'Picking hand: P — pinky' }));
    expect(onHand).toHaveBeenLastCalledWith('picking', 'P');
    fireEvent.click(within(pimace).getByRole('button', { name: 'Picking hand: c — pinky' }));
    expect(onHand).toHaveBeenLastCalledWith('picking', 'c');
    fireEvent.click(within(pimace).getByRole('button', { name: 'Picking hand: e — pinky' }));
    expect(onHand).toHaveBeenLastCalledWith('picking', 'e');
    fireEvent.click(handSummary);
    expect(handDetails?.open).toBe(false);
    fireEvent.click(handSummary);
    expect(handDetails?.open).toBe(true);
  });

  it('keeps voice and note string movement out of the toolbox', () => {
    const { rerender } = render(<ContextualToolbox surface="tab" commands={commands()} instrument={cap()} />);
    expect(screen.queryByLabelText('Voice')).toBeNull();
    expect(screen.queryByText('Move note')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Move note to string' })).toBeNull();
    rerender(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    expect(screen.queryByLabelText('Voice')).toBeNull();
    expect(screen.queryByText('Move note')).toBeNull();
  });

  it('gives every tool a glyph and a delayed custom tooltip without a native title', () => {
    vi.useFakeTimers();
    render(<ContextualToolbox surface="notation" commands={commands([], [staccatoId])} instrument={cap()} />);
    const aside = screen.getByRole('complementary', { name: 'Editing tools' });
    fireEvent.click(screen.getByText('Articulation'));
    const buttons = Array.from(aside.querySelectorAll<HTMLButtonElement>('button'));
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button.getAttribute('title')).toBeNull();
      expect(button.getAttribute('data-tooltip')).toBeTruthy();
      expect(button.querySelector('.contextual-toolbox-glyph-content')).toBeTruthy();
    }
    const rhythm = screen.getByRole('group', { name: 'Rhythm' });
    const triplet = within(rhythm).getByRole('button', { name: 'Triplet' });
    for (const button of within(rhythm).getAllByRole('button')) {
      expect(Array.from(button.childNodes).filter(node => node.nodeType === Node.TEXT_NODE)).toHaveLength(0);
    }
    expect(triplet.getAttribute('data-glyph-kind')).toBe('icon');
    const staccato = screen.getByRole('button', { name: 'Staccato' });
    expect(staccato.getAttribute('data-tooltip')).toMatch(/staccato/i);
    fireEvent.mouseEnter(staccato.parentElement!);
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => { vi.advanceTimersByTime(TOOLBOX_TOOLTIP_DELAY_MS); });
    expect(screen.getByRole('tooltip').textContent).toMatch(/staccato/i);
    fireEvent.mouseLeave(staccato.parentElement!);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('renders glyph state and hides unavailable tab controls for parts without tablature', () => {
    const table = commands([...(bassClefId ? [bassClefId] : [])], [staccatoId]);
    const first = render(<ContextualToolbox surface="notation" commands={table} instrument={cap()} />);
    const staccato = screen.getByRole('button', { name: /staccato/i }) as HTMLButtonElement;
    expect(staccato.disabled).toBe(true);
    expect(staccato.getAttribute('data-tooltip')).toMatch(/staccato/i);
    expect(staccato.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Bass clef' })).toBeNull();
    first.unmount();

    const { rerender } = render(<ContextualToolbox surface="tab" commands={commands()} instrument={cap('other', false)} />);
    expect(screen.getByRole('note').textContent).toContain('no tablature staff');
    expect(screen.queryByRole('group', { name: 'String techniques' })).toBeNull();
    rerender(<ContextualToolbox surface="tab" commands={commands()} instrument={cap('other', true)} />);
    expect(screen.getByRole('group', { name: 'String techniques' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /hammer on/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /staccato/i })).toBeNull();
  });

  it('moves focus through enabled buttons and remembers group disclosure state', () => {
    render(<ContextualToolbox surface="notation" commands={commands([], ['tie'])} instrument={cap()} />);
    const aside = screen.getByRole('complementary', { name: 'Editing tools' });
    const buttons = Array.from(aside.querySelectorAll<HTMLButtonElement>('details[open] button:not(:disabled)'));
    buttons[0].focus();
    fireEvent.keyDown(aside, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(buttons[1]);
    fireEvent.keyDown(aside, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.keyDown(aside, { key: 'End' });
    expect(document.activeElement).toBe(buttons.at(-1));
    fireEvent.keyDown(aside, { key: 'Home' });
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.keyDown(aside, { key: 'a' });
    expect(document.activeElement).toBe(buttons[0]);
    screen.getByRole('searchbox', { name: 'Find a notation tool' }).focus();
    fireEvent.keyDown(aside, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Find a notation tool' }));
    fireEvent.keyDown(aside, { key: 'ArrowDown' });
    const summary = screen.getByText('Note entry');
    fireEvent.click(summary);
    expect((summary.parentElement as HTMLDetailsElement).open).toBe(false);
    const noteEntry = summary.parentElement as HTMLDetailsElement;
    fireEvent(noteEntry, new Event('toggle'));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a notation tool' }), { target: { value: 'rest' } });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a notation tool' }), { target: { value: '' } });
    expect(noteEntry.open).toBe(false);
  });

  it('shows a tooltip after the delay, replaces a pending one, and hides it on leave', () => {
    vi.useFakeTimers();
    render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    const slot = document.querySelector('.contextual-toolbox-button-slot') as HTMLElement;
    fireEvent.mouseEnter(slot);
    fireEvent.mouseEnter(slot);
    act(() => { vi.advanceTimersByTime(TOOLBOX_TOOLTIP_DELAY_MS); });
    expect(screen.getByRole('tooltip').className).toContain('contextual-toolbox-tooltip');
    fireEvent.mouseLeave(slot);
    expect(screen.queryByRole('tooltip')).toBeNull();
    // Leaving a button that was never entered has nothing pending to clear.
    fireEvent.mouseLeave(document.querySelectorAll<HTMLElement>('.contextual-toolbox-button-slot')[1]);
  });

  it('drops a pending tooltip when its toolbox unmounts', () => {
    vi.useFakeTimers();
    const { unmount } = render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    fireEvent.mouseEnter(document.querySelector('.contextual-toolbox-button-slot') as HTMLElement);
    unmount();
    expect(() => act(() => { vi.advanceTimersByTime(TOOLBOX_TOOLTIP_DELAY_MS); })).not.toThrow();
  });

  it('says why no hand is chosen, and lets an open hand group change the hand', () => {
    const onHand = vi.fn();
    const { container, rerender } = render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} techniques={null} onHand={onHand} />);
    expect(screen.getAllByText('Select a note first.').length).toBeGreaterThan(0);
    const details = container.querySelector('details.contextual-toolbox-hand-tools') as HTMLDetailsElement;
    fireEvent(details, new Event('toggle'));
    rerender(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} techniques={{ picking: null, pickingReason: 'Picking is kept as written.', fretting: '2', bend: null }} onHand={onHand} />);
    // Each picking system shows the reason.
    expect(screen.getAllByText('Picking is kept as written.').length).toBe(2);
    expect(screen.queryByText('Select a note first.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Fretting hand: 2' }).getAttribute('aria-pressed')).toBe('true');
    rerender(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} techniques={{ picking: 'i', fretting: null, frettingReason: 'Fretting is kept as written.', bend: null }} onHand={onHand} />);
    expect(screen.getAllByText('Fretting is kept as written.').length).toBe(1);
  });

  it('keeps the hand group open while a search is running and finds it by hand terms', () => {
    const onHand = vi.fn();
    const { container } = render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} techniques={{ picking: 'M', fretting: '2', bend: null }} onHand={onHand} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a notation tool' }), { target: { value: 'fingering' } });
    expect(screen.getByText('Hand fingering')).toBeTruthy();
    const details = container.querySelector('details.contextual-toolbox-hand-tools') as HTMLDetailsElement;
    expect(details.open).toBe(true);
    fireEvent(details, new Event('toggle'));
    expect(details.open).toBe(true);
  });

  it('leaves out a palette command that the editor does not provide', () => {
    const withoutTie = { ...commands(), tie: undefined } as unknown as EditorCommands;
    render(<ContextualToolbox surface="notation" commands={withoutTie} instrument={cap()} />);
    expect(screen.queryByText('Connections')).toBeNull();
  });
});
