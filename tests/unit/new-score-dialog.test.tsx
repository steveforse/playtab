// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewScoreDialog } from '../../app/frontend/editor/dialogs/NewScoreDialog';

Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
afterEach(cleanup);

describe('new score draft', () => {
  it('updates the draft, toggles accompanying parts and ignores an unknown instrument', () => {
    const onCreate = vi.fn(() => null as string | null);
    render(<NewScoreDialog open onCreate={onCreate} onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('New score instrument'), { target: { value: 'unknown' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    expect(onCreate).toHaveBeenLastCalledWith(expect.objectContaining({ instrument: 'banjo' }));
    fireEvent.change(screen.getByLabelText('New score instrument'), { target: { value: 'guitar' } });
    fireEvent.change(screen.getByLabelText('New score title'), { target: { value: 'My song' } });
    fireEvent.change(screen.getByLabelText('New score tempo'), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText('New score measures'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('New score beats'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('New score beat unit'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Guitar' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Drums' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Guitar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    expect(onCreate).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'My song', tempo: '120', measures: '4', numerator: '3', denominator: '8', instrument: 'guitar', others: ['drums'] }));
    onCreate.mockReturnValueOnce('Invalid score');
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    expect(screen.getByRole('alert').textContent).toBe('Invalid score');
    fireEvent.change(screen.getByLabelText('New score title'), { target: { value: 'Corrected' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('closes through Cancel or Escape and resets the next opening', () => {
    const onClose = vi.fn();
    const props = { onCreate: () => null, onClose };
    const { rerender } = render(<NewScoreDialog open {...props} />);
    fireEvent.change(screen.getByLabelText('New score title'), { target: { value: 'Discarded' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const cancel = new Event('cancel', { cancelable: true });
    screen.getByRole('dialog').dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(2);
    rerender(<NewScoreDialog open={false} {...props} />);
    rerender(<NewScoreDialog open {...props} />);
    expect((screen.getByLabelText('New score title') as HTMLInputElement).value).toBe('Untitled');
  });
});
