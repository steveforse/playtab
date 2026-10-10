// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppearancePanel, type AppearancePanelHandle } from '../../app/frontend/AppearancePanel';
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
    const ref = createRef<AppearancePanelHandle>();
    render(<AppearancePanel ref={ref} appearance={appearance} onChange={onChange} />);
    act(() => ref.current?.open());
    // jsdom has no showModal, so the element's own open flag — what a browser
    // sets for the dialog to be visible and reachable by role queries.
    const panel = document.querySelector('dialog.appearance-panel');
    if (panel) (panel as HTMLDialogElement).open = true;
  }

  it('offers only the colour mode; a score sets its own typeface and text size', () => {
    openPanel(defaultAppearance);
    expect(screen.queryByLabelText('Score typeface')).toBeNull();
    expect(screen.queryByLabelText('Score text size')).toBeNull();
    expect(screen.getByRole('group', { name: 'Colour mode' })).toBeTruthy();
  });

  it('marks the stored colour mode and reports the chosen one', () => {
    const onChange = vi.fn();
    openPanel({ ...defaultAppearance, colorMode: 'dark' }, onChange);
    expect((screen.getByLabelText('Dark') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Light') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText('Match system'));
    expect(onChange).toHaveBeenLastCalledWith({ ...defaultAppearance, colorMode: 'system' });
  });

  it('says what a system page is following', () => {
    openPanel({ ...defaultAppearance, colorMode: 'system' });
    expect(screen.getByText(/Following the system/)).toBeTruthy();
  });

  it('previews the score with the chosen appearance', () => {
    openPanel({ scoreFace: 'tinos', scoreScale: 1.2, colorMode: 'light' });
    expect(screen.getByTestId('preview')).toBeTruthy();
    expect(seen.at(-1)).toEqual({ scoreFace: 'tinos', scoreScale: 1.2, colorMode: 'light' });
  });
});
