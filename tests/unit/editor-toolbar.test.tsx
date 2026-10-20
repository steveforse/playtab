// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorToolbar } from '../../app/frontend/editor/EditorToolbar';
import type { EditorCommands } from '../../app/frontend/editor/commands';

afterEach(cleanup);

describe('editing ribbon', () => {
  it('shows the fret entry, reflects command state and moves focus with arrow keys from one tab stop', () => {
    const copy = vi.fn();
    const commands: EditorCommands = {
      'duration-8': { label: '1/8', ariaLabel: '1/8 duration', pressed: true, run: vi.fn() },
      'make-rest': { label: 'Replace chord with rest', run: vi.fn() },
      'copy-passage': { label: 'Copy passage', shortcut: 'Ctrl+C', run: copy },
      'cut-passage': { label: 'Cut passage…', disabled: true, reason: 'Select a range first', run: vi.fn() },
      'paste-passage': { label: 'Paste passage…', hidden: true, run: vi.fn() },
    };
    render(<EditorToolbar commands={commands} fret={{ value: '12', typing: true }} />);
    const toolbar = screen.getByRole('toolbar', { name: 'Editing toolbar' });
    expect(within(toolbar).getByRole('group', { name: 'Duration' })).toBeTruthy();
    expect(screen.getByLabelText('Fret entry').textContent).toBe('12');
    expect(screen.getByLabelText('Fret entry').className).toContain('typing');
    const eighth = screen.getByRole('button', { name: '1/8 duration' });
    const rest = screen.getByRole('button', { name: 'Replace chord with rest' });
    const note = screen.getByRole('button', { name: 'Note' });
    const copyButton = screen.getByRole('button', { name: 'Copy' });
    expect(eighth.getAttribute('aria-pressed')).toBe('true');
    expect(rest.getAttribute('title')).toBe('Replace chord with rest');
    expect(copyButton.getAttribute('title')).toBe('Copy passage (Ctrl+C)');
    expect(screen.getByRole('button', { name: 'Cut' }).getAttribute('title')).toBe('Cut passage… — Select a range first');
    expect(screen.queryByRole('button', { name: 'Paste' })).toBeNull();
    expect([eighth, rest, note].map(button => button.tabIndex)).toEqual([0, -1, -1]);
    eighth.focus();
    fireEvent.keyDown(eighth, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(rest);
    fireEvent.keyDown(rest, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(note);
    fireEvent.keyDown(note, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(rest);
    fireEvent.keyDown(rest, { key: 'Home' });
    expect(document.activeElement).toBe(eighth);
    fireEvent.keyDown(eighth, { key: 'End' });
    const enabledButtons = toolbar.querySelectorAll('button:not(:disabled)');
    expect(document.activeElement).toBe(enabledButtons[enabledButtons.length - 1]);
    fireEvent.keyDown(eighth, { key: 'x' });
    fireEvent.click(copyButton);
    expect(copy).toHaveBeenCalledWith(copyButton);
    expect(screen.queryByRole('button', { name: 'Keyboard shortcuts' })).toBeNull();
  });

  it('opens a labelled command menu from its button and closes it again', () => {
    const tie = vi.fn();
    const commands: EditorCommands = { tie: { label: 'Tie', run: tie }, 'select-measure': { label: 'Select measure', run: vi.fn() }, 'hammer-on': { label: 'Hammer-on', disabled: true, reason: 'Select a note first', run: vi.fn() } };
    render(<EditorToolbar commands={commands} />);
    const techniques = screen.getByRole('button', { name: 'Techniques' });
    fireEvent.click(techniques);
    expect(techniques.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getByRole('menu', { name: 'Techniques' });
    expect(within(menu).getByRole('menuitem', { name: /Hammer-on/ }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Tie/ }));
    expect(tie).toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.keyDown(techniques, { key: 'ArrowDown' });
    expect(screen.getByRole('menu', { name: 'Techniques' })).toBeTruthy();
    fireEvent.click(techniques);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Measure' }));
    fireEvent.keyDown(screen.getByRole('menuitem', { name: /Select measure/ }), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('ribbon coverage', () => {
  it('offers every editor command', async () => {
    const { buildEditorCommands } = await import('../../app/frontend/editor/editorCommands');
    const { RIBBON_EXEMPT, ribbonCommandIds } = await import('../../app/frontend/editor/EditorToolbar');
    // A stand-in for every context value: commands are only built, not run.
    const anything: any = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : anything, apply: () => anything });
    const commands = buildEditorCommands(anything);
    const offered = ribbonCommandIds();
    expect(Object.keys(commands).filter(id => !offered.has(id) && !RIBBON_EXEMPT.includes(id))).toEqual([]);
    expect([...offered].filter(id => !(id in commands))).toEqual([]);
  });

  it('marks selected string transitions active and removes them when clicked again', async () => {
    const { buildEditorCommands } = await import('../../app/frontend/editor/editorCommands');
    const active = { kind: 'hammer-on' as const, direction: 'incoming' as const, other: { measure: 1, beat: 2, fret: 3 } };
    const removeTransition = vi.fn();
    const beginTransition = vi.fn();
    const fallback: any = new Proxy(function () {}, { get: (_target, key) => key === Symbol.toPrimitive ? () => '' : fallback, apply: () => fallback });
    const context = new Proxy(function () {}, { get: (_target, key) => {
      if (key === 'selectedTransitions') return [active];
      if (key === 'selectedTie') return false;
      if (key === 'noteSelected') return true;
      if (key === 'pendingTie') return null;
      if (key === 'passage') return null;
      if (key === 'selection') return { measure: 2, beat: 1, voice: 1, kind: 'note', string: 3, fret: 2, graceIndex: null };
      if (key === 'measureCount') return 4;
      if (key === 'removeTransition') return removeTransition;
      if (key === 'beginTransition') return beginTransition;
      return fallback;
    } }) as any;
    const commands = buildEditorCommands(context);
    expect(commands['hammer-on'].pressed).toBe(true);
    commands['hammer-on'].run(document.createElement('button'));
    expect(removeTransition).toHaveBeenCalledWith(active);
    expect(beginTransition).not.toHaveBeenCalled();
    expect(commands['pull-off'].pressed).toBe(false);
  });
});

describe('file menu and command menus', () => {
  it('closes an open command menu when the file menu opens', () => {
    const commands: EditorCommands = { tie: { label: 'Tie', run: vi.fn() }, 'select-measure': { label: 'Select measure', run: vi.fn() }, 'hammer-on': { label: 'Hammer-on', run: vi.fn() } };
    const { rerender } = render(<EditorToolbar commands={commands} />);
    fireEvent.click(screen.getByRole('button', { name: 'Techniques' }));
    expect(screen.getByRole('menu', { name: 'Techniques' })).toBeTruthy();
    rerender(<EditorToolbar commands={commands} fileMenuOpen />);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
