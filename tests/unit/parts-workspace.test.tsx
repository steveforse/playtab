// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PartsWorkspace } from '../../app/frontend/editor/PartsWorkspace';

afterEach(cleanup);

const base = (overrides: Partial<React.ComponentProps<typeof PartsWorkspace>> = {}) => ({
  names: ['Guitar', 'Bass', 'Piano'], tracks: [{}, {}, {}], activePart: 1, onSelectPart: vi.fn(),
  shown: [0, 1], onShowChange: vi.fn(), mix: [{ mute: false, solo: false, volume: 1 }, { mute: true, solo: false, volume: .7 }, { mute: false, solo: true, volume: .5 }], onMixChange: vi.fn(),
  ...overrides,
});

describe('PartsWorkspace', () => {
  it('shows ordered edit tabs and toggles the drawer, returning focus to its dock', () => {
    const props = base({ order: [2, 1, 0], editable: [true, false, true] });
    render(<PartsWorkspace {...props} />);
    const group = screen.getByRole('group', { name: 'Edit a part' });
    const tabs = within(group).getAllByRole('button');
    expect(tabs.map(tab => tab.getAttribute('aria-label'))).toEqual(['Edit Piano, solo', 'Edit Bass, muted', 'Edit Guitar']);
    expect((tabs[1] as HTMLButtonElement).disabled).toBe(true);
    expect(tabs[1].getAttribute('title')).toBe('Bass cannot be edited');
    fireEvent.click(tabs[0]);
    expect(props.onSelectPart).toHaveBeenCalledWith(2);
    expect(props.onSelectPart).not.toHaveBeenCalledWith(1);

    const dock = screen.getByRole('button', { name: /Parts & mixer/ });
    fireEvent.click(dock);
    const drawer = screen.getByRole('region', { name: 'Parts and mixer' });
    expect(drawer.hidden).toBe(false);
    expect(within(drawer).getByText('3 parts')).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Edit Guitar' }));
    expect(props.onSelectPart).toHaveBeenCalledWith(0);
    const close = within(drawer).getByRole('button', { name: 'Close parts and mixer' });
    fireEvent.click(close);
    expect(drawer.hidden).toBe(true);
    expect(document.activeElement).toBe(dock);
    fireEvent.click(screen.getByRole('button', { name: 'Manage' }));
    expect(screen.getByRole('button', { name: 'Manage' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('maps reordered mixer callbacks back to score indexes and passes optional actions', () => {
    const onMixChange = vi.fn(), onShowChange = vi.fn(), onPartChange = vi.fn(() => true);
    const onMovePart = vi.fn(), onRemovePart = vi.fn(), onAddPart = vi.fn();
    render(<PartsWorkspace {...base({ activePart: 1, order: [2, 0, 1], onMixChange, onShowChange, onPartChange, onMovePart, onRemovePart, onAddPart })} />);
    fireEvent.click(screen.getByRole('button', { name: /Parts & mixer/ }));
    const drawer = screen.getByRole('region', { name: 'Parts and mixer' });
    expect(within(drawer).getByRole('region', { name: 'Parts' })).toBeTruthy();
    fireEvent.click(within(drawer).getByLabelText('Show Piano'));
    expect(onShowChange).toHaveBeenLastCalledWith([1, 0, 2]);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Mute Guitar' }));
    expect(onMixChange).toHaveBeenCalledWith([
      { mute: true, solo: false, volume: 1 }, { mute: true, solo: false, volume: .7 }, { mute: false, solo: true, volume: .5 },
    ]);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Add part…' }));
    expect(onAddPart).toHaveBeenCalledWith(expect.any(HTMLElement));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Rename or change the sound of Guitar' }));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Move Guitar down' }));
    expect(onMovePart).toHaveBeenLastCalledWith(0, 'down');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Remove Guitar…' }));
    expect(onRemovePart).toHaveBeenLastCalledWith(0, expect.any(HTMLElement));
  });

  it('handles missing part metadata, empty names, and keeps the active tab selected', () => {
    const onSelectPart = vi.fn();
    const { rerender } = render(<PartsWorkspace names={['Guitar', 'Bass']} tracks={[{}, {}]} activePart={0}
      onSelectPart={onSelectPart} shown={[]} onShowChange={vi.fn()} mix={[]} onMixChange={vi.fn()}
      order={[-1, 0, 1, 8]} editable={[]} />);
    const active = screen.getByRole('button', { name: 'Edit Guitar' });
    fireEvent.click(active);
    expect(onSelectPart).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Edit Bass' }).getAttribute('title')).toBe('Bass cannot be edited');
    expect(screen.getByRole('button', { name: /Parts & mixer/ }).textContent).toContain('all parts audible');

    rerender(<PartsWorkspace names={[]} tracks={[]} activePart={5} onSelectPart={onSelectPart} shown={[]}
      onShowChange={vi.fn()} mix={[]} onMixChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Parts & mixer/ }).textContent).toContain('No part selected');
    expect(screen.getByRole('button', { name: /Parts & mixer/ }).textContent).toContain('all parts audible');
    fireEvent.click(screen.getByRole('button', { name: /Parts & mixer/ }));
    expect(screen.getByText('0 parts')).toBeTruthy();
  });

  it('formats a single part and one mix setting without optional edit callbacks', () => {
    const onSelectPart = vi.fn();
    render(<PartsWorkspace names={['Solo']} tracks={[{}]} activePart={0} onSelectPart={onSelectPart}
      shown={[0]} onShowChange={vi.fn()} mix={[{ mute: true, solo: false, volume: 1 }]} onMixChange={vi.fn()} />);
    const tab = screen.getByRole('button', { name: 'Edit Solo, muted' });
    fireEvent.click(tab);
    expect(onSelectPart).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Parts & mixer/ }).textContent).toContain('1 mix setting');
    fireEvent.click(screen.getByRole('button', { name: /Parts & mixer/ }));
    expect(screen.getByText('1 part')).toBeTruthy();
  });

  it('routes a successful part edit back to its score index', () => {
    const onPartChange = vi.fn(() => true);
    render(<PartsWorkspace names={['Guitar', 'Bass']} tracks={[{}, {}]} activePart={1} onSelectPart={vi.fn()}
      shown={[0, 1]} onShowChange={vi.fn()} mix={[]} onMixChange={vi.fn()} onPartChange={onPartChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Parts & mixer/ }));
    const drawer = screen.getByRole('region', { name: 'Parts and mixer' });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Rename or change the sound of Guitar' }));
    fireEvent.change(within(drawer).getByLabelText('Part name'), { target: { value: 'Lead guitar' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save' }));
    expect(onPartChange).toHaveBeenCalledWith(0, { name: 'Lead guitar' });
  });
});
