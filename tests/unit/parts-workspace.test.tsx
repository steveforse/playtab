// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PartsWorkspace } from '../../app/frontend/editor/PartsWorkspace';

HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
HTMLDialogElement.prototype.close ??= function () { this.open = false; };

afterEach(cleanup);

const base = (overrides: Partial<React.ComponentProps<typeof PartsWorkspace>> = {}) => ({
  names: ['Guitar', 'Bass', 'Piano'], tracks: [{}, {}, {}], activePart: 1, onSelectPart: vi.fn(),
  shown: [0, 1], onShowChange: vi.fn(), mix: [{ mute: false, solo: false, volume: 1 }, { mute: true, solo: false, volume: .7 }, { mute: false, solo: true, volume: .5 }], onMixChange: vi.fn(),
  settingsOpen: true, onSettingsClose: vi.fn(),
  ...overrides,
});

describe('PartsWorkspace', () => {
  it('keeps part selection in the title-bar mixer and returns focus when it closes', () => {
    const props = base({ order: [2, 1, 0], editable: [true, false, true] });
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    const returnFocus = { current: opener };
    const { rerender } = render(<PartsWorkspace {...props} returnFocus={returnFocus} />);
    const dialog = screen.getByRole('dialog', { name: 'Parts & mixer' });
    expect(screen.queryByRole('group', { name: 'Edit a part' })).toBeNull();
    const panel = within(dialog).getByRole('region', { name: 'Parts and mixer' });
    expect(within(panel).getAllByRole('button', { name: /^Edit / }).map(button => button.getAttribute('aria-label')))
      .toEqual(['Edit Piano', 'Edit Guitar']);
    expect(within(panel).getByText('Bass').closest('.part-name')?.getAttribute('title')).toBe('Editing Bass');
    fireEvent.click(within(panel).getByRole('button', { name: 'Edit Piano' }));
    expect(props.onSelectPart).toHaveBeenCalledWith(2);
    fireEvent.click(within(panel).getByRole('button', { name: 'Edit Guitar' }));
    expect(props.onSelectPart).toHaveBeenCalledWith(0);
    expect(props.onSelectPart).not.toHaveBeenCalledWith(1);

    expect(within(dialog).getByText(/3 parts/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close parts and mixer' }));
    expect(props.onSettingsClose).toHaveBeenCalledOnce();
    rerender(<PartsWorkspace {...props} settingsOpen={false} returnFocus={returnFocus} />);
    expect((document.querySelector('.parts-workspace-dialog') as HTMLDialogElement).open).toBe(false);
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('maps reordered mixer callbacks back to score indexes and passes optional actions', () => {
    const onMixChange = vi.fn(), onShowChange = vi.fn(), onPartChange = vi.fn(() => true);
    const onMovePart = vi.fn(), onRemovePart = vi.fn(), onAddPart = vi.fn();
    render(<PartsWorkspace {...base({ activePart: 1, order: [2, 0, 1], onMixChange, onShowChange, onPartChange, onMovePart, onRemovePart, onAddPart })} />);
    const panel = screen.getByRole('region', { name: 'Parts and mixer' });
    expect(within(panel).getByRole('region', { name: 'Parts' })).toBeTruthy();
    fireEvent.click(within(panel).getByLabelText('Show Piano'));
    expect(onShowChange).toHaveBeenLastCalledWith([1, 0, 2]);
    fireEvent.click(within(panel).getByRole('button', { name: 'Mute Guitar' }));
    expect(onMixChange).toHaveBeenCalledWith([
      { mute: true, solo: false, volume: 1 }, { mute: true, solo: false, volume: .7 }, { mute: false, solo: true, volume: .5 },
    ]);
    fireEvent.click(within(panel).getByRole('button', { name: 'Add part…' }));
    expect(onAddPart).toHaveBeenCalledWith(expect.any(HTMLElement));
    fireEvent.click(within(panel).getByRole('button', { name: 'Rename or change the sound of Guitar' }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Move Guitar down' }));
    expect(onMovePart).toHaveBeenLastCalledWith(0, 'down');
    fireEvent.click(within(panel).getByRole('button', { name: 'Remove Guitar…' }));
    expect(onRemovePart).toHaveBeenLastCalledWith(0, expect.any(HTMLElement));
  });

  it('handles missing part metadata and empty part lists in the dialog', () => {
    const onSelectPart = vi.fn();
    const { rerender } = render(<PartsWorkspace names={['Guitar', 'Bass']} tracks={[{}, {}]} activePart={0}
      onSelectPart={onSelectPart} shown={[]} onShowChange={vi.fn()} mix={[]} onMixChange={vi.fn()}
      order={[-1, 0, 1, 8]} editable={[]} settingsOpen onSettingsClose={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'Parts & mixer' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit Guitar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Bass' })).toBeNull();
    expect(onSelectPart).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Parts & mixer' }).textContent).toContain('all parts audible');

    rerender(<PartsWorkspace names={[]} tracks={[]} activePart={5} onSelectPart={onSelectPart} shown={[]}
      onShowChange={vi.fn()} mix={[]} onMixChange={vi.fn()} settingsOpen onSettingsClose={vi.fn()} />);
    expect(screen.getByText(/0 parts/)).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Parts & mixer' }).textContent).toContain('No part selected');
    expect(screen.getByRole('dialog', { name: 'Parts & mixer' }).textContent).toContain('all parts audible');
  });

  it('formats a single part and one mix setting without optional edit callbacks', () => {
    const onSelectPart = vi.fn();
    render(<PartsWorkspace names={['Solo']} tracks={[{}]} activePart={0} onSelectPart={onSelectPart}
      shown={[0]} onShowChange={vi.fn()} mix={[{ mute: true, solo: false, volume: 1 }]} onMixChange={vi.fn()}
      settingsOpen onSettingsClose={vi.fn()} />);
    expect(screen.queryByRole('group', { name: 'Edit a part' })).toBeNull();
    expect(screen.getByText('Solo').closest('.part-row')?.getAttribute('aria-current')).toBe('true');
    expect(onSelectPart).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Parts & mixer' }).textContent).toContain('1 mix setting');
    expect(screen.getByText(/1 part/)).toBeTruthy();
  });

  it('routes a successful part edit back to its score index', () => {
    const onPartChange = vi.fn(() => true);
    render(<PartsWorkspace names={['Guitar', 'Bass']} tracks={[{}, {}]} activePart={1} onSelectPart={vi.fn()}
      shown={[0, 1]} onShowChange={vi.fn()} mix={[]} onMixChange={vi.fn()} onPartChange={onPartChange}
      settingsOpen onSettingsClose={vi.fn()} />);
    const panel = screen.getByRole('region', { name: 'Parts and mixer' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Rename or change the sound of Guitar' }));
    fireEvent.change(within(panel).getByLabelText('Part name'), { target: { value: 'Lead guitar' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Save' }));
    expect(onPartChange).toHaveBeenCalledWith(0, { name: 'Lead guitar' });
  });

  it('closes on Escape through the settings callback instead of the browser', () => {
    const onSettingsClose = vi.fn();
    render(<PartsWorkspace {...base({ onSettingsClose })} />);
    const dialog = document.querySelector('.parts-workspace-dialog') as HTMLDialogElement;
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(onSettingsClose).toHaveBeenCalledOnce();
  });
});
