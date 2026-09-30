// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddPartDialog, RemovePartDialog, unusedPartName } from '../../app/frontend/editor/dialogs/AddPartDialog';

Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
afterEach(cleanup);

// BW-05: choosing the instrument of a new part.
describe('Add part dialog', () => {
  it('names a new part after its instrument without repeating a name', () => {
    expect(unusedPartName('Guitar', ['Banjo'])).toBe('Guitar');
    expect(unusedPartName('Guitar', ['Banjo', 'guitar', 'Guitar 2'])).toBe('Guitar 3');
  });

  it('offers each instrument with its tuning, sound and capo, and shows a refusal', () => {
    const onAdd = vi.fn(() => null as string | null);
    const { rerender } = render(<AddPartDialog open partNames={['Banjo', 'Guitar']} onAdd={onAdd} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Add part' });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Instrument').value).toBe('guitar');
    expect(within(dialog).getByLabelText<HTMLInputElement>('Part name').value).toBe('Guitar 2');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Tuning preset').value).toBe('Guitar standard');
    fireEvent.change(within(dialog).getByLabelText('Tuning preset'), { target: { value: 'Guitar drop D' } });
    fireEvent.change(within(dialog).getByLabelText('Capo'), { target: { value: '2' } });
    fireEvent.change(within(dialog).getByLabelText('Part sound'), { target: { value: '27' } });
    fireEvent.change(within(dialog).getByLabelText('Part name'), { target: { value: 'Rhythm guitar' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add part' }));
    expect(onAdd).toHaveBeenLastCalledWith({ name: 'Rhythm guitar', tuning: [64, 59, 55, 50, 45, 38], program: 27, drums: undefined, capo: 2 });

    fireEvent.change(within(dialog).getByLabelText('Instrument'), { target: { value: 'upright-bass' } });
    expect(within(dialog).getByLabelText<HTMLInputElement>('Part name').value).toBe('Upright bass');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Tuning preset').value).toBe('Bass (EADG)');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Part sound').value).toBe('32');

    // Drums have no tuning, sound or capo to choose.
    fireEvent.change(within(dialog).getByLabelText('Instrument'), { target: { value: 'drums' } });
    expect(within(dialog).queryByLabelText('Tuning preset')).toBeNull();
    expect(within(dialog).queryByLabelText('Part sound')).toBeNull();
    expect(dialog.textContent).toContain('Choose other drums for its lanes in Score settings.');
    onAdd.mockReturnValueOnce('A score can have at most 16 parts.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add part' }));
    expect(onAdd).toHaveBeenLastCalledWith({ name: 'Drums', tuning: [42, 38, 36], program: 0, drums: true, capo: 0 });
    expect(within(dialog).getByRole('alert').textContent).toBe('A score can have at most 16 parts.');
    fireEvent.change(within(dialog).getByLabelText('Part name'), { target: { value: 'Kit' } });
    expect(within(dialog).queryByRole('alert')).toBeNull();

    rerender(<AddPartDialog open={false} partNames={['Banjo']} onAdd={onAdd} onClose={() => undefined} />);
    expect(screen.queryByRole('button', { name: 'Add part' })).toBeNull();
  });

  it('confirms removing a part with its note count', () => {
    const onConfirm = vi.fn();
    const { rerender } = render(<RemovePartDialog pending={{ name: 'Guitar', notes: 8, edited: true }} onConfirm={onConfirm} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Remove part' });
    expect(within(dialog).getByRole('heading').textContent).toBe('Remove Guitar?');
    expect(dialog.textContent).toContain('its 8 notes');
    expect(dialog.textContent).toContain('another part will be edited instead');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove part' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    rerender(<RemovePartDialog pending={{ name: 'Bass', notes: 1, edited: false }} onConfirm={onConfirm} onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Remove part' }).textContent).toContain('its 1 note from');
  });
});
