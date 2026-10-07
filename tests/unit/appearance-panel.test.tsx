// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppearancePanel, type AppearancePanelHandle } from '../../app/frontend/AppearancePanel';
import { defaultAppearance, scoreFaces, type AppearanceSettings } from '../../app/frontend/appearance';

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

  it('lists every bundled face under its own group', () => {
    openPanel(defaultAppearance);
    const sans = screen.getAllByLabelText(/IBM Plex Sans|Source Sans 3|Atkinson Hyperlegible/);
    const serif = screen.getAllByLabelText(/Newsreader|Source Serif 4|Gentium Plus|Edwin/);
    expect(sans).toHaveLength(3);
    expect(serif).toHaveLength(4);
    expect(screen.getByText('Sans serif')).toBeTruthy();
    expect(screen.getByText('Serif')).toBeTruthy();
  });

  it('marks the stored face and reports the stack it sets', () => {
    openPanel({ scoreFace: 'gentium', scoreScale: 1, colorMode: 'light' });
    expect((screen.getByLabelText(/Gentium Plus/) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/IBM Plex Sans/) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText(/"Gentium Plus", Georgia, serif/)).toBeTruthy();
  });

  it('reports the chosen face on change', () => {
    const onChange = vi.fn();
    openPanel(defaultAppearance, onChange);
    fireEvent.click(screen.getByLabelText(/Source Serif 4/));
    expect(onChange).toHaveBeenLastCalledWith({ scoreFace: 'source-serif', scoreScale: 1, colorMode: 'system' });
  });

  it('reports the chosen text size', () => {
    const onChange = vi.fn();
    openPanel(defaultAppearance, onChange);
    const slider = screen.getByLabelText('Score text size') as HTMLInputElement;
    expect(slider.value).toBe('100');
    fireEvent.change(slider, { target: { value: '125' } });
    expect(onChange).toHaveBeenLastCalledWith({ scoreFace: 'plex-sans', scoreScale: 1.25, colorMode: 'system' });
  });

  it('resets to the defaults', () => {
    const onChange = vi.fn();
    openPanel({ scoreFace: 'atkinson', scoreScale: 1.4, colorMode: 'dark' }, onChange);
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    expect(onChange).toHaveBeenLastCalledWith(defaultAppearance);
  });

  it('previews the score with the chosen appearance', () => {
    openPanel({ scoreFace: 'newsreader', scoreScale: 1.2, colorMode: 'light' });
    expect(screen.getByTestId('preview')).toBeTruthy();
    expect(seen.at(-1)).toEqual({ scoreFace: 'newsreader', scoreScale: 1.2, colorMode: 'light' });
  });

  it('marks the stored colour mode and reports the chosen one', () => {
    const onChange = vi.fn();
    openPanel({ scoreFace: 'plex-sans', scoreScale: 1, colorMode: 'dark' }, onChange);
    expect((screen.getByLabelText('Dark') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Light') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText('Match system'));
    expect(onChange).toHaveBeenLastCalledWith({ scoreFace: 'plex-sans', scoreScale: 1, colorMode: 'system' });
  });

  it('says what a system page is following', () => {
    openPanel({ scoreFace: 'plex-sans', scoreScale: 1, colorMode: 'system' });
    expect(screen.getByText(/Following the system/)).toBeTruthy();
  });

  it('writes each option in the face it names', () => {
    openPanel(defaultAppearance);
    for (const face of Object.values(scoreFaces)) {
      const input = screen.getByLabelText(new RegExp(face.label)) as HTMLInputElement;
      const row = input.closest('label');
      expect(row?.style.fontFamily).toContain(face.label);
    }
  });
});
