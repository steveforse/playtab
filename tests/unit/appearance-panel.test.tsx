// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppearancePanel } from '../../app/frontend/AppearancePanel';
import { defaultAppearance, type AppearanceSettings } from '../../app/frontend/appearance';

const { seen } = vi.hoisted(() => ({ seen: [] as AppearanceSettings[] }));

vi.mock('../../app/frontend/Player', () => ({
  Player: ({ appearance }: { appearance: AppearanceSettings }) => {
    seen.push(appearance);
    return <div data-testid="preview">preview</div>;
  },
}));

describe('appearance panel', () => {
  afterEach(() => {
    cleanup();
    seen.length = 0;
  });


  function openPanel(appearance: AppearanceSettings, onChange: (settings: AppearanceSettings) => void = () => {}) {
    render(<AppearancePanel appearance={appearance} onChange={onChange} />);
    // jsdom has no showModal; opening the element and firing its event is
    // what a browser does, and it is what mounts the preview.
    act(() => {
      const panel = document.querySelector('dialog.appearance-panel');
      if (!panel) return;
      (panel as HTMLDialogElement).open = true;
      panel.dispatchEvent(new Event('open'));
    });
  }

  it('marks the stored typeface and reports the stack it sets', () => {
    openPanel({ scoreTypeface: 'serif', scoreScale: 1 });
    expect((screen.getByLabelText(/Serif/) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/Sans/) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText(/Bravura, Newsreader, Georgia, serif/)).toBeTruthy();
  });

  it('reports the chosen typeface on change', () => {
    const onChange = vi.fn();
    openPanel(defaultAppearance, onChange);
    fireEvent.click(screen.getByLabelText(/Serif/));
    expect(onChange).toHaveBeenLastCalledWith({ scoreTypeface: 'serif', scoreScale: 1 });
  });

  it('reports the chosen text size', () => {
    const onChange = vi.fn();
    openPanel(defaultAppearance, onChange);
    const slider = screen.getByLabelText('Score text size') as HTMLInputElement;
    expect(slider.value).toBe('100');
    fireEvent.change(slider, { target: { value: '125' } });
    expect(onChange).toHaveBeenLastCalledWith({ scoreTypeface: 'sans', scoreScale: 1.25 });
  });

  it('resets to the defaults', () => {
    const onChange = vi.fn();
    openPanel({ scoreTypeface: 'serif', scoreScale: 1.4 }, onChange);
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    expect(onChange).toHaveBeenLastCalledWith(defaultAppearance);
  });

  it('previews the score with the chosen appearance', () => {
    openPanel({ scoreTypeface: 'serif', scoreScale: 1.2 });
    expect(screen.getByTestId('preview')).toBeTruthy();
    expect(seen.at(-1)).toEqual({ scoreTypeface: 'serif', scoreScale: 1.2 });
  });
});
