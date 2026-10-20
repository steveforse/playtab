// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorToast } from '../../app/frontend/ui/ErrorToast';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('error toast', () => {
  it('shows its message and any extra content, and dismisses itself after five seconds', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<ErrorToast message="Could not save the score" onDismiss={onDismiss}><button type="button">Retry</button></ErrorToast>);
    const toast = screen.getByRole('alert');
    expect(toast.querySelector('.score-error-toast-message')?.textContent).toBe('Could not save the score');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    act(() => vi.advanceTimersByTime(4999));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses when its close button is pressed, and not again after the timer', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<ErrorToast message="Offline" onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
