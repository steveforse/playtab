// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FeelDialog } from '../../app/frontend/editor/dialogs/FeelDialog';

afterEach(cleanup);
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
});

describe('feel dialog', () => {
  it('applies a feel, removes a change, and reports errors', () => {
    const onApply = vi.fn<(feel: string | null) => string | null>(() => null);
    const onClose = vi.fn();
    const { rerender } = render(<FeelDialog target={{ measure: 3, info: { feel: 'straight', inherited: 'straight', local: false, opening: false } }} onApply={onApply} onClose={onClose} />);
    expect(screen.getByText(/Straight eighths continue here/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove feel change', hidden: true })).toBeNull();
    fireEvent.change(screen.getByLabelText('Feel from this measure'), { target: { value: 'dotted' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply feel', hidden: true }));
    expect(onApply).toHaveBeenLastCalledWith('dotted');

    onApply.mockReturnValueOnce('The score changed.');
    rerender(<FeelDialog target={{ measure: 3, info: { feel: 'swing', inherited: 'straight', local: true, opening: false } }} onApply={onApply} onClose={onClose} />);
    expect(screen.getByText(/changes to swung eighths here; without the change, straight eighths continue/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove feel change', hidden: true }));
    expect(onApply).toHaveBeenLastCalledWith(null);
    expect(screen.getByText('The score changed.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: true }));
    expect(onClose).toHaveBeenCalled();
  });

  it('points the first measure to Score settings', () => {
    render(<FeelDialog target={{ measure: 1, info: { feel: 'swing', inherited: 'straight', local: true, opening: true } }} onApply={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/opening feel \(swung eighths\)/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Apply feel', hidden: true })).toBeNull();
  });
});
