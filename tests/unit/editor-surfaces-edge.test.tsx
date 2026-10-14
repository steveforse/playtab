// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ContextMenu } from '../../app/frontend/editor/ContextMenu';
import { EditorToolbar, RIBBON_GROUPS } from '../../app/frontend/editor/EditorToolbar';
import { commandIcon, type EditorCommands } from '../../app/frontend/editor/commands';
import { PartsPanel, partInstrument } from '../../app/frontend/PartsPanel';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });

it('accumulates context-menu typeahead within its timeout and ignores Enter on the menu background', () => {
  let now = 1000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const commands: EditorCommands = {
    copy: { label: 'Copy', run: vi.fn() }, clear: { label: 'Clear', run: vi.fn() }, cut: { label: 'Cut', run: vi.fn() },
  };
  const close = vi.fn();
  render(<ContextMenu at={{ x: 20, y: 20 }} entries={['copy', 'clear', 'cut']} commands={commands} label="Actions" onClose={close} />);
  const menu = screen.getByRole('menu');
  fireEvent.keyDown(menu, { key: 'Enter' });
  expect(close).not.toHaveBeenCalled();
  fireEvent.pointerDown(menu);
  expect(close).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Copy' }), { key: 'c' });
  expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Clear' }));
  now += 100;
  fireEvent.keyDown(document.activeElement!, { key: 'u' });
  expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Cut' }));
  now += 800;
  fireEvent.keyDown(document.activeElement!, { key: 'c' });
  expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Copy' }));
});

it('keeps a dismissed ribbon menu closed for the rest of the same click, then lets it reopen', () => {
  let now = 1000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  render(<EditorToolbar commands={{ tie: { label: 'Tie', run: vi.fn() } }} fret={{ value: '5', typing: false }} />);
  expect(screen.getByLabelText('Fret entry').className).not.toContain('typing');
  const trigger = screen.getByRole('button', { name: 'Techniques' });
  fireEvent.click(trigger);
  fireEvent.pointerDown(trigger);
  expect(screen.queryByRole('menu')).toBeNull();
  now += 100;
  fireEvent.click(trigger);
  expect(screen.queryByRole('menu')).toBeNull();
  now += 301;
  fireEvent.click(trigger);
  expect(screen.getByRole('menu')).toBeTruthy();
});

it('requires an icon for each fixed ribbon button', () => {
  const ids = RIBBON_GROUPS.flatMap(group => group.items.flatMap(item => 'command' in item ? [item.command] : []));
  for (const id of ids) expect(commandIcon(id, { label: id, run: vi.fn() }), id).toBeDefined();
});

it('keeps editable parts readable without an edit callback and toggles their details closed', () => {
  const change = vi.fn(() => true);
  render(<PartsPanel names={['Banjo', 'Guitar']} tracks={[]} shown={[0, 1]} onShowChange={vi.fn()}
    mix={[]} onMixChange={vi.fn()} editing editable={[true, true]} onPartChange={change} />);
  expect(screen.queryByRole('button', { name: 'Edit Guitar' })).toBeNull();
  expect(screen.getByText('Guitar').closest('.part-name')?.tagName).toBe('SPAN');
  const details = screen.getByRole('button', { name: 'Rename or change the sound of Guitar' });
  fireEvent.click(details);
  expect(screen.getByRole('form', { name: 'Guitar details' })).toBeTruthy();
  fireEvent.click(details);
  expect(screen.queryByRole('form', { name: 'Guitar details' })).toBeNull();
  expect(change).not.toHaveBeenCalled();
  expect(partInstrument(undefined, 0)).toBe('instrument-banjo');
});

it('disables hiding the last visible part and adds another without changing the mix', () => {
  const show = vi.fn();
  const mix = vi.fn();
  render(<PartsPanel names={['Banjo', 'Guitar']} tracks={[]} shown={[0]} onShowChange={show}
    mix={[]} onMixChange={mix} editing={false} />);
  const banjo = screen.getByRole('checkbox', { name: 'Show Banjo' });
  expect(banjo.hasAttribute('disabled')).toBe(true);
  fireEvent.click(banjo);
  expect(show).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Show Guitar' }));
  expect(show).toHaveBeenLastCalledWith([0, 1]);
  expect(mix).not.toHaveBeenCalled();
});

it('ignores a menu entry without a command identifier while keeping valid commands active', () => {
  const unnamed = vi.fn();
  const tie = vi.fn();
  const close = vi.fn();
  render(<ContextMenu at={{ x: 20, y: 20 }} entries={['', 'tie']}
    commands={{ '': { label: 'Unidentified action', run: unnamed }, tie: { label: 'Tie', run: tie } }} label="Actions" onClose={close} />);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Unidentified action' }));
  expect(unnamed).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Tie' }));
  expect(tie).toHaveBeenCalledOnce();
});

it('does not hide the sole part if a supplied shown list contains its index more than once', () => {
  const show = vi.fn();
  render(<PartsPanel names={['Banjo', 'Guitar']} tracks={[]} shown={[0, 0]} onShowChange={show}
    mix={[]} onMixChange={vi.fn()} editing={false} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Show Banjo' }));
  expect(show).not.toHaveBeenCalled();
});
