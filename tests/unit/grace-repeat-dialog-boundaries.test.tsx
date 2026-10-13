// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraceDialog, type GraceDialogTarget } from '../../app/frontend/editor/dialogs/GraceDialog';
import { RepeatDialog } from '../../app/frontend/editor/dialogs/RepeatDialog';
import { DeleteMeasureDialog, DuplicateMeasureDialog, RepeatRemovalDialog } from '../../app/frontend/editor/dialogs/ConfirmMeasureDialogs';
import type { GraceBeatSpec } from '../../app/frontend/music/musicxml-editor';
import type { MusicXmlPreview } from '../../app/frontend/music/musicxml';

const editor = vi.hoisted(() => ({ grace: vi.fn(), repeat: vi.fn(), regions: vi.fn(), endings: vi.fn(), inspectEndings: vi.fn() }));
vi.mock('../../app/frontend/music/musicxml-editor', () => ({ applyMusicXmlGraceGroup: editor.grace, addMusicXmlRepeat: editor.repeat,
  inspectMusicXmlRepeats: editor.regions, addMusicXmlEndings: editor.endings, inspectMusicXmlRepeatEndings: editor.inspectEndings }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
});
beforeEach(() => {
  editor.grace.mockReset().mockReturnValue('grace-candidate'); editor.repeat.mockReset().mockReturnValue('repeat-candidate');
  editor.regions.mockReset().mockReturnValue([]); editor.endings.mockReset().mockReturnValue('endings-candidate');
  editor.inspectEndings.mockReset().mockReturnValue(null);
});
afterEach(cleanup);
const base = { source: 'original', score: { masterBars: Array.from({ length: 8 }, () => ({})) } } as MusicXmlPreview;
const side = (initialBeats: GraceBeatSpec[] = []) => ({ existing: false, first: 0, readOnly: [], connections: [], initialBeats });
const graceTarget = (): GraceDialogTarget => ({ base, selection: { measure: 1, voice: 1 }, destination: 1, placement: 'before', sides: {
  before: side([{ denominator: null, notes: [{ string: 1, fret: 0, transition: 'none' }, { string: 2, fret: 2, transition: 'none' }] },
    { denominator: 16, notes: [{ string: 3, fret: 4, transition: 'none' }] }]), after: side(),
} });

const cancel = (container: HTMLElement) => { const event = new Event('cancel', { cancelable: true }); container.querySelector('dialog')!.dispatchEvent(event); return event; };

describe('grace editor boundaries', () => {
  it('has no editable draft or apply action before a target is selected', () => {
    render(<GraceDialog target={null} onApply={vi.fn()} onRemove={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/Destination: measure.*beat 1/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Apply grace group', hidden: true })).toBeNull();
    expect(screen.queryByLabelText('Grace position')).toBeNull();
  });

  it('edits one member of a multi-beat grace group without changing the others', () => {
    const apply = vi.fn(() => null); const close = vi.fn();
    const { container } = render(<GraceDialog target={graceTarget()} onApply={apply} onRemove={() => null} onClose={close} strings={3} />);
    fireEvent.change(screen.getByLabelText('Grace note 1 display duration'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Grace note 1 display duration'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Grace note 1 string 1'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Grace note 1 fret 1'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Grace note 1 transition 1'), { target: { value: 'slide' } });
    fireEvent.change(screen.getByLabelText('Grace note 1 from earlier note 1'), { target: { value: 'hammer-on' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply grace group' }));
    expect(apply).toHaveBeenCalledWith('grace-candidate', [
      { denominator: null, notes: [{ string: 3, fret: 5, transition: 'slide', from: 'hammer-on' }, { string: 2, fret: 2, transition: 'none' }] },
      { denominator: 16, notes: [{ string: 3, fret: 4, transition: 'none' }] },
    ], 'before');
    fireEvent.click(screen.getByRole('button', { name: 'Remove grace note 1 string 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add string to grace note 1' }));
    expect((screen.getByLabelText('Grace note 1 string 2') as HTMLSelectElement).value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Remove grace note 2', exact: true }));
    expect(screen.queryByLabelText('Grace note 2 display duration')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add grace note' }));
    expect((screen.getByLabelText('Grace note 2 string 1') as HTMLSelectElement).value).toBe('3');
    expect(cancel(container).defaultPrevented).toBe(true); expect(close).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(close).toHaveBeenCalledTimes(2);
  });

  it('starts an empty after-grace on string one and keeps after placement when closed', () => {
    const target = graceTarget(); target.placement = 'after';
    const { rerender } = render(<GraceDialog target={target} onApply={() => 'The score changed.'} onRemove={() => null} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add grace note' }));
    expect((screen.getByLabelText('Grace note 1 string 1') as HTMLSelectElement).value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Apply grace group' }));
    expect(screen.getByRole('alert').textContent).toBe('The score changed.');
    fireEvent.change(screen.getByLabelText('Grace position'), { target: { value: 'before' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(screen.getByLabelText('Grace position'), { target: { value: 'after' } });
    rerender(<GraceDialog target={null} onApply={() => null} onRemove={() => null} onClose={vi.fn()} />);
    expect(screen.getByText(/After: measure.*beat 1/)).toBeTruthy();
  });

  it('preserves unavailable and read-only groups, reports remove errors and blocks invalid previews', () => {
    const target = graceTarget(); target.sides.before = { ...side(), existing: true, readOnly: ['Imported rhythm'], connections: [] };
    const remove = vi.fn(() => 'Cannot remove this group.');
    const { rerender } = render(<GraceDialog target={target} onApply={vi.fn()} onRemove={remove} onClose={vi.fn()} />);
    expect(screen.getByText('Cancel keeps it unchanged. Remove grace group deletes the whole group.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove grace group' }));
    expect(remove).toHaveBeenCalledWith('before'); expect(screen.getByRole('alert').textContent).toBe('Cannot remove this group.');
    const connected = { ...target, sides: { ...target.sides, before: { ...side(), existing: true, readOnly: ['Imported rhythm'], connections: ['slide'] } } };
    rerender(<GraceDialog target={connected} onApply={vi.fn()} onRemove={() => null} onClose={vi.fn()} />);
    expect(screen.getByText(/disconnects its slide/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove grace group' }));
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(<GraceDialog target={{ ...target, sides: { ...target.sides, before: { unavailable: 'No destination' } } }} onApply={vi.fn()} onRemove={remove} onClose={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toBe('No destination');
    editor.grace.mockImplementation(() => { throw new Error('Unsupported grace rhythm'); });
    const apply = vi.fn();
    rerender(<GraceDialog target={graceTarget()} onApply={apply} onRemove={remove} onClose={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toBe('Unsupported grace rhythm');
    const button = screen.getByRole('button', { name: 'Apply grace group' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true); fireEvent.click(button); expect(apply).not.toHaveBeenCalled();
  });
});

describe('repeat editor boundaries', () => {
  const props = () => ({ target: { base, measure: 1 }, onAdd: vi.fn((): string | null => null), onAddEndings: vi.fn((): string | null => null), onRequestRemoval: vi.fn((): string | null => null), onClose: vi.fn() });

  it('edits a draft and applies it, while surfacing callback errors', () => {
    const input = props(); const { container } = render(<RepeatDialog {...input} />);
    fireEvent.change(screen.getByLabelText('Start measure'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('End measure'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Play count'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add repeat', exact: true }));
    expect(input.onAdd).toHaveBeenCalledWith('repeat-candidate', { start: 2, end: 4, count: 3 });
    input.onAdd.mockReturnValue('The repeat changed.');
    fireEvent.click(screen.getByRole('button', { name: 'Add repeat', exact: true }));
    expect(screen.getByRole('alert').textContent).toBe('The repeat changed.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(input.onClose).toHaveBeenCalledOnce();
    expect(cancel(container).defaultPrevented).toBe(true); expect(input.onClose).toHaveBeenCalledTimes(2);
  });

  it('updates selected repeat endings and handles a selection whose region disappeared', () => {
    const regions = [{ start: 0, end: 1, count: 2 }, { start: 3, end: 4, count: 2 }];
    editor.regions.mockReturnValue(regions);
    const input = props(); render(<RepeatDialog {...input} />);
    fireEvent.change(screen.getByLabelText('Repeat region'), { target: { value: '3:4' } });
    expect((screen.getByLabelText('First ending start') as HTMLInputElement).value).toBe('5');
    fireEvent.change(screen.getByLabelText('First ending start'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Second ending end'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add first/second endings' }));
    expect(input.onAddEndings).toHaveBeenCalledWith('endings-candidate', regions[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Clear selected repeat/ending…' }));
    expect(input.onRequestRemoval).toHaveBeenCalledWith(regions[1]);
    fireEvent.change(screen.getByLabelText('Repeat region'), { target: { value: 'missing' } });
    expect(screen.queryByLabelText('First ending start')).toBeNull();
  });

  it('keeps unsupported maps and invalid previews read-only', () => {
    const input = props();
    editor.regions.mockImplementation(() => { throw new Error('Unsupported repeat map'); });
    const { rerender } = render(<RepeatDialog {...input} />);
    expect(screen.getByRole('alert').textContent).toBe('Unsupported repeat map');
    expect(screen.getByText(/unavailable \(imported structure is read-only\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add repeat', exact: true })); expect(input.onAdd).not.toHaveBeenCalled();
    editor.regions.mockReturnValue([{ start: 0, end: 1, count: 2 }]);
    editor.repeat.mockImplementation(() => { throw new Error('Repeat overlaps'); });
    editor.inspectEndings.mockImplementation(() => { throw new Error('Imported endings cannot be rewritten'); });
    rerender(<RepeatDialog {...input} target={{ base, measure: 1 }} />);
    expect(screen.getByRole('alert').textContent).toBe('Imported endings cannot be rewritten');
    editor.inspectEndings.mockReturnValue(null);
    editor.endings.mockImplementation(() => { throw new Error('Ending outside score'); });
    fireEvent.change(screen.getByLabelText('Play count'), { target: { value: '3' } });
    expect(screen.getAllByRole('alert').map(item => item.textContent)).toEqual(['Repeat overlaps', 'Ending outside score']);
    fireEvent.click(screen.getByRole('button', { name: 'Add first/second endings' })); expect(input.onAddEndings).not.toHaveBeenCalled();
    editor.inspectEndings.mockReturnValue({ firstStart: 0, firstEnd: 1, secondStart: 2, secondEnd: 3 });
    fireEvent.change(screen.getByLabelText('Play count'), { target: { value: '2' } });
    expect(screen.getByText(/First ending: measures 1–2; second ending: measures 3–4/)).toBeTruthy();
    rerender(<RepeatDialog {...input} target={null} />);
    expect(screen.queryByLabelText('Start measure')).toBeNull();
  });
});

describe('measure confirmation boundaries', () => {
  it('describes singular/plural counts and exclusions and invokes only the requested action', () => {
    const close = vi.fn(); const confirm = vi.fn();
    const { rerender } = render(<DeleteMeasureDialog pending={{ measureIndex: 2, noteCount: 1, restCount: 2, labelCount: 0 }} onConfirm={confirm} onClose={close} />);
    expect(screen.getByText(/removes 1 note, 2 rests, and 0 local labels/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete measure' })); expect(confirm).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(close).toHaveBeenCalledOnce();
    rerender(<DeleteMeasureDialog pending={null} onConfirm={confirm} onClose={close} />);
    expect(screen.queryByText(/Delete measure 3/)).toBeNull();
    cleanup();
    const duplicate = render(<DuplicateMeasureDialog pending={{ measureIndex: 0, noteCount: 2, restCount: 1, excluded: ['Tie to next measure'] }} onConfirm={confirm} onClose={close} />);
    expect(screen.getByText('Tie to next measure')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate measure' })); expect(confirm).toHaveBeenCalledTimes(2);
    duplicate.rerender(<DuplicateMeasureDialog pending={{ measureIndex: 0, noteCount: 0, restCount: 2, excluded: [] }} onConfirm={confirm} onClose={close} />);
    expect(screen.getByText('No external spans or repeat markers.')).toBeTruthy();
    duplicate.rerender(<DuplicateMeasureDialog pending={null} onConfirm={confirm} onClose={close} />);
  });

  it('shows dependent endings and errors when confirming removal', () => {
    const close = vi.fn(); const confirm = vi.fn();
    const { rerender } = render(<RepeatRemovalDialog removal={{ region: { start: 0, end: 1, count: 2 }, endings: { firstStart: 0, firstEnd: 1, secondStart: 2, secondEnd: 3 } }} error="Cannot clear imported marker" onConfirm={confirm} onClose={close} />);
    expect(screen.getByText(/dependent first ending in measures 1–2 and second ending in measures 3–4/)).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Cannot clear imported marker');
    fireEvent.click(screen.getByRole('button', { name: 'Clear repeat and endings' })); expect(confirm).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(close).toHaveBeenCalledOnce();
    rerender(<RepeatRemovalDialog removal={{ region: { start: 0, end: 1, count: 2 }, endings: null }} error="" onConfirm={confirm} onClose={close} />);
    expect(screen.getByText('The repeat markers will be removed. Notes and rests remain.')).toBeTruthy();
    rerender(<RepeatRemovalDialog removal={null} error="" onConfirm={confirm} onClose={close} />);
  });
});
