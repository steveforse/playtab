// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContextualToolbox, TOOLBOX_TOOLTIP_DELAY_MS, toolboxInstrumentKind, type ToolboxInstrumentCapability } from '../../app/frontend/editor/ContextualToolbox';
import { NOTATION_GROUPS, SPELLING_NAMES } from '../../app/frontend/editor/notationEntries';
import { DURATION_COMMANDS } from '../../app/frontend/editor/sidebar/RhythmTools';
import type { EditorCommands } from '../../app/frontend/editor/commands';

afterEach(() => { cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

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
  const spelling = id.startsWith('spell-') ? SPELLING_NAMES[id.slice('spell-'.length) as keyof typeof SPELLING_NAMES] : undefined;
  return [id, { label: commandLabels[id] ?? spelling ?? (id === staccatoId ? 'Staccato' : glyph?.label ?? id.replaceAll('-', ' ')), ariaLabel: glyph?.ariaLabel, title: glyph?.title, hidden: hidden.includes(id), disabled: disabled.includes(id), pressed: id === staccatoId, run: vi.fn() }];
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
    expect(screen.queryByRole('group', { name: 'Pitch spelling' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sharp (♯)' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fret is correct' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit fret…' })).toBeNull();
  });

  it('puts both hand pickers under String techniques and labels the lowercase picking system PIMA', () => {
    const onHand = vi.fn();
    render(<ContextualToolbox surface="tab" commands={commands()} instrument={cap()}
      techniques={{ picking: 'M', fretting: '2', bend: 'none' }} onHand={onHand} />);
    const group = screen.getByText('String techniques').parentElement as HTMLDetailsElement;
    expect(group.open).toBe(true);
    const handSummary = within(group).getByText('Hand fingering');
    const handDetails = handSummary.closest('details');
    expect(handDetails?.open).toBe(true);
    const timrp = within(group).getByRole('group', { name: 'Picking hand TIMRP' });
    const pima = within(group).getByRole('group', { name: 'Picking hand PIMA' });
    // The system names are visual labels, not headings (they sit under a summary, and an h4 broke heading order).
    expect(within(group).getByText('TIMRP').className).toBe('contextual-toolbox-hand-label');
    expect(within(group).getByText('PIMA').className).toBe('contextual-toolbox-hand-label');
    expect(within(group).queryByRole('heading', { name: 'TIMRP' })).toBeNull();
    expect(within(timrp).getByRole('button', { name: 'Picking hand: M — middle finger' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByRole('button', { name: 'Fretting hand: 2' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).queryByRole('button', { name: 'Fretting hand: None' })).toBeNull();
    expect(within(timrp).getAllByRole('button').map(button => button.querySelector('.contextual-toolbox-glyph-content')?.textContent)).toEqual(['T', 'I', 'M', 'R', 'P']);
    expect(within(pima).getAllByRole('button').map(button => button.querySelector('.contextual-toolbox-glyph-content')?.textContent)).toEqual(['p', 'i', 'm', 'a', 'c', 'e']);
    expect(within(timrp).getByRole('button', { name: 'Picking hand: P — pinky' }).getAttribute('data-tooltip')).toBe('Pinky');
    expect(within(pima).getByRole('button', { name: 'Picking hand: p — thumb' }).getAttribute('data-tooltip')).toBe('Thumb');
    expect(within(pima).getByRole('button', { name: 'Picking hand: e — pinky' }).getAttribute('data-tooltip')).toBe('Pinky');
    fireEvent.click(within(timrp).getByRole('button', { name: 'Picking hand: M — middle finger' }));
    expect(onHand).toHaveBeenCalledWith('picking', 'none');
    fireEvent.click(within(pima).getByRole('button', { name: 'Picking hand: p — thumb' }));
    expect(onHand).toHaveBeenCalledWith('picking', 'p');
    fireEvent.click(within(timrp).getByRole('button', { name: 'Picking hand: P — pinky' }));
    expect(onHand).toHaveBeenLastCalledWith('picking', 'P');
    fireEvent.click(within(pima).getByRole('button', { name: 'Picking hand: c — pinky' }));
    expect(onHand).toHaveBeenLastCalledWith('picking', 'c');
    fireEvent.click(within(pima).getByRole('button', { name: 'Picking hand: e — pinky' }));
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
    // The customise button is the header's, not a tool, so it carries no glyph or tooltip.
    const buttons = Array.from(aside.querySelectorAll<HTMLButtonElement>('button')).filter(button => !button.classList.contains('contextual-toolbox-customise'));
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

describe('ContextualToolbox customisation', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
  });

  const summaries = () => Array.from(document.querySelectorAll('.contextual-toolbox-group > summary')).map(item => item.textContent);
  const openCustomise = () => fireEvent.click(screen.getByRole('button', { name: 'Customise toolbox' }));
  const dialog = () => document.querySelector('dialog.toolbox-customise') as HTMLDialogElement;
  /** The group labels the dialog lists, in its order. */
  const listed = () => Array.from(dialog().querySelectorAll('li label')).map(item => item.textContent!.replace(/^ ?Show /, ''));
  const stored = () => JSON.parse(window.localStorage.getItem('playtab:toolbox') ?? 'null');

  it('hides a group and shows it again, and a hidden group is still found by search', () => {
    render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    expect(screen.getByRole('group', { name: 'Rhythm' })).toBeTruthy();
    openCustomise();
    expect(dialog().open).toBe(true);
    expect(screen.getByRole('heading', { name: 'Music Notation tools' })).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show Rhythm' }));
    expect(screen.queryByRole('group', { name: 'Rhythm' })).toBeNull();
    expect(stored()).toEqual({ notation: { hidden: ['Rhythm'] } });

    const search = screen.getByRole('searchbox', { name: 'Find a notation tool' });
    fireEvent.change(search, { target: { value: 'triplet' } });
    expect(screen.getByRole('group', { name: 'Rhythm' })).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.queryByRole('group', { name: 'Rhythm' })).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show Rhythm' }));
    expect(screen.getByRole('group', { name: 'Rhythm' })).toBeTruthy();
    expect(stored()).toEqual({ notation: { hidden: [] } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(dialog().open).toBe(false);
  });

  it('moves a group up or down, disables the ends, and reset puts the default order back', () => {
    render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    const before = summaries();
    const defaultOrder = before.filter(label => label !== 'Favourites');
    openCustomise();
    const [first, second] = listed();
    const last = listed().at(-1)!;
    expect((screen.getByRole('button', { name: `Move ${first} up` }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: `Move ${last} down` }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: `Move ${second} up` }));
    expect(listed().slice(0, 2)).toEqual([second, first]);
    expect(summaries()).toEqual(listed().filter(label => defaultOrder.includes(label)));
    expect(stored()).toEqual({ notation: { order: listed() } });

    fireEvent.click(screen.getByRole('button', { name: `Move ${second} down` }));
    expect(listed().slice(0, 2)).toEqual([first, second]);

    fireEvent.click(screen.getByRole('button', { name: `Move ${last} up` }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }));
    expect(stored()).toEqual({});
    expect(listed().slice(0, 2)).toEqual([first, second]);
    expect(summaries()).toEqual(defaultOrder);
    expect(dialog().open).toBe(true);
  });

  it('closes on Escape, and lists the tab surface under its own heading', () => {
    const { rerender } = render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    openCustomise();
    fireEvent(dialog(), new Event('cancel', { cancelable: true }));
    expect(dialog().open).toBe(false);

    rerender(<ContextualToolbox surface="tab" commands={commands()} instrument={cap()} />);
    openCustomise();
    expect(screen.getByRole('heading', { name: 'Tablature tools' })).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show Dynamics' }));
    expect(stored()).toEqual({ tab: { hidden: ['Dynamics'] } });
  });

  it('resets only the surface it is shown for', () => {
    window.localStorage.setItem('playtab:toolbox', JSON.stringify({ notation: { hidden: ['Text'] }, tab: { hidden: ['Dynamics'] } }));
    const { rerender } = render(<ContextualToolbox surface="tab" commands={commands()} instrument={cap()} />);
    expect(screen.queryByRole('group', { name: 'Dynamics' })).toBeNull();
    openCustomise();
    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }));
    expect(stored()).toEqual({ notation: { hidden: ['Text'] } });
    expect(screen.getByRole('group', { name: 'Dynamics' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    rerender(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    expect(screen.queryByRole('group', { name: 'Text' })).toBeNull();
  });

  it('applies a stored order, and leaves out groups that the app no longer has', () => {
    window.localStorage.setItem('playtab:toolbox', JSON.stringify({ notation: { order: ['Text', 'Rhythm', 'Gone'] } }));
    render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    expect(summaries().indexOf('Text')).toBeLessThan(summaries().indexOf('Rhythm'));
    openCustomise();
    expect(listed()).not.toContain('Gone');
  });

  it('adds a tool to Favourites from its context menu, and removes it again', () => {
    render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    expect(screen.queryByRole('group', { name: 'Favourites' })).toBeNull();
    fireEvent.contextMenu(screen.getByRole('button', { name: /staccato/i }), { clientX: 30, clientY: 40 });
    const menu = screen.getByRole('menu', { name: 'Tool actions' });
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Add to Favourites' }));
    expect(screen.queryByRole('menu', { name: 'Tool actions' })).toBeNull();
    expect(stored()).toEqual({ notation: { favourites: ['mark-staccato'] } });

    const favourites = screen.getByRole('group', { name: 'Favourites' });
    expect(summaries()[0]).toBe('Favourites');
    expect((favourites.closest('details') as HTMLDetailsElement).open).toBe(true);
    expect(within(favourites).getByRole('button', { name: /staccato/i })).toBeTruthy();

    // The keyboard's menu key gives no pointer position, so the menu opens beside the tool.
    fireEvent.contextMenu(within(favourites).getByRole('button', { name: /staccato/i }), { clientX: 0, clientY: 0 });
    const removal = screen.getByRole('menu', { name: 'Tool actions' });
    fireEvent.click(within(removal).getByRole('menuitem', { name: 'Remove from Favourites' }));
    expect(screen.queryByRole('group', { name: 'Favourites' })).toBeNull();
    expect(stored()).toEqual({ notation: { favourites: [] } });
  });

  it('closes the tool menu with Escape and returns focus to the tool', () => {
    render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    const staccato = screen.getByRole('button', { name: /staccato/i });
    fireEvent.contextMenu(staccato, { clientX: 1, clientY: 2 });
    const menu = screen.getByRole('menu', { name: 'Tool actions' });
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: 'Tool actions' })).toBeNull();
    expect(document.activeElement).toBe(staccato);
  });

  it('does not reopen a tool menu whose tool has left the toolbox', () => {
    const { rerender } = render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    fireEvent.contextMenu(screen.getByRole('button', { name: /staccato/i }), { clientX: 1, clientY: 2 });
    rerender(<ContextualToolbox surface="tab" commands={commands()} instrument={cap()} />);
    fireEvent.keyDown(screen.getByRole('menu', { name: 'Tool actions' }), { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: 'Tool actions' })).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('shows only favourites the app still has, and no group when none is left', () => {
    window.localStorage.setItem('playtab:toolbox', JSON.stringify({ notation: { favourites: ['gone', 'tie'] } }));
    const first = render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    expect(within(screen.getByRole('group', { name: 'Favourites' })).getAllByRole('button').map(button => button.getAttribute('data-tooltip'))).toEqual(['tie']);
    first.unmount();

    window.localStorage.setItem('playtab:toolbox', JSON.stringify({ notation: { favourites: ['gone'] } }));
    render(<ContextualToolbox surface="notation" commands={commands()} instrument={cap()} />);
    expect(screen.queryByRole('group', { name: 'Favourites' })).toBeNull();
  });

  it('gives a favourite with no icon or glyph the generic mark, so it stays identifiable', () => {
    const custom = { ...commands(), 'custom-tool': { label: 'Custom tool', run: vi.fn() } } as EditorCommands;
    window.localStorage.setItem('playtab:toolbox', JSON.stringify({ notation: { favourites: ['custom-tool'] } }));
    render(<ContextualToolbox surface="notation" commands={custom} instrument={cap()} />);
    const button = within(screen.getByRole('group', { name: 'Favourites' })).getByRole('button', { name: 'Custom tool' });
    expect(button.getAttribute('data-glyph-kind')).toBe('icon');
    expect(button.querySelector('svg')).toBeTruthy();
  });

  it('keeps a tool context menu from reaching the score menu around the toolbox', () => {
    const onScoreMenu = vi.fn();
    render(<div onContextMenu={onScoreMenu}><ContextualToolbox surface="notation" commands={commands()} instrument={cap()} /></div>);
    fireEvent.contextMenu(screen.getByRole('button', { name: /staccato/i }), { clientX: 1, clientY: 2 });
    fireEvent.contextMenu(screen.getByRole('searchbox', { name: 'Find a notation tool' }));
    expect(onScoreMenu).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('menu', { name: 'Tool actions' }), { key: 'Escape' });
  });
});
